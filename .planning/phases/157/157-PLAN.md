---
phase: 157
plan: 1
wave: 1
depends_on: []
---

# Plan 157.1: Universal N-Key Elastic Gemini Pool Architecture, Adaptive Concurrency/Pacing & Abort-Safe Stall Fast-Fail

## Objective
Design and implement a universal, elastic multi-key Gemini execution engine that scales automatically for **any number of user-provided API keys (`N = 1, 2, 3, 5, 10, 20+`)** while respecting host CPU/RAM bounds, eliminating the `getGeminiKeysPool` bug, preventing `LLM scoring timeout (30s)` quota leaks, and spreading concurrent requests evenly across all active keys.

## Context
- `scripts/core/settings-helper.js` (single source of truth for active, deduplicated Gemini keys)
- `scripts/engine/adaptive-concurrency.js` (`getOptimalConcurrency` + new universal `computeKeyPoolExecutionPlan(activeKeyCount, hostProfile)`)
- `src/routes/pipeline.js` (line 325 `getGeminiKeysPool` typo + hardcoded cap of `4` + fixed `450/250ms` pacing + missing `maxTotalMs`/`timeoutMs`/`AbortSignal` on line 490)
- `src/routes/jobs.js` (line 76 hardcoded `MAX_CONCURRENT_LLM_TAILORS = 2`)
- `scripts/engine/llm-provider.js` (abort-safe `fetch()` signal composition + budget-capped cooldown wait)
- `scripts/engine/llm-state-manager.js` (idle-key preference in `computeKeyHeadroomScore` + 2-key pool-wide model stall escalation)

## Tasks

<task type="auto">
  <name>Build universal active-key resolver & N-key elastic execution planner</name>
  <files>scripts/core/settings-helper.js, scripts/engine/adaptive-concurrency.js</files>
  <action>
    - In `scripts/core/settings-helper.js`:
      - Add `getActiveGeminiKeys(options = {})` returning all active, usable, deduplicated Gemini keys (merging `settings.api_keys.gemini_keys` where `is_active !== false` with fallback `api_keys.gemini` / `process.env.GEMINI_API_KEY`, excluding masked placeholders and any `quarantinedKeys` set).
      - Export `getActiveGeminiKeys` and keep `getGeminiKeysPool: getGeminiKeyPool` as a backward-compatible alias.
    - In `scripts/engine/adaptive-concurrency.js`:
      - Add and export `computeKeyPoolExecutionPlan(activeKeyCount, hostProfile = getOptimalConcurrency(), options = {})` that scales elastically for any `N >= 1` keys without hardcoded low ceilings:
        - `hostMaxWorkers = Math.max(2, Math.min(12, Math.floor((hostProfile.freeMemMb || 1024) / 128), (hostProfile.cpuCount || 4) * 2))`
        - `scoringConcurrency = N <= 1 ? 1 : Math.min(N, hostMaxWorkers, 12)`
        - `slicePacingMs = options.skipLLM ? 0 : (N <= 1 ? 450 : Math.max(40, Math.round(500 / N)))`
        - `hydrationConcurrency = Math.min(10, Math.max(4, scoringConcurrency + 2))`
        - `tailoringConcurrency = Math.max(1, Math.min(N, hostMaxWorkers, 8))`
        - `perAttemptTimeoutMs = 6500`, `scoringMaxTotalMs = 24000`
  </action>
  <verify>node -e "const { computeKeyPoolExecutionPlan } = require('./scripts/engine/adaptive-concurrency'); for (const n of [1,2,3,5,10,20]) console.log(n, computeKeyPoolExecutionPlan(n, { cpuCount: 8, freeMemMb: 4096 }));"</verify>
  <done>`computeKeyPoolExecutionPlan(N)` smoothly scales scoring concurrency (`1→12`), pacing (`450ms→40ms`), hydration (`4→10`), and tailoring concurrency (`1→8`) for any `N` keys within host RAM/CPU limits.</done>
</task>

<task type="auto">
  <name>Wire N-key elastic plan into pipeline.js & jobs.js + abort-safe scoring & stall fast-fail in llm-provider / llm-state-manager</name>
  <files>src/routes/pipeline.js, src/routes/jobs.js, scripts/engine/llm-provider.js, scripts/engine/llm-state-manager.js</files>
  <action>
    - In `src/routes/pipeline.js`:
      - Replace `settingsHelper.getGeminiKeysPool` with `settingsHelper.getActiveGeminiKeys()` and compute `SCORING_CONCURRENCY`, `SLICE_PACING_MS`, and `HYDRATION_CONCURRENCY` via `computeKeyPoolExecutionPlan(activeKeyCount, optimalProfile, { skipLLM: Boolean(overrides.skipLLM) })` (still honoring explicit `overrides`).
      - Log live pool telemetry: `Gemini Key Pool: ${activeKeyCount} active key(s) | Hydration Workers: ${HYDRATION_CONCURRENCY} | Scoring Concurrency: ${SCORING_CONCURRENCY} | Pacing: ${SLICE_PACING_MS}ms`.
      - On scoring `callLLMProvider`, create a per-job `AbortController` linked to the scan `signal` and aborted on timeout, passing `options: { taskType: 'score', maxTotalMs: 24000, timeoutMs: 6500, signal: jobAbortCtrl.signal }`.
    - In `src/routes/jobs.js`:
      - Replace static `MAX_CONCURRENT_LLM_TAILORS = 2` with dynamic `getMaxConcurrentTailors()` backed by `settingsHelper.getActiveGeminiKeys().length` + `computeKeyPoolExecutionPlan(...)` so adding/pausing keys scales tailoring concurrency live without restart.
    - In `scripts/engine/llm-provider.js`:
      - Use `settingsHelper.getActiveGeminiKeys({ quarantinedKeys: _quarantinedInvalidKeyHashes })` as the single key-pool source.
      - Compose `options.signal` with `AbortSignal.timeout(effectiveTimeout)` in `fetch()` via `AbortSignal.any(...)`, bail immediately when `options.signal?.aborted`, and skip cooldown waits that exceed `remainingBudgetMs - 1500`.
      - Bound `maxAttempts` safely to `Math.min(24, Math.max(10, poolKeys.length * 4))`.
    - In `scripts/engine/llm-state-manager.js`:
      - Update `computeKeyHeadroomScore` to penalize currently in-flight keys (`inflight.count > 0`) so concurrent workers fan out 1-per-key across all `N` keys rather than bunching on key #1.
      - In `recordKeyModelError`, track distinct timed-out keys per model in a 60s window; once `>= 2` distinct keys time out on the same model within 60s, apply a 60s pool-wide cooldown on that model so remaining keys (whether `N=3` or `N=20`) fail over immediately to the next healthy tier in <7s.
  </action>
  <verify>node --check src/routes/pipeline.js && node --check src/routes/jobs.js && node --check scripts/engine/llm-provider.js && node --check scripts/engine/llm-state-manager.js</verify>
  <done>All 4 modules use the single N-key elastic plan, fan out 1-per-key across concurrent workers, abort timed-out fetches cleanly, and fast-fail stalled upstream models pool-wide.</done>
</task>

<task type="auto">
  <name>Add Phase 157 N-key QA test suite, run full 26-suite npm test, security audit & rebuild Docker</name>
  <files>tests/test-phase157-multikey-pool-and-scoring-timeout.test.js, package.json, .planning/phases/157/157-SUMMARY.md, .planning/STATE.md</files>
  <action>
    - Create `tests/test-phase157-multikey-pool-and-scoring-timeout.test.js` (sandboxed in `os.tmpdir()`) verifying:
      1. `computeKeyPoolExecutionPlan(N)` scales monotonically across `N = 1, 2, 3, 5, 10, 20` keys while respecting low-RAM host caps.
      2. `getActiveGeminiKeys()` deduplicates keys, ignores paused/masked keys, and respects quarantined invalid keys.
      3. `getNextAvailableKeyAndModel` with `reserve: true` spreads 5 concurrent reservations across 5 distinct keys (1 per key, zero bunching).
      4. `callLLMProvider` aborts immediately on `options.signal` without waiting for timeout, and skips cooldown waits exceeding `maxTotalMs`.
      5. `recordKeyModelError` escalates a model to 60s pool-wide cooldown after 2 distinct keys time out within 60s so keys #3..#10 immediately route to the next tier.
      6. Live `pipeline.js` scan with 3 active keys in sandbox logs `Gemini Key Pool: 3 active key(s)` and `Scoring Concurrency: 3`.
    - Register in `package.json` `npm test` (`26/26` suites).
    - Run `npm test`, `npm run audit:security` (`7/7`), rebuild Docker (`docker compose up -d --build web`), verify `healthy` status & clean logs, and update `157-SUMMARY.md` + `.planning/STATE.md`.
  </action>
  <verify>npm test && npm run audit:security</verify>
  <done>26/26 QA suites pass, 7/7 security audit passes, and live Docker container runs cleanly with N-key elastic scaling.</done>
</task>

## Success Criteria
- [ ] Any number of keys (`1, 2, 3, 5, 10, 20+`) automatically scales scoring concurrency, pacing, hydration workers, and tailoring slots within host RAM/CPU safety bounds.
- [ ] Concurrent requests fan out 1-per-key across idle keys before stacking on busy keys.
- [ ] Timed-out/aborted scoring requests cancel cleanly via `AbortSignal` without leaking background quota, and stalled upstream models fast-fail pool-wide after 2 distinct key timeouts.
- [ ] `26/26` `npm test` + `7/7` `npm run audit:security` + healthy Docker rebuild.

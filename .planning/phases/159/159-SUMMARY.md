# Phase 159 Summary — Precision Micro-Batch AI Scoring (`K=2`/`K=3`), Anti-Bleed JD Grounding & Token-Bucket RPM Pacing

**Status:** ✅ Complete & Verified (2026-12-14)

## Empirical Benchmark Findings
Benchmarked `K = 1, 2, 3, 5` live against Gemini Flash-Lite across 10 JDs (5 multi-industry + 5 same-profession Data/BI Analyst JDs):
- `K = 5`: `+15` to `+20` score drift — rejected.
- `K = 2`: **0.0 score drift (bit-for-bit identical to `K = 1` across all 10 JDs)**, **100% skill recall**, **0 cross-JD bleed**, 2× fewer calls (`60 jobs = 30 calls`, **76 jobs/min** on 3 keys).
- `K = 3`: 0 bleed, 100% recall, minor drift — selected for single-key (`N = 1`) pools to stay under 15 RPM.

## What Was Delivered
1. **Precision Micro-Batch Prompt & Anti-Bleed Grounding (`scripts/engine/llm-provider.js`):**
   - Added `buildBatchScoringPrompt` (XML `<job batch_id="J0">` isolation, candidate profile sent once per micro-batch) and `parseBatchScoringResponse` with deterministic per-job JD grounding (`isSkillGroundedInOwnJd`) that strips any skill not present in that specific job's own JD/title (`0%` cross-JD skill bleed).
   - Extended calm abort-aware RPM wait up to `Math.min(45000, remainingForWait)` so brief RPM rollovers succeed with Gemini instead of dropping to Heuristic.
2. **Sustainable Token-Bucket Pacing & Batch Coalescing (`scripts/engine/adaptive-concurrency.js`):**
   - Added `scoreBatchSize` (`2` for multi-key / `3` for single-key), `batchPacingMs` pinned to 85% of `N × 15 RPM` (`1` key: `4700ms`; `3` keys: `1569ms`; `10` keys: `471ms`), `batchAttemptTimeoutMs = 18000`, `scoringMaxTotalMs = 45000`, and `minBatchFill` coalescing inside `createBoundedHydrationScoringPipeline`.
3. **Sane Stall Recovery & Non-Panic Circuit Breaker (`scripts/engine/llm-state-manager.js`, `src/routes/pipeline.js`):**
   - Cut single-key timeout cooldown from **`300s` → `30s`** (preventing 5-minute key self-bans on a single slow call) while keeping 2-key 60s pool-wide stall escalation.
   - Wired micro-batch scoring into `src/routes/pipeline.js` with per-item fault isolation and restricted the circuit breaker strictly to permanent auth errors (`API_KEY_INVALID`) or total daily RPD exhaustion.

## Verification Results
- **`npm run verify:boot`:** Passed (66 JS files, 6 assets, 7 Express routers).
- **`npm test`:** **27/27** QA suites passed (including `tests/test-phase159-batch-scoring-and-rpm-pacer.test.js` `4/4` proving 5 jobs run in 3 calls `2+2+1` with `5/5` Gemini scores and `0` heuristic fallbacks).
- **`npm run audit:security`:** **7/7** checks passed, **0** npm vulnerabilities.
- **Live Docker (`jobryt-ai-web-1`):** Rebuilt & restarted cleanly, healthy on `http://127.0.0.1:3000/api/health`.

# Phase 126 Summary: Adaptive Multi-Key Quota Scheduler, In-Flight Reservation Race-Condition Fixes & Atomic State Persistence

## Status: ✅ Complete

## Changes Made
1. **Race-Condition Fixes & Headroom-First Scheduler ([scripts/engine/llm-state-manager.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/llm-state-manager.js), [scripts/engine/llm-provider.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/llm-provider.js))**:
   - **In-Flight Reservation Lock (`inFlightMap`)**: `getNextAvailableKeyAndModel(..., { reserve: !model })` synchronously reserves `(keyId, modelId)` slot & `estTokens` in memory before returning, eliminating RPM/TPM double-booking across concurrent `Promise.all` requests; `callLLMProvider` guarantees `releaseInFlight` in a `finally` block.
   - **Headroom-First Balancing**: Fast-paths when 1 key is configured; with 2+ keys, scores each key's remaining `(50% RPM + 35% RPD + 15% TPM)` capacity and rotates among top-headroom keys so fresh keys absorb traffic before heavily-used keys.
   - **Atomic State Writes**: `saveLLMState()` writes to a unique `.tmp` file and atomically renames (`fs.renameSync`, with Windows lock fallback), preventing half-written JSON corruption.
   - **Daily Blacklist Rollover & Cleanup**: `isKeyModelAvailable()` now resets `s.blacklisted = false` and `s.minute_tokens = []` on Pacific midnight rollover; cleared stale working-model blacklists on `key_cf2oylem` in `data/tracking/llm_state.json`.
   - Added `getKeyPoolQuotaSummary()` for pool-level RPM/RPD visibility.
2. **Adaptive Scan Concurrency & Pacing ([src/routes/pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js))**:
   - `SCORING_CONCURRENCY` adapts dynamically (`1` for single-key conservation, `Math.min(activeKeyCount, 4)` for 2+ keys) with adaptive `SLICE_PACING_MS` (`450ms` vs `250ms`).

## Verification Results
- `node --check scripts/engine/llm-state-manager.js scripts/engine/llm-provider.js src/routes/pipeline.js` — Passed
- [tests/test-phase126-adaptive-multi-key-scheduler.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase126-adaptive-multi-key-scheduler.test.js) — **6/6** passed (1-key mode, 3-key headroom balancing, 6-way concurrent race-condition stress test, Gemma 16K TPM concurrent split, midnight rollover reset, atomic state writes)
- [tests/test-phase125-circuit-breaker-recovery.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase125-circuit-breaker-recovery.test.js) — **4/4** passed
- [tests/test-phase123-dual-track-model-routing.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase123-dual-track-model-routing.test.js) — **4/4** passed
- [tests/test-phase122-scoring-transparency.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase122-scoring-transparency.test.js) — **4/4** passed
- [tests/test-phase108-live-model-discovery.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase108-live-model-discovery.test.js) — **3/3** passed
- [tests/test-phase124-jd-card-ux.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase124-jd-card-ux.test.js) — **4/4** passed

# Phase 125 Summary: Self-Recovering RPM Pacing, Half-Open Circuit Breaker & Clean 1-Line Error Reasons

## Status: ✅ Complete

## Changes Made
1. **Exact Retry-Delay Parsing & Working-Model Eviction Guard ([scripts/engine/llm-state-manager.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/llm-state-manager.js))**:
   - Added `parseRetryDelaySeconds(errMsg)` to extract Google's exact `retryDelay` / `retry in Xs` window (`Math.ceil(sec) + 2`, clamped `[5, 60]`) so brief 18s RPM cooldowns unlock right on time instead of waiting 60s.
   - Protected working models (`calls_today > 0` across any key) from global cache eviction on single-key errors; restored `gemini-3.5-flash-lite` in `data/config/live-models-cache.json`.
2. **Wait-Aware Cooldown Pacing ([scripts/engine/llm-provider.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/llm-provider.js))**:
   - When `getNextAvailableKeyAndModel()` returns `selection.waitMs <= 25000` (and `!options.lowLatency`), `callLLMProvider()` waits once for `selection.waitMs` and re-selects a fresh unlocked key/model instead of hammering cooling keys.
3. **Half-Open Auto-Recovering Circuit Breaker & Concise 1-Line Reasons ([src/routes/pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js))**:
   - Replaced the permanent `activeScanLLMFailures >= 8` lockout with a **25s half-open circuit breaker** (`circuitOpenUntil`) that automatically resets and resumes Gemini scoring once the RPM window recovers, and increased per-job scoring timeout to `30s`.
   - Added `formatConciseLLMReason()` to summarize verbose multi-line Google HTTP 429 JSON responses into crisp 1-line reasons (e.g., `HTTP 429 RPM limit on gemini-3.5-flash-lite (retry in 19s)`).

## Verification Results
- `node --check scripts/engine/llm-state-manager.js scripts/engine/llm-provider.js src/routes/pipeline.js` — Passed
- [tests/test-phase125-circuit-breaker-recovery.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase125-circuit-breaker-recovery.test.js) — **4/4** passed
- [tests/test-phase123-dual-track-model-routing.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase123-dual-track-model-routing.test.js) — **4/4** passed
- [tests/test-phase122-scoring-transparency.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase122-scoring-transparency.test.js) — **4/4** passed
- [tests/test-phase108-live-model-discovery.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase108-live-model-discovery.test.js) — **3/3** passed

# Phase 125 Plan: Self-Recovering RPM Pacing, Half-Open Circuit Breaker & Clean 1-Line Error Reasons

1. Update [scripts/engine/llm-state-manager.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/llm-state-manager.js) to parse Google's exact `retryDelay` (`parseRetryDelaySeconds`), avoid globally evicting models that have `calls_today > 0` across any key, and restore `gemini-3.5-flash-lite` in `data/config/live-models-cache.json`.
2. Update [scripts/engine/llm-provider.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/llm-provider.js) to wait once on `selection.waitMs <= 25000` when all keys are in brief RPM cooldown instead of firing rapid 429 retries.
3. Update [src/routes/pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js) with a half-open circuit breaker (`circuitOpenUntil`, 25s cooldown + automatic resume), 30s scoring timeout, and concise 1-line `formatConciseLLMReason`.
4. Create and run [tests/test-phase125-circuit-breaker-recovery.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase125-circuit-breaker-recovery.test.js) along with Phases 123, 122, and 108 suites.

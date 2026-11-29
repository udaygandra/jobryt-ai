# Phase 122 Summary: Transparent AI vs Heuristic Scoring Logs, Reason Telemetry & UI Badges

## Status: ✅ Complete

## Changes Made
1. **Backend Scoring Source & Reason Telemetry ([scripts/engine/node-logic.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/node-logic.js), [src/routes/pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js))**:
   - `runParseScore` now sets `scored_by: 'Gemini'` and `scoring_model` on valid LLM parses, and `scored_by: 'Heuristic'` with explicit `heuristic_reason` (`'LLM provider call failed'` or `'Malformed or unparseable LLM JSON response'`) on fallback.
   - `executePipelineScan` now logs `[Gemini Scoring] Scored "..." at ...: XX/100 match (<model>)` only for Gemini-scored jobs, and `[Heuristic Scoring] "..." at ...: XX/100 — Reason: <reason>` whenever local heuristic fallback runs (timeout, API failure, malformed JSON, circuit breaker, or `skipLLM`).
   - Added `scoredByGemini`, `scoredByHeuristic`, and `heuristicReasons` to `currentScan.stats` (saved in `last_scan_result.json` and included in the finish log), persisted `scored_by`, `scoring_model`, and `heuristic_reason` on each job record, and increased `currentScan.logs` retention from `120` to `300`.
2. **Opportunity Card Scoring Badges ([public/js/opportunities.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js))**:
   - Added a `Gemini` vs `Heuristic` badge pill (`.scoring-engine-badge`) next to the match score badge on every job card, with tooltips showing the Gemini model or heuristic fallback reason (including backward-compatible detection for existing DB rows).
3. **Verification ([tests/test-phase122-scoring-transparency.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase122-scoring-transparency.test.js))**:
   - Added automated tests covering Gemini scoring, malformed JSON fallback, LLM failure fallback, log/stats telemetry, and UI badge contracts.

## Verification Results
- `node --check src/routes/pipeline.js && node --check scripts/engine/node-logic.js && node --check public/js/opportunities.js` — OK
- `node tests/test-phase122-scoring-transparency.test.js` — Passed (`4/4`)
- `node tests/test-phase121-universal-no-hardcoding.test.js` — Passed (`112/112`)
- `node tests/test-multi-country-resumes-matrix.test.js` — Passed (`6/6`)

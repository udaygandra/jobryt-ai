# Phase 128 Summary: Clean User-Facing UI (Remove Internal Gemini/Heuristic & Model Badges)

## Status: ✅ Complete

## Changes Made
1. **Job Card Decluttering & Glued Prefix Fix ([public/js/opportunities.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js))**:
   - Removed the internal `.scoring-engine-badge` (`Gemini` / `Heuristic`) pill from job cards so cards show only the clean `% Match` badge (while retaining full `[Gemini Scoring]` / `[Heuristic Scoring]` backend logs and stats in `last_scan_result.json`).
   - Updated `normalizeRawJobDescription()` to strip glued `"Job DescriptionJob Description..."` prefixes before rendering previews and full descriptions.
2. **Removed Static/Dynamic Model Displays Across All Pages ([public/index.html](file:///c:/Users/udays/Documents/jobryt-ai/public/index.html), [public/js/status.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/status.js), [public/js/settings.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/settings.js))**:
   - Removed `Model: gemini-3.8-flash` (`#metric-model`) from the top header telemetry line beside **Job Search & Resume Copilot**.
   - Removed `Active Model: gemini-3.8-flash` (`#llm-current-model-badge`) from Settings and calibrated flagship RPM pool capacity display to `activeKeys.length * 5`.

## Verification Results
- `node --check public/js/opportunities.js && node --check public/js/status.js && node --check public/js/settings.js` — Passed
- [tests/test-phase122-scoring-transparency.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase122-scoring-transparency.test.js) — **4/4** passed
- [tests/test-phase124-jd-card-ux.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase124-jd-card-ux.test.js) — **4/4** passed
- [tests/test-phase127-zero-flash-jd-and-pwa.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase127-zero-flash-jd-and-pwa.test.js) — **3/3** passed

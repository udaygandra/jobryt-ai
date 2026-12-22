# Phase 158 Summary — Fix `NETWORK_CONCURRENCY is not defined` Scan Regression & Fetch Error Visibility

**Status:** ✅ Complete & Verified (2026-12-14)

## Root Cause & Fix
- **Root Cause:** Phase 157's refactor of `src/routes/pipeline.js` removed `const NETWORK_CONCURRENCY = optimalProfile.networkConcurrency || 16;`, which `fetchAllJobs({ ..., concurrency: NETWORK_CONCURRENCY })` still referenced on line 854. The `catch (fetchErr)` block logged it as a mild warning (`Fetch note: NETWORK_CONCURRENCY is not defined`) and completed the scan in 22ms with `0` jobs.
- **Fix:**
  - Restored `const NETWORK_CONCURRENCY = optimalProfile.networkConcurrency || 16;` in `src/routes/pipeline.js`.
  - Added injectable `overrides.fetchAllJobsFn` for deterministic branch testing and upgraded `catch (fetchErr)` to log `ReferenceError`/`TypeError`/`SyntaxError` at `'error'` level and populate `currentScan.error`.
  - Updated `tests/test-phase157-multikey-pool-and-scoring-timeout.test.js` test #6 to exercise the real `fetchAllJobs` call path and assert valid `concurrency >= 4` with zero `"is not defined"` warnings.

## Verification
- `npm run verify:boot`: Passed (66 JS files, 6 assets, 7 Express routers).
- `test-phase157-multikey-pool-and-scoring-timeout.test.js`: **6/6** passed (including `fetchAllJobs` branch verification).
- `npm run audit:security`: **7/7** passed, **0** vulnerabilities.
- `jobryt-ai-web-1` restarted cleanly with updated `src/routes/pipeline.js`.

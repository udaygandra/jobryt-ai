# Phase 148 Summary: Fix Gemini `HTTP 400 API_KEY_INVALID`, Protect Stored Keys & Honest Diagnostics

**Status:** ✅ Complete & Verified  
**Completed:** 2026-12-12

## Root Cause Fixed
`GET /api/settings` returned redacted `api_keys` (`{ masked, hasKey: true }`, raw `key` stripped), and subsequent `POST /api/settings` preference saves overwrote `data/config/settings.json` with those redacted objects—wiping raw Gemini keys (`key_e3ndne3t`, `key_tnkb3aq3`, `key_rpb1505b`), causing `HTTP 400: API_KEY_INVALID` on every job, which `pipeline.js` misreported as a 25s rate-limit pause.

## Changes Implemented
- **Protected Stored Secrets ([settings-helper.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/core/settings-helper.js), [settings.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/settings.js)):**
  - Stripped `api_keys` from general `POST /api/settings` preference saves.
  - Added `preserveExistingApiKeys()` defense-in-depth guard inside `updateSettings()` so redacted `{ hasKey: true }` or masked (`***`/`...`) payloads can never overwrite real stored keys.
  - Exposed `has_raw_key` and `needs_reentry` in `GET /api/settings/ai-keys`.
- **Invalid-Key Filtering & Quarantine ([llm-provider.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/llm-provider.js)):**
  - Skipped pool entries without valid raw keys (falling back cleanly to `.env` `GEMINI_API_KEY`).
  - Added module-level `_quarantinedInvalidKeyHashes` to quarantine any key returning `API_KEY_INVALID` immediately so valid pool keys serve requests uninterrupted.
- **Honest Diagnostics & Pool Status UI ([pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js), [settings.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/settings.js), [guide.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/guide.js)):**
  - Updated `formatConciseLLMReason()` to report `"Invalid or missing Gemini API key — re-add in Settings → AI Pool"` and stopped tripping the 25s "rate-limited" pause on auth/key errors.
  - Rendered `⚠ RE-ENTER KEY` badge in both Settings and Onboarding Step 1 whenever `k.needs_reentry` is `true` and excluded missing-key entries from active RPM capacity.

## Verification
- Phase 148 unit test passed (verified redacted `updateSettings()` preserves raw keys + honest `API_KEY_INVALID` message).
- `npm test` (`18/18` QA suites) passed with `0` regressions.
- Docker container `jobryt-ai-web-1` rebuilt and verified `(healthy)`.

# Phase 163 Summary: Preference-Aware Smart Deduplication (Waves 1–3 Complete; Wave 4 Browser QA Awaiting Chrome Remote Debugging)

**Status:** Waves 1–3 ✅ Complete & Verified | Wave 4 ⏸️ Awaiting Chrome Remote Debugging Approval  
**Date:** 2026-12-14

## Waves 1–3 Delivered & Verified
- **SQLite Schema Migration v3 (`scripts/core/jobs-db.js`):** Idempotent `ALTER TABLE` migrations adding `pref_hash` & `reason` to `seen_jobs`, and `pref_hash` & `rejection_origin` to `rejected_jobs` (zero breaking changes).
- **Deterministic Preference + Profile Fingerprint (`computeScanPreferenceFingerprint`):** SHA-256 16-hex hash over normalized `{ country_scope, locations, commute_radius_km, work_type, target_titles, score_threshold, profile_role, profile_skills }` (intentionally excluding `freshness_hours`).
- **7-Edge-Case Smart Dedup (`isJobSeen`, `getAllKnownJobIds`, `rejectJob`, `persistScoredSlice`, `src/routes/pipeline.js`):**
  - Within-scan duplicates (`seenThisScan`), `applied_jobs`, `pending_jobs`, and manual `✕ Dismiss` (`user_dismissed`) stay **permanently** deduped across all preference changes.
  - System `auto_rejected` and `post_hydration_drop` entries dedupe under the **same** `scanPrefHash` (for up to 14 days) and automatically **unlock** when the user changes preferences or updates their Master Profile skills (cleaning up stale `rejected_jobs` rows atomically when a job qualifies).
- **Verification:**
  - `tests/test-phase163-preference-aware-dedup.test.js`: **4/4 passed**.
  - Full `npm test`: **31/31 suites passed**.
  - `npm run verify:boot` & `npm run audit:security`: **7/7 passed** (`0` vulnerabilities, Clean-Room IP `[7/7]` clean).
  - Docker `jobryt-ai-web-1`: Rebuilt & live (`dbReady: true`, `promptsReady: true`).

## Wave 4 Status
- **Blocked on Chrome Remote Debugging:** `chrome_devtools` MCP timed out (`context deadline exceeded`). Once Chrome's **"Allow remote debugging?"** dialog is approved (or enabled via `chrome://inspect/#remote-debugging`), Wave 4 will run the full adversarial browser E2E QA audit and publish `163-QA-E2E-BUG-REPORT.md`.

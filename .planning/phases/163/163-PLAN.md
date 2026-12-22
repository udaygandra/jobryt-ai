---
phase: 163
plan: 1
wave: 1
---

# Plan 163: Preference-Aware & Profile-Aware Smart Deduplication (Zero False "Duplicate" Blocking on Settings Change)

## Objective
Fix the cross-scan deduplication blind spot where jobs previously auto-rejected under older Settings (e.g. `Remote Only`, `25 km`, `75+` threshold, older resume) remain permanently blocked as "Duplicates" when the user changes their preferences or updates their Master Profile — while **always** protecting within-scan dedup, `applied_jobs`, `pending_jobs`, and explicit manual `✕ Dismiss` rejections.

## Context
- `scripts/core/jobs-db.js`
- `src/routes/pipeline.js`
- `src/routes/jobs.js`
- `tests/test-phase163-preference-aware-dedup.test.js`

## Tasks

<task type="auto">
  <name>Wave 1: Add Deterministic Preference+Profile Fingerprint & Schema-Safe Preference-Scoped seen_jobs/rejected_jobs in jobs-db.js</name>
  <files>scripts/core/jobs-db.js</files>
  <action>
    1. Add idempotent `ALTER TABLE` migrations in `jobs-db.js` (zero breaking changes on existing SQLite DBs):
       - `seen_jobs`: add `pref_hash TEXT`, `reason TEXT` (`'applied' | 'pending' | 'user_dismissed' | 'auto_rejected' | 'post_hydration_drop'`).
       - `rejected_jobs`: add `pref_hash TEXT`, `rejection_origin TEXT` (`'user_dismissed' | 'auto_rejected'`).
    2. Implement `computeScanPreferenceFingerprint({ settings, profile })`:
       - Deterministic SHA-256 (16-hex) hash over normalized, sorted:
         - `country_scope`, `locations` (lowercased/sorted), `commute_radius_km`, `work_type`, `target_titles` (lowercased/sorted), `score_threshold`, and `profile_skills_hash` (sorted skills + role/headline from Master Profile).
       - Intentionally EXCLUDES `freshness_hours` and UI-only fields (theme, schedule) so changing only freshness or dark mode doesn't unnecessarily invalidate valid auto-rejections, while changing work_type/country/city/radius/roles/threshold/skills cleanly invalidates prior auto-rejections!
    3. Upgrade `isJobSeen(id, currentPrefHash = null, opts = {})`:
       - Backward-compatible: if `currentPrefHash` is omitted, behaves identically to before.
       - When `currentPrefHash` is provided:
         - If `reason` is `'applied'`, `'pending'`, or `'user_dismissed'` → ALWAYS returns `true` (never resurface applied, queued, or manually dismissed jobs).
         - If `reason` is `'auto_rejected'` or `'post_hydration_drop'` (or legacy `NULL`):
           - Returns `true` ONLY if `row.pref_hash === currentPrefHash` AND `seen_at` is within 14 days (auto-expires stale rejections after 14 days in case a role was reposted with updated terms).
           - Returns `false` if `row.pref_hash !== currentPrefHash` (user changed preferences or updated resume!).
    4. Upgrade `rejectOpportunity()` (manual `✕ Dismiss`) to stamp `rejection_origin = 'user_dismissed'` in `rejected_jobs` and `reason = 'user_dismissed'` in `seen_jobs` (`INSERT OR REPLACE`).
    5. Upgrade `getAllKnownJobIds(currentPrefHash = null)` to separate `dismissedIds` (always blocked) from `autoRejectedIds` (only blocked when `pref_hash === currentPrefHash`), and upgrade `persistScoredSlice({ qualified, rejected, seenIds, prefHash, seenReason })` to record `pref_hash` + `reason` (`'pending'` for qualified, `'auto_rejected'` for score-rejected, `'post_hydration_drop'` for hydrated drops) and atomically delete any stale `rejected_jobs` row when a previously auto-rejected job now qualifies!
  </action>
  <verify>node -e "const db = require('./scripts/core/jobs-db'); const h1 = db.computeScanPreferenceFingerprint({ settings: { country_scope: 'CA', locations: ['Toronto'], commute_radius_km: 25, work_type: 'Remote Only', target_titles: ['Data Analyst'], score_threshold: 60 }, profile: { skills: ['SQL'] } }); const h2 = db.computeScanPreferenceFingerprint({ settings: { country_scope: 'CA', locations: ['Toronto'], commute_radius_km: 25, work_type: 'Hybrid & Remote', target_titles: ['Data Analyst'], score_threshold: 60 }, profile: { skills: ['SQL'] } }); console.log({ h1, h2, changed: h1 !== h2 });"</verify>
  <done>Preference+profile fingerprint is deterministic, SQLite schema migrates safely, and manual dismissals / applied / pending are permanently separated from preference-scoped auto-rejections.</done>
</task>

<task type="auto">
  <name>Wave 2: Wire Preference-Aware Dedup into pipeline.js & Add Explicit Telemetry</name>
  <files>src/routes/pipeline.js</files>
  <action>
    1. Compute `scanPrefHash = jobsDb.computeScanPreferenceFingerprint({ settings: { ...settings, country_scope: activeScope, locations: targetLocations, work_type: activeWorkType, target_titles: targetTitles, score_threshold: minThreshold }, profile })` at the start of `executePipelineScan()`.
    2. Pass `scanPrefHash` into `jobsDb.getAllKnownJobIds(scanPrefHash)`, `jobsDb.isJobSeen(key, scanPrefHash)`, and `jobsDb.persistScoredSlice({ ..., prefHash: scanPrefHash })`.
    3. Ensure post-hydration drops persist `seenReason: 'post_hydration_drop'` with `prefHash: scanPrefHash` so if the user later switches `Remote Only` → `Hybrid & Remote`, those hydrated Hybrid jobs are immediately re-evaluated (and their hydrated JD is already cached in `hydrated_jds` for instant speed!).
    4. Keep within-scan `seenThisScan` 100% strict so no job is ever hydrated or scored twice in the same scan.
  </action>
  <verify>node --test tests/test-phase163-preference-aware-dedup.test.js</verify>
  <done>Changing any search preference or resume skills allows previously auto-rejected jobs to be re-evaluated cleanly while never duplicating pending/applied/manually-dismissed jobs.</done>
</task>

<task type="auto">
  <name>Wave 3: Write Exhaustive Edge-Case Regression Suite & Run Full QA + Security + Docker Verification</name>
  <files>tests/test-phase163-preference-aware-dedup.test.js, package.json</files>
  <action>
    1. Create `tests/test-phase163-preference-aware-dedup.test.js` testing all 7 edge cases on an isolated temp SQLite DB:
       - Edge 1: Same preferences → auto-rejected job IS deduped (0 wasted LLM calls).
       - Edge 2: Work Type relaxed (`Remote Only` → `Hybrid & Remote`) → previously post-hydration-dropped Hybrid job is RE-EVALUATED and qualifies!
       - Edge 3: Radius expanded (`25 km` → `50 km`) or new City added → previously rejected job is RE-EVALUATED.
       - Edge 4: Score threshold lowered (`75` → `60`) or Master Profile skills updated → previously score-rejected job is RE-EVALUATED and stale `rejected_jobs` row is cleaned up.
       - Edge 5: Manually dismissed (`rejectOpportunity` / `✕ Dismiss`) → stays PERMANENTLY blocked even after changing preferences!
       - Edge 6: Already in `pending_jobs` or `applied_jobs` → stays PERMANENTLY blocked even after changing preferences (zero duplicate cards!).
       - Edge 7: Within-scan cross-board duplicates (`seenThisScan`) → ALWAYS deduped in the same scan.
    2. Wire into `package.json` `test` script, run `npm test`, `npm run verify:boot`, `npm run audit:security` (`7/7`), and rebuild healthy Docker `web` container.
  </action>
  <verify>npm run verify:boot && npm run audit:security && npm test</verify>
  <done>All 31 QA suites, 7/7 security audit, and healthy Docker rebuild pass with zero regressions.</done>
</task>

<task type="auto">
  <name>Wave 4: Autonomous Adversarial Browser E2E QA Audit & Evidence-Backed Bug/Gap Report</name>
  <files>.planning/phases/163/163-QA-E2E-BUG-REPORT.md</files>
  <action>
    After Waves 1-3 are live in the healthy Docker container (`http://localhost:3000`), invoke the `browser` subagent as an **Adversarial E2E QA Engineer** to test the live UI end-to-end and try to break every flow (without mutating/deleting user's real applied jobs or API keys):
    1. **Cold Reload & Deep-Link Hydration Stress:** Reload `#feed`, `#applied`, `#profile`, `#settings/job-location`, `#settings/job-boards`, `#settings/schedule`, `#settings/ai-connection`, `#guide` — check for empty flashes, lost country/cities, missing loaders, broken layout, or JS console/network errors.
    2. **Find Jobs Facets & Edge Cases:** Exercise `#opp-search-input`, `#opp-board-filter`, `#opp-sort-select` (all 5 sort modes), `#opp-score-filter`, `#opp-worktype-filter` (`Any | Remote | Hybrid | Onsite | Unstated`), `#opp-distance-filter` (`≤ 10/25/50 km`), `Clean Matches Only`, pagination, empty-filter recovery (`Reset Filters`), and rapid double-clicks on `Run Scan` / `Stop Scan`.
    3. **Settings Preference Mutations & Persistence:** Test changing `Workplace Type`, `Distance (km)` (`0 km` edge case), `Country` switch + city search, `Listing Age`, and board toggles — then hard-reload to confirm persistence (and restore original settings at the end!).
    4. **Tailor & Apply Modal Stress:** Open `Apply & Tailor PDF` on a live job, test all modal tabs (Resume / Cover Letter / Q&A & STAR+ / Insights & Diff), `+ Add Skill` confirmation + Undo, inline bullet edit, and DOCX/PDF download endpoints.
    5. **Profile & Custom Paste-JD Negative Cases:** Test invalid/spam/short JD paste validation (`POST /api/pipeline/evaluate-custom`), light/dark theme toggle contrast, and mobile/narrow viewport overflow.
    6. **Capture Evidence & Publish Report:** Collect console errors, failed HTTP requests, visual/UX screenshots, and exact reproduction steps into `.planning/phases/163/163-QA-E2E-BUG-REPORT.md` (and user-facing artifact `phase163-qa-bug-report.md`) prioritized as `P0 / P1 / P2` for Phase 164!
  </action>
  <verify>Test-Path ".planning/phases/163/163-QA-E2E-BUG-REPORT.md"</verify>
  <done>Complete evidence-backed E2E QA bug/gap report with screenshots, console/network audit, and prioritized Phase 164 remediation backlog delivered.</done>
</task>

## Success Criteria
- [ ] Changing `work_type`, `country_scope`, `locations`, `commute_radius_km`, `target_titles`, `score_threshold`, or Master Profile skills automatically unlocks previously auto-rejected jobs for fresh evaluation.
- [ ] Within-scan duplicates, `applied_jobs`, `pending_jobs`, and manual `✕ Dismiss` jobs remain 100% protected across all preference changes.
- [ ] Zero breaking changes to existing SQLite databases (`ALTER TABLE` idempotent migration).
- [ ] All QA suites, `verify:boot`, `audit:security` (`7/7`), and Docker rebuild pass.
- [ ] Autonomous adversarial browser E2E QA audit completed across all pages/flows with evidence-backed bug/gap report in `.planning/phases/163/163-QA-E2E-BUG-REPORT.md`.

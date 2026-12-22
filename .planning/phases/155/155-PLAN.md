---
phase: 155
plan: 1
wave: 1
---

# Plan 155.1: Fix Live Multi-Country Board Context Isolation, Profession-Aware Smart Board Router, HTML Entity Decoding & Fast Gemini Waterfall

## Objective
Resolve all **P0 & P1 live scan, board routing, HTML entity, and Gemini waterfall defects** empirically discovered in the Phase 154 Wave 3 live `profiles\Resume_test` E2E run so every profession and country retrieves authentic, role-matched local jobs rapidly and aborts cleanly on Stop Scan.

## Root Causes Addressed in Wave 1
1. **Stale Module-Level Board Search Context & Unabortable 93s Sweep (`scripts/engine/fetch-all-boards.js`, `scripts/engine/linkedin-guest-scraper.js`):**
   - `fetchLinkedIn` and `fetchAllJobs` relied on module-level search context (`allFetchedJobs` / cached defaults), returning Canadian Data Analyst postings for a US ICU Nurse and an Austrian Hotel Operations Manager, and swept 2,906 jobs across 8 roles for 93s without honoring `AbortSignal` or an early job cap.
2. **Tech-Only Job Boards Queried for Non-Tech Candidates (`scripts/core/country-boards-registry.js`, `scripts/engine/fetch-all-boards.js`):**
   - `Dice` (software/IT-only) was queried during an ICU Registered Nurse scan, wasting bandwidth and polluting discovery queues for non-tech users.
3. **Unescaped HTML Entities in Scraped Employer Metadata (`scripts/engine/job-normalizer.js`):**
   - Scraped company names and titles retained `&amp;`, `&#39;`, `&quot;` (e.g., `"Connor, Clark &amp; Lunn"`), leaking into Job Cards and tailored Cover Letters.
4. **Deprecated 404 Model & Ignored Per-Key Cooldowns in Resume Parsing (`scripts/engine/gemini-models.js`, `scripts/engine/resume-to-profile.js`):**
   - `gemini-2.5-flash` returned HTTP 404 on every run, and `parseResume` did not consult per-key 300s stall/429 cooldowns or fall back to `local-resume-extractor.js` on transient DNS/503 failures—wasting 60–90s per resume upload.

## Context
- `scripts/engine/fetch-all-boards.js`
- `scripts/engine/linkedin-guest-scraper.js`
- `scripts/core/country-boards-registry.js`
- `scripts/engine/job-normalizer.js`
- `scripts/engine/gemini-models.js`
- `scripts/engine/resume-to-profile.js`

## Tasks

<task type="auto">
  <name>Fix Explicit Per-Call Board Context, AbortSignal Early-Stop, Profession-Aware Board Routing & HTML Entity Decoding</name>
  <files>
    scripts/engine/fetch-all-boards.js
    scripts/engine/linkedin-guest-scraper.js
    scripts/core/country-boards-registry.js
    scripts/engine/job-normalizer.js
  </files>
  <action>
    1. **Explicit Per-Call Search Context & `AbortSignal` / `maxJobs` Early-Stop (`fetch-all-boards.js`, `linkedin-guest-scraper.js`):**
       - Ensure `fetchLinkedIn(role, location, opts)` and `fetchAllJobs(opts)` strictly use the passed `role`, `location`, `countryScope`, `signal`, and optional `maxJobs` cap (never leaking stale module-level search context from prior runs!).
       - Return fetched job arrays directly (while keeping backwards-compatible `allFetchedJobs` population) and short-circuit board loops immediately when `signal?.aborted` or `maxJobs` is reached.
    2. **Profession-Aware Smart Board Router (`country-boards-registry.js`, `fetch-all-boards.js`):**
       - Tag each board in `country-boards-registry.js` with `domain_scope` (`'all'` vs `'tech_only'`).
       - Add a clean profession-classifier helper `isTechTargetProfile(targetRoles)` (checking whether any target role belongs to software/data/IT/cybersecurity) and automatically skip `tech_only` boards (`Dice`, dev-only remote feeds) when the candidate's target roles are non-tech (Nursing, Healthcare, Finance, Hospitality, Trades, Legal, Supply Chain, Education).
    3. **Universal HTML Entity Normalization (`job-normalizer.js`):**
       - Decode HTML entities (`&amp;` → `&`, `&#39;`/`&apos;` → `'`, `&quot;` → `"`, `&nbsp;` → space) on `title`, `company`, and `location` during ingestion normalization so raw entities never appear on Job Cards or Cover Letters.
  </action>
  <verify>
    Run targeted unit & live board assertions verifying:
    - `fetchLinkedIn('Critical Care Registered Nurse', 'Raleigh, NC, United States')` queries Raleigh ICU Nurse roles (never stale Canadian Data Analyst jobs).
    - `getEnabledBoardsForCountry('US', { targetRoles: ['ICU Registered Nurse'] })` excludes `Dice` while `targetRoles: ['Software Engineer']` includes `Dice`.
    - `normalizeJob({ company: 'Connor, Clark &amp; Lunn' })` outputs `'Connor, Clark & Lunn'`.
    - `AbortSignal` stops `fetchAllJobs` in `< 1s`.
  </verify>
  <done>
    Multi-country board ingestion is context-isolated, immediately abortable, profession-aware (zero tech-only board waste for non-tech users), and HTML-entity clean.
  </done>
</task>

<task type="auto">
  <name>Evict Deprecated 404 Models, Honor Per-Key Cooldowns & Add Offline Resume-Parser Fallback</name>
  <files>
    scripts/engine/gemini-models.js
    scripts/engine/resume-to-profile.js
  </files>
  <action>
    1. **Clean Active Waterfall (`gemini-models.js`):**
       - Remove deprecated HTTP 404 model `gemini-2.5-flash` from `GEMINI_WATERFALL` (and prioritize reliable high-RPD tiers cleanly so bulk parsing/scoring doesn't waste 4 consecutive stalls before succeeding).
    2. **Per-Key Cooldown Awareness & Zero-Crash Offline Fallback (`resume-to-profile.js`):**
       - Check per-key cooldown/blacklist state (`isKeyModelAvailable`) before calling `fetch()` in `executeWaterfall` so already-blocked/429/stalled models are skipped in `0 ms`.
       - If all Gemini tiers fail due to DNS/503/429/network outage during `parseResume`, automatically fall back to `extractResumeLocallyFromText` (from `local-resume-extractor.js`) with a clear warning log instead of crashing resume upload!
  </action>
  <verify>
    Test `parseResume` with a simulated network/429 failure verifying zero crash + valid structured fallback profile from `local-resume-extractor.js`, and verify `GEMINI_WATERFALL` contains zero deprecated 404 models.
  </verify>
  <done>
    Resume parsing skips cooled-down/deprecated models in 0 ms and gracefully degrades to local extraction when offline or rate-limited.
  </done>
</task>

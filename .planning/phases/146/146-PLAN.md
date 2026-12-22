---
phase: 146
plan: 1
wave: 1
depends_on: []
---

# Plan 146.1: P0 Foundation — Data/Env Isolation, Scan Watchdog & Universal Structural Resume Parser

## Objective
Resolve all **P0 foundational blockers** uncovered in Phase 145 (`GAP-01`, `GAP-02`, `GAP-03`, `GAP-04`, `GAP-06`) using **100% algorithmic, domain-agnostic, zero-hardcoding logic** so that:
1. All runtime file I/O (`settings.json`, `last_scan_result.json`, `cache/*`, `.env`) strictly honors `DATA_DIR` and `ENV_FILE`, and `fresh_start` leaves zero cache residue while aborting any active scan.
2. Scans can never permanently wedge in `HTTP 409 already_running` thanks to an automatic watchdog timeout + reset abort hook.
3. The heuristic resume parser achieves `20/20` HTTP `200` uploads, `20/20` clean non-URL `contact.location` + accurate `country_scope` auto-detection, `20/20` non-zero skill/certification/education extraction across diverse global headings, and `0/20` post-nominal credential leaks in `profile.name`.

## Context
- `.planning/phases/145/145-GLOBAL-20RESUME-GAP-REPORT.md`
- `scripts/engine/node-logic.js`
- `src/routes/pipeline.js`
- `src/routes/settings.js`
- `scripts/engine/local-resume-extractor.js`
- `scripts/core/geo-helper.js`

## Tasks

<task type="auto">
  <name>Enforce DATA_DIR/ENV_FILE Isolation, Complete fresh_start Cleanup & Add activeScanState Watchdog</name>
  <files>
    scripts/engine/node-logic.js
    src/routes/pipeline.js
    src/routes/settings.js
  </files>
  <action>
    1. In `scripts/engine/node-logic.js` (lines ~265-275 and any other `settings.json` / `master-profile.json` path resolver):
       - Resolve `dataDir` via `process.env.DATA_DIR || (fs.existsSync('/data/config/settings.json') ? '/data' : path.join(__dirname, '..', '..', 'data'))` so `getSettings()`, `saveSettings()`, and `syncProfileToSettings()` NEVER touch `process.cwd()/data/config/settings.json` when `DATA_DIR` is set.
    2. In `src/routes/pipeline.js` (lines ~58-75, ~155-260, ~735-755):
       - Resolve `last_scan_result.json` using `process.env.TEST_LAST_SCAN_FILE || path.join(getDataDir(), 'tracking', 'last_scan_result.json')` instead of `process.cwd()/data/...`.
       - Export an `abortActiveScan(reason)` helper and add a configurable stale-scan watchdog (`SCAN_WATCHDOG_MS`, default `5 * 60 * 1000`): if `activeScanState.status === 'running'` exceeds the watchdog threshold, automatically call `abortController.abort()`, mark `status = 'timed_out'`, persist `last_scan_result.json`, and allow the new scan to start cleanly instead of returning `409` forever.
    3. In `src/routes/settings.js` (lines ~317-385 and all `.env` read/write helpers):
       - Route all `.env` reads/writes through a single `getEnvFilePath()` helper honoring `process.env.ENV_FILE || path.join(rootDir, '.env')`.
       - During `action === 'fresh_start'`:
         a. Call `abortActiveScan('fresh_start_reset')` before wiping data.
         b. Delete ALL files inside `path.join(dataDir, 'cache')` (including `adzuna_loc_idx.json`, `adzuna_role_idx.json`, and any other cached index files).
         c. Reset `settings.json` inside `dataDir` (not root `data/`).
  </action>
  <verify>
    Run a targeted Node integration check with `DATA_DIR=<tmp>` and `ENV_FILE=<tmp>/.env` verifying:
    1. `syncProfileToSettings` writes ONLY to `<tmp>/config/settings.json` and leaves repo `data/config/settings.json` SHA-256 unchanged.
    2. `POST /api/settings/reset` (`fresh_start`) aborts a simulated running scan, clears `<tmp>/cache/*` to 0 files, and leaves repo `.env` SHA-256 unchanged.
    3. A scan older than `SCAN_WATCHDOG_MS` auto-recovers instead of returning `409`.
  </verify>
  <done>
    - Zero files outside `DATA_DIR` or `ENV_FILE` are touched during sandboxed operations or `fresh_start`.
    - `cache/` has `0` leftover files after `fresh_start`.
    - Stale `activeScanState` auto-recovers and `fresh_start` aborts active scans cleanly.
  </done>
</task>

<task type="auto">
  <name>Universal Head-Noun Section Classifier, Postal-Safe Location/Country Extractor & Post-Nominal Name Stripper</name>
  <files>
    scripts/engine/local-resume-extractor.js
    scripts/core/geo-helper.js
  </files>
  <action>
    1. **Universal Head-Noun Stem Section Classification** (`scripts/engine/local-resume-extractor.js:521-536`):
       - Replace closed heading enumerations with an algorithmic classifier for short standalone heading lines (`<= 8` words, no date ranges, no sentence-ending period, not a bullet):
         - `experience`: matches any domain-prefixed or standalone experience/employment heading containing `\b(experience|employment|career\s+history|work\s+history|positions\s+held|internships)\b` (routing `volunteer experience` to `other`).
         - `skills`: matches any heading containing `\b(skills?|competenc(?:y|ies)|tech(?:nical)?\s*stack|stack|proficienc(?:y|ies)|capabilities|expertise|tools|systems)\b` — when the heading also mentions `languages`, inspect lines inside the block to route spoken-language entries (`English (Native)`, `German (C1)`, `Languages: ...`) to `profile.languages` while keeping domain/technical skills in `profile.skills`.
         - `certifications`: matches any heading containing `\b(certif(?:ication|icate)s?|licen[sc](?:e|es|ure)|registrations?|qualifications?|credentials?|tickets?|clearances?|accreditations?)\b` (excluding `academic qualifications` which stays in `education`).
         - `education`: matches any heading containing `\b(education|academic|degrees?|schooling|vocational\s+training)\b` (preventing `EDUCATION & VOCATIONAL TRAINING` from bleeding into `experience`).
       - Keep **zero hardcoded resume-specific titles or company names**; rely purely on universal head-noun stems and structural heading features.
    2. **Postal-Code-Safe, URL-Immune `contact.location` & Multi-Signal `country_scope`** (`scripts/engine/local-resume-extractor.js:612-631` & `scripts/core/geo-helper.js`):
       - Explicitly reject any segment containing a URL, domain, or social handle (`/(?:linkedin\.com|github\.com|gitlab\.com|https?:\/\/|www\.|\/in\/|\b[a-z0-9-]+\.(?:com|org|net|io|dev|co)\/)/i`) from location candidates.
       - Reject phone segments via phone-pattern detection (leading `+` or `>= 7` digits across the segment), NOT `/\d{3}/`. Strip trailing international postal codes (US ZIP `27601`, CA `B3J 1S9`, UK `M2 5DB`, BR `80420-090`, JP `530-0001`, EU 4–5 digit codes) when testing city/region patterns so real cities with postal codes are always recognized.
       - Enhance `detectTargetCountryScope` (or caller in `resume-to-profile.js` / `local-resume-extractor.js`) with a universal fallback hierarchy: (a) clean `contact.location` + `experience[0].location`, (b) international E.164 phone country calling code (`+44`, `+49`, `+61`, `+33`, `+91`, `+31`, `+971`, `+65`, `+81`, `+55`, `+39`, `+48`, `+27`, `+43`, `+64`, `+52`, `+351`, etc.), (c) email ccTLD (`.uk`, `.de`, `.au`, `.fr`, `.in`, `.nl`, `.ae`, `.sg`, `.jp`, `.br`, `.it`, `.pl`, `.za`, `.at`, `.nz`, `.mx`, `.pt`, `.ca`).
    3. **Algorithmic Post-Nominal Credential Stripping** (`scripts/engine/local-resume-extractor.js:561-587`):
       - When `profile.name` contains a comma followed by short post-nominal tokens (degrees, charters, licenses, honors like `BSN, RN, CCRN`, `ACA`, `P.Eng., PMP`, `M.Sc.`, `BSc (Hons), MAusIMM`, `PharmD`, `B.Sc., SOE`, `M.Eng.`, `Eng. Agr.`, `B.Tech, CCNP`, `BA, CHA`, `BSc`, `Ing. Ind.`):
       - Detect structurally via token shape (comma-delimited trailing tokens where each token is `<= 14` chars and contains uppercase abbreviations, dots, or parenthesized honors `(Hons)` — NOT a `Last, First` single-word capitalized name) and move them into `profile.credentials` (array of strings), leaving `profile.name` clean.
  </action>
  <verify>
    Run a deterministic parser verification script across ALL 20 `.docx` files in `profiles/Resume_test/` asserting:
    - `20/20` parse with `experience.length >= 2` (including Resume 19 `SALES EXPERIENCE` and Resume 16 `EDUCATION & VOCATIONAL TRAINING`).
    - `20/20` have `skills.length > 0` and `education.length >= 1`.
    - `20/20` have non-URL `contact.location` (`!/linkedin\.com/i.test(loc)`).
    - `20/20` detect the exact expected `country_scope` (no wrong `US` fallback).
    - `0/20` have post-nominal credentials leaked into `profile.name`.
  </verify>
  <done>
    All 5 assertions pass 20/20 on the diverse global resume corpus with zero hardcoded persona/city/skill lists.
  </done>
</task>

## Success Criteria
- [ ] **Zero-Regression Gate (Wave 1):** All existing repository QA suites (`18/18`) pass immediately after Wave 1 changes with `0` regressions before Wave 2 begins.
- [ ] `DATA_DIR` and `ENV_FILE` isolation verified with zero mutation to repo `data/config/settings.json` or `.env`.
- [ ] `activeScanState` watchdog and `fresh_start` abort + `cache/` cleanup verified.
- [ ] `20/20` global `.docx` resumes in `profiles/Resume_test/` parse cleanly with non-zero skills, clean names, clean locations, and exact country scopes.

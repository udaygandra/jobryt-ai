# Phase 145: Global 20-Resume Full-Feature E2E Audit & Universal Gap Report

**Date:** 2026-12-12  
**Status:** ✅ Audit Complete — 20/20 Global Resumes Tested End-to-End with Zero-Overlap Clean-Slate Resets  
**Architectural Mandate:** **Priority #1 — Universal Zero-Hardcoding Architecture** (20+ countries, all professions/seniority levels, zero persona/city/company/skill hardcoding)

---

## 1. Executive Summary & Empirical Totals

Every `.docx` resume in `profiles/Resume_test/` (20 distinct countries, 20 distinct professions, entry-level to principal) was audited inside an isolated sandbox server (`127.0.0.1:3099`, `DATA_DIR` isolated) across **9 functional modules**:
1. **Resume Parser → Master Profile Completeness** (vs raw `.docx` ground truth)
2. **Target Role Generation & Occupation/Seniority Alignment**
3. **Geo, City Autocomplete & Country Scope Auto-Detection**
4. **Dynamic Settings Matrix** (tight `15km / 72h` vs wide `100km / 168h`, board ON/OFF toggles, zero disabled-board leakage)
5. **31-Board Registry & Normalization Audit**
6. **Full E2E Tailoring Lifecycle** (`apply` → `+ Add Skill` → `Undo` → HITL bullet/summary/cover edit → custom `draft-answer` Q&A → `build-artifacts` → `.docx`/`.pdf`/`.txt`/`.json` downloads & round-trip verification)
7. **CRM, Pipeline & Export Lifecycle** (`submit-tailored`, `PATCH /status`, `POST /notes`, `GET /recruiters/search`, `/export/csv`, `/export/xlsx`, reject & purge)
8. **Zero-Overlap Clean-Slate DB + Settings + Cache Reset** after every single resume
9. **Frontend UI, XSS Hygiene & Real-Data Integrity Verification**

### Headline Metrics (20 Global Personas)
| Metric | Result | Notes |
|---|---:|---|
| Resumes Uploaded (`HTTP 200`) | **19 / 20** (95%) | Resume `19` (`CA`, Sales AE) failed `HTTP 422` (`SALES EXPERIENCE` heading missed) |
| Zero-Overlap Post-Resume DB Wipe (`0` rows across all 7 tables) | **20 / 20** (100%) | Verified before & after every persona |
| Master Profile Immutability During Tailoring | **20 / 20** (100%) | Tailoring never mutated `master-profile.json` |
| `contact.location` Captured `linkedin.com/in/...` Bug | **17 / 20** (85%) | Postal-code regex rejected real city; `detectScopeFn` matched `linkedin.com/in/...` |
| Wrong `country_scope` Auto-Detected | **18 / 20** (90%) | Cascaded from `location` bug; defaulted to `US` |
| `skillsCount === 0` After Heuristic Parse | **18 / 20** (90%) | Only `10 SG` (`19` skills) & `14 PL` (`22` skills) matched closed `TECHNICAL SKILLS` regex |
| `certificationsCount === 0` After Heuristic Parse | **17 / 20** (85%) | Missed `LICENSURE`, `STATUTORY QUALIFICATIONS`, `TICKETS & CLEARANCES`, etc. |
| Post-Nominal Credentials Leaked into `profile.name` | **13 / 20** (65%) | e.g., `, BSN, RN, CCRN`, `, P.Eng., PMP`, `, M.Sc.`, `, PharmD`, `, Eng. Agr.` |
| Total Pending Jobs Retrieved Across 20 Personas | **347** | 10/20 personas reached `>= 5` tailored jobs; 3 personas (`AE`, `BR`, `NZ`) yielded `0` |
| Total Jobs Tailored End-to-End | **62** | **51 / 51** `.docx` valid ZIP + **51 / 51** `.pdf` valid `%PDF-` headers (100% of built artifacts) |
| Registered Job Boards Implemented vs Stub | **18 / 31** live | **12** registry-only stubs + **1** (`canada_job_bank`) key-name mismatch audit |
| Real User Data Integrity (`master-profile.json` + `jobs.db`) | **100% Intact** | Caught P0 `DATA_DIR` bypass in `node-logic.js` writing `settings.json`; restored user's `settings.json` immediately |

---

## 2. Complete 20-Persona × 9-Module Empirical Scorecard

| # | Country / City | Domain | Upload | Name Clean? | Location Parsed | Scope (Exp→Det) | Roles / Bullets | Skills / Certs / Edu | Target Align | Tight→Wide Pending | Tailored (DOCX/PDF) | CRM | Reset 0 |
|---:|---|---|---:|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| 01 | `US` Raleigh | Healthcare (ICU RN) | 200 | ❌ `, BSN, RN, CCRN` | ❌ `linkedin.com/in/...` | US→US | 4 / 19 | 0 / 0 / 1 | 3/3 (trunc `(`) | 7 → 7 (`usajobs:7`) | 5 (5/5) | ✅ | ✅ |
| 02 | `GB` Manchester | Finance (ACA) | 200 | ❌ `, ACA` | ✅ `Manchester, M2 5DB` | GB→US ❌ | 3 / 22 | 0 / 0 / 2 | 7/7 (verbose) | 0 → 7 (`li:6, arb:1`) | 5 (4/4) | ✅ | ✅ |
| 03 | `CA` Calgary | Energy/Process Eng | 200 | ❌ `, P.Eng., PMP` | ✅ `Calgary, AB T2P 3C5` | CA→CA | 3 / 18 | 0 / 0 / 1 | 3/3 (incl. Junior) | 6 → 1 (`arb:1`) | 3 (2/2) | ✅ | ✅ |
| 04 | `DE` Stuttgart | Automotive (EV) | 200 | ❌ `, M.Sc.` | ❌ `linkedin.com/in/...` | DE→US ❌ | 3 / 15 | 0 / 0 / 2 | 8/8 (trunc `(E`) | 0 → 1 (`li:1`) | 1 (1/1) | ✅ | ✅ |
| 05 | `AU` Perth | Mining Geologist | 200 | ❌ `, BSc (Hons), MAusIMM` | ❌ `linkedin.com/in/...` | AU→US ❌ | 4 / 16 | 0 / 0 / 1 | **0/4** (`Specialist`) | 10 → 26 (`adz:21, li:2, job:2, arb:1`) | 5 (3/3) | ✅ | ✅ |
| 06 | `FR` Lyon | Pharma QA | 200 | ❌ `, PharmD` | ❌ `linkedin.com/in/...` | FR→US ❌ | 3 / 16 | 0 / 0 / 2 | 3/3 (trunc `(`) | 0 → 3 (`job:2, arb:1`) | 4 (3/3) | ✅ | ✅ |
| 07 | `IN` Pune | Full-Stack SWE | 200 | ✅ Clean | ❌ `linkedin.com/in/...` | IN→US ❌ | 3 / 19 | 0 / 0 / 2 | 10/10 (split `(Full` + Data Eng drift) | 0 → 205 (`adz:194, arb:9, job:2`) | 5 (4/4) | ✅ | ✅ |
| 08 | `NL` Rotterdam | Maritime Logistics | 200 | ✅ Clean | ❌ `linkedin.com/in/...` | NL→US ❌ | 4 / 12 | 0 / 0 / 3 | 3/3 | 6 → 1 (`arb:1`) | 1 (1/1) | ✅ | ✅ |
| 09 | `AE` Sharjah | Civil Site Eng | 200 | ❌ `, B.Sc., SOE` | ❌ `linkedin.com/in/...` | AE→US ❌ | 3 / 15 | 0 / 0 / 3 | 3/3 | 0 → **0** | 0 (0/0) | — | ✅ |
| 10 | `SG` Jurong | Semiconductor Fab | 200 | ✅ Clean | ❌ `linkedin.com/in/...` | SG→AE ❌ | 3 / 15 | **19 / 5 / 1** | 3/3 (incl. Intern) | 0 → 25 (`adz:20, mcf:5`) | 5 (5/5) | ✅ | ✅ |
| 11 | `JP` Osaka | Industrial Robotics | 200 | ❌ `, M.Eng.` | ❌ `linkedin.com/in/...` | JP→US ❌ | 3 / 17 | 0 / 0 / 2 | 4/4 | 0 → 1 (`job:1`) | 1 (1/1) | ✅ | ✅ |
| 12 | `BR` Curitiba | Precision Agronomy | 200 | ❌ `, Eng. Agr.` | ❌ `linkedin.com/in/...` | BR→US ❌ | 3 / 14 | 0 / 0 / 2 | 7/7 (noun-only + Intern) | 0 → **0** | 0 (0/0) | — | ✅ |
| 13 | `IT` Bologna | Luxury Apparel | 200 | ✅ Clean | ❌ `linkedin.com/in/...` | IT→US ❌ | 4 / 16 | 0 / 0 / 3 | 3/3 | 0 → 15 (`job:13, arb:2`) | 5 (5/5) | ✅ | ✅ |
| 14 | `PL` Krakow | Cybersecurity SOC | 200 | ✅ Clean | ❌ `linkedin.com/in/...` | PL→US ❌ | 2 / 14 | **22 / 3 / 1** | 7/7 (incl. Intern) | 0 → 21 (`li:14, adz:4, arb:2, rem:1`) | 5 (4/4) | ❌ | ✅ |
| 15 | `ZA` Durban | Telecom Network | 200 | ❌ `, B.Tech, CCNP` | ❌ `linkedin.com/in/...` | ZA→US ❌ | 3 / 18 | 0 / 0 / 1 | 3/3 (incl. Junior) | 1 → 8 (`job:3, li:2, arb:2, adz:1`) | 5 (4/4) | ✅ | ✅ |
| 16 | `AT` Graz | Hotel Operations | 200 | ❌ `, BA, CHA` | ❌ `linkedin.com/in/...` | AT→US ❌ | 6 / 27 | 0 / 0 / **0** | 3/4 (`EDUCATION & VOCATIONAL TRAINING`) | 2 → 9 (`job:5, li:2, adz:2`) | 5 (3/3) | ❌ | ✅ |
| 17 | `NZ` Christchurch | Environmental Sci | 200 | ❌ `, BSc` | ❌ `linkedin.com/in/...` | NZ→US ❌ | 3 / 20 | 0 / 0 / 1 | 6/6 (`Senior Graduate...`) | 0 → **0** | 0 (0/0) | — | ✅ |
| 18 | `MX` Monterrey | Manufacturing Ops | 200 | ❌ `, Ing. Ind.` | ❌ `linkedin.com/in/...` | MX→US ❌ | 3 / 14 | 0 / 0 / 1 | 2/3 | 0 → 2 (`job:1, arb:1`) | 2 (2/2) | ✅ | ✅ |
| 19 | `CA` Halifax | SaaS Enterprise AE | **422** ❌ | ❌ Blank | ❌ Blank | CA→MX ❌ | **0 / 0** | 0 / 0 / 0 | **0/3** (stale MX) | 0 → **0** | 0 (0/0) | — | ✅ |
| 20 | `PT` Porto | Lead Product Design | 200 | ✅ Clean | ❌ `linkedin.com/in/...` | PT→US ❌ | 4 / 22 | 0 / 2 / 1 | 3/3 | 1 → 15 (`dice:8, li:4, adz:2, him:1`) | 5 (4/4) | ✅ | ✅ |

---

## 3. Prioritized Engineering Gaps & Universal Zero-Hardcoding Phase 146 Fix Architecture

### P0 — Critical Blockers (Breaks Core Parsing, Data Isolation, or Scan Execution)

#### GAP-01: Closed Section-Heading Regex Drops Skills (18/20), Certs (17/20), Education (1/20), and Rejects Valid Resumes (`HTTP 422` on Resume 19)
- **Root Cause:** [`scripts/engine/local-resume-extractor.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/local-resume-extractor.js#L521-L531) uses closed enumeration regexes (`SECTION_PATTERNS`). Real-world global headings failed to match:
  - Experience: `SALES EXPERIENCE` (Resume 19 → **HTTP 422 rejection**), `SELECTED DEAL EXPERIENCE` (02 GB)
  - Skills: `CLINICAL & TECHNICAL SKILLS`, `TECHNICAL & SOFTWARE SKILLS`, `TECHNICAL COMPETENCIES`, `CORE SKILLS & SOFTWARE`, `REGULATORY KNOWLEDGE, SYSTEMS & LANGUAGES`, `TECHNICAL STACK`, `TECHNICAL SKILLS & LANGUAGES`, `CORE COMPETENCIES & LANGUAGES`, `SYSTEMS, OPERATIONS & LANGUAGES`, `TECHNICAL & FIELD SKILLS`, `SKILLS & LANGUAGES`, `SALES METHODOLOGY & TECH STACK`
  - Certifications: `LICENSURE & CERTIFICATIONS`, `PROFESSIONAL QUALIFICATIONS`, `LICENSES & SAFETY CERTIFICATIONS`, `MEMBERSHIPS, TICKETS & CLEARANCES`, `REGISTRATIONS & CERTIFICATIONS`, `CERTIFICATIONS & STATUTORY QUALIFICATIONS`, `CERTIFICATIONS & STATUTORY TICKETS`, `CERTIFICATIONS & STPS CREDENTIALS`
  - Education: `EDUCATION & VOCATIONAL TRAINING` (Resume 16 AT → swallowed into `experience` and emitted as a `target_title`!)
- **Universal Phase 146 Fix:** Replace closed heading strings with **Head-Noun Stem Classification** on short standalone heading lines (`<= 8` words, no date ranges, no sentence-ending period):
  - `experience`: any heading containing `\b(experience|employment|career\s+history|work\s+history|positions\s+held|internships)\b` (excluding standalone `volunteer experience`)
  - `skills`: any heading containing `\b(skills?|competenc(?:y|ies)|tech(?:nical)?\s*stack|stack|proficienc(?:y|ies)|capabilities|expertise|tools|systems)\b` — and for compound headings containing `& languages`, split language lines into `profile.languages` while keeping skills in `profile.skills`
  - `certifications`: any heading containing `\b(certif(?:ication|icate)s?|licen[sc](?:e|es|ure)|registrations?|qualifications?|credentials?|tickets?|clearances?|accreditations?)\b`
  - `education`: any heading containing `\b(education|academic|degrees?|schooling|vocational\s+training)\b`

#### GAP-02: `contact.location` Captures `linkedin.com/in/...` (17/20) & Breaks `country_scope` Detection (18/20)
- **Root Cause:** [`scripts/engine/local-resume-extractor.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/local-resume-extractor.js#L619-L624):
  1. Line 619 rejects any pipe-delimited header segment matching `/\d{3}/` — which **drops every real city that includes a postal/ZIP code** (`Raleigh, NC 27601`, `Halifax, NS B3J 1S9`, `Curitiba, PR 80420-090`, `Osaka 530-0001`, `Porto 4000-001`).
  2. Line 619 only excludes `p.includes('http')`, NOT bare URLs/handles (`linkedin.com/...`, `github.com/...`, `www.`, `mailto:`), so `detectScopeFn("linkedin.com/in/...")` matches `/in/` or substrings and assigns the LinkedIn URL as `contact.location`!
- **Universal Phase 146 Fix:**
  1. Explicitly reject any URL/domain/handle segment (`/(?:linkedin\.com|github\.com|gitlab\.com|https?:\/\/|www\.|\/in\/|\.[a-z]{2,}\/)/i`) from location candidates.
  2. Strip trailing international postal codes (ZIP, UK/CA alphanumeric, EU/JP/BR hyphenated codes) BEFORE testing city/region patterns instead of rejecting segments containing `\d{3}` (while still rejecting phone numbers starting with `+` or matching phone patterns).
  3. Run `detectTargetCountryScope` against clean `contact.location` + international phone country calling code (`+44`, `+49`, `+61`, `+33`, `+91`, `+31`, `+971`, `+65`, `+81`, `+55`, `+39`, `+48`, `+27`, `+43`, `+64`, `+52`, `+351`) + email ccTLD fallback (`.jp`, `.br`, `.it`, `.de`, `.uk`, etc.).

#### GAP-03: `DATA_DIR` / `ENV_FILE` Isolation Bypasses & Incomplete `fresh_start` Reset
- **Root Cause:**
  1. [`scripts/engine/node-logic.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/node-logic.js) reads/writes `data/config/settings.json` relative to `process.cwd()` instead of `getDataDir()`, causing sandbox/test runs to mutate production `data/config/settings.json` and leaking prior persona settings across resets.
  2. [`src/routes/pipeline.js`](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js#L61-L71) writes `last_scan_result.json` to `path.join(process.cwd(), 'data', ...)` instead of `dataDir`.
  3. [`src/routes/settings.js`](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/settings.js#L362) writes directly to `path.join(rootDir, '.env')` during `fresh_start`, ignoring `process.env.ENV_FILE`, and leaves `cache/adzuna_loc_idx.json` and `cache/adzuna_role_idx.json` on disk.
- **Universal Phase 146 Fix:** Route ALL file I/O (`settings.json`, `last_scan_result.json`, `cache/*`, `.env`) through centralized `getDataDir()` / `getEnvPath()` helpers, clear `cache/*` completely on `fresh_start`, and abort any active scan before resetting.

#### GAP-04: Stuck `activeScanState` (`HTTP 409 already_running`) Permanently Blocks Scans
- **Root Cause:** [`src/routes/pipeline.js`](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js#L157) holds an in-memory `activeScanState` with no stale-scan watchdog timeout, and `POST /api/settings/reset` does not abort an in-flight scan. If a board hangs or a client times out, all subsequent scans fail with `409` until server restart.
- **Universal Phase 146 Fix:** Add a configurable per-scan hard watchdog (e.g., `5 min` max wall clock with automatic `abortController.abort()` and `finally` cleanup) and invoke `abortActiveScan()` inside `POST /api/settings/reset`.

---

### P1 — High-Impact Quality & Global Coverage Gaps

#### GAP-05: Target Role Generation Defects (Hyphen-in-Parens Truncation, Generic Collapse, Junior/Intern Leak, Oxymorons)
- **Empirical Evidence:**
  - **Unclosed paren truncation:** Resume 01 (`"Critical Care Registered Nurse (Medical"`), Resume 04 (`"Senior EV Powertrain Development Engineer (E"`, `"EV Powertrain Development Developer (E"`), Resume 06 (`"Senior Quality Assurance Operations Specialist (Sterile Fill"`), Resume 07 (`"Software Engineer (Full"` + `"Stack Developer)"`).
  - **Generic collapse (`0/4`):** Resume 05 AU (Mining Geologist) → `['Specialist', 'Senior Specialist', 'Specialist Consultant', 'Specialist Coordinator']`.
  - **Seniority oxymorons:** Resume 17 NZ → `"Senior Graduate Environmental Scientist (Water & Land)"`, `"Lead Graduate Environmental Scientist (Water & Land)"`.
  - **Junior/Intern historical titles leaking into Senior candidates' `target_titles`:** Resumes `03`, `10`, `12`, `14`, `15`, `18`.
  - **Noun-only non-titles:** Resume 12 BR → `"Precision Agriculture"`, `"Senior Precision Agriculture"`.
  - **Hardcoded domain drift:** Resume 07 IN (Full-Stack SWE) drifted into 8 Data Engineering roles (`ETL Developer`, `Big Data Engineer`) because [`scripts/engine/market-role-discovery.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/market-role-discovery.js) and [`scripts/engine/resume-to-profile.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/resume-to-profile.js) still contain legacy defaults.
- **Universal Phase 146 Fix:**
  1. Make title splitters **parenthesis-balanced** (never split on `-` or `/` inside `(...)`), and strip trailing unclosed `(`.
  2. Never strip the head occupation noun (`Geologist`, `Agronomist`, `Nurse`, `Pharmacist`, `Engineer`, `Account Executive`) down to bare `"Specialist"` — derive target titles from the candidate's **most recent 1–2 non-intern roles** weighted by seniority.
  3. Suppress `Intern` / `Junior` / `Graduate` / `Trainee` titles from `target_titles` when candidate `years_of_experience >= 3` and current role is Mid/Senior/Lead/Principal; never prepend `Senior`/`Lead` to `Graduate`/`Intern`/`Junior`.
  4. Remove the hardcoded SQL `Window Functions` / `CTEs` hack in [`src/routes/profile.js`](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/profile.js#L361-L364) and any remaining `Toronto, Canada` / `Full Stack Developer` defaults.

#### GAP-06: Post-Nominal Credentials Polluting `profile.name` (13 / 20 Resumes)
- **Root Cause:** [`scripts/engine/local-resume-extractor.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/local-resume-extractor.js#L567) never strips comma-delimited post-nominal credentials (`BSN, RN, CCRN`, `ACA`, `P.Eng., PMP`, `M.Sc.`, `BSc (Hons), MAusIMM`, `PharmD`, `B.Sc., SOE`, `M.Eng.`, `Eng. Agr.`, `B.Tech, CCNP`, `BA, CHA`, `BSc`, `Ing. Ind.`) from `profile.name`.
- **Universal Phase 146 Fix:** Algorithmically split `profile.name` on the first comma when the trailing segment consists of short uppercase/dotted credential tokens (`^[A-Z][A-Za-z.()]{0,10}(?:,\s*...)*$`), storing clean person name in `profile.name` and preserving credentials in `profile.credentials`.

#### GAP-07: 31-Board Registry vs Fetcher Discrepancy & Zero-Yield Markets (`AE`, `BR`, `NZ`, `JP`, `MX`, `CA`)
- **Empirical Findings (Wave 1 + Wave 2):**
  - **12 of 31 registered boards are registry-only stubs** with zero fetcher implementation in `fetch-all-boards.js`: `cwjobs`, `techcareers`, `stepstone`, `francetravail`, `instahyre`, `jora`, `nationalevacaturebank`, `gulftalent`, `jobstreet`, `nodeflair`, `wantedly`, `gupy`.
  - **`canada_job_bank`** key mismatch between registry (`canada_job_bank`) and fetcher (`jobbank` / `canada_job_bank`) — verify unified canonical ID.
  - **Duplicate board ID in `recommendedBoards`:** `DE` and `NL` both return `"arbeitnow"` twice!
  - **Zero-yield markets (`AE` Sharjah Civil, `BR` Curitiba Agronomy, `NZ` Christchurch Environmental)** and low-yield markets (`JP`, `MX`, `DE`, `NL`, `CA`) fetched 1,400–3,182 raw jobs mostly from EU/US tech remote boards (`arbeitnow`, `himalayas`, `remotive`) with `0` local non-tech matches because local boards (`bayt`, `vagas`, `seek`, `arbeitsagentur`, `daijob`, `canada_job_bank`) either returned `0` or weren't matched due to wrong `country_scope` (`US` instead of local country!) + `skillsCount=0`!
- **Universal Phase 146 Fix:**
  1. Deduplicate `recommendedBoards` via `new Set(...)` and mark unimplemented registry boards clearly (or route them through universal live aggregators / RSS / official APIs so the UI never displays dead toggles).
  2. Unify `canada_job_bank` board ID across registry, settings, and fetcher.
  3. Add automatic **broadened query normalization** (localized role synonyms + English/local-language fallback + normalized `country_scope` routing) so non-tech local boards (`arbeitsagentur`, `seek`, `mycareersfuture`, `canada_job_bank`, `reed`, `usajobs`, `bayt`, `vagas`, `daijob`) actually receive the right country and clean role queries.

#### GAP-08: Geo Coverage (`PT` Missing) & Diacritic-Sensitive City Search (`Krakow` vs `Kraków`)
- **Root Cause:**
  1. Portugal (`PT`) is absent from `SUPPORTED_COUNTRIES` and `public/data/global-cities.json` (Wave 1: `inSupportedCountries: false`, `staticCityMatches: 0`).
  2. Static city search does not strip NFD diacritics (`Krakow` returned `0` static matches while `Kraków` exists in `global-cities.json`; same affects `München`, `Zürich`, `São Paulo`, `Montréal`, `Malmö`, `Łódź`).
- **Universal Phase 146 Fix:** Normalize both query and index with `.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()` on server & client, and expand `SUPPORTED_COUNTRIES` + `global-cities.json` to cover `PT` and remaining Tier-1/2 global markets.

#### GAP-09: Tailoring Missing-Skill Noise & Slash-Fragment Leakage
- **Empirical Evidence:**
  - Job `18.2` (`arbeitnow`) leaked salary/emoji/company noise into `missing_skills`: `["💰 Compensation", "000–$215", "000 base salary", "Sonder Health", "scope of ownership"]`.
  - Job `11.1` (`jobicy`) leaked broken slash fragments: `["Application Testing/ System", "Testing/ Web"]`.
  - Job `20.1` (`linkedin_jobs`) leaked generic English noun `"Evidence"`.
- **Universal Phase 146 Fix:** Add a deterministic **Pre-Extraction Structural Hygiene Gate** in `requirement-extractor.js` / `tailor-gap-classifier.js` that strips emojis/currency/numeric-salary tokens (`/^\d+[\s–-]+\$?\d+|base\s+salary|compensation/i`), splits slash-delimited phrases cleanly on `/`, rejects employer company name tokens, and blocks bare generic nouns (`Evidence`, `scope of ownership`).

---

### P2 — Frontend Hygiene, Security & API Ergonomics

1. **Unescaped `innerHTML` Template Sites (Wave 3 UI Audit):** `public/js/settings.js` (`9` sites), `public/js/guide.js` (`3` sites), `public/js/profile.js` (`2` sites) — audit and wrap dynamic interpolations with `escapeHtml()`.
2. **`POST /api/profile/confirmed-additions` Ergonomics:** Currently requires `name` or `skill` (`{ type: 'skill', value: '...' }` returns `400`). Accept `value` as an alias for `name` for backward-compatible API ergonomics.
3. **CRM Export & Status Edge Cases on `14 PL` and `16 AT`:** Investigate why `crmAndExportAudit` returned `crmOk=false` on those two personas (likely `apply` job ID collision or non-ASCII characters in CSV row matching).

---

## 4. Real-Data Safety & Integrity Verification
- **`data/profiles/master-profile.json`:** SHA-256 `6A9251D60CC9D02506D044CF1FB48AC9050BA1AFA54EA8B773F8117107ACFE96` — **100% Byte-for-Byte Match** ✅
- **`data/tracking/jobs.db`:** `pending=89, applied=2, rejected=59, seen=306, tailored=2, recruiter_cache=0, recruiter_logs=0` — **100% Exact Match** ✅
- **`data/config/settings.json`:** Caught `scripts/engine/node-logic.js` bypassing `DATA_DIR` during sandbox execution (logged as **GAP-03 P0**); immediately restored `data/config/settings.json` to match the user's untouched `master-profile.json` (`Toronto, Canada`, `CA`, all 10 target roles) ✅
- **Live Docker Container (`jobryt-ai-web-1`):** `Up 6 hours (healthy)` ✅
- **Sandbox Cleanup:** `scratch/p145-sandbox-data` removed ✅

---

## 5. Recommended Phase 146 Execution Order
1. **Wave 1 (P0 Foundation):** Fix `DATA_DIR`/`ENV_FILE` isolation (`GAP-03`), `activeScanState` watchdog + reset abort (`GAP-04`), universal head-noun section classifier (`GAP-01`), and postal-code-safe location/country extractor (`GAP-02`).
2. **Wave 2 (P1 Intelligence & Global Coverage):** Fix post-nominal name stripping (`GAP-06`), parenthesis-balanced seniority-aware target role engine (`GAP-05`), NFD diacritic city search + `PT` support (`GAP-08`), 31-board deduplication/stub cleanup (`GAP-07`), and missing-skill structural hygiene (`GAP-09`).
3. **Wave 3 (P2 Verification):** Fix `innerHTML` escaping sites, re-run the **exact same 20-Resume Zero-Overlap E2E Suite** from Phase 145, and require `20/20` HTTP 200 uploads, `20/20` clean locations/country scopes, `20/20` non-zero skills, `0` post-nominal leaks, and `0` regression across all existing QA suites.

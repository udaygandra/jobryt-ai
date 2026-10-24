---
phase: 77
plan: 1
wave: 1
---

# Phase 77 Plan: Universal Authentic Job Ingestion, Location Skill Immunity & Grounded Competency Integration

## Objective
Fix cross-source job scraper collision, eliminate location strings from competency pools, and establish an end-to-end grounded competency integration architecture.
1. **Prevent Cross-Board Scraper ID Collisions**: Strict URL fencing so `fetchLinkedInJobDetails` is NEVER called for non-LinkedIn postings (e.g. Job Bank Canada, Indeed, Adzuna). Implement native `fetchJobBankDetails` parser so Canadian Job Bank postings retain their authentic responsibilities and qualifications.
2. **Absolute Location Skill Immunity**: Enforce a strict geographic and physical work-arrangement barrier so locations (`Location Mississauga`, `Toronto, ON`, `Canada`, `On site`, `Remote`) can never be extracted as keyphrases, surfaced as competencies, or confirmed into resumes.
3. **Grounded, Zero-Fabrication Competency Integration**: When a candidate confirms practical experience with a missing job requirement from the ATS breakdown:
   - Cleanly categorize it into the resume skills matrix (under the correct category or `Domain Competencies`, never as an isolated orphan).
   - Gracefully weave the confirmed competency into a relevant existing experience bullet as a grounded tool/methodology phrase without fabricating metrics.
   - Reference the confirmed competency in the tailored cover letter to articulate candidate fit.
4. **Cache & Store Sanitization**: Purge corrupted cache files (such as the legacy `canada_job_bank_jobbank_49878693` record) and sanitize `confirmed-additions.json` to purge any location strings.

---

## Tasks

### Plan 77.1: Cross-Source Scraper Isolation & Authentic Job Bank Parsing
- [ ] **Strict LinkedIn Scraper URL Fencing (`src/routes/jobs.js` & `scripts/engine/fetch-all-boards.js`)**:
  - Guard `fetchLinkedInJobDetails(id)` to execute ONLY when the job URL matches `/(?:linkedin\.com|licdn\.com)/i`.
  - Prevent numeric ID collisions from silently overwriting non-LinkedIn jobs with random LinkedIn job descriptions.
- [ ] **Implement `fetchJobBankDetails` Parser (`scripts/engine/fetch-all-boards.js`)**:
  - Implement direct HTML extraction for Canada Job Bank (`https://www.jobbank.gc.ca/jobsearch/jobposting/{id}`).
  - Parse structured blocks: Tasks, Work setting, Computer and technology knowledge, Security/safety, and Work conditions.
  - Enrich the job description cleanly without truncation.
- [ ] **Invalidate Corrupted Cached Job (`data/tailored/canada_job_bank_jobbank_49878693`)**:
  - Delete `data/tailored/canada_job_bank_jobbank_49878693/` to purge the corrupted Australian law firm data.

### Plan 77.2: Universal Location Immunity & Non-Competency Barrier
- [ ] **Geographic and Work-Arrangement Filter (`scripts/engine/term-matcher.js` & `scripts/engine/jd-analyzer.js`)**:
  - Filter any term matching or containing location identifiers (`location`, `on site`, `onsite`, `remote`, `hybrid`, `work setting`, `permanent employment`, `full time`, `part time`, `starts as soon as possible`, `day`, `hourly`, `per week`, `vacancies`, `source job bank`).
  - Filter city and province/state names dynamically using existing geo-helpers and global cities database.
  - In `isLegitimateCompetency`, reject any phrase starting with `location`, `city`, `address`, `postal`, `commute`.
- [ ] **Confirmed Additions Store Sanitization (`scripts/engine/tailor-engine.js` & `data/profiles/confirmed-additions.json`)**:
  - Automatically strip location-like entries from `confirmed_additions` store during save and load.
  - Prevent user from adding locations to confirmed competencies.

### Plan 77.3: Grounded Zero-Fabrication Competency Integration Engine
- [ ] **Categorized Skill Placement (`scripts/engine/tailor-engine.js` & `scripts/engine/generate-resume-pdf.js`, `generate-resume-docx.js`)**:
  - Route confirmed competencies to the most contextually relevant skill category or `Domain Competencies`.
  - Suppress awkward `Confirmed Competencies: [Skill]` headers; integrate confirmed skills seamlessly into professional skill categories.
- [ ] **Grounded Experience Bullet Enrichment (`scripts/engine/tailor-engine.js` & `scripts/engine/llm-provider.js`)**:
  - When a skill is confirmed and candidate selects responsibility enhancement, identify the most relevant verified experience bullet.
  - Append an authentic methodology/tool phrase (e.g. `utilizing Stored Procedures for database query optimization`) strictly anchored to the candidate's existing work context without fabricating numbers.
- [ ] **Tailored Cover Letter Synergy (`scripts/engine/tailor-engine.js`)**:
  - Ensure confirmed competencies are woven into the cover letter's technical alignment paragraph.

### Plan 77.4: Verification with Real Snappay Job Bank Posting & Full Regression
- [ ] **Snappay Posting Verification Test (`tests/test-snappay-jobbank-tailoring.test.js`)**:
  - Ingest the real Snappay Job Bank posting (`data analyst - informatics and systems`, Job Bank #3619186).
  - Assert 0 Australian law firm / Corrs / Brisbane bleed.
  - Assert 0 "Location Mississauga" or geographic terms in key competencies.
  - Assert authentic technical skills surfaced (`Data Warehouse`, `Database management`, `Stored procedures`, `Data administration policy`, `SASS`, `SQL`).
  - Test confirming `Data Warehouse` and `Stored procedures`: verify clean placement into skills, responsibility bullet, and cover letter with zero metric fabrication.
- [ ] **Full Regression Suite**:
  - `node --test tests/test-snappay-jobbank-tailoring.test.js`
  - `node --test tests/test-universal-competency-cleanliness.test.js`
  - `npm run test:tailor`
  - `npm test`

---

## Success Criteria
- [ ] Zero cross-source scraper bleed across any job board.
- [ ] Zero location, commute, or work-mode tokens ever surfaced as competencies.
- [ ] Confirmed skills seamlessly integrated into candidate's skill matrix and experience bullets without fabrication.
- [ ] 100% pass rate across all test suites and 10 cross-domain personas.

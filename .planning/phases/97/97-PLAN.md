# Phase 97: Multi-Resume, Multi-Template & Multi-Domain Real-World E2E Validation Suite

## 1. Objective

Validate JobRyt AI end-to-end across **diverse real-world resumes, template layouts, industries, countries, and work types** (fetched from open public sources such as `hireitpeople.com` and open-access multi-domain resume samples), exercising every core application feature in an isolated test environment:

1. **Multi-Template Resume Ingestion & Parsing** (`.docx`, `.pdf`, `.txt` across chronological, functional, table/multi-column, and international CV layouts).
2. **Target Roles & Area/Country Coverage** (dynamic market role discovery, location/commute radius, and `Remote`/`Hybrid`/`On-site` detection without local hardcoding).
3. **Job Discovery, Relevance & Freshness** (multi-board fetching/scoring, strict role-domain relevance, area coverage matching, and posting freshness window enforcement).
4. **End-to-End Tailoring, Word/PDF Parity & Lifecycle** (`POST /api/jobs/apply`, two-pass reviewer edits, anti-fabrication fact gate, keyword coverage, diff telemetry, `A4` vs `LETTER` `.docx`/`.pdf` downloads, skill confirmation boost, Applied/Rejected tracking, and `.xlsx`/`.csv` export).

---

## 2. Plan Decomposition & Work Packages

### **Plan 97.1: Open-Source Multi-Template Resume Corpus Acquisition**
- **Targets:** `tests/fixtures/resumes/` (gitignored or lightweight test fixtures) + `scripts/` helper if needed.
- **Implementation:**
  - Fetch real public resumes from `hireitpeople.com` (e.g., Java/Cloud, QA/Automation, SAP/ERP, Business Analyst) plus open multi-domain samples (Clinical RN, Finance CPA, Mechanical Engineer) across varied template structures (bulleted, table-formatted, mixed headers, with and without role locations).
  - Normalize into test-ready `.txt` / `.docx` / `.pdf` fixtures without touching the user's live `data/master_profile.json`.

### **Plan 97.2: E2E Resume Ingestion, Target Role Discovery & Area Coverage Validation**
- **Targets:** `tests/test-phase97-multi-resume-e2e.test.js`
- **Checks:**
  - Parse each downloaded resume through the live ingestion pipeline (`resume-to-profile.js` / `local-resume-extractor.js` / `/api/profile/upload-resume`).
  - Assert canonical metadata integrity: zero invented role locations, preserved role titles/subtitles, clean international education formatting, and 100% skill retention.
  - Assert dynamic **target role discovery** (`market-role-discovery.js`) and **area/country/work-type coverage** match each resume's domain and geography.

### **Plan 97.3: E2E Job Discovery, Scoring Relevance & Freshness Validation**
- **Targets:** `tests/test-phase97-multi-resume-e2e.test.js`
- **Checks:**
  - Validate multi-board job ingestion/evaluation (`scoring-v2.js`, `posting-guard.js`, `fetch-all-boards.js`, `/api/pipeline/evaluate-custom`).
  - Assert **job results** match the candidate's role family (zero cross-domain false positives), **area coverage** matches requested country/city/remote scope, and **freshness** filters out expired/stale postings beyond `maxAgeDays`.

### **Plan 97.4: E2E Tailoring, Word/PDF Download Parity & Full Feature Verification**
- **Targets:** `tests/test-phase97-multi-resume-e2e.test.js` (+ bug fixes if any E2E defects surface)
- **Checks:**
  - Run `POST /api/jobs/apply` (`commit: false` preview, `confirmModalSkill` with `forceReTailor: true`, and `commit: true` submit) across multiple resumes and JDs.
  - Verify `.docx` and `.pdf` files are generated in `A4` or `LETTER` per job country, contain the exact tailored summary/skills/bullets/reviewer edits, stream cleanly via `/api/resume/download/:filename` with `Cache-Control: no-store`, and export cleanly via `/api/export/xlsx` and `/api/export/csv`.

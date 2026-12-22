# Phase 154 Wave 3: Live `profiles\Resume_test` 5-Job E2E Audit Report & Phase 155+ Backlog

**Generated:** 2026-12-14  
**Test Harness:** [test-phase154-resume-test-live-5job-e2e.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase154-resume-test-live-5job-e2e.js)  
**Raw Empirical Telemetry:** [154-live-5job-results.json](file:///c:/Users/udays/Documents/jobryt-ai/.planning/phases/154/154-live-5job-results.json)  
**Real User Data SHA-256 Integrity:** ✅ **100% Untouched (0-byte mutation across `data/tracking/jobs.db`, `master-profile.json`, `settings.json`, `.env`)**

---

## 1. Per-Persona Empirical Scorecard (6 Real International Resumes × 5 Live Jobs = 30 Live Jobs)

| # | Real `.docx` Resume (`profiles/Resume_test`) | Domain & Country | Parsed Skills / Roles | Live Scan Stop | Banned Noise Leaks | Role-Identity Truth Lock | Tailored Summary & Cover Letter | DOCX/PDF Artifacts |
|---|---|---|---|---|---|---|---|---|
| **1** | `01_US_Raleigh_ICU_Registered_Nurse_Hannah_Miller.docx` | Healthcare / ICU RN (US) | 12 clinical skills, 4 roles (`Epic EHR`, `Prismaflex CRRT`, `Pyxis MedStation`) | Stopped at **5/5** | **0** | ✅ Held (`Critical Care Registered Nurse`) | 57w summary + LLM cover letter mentioning target company | ✅ 4/4 valid |
| **2** | `02_UK_Manchester_Corporate_Finance_Associate_Oliver_Bennett.docx` | Finance & Banking (UK) | 14 finance skills, 3 roles (`3-Statement Modelling`, `DCF`, `LBO`, `Power BI`) | Stopped at **5/5** | **0** | ✅ Held (`Corporate Finance Associate`) | 54w summary + grounded cover letter mentioning company | ✅ 4/4 valid |
| **3** | `06_FR_Lyon_Pharma_QA_Specialist_Camille_Laurent.docx` | Pharma QA / Biotech (FR) | 20–25 pharma skills, 3 roles (`Veeva Vault QMS`, `CAPA`, `cGMP`, `ISO 13485`) | Stopped at **5/5** | **0** | ✅ Held (`Senior Quality Assurance Operations Specialist`) | Grounded summary & cover letter, matched `CAPA` | ✅ 4/4 valid |
| **4** | `08_NL_Rotterdam_Maritime_Supply_Chain_Daan_van_Dijk.docx` | Maritime Supply Chain (NL) | 13 logistics skills, 3 roles (`Incoterms 2020`, `SAP TM/SD`, `CargoWise One`, `Portbase`) | Stopped at **5/5** | **0** | ✅ Held (`Senior Maritime Logistics Coordinator`) | Grounded summary & cover letter | ✅ 4/4 valid |
| **5** | `16_AT_Graz_Hotel_Operations_Manager_Sophie_Gruber.docx` | Hospitality / Hotel Ops (AT) | 13–15 hospitality skills, 4 roles (`Oracle Opera PMS`, `Duetto RMS`, `RevPAR/ADR`) | Stopped at **5/5** | **0** | ✅ Held (`Hotel Operations Manager`) | 45w LLM summary + grounded cover letter | ✅ 4/4 valid |
| **6** | `07_IN_Pune_FullStack_Software_Engineer_Rohan_Kulkarni.docx` | Software Engineering (IN) | 32–47 engineering skills, 3 roles (`Java 17/21`, `Spring Boot 3`, `React 18`, `AWS`) | Stopped at **5/5** | **0** | ✅ Held (`Full-Stack Software Engineer`) | 43w LLM summary preserving exact PostgreSQL latency metric | ✅ 4/4 valid |

**Key Positive Proof:**
- **6/6** real international `.docx` resumes parsed cleanly across 6 distinct industries & 6 countries, capturing authentic domain credentials (`Prismaflex CRRT`, `Veeva Vault QMS`, `CargoWise One`, `Oracle Opera PMS`, `Duetto RMS`, `3-Statement Modelling`).
- **6/6** Role-Identity Truth Locks held with **0 fabricated skills/metrics**, and **24/24** tailored `.docx` / `.pdf` Resume & Cover Letter artifacts rendered cleanly.
- **P0 Bugs Found & Fixed Immediately During Wave 3:**
  1. [resume-to-profile.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/resume-to-profile.js#L1021): Added `AbortSignal.timeout(18000)` + `x-goog-api-key` header (fixed infinite 5m+ hang when a Gemini waterfall model stalled and removed `?key=...` query leak).
  2. [node-logic.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/node-logic.js#L1023): Fixed `Object.assign(item, item.json)` so `runParseScore` always preserves `title`, `company`, `source`, `location`, and `job_url` on LLM-scored jobs.

---

## 2. Prioritized Next-Phase Backlog (Errors, Fixes & New Features for Phase 155+)

### A. Errors & Production Defects Observed (`P0 / P1`)

| Priority | Defect Discovered in Live Wave 3 Run | Affected Files | Root Cause & Recommended Fix |
|---|---|---|---|
| **P0** | **`fetchLinkedIn` / `fetchAllJobs` ignores per-call role/city & `AbortSignal`** — querying LinkedIn for an ICU Nurse in Raleigh (US) and a Hotel Manager in Graz (AT) returned Canadian Data Analyst jobs (`McKesson`, `Connor, Clark & Lunn`), and `fetchAllJobs` swept 2,906 jobs across 8 roles for 93s without aborting early | [fetch-all-boards.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/fetch-all-boards.js), [linkedin-guest-scraper.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/linkedin-guest-scraper.js) | Pass `targetRoles`, `locations`, `countryScope`, and `AbortSignal` explicitly into every board fetcher (never rely on stale module-level search context), and short-circuit board loops immediately when `signal.aborted` or target job cap is reached |
| **P0** | **Gemini Waterfall Wastes 60–90s Retrying Deprecated/Stalled Models (`gemini-2.5-flash` HTTP 404, `gemini-4-hydrogen` / `gemini-3.6-flash` HTTP 503, `gemini-3.8-flash` RPD=20)** | [gemini-models.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/gemini-models.js), [resume-to-profile.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/resume-to-profile.js), [llm-state-manager.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/llm-state-manager.js) | Evict deprecated 404 models permanently from the active waterfall, make `resume-to-profile.js` consult per-key 300s stall/429 cooldowns before calling `fetch()`, and auto-fall back to `local-resume-extractor.js` if all Gemini tiers fail DNS/503 |
| **P1** | **Tech-Only Job Board (`Dice`) Queried for Non-Tech Personas (ICU Nurse)** | [country-boards-registry.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/core/country-boards-registry.js), [fetch-all-boards.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/fetch-all-boards.js) | Tag boards with `domain_scope` (`all` vs `tech_only` vs `healthcare` vs `government`) and dynamically skip `tech_only` boards (`Dice`, `RemoteOK` dev feeds) when the candidate's target roles are non-tech (Nursing, Hospitality, Finance, Trades) |
| **P1** | **HTML Entities (`&amp;`) Unescaped in Scraped Company Names** (`Connor, Clark &amp; Lunn`) | [job-normalizer.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/job-normalizer.js), [linkedin-guest-scraper.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/linkedin-guest-scraper.js) | Run `decodeHtmlEntities()` on `title`, `company`, and `location` at ingestion normalization so `&amp;` never leaks into Job Cards or Cover Letters |

### B. AI Context-Awareness & Tailoring Fixes (`P1 / P2`)

| Priority | Gap Observed in Live Tailoring & Fallback Runs | Affected Files | Recommended Fix |
|---|---|---|---|
| **P1** | **Remaining Prose Phrases in `hybrid_fallback` When Gemini Quota Exhausts** (`"Passionate about technology"`, `"creativity"`, `"defining key metrics"`, `"Use SQL"`, `"Degree"`, `"Supporter of other operational"`, `"engineering staff"`) | [canonical-skill-registry.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/canonical-skill-registry.js), [term-matcher.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/term-matcher.js) | Reject `"Passionate about ..."`, `"Use <Tool>"` imperative prefixes, standalone `"Degree"`, `"creativity"`, `"patterns"`, `"errors"`, and `"Supporter of ..."` / `"... staff"` in the offline fallback purifier |
| **P1** | **Cover Letter Truth Gate False-Positive (`ungrounded_entity:Name`) & Missing Company Fallback (`"Hiring Team"`)** | [tailor-drafter.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-drafter.js) | Guard against placeholder `"Name"` tokens in LLM cover letter templates (`[Hiring Manager Name]` -> `"Hiring Team"`) and improve prompt instruction so LLM never outputs bracket placeholders that trigger truth-gate fallback |
| **P2** | **Bullet Rewrite LLM JSON Degradation on Flash-Lite Models** (`Invalid JSON from bullet rewrite LLM — keeping relevance-ordered verbatim bullets`) | [tailor-drafter.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-drafter.js) | Add strict `response_mime_type: 'application/json'` + markdown-fence/trailing-comma repair for bullet-rewrite responses so `gemini-3.5-flash-lite` / `gemini-3.1-flash-lite` succeed at `>95%` JSON parse rate |
| **P2** | **Multi-Word Profile Skills Not Auto-Decomposed for Exact Matching** (`"Mechanical Ventilation & SBT"` vs `"Mechanical Ventilation"`, `"SAP TM / SD"` vs `"SAP TM"`) | [tailor-gap-classifier.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-gap-classifier.js) | Split `&` / `/` compound profile skills during candidate-skill indexing so composite resume entries match individual JD requirements cleanly |

### C. High-Impact New Features to Plan (`Phase 155+`)

| Feature | Why It Matters for a Universal Global App | Target Scope |
|---|---|---|
| **1. Profession-Aware Smart Board Router** | Automatically routes Healthcare RNs, Accountants, Hotel Managers, Tradespeople, and Engineers to the highest-yield boards for their **country + profession** (skipping tech-only boards for non-tech users and enabling regional boards like Reed UK, Arbeitsagentur DE, WTTJ FR, Seek AU, Naukri IN) | `country-boards-registry.js`, `fetch-all-boards.js`, Settings UI |
| **2. Background AI Skill Backfill Queue (Zero-Cost Idle Hydration)** | Automatically upgrades any `hybrid_fallback` / `heuristic` pending job to `_skill_source: 'llm_v1'` in the background when Gemini quota is available, so offline-scanned jobs self-upgrade to AI-first precision | `src/routes/jobs.js`, `scripts/engine/llm-provider.js` |
| **3. Non-English & Bilingual JD/Resume Mode (FR / DE / ES / NL / PT / JP)** | Live France (`Lyon`), Austria (`Graz`), and Netherlands (`Rotterdam`) postings frequently mix local-language JDs with English resumes; add language-aware AI extraction & optional bilingual cover letter / summary toggle | `prompts/job-scoring.txt`, `tailor-drafter.js` |
| **4. One-Click "Live Role Sanity Check" Before Tailoring** | Warn candidates clearly in the Tailor Modal when a job's core discipline diverges strongly from their resume (e.g., Data Analyst posting for an ICU Nurse) with a *"Tailor Transferable Skills Only"* mode | `tailor-drafter.js`, `public/js/opportunities.js` |

---

## 3. Recommended Phase 155 Blueprint (Ready for `/plan 155`)
1. **Wave 1 (P0 Fixes):** Fix `fetchLinkedIn`/`fetchAllJobs` explicit search-context & `AbortSignal` early-stop, add `decodeHtmlEntities` in `job-normalizer.js`, evict 404 Gemini models & honor per-key cooldowns + offline fallback in `resume-to-profile.js`.
2. **Wave 2 (P1 Universal Routing & Tailoring Polish):** Add Profession-Aware Smart Board Router (`domain_scope`), enforce `response_mime_type: 'application/json'` on bullet rewrites, fix cover-letter `[Name]` placeholder truth-gate trigger, and decompose `&`/`/` compound profile skills.
3. **Wave 3 (Empirical Proof):** Re-run the exact 6-persona × 5-job `profiles/Resume_test` live E2E benchmark and verify 100% profession-matched live jobs per country (ICU RN jobs for US, Corporate Finance for UK, Pharma QA for FR, Maritime Supply Chain for NL, Hotel Ops for AT, Software for IN)!

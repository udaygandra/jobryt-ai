# Phase 155 Live Verification Report — 6-Country × 6-Profession E2E Benchmark

**Date:** 2026-12-14  
**Sandbox:** Ephemeral `os.tmpdir()` (`DATA_DIR` isolated) — **0-byte mutation verified** on real `data/tracking/jobs.db`, `data/profiles/master-profile.json`, `data/config/settings.json`, and `.env`.  
**Raw Results:** `.planning/phases/155/155-live-5job-results.json`

## 6-Persona Live Scan, Extraction & Tailoring Results

| Country | Profession Family | Live Jobs | Noise Leaks | Top Tailored Live Job | Truth Gate | Summary | Cover Mentions Co | DOCX & PDF |
| :--- | :--- | :---: | :---: | :--- | :---: | :---: | :---: | :---: |
| **US** (Raleigh, NC) | Healthcare / ICU Nursing | 5/5 | 0 | RN New Graduate Nurse - Cardiovascular Intensive Care (CICU) @ UNC Health | ✅ PASS | 64w (`llm`) | ✅ Yes | ✅ Valid |
| **UK** (Manchester) | Finance & Banking | 5/5 | 0 | Senior Associate, Corporate Strategy @ WHOOP | ✅ PASS | 54w (`deterministic`) | ✅ Yes | ✅ Valid |
| **FR** (Lyon) | Pharma QA / Biotech | 5/5 | 0 | Ingénieur Vérification & Validation (F/H) @ Kickmaker | ✅ PASS | 44w (`deterministic`) | ✅ Yes | ✅ Valid |
| **NL** (Rotterdam) | Maritime Supply Chain | 5/5 | 0 | Air Logistics Import Operational Care Specialist @ Kuehne+Nagel | ✅ PASS | 46w (`llm`) | ✅ Yes | ✅ Valid |
| **AT** (Graz) | Hospitality / Hotel Ops | 5/5 | 0 | Supervisor (all genders) @ DoN group | ✅ PASS | 48w (`llm`) | ✅ Yes | ✅ Valid |
| **IN** (Pune) | Software Engineering | 5/5 | 0 | Sr Full Stack Developer – (C#,Azure,Angular/React) @ Siemens Healthineers | ✅ PASS | 51w (`llm`) | ✅ Yes | ✅ Valid |

## Key Empirical Improvements Over Phase 154

1. **Authentic Local Profession-Matched Live Jobs (6/6 Countries):** Removing the hardcoded `'Canada'` default in `fetchLinkedIn` and passing explicit per-call `roleOverride` / `locationOverride` / `countryScope` / `maxJobs` eliminated cross-country Canadian software job leakage for non-tech global personas (e.g., US ICU Nurse now receives live UNC Health / Lifepoint Health ICU RN openings in North Carolina; NL Logistics receives Kuehne+Nagel; FR Pharma QA receives Kickmaker V&V; AT Hotel Ops receives DoN group).
2. **Smart Domain-Aware Board Routing:** `isTechTargetProfile()` + `getSmartBoardsForCountry()` automatically skip tech-only boards (`Dice`, dev remote feeds) for non-tech candidates across all 20+ supported countries.
3. **Zero Noise Leaks & Zero HTML Entities:** All 30/30 live jobs had `0` banned noise leaks and clean decoded metadata (`decodeHtmlEntities`).
4. **100% Truth-Gate & Artifact Reliability:** `6/6` tailored resumes and cover letters passed `verifyFactualGrounding` (`truthViolations: []`), mentioned the target company cleanly with zero raw `[Hiring Manager Name]` placeholders, and rendered valid DOCX + PDF packages.
5. **Zero-Hardcoded-Taxonomy AI-Native Semantic Cache:** `skill_equivalence_cache` in SQLite + `semantic_matches` in `prompts/job-scoring.txt` + `reconcileJobSkills` Bucket 1b + `&`/`/` compound profile decomposition verified in `test-phase155-zero-hardcoding-and-smart-routing.test.js` (`9/9` passed).

## Verification Gates Summary

- **`npm test`:** **24/24** QA suites PASSED (0 failures).
- **`npm run audit:security`:** **7/7** checks PASSED (including Check `[7/7] Clean-Room IP Comment Hygiene`), **0** npm vulnerabilities.
- **`node scripts/admin/verify-frontend.js`:** PASSED (`10` client scripts + `sw.js` + `3/3` adversarial cards).
- **Live Docker (`jobryt-ai-web-1`):** Rebuilt & started cleanly; `GET http://127.0.0.1:3000/api/health` returned `{"status":"ok"}`.
- **Production Data SHA-256 Integrity (Unchanged):**
  - `data/tracking/jobs.db`: `ade1eac275733bd2`
  - `data/profiles/master-profile.json`: `b43f481d5cf6ea29`
  - `data/config/settings.json`: `70db09a982e0ea53`

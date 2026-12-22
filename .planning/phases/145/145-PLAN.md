---
phase: 145
plan: 1
wave: 1
---

# Plan 145.1 (Wave 1) — Isolated Full-Feature E2E Sandbox, 4-Mode Reset Verifier & System/Settings/Board/Guardrail Coverage

## First-Priority Architectural Mandate (Universal Zero-Hardcoding Invariant)
> **NON-NEGOTIABLE PRIORITY #1 (`GEMINI.md` + Architect Mandate):**
> JobRyt AI is built for **everyone worldwide** across **any skill, experience level, profession, and country/city**.
> - Never hardcode or propose 1-off logic for specific test names, cities, companies, schools, credentials, or job titles.
> - Every diagnostic check in Phase 145 and every Phase-146 fix specification MUST be designed as a universal algorithm, grammar, or schema normalizer.

## Isolation & Zero-Overlap Guarantee
- Runs entirely inside an **isolated sandbox `DATA_DIR`** (`127.0.0.1:3099`), keeping the user's real `data/profiles/master-profile.json`, `data/config/settings.json`, and `data/tracking/jobs.db` **100% untouched** (verified via pre/post SHA-256 hashes).
- Every persona run in Waves 2–3 is followed by a **Mandatory Hard DB + Settings + Cache + Filesystem Wipe** asserting `0` rows across all 7 SQLite tables and `0` leftover preferences before the next resume loads.

## Context
- `GEMINI.md`
- `server.js`
- `src/routes/{profile,settings,pipeline,jobs,recruiters,scheduler,export}.js` (all 44 HTTP endpoints)
- `scripts/core/{jobs-db,geo-helper,country-boards-registry,settings-helper,locale-config,taxonomy-resolver}.js`
- `scripts/engine/{local-resume-extractor,resume-to-profile,fetch-all-boards,jd-fetcher,posting-guard}.js`
- `profiles/Resume_test/*.docx` (20 global multi-industry test resumes)

## Tasks

<task type="auto">
  <name>Task 1: Isolated Sandbox Server, 44-Endpoint Full-Feature Driver, Ground-Truth .docx Extractor & 4-Mode Reset Verifier</name>
  <files>scratch/p145-sandbox-harness.js, scratch/p145-feature-driver.js</files>
  <action>
    - Record baseline SHA-256 hashes of `data/profiles/master-profile.json` and `data/config/settings.json` + row counts of all 7 tables in `data/tracking/jobs.db`.
    - Create `scratch/p145-sandbox-harness.js`:
      1. Boots an ephemeral Express server on `127.0.0.1:3099` with an isolated scratch `DATA_DIR` and read-only in-memory API key hydration.
      2. Implements `extractDocxGroundTruth(docxPath)` extracting raw candidate name, post-nominals, emails, international phones, postal/city/country tokens, LinkedIn/portfolio URLs, regulatory license numbers & work-authorization text, role count, date ranges, exact bullet count, numeric metrics, education credentials/institutions, certifications, skills, and custom sections/languages.
      3. Implements `verifyAllResetModes()` testing all 4 `POST /api/settings/reset` actions (`clear_queue`, `reset_preferences`, `clear_and_rescan` + `POST /api/pipeline/stop`, and `fresh_start`) and recording any surviving DB rows, cache cursors (`adzuna_*_idx.json`), `confirmed-additions.json` items, or settings preferences as reset bugs.
      4. Implements `hardCleanSlateResetAndAssert()` guaranteeing `0` rows across all 7 SQLite tables (`pending_jobs`, `applied_jobs`, `rejected_jobs`, `seen_jobs`, `tailored_resumes`, `recruiter_cache`, `recruiter_logs`), empty `profiles/` & `tailored/` & `cache/`, factory `settings.json`, and re-hydrated in-memory API keys between every resume.
    - Create `scratch/p145-feature-driver.js` providing reusable E2E test assertions for every application endpoint across all 9 feature modules (Health/Status/PWA, Profile CRUD & Confirmed Additions, Settings/Geo/Scheduler/AI-Keys, Pipeline Scan/Validate/Stop/Evaluate-Custom, Feed/Refresh-JD/Reject/Purge, Full HITL Tailoring + Skill Confirm/Undo + Bullet Approve/Deny/Alt/Edit/Delete + Summary/Cover Edit + Custom Q&A Drafter + DOCX/PDF/TXT/JSON Downloads, and Applied CRM Status/Notes/Recruiters/CSV/XLSX Exports).
  </action>
  <verify>Sandbox boots cleanly on `127.0.0.1:3099`; `GET /api/health`, `GET /api/status`, `/sw.js`, and `/manifest.webmanifest` pass; all 4 reset modes are tested and `hardCleanSlateResetAndAssert()` proves `0` residue across all 7 SQLite tables.</verify>
  <done>Isolated sandbox server, 44-endpoint feature driver, ground-truth extractor, and clean-slate reset gate are operational.</done>
</task>

<task type="auto">
  <name>Task 2: System-Wide Feature & Guardrail Suite + 31-Board Schema/Normalization & 20-Country Geo Pre-Audit</name>
  <files>scratch/p145-system-and-boards-audit.js, scratch/p145-wave1-system-results.json</files>
  <action>
    - Run system-wide feature & negative/edge-case tests in the sandbox:
      1. **Onboarding & Pre-Scan Validation (`GET /api/pipeline/validate`):** Verify validation blocks scans on an empty profile/settings state and passes once configured.
      2. **Upload Guardrails (`POST /api/profile/upload-resume`):** Test plain-text/Markdown upload success, fake-extension/bad-magic-byte rejection (`400`), oversized payload rejection (`413`), and non-resume gibberish rejection (`422`).
      3. **Profile Manual CRUD & Confirmed Additions (`POST /api/profile`, `GET/POST/DELETE /api/profile/confirmed-additions`):** Test editing contact/summary/experience/skills/custom_sections and adding/removing confirmed additions.
      4. **Scheduler, AI Key Pool & Model Discovery (`GET/POST /api/scheduler`, `POST /api/scheduler/trigger`, `GET /api/settings/ai-keys`, `GET /api/settings/models`, `GET/POST /api/env`, `POST /api/settings/validate-key`):** Verify schedule presets, 5 custom daily scan times, enable/disable toggle, manual trigger + immediate `POST /api/pipeline/stop`, key masking, env allowlist enforcement, and invalid board-key rejection.
      5. **Custom Paste-Any-Job Evaluator (`POST /api/pipeline/evaluate-custom`):** Test authentic non-tech & tech JDs (verify score, fit/gap dual breakdown, `can_tailor`, and follow-up tailoring) AND negative spam/guardrail detectors (`< 3` char title, `< 150` char JD, 404 page, Cloudflare challenge, login wall, cookie banner, invalid URL).
      6. **20-Country Geo & Live-City Search Audit (`/api/settings/countries`, `/api/settings/cities`, `/api/settings/cities/live-search`, `/api/settings/boards`):** Test all 20 resume localities (`US/Raleigh`, `GB/Manchester`, `CA/Calgary`, `DE/Stuttgart`, `AU/Perth`, `FR/Lyon`, `IN/Pune`, `NL/Rotterdam`, `AE/Sharjah`, `SG/Jurong`, `JP/Osaka`, `BR/Curitiba`, `IT/Bologna`, `PL/Krakow`, `ZA/Durban`, `AT/Graz`, `NZ/Christchurch`, `MX/Monterrey`, `CA/Halifax`, `PT/Porto`).
      7. **All-31-Board Registry vs Adapter & Raw Normalization Audit:** Cross-check all 31 boards in `country-boards-registry.js` against `fetch-all-boards.js`, probe live adapters, classify active vs API-key-gated vs registry-only stub boards, and inspect raw date/location/salary/workplace/URL/snippet schemas.
    - Execute `hardCleanSlateResetAndAssert()` at completion so Wave 2 starts on a 100% empty DB, and write full telemetry to `scratch/p145-wave1-system-results.json`.
  </action>
  <verify>`scratch/p145-wave1-system-results.json` records pass/fail & exact gaps across upload guardrails, profile CRUD, confirmed-additions, scheduler, AI-key/model endpoints, `evaluate-custom` positive/negative cases, 20-country geo lookup, and all 31 registered job boards; sandbox DB reset to `0` rows.</verify>
  <done>All non-persona system features, negative guardrails, 20-country geo endpoints, and 31 board schemas are audited and documented.</done>
</task>

## Success Criteria
- [ ] All system/settings/scheduler/upload-guardrail/`evaluate-custom` endpoints and all 4 reset modes tested in isolation.
- [ ] All 20 countries/cities and all 31 registered job boards audited for coverage & normalization gaps.
- [ ] Sandbox reset verified at `0` rows across all 7 SQLite tables before Wave 2 begins.

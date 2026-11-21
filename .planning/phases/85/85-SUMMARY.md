# Phase 85 Summary: Clean-Slate Purge of Legacy Tailored Resume & Cover Letter Subsystems

## Objective
Execute a clean-slate purge of all legacy tailored resume and cover letter code, document generators (DOCX/PDF), ATS verifiers, factual grounding, prompts, routes, legacy tests, fixtures, and cached data artifacts across the entire codebase to prepare for building the tailoring engine and prompts from scratch.

## Critical Architectural Invariant Preserved
All non-tailoring core systems remain 100% functional, self-contained, and verified:
1. **Job Ingestion & Web/Board Scraping**: `scripts/engine/fetch-all-boards.js`, `linkedin-guest-scraper.js`, `posting-guard.js`, `board-requests.js`
2. **Candidate Profile & Resume Parsing**: `scripts/engine/local-resume-extractor.js`, `scripts/engine/resume-to-profile.js`, `scripts/engine/resume-validator.js`, `prompts/resume-parser.txt`
3. **Job Matching & Relevance Scoring**: `scripts/engine/scoring-v2.js`, `scripts/engine/jd-analyzer.js`, `scripts/engine/term-matcher.js`, `scripts/engine/ats-scorer.js`, `prompts/job-scoring.txt`
4. **LLM Infrastructure**: `scripts/core/llm-provider.js`, `llm-state-manager.js`
5. **Application Status Tracking**: `scripts/core/jobs-db.js`

## Executed Work

### 1. Decoupled Core Modules from Tailoring Dependencies
- **`scripts/engine/resume-to-profile.js`**: Inlined `atomizeExperienceBullets` directly and exported it; severed `require('./tailor-engine')`. Resume parsing from PDF/text is now fully self-contained.
- **`src/routes/profile.js`**: Removed imports of `inferSubskillCategory` and `atomizeExperienceBullets` from `tailor-engine`.
- **`src/routes/pipeline.js`**: Removed the try/catch block requiring `tailor-engine` for `resolveGuardedRoleTitle`.
- **`src/routes/jobs.js`**: Removed `tailorJobApplication` and `getTailoredArtifactPaths` imports. Updated `POST /api/jobs/apply` and `POST /api/jobs/:id/submit-tailored` to track application lifecycle status without invoking defunct tailoring code.
- **`src/routes/export.js`**: Removed `buildFullDepthResumeDocx`, `buildFullDepthResumePdf`, and defunct resume/cover-letter download routes. Cleaned spreadsheet exports (`/api/export/xlsx` and `/api/export/csv`) to output standard application tracking records.

### 2. Purged Legacy Engine & Prompt Files
Deleted 10 files from the repository:
- `scripts/engine/tailor-engine.js`
- `scripts/engine/generate-resume-docx.js`
- `scripts/engine/generate-resume-pdf.js`
- `scripts/engine/pdf-ats-verifier.js`
- `scripts/engine/factual-grounding-engine.js`
- `scripts/engine/evidence-selector.js`
- `scripts/engine/validate-tailored.js`
- `scripts/admin/tailor-benchmark.js`
- `prompts/resume-tailoring.txt`
- `prompts/humanize.txt`

### 3. Purged Legacy Tailoring Tests & Fixtures
Deleted 29 test files and fixture directories:
- `tests/test-tailor-pipeline.test.js`
- `tests/test-tailor-matrix.test.js`
- `tests/test-tailor-repair-retry.test.js`
- `tests/test-document-generators.test.js`
- `tests/test-document-roundtrip.test.js`
- `tests/test-evidence-selector.test.js`
- `tests/test-assembler.test.js`
- `tests/test-cache-invalidation.test.js`
- `tests/test-deterministic-guards.test.js`
- `tests/test-validator-hardening.test.js`
- `tests/validate-tailored.test.js`
- `tests/test-confirmed-additions.test.js`
- `tests/test-prompt-injection-contract.test.js`
- `tests/test-phase60-unified-tailoring-engine.test.js`
- `tests/test-phase61-apply-and-tailor-modal.test.js`
- `tests/test-phase62-top-tier-tailoring-engine.test.js`
- `tests/test-phase63-zero-drop-skills-humanized.test.js`
- `tests/test-phase64-empirical-ats-optimization.test.js`
- `tests/test-phase66-rigorous-tailoring-and-gap-contract.test.js`
- `tests/test-phase68-fit-summary-gap-analysis.test.js`
- `tests/test-phase69-production-prompt-and-bullet-provenance.test.js`
- `tests/test-phase80-resume-formatting-polish.test.js`
- `tests/test-phase81-global-hygiene-and-subsumption.test.js`
- `tests/test-phase82-nlp-and-tailoring.test.js`
- `tests/test-snappay-jobbank-tailoring.test.js`
- `tests/test-live-retailoring.test.js`
- `tests/engine/factual-grounding.test.js`
- `tests/engine/pdf-ats-verifier.test.js`
- `tests/engine/phase-83-e2e.test.js`
- `tests/fixtures/tailoring/`

### 4. Package.json Cleanup
- Removed scripts: `test:tailor`, `test:tailor:matrix`, `benchmark:tailor`.
- Updated `npm test` to run all non-tailoring regression suites:
  - `tests/test-experience-calculator.js`
  - `tests/test-llm-state.js`
  - `tests/test-all-features-e2e.js`
  - `tests/test-pdf-resume-parsing.js`
  - `tests/test-phase42-streaming-relevance-autosave.test.js`
  - `tests/test-phase84-boost-skills-hygiene.test.js`
- Updated `test:all` to run `npm test && node --test tests/test-all-jobboards.test.js && node --test tests/test-multi-country-resumes-matrix.test.js`.

### 5. UI Decoupling & Cached Data Artifacts Wiped
- Decoupled `public/js/opportunities.js` from defunct download endpoints (`window.downloadModalDocx`, `window.downloadModalPdf`, `updateResumeFormatUi`, and apply button download action).
- Completely removed `data/tailored/` directory (118 subdirectories).
- Wiped all 387 legacy resume and letter files (`data/*_Resume_*.docx`, `data/*_Resume_*.pdf`, `data/*_cover_letter.txt`).

## Verification & Test Results
- **`npm test`**: Passed 100% (All 23/23 E2E feature tests, all candidate PDF parsing tests, LLM state manager, experience calculator, and Phase 84 competency hygiene suites).
- **`npm run test:boards`**: Passed 100% (33/33 tests across 7 multi-board suites).
- **Docker Production Container**: Rebuilt cleanly (`jobryt-ai-web`), running healthy on `http://0.0.0.0:3000`.

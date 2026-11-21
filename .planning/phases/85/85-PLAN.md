---
phase: 85
plan: 1
wave: 1
---

# Phase 85: Complete Removal & Purge of Legacy Tailored Resume, Cover Letter Engine, Document Generators, Prompts & Tests (Clean-Slate Preparation)

## Objective
Completely remove and purge all legacy tailored resume and cover letter related code, document generators, prompts, routes, modal logic, cached artifacts, and test cases across the entire codebase:
1. **Engine & Prompts Purge**: Safely eliminate `scripts/engine/tailor-engine.js` (85 KB legacy monolith), `generate-resume-docx.js`, `generate-resume-pdf.js`, `pdf-ats-verifier.js`, `factual-grounding-engine.js`, `evidence-selector.js`, `validate-tailored.js`, `scripts/admin/tailor-benchmark.js`, `prompts/resume-tailoring.txt`, and `prompts/humanize.txt`.
2. **Core Invariant Preservation**: Ensure candidate profile resume parsing (`resume-to-profile.js`, `local-resume-extractor.js`, `resume-validator.js`), job board ingestion (`fetch-all-boards.js`, `linkedin-guest-scraper.js`), security posting guard (`posting-guard.js`), job scoring (`scoring-v2.js`, `jd-analyzer.js`, `term-matcher.js`), and LLM infrastructure (`llm-provider.js`) remain 100% intact, robust, and completely decoupled.
3. **Backend Route Decoupling**: Decouple `src/routes/jobs.js`, `src/routes/export.js`, `src/routes/profile.js`, and `src/routes/pipeline.js` from all legacy tailoring dependencies.
4. **Test Suite & Fixtures Purge**: Remove all 29+ legacy tailoring-specific test files and `tests/fixtures/tailoring/`, and update `package.json` test scripts to eliminate dead tailoring commands (`test:tailor`, `test:tailor:matrix`, `benchmark:tailor`).
5. **Frontend UI Decoupling & Data Wipe**: Clean up `public/js/opportunities.js`, `public/js/applied.js`, and `public/js/custom-tailor.js` of legacy tailoring calls and modals; purge `data/tailored/` and all legacy generated `*_Resume_*.docx` and `*_Resume_*.pdf` files from `data/`.
6. **Clean-Slate Verification**: Guarantee all remaining tests (`npm test`, `npm run test:boards`, `npm run test:e2e`) pass with 100% success and Docker rebuilds with zero errors, providing an immaculate clean slate to rebuild the tailoring engine and prompts from scratch.

## Context
- `scripts/engine/tailor-engine.js`
- `scripts/engine/generate-resume-docx.js`
- `scripts/engine/generate-resume-pdf.js`
- `scripts/engine/pdf-ats-verifier.js`
- `scripts/engine/factual-grounding-engine.js`
- `scripts/engine/evidence-selector.js`
- `scripts/engine/validate-tailored.js`
- `scripts/engine/resume-to-profile.js`
- `scripts/admin/tailor-benchmark.js`
- `prompts/resume-tailoring.txt`
- `prompts/humanize.txt`
- `src/routes/jobs.js`
- `src/routes/export.js`
- `src/routes/profile.js`
- `src/routes/pipeline.js`
- `public/js/opportunities.js`
- `public/js/applied.js`
- `public/js/custom-tailor.js`
- `tests/` (tailoring tests and fixtures)
- `package.json`

---

## Tasks

<task type="auto">
  <name>Plan 85.1: Purge Legacy Tailoring Engines, Document Generators, Prompts & Admin Benchmark</name>
  <files>
    scripts/engine/resume-to-profile.js,
    scripts/engine/tailor-engine.js,
    scripts/engine/generate-resume-docx.js,
    scripts/engine/generate-resume-pdf.js,
    scripts/engine/pdf-ats-verifier.js,
    scripts/engine/factual-grounding-engine.js,
    scripts/engine/evidence-selector.js,
    scripts/engine/validate-tailored.js,
    scripts/admin/tailor-benchmark.js,
    prompts/resume-tailoring.txt,
    prompts/humanize.txt
  </files>
  <action>
    1. In `scripts/engine/resume-to-profile.js`:
       - Inline the pure helper `atomizeExperienceBullets(bullets)` directly so that candidate profile extraction from uploaded PDF/DOCX resumes has zero dependency on `tailor-engine.js`.
       - Remove `const { atomizeExperienceBullets } = require('./tailor-engine');`.
    2. Remove legacy tailoring engine and document generation files via git/filesystem:
       - `scripts/engine/tailor-engine.js`
       - `scripts/engine/generate-resume-docx.js`
       - `scripts/engine/generate-resume-pdf.js`
       - `scripts/engine/pdf-ats-verifier.js`
       - `scripts/engine/factual-grounding-engine.js`
       - `scripts/engine/evidence-selector.js`
       - `scripts/engine/validate-tailored.js`
       - `scripts/admin/tailor-benchmark.js`
    3. Remove legacy tailoring and cover letter prompt files:
       - `prompts/resume-tailoring.txt`
       - `prompts/humanize.txt`
  </action>
  <verify>node -e "const fs = require('fs'); const purged = ['scripts/engine/tailor-engine.js', 'scripts/engine/generate-resume-docx.js', 'scripts/engine/generate-resume-pdf.js', 'scripts/engine/pdf-ats-verifier.js', 'scripts/engine/factual-grounding-engine.js', 'scripts/engine/evidence-selector.js', 'scripts/engine/validate-tailored.js', 'scripts/admin/tailor-benchmark.js', 'prompts/resume-tailoring.txt', 'prompts/humanize.txt']; for (const f of purged) { console.assert(!fs.existsSync(f), 'Must not exist: ' + f); } const r2p = require('./scripts/engine/resume-to-profile'); console.assert(typeof r2p.atomizeExperienceBullets === 'function', 'atomizeExperienceBullets must be preserved in resume-to-profile'); console.log('Plan 85.1 legacy tailoring files purged successfully');"</verify>
  <done>Legacy tailoring engines, document generators, benchmark scripts, and prompts are completely purged; candidate profile extraction remains self-contained.</done>
</task>

<task type="auto">
  <name>Plan 85.2: Backend Route Decoupling & Database Cleansing</name>
  <files>
    src/routes/jobs.js,
    src/routes/export.js,
    src/routes/profile.js,
    src/routes/pipeline.js
  </files>
  <action>
    1. In `src/routes/jobs.js`:
       - Remove `const { tailorJobApplication, getTailoredArtifactPaths } = require('../../scripts/engine/tailor-engine');`.
       - In `POST /api/jobs/apply`: Remove the call to `tailorJobApplication`. Enrich the job description if needed, update status to `'Applied'`, and return `{ success: true, appliedJob: { id: job.id, title: job.title, company: job.company, status: 'Applied' } }`.
       - In `POST /api/jobs/:id/submit-tailored`: Remove legacy tailoring invocation and update job status directly in `jobsDb`.
       - In `DELETE /api/jobs/pending/:id`: Remove `getTailoredArtifactPaths` artifact folder removal block.
    2. In `src/routes/export.js`:
       - Remove `buildFullDepthResumeDocx` and `buildFullDepthResumePdf` imports.
       - Refactor `/api/export/xlsx` and `/api/export/csv` to export application records without dead tailored file links.
       - Remove or cleanly stub `/api/resume/generate/:id/:format`, `/api/resume/cover-letter/:id`, `/api/resume/json/:id`, and `/api/resume/download/:filename`.
    3. In `src/routes/profile.js`:
       - Remove `const { inferSubskillCategory, atomizeExperienceBullets } = require('../../scripts/engine/tailor-engine');`.
       - In `POST /api/profile/confirmed-additions`, use fallback category `'Technical & Domain Competencies'` directly without `tailor-engine`.
    4. In `src/routes/pipeline.js`:
       - Remove the try/catch require of `../../scripts/engine/tailor-engine` for `resolveGuardedRoleTitle`.
  </action>
  <verify>node -e "const express = require('express'); require('./src/routes/jobs'); require('./src/routes/export'); require('./src/routes/profile'); require('./src/routes/pipeline'); console.log('Plan 85.2 backend routes decoupled successfully without errors');"</verify>
  <done>All backend routes are cleanly decoupled from tailoring engines with zero runtime errors or broken imports.</done>
</task>

<task type="auto">
  <name>Plan 85.3: Tailoring Test Suites, Fixtures & Package.json Scripts Purge</name>
  <files>
    tests/,
    tests/test-all-features-e2e.js,
    package.json
  </files>
  <action>
    1. Delete legacy tailoring test files from `tests/`:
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
       - `tests/fixtures/tailoring/` (delete entire directory)
    2. In `tests/test-all-features-e2e.js`:
       - Remove tailoring assertions from `POST /api/jobs/apply` test block (focus test strictly on application status tracking).
    3. In `package.json`:
       - Remove scripts: `"test:tailor"`, `"test:tailor:matrix"`, `"benchmark:tailor"`.
       - Update `"test"`: `"node tests/test-experience-calculator.js && node tests/test-llm-state.js && node tests/test-all-features-e2e.js && node tests/test-pdf-resume-parsing.js && node --test tests/test-phase42-streaming-relevance-autosave.test.js && node --test tests/test-phase84-boost-skills-hygiene.test.js"`.
       - Update `"test:all"`: `"npm test && node --test tests/test-all-jobboards.test.js && node --test tests/test-multi-country-resumes-matrix.test.js"`.
  </action>
  <verify>npm test</verify>
  <done>All legacy tailoring test files and fixtures are removed; package.json test scripts execute cleanly and pass.</done>
</task>

<task type="auto">
  <name>Plan 85.4: Frontend UI Decoupling & Tailored Data Artifacts Wipe</name>
  <files>
    public/js/opportunities.js,
    public/js/applied.js,
    public/js/custom-tailor.js,
    data/
  </files>
  <action>
    1. In `public/js/opportunities.js`:
       - Remove `downloadModalDocx`, `downloadModalPdf`, and legacy tailoring retry calls.
       - Simplify `applyJob` to call `POST /api/jobs/apply` and update card UI cleanly.
       - Clean `showApplicationPrompt` to prepare for the new tailoring architecture without referencing legacy PDF/DOCX or cover letter download endpoints.
    2. In `public/js/applied.js`:
       - Clean up references to `previewCardLetter` or old cover letter modals.
    3. In `public/js/custom-tailor.js`:
       - Clean up references to old tailoring endpoints.
    4. In `data/`:
       - Delete the `data/tailored/` folder and all subdirectories.
       - Delete all legacy generated `*_Resume_*.docx` and `*_Resume_*.pdf` files in `data/`.
  </action>
  <verify>node -e "const fs = require('fs'); console.assert(!fs.existsSync('./data/tailored'), 'data/tailored must be purged'); const files = fs.readdirSync('./data'); const oldArtifacts = files.filter(f => /_Resume_.*\.(pdf|docx)$/i.test(f)); console.assert(oldArtifacts.length === 0, 'Found leftover resume files: ' + oldArtifacts.length); console.log('Plan 85.4 frontend UI decoupling and data wipe verified');"</verify>
  <done>Frontend UI is decoupled from old tailoring and cover letter artifacts; data/tailored and old documents are completely wiped.</done>
</task>

<task type="auto">
  <name>Plan 85.5: Clean-Slate Verification & Full Test Pass</name>
  <files>
    package.json
  </files>
  <action>
    1. Run complete core test suite:
       - `npm test`
       - `npm run test:boards`
       - `npm run test:e2e`
       - `node --test tests/test-phase84-boost-skills-hygiene.test.js`
    2. Rebuild and restart Docker container:
       - `docker compose up -d --build web`
    3. Verify Docker container status:
       - Verify healthy status and no missing module or broken require errors in `docker compose logs --tail=50 web`.
  </action>
  <verify>docker compose ps</verify>
  <done>Clean slate established: all remaining core functionality (ingestion, profile parsing, matching, tracking) passes 100%, and Docker container runs healthy.</done>
</task>

---

## Success Criteria
1. **Total Tailoring Engine Purge**: `scripts/engine/tailor-engine.js` (85 KB), document generators, verifiers, and prompts are completely removed.
2. **Zero Tailoring Dead Code in Routes**: Backend routes (`jobs.js`, `export.js`, `profile.js`, `pipeline.js`) have zero dangling references or broken requires.
3. **Clean Test Suite**: All legacy tailoring test files and fixtures deleted; `npm test` runs fast, cleanly, and with 100% pass rate.
4. **Data Cleansed**: `data/tailored/` and all old resume DOCX/PDF artifacts are wiped.
5. **Core Application Intact**: Ingestion, Scraping, Candidate Profile Parsing, Job Matching, and Application Tracking are 100% functional and error-free.
6. **Docker Healthy**: Container rebuilds and runs with zero errors.

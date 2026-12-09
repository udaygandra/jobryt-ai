# Phase 138 Summary: User-Confirmed Metric Preservation, Custom Portal Q&A Drafter & Cover Letter DOCX/PDF Downloads

> **Status**: ✅ Complete  
> **Date**: 2026-12-01

## What Was Built

### 1. User-Confirmed Metric Preservation & Interactive Metric Prompts
- **[scripts/engine/tailor-fact-verifier.js](../../scripts/engine/tailor-fact-verifier.js)**: Extended `verifyFactualGrounding()` to whitelist quantified metrics extracted from `jobContext.confirmed_metrics` and `jobContext.user_authored_texts` (`custom_reformulations`, `custom_summary`, `custom_cover_letter`) so numbers explicitly typed by the candidate survive `.docx`/`.pdf` builds intact while LLM-hallucinated metrics on unedited bullets continue to be scrubbed.
- **[src/routes/jobs.js](../../src/routes/jobs.js)** & **[public/js/opportunities.js](../../public/js/opportunities.js)**: Persisted `custom_metrics` in `POST /api/jobs/reformulations` and `resume.json`, passed user-authored texts and confirmed metrics into `verifyFactualGrounding()` during `/apply` and `/build-artifacts`, and wired `#pkg-modal-metrics-list` inputs with a **Save** button (`saveModalMetricInput()`).

### 2. Custom Employer Portal Question Drafter & Lazy Cache Backfill
- **[scripts/engine/tailor-drafter.js](../../scripts/engine/tailor-drafter.js)**: Implemented and exported `draftCustomPortalAnswer(question, profile, job, gapAnalysis, confirmedSkills, options)` generating concise, profile-grounded answers validated by `verifyProseGrounding()` with an immediate deterministic STAR/evidence fallback.
- **[src/routes/jobs.js](../../src/routes/jobs.js)**:
  - Added lazy backfill (`buildApplicationQaAndStarDrafts()` + `section_status`) on `POST /api/jobs/apply` cache-first replay for pre-137 `resume.json` records.
  - Added `POST /api/jobs/draft-answer` and `POST /api/jobs/:id/draft-answer` bounded by `withLlmTailorSlot()` and persisted atomically to `resume.json`.
- **[public/index.html](../../public/index.html)** & **[public/js/opportunities.js](../../public/js/opportunities.js)**: Added the **"Paste Custom Employer Portal Question"** bar + **`Draft Grounded Answer`** (`draftCustomModalQuestion()`) inside `#pkg-tab-panel-qa` and hoisted `renderModalQaDraftsList()`.

### 3. Cover Letter `.docx` & `.pdf` Downloads End-to-End
- **[src/routes/jobs.js](../../src/routes/jobs.js)**: Copied rendered Cover Letter `.docx` and `.pdf` files to `dataDir`, persisted `cover_docx_filename` and `cover_pdf_filename` on `resume.json` and `appliedJob`, and returned them from `/apply` and `/build-artifacts`.
- **[public/index.html](../../public/index.html)** & **[public/js/opportunities.js](../../public/js/opportunities.js)**: Added **`Word (.docx)`** (`downloadModalCoverDocx()`) and **`PDF (.pdf)`** (`downloadModalCoverPdf()`) download buttons in the **Cover Letter** modal tab.

## Verification Results
- **Syntax Checks (`node --check`)**: Passed on host and inside `jobryt-ai-web-1` for `tailor-fact-verifier.js`, `tailor-drafter.js`, `src/routes/jobs.js`, and `public/js/opportunities.js`.
- **All 12 QA/Regression Suites Passed (`exit code 0`)**:
  - `tests/test-phase138-hitl-metrics-cover-qa.test.js`
  - `test-phase137` through `test-phase129`, `test-phase115`, `test-phase116`.
- **Live Container E2E (`http://127.0.0.1:3000`, `jobryt-ai-web-1`)**: Verified served UI controls (`#btn-modal-cover-docx`, `#btn-modal-cover-pdf`, `#pkg-modal-custom-qa-input`), cached `Q&A & STAR` replay (`qaDrafts=4`), and live Cover Letter `.docx`/`.pdf` download (`HTTP 200`).

---
phase: 138
plan: 1
wave: 1
---

# Plan 138.1: User-Confirmed Metric Preservation, Custom Portal Q&A Generator, Lazy Cache Backfill & Cover Letter DOCX/PDF Downloads

## Objective
Close the four remaining end-to-end Human-in-the-Loop gaps discovered after Phase 137 across all global professions and 20+ countries (zero new dependencies, zero `master-profile.json` mutation):
1. **Fix Silent Deletion of User-Entered Metrics & Wire Dead Metric Inputs**: Currently `verifyFactualGrounding()` (`tailor-fact-verifier.js`) silently scrubs quantified numbers (`25%`, `$1.2M`, `10x`) that the user *explicitly typed* in inline bullet/summary/cover-letter edits, and `#pkg-modal-metrics-list` inputs in the modal have no save handler.
2. **Expose Cover Letter `.docx` & `.pdf` Downloads**: `handleBuildArtifacts()` already renders Cover Letter `.docx` and `.pdf` files on disk on every build, yet neither copies them to `dataDir` nor exposes `cover_docx_filename` / `cover_pdf_filename` or download buttons in the `Cover Letter` tab.
3. **Interactive Custom Employer Portal Question Drafter & Lazy Cache Backfill**: Allow candidates to paste any custom employer application question (Greenhouse, Workday, Lever, hospital/government portals) into the `Q&A & STAR` tab (`POST /api/jobs/:id/draft-answer`) to generate a `verifyProseGrounding`-checked answer, and lazily backfill `application_qa_drafts` + `section_status` when replaying pre-137 cached `resume.json` files.

## Context
- `GEMINI.md` (Global 20+ Country, All-Industry Zero-Hardcoding Mandate)
- `scripts/engine/tailor-fact-verifier.js`
- `scripts/engine/tailor-drafter.js`
- `src/routes/jobs.js`
- `public/index.html`
- `public/js/opportunities.js`

## Tasks

<task type="auto">
  <name>Task 1: Preserve User-Confirmed Metrics & Wire Interactive Metric Prompts</name>
  <files>scripts/engine/tailor-fact-verifier.js, src/routes/jobs.js, public/js/opportunities.js</files>
  <action>
    - In `scripts/engine/tailor-fact-verifier.js`: accept `jobContext.confirmed_metrics` (array of strings) and `jobContext.user_authored_texts` (array of user-saved `custom_reformulations`, `custom_summary`, `custom_cover_letter` strings), adding `extractMetrics(...)` from those user-authored/confirmed strings into `masterMetrics` so `verifyFactualGrounding()` NEVER scrubs numbers the human user explicitly typed, while still scrubbing ungrounded LLM-hallucinated metrics on non-custom text.
    - In `src/routes/jobs.js`: persist `confirmed_metrics` (`customMetrics` map `{ [promptIdx]: { bulletKey, text } }`) in `POST /api/jobs/reformulations`, `resume.json`, and `handleBuildArtifacts`, passing user-authored `custom_reformulations`, `custom_summary`, `custom_cover_letter`, and `confirmed_metrics` into `verifyFactualGrounding()`.
    - In `public/js/opportunities.js`: wire `#pkg-modal-metrics-list` inputs with a `Save Metric Note` button (`saveModalMetricInput(idx)`) that saves the candidate's metric context to the application package so nothing typed in the modal is ever lost.
    - Avoid mutating `master-profile.json` under any circumstance.
  </action>
  <verify>node tests/test-phase138-hitl-metrics-cover-qa.test.js</verify>
  <done>User-typed metrics in custom bullet/summary/cover-letter edits survive `POST /api/jobs/build-artifacts` 100% intact, while ungrounded LLM metrics on non-custom bullets are still scrubbed.</done>
</task>

<task type="auto">
  <name>Task 2: Custom Portal Question Drafter (`draftCustomPortalAnswer`) & Lazy Cache Q&A Backfill</name>
  <files>scripts/engine/tailor-drafter.js, src/routes/jobs.js, public/index.html, public/js/opportunities.js</files>
  <action>
    - In `scripts/engine/tailor-drafter.js`: implement and export `draftCustomPortalAnswer(question, profile, job, gapAnalysis, confirmedSkills, options)` — generates a concise (40–130 words), profession-neutral, STAR/evidence-backed answer to any custom employer screening question using Gemini (`withLlmTailorSlot`), strictly validated through `verifyProseGrounding(..., { allowTargetEmployer: true })` with an immediate deterministic evidence-backed fallback if the LLM times out or fails grounding.
    - In `src/routes/jobs.js`:
      1) On `POST /api/jobs/apply` cache-first replay, if `prevJson.application_qa_drafts` is missing/empty, lazily synthesize and return `buildApplicationQaAndStarDrafts(...)` in `<2ms` so existing cached jobs immediately populate the `Q&A & STAR` tab without requiring a full re-tailor.
      2) Add `POST /api/jobs/:id/draft-answer` accepting `{ question }`, appending `{ id, question, answer, isCustomQuestion: true }` to `record.application_qa_drafts` in `resume.json` and returning the updated list.
    - In `public/index.html` & `public/js/opportunities.js`: add a compact "Ask / Paste Employer Application Question" bar at the top of `#pkg-tab-panel-qa` with a `Draft Grounded Answer` button (`draftCustomModalQuestion()`).
  </action>
  <verify>node tests/test-phase138-hitl-metrics-cover-qa.test.js</verify>
  <done>Pre-137 cached jobs automatically populate 4 Q&A/STAR drafts on open, and `POST /api/jobs/:id/draft-answer` returns truth-gated answers across Nursing, Finance, Trades, and Software personas with zero hallucinated tools/metrics.</done>
</task>

<task type="auto">
  <name>Task 3: Wire Cover Letter `.docx` & `.pdf` Downloads End-to-End + Full Multi-Domain Verification</name>
  <files>src/routes/jobs.js, public/index.html, public/js/opportunities.js, tests/test-phase138-hitl-metrics-cover-qa.test.js</files>
  <action>
    - In `src/routes/jobs.js` (`POST /api/jobs/apply` artifact path and `handleBuildArtifacts`): copy rendered `docxCoverPath` and `pdfCoverPath` into `dataDir` alongside the resume files, persist `cover_docx_filename` and `cover_pdf_filename` on `record` and `appliedJob`, and return them in the JSON response.
    - In `public/index.html` & `public/js/opportunities.js`: add `Word (.docx)` (`downloadModalCoverDocx()`) and `PDF (.pdf)` (`downloadModalCoverPdf()`) download buttons in `#pkg-tab-panel-letter` next to `✎ Edit Letter` and `Copy Letter`, using `ensureModalArtifactsBuilt()`.
    - Write `tests/test-phase138-hitl-metrics-cover-qa.test.js` testing all 3 tasks across global personas (Healthcare UK, Finance US, Skilled Trades CA, Hospitality AU, Software DE), run all 12 QA suites (`138`..`129`, `115`, `116`), and verify live on `jobryt-ai-web-1`.
  </action>
  <verify>node tests/test-phase138-hitl-metrics-cover-qa.test.js</verify>
  <done>Cover letter `.docx` and `.pdf` files are downloadable via `/api/resume/download/:filename`, all 12 QA suites exit 0, and live container verification passes.</done>
</task>

## Success Criteria
- [ ] User-typed metrics in custom edits survive `verifyFactualGrounding` and `build-artifacts` while LLM-hallucinated metrics on non-custom bullets are still scrubbed.
- [ ] Pre-137 cached jobs lazily populate `application_qa_drafts` on modal open without requiring AI regeneration.
- [ ] `POST /api/jobs/:id/draft-answer` generates truth-gated answers to arbitrary employer screening questions across all professions.
- [ ] Cover Letter `.docx` and `.pdf` files are persisted, exposed on `appliedJob`, and downloadable from the `Cover Letter` tab.
- [ ] All 12 QA suites (`138`..`129`, `115`, `116`) pass with zero regressions and `master-profile.json` remains 100% immutable.

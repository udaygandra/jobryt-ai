# Phase 99: High-Speed Unified Single-Pass Tailoring Architecture (CareerOps + AI-Job-Search + HireRaft Strategy) & Legacy Slop Purge

## 1. Objective

Cut resume + cover letter tailoring latency from **45–90 seconds down to ~2–4 seconds** (or **< 50ms** in deterministic mode) while **increasing tailoring quality** across all roles, industries, countries, and work types, and purging obsolete test/code bloat:

1. **Single-Pass Unified LLM Tailoring (`tailor-drafter.js` & `prompts/tailor-resume.txt`)**:
   - Combine Resume + Cover Letter generation into **1 unified JSON LLM call** (`{ targetRole, tailoredSummary, tailoredExperience, coverLetter }`) instead of 2 sequential LLM calls.
   - Skip redundant `categorizedSkills` regeneration inside the LLM call (since `buildCategorizedSkills()` deterministically preserves 100% of verified skills + `supportedByResume` + `confirmedSkills` and orders JD matches first in < 1ms, saving ~400 output tokens and ~1.5s of LLM generation time).
2. **Instant Deterministic Pre/Post-Gates by Default (`src/routes/jobs.js` & `tailor-reviewer.js`)**:
   - Mirror `tools/career-ops/modes/pdf.md`: run the 3-bucket gap classifier, adversarial hiring-manager audit (`runLocalReviewerAudit` + `applyReviewerStructuredEdits`), anti-fabrication fact gate (`verifyFactualGrounding`), keyword coverage (`computeKeywordCoverage`), and 1-to-1 diff generator (`generateTailoringDiff`) **100% deterministically in < 15ms** by default (with opt-in `useLlmReviewer: true` if deep LLM critique is ever explicitly requested).
   - Skip `enrichJobRecord(job)` HTTP scraping during `POST /api/jobs/apply` whenever `job.description` already has `>= 350` characters.
   - Render `.docx` resume, `.pdf` resume, `.docx` cover letter, and `.pdf` cover letter **in parallel** via `Promise.all()`.
3. **Fast-First Gemini Waterfall & Fail-Fast Timeout (`gemini-models.js`, `llm-provider.js`, `llm_state.json`)**:
   - Reorder `GEMINI_WATERFALL` so fast, JSON-native Gemini Flash & Flash-Lite models (`gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3-flash-preview`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro`) always run **before** slow `gemma-4-*` models.
   - Reduce per-attempt request timeout from `15000ms` to `8000ms` and un-blacklist `gemini-2.5-flash` / `gemini-2.5-pro` in `data/tracking/llm_state.json`.
4. **Code & Legacy Test Slop Cleanup**:
   - Remove obsolete one-off historical phase test files from `tests/` that were superseded by the unified engine, keeping a clean, fast, comprehensive test suite.

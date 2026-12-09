# Phase 137 Plan: Prose Truth Gates, Single-Flight Reliability & Human-in-the-Loop Tailoring Suite

> **Milestone**: v1.2-Polish-and-Optimization  
> **Scope**: All 3 Waves (Zero-Dependency Deterministic + Gemini, 20+ Countries, All Industries)

## Objectives
1. **Wave 1 (Truth & Grounding)**:
   - Add `verifyProseGrounding()` for LLM Summaries and Cover Letters (blocking ungrounded metrics, inflated years, target-employer summary leaks, and ungrounded tools/acronyms).
   - Replace the static template fallback in `buildDeterministicCoverLetter()` with a profession-neutral, evidence-driven 4-paragraph letter quoting the candidate's top JD-matched verified bullets and role/company context.
   - Add metric-loss (`missing_source_metric`) and core-skill-loss (`dropped_source_skill`) checks to `verifyBulletRewriteTruth()` while allowing acronym expansions (`EMR -> Electronic Health Records (EHR)`).
   - Scrub ungrounded cover-letter metrics in `verifyFactualGrounding()`.
2. **Wave 2 (Reliability & Transparency)**:
   - Surface per-section status (`sectionStatus`: `skills`, `summary`, `rewrites`, `coverLetter`) and a 1-click **`↻ Regenerate`** action in the modal.
   - Add bounded LLM tailoring concurrency (`MAX_CONCURRENT_LLM_TAILORS = 2`) in `src/routes/jobs.js` and timeout-smart fast-fail in `callLlmWithRetry()`.
   - Track deterministic original bullet IDs (`_bulletOrigIdxMap`) into `preserveBulletEvidenceAnchors()` and resolve off-by-index LLM rewrite responses safely.
   - Prioritize `Requirements`, `Qualifications`, `Nice-to-Have`, and `Tasks` sections in `buildPrioritizedJdExcerpt()` (`<= 7500` chars) so late-document requirements are never truncated.
3. **Wave 3 (Human-in-the-Loop Capabilities)**:
   - **Tailoring Depth** (`light` | `standard` | `deep`) selector in UI and backend.
   - **Verified Alternative Phrasings** (`alternatives` + `⇄ Try Alt` button) on bullet rewrites.
   - **Summary & Cover Letter Inline Diff & Edit** (`customSummary`, `customCoverLetter`) persisted into `.docx`/`.pdf` artifact builds.
   - **Evidenced-Skill Bullet Citation** (`at Role` + exact resume bullet quote) hydrated from `gap_analysis.supportedByResume`.
   - **Fit Gate & Posting Legitimacy Evaluator** (`evaluatePostingFitAndLegitimacy()` in `posting-guard.js`) surfaced on feed cards and inside the modal.
   - **Application Q&A & STAR Story Drafts** (`buildApplicationQaAndStarDrafts()`, 4 profile-grounded answers in a dedicated `Q&A & STAR` modal tab with `Copy` and `Save Edit`).

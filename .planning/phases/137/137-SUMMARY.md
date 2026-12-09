# Phase 137 Summary: Prose Truth Gates, Single-Flight Reliability & Human-in-the-Loop Tailoring Suite

> **Status**: ✅ Complete  
> **Date**: 2026-11-30

## What Was Built (Waves 1, 2 & 3)

### Wave 1: Summary & Cover Letter Truth Gates + Evidence-Driven Letters + Loss Guards
- **[scripts/engine/tailor-drafter.js](../../scripts/engine/tailor-drafter.js)**:
  - Added and exported `verifyProseGrounding(text, profile, confirmedSkills, job, options)` validating both `draftTailoredSummaryWithLlm()` (`allowTargetEmployer: false`) and LLM `coverLetter` (`allowTargetEmployer: true`) against inflated years, ungrounded quantified metrics, target-employer leaks, and ungrounded tools/acronyms.
  - Rebuilt `buildDeterministicCoverLetter()` using `selectTopJdAlignedProofs()` so every fallback cover letter dynamically weaves the candidate's top 1–2 JD-matched verified bullets with real role/employer context across any profession, eliminating generic canned claims and fixing `[object Object]` on `peerBridges`.
  - Added `missing_source_metric` and `dropped_source_skill` guards (with `+30`-char acronym-expansion allowance) in `verifyBulletRewriteTruth()`.
- **[scripts/engine/tailor-fact-verifier.js](../../scripts/engine/tailor-fact-verifier.js)**: Added cover-letter metric auditing and scrubbing in `verifyFactualGrounding()`.

### Wave 2: Bounded Concurrency, Timeout-Smart Retry, Stable Bullet IDs, JD Section Priority & Per-Section Status
- **[scripts/engine/tailor-drafter.js](../../scripts/engine/tailor-drafter.js)**:
  - Updated `callLlmWithRetry()` to skip duplicate retries when attempt 1 fails with timeout/abort/429/cooldown errors.
  - Added non-enumerable `_bulletOrigIdxMap` in `buildDeterministicResume()`, wired into `preserveBulletEvidenceAnchors()`, plus candidate-similarity index alignment when LLMs 0-index `roleCandidates`.
  - Added `buildPrioritizedJdExcerpt()` (`<= 7500` chars) prioritizing `requirements`/`qualifications`/`nice_to_have`/`tasks` blocks via `segmentJdBlocks()`.
  - Added structured `sectionStatus` telemetry (`skills`, `summary`, `rewrites`, `coverLetter`).
- **[src/routes/jobs.js](../../src/routes/jobs.js)**: Added `withLlmTailorSlot()` (`MAX_CONCURRENT_LLM_TAILORS = 2`) to prevent parallel `/apply` bursts from exhausting the Gemini key pool.

### Wave 3: Tailoring Depth, Alternatives, Inline Prose Edits, Fit/Legitimacy Flags & Q&A + STAR Drafts
- **[scripts/engine/tailor-drafter.js](../../scripts/engine/tailor-drafter.js)** & **[scripts/engine/tailor-diff.js](../../scripts/engine/tailor-diff.js)**:
  - Added `tailoringDepth` (`light`, `standard`, `deep`), truth-checked `alternatives` on bullet rewrites, `summaryDiff.wordDiff`, and `buildApplicationQaAndStarDrafts()` (4 profile-grounded Application Q&A & STAR drafts).
- **[scripts/engine/posting-guard.js](../../scripts/engine/posting-guard.js)**: Added `evaluatePostingFitAndLegitimacy()` flagging low-fit (`<62%` or high skill gap), evergreen talent pools, predatory/unpaid/commission-only terms, vague stubs, and sanitized hidden text.
- **[src/routes/jobs.js](../../src/routes/jobs.js)**, **[public/index.html](../../public/index.html)** & **[public/js/opportunities.js](../../public/js/opportunities.js)**:
  - Added `Depth: Light | Standard | Deep` selector, **`↻ Regenerate`** / **`↻ Retry AI`**, per-section status line, evidenced-skill bullet quote hydration, **`⇄ Try Alt`**, inline **`✎ Edit Summary`** & **`✎ Edit Letter`** persisted through `POST /api/jobs/reformulations` and `POST /api/jobs/build-artifacts`, feed/modal posting-signal pills, and the **`Q&A & STAR`** modal tab.

## Verification Results
- **Syntax Checks (`node --check`)**: Passed on host and inside `jobryt-ai-web-1` across all 6 modified JS files.
- **11/11 QA & Regression Suites Passed (`exit code 0`)**:
  - `tests/test-phase137-truth-reliability-hitl.test.js` + `test-phase136` through `test-phase129`, `test-phase115`, `test-phase116`.
- **Sequential Live Container E2E (`http://127.0.0.1:3000`)**: Verified `posting_signals` on `GET /pending`, `Light` (`737ms`, 0 LLM calls), `Standard`, and `Deep` tailoring depths, verified LLM cover letters passing `verifyProseGrounding`, 4 Q&A/STAR drafts per job, and live HTML modal controls.

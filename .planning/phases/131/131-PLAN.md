# Phase 131 Plan: Single Canonical Skill Ledger (Main Feed Card ↔ Apply & Tailor Modal Parity)

## Objective
Unify skill extraction, validation, and classification between the Main Feed Card and the Apply & Tailor Modal so both views share one Single Canonical Skill Ledger and never diverge.

## Steps
1. **`scripts/engine/tailor-gap-classifier.js`**: Add and export `reconcileJobSkills(rawCandidates, profile, options)` to canonicalize, noise-filter (`isLegitimateCompetency(..., profile)`), and classify competencies into `key_matched_skills`, `supported_by_resume`, `missing_skills` / `hard_gaps`, and `requirements`.
2. **`scripts/engine/node-logic.js`**: Invoke `reconcileJobSkills` inside `runParseScore` on raw LLM + board skill candidates so Main Feed Cards only display validated, profile-grounded skills.
3. **`scripts/engine/tailor-drafter.js`**: Forward `options.profile` into `extractJdSkillsWithLlm` (`isLegitimateCompetency`), seed `initialReqs` from the deduplicated union of card/job skill fields (`requirements`, `key_matched_skills`, `supported_by_resume`, `missing_skills`), and add `flattenProfileSkills(skills)` across array and category-map profile skill handlers.
4. **`scripts/engine/term-matcher.js`**: Add `isCapitalizedExperienceEvidence(term, profile)` so capitalized tools/platforms evidenced in `profile.experience`, `projects`, or `certifications` (e.g., `Epic`, `Spark`) are not dropped by single-word POS tagging.
5. **`scripts/core/jobs-db.js` & `src/routes/jobs.js`**: Add `updatePendingJobIfPresent(job)` and sync updated skills/confirmations back to `pending_jobs` SQLite on `commit: false` calls.
6. **`public/js/opportunities.js`**: Extract `renderCardRequiredStackHtml(job)` and live-update `#job-card-<id> .js-card-required-stack` whenever `showApplicationPrompt` opens, confirms, or unconfirms skills.
7. **Verification**: Add and pass `tests/test-phase131-skill-ledger-parity.test.js` and run full syntax + regression checks (`130`, `129`, `115`, `116`).

# Phase 130 Plan: Immutable Requirements Lock, Exact 1-for-1 Skill Confirmation Math, LLM Preservation & Multi-Click Serialization

## Objective
Fix all skill-confirmation bugs and discrepancies when confirming or removing missing skills in the Tailored Package modal:
- Prevent confirming 1 missing skill from collapsing remaining missing skills to `0 gaps` / `100% Match`.
- Include newly confirmed skills in `keyword_coverage.matched` and `gap_analysis.existing`.
- Support clean **Undo** (`unconfirmSkill`) back to `missing` without mutating `master-profile.json`.
- Preserve LLM-generated artifacts (`cover_letter`, `tailoring_diff`, `suggested_deletions`, `recruiter_risk_map`, `approved_reformulations`) during `skipLlm: true` confirmations/undos.
- Serialize rapid multi-clicks (`+ Confirm & Add` / undo) in `public/js/opportunities.js`.
- Support both array and category-map `profile.skills` schemas in `tailor-drafter.js` and `tailor-fact-verifier.js`.

## Execution Steps
1. **`src/routes/jobs.js`**: Reconstruct `job.requirements` from `prevJson.requirements` and `prevJson.gap_analysis`, persist `combinedJdRequirements` onto `resume.json`, support `unconfirmSkill`, apply `confirmed_skills` and `unconfirmSkill` to `reconciledGap` BEFORE `computeKeywordCoverage`, and preserve LLM `cover_letter`, `tailoring_diff`, `suggested_deletions`, and `recruiter_risk_map` on `hasConfirmationChange && effectiveSkipLlm`.
2. **`public/js/opportunities.js`**: Serialize `confirmModalSkill` / `unconfirmModalSkill` with `_enqueueModalSkillMutation`, pass `confirmedSkills`, render `×` undo controls on confirmed skill chips, and reconcile `#pkg-modal-unmatched-count` & `#pkg-modal-tab-gap-badge` after `filteredHardGaps`.
3. **`scripts/engine/tailor-drafter.js` & `scripts/engine/tailor-fact-verifier.js`**: Add `flattenProfileSkills(skills)` helper so array and category-object `profile.skills` formats never throw during confirmation/tailoring.
4. **QA/SDET Verification**: Add `tests/test-phase130-skill-confirmation-qa.test.js` testing the live Express router across 1-of-5 confirmation, sequential conservation law, undo + master profile immutability, and LLM artifact preservation, and run regression suites `129`, `115`, `116`.

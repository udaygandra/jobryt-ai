# Phase 130 Summary: Immutable Requirements Lock, Exact 1-for-1 Skill Confirmation Math, LLM Preservation & Multi-Click Serialization

**Status:** ✅ Complete

## Root Causes Resolved
1. **Requirements Collapse (`0 gaps`, `100% Match`)**: `data/tailored/*/resume.json` persisted `requirements: []`, so re-entering `POST /api/jobs/apply` with `skipLlm: true` on a skill click re-ran deterministic regex extraction over a truncated JD, dropping LLM-extracted gap requirements. Fixed by reconstructing `job.requirements` from `prevJson.requirements`, `prevJson.gap_analysis`, `prevJson.missing_skills`, and `prevJson.hard_gaps`, and persisting `combinedJdRequirements` back to `resume.json`.
2. **Confirmed Skill Omitted from `keyword_coverage.matched`**: `job.confirmed_skills` was merged AFTER `computeKeywordCoverage` ran instead of before. Moved confirmation & undo reconciliation onto `reconciledGap` BEFORE `computeKeywordCoverage`, keeping `keywordCoverage` and `gapAnalysis` 1-for-1 synchronized.
3. **LLM Artifact Overwrites on `skipLlm: true` Confirmations**: Preserved `prevJson.cover_letter`, `prevJson.tailoring_diff`, `prevJson.suggested_deletions`, and `prevJson.recruiter_risk_map` across confirmation and undo mutations.
4. **Rapid Multi-Click Races & Missing Undo**: Serialized `window.confirmModalSkill` and `window.unconfirmModalSkill` via `_enqueueModalSkillMutation` in `public/js/opportunities.js`, synced `#pkg-modal-unmatched-count` / `#pkg-modal-tab-gap-badge` after `filteredHardGaps`, and rendered inline `×` undo buttons for user-confirmed chips in `#pkg-modal-insights-keywords-cloud`.
5. **Object-Map `profile.skills` Safety**: Added shared `flattenProfileSkills(skills)` helper in `scripts/engine/tailor-drafter.js` and `scripts/engine/tailor-fact-verifier.js` so profiles storing `skills` as either an array or category-keyed object never throw `TypeError`.

## Verification Results
- `node --check src/routes/jobs.js` — passed
- `node --check scripts/engine/tailor-drafter.js` — passed
- `node --check scripts/engine/tailor-fact-verifier.js` — passed
- `node --check public/js/opportunities.js` — passed
- `node tests/test-phase130-skill-confirmation-qa.test.js` — all 4 E2E QA/SDET tests passed (`3->4->5` matched, `4->3->2` missing, `totalKeywords=7`, undo `5->4` / `2->3`, immutable `master-profile.json`, preserved LLM artifacts)
- `node tests/test-phase129-skill-match-bar-integrity.test.js` — passed
- `node tests/test-phase115.js` — passed
- `node tests/test-phase116.js` — passed

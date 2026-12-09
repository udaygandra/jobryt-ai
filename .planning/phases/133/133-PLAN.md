# Phase 133 Plan: Zero-Hardcoding Purge, Universal Tailoring Engine, Concurrency Safety & 20-Job Global Validation

> **Milestone**: v1.2-Polish-and-Optimization  
> **Phase**: 133

## Objectives
1. **Zero-Hardcoding Purge across Profile, Geo, Recruiter Search & Skill Filtering**:
   - Remove Capco-specific phrases from `scripts/engine/canonical-skill-registry.js` and replace with universal linguistic/structural prose guards (`GENERIC_PEOPLE_NOUN_RE`, `GENERIC_OUTCOME_HEAD_RE`).
   - Replace hardcoded `target_titles`, `locations`, and `skills` fallbacks in `src/routes/profile.js` with neutral empty arrays `[]`.
   - Replace hardcoded `(Canada OR USA)` and `"engineering manager"` in `src/routes/recruiters.js` with dynamic country lookup via `scripts/core/geo-helper.js` (`detectCountryFromLocation`, `GLOBAL_MARKETS`) and domain-neutral leadership roles.
   - Change `getCandidateAllowedCountries` fallback default in `scripts/core/geo-helper.js` from `'CA'` to `'AUTO'` / `'ALL'`.

2. **Universal Tailoring Quality Upgrade (`scripts/engine/tailor-drafter.js`)**:
   - Invert `inferSkillCategory` priority so bullet co-occurrence and candidate category stem affinity lead before static fallback rules.
   - Remove Data-Analyst-only `subTechniqueRe` special case from `buildFunctionalPeerBridges`.
   - Upgrade `buildCategorizedSkills` with trailing punctuation stripping, canonical alias normalization, `isProseClauseNoise` filtering, cross-category global deduplication, Jaccard stem consolidation (`<= 8` categories), and JD-hit descending sorting.
   - Add `FLUFF_TAIL_RE`, `REWRITE_EQUIVALENCE_GROUPS`, and `expandRewriteGroundTerms` into `verifyBulletRewriteTruth` and `preserveBulletEvidenceAnchors` to reject boilerplate fluff grafting while permitting truthful verified equivalence swaps across software, clinical healthcare, accounting/finance, engineering, and hospitality.
   - Tighten `synthesizeEvidenceTracedSummaryPillars` (`<= 24`-word proof anchor) and `buildAuthenticTailoredSummary` (adaptive 0-year/new-grad vs experienced framing, `<= 65` words, zero `"grounded in verified experience"`).
   - Add `pageBudget` telemetry and gate overflow `suggestedDeletions` to `totalBulletsCount > 18`; expose `pageBudget` in `finalizeDraftedApplication`.

3. **Concurrency Safety & Stale-Response Elimination**:
   - Add per-job async mutex `withJobLock` and atomic `writeJsonAtomic` (temp file + `fs.renameSync`) in `src/routes/jobs.js` across mutating routes (`POST /apply`, `POST /:id/refresh-details`, `handleBuildArtifacts`, `handleSaveReformulations`).
   - Add monotonic `window._activeModalRequestSeq` guard in `public/js/opportunities.js` across `applyToJob`, `confirmModalSkill`, and `unconfirmModalSkill`.

4. **Verification**:
   - Validate across a **20-job global multi-industry benchmark** (16+ countries, 0-year entry level to executive director), anti-fluff & equivalence truth checks, zero-hardcoding invariants, a **5-way parallel HTTP concurrency stress test**, plus existing regression suites (`132`, `131`, `130`, `129`, `115`, `116`).

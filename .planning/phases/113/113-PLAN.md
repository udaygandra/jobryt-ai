# Phase 113 Plan: Opt-In Reformulations, Zero Silent Bullet Deletion & Thorough Universal JD Gap Extraction

**Phase:** 113
**Status:** 📋 Planned
**Research:** [113-RESEARCH.md](.planning/phases/113/113-RESEARCH.md)

> **Universal Design Mandate (`GEMINI.md`):**
> JobRyt AI serves job seekers worldwide across **20+ countries** and **all industries & professions**. Never hardcode examples, wordlists, or heuristics tailored to any single candidate profile or single target role. All extraction, gap classification, deletion suggestions, and tests must be universal and validated across multiple diverse industries.

---

## Plan 113.1: Retain All Master Bullets & Generate Optional Deletion Suggestions
**Goal:** Stop silently slicing off master resume bullets and instead surface duplicate/out-of-scope removal suggestions for user approval.

### Tasks
1. **`scripts/engine/tailor-drafter.js` (`buildDeterministicResume` & `finalizeDraftedApplication`)**:
   - Remove `.slice(0, maxBulletsPerRole)` and `.slice(0, unrelatedMax)` so **100%** of master bullets are preserved and relevance-ordered (reordering needs no user confirmation).
   - Compute `suggestedDeletions`: flag bullets that are either near-duplicates (`tokenSimilarity >= 0.72`) of an earlier higher-scoring bullet in the same role, OR low-relevance (`score === 0` / beyond `maxBulletsPerRole`) relative to the JD's interview scope.
   - Return `suggestedDeletions` on `drafted` / `resume.json` / `appliedJob`.

---

## Plan 113.2: Opt-In Reformulation & Deletion Approval (`=== true` Only) + UI Controls
**Goal:** Make reformulations and deletions strictly opt-in (`pending` by default); include them in DOCX/PDF **only** when the user clicks `✓ Approve` / `✓ Remove`.

### Tasks
1. **`src/routes/jobs.js` (`handleBuildArtifacts`, `handleSaveReformulations`, `apply`)**:
   - Change reformulation gate from `approvedReformulations[key] !== false` to **`approvedReformulations[key] === true`**.
   - Accept and persist `approved_deletions` (`approvedDeletions`), and filter out a bullet during DOCX/PDF build **only** when `approvedDeletions[key] === true`.
   - Persist `suggested_deletions` and `approved_deletions` on `resume.json` and `appliedJob`.
2. **`public/js/opportunities.js`**:
   - Do **not** pre-set `window.currentApprovedReformulations[key] = true` on modal load; leave undecided keys as `undefined` (`Pending Review` neutral pill, outline `✓ Approve` and `✕ Deny` buttons).
   - Add `window.toggleDeletionApproval(key, approved)` and render `✓ Remove` (green) / `✕ Keep` (red) controls on bullets matching `suggestedDeletions` (default `Keep`).
   - Pass both `approvedReformulations` and `approvedDeletions` in `ensureModalArtifactsBuilt()`.

---

## Plan 113.3: Thorough Universal JD Skill & Gap Extraction (Hiring-Manager Logic, Zero Half-Words)
**Goal:** Thoroughly compare the full JD against the candidate's master profile so all genuine missing JD skills/qualifications are surfaced cleanly without half-words (e.g. never splitting `"Data Analysis"` into `"Data"` and `"Analysis"`) or random generic words.

### Tasks
1. **`scripts/engine/requirement-extractor.js` (`extractSkillCandidatesFromLines` & `isLegitimateCompetency`)**:
   - Split `"Skill A and Skill B"` / `"Skill A, Skill B, and Skill C"` cleanly before dropping >4-word segments so compound skills (`"Data Analysis"`, `"Patient Care"`, `"Financial Modeling"`, `"Supply Chain"`, `"Structural Analysis"`, `"Regulatory Compliance"`) are preserved intact.
   - Extract multi-word compound noun phrases (2–3 word technical/clinical/financial/engineering competencies) BEFORE single-token `SKILL_TOKEN_RE` scanning, so maximal-span suppression always suppresses constituent half-words (`"Data"`, `"Analysis"`, `"Patient"`, `"Care"`, `"Financial"`, `"Modeling"`).
   - Add a universal Hiring-Manager standalone generic-word gate rejecting isolated abstract/structural nouns (`"data"`, `"analysis"`, `"system"`, `"process"`, `"team"`, `"quality"`, `"management"`, `"experience"`, `"knowledge"`, `"ability"`, `"support"`, `"work"`, `"skills"`, `"tools"`, `"reports"`, `"solutions"`) when standalone, while preserving them inside multi-word competencies (`"Data Analysis"`, `"Quality Assurance"`, `"Risk Management"`).
2. **`scripts/engine/tailor-drafter.js` (`draftTailoredApplication`) & `scripts/engine/tailor-gap-classifier.js`**:
   - Always run `extractRoleRequirements(jdText, profile, { targetRole: job.title })` when `jdText.length > 20` and merge with `job.requirements` (never skip full-JD extraction just because `job.key_matched_skills` or partial `job.requirements` is non-empty), removing arbitrary `.slice(0, 20)` truncation before gap classification.
   - Apply maximal-span suppression on `gapAnalysis.gap` and `gapAnalysis.supportedByResume` so no half-word ever leaks alongside or instead of its compound skill.
3. **`tests/test-phase113.js` (Universal Multi-Industry Verification)**:
   - Verify 100% of master bullets are retained by default (even when >6 bullets exist), and suggested deletions only omit bullets when `approvedDeletions[key] === true`.
   - Verify pending (`undefined`) and denied (`false`) reformulations keep the original bullet in `build-artifacts`, while approved (`true`) reformulations apply the rewrite.
   - Verify thorough JD-vs-Profile gap extraction across **3 diverse professions** (Data/Analytics, Healthcare/Nursing, Finance/Accounting):
     - Compound skills (`"Data Analysis"`, `"Patient Care"`, `"Financial Modeling"`, `"General Ledger"`, `"Clinical Audit"`, `"Supply Chain"`) are extracted intact — **never** split into `"Data"` / `"Analysis"` or `"Patient"` / `"Care"`.
     - Random generic words (`"experience"`, `"ability"`, `"team"`, `"process"`) are never emitted as gaps.
     - Full JD requirements are extracted even when `job.key_matched_skills` already has partial items.

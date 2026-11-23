# Phase 116 Plan: E2E Tailoring Quality — Zero False Skill Confirmations, Clean Summary Grammar & Imperative-Task Filtering

**Phase:** 116
**Status:** 📋 Planned
**Research:** [116-RESEARCH.md](.planning/phases/116/116-RESEARCH.md)

> **Universal Design Mandate (`GEMINI.md`):**
> All fixes apply universally across **20+ countries** and **all industries & professions** (Healthcare, Finance, Engineering, Operations, Marketing, Legal, Education, Technology) with zero single-profile or single-role hardcoding.

---

## Plan 116.1: Unfold Master Profile Skills in Gap Classifier & Frontend (`tailor-gap-classifier.js`, `opportunities.js`)
**Goal:** Never ask the user to confirm or add a skill that is already declared anywhere in their Master Profile (`skills`, `all_skills`, `skills_categorized`), including parenthetical or comma-grouped entries like `"ToolGroup (Tool A, Tool B)"`.

### Tasks
1. **`scripts/engine/tailor-gap-classifier.js`**:
   - Update `normalizeSkillToken` to normalize punctuation/brackets (`[()[\]{}.,;_/\\-]+` -> space) and add `expandCandidateSkillTokens(rawSkill)` to unfold `"Parent (Child1, Child2)"` and `"Skill A, Skill B"` into individual normalized tokens alongside the full phrase.
   - Apply this expansion to `candidateDirectSkills` so `ASC 606`, `SOX`, `Ventilator Management`, `Triage`, `ICU`, etc. match `existing` immediately and NEVER appear in `supportedByResume` or `gap`.
2. **`public/js/opportunities.js`**:
   - Expand `declaredSkillsIndex` using the same parenthetical/comma unfolding so already-declared skills never render in `Skills Found in Your Experience` or `Missing Skills to Confirm`.

---

## Plan 116.2: Fix Summary Grammar Slop & Filter Imperative Task Clauses From Gaps (`tailor-drafter.js`, `term-matcher.js`, `requirement-extractor.js`)
**Goal:** Eliminate ungrammatical `"Demonstrated background in <past-tense verb>"` summary slop and stop imperative responsibility clauses (`"Monitor ..."`, `"Lead ..."`) from leaking into `gap`.

### Tasks
1. **`scripts/engine/tailor-drafter.js` (`synthesizeEvidenceTracedSummaryPillars` / `buildAuthenticTailoredSummary`)**:
   - Inspect and fix `"Demonstrated background in <past-tense verb>"` concatenation so summary clauses either convert to clean gerund/noun-phrase form or use grammatically sound framing (`"Proven experience in ..."` with noun phrases / clean sentence structure) with zero slop.
2. **`scripts/engine/term-matcher.js` (`isLegitimateCompetency`)**:
   - Add imperative/task verb openers (`lead`, `monitor`, `oversee`, `coordinate`, `execute`, `perform`, `conduct`, `design`, `drive`, `prepare`, `streamline`, `collaborate`, `review`, `track`, `own`, `champion`, `partner`, `formulate`, `evaluate`, `assess`, `resolve`) to the verb-opener guard so responsibility clauses (`"Monitor critically ill patients"`, `"Lead GAAP-compliant financial close"`) are never misclassified as skills/gaps.
3. **`tests/test-phase116.js` (Multi-Industry E2E Verification Suite)**:
   - Run full E2E checks across **5 global personas** (Healthcare/UK, Finance/US, Mechanical Eng/Germany, Operations/Singapore, Marketing/India):
     - Assert **0%** of master profile skills (including parenthetical/comma-grouped skills) appear in `supportedByResume` or `gap`.
     - Assert **0** ungrammatical `"Demonstrated background in <past-tense verb>"` phrases in `tailoredSummary`.
     - Assert **0** imperative task-sentence fragments (`"Monitor ..."`, `"Lead ..."`) in `gap`.
     - Assert **100%** duplicate/near-duplicate bullet detection in `suggestedDeletions` and **0** silent deletions.

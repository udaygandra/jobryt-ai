# Phase 117 Plan: Selective Best-of-Both Upgrade (Adopt Only Dossier's Typed Requirements, `serves` Traceability & Plain Summary)

**Phase:** 117
**Status:** 📋 Planned
**Research:** [117-RESEARCH.md](.planning/phases/117/117-RESEARCH.md)

> **Selective Integration Rule:**
> Keep JobRyt AI's superior **opt-in per-bullet Approve/Deny**, **zero silent bullet deletion**, **source-bullet claim-subset lock**, **multi-key waterfall**, and **deterministic gap classifier**. Adopt ONLY the 3 verified areas where `tools/dossier` is cleaner: (1) typed requirement extraction (`skills`, `languages`, `yearsRequired`, `isPosting`), (2) deterministic per-bullet `serves` traceability, and (3) deterministic plain-English `plainSummary`.

---

## Plan 117.1: Typed JD Requirement Extraction (`skills` | `languages` | `yearsRequired` | `isPosting`)
**Goal:** Upgrade `extractJdSkillsWithLlm` in `scripts/engine/tailor-drafter.js` to separate spoken languages and years-of-experience from hard skill gaps, and reject non-posting pages (`isPosting: false`).

### Tasks
1. **`scripts/engine/tailor-drafter.js` (`extractJdSkillsWithLlm`)**:
   - Accept `{ skills, languages, yearsRequired, isPosting }` (backward-compatible with `{ skills: [...] }`).
   - Route `languages` / `yearsRequired` out of hard-skill `gapAnalysis.gap` so spoken languages or tenure never pollute missing technical/domain skills.

---

## Plan 117.2: Deterministic `serves` Traceability & `plainSummary` (Keeping JobRyt AI's Diff & Opt-In Engine)
**Goal:** Enrich `generateTailoringDiff` in `scripts/engine/tailor-diff.js` with deterministic `serves` tags and a plain-English `plainSummary` computed from actual diff counts, surfaced cleanly in `public/js/opportunities.js`.

### Tasks
1. **`scripts/engine/tailor-diff.js` (`generateTailoringDiff`)**:
   - Compute `serves: string[]` (up to 2 matched JD requirements/skills covered by each bullet) and `plainSummary: string[]` (deterministic sentences reflecting exact counts).
2. **`public/js/opportunities.js`**:
   - Render subtle `"Covers: ..."` badge on bullets when `b.serves` is non-empty.
3. **`tests/test-phase117.js`**:
   - Verify typed requirement separation across multi-country bilingual postings (Healthcare, Finance, Engineering) and verify `serves` + `plainSummary` accuracy without regressing any JobRyt AI opt-in/claim-check invariants.

---

## Plan 117.3: Dead-Code, Superseded Logic & Unused Test/Script Purge
**Goal:** Keep the repository clean after validating Plans 117.1 & 117.2 by removing any superseded code, dead exports, unused scripts, and obsolete tests that conflict with or duplicate the new architecture.

### Tasks
1. **Audit `scripts/` and `public/js/`**:
   - Search for unreferenced scripts/helpers (e.g. legacy functions replaced in Phases 112–117, dead `prompts/` templates, or unused UI shims) and remove them cleanly without breaking active imports.
2. **Audit `tests/`**:
   - Identify and remove or update any superseded test files referencing deleted exports (`translateBulletVocabularyInPlace`, `weaveJdClauseIntoBullet`, `reformulateTopBulletsForJd`) or obsolete pre-Phase-113 truncation rules, ensuring `tests/` only contains clean, passing, active regression coverage.

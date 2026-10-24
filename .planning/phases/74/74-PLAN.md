# Phase 74 Plan: Universal Keyphrase Token Hygiene, Deduplicated Skill Lists & Light-Theme Visual Polish

## Objective
Address candidate feedback on tailoring popup discrepancies, runaway n-gram tokens, and light mode styling:
1. **Explain and Unify Discrepant Skill Lists**: Eliminate the difference between "Adjacent / You May Have This" (24 keywords) and "Relevant Competencies to Add" (8/16 keywords). Establish a Single Source of Truth where both tabs reference the exact same clean, deduplicated set of candidate-confirmable skills.
2. **Universal Keyphrase Token Hygiene & Sliding-Window Boundary Guard**:
   - Fix HTML tag stripping in job descriptions so `<li>`, `<p>`, `<br>`, `<div>` boundaries become newlines, preventing adjacent list items from gluing together into runaway text (e.g. `Power BI Desktop Power BI Service DAX`).
   - Implement n-gram subsumption and overlap pruning: eliminate sliding-window duplicates (`Power BI Desktop Power`, `BI Desktop Power BI`, `Desktop Power BI Service`, `Power BI Service DAX`, `data transformation Semantic Model`).
   - Eliminate redundant suggestions where the candidate already has the core skills verified (e.g. suggesting `Power BI Service DAX` when candidate already has `Power BI` and `DAX`).
   - Implement universal task/verb phrase filtering across all job domains (`understand business`, `quality technical`, `new features`, `debug issues`, `performance improvements`) and truncated residue (`con`).
3. **Comprehensive Light-Theme Visual Polish**: Fix all hardcoded dark styling inside the modal and surface insets in light mode (`bg-[#111317]`, `bg-[#14161A]`, `bg-[#1C2026]`, `border-[#2B3036]`, text contrast) so the entire interface looks pristine and high-contrast in both Light and Dark themes.

---

## Tasks

### Plan 74.1: Universal Keyphrase Token Hygiene & Boundary Guard
- [x] **HTML Delimiter Normalization (`scripts/engine/jd-analyzer.js` & `scripts/engine/tailor-engine.js`):**
  - Ensure raw job descriptions strip HTML tags by replacing `<li>`, `<br>`, `<p>`, `</div>`, `</tr>`, `</td>` with explicit newlines `\n` or `, ` so item text never runs together into a continuous block.
  - In `extractNgramsFromText`: enforce that unit splitting splits strictly on newlines, bullet characters, semicolons, and list commas, preventing n-grams from spanning across distinct list items.
- [x] **Subsumption & Overlap Deduplication:**
  - When candidate n-grams are extracted, if term A is a substring of term B and term B is simply term A glued to an adjacent token, suppress term B.
  - Suppress consecutive n-grams that share >= 65% token overlap with an already extracted higher-confidence keyphrase.
- [x] **Market-Wide Action-Verb & Non-Skill Phrase Filtering:**
  - Expand universal stopword / filler patterns to discard verb-noun task statements (`understand [noun]`, `debug [noun]`, `support [noun]`, `ensure [noun]`, `collaborate with [noun]`, `new features`, `quality technical`).
  - Filter single dangling abbreviations or truncated fragments (< 3 chars unless recognized tech token like `R`, `C`).
- [x] **Unit Tests:**
  - Create `tests/test-universal-keyphrase-boundaries.test.js` validating that HTML list items, comma lists, and multi-skill bullet points never produce runaway concatenated n-grams across diverse profession fixtures.

### Plan 74.2: Single Source of Truth for Adjacent Skills & Redundancy Suppression
- [x] **Unify `suggested_skills_to_confirm` and `ats_report.adjacent`:**
  - In `scripts/engine/tailor-engine.js`:
    - Derive both `atsReport.adjacent` and `suggested_skills_to_confirm` from the exact same deduplicated `termMatches.adjacent` array.
    - Remove artificial `.slice(0, 8)` hard caps that caused the lists to differ in length.
- [x] **Suppress Redundant Composite Skills:**
  - In `scripts/engine/term-matcher.js`: If a candidate already has verified skills covering all or primary tokens of an adjacent phrase (e.g. candidate has verified `Power BI` and `DAX`), do NOT mark `Power BI Service DAX` or `Power BI report` as an unconfirmed adjacent skill gap.
- [x] **UI Alignment in `public/js/opportunities.js` & `public/index.html`:**
  - Ensure "Boost Your Match" and "ATS Breakdown" both display the exact same count and identical items.
  - If a skill is confirmed via either tab, update both views in sync.
- [x] **Integration Tests:**
  - Create `tests/test-unified-skill-lists.test.js` verifying that `appliedJob.suggested_skills_to_confirm` and `appliedJob.ats_report.adjacent` match 1:1 in count, content, and confirmed state.

### Plan 74.3: Comprehensive Light-Theme Visual Polish
- [x] **Modal Light Mode Overrides in `public/css/theme.css`:**
  - Add explicit `[data-theme="light"]` styles for:
    - `#applied-confirm-modal .modal-content` or main container: clean white background (`#FFFFFF`), subtle border (`#E2E8F0`), deep text (`#0F172A`).
    - Modal cards and insets: `#F8FAFC` background, `#E2E8F0` border.
    - Tab navigation bar: `#F1F5F9` background, `#CBD5E1` border.
    - Inactive tab buttons: `#64748B` text, hover `#0F172A`.
    - Skill pills & badges: high-contrast background (`bg-sky-50 text-sky-800 border-sky-300`), verified pills (`bg-emerald-50 text-emerald-800 border-emerald-300`).
    - Sticky footer: `#FFFFFF` background, `#E2E8F0` border.
    - Word & PDF download buttons: clean light button styling (`#FFFFFF` with `#CBD5E1` border and dark text).
    - Cover letter preview area: `#F8FAFC` background with `#1E293B` text.
- [x] **Audit Other Dark Components in Light Mode:**
  - Check drawers, status badges, application cards, and dropdowns for any lingering hardcoded dark backgrounds (`#111317`, `#14161A`, `#1C2026`).
- [x] **UI Tests:**
  - Create `tests/test-light-mode-modal.test.js` asserting that all modal components have proper light-theme CSS rules and no low-contrast text.

### Plan 74.4: Full Regression & Verification
- [x] Run `node --test tests/test-universal-keyphrase-boundaries.test.js tests/test-unified-skill-lists.test.js tests/test-light-mode-modal.test.js`.
- [x] Run `npm run test:tailor` to verify all 76+ tests pass.
- [x] Run `npm test` to verify complete test runner passes with code 0.
- [x] Verify visually in browser (via subagent or screenshots) in both Dark and Light modes.

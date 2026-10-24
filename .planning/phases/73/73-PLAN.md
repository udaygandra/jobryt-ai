# Phase 73 Plan: Tailoring Modal UX Overhaul, Clean Keyphrase Hygiene & Live Re-Tailoring Pipeline

## Objective
Address candidate feedback on the tailoring modal popup:
1. Eliminate the `[object Object]` bug and sanitize JD keyphrase extraction to ban noisy n-grams (`teams Ensure best possible`, `Power BI Desktop &`, auxiliary verbs like `Will`, `best`).
2. Implement live re-tailoring pipeline: clicking `+ Confirm` on an adjacent skill persists it to `confirmed-additions.json`, triggers instant re-tailoring, updates the tailored resume competencies, boosts the ATS score, and regenerates PDF/DOCX documents in real time.
3. Overhaul the modal UX into an intuitive, no-scroll interface with a single authoritative score indicator, clean tabs, and a sticky action footer.

---

## Tasks

### Plan 73.1: Clean Keyphrase Hygiene & [object Object] Bug Elimination
- [ ] **Fix `[object Object]` in suggested skills serialization:**
  - In `scripts/engine/tailor-engine.js`: Map `matches.adjacent` using `a.term || a.name || a.skill || String(a)`.
  - In `public/js/opportunities.js`: Safe-guard `skillsConfirm` and `unmatched` rendering to unpack `{ term, name, skill }` objects if encountered.
- [ ] **Sanitize JD Keyphrase Extraction in `scripts/engine/jd-analyzer.js`:**
  - Strip leading/trailing connector punctuation (`&`, `/`, `+`, `-`, `,`, `•`).
  - Strip trailing or leading stopwords / conjunctions (`&`, `and`, `or`, `with`, `for`, `in`, `to`).
  - Ban generic conversational filler phrases (`purpose driven winning team`, `successful candidate will work`, `candidate will work closely`, `new features Collaborate`).
  - Ban single-word auxiliary/generic verbs as standalone must-haves (`Will`, `Design`, `solutions`, `best`).
- [ ] **Unit Tests:**
  - Create `tests/test-keyphrase-hygiene.test.js` validating that extracted keyphrases across fixtures are clean domain competencies without trailing punctuation, connector stopwords, or `[object Object]`.

### Plan 73.2: Live Re-Tailoring Pipeline & Document Regeneration
- [ ] **Backend Re-Tailoring Integration:**
  - In `src/routes/profile.js`: Ensure `POST /api/profile/confirmed-additions` supports adding skills with role context.
  - In `src/routes/jobs.js`: Update `POST /api/jobs/apply` to accept `{ forceReTailor: true, confirmedSkill: string }`.
  - In `scripts/engine/tailor-engine.js`: When `forceReTailor` is requested:
    - Invalidate cache entry for that job.
    - Incorporate confirmed skill into `core_competencies` and appropriate `categorized_skills` category.
    - Recompute ATS score and factor breakdown (awarding points for newly verified skill).
    - Regenerate PDF (`.pdf`) and Word (`.docx`) files with the newly confirmed competency.
    - Return updated `appliedRecord` containing new score, new download links, and updated competencies.
- [ ] **Integration Tests:**
  - Create `tests/test-live-retailoring.test.js` verifying that confirming a skill updates the package, increases the ATS score, and includes the skill in generated PDF/DOCX text.

### Plan 73.3: Simplified No-Scroll Modal UX & Interactive Confirmations
- [ ] **Harmonize Header & Badges:**
  - Eliminate contradictory badges (`90% Match 69% ATS Fit Low Fit`).
  - Provide a single, crystal-clear status card: e.g. `69% ATS Match • 100% of Ceiling (High Potential)` with a clear visual progress bar.
- [ ] **Tabbed Content Architecture with No-Scroll Sticky Footer:**
  - Restructure `applied-confirm-modal` in `public/index.html`:
    - **Sticky Header**: Target Role, Company, Single Score Widget, Close button.
    - **Tab Navigation**:
      - `Resume & Overview` (Default)
      - `Boost Your Match (+ Skills)` (Highlights missing/adjacent skills with "+ Add" buttons)
      - `Cover Letter` (Full letter with 1-click copy)
      - `ATS Match Factors` (Factor meters & keyword details)
    - **Scrollable Middle Viewport**: Clean scroll indicators and contained card height so user never loses context.
    - **Sticky Action Footer**:
      - `Download Word (.docx)` and `Download PDF (.pdf)` buttons.
      - Primary CTA: `Submit & Apply (Opens Job)`.
- [ ] **Interactive Confirmation Flow in `public/js/opportunities.js`:**
  - Wire `confirmModalSkill`:
    - Button shows loading spinner: `Adding...`
    - Calls `POST /api/profile/confirmed-additions` then `POST /api/jobs/apply` (`forceReTailor: true`).
    - Updates UI live: button turns green `✓ Added to Resume`, ATS score animates up, included competencies refresh, download links point to newly generated documents.
- [ ] **Regression & E2E Validation:**
  - Run `npm test` and `npm run test:tailor`.

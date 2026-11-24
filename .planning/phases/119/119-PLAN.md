# Phase 119 Plan: Universal Master Profile UX, Full CRUD Custom Sections, Zero-Empty-Subheading Rendering & End-to-End AI Integration

**Phase:** 119
**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization
**Research:** [119-RESEARCH.md](.planning/phases/119/119-RESEARCH.md)

> **Architectural Vision (Senior Architect + Senior Developer + UI/UX Designer):**
> 1. **UI/UX Simplicity & Full CRUD Control**: Keep only universal core fields & sections on the Master Profile page (applicable to Healthcare, Finance, Engineering, Legal, Operations, Education, and Software alike). Remove the 9 cluttered niche preference inputs. Add a dynamic **`+ Add Section`** builder (`custom_sections: [{ heading, items }]`) where users can define any custom heading (e.g., `Available Timings / Availability`, `Spoken Languages`, `Publications`, `Clinical Rotations`, `Volunteer Work`, `Security Clearance`) and add/edit/delete multiple full-width `<textarea>` items. Provide clear, consistent **Delete** buttons on every default section item (`Skills`, `Experience`, `Projects`, `Certifications`, `Education`), every **Custom Section**, and every individual **Custom Section Item**, with full Dark & Light theme contrast parity.
> 2. **Upstream Resume Ingestion → Custom Sections**: When a candidate uploads any resume containing non-core sections (e.g., `Languages`, `Awards & Honors`, `Publications`, `Volunteer Experience`, `Affiliations`, `Availability`), automatically map them into `profile.custom_sections` so zero candidate information is ever dropped.
> 3. **AI & Downstream Integration (Job Retrieval/Scoring + Tailoring + Cover Letter)**:
>    - **Job Board Retrieval**: Keep `target_titles` and `locations` / `country_code` cleanly driving external job-board search queries (so freeform custom text never pollutes board search URLs).
>    - **Job Fit Scoring & Gap Analysis (`node-logic.js`, `keyword-coverage.js`, `tailor-gap-classifier.js`, `tailor-drafter.js`)**: Include `projects` (`name`, `technologies`, `description`) and `custom_sections` (`heading`, `items`) in the candidate's verified evidence corpus so skills, spoken languages (Phase 117), clearances, or availability written in custom sections boost job-fit scoring and eliminate false "Missing Skill" gaps.
>    - **Cover Letter Synthesis (`tailor-drafter.js`)**: Pass concise verified `custom_sections` & `projects` highlights into `coverLetterUserPrompt` (and deterministic fallback) so the AI naturally cites relevant custom facts (e.g., shift availability, bilingual fluency, clearance, publications) when aligned with the JD — strictly grounded, zero fabrication.
> 4. **Zero-Empty-Subheading Document Rendering (`render-resume-docx.js` & `render-resume-pdf.js`)**: Never print any section heading (`Summary`, `Core Competencies`, `Work Experience`, `Projects`, `Education`, `Certifications`, or any `Custom Section`) unless it has at least one non-empty item.

---

## Plan 119.1: Master Profile UI/UX Decluttering, Full Delete Controls & Custom Sections Builder
**Goal:** Deliver a clean, multi-industry Master Profile UI with unmistakable Delete controls across all default & custom items, plus Dark/Light theme styling.

### Tasks
1. **`public/index.html` & `public/css/theme.css`**:
   - Remove the 3 cluttered preference rows from Phase 118 (`prof-country-code`, `prof-seniority`, `prof-languages`, `prof-workplace-pref`, `prof-relocate`, `prof-notice-period`, `prof-sponsorship`, `prof-desired-salary`, `prof-salary-currency`, `prof-industry-domains`), keeping `country_code` silently inferred in JSON.
   - Normalize `#prof-current-role` label whitespace (`Current Role / Professional Title` on a single clean text node so `test-profile-settings-decoupling.test.js` passes) and generalize `Projects` / `Portfolio` copy for all professions (`Notable Projects & Initiatives`, `Portfolio / Website`, optional `GitHub`).
   - Add **Additional Custom Sections** block (`#prof-custom-sections-container`, `#prof-custom-count` badge, and **`+ Add Section`** button).
   - Ensure Light Mode (`[data-theme="light"]`) & Dark Mode CSS tokens style `.custom-sec-card`, `.custom-sec-heading`, `.custom-sec-item-row`, and delete buttons cleanly with accessible rose hover states.

2. **`public/js/profile.js`**:
   - Verify & polish **Delete Item** buttons on all default section items:
     - `Skills` (`removeProfileSkill(idx)` + optional `Clear All` when > 0 skills)
     - `Work Experience` (`removeExperienceCard(btn)`)
     - `Notable Projects` (`removeProjectCard(btn)`)
     - `Certifications & Licenses` (`removeCertificationCard(btn)`)
     - `Education` (`removeEducationCard(btn)`)
   - Implement full **Custom Sections CRUD**:
     - `renderCustomSectionCards(list)`
     - `addCustomSectionCard(data = { heading: '', items: [''] })`
     - `removeCustomSectionCard(btn)` — deletes the entire custom section card, updates `#prof-custom-count`, restores empty-state hint if 0 sections remain, and calls `syncFormToJson()`
     - `addCustomSectionItem(btn, text = '')` — appends a new full-width `<textarea>` item row inside that section
     - `removeCustomSectionItem(btn)` — deletes that specific item row inside the custom section (if 0 rows remain in that card, either leaves 1 empty textarea or shows a compact "Click + Add Item" prompt) and calls `syncFormToJson()`
   - Wire `custom_sections` cleanly in `populateProfileForm(prof)`, `syncFormToJson()`, and `updateProfileCounters()`.

### Verification
- DOM/CRUD assertions verifying create, edit, individual item delete, whole-section delete, default-section item delete, and JSON round-trip.

---

## Plan 119.2: Upstream Parser Custom-Section Preservation & Downstream AI Evidence Wiring
**Goal:** Preserve non-core resume sections into `custom_sections` on upload, and wire `custom_sections` + `projects` into AI job scoring, gap classification, and cover-letter/resume tailoring without breaking any existing schema keys.

### Tasks
1. **`scripts/engine/local-resume-extractor.js`, `scripts/engine/resume-to-profile.js`, `prompts/resume-parser.txt`**:
   - Track non-core headings encountered during resume parsing (e.g., `Languages`, `Availability`, `Awards & Honors`, `Publications`, `Volunteer Experience`, `Professional Affiliations`, `Security Clearance`) and populate `profile.custom_sections: [{ heading, items }]` with their verbatim lines (while continuing to also populate `profile.languages` if heading matches Languages for Phase 117 compatibility).
   - Normalize `profile.custom_sections` in `normalizeProfileFields()` (trim headings/items, drop empty items/sections, preserve existing `custom_sections` if present).

2. **`scripts/engine/keyword-coverage.js`, `scripts/engine/tailor-gap-classifier.js`, `scripts/engine/tailor-drafter.js`, `scripts/engine/node-logic.js`**:
   - **`keyword-coverage.js`** (`extractProfileEvidenceText`, `extractResumeSections`): Include `projects` (`name`, `technologies`, `description`) and `custom_sections` (`heading`, `items`) so custom-section evidence counts toward matched/supported coverage.
   - **`tailor-gap-classifier.js` & `tailor-drafter.js`**:
     - Include `custom_sections` & `projects` text in the candidate evidence corpus when classifying JD skill/language gaps (preventing false gaps when a candidate already documented a language, tool, license, or clearance in a custom section).
     - Carry `projects` and `custom_sections` onto the tailored resume payload in `buildDeterministicResume` / `draftTailoredApplication`.
     - Inject concise verified `custom_sections` & `projects` highlights into `coverLetterUserPrompt` (and `buildDeterministicCoverLetter` when JD-matched) so the AI leverages custom sections naturally in cover letters without fabrication.
   - **`node-logic.js`**: Append verified tokens from `projects` and `custom_sections` to candidate evaluation context during job scoring (keeping `target_titles` and `locations` untouched for board search queries).

### Verification
- Automated test proving a JD requirement (e.g., French language, Security Clearance, or Shift Availability) placed inside `profile.custom_sections` is recognized as matched/evidenced during scoring & tailoring, carried into the cover letter context, and never flagged as a missing gap.

---

## Plan 119.3: Strict Zero-Empty-Subheading & Custom-Section Rendering in DOCX/PDF
**Goal:** Guarantee that `render-resume-docx.js` and `render-resume-pdf.js` NEVER print an empty subheading, and cleanly render `projects`, `custom_sections`, and `contact.portfolio` / `contact.github` only when populated.

### Tasks
1. **`scripts/engine/render-resume-docx.js` & `scripts/engine/render-resume-pdf.js`**:
   - Filter every section to **strictly non-empty** items *before* rendering its section heading:
     - `Summary`: `tailoredSummary && tailoredSummary.trim().length > 0`
     - `Core Competencies`: categories where `(cat.skills || cat.items)` has ≥ 1 non-empty string
     - `Work Experience`: roles with non-empty `role`/`title` or `company` and/or non-empty `bullets`
     - `Projects`: entries with non-empty `name`/`title` or `description`
     - `Education`: entries with non-empty `degree` or `institution`
     - `Certifications & Credentials`: entries with non-empty `name`/`title`
     - `Custom Sections`: each `{ heading, items }` in `profile.custom_sections` (or `tailoredResume.custom_sections`) where `heading.trim()` is non-empty AND `items.filter(Boolean)` has ≥ 1 non-empty string — rendered under `heading.trim()` with clean bulleted/paragraph items!
   - Render `contact.portfolio` and `contact.github` in the header contact line ONLY when non-empty.

### Verification
- Parse generated DOCX XML (`word/document.xml`) and PDF text (`pdf-parse`) to assert **zero** empty subheadings when sections are empty/deleted, and **exact** custom heading + item rendering when populated.

---

## Plan 119.4: Full E2E Multi-Resume Upload, UI CRUD & Downstream AI Regression Suite
**Goal:** Empirically prove end-to-end reliability across resume uploads, UI add/delete flows, job scoring, and resume/cover-letter tailoring with zero regressions.

### Tasks
1. **Create `tests/test-phase119-e2e-custom-sections-and-ui.test.js`**:
   - **Pillar 1 (Multi-Resume Upload E2E)**: Upload multiple diverse resumes via `/api/profile/upload-resume` (Healthcare Nurse with Languages/Right-to-Work, Academic/Engineer with Publications/Awards, Full-Stack Developer, plus internet resumes) and verify both core sections and `custom_sections` populate cleanly.
   - **Pillar 2 (UI DOM & Delete CRUD E2E)**: Simulate Master Profile UI (`profile.js` + `index.html` DOM):
     - Add Custom Section `"Available Timings / Availability"` with 2 full-width textarea items (`"Available Monday–Friday 8am–6pm EST & on-call weekends"`, `"Immediate start — 0 weeks notice"`).
     - Delete 1 custom item → verify 1 item remains in JSON.
     - Delete 1 default section item (Experience, Project, Certification, Education, Skill) → verify immediate removal & counter update.
     - Delete an entire Custom Section → verify complete removal from JSON and `POST /api/profile` persistence.
   - **Pillar 3 (AI Job Scoring + Tailoring + Cover Letter + DOCX/PDF Zero-Empty-Heading E2E)**:
     - Score & tailor against a target JD requiring competencies/languages/availability documented in `custom_sections` & `projects`.
     - Verify gap classifier does NOT mark custom-evidenced items as missing, cover letter incorporates custom context truthfully, and rendered DOCX + PDF contain `"Available Timings / Availability"` when present and **zero** empty headings (`Projects`, `Certifications`, deleted custom sections) when absent.

2. **Run Downstream Regression Gate**:
   - `tests/test-phase118-resume-loader.test.js`
   - `tests/test-pdf-resume-parsing.js`
   - `tests/test-profile-settings-decoupling.test.js`
   - `tests/test-resume-settings-sync.test.js`
   - `tests/test-multi-country-resumes-matrix.test.js`
   - `tests/test-phase115.js`, `tests/test-phase116.js`, `tests/test-phase117.js`

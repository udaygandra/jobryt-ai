# Phase 69 Plan: Universal Multi-Career Prompt Calibration, Bullet Source-Ref Engine & Strict Truth Invariants

**Milestone:** v1.2-Polish-and-Optimization  
**Status:** Planned  
**Dependencies:** Phase 68 Complete  

---

## 1. Objectives & Overview
Implement a 100% universal, domain-agnostic, multi-career tailoring engine and calibrated prompt specification that works for **every user regardless of role, skill, country, or work type preferences**.
1. **Universal Multi-Career Prompt Specification ([`prompts/resume-tailoring.txt`](file:///c:/Users/udays/Documents/jobryt-ai/prompts/resume-tailoring.txt))**:
   - Generic placeholders (`{{role}}`, `{{seniority}}`, `{{country}}`, `{{specialty}}`, `{{work_type}}`) and diverse multi-industry examples spanning Healthcare, Engineering, Finance, Operations, Sales, Trades, and Technology.
   - Fit Assessment Protocol (`fit_level`: `"strong" | "moderate" | "low"`, `fit_note`).
   - Bullet Provenance Tracking (`bullets: [ { text, source_refs } ]`).
   - Locked Employment Facts with `role_descriptor` (e.g., `"Healthcare Analytics"`, `"Commercial HVAC"`, `"Corporate Treasury"`).
   - Verbatim Skills with Qualifiers preserved (`"Snowflake (Familiar)"`, `"AutoCAD (intermediate)"`, `"Epic EHR (proficient)"`).
   - Zero Seniority/Function Inflation.
   - Zero Employer Leakage on Resume (strictly restricted to cover letter).
   - Text Hygiene & Industry-Wide Anti-Boilerplate Standards.
2. **Universal Engine Calibrations ([`scripts/engine/tailor-engine.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-engine.js))**:
   - Eliminate all hardcoded data-analyst/tech-specific fallback text from `tailored_summary` and `cover_letter`.
   - Normalize `tailored_experience.bullets` to support both structured `{ text, source_refs }` objects and legacy string arrays.
   - Preserve `role_descriptor`, `fit_level`, `fit_note`, and `headline_keywords`.
   - Employer name isolation guard (clean any accidental mentions of the target employer from resume summary and bullets).
3. **Document Generators Calibration ([`generate-resume-pdf.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/generate-resume-pdf.js) & [`generate-resume-docx.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/generate-resume-docx.js))**:
   - Safely render structured object bullets without `TypeError`.
   - Render `role_descriptor` alongside `role`.
   - Render `headline_keywords` pipe-separated in header.
4. **UI Telemetry Hydration ([`public/index.html`](file:///c:/Users/udays/Documents/jobryt-ai/public/index.html) & [`public/js/opportunities.js`](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js))**:
   - Display `fit_level` badge in modal header and render `fit_note` in the Fit Summary panel.
5. **Multi-Domain Automated Test Suite**:
   - Test diverse candidates: Healthcare (Registered Nurse, Canada), Engineering (Mechanical Engineer, UK), Finance (Accountant, US), Tech (Software Engineer, India).
   - Zero regressions across existing test suites.

---

## 2. Work Breakdown & Tasks

### Task 1: Multi-Domain Prompt Specification Integration (`prompts/resume-tailoring.txt`)
- Integrate the production prompt specification with balanced multi-industry examples (Healthcare, Engineering, Finance, Operations, Tech) and generic domain placeholders (`{{role}}`, `{{country}}`, `{{specialty}}`).
- Maintain exact placement of engine placeholders: `{{GUARDED_TITLE}}`, `{{YEARS_EXPERIENCE}}`, `{{JOB_TITLE}}`, `{{PROFILE_JSON}}`, `{{CONFIRMED_ADDITIONS_JSON}}`, `{{COMPANY}}`, `{{JOB_DESCRIPTION}}`.

### Task 2: Domain-Agnostic Tailoring Engine & Bullet Normalization (`scripts/engine/tailor-engine.js`)
- Replace hardcoded data-analyst fallback summaries and cover letters with fully dynamic, industry-agnostic alternatives.
- Normalize experience bullets: accept both `{ text, source_refs }` objects and legacy string arrays.
- Preserve `role_descriptor` on experience records.
- Extract and persist `fit_level`, `fit_note`, and `headline_keywords`.
- Scrub any target employer mentions from `tailored_summary` and experience bullets.

### Task 3: PDF & Word Document Generator Upgrades
- In `scripts/engine/generate-resume-pdf.js`:
  - Handle `{ text, source_refs }` bullet objects cleanly without throwing type errors.
  - Render `role_descriptor` if present.
  - Render `headline_keywords` if present.
- In `scripts/engine/generate-resume-docx.js`:
  - Handle `{ text, source_refs }` bullet objects cleanly.
  - Render `role_descriptor` and `headline_keywords`.

### Task 4: UI Fit Assessment & Telemetry Hydration
- In `public/index.html` & `public/js/opportunities.js`:
  - Display `fit_level` badge in the application modal header.
  - Display `fit_note` in `#pkg-modal-fit-strengths` when available.

### Task 5: Automated Testing & Multi-Domain Regression Verification
- Create `tests/test-phase69-production-prompt-and-bullet-provenance.test.js`.
- Test multi-career candidate profiles (Nurse, Mechanical Engineer, Accountant, Software Engineer).
- Test bullet object and string normalization with `source_refs`.
- Test `role_descriptor` and `headline_keywords` handling in PDF/DOCX.
- Test employer name scrubbing.
- Verify 100% pass across all regression test suites and `npm test`.

---

## 3. Verification Criteria
- [ ] `prompts/resume-tailoring.txt` contains multi-domain examples and universal placeholders (`{{role}}`, `{{specialty}}`, etc.).
- [ ] `tailor-engine.js` contains ZERO hardcoded domain/career fallbacks (no "data solutions" or "energy trading" strings in generic code).
- [ ] Structured bullets `{ text, source_refs }` are parsed, stored, and safely rendered in both PDF and DOCX generators.
- [ ] Target company name is strictly absent from resume summary and bullets.
- [ ] Multiple candidate domains (Healthcare, Engineering, Finance, Tech) pass tailoring with 100% field precision.
- [ ] All automated tests pass with zero regressions.

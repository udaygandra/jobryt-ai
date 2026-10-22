# Phase 66 Plan: Rigorous Zero-Fabrication Tailoring Engine & Interactive Gap-Resolution Contract

## Objective
Implement the upgraded prompt specification in `prompts/resume-tailoring.txt`, wire precomputed engine variables (`GUARDED_TITLE`, `YEARS_EXPERIENCE`, `CONFIRMED_ADDITIONS_JSON`), enforce non-negotiable truth invariants, capture gap-resolution telemetry (`unmatched_requirements`, `suggested_skills_to_confirm`, `metric_questions`), render at-a-glance `core_competencies` in PDF/DOCX, and expose interactive gap feedback in the UI.

---

## Waves & Execution Steps

### Wave 1: Prompt Contract & Engine Builder Integration
- **Plan 66.1**:
  - Update `prompts/resume-tailoring.txt` with the exact text and schema specified by the user.
  - Update `scripts/engine/llm-provider.js` (`buildDynamicGenerationPrompt`) to support:
    - `GUARDED_TITLE`
    - `YEARS_EXPERIENCE`
    - `CONFIRMED_ADDITIONS_JSON`
    - Maintaining backward compatibility with positional arguments or options object.

### Wave 2: Tailoring Engine Truth Enforcement & Schema Persistence
- **Plan 66.2**:
  - In `scripts/engine/tailor-engine.js`:
    - Compute `guardedTitle = resolveGuardedRoleTitle(targetRole, profile)`.
    - Compute `yearsExperience` string (e.g. `around 5 years` or computed decimal).
    - Wire `confirmedAdditions = options.confirmedAdditions || profile.confirmed_additions || []`.
    - Parse and sanitize LLM response:
      - `tailored_role_title`: Enforce `=== guardedTitle`.
      - `core_competencies`: Array of 6–9 profile skills.
      - `unmatched_requirements`: String array of unevidenced requirements.
      - `suggested_skills_to_confirm`: String array of yes/no skill questions.
      - `metric_questions`: String array of questions asking candidate for real numbers.
      - `tailored_experience`: Lock `role`, `company`, `dates` strictly to `masterExp[i]`.
    - Update `resume.json` schema and fallback generators (`buildIntelligentCategorizedSkills`, `buildIntelligentTailoredExperience`) to populate defaults when LLM is offline.

### Wave 3: Document Generator Enhancements (PDF & Word .docx)
- **Plan 66.3**:
  - In `scripts/engine/generate-resume-pdf.js`:
    - If `core_competencies` is present, render a clean, high-contrast competencies line directly beneath `tailoredSummary` before the categorized skills section.
  - In `scripts/engine/generate-resume-docx.js`:
    - Render `core_competencies` in Word OpenXML formatted as an at-a-glance bold headline paragraph.

### Wave 4: Interactive Gap Resolution in UI
- **Plan 66.4**:
  - In `public/js/opportunities.js` ("Tailored Package Ready!" modal):
    - Display expandable tabs/sections for:
      - **Target Gaps & Unmatched Requirements** (`unmatched_requirements`)
      - **Adjacent Skills to Confirm** (`suggested_skills_to_confirm`)
      - **Quantified Metric Prompts** (`metric_questions`)
  - In `public/js/applied.js` (Tracked Applications drawer):
    - Display the gap analysis and metric questions for already-applied roles.

### Wave 5: Comprehensive Automated Testing & Regressions
- **Plan 66.5**:
  - Create `tests/test-phase66-rigorous-tailoring-and-gap-contract.test.js`:
    - Verify prompt parameter injection (`GUARDED_TITLE`, `YEARS_EXPERIENCE`, `CONFIRMED_ADDITIONS_JSON`).
    - Verify non-negotiable truth locking (historical positions immutable, no invented titles).
    - Verify `unmatched_requirements`, `suggested_skills_to_confirm`, `metric_questions`, and `core_competencies` parsing and persistence.
    - Verify fallback generation when LLM is unavailable.
    - Verify PDF and Word .docx compilation with `core_competencies`.
  - Run regression suite (`node --test tests/test-phase64* tests/test-phase65*` and `npm test`).

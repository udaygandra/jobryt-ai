# Phase 66 Research: Rigorous Zero-Fabrication Tailoring Engine & Interactive Gap-Resolution Contract

## 1. Context & Motivation
The user has provided an upgraded, highly disciplined prompt specification for `prompts/resume-tailoring.txt`. This contract formalizes:
1. **Precomputed Injected Inputs**:
   - `{{GUARDED_TITLE}}`: Precomputed deterministically by `resolveGuardedRoleTitle(targetRole, profile)`.
   - `{{YEARS_EXPERIENCE}}`: Precomputed deterministically from profile employment dates.
   - `{{JOB_TITLE}}`: Raw posting title for keyword reference.
   - `{{CONFIRMED_ADDITIONS_JSON}}`: Dedicated verified sandbox for candidate-confirmed additions.
2. **Non-Negotiable Truth Rules**:
   - Locked historical facts: `role`, `company`, `dates` copied verbatim from `<profile>` with zero changes or date reformatting.
   - Strict ban on hallucinated skills: Unmatched requirements are sequestered in `unmatched_requirements`.
   - No invented metrics: Bullets lacking numbers remain qualitative, and questions are generated in `metric_questions` so candidates can provide real metrics.
   - No ownership inflation: "Contributed to" $\neq$ "led".
   - Seniority cap: Guarded title strictly caps seniority adjectives.
   - Engine-rendered education & certifications: Not output by LLM.
3. **Structured Interactive Gap Feedback**:
   - `unmatched_requirements`: Unmet JD requirements explicitly itemized.
   - `suggested_skills_to_confirm`: Yes/No candidate prompts for adjacent tools.
   - `metric_questions`: Targeted questions to retrieve missing quantified impact.
   - `core_competencies`: 6–9 posting-relevant items for an at-a-glance section under summary.

---

## 2. Technical Investigation & Touch Points

### A. Prompt Construction (`scripts/engine/llm-provider.js`)
Currently, `buildDynamicGenerationPrompt` takes:
```javascript
function buildDynamicGenerationPrompt(profileData, jobDescription, jobTitle = 'Target Role', company = 'Target Company')
```
We need to update it to:
```javascript
function buildDynamicGenerationPrompt({
  profile,
  jobDescription,
  jobTitle = 'Target Role',
  guardedTitle = 'Target Role',
  company = 'Target Company',
  yearsExperience = '5+ years',
  confirmedAdditions = []
})
```
And replace placeholders:
- `{{GUARDED_TITLE}}` $\rightarrow$ `guardedTitle`
- `{{YEARS_EXPERIENCE}}` $\rightarrow$ `yearsExperience`
- `{{JOB_TITLE}}` $\rightarrow$ `jobTitle`
- `{{COMPANY}}` $\rightarrow$ `company`
- `{{JOB_DESCRIPTION}}` $\rightarrow$ `jobDescription`
- `{{PROFILE_JSON}}` $\rightarrow$ Stringified `profile`
- `{{CONFIRMED_ADDITIONS_JSON}}` $\rightarrow$ Stringified `confirmedAdditions`

### B. Tailoring Engine (`scripts/engine/tailor-engine.js`)
1. Precompute `guardedTitle = resolveGuardedRoleTitle(targetRole, profile)`.
2. Compute `yearsExperience`:
   Using experience calculator or `profile.years_of_experience || "around 5 years"`.
3. Support `confirmedAdditions`:
   From `options.confirmedAdditions || profile.confirmed_additions || []`.
4. Parse and persist the upgraded output fields:
   - `core_competencies`
   - `unmatched_requirements`
   - `suggested_skills_to_confirm`
   - `metric_questions`
5. Strict post-parsing validation:
   - Ensure `tailored_role_title` equals `guardedTitle`.
   - Ensure every `tailored_experience` entry has its `role`, `company`, and `dates` locked directly to the corresponding `masterExp[i]` entry.

### C. Document Generators (`generate-resume-pdf.js` & `generate-resume-docx.js`)
- Support rendering `core_competencies` right below the summary as a prominent at-a-glance competencies strip, matching modern ATS & executive recruiter preferences.

### D. UI & Pipeline Tracker (`public/js/opportunities.js` & `public/js/applied.js`)
- In the "Tailored Package Ready!" modal and application drawer, render:
  - Gap Analysis: `unmatched_requirements`
  - Skills to Confirm: `suggested_skills_to_confirm`
  - Missing Metric Prompts: `metric_questions`
  This transforms the tailoring workflow from a passive output into an interactive interview loop that empowers candidates to bridge gaps and supply real numbers.

---

## 3. Plan Decomposition & Wave Mapping
- **Plan 66.1**: Update `prompts/resume-tailoring.txt` with user's exact specification and enhance `llm-provider.js` prompt builder with `GUARDED_TITLE`, `YEARS_EXPERIENCE`, and `CONFIRMED_ADDITIONS_JSON`.
- **Plan 66.2**: Upgrade `tailor-engine.js` with new schema persistence (`core_competencies`, `unmatched_requirements`, `suggested_skills_to_confirm`, `metric_questions`), deterministic truth enforcement, and fallbacks.
- **Plan 66.3**: Upgrade PDF & Word (.docx) document generators to support `core_competencies` at-a-glance line.
- **Plan 66.4**: Upgrade Apply Modal & Application Drawer to display gaps, confirmed skills, and metric questions.
- **Plan 66.5**: Comprehensive Automated Test Suite (`test-phase66-rigorous-tailoring-and-gap-contract.test.js`) & Regression Verification.

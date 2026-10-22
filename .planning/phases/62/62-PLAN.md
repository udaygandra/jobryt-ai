# Phase 62 Plan: Top-Tier Hiring-Manager Resume Tailoring Engine

## Objectives
1. **Dynamic Adaptive Header Title**:
   - Update `generate-resume-pdf.js` to render `targetRole` (or `tailored_role_title`) prominently in the PDF header subtitle instead of locking to the candidate's first static profile title.
2. **Dynamic Skill Curation & Prioritization**:
   - Update `prompts/resume-tailoring.txt` and `tailor-engine.js` so the LLM dynamically curates and prioritizes the candidate's verified skills into structured groups (e.g. `Core Competencies` and `Tools & Platforms`) that directly mirror the employer's Priority 1 stack.
3. **Role-Specific Experience Bullet Tailoring & Re-ordering**:
   - Update `prompts/resume-tailoring.txt` to include `tailored_experience` in the schema.
   - For each authentic employment role, the LLM will select, refine, and order 3–5 bullets following the `[Action Verb] + [What/Tool] + [Why/How] + [Quantified Result]` formula, leading with achievements that directly answer the job description.
   - Maintain 100% authentic timeline (real company names, job titles, and dates strictly preserved).
4. **Tailoring Engine Fallback & Persistence**:
   - In `tailor-engine.js`, implement intelligent bullet keyword ranking and skill prioritization in the fallback branch so offline/fallback tailoring also highlights relevant skills and leads with matching bullets.
   - Persist `tailored_role_title`, `categorized_skills`, and `tailored_experience` into `resume.json` on disk and `appliedRecord`.
5. **Automated Test Suite & Verification**:
   - Create `tests/test-phase62-top-tier-tailoring-engine.test.js` validating:
     - Header role adaptation on the PDF generator.
     - Skill curation reflecting the target job stack.
     - Experience bullet re-ordering and tailoring addressing Priority 1 requirements.
     - 100% preservation of background check facts (employer names, dates).
   - Ensure all existing regression suites (Phases 50–61) continue to pass.

## Plans
- [ ] **Plan 62.1: Upgrade `prompts/resume-tailoring.txt` with Adaptive Title, Skill Curation & Experience Bullet Optimization**
- [ ] **Plan 62.2: Upgrade `scripts/engine/tailor-engine.js` & `generate-resume-pdf.js` with Dynamic Title, Skills, and Bullet Integration**
- [ ] **Plan 62.3: Automated Test Suite & Multi-Role Hiring-Manager Verification**

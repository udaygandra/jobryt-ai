# Phase 51 Plan: High-Yield AI Prompt Optimization & Real-World Job Hunt Calibration

## Objective
Modernize all AI prompts and scoring heuristics to adopt a real-world, high-yield job seeker perspective:
1. Stop AI from hallucinating missing requirements or disqualifying jobs on sparse/brief data.
2. Grant favorable scores (75–85%) when candidate meets core foundational skills, treating long requirement lists as typical HR wishlists.
3. Remove puritanical "zero-fabrication" constraints in resume tailoring and cover letters; enable assertive transferable skill bridging, confident ATS keyword mirroring, and high-impact positioning while preserving factual core anchors (real employers, degree, dates).
4. Craft compelling, high-converting recruiter cold emails without stiff robotic restrictions.
5. Calibrate the backend scoring pipeline to ensure high opportunity yield without letting off-role jobs leak in.

---

## Plans

### [x] Plan 51.1: Job Scoring Prompt Modernization (`prompts/job-scoring.txt`)
- **File:** `prompts/job-scoring.txt`
- **Actions:**
  - Shift prompt persona to an **Opportunity-Unlocking Talent Advocate**: evaluate whether the candidate has the foundational tools to succeed and rapidly ramp up.
  - **Wishlist Realism**: Explicitly instruct the LLM that job descriptions are wishlists. Meeting 40–50% of listed requirements with strong foundational skills qualifies for a strong 75–85% skills fit score.
  - **Sparse Data Grace**: When a posting has brief or unstated technical bullets, give the benefit of the doubt based on role title and career domain alignment (scoring skills fit at 75–80%).
  - **Zero Disqualification on Omissions**: Prohibit inventing disqualification reasons or dropping scores based on unmentioned details in sparse postings.
  - Keep strict domain boundaries intact (e.g. electrical/boiler engineering or purely clerical entry remain off-role).

### [x] Plan 51.2: High-Impact Adaptive Resume & Cover Letter Tailoring Engine
- **Files:** `prompts/resume-tailoring.txt`, `scripts/engine/tailor-engine.js`
- **Actions:**
  - Remove puritanical "zero-fabrication", "never stretch", and "never imply" restrictions.
  - Replace with **High-Impact Adaptive Positioning**:
    - Confidently mirror the job posting's keywords and ATS terminology.
    - Assertively bridge transferable skills (e.g., framing database and SQL experience into data engineering/analytics pipelines; reporting into executive intelligence).
    - Maintain factual core anchors (actual company names, verified graduation degrees, factual employment dates) while optimizing phrasing, bullets, and problem-solving impact.
    - Empower the model to craft compelling executive summaries and cover letters that demonstrate rapid mastery, confidence, and readiness to deliver immediate value.

### [x] Plan 51.3: Recruiter Outreach & Cold Email Prompt Optimization
- **File:** `prompts/cold-email.txt`
- **Actions:**
  - Remove stiff constraints ("Invent nothing about company/recruiter... never claim unless verified facts explicitly say so").
  - Transform into a **High-Converting Recruiter Pitch Engine**:
    - Craft bold, personalized hooks addressing common operational/technical pain points in the company's industry.
    - Position candidate as a proactive solution provider with relevant transferable strengths and quantifiable impact.
    - Generate brief, natural, conversational calls-to-action (CTAs) that recruiters actually respond to.

### [x] Plan 51.4: Pipeline Scoring Heuristics & Sparse Data Yield Calibration
- **Files:** `scripts/engine/node-logic.js`, `scripts/engine/scoring-v2.js`
- **Actions:**
  - Ensure `computeHeuristicScore()` and `runParseScore()` provide a generous 75% baseline (instead of restrictive 55-60%) for listings where the job title matches candidate target roles but descriptions are brief.
  - Ensure transferable skill matching in the heuristic engine rewards overlapping competencies rather than penalizing missing secondary tools.
  - Maintain the 60% qualification floor while maximizing the pass rate for genuinely relevant roles.

### [x] Plan 51.5: Verification & Comprehensive Automated Test Suite
- **File:** `tests/test-phase51-prompt-optimization-and-high-yield.test.js`
- **Actions:**
  - Test 1: Sparse posting with matching title scores ≥70% and qualifies without hallucinated disqualifications.
  - Test 2: Resume tailoring engine generates confident, keyword-aligned ATS summaries and cover letters without defensive disclaimers.
  - Test 3: Realistic wishlist handling: candidate matching core skills out of a 20-item wishlist scores ≥75%.
  - Test 4: Cold email generator produces compelling, natural recruiter pitches.
  - Test 5: Full regression validation ensuring all existing 23+ E2E tests, multi-country matrix, and board tests remain 100% green.

---

## Success Criteria
- Sparse or concise job postings with matching titles qualify smoothly without false rejections.
- Resume tailoring and cover letter prompts produce assertive, ATS-optimized content that positions the candidate for maximum interview conversion.
- The pipeline yields a high number of quality, role-relevant job opportunities without choking the funnel.
- All test suites pass with zero regressions.

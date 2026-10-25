# Phase 78: Full-Depth JD Ingestion, Target-Role-Aligned Requirement Extraction & Human-in-the-Loop Confirmation

## Context & Objectives
1. **The Truncated JD Problem**: Job board scans (aggregators, RSS, scrapers) often return only a 2-3 sentence teaser snippet (e.g. 200–300 characters). Because previous logic treated anything over 250 characters as "complete", the tailoring engine only had a generic fragment (e.g. *"Join our team in Toronto. We are looking for a Data Analyst to provide advice and assist users"*), causing the AI to extract vague conversational non-skills like `"provide advice"` and `"assist users"`.
   - **Solution from CareerOps**: Implement full-depth JD fetching via public ATS APIs (Workday CXS, Greenhouse, Lever, Ashby, Workable, SmartRecruiters), Schema.org / JSON-LD `<script type="application/ld+json">` `JobPosting` extraction for company career portals, and clean DOM fallback with HTML entity decoding and bullet normalization.
2. **The Vague Gap List Problem**: The confirmation list shown to candidates in the modal is currently noisy, unstructured n-grams that do not reflect the specific role or the candidate's target role preference.
   - **Solution from CareerOps (`jd-skill-gap.mjs`)**: Isolate extraction strictly to authentic requirement sections (`Qualifications`, `Requirements`, `What you'll bring`, `Must-have`). Filter and score against the candidate's `target_titles` and domain preference. Classify requirements into three distinct, meaningful buckets:
     - `existing`: Already in the candidate's skills list.
     - `supportedByResume`: Demonstrated in the candidate's experience prose (1-click promotion).
     - `hardGap`: Truly missing technical/domain qualifications.
3. **Zero Fabrication & Human Approval**:
   - JobRyt AI's existing Truth-Lock validator, 2-page PDF/DOCX dual-engine, and in-memory caching are **already better** than CareerOps and will be strictly preserved.
   - Overhaul the modal confirmation prompt to present clean, role-specific tools with clear candidate approval before any skill or responsibility bullet is integrated.

---

## Execution Plans

### Plan 78.1: Full-Depth Universal JD Fetcher (`scripts/engine/jd-fetcher.js`)
- [ ] Implement `fetchFullJobDescription(jobUrl, existingSnippet)`:
  - If `existingSnippet` is already full-depth (>= 500 characters and contains requirements structure), reuse it.
  - Detect and call public ATS endpoints directly with zero browser overhead:
    - Workday: `/wday/cxs/{tenant}/{site}/job/{path}` JSON extraction.
    - Greenhouse: `boards-api.greenhouse.io/v1/boards/{board}/jobs/{id}`.
    - Lever: `api.lever.co/v0/postings/{company}/{id}`.
    - Ashby: `api.ashbyhq.com/posting-api/job-board/{board}/job/{id}`.
    - Workable & SmartRecruiters public posting endpoints.
  - For standard corporate portals: Fetch HTML and extract Schema.org JSON-LD (`<script type="application/ld+json">` `JobPosting.description`).
  - Clean HTML fallback: double-decode entities, strip nav/headers/footers, preserve `<li>` bullets and paragraph breaks.
- [ ] Integrate into `src/routes/jobs.js` (`enrichJobRecord`) and pipeline evaluation so every tailored job has the complete, authentic description.

### Plan 78.2: Target-Role-Aligned Requirement Extractor (`scripts/engine/requirement-extractor.js`)
- [ ] Implement `extractRoleRequirements(jdText, profile, options)`:
  - Isolate text to explicit requirement sections using `REQUIREMENT_HEADER_RE` (`Requirements`, `Qualifications`, `What You Bring`, `Must-Have`, `Who You Are`).
  - Extract bullet-level requirements rather than sliding n-grams across marketing text.
  - Role-relevance scoring: Filter extracted competencies against candidate's `target_titles`, `profession`, and target role preference. Discard generic filler (`provide advice`, `assist users`, `touch things`).
  - Classify each requirement into 3 buckets:
    - `existing`: Already declared in `profile.skills`.
    - `supportedByResume`: Mentioned in experience bullets, projects, or certs (safe for 1-click addition).
    - `hardGap`: Specific technical tool or domain qualification not present in candidate background.
- [ ] Connect with `scripts/engine/term-matcher.js` and `scripts/engine/jd-analyzer.js`.

### Plan 78.3: Clean Human-in-the-Loop Confirmation UI & Zero-Fabrication Grounding
- [ ] Update Tailoring Modal in `public/js/opportunities.js` & `public/index.html`:
  - Replace the vague missing list with two clear, actionable panels:
    - **"Evidenced in Your Experience" (`supportedByResume`)**: Displays skills demonstrated in work history with 1-click "Add to Skills" buttons.
    - **"Role Gaps to Confirm" (`hardGap`)**: Displays specific required tools/technologies with checkbox confirmation to confirm candidate competency.
  - Zero-Fabrication Invariant: Unconfirmed gaps are never injected into resume experience bullets. Confirmed skills are routed cleanly to canonical categories and grounded with zero invented metrics.
- [ ] Verify test suite:
  - Real-world test on Air Canada, Syntrace, Snappay, and 10 cross-domain personas.
  - Assert 0 conversational noise (`provide advice`, `assist users` 100% eliminated).
  - Assert full JD retrieval and clean 3-bucket classification.

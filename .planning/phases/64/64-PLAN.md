# Phase 64 Plan: Empirical ATS Engine Optimization (Exact Title Lock, Seniority Guard, DOCX/PDF Dual-Engine & Multi-Stage Validation)

## Executive Overview
Phase 64 translates empirical insights from an 8-month multi-ATS benchmark into production tailoring prompts, lightweight structured storage, a genuine Word (.docx) generation engine, dual-format modal downloads, and multi-stage validation for custom job postings.

The 5 core execution pillars:
1. **10.6x Callback Exact-Match Title Lock with Title-Precedent Seniority Guarding**:
   - Verbatim match of target job title in header and summary to maximize ATS search rank.
   - **Seniority Evidence Precedence**: Candidate's actual job titles and documented leadership accomplishments take priority over arbitrary chronological years. If a candidate progressed quickly and held "Lead", "Manager", "Principal", or "Head" in 3–5 years, their verified seniority is respected and unlocked.
   - Enforce seniority scope boundary: prevent falsifying management/director roles for candidates with zero leadership history via adaptive domain bridging.
2. **The 25–35 Role-Specific Keyword Sweet Spot with Density Balancing**:
   - Extract and naturally distribute 25–35 exact-match keywords across Summary, Skills, and Experience to hit peak ATS scoring (>80%) without triggering anti-stuffing penalties.
3. **Lightweight Structured Resume Storage & High-Fidelity Word (.docx) Engine**:
   - Persist tailored applications as lightweight structured JSON (`resume.json`, 2–4 KB).
   - Generate genuine single-column, standard-header Word `.docx` documents using the `docx` library alongside existing PDF capability.
4. **"Tailor Any Job" Multi-Stage Validation & In-Depth Fit/Gap Breakdown**:
   - Validate URLs, field length, and detect non-JD junk/spam (e.g. 404 pages, login forms, cookie policies).
   - Generate detailed dual-sided analysis: **Why You Are a Great Fit** and **Why You Might Not Be a Fit / Gaps & Risks**.
   - Unlock the "Tailor Resume & Cover Letter" button only upon passing validation.
5. **Universal Multi-Set Generic Design & Comprehensive Fallback Architecture**:
   - Zero hardcoded assumptions or tech bias. Operates across Tech, Healthcare, Finance, Commercial/Sales, Operations, and Trades.
   - Robust fallback instructions for every component to ensure deterministic stability when edge cases, network drops, or unusual inputs occur.

---

## Plan 64.1: Upgrade `prompts/resume-tailoring.txt` with Seniority Scope Guard, Exact Title Lock & Keyword Density Rules

- **Tasks**:
  1. **Exact Job Title Lock Directive**:
     - Instruct LLM to mirror the exact job title from `{{JOB_TITLE}}` verbatim in `tailored_role_title` and in the first sentence of `tailored_summary`.
  2. **Title-Precedent Seniority Scope Guarding**:
     - **Precedence Rule**: Check the candidate's verified work history in `profile.experience`. If the candidate currently holds or previously held a title with seniority (e.g. Lead, Team Lead, Manager, Head of, Principal, Staff, Director, Senior), their verified seniority tier is confirmed. **Do NOT gate them by chronological years of experience.**
     - **Exceptional Progression / Fast-Track**: Respect candidates who achieved senior or leadership positions in accelerated timeframes.
     - **Adaptive Scope Bridging (When Divergence is Real)**: If a candidate has only held entry-level/junior roles with zero leadership or management evidence and applies for an executive/director post, do NOT invent an unearned executive title. Anchor the title within their verified functional domain with JD specialization keywords (e.g. "Senior Healthcare Data Solutions Consultant" instead of "Director of Healthcare Solutions").
  3. **The 25–35 Keyword Density Sweet Spot**:
     - Mandate weaving 25–35 exact-string keywords from `<job_posting>` across the resume:
       - 5–7 keywords in Professional Summary
       - 12–18 verified keywords in Core Competencies & Skills
       - 8–12 contextualized keywords in Professional Experience bullets
     - Prohibit keyword stuffing or white-text gimmicks.
  4. **Multi-Domain Generic Illustrative Sets**:
     - Use multi-domain framing (Set A: Tech/Data, Set B: Healthcare/Clinical, Set C: Finance/Accounting, Set D: Operations/Logistics, Set E: Commercial/Sales, Set F: Trades/Field) to eliminate software/data role bias.
  5. **Standard ATS Section Headers & Date Conventions**:
     - Enforce standard headers: `Professional Summary`, `Core Competencies & Skills`, `Professional Experience`, `Education & Certifications`.
     - Enforce standard date format: `MMM YYYY – MMM YYYY` (or `MMM YYYY – Present`).

- **Plan 64.1 Fallback Instructions**:
  - *Fallback 1.1 (LLM Unavailable or Unresponsive)*: `tailor-engine.js` executes deterministic title extraction: normalizes `job.title`, checks regex match against profile past titles, and constructs exact title without hallucination.
  - *Fallback 1.2 (Noisy JD Title)*: If posting title contains requisitions, bracketed IDs, or location noise (e.g., `Senior Financial Analyst (Req #4019) - Remote`), title sanitizer automatically extracts the clean base title (`Senior Financial Analyst`).
  - *Fallback 1.3 (Under-Specified JD Keywords < 25)*: If JD is brief, dynamically pull related verified competency terms from the candidate profile to reach the 25–35 keyword density window.
  - *Fallback 1.4 (Over-Indexed JD Keywords > 35)*: If JD lists dozens of acronyms/skills, prioritize the top 30 most recurring and critical domain hard skills to avoid anti-stuffing triggers.

---

## Plan 64.2: Lightweight Structured Resume Persistence & Word (.docx) Resume Generator

- **Tasks**:
  1. **Lightweight Resume JSON Storage in `scripts/engine/tailor-engine.js`**:
     - Persist structured resume payload (`resume.json`) in `data/tailored/<jobId>/resume.json`.
     - Store: `tailored_role_title`, `tailored_summary`, `categorized_skills`, `tailored_experience`, `key_matching_strengths`, `interview_talking_points`, `company`, `ats_keyword_fit`, `targetRole`.
     - Enable instant on-demand generation of both PDF and DOCX from this single source of truth.
  2. **Build `scripts/engine/generate-resume-docx.js`**:
     - Use `docx` library (Document, Paragraph, TextRun, HeadingLevel, AlignmentType, BorderStyle).
     - Single-column linear layout with standard 0.75-inch margins.
     - Clean typography (Calibri / Arial, 10-11pt body text, standard bold headers).
     - Strict standard section headers:
       - Contact Information (Header / Body text, pipe-separated ` | `, no emoji glyphs)
       - `Professional Summary`
       - `Core Competencies & Skills` (clean multi-line categorized listing, no tables)
       - `Professional Experience` (Role, Company, Location, Date range `MMM YYYY – MMM YYYY`, bullet points)
       - `Education & Certifications`
  3. **Dual-Format Export Routes in `src/routes/export.js`**:
     - Update `/api/resume/download/:filename` to serve `.docx` with mime-type `application/vnd.openxmlformats-officedocument.wordprocessingml.document` as well as `.pdf`.
     - Add `/api/resume/generate/:jobId/:format` to dynamically generate `.docx` or `.pdf` on the fly from cached `resume.json`.

- **Plan 64.2 Fallback Instructions**:
  - *Fallback 2.1 (Missing Compiled Binary on Download Request)*: If a user requests a `.docx` or `.pdf` that does not yet exist on disk, compile it immediately from `resume.json` on the fly (sub-50ms) and stream the file.
  - *Fallback 2.2 (Missing or Corrupted `resume.json`)*: Regenerate the structured JSON directly from the master profile and job posting record before compiling the document.
  - *Fallback 2.3 (DOCX Generation Failure)*: If the DOCX library encounters an unexpected file system or buffer error, transparently fallback to streaming the PDF version and display a helpful notice to the user.
  - *Fallback 2.4 (Date Formatting Inconsistency in Profile)*: If candidate experience dates are unparsed or in various formats (`2021-09`, `Sep 2025`, `01/2024 - 08/2025`), `normalizeAtsDateRange` converts them into standard `MMM YYYY – MMM YYYY` format automatically.

---

## Plan 64.3: "Tailor Any Job" Multi-Stage Validation & In-Depth Fit/Gap Evaluation

- **Tasks**:
  1. **Multi-Stage Validation in `src/routes/pipeline.js` (`/api/pipeline/evaluate-custom`)**:
     - **Stage 1: Field Validation**:
       - Title required (3–150 chars).
       - Description required (min 150 chars).
       - URL format validation if provided (valid `http://` or `https://` syntax).
     - **Stage 2: Content Authenticity & Spam/Non-JD Filter**:
       - Check for job description markers (presence of terms: requirements, responsibilities, qualifications, skills, experience, team, role, duties).
       - Reject non-JD inputs (404 error text, "Please enable JavaScript", login pages, terms of service).
     - **Stage 3: Detail-Oriented Fit Evaluation (Pros vs Cons)**:
       - Generate `why_this_fits` (detailed breakdown of matched skills, domain experience, tools).
       - Generate `why_not_fit_gaps` (detailed breakdown of missing certifications, seniority gap, unverified requirements, risk factors).
       - Calculate match score and ATS keyword fit.
  2. **Frontend UI Upgrade in `public/js/custom-tailor.js` & `public/index.html`**:
     - Real-time client-side field validation before submission.
     - Render detailed dual-card feedback:
       - **Why You Are a Great Fit** (green card with checkmarks)
       - **Potential Gaps & Missing Requirements** (amber card with warning indicators)
     - Gatekeeper: Render the "Tailor Resume & Cover Letter" action button ONLY when input is validated and evaluated.

- **Plan 64.3 Fallback Instructions**:
  - *Fallback 3.1 (URL Scraper Failure / Paywall / Cloudflare Block)*: When an input URL returns 403, 404, or Cloudflare challenge, return a clear, polite error: *"This career portal requires direct browser authentication. Please copy the job description text and paste it into the Description box below."*
  - *Fallback 3.2 (LLM Evaluation Timeout or Failure)*: Execute deterministic heuristic scoring using skill token overlap against `profile.skills`. Populate `why_this_fits` with matched profile skills and `why_not_fit_gaps` with unmatched JD requirements.
  - *Fallback 3.3 (Unstructured / Paragraph-Style JD)*: If the job description lacks bullet points or formal headings (e.g. narrative style), NLP token extractor parses duties and noun-phrases to evaluate fit.
  - *Fallback 3.4 (Ambiguous or Short Input)*: If description length is between 150–250 characters, flag an informative warning: *"Short job description detected. Analysis will proceed based on available text, but pasting full requirements is recommended for higher accuracy."*

---

## Plan 64.4: Dual-Format Modal Download Dropdown (Word .docx vs PDF)

- **Tasks**:
  1. **Update Apply Confirmation Modal in `public/index.html`**:
     - Add format dropdown selector `#pkg-modal-format`:
       - Option 1 (Default): `Word (.docx) — Recommended for ATS`
       - Option 2: `PDF (.pdf) — Best when requested`
     - Update resume attached chip to display active format extension (`.docx` or `.pdf`).
  2. **Update Modal Logic in `public/js/opportunities.js`**:
     - Wire dropdown change event to update download link and chip text dynamically.
     - Wire "Download & Submit" button to download the selected format (.docx or .pdf) while copying the tailored cover letter to the clipboard.
     - Add DOCX support in `public/js/applied.js` for past applied records.

- **Plan 64.4 Fallback Instructions**:
  - *Fallback 4.1 (Browser Download Blocker)*: If browser popup blocker intercepts the automatic download, display an explicit, clickable *"Download Resume (.docx)"* fallback link inside the modal so user can trigger it manually.
  - *Fallback 4.2 (Missing Format Property on Job Object)*: Default `selectedFormat` to `'docx'`. If `.docx` cannot be retrieved, fallback to `.pdf` automatically without throwing an unhandled exception.
  - *Fallback 4.3 (Clipboard API Inaccessible / Permissions Denied)*: If `navigator.clipboard.writeText` fails (e.g. non-HTTPS iframe or user denial), fallback to standard selection of `#pkg-modal-letter` text and notify user: *"Cover letter ready to copy manually"*.

---

## Plan 64.5: Automated Test Suite & Multi-Domain Regression Verification

- **Tasks**:
  1. Create `tests/test-phase64-empirical-ats-optimization.test.js`:
     - Test 1: Seniority Scope Guarding (verifying that a candidate with verified "Lead" or "Manager" title is recognized regardless of years of experience, and individual contributor without management history is adaptively bridged).
     - Test 2: Fallback resilience tests (noisy JD titles, short JDs, scraping block, LLM fallback).
     - Test 3: 25–35 Keyword Density Sweet Spot validation.
     - Test 4: Lightweight structured resume JSON persistence and completeness.
     - Test 5: Word (.docx) resume generation validation (file existence, valid docx headers, standard section headers, no tables/columns).
     - Test 6: "Tailor Any Job" multi-stage validation (rejects empty/short text, rejects 404/login spam, validates legitimate JDs).
     - Test 7: In-depth Fit/Gap evaluation output (`why_this_fits` and `why_not_fit_gaps`).
     - Test 8: Multi-domain generic robustness (testing Tech, Healthcare, Finance, Operations, Commercial, Trades roles without bias).
  2. Run full regression suite across all existing phases.
  3. Restart Docker web container and verify container health.

- **Plan 64.5 Fallback Instructions**:
  - *Fallback 5.1 (CI/Container Environment Difference)*: If LibreOffice or Word is not installed in the Linux Docker container, test verifies DOCX file integrity via zip/XML structure inspection (`[Content_Types].xml`, `word/document.xml`), ensuring deterministic validity anywhere.
  - *Fallback 5.2 (Test Isolation)*: Test creates and cleans up its own mock job artifacts without mutating user-applied records in `data/applied_jobs.json`.

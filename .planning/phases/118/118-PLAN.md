# Phase 118 Plan: Universal Resume-to-Master-Profile Engine (Multi-Layout, Multi-Subheading, Multi-Industry) & Downstream Safety

**Phase:** 118
**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization

> **Goal:** Upgrade the resume-to-master-profile pipeline to handle **diverse global resume layouts, varied section/subheading taxonomies, and all industries worldwide** (Healthcare, Finance, Engineering, Operations, Marketing, Legal, Education, Software/Data), add universal global job fields additively, validate against **10+ real-world resumes downloaded from the internet**, and run a **full downstream regression gate** so zero downstream flows are impacted.

---

## Downstream Compatibility Contract (Strict Invariant)
All existing downstream consumers (`src/routes/jobs.js`, `src/routes/pipeline.js`, `src/routes/recruiters.js`, `src/routes/scheduler.js`, `scripts/core/settings-helper.js`, `scripts/core/geo-helper.js`, `scripts/engine/tailor-*.js`, `scripts/engine/fetch-all-boards.js`, `public/js/profile.js`) depend on these canonical Master Profile keys:
- `name`, `role`, `title`, `target_titles`, `target_roles`, `locations`, `country_code`
- `contact`: `{ email, phone, location, country_code, linkedin, github, status }`
- `summary`, `writing_sample`, `total_experience_stated`, `years_of_experience`
- `skills`, `skills_familiar`, `all_skills`, `skills_categorized` (`[{ category, items, skills }]`)
- `experience`: `[{ id, role, title, job_title, project, client, company, location, start_date, end_date, dates, bullets }]`
- `education`: `[{ degree, institution, dates, year }]`
- `certifications`: `[{ name, issuer, date }]`, `projects`: `[{ name, technologies, description }]`

**Rule:** Never rename, remove, or change the type of any existing field. All new global fields are **purely additive** with safe empty defaults (`""`, `[]`, `{}`).

---

## Plan 118.1: Universal Multi-Layout, Multi-Subheading & Multi-Industry Resume Extraction
**Goal:** Replace brittle single-layout assumptions in `local-resume-extractor.js`, `resume-to-profile.js`, and `src/routes/profile.js` with algorithmic handling across diverse global resume formats, subheadings, and professions.

### Tasks
1. **Universal Section & Subheading Taxonomy (`scripts/engine/local-resume-extractor.js`)**:
   - Expand `SECTION_PATTERNS` to recognize global section headings across industries and formats:
     - **Summary**: `Professional Summary`, `Executive Summary`, `Career Summary`, `Personal Statement`, `Profile`, `About Me`, `Career Objective`, `Objective`, `Overview`
     - **Skills**: `Technical Skills`, `Core Competencies`, `Key Competencies`, `Clinical Skills`, `Core Skills`, `Areas of Expertise`, `Proficiencies`, `Skills & Tools`, `Tools & Technologies`
     - **Experience**: `Professional Experience`, `Work Experience`, `Employment History`, `Career History`, `Relevant Experience`, `Clinical Experience`, `Research Experience`, `Teaching Experience`, `Consulting Experience`, `Internships`
     - **Education**: `Education`, `Academic Background`, `Academic Qualifications`, `Education & Training`
     - **Certifications & Licenses**: `Certifications`, `Licenses & Certifications`, `Professional Licenses`, `Board Certifications`, `Credentials`, `Training & Courses`
     - **Projects**: `Projects`, `Key Projects`, `Selected Projects`, `Academic Projects`, `Portfolio`
     - **Languages**: `Languages`, `Spoken Languages`, `Language Proficiencies`
     - **Work Authorization / Status**: `Status / Work Authorization`, `Work Authorization`, `Visa Status`, `Residency Status`, `Right to Work`, `Security Clearance`
     - **Trailing / Non-Core Sections** (cleanly terminate previous sections so they never bleed into `education`/`experience`): `Awards & Honors`, `Publications`, `Presentations`, `Volunteer Experience`, `Affiliations`, `Memberships`, `Patents`, `References`, `Interests`, `Additional Information`
   - Recognize in-job subheadings (`Responsibilities:`, `Key Achievements:`, `Accomplishments:`, `Duties:`, `Project Overview:`, `Client:`, `Environment:`, `Tech Stack:`) without mistaking them for job titles or skills.

2. **Layout-Agnostic Header, Name, Role & Experience Parsing (`scripts/engine/local-resume-extractor.js`)**:
   - **Name Extraction Guard**: Never capture any section heading as `profile.name`; support standard header names, credential-suffixed names (e.g., `Jane Doe, RN, BSN` or `John Smith, CPA`), and third-person summary name fallback when no header name is present.
   - **Unicode & PDF/DOCX Artifact Hygiene**: Normalize non-breaking hyphens (`\u2011`), non-breaking spaces (`\u00A0`), and glued punctuation/parentheses (e.g. `(Honors)College`, `Degree.University`) across all sections.
   - **Multi-Format Job Header & Lookahead Guard**:
     - Guard `isJobHeaderStart` so prose sentences (bullets, trailing periods, > 95 chars, or > 12 words without role/company/date delimiters) never bleed into the next job's `role`/`company`/`location`.
     - Support all common header layouts: `Role | Company | Dates`, `Company — Role (Dates)`, `Role at Company`, `Company – Project (Dates)`, multi-line `Role\nCompany\nLocation\nDates`, and dateless consulting blocks (`Client:` + `Responsibilities:`).
     - Split `Role — Project/Domain` cleanly into `role` and `project` without losing canonical titles (fixes `Data Analyst II — Power Trading & Market Analytics` test failure too).
   - **Multi-Industry Role Discovery & Education Splitting**:
     - Expand `ROLE_TITLE_REGEX` and summary role extraction across Healthcare, Finance, Engineering, Operations, Marketing, Legal, Education, and Tech.
     - Fix `education` degree/institution splitting so multi-word degrees with specializations (e.g., `Bachelor of Science in Nursing`, `Bachelor of Technology in Computer Science and Engineering`, `Master of Business Administration`) are never truncated mid-degree.
     - Filter prose fragments out of `skills` while preserving legitimate multi-word domain competencies across all industries.

3. **Normalization & Country Code Precision (`scripts/engine/resume-to-profile.js`, `src/routes/profile.js`)**:
   - Filter placeholder `"Professional Role"` out of `target_titles`/`target_roles` in `normalizeProfileFields` and derive domain-accurate titles from experience/summary/skills.
   - Prioritize structured location signals (`contact.location`, `locations`, `contact.status`, `education` locations, `experience` locations) for `detectTargetCountryScope` before scanning raw text, preventing 2-letter tokens in prose/acronyms (`MS`, `IN`, `OR`, `ID`) from causing false country matches.

### Verification
- `node tests/test-unified-resume-parser.test.js`
- `node tests/test-pdf-resume-parsing.js`

---

## Plan 118.2: Add Universal Global Job Mandatory Fields (Additive Schema & UI Sync)
**Goal:** Add universal fields considered by employers and ATS portals worldwide across all 20+ countries and industries, without breaking any existing Master Profile keys or downstream flows.

### Universal Global Fields to Add (Purely Additive)
1. **`languages`** (`string[]`, e.g., `["English (Native)", "French (B2)"]`): Extracted from `Languages` section when present; editable in UI. Aligns with Phase 117's typed JD `languages` extraction.
2. **`contact.country_code`** (editable ISO code, e.g. `CA`, `US`, `GB`, `DE`, `IN`, `AU`, `SG`, `AE`) and **`contact.portfolio`** (Personal Website / Portfolio URL).
3. **`seniority_level`** (`Entry`, `Mid-Level`, `Senior`, `Lead / Staff`, `Manager / Director`, `Executive`) and **`industry_domains`** (`string[]`).
4. **`work_preferences`** (`{ workplace_preference, willing_to_relocate, notice_period, sponsorship_required, desired_salary, salary_currency }`): Standard global application fields with zero hardcoded country/currency defaults and zero fabrication.

### Tasks
1. **`prompts/resume-parser.txt`, `scripts/engine/local-resume-extractor.js`, `scripts/engine/resume-to-profile.js`**:
   - Add additive schema defaults and zero-fabrication extraction for `languages`, `contact.portfolio`, `seniority_level`, `industry_domains`, and `work_preferences`.
2. **`public/index.html` & `public/js/profile.js`**:
   - Add clean UI inputs in Master Profile for Spoken Languages, Portfolio/Website, Country Code, Seniority Level, Industry Domains, Workplace Preference, Relocation, Notice Period, Visa Sponsorship Needed, and Desired Compensation (with Currency).
   - Wire `populateProfileForm()` and `syncFormToJson()` to hydrate and round-trip all existing + new fields cleanly.

### Verification
- Round-trip API/DOM verification confirming all existing and additive fields serialize and persist cleanly.

---

## Plan 118.3: Download 10+ Real-World Internet Resumes & Multi-Layout/Multi-Industry Validation
**Goal:** Download at least 10 real-world resumes from public internet sources across **multiple layouts, subheadings, countries, and industries**, run them through the resume/profile loader, and verify all Master Profile fields are accurately populated.

### Tasks
1. **Download 10+ Public Internet Resumes (`tests/fixtures/internet-resumes/`)**:
   - Fetch ≥ 12 real-world public resumes (PDF, DOCX, TXT/MD) spanning diverse layouts (chronological, two-column, functional, academic/clinical CV, blind/summary-first, consulting) and diverse industries (Healthcare/Nursing, Finance/Accounting, Software/Full Stack, Data/Analytics, DevOps/Cloud, Civil/Mechanical Engineering, Marketing/Product, Operations/Supply Chain, Legal/HR, Education).
2. **Create `tests/test-phase118-resume-loader.test.js`**:
   - Run all 10+ downloaded internet resumes + multi-layout edge-case fixtures through the parser and `/api/profile/upload-resume`.
   - Assert clean `name` (never a section header), domain-accurate `target_titles` (never `"Professional Role"`), uncorrupted `experience` (`role`, `company`, `dates`, `bullets`), clean `education` (no trailing-section bleed), granular `skills`, accurate `country_code`/`contact.status`, and valid additive fields (`languages`, `seniority_level`, `industry_domains`, `work_preferences`).

### Verification
- `node tests/test-phase118-resume-loader.test.js`

---

## Plan 118.4: Downstream Flow Compatibility & Full Regression Gate
**Goal:** Prove that upstream Master Profile changes have zero adverse impact on any downstream flow (scoring, tailoring, settings sync, geo filtering, recruiter finder, or UI).

### Tasks
1. **Run Downstream Regression Suites**:
   - Parser & Settings Sync: `tests/test-unified-resume-parser.test.js`, `tests/test-pdf-resume-parsing.js`, `tests/test-resume-settings-sync.test.js`, `tests/test-profile-settings-decoupling.test.js`, `tests/test-resume-to-settings-roles.test.js`
   - Scoring & Geo: `tests/test-scoring-v2.test.js`, `tests/test-experience-calculator.js`, `tests/test-multi-country-resumes-matrix.test.js`, `tests/test-zero-hardcoding.test.js`
   - Tailoring & Diff Pipeline (Phases 112–117): `tests/test-phase112.js`, `tests/test-phase113.js`, `tests/test-phase114.js`, `tests/test-phase115.js`, `tests/test-phase116.js`, `tests/test-phase117.js`

### Verification
- All downstream test suites exit with code `0` (100% pass).

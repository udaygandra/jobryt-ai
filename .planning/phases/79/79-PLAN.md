---
phase: 79
plan: 1
wave: 1
---

# Phase 79: CareerOps-Grade Universal End-Link JD Retrieval, First-Response Efficiency, HTML Preservation & Pure Competency Extraction

## Objective
Implement a universal, multi-market job ingestion and competency extraction engine modeled directly on `tools/career-ops`'s ATS-aware provider architecture (`resolveAtsApi`, `JD_FETCHERS`, redirect unfurling, and zero-token public API routing). Ensure the system operates autonomously and reliably across any job title, industry, work type, or market without hardcoding to any single job or company:

1. **First-Response Efficiency Gate:** If the initial response from any job board or feed already contains a complete, non-truncated JD (>= 800 chars, structured with sections or bullets, not ending in `...` or `…`), reuse it immediately with 0 extra network calls.
2. **CareerOps-Grade End-Link Resolution Ladder (`fetchJdViaKnownApi`):** When the initial response is an incomplete teaser snippet (< 800 chars, truncated mid-word, or lacking structured requirements), unfurl aggregator tracking redirects (Adzuna, Indeed, ZipRecruiter, etc.) to the canonical employer URL, then route through known zero-token ATS APIs (Workday CXS, Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Canada Job Bank, LinkedIn Guest API, Schema.org JSON-LD, or clean structured DOM) to capture the authentic, complete JD text.
3. **Structured HTML Preservation:** Remove the 1,500-character cap and single-space tag flattening in `node-logic.js`. Convert HTML markup into structured Markdown (`<br>` to `\n`, `<li>` to `\n- `) up to 25,000 characters so bullet and section structures are preserved throughout SQLite `pending_jobs`.
4. **Generalized Section Boundary Gating & Non-Skill Elimination:** Close section boundaries across all standard duty/culture headings (`Responsibilities`, `Duties`, `What will we expect`, `The Workplace`, `About us`, `Equal Opportunity`), disconnect raw text n-gram sliders (`atsReport.missing`) from the tailoring modal, and ensure that only genuine, role-relevant competencies appear across all roles.
5. **20+ Diverse Jobs Matrix Empirical Verification:** Validate the end-to-end pipeline against a benchmark dataset of 20+ diverse real-world postings spanning tech, healthcare, banking/finance, engineering, government, sales, marketing, and logistics.

## Context
- `scripts/engine/jd-fetcher.js` — Universal full-depth fetcher, ATS API resolvers (`resolveAtsApi`), redirect unfurling, Schema.org JSON-LD extraction, structured text conversion.
- `scripts/engine/node-logic.js` — Lightweight job DTO conversion, HTML preservation, database storage.
- `scripts/engine/fetch-all-boards.js` — Multi-board crawlers (LinkedIn, Adzuna, Canada Job Bank, Indeed, USAJobs, Remotive, Jobicy, etc.).
- `scripts/engine/requirement-extractor.js` — Requirement section isolation, generalized header regexes, competency extraction.
- `scripts/engine/tailor-engine.js` — Gap analysis, modal skill buckets (`hard_gaps`, `suggested_skills_to_confirm`, `unmatched_requirements`).
- `src/routes/jobs.js` — Backend job routes (`/api/jobs/apply`, `/api/jobs/:id/refresh-details`, SQLite persistence).
- `tools/career-ops` — Upstream reference architecture for `fetchJdViaKnownApi`, `resolveAtsApi`, and `discover-ats`.

---

## Tasks

### Plan 79.1: CareerOps-Grade ATS Resolver & Deep End-Link Resolution Ladder (`scripts/engine/jd-fetcher.js` & `src/routes/jobs.js`)
- [x] **First-Response Completeness Evaluator (`isJobDescriptionSufficient`):**
  - Implement objective sufficiency criteria: length >= 800 characters, no truncation markers (`...` or `…` at end or cut off mid-word), and contains structured requirement/responsibility markers or bullet points (`\n- `, `\n* `, `<li>`).
  - If sufficient, reuse the initial job board response immediately (0 extra HTTP calls).
- [x] **Unfurl Aggregator Redirects to Authentic End Link:**
  - Follow HTTP 301/302/307 redirects to discover final destination URLs for aggregators (Adzuna land links, Indeed click links, tracking URLs).
  - Inspect landing pages for direct ATS / application portal links (`a[href*="myworkdayjobs.com"]`, `greenhouse.io`, `lever.co`, `ashbyhq.com`, `smartrecruiters.com`, `workable.com`, etc.) or canonical meta links (`link[rel="canonical"]`).
- [x] **CareerOps-Grade ATS Routing (`JD_FETCHERS`):**
  - Implement `resolveAtsApi(url)` matching canonical ATS endpoints:
    - Workday: `resolveWorkdayCxs` -> Workday CXS JSON API.
    - Greenhouse: `resolveGreenhouseApi` (including `?gh_jid=` embeds).
    - Lever: `resolveLeverApi` -> Lever Postings JSON API.
    - Ashby: `resolveAshbyApi` -> Ashby Public Posting JSON API.
    - SmartRecruiters: SmartRecruiters Posting API.
    - Workable: Workable public posting parser.
    - Canada Job Bank: Direct Government of Canada posting scraper.
    - LinkedIn: Direct guest API.
  - Enterprise Portals: Schema.org JSON-LD (`<script type="application/ld+json">` with `JobPosting.description`).
  - Clean Structured DOM Fallback: Extract main body (`<main>`, `<article>`, `.job-description`), strip navigation/footer/scripts, and format via `htmlToStructuredText`.
- [x] **Immediate Database Persistence:**
  - When an enriched description is fetched, update `job.description` in SQLite `pending_jobs` so all future views, ATS scoring, and modal tailoring use the authentic text without re-fetching.

### Plan 79.2: Structured HTML Bullet Preservation & Truncation Removal (`scripts/engine/node-logic.js` & `scripts/engine/fetch-all-boards.js`)
- [x] **Structured Text Formatting in Ingestion (`toLightweightJobDTO`):**
  - Replace `replace(/<\/?[^>]+(>|$)/g, ' ')` with structured markdown conversion using `htmlToStructuredText`.
  - Convert `<br>` to `\n`, `<li>` to `\n- `, and block elements (`<p>`, `<div>`, `<h1-6>`) to `\n`.
  - Remove the 1,500-char truncation cap (support rich descriptions up to 25,000 characters).
- [x] **Ensure Direct Board Fetchers Return Structured Text:**
  - Standardize `fetchLinkedInJobDetails`, `fetchCanadaJobBank`, and aggregator handlers to output structured plain text with intact bullet lines.

### Plan 79.3: Generalized Requirement Boundary Gating & Non-Skill Elimination (`scripts/engine/requirement-extractor.js` & `scripts/engine/tailor-engine.js`)
- [x] **Generalized Section Boundary Closure (`requirement-extractor.js`):**
  - Expand `NON_REQUIREMENT_HEADER_RE` to close on all standard non-qualification sections: duties/responsibilities (`what\\s+(?:will\\s+we|do\\s+we)\\s+expect`, `what\\s+we\\s+expect`, `responsibilities`, `duties`), culture/environment (`the\\s+workplace`, `our\\s+culture`, `who\\s+we\\s+are`), company overviews (`about\\s+us`, `the\\s+team`, `the\\s+role`), compensation/perks (`benefits`, `compensation`, `perks`), and legal/administrative (`equal\\s+opportunity`, `location`, `how\\s+to\\s+apply`).
  - Expand `REQUIREMENT_HEADER_RE` to match universal qualification headings: `what\\s+you\\s+(?:will\\s+)?bring(?:\\s+to\\s+succeed)?`, `who\\s+you\\s+are`, `qualifications`, `requirements`, `skills\\s+and\\s+experience`, `preferred\\s+and\\s+good\\s+to\\s+have`, `good\\s+to\\s+have`, `must\\s+have`.
- [x] **Technical Entity Preservation & Isolated Noise Blocking:**
  - Preserve multi-word technical tokens and recognized industry tools without breaking them into isolated single-word fragments.
  - Block isolated dictionary words, everyday verbs, broad category nouns, and conversational fragments from entering gap lists.
- [x] **Modal Gap List Disconnection (`tailor-engine.js`):**
  - Disconnect `atsReport.missing` (raw text n-gram slider) from the modal gap list (`unmatched_requirements`).
  - Exclusively populate the modal using vetted, role-relevant competencies from `roleReqs.hardGap` and `roleReqs.supportedByResume`.

### Plan 79.4: 20+ Diverse Jobs Matrix & CareerOps Intelligence Regression Suite
- [x] **20+ Diverse Real-World Jobs Benchmark (`tests/benchmark-20-jobs-deep-fetch.test.js`):**
  - Curate a benchmark suite of 20+ real-world job descriptions across 10+ distinct fields:
    1. Cloud / DevOps Engineer (Ashby / Greenhouse)
    2. Data Scientist / ML Engineer (Lever / Workday)
    3. Product Specialist / BI Analyst (Enterprise Workday)
    4. Full Stack Web Developer (Tech Portal / Remote)
    5. Financial Analyst / Accountant (Workday)
    6. Registered Nurse / Clinical Care (Healthcare ATS / iCIMS)
    7. Mechanical / Civil Engineer (Engineering Portal)
    8. Commercial Electrician / Skilled Trades (Canada Job Bank / Direct Apply)
    9. B2B Sales Executive / Account Director (SmartRecruiters)
    10. High School Teacher / Educator (Public Sector Portal)
    11. Logistics & Supply Chain Coordinator (Aggregator Redirect / Adzuna)
    12. HR Generalist / People Operations (BambooHR)
    13. Digital Marketing Manager (Lever)
    14. Executive Chef / Hospitality Manager (Indeed Tracking Redirect)
    15. Cybersecurity Operations Analyst (Greenhouse)
    16. Customer Success Specialist (Ashby)
    17. Automotive Systems Technician (JobBank)
    18. Physical Therapist / Allied Health (Healthcare Portal)
    19. Product Manager (Workday)
    20. Graphic & UI Designer (Workable)
- [x] **Empirical Benchmark Assertions:**
  - **Sufficient vs. Insufficient Gating:** Assert that postings with full initial descriptions skip secondary network calls, while thin/truncated postings successfully unfurl to the end-link.
  - **Clean Competency Extraction:** Assert that authentic technical and domain competencies are extracted for each profession.
  - **Zero Conversational Noise:** Assert that 0 isolated English dictionary words, everyday verbs, company-specific meta-words, or broken fragments appear in the gap lists across all 20+ jobs.
- [x] **System-Wide Regression & Truth-Lock Safety:**
  - Run `node --test tests/test-careerops-intelligence.test.js`.
  - Run `node --test tests/test-competency-relevance-guard.test.js`.
  - Run `npm run test:tailor`.
  - Confirm Truth-Lock validator, exact title lock, and 2-page PDF/DOCX dual-engine remain 100% compliant.

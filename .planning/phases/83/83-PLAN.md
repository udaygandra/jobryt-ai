---
phase: 83
plan: 1
wave: 1
---

# Phase 83: Reverse-Engineered Intelligence Integration: Zero-Auth LinkedIn Guest Ingestion, Security Posting Guard, Factual Grounding Engine & PDF Text-Layer ATS Verifier

## Objective
Reverse-engineer key architectural innovations from `ai-job-search` (`https://github.com/ai-job-search-dev/ai-job-search.git`) and integrate them into `jobryt-ai`:
1. **Zero-Auth LinkedIn Guest Scraper**: Free, unauthenticated global job search & full job description ingestion using LinkedIn's public `jobs-guest` endpoints (`seeMoreJobPostings/search` & `jobPosting/{id}`), with exponential backoff and jitter, operating across any city/country without API fees.
2. **Deterministic Security Posting Guard**: Comprehensive HTML and character sanitization that strips hidden CSS styles (`display:none`, `visibility:hidden`, `opacity:0`, `font-size:0`, `clip-path`), invisible Unicode (zero-width characters, bidi overrides/isolates), Unicode tag characters (U+E0000-U+E007F ASCII smuggling), and flags prompt injection instruction lines ("ignore previous instructions", "system prompt") before text ever reaches an LLM or scoring model.
3. **Two-Agent Drafter-Reviewer & Factual Grounding Engine**: Eliminate bad tailoring and random non-skill confirmation prompts by grounding all tailored bullet points and competencies against the Candidate's Master Profile. Genuine profile skills are framed in the job's vocabulary; missing requirements are honestly gapped (bridged in cover letters and interview prep) rather than hallucinated or badgering the user with noise words (`technically`, `planning`).
4. **PDF Text-Layer ATS Verifier & Layout Geometry Inspector**: Mechanically verify generated resume PDFs using embedded text extraction: ensure contact info (email/phone) extracts as literal text rather than icon glyphs, verify ASCII date ranges (`YYYY-YYYY`), ensure single-column reading order matches visual order, and audit keyword coverage (`covered`, `synonym-only`, `missing-have-it`, `missing-gap`).
5. **Universal Multi-Country & 0-Hardcoding Compliance**: Ensure all components operate universally across 20+ countries without 1-off maps or bespoke blacklists.

## Context
- `scratch/ai-job-search/` (cloned reference repository)
- `tools/rea/` (reverse engineering analysis toolkit)
- `scripts/engine/requirement-extractor.js`
- `scripts/engine/tailor-engine.js`
- `services/atsService.js`
- `routes/tailor.js`
- `routes/jobs.js`
- `.planning/phases/81/81-SUMMARY.md`
- `.planning/phases/82/82-PLAN.md`

---

## Tasks

<task type="auto">
  <name>Plan 83.1: Zero-Auth LinkedIn Guest API & Global Portal Scraper Engine</name>
  <files>
    scripts/engine/linkedin-guest-scraper.js,
    scripts/engine/fetch-all-boards.js,
    tests/engine/linkedin-guest-scraper.test.js
  </files>
  <action>
    Reverse engineer `.agents/skills/linkedin-search/cli/src/helpers.ts`, `search.ts`, and `detail.ts`:
    1. Implement `scripts/engine/linkedin-guest-scraper.js`:
       - Target `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search` and `https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{id}`.
       - Support `query`, `location`, `jobage` (1, 7, 14, 30 days), `remote` (remote/hybrid/onsite), `page`, and `limit`.
       - Implement robust fetch with exponential backoff (starting at 500ms, doubling up to 8000ms with random jitter), handling HTTP 429 and 5xx gracefully.
       - Implement shallow, stream-safe regex/depth HTML parser for LinkedIn cards (`parseJobCards`) and job description body (`extractDivContent` for `show-more-less-html__markup`) without heavy DOM parser dependencies.
       - Clean HTML markup to structured markdown while preserving lists and paragraph breaks.
    2. Register the LinkedIn Guest Scraper as an authentic source in `scripts/engine/fetch-all-boards.js` alongside Adzuna, JobBank, and career boards.
    3. Write thorough unit tests in `tests/engine/linkedin-guest-scraper.test.js` validating URL construction, HTML extraction, backoff retry logic, and zero-auth parsing.
  </action>
  <verify>node --test tests/engine/linkedin-guest-scraper.test.js</verify>
  <done>LinkedIn Guest Scraper cleanly searches and extracts full job descriptions across multiple locations without API keys or authentication, with 100% test pass rate.</done>
</task>

<task type="auto">
  <name>Plan 83.2: Deterministic Posting Guard & Anti-Injection Sanitizer</name>
  <files>
    scripts/engine/posting-guard.js,
    scripts/engine/jd-analyzer.js,
    routes/jobs.js,
    tests/engine/posting-guard.test.js
  </files>
  <action>
    Port and modernize `scratch/ai-job-search/tools/posting_guard.py` into a high-performance Node.js module `scripts/engine/posting-guard.js`:
    1. Implement `cleanJobPosting(rawHtmlOrText, options)`:
       - **Hidden CSS Stripper**: Detect and strip elements styled with `display:none`, `visibility:hidden`, `opacity:0`, `font-size:0`, `color:transparent`, `clip:rect(0...)`, `clip-path:inset(100%)`, `aria-hidden="true"`, or offscreen positioning (`left:-9999px`).
       - **Invisible Unicode Remover**: Detect and strip zero-width spaces (`\u200B`, `\u200C`, `\u200D`, `\uFEFF`), bidi tampering overrides/isolates (`\u202A-\u202E`, `\u2066-\u2069`), and soft hyphens.
       - **Tag Character Scanner (ASCII Smuggling)**: Detect and purge Unicode tag characters (`\u{E0000}`-`\u{E007F}`), which are invisible to humans but read as prompt commands by AI models.
       - **Prompt Injection Sentinel**: Scan for and isolate instruction-shaped lines ("ignore previous instructions", "system prompt", "you are an AI assistant", "override rules", "disregard guidelines").
       - **Mixed-Script Homoglyph Detector**: Detect suspicious words mixing Latin characters with Cyrillic or Greek look-alikes.
    2. Wire `posting-guard.js` into `jd-analyzer.js` and `routes/jobs.js` so all ingested job descriptions pass through the integrity gate before being evaluated, scored, or stored in SQLite.
    3. Write comprehensive unit tests in `tests/engine/posting-guard.test.js` verifying the detection and stripping of hidden CSS, zero-width tokens, ASCII smuggling tags, and prompt injection attempts.
  </action>
  <verify>node --test tests/engine/posting-guard.test.js</verify>
  <done>Posting Guard strips malicious payloads, hidden elements, and invisible unicode with deterministic precision, outputting clean posting text and security diagnostics.</done>
</task>

<task type="auto">
  <name>Plan 83.3: Two-Agent Drafter-Reviewer & Zero-Hallucination Factual Grounding Engine</name>
  <files>
    scripts/engine/factual-grounding-engine.js,
    scripts/engine/tailor-engine.js,
    routes/tailor.js,
    tests/engine/factual-grounding.test.js
  </files>
  <action>
    Port the Drafter-Reviewer and Factual Grounding architecture from `.claude/commands/apply.md` into `jobryt-ai`:
    1. Implement `scripts/engine/factual-grounding-engine.js`:
       - **Master Profile Grounding Audit**: Verify every company name, job title, date range, metric, and skill claim in tailored drafts against the union of the Candidate's Master Profile and active resume. Zero profile drift or hallucination permitted.
       - **Honest Requirement Coverage Gating**:
         - Requirement matched in profile -> synthesize into tailored bullet in posting's vocabulary.
         - Requirement NOT in profile -> categorize strictly as `HONEST_GAP`. Bridge in cover letter / interview prep notes (e.g. "Solid foundational knowledge in X; rapid learner prepared to transition to Y"), but NEVER prompt the user to confirm random English words (`technically`, `planning`) as skills.
       - **Relevance-Weighted Trimming**: When condensing resumes to target page limits, score candidate lines by (a) semantic relevance to JD requirements, (b) information uniqueness, and (c) narrative impact. Cut lowest-scoring lines first instead of blind chronological chopping.
    2. Update `scripts/engine/tailor-engine.js` and `routes/tailor.js`:
       - Run the Factual Grounding Engine on the candidate's tailored resume and cover letter.
       - If non-competency words or ungrounded claims appear, automatically filter them out.
    3. Write thorough unit tests in `tests/engine/factual-grounding.test.js` testing grounding verification, honest gap classification, and relevance-weighted trimming.
  </action>
  <verify>node --test tests/engine/factual-grounding.test.js</verify>
  <done>Resume tailoring produces 100% grounded, truthful bullets aligned with job postings without prompting users for random dictionary words, with zero hallucination.</done>
</task>

<task type="auto">
  <name>Plan 83.4: PDF Text-Layer ATS Verifier & Layout Geometry Inspector</name>
  <files>
    scripts/engine/pdf-ats-verifier.js,
    routes/tailor.js,
    tests/engine/pdf-ats-verifier.test.js
  </files>
  <action>
    Port and adapt `scratch/ai-job-search/tools/verify_pdf.py` and `verify_layout.py` into `scripts/engine/pdf-ats-verifier.js`:
    1. Implement PDF text-layer extraction and verification using `pdf-parse` (or native Poppler fallback):
       - **Contact Literal Verification**: Verify candidate email, phone number, and location survive as literal, searchable ASCII text in the PDF stream (not icon glyphs or embedded image links).
       - **ASCII Date Normalization**: Verify employment and education date ranges use clean ASCII hyphens (`2021-2024`) so ATS platforms like Workday, Taleo, and Greenhouse do not discard job durations.
       - **Reading Order Integrity**: Verify section sequence in text extraction matches visual document flow (no interleaved two-column fragments).
       - **Keyword Coverage Audit**: Extract keywords from the job description and categorize against PDF text: `covered`, `synonym-only`, `missing-have-it`, `missing-gap`.
    2. Wire `pdf-ats-verifier.js` into `routes/tailor.js` to run on compiled PDF downloads and return a diagnostic ATS audit badge.
    3. Create unit tests in `tests/engine/pdf-ats-verifier.test.js` validating literal contact checking, ASCII date validation, and keyword classification.
  </action>
  <verify>node --test tests/engine/pdf-ats-verifier.test.js</verify>
  <done>PDF ATS Verifier validates generated resumes against realistic ATS parser behavior, catching unextractable contacts, Unicode date flaws, and reading order errors.</done>
</task>

<task type="auto">
  <name>Plan 83.5: End-to-End Multi-Domain Regression Suite & Reverse-Engineering Audit</name>
  <files>
    tests/engine/phase-83-e2e.test.js
  </files>
  <action>
    Build an end-to-end multi-domain regression suite validating the full pipeline:
    1. Ingest postings across 5 diverse roles and locations (e.g. Toronto MarTech Specialist, London Data Engineer, Berlin Product Manager, Sydney Clinical Analyst, Remote Full Stack Developer).
    2. Verify LinkedIn guest scraper fetches clean job cards and descriptions without credentials.
    3. Verify Posting Guard filters injected adversarial comments and hidden CSS blocks.
    4. Verify Factual Grounding Engine generates tailored resumes with 100% grounded facts and honest gap reporting.
    5. Verify PDF ATS Verifier confirms contact extraction and ASCII date compliance.
  </action>
  <verify>node --test tests/engine/phase-83-e2e.test.js</verify>
  <done>End-to-end integration test passes with 100% success rate across all 5 international roles, with zero regressions.</done>
</task>

## Success Criteria
- [x] LinkedIn Guest Scraper fetches public job listings and full descriptions with zero authentication and exponential backoff retry.
- [x] Posting Guard deterministically purges hidden CSS, zero-width characters, ASCII smuggling tags, and prompt injection lines.
- [x] Factual Grounding Engine enforces zero-hallucination truth invariants, eliminates random word confirmation prompts, and bridges genuine skill gaps honestly.
- [x] PDF ATS Verifier audits contact literal extraction, ASCII date ranges, and keyword coverage.
- [x] Multi-domain regression suite passes with 100% success rate across global job postings.

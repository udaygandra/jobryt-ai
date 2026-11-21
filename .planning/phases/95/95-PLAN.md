# Phase 95: Synchronized CareerOps & AI-Job-Search Tailoring Pipeline, Word/PDF Parity, Per-Job Differentiation & Global Multi-Domain Adaptation

## 1. Executive Summary & Root-Cause Diagnosis

Following a reverse-engineering audit of JobRyt AI's tailoring pipeline against `tools/career-ops` (`modes/pdf.md`, `modes/ats.md`) and `tools/ai-job-search` (`.claude/commands/apply.md`, `.claude/agents/application-reviewer.md`), five concrete root causes were identified behind two user-reported defects:
1. **Downloaded Word (`.docx`) does not reflect the changes shown in matches/telemetry**, and
2. **All jobs show the same resume changes**.

### Root Causes Identified in Live Source
1. **Reviewer Edits & Telemetry Out of Sync with Rendered Word/PDF (`src/routes/jobs.js`)**:
   - In `src/routes/jobs.js`, `.docx` and `.pdf` are rendered in Step 6 **before** `reviewTailoredApplication()` runs in Step 7, and `reviewerAudit.structuredEdits` (Part A `old_string -> new_string` edits) are never applied to the resume or cover letter.
   - In `tools/ai-job-search/.claude/commands/apply.md` (Steps 2–5) and `tools/career-ops/modes/pdf.md` (Step 20), the pipeline is strictly: **Draft → Adversarial Reviewer → Apply Grounded Edits → Hard Fact Gate → Render**.
2. **Stale `.docx` Serving & Browser Caching (`src/routes/jobs.js`, `src/routes/export.js`, `public/js/opportunities.js`)**:
   - `jobs.js:149` reuses `job.docx_filename` across re-tailoring (`forceReTailor` / `confirmModalSkill`), and `export.js:105` checks `dataDir` root before `dataDir/tailored/<id>/` with no `Cache-Control: no-store` header.
   - `confirmModalSkill` in `opportunities.js:1768` omits `commit`, silently mutating previewed jobs to `Applied` instead of preserving `currentModalOpts.committed`.
3. **`.skills` vs `.items` Schema Mismatch (`scripts/engine/keyword-coverage.js`, `scripts/engine/tailor-diff.js`)**:
   - `tailor-drafter.js` and `tailor-fact-verifier.js` emit `categorizedSkills` with `.skills` arrays, whereas `keyword-coverage.js:168` and `tailor-diff.js:96` read `.items`—causing tailored skills to be invisible to both keyword coverage telemetry and diff reporting.
4. **Identical Output Across Jobs (`scripts/engine/tailor-drafter.js`, `scripts/engine/tailor-fact-verifier.js`)**:
   - When `job.requirements` is empty, `tailor-drafter.js:239` passes `[]` to `classifyCompetencyGaps()` instead of extracting requirements from `jdText`.
   - `buildDeterministicResume()` (used whenever LLM is offline, fails, or is skipped) never scores or reorders experience bullets by JD relevance, never promotes `supportedByResume` skills, and produces identical experience bullets for every job.
   - `tailor-fact-verifier.js:166` builds `masterSkillsSet` only from `masterProfile.skills` + `confirmedSkills`, silently dropping legitimate `supportedByResume` skills evidenced in experience/projects/certifications.
5. **Global Multi-Country, Multi-Career & Work-Type Gaps**:
   - `render-resume-pdf.js:45` hardcodes `LETTER` paper size (ignoring `A4` for UK, EU, India, Australia, Singapore, UAE, Japan, Brazil, etc., as defined in `career-ops/modes/pdf.md` Step 6).
   - `tailor-drafter.js` `CATEGORY_RULES` lacks non-tech categories (Operations/Supply Chain, Engineering, Marketing/Sales/Product, Legal/Compliance/Education/HR) and defaults to `'Core Technical Competencies'`.
   - Tailoring prompts and deterministic framing do not adapt to job work type (`Remote`, `Hybrid`, `On-site`, `Contract`) or target country/market conventions.

---

## 2. Architectural Invariants (Global & Zero-Hardcoding)

- **Universal Multi-Country Scope (20+ Countries):** Dynamically infer paper format (`A4` vs `LETTER` via ISO country/market signals, with `profile.page_format` override) and preserve regional conventions without hardcoding any single city or country.
- **Universal Multi-Industry & Multi-Role Breadth:** Support Healthcare/Clinical, Finance/Accounting, Software/Cloud/DevOps, Operations/Supply Chain, Civil/Mechanical/Electrical Engineering, Marketing/Sales/Product, and Legal/Compliance/Education uniformly.
- **Strict Zero-Hardcoding & Master Profile Immortality:** Never mutate `master_profile.json`, never fabricate ungrounded metrics/skills, and never inflate historical job titles.

---

## 3. Plan Decomposition & Work Packages

### **Plan 95.1: Fix Word/PDF Download Staleness, Telemetry Schema & Apply-Flow Lifecycle**
- **Files:** `scripts/engine/keyword-coverage.js`, `scripts/engine/tailor-diff.js`, `src/routes/jobs.js`, `src/routes/export.js`, `public/js/opportunities.js`
- **Changes:**
  - Support both `s.skills` and `s.items` in `keyword-coverage.js` (`extractResumeSections`, `extractProfileEvidenceText`) and `tailor-diff.js` (`generateTailoringDiff` skills diff).
  - In `src/routes/jobs.js`, always generate fresh timestamped `docx_filename` / `pdf_filename` when `forceReTailor` is true (or when re-tailoring), write to `dataDir/tailored/<id>/` and sync to `dataDir` root.
  - In `src/routes/export.js`, prefer the newest/exact match and set `Cache-Control: no-store, no-cache, must-revalidate` on `/api/resume/download/:filename`.
  - In `public/js/opportunities.js`, pass `commit: Boolean(currentModalOpts?.committed)` in `confirmModalSkill` and pass `forceReTailor: true` when re-tailoring.

### **Plan 95.2: Per-Job JD-Driven Tailoring Engine & `supportedByResume` Promotion**
- **Files:** `scripts/engine/tailor-drafter.js`, `scripts/engine/tailor-fact-verifier.js`, `prompts/tailor-resume.txt`
- **Changes:**
  - In `tailor-drafter.js`, extract requirements from `jdText` via `extractRoleRequirements()` (`scripts/engine/requirement-extractor.js`) whenever `job.requirements` is empty.
  - Upgrade `buildDeterministicResume()` to:
    - Score each experience bullet against JD requirements and `jdText` keywords (using boundary-aware matching + `keyword-coverage.js` synonym expansion) and **reorder bullets per role** so the strongest JD-matching evidence leads (6-second clarity gate).
    - Promote `supportedByResume` skills (evidenced in experience/projects/certs) alongside `existing` and `confirmedSkills`, ordered by JD relevance.
    - Frame `tailoredSummary` with target role headline, top matched JD competencies, and work-type/location alignment.
  - Expand `CATEGORY_RULES` across all major career families (Operations/Supply Chain, Engineering, Marketing/Sales/Product, Legal/Compliance/Education) and use `'Domain & Core Competencies'` as the universal fallback.
  - Update `prompts/tailor-resume.txt` to enforce per-job bullet reordering, JD-prioritized skill categorization, and work-type/country adaptation.
  - In `tailor-fact-verifier.js`, include `masterProfile.skills_categorized` and evidenced `supportedByResume` skills in `masterSkillsSet` so legitimately promoted skills are preserved.

### **Plan 95.3: Two-Pass Drafter → Reviewer → Apply-Edits → Fact-Gate → Render Pipeline**
- **Files:** `src/routes/jobs.js`, `scripts/engine/tailor-reviewer.js`
- **Changes:**
  - Reorder `POST /api/jobs/apply` in `src/routes/jobs.js` to match `tools/ai-job-search/apply.md`:
    1. Draft (`draftTailoredApplication`)
    2. Run `reviewTailoredApplication()` **before** rendering
    3. Apply grounded Part A `structuredEdits` (`applyReviewerStructuredEdits()`) to summary, experience bullets, and cover letter
    4. Run `verifyFactualGrounding()` **after** reviewer edits (hard anti-fabrication gate)
    5. Compute `computeKeywordCoverage()` and `generateTailoringDiff()` on the final verified payload
    6. Render `.docx`, `.pdf`, cover letter, and `resume.json` from that exact final payload
  - Upgrade `runLocalReviewerAudit()` in `tailor-reviewer.js` to emit actionable `structuredEdits` (passive opener / cliché fixes and bullet-level JD alignment) and `Part B` recommendations (`missedKeywords`, `gapBridgingTips`, `clarityNotes`) even in offline/deterministic mode.

### **Plan 95.4: Global Multi-Country Paper Format (`A4` vs `LETTER`) & Work-Type Adaptation**
- **Files:** `scripts/engine/render-resume-pdf.js`, `scripts/engine/render-resume-docx.js`, `src/routes/jobs.js`
- **Changes:**
  - Add universal `resolvePageFormat(job, profile)` helper (`LETTER` for US/CA/MX/PH/etc., `A4` for rest of world, overridable by `profile.page_format`).
  - Pass `pageFormat` to `renderResumePdf` (`size: 'A4' | 'LETTER'`) and `renderResumeDocx` (`sections[0].properties.page.size` width/height in twips for A4 vs Letter).

### **Plan 95.5: Empirical Verification Suite (Multi-Country, Multi-Domain)**
- **Files:** `tests/test-phase95-tailoring-sync-and-careerops.test.js`
- **Verification:**
  - Verify two distinct JDs produce distinct tailored resumes (different bullet order, promoted skills, summary).
  - Verify reviewer `structuredEdits` are applied before rendering and appear inside the generated `.docx` XML text.
  - Verify `keyword-coverage.js` and `tailor-diff.js` read `categorizedSkills[].skills` accurately.
  - Verify `A4` vs `LETTER` selection across global personas (UK Nurse, German Mechanical Engineer, Canadian CPA, US Software Engineer, Singapore Operations Manager).
  - Run `npm test` / relevant Phase 84–95 test suites to confirm 100% pass rate with zero regressions.

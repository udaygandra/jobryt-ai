# Phase 88: Advanced Tailoring Transparency, Deterministic Keyword Coverage Telemetry, Before/After Diff Generator & Adversarial Reviewer Pass

## 1. Executive Summary & Architectural Overview

### Purpose & Problem Statement
In Phase 86, JobRyt AI established the Next-Gen ATS Resume and Cover Letter Tailoring Engine (`tailor-drafter.js`, `tailor-gap-classifier.js`, `title-guard.js`, `voice-dna.js`, `tailor-fact-verifier.js`, and ATS Word/PDF renderers). In Phase 87, JobRyt AI backed the engine with an enterprise-grade Google Gemini Multi-Key Pool and sanitized 10-model waterfall (`gemini-3.8-flash` prioritized).

However, currently the tailoring process functions as a "black box" to the user: when the user clicks **"Tailor & Apply"**, the system generates the tailored DOCX/PDF and Cover Letter, but the user cannot inspect:
1. **Keyword Coverage Telemetry**: What exact percentage of the target JD's required and preferred skills/tools were matched in the resume, what was supported by past experience, and what constitutes a genuine gap?
2. **Visual Before/After Tailoring Diff**: Exactly which bullets were reordered for 6-second recruiter clarity, which phrasing was reformulated with JD vocabulary, and how the professional summary was reshaped?
3. **Adversarial Reviewer Audit**: How a stringent hiring manager evaluates the candidate's tailored resume and cover letter against the Interview Backtrack Test ("Could the candidate comfortably defend this in an interview?").

In reference tools (`tools/career-ops` and `tools/ai-job-search`), transparency is a premier feature (`keyword-match.mjs`, `changes.md`, and `application-reviewer.md`). Phase 88 brings this transparency into JobRyt AI.

### Architectural Invariants & Design Principles
1. **Strict Zero-Fabrication Parity**: All telemetry and diff generation must preserve the master profile as the single source of truth. Metrics, historical job titles, and dates are immutable.
2. **Deterministic Pre/Post Verification**: Keyword matching and diff tracking are deterministic algorithms without stochastic drift. The adversarial reviewer pass uses structured JSON output to audit and refine bullets.
3. **Multi-Domain & Global Generality**: Must work universally across Healthcare, Finance, Cloud Engineering, Civil Engineering, Operations, and Legal across 20+ countries without bespoke hardcoding.
4. **Modal UI Deep Integration**: The Tailored Application Package modal in the frontend SPA must render interactive telemetry (keyword coverage ring/bar, before/after diff toggles, and reviewer audit card) without page reload.

---

## 2. Plans Breakdown

### Plan 88.1: Deterministic Keyword Coverage Telemetry Engine
- **Target File**: `scripts/engine/keyword-coverage.js`
- **Objective**: Build a deterministic keyword match engine reverse-engineered from `tools/career-ops/scripts/keyword-match.mjs`.
- **Key Capabilities**:
  - Extract all significant domain, technical, and operational keywords from target JD.
  - Cross-reference against tailored resume text and Master Profile.
  - Bucket keywords into:
    - `matched`: explicitly integrated in tailored resume bullets, summary, or skills grid.
    - `supported`: evidenced in candidate's historical experience or profile, available if probed.
    - `missing_gap`: genuine requirement gaps not found in candidate background.
  - Compute metrics:
    - `overallMatchPct`: weighted keyword coverage percentage (0-100%).
    - `coreSkillsPct`: coverage percentage for high-priority mandatory requirements.
    - `keywordBreakdown`: itemized lists with frequency and location tags (`[Skills]`, `[Experience]`, `[Summary]`).

### Plan 88.2: Structured Before/After Tailoring Diff Generator
- **Target File**: `scripts/engine/tailor-diff.js`
- **Objective**: Build an automated diff engine reverse-engineered from `tools/career-ops/changes.md` and `tools/ai-job-search/changes.md`.
- **Key Capabilities**:
  - Compare Master Profile ground truth directly against the drafted/tailored resume payload.
  - Professional Summary Diff:
    - `originalSummary` vs `tailoredSummary` with computed change delta and strategic alignment rationale.
  - Experience Bullets Diff:
    - Itemize role by role (`company`, `title`, `dates`).
    - Detect bullet reordering: flags bullets promoted to top positions for "6-second recruiter clarity".
    - Detect keyword reformulation: tracks exact phrase substitutions (e.g. "deployment scripts with GitHub Actions" -> "automated CI/CD deployment pipelines using GitHub Actions").
    - Detect metric preservation: confirms all numbers/metrics remained 100% grounded in original experience.
  - Core Skills Re-alignment:
    - Lists top skills promoted to the skills grid matching target JD requirements.
  - Summary Statistics:
    - `bulletsModifiedCount`, `bulletsReorderedCount`, `metricsPreservedCount`, `vocabularyEnrichmentsCount`.

### Plan 88.3: Two-Pass Adversarial Reviewer Pass
- **Target File**: `scripts/engine/tailor-reviewer.js`
- **Objective**: Build an adversarial critique agent reverse-engineered from `tools/ai-job-search/.claude/agents/application-reviewer.md`.
- **Key Capabilities**:
  - Runs as an independent evaluation pass over drafted resume and cover letter using the Gemini Multi-Key waterfall (`gemini-3.8-flash`).
  - Evaluates 4 dimensions:
    1. **Factual Grounding**: Verifies every claim, date, metric, and tool against Master Profile. Flags any unevidenced stretch.
    2. **Interview Backtrack Test**: Audits whether candidate can comfortably defend every bullet in a live interview without saying "what I actually meant was...".
    3. **Voice DNA & Cliché Audit**: Checks for lingering buzzwords ("spearheaded", "passionate", "results-driven") or unnatural prose.
    4. **Recruiter 6-Second Impact**: Checks whether top bullets immediately answer the JD's primary pain points.
  - Emits structured JSON audit:
    - `readinessScore` (0-100)
    - `strengths`: list of standout alignments
    - `recommendations`: targeted refinements
    - `interviewBacktrackCheck`: PASS / WARN with bullet citations
    - `polishedBullets`: automatic subtle polishing where necessary while strictly adhering to factual ground truth.

### Plan 88.4: Modal UI Integration — Tailoring Insights & Live Diff Tab
- **Target Files**: `public/index.html`, `public/js/opportunities.js`, `src/routes/jobs.js`
- **Objective**: Surface full tailoring transparency to the candidate in the frontend SPA.
- **Key Capabilities**:
  - Update `src/routes/jobs.js` (`POST /api/jobs/apply` and `POST /api/jobs/tailor-preview`):
    - Return `keywordCoverage`, `tailoringDiff`, and `reviewerAudit` in response payload alongside documents.
  - Update `public/index.html`:
    - In Tailored Application Package modal, add a dedicated **"Tailoring Insights & Diff"** tab.
    - Component 1: **Keyword Coverage Meter**:
      - Circular or radial progress bar showing match percentage (e.g. `88% ATS Match`).
      - Interactive tags showing Matched Keywords (green), Evidenced (blue), and Honest Gaps (gray/amber).
    - Component 2: **Interactive Before/After Diff Viewer**:
      - Side-by-side or unified diff comparing original Master Profile experience vs tailored bullets with highlighted enhancements.
      - "Why this changed" annotations for reordered or reformulated bullets.
    - Component 3: **Hiring Manager Reviewer Scorecard**:
      - Hiring Manager Readiness rating, Interview Backtrack verification badge, and Voice DNA compliance check.

### Plan 88.5: Comprehensive Empirical Test Suite & Verification
- **Target Files**: `tests/test-phase88-tailoring-transparency.test.js`, `package.json`
- **Objective**: Verify all transparency systems across multi-domain personas with 100% test pass rate.
- **Key Capabilities**:
  - Suite 1: Keyword coverage calculation accuracy against realistic JDs (software, nursing, finance, logistics).
  - Suite 2: Diff generator fidelity — accurate detection of bullet reordering, keyword reformulation, and metric preservation.
  - Suite 3: Adversarial Reviewer evaluation contract — structured JSON compliance, grounding audit, and Backtrack test.
  - Suite 4: End-to-end integration via `/api/jobs/apply` verifying telemetry and diff payloads are returned and stored.
  - Suite 5: Cross-market verification across global personas (US, Canada, UK, Germany, India).
  - Add to `package.json` test script and run full regression suite.

---

## 3. Dependency & Execution Sequencing
- **88.1 (Keyword Coverage)** and **88.2 (Tailor Diff)**: Independent algorithmic modules with 0 network latency.
- **88.3 (Adversarial Reviewer)**: Integrates with `llm-provider.js` using the Phase 87 multi-key pool.
- **88.4 (Modal UI & Route Integration)**: Connects 88.1, 88.2, and 88.3 into the HTTP API and frontend SPA.
- **88.5 (Verification Suite)**: Validates all components and ensures zero regressions across the codebase.

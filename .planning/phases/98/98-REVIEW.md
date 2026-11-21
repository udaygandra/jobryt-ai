# Code Review: Resume Tailoring Engine & Latency Bottleneck Analysis

## 1. Executive Summary

A deep code review of the tailoring pipeline (`src/routes/jobs.js`, `scripts/engine/tailor-drafter.js`, `scripts/engine/tailor-reviewer.js`, `scripts/engine/llm-provider.js`, `scripts/engine/gemini-models.js`, `scripts/engine/llm-state-manager.js`) against `tools/career-ops`, `tools/ai-job-search`, and `HireRaft.io` identified **5 critical latency & quality bottlenecks** that caused tailoring a single job to take **45–90+ seconds**.

---

## 2. Severity-Classified Findings

### 🔴 CRITICAL-1: 3 Sequential LLM Calls + Blocking JD Re-Scrape Per Click (`src/routes/jobs.js`, `scripts/engine/tailor-drafter.js`)
- **Evidence:**
  1. `src/routes/jobs.js:87`: Calls `await enrichJobRecord(job)` on every apply click, making an external HTTP scrape even when `job.description` already has > 400 characters.
  2. `scripts/engine/tailor-drafter.js:492`: LLM Call #1 for Resume JSON.
  3. `scripts/engine/tailor-drafter.js:552`: LLM Call #2 (sequential!) for Cover Letter plain text.
  4. `src/routes/jobs.js:132`: LLM Call #3 (sequential!) in `reviewTailoredApplication()`.
- **Comparison with `career-ops` / `HireRaft.io`:**
  - `career-ops/modes/pdf.md` (Lines 4, 74–80) explicitly states: **`--hm-audit` is off by default** because a separate LLM reviewer dispatch doubles latency and cost; all standard pre-render checks (`jd-skill-gap.mjs`, `cv-title-check.mjs`, `verify-cv-structure.mjs`, `verify-cv-facts.mjs`, `keyword-match.mjs`) are **100% deterministic zero-LLM (< 10ms)**.
  - `HireRaft.io` synthesizes the tailored resume and cover letter in a **single unified pass**, returning results in seconds.

### 🔴 CRITICAL-2: Slow/Overloaded `gemma-4-*` Models Placed Above Fast `gemini-*-flash-lite` Models (`scripts/engine/gemini-models.js`, `data/tracking/llm_state.json`)
- **Evidence:** In `data/tracking/llm_state.json`, once the 20-RPD daily cap on `gemini-3.8-flash` and `gemini-3-flash-preview` was reached, the waterfall landed on `gemma-4-31b-it` and `gemma-4-26b-a4b-it` (tiers 6 & 7) **before** `gemini-3.5-flash-lite` (tier 8, which has 1,500 RPD and >1,460 free calls remaining!).
- `gemma-4-31b-it` repeatedly timed out at 15,000ms (`The operation was aborted due to timeout`) or returned `HTTP 503 Service Unavailable`, adding **30–60 seconds of dead wait** before cascading to `gemini-3.5-flash-lite`.
- Additionally, `gemini-2.5-flash` and `gemini-2.5-pro` were stuck with `blacklisted: true` in `llm_state.json`.

### 🟠 WARNING-1: Conflicting `responseMimeType: 'application/json'` on Plain-Text Cover Letter Call (`scripts/engine/llm-provider.js:144`)
- **Evidence:** `llm-provider.js:144` hardcodes `responseMimeType: 'application/json'` for every Gemini request, while `prompts/tailor-cover-letter.txt` instructs: `"Output ONLY the plain text of the cover letter... Do not include markdown formatting"`. Merging cover letter generation into the single unified JSON schema (`{ targetRole, tailoredSummary, tailoredExperience, coverLetter }`) eliminates both the extra network round-trip and the MIME-type conflict.

### 🟠 WARNING-2: Sequential Document Rendering (`src/routes/jobs.js:190-230`)
- **Evidence:** `renderResumeDocx`, `renderResumePdf`, `renderCoverLetterDocx`, and `renderCoverLetterPdf` are awaited sequentially instead of concurrently via `Promise.all()`.

### 🟡 INFO-1: Accumulated Legacy Test & Code Bloat (`tests/`)
- **Evidence:** `tests/` accumulated 81 test files across historical point-fix phases (`test-phase19.js` through `test-phase98...`), many testing superseded UI or parser iterations.

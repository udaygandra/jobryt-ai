# Phase 86: Next-Gen Universal ATS Resume & Cover Letter Tailoring Engine
*(Reverse-Engineered from `ai-job-search` and `career-ops`)*

## 1. Executive Summary & Architectural Invariant

Phase 86 builds a modern, top-tier, zero-fabrication resume tailoring and cover letter generation engine from the ground up, incorporating the battle-tested engineering patterns from `tools/ai-job-search` and `tools/career-ops`.

### Core Architectural Invariants:
1. **Zero Fabrication (The Absolute Invariant)**:
   - The Candidate Master Profile is the immutable ground truth.
   - **Zero invented metrics, tools, dates, employers, or past titles.**
   - All tailored bullets must pass the **Interview Backtrack Test**: *"Could the candidate comfortably defend this bullet in an interview without backtracking or saying 'what I actually meant was...'?"*
   - Real historical employment titles (`role`, `company`, `dates`) are cryptographically locked against title drift.
2. **Three-Bucket Competency Classification**:
   - `existing`: Directly declared in candidate's skills list; safe to lead with.
   - `supportedByResume`: Not in top skills list, but clearly evidenced in past work experience bullets or certifications.
   - `gap`: Missing from candidate profile completely. **Must NEVER be hallucinated or injected into the resume.** Addressed honestly in the cover letter ("natural extension of X") or flagged to the user.
3. **Anti-AI-Slop Voice DNA (Tier 1 vs Tier 2)**:
   - **Tier 1 (Hard Rule)**: Banned words/clichés across all documents ("passionate about", "results-oriented", "proven track record", "leveraged", "spearheaded", "facilitated", "cutting-edge", "synergies", "in today's fast-paced world", "demonstrated ability to").
   - **Tier 2 (Conversational Voice)**: Used in cover letters (first-person active "I", task-solving forward framing). Never conversational slop in resume bullets.
   - **Business-Value Formula**: `Action + scope/system + tool + outcome + proof`.
4. **ATS Machine-Readable Formatting**:
   - Single-column standard layouts (no tables, no multi-column sidebars, no graphics).
   - Standard headers: `Professional Summary`, `Work Experience`, `Education`, `Skills`, `Certifications`, `Projects`.
   - **Unicode & Font Extraction Guard**: Static sans fonts (`Helvetica`, `Arial`), `font-variant-ligatures: none; font-feature-settings: "liga" 0;` (disabling `fi/fl/ffi` unicode ligature substitution that breaks ATS text layer searches).
   - High-fidelity dual exports: Microsoft Word (`.docx`) and selectable text-layer Adobe PDF (`.pdf`).
5. **Universal Multi-Market & Multi-Industry Scope**:
   - Zero hardcoded cities, countries, or job titles. Dynamically handles all 20+ countries and all professions (Healthcare, Finance, Engineering, Software, Supply Chain, Skilled Trades, Marketing, etc.).

---

## 2. Reverse-Engineering Insights from Reference Repos

| Feature | `tools/ai-job-search` Pattern | `tools/career-ops` Pattern | JobRyt AI Phase 86 Implementation |
|---|---|---|---|
| **Anti-Fabrication Gate** | Reviewer agent audits draft bullets against candidate profile | `verify-cv-facts.mjs` checks all metrics, numbers, and tools against `cv.md` | `scripts/engine/tailor-fact-verifier.js` extracts and gates all numbers, metrics, and tools against Master Profile |
| **Title Drift Guard** | Locked role mapping | `cv-title-check.mjs` checks `{company, dates}` pairings to prevent title inflation | Zero-drift title lock matching Master Profile `{company, start_date, end_date}` |
| **Skill Gap Strategy** | Stated requirements matched or honestly gapped | `jd-skill-gap.mjs` 3 buckets (`existing`, `supportedByResume`, `gap`) | `scripts/engine/tailor-gap-classifier.js` deterministic 3-bucket classification |
| **Prose Guardrails** | `03-writing-style.md` interview backtrack test | `modes/_writing.md` Voice DNA Tier 1 anti-AI-slop | `banned-words.js` + prompt engineering enforcing business-value bullets |
| **Cover Letter Framing** | `06-cover-letter-templates.md` task-solving forward-looking framing | `generate-cover-letter.mjs` + `cover-letter-template.html` | Forward-looking task-solving letter (3-4 paragraphs) in posting language |
| **ATS PDF Engine** | `cover.cls` + XeLaTeX with standard fonts | `generate-pdf.mjs` with ligature suppression & single-column HTML | `render-resume-pdf.js` with zero-ligature styling & selectable text layer |
| **Word DOCX Engine** | - | - | `render-resume-docx.js` using `docx` with clean single-column OpenXML |

---

## 3. Plan Breakdown

### Plan 86.1: Deterministic Gap Classifier, Title Drift Lock & Voice DNA Dictionary
**Goal**: Build the pre-generation analysis layer that classifies JD requirements into the 3 canonical buckets, guards against title drift, and establishes the Voice DNA anti-slop rules.

**Files to Create/Modify**:
- `scripts/engine/tailor-gap-classifier.js`:
  - Compares JD requirements against Master Profile skills (`existing`), experience/certifications text (`supportedByResume`), or unevidenced (`gap`).
  - Utilizes subsumption and token normalization from Phase 84.
- `scripts/engine/voice-dna.js`:
  - Contains Tier 1 Banned Cliché words and replacements.
  - Contains Business-Value bullet validation rules.
- `scripts/engine/title-guard.js`:
  - Locks candidate's past work experience titles to canonical Master Profile values, allowing only target headline tailoring.

**Verification Command**:
```bash
node -e "const { classifyGaps } = require('./scripts/engine/tailor-gap-classifier'); const { checkVoiceDna } = require('./scripts/engine/voice-dna'); console.log('Plan 86.1 components load cleanly');"
```

---

### Plan 86.2: Core Tailoring Drafter & Reverse-Engineered System Prompts
**Goal**: Implement the LLM drafter and production-grade system prompts for resume tailoring and cover letter generation.

**Files to Create/Modify**:
- `prompts/tailor-resume.txt`:
  - System prompt enforcing the Interview Backtrack Test, business-value bullet formula, 6-second clarity, and strict zero-fabrication rules.
- `prompts/tailor-cover-letter.txt`:
  - System prompt enforcing forward-looking task-solving framing, matching posting language, company research alignment, and honest skill gap bridging.
- `scripts/engine/tailor-drafter.js`:
  - Orchestrates the drafting process via `scripts/core/llm-provider.js` (with waterfall model fallback and offline deterministic fallback).
  - Generates:
    1. Target Role Title & Executive Alignment Summary (tailored to JD).
    2. Curated & Reformulated Experience Bullets (prioritizing matching achievements).
    3. Re-ranked Skill Categorization (prioritizing existing & supported skills, excluding gaps).
    4. Forward-Looking Cover Letter (3-4 paragraphs connecting past proof to employer's upcoming tasks).

**Verification Command**:
```bash
node -e "const { draftTailoredApplication } = require('./scripts/engine/tailor-drafter'); console.assert(typeof draftTailoredApplication === 'function'); console.log('Plan 86.2 verified');"
```

---

### Plan 86.3: Factual Grounding & Anti-Fabrication Verification Gate
**Goal**: Build the automated verification gate that mechanically inspects all drafted content before document rendering.

**Files to Create/Modify**:
- `scripts/engine/tailor-fact-verifier.js`:
  - Extracts all numeric values, percentages, metrics, dollar amounts, tools, technologies, and dates from drafted bullets and cover letter.
  - Verifies each extracted fact against the Master Profile.
  - If a metric or ungrounded claim is detected, strips or repairs it back to verified candidate reality.
  - Verifies that past company names and historical role dates match Master Profile exactly.

**Verification Command**:
```bash
node -e "const { verifyFactualGrounding } = require('./scripts/engine/tailor-fact-verifier'); console.assert(typeof verifyFactualGrounding === 'function'); console.log('Plan 86.3 verified');"
```

---

### Plan 86.4: ATS-Grade Dual Document Generators (DOCX & PDF) & Cover Letter Renderer
**Goal**: Build clean, machine-readable document renderers for both Word (.docx) and PDF (.pdf).

**Files to Create/Modify**:
- `scripts/engine/render-resume-docx.js`:
  - OpenXML single-column document generator using `docx`.
  - Professional typography, clear section dividers, clean bullet formatting, and ATS-standard headers.
- `scripts/engine/render-resume-pdf.js`:
  - Generates selectable, clean text-layer PDF resumes and cover letters.
  - Injects `font-variant-ligatures: none; font-feature-settings: "liga" 0;` to prevent ATS ligature corruption.
  - Enforces static sans fonts (`Helvetica`, `Arial`) with zero spurious space fragmentation.
- `scripts/engine/render-cover-letter.js`:
  - Renders matched, clean 1-page cover letters in both Word and PDF.

**Verification Command**:
```bash
node -e "const { renderResumeDocx } = require('./scripts/engine/render-resume-docx'); const { renderResumePdf } = require('./scripts/engine/render-resume-pdf'); console.log('Plan 86.4 verified');"
```

---

### Plan 86.5: Route Integration, UI Modal Experience & 10-Persona Verification Suite
**Goal**: Wire the new tailoring pipeline into the application routes and UI modal, and empirically validate zero-fabrication across 10 global personas and 20+ countries.

**Files to Create/Modify**:
- `src/routes/jobs.js`:
  - Connect `POST /api/jobs/apply` and `POST /api/jobs/:id/tailor` to execute the full pipeline:
    1. Gap Classification
    2. Drafting (LLM / deterministic fallback)
    3. Fact Verification
    4. Document Rendering (Word + PDF)
    5. Artifact Persistence in `data/tailored/<cleanId>/`
- `src/routes/export.js`:
  - Restore clean download endpoints:
    - `GET /api/resume/download/:filename`
    - `GET /api/resume/cover-letter/:id`
    - `GET /api/resume/json/:id`
- `public/js/opportunities.js` & `public/js/applied.js`:
  - Connect application modal with live 4-tab preview:
    - Tab 1: Alignment Overview & Score
    - Tab 2: Tailored Resume Preview (with Word & PDF 1-click downloads)
    - Tab 3: Forward-Looking Cover Letter (with 1-click Copy & Download)
    - Tab 4: ATS Keyword Breakdown & Honest Gap Status
- `tests/test-phase86-next-gen-tailoring.test.js`:
  - Comprehensive empirical verification suite covering:
    1. 3-bucket gap classification precision (0 false gaps, 0 hallucinated skills).
    2. Factual grounding verification (injected fake metrics/tools are caught and rejected).
    3. Title-drift lock (historical titles preserved verbatim).
    4. Anti-AI-slop Voice DNA validation.
    5. Document generation validity (valid binary DOCX and selectable PDF with zero ligatures).
    6. 10-persona cross-domain test matrix (Healthcare, Finance, Engineering, Software, Supply Chain across US, CA, UK, DE, SG, IN).

**Verification Command**:
```bash
node --test tests/test-phase86-next-gen-tailoring.test.js && npm test
```

---

## 4. Phase Verification Criteria
1. `node --test tests/test-phase86-next-gen-tailoring.test.js` passes 100%.
2. `npm test` passes 100% with zero regressions on core scraping, profile parsing, or scoring.
3. Generated Word (.docx) and PDF (.pdf) documents are verified for valid binary format, ATS-friendly single-column layout, and exact text extraction.
4. Docker container rebuilds and starts healthy.

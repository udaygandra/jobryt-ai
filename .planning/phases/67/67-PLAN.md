# Phase 67 Plan: Multi-Format Resume Parser & Word (.docx) Ingestion Engine

## Objective
Enable full, high-precision Word document (`.docx`) resume parsing and profile ingestion across Jobryt AI. Support raw text extraction with paragraph/table fidelity, strict resume document validation, local offline parsing, LLM waterfall integration, and UI feedback with zero regressions on existing PDF parsing.

---

## Waves & Execution Steps

### Wave 1: Unified Document Text Extractor (`extractTextFromFile`)
- **Plan 67.1**:
  - Update `scripts/engine/local-resume-extractor.js` to support `.docx` in `extractTextFromFile`.
  - Use `mammoth.extractRawText` as primary extractor with automated fallback to resilient OpenXML central directory/local header decompaction via `zlib.inflateRawSync`.
  - Export `extractDocxText` and `extractTextFromFile` for cross-engine use.
  - Ensure extracted text preserves section boundaries, job title/company lines, dates, and bullet points.

### Wave 2: Resume Ingestion Route & Parser Integration
- **Plan 67.2**:
  - In `src/routes/profile.js` (`POST /api/profile/upload-resume`):
    - Preserve file extension when generating temporary filenames (e.g. `.docx`).
    - Use `extractTextFromFile` to obtain clean `rawText` before running `validateResumeDocument`.
    - Pass valid `.docx` files to `parseResume` or fallback to `extractResumeLocallyFromText`.
  - In `scripts/engine/resume-to-profile.js`:
    - Ensure `parseResume` uses the unified `.docx` extractor when `ext === '.docx'`.
    - Export `extractDocxText`.

### Wave 3: Local Extractor Enhancement for Word Documents
- **Plan 67.3**:
  - In `scripts/engine/local-resume-extractor.js`:
    - Optimize `extractResumeLocallyFromText` to handle Word-specific formatting patterns (e.g., bullet glyphs `•`, `·`, `-`, tab-delimited columns, table headers).
    - Enhance detection of Core Competencies, Key Focus lines, and inline contact info extracted from Word headers.

### Wave 4: UI & Client-Side Ingestion Polish
- **Plan 67.4**:
  - In `public/index.html` and `public/js/profile.js`:
    - Ensure file upload handles `.docx` and `.doc` files seamlessly.
    - Provide clear validation messages if a corrupt or non-resume `.docx` is uploaded.
    - Ensure drag-and-drop and file selection trigger the progress spinner and display parse status.

### Wave 5: Comprehensive Automated Testing & Regressions
- **Plan 67.5**:
  - Create `tests/test-phase67-docx-resume-parsing.test.js`:
    - Generate real binary `.docx` resume fixtures using the existing `docx` library.
    - Verify raw text extraction from `.docx` preserves name, titles, dates, bullets, skills, education.
    - Verify `POST /api/profile/upload-resume` with `.docx` parses master profile with 100% field fidelity.
    - Verify strict rejection of non-resume `.docx` files (Cover Letter, Job Posting, Invoice) with HTTP 422.
    - Verify downstream features (tailoring, PDF/DOCX generation) work on profiles imported from `.docx`.
  - Run regression suites (`npm test` and Phase 60–66 suites).

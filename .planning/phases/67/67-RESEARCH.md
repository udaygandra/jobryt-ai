# Phase 67 Research: Multi-Format Resume Parser & Word (.docx) Ingestion Engine

## Executive Summary
Currently, Jobryt AI's resume ingestion pipeline primarily handles `.pdf` and plain text `.txt`/`.json`. When a user uploads a Word (`.docx`) resume via `POST /api/profile/upload-resume`, the file is saved as raw binary base64 on disk, but `extractTextFromFile` in [`scripts/engine/local-resume-extractor.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/local-resume-extractor.js) only checks `ext === '.pdf'`, falling back to reading the binary zip file as a UTF-8 string. This produces corrupted raw bytes, causing [`scripts/engine/resume-validator.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/resume-validator.js) to reject the file with HTTP 422 (`"Format or resume is not correct please fill the below master profile from UI"`).

Phase 67 upgrades the ingestion pipeline with first-class, industrial-grade Word (`.docx`) parsing across the entire system: raw text extraction via `mammoth` with resilient OpenXML fallback, local zero-loss profile extraction, LLM waterfall support, route validation, and comprehensive automated testing.

---

## Technical Audit: Current Pipeline vs Requirements

### 1. File Upload Route ([`src/routes/profile.js`](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/profile.js))
- **Current Behavior**:
  - Sets `tempName = filename ? ... : upload-${Date.now()}.pdf`.
  - Writes `Buffer.from(fileBase64, 'base64')` to `tempPath`.
  - Calls `extractTextFromFile(tempPath)` to get `rawText`.
  - Calls `validateResumeDocument(null, rawText, filename)`.
  - Calls `parseResume(tempPath, { dryRun: true })` or falls back to `extractResumeLocallyFromText(rawText)`.
- **Defects**:
  - When `.docx` is uploaded, `extractTextFromFile` fails to extract document text.
  - `validateResumeDocument` inspects binary zip junk, triggering `missing_sections` and rejecting valid candidate Word resumes.

### 2. Local File Text Extractor ([`scripts/engine/local-resume-extractor.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/local-resume-extractor.js))
- **Current Behavior**:
  ```javascript
  async function extractTextFromFile(filePath) {
    if (!fs.existsSync(filePath)) return '';
    const ext = filePath.slice(filePath.lastIndexOf('.')).toLowerCase();
    if (ext === '.pdf') { /* pdf-parse */ }
    try { return fs.readFileSync(filePath, 'utf8'); } catch (e) { return ''; }
  }
  ```
- **Defects**:
  - Missing branch for `ext === '.docx'`.
  - Lacks structured paragraph and bullet extraction from Word OpenXML.

### 3. Waterfall LLM Parser ([`scripts/engine/resume-to-profile.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/resume-to-profile.js))
- **Current Behavior**:
  - Lines 1017–1031 attempt `const extractedText = extractDocxText(fileBuf)`.
  - Line 494 defines `extractDocxText(buf)` using raw binary buffer search for the central directory EOCD signature `0x06054b50`.
  - `extractDocxText` is unexported, lacks support for streaming data descriptors (common in modern Word files), and can drop headers, footers, or bullet markers.

### 4. Local Resume Extractor Fallback ([`local-resume-extractor.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/local-resume-extractor.js))
- **Current Behavior**:
  - `extractResumeLocallyFromText(rawText)` relies on clean line-by-line section headers (`EXPERIENCE`, `SKILLS`, `EDUCATION`), date tokens, and bullet points.
  - Word documents frequently structure competencies and experiences using tables or bullet runs. The extractor needs clean newline boundaries so `extractResumeLocallyFromText` identifies sections without bleeding.

---

## Architectural Plan & Solution Strategy

### A. First-Class DOCX Extraction Pipeline
1. Install and integrate `mammoth` (100% pure JavaScript, zero native dependencies, converts DOCX runs, tables, and lists into clean plain text).
2. Retain a hardened secondary fallback parser (`extractOpenXmlDocxText`) that reads `word/document.xml`, `word/header*.xml`, and `word/footer*.xml` directly using `zlib.inflateRawSync` if `mammoth` is unavailable or encounters a corrupt block.
3. Export `extractDocxTextFromFile` and `extractDocxTextFromBuffer` from a dedicated module or [`scripts/engine/local-resume-extractor.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/local-resume-extractor.js).

### B. Route & Ingestion Normalization
1. In `src/routes/profile.js`:
   - Detect file extension accurately (`.docx`, `.doc`, `.pdf`, `.txt`, `.md`).
   - Extract raw text using the unified extractor before passing to `validateResumeDocument`.
   - Support both Base64 uploads from the frontend and raw file paths.
2. In `scripts/engine/resume-to-profile.js`:
   - Route `.docx` through the unified docx extractor so Gemini/LLM receives clean text with preserved headings and bullets.

### C. Downstream Feature Compatibility
1. Ensure candidate profile committed from Word resume contains all standard fields:
   - `name`, `target_titles` (4–10 market-validated titles), `contact` (`email`, `phone`, `location`, `linkedin`), `summary`, `years_of_experience`, `skills`, `skills_categorized`, `experience` (roles, companies, dates, bullets), `education`, `certifications`.
2. Ensure downstream tailoring engine (`tailorJobApplication`), PDF generator, and DOCX generator work seamlessly with profiles parsed from Word documents.

### D. Automated Test Coverage
1. Generate binary `.docx` test fixtures matching real candidate profiles (e.g., Software Engineer, Data Analyst, Healthcare Specialist).
2. Test both LLM waterfall parsing and local resilient offline parsing.
3. Test strict rejection of non-resume `.docx` files (Cover Letter `.docx`, Job Posting `.docx`, Invoice `.docx`).
4. Full regression testing (`npm test` and Phase 60–66 suites).

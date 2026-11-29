# Phase 120 Summary: Layout-Agnostic DOCX & PDF Contact/Name Extraction (Header, Center, Footer, TextBox, Table, Two-Column)

**Phase:** 120
**Status:** ✅ Complete
**Plan:** [120-PLAN.md](.planning/phases/120/120-PLAN.md)

## What Was Delivered

### 1. Complete DOCX Header, Footer & Floating TextBox Extraction (Plan 120.1)
- **[scripts/engine/local-resume-extractor.js](scripts/engine/local-resume-extractor.js)**:
  - Refactored `extractOpenXmlDocxText` into `extractOpenXmlDocxParts(buf)` returning `{ headerText, bodyText, footerText, fullText }` from `word/header*.xml`, `word/document.xml`, and `word/footer*.xml` (with Local File Header fallback).
  - Updated `extractDocxText(input)` so when `mammoth.extractRawText()` succeeds on body text, it **merges** non-duplicate `headerText` (prepended), `footerText` (appended), and floating `<w:txbxContent>` textbox contact lines (when `mammoth` misses `@`), ensuring **both** the LLM parser (`parseResume`) and local extractor receive the full contact/name block.

### 2. Position-Agnostic Name, City/Location & International Phone Detection (Plan 120.2)
- **[scripts/engine/local-resume-extractor.js](scripts/engine/local-resume-extractor.js)**:
  - Added international phone matching (`+1`, `+44`, `+49`, `+61`, `+91`, etc.).
  - Added `contactAnchorIndices` (email/phone/LinkedIn lines anywhere in header, center, footer, or sidebar) and `isLikelyPersonName()` fallback scanning `-4..-1` lines above contact anchors when top-of-file lacks a name or starts with sidebar headings.
  - Expanded location scanning across top lines (`0..15`), footer lines (`-8..end`), and `±4` lines around contact anchors, supporting delimited and standalone `City, ST` / `City, Country` patterns.

### 3. Verification
- **[tests/test-phase120-contact-and-internet-resumes.test.js](tests/test-phase120-contact-and-internet-resumes.test.js)**: **19/19 passed**:
  - 4 binary DOCX layouts: Header (`word/header1.xml`), Footer (`word/footer1.xml`), Floating TextBox (`w:txbxContent`), Two-Column Table (`<w:tbl>`).
  - 4 binary PDF layouts: Top Header, Footer Contact, Center-Placed Contact, Two-Column Sidebar.
  - All 11 downloaded formatted internet resumes in `tests/fixtures/internet-resumes/`.
- **Regression Gate Passed**:
  - `test-phase118-resume-loader.test.js` (18/18)
  - `test-phase119-e2e-custom-sections-and-ui.test.js` (4/4 E2E pillars)
  - `test-unified-resume-parser.test.js` (6/6)
  - `test-pdf-resume-parsing.js` (10/10 scenarios)

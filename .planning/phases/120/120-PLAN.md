# Phase 120 Plan: Layout-Agnostic DOCX & PDF Contact/Name Extraction (Header, Center, Footer, TextBox, Table, Two-Column)

**Phase:** 120
**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization

> **Goal:** Make resume ingestion work reliably regardless of how a Word (`.docx`) or PDF (`.pdf`) resume is designed — whether Name, City, Email, Phone, and Links are placed in the **Header**, **Center/Body**, **Footer**, **Word TextBox (`w:txbxContent`)**, **Table Cell**, or **Two-Column Sidebar** — for both the LLM parser and local resilient extractor, and verify with multiple real binary DOCX/PDF layout fixtures plus all 10+ downloaded internet resumes.

---

## Plan 120.1: Complete DOCX Extraction (Header, Footer, TextBox, Table & Body)
**Goal:** Ensure `extractDocxText()` in `scripts/engine/local-resume-extractor.js` (also used by `resume-to-profile.js`) never drops content from Word headers, footers, floating textboxes, or tables.

### Tasks
1. **`scripts/engine/local-resume-extractor.js` (`extractOpenXmlDocxParts`, `extractDocxText`)**:
   - Refactor OpenXML scanning to return `{ headerText, bodyText, footerText }` from `word/header*.xml`, `word/document.xml`, and `word/footer*.xml` (handling `w:txbxContent` and `w:tc` table cells cleanly).
   - When `mammoth.extractRawText()` succeeds:
     - Prepend non-duplicate `headerText` lines at the top and append non-duplicate `footerText` lines at the bottom.
     - If `mammoth` output lacks `@` (email) or phone while OpenXML `bodyText` contains them (common when contact details sit inside a Word `<w:txbxContent>` shape/textbox), prepend the missing OpenXML lines (or merge cleanly) so neither the LLM parser nor the local extractor loses contact info.

### Verification
- Generate real binary `.docx` files covering:
  1. Contact/Name in `word/header1.xml` (`Professional Summary` first in body)
  2. Contact/Name in `word/footer1.xml`
  3. Contact/Name inside `<w:txbxContent>` floating textbox
  4. 2-column `<w:tbl>` layout
- Verify `extractDocxText()` returns Name, City, Email, Phone, and LinkedIn in all 4 DOCX designs.

---

## Plan 120.2: Position-Agnostic Name, City/Location & International Phone Extraction
**Goal:** Ensure `extractResumeLocallyFromText()` finds Name, City/Location, Email, and Phone whether they appear in the Header, Center/Body, Footer, or Two-Column Sidebar of any PDF or DOCX.

### Tasks
1. **`scripts/engine/local-resume-extractor.js`**:
   - **Location Detection**: Search in priority order across:
     1. Top header block (`rawLines.slice(0, 15)`)
     2. Footer block (`rawLines.slice(-8)`)
     3. Neighborhood lines (`±4` lines) around the matched `email` or `phone` anywhere in the document (catches center-placed or sidebar-placed contact blocks!)
     Support both delimited (`|`, `•`, `,`) and standalone `City, ST` / `City, Country` lines while ignoring credential suffixes (`RN, BSN`, `CPA`, `PMP`) and work-authorization phrases.
   - **Name Detection**:
     - Guard against sidebar/skill headings (`Web Design`, `Skills`, etc.) at the top of two-column PDFs.
     - If top-of-file name heuristic finds nothing (or only a section heading), check lines immediately preceding (`-4..-1`) `email`/`phone` anywhere in the document (header, center, or footer), and finally fall back to third-person summary name extraction.
   - **International Phone Detection**:
     - Support global phone formats (`+1`, `+44`, `+49`, `+91`, `+61`, `+65`, `+971`, etc.) with spaces, dashes, dots, or parentheses.

### Verification
- **`tests/test-phase120-contact-and-internet-resumes.test.js`**:
  - Test **4 real binary `.docx` designs**: Header-contact DOCX, Footer-contact DOCX, TextBox (`w:txbxContent`) DOCX, and 2-Column Table DOCX.
  - Test **4 real binary `.pdf` designs**: Standard Top-Header PDF, Footer-Contact PDF, Center-Placed Contact PDF, and Two-Column Sidebar PDF.
  - Test **all 10+ downloaded internet resumes** in `tests/fixtures/internet-resumes/` (asserting clean extraction of name, email, phone, location, role, experience, education, skills where present in each source file).
  - Run downstream regression gate: `test-phase118-resume-loader.test.js`, `test-phase119-e2e-custom-sections-and-ui.test.js`, `test-pdf-resume-parsing.js`, `test-unified-resume-parser.test.js`.

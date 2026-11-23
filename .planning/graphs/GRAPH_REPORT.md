# JobRyt AI — Architecture Knowledge Graph Report (Phase 100)

- **Generated At:** 2026-11-22T04:45:13.647Z
- **Active Production Nodes:** 47
- **Verified Dependency Edges:** 120
- **Orphan / Dead Modules:** 0 (All stale files, scratch dirs, and unused functions purged in Phase 100)

## Module Subsystems
- **Server & Routes (`src/`):** Express entry (`src/server.js`) and 8 API route controllers (`src/routes/*.js`).
- **Core Infrastructure (`scripts/core/`):** Global 20+ country geo/timezone engine (`geo-helper.js`), SQLite/JSON job persistence (`jobs-db.js`), runtime settings (`settings-helper.js`), and prompt loader.
- **Universal Tailoring & Discovery Engine (`scripts/engine/`):** Multi-industry resume parser (`local-resume-extractor.js`, `resume-to-profile.js`), unified single-pass low-latency resume + cover letter drafter (`tailor-drafter.js`), deterministic keyword telemetry (`keyword-coverage.js`), upward-only diff analyzer (`tailor-diff.js`), zero-fabrication verifier (`tailor-fact-verifier.js`), and global A4/Letter PDF/DOCX renderers (`render-resume-pdf.js`, `render-resume-docx.js`, `render-cover-letter.js`).
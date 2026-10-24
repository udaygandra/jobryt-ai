# Phase 72 Plan: Document Fidelity, Persona x JD Benchmark & Iteration Gate

**Milestone:** v1.2-Polish-and-Optimization
**Status:** 📋 Planned
**Dependencies:** Phase 71 Complete
**Approach:** In-place updates; benchmark is the acceptance gate — **iterate fixes until the matrix is green**.
**Architectural Directive:** Universal for any career/seniority/work type/location. Test data lives in fixtures only, never in production code.

---

## 1. Objectives
1. **Fix ATS-hostile document output (R7, R6):** remove letter-spacing, render JD-ordered skills and a JD-matched Key Skills block, ensure text extraction round-trips cleanly in PDF and DOCX.
2. **Prove it across many roles:** a persona x JD matrix with quantitative gates, run offline (mock + deterministic) in CI and live (real LLM) as an iteration loop.
3. **Surface the honest ATS report in the UI** so the user sees matched / adjacent / missing keywords and the achievable ceiling.

---

## 2. Waves

```mermaid
graph TD
  W5[Wave 5: Document generators + parse round-trip] --> W6[Wave 6: Persona x JD matrix benchmark + live iteration loop + UI report]
```

### Wave 5 — Document Generators & Parse Round-Trip
**Files:** `scripts/engine/generate-resume-pdf.js`, `scripts/engine/generate-resume-docx.js`, `tests/test-document-roundtrip.test.js` (new)
- **PDF:** remove every `characterSpacing` (name, headline, section titles); headline rendered `Title | kw, kw & kw` in normal tracking; contact line in body (never header/footer); standard fonts; single column; section titles standard (`Professional Summary`, `Skills`, `Professional Experience`, `Education`, `Certifications`).
- **Skills block:** `Key Skills` (<= 12, JD-matched, verified, qualifiers verbatim) then categories ordered by match weight with matched-first inside each; remaining skills preserved (zero-drop) in compact lines. Keep 2-page ceiling with existing compaction.
- **DOCX:** same structure, native bullets, heading styles, no tables/text boxes.
- **Round-trip test:** generate PDF/DOCX -> extract text (`pdf-parse`, `mammoth`) -> assert: headline words intact (no single-letter tokens), name/email/phone present in body, section headings in expected order, dates in `MMM YYYY – MMM YYYY`, <= 2 pages, every `Key Skills` item appears verbatim.
**Verify:** `node --test tests/test-document-roundtrip.test.js`

### Wave 6 — Persona x JD Matrix Benchmark, Iteration Gate, UI Report
**Files:** `tests/fixtures/tailoring/personas/*.json` (>= 10), `tests/fixtures/tailoring/jds/*.json` (reuse >= 24 from Wave 1), `scripts/admin/tailor-benchmark.js` (new), `tests/test-tailor-matrix.test.js` (new), `public/js/opportunities.js` + `public/index.html` (report panel), `package.json`
- **Personas (synthetic, fictional, cross-domain):** software engineer, registered nurse, staff accountant, mechanical engineer, B2B sales rep, K-12 teacher, warehouse/logistics coordinator, electrician (trades), marketing manager, HR generalist, plus a career-changer and an entry-level graduate. Varied countries and one non-standard profile (single role, gaps).
- **JDs (>= 3 per persona):** matched, stretch (higher seniority), mismatched-domain; remote/hybrid/onsite; rich/thin/noisy.
- **Per-combination gates (offline run, mocked LLM that follows the schema + no-LLM fallback):**
  | Gate | Threshold |
  |------|-----------|
  | Validator | 0 errors after <= 1 repair |
  | Truth-lock | 0 unverified skill/metric/title/employer |
  | ATS | `score_vs_ceiling` >= 0.85 and score reported with breakdown |
  | Fit | `fit_level` equals expected label for the labelled pair (matched=strong, stretch=moderate, mismatched=low) |
  | Summary | 55-75 words, contains verified title |
  | Bullets | 18-32 words, one sentence, numbers traceable |
  | Keyword discipline | no keyword > 3 occurrences |
  | Differentiation | per persona, pairwise summary Jaccard <= 0.55 across different JDs; headline keywords differ; bullet order differs |
  | Documents | PDF/DOCX round-trip clean, <= 2 pages |
  | Fallback | same gates pass in deterministic mode (summary-quality gate relaxed) |
- **Live iteration loop (`node scripts/admin/tailor-benchmark.js --live --sample 8`):** runs real LLM on a rotating sample, prints a table (score, ceiling, errors, similarity), writes `data/benchmark/tailor-<date>.json`. **Rule: any red row triggers a fix (prompt, brief, selector, or validator) and a re-run; repeat until two consecutive green live runs.** Document each iteration in `72-SUMMARY.md` (what failed, what changed).
- **UI:** in the Fit & Gap tab, add an ATS report panel: score + ceiling, matched / adjacent / missing chips (adjacent shown as "you may have this - confirm"), thin-JD notice.
- **Scripts:** `test:tailor` extended with all Phase 71/72 suites; `test:tailor:matrix`, `benchmark:tailor`.
**Verify:** `npm run test:tailor && node --test tests/test-tailor-matrix.test.js`; live gate: `node scripts/admin/tailor-benchmark.js --live --sample 8`.

---

## 3. Acceptance Checklist
- [ ] PDF/DOCX text extraction contains no letter-spaced tokens; headline exact.
- [ ] Skills block visibly differs per JD; zero-drop preserved.
- [ ] Matrix (>= 10 personas x >= 3 JDs) green on all gates offline.
- [ ] Two consecutive green live runs recorded in `72-SUMMARY.md`.
- [ ] UI shows ATS report with matched/adjacent/missing and ceiling.
- [ ] `npm test` and `npm run test:tailor` green; no regression in Phases 60-70.

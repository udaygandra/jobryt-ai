---
phase: 80
plan: 1
wave: 1
---

# Phase 80: Tailored Resume Format Polish, Atomic Bullet Segmentation, Responsibility Competency Weaving & Clean Skill Categorization

## Objective
Overhaul tailored resume generation to deliver clear visual sectioning and formatting across all industries, job types, and global markets:
1. **Atomic Bullet Normalization & Segmentation:** Eliminate single-bullet paragraph walls in `Professional Experience`. Decompose dense multi-sentence text into crisp, high-impact individual bullet points (3–6 per role) starting with strong action verbs.
2. **Context-Aware Responsibility Competency Weaving:** When a candidate confirms a competency via the tailoring modal (e.g. `INDEX`, `DAX`, `Power Query`, `Financial Planning`), intelligently and naturally integrate it into the semantically best-fitting experience responsibility bullet (e.g., modeling, reporting, querying, or planning) without fabricating metrics.
3. **Elimination of "Key Focus:" and "Confirmed Additions:":** Completely eradicate the artificial labels `"Key Focus:"` and `"Confirmed Additions:"` / `"Confirmed Competencies"` from PDF, DOCX, and preview outputs. Route confirmed additions and all competencies dynamically into their appropriate professional subskill categories (e.g., `Excel & Advanced Reporting`, `BI & Visualization`, `Databases & SQL`, `Data Management`).
4. **Universal Multi-Role & Multi-Market Parity:** Ensure the segmentation, routing, and styling rules operate reliably across all job types (data analytics, finance, software engineering, nursing, sales, skilled trades, management) with 100% Truth-Lock compliance.

## Context
- `scripts/engine/tailor-engine.js` — Core tailoring pipeline, bullet selection (`buildIntelligentTailoredExperience`), confirmed skill integration (`enrichExperienceWithConfirmedSkills`), skill categorization (`reconcileSkillsWithMasterProfile`).
- `scripts/engine/generate-resume-pdf.js` — ATS-optimized PDF generation engine (header, competencies, experiences, projects, education).
- `scripts/engine/generate-resume-docx.js` — ATS-optimized Word DOCX generation engine.
- `scripts/engine/resume-to-profile.js` — Resume text ingestion and bullet parser.
- `src/routes/profile.js` — Profile API routes and confirmed additions store.
- `data/profiles/master-profile.json` — Candidate master profile.
- `data/profiles/confirmed-additions.json` — Persistent confirmed additions store.

---

## Tasks

### Plan 80.1: Atomic Bullet Segmentation & Paragraph Normalization (`scripts/engine/tailor-engine.js` & `scripts/engine/resume-to-profile.js`)
- [ ] **Intelligent Bullet De-Aggregation & Action-Verb Splitter:**
  - Implement `atomizeExperienceBullets(bullets)` in `tailor-engine.js` and `resume-to-profile.js`.
  - When an experience bullet contains multiple sentences or paragraphs (> 180 characters, containing period + space followed by an action verb or capital letter: `Analyzed`, `Wrote`, `Performed`, `Designed`, `Conducted`, `Built`, `Developed`, `Engineered`, `Defined`, `Automated`, `Led`, `Created`, `Served`, `Profiled`, `Monitored`, `Partnered`, `Documented`), split it into individual atomic bullets.
  - Ensure each role maintains 3 to 6 distinct, well-proportioned bullets with individual bullet markers (`• `) and clean vertical spacing.
- [ ] **Master Profile Normalization:**
  - Auto-normalize stored profiles upon loading so dense legacy paragraph bullets in `master-profile.json` (such as `experience[0]` and `experience[1]`) are partitioned into clean, discrete bullet arrays.
  - Clean up malformed education strings (e.g., trailing open parentheses `Bachelor of Technology(`).

### Plan 80.2: Universal Subskill Classification & Elimination of "Key Focus:" / "Confirmed Additions:" (`scripts/engine/tailor-engine.js`, `generate-resume-pdf.js`, `generate-resume-docx.js`)
- [ ] **Remove "Key Focus:" Header Row:**
  - Remove `Key Focus: ` text and dedicated header row from `generate-resume-pdf.js` and `generate-resume-docx.js`.
  - Allow standard categorized skill groups to represent the candidate's capabilities cleanly without redundant artificial prefixes.
- [ ] **Eradicate "Confirmed Additions" / "Confirmed Competencies" Category Labels:**
  - Disallow `'Confirmed Additions'` and `'Confirmed Competencies'` as output category names across the entire system.
  - Implement universal category resolver: route confirmed skills dynamically into their appropriate semantic subcategory:
    - Spreadsheet & Modeling (`INDEX`, `XLOOKUP`, `Pivot Tables`, `VBA`) -> `Excel & Reporting` / `Analytics & Reporting Tools`
    - Business & Planning (`Financial Planning`, `Inventory Management`, `Forecasting`, `Merchandise Planning`, `Allocation`) -> `Business Analysis & Planning`
    - BI & Visualization (`Power BI`, `Tableau`, `DAX`, `Power Query`, `Looker`) -> `BI & Visualization`
    - SQL & Databases (`SQL`, `T-SQL`, `PostgreSQL`, `Snowflake`, `BigQuery`, `Stored Procedures`) -> `SQL & Databases`
    - Programming & DS (`Python`, `R`, `Pandas`, `NumPy`, `Scikit-Learn`) -> `Programming & Analytics`
    - Engineering & Cloud (`ETL`, `Airflow`, `AWS`, `Azure`, `GCP`, `Docker`) -> `Data Engineering & Cloud`
    - Fallback: Dynamically pick the best-matching existing category in the candidate's profile, defaulting to `Professional & Domain Competencies` (never `Confirmed Additions`).

### Plan 80.3: Context-Aware Responsibility Competency Integration & Multi-Domain Parity Verification (`scripts/engine/tailor-engine.js` & tests)
- [ ] **Context-Aware Responsibility Competency Weaving:**
  - Overhaul `enrichExperienceWithConfirmedSkills` in `tailor-engine.js`:
    - Instead of only checking `recentExp.bullets[0]` with naive substring search, match whole-word boundaries (`\bindex\b`, `\bdax\b`, `\bfinancial planning\b`).
    - Identify the semantically most appropriate experience bullet across recent roles (e.g., an Excel formula/lookup tool weaves into data preparation or reporting bullets; a financial planning skill weaves into KPI or forecasting bullets; a SQL/pipeline skill weaves into querying/database bullets).
    - Naturally integrate the confirmed competency into the tool/methodology clause of that bullet (e.g., `"Wrote complex SQL queries and advanced Excel models utilizing INDEX-MATCH and structured lookups to extract, filter, aggregate, and validate..."`).
    - Ensure Truth-Lock invariant: Only integrate skills explicitly confirmed by the candidate.
- [ ] **Empirical Multi-Domain Verification Suite (`tests/test-phase80-resume-formatting-polish.test.js`):**
  - Verify Foot Locker Sr. Business Analyst (Merchandise Financial Planning) case:
    - Confirmed skill `INDEX` is placed in `Excel & Reporting` (0 "Confirmed Additions" categories).
    - No "Key Focus:" text anywhere in PDF or DOCX text.
    - Confirmed skill `INDEX` is woven into relevant experience responsibility bullets.
    - Experience responsibilities for Wipro display distinct atomic bullets (>= 3 bullets), eliminating single-bullet paragraph blobs.
  - Verify across 5+ diverse cross-domain roles (Healthcare, Software Engineering, Construction, Sales, Finance).
  - Run `npm run test:tailor` to guarantee all 76+ tailor regression tests pass.

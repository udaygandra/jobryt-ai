# Phase 121 Plan: Universal Zero-Hardcoding Architecture (Any Job, Any Skill, Any Experience Level, Any Location)

**Phase:** 121
**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization

> **Architectural Mandate (CTO / Principal Architect Review):**
> Eliminate every closed, hardcoded catalog or profession-biased fallback that silently restricts JobRyt AI to a subset of roles, skills, locations, or experience levels — while preserving 100% of existing passing workflows and regression suites.
>
> **Unified Cross-Stage Parity Invariant:**
> Every stage of the pipeline MUST share the same universal logic so results never diverge between stages:
> - **Stage 1 (Ingestion & Normalization)**: `local-resume-extractor.js` + `resume-to-profile.js` + `settings-helper.js` all use the same `discoverMarketRoles()` and `loadGeoHierarchy()` / structural location rules.
> - **Stage 2 (Job Scoring)**: `node-logic.js` (`computeHeuristicScore`) uses the exact same algorithmic `extractJDKeywords()` (`keyword-coverage.js`) and full candidate evidence (`skills`, `experience`, `projects`, `custom_sections`, `certifications`) as Tailoring.
> - **Stage 3 (Tailoring, Gap Analysis & Coverage)**: `tailor-gap-classifier.js`, `keyword-coverage.js`, and `tailor-drafter.js` share the same evidence corpus and zero-hardcoding rules.

---

## Audit Findings: Where Hardcoded Limits Exist Today
1. **Closed Tech Skill Catalog in Heuristic Scoring (`scripts/engine/node-logic.js:406` `TECH_SKILL_CATALOG`)**:
   - `computeHeuristicScore()` checks job descriptions against a fixed list of ~35 tech keywords (`react`, `python`, `aws`, etc.). Non-tech jobs (Healthcare, Finance, Trades, Legal, Education, Operations, Hospitality) get `jobMentionedTech = []`, bypassing real skill-gap scoring.
2. **Closed 10-Archetype Role Discovery (`scripts/engine/market-role-discovery.js`)**:
   - Uses 10 hardcoded `if (isX)` blocks (8 tech, 2 tiny stubs) and falls back to `"Technical Specialist"` for any unlisted profession (e.g., Civil Engineer, Paralegal, Pharmacist, Supply Chain Manager, Electrician, Teacher).
3. **Closed City/Role Regexes in Resume Extractor (`scripts/engine/local-resume-extractor.js`)**:
   - `KNOWN_GEO_RE` lists ~40 cities/countries, and `ROLE_TITLE_REGEX` lists ~55 English role nouns. Candidates in unlisted cities (e.g., Zurich, Seoul, Lagos, Halifax, Bristol, Riyadh) or unlisted professions (e.g., Pharmacist, Electrician, Pilot, Journalist, Sommelier, Actuary) can miss title/location extraction.

---

## Plan 121.1: Replace `TECH_SKILL_CATALOG` with Algorithmic Universal Skill Scoring (`node-logic.js`)
**Goal:** Score **every** industry's JDs using dynamic competency extraction (`extractJDKeywords` / `jd-analyzer.js`) against the candidate's full evidence (`skills`, `all_skills`, `experience`, `projects`, `custom_sections`, `certifications`), with zero hardcoded skill catalogs.

### Tasks
1. **`scripts/engine/node-logic.js` (`computeHeuristicScore`)**:
   - Remove the hardcoded `TECH_SKILL_CATALOG` array.
   - Extract JD competencies algorithmically via `extractJDKeywords(job.description, [], profile)` (from `keyword-coverage.js`), which works identically for Nursing (`BLS`, `Epic EHR`, `Triage`), Finance (`GAAP`, `IFRS`, `Audit`), Trades (`HVAC`, `OSHA`), Legal (`Contract Review`, `eDiscovery`), and Software (`React`, `Kubernetes`).
   - Match extracted JD competencies against candidate skills + `supplementalEvidence` (`projects`, `custom_sections`, `experience`, `certifications`) using boundary-aware matching.
   - Preserve exact baseline behavior when a JD omits skill requirements (`skillsUnstated` -> baseline score) so existing scoring contracts remain intact.

### Verification
- `tests/test-scoring-v2.test.js` + new non-tech scoring assertions (ICU Nurse, CPA Accountant, Civil Engineer, Supply Chain Manager, Electrician).

---

## Plan 121.2: Universal Algorithmic Market Role Discovery (`market-role-discovery.js`)
**Goal:** Support **100% of global professions** in `discoverMarketRoles()` without falling back to `"Technical Specialist"` or limiting discovery to 10 hardcoded archetypes.

### Tasks
1. **`scripts/engine/market-role-discovery.js`**:
   - Replace the `"Technical Specialist"` fallback with the candidate's verified extracted role (or `"Specialist"` / `"Professional"` only when literally no title exists).
   - Add **Universal Morphological & Structural Title Expansion**:
     - Calibrate seniority variants (`Senior <Base>`, `Lead <Base>`, `Associate <Base>`) strictly from `years_of_experience` and existing title level (supporting Entry/Intern, Mid, Senior, Lead, and Executive levels equally).
     - Generate structural role-noun equivalents (`Engineer <-> Developer`, `Manager <-> Lead`, `Analyst <-> Specialist`, `Consultant <-> Advisor`, `Coordinator <-> Administrator`, `Technician <-> Technologist`) and domain-prefixed variants from the candidate's actual `summary`/`experience` context.
     - Keep existing archetype enrichment as additive only *when* no explicit non-tech role is present, never overriding a verified non-tech title (e.g., never turning a Nurse or Chef into a DevOps Engineer).

### Verification
- Verify `discoverMarketRoles()` across 12+ diverse professions (Pediatric Nurse, Civil Engineer, CPA, Paralegal, Supply Chain Manager, High School Teacher, Electrician, Marketing Director, Full Stack Developer, Entry-Level Graduate, Executive VP).

---

## Plan 121.3: Positional & Structural Role/Location Extraction (`local-resume-extractor.js`)
**Goal:** Ensure `extractResumeLocallyFromText()` extracts roles and locations for **any** city worldwide and **any** profession, even if not in any static regex list.

### Tasks
1. **`scripts/engine/local-resume-extractor.js`**:
   - **Universal Location Matching**: Rely on structural patterns (`City, ST`, `City, Region, Country`, `City, Country`, postal/ZIP patterns) + dynamic `loadGeoHierarchy()` tokens from `geo-helper.js` rather than a small static city list.
   - **Positional Role Title Fallback**: When a line appears directly below `profile.name` (or paired with a `Company` + `Date Range` in Experience) and isn't a contact/location/section line, accept it as a role title even if its occupational noun isn't in `ROLE_TITLE_REGEX`.

### Verification
- **`tests/test-phase121-universal-no-hardcoding.test.js`**:
  - **110+ Distinct Global Job Types Matrix** spanning 15+ industry sectors (Healthcare & Clinical, Finance & Accounting, Legal & Compliance, Civil/Mechanical/Electrical/Chemical Engineering, Skilled Trades & Construction, Supply Chain & Logistics, Manufacturing & Quality, Marketing/Sales/PR, HR & Recruiting, Education & Academia, Hospitality/Culinary/Retail, Aviation/Maritime/Transportation, Government/Nonprofit/Social Services, Creative/Media/Design, and Software/Data/Cloud/Cyber) across **20+ countries** and **5 experience levels** (Entry/Intern, Mid-Level, Senior, Lead, Executive).
  - For **every single one of the 110+ job types**, verify end-to-end:
    1. Resume parsing extracts accurate `name`, `role`, `location`, `country_code`, `skills`, `experience`, and `education`.
    2. `discoverMarketRoles()` returns authentic, domain-accurate titles (never `"Technical Specialist"` or `"Professional Role"`, and never overwrites a non-tech profession with a tech title).
    3. `computeHeuristicScore()` scores a matching-domain JD significantly higher than an unrelated-domain JD (proving zero `TECH_SKILL_CATALOG` blind spots).
    4. `classifyCompetencyGaps()` & `computeKeywordCoverage()` recognize domain competencies accurately without hardcoded lists.
  - Full regression gate: `test-phase118-resume-loader.test.js`, `test-phase119-e2e-custom-sections-and-ui.test.js`, `test-phase120-contact-and-internet-resumes.test.js`, `test-unified-resume-parser.test.js`, `test-pdf-resume-parsing.js`, `test-zero-hardcoding.test.js`, `test-multi-country-resumes-matrix.test.js`, `test-scoring-v2.test.js`.

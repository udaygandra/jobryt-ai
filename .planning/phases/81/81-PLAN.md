---
phase: 81
plan: 1
wave: 1
---

# Phase 81: Sub-Token & Category Noise Elimination, Semantic Skill Deduplication, and Education Formatting Hygiene

## Objective
Eradicate generic sub-token skill prompts (e.g. isolated "Query", "Database", "Transformations"), eliminate duplicate/synonymous skill categories (e.g. "SQL & Databases" vs "SQL & Querying"), enforce profile-aware competency subsumption, and sanitize education punctuation artifacts:
1. **Generic Sub-Token & Isolated Noun Gating:** Expand `ISOLATED_CATEGORY_NOUNS`, `REQUIREMENT_STOPWORDS`, and `isLegitimateCompetency` to prevent isolated database, transformation, and programming category words (`query`, `queries`, `database`, `databases`, `table`, `tables`, `transformation`, `transformations`, `development`, `optimization`) from ever being extracted or prompted as standalone skills.
2. **Constituent Sub-Token & Super-String Suppression:** When a JD or requirement line contains a compound technical tool (e.g., `Power Query`, `Google BigQuery`, `AWS Glue`, `SQL Server`), ensure individual generic tokens (e.g., `Query`, `Server`, `Glue`) are suppressed and never extracted as isolated skill gaps.
3. **Profile-Aware Subsumption & Gating:** When classifying requirements in `requirement-extractor.js`, check if a candidate's existing skills already subsume or encompass the requirement (e.g., candidate with `Power Query` and `SQL / Query Optimization` already satisfies `Query`). Never flag subsumed terms as "missing" or "evidenced in experience".
4. **Dynamic Category Consolidation & Duplicate Sibling Elimination:** Prevent sibling category collisions (e.g. `SQL & Databases` vs `SQL & Querying`). Ensure `inferSubskillCategory` and `src/routes/profile.js` always resolve against the candidate's existing master profile categories. Reconcile synonymous category names (`SQL & Databases` -> `SQL & Querying`, `Excel & Advanced Reporting` -> `Excel & Reporting`) so confirmed skills merge into established categories without spawning redundant duplicate rows.
5. **Education Parsing Punctuation & Institution Hygiene:** Upgrade `cleanInstitutionName` in `resume-to-profile.js` to eliminate errant commas in university and degree strings (e.g., `Kakatiya, Institute` -> `Kakatiya Institute`, `(, Kakatiya, University)` -> `(Kakatiya University)`, trailing periods). Sanitize active profile `master-profile.json` and prune rogue `Query` entry from `confirmed-additions.json`.

## Context
- `scripts/engine/requirement-extractor.js` — Requirement isolation, token extraction (`SKILL_TOKEN_RE`), requirement stopwords, and 3-bucket classification (`classifyRequirementsIntoBuckets`).
- `scripts/engine/term-matcher.js` — Competency legitimacy validator (`isLegitimateCompetency`), isolated category nouns, role titles.
- `scripts/engine/jd-analyzer.js` — Core dictionary sets (`ISOLATED_CATEGORY_NOUNS`, `REQUIREMENT_STOPWORDS`, `GENERIC_FILLER_TERMS`).
- `scripts/engine/tailor-engine.js` — Category inference (`inferSubskillCategory`), skill reconciliation (`reconcileSkillsWithMasterProfile`).
- `src/routes/profile.js` — Confirmed additions endpoints (`/confirmed-additions`) and master profile hydration.
- `scripts/engine/resume-to-profile.js` — Resume text ingestion and education formatting.
- `data/profiles/master-profile.json` & `data/profiles/confirmed-additions.json` — Stored candidate state.

---

## Tasks

### Plan 81.1: Generic Sub-Token Elimination & Constituent Word Suppression (`scripts/engine/requirement-extractor.js`, `scripts/engine/term-matcher.js`, `scripts/engine/jd-analyzer.js`)
- [ ] **Isolate Generic Database & Technical Nouns in Gating Dictionaries:**
  - Add `query`, `queries`, `querying`, `database`, `databases`, `table`, `tables`, `transformation`, `transformations`, `development`, `optimization` to `ISOLATED_CATEGORY_NOUNS` in `jd-analyzer.js` and `term-matcher.js`.
  - Add these tokens to `REQUIREMENT_STOPWORDS` in `requirement-extractor.js`.
  - Update `isLegitimateCompetency` to ensure that standalone occurrences of these nouns return `false` unless part of a recognized multi-word phrase (e.g. `Query Optimization` is allowed; isolated `Query` is rejected).
- [ ] **Constituent Sub-Token Suppression in Requirement Extractor:**
  - In `extractSkillCandidatesFromLines` (`requirement-extractor.js`), when extracting multi-word compound phrases (e.g. `Power Query`, `AWS Glue`, `Amazon Redshift`), suppress constituent single-word tokens from being extracted independently.
  - If a multi-word skill candidate is identified in a line, discard any isolated sub-words from that line matching `SKILL_TOKEN_RE`.

### Plan 81.2: Profile-Aware Competency Subsumption & Redundancy Guard (`scripts/engine/requirement-extractor.js`)
- [ ] **Subsumed Skill Checking in `classifyRequirementsIntoBuckets`:**
  - Implement `isRequirementCoveredByProfile(reqTerm, declaredSkills, experienceList)`:
    - If `reqTerm` is a word contained within an already declared skill (e.g. `Query` inside candidate's `Power Query` or `Query Optimization`), treat it as already satisfied (`status: 'existing'`) or drop it from the gap list.
    - If `reqTerm` is identical to or a stem of an existing skill in the profile, never mark it as `hardGap` or `supportedByResume`.
- [ ] **Prevent Redundant Modal Prompting:**
  - Ensure the HITL tailoring modal never presents candidate with skills they already effectively possess through broader or compound competencies.

### Plan 81.3: Category Reconciliation & Duplicate Sibling Merging (`scripts/engine/tailor-engine.js` & `src/routes/profile.js`)
- [ ] **Pass Available Categories in Profile Routes:**
  - In `src/routes/profile.js` (`POST /confirmed-additions`), extract existing category names from the candidate's master profile (`getMasterProfile().skills_categorized`) and pass them to `inferSubskillCategory(name, existingCategories)` so additions never default to disconnected category names.
- [ ] **Synonymous Category Alignment in `inferSubskillCategory` & `reconcileSkillsWithMasterProfile`:**
  - Map synonymous category patterns:
    - If profile has `SQL & Querying` or `Databases & Cloud`, route database/query skills there rather than inventing a new `SQL & Databases` key.
    - If profile has `Excel & Reporting`, route spreadsheet skills there rather than inventing `Excel & Advanced Modeling`.
  - In `reconcileSkillsWithMasterProfile`, normalize incoming `ca.category`: if `ca.category` is a synonym of an existing profile category (e.g. `SQL & Databases` when `SQL & Querying` exists), merge into the existing profile category.
  - Deduplicate items inside categories: if a skill is identical or a redundant generic variant of an existing item in the category, do not push it.

### Plan 81.4: Education Parsing Punctuation Hygiene & Profile State Sanitization (`scripts/engine/resume-to-profile.js`, `master-profile.json`, `confirmed-additions.json`)
- [ ] **Punctuation & Parentheses Cleaner in `resume-to-profile.js`:**
  - Enhance institution name normalization:
    - Fix errant comma before institution keywords: `([A-Za-z]+),\s+(Institute|College|University|School|Academy)` -> `$1 $2`.
    - Fix errant comma after opening parenthesis: `\(\s*,\s*` -> `(`.
    - Fix errant comma before closing parenthesis: `\s*,\s*\)` -> `)`.
    - Strip trailing periods and double commas.
- [ ] **Sanitize Stored Profile & Confirmed Additions:**
  - Clean `data/profiles/master-profile.json` education institution to: `"Kakatiya Institute of Technology & Science (Kakatiya University), Warangal, India"`.
  - Remove rogue `"Query"` skill from `data/profiles/confirmed-additions.json`.

### Plan 81.5: Empirical Verification & Regression Testing (`tests/test-phase81-subtoken-category-hygiene.test.js`)
- [ ] **Comprehensive Test Suite:**
  - Test Healthcare BI Specialist JD: verify `Query` is NEVER extracted as a gap or prompt.
  - Test compound suppression: `Power Query` is extracted as a unit; isolated `Query` is 100% suppressed.
  - Test category merging: confirming a SQL skill when candidate has `SQL & Querying` routes cleanly into `SQL & Querying`, producing 0 duplicate `SQL & Databases` rows.
  - Test education normalization: cleans `Kakatiya, Institute of Technology & Science (, Kakatiya, University), Warangal, India.` to `Kakatiya Institute of Technology & Science (Kakatiya University), Warangal, India`.
  - Run `npm run test:tailor` to guarantee all 76+ existing tailor tests pass.

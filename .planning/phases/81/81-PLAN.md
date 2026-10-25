---
phase: 81
plan: 1
wave: 1
---

# Phase 81: Generalized Global Competency Extraction, Dynamic Category Clustering, Semantic Subsumption & Multi-Country Education Hygiene

## Objective
Establish a production-grade, domain-agnostic engine that scales to job seekers worldwide across all industries (tech, healthcare, finance, engineering, operations). Eliminate generic sub-token noise, prevent duplicate/sibling category fragmentation, enforce hierarchical competency subsumption, and sanitize international education formatting artifacts without hardcoding:
1. **Universal Maximal Entity Span Suppression & Part-of-Speech/Noun Gating:** When a multi-word compound tool, entity, or domain competency (e.g. `Power Query`, `Google BigQuery`, `AWS Glue`, `Intensive Care Unit`, `Financial Statement Analysis`) appears in a JD, suppress constituent sub-tokens from breaking out as standalone skills. Gate isolated English dictionary verbs and structural nouns (`query`, `queries`, `database`, `table`, `transformation`, `development`, `optimization`, `analysis`, `management`, `system`, `records`, `delivery`) so they never surface as isolated skill gaps unless qualified in multi-word competencies.
2. **Universal Hierarchical & Compound Competency Subsumption:** When classifying requirements in `requirement-extractor.js`, verify if a candidate's existing skills or confirmed competencies already subsume or encompass the requirement (e.g. candidate with `Power Query` or `SQL / Query Optimization` already satisfies `Query`; candidate with `Pediatric Intensive Care` satisfies `Intensive Care`; candidate with `GAAP Financial Reporting` satisfies `Financial Reporting`). Subsumed competencies are treated as satisfied (`existing`), never flagged as gaps or prompted in HITL modals.
3. **Dynamic Profile-First Category Clustering & Sibling Merging:** Discard hardcoded category mappings. When assigning or confirming skills, resolve them dynamically against the candidate's existing active categories via token/lemma Jaccard similarity and category content affinity. Automatically consolidate sibling categories that share core semantic stems (e.g. `SQL & Databases` vs `SQL & Querying`, `Reporting & BI` vs `Analytics & Reporting`) into a single unified category, eliminating duplicate sibling rows for any resume worldwide.
4. **Universal Global Education Punctuation & Affiliation Normalization:** Build a deterministic parsing and sanitization pipeline in `resume-to-profile.js` and `local-resume-extractor.js` that cleans international degree and university formats (OCR commas before institutional designators, stray commas inside parentheses, trailing punctuation, and affiliated collegiate university brackets like `College (University), City, Country`). Apply self-healing validation on profile load and save.
5. **Zero-Hardcoding Global Multi-Domain Verification:** Validate the pipeline across diverse global personas (Tech, Healthcare, Finance, Cloud Engineering) and international educational credentials (India, US, UK, Canada, Europe) to guarantee zero overfitting and universal multi-user scalability.

## Context
- `scripts/engine/requirement-extractor.js` — Requirement candidate extraction (`extractSkillCandidatesFromLines`), token suppression, and 3-bucket classification (`classifyRequirementsIntoBuckets`).
- `scripts/engine/term-matcher.js` — Competency legitimacy validator (`isLegitimateCompetency`), isolated action/structural noun gating, acronym/compound phrase indexing.
- `scripts/engine/jd-analyzer.js` — Core dictionary sets (`ISOLATED_CATEGORY_NOUNS`, `REQUIREMENT_STOPWORDS`, `GENERIC_FILLER_TERMS`).
- `scripts/engine/tailor-engine.js` — Profile-first category inference (`inferSubskillCategory`), semantic category clustering, sibling category merging (`reconcileSkillsWithMasterProfile`).
- `src/routes/profile.js` — Profile API routes (`POST /confirmed-additions`, `GET /master`), dynamic category forwarding, profile self-healing.
- `scripts/engine/resume-to-profile.js` & `scripts/engine/local-resume-extractor.js` — Universal educational delimiter normalizer (`cleanInstitutionAndDegree`).
- `data/profiles/master-profile.json` & `data/profiles/confirmed-additions.json` — Candidate profile state.

---

## Tasks

### Plan 81.1: Maximal Entity Span Suppression & Universal Noun/Verb Gating (`scripts/engine/requirement-extractor.js`, `scripts/engine/term-matcher.js`, `scripts/engine/jd-analyzer.js`)
- [ ] **Maximal Entity Span Suppression in Requirement Extraction:**
  - In `extractSkillCandidatesFromLines` (`requirement-extractor.js`), identify multi-word domain and technical entities first.
  - When a multi-word compound candidate (e.g. `Power Query`, `AWS Glue`, `Amazon Redshift`, `Intensive Care Unit`, `Financial Modeling`) is recognized in a line, mark the exact character span of that entity.
  - Suppress any individual constituent tokens that overlap with the multi-word entity's span (e.g., prevent isolated `Query`, `Glue`, `Care`, `Unit`, `Modeling` from being extracted).
- [ ] **Domain-Agnostic Structural Noun & Action Verb Gating:**
  - Expand `ISOLATED_CATEGORY_NOUNS` and `REQUIREMENT_STOPWORDS` with generic structural nouns and operational verbs (`query`, `queries`, `database`, `databases`, `table`, `tables`, `transformation`, `transformations`, `development`, `optimization`, `management`, `analysis`, `delivery`, `system`, `systems`, `records`, `operations`).
  - Upgrade `isLegitimateCompetency` in `term-matcher.js`: Standalone 1-word occurrences of these grammatical nouns or action verbs return `false` unless part of a verified 2+ word domain competency (e.g. `Query Optimization` is allowed; isolated `Query` is rejected; `Database Architecture` is allowed; isolated `Database` is rejected).

### Plan 81.2: Generalized Profile-Aware Competency Subsumption (`scripts/engine/requirement-extractor.js`)
- [ ] **Universal Hierarchical & Compound Subsumption Engine:**
  - In `classifyRequirementsIntoBuckets`, enhance the subsumption check:
    - **Compound Subsumption:** If `reqTerm` is a sub-phrase or constituent token of an existing skill (with whole-word boundary matching, e.g. `Query` inside candidate's `Power Query` or `Query Optimization`; `Financial Reporting` inside `GAAP Financial Reporting`), treat it as satisfied (`existing`), not a gap.
    - **Acronym & Synonym Bidirectionality:** Check standard domain acronym expansions (e.g., candidate with `AWS` satisfies `Amazon Web Services`; candidate with `EHR` satisfies `Electronic Health Records`).
    - **Stem & Normalization Equivalence:** Match canonical stems to prevent plural/tense variations (`transformations` vs `transformation`) from becoming false gaps.
  - Ensure the HITL tailoring modal and gap analysis never present candidates with requirements already satisfied by broader, compound, or synonymous profile competencies.

### Plan 81.3: Dynamic Profile-First Category Clustering & Sibling Reconciler (`scripts/engine/tailor-engine.js` & `src/routes/profile.js`)
- [ ] **Profile-First Category Routing in `src/routes/profile.js` and `tailor-engine.js`:**
  - In `POST /confirmed-additions` (`src/routes/profile.js`), extract existing category names from the candidate's active master profile (`skills_categorized.map(c => c.category)`) and pass them into `inferSubskillCategory(skillName, existingCategories)`.
  - In `inferSubskillCategory`: Calculate semantic token overlap and Jaccard similarity against the candidate's existing category titles and existing category items. If similarity matches an existing category, route the skill into that existing category instead of minting a divergent category name.
- [ ] **Dynamic Sibling Category Merging in `reconcileSkillsWithMasterProfile`:**
  - Rather than hardcoding category strings, implement dynamic lemma/stem clustering for categories.
  - Detect sibling categories that share core semantic roots (e.g., categories sharing stems like `sql`/`database`/`query`, or `excel`/`spreadsheet`/`reporting`, or `bi`/`visualization`).
  - Automatically consolidate items into the candidate's primary existing category, eliminating duplicate sibling sections across all user profiles.
  - Deduplicate items within categories with case-insensitive and stemmed uniqueness.

### Plan 81.4: Universal Global Education Punctuation & Affiliation Normalization (`scripts/engine/resume-to-profile.js`, `local-resume-extractor.js`, `data/profiles/`)
- [ ] **Deterministic Global Education & Institution Normalizer (`cleanInstitutionAndDegree`):**
  - Implement a universal normalization pipeline in `resume-to-profile.js` and `local-resume-extractor.js`:
    - **Bracket & Parenthesis Hygiene:** Strip errant commas and whitespace right after opening brackets `\(\s*[,;\-\s]+` -> `(` and right before closing brackets `[,;\-\s]+\s*\)` -> `)`. Remove empty brackets `\(\s*\)`.
    - **Errant Pre-Keyword Comma Repair:** When a comma separates a proper name and an institutional designator due to OCR/LLM formatting (`([A-Za-z0-9]+),\s+(Institute|University|College|Academy|Polytechnic|Conservatory|School|Faculty|Hospital|Center)\b`), remove the errant comma (`$1 $2`) while preserving valid geographic commas (`University of Toronto, Toronto, ON`).
    - **Punctuation Stripping:** Remove trailing periods, stray dashes, and double commas.
- [ ] **Automated Self-Healing on Profile Hydration:**
  - Automatically run `cleanInstitutionAndDegree` whenever profiles are loaded or saved in `profile.js` and `tailor-engine.js`, self-healing any legacy formatting artifacts.
  - Sanitize active `master-profile.json` education and prune any rogue sub-tokens from `confirmed-additions.json`.

### Plan 81.5: Empirical Global Multi-Domain Verification Suite (`tests/test-phase81-global-hygiene-and-subsumption.test.js`)
- [ ] **Comprehensive Multi-Domain & Multi-Country Verification:**
  - **Tech / BI Persona:** Verify compound suppression (`Power Query` extracted; isolated `Query` 100% suppressed; candidate with `Power Query` has `Query` subsumed).
  - **Healthcare / Nursing Persona:** Verify medical compound suppression (`Intensive Care Unit` extracted; isolated `Care` or `Unit` suppressed; candidate with `Pediatric ICU` satisfies `ICU`).
  - **Finance / Accounting Persona:** Verify financial compound subsumption (`Financial Statement Analysis` satisfies `Financial Analysis`; isolated `Statement` suppressed).
  - **Dynamic Category Clustering:** Verify that skills dynamically merge into candidate's existing categories without creating duplicate sibling rows for any arbitrary category naming convention.
  - **Global Education Sanitization:** Test messy real-world education formats from India, US, UK, Canada, and Germany; verify clean, professional formatting output.
  - **Full Regression:** Run `npm run test:tailor` to ensure all 76+ existing tailor tests pass with 100% Truth-Lock compliance.

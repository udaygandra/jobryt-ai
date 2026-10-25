---
phase: 81
plan: 1
wave: 1
---

# Phase 81: Generalized Global Competency Extraction, Dynamic Category Clustering, Semantic Subsumption & Multi-Country Education Hygiene

## Objective
Establish a production-grade, domain-agnostic engine that scales to job seekers worldwide across all industries (Software Engineering, Healthcare & Clinical Nursing, Finance & Accounting, Supply Chain & Operations, Marketing & Sales, Civil & Mechanical Engineering). Eradicate generic sub-token noise, eliminate duplicate/sibling category fragmentation, enforce hierarchical competency subsumption, and sanitize international education formatting artifacts without hardcoding:
1. **Universal Maximal Entity Span Suppression & Part-of-Speech/Noun Gating:** When any multi-word compound tool, entity, or domain competency appears in a JD (e.g. `Intensive Care Unit`, `Financial Statement Analysis`, `Continuous Integration`, `Supply Chain Optimization`, `Spring Boot`, `Search Engine Optimization`, `AutoCAD Civil 3D`), suppress constituent sub-tokens (`Care`, `Unit`, `Statement`, `Integration`, `Chain`, `Boot`, `Engine`, `Design`) from breaking out as standalone skills. Gate isolated English dictionary verbs and structural nouns (`query`, `queries`, `database`, `table`, `transformation`, `development`, `optimization`, `analysis`, `management`, `system`, `records`, `delivery`, `operations`, `care`, `strategy`, `design`, `infrastructure`, `support`) so they never surface as isolated skill gaps unless qualified in multi-word competencies.
2. **Universal Hierarchical & Compound Competency Subsumption:** When classifying requirements in `requirement-extractor.js`, verify if a candidate's existing skills or confirmed competencies already subsume or encompass the requirement across diverse professions:
   - *Healthcare / Nursing:* Candidate with `Pediatric Intensive Care Unit (PICU)` or `Critical Care Nursing` satisfies `Intensive Care` and `Critical Care`.
   - *Finance / Accounting:* Candidate with `GAAP Financial Reporting & SEC Filings` satisfies `Financial Reporting` and `GAAP`.
   - *Software / Cloud:* Candidate with `Amazon Web Services (AWS) Cloud Architecture` satisfies `AWS` and `Cloud Architecture`.
   - *Operations / Supply Chain:* Candidate with `Lean Six Sigma Process Improvement` satisfies `Process Improvement` and `Six Sigma`.
   - *Engineering / Design:* Candidate with `AutoCAD Civil 3D Modeling` satisfies `AutoCAD` and `Civil 3D`.
   Subsumed competencies are treated as satisfied (`existing`), never flagged as gaps or prompted in HITL modals.
3. **Dynamic Profile-First Category Clustering & Sibling Merging:** Discard hardcoded category mappings. When assigning or confirming skills, resolve them dynamically against the candidate's existing active categories via token/lemma Jaccard similarity and category content affinity. Automatically consolidate sibling categories that share core semantic stems (e.g. `Clinical Nursing & Patient Care` vs `Clinical Care & Inpatient Services`, `Financial Reporting & Compliance` vs `Corporate Accounting & Financial Statements`, `Cloud Infrastructure & DevOps` vs `Cloud Services & Automation`) into a single unified category, eliminating duplicate sibling rows for any resume worldwide.
4. **Universal Global Education Punctuation & Affiliation Normalization:** Build a deterministic parsing and sanitization pipeline in `resume-to-profile.js` and `local-resume-extractor.js` that cleans international degree and university formats (OCR commas before institutional designators, stray commas inside parentheses, trailing punctuation, and affiliated collegiate university brackets like `College (University), City, Country`). Works reliably across institutions from India, US, UK, Canada, Europe, Australia, and Asia-Pacific. Apply self-healing validation on profile load and save.
5. **Zero-Hardcoding Global Multi-Domain Verification:** Validate the pipeline across diverse global personas spanning Tech, Healthcare, Finance, Operations, and Engineering, paired with international educational credentials to guarantee zero overfitting and universal multi-user scalability.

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
- [ ] **Maximal Entity Span Suppression Across All Domains:**
  - In `extractSkillCandidatesFromLines` (`requirement-extractor.js`), identify multi-word domain and technical entities first.
  - When a multi-word compound candidate (e.g. `Intensive Care Unit`, `Financial Statement Analysis`, `Continuous Integration`, `Supply Chain Optimization`, `Spring Boot`, `Search Engine Optimization`, `AutoCAD Civil 3D`, `Power Query`, `AWS Glue`) is recognized in a line, mark the exact character span of that entity.
  - Suppress any individual constituent tokens that overlap with the multi-word entity's span (e.g., prevent isolated `Care`, `Unit`, `Statement`, `Integration`, `Chain`, `Boot`, `Engine`, `Design`, `Query`, `Glue` from being extracted).
- [ ] **Domain-Agnostic Structural Noun & Action Verb Gating:**
  - Expand `ISOLATED_CATEGORY_NOUNS` and `REQUIREMENT_STOPWORDS` with generic structural nouns and operational verbs (`query`, `queries`, `database`, `databases`, `table`, `tables`, `transformation`, `transformations`, `development`, `optimization`, `management`, `analysis`, `delivery`, `system`, `systems`, `records`, `operations`, `care`, `strategy`, `design`, `infrastructure`, `support`, `flow`, `unit`, `chain`, `reporting`, `ledger`).
  - Upgrade `isLegitimateCompetency` in `term-matcher.js`: Standalone 1-word occurrences of these grammatical nouns or action verbs return `false` unless part of a verified 2+ word domain competency (e.g. `Critical Care Nursing` is allowed; isolated `Care` is rejected; `Financial Statement Analysis` is allowed; isolated `Statement` is rejected; `System Architecture` is allowed; isolated `System` is rejected).

### Plan 81.2: Generalized Multi-Industry Competency Subsumption (`scripts/engine/requirement-extractor.js`)
- [ ] **Universal Hierarchical & Compound Subsumption Engine:**
  - In `classifyRequirementsIntoBuckets`, enhance the subsumption check to handle all professional sectors:
    - **Compound Subsumption:** If `reqTerm` is a sub-phrase or constituent token of an existing skill (with whole-word boundary matching):
      - Healthcare: `Intensive Care` inside `Pediatric Intensive Care Unit (PICU) Nursing` -> satisfied.
      - Finance: `Financial Reporting` inside `GAAP Financial Reporting & Compliance` -> satisfied.
      - Cloud/DevOps: `Cloud Architecture` inside `AWS Solutions & Cloud Architecture` -> satisfied.
      - Operations: `Process Improvement` inside `Lean Six Sigma Process Improvement` -> satisfied.
      - Engineering: `Civil 3D` inside `AutoCAD Civil 3D Structural Modeling` -> satisfied.
    - **Acronym & Synonym Bidirectionality:** Check standard domain acronym expansions across industries (e.g., `AWS` <-> `Amazon Web Services`, `EHR` <-> `Electronic Health Records`, `GAAP` <-> `Generally Accepted Accounting Principles`, `CPA` <-> `Certified Public Accountant`, `K8s` <-> `Kubernetes`, `SEO` <-> `Search Engine Optimization`, `ERP` <-> `Enterprise Resource Planning`).
    - **Stem & Normalization Equivalence:** Match canonical stems to prevent plural/tense variations (`transformations` vs `transformation`, `reconciliations` vs `reconciliation`) from becoming false gaps.
  - Ensure the HITL tailoring modal and gap analysis never present candidates with requirements already satisfied by broader, compound, or synonymous profile competencies.

### Plan 81.3: Dynamic Profile-First Category Clustering & Sibling Reconciler (`scripts/engine/tailor-engine.js` & `src/routes/profile.js`)
- [ ] **Profile-First Category Routing in `src/routes/profile.js` and `tailor-engine.js`:**
  - In `POST /confirmed-additions` (`src/routes/profile.js`), extract existing category names from the candidate's active master profile (`skills_categorized.map(c => c.category)`) and pass them into `inferSubskillCategory(skillName, existingCategories)`.
  - In `inferSubskillCategory`: Calculate semantic token overlap and Jaccard similarity against the candidate's existing category titles and existing category items. If similarity matches an existing category, route the skill into that existing category instead of minting a divergent category name.
- [ ] **Dynamic Sibling Category Merging in `reconcileSkillsWithMasterProfile`:**
  - Rather than hardcoding category strings, implement dynamic lemma/stem clustering for categories across any domain:
    - Healthcare: `Clinical Nursing & Patient Care` + `Clinical Care & Inpatient Services` -> merges into one unified category.
    - Finance: `Financial Reporting & Compliance` + `Corporate Accounting & Financial Statements` -> merges into one unified category.
    - Software/DevOps: `Cloud Infrastructure & DevOps` + `Cloud Services & Automation` -> merges into one unified category.
    - Data/Analytics: `Data Warehousing & Querying` + `Databases & SQL` -> merges into one unified category.
  - Automatically consolidate items into the candidate's primary existing category, eliminating duplicate sibling sections across all user profiles.
  - Deduplicate items within categories with case-insensitive and stemmed uniqueness.

### Plan 81.4: Universal Global Education Punctuation & Affiliation Normalization (`scripts/engine/resume-to-profile.js`, `local-resume-extractor.js`, `data/profiles/`)
- [ ] **Deterministic Global Education & Institution Normalizer (`cleanInstitutionAndDegree`):**
  - Implement a universal normalization pipeline in `resume-to-profile.js` and `local-resume-extractor.js`:
    - **Bracket & Parenthesis Hygiene:** Strip errant commas and whitespace right after opening brackets `\(\s*[,;\-\s]+` -> `(` and right before closing brackets `[,;\-\s]+\s*\)` -> `)`. Remove empty brackets `\(\s*\)`.
    - **Errant Pre-Keyword Comma Repair:** When a comma separates a proper name and an institutional designator due to OCR/LLM formatting (`([A-Za-z0-9]+),\s+(Institute|University|College|Academy|Polytechnic|Conservatory|School|Faculty|Hospital|Center)\b`), remove the errant comma (`$1 $2`) while preserving valid geographic commas (`University of Toronto, Toronto, ON`).
    - **Punctuation Stripping:** Remove trailing periods, stray dashes, and double commas.
    - **International Affiliated Collegiate Structure Support:** Preserve and format multi-tier affiliations cleanly:
      - India: `Kakatiya Institute of Technology & Science (Kakatiya University), Warangal, India`, `College of Engineering, Guindy (Anna University), Chennai, India`
      - US: `University of California, Berkeley (UC Berkeley), Berkeley, CA`, `Georgia Institute of Technology, Atlanta, GA`
      - UK: `Trinity College (University of Cambridge), Cambridge, UK`, `Imperial College London, London, UK`
      - Canada: `University of Toronto (Faculty of Applied Science & Engineering), Toronto, ON`, `McGill University, Montreal, QC`
      - Germany/Europe: `Technical University of Munich (TUM), Munich, Germany`, `ETH Zurich, Zurich, Switzerland`
      - Asia-Pacific/Australia: `National University of Singapore (NUS), Singapore`, `University of Melbourne, Melbourne, Australia`
- [ ] **Automated Self-Healing on Profile Hydration:**
  - Automatically run `cleanInstitutionAndDegree` whenever profiles are loaded or saved in `profile.js` and `tailor-engine.js`, self-healing any legacy formatting artifacts.
  - Sanitize active `master-profile.json` education and prune any rogue single-word sub-tokens from `confirmed-additions.json`.

### Plan 81.5: Empirical Multi-Domain & Multi-Country Verification Suite (`tests/test-phase81-global-hygiene-and-subsumption.test.js`)
- [ ] **Comprehensive Multi-Domain & Multi-Country Verification:**
  - **Persona 1: Healthcare / Clinical Nurse:**
    - JD requirements: `Intensive Care Unit (ICU)`, `Electronic Health Records (EHR)`, `Patient Triage & Care Delivery`.
    - Compound suppression: `Intensive Care Unit` extracted as unit; isolated `Care` and `Unit` 100% suppressed.
    - Subsumption: Candidate with `Pediatric ICU Nursing` satisfies `ICU` and `Intensive Care`.
  - **Persona 2: Finance / Senior Corporate Accountant:**
    - JD requirements: `Generally Accepted Accounting Principles (GAAP)`, `Financial Statement Analysis`, `General Ledger Reconciliation`.
    - Compound suppression: `Financial Statement Analysis` extracted as unit; isolated `Statement` and `Analysis` 100% suppressed.
    - Subsumption: Candidate with `GAAP Financial Reporting & SEC Filings` satisfies `GAAP` and `Financial Reporting`.
  - **Persona 3: Cloud & Software Engineer:**
    - JD requirements: `Amazon Web Services (AWS)`, `Continuous Integration / Continuous Deployment (CI/CD)`, `Spring Boot Microservices`.
    - Compound suppression: `Spring Boot` extracted as unit; isolated `Boot` 100% suppressed.
    - Subsumption: Candidate with `AWS Cloud Architecture & Solutions` satisfies `AWS`.
  - **Persona 4: Supply Chain & Operations Manager:**
    - JD requirements: `Supply Chain Optimization`, `Enterprise Resource Planning (ERP / SAP)`, `Lean Six Sigma`.
    - Compound suppression: `Supply Chain Optimization` extracted as unit; isolated `Chain` and `Optimization` 100% suppressed.
    - Subsumption: Candidate with `Lean Six Sigma Black Belt` satisfies `Six Sigma` and `Process Improvement`.
  - **Persona 5: Civil & Structural Design Engineer:**
    - JD requirements: `AutoCAD Civil 3D`, `Building Information Modeling (BIM)`, `Finite Element Analysis (FEA)`.
    - Compound suppression: `AutoCAD Civil 3D` extracted as unit; isolated `Design` and `Modeling` 100% suppressed.
    - Subsumption: Candidate with `AutoCAD Civil 3D Structural Modeling` satisfies `AutoCAD`.
  - **Dynamic Category Clustering Across Domains:** Verify that skills dynamically merge into candidate's existing categories without creating duplicate sibling rows for arbitrary domain taxonomies (Healthcare, Finance, Engineering, Operations, Tech).
  - **Global Education Sanitization:** Test messy real-world education formats from India, US, UK, Canada, Germany, Singapore, and Australia; verify clean, professional formatting output with zero OCR comma artifacts.
  - **Full Regression:** Run `npm run test:tailor` to ensure all 76+ existing tailor tests pass with 100% Truth-Lock compliance.

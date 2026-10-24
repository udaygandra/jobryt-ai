---
phase: 76
plan: 1
wave: 1
---

# Phase 76 Plan: AI-Assisted Semantic Competency Extraction & Pure Requirement Gating

## Objective
Replace blunt n-gram sliding-window text slicing with an intelligent, section-isolated semantic competency extraction architecture. When an AI API key is configured, use the LLM to cleanly extract authentic, role-relevant skills, technical tools, domain methodologies, and credentials directly from the job description. In both AI and deterministic fallback modes, strictly isolate skill extraction to designated requirement sections (`Qualifications`, `Requirements`, `Skills`, `What you bring`)—never extracting skills from marketing boilerplate ("About the job", "Being part of Air Canada", "Who we are") or employer perks ("What you get"). Clean stale cached tailoring records so Air Canada and Syntrace postings show 100% authentic skills.

## Context
- **Air Canada Posting Analysis**: Air Canada contains "About the job" ("Being part of Air Canada is to become part of an iconic Canadian symbol..."), "Responsibilities", "Qualifications", and "Diversity and Inclusion". Because "About the job" was parsed as `other`, and `other` was included in candidate keyphrase extraction, phrases like `become part`, `iconic Canadian symbol`, `varied stakeholders`, `Flight Operations Operational Excellence` were extracted and presented to the user.
- **Syntrace Posting Analysis**: Syntrace contains "About the job", "What you bring", "What you get", and "To apply". Because "What you get" was parsed into `required` along with "What you bring", phrases like `scaled companies`, `every part`, `real ownership`, and `exposure` were pushed as required skills to confirm.
- **Cache Persistence**: The user was seeing old cached tailored packages from `data/tailored/linkedin_jobs_li_4482436383/resume.json` that were generated before new filters took effect.

---

## Tasks

### Plan 76.1: Semantic Section Isolation & Pure Requirement Boundary Gating
- [ ] **Strict Boilerplate & Perks Classification (`scripts/engine/jd-analyzer.js`):**
  - Add `/^(?:about the job|about (?:us|our company|the company|air canada)|who we are|what we do|company overview)\b/i` directly to `SECTION_HEADERS.boilerplate`.
  - Add `/^(?:what you (?:get|will get)|what we offer|perks|compensation|benefits)\b/i` to `SECTION_HEADERS.boilerplate`.
  - Add `/^(?:to apply|how to apply|apply now)\b/i` to `SECTION_HEADERS.boilerplate`.
  - Ensure lines under these headers are NEVER extracted into `candidatePool` as skills.
- [ ] **Strict Skill Extraction Section Fence (`scripts/engine/jd-analyzer.js`):**
  - Restrict skill candidate extraction exclusively to `required`, `preferred`, and explicit technical responsibility items.
  - If a job description has identified `required` or `preferred` sections, DO NOT extract skills from `other` (unclassified narrative text). Only use `other` as a fallback when the job description is completely unsegmented/thin.

### Plan 76.2: AI-Assisted Semantic Skill Extractor with Resilient Fallback
- [ ] **LLM Competency Extractor (`scripts/engine/jd-analyzer.js` & `scripts/engine/llm-provider.js`):**
  - When an LLM provider key is available, call a fast, structured prompt (`extract-competencies.prompt`) asking the model to extract:
    1. Core Technical Skills & Tools (e.g. `SQL`, `Python`, `Power BI`, `Snowflake`, `Microsoft Fabric`, `DAX`, `Power Query`)
    2. Professional Certifications & Credentials (e.g. `Lean Six Sigma`, `PL-300`, `SnowPro Core`)
    3. Domain Methodologies (e.g. `Data Modeling`, `Process Improvement`, `Predictive Analysis`, `ETL Pipelines`)
    Strictly instructing the AI: *Never return company names, conversational fragments, adjectives, verbs, or soft clichés.*
  - When no LLM key is configured, fall back seamlessly to the enhanced deterministic extractor with strict syntactic filtering (discarding phrases containing verbs like `become`, `scaled`, `trust`, `builds`, `delivers`, `bring`, `send`, `ranked`).
- [ ] **Deterministic Grammar & Phrase Cleaner (`scripts/engine/jd-analyzer.js` & `scripts/engine/term-matcher.js`):**
  - Discard any candidate phrase whose first or last token is a participle or past-tense verb (`ranked`, `scaled`, `built`, `delivered`, `become`, `used`).
  - Discard company brand references (`Air Canada`, `Syntrace`, `Google`, `Microsoft` alone).

### Plan 76.3: Stale Cache Clearing & Tailored Schema Invalidation
- [ ] **Cache Version Bump (`scripts/engine/tailor-engine.js`):**
  - Bump cache schema or add a migration flag so all existing cached `resume.json` records that contain noisy unigrams or sentence fragments in `adjacent` or `missing` are automatically invalidated and recomputed on first view.
  - Provide a safe utility script or route hook to clear legacy cached packages from `data/tailored/`.

### Plan 76.4: Verification & Real-World Validation
- [ ] **Air Canada & Syntrace Real-World Fixtures (`tests/test-real-world-jd-cleanliness.test.js`):**
  - Test Air Canada posting:
    - Asserts 0 instances of `become part`, `iconic Canadian symbol`, `varied stakeholders`, `Flight Operations Operational Excellence`, `Operational`.
    - Asserts presence of authentic skills: `SQL`, `Power BI`, `Snowflake`, `Python`, `DAX`, `Power Query`, `Microsoft Fabric`, `Lean Six Sigma`.
  - Test Syntrace posting:
    - Asserts 0 instances of `scaled companies`, `every part`, `users trust`, `security part`, `real ownership`, `exposure`, `now hiring`, `Clear`.
    - Asserts presence of authentic skills: `SQL`, `Python`, `Data Analysis`.
- [ ] **Full Test Suite & Matrix Stability:**
  - Run `node --test tests/test-real-world-jd-cleanliness.test.js`.
  - Run `npm run test:tailor`.
  - Run `npm test`.

---

## Success Criteria
- [ ] Zero company promotional/marketing text (`iconic Canadian symbol`, `ranked best Airline`) appears as a skill.
- [ ] Zero company perks or offering text (`scaled companies`, `every part`, `real ownership`) appears as a required skill.
- [ ] Zero conversational fragments (`become part`, `users trust`, `decisions analyzing`) appear as skills.
- [ ] Air Canada and Syntrace display only genuine, role-relevant tools, languages, and methodologies.
- [ ] 100% full test suite pass rate across the repository.

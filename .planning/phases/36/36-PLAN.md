# Phase 36: Aggregator-Grade Job Ingestion & Complete Evaluation Architecture

## Objective
Re-architect the job scanning pipeline to match top industry job aggregator architecture (Google Jobs, LinkedIn, Indeed):
1. **Separate Candidate Retrieval (Recall) from Evaluation (Precision)** so boards like Indeed, USAJOBS, Dice, ArbeitNow, Jobicy, Remotive, and Himalayas are not prematurely discarded by brittle crawler gates before evaluation.
2. **Guarantee Complete Evaluation**: Every job retrieved for the user's preferences is completely analyzed by the scoring model (skills, experience, location, role alignment) rather than being blindly rejected.
3. **Zero Hardcoded Mappings**: Eliminate artificial, hardcoded title-mapping rules in favor of generalized token stemming, semantic relevance, and dynamic profile-to-job matching.
4. **Preserve All Settings & Filters**: All user preferences configured in Settings (target roles, target locations, country scope, workplace mode, commute radius, score threshold, freshness) remain 100% authoritative and respected.

---

## Architectural Comparison: Legacy vs. Aggregator-Grade

| Component | Legacy Pipeline (Brittle) | Aggregator-Grade Pipeline (Phase 36) |
| :--- | :--- | :--- |
| **Board Connectors** | Ran strict binary `isJobRoleRelevant` regex drops *inside* each fetch adapter, discarding 70%+ of valid results before ingestion. | **Recall Phase**: Connectors ingest all listings matching the search query parameters (`role`, `location`) into the evaluation pool. |
| **Title Relevance** | Binary gate: exact string or instant drop to 0. | **Continuous Relevance Gradient**: Title token/stem similarity (100% exact, 75–85% domain-aligned, proportional score). Zero hardcoding. |
| **Seniority Evaluation** | Mid-senior candidate targeting IC had "Lead" or "Senior" roles hard-capped at 45% (automatic rejection). | **Continuous Seniority Curve**: Senior = 75–80% (stretch match), Lead = 65–70% (progression match). Full evaluation completed before applying thresholds. |
| **Snippet / Excerpt Handling** | Short descriptions (< 50 words) penalized with 38% skills floor because 15 bullet points were missing. | **Context-Aware Evaluation**: Brief excerpts scored on role relevance, core domain, and profile compatibility without artificial floor drops. |
| **Deduplication** | Missing company name defaulted to `"Remote Employer"`, creating signature collisions that permanently dropped distinct jobs. | **Clean Entity Dedup**: Deduplication signatures use canonical job IDs and clean URLs; generic placeholder company names do not collide distinct jobs. |
| **Settings Filters** | Prematurely dropped in multiple uncoordinated places. | **Preserved and Unified**: Evaluated holistically, with settings score threshold (`score_threshold`) filtering fully-evaluated jobs. |

---

## Plan 36.1: Connectors & Ingestion Architecture (Recall Phase)
**Goal:** Align board connectors with aggregator retrieval architecture so all listings matching the candidate's search criteria enter the evaluation stream.

### Tasks:
1. **Connector Ingestion Alignment (`scripts/engine/fetch-all-boards.js`):**
   - Ensure connectors for Indeed, USAJOBS, Dice, ArbeitNow, Jobicy, Remotive, Himalayas, Adzuna, and LinkedIn pass all listings retrieved for the query role and location into `allFetchedJobs`.
   - Prevent premature binary drop gates inside the fetch functions; allow the evaluation engine to evaluate relevance.
2. **Universal Location Ingestion Normalization (`scripts/core/geo-helper.js`):**
   - In `isJobLocationEligible()`, accept postings with country-wide or province-wide designations (`"Canada"`, `"United States"`, `"Ontario"`) when the candidate resides in that country/province, avoiding false geographic drop-offs.
3. **Placeholder-Safe Deduplication (`src/routes/pipeline.js`):**
   - If company name is a known placeholder (`'employer'`, `'remote employer'`, `'tech employer'`, `'unknown'`, `'company'`), bypass fuzzy `comp_X_tit_Y` collision logic and rely on URL and job ID uniqueness.

---

## Plan 36.2: Universal Semantic Evaluation & Scoring Calibration (Precision Phase)
**Goal:** Guarantee complete evaluation for every candidate job across skills, seniority, location, and role alignment without hardcoding or arbitrary cliff penalties.

### Tasks:
1. **Dynamic Generalized Title Similarity (`scripts/engine/node-logic.js` & `scripts/core/geo-helper.js`):**
   - Compute title relevance dynamically using token stemming and domain overlap (zero hardcoded title dictionaries).
   - Core domain matches score on a fair scale (75%–90%) rather than binary 0%.
2. **Continuous Seniority Fit Calibration (`scripts/engine/node-logic.js` & `scripts/engine/scoring-v2.js`):**
   - Replace the binary 45% hard-cap with a smooth seniority curve:
     - Exact level: 85%–95%
     - Senior stretch: 75%–85%
     - Lead / Staff: 65%–75%
     - Reserve hard disqualification ($\le 45\%$) strictly for Executive/C-suite roles when candidate targets individual contributor roles.
3. **Snippet-Aware Heuristic & LLM Scoring (`scripts/engine/node-logic.js`):**
   - When job description is brief (< 200 words), evaluate role compatibility and domain fit without penalizing for unlisted bullet points.
   - Ensure `should_apply` and `score` accurately reflect true candidate suitability.
4. **Settings Filter Enforcement (`src/routes/pipeline.js`):**
   - Keep user settings (`score_threshold`, `freshness_hours`, `work_type`, `locations`, `country_scope`) strictly enforced at the gate of the final qualified queue.

---

## Plan 36.3: Multi-Board Yield Benchmark & Regression Verification
**Goal:** Empirically prove that all job boards deliver a healthy count of top-tier evaluated opportunities without regressions.

### Tasks:
1. **Build Multi-Board Ingestion & Yield Benchmark Test (`tests/benchmark-pipeline-yield.test.js`):**
   - Validate mock listings across Indeed, USAJOBS, Dice, ArbeitNow, Jobicy, Remotive, and Himalayas.
   - Assert that candidate jobs from each board are completely evaluated, receive objective scores, and appear in `qualifiedCount` when meeting threshold.
   - Assert that no false deduplication collisions occur for placeholder companies.
2. **Execute Full Test Suite (`npm test`):**
   - Verify that all 23 end-to-end tests, 16 unit tests, and multi-country matrix tests continue to pass 100%.

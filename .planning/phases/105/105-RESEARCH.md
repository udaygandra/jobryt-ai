# Phase 105 Research: Concept-Level Taxonomy Matching, Verb Policy, Bullet-Only Coverage, Context-First Ordering & Non-Resume Gates

## 1. Root-Cause Diagnosis (CDC Durham Regression Fixture)
Observed on `database analyst • Community Development Council Durham` (Job Bank #3700216, NOC 21223):

1. **Defect 10 (Literal String Matching -> False Gaps & Split Telemetry):**
   - `tailor-gap-classifier.js` uses `satisfiesSkillSubsumption()` (literal substring/word-boundary matching), so generic taxonomy labels (`Spreadsheet`, `Computer programming`, `MS Office`, `Database management`, `Mapping and data visualization software`) fail to match `Excel`, `Python`, `Microsoft Office Suite`, `SQL Server`/`BigQuery`, and `Power BI`.
   - Meanwhile, `keyword-coverage.js` uses a small `SYNONYMS` list and `tailor-drafter.js` maps some terms, causing the exact same term (`Mapping and data visualization software`, `Spreadsheet`, `Database management`) to appear simultaneously under **Matched Competencies** and **Role Gaps to Confirm** (`+ Confirm & Add`).
2. **Defect 11 (Ungrounded & Inflating Verb Swaps):**
   - `Performed` -> `Executed` fired without a matching JD verb or inflated/altered meaning while still being labeled `"Reformulated with JD terminology"`.
   - `Created` -> `Architected` inflated seniority (`Architected` is an inflating verb not present in the source bullet or JD).
   - `tailor-diff.js` marks any non-identical bullet as `reformulated` even when no JD term was introduced (e.g., cadence normalization or ungrounded verb swap).
3. **Defect 12 & 13 (Summary Repetition, Slot Labels, JD Title Leak & Summary-Driven Coverage):**
   - Cached/LLM or summary-synthesized output repeated tools (`SQL / Database development, SQL, T-SQL`), leaked prior slot labels (`spreadsheet & quantitative modeling`), and ended with `aligned with Data Analyst, Database Analyst priorities`.
   - `computeKeywordCoverage()` counted matches inside `tailoredResume.summary`, inflating coverage (`14% -> 43%`) via summary text rather than verified bullet evidence.
4. **Context-First Ordering Violation:**
   - In Role 2 (`Fraud Analytics`) and Role 3 (`Healthcare Data Analytics`), the project/domain-defining bullet was pushed to #3/#4 while a tactical bullet was promoted to #1.
5. **Non-Resume Screening Items:**
   - `Criminal record check`, `Sitting`, `Work under pressure`, `Tight deadlines`, `English or French`, and `Canadian citizen / permanent resident` were not separated into a `"confirm before applying"` checklist.

## 2. Architectural Design (Zero-Hardcoding, Pluggable Taxonomies)
- **Pluggable Taxonomy Layer (`data/taxonomies/{noc,onet,esco}.json` + `scripts/core/taxonomy-resolver.js`):**
  - Country adapters in `data/config/locales.json` declare `taxonomy: "NOC" | "ONET" | "ESCO"` (default fallback across all loaded taxonomies + optional LLM resolver).
  - Each taxonomy file maps canonical `conceptId` entries to generic category labels and concrete tools/concepts.
  - `matchConceptToProfileEvidence(term, profile, taxonomy, llmResolver)` returns `{ conceptId, status: 'matched' | 'partial' | 'gap', evidencedBy: [...] }`.
- **Verb Policy (`voice-dna.js` + `tailor-drafter.js` + `tailor-diff.js`):**
  - Explicit `INFLATING_VERBS` guard (`architected`, `spearheaded`, `orchestrated`, `pioneered`) banned unless present in source bullet.
  - Verb swaps require an explicit same-seniority JD verb; `tailor-diff.js` marks `reformulated` only when a verified JD term was introduced.
- **Bullet-Only Coverage (`keyword-coverage.js`):**
  - `computeKeywordCoverage()` evaluates evidence strictly from `experience[].bullets` (and optionally `certifications`), never from `summary`.
- **Context-First Role Ordering (`tailor-drafter.js`):**
  - Identify the role's project/domain context bullet (explicit role/platform/domain introducer or index `0` when it defines the project/domain) and lock it at index `0`.
- **Non-Resume Gates (`jd-analyzer.js` + `jobs.js` + `opportunities.js`):**
  - Segment `Security and safety`, `Work conditions and physical capabilities`, `Personal suitability`, `Screening questions`, `Who can apply`, and `Languages` into `non_resume_gates` (`confirm_before_applying`), excluded from keywords and resume gaps.

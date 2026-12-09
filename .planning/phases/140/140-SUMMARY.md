# Phase 140 Summary: 27-Run Multi-Market Empirical Audit & Universal ATS Tailoring Overhaul

**Status**: ✅ Complete & Verified  
**Completed**: 2026-12-03  

## Empirical Audit Scope (27 End-to-End Runs)
Audited tailoring output end-to-end across **22 diverse live pending jobs** (15 LinkedIn Full-Stack/Backend/Frontend/Java/AI roles, thin JD fixture, 4 Canada Job Bank postings, and lower/moderate-fit postings against `data/profiles/master-profile.json`) plus **5 global non-tech & entry-level personas** spanning US, Canada, UK, Germany, and Singapore:
1. US 0-Year Entry CS New Grad (projects-only experience)
2. UK NHS Band 6 Critical Care / ICU Registered Nurse (inline paragraph JD)
3. US Senior Accountant / CPA (`US GAAP`, `ASC 606`, `SOX 404`, `SAP FICO`)
4. Germany Industrial Maintenance Electrician (`Siemens S7 PLC`, `SCADA`, `480V 3-phase VFD`, `Lockout/Tagout`)
5. Singapore APAC Supply Chain Planner (`SAP S/4HANA`, `S&OP`, `Inventory Optimization`)

## Key Universal Fixes Implemented

### 1. Strict Directional Subsumption, Taxonomy Locks & Clean Gap Classification
- **[`scripts/core/taxonomy-resolver.js`](../../../scripts/core/taxonomy-resolver.js)**: Blocked `partial_label` sibling-tool inflation (`Python`/`Linux` no longer falsely inherit `Spring Boot`/`AWS` evidence) and tightened Pass 2 `token_affinity` to require full non-generic token alignment (stopping `Automated Testing Equipment` from matching `Automated Testing`).
- **[`scripts/engine/tailor-gap-classifier.js`](../../../scripts/engine/tailor-gap-classifier.js)**:
  - Normalized UK/US spellings (`modelling`→`modeling`, `-isation`, `-ised`, `-our`) and plural tool nouns (including `containers`→`container`).
  - Added directional `GENERIC_SKILL_QUALIFIER_WORDS` checks in `satisfiesSkillSubsumption()` (`React` no longer absorbs `React Native`; `AWS` no longer absorbs `AWS Lambda`/`CDK`; while `RN` satisfies `Active RN`, `Epic` satisfies `Epic EHR`, and `PLC Programming` satisfies `PLC Troubleshooting`).
  - Preserved official NOC/O*NET/ESCO `exact` taxonomy umbrella labels atomically before boolean splitting.
  - Added universal `SKILL_SYNONYM_GROUPS` (`OAuth`↔`OAuth2`, `MVC`, `OOP`, `WCAG`, `SAP S/4HANA`↔`SAP ERP`, `LOTO`↔`Lockout/Tagout`), `HTML5`+`CSS3`→`HTML/CSS`, `&`-safe `suppressHalfWords` (`S&OP` no longer leaks `OP`), and `ACRONYM_TWINS` deduplication.
- **[`scripts/engine/requirement-extractor.js`](../../../scripts/engine/requirement-extractor.js), [`canonical-skill-registry.js`](../../../scripts/engine/canonical-skill-registry.js), [`term-matcher.js`](../../../scripts/engine/term-matcher.js)**: Split inline paragraph headers (`Essential:`, `Desirable:`, `Requirements:`, etc.) and EEO/perk footers (`Annual leave`, `NHS pension`, `401(k)`, `Equal Opportunity Employer`), protected `Lockout/Tagout`, and purged FDIC/hardware/logistics/infinitive/standalone-verb noise universally.

### 2. Plain-Text LLM Summaries, Summary Grammar & Core-Salience Promotion
- **[`scripts/engine/llm-provider.js`](../../../scripts/engine/llm-provider.js) & [`scripts/engine/tailor-drafter.js`](../../../scripts/engine/tailor-drafter.js)**:
  - Added `responseFormat: 'text'` (`text/plain`) for summary, cover letter, and custom Q&A generation plus defensive `unwrapPlainTextLlmResponse()` JSON unwrapping.
  - Upgraded `synthesizeEvidenceTracedSummaryPillars()` to anchor in matched JD requirements, fall back to `projects` for 0-year graduates, preserve trailing `%`/impact metrics, and repair two-item comma splices.
  - Narrowed `CONTEXT_DEFINING_RE` (requiring true charter phrasing instead of mundane nouns) and added 2.5x core title/stack salience weights in `scoreBulletRelevance()`.
  - Updated `verifyBulletRewriteTruth()` to exclude software/standard version tokens (`Vue 3`, `MVC 3`, `SOX 404`, `3-phase`), inspect `roleSiblingCorpus` for spelling alignment, allow clean `REWRITE_MODIFIER_ALLOWLIST` terms, and support regional geography hints in `verifyProseGrounding()`.
  - Added Hard No-Op + JD-vocabulary value gating before persisting `rewriteMeta`, plus `+1.2` coverage-lift priority in `selectRewriteCandidates()`.
- **[`scripts/engine/tailor-diff.js`](../../../scripts/engine/tailor-diff.js)**: Added normalized identity checks and JD title/requirements/description vocabulary alignment so synonym swaps never mislabel as `reformulated`.
- **[`scripts/engine/title-guard.js`](../../../scripts/engine/title-guard.js), [`llm-state-manager.js`](../../../scripts/engine/llm-state-manager.js), [`fetch-all-boards.js`](../../../scripts/engine/fetch-all-boards.js)**: Stripped unverified tools/workplace noise (`Python`, `Remote`, `Mac Expert`) from headlines while recognizing domain equivalence, propagated model-wide `500`/`503`/`404` cooldowns once across the pool, and gated `[Multi-Board Ingestion]` module-load logging behind `require.main === module`.

## Verification Results
- **15 / 15 QA Regression Suites Passed (`exit code 0`)**:
  - `node tests/test-phase140-universal-20job-ats-overhaul.test.js` (5/5 multi-domain test groups)
  - `tests/test-phase139` through `tests/test-phase129`, `tests/test-phase115.js`, `tests/test-phase116.js`, and `tests/test-phase105-concept-matching-and-gates.test.js`
- **Live Docker Container (`jobryt-ai-web-1`) + 27-Run Benchmark**:
  - `22/22` live pending jobs tailored end-to-end (`19/22` live Gemini summaries + `3/22` clean deterministic fallback during transient Gemini 503/429 spikes; `0` raw JSON leaks, `0` truncated/malformed summaries, `0` noisy `Missing Skills`, `0` dirty headlines, `0` no-op `reformulated` bullets).
  - `5/5` global non-tech & entry personas passed (`US 0-Yr CS New Grad`, `UK NHS Band 6 ICU Nurse` promoting the `25%` Epic EHR bullet to `#1`, `US Senior CPA`, `Germany Electrician`, `Singapore Supply Chain Planner`).
  - Confirmed `So Jobs` with cleared `confirmed_skills` classifies `Python` into `gap` (`pythonInGap: true`, `pythonInExisting: false`), `Kake` headline renders `Senior Backend Engineer (TypeScript & C#)`, and `data/profiles/master-profile.json` remains untouched (`git status --short` empty).

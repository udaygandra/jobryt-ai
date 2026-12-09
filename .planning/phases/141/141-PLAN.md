---
phase: 141
plan: 1
wave: 1
---

# Plan 141.1: Zero-Sample-Bias Global Universalization, Multi-Step Skill-Confirm State Preservation & 25+ Job Full-Lifecycle E2E Verification

## Objective
1. Eliminate every sample-driven mini-list and tech-skewed gap remaining after Phase 140 so JobRyt AI works identically across **20+ countries**, **all career levels**, and **all 12+ global job families**.
2. Fix the multi-step state-overwrite bug in `src/routes/jobs.js` where clicking `+ Add Skill` / `+ Add All Evidenced` (`skipLlm: true`) overwrote the live LLM `tailored_summary` and `tailored_experience` (causing approved bullet rewrites to revert to verbatim `bText` during `.docx`/`.pdf` export).
3. Verify **25+ jobs end-to-end** (`20+` live pending jobs + `10` global non-tech personas in unit/integration + `5` live non-tech personas) across the **complete 5-step interactive user journey**: Tailor -> Click `+ Add Skill` / `+ Add All` / `Undo` -> Approve/Deny/Edit Rewritten Responsibilities & Summary -> Build & Verify `.docx`/`.pdf` Artifacts.

## Audit Findings Addressed in Phase 141
1. **18-City `GEO_REGION_HINTS` & 6-Place Headline Regex**: Replace hardcoded city/country lists in `tailor-drafter.js` (`lines 1232–1238`) and `title-guard.js` (`line 173`) with dynamic lookups from `scripts/core/geo-helper.js` (`data/config/geo-hierarchy.json`).
2. **5-Profession Array & `engineer -> software_builder` in `title-guard.js`**: Replace `['nurse', 'pharmacist', 'physician', 'accountant', 'electrician']` (`line 261`), bare `engineer -> software_builder` (`line 186`), and `'full stack'` (`line 297`) with an algorithmic **Modifier-Dependent vs. Self-Identifying Head-Noun Classifier**, cross-country title synonyms, software-scoped builder matching (protecting Civil/Mechanical/Electrical/Chemical Engineers), and token-subset redundancy removal.
3. **Non-Tech Truth-Gate Rejections (`Band 6`, `Troubleshot`→`Troubleshooting`, `IFRS 16`, `OSHA 30`, `K-12`, `480V`)**: Generalize `stripVersionAndStandardTokens()` structurally across both `verifyBulletRewriteTruth()` and `verifyProseGrounding()`, allow target `job.title` numbers on cover letters, add irregular English past-tense verb lemmatization in `stemToken()`, and allow `GENERIC_SKILL_QUALIFIER_WORDS` + expanded multi-domain `REWRITE_MODIFIER_ALLOWLIST` in `verifyProseGrounding()`.
4. **One-Off `Lockout/Tagout` & US/UK-Only Benefits Footers**: Protect all tight `<Acronym>/<Acronym>` and paired unspaced slash compounds (`Med/Surg`, `Medical/Surgical`, `OB/GYN`, `AP/AR`, `Shipping/Receiving`, `Import/Export`, `QA/QC`, `GMP/GLP`, `AML/KYC`) and strip statutory benefit/EEO footers across 20+ countries (`Superannuation`, `RRSP`, `WSIB`, `Urlaubstage`, `13th month`, `Tarifvertrag`, `mutuelle`, `EPF`, `CPF`, `Gratuity`, `Annual Wage Supplement`, `Flight allowance`, `Vale-refeição`, `FGTS`, `401(k)/403(b)`).
5. **Global English Orthography & Algorithmic Initialisms**: Add shared `normalizeGlobalEnglishSpelling()` (clinical `paed-/anaesth-/haem-/orthopaed-/gynaec-/oesoph-`, `-isation/-ising/-ised`, `-yse/-ysing`, `-our`, `-re`, `-ogue`, `licence/defence/practise`, `aluminium`, `tyre`, doubled-`l` stems) and `isInitialismOf(shortAcronym, longPhrase)` (`CAPA`, `IEP`, `GMP`, `KYC`, `HVAC`, `KPI`).
6. **12-Industry Taxonomies & Umbrella Satisfaction**: Expand `onet.json`, `esco.json`, `noc.json`, and `CONCRETE_UMBRELLA_SATISFACTION` across Healthcare, Pharma/Lab, Finance/Accounting, Legal, Education, HR/Payroll, Marketing/Creative, Construction/Civil, Skilled Trades, Supply Chain, Hospitality/Retail, and Software/Data.
7. **Multi-Step `+ Add Skill` State Wipe Bug (`src/routes/jobs.js`)**:
   - On `hasConfirmationChange && effectiveSkipLlm` (`lines 492–495, 584–601`), preserve `prevJson.tailored_summary` (when `prevJson?.section_status?.summary?.mode === 'llm'` and `!forceReTailor`) and `prevJson.tailored_experience` (so LLM bullet rewrites stay aligned with `prevJson.tailoring_diff`), while refreshing `tailoring_diff.skillsDiff.promotedSkills` from the newly updated `finalApp.categorizedSkills`.
   - In `handleBuildArtifacts` (`line 1131`), resolve approved `reformulated` bullets via `customText || bDiff.tailoredText || bText` so approved rewrites ALWAYS render into `.docx`/`.pdf` even after multiple skill confirmations/undos.

## Context
- `GEMINI.md`
- `scripts/core/geo-helper.js`, `data/config/geo-hierarchy.json`
- `scripts/engine/title-guard.js`, `scripts/engine/tailor-drafter.js`, `src/routes/jobs.js`
- `scripts/engine/tailor-gap-classifier.js`, `scripts/engine/requirement-extractor.js`, `scripts/engine/canonical-skill-registry.js`, `scripts/engine/term-matcher.js`
- `scripts/core/taxonomy-resolver.js`, `data/taxonomies/noc.json`, `data/taxonomies/onet.json`, `data/taxonomies/esco.json`

## Tasks

<task type="auto">
  <name>Task 1: Dynamic Global Geo Grounding, All-Profession Identity Matcher & Global Orthography / Initialism Algorithms</name>
  <files>scripts/core/geo-helper.js, scripts/engine/title-guard.js, scripts/engine/tailor-gap-classifier.js, scripts/core/taxonomy-resolver.js</files>
  <action>
    - Export `expandLocationHierarchyTokens(locStrings)` and `isLocationOrScheduleTag(tag)` from `scripts/core/geo-helper.js` backed directly by `loadGeoHierarchy()` (`cities`, `countryRegions`, `countryTokens`, `SUPPORTED_COUNTRIES`) plus universal shift/contract tags (`Night Shift`, `Rotating`, `12hr`, `Per Diem`, `PRN`, `FTC`, `Temp`, `Union`, `Bilingual`, `Band/Grade/Level`). Remove `GEO_REGION_HINTS` from `tailor-drafter.js` and the 6-country parenthetical regex from `title-guard.js`.
    - Refactor `scripts/engine/title-guard.js` with an algorithmic **Modifier-Dependent vs. Self-Identifying Head-Noun Classifier**, cross-country occupation synonyms (`lawyer`↔`attorney`↔`solicitor`, `physiotherapist`↔`physical therapist`, `teacher`↔`educator`↔`instructor`, `millwright`↔`industrial mechanic`, `accountant`↔`cpa`↔`chartered accountant`), software-scoped `software_builder` normalization (keeping `Civil/Mechanical/Electrical/Chemical Engineer` separate), and domain-agnostic token-subset redundancy cleanup.
    - Add shared `normalizeGlobalEnglishSpelling(str)` and algorithmic `isInitialismOf(shortAcronym, longPhrase)` in `tailor-gap-classifier.js` & `taxonomy-resolver.js`.
  </action>
  <verify>node tests/test-phase141-universal-global-all-professions.test.js</verify>
  <done>Global cities expand dynamically across 20+ countries; all professions resolve verified headlines cleanly; Commonwealth/US spellings and arbitrary initialisms match algorithmically.</done>
</task>

<task type="auto">
  <name>Task 2: 12-Industry Taxonomies, 20-Country Statutory Stripping, Universal Truth Gates & Multi-Step Skill-Add State Preservation</name>
  <files>data/taxonomies/noc.json, data/taxonomies/onet.json, data/taxonomies/esco.json, scripts/engine/tailor-gap-classifier.js, scripts/engine/requirement-extractor.js, scripts/engine/canonical-skill-registry.js, scripts/engine/term-matcher.js, scripts/engine/tailor-drafter.js, src/routes/jobs.js</files>
  <action>
    - Expand `onet.json`, `esco.json`, `noc.json`, and `CONCRETE_UMBRELLA_SATISFACTION` across all 12 global job families (Healthcare, Pharma/Lab, Finance/Accounting, Legal, Education, HR/Payroll, Marketing/Creative, Construction/Civil, Skilled Trades, Supply Chain, Hospitality/Retail, Software/Data).
    - Protect tight `<Acronym>/<Acronym>` and paired unspaced slash compounds (`Med/Surg`, `Medical/Surgical`, `Labor/Delivery`, `OB/GYN`, `AP/AR`, `Shipping/Receiving`, `Import/Export`, `Heating/Cooling`, `Lockout/Tagout`, `QA/QC`, `GMP/GLP`, `AML/KYC`) and strip statutory benefits/EEO footers across 20+ countries (`Superannuation`, `RRSP`, `WSIB`, `Urlaubstage`, `13th month`, `Tarifvertrag`, `mutuelle`, `EPF`, `CPF`, `Gratuity`, `Annual Wage Supplement`, `Flight allowance`, `Vale-refeição`, `FGTS`, `401(k)/403(b)`).
    - Generalize `stripVersionAndStandardTokens()` structurally across both `verifyBulletRewriteTruth()` and `verifyProseGrounding()` (`IFRS 16`, `OSHA 30`, `NFPA 70E`, `IATF 16949`, `USP 797`, `K-12`, `Band 6`, `Series 7`, `480V`, `50Hz`, `12-bed`, plus `job.title` numbers on cover letters), add irregular past-tense verb lemmatization in `stemToken()` (`troubleshot`, `taught`, `built`, `led`, `sold`, `wrote`, `oversaw`, `ran`, `drove`, `dealt`, `held`, `kept`, `won`, `paid`), and allow `GENERIC_SKILL_QUALIFIER_WORDS` + expanded multi-domain `REWRITE_MODIFIER_ALLOWLIST` in `verifyProseGrounding()`.
    - Fix `src/routes/jobs.js` multi-step preservation:
      1. When `hasConfirmationChange && effectiveSkipLlm`, preserve `prevJson.tailored_summary` (if `prevJson?.section_status?.summary?.mode === 'llm'` or `prevJson?.tailored_summary` exists) and `prevJson.tailored_experience` (keeping bullet rewrites aligned with `prevJson.tailoring_diff`), while updating `categorizedSkills` and `tailoring_diff.skillsDiff.promotedSkills`.
      2. In `handleBuildArtifacts` (`line 1131`), use `customText || bDiff.tailoredText || bText` when `isApproved === true` on `reformulated` bullets so approved rewrites always export into `.docx`/`.pdf` after skill confirmations.
  </action>
  <verify>node tests/test-phase141-universal-global-all-professions.test.js</verify>
  <done>Zero false Truth-Gate reverts across non-tech codes/verbs; 12-industry umbrellas & 20-country perk stripping pass; clicking `+ Add Skill` / `+ Add All` / `Undo` preserves LLM summary & bullet rewrites through `.docx`/`.pdf` export.</done>
</task>

<task type="auto">
  <name>Task 3: 10-Persona Global Suite, All 16 QA Suites & 25+ Job Full-Lifecycle Interactive E2E Verification</name>
  <files>tests/test-phase141-universal-global-all-professions.test.js, .planning/phases/141/141-SUMMARY.md, .planning/STATE.md</files>
  <action>
    - Create `tests/test-phase141-universal-global-all-professions.test.js` verifying:
      1. 10 non-tech & cross-market global personas (AU Paediatric Nurse, UK Solicitor, US Special Ed Teacher, CA Civil Engineer, DE HVAC Plumber, CH IFRS Auditor, IN HR Partner, IE Pharma QC Scientist, UAE Hospitality Lead, BR Marketing Manager).
      2. Full HTTP lifecycle test (`POST /api/jobs/apply` -> `+ Add Skill` -> `+ Add All Evidenced` -> `Undo` -> `POST /api/jobs/reformulations` approve/deny/edit bullet & custom summary -> `POST /api/jobs/build-artifacts` `.docx`/`.pdf` verification) proving LLM summary + approved `tailoredText` + confirmed skills survive into final artifacts while denied rewrites revert to `originalText`.
    - Run all **16 QA regression suites** (`141`..`129`, `115`, `116`, `105`) and confirm `16/16` exit `0`.
    - Restart `jobryt-ai-web-1` and execute a **25+ Job Full-Lifecycle Interactive E2E Benchmark** (`20+` diverse live pending jobs + `5` global non-tech personas = `25+` jobs in isolated `os.tmpdir()` `DATA_DIR` with live Gemini pool), testing EVERY job through all 5 interactive stages:
      - Stage 1: Initial `POST /api/jobs/apply` (`forceReTailor: true`) — verify skill buckets, headline, `#1` promoted bullet, LLM/grounded summary, and non-noop rewrites + dual `movedUp` + `reformulated` flags.
      - Stage 2: Click `+ Add Skill` & `+ Add All Evidenced` (`POST /api/jobs/apply` with `confirmedSkills`, `skipLlm: true`) + `Undo` (`unconfirmSkill`) — verify 1-for-1 bucket math, category routing, score/coverage lift, AND zero wipe of LLM `tailored_summary`, `cover_letter`, or `reformulated` rewrites.
      - Stage 3: Approve/Deny/Edit Responsibility Rewrites (`POST /api/jobs/reformulations` with `approvedReformulations` + `customReformulations`) — verify approved rewrites, denied originals, and custom bullet edits persist cleanly.
      - Stage 4: Inline Summary Edit (`POST /api/jobs/reformulations` with `customSummary`) — verify custom summary persists across subsequent skill confirmations.
      - Stage 5: Final Artifact Generation (`POST /api/jobs/build-artifacts`) — verify `.docx` & `.pdf` resume + cover letter files build (`>0` bytes) with exact approved rewrites, confirmed skills, and summary, and verify `git status --short data/profiles/master-profile.json` is empty.
  </action>
  <verify>node tests/test-phase141-universal-global-all-professions.test.js</verify>
  <done>All 16 QA suites exit 0, all 25+ live E2E multi-step lifecycle runs pass Stages 1–5 with zero regressions, and `141-SUMMARY.md` + `STATE.md` are finalized.</done>
</task>

## Success Criteria
- [x] `GEO_REGION_HINTS` and hardcoded city/country headline regexes are replaced by dynamic `geo-helper.js` (`geo-hierarchy.json`) lookups across 20+ countries.
- [x] `title-guard.js`, `normalizeGlobalEnglishSpelling()`, `isInitialismOf()`, 12-industry taxonomies, 20-country benefit stripping, and generalized Truth Gates (`Band 6`, `IFRS 16`, `OSHA 30`, `K-12`, `480V`, irregular verbs) pass across all 10 global non-tech personas.
- [x] Clicking `+ Add Skill` / `+ Add All Evidenced` / `Undo` never overwrites live LLM `tailored_summary` or `tailored_experience`, and `handleBuildArtifacts` always exports `customText || bDiff.tailoredText` for approved rewrites.
- [x] 25+ jobs (`20+` live pending + `5` global non-tech personas) pass the full 5-stage interactive E2E flow (Tailor -> Add/Undo Skills -> Approve/Deny/Edit Bullets -> Edit Summary -> Build `.docx`/`.pdf`), and all 16 QA suites exit 0.

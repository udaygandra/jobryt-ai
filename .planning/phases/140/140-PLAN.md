---
phase: 140
plan: 1
wave: 1
---

# Plan 140.1: Universal 20+ Job Empirical Audit Fixes — Strict Directional Subsumption, Resume-Weight Gap Filtering, Plain-Text LLM Summaries, Core-Salience Bullet Promotion & Zero-No-Op Rewrites

## Empirical Audit Context (22 Live Pending Jobs + 5 Global Multi-Industry / Multi-Level Personas = 27 E2E Runs)
1. **False Skill Inflation**: Downward subsumption (`React` -> `React Native`, `AWS` -> `AWS Lambda`/`CDK`/`SQS`/`SNS`) and `taxonomy-resolver.js` `partial_label` tool-to-tool leaks (`Python`/`Linux` matched via `Spring Boot`/`AWS`; `Automated Testing Equipment` via `0.6` affinity).
2. **100% Live Gemini Summary Rejection**: `llm-provider.js` forced `application/json` even on plain-text summary/cover/Q&A requests (`sum=deterministic:invalid_shape` on 22/22 jobs); deterministic fallback truncated comma lists & trailing metrics and ignored JD-matched requirements.
3. **Inline Paragraph JDs & Gap Noise**: Single-paragraph JDs extracted `0` skills (`Entry Grad`, `NHS ICU RN`); `Missing Skills` leaked EEO/perks/banking/hardware/infinitive fragments (`FDIC`, `Equal Opportunity Employer`, `CEGEP`, `Adhere`, `tool stipend`) and candidate-owned synonyms (`OAuth` vs `OAuth2`, `HTML/CSS` vs `HTML5/CSS3`, `Web Accessibility` vs `WCAG`, `Containers` vs `Docker`/`Kubernetes`, `Data Modelling`, `SAP ERP` vs `SAP S/4HANA`, `PLC Troubleshooting`), while `Lockout/Tagout` & `S&OP` split imperfectly.
4. **Bullet Promotion & Rewrite Quality**: `CONTEXT_DEFINING_RE` pinned mundane nouns (`ward`, `platform`, `store`); flat keyword scoring elevated OWASP/IBM MQ over core title/stack bullets; `[ClaimCheck]` false-reverted version numbers (`Vue 3`), sibling tools, and standard architectural words; no-op rewrites appeared as `reformulated` with `0%` coverage lift.
5. **Headline Artifacts, Category Duplication & Cold-Start 503/404 Thrashing**: Unverified `Python`/`Remote` in headlines, `Full Stack Development` repeated inside itself, and single-key 503/404 logging/cooldown thrashing.

## Tasks

<task type="auto">
  <name>Task 1: Strict Directional Subsumption, Taxonomy Partial Lock, Inline JD Extraction & Resume-Weight Gap Purity</name>
  <files>scripts/core/taxonomy-resolver.js, scripts/engine/tailor-gap-classifier.js, scripts/engine/canonical-skill-registry.js, scripts/engine/requirement-extractor.js, scripts/engine/term-matcher.js</files>
  <action>
    - Block `partial_label` sibling-tool inflation and enforce full non-generic token match in `taxonomy-resolver.js`.
    - Add UK/US morphological normalization & directional qualifier-restricted subsumption + synonym satisfaction (`OAuth`↔`OAuth2`, `HTML/CSS`↔`HTML5/CSS3`, `WCAG`→`Web Accessibility`, `Docker`/`Kubernetes`→`Containers`, `MVC`↔`Model-View-Controller`, `SAP S/4HANA`→`SAP ERP`) and compound preservation (`Lockout/Tagout`, `S&OP`) in `tailor-gap-classifier.js` & `canonical-skill-registry.js`.
    - Split inline section headers & EEO/perk footers in `requirement-extractor.js` and reject EEO/banking/logistics/infinitive/verb noise universally in `canonical-skill-registry.js` & `term-matcher.js`.
  </action>
  <verify>node tests/test-phase140-universal-20job-ats-overhaul.test.js</verify>
  <done>0 false downward skill inflations, 0 `partial_label` tool leaks, inline paragraph JDs extract full skills across all domains, and 0 EEO/perk/synonym leaks appear in `Missing Skills`.</done>
</task>

<task type="auto">
  <name>Task 2: Plain-Text LLM Mode, Summary Grammar & Metric Preservation, Core-Salience Promotion & Clean Headlines</name>
  <files>scripts/engine/llm-provider.js, scripts/engine/llm-state-manager.js, scripts/engine/fetch-all-boards.js, scripts/engine/title-guard.js, scripts/engine/tailor-drafter.js, scripts/engine/tailor-diff.js</files>
  <action>
    - Support `responseFormat: 'text'` (`text/plain`) in `llm-provider.js` and defensive JSON unwrapping in `tailor-drafter.js`; fix `synthesizeEvidenceTracedSummaryPillars()` to use matched JD skills, preserve trailing metrics, fix two-item comma splices, and fall back to `projects` when `experience` is empty.
    - Narrow `CONTEXT_DEFINING_RE` + require `score > 0`, add 2.5x core title/stack salience weights in `scoreBulletRelevance()`, pass `roleSiblingCorpus` & exclude version numbers in `verifyBulletRewriteTruth()`, enforce no-op & new-JD-token rewrite gating, boost coverage-lifting candidates in `selectRewriteCandidates()`, and tolerate geographic regions in cover letters.
    - Clean `resolveVerifiedCandidateIdentity()` headlines (domain equivalence, strip unverified stack/workplace tokens/numerals), dedupe self-named skills in `buildCategorizedSkills()`, apply model-wide 503/404 cooldown & single log in `llm-state-manager.js`, and move `fetch-all-boards.js` startup log inside scan execution.
  </action>
  <verify>node tests/test-phase140-universal-20job-ats-overhaul.test.js</verify>
  <done>Live LLM summaries verify cleanly, deterministic summaries preserve metrics & grammar, top bullets match core JD stack across all 5 global personas, and zero no-op rewrites are labeled `reformulated`.</done>
</task>

<task type="auto">
  <name>Task 3: 14-Suite QA Verification + Live 22-Job & 5-Persona Benchmark Re-Audit</name>
  <files>tests/test-phase140-universal-20job-ats-overhaul.test.js, .planning/phases/140/140-SUMMARY.md, .planning/STATE.md</files>
  <action>
    - Write `tests/test-phase140-universal-20job-ats-overhaul.test.js` covering all fixes across Software, NHS ICU RN, Finance CPA, Skilled Trades Electrician, Supply Chain Singapore, and 0-yr Entry Grad.
    - Run all 14 QA suites (`140`..`129`, `115`, `116`, plus `105` for concept-matching safety).
    - Restart `jobryt-ai-web-1` and re-run the 22-job + 5-persona isolated E2E audit confirming all defects eliminated and `master-profile.json` untouched.
  </action>
  <verify>node tests/test-phase140-universal-20job-ats-overhaul.test.js</verify>
  <done>All 14+ QA suites exit 0, live 27-run E2E benchmark confirms universal fixes, and Phase 140 docs are finalized.</done>
</task>

## Success Criteria
- [x] Zero false `React`→`React Native`, `AWS`→`AWS Lambda/CDK`, or `Python`/`Linux`/`Automated Testing Equipment` skill inflations.
- [x] Single-paragraph JDs extract full competencies; `Missing Skills` contain only legitimate, non-owned, ATS-valuable gaps.
- [x] Live LLM summaries succeed (`text/plain` + JSON unwrapper) and deterministic fallbacks preserve metrics and conjunction grammar.
- [x] Top promoted bullets align with core JD stack/title across all career levels and industries; zero no-op `reformulated` bullets.
- [x] Headlines strip unverified skills/noise; `buildCategorizedSkills` never duplicates category names; 14+ QA suites exit 0.

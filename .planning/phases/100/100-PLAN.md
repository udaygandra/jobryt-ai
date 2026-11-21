---
phase: 100
plans: 5
wave_structure: "Wave 1 (100.1, 100.2, 100.3, 100.4) -> Wave 2 (100.5)"
status: planned
---

# Phase 100: Universal Global Market Architecture, Sub-Second Tailoring, Zero-Hardcoding Enforcement & Comprehensive Dead-Code Purge

## 1. Executive Summary & Deep Audit Findings

A full repository AST and dependency graph audit across all 73 non-test project files (`server.js`, `src/routes/*`, `scripts/core/*`, `scripts/engine/*`, `scripts/admin/*`, `public/js/*`, `prompts/*`) and test suites surfaced **four architectural gaps** that must be resolved to make JobRyt AI 100% universal across all professions and 20+ countries while eliminating all dead/stale code:

1. **Latency & Endpoint Stall in Interactive Tailoring (`scripts/engine/llm-provider.js`, `scripts/engine/llm-state-manager.js`, `scripts/engine/tailor-drafter.js`):**
   - When Tier 1 (`gemini-3.8-flash`, 20 RPD) hits its daily free-tier cap, traffic falls to `gemini-3.6-flash` (which currently exhibits an 87-second upstream Google API stall) before reaching sub-second models (`gemini-3-flash-preview` at 1.2s, `gemini-3.5-flash-lite` at 0.9s / 1,500 RPD, `gemini-3.1-flash-lite` at 0.6s / 1,500 RPD).
   - When the timeout aborts and falls back to `buildDeterministicResume()`, bullets are reordered by JD relevance (`reorderedCount > 0`) but **zero bullets are reformulated (`reformulatedCount === 0`)**.
2. **Sparse Keyword Coverage Telemetry & Truncated 500-Char Adzuna JDs (`src/routes/jobs.js`, `scripts/engine/keyword-coverage.js`):**
   - `src/routes/jobs.js` passes only `jdRequirements: job.requirements || []` to `computeKeywordCoverage()`. On scraped jobs where skills live in `job.key_matched_skills` / `job.missing_skills` and `job.description` is a 500-character Adzuna snippet (skipped by `enrichJobRecord` because `500 >= 350`), `computeKeywordCoverage()` extracts `0` keywords (`Matched: 0, Evidenced: 0, Honest Gaps: 0`).
3. **False `"Promoted"` Labels in `tailor-diff.js` & Remaining 1-Off Hardcodings (`scripts/engine/tailor-diff.js`, `scripts/engine/local-resume-extractor.js`, `scripts/engine/resume-to-profile.js`, `scripts/engine/tailor-drafter.js`, `scripts/core/geo-helper.js`, `scripts/admin/setup-wizard.js`):**
   - `tailor-diff.js` marks unmoved (`#5 to #5`) and downward-shifted (`#2 to #7`) bullets as `"🔄 reordered (Promoted)"` whenever original bullet `#1` moves to the bottom (`#9`). Only upward promotions (`tBIdx < bestOrigIdx`) should be marked `'reordered'`.
   - Production modules still contain 1-off hardcoded company/school/city names (`Wipro`, `Barclays`, `KITSW`, `Warangal`, `Google`, `Amazon`, `Stanford`, `Harvard`, `America/Toronto`) and 1-off SQL/Excel token hacks (`CTEs -> Window Functions`, `DENSE_RANK`, `PARTITION BY`, `Performance Analyzer`, `Tableau Server`, `xlookup`, `index-match`, `sumifs`, `countifs`).
4. **Dead Files, Duplicate Directories & Unused Exported Functions Across the Repository:**
   - **Unused / Stale Directories & Files (0 production references):**
     - `scratch/` (123 tracked files — stale duplicate copy of `tools/ai-job-search/`)
     - `scripts/scripts_sahana/` (`datacleaning.py` — 1-line stray script)
     - `scripts/core/profile-validator.js` (213 lines — 0 references anywhere)
     - `scripts/engine/ats-scorer.js` (314 lines) & `tests/test-ats-scorer.test.js` (0 production references; superseded by `scoring-v2.js` and `keyword-coverage.js`)
     - `scripts/admin/export-applied-jobs.js` (519 lines — 0 production/package.json references; superseded by `src/routes/export.js`)
     - `scripts/build-global-cities.js` (947 lines — one-off static generator with hardcoded city strings, unused at runtime)
     - `prompts/tailor-cover-letter.txt` & `prompts/cold-email.txt` (unused prompt files)
     - `tracking/` (`tracking/jobs.db` — legacy root file outside `data/tracking/`)
     - `.gsd/` (215 legacy duplicate planning files superseded by `.planning/`)
     - 16 unused scripts in `scripts/`: `search_repo.{ps1,sh}`, `setup_search.{ps1,sh}`, `validate-agents.{ps1,sh}`, `validate-all.{ps1,sh}`, `validate-encoding.{ps1,sh}`, `validate-skills.{ps1,sh}`, `validate-templates.{ps1,sh}`, `validate-workflows.{ps1,sh}`
   - **Dead Functions Inside Active Engine Modules (unused everywhere in production & tests):**
     - `scripts/engine/llm-provider.js`: `buildDynamicGenerationPrompt`, `buildDynamicHumanizingPrompt`, `buildDynamicColdEmailPrompt` (~160 lines)
     - `scripts/engine/node-logic.js`: `runClicheScanner`, `runAtsCoverage`, `runMetricVerification`
     - `scripts/engine/render-resume-docx.js`: `generateResumeDocx`
     - `scripts/engine/render-resume-pdf.js`: `generateResumePdf`
     - `scripts/engine/render-cover-letter.js`: `generateCoverLetterFiles`

---

## 2. Plan Breakdown & Atomic Tasks

### Plan 100.1: Algorithmic Fast-Model Routing, Universal Top-Bullet JD Reformulation & Dynamic Category Clustering (Wave 1)

<task type="auto">
  <name>Task 100.1.1: Latency-Aware Fast Flash Routing & Dead Prompt Builder Purge in llm-provider.js</name>
  <files>scripts/engine/llm-provider.js, scripts/engine/llm-state-manager.js</files>
  <action>
    1. In `scripts/engine/llm-provider.js`, add universal `options.lowLatency` support: when `options.lowLatency === true` (used by interactive tailoring), enforce a strict 4,500ms per-attempt timeout (`options.timeoutMs || 4500`) and skip non-JSON `gemma-*` models or any model that has timed out in the current window, cascading immediately to sub-second `gemini-3-flash-preview`, `gemini-3.5-flash-lite`, and `gemini-3.1-flash-lite`.
    2. In `scripts/engine/llm-state-manager.js` (`recordKeyModelError`), increase cooldown on timeout/abort errors (`timeout`, `aborted`, `504`, `etimedout`) to 300 seconds (5 minutes) so a stalled upstream endpoint (like `gemini-3.6-flash`) is bypassed immediately on subsequent requests instead of re-stalling every 60 seconds.
    3. Remove dead, unused functions `buildDynamicGenerationPrompt`, `buildDynamicHumanizingPrompt`, and `buildDynamicColdEmailPrompt` from `scripts/engine/llm-provider.js` and its `module.exports`.
  </action>
  <verify>node -e "const lp = require('./scripts/engine/llm-provider'); console.assert(typeof lp.callLLMProvider === 'function' && typeof lp.callLlmWithWaterfall === 'function' && !lp.buildDynamicColdEmailPrompt, 'Dead prompt builders must be removed'); console.log('Task 100.1.1 verified');"</verify>
  <done>`llm-provider.js` routes interactive calls with sub-5s fail-fast latency, cools down stalled models for 300s, and has zero dead prompt-builder functions.</done>
</task>

<task type="auto">
  <name>Task 100.1.2: Universal Top-Bullet JD Reformulation & Dynamic Semantic Category Clustering in tailor-drafter.js</name>
  <files>scripts/engine/tailor-drafter.js</files>
  <action>
    1. Remove the unused `COVER_LETTER_PROMPT_PATH` constant and all hardcoded SQL/Excel regex checks (`cte|ctes|view|views|xlookup|index-match|sumifs|countifs...`) from `inferSkillCategory()` in `scripts/engine/tailor-drafter.js`.
    2. Implement universal **Dynamic Semantic Category Clustering** in `inferSkillCategory(skillName, profileCategories, experienceCorpus)`:
       - First, check if `skillName` shares token/lemma affinity or co-occurs in the same experience bullets as skills already belonging to one of the candidate's existing `profileCategories` (`profile.skills_categorized`), routing it into the candidate's own category name.
       - Otherwise, match against balanced, multi-industry `CATEGORY_RULES` spanning Healthcare/Clinical, Finance/Accounting, Engineering/Manufacturing, Operations/Supply Chain, Marketing/Sales/Product, Legal/Compliance/Education, and Software/Data/Cloud, defaulting to `'Domain & Core Competencies'`.
    3. Implement universal, domain-agnostic `reformulateTopBulletsForJd(experience, job, gapAnalysis, jdKeywords)`:
       - For each role in `tailoredExperience`, check if any bullet was reformulated (`tokenSimilarity < 0.92` against original).
       - When 0 bullets in a role were reformulated (e.g., deterministic offline mode or verbatim LLM output), take the top 1–2 highest-JD-relevance bullets of that role and deterministically weave in the role's matched JD competency/theme context (or canonical JD synonym surface form from `SYNONYMS` in `keyword-coverage.js`) while preserving 100% of original numbers, percentages, currencies, and factual scope.
    4. Pass `{ temperature: 0.2, lowLatency: true, skipGemma: true }` to `callLlmWithWaterfall()`.
  </action>
  <verify>node -e "const { draftTailoredApplication } = require('./scripts/engine/tailor-drafter'); const { generateTailoringDiff } = require('./scripts/engine/tailor-diff'); (async () => { const p = { name: 'Candidate', title: 'Clinical Nurse', skills: ['PICU', 'EHR', 'Triage'], experience: [{ title: 'Staff Nurse', company: 'City Hospital', dates: '2021 - Present', bullets: ['Managed acute pediatric triage across 16 beds with 100% safety compliance.', 'Coordinated patient discharge schedules for outpatient clinics.'] }] }; const j = { title: 'PICU Charge Nurse', company: 'General Hospital', location: 'London, UK', description: 'Lead acute pediatric triage, Electronic Health Records (EHR) clinical documentation, and quality assurance in our PICU.' }; const d = await draftTailoredApplication(p, j, { skipLlm: true }); const diff = generateTailoringDiff({ masterProfile: p, tailoredResume: { summary: d.tailoredSummary, skills: d.categorizedSkills, experience: d.tailoredExperience } }); console.assert(diff.metricsSummary.reformulatedCount > 0, 'Must reformulate top bullet deterministically'); console.assert(diff.metricsSummary.metricsPreserved === true, 'Metrics must remain 100% locked'); console.log('Task 100.1.2 verified'); })();"</verify>
  <done>`tailor-drafter.js` contains zero 1-off SQL/Excel regex hacks, clusters skills dynamically into candidate categories, and guarantees `reformulatedCount > 0` across all professions both online and offline.</done>
</task>

---

### Plan 100.2: Universal Non-Zero Keyword Coverage Telemetry & Full-Depth JD Enrichment (Wave 1)

<task type="auto">
  <name>Task 100.2.1: Multi-Source Keyword Extraction in keyword-coverage.js & src/routes/jobs.js</name>
  <files>scripts/engine/keyword-coverage.js, src/routes/jobs.js</files>
  <action>
    1. In `scripts/engine/keyword-coverage.js`:
       - Import `extractRoleRequirements` from `./requirement-extractor`.
       - In `extractJDKeywords(jdText, jdRequirements, masterProfile)`:
         - Ingest all items from `jdRequirements`.
         - If `keywordMap.size < 5` and `jdText` is non-empty, call `extractRoleRequirements(jdText)` and add extracted `allCandidates` (`slice(0, 20)`).
         - Scan `jdText` against `SYNONYMS` equivalence groups AND against any verified skill in `masterProfile` (`profile.skills` / `profile.all_skills`) that appears in `jdText` (`countOccurrences(skill, jdText) > 0`), ensuring `totalKeywords` is never `0` on any real job posting across any profession.
    2. In `src/routes/jobs.js`:
       - Build `combinedJdRequirements` from the deduplicated union of `job.requirements`, `job.key_matched_skills`, `job.missing_skills`, `drafted.gapAnalysis?.existing`, `drafted.gapAnalysis?.supportedByResume`, and `drafted.gapAnalysis?.gap`, and pass `jdRequirements: combinedJdRequirements` to `computeKeywordCoverage()`.
       - In `enrichJobRecord(job, forceFetch)`: change the fast-path skip threshold from `350` to `650` characters AND never skip if `curDesc.trim().endsWith('...')` or `curDesc.trim().endsWith('…')`, so 500-char Adzuna snippets across all 20+ countries are always enriched with their full job description.
  </action>
  <verify>node -e "const { computeKeywordCoverage } = require('./scripts/engine/keyword-coverage'); const cov = computeKeywordCoverage({ jdText: 'Interface with business stakeholders, lead discovery of ETL processes, author Python and SQL pipelines, implement data quality and reconciliation.', jdRequirements: [], tailoredResume: { summary: 'Analyst skilled in Python, SQL, and ETL.', skills: [{ category: 'Core', skills: ['Python', 'SQL', 'ETL'] }], experience: [{ title: 'Analyst', company: 'Org', bullets: ['Built Python and SQL ETL pipelines with automated data quality reconciliation.'] }] }, masterProfile: { skills: ['Python', 'SQL', 'ETL', 'Data Reconciliation'] } }); console.assert(cov.totalKeywords >= 3 && cov.matchedCount >= 3, 'Must extract and match keywords even when jdRequirements is empty'); console.log('Task 100.2.1 verified');"</verify>
  <done>`computeKeywordCoverage()` always produces non-zero keyword telemetry across all professions even when `job.requirements` is undefined, and `enrichJobRecord()` enriches 500-char truncated snippets.</done>
</task>

---

### Plan 100.3: Strict Upward-Promotion Diff (`tBIdx < bestOrigIdx`) & Zero-Hardcoding Parser Hygiene (Wave 1)

<task type="auto">
  <name>Task 100.3.1: Upward-Only Reorder Classification in tailor-diff.js</name>
  <files>scripts/engine/tailor-diff.js</files>
  <action>
    1. In `scripts/engine/tailor-diff.js`, replace the `movedAheadOfPreceding` loop with a strict upward-promotion check:
       `const isPromotedUpward = (bestOrigIdx !== -1 && tBIdx < bestOrigIdx);`
    2. For verbatim bullets (`bestSim >= 0.92`):
       - If `isPromotedUpward` is true -> `status = 'reordered'`, `reorderedCount++`, `changeReason = \`Promoted from bullet #\${bestOrigIdx + 1} to #\${tBIdx + 1} for 6-second recruiter clarity.\``
       - Otherwise (`tBIdx >= bestOrigIdx`, i.e., bullet stayed at the same position `#5 to #5` or shifted downward `#2 to #7` because other bullets were promoted above it) -> `status = 'unchanged'`, `unchangedCount++`, `changeReason = 'Preserved exact original phrasing.'`
    3. For reformulated bullets (`bestSim < 0.92`):
       - `status = 'reformulated'`, `reformulatedCount++`
       - If `isPromotedUpward` is true, also increment `reorderedCount` and set `changeReason = \`Reformulated with JD terminology and promoted from #\${bestOrigIdx + 1} to #\${tBIdx + 1}.\``; otherwise set `changeReason = 'Reformulated phrasing using target JD vocabulary with original metrics locked.'`
    4. Remove any company-specific comments (e.g. `Wipro`) from `tailor-diff.js`.
  </action>
  <verify>node -e "const { generateTailoringDiff } = require('./scripts/engine/tailor-diff'); const mp = { summary: 'S', skills: [], experience: [{ title: 'Role', company: 'Co', bullets: ['Bullet 1 alpha', 'Bullet 2 beta', 'Bullet 3 gamma', 'Bullet 4 delta'] }] }; const tr = { summary: 'S', skills: [], experience: [{ title: 'Role', company: 'Co', bullets: ['Bullet 4 delta', 'Bullet 2 beta', 'Bullet 3 gamma', 'Bullet 1 alpha'] }] }; const d = generateTailoringDiff({ masterProfile: mp, tailoredResume: tr }); console.assert(d.rolesDiff[0].bullets[0].status === 'reordered', 'Bullet 4->1 is promoted'); console.assert(d.rolesDiff[0].bullets[1].status === 'unchanged', 'Bullet 2->2 must be unchanged'); console.assert(d.rolesDiff[0].bullets[2].status === 'unchanged', 'Bullet 3->3 must be unchanged'); console.assert(d.rolesDiff[0].bullets[3].status === 'unchanged', 'Bullet 1->4 (demoted) must be unchanged, not promoted'); console.log('Task 100.3.1 verified');"</verify>
  <done>`tailor-diff.js` never emits `"Promoted from #5 to #5"` or `"Promoted from #2 to #7"`, labeling only genuine upward promotions (`tBIdx < bestOrigIdx`) as `'reordered'`.</done>
</task>

<task type="auto">
  <name>Task 100.3.2: Eliminate All 1-Off Company, University, City & SQL Hacks in Parser & Geo Modules</name>
  <files>scripts/engine/local-resume-extractor.js, scripts/engine/resume-to-profile.js, scripts/core/geo-helper.js, scripts/admin/setup-wizard.js</files>
  <action>
    1. In `scripts/engine/local-resume-extractor.js`:
       - Remove hardcoded company names (`Wipro|Google|Amazon|Microsoft|Meta|Apple|Netflix|TCS|Infosys|Cognizant|Accenture|Deloitte|PwC|EY|KPMG`) from `COMPANY_INDICATOR_REGEX`, keeping only universal legal/organizational suffixes and entity nouns.
       - Remove hardcoded university names (`KITSW|BITS|IIT|NIT|MIT|Stanford|Harvard|Berkeley|UCLA|NYU|Oxford|Cambridge|Toronto|Waterloo|Texas|Calgary`) from `INSTITUTION_REGEX`, replacing them with universal multi-language academic entity nouns (`University|Universität|Université|Universidad|Universidade|College|Institute|Institut|Instituto|School|Academy|Polytechnic|Faculty|Hochschule|Technikum`).
       - Replace the hardcoded `Performance Analyzer|Power Query|Tableau Server|Snowflake|BigQuery` and `INNER|LEFT|FULL|RANK|DENSE_RANK|LAG|LEAD|PARTITION BY` skill token rules with universal parenthetical handling: preserve parenthetical qualifiers when `insidePart.length <= 25` and not a familiarity/level marker (`familiar|basic|intermediate|advanced|expert`), and strip only طولانی example lists (`insidePart.includes(',') && insidePart.length > 25`).
       - Replace trailing-bullet role-bleed regex with `ROLE_TITLE_REGEX`.
    2. In `scripts/engine/resume-to-profile.js`:
       - Remove `if (parsedProfile.skills.includes('CTEs') && !parsedProfile.skills.includes('Window Functions'))` 1-off injection and `INNER|LEFT|FULL|RANK|DENSE_RANK...` filter.
       - Remove unused exported functions `roundYearsOfExperience`, `extractProfessionKeywords`, and `isSkillRelevant` from `module.exports` if no longer called externally, or keep internal-only.
    3. In `scripts/core/geo-helper.js` and `scripts/admin/setup-wizard.js`:
       - Remove `'warangal'` from `geo-helper.js:302`.
       - Replace `'America/Toronto'` fallback in `setup-wizard.js` with `Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'`.
  </action>
  <verify>node -e "const fs = require('fs'); for (const f of ['scripts/engine/local-resume-extractor.js', 'scripts/engine/resume-to-profile.js', 'scripts/engine/tailor-drafter.js', 'scripts/engine/tailor-diff.js', 'scripts/core/geo-helper.js', 'scripts/admin/setup-wizard.js']) { const t = fs.readFileSync(f, 'utf8'); console.assert(!/\b(?:Kakatiya|KITSW|Wipro|Barclays|Inizio|Paralucent|Snappay|Warangal|DENSE_RANK|Performance Analyzer|Tableau Server)\b/i.test(t), 'Found hardcoded 1-off token in ' + f); } console.log('Task 100.3.2 verified');"</verify>
  <done>Zero hardcoded company, university, person, or 1-off SQL/Excel tokens exist anywhere in production code.</done>
</task>

---

### Plan 100.4: Comprehensive Dead-Code & Stale-File Purge + Knowledge Graph Generation (Wave 1)

<task type="auto">
  <name>Task 100.4.1: Purge Unused Files, Directories & Dead Wrapper Functions</name>
  <files>scripts/engine/node-logic.js, scripts/engine/render-resume-docx.js, scripts/engine/render-resume-pdf.js, scripts/engine/render-cover-letter.js</files>
  <action>
    1. Delete all verified unused/stale files and directories from the repository:
       - `scratch/`
       - `scripts/scripts_sahana/`
       - `scripts/core/profile-validator.js`
       - `scripts/engine/ats-scorer.js` and `tests/test-ats-scorer.test.js`
       - `scripts/admin/export-applied-jobs.js`
       - `scripts/build-global-cities.js`
       - `prompts/tailor-cover-letter.txt` and `prompts/cold-email.txt`
       - `tracking/`
       - `.gsd/`
       - 16 unused scripts in `scripts/`: `search_repo.ps1`, `search_repo.sh`, `setup_search.ps1`, `setup_search.sh`, `validate-agents.ps1`, `validate-agents.sh`, `validate-all.ps1`, `validate-all.sh`, `validate-encoding.ps1`, `validate-encoding.sh`, `validate-skills.ps1`, `validate-skills.sh`, `validate-templates.ps1`, `validate-templates.sh`, `validate-workflows.ps1`, `validate-workflows.sh`.
    2. Remove dead, unused functions from active engine files:
       - `scripts/engine/node-logic.js`: remove unused `runClicheScanner`, `runAtsCoverage`, `runMetricVerification`.
       - `scripts/engine/render-resume-docx.js`: remove unused `generateResumeDocx`.
       - `scripts/engine/render-resume-pdf.js`: remove unused `generateResumePdf`.
       - `scripts/engine/render-cover-letter.js`: remove unused `generateCoverLetterFiles`.
    3. Build the clean repository knowledge graph into `.planning/graphs/graph.json` and `.planning/graphs/GRAPH_REPORT.md`.
  </action>
  <verify>node -e "const fs = require('fs'); const gone = ['scratch', 'scripts/scripts_sahana', 'scripts/core/profile-validator.js', 'scripts/engine/ats-scorer.js', 'scripts/admin/export-applied-jobs.js', 'scripts/build-global-cities.js', 'prompts/tailor-cover-letter.txt', 'prompts/cold-email.txt', 'tracking', '.gsd', 'scripts/validate-all.ps1', 'scripts/search_repo.ps1']; for (const p of gone) { console.assert(!fs.existsSync(p), 'Stale path still exists: ' + p); } console.assert(fs.existsSync('.planning/graphs/graph.json') && fs.existsSync('.planning/graphs/GRAPH_REPORT.md'), 'Knowledge graph artifacts must exist'); console.log('Task 100.4.1 verified');"</verify>
  <done>All dead files, duplicate directories, and unused wrapper functions are purged, and `.planning/graphs/graph.json` + `GRAPH_REPORT.md` are generated.</done>
</task>

---

### Plan 100.5: Universal Multi-Country, Multi-Career Verification Suite & Live Data Sync (Wave 2)

<task type="auto">
  <name>Task 100.5.1: Execute Global Multi-Domain Verification Suite & Sync Active Tailored Jobs</name>
  <files>tests/test-phase100-universal-tailoring-and-clean-architecture.test.js</files>
  <action>
    1. Create `tests/test-phase100-universal-tailoring-and-clean-architecture.test.js` verifying:
       - Zero hardcoded company/school/person/1-off SQL tokens in any production module.
       - Zero dead files or unreferenced modules remaining in `scripts/` or `src/`.
       - Non-zero `reformulatedCount`, accurate upward-only `'reordered'` diff labels (`tBIdx < bestOrigIdx`), and non-zero `keywordCoverage` across 6 global personas (Healthcare RN in UK/A4, Mechanical Engineer in Germany/A4, CPA Accountant in Canada/Letter, Supply Chain Manager in Singapore/A4, Legal Compliance Officer in Netherlands/A4, Cloud Software Engineer in US/Letter).
    2. Re-run the full tailoring pipeline on any existing active jobs in `data/tailored/` so their `resume.json`, `.docx`, and `.pdf` artifacts reflect non-zero reformulations, full keyword telemetry, and accurate upward-only diff labels.
    3. Run `test-phase100`, `test-phase98`, `test-phase97`, `test-phase96`, `test-phase95`, `test-phase92`, and `test-phase87` to confirm 100% pass rate.
  </action>
  <verify>node tests/test-phase100-universal-tailoring-and-clean-architecture.test.js && node tests/test-phase98-diff-pairing-and-bullet-integrity.test.js && node tests/test-phase97-multi-resume-e2e.test.js && node tests/test-phase96-metadata-lock-and-jd-tailoring.test.js && node tests/test-phase95-tailoring-sync-and-careerops.test.js && node tests/test-phase92-careerops-tailoring-engine.test.js && node tests/test-phase87-gemini-multi-key-waterfall.test.js</verify>
  <done>All 7 verification suites pass 100% and active tailored jobs in `data/tailored/` have `reformulatedCount > 0`, `keywordCoverage.totalKeywords > 0`, and zero false reorder labels.</done>
</task>

---

## 3. Success Criteria
- [ ] Interactive tailoring routes past stalled upstream tiers in `< 4.5s` (or `< 50ms` offline) and always produces `reformulatedCount > 0` with 100% metric preservation.
- [ ] `computeKeywordCoverage()` extracts non-zero keywords (`totalKeywords > 0`, `matchedCount > 0`) across all job boards and professions even when `job.requirements` is undefined.
- [ ] `generateTailoringDiff()` only labels a verbatim bullet `'reordered'` ("Promoted") when `tBIdx < bestOrigIdx` (zero `"Promoted from #5 to #5"` or `"Promoted from #2 to #7"`).
- [ ] Zero hardcoded company names, university names, student names, or 1-off SQL/Excel token hacks remain in production code.
- [ ] All unused files (`scratch/`, `scripts/scripts_sahana/`, `profile-validator.js`, `ats-scorer.js`, `export-applied-jobs.js`, `build-global-cities.js`, `tailor-cover-letter.txt`, `cold-email.txt`, `tracking/`, `.gsd/`, 16 unused `scripts/*.{ps1,sh}`) and dead wrapper functions are permanently removed.
- [ ] `.planning/graphs/graph.json` and `.planning/graphs/GRAPH_REPORT.md` are built and verified.

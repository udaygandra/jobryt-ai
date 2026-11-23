---
phase: 103
plan: 1
wave: 1
---

# Phase 103 Plan: Universal Scraped-JD Hygiene, Purge of Profile-Specific Rules, Zero-Suffix Bullet Integrity, Lint Gate & Reconciled Telemetry

## Objective
Make tailoring, keyword extraction, linting, and telemetry **100% universal across all professions, job boards, and 20+ countries** by removing all profile-specific/single-role rules, eliminating garbled bullet suffixes and scraped-page boilerplate leakage, enforcing a deterministic post-generation lint gate, and reconciling gap/coverage telemetry into a single source of truth.

## Context
- `.planning/phases/103/103-RESEARCH.md`
- `scripts/engine/jd-analyzer.js`
- `scripts/engine/requirement-extractor.js`
- `scripts/engine/title-guard.js`
- `scripts/engine/voice-dna.js`
- `scripts/engine/tailor-drafter.js`
- `scripts/engine/tailor-fact-verifier.js`
- `scripts/engine/keyword-coverage.js`
- `src/routes/jobs.js`
- `public/js/opportunities.js`

---

## Tasks

<task type="auto">
  <name>Plan 103.1: Strict JD Section Isolation & Boilerplate-Free Requirement/Clause Extraction</name>
  <files>
    scripts/engine/jd-analyzer.js
    scripts/engine/requirement-extractor.js
    scripts/engine/tailor-drafter.js
  </files>
  <action>
    - Implement `stripJobBoardBoilerplate(jdText)` in `scripts/engine/jd-analyzer.js` to isolate authentic `required`, `preferred`, and `responsibilities` sections while stripping salary/hourly rate lines, benefits, EEO/accessibility text, and scraped job-board footers (`Similar job postings`, `Related jobs`, `People also viewed`, `Important notice`, `How to apply`, `NOC` metadata).
    - Update `extractRoleRequirements()` in `requirement-extractor.js` and `extractJdResponsibilityClauses()` / `extractJdThemeTokens()` in `tailor-drafter.js` to operate on `stripJobBoardBoilerplate(jdText)`, deduplicate consecutive tokens in `functionalPhrases`, and reject stopword-riddled or salary/meta fragments.
  </action>
  <verify>Unit test verifies salary lines, benefits/EEO prose, and "Similar job postings" footers never leak into extracted keywords or clauses across Canada Job Bank, LinkedIn, Indeed, SEEK, Reed, and Bundesagentur für Arbeit postings.</verify>
  <done>Zero boilerplate, salary, or similar-posting tokens leak into `extractRoleRequirements`, `extractJDKeywords`, or `extractJdResponsibilityClauses`.</done>
</task>

<task type="auto">
  <name>Plan 103.2: Purge Profile-Specific Tailoring Rules, Delete Garbled Bullet Suffixes & Add Universal Cadence Normalization</name>
  <files>
    scripts/engine/voice-dna.js
    scripts/engine/tailor-drafter.js
  </files>
  <action>
    - Permanently delete the bolt-on suffix generator (`", supporting ... objectives"`, `"to support ... initiatives"`, `"in alignment with ... stakeholder delivery requirements"`) from `weaveJdClauseIntoBullet()`. Unmatched bullets remain verbatim (with only active-verb & cadence cleanup).
    - Purge all master-profile-specific and single-resume hardcoded rules from `tailor-drafter.js`:
      - Replace exact-bullet regexes in `translateBulletVocabularyInPlace()` with generalized, domain-universal concept patterns across all 8+ global career families (never matching exact bullet strings from one person's resume).
      - Replace hardcoded `hasRls`/`hasPowerBi`/`hasStarSchema`/`Big Query` special cases in `synthesizeEvidenceTracedSummaryPillars()` and 1-off `coreSkillsList`/`banking fraud/AML` branches in `buildAuthenticTailoredSummary()` with dynamic intersection of the candidate's verified `CATEGORY_RULES` + profile skills against the boilerplate-stripped JD.
    - Add universal `cleanBulletCadence(text)` in `scripts/engine/voice-dna.js` (e.g. normalizing `\b(\d+[kKmMbB]?\+?)\s+per\s+(\d+)\s*mins?(?:\s+(time-series\s+records|records|events|rows|samples|transactions))?\b` -> `$1 $3 at $2-minute intervals`).
  </action>
  <verify>Unit test verifies zero `supporting ... objectives` suffixes, zero profile-specific regexes in `tailor-drafter.js`, and clean cadence normalization across arbitrary numbers and professions.</verify>
  <done>Tailoring engine contains zero profile-specific hardcoding and never appends garbled suffixes.</done>
</task>

<task type="auto">
  <name>Plan 103.3: Universal Summary Hygiene, Employer-Name Exclusion, Balanced Parentheses & Post-Generation Lint Gate</name>
  <files>
    scripts/engine/title-guard.js
    scripts/engine/voice-dna.js
    scripts/engine/tailor-drafter.js
    scripts/engine/tailor-fact-verifier.js
    tests/test-phase96-metadata-lock-and-jd-tailoring.test.js
  </files>
  <action>
    - Harden `parseRoleStructure()` and `cleanHeadlineTitle()` in `scripts/engine/title-guard.js` to strip unmatched parentheses/brackets (e.g. `IT)`) and deduplicate repeated role title fragments.
    - Update `buildAuthenticTailoredSummary()` in `scripts/engine/tailor-drafter.js` to exclude target employer names (`companyPossessive`) from the Resume Summary (employer names belong in Cover Letter only), replace vague `"operational deliverables"` with role-adaptive deliverables, and run sector-counterpart checks (`"clinical teams"`, `"audit and finance teams"`, etc.) strictly against `stripJobBoardBoilerplate(jdText)` with unambiguous role signals.
    - Implement `lintTailoredOutput(application, context)` in `scripts/engine/voice-dna.js` and invoke it in `verifyFactualGrounding()` and `draftTailoredApplication()` to reject/repair repeated consecutive words (`and and`), unbalanced parentheses/brackets, employer-name leaks in the resume body, lowercase sentence starts, and residual `"supporting ... objectives"` suffixes.
    - Update `tests/test-phase96-metadata-lock-and-jd-tailoring.test.js` so `Inizio Partners'` possessive check runs on `finalApp.coverLetter` while asserting `finalApp.tailoredSummary` excludes the employer name.
  </action>
  <verify>Lint gate tests confirm repeated words, unbalanced parens, employer-name leaks, lowercase sentence starts, and cross-sector carryover are caught across Healthcare, Finance, Engineering, Supply Chain, Legal, and Database/IT personas.</verify>
  <done>Resume summary and bullets pass 100% of linguistic, punctuation, and sector-isolation checks globally.</done>
</task>

<task type="auto">
  <name>Plan 103.4: Single-Source-of-Truth Telemetry Reconciliation & Honest Tailoring Lift</name>
  <files>
    scripts/engine/keyword-coverage.js
    src/routes/jobs.js
    public/js/opportunities.js
  </files>
  <action>
    - In `src/routes/jobs.js` (`POST /api/jobs/apply`), compute `gapAnalysis` and `keywordCoverage` from the same canonical boilerplate-stripped requirement list, and sync `job.hard_gaps`, `job.unmatched_requirements`, `job.supported_by_resume`, and `job.ats_report` so every counter, progress bar, and checklist agrees 100%.
    - Compute baseline (Master Profile) vs. tailored keyword coverage (`baselineCoveragePct` -> `coveragePct`, `tailoringLiftPct`) in `keyword-coverage.js` and `src/routes/jobs.js`.
    - Update `public/js/opportunities.js` so `"Evidenced in Background"`, `"Honest Gaps"`, and `"Role Gaps to Confirm"` share the exact reconciled counts, and replace static `"+0% Match Boost"` (when `confirmed_skills.length === 0`) with informative coverage lift (`"Verified Match: X% • Coverage: A% → B%"`).
  </action>
  <verify>Integration & unit tests verify `gapAnalysis.gap.length === keywordCoverage.missingCount === appliedJob.hard_gaps.length` across diverse job postings.</verify>
  <done>All telemetry counters, gap lists, and score badges are 100% consistent and informative.</done>
</task>

<task type="auto">
  <name>Plan 103.5: Global Multi-Industry Verification Suite & Active Job Artifact Regeneration</name>
  <files>
    tests/test-phase103-universal-hygiene-lint-and-telemetry.test.js
  </files>
  <action>
    - Create `tests/test-phase103-universal-hygiene-lint-and-telemetry.test.js` testing:
      1. Diverse global personas & job boards (UK NHS Clinical Nurse, US CPA/Financial Auditor, German Mechanical Engineer, Singapore Supply Chain/ERP Manager, Australian Legal Counsel, Canadian Database/Systems Analyst with scraped salary/similar-postings/benefits noise),
      2. Zero profile-specific coupling (synthetic unseen candidate profiles with unseen skills/domains),
      3. `lintTailoredOutput` edge cases (repeated words, unbalanced parens, employer-name leak, lowercase starts),
      4. Single-source telemetry parity (`gapAnalysis` === `keywordCoverage` === `appliedJob.hard_gaps`).
    - Run `test-phase103` + all historical regression suites (`test-phase102`, `test-phase101`, `test-phase100`, `test-phase98`, `test-phase97`, `test-phase96`, `test-phase95`, `test-phase87`) and regenerate active job artifacts.
  </action>
  <verify>All test suites exit with code 0 and 0 failures.</verify>
  <done>Phase 103 verified 100% passing across all global professions, countries, and regression suites.</done>
</task>

## Success Criteria
- [ ] Zero profile-specific or master-profile-coupled regexes/branches in `tailor-drafter.js`.
- [ ] Zero bullets contain `supporting ... objectives` or similar machine-stitched suffixes.
- [ ] Keywords and responsibility clauses are extracted only from authentic requirements and tasks/responsibilities (zero salary/benefits/similar-postings noise).
- [ ] Resume summary never contains target employer names, stray parentheses, repeated title phrases, or unrelated sector counterparts.
- [ ] `lintTailoredOutput` enforces balanced parentheses, no repeated consecutive words, uppercase sentence starts, and zero employer-name leaks.
- [ ] Gap counts and keyword coverage telemetry are 100% reconciled across backend and frontend, with informative coverage lift instead of `+0% Match Boost`.

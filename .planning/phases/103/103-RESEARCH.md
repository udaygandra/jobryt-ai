# Phase 103 Research: Universal Scraped-JD Hygiene, Purge of Profile-Specific Tailoring Rules, Zero-Suffix Bullet Integrity, Lint Gate & Reconciled Telemetry

**Date:** 2026-11-21
**Scope:** 100% Universal Global Multi-Industry & Multi-Board Architecture (All 20+ countries, all professions, all job boards — zero profile-specific or single-role logic)

---

## 1. Root-Cause Diagnosis Across Real-World Failure Modes & Master-Profile Coupling

### Defect 1: Garbled Bullet Suffixes & Scraped Page Boilerplate Leakage
- **Observed Symptom:** Bullets ended with nonsensical machine-stitched suffixes (`", supporting salary hour and hour hourly objectives"`, `", supporting develop and and and implement objectives"`, `", supporting analyst informatics and Python objectives"`).
- **Root Cause:**
  1. `extractJdResponsibilityClauses()` scanned raw unsegmented JD text including salary lines (`$42/hr`, `30–40 hrs/week`), benefits/EEO boilerplate, and scraped footer links (`Similar job postings`, `Related jobs`, `People also viewed`, `NOC` metadata).
  2. `weaveJdClauseIntoBullet()` bolted `", supporting ${weaveTermA} and ${weaveTermB} objectives"` onto bullets whenever no specialized rule matched, and `reformulateTopBulletsForJd()` Pass 2 forced at least 2 bullets per role through it.
- **Universal Fix:**
  - Isolate authentic `required` + `responsibilities` + `preferred` sections via `stripJobBoardBoilerplate(jdText)` before any keyword or clause extraction.
  - **Delete** all `"supporting ... objectives"` / `"to support ... initiatives"` / `"in alignment with ..."` suffix padding permanently. Leave unmatched bullets verbatim (with only clean active-verb & universal cadence normalization).

### Defect 2: Residual Profile-Specific & Single-Role Rules in `tailor-drafter.js`
- **Audit Finding:** `scripts/engine/tailor-drafter.js` still contained several rules written around specific wording from one master profile or specific test fixtures:
  1. `translateBulletVocabularyInPlace()` matched exact bullet strings (e.g., `Defined and tracked 6 business KPIs`, `threshold logic, topic-to-score mappings`, `joining flagged users back to source topic`, `Designed a star schema separating market fact data from a location-based weather dimension`).
  2. `synthesizeEvidenceTracedSummaryPillars()` had special-case `hasRls`, `hasPowerBi`, `hasStarSchema`, and `Big Query` / `Microsoft SQL Server` checks.
  3. `buildAuthenticTailoredSummary()` had a 1-off `if (/\b(?:data warehous|data mart)\b/i... coreSkillsList = 'SQL, data warehousing, and BI reporting')` branch and `if (/^banking$/i.test(d) ... 'banking fraud/AML analytics')`.
- **Universal Fix:**
  - **Purge every single profile-specific regex and 1-off branch** from `tailor-drafter.js`.
  - Replace them with **universal, profile-agnostic algorithms** that work for ANY candidate and ANY profession (e.g., Registered Nurse -> Clinical Quality Coordinator on NHS Jobs, CPA -> Treasury Risk Manager on Indeed US, Mechanical Engineer -> Reliability Engineer on Bundesagentur für Arbeit, Supply Chain Manager -> Procurement Lead on MyCareersFuture SG, Legal Counsel -> Privacy Officer on SEEK AU, Database Administrator on Canada Job Bank, Full-Stack Developer on LinkedIn):
    - **Dynamic Summary Core Pillars:** Always derived from the intersection of the candidate's `profile.skills` / `gapAnalysis.existing` / `gapAnalysis.supportedByResume` and the boilerplate-stripped JD.
    - **Universal Concept-Driven Capability Synthesizer:** Dynamically builds up to 3 semicolon-separated capability clauses by matching the candidate's verified `CATEGORY_RULES` + evidence stems against the JD's top extracted responsibility themes, citing the candidate's actual verified tools/methods from their profile.
    - **Universal Cadence & Concept Alignment:** Normalizes temporal cadence patterns (`\b(\d+[kKmMbB]?\+?)\s+per\s+(\d+)\s*mins?\b` -> `$1 ... at $2-minute intervals`) and uses universal, generalized concept patterns (never exact sentence matches from one resume).

### Defect 3: Summary Template Leaks, Unbalanced Parentheses, Employer Name in Resume Body & Cross-Sector Carryover
- **Root Cause:**
  1. `parseRoleStructure()` in `title-guard.js` did not strip unmatched `)` / `(` or deduplicate repeated title segments.
  2. `buildAuthenticTailoredSummary()` appended `to support ${companyPossessive} ${targetHeadline}${workAlignment} priorities.`, leaking the target employer name into the resume body.
  3. Sector-counterpart checks (`"clinical teams"`, `"audit and finance teams"`) ran on unstripped JD text, so `"health insurance"` in benefits triggered `"clinical teams"` on non-clinical JDs.
- **Universal Fix:** Clean unmatched brackets and duplicate role tokens in `title-guard.js`, remove target employer names from the resume summary (keep employer names in Cover Letter only), replace vague `"operational deliverables"` with role-adaptive deliverables, and run sector-counterpart checks strictly on `stripJobBoardBoilerplate(jdText)` with unambiguous clinical/role terms.

### Defect 4: Post-Generation Lint & Auto-Repair Gate (`lintTailoredOutput`)
- **Universal Fix:** Add `lintTailoredOutput()` in `scripts/engine/voice-dna.js` (invoked by `verifyFactualGrounding()` and `draftTailoredApplication()`) to catch and repair:
  - Repeated consecutive words (`and and`, `sql sql`, etc.),
  - Unbalanced parentheses/brackets,
  - Target employer name leaks in the resume summary/bullets,
  - Lowercase sentence starts,
  - Any residual `"supporting ... objectives"` suffixes.

### Defect 5: Contradictory Telemetry Across Gap Analysis, Keyword Coverage & Boost Score
- **Root Cause:** `src/routes/jobs.js` computed `gapAnalysis` and `keywordCoverage` separately and never synced `hard_gaps`, `unmatched_requirements`, `supported_by_resume`, or `ats_report`, while `public/js/opportunities.js` read stale scan gaps for one panel and `keyword_coverage` for another, and displayed `"+0% Match Boost"` when `confirmed_skills.length === 0`.
- **Universal Fix:** Reconcile `gapAnalysis` and `keywordCoverage` from one canonical boilerplate-stripped requirement list, sync all fields on `appliedJob` / `resume.json`, compute real **Baseline → Tailored Coverage Lift**, and suppress `"+0% Match Boost"` when no skills are confirmed.

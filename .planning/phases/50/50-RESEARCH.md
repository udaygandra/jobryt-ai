# Phase 50 Research: Scan Yield Funnel Diagnostics & Strict Role-Relevance Precision

## 1. Problem Statement
User report: *"2795 listings examined in the current scan but I got only 16 qualified jobs, and among them also I got jobs which are not even related to my role preference."*

Two separate defects:
1. **Precision** – off-role jobs are being qualified.
2. **Opacity / yield** – 2795 → 16 (0.6%) with no way to see *which gate* removed the other 2779, so we cannot tell whether the funnel is too strict (e.g. 24h freshness, 25 km radius, dedupe) or correct.

## 2. Evidence (the 16 qualified jobs actually stored in `pending_jobs`)
Settings (`data/config/settings.json`): targets = `Data Analyst, Senior Data Analyst, BI Developer, Power BI Analyst, Business Intelligence Analyst, SQL Data Analyst`; location Toronto (CA); freshness 24h; radius 25 km; threshold 60.

| Score | Title | Verdict | Why it passed the gate |
|---|---|---|---|
| 72 | power engineer | ❌ stationary/boiler engineer | token `power` (from "Power BI Analyst") + noun `engineer` (in `developer` family from "BI Developer") |
| 85 | Software Engineer (Python/PL-SQL) | ❌ | `pl-sql` is hyphen-split → token `sql` matches + `engineer` |
| 66 | Dynamics 365/Power Platform – Techno-Functional Consultant | ❌ | `power` + `consultant` (analyst family) |
| 72 / 62 | data administrator (x2) | ❌ admin/clerical | Rule C: ≤2 words and contains `data` |
| 78 | data management specialist | ⚠️ weak | `data` + `specialist` (analyst family) |
| 66 | Senior Technical Specialist, Data Automation | ⚠️ weak | `data` + `specialist` |
| 82 / 74 | business analyst, informatics / business data analyst | ⚠️ borderline | `business` (from "Business Intelligence Analyst") + `analyst` |
| 60 | Lead Financial Data Analyst | ❌ finance | trap E regex only matches `financial analyst`, not `financial data analyst` |
| 81 / 77 | Senior DataOps / Cloud Data Engineer (RQ11486) (x2) | ❌ data engineering | `startsWith('data')` + `engineer` (developer family) |
| 69 | database analyst (DBA) | ⚠️ borderline | `data*` stem + analyst |

Also observed: duplicate reposts (same title at different "companies"), and un-decoded HTML entities in company names (`&amp;`).

## 3. Root Causes (code)
All in `scripts/core/geo-helper.js::isJobRoleRelevant` / `verifyRoleCategoryRelevance` and `scripts/engine/node-logic.js`:

1. **Bag-of-tokens matching.** Domain tokens from *every* target title are pooled into one set. `power`, `business`, `sql`, `bi` become individually sufficient domain signals even though they only mean something as part of the phrase (`Power BI`, `Business Intelligence`).
2. **Over-broad role-noun families.** `analyst → {specialist, scientist, consultant, researcher}` and `developer → {engineer, architect, programmer, specialist}`. A single shared noun family lets `engineer`/`consultant`/`specialist` titles pass on any one weak domain token.
3. **Rule C (≤2-word titles).** Any 1–2 word title containing one domain token passes (`data administrator`, `data entry`).
4. **Stem expansion `startsWith('data')`** makes `dataops`, `database`, `datacenter` count as `data`.
5. **Blacklist traps are phrase-exact.** Finance trap misses `financial data analyst`; no trap for data engineering, administration, DBA, power/boiler engineer.
6. **Title-only gate.** The description is only consulted for bare generic titles. `power engineer` description (boilers, ABSA certificate) is never checked against the candidate's skills.
7. **Score inflation on thin postings.** Canada Job Bank snippets are short, so `computeHeuristicScore` applies the 70% "skills unstated" default (+ location 100, seniority 85) ⇒ ≥60 for almost anything that passes the title gate. `wantsSenior` is not enforced for "Lead".
8. **LLM scoring is effectively bypassed at scale.** `pipeline.js` uses a 3.5 s timeout and disables the LLM for the rest of the scan after 2 failures (`activeScanLLMFailures < 2`), so most of 2795 listings are scored by the heuristic.
9. **No funnel observability.** `stats` only has `totalFetched/freshCount/unseenCount/scoredCount/qualifiedCount/rejectedCount`. Rejections from freshness, geo/workplace, role gate and dedupe are lumped together or invisible. (Note: `data/tracking/last_scan_result.json` was overwritten by the test suite during Phase 49 verification, so the original funnel numbers for this scan are unrecoverable.)

## 4. Proposed Approach

### A. Funnel diagnostics (do this first — drives all tuning)
- In `processMicroBatch` count and record per-gate rejects: `rejectedFreshness`, `rejectedGeo`, `rejectedWorkplace`, `rejectedRole`, `rejectedDuplicate`, `rejectedScore`, plus a capped sample (≤5 titles + reason) per gate.
- Persist in `activeScanState.stats` → `last_scan_result.json` → `/api/pipeline/status`.
- Render a "Why only N qualified?" funnel strip in the Scan Insights modal (Ingest → Fresh → Geo/Workplace → Role → Unseen → Score ≥ threshold).
- Stop tests from clobbering the real `last_scan_result.json` (tests should use a temp `DATA_DIR`/path).

### B. Phrase-aware role relevance (precision)
Replace bag-of-tokens with a **per-target-title matcher**:
1. For each target title, build `{domainPhrase, roleNoun, seniority}` (e.g. `Power BI Analyst` → domainPhrase `power bi`, noun `analyst`).
2. A job title matches a target only if it contains **the full domain phrase** (or an explicit alias list: `bi`↔`business intelligence`, `sql`, `reporting`) **and** a role noun from a *tight* same-family set (`analyst ↔ analyst/analytics/reporting`; `developer ↔ developer/engineer` only when the domain phrase is BI/Power BI/SQL/Reporting).
3. Single-token domains (`data`) must be paired with the target's own noun (`data analyst`), not `data administrator/engineer/specialist`.
4. Remove Rule C and the `startsWith('data')` stem; keep stemming limited to inflections (`analyst/analysts/analytics`).
5. Add explicit exclusion families driven by the candidate's *target disciplines* (not job-title blacklists): data-engineering (`data engineer|dataops|etl developer`), admin/clerical (`data entry|administrator|clerk`), trades (`power engineer|stationary|boiler`), generic software (`software engineer|full stack`), finance prefix variants (`financial|finance .* analyst` anywhere in title), DBA unless targeted.
6. **Description corroboration:** require ≥N (default 2) candidate skill/target-domain terms in the description *or* title-phrase exact match; otherwise reject as "role unrelated".

### C. Scoring calibration
- Cap the "skills unstated" default at 55 (below threshold) unless the title phrase-match is exact — thin postings must earn their way in.
- Apply seniority penalty for `Lead` when targets are IC non-lead (already partly present, make it a score cap ≤ 59 for Lead/Principal when `wantsLead` false and candidate is mid-level).
- Raise LLM coverage: increase timeout (3.5 s → ~12 s), circuit-breaker after 5 consecutive failures with auto-reset, and score only the post-gate survivors so LLM calls are bounded.

### D. Quality-of-life fixes found along the way
- Decode HTML entities (`&amp;`) in `company`/`title` at ingestion (`toLightweightJobDTO`).
- Collapse repost duplicates by normalized title + requisition id (`RQ\d+`) + description hash across companies.

## 5. Risks / Trade-offs
- Tighter gate lowers raw yield; the funnel diagnostics (A) must ship first so we can verify recall isn't hurt (use a recorded fixture of the 2795-listing scan where possible).
- Real recall fix is likely upstream: freshness 24 h, 25 km radius and dedupe-vs-seen are probable big droppers. We make them visible, and only suggest (not silently change) widening.

## 6. Verification Strategy
- Fixture test with the 16 listed titles: all ❌ must be rejected; legitimate `data analyst`, `business intelligence analyst`, `power bi developer`, `bi developer`, `sql data analyst`, `senior data analyst`, `reporting analyst` must pass.
- Funnel counters sum check: `totalFetched = Σ rejects + scored`.
- Existing relevance suites (`test-universal-role-discovery`, `test-zero-hardcoding`, `test-phase42-*`, `test-hr-calibrated-*`) must stay green.

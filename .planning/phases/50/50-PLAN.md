# Phase 50 Plan: Scan Yield Funnel Diagnostics & Strict Role-Relevance Precision

## Objective
Make every scan explain *why* listings were dropped (funnel diagnostics), stop off-role jobs (e.g. `power engineer`, `data administrator`, `Software Engineer (PL-SQL)`, `Data Engineer`, `Financial Data Analyst`) from qualifying, and calibrate scoring so thin postings can't coast above the threshold. See `50-RESEARCH.md` for evidence and root causes.

---

## Plans

### Plan 50.1: Per-Gate Funnel Diagnostics (Backend + Scan Insights UI)
- **Files:** `src/routes/pipeline.js`, `public/index.html`, `public/js/opportunities.js`, `public/css/theme.css`
- **Actions:**
  - Extend `currentScan.stats` with `rejectedFreshness`, `rejectedGeo`, `rejectedWorkplace`, `rejectedRole`, `rejectedDuplicate`, `rejectedScore` and `rejectSamples` (≤5 `{title, company, reason}` per gate).
  - In `processMicroBatch`, split the chained filters so each gate's drop count/sample is recorded (freshness → geo → workplace → role gate → dedupe → scoring).
  - Persist via `saveLastScanResult` and expose through `/api/pipeline/status`.
  - Add a "Why only N qualified?" funnel strip + expandable reject samples to `#scan-modal` (dual-theme).
  - Make tests stop overwriting the real `data/tracking/last_scan_result.json` (use temp dir or env override in `getLastScanResult/saveLastScanResult`).

### Plan 50.2: Phrase-Aware Role Relevance Engine
- **File:** `scripts/core/geo-helper.js` (`isJobRoleRelevant`, `verifyRoleCategoryRelevance`)
- **Actions:**
  - Parse each target title into `{domainPhrase, roleNoun, seniority}`; match per target (no pooled token bag).
  - Require full domain phrase (with alias table: `bi`/`business intelligence`/`power bi`, `sql`, `reporting`, `analytics`) + tight same-family noun.
  - Single-token domain (`data`) must pair with the target's own noun; remove Rule C and `startsWith('data')` stem.
  - Add discipline-driven exclusions: data-engineering, admin/clerical, trades (`power engineer`, `stationary`, `boiler`), generic software engineering, finance qualifier anywhere in title, DBA unless targeted.
  - Description corroboration: require ≥2 candidate skill/domain terms in the description unless the title contains an exact target phrase.
  - Keep behavior generic (no hardcoded user-specific titles) to satisfy existing zero-hardcoding tests.

### Plan 50.3: Scoring Calibration & LLM Coverage
- **Files:** `scripts/engine/node-logic.js`, `src/routes/pipeline.js`
- **Actions:**
  - Cap "skills unstated" default to 55 unless title is an exact target-phrase match.
  - Cap Lead/Principal for non-lead targets at <threshold.
  - LLM: raise per-call timeout (~12 s), circuit breaker after 5 consecutive failures with auto-reset, score only post-gate survivors.

### Plan 50.4: Ingestion Hygiene
- **Files:** `scripts/engine/node-logic.js`, `src/routes/pipeline.js`
- **Actions:**
  - Decode HTML entities in `title`/`company`/`location` (`&amp;` → `&`) in `toLightweightJobDTO`.
  - Repost collapse: normalized title + requisition id (`RQ\d+`) + description hash across companies.

### Plan 50.5: Tests & Regression
- **File:** `tests/test-phase50-funnel-and-role-precision.test.js`
- **Actions:**
  - Fixture of the 16 observed titles: junk rejected, legitimate data/BI titles accepted.
  - Funnel counter invariant: `totalFetched = Σ rejects + scored`.
  - `/api/pipeline/status` exposes funnel stats; `#scan-modal` funnel elements exist.
  - HTML-entity decode and repost-collapse unit tests.
  - Run full suite; existing relevance/scoring suites must pass.

---

## Success Criteria
- None of the ❌ titles from the evidence table qualify for the user's current settings.
- Scan Insights shows a per-gate funnel that sums to total examined.
- No regression in existing tests.

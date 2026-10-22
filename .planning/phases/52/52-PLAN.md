# Phase 52 Plan: Business-Hours Freshness Window Ceiling & Hierarchical Geo-Inference Fallback Ladder

## Objective
Eliminate false job rejections and recover active opportunities by implementing:
1. **Business-Hours Freshness Window Ceiling**: Ceil the freshness filter to previous day(s) business hours (08:00 AM). When scanning on Tuesday at 11:30 PM with a 24h setting, allow all jobs posted during Monday business hours (8:00 AM - 11:30 PM). Similarly for 36h, 48h, and weekend bridges.
2. **Hierarchical Geo-Inference Fallback Ladder**: When city metadata is omitted or sparse, resolve location progressively through 5 levels (Level 1: Exact Municipal GPS -> Level 2: Metro Clusters -> Level 3: Province/State/Nationwide -> Level 4: Board Jurisdiction -> Level 5: Remote Board Provenance).

---

## Plans

### Plan 52.1: Business-Hours Freshness Window Ceiling Engine
- **Files:** `scripts/engine/node-logic.js`, `src/routes/pipeline.js`
- **Actions:**
  - Create and export `calculateEffectiveFreshnessWindowMs(freshnessHours, now, timezone)`:
    - Base window: `freshnessHours * 3600 * 1000`.
    - Business hours ceiling: For a 24h setting, determine the previous business day and anchor the start of the window at 08:00:00 AM.
    - If scanning at 11:30 PM on Tuesday, the window reaches back to Monday 08:00 AM (covering ~39.5h total, ensuring full coverage of Monday's business day).
    - If scanning at 11:30 PM on Thursday with a 36h setting, the window reaches back to Wednesday 08:00 AM.
    - If scanning on Monday or Tuesday morning, bridge across the weekend back to Friday 08:00 AM.
    - Take `Math.max(standardWindowMs, businessCeilingMs)`.
  - Update `runFreshnessFilter()` in `scripts/engine/node-logic.js` to utilize `calculateEffectiveFreshnessWindowMs()`.
  - Update `processMicroBatch` in `src/routes/pipeline.js` to use the business-hours ceiling for `maxAgeMs`.

### Plan 52.2: Hierarchical Geo-Inference Fallback Ladder Engine
- **File:** `scripts/core/geo-helper.js`
- **Actions:**
  - Create and export `resolveHierarchicalGeo(jobLoc, candidateLocations, countryScope, jobDesc, boardSource)`:
    - **Level 1 (Exact)**: City + Province/State (e.g., `Toronto, ON`, `Austin, TX`) -> Exact GPS Haversine calculation against candidate commute radius.
    - **Level 2 (Metro Cluster)**: Region / Metro (e.g., `GTA`, `Greater Toronto Area`, `Bay Area`, `Tri-State`, `Metro Vancouver`, `Greater London`, `DFW Metroplex`) -> Metro center GPS & cluster match (score 85-90).
    - **Level 3 (Nationwide / Province / State)**: `Ontario, Canada`, `California`, `Texas`, `Canada Wide`, `US National` -> Full in-country regional pass (score 85).
    - **Level 4 (Board Jurisdiction)**: `canada_job_bank` -> CA, `usajobs` -> US, `arbeitsagentur` -> DE, `mycareersfuture` -> SG, `reed` -> GB, `naukri` -> IN, `bayt` -> AE, `seek` -> AU, `wttj` -> FR. If board matches candidate country scope -> pass with country-level score (85).
    - **Level 5 (Remote Board Provenance)**: `jobicy`, `remotive`, `himalayas`, `arbeitnow (remote)` -> Automatically classified as Remote -> 100% remote location pass.
  - Update `isJobLocationEligible()` and `calculateLocationFitScore()` to accept `boardSource` and integrate the ladder.

### Plan 52.3: Integration into Scoring Pipeline & Location Gate
- **Files:** `scripts/engine/scoring-v2.js`, `src/routes/pipeline.js`, `scripts/engine/node-logic.js`
- **Actions:**
  - Update `locationGate(job, profile, settings)` in `scripts/engine/scoring-v2.js` to pass `job.source` into the hierarchical geo ladder.
  - In `src/routes/pipeline.js`, pass `job.source` to `isJobLocationEligible()` during the micro-batch geo gate.
  - Ensure jobs originating from official government boards (e.g. Canada Job Bank for Canadian candidates) are never falsely rejected as `> 50km` when city strings are sparse.

### Plan 52.4: Verification & Automated Test Suite
- **File:** `tests/test-phase52-freshness-ceiling-and-geo-ladder.test.js`
- **Actions:**
  - Test 1: Tuesday 11:30 PM scan under 24h setting accepts Monday 8:00 AM - 11:30 PM postings.
  - Test 2: Thursday 11:30 PM scan under 36h setting accepts Wednesday 8:00 AM postings.
  - Test 3: Monday morning scan bridges weekend back to Friday 8:00 AM.
  - Test 4: Level 1 (Exact Municipal GPS) and Level 2 (Metro Cluster e.g. GTA) pass correctly.
  - Test 5: Level 3 (Ontario, Canada without city) passes with country score 85 for Canadian candidate.
  - Test 6: Level 4 (Canada Job Bank without city) passes under Board Jurisdiction for Canadian candidate.
  - Test 7: Level 5 (Jobicy / Remotive / Himalayas) passes with 100% remote location score.
  - Test 8: Full regression suite (`npm test`) passes with zero failures.

---

## Success Criteria
- A Tuesday 11:30 PM scan with 24h preference recovers Monday business-hours postings.
- Canada Job Bank postings without city metadata pass under Board Jurisdiction without being dropped as `> 50km`.
- Remote board feeds automatically inherit remote work mode.
- All test suites pass 100% with zero regressions.

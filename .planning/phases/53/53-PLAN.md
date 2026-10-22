# Phase 53 Plan: Strict Physical Commute Isolation & Conditioned Geo-Ladder Fallback

## Objective
Prevent out-of-province / out-of-radius on-site and hybrid positions (e.g. `Calgary (AB)`, `Laval (QC)` for a `Toronto, ON` candidate) from falsely qualifying via board jurisdiction or provincial fallbacks, while preserving true fallbacks for sparse/missing locations and 100% remote positions.

---

## Plans

### Plan 53.1: Conditioned Geo-Ladder Fallback in `geo-helper.js`
- **File:** `scripts/core/geo-helper.js`
- **Actions:**
  - Update `resolveHierarchicalGeo(jobLoc, candidateLocations, countryScope, jobDesc, boardSource, isJobRemote)`:
    - If job is verified Remote (or remote board feed), Level 5 / Remote pass applies (score 100).
    - If job specifies an **explicit known physical city** (e.g. `Calgary`, `Laval`, `Vancouver`, `Dallas`, `Berlin`):
      - Compute Haversine distance to candidate's locations.
      - If distance <= commuteRadiusKm (default 50 km) -> Level 1 Exact GPS Pass (score 90–100).
      - If distance > commuteRadiusKm -> Level 1 Hard Rejection (`pass: false`, `score: 15`, `reason: 'Outside commute radius'`).
      - **CRITICAL**: Do NOT allow out-of-radius physical cities to fall through to Level 3 (Province) or Level 4 (Board Jurisdiction)!
    - If job location is **empty, null, "Remote / Unspecified", "Canada", "United States", or pure province/state**:
      - Level 4 (Board Jurisdiction) and Level 3 (Nationwide/Regional) trigger gracefully, awarding score 85.
  - Update `isJobLocationEligible()`:
    - Remove the top-level unconditional board loop that bypassed city filtering.
    - Only allow Level 4 Board Jurisdiction bypass when the job location is blank/unspecified or remote, NOT when an explicit out-of-radius city is present.
  - Update `calculateLocationFitScore()`:
    - Do not return 85 for Level 4 if the job has an explicit municipal conflict.

### Plan 53.2: Scoring & Location Gate Harmonization
- **File:** `scripts/engine/scoring-v2.js`
- **Actions:**
  - Ensure `locationGate` respects the conditioned ladder:
    - Jobs with explicit distant cities get `pass = false, score = 15`.
    - Blank/sparse listings from verified national boards (`canada_job_bank`, `usajobs`) get `pass = true, score = 85`.
    - Nationwide remote postings get `pass = true, score = 100`.

### Plan 53.3: Verification Suite
- **File:** `tests/test-phase53-strict-commute-isolation-and-ladder.test.js`
- **Actions:**
  - Test 1: `Location Calgary (AB)` on `Toronto, ON` candidate (50 km radius) -> REJECTED (`pass: false, score: 15`).
  - Test 2: `Location Laval (QC)` on `Toronto, ON` candidate (50 km radius) -> REJECTED (`pass: false, score: 15`).
  - Test 3: `Mississauga, ON` on `Toronto, ON` candidate (50 km radius) -> ACCEPTED (`pass: true, score >= 90`).
  - Test 4: Blank location from `canada_job_bank` on Canadian candidate -> ACCEPTED (`pass: true, score = 85`).
  - Test 5: `Remote in Canada` from `canada_job_bank` -> ACCEPTED (`pass: true, score = 100`).
  - Test 6: Universal multi-country verification (US candidate in `Austin, TX` rejects `Seattle, WA` onsite, accepts blank `usajobs`).
  - Test 7: Full regression test suite passing.

---

## Success Criteria
- Jobs in Calgary and Laval NEVER appear in Toronto candidate scan results unless explicitly remote.
- Canada Job Bank postings that actually omit location continue to be protected and awarded score 85.
- Universal applicability across all countries, work types, and boards.

# Phase 53 Research: Strict Physical Commute Isolation & Fallback Ladder Conditioning

## Problem Analysis
In Phase 52, we introduced a 5-Level Hierarchical Geo-Inference Fallback Ladder:
- Level 1: Exact Municipal GPS
- Level 2: Metro Cluster
- Level 3: Regional / Province / Nationwide
- Level 4: Board Jurisdiction Match (e.g. `canada_job_bank` -> `CA`, `usajobs` -> `US`)
- Level 5: Remote Board Provenance

### The Bug (Observed in User's Screenshot):
When a candidate specifies a single city with a km radius (e.g., `Toronto, ON` with 50 km radius) and physical/hybrid preferences:
1. `resolveHierarchicalGeo` and `isJobLocationEligible` evaluated **Level 4 (Board Jurisdiction Match)** unconditionally at the very top:
   ```javascript
   // In isJobLocationEligible():
   if (normSource) {
     for (const [boardKey, jurisdiction] of Object.entries(BOARD_JURISDICTIONS)) {
       if (normSource.includes(boardKey)) {
         if (countryScope === jurisdiction) return true; // <-- BUG!
       }
     }
   }
   ```
2. When jobs came in from `canada_job_bank` with explicit physical cities in other provinces:
   - `Location Calgary (AB)` (Alberta - ~2,700 km away)
   - `Location Laval (QC)` (Quebec - ~500 km away)
   They bypassed the city/distance filter completely and were marked eligible (`pass = true`, `score = 85`) because their source was `canada_job_bank` and candidate's country was `CA`.
3. In `calculateLocationFitScore()`:
   ```javascript
   const ladderRes = resolveHierarchicalGeo(jobLoc, candidateLocations, countryScope, descText, boardSource);
   if (ladderRes.pass && (ladderRes.level >= 3 || ladderRes.isRemote)) {
     return ladderRes.score; // <-- BUG! Returned 85 directly without checking if the job had an explicit conflicting physical city!
   }
   ```

## The Solution: True Fallback Ladder
A "Fallback Ladder" must only step down to lower tiers (Level 3/4) **when higher tiers cannot resolve** or **when location information is missing/sparse/nationwide**:
1. **Physical Conflict Precedence**:
   - If a job has an **explicit municipal physical location** (e.g. `Calgary, AB`, `Laval, QC`, `Vancouver, BC`, `Dallas, TX`, `Munich, Germany`) that is NOT remote, and candidate specified explicit commuting cities (e.g. `Toronto, ON`), **Level 1 (Exact GPS distance)** MUST dictate eligibility!
   - Distance > Commute Radius (e.g. 2,710 km > 50 km) => HARD REJECTION (`pass = false`, `score = 15`).
   - It must NEVER fall back to Level 3 or Level 4!
2. **When Level 4 (Board Jurisdiction) & Level 3 (Nationwide/Province) Apply**:
   - ONLY when `jobLoc` is **empty**, **unspecified**, `Remote`, `Canada`, `Canada-wide`, `United States`, or `Multiple Locations` (i.e. where no specific contradictory city was provided).
   - If the job posting says `Location Calgary (AB)`, that is NOT missing location info—it is an explicit physical location 2,700 km away!
3. **Remote Override Preservation**:
   - If a job is explicitly detected as Remote (e.g. `Calgary, AB (Remote)` or `Remote in Canada` or provenance from `remotive`/`jobicy`), it is 100% eligible across the country.
   - But for on-site or hybrid roles, conflicting physical cities outside the candidate's radius MUST be rejected.

## Universal Scope & Zero Hardcoding
- Works across all 18+ countries (US, CA, GB, DE, SG, IN, AU, etc.).
- Evaluates any candidate city and commute radius dynamically.
- Maintains 100% remote job acceptance nationwide.

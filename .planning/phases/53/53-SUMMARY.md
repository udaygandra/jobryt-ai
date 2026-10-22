# Phase 53 Summary: Strict Physical Commute Isolation & Conditioned Geo-Ladder Fallback

## 1. Overview
In Phase 53, we eliminated the out-of-province/out-of-radius leakage where on-site and hybrid positions from distant cities (e.g. `Calgary (AB)` at ~2,710 km and `Laval (QC)` at ~498 km for a candidate targeting `Toronto, ON` with a 50 km commute radius) falsely qualified with score 85 via board jurisdiction or provincial fallbacks.

The resolution establishes strict physical commute isolation (Level 1 Exact Municipal GPS and Level 2 Metro Cluster) that acts as a hard gate whenever an explicit city is specified, while cleanly preserving Level 3 (Nationwide/Regional) and Level 4 (Board Jurisdiction) fallbacks exclusively for genuinely missing, blank, or nationwide postings, and Level 5 for 100% remote roles.

---

## 2. Key Changes Made

### A. Core Geo Intelligence (`scripts/core/geo-helper.js`)
1. **Conditioned Geo-Ladder Order & Hard Rejection:**
   - **Remote Pass (Level 5):** If a job is verified Remote (or remote board feed), it receives a Level 5 nationwide pass with score 100.
   - **Explicit Physical City Check (Level 1 / 2):** If the listing specifies a recognized municipal city (e.g., `Calgary`, `Laval`, `Seattle`, `Austin`):
     - Calculates Haversine GPS commute distance to the candidate's target location(s).
     - If distance $\le$ `commuteRadiusKm` (e.g., Mississauga $\approx$ 22 km): Passes Level 1 with score 90–100.
     - If distance $>$ `commuteRadiusKm`: **Immediately hard-rejects** (`pass: false`, `score: 15`, `reason: 'Outside commute radius'`).
     - **Crucial Rule:** Out-of-radius physical cities are strictly forbidden from falling through to Level 3 or Level 4.
   - **Genuinely Sparse / Blank Fallbacks (Level 3 / 4):**
     - Fallback to Level 4 (Board Jurisdiction, score 85) and Level 3 (Nationwide/Province, score 85) triggers **only** when the job location is blank, omitted, `"Canada"`, `"United States"`, or `"Remote / Unspecified"`.
2. **`isJobLocationEligible` and `calculateLocationFitScore`:**
   - Accept and propagate `commuteRadiusKm`.
   - Removed the top-level unconditional board loop that previously bypassed city distance checks for boards like `canada_job_bank`.

### B. Pipeline & Scoring Integration
1. **`scripts/engine/scoring-v2.js`:**
   - Updated `locationGate` to pass candidate's configured `commuteRadius` into `isJobLocationEligible` and `calculateLocationFitScore`.
   - Retains deterministic, code-driven gate isolation.
2. **`scripts/engine/node-logic.js`:**
   - In `runGeoFilter`, passes `profile.commute_radius_km || 50` into `isJobLocationEligible`.
3. **`src/routes/pipeline.js`:**
   - In the streaming micro-batch geo filter, passes `settings.commute_radius_km || 50` into `isJobLocationEligible`.

---

## 3. Verification & Test Results

### Test Suite (`tests/test-phase53-strict-commute-isolation-and-ladder.test.js`)
- **Pillar 1:** `Location Calgary (AB)` on Toronto candidate (50 km radius) $\rightarrow$ **REJECTED** (`pass: false`, `score: 15`).
- **Pillar 2:** `Location Laval (QC)` on Toronto candidate (50 km radius) $\rightarrow$ **REJECTED** (`pass: false`, `score: 15`).
- **Pillar 3:** `Mississauga, ON` (~22 km) on Toronto candidate $\rightarrow$ **ACCEPTED** (`pass: true`, `score >= 90`).
- **Pillar 4:** Blank location from Canada Job Bank $\rightarrow$ **ACCEPTED** via Level 4 fallback (`pass: true`, `score: 85`).
- **Pillar 5:** Remote posting in Canada $\rightarrow$ **ACCEPTED** nationwide with 100% score (`pass: true`, `score: 100`).
- **Pillar 6:** Universal generality: US candidate in Austin, TX rejects Seattle, WA on-site while accepting nationwide remote and blank federal jobs.
- **Pillar 7:** Full regression suite passing.

All 7/7 phase tests and regression tests passed 100% green. Container `jobryt-ai-web-1` was restarted and verified operational.

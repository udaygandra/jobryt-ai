# Phase 52 Research: Business-Hours Freshness Window Ceiling & Hierarchical Geo-Inference Fallback Ladder

## 1. Problem Statement & User Directive
The user specified two concrete, high-impact improvements to eliminate false job drops and recover active opportunities:

### Directive 1: Business-Hours-Aware Freshness Ceiling
> *"If user scans at Tuesday at 11:30 pm and his preference is 24hrs make sure you allow even the jobs Monday hours 8am 11:30pm as well (ceil to previous day business hours). Same for 36 hours if user scans at 11:30 pm on Thursday and he should even get the before day 8am till 11:30pm too."*

**The Flaw in Strict Clock Math:**
A naive mechanical cutoff (`now - 24.00 hours`) assumes uniform posting 24/7. In reality:
- Employers and recruiters post jobs during business hours (8:00 AM – 5:00 PM).
- If a candidate scans at 11:30 PM on Tuesday with a 24h preference:
  - Strict cutoff: Tuesday 11:30 PM - 24h = Monday 11:30 PM.
  - Jobs posted on Monday at 9:00 AM, 11:30 AM, or 3:00 PM are 32–38 hours old and are dropped by the `> Window` gate!
  - Yet Monday daytime was the immediately preceding business day!
- **Solution**: Compute an **effective business window ceiling**. For an `N`-hour preference, determine how many business days back it represents (e.g., 24h = 1 day back; 36h–48h = 2 days back) and stretch the window back to **08:00 AM of that day** (accounting for weekends if scanning on Monday/Tuesday).

---

### Directive 2: Hierarchical Geo-Inference Fallback Ladder
> *"Make sure even this should work:*
> *Hierarchical Geo-Inference Fallback Ladder:*
> *When city is missing, step up the ladder:*
> *Level 1 (Exact): City + Province/State (e.g., Toronto, ON) → Exact GPS Haversine calculation.*
> *Level 2 (Metro Cluster): Region (e.g., GTA, Bay Area, Tri-State) → Metro center GPS.*
> *Level 3 (Nationwide / Province): Ontario, Canada or Canada Wide → Full in-country pass*
> *Level 4 (Board Jurisdiction): Canada Job Bank / USAJobs → Country-level pass."*

**The Flaw in Pure Municipal Haversine Math:**
- When an API feed (e.g. Canada Job Bank, Adzuna, or Indeed) leaves the city field empty or states `"Ontario, Canada"`, pure coordinate distance fails and flags the job as `> 50km`.
- However, Canada Job Bank listings are legally guaranteed to be in Canada, and USAJobs listings are legally guaranteed to be in the US.
- Furthermore, remote boards (`himalayas`, `remotive`, `jobicy`) are inherently remote.
- **Solution**: Implement a 5-Level Hierarchical Geo-Inference Fallback Ladder that resolves location progressively from exact municipal coordinates down to board jurisdiction and remote provenance.

---

## 2. Technical Architecture

### A. Freshness Ceiling Engine (`calculateEffectiveFreshnessWindowMs`)
```javascript
function calculateEffectiveFreshnessWindowMs(freshnessHours, now = new Date(), timezone = 'UTC') {
  if (!freshnessHours || freshnessHours <= 0) return Infinity;
  
  // Base mechanical window
  const standardMs = freshnessHours * 60 * 60 * 1000;
  
  // Calculate business days back:
  // 1-24h = 1 business day back (e.g. Tuesday 11:30 PM -> Monday 08:00 AM)
  // 25-48h = 2 business days back (e.g. Thursday 11:30 PM -> Tuesday 08:00 AM)
  // 49-72h = 3 business days back
  const daysBack = Math.max(1, Math.ceil(freshnessHours / 24));
  
  // Target date set to daysBack business days ago at 08:00:00 AM
  // If stepping across weekend (e.g. Monday scanning -> Friday 8 AM), adjust calendar days
  ...
  return Math.max(standardMs, nowMs - businessStartMs);
}
```

### B. Hierarchical Geo-Inference Ladder (`resolveHierarchicalGeo`)
```
Step 1: Check Exact City + Region (Level 1)
  └─ If found: Calculate Haversine distance to candidate location(s).
     If distance <= commute_radius_km -> PASS (Level 1 Exact, 90-100%).

Step 2: Check Metro Cluster (Level 2)
  └─ Recognizes 'GTA', 'Greater Toronto', 'Bay Area', 'Tri-State', 'Metro Vancouver', 'DFW Metroplex'.
     If candidate is in that metro cluster -> PASS (Level 2 Metro, 85-90%).

Step 3: Check Province / State / Regional Nationwide (Level 3)
  └─ Recognizes 'Ontario, Canada', 'California', 'Texas', 'Canada Wide', 'US National'.
     If region aligns with candidate country/province -> PASS (Level 3 Regional, 85%).

Step 4: Check Board Jurisdiction (Level 4)
  └─ Canada Job Bank -> CA
  └─ USAJOBS -> US
  └─ Bundesagentur für Arbeit -> DE
  └─ MyCareersFuture -> SG
  └─ Reed / DWP -> GB
     If board jurisdiction matches candidate country scope -> PASS (Level 4 Board Jurisdiction, 80%).

Step 5: Check Board Remote Provenance (Level 5)
  └─ Jobicy, Remotive, Himalayas, ArbeitNow Remote feed
     -> Automatically classified as Remote -> PASS (Level 5 Remote, 100%).
```

---

## 3. Scope of Impact & Verification
- **Files to Modify**:
  - `scripts/core/geo-helper.js`: Implement `resolveHierarchicalGeo`, update `isJobLocationEligible`, `calculateLocationFitScore`, `calculateCommuteDistanceKm`.
  - `scripts/engine/node-logic.js`: Implement `calculateEffectiveFreshnessWindowMs`, update `runFreshnessFilter`, `runGeoFilter`.
  - `src/routes/pipeline.js`: Apply the business-hours ceiling and board jurisdiction in `processMicroBatch`.
  - `scripts/engine/scoring-v2.js`: Connect hierarchical ladder to `locationGate`.
- **Automated Verification**:
  - Unit tests verifying Monday 8:00 AM inclusion for Tuesday 11:30 PM scans under 24h.
  - Unit tests verifying Thursday 11:30 PM scan covering previous day 8:00 AM under 36h.
  - Multi-level geo tests for Level 1, Level 2, Level 3, Level 4 (Job Bank in Canada), and Level 5 (Remote feeds).
  - Full regression pass across all 23+ E2E tests and job boards.

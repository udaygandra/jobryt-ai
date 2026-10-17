# Phase 36 Technical Research: Aggregator-Grade Pipeline Architecture & Complete Evaluation

## 1. Industry Aggregator Architecture vs. Our Current Pipeline

Top job aggregation systems (Google for Jobs, Indeed, LinkedIn, ZipRecruiter) follow a strict two-stage funnel:

```
[Target Role / Query + Location]
       │
       ▼  STAGE 1: Recall Phase (Candidate Retrieval)
[Board Connectors / Crawlers] 
(Fetches listings returned by source APIs for search keywords; NO premature binary regex dropping)
       │
       ▼  STAGE 2: Precision Phase (Complete Evaluation)
[Universal Scoring & Evaluation Engine]
- Evaluates Candidate Skills (Resume vs. JD)
- Evaluates Semantic Title Alignment (Dynamic token/stem overlap; NO hardcoded mappings)
- Evaluates Seniority Fit (Continuous curve; NO artificial cliff drops)
- Evaluates Location & Work Mode (Commute radius, hybrid, remote preferences)
       │
       ▼  STAGE 3: Quality Gate (User Settings Threshold)
[Settings Filters & Threshold Gate]
(Preserves all user settings: score_threshold, work_type, location, country_scope)
       │
       ▼
[High-Yield Top-Tier Opportunities Deck]
```

### The Flaw in the Legacy Architecture:
Previously, the crawler connectors were acting as rigid, premature binary filters:
- When a board like Jobicy, Remotive, Dice, USAJOBS, or Indeed returned 20 jobs matching the user's searched role, a rigid regex check (`isJobRoleRelevant`) ran *inside* the fetch adapter and dropped 18 of them before the evaluation engine ever saw them.
- If a listing was from a company that defaulted to `"Remote Employer"`, deduplication permanently blocked all future jobs with that title.
- If a listing had a brief excerpt, the skills engine scored it 38% simply because 15 bullet points were missing.
- If a candidate with 5 years experience had a "Lead" or "Senior" title in the results, it was capped at 45% (rejected).

---

## 2. Guiding Principles for Phase 36

1. **Zero Hardcoded Mapping Logic:**
   - Do NOT create static dictionaries mapping `"Job A" -> "Job B"`.
   - Use dynamic stemming, title token overlap, and the semantic AI/heuristic model.

2. **Complete Evaluation Before Any Rejection:**
   - No job is rejected silently inside a crawler. Every retrieved listing is evaluated across skills, seniority, location, and role fit, producing a transparent score and explanation (`why_this_fits`).

3. **Settings Integrity Preserved:**
   - User settings in Settings (target roles, target locations, country scope, workplace mode, commute radius, score threshold) remain 100% authoritative.
   - The threshold gate (`score_threshold`) continues to filter the final qualified list, but now operates on completely and fairly evaluated jobs.

4. **Entity-Safe Deduplication:**
   - Deduplication uses canonical job IDs and clean URLs.
   - Placeholder companies (`Employer`, `Remote Employer`, `Tech Employer`) do not trigger false cross-job collisions.

---

## 3. Detailed Plan Structure
- **Plan 36.1:** Connectors & Ingestion Architecture (Recall Phase)
- **Plan 36.2:** Universal Semantic Evaluation & Scoring Calibration (Precision Phase)
- **Plan 36.3:** Multi-Board Yield Benchmark & Regression Verification

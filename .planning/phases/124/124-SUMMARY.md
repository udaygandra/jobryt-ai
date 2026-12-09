# Phase 124 Summary: Single-Box In-Place JD Expansion, Literal `\n` Cleanup, On-Demand Hydration & Partial-JD Guidance

## Status: ✅ Complete

## Changes Made
1. **On-Demand Hydration Telemetry ([src/routes/jobs.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/jobs.js))**:
   - Upgraded `POST /api/jobs/:id/refresh-details` to attempt free on-demand full-JD retrieval via `enrichJobRecord(job, true)`, persist improved descriptions to SQLite (`pending_jobs`), and return `{ success, hydrated, isPartial, description, source, reason }` explaining why any remaining preview is partial.
2. **Unified Single-Box In-Place Expansion & Clean Typography ([public/js/opportunities.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js), [public/js/custom-tailor.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/custom-tailor.js))**:
   - Added `normalizeRawJobDescription()` to convert literal `\\r\\n`, `\\n`, `\\r`, `\\t` into real newlines/bullets and collapse duplicate `"Job Description Job Description"` prefixes.
   - Eliminated the duplicate sibling `Full Job Specification & Requirements` drawer across both [opportunities.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js) and [custom-tailor.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/custom-tailor.js); clicking **Load/Read full description** now swaps `#jd-preview-*` with `#jd-full-*` **in-place inside the same container**.
   - Added `isPartialJobDescription()` and `buildPartialJdNoticeHtml()` to trigger automatic on-demand hydration when expanding partial/truncated cards, and if still partial, render a transparent source-specific notice (Adzuna 500-char preview / LinkedIn rate limit / board restriction) with **Open Original Posting ↗** and **Search Full Posting on Google ↗** links.
   - Removed static `"Job Board Posting"` and `"ATS-Tailored PDF & Cover Letter Pipeline"` filler; card footer now surfaces `job.why_this_fits` / `job.reasoning`.

## Verification Results
- `node --check src/routes/jobs.js && node --check public/js/opportunities.js && node --check public/js/custom-tailor.js` — Passed
- [tests/test-phase124-jd-card-ux.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase124-jd-card-ux.test.js) — **4/4** passed
- [tests/test-phase122-scoring-transparency.test.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase122-scoring-transparency.test.js) — **4/4** passed

# Phase 93 Plan: Fix Run Scan Button Syntax Breakage, Enable Instant Real-Time Job Streaming & Calibrate LLM Scoring Rate Limits

## Objective
Resolve the critical frontend script syntax error in `public/js/opportunities.js` that broke the "Run Scan" button and prevented jobs from displaying; implement instant real-time progressive job card rendering as multi-board crawler adapters ingest opportunities; auto-switch to the Opportunities tab when scanning from any page; and calibrate LLM scoring concurrency to respect Gemini Free Tier rate limits with seamless multi-key rotation.

---

## Root Cause Analysis
1. **Critical JavaScript SyntaxError Breaking Script Execution:**
   - In `public/js/opportunities.js` at line 1808, `const letterText = appliedJob.cover_letter || '';` and its associated variables were declared twice in `showApplicationPrompt()`.
   - Modern browsers threw `SyntaxError: Identifier 'letterText' has already been declared`, causing the browser to abort parsing `opportunities.js`.
   - Consequently, global functions (`triggerPipelineScan`, `loadPendingJobs`, `checkScanStatus`, `filterOpportunities`) failed to register on `window`. Clicking `#btn-scan` threw `ReferenceError: triggerPipelineScan is not defined` and nothing happened.
2. **Missing Navigation Auto-Switch on Run Scan:**
   - When the user clicked `#btn-scan` in the global header while viewing Settings, Profile, or Applied, the application did not navigate to the Opportunities tab. The scan ran silently in the background with zero visible feedback.
3. **Delta Hydration & Instant Display Bottlenecks:**
   - Jobs were only refreshed in the UI if `hasNewScanYield` detected a higher qualified count than a baseline that was reset to 0, but if the user already had existing jobs, the delta comparison delayed refreshing until the full scan sweep finished.
4. **LLM Scoring Concurrency Blowing Rate Limits:**
   - In `src/routes/pipeline.js`, `SCORING_CONCURRENCY = 8` sent up to 8 parallel requests to Gemini. On Google's Free Tier (5-15 RPM), this immediately triggered HTTP 429 Quota Exceeded (`quotaValue: "5"`), tripping the 5-failure threshold and falling back entirely to heuristic scoring.

---

## Executable Plans

### Plan 93.1: Fix SyntaxError in `opportunities.js` & Restore Global Handlers
- **Target File:** `public/js/opportunities.js`
- **Actions:**
  - Remove duplicate `const letterText`, `const wordCount`, and `const letterCountEl` declarations in `showApplicationPrompt()`.
  - In `triggerPipelineScan()`, verify if the active tab is `'feed'` / `'opportunities'`. If not, call `selectNavTab('feed')` or `selectNavTab('opportunities')` so the user is immediately taken to the job opportunities deck to watch the live scan in real time.
  - Ensure `#btn-scan` displays active scanning spinner feedback immediately upon click.

### Plan 93.2: Instant Progressive Job Card Streaming & Live Hydration
- **Target Files:** `public/js/opportunities.js`, `src/routes/pipeline.js`
- **Actions:**
  - When `triggerPipelineScan()` runs, immediately activate `#opp-live-scan-banner` with animated pulse indicator.
  - In `checkScanStatus()`, optimize polling:
    - While scan is active, poll every 1000ms.
    - If `data.stats.qualifiedCount` increases OR if pending jobs in DB differ from currently rendered deck, invoke `loadPendingJobs(true)` immediately.
    - Apply smooth `.job-card-stream-in` CSS animations to newly streamed cards on Page 1.
  - In `src/routes/pipeline.js`, ensure `jobsDb.savePendingJob()` flushes and commits each qualified job slice synchronously so `GET /api/jobs/pending` serves the newest jobs to polling clients within <1000ms.

### Plan 93.3: LLM Scoring Concurrency Calibration & Multi-Key Pool Integration
- **Target Files:** `src/routes/pipeline.js`, `scripts/engine/llm-provider.js`
- **Actions:**
  - Lower `SCORING_CONCURRENCY` from 8 down to 2-3 with a 500ms pacing interval between slices.
  - Ensure `callLLMProvider` cycles through active keys in `gemini_keys_pool.json` in round-robin fashion to distribute request load and avoid 429 limits.
  - Update `activeScanLLMFailures` threshold: instead of bailing out to heuristic scoring after 5 key failures, isolate cooldown to the specific rate-limited key and continue evaluating remaining jobs using available keys or next waterfall models.
  - Add explicit live status log entries (e.g. `[AI Scoring] Evaluated with gemini-3.8-flash: 88/100 match`).

### Plan 93.4: Browser Verification & End-to-End Test Suite
- **Target Files:** `tests/test-phase93-run-scan-streaming.test.js`
- **Actions:**
  - Create comprehensive Phase 93 test suite verifying:
    - Clean JavaScript syntax of all `public/js/*.js` files (Node syntax check / eval).
    - `POST /api/pipeline/run` execution and progressive job persistence.
    - Rate limit handling and multi-key rotation during pipeline scoring.
  - Run `browser_subagent` on `http://localhost:3000`:
    - Click "Run Scan" from header while on another tab and while on Opportunities tab.
    - Confirm zero console errors.
    - Confirm live scan banner appears immediately.
    - Confirm jobs stream in and display dynamically.
  - Run full regression test matrix `npm test` ensuring 100% pass rate.

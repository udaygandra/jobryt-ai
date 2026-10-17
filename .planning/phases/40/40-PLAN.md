# Phase 40 Plan: Autonomous Background Scan Lifecycle, Persistent Polling & Live Card Stream Hydration

## Objective
Eliminate the need for manual page refreshes during and after job board scans. Build an autonomous, performant, and resilient background streaming engine that progressively hydrates the opportunities deck and updates global counters in real time.

---

## Plan 40.1: Client-Side Non-Blocking Dispatch & Independent Scan Watcher
**Goal:** Decouple pipeline polling from the diagnostics modal and ensure background scans continuously stream updates even when the modal is closed.

### Tasks:
1. **Refactor `triggerPipelineScan()` in `public/js/opportunities.js`:**
   - Immediately display the live scan banner (`#opp-live-scan-banner`) and active header spinner.
   - Fire the `fetch('/api/pipeline/run')` request in the background without awaiting its full completion to start polling.
   - Immediately call `startActiveScanWatcher()`.
2. **Implement `startActiveScanWatcher()` and `stopActiveScanWatcher()`:**
   - Create a dedicated, persistent watcher loop (`scanWatcherTimer`) independent of `closeScanModal()`.
   - In `closeScanModal()`, ensure modal closure hides the modal dialog but does NOT kill `scanWatcherTimer` if a scan is actively running.
3. **Handle Progressive Delta Hydration:**
   - In `checkScanStatus()`, if `stats.qualifiedCount` increases, invoke `loadPendingJobs(true)` to pull new opportunities and update tab badges immediately.
   - When scan status transitions to `completed`, trigger a final `loadPendingJobs(true)`, refresh global status badges via `loadStatus()`, update the banner to "Scan Complete!", and cleanly stop the watcher timer.
4. **App Initialization Watcher Hook in `public/js/app.js` & `opportunities.js`:**
   - On page load / bootstrap, check `/api/pipeline/status`. If an active scan was already running, automatically activate the live scan banner and resume the watcher loop.

---

## Plan 40.2: Smooth Card Entry Micro-Animations & Counter Synchronization
**Goal:** Deliver a seamless visual experience when new jobs appear in the feed.

### Tasks:
1. **Smooth Card Injection Animations:**
   - Ensure newly rendered cards animate in smoothly (CSS class `animate-fade-in-up` / subtle entrance transitions) without flickering existing cards.
2. **Real-time Badge Updates:**
   - Ensure `updatePendingBadges()` dynamically reflects the live count in the Opportunities header chip, sidebar badge, and header nav tab in real time as jobs are evaluated.

---

## Plan 40.3: Automated Regression & End-to-End Verification
**Goal:** Verify streaming hydration and background watcher resilience with automated tests.

### Tasks:
1. **Write `tests/test-streaming-scan-hydration.test.js`:**
   - Test polling loop behavior and delta hydration triggering.
   - Test that modal closure does not terminate active scan background synchronization.
   - Test that final scan completion guarantees data synchronization.
2. **Run full regression suite:**
   - Verify all 56+ tests continue to pass cleanly.

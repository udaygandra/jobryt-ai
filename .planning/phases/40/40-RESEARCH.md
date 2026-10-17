# Phase 40 Research: Autonomous Background Scan Lifecycle, Persistent Polling & Live Card Stream Hydration

## 1. Problem Space & Engineering Root Cause Analysis
During manual review and testing of the live scan execution:
1. **Blocking Request / Polling Mismatch**:
   - In `public/js/opportunities.js`, `triggerPipelineScan()` performs:
     ```javascript
     const res = await fetch('/api/pipeline/run', { method: 'POST', ... });
     const data = await res.json();
     ```
   - Because `await fetch('/api/pipeline/run')` holds the HTTP connection open until the multi-board sweep completely concludes (which can take 15-45 seconds across all 16+ job boards), the browser's execution thread is blocked waiting on the full response promise before `checkScanStatus()` or `loadPendingJobs()` can synchronize in `triggerPipelineScan()`.
   - While `checkScanStatus()` has a `scanPollTimer` mechanism, if the user didn't have the modal open, polling stopped when the modal closed (`if (scanPollTimer) clearTimeout(scanPollTimer)`), preventing live stream updates in the background.
   - Consequently, users saw 0 jobs until they manually hit refresh in the browser (`F5`), breaking the seamless experience.

2. **Decoupled Autonomous Background Architecture**:
   - As a Senior Software Engineer, we recognize that large multi-board crawling and scoring operations should be treated as **asynchronous job runs** with immediate acknowledgment or non-blocking client-side dispatch.
   - When the client calls `triggerPipelineScan()`, the client must:
     a) Dispatch the request without awaiting its full completion to start polling.
     b) Immediately ignite a robust, persistent polling loop (`activeScanWatcher`) that checks `/api/pipeline/status` every 800ms - 1000ms.
     c) Decouple scan polling from modal visibility: Closing the diagnostics modal must NOT kill the pipeline watcher if a scan is active! The live scan watcher should run autonomously in the background until `status !== 'running'`.
     d) Perform live delta hydration: whenever `status.stats.qualifiedCount` increments, call `loadPendingJobs(true)` so new jobs and badge counters dynamically appear with smooth micro-animations.
     e) On completion, perform a final guaranteed synchronization of both Opportunities and global badges (`loadStatus()`).

3. **Smooth Micro-Animation & User Experience**:
   - When cards arrive dynamically, they should animate in smoothly (`fade-in-up`) without destroying user scroll position or resetting existing cards.
   - The live scan banner should display the exact active count: `Found X qualified opportunities so far...` and smoothly update.

## 2. Architecture Contract
- **Non-blocking Dispatch**: `triggerPipelineScan()` starts `/api/pipeline/run` and immediately kicks off `startLiveScanWatcher()`.
- **Global Autonomous Scan Watcher**:
  - Independent of modal open/close states.
  - Automatically activates whenever a scan is running (including if user navigates across tabs or initiates a scan from Settings).
  - Fires incremental data fetch (`loadPendingJobs(true)`) when qualified count changes.
  - Gracefully stops polling and fires completion notification when `status` transitions to `completed` or `aborted`.

# Phase 59 Research: Zero-Flicker Live Scan Hydration & DOM Stability

## Executive Summary
During active scans, users observe the Opportunities card deck flickering and blinking as if someone is repeatedly hitting F5/refresh every second. This research report isolates the exact architectural root causes, visual rendering mechanics, and the targeted zero-flicker solution.

---

## 1. Root Cause Analysis

### A. The Flawed Polling Delta Condition in `checkScanStatus`
In `public/js/opportunities.js`:
```javascript
const currentQualified = (data.stats && typeof data.stats.qualifiedCount === 'number') ? data.stats.qualifiedCount : 0;
const renderedCount = (window.allLoadedPendingJobs && window.allLoadedPendingJobs.length) || 0;

if (currentQualified > 0 && (renderedCount !== currentQualified || currentQualified > lastKnownQualifiedCount)) {
  lastKnownQualifiedCount = currentQualified;
  loadPendingJobs(true);
  if (typeof loadStatus === 'function') loadStatus();
}
```

1. **Apples-to-Oranges Comparison:**
   - `data.stats.qualifiedCount` is the number of qualified jobs discovered **in the current scan run** (e.g. 19).
   - `renderedCount` is `window.allLoadedPendingJobs.length`, which is the **total number of pending opportunities** stored in the database (`data/tracking/pending_jobs.json`, e.g. 29).
2. **Infinite 1-Second Loop:**
   - Whenever the user has existing pending opportunities from past scans (or as soon as total pending exceeds current scan yield), `renderedCount !== currentQualified` (e.g. `29 !== 19`) evaluates to `true` **on every single 1000ms poll interval**!
   - Even when no new jobs are being qualified, this triggers `loadPendingJobs(true)` every 1 second.

### B. Indiscriminate Full-DOM Destruction in `renderPendingJobs`
In `public/js/opportunities.js`:
```javascript
container.innerHTML = jobs.map(job => {
  ...
  return `<div class="app-card app-card-hover job-card-stream-in ...">...</div>`;
}).join('');
```
1. `container.innerHTML = ...` completely destroys all existing DOM elements in `#pending-jobs-list`.
2. Every job card includes the CSS class `job-card-stream-in`.
3. In `public/css/components.css`:
   ```css
   @keyframes jobCardAppear {
     0% {
       opacity: 0;
       transform: translateY(6px);
     }
     100% {
       opacity: 1;
       transform: translateY(0);
     }
   }
   .job-card-stream-in {
     animation: jobCardAppear 0.28s cubic-bezier(0.16, 1, 0.3, 1) forwards;
   }
   ```
4. Because the entire list of cards is destroyed and recreated every second, every single card drops to `opacity: 0` and shifts `6px`, animating over 280ms.
5. 1000ms later, the same destruction and recreation happens again. The user experiences constant blinking, jumping, and flickering.

### C. Collateral Polling Thrashing
On every second of the scan, `checkScanStatus` also fired `loadStatus()`, which fetched `/api/status`, recomputed status aggregates, and triggered `updateSettingsTabBadges()`.

---

## 2. Technical Solution Design

### 1. Accurate Scan-Yield Delta Tracking
- Decouple scan yield delta tracking from total pending queue length.
- Introduce `activeScanQualifiedBaseline`:
  - When a scan starts, record the current scan's starting qualified count (or 0).
  - While polling, only trigger a pending jobs re-fetch if:
    a) `currentQualified > activeScanQualifiedBaseline` (a genuinely new qualified job has just been scored and added by the pipeline).
    b) OR `renderedCount === 0 && currentQualified > 0` (the deck was on empty-state and the first batch of results is ready).
  - After re-fetching, advance `activeScanQualifiedBaseline = currentQualified`.

### 2. DOM Stability & In-Place Reconciliation (Zero-Flicker)
- In `renderPendingJobs`:
  - Extract the current list of job IDs rendered in the DOM:
    `const currentDomIds = Array.from(container.querySelectorAll('[data-job-id]')).map(el => el.getAttribute('data-job-id'));`
  - Extract the incoming list of job IDs:
    `const nextJobIds = jobs.map(j => String(j.id));`
  - If `currentDomIds` and `nextJobIds` are identical in length and order:
    - **DO NOT touch `container.innerHTML`!**
    - Skip DOM replacement entirely. Unchanged cards stay perfectly still with zero reflow, zero flickering, and zero re-renders.
  - When jobs *do* change (e.g. new jobs prepended or pagination changed):
    - Identify already-existing job IDs.
    - Only assign the entry animation class (`job-card-stream-in`) to **genuinely new** jobs that were not already in the DOM. Existing cards remain fully opaque (`opacity: 1`) without re-running the entry animation.

### 3. CSS Polish
- Ensure `job-card-stream-in` does not flash white/blank before animation starts.
- Clean up any redundant status poll calls during active streaming.

---

## 3. Verification Plan
1. Unit test verifying that `checkScanStatus` does NOT call `loadPendingJobs` when `currentQualified` has not increased.
2. Unit test verifying that `renderPendingJobs` preserves existing DOM nodes when the job ID list is unchanged.
3. Verification that only newly discovered job IDs receive `job-card-stream-in`.
4. Browser validation during live scan: card deck remains rock solid without any flickering or refreshing visual effects.

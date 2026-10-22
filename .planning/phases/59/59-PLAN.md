# Phase 59 Plan: Zero-Flicker Live Scan Hydration & DOM Reconciliation Engine

## Objective
Eliminate the continuous 1-second card deck flickering and re-rendering during active pipeline scans.
Fix the broken delta condition in `checkScanStatus` that compared total queue length to current scan yield, causing unconditional DOM wipes every 1000ms.
Implement DOM stability and reconciliation so unchanged cards remain stable without reflow, and entry animations only target newly streamed postings.

---

## Plans

### Plan 59.1: Fix Scan Yield Delta Tracking & Stop 1-Second Polling Thrash
- **File:** `public/js/opportunities.js`
- **Actions:**
  - Introduce `activeScanQualifiedBaseline` to track qualified jobs discovered in the active scan session.
  - In `checkScanStatus()`:
    - Replace the flawed condition `(renderedCount !== currentQualified || currentQualified > lastKnownQualifiedCount)` with:
      `const hasNewScanYield = currentQualified > activeScanQualifiedBaseline;`
      `const isFirstHydration = renderedCount === 0 && currentQualified > 0;`
      `if (hasNewScanYield || isFirstHydration) { activeScanQualifiedBaseline = currentQualified; loadPendingJobs(true); ... }`
    - Only call `loadStatus()` when new qualified opportunities are actually detected or when the scan completes.
  - In `triggerPipelineScan()`:
    - Reset `activeScanQualifiedBaseline = 0;` when starting a scan.
  - In `openScanModal()`:
    - Avoid clobbering scan yield baseline with total pending queue length.

### Plan 59.2: Implement DOM Reconciliation & Zero-Flicker Card Deck Rendering
- **File:** `public/js/opportunities.js`
- **Actions:**
  - In `renderPendingJobs()`:
    - Add `data-job-id="${job.id}"` attribute to all rendered job cards.
    - Inspect existing DOM in `#pending-jobs-list`:
      `const existingCards = container.querySelectorAll('[data-job-id]');`
      `const existingIds = Array.from(existingCards).map(el => el.getAttribute('data-job-id'));`
      `const nextIds = jobs.map(j => String(j.id));`
    - Check if the incoming page of jobs matches the current DOM:
      `const isSameDeck = existingIds.length === nextIds.length && existingIds.every((id, i) => id === nextIds[i]);`
    - If `isSameDeck`:
      - Skip `container.innerHTML` assignment entirely!
      - Update badges and store state, then return early. Zero reflow, zero blink.
    - If the list of jobs changed:
      - Construct a set of `existingIdSet = new Set(existingIds);`
      - For each job card, only include `job-card-stream-in` if `!existingIdSet.has(String(job.id))`.
      - Already visible cards render cleanly without re-animating from opacity 0.

### Plan 59.3: Automated Test Suite & Regression Verification
- **File:** `tests/test-phase59-zero-flicker-scan-hydration.test.js`
- **Actions:**
  - Test A: Verify `checkScanStatus` hydration logic does not trigger re-fetch when `currentQualified` has not increased.
  - Test B: Verify `checkScanStatus` triggers hydration when a new job qualifies (`currentQualified > activeScanQualifiedBaseline`).
  - Test C: Verify `checkScanStatus` triggers initial hydration when deck is empty (`renderedCount === 0 && currentQualified > 0`).
  - Test D: Verify `renderPendingJobs` skips `container.innerHTML` wipe when job list is identical.
  - Test E: Verify `renderPendingJobs` only applies `job-card-stream-in` to genuinely new job IDs.
  - Test F: Run full regression suite across Phases 50–59.

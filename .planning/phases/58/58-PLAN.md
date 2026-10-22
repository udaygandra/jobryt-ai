# Phase 58 Plan: Remote Role Country Restriction Guard, Live Hydration, Modal Overflow & FOUC Elimination

## Objective
1. Prevent out-of-country remote jobs (e.g. `location: "United States"` on Himalayas or other remote boards) from qualifying for candidates whose target scope/locations do not include that country (e.g. Canadian candidate targeting `CA` / `Toronto, ON`).
2. Fix the `TypeError: log.includes is not a function` in `renderScanDiagnostics` so that real-time live streaming hydration and post-scan hydration immediately render qualified job cards and pending badges without requiring a manual browser refresh.
3. Fix the Scan Diagnostics modal viewport overflow and resolve `Scan Start Time`, `Scan End Time`, and `Duration` showing `—`.
4. Eliminate the split-second setup warning banner popup and close on page reload (FOUC) caused by uninitialized data evaluation during cold-boot tab restoration.

---

## Plans

### Plan 58.1: Remote Role Country Restriction Guard in geo-helper.js
- File: `scripts/core/geo-helper.js`
- Actions:
  - In `resolveHierarchicalGeo` Level 5 (Remote Check):
    - Parse whether the job has an explicit country restriction (e.g. `clean === 'united states'`, `clean.includes('usa')`, or country patterns).
    - Determine candidate's permitted countries from `countryScope` and `candidateLocations`.
    - If candidate does not allow worldwide/unrestricted and job specifies an explicit country that is not in candidate's permitted countries:
      - Return `{ level: 5, pass: false, score: 15, isRemote: true, reason: 'Remote role country restriction mismatch (... vs ...)' }`.
    - Otherwise (truly global/worldwide remote, or in-country remote matching candidate):
      - Return `{ level: 5, pass: true, score: 100, isRemote: true, reason: ... }`.

### Plan 58.2: Fix Scan Diagnostics Object Parsing, Execution Timing & Live Hydration Pipeline
- File: `public/js/opportunities.js`
- Actions:
  - In `renderScanDiagnostics`:
    - Handle both string and structured object logs: `const msg = typeof log === 'string' ? log : (log.message || log.text || '');`.
    - Robustly extract and display `startedAt`, `completedAt`, and `durationMs` from `data.startedAt`, `data.completedAt`, `data.durationMs`, and fallback calculations so timing metrics never stay at `—`.
  - In `checkScanStatus`:
    - Guard `renderScanDiagnostics` inside a `try...catch` so UI rendering glitches never stop streaming hydration or polling timers.
  - In `triggerPipelineScan`:
    - Ensure `loadPendingJobs(true)` and `loadStatus()` are called when the pipeline run promise resolves so the finished scan immediately renders on screen.

### Plan 58.3: Fix Scan Modal Viewport Overflow & Layout Constraints
- File: `public/index.html`
- Actions:
  - Add `overflow-y-auto` to `#scan-modal` overlay container.
  - Update modal `.app-card`:
    - Expand width from `max-w-xl` to `max-w-2xl sm:max-w-3xl` for proper breathing room.
    - Set `max-h-[88vh] overflow-y-auto scrollbar-thin` with responsive spacing (`p-4 sm:p-6 space-y-3 sm:space-y-4`).
    - Adjust `scan-logs` container to `min-h-[80px] max-h-36` to ensure the modal stays within viewport bounds on laptops and mobile devices.

### Plan 58.4: Eliminate Setup Warning Banner Flash-on-Reload (FOUC)
- Files: `public/js/settings.js`, `public/js/app.js`, `public/js/navigation.js`
- Actions:
  - In `public/js/settings.js`:
    - In `updateSettingsTabBadges()`, if `!window._bootstrapComplete && !window.currentSettings && !window.currentProfile`, keep the banner hidden to prevent premature display during initial tab restoration.
    - Implement `hydrateFromCachedSettings()` to optimistically restore settings from `localStorage` (`jobryt_cached_settings`) on page load.
    - Save settings to `localStorage` in `loadSettings()`.
  - In `public/js/app.js`:
    - Invoke `hydrateFromCachedSettings()` at step 1 of bootstrap alongside `hydrateFromCachedStatus()`.
    - Set `window._bootstrapComplete = true` after `Promise.allSettled` resolves, then invoke `updateSettingsTabBadges()`.

### Plan 58.5: Automated Test Suite & Regression Verification
- File: `tests/test-phase58-remote-country-guard-and-live-hydration.test.js`
- Actions:
  - Test A: Verify US-restricted Himalayas job (`location: "United States"`) is rejected for Canadian candidate (`countryScope: 'CA'`).
  - Test B: Verify Canadian remote job (`location: "Canada (Remote)"` or `"Canada"`) passes for Canadian candidate.
  - Test C: Verify Global remote job (`location: "Worldwide (Remote)"`) passes for Canadian candidate.
  - Test D: Verify `renderScanDiagnostics` does not throw when given structured log objects `{ timestamp, level, message }` and updates timing fields (`startedAt`, `completedAt`, `durationMs`).
  - Test E: Verify `#scan-modal` overlay and card have `overflow-y-auto` and proper max-width constraints.
  - Test F: Verify `updateSettingsTabBadges` suppresses premature banner unhiding during cold boot when bootstrap is in progress.
  - Test G: Run all regression suites, reload docker container, and verify.

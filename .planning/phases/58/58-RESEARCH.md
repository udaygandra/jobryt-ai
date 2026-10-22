# Phase 58 Research: Remote Country Guard, Live Hydration, Modal Overflow & FOUC Elimination

## 1. Problem Analysis

### Problem A: US-Only Himalayas Job Selected for Canadian Candidate
- **Reported Incident:** A job from Himalayas:
  - Title: `ETL/BI Application Engineer - Informatica/Cognos`
  - Company: `Conduent`
  - Location: `United States`
  - Board: `himalayas`
  was selected and scored 78 (location fit score 100) for a candidate targeting `Toronto, ON, Canada` with country scope `CA`.
- **Root Cause in `scripts/core/geo-helper.js` (lines 525-546):**
  - Himalayas is defined in `REMOTE_BOARDS`.
  - When `normSource.includes('himalayas')`, `isRemoteBoard` is set to `true`.
  - Section 1 of `resolveHierarchicalGeo` immediately returns:
    `{ level: 5, pass: true, score: 100, isRemote: true, reason: 'Remote Role / Board (himalayas)' }`
  - It completely bypasses checking whether the remote posting specifies an explicit country restriction (e.g. `locationRestrictions: ["United States"]` / `location: "United States"`).
  - Even though Himalayas is a remote board, remote jobs restricted to the United States cannot be filled by a Canadian candidate restricted to Canada (`CA`).
- **Required Fix:**
  - In `resolveHierarchicalGeo` Section 1 (Remote Check):
    - Check if the job specifies an explicit country restriction (via `NATIONWIDE_PATTERNS`, country regions, or country suffixes).
    - Determine candidate's permitted countries (from `countryScope` and `candidateLocations`).
    - If the remote job has an explicit country restriction (e.g. `US`), and the candidate's allowed countries do not include that country, **HARD REJECT**:
      `{ level: 5, pass: false, score: 15, isRemote: true, reason: 'Remote role country restriction mismatch (United States vs CA)' }`.
    - If the remote job is generic worldwide/remote (`Worldwide`, `Global`, `Anywhere`, `Remote`, or empty) or matches the candidate's country, pass Level 5 with score 100.

---

### Problem B: Qualified Jobs Not Showing Up Live (Requiring Manual Refresh) & Missing Timing (Start, End, Duration Showing "—")
- **Reported Incident:**
  - During the scan, the live banner showed `Qualified found: 12`, but the Opportunities card deck remained on `Ready to Discover High-Match Opportunities... 0 pending`.
  - In the Diagnostics Modal, `Scan Start Time`, `Scan End Time`, and `Duration` all displayed `—`.
- **Root Cause in `public/js/opportunities.js` (lines 1148-1170):**
  - In `renderScanDiagnostics(data)`:
    ```javascript
    if (logsEl && Array.isArray(data.logs)) {
      logsEl.innerHTML = data.logs.map(log => {
        let colorClass = 'text-[#CBD5E1]';
        if (log.includes('complete') || ...) ...
    ```
  - In `src/routes/pipeline.js`, each log entry in `currentScan.logs` is an object: `{ timestamp, level, message }`.
  - When `renderScanDiagnostics` evaluated `log.includes(...)`, `log` was an object, so `log.includes` was `undefined`, throwing:
    `TypeError: log.includes is not a function`.
  - Because `renderScanDiagnostics(data)` is called at line 913 of `checkScanStatus()`:
    - The `TypeError` crashed the function before line 917.
    - Lines 1160 to 1225 (which populate `scan-start-time`, `scan-end-time`, `scan-duration`) were **never executed**, leaving them at `—`.
    - Lines 926-948 (which call `loadPendingJobs(true)` and `loadStatus()`) were **never reached** on any polling tick.
    - The live card deck remained completely unhydrated until the user refreshed the whole browser page (which triggered `app.js`'s initial cold boot `loadPendingJobs()`).
- **Required Fix:**
  - In `public/js/opportunities.js`:
    1. Parse log messages safely: `const msg = typeof log === 'string' ? log : (log.message || log.text || '');`.
    2. Wrap `renderScanDiagnostics(data)` in a `try...catch` so diagnostics errors cannot disrupt streaming hydration.
    3. Ensure `startedAt`, `completedAt`, and `durationMs` are extracted reliably from `data.startedAt`, `data.completedAt`, `data.durationMs`, and fallback calculations.
    4. In `triggerPipelineScan()`, upon completion of `fetch('/api/pipeline/run')`, explicitly call `loadPendingJobs(true)` and `loadStatus()`.

---

### Problem C: Scan Diagnostics Modal Overflowing the Screen
- **Reported Incident:**
  - The Scan Diagnostics modal is vertically overflowing off the screen, clipping the footer, buttons, and logs below the bottom of the viewport.
- **Root Cause in `public/index.html` (lines 2841-2844):**
  - `#scan-modal` overlay had `fixed inset-0 z-50 bg-[#14161A]/95 hidden flex items-center justify-center p-4` without `overflow-y-auto`.
  - The inner `.app-card` had `max-w-xl w-full p-6 space-y-4 max-h-[90vh] flex flex-col`.
  - All children sections (`scan-timing-bar`, `scan-funnel-diagnostics`, `scan-board-breakdown`, etc.) had `shrink-0` with large padding and fixed heights, while `scan-logs` had `min-h-[140px]`.
  - On typical 768p/1080p laptop displays, the total fixed height exceeds the viewport, causing the modal to overflow and clip outside the window with no outer scroll capability.
- **Required Fix:**
  - In `public/index.html`:
    - Add `overflow-y-auto` to `#scan-modal` overlay.
    - Widen modal card from `max-w-xl` to `max-w-2xl sm:max-w-3xl` so the 6 funnel metrics and timing cards have adequate horizontal space.
    - Add `overflow-y-auto scrollbar-thin` and responsive padding (`p-4 sm:p-6 space-y-3 sm:space-y-4 max-h-[88vh]`).
    - Adjust `scan-logs` to `min-h-[80px] max-h-36` to ensure the modal stays within viewport bounds on any device.

---

### Problem D: Setup Warning Banner Pops and Closes for a Split Second on Reload
- **Reported Incident:**
  - Every time the user reloads the page, `#global-setup-banner` flashes open with `"Finish setup to start getting matches: add your job titles, locations, and AI key."` and then closes after a split second.
- **Root Cause in `public/js/navigation.js` & `public/js/settings.js`:**
  - On page load, `public/js/app.js` runs `init()`.
  - Line 25 calls `restoreActiveTab()` synchronously **before** network requests in `Promise.allSettled` start.
  - `restoreActiveTab()` calls `switchTab(tab)`.
  - `switchTab(tab)` in `public/js/navigation.js` line 189 calls `updateSettingsTabBadges()`.
  - At this exact moment, `window.currentSettings` is `undefined`, `window.currentProfile` is `undefined`, and `targetRolesList` is empty.
  - `isSetupIncomplete()` evaluates to `true` on uninitialized data!
  - `globalBanner.classList.remove('hidden')` is executed immediately, popping the banner open.
  - 100-200ms later, `loadSettings()` and `loadStatus()` resolve from the server, populating `window.currentSettings`.
  - Line 45 in `app.js` calls `updateSettingsTabBadges()`, which now finds all requirements satisfied and adds `hidden` back.
- **Required Fix:**
  - In `public/js/settings.js`:
    - Add a check in `updateSettingsTabBadges()`: if initial bootstrap has not completed and neither `currentSettings` nor `currentProfile` are populated, do not reveal the banner.
    - Cache `currentSettings` in `localStorage` (`jobryt_cached_settings`) and restore optimistically with `hydrateFromCachedSettings()` on cold reload, mirroring `hydrateFromCachedStatus()`.
  - In `public/js/app.js`:
    - Set `window._bootstrapComplete = true` after `Promise.allSettled` completes, followed by `updateSettingsTabBadges()`.
    - Run `hydrateFromCachedSettings()` at step 1 of `init()` alongside `hydrateFromCachedStatus()`.

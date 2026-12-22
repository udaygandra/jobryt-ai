---
phase: 150
plan: 1
wave: 1
depends_on: []
---

# Plan 150.1: Unblock Job Scans, Inactivity Watchdog & Failproof Start/Stop UI State Machine

## Objective
Fix the live scan outage (`ReferenceError: getDataDir is not defined` in `src/routes/pipeline.js`), replace the wall-clock watchdog (which killed healthy scans at 300s) with a true **inactivity/stall watchdog**, and build a **failproof Start/Stop & action-button state machine** so users can start or stop a scan anytime with zero stuck buttons, zero double-clicks, and zero lost scored jobs.

## Context
- `src/routes/pipeline.js` (missing `getDataDir` / `writeFileAtomicSync` import, wall-clock vs inactivity watchdog, `abortActiveScan`, `POST /api/pipeline/stop`)
- `public/js/opportunities.js` (`triggerPipelineScan`, `stopScan`, `checkScanStatus`, `renderScanDiagnostics`)
- `public/index.html` (`#opp-live-scan-banner` inline Stop Scan button, `#btn-scan`, `#btn-stop-scan`)

## Tasks

<task type="auto">
  <name>Fix getDataDir Import, Atomic Scan Persistence & True Inactivity Watchdog in pipeline.js</name>
  <files>
    src/routes/pipeline.js
  </files>
  <action>
    1. Import `{ getDataDir, writeFileAtomicSync }` from `../../scripts/core/common-utils` at the top of `src/routes/pipeline.js` (eliminating `ReferenceError: getDataDir is not defined` in `GET /api/pipeline/status`, `saveLastScanResult`, and `abortActiveScan`).
    2. Use `writeFileAtomicSync` inside `saveLastScanResult()` instead of raw `fs.writeFileSync` so crash/abort never leaves half-written `last_scan_result.json`.
    3. Replace the wall-clock watchdog (`Date.now() - startedAt > 300s`) with a true **inactivity stall watchdog**:
       - Track `activeScanState.lastProgressAt = Date.now()` and bump it on every `addLog()`, board completion, and job scored.
       - Only auto-abort if `Date.now() - activeScanState.lastProgressAt > SCAN_STALL_TIMEOUT_MS` (default `180s` of zero progress) OR absolute hard cap (`30 min`), so healthy large Gemini scans NEVER get killed while actively scoring jobs.
    4. Route `POST /api/pipeline/stop` through `abortActiveScan('aborted')` and return `{ success: true, status: 'aborted', savedQualified: activeScanState?.stats?.qualifiedCount || 0 }` cleanly so all jobs scored prior to clicking Stop remain safely committed in SQLite.
  </action>
  <verify>
    1. `GET /api/pipeline/status` returns HTTP `200` (no `500 ReferenceError`).
    2. Unit check confirms `abortActiveScan()` sets `status = 'aborted'`, persists `last_scan_result.json` atomically, and allows an immediate subsequent scan start without `409`.
    3. Active scan with recent `lastProgressAt` is NOT killed by watchdog even if `startedAt` is `> 300s` ago; truly stalled scan (`lastProgressAt > 180s` ago) IS cleanly recovered.
  </verify>
  <done>
    `/api/pipeline/status`, `/api/pipeline/run`, and `/api/pipeline/stop` work reliably with atomic persistence and true stall-only watchdog recovery.
  </done>
</task>

<task type="auto">
  <name>Failproof Start/Stop & Conflicting-Action Button State Machine in Frontend</name>
  <files>
    public/index.html
    public/js/opportunities.js
  </files>
  <action>
    1. Add a visible, 1-click **Stop Scan** button (`#btn-banner-stop-scan`, calling `stopScan()`) right on `#opp-live-scan-banner` in `public/index.html` so users never have to hunt inside the Scan Insights modal to stop a scan.
    2. Centralize UI scan button state in `setScanControlsState(isRunning, isStopping)` inside `public/js/opportunities.js`:
       - **When `isRunning === true`:**
         - Disable `#btn-scan`, `#btn-empty-scan`, and destructive queue/reset buttons (`data-disable-during-scan` / `#btn-reset-clear-queue`, `#btn-reset-fresh-start`) with clear tooltips (`"Stop the active scan first"`).
         - Enable & show `#btn-stop-scan` and `#btn-banner-stop-scan` (unless `isStopping === true`, in which case show spinner `"Stopping..."` and disable stop buttons to prevent duplicate stop calls).
       - **When `isRunning === false`:**
         - Immediately re-enable `#btn-scan`, `#btn-empty-scan`, and reset buttons; reset `#btn-scan` label back to `"Run Scan"`; hide/reset stop buttons cleanly.
    3. Add an `isScanDispatchInFlight` frontend mutex in `triggerPipelineScan()` so rapid double-clicks can never dispatch duplicate `POST /api/pipeline/run` requests; always release it in `finally` / error paths so buttons can never wedge permanently disabled even on network failure.
    4. In `stopScan()`: immediately show `"Stopping..."`, call `POST /api/pipeline/stop`, refresh status + pending jobs (preserving all jobs already found!), and show a clear toast (`"Scan stopped — all jobs found so far were saved."`).
  </action>
  <verify>
    1. Inspect `public/index.html` and `public/js/opportunities.js` to confirm `setScanControlsState` controls `#btn-scan`, `#btn-empty-scan`, `#btn-stop-scan`, `#btn-banner-stop-scan`, and reset buttons with `finally` unlock safety.
    2. Live browser/HTTP test confirms: Start Scan → `status: running` → Stop Scan → `status: aborted` → Immediate Re-Start Scan → `status: running` → Stop Scan works cleanly with zero `409` or `500` errors.
  </verify>
  <done>
    Users can start and stop scans anytime from the main feed banner or modal, double-clicks and conflicting actions are blocked cleanly, and zero buttons ever get stuck disabled.
  </done>
</task>

## Success Criteria
- [ ] `GET /api/pipeline/status` returns `200` (0 `ReferenceError`).
- [ ] Healthy long scans are never killed by watchdog; stalled scans auto-recover cleanly.
- [ ] Start Scan / Stop Scan / Re-Run Scan works anytime with proper button enable/disable states and zero data loss of already-scored jobs.

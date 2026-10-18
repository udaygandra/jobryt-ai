# Phase 49 Summary: Opportunity & Application Sorting by Scanned Time & Scan Insights Execution Timestamps

## Executed Plans

### Plan 49.1: Scanned Time Sorting in Opportunities & My Applications UI & Logic
- **`public/index.html`**:
  - Added `<option value="scanned_time">Scanned Time</option>` to the Opportunities sorting filter dropdown (`#opp-sort-select`).
  - Added `<option value="scanned_time">Scanned Time</option>` to the My Applications sorting filter dropdown (`#applied-sort-select`).
- **`public/js/opportunities.js`**:
  - Implemented `sortBy === 'scanned_time'` in `filterOpportunities()`, ordering jobs descending by `a.scanned_at || a.scannedAt || a.created_at || a.created`.
  - Refined `date_desc` to order by posting date `a.created || a.date_posted || a.scanned_at`.
- **`public/js/applied.js`**:
  - Implemented `sortBy === 'scanned_time'` in `filterAppliedJobs()`, ordering applications descending by `a.scanned_at || a.scannedAt || a.created_at || a.applied_at || a.created`.
- **`public/css/theme.css`**:
  - Added light-theme styling support for `#scan-timing-bar` and its labels to ensure contrast in both dark and light modes.

### Plan 49.2: Backend Persistence & Route Synchronization for Scanned Timestamps
- **`scripts/core/jobs-db.js`**:
  - Added `scanned_at TEXT` to `CREATE TABLE IF NOT EXISTS applied_jobs` and automatic migration `ALTER TABLE applied_jobs ADD COLUMN scanned_at TEXT;`.
  - In `saveAppliedJob(job)`: persisted `scanned_at: job.scanned_at || job.scannedAt || job.created_at || appliedAt`.
  - In `getAppliedJobs()`: returned `scanned_at: r.scanned_at || r.applied_at`.
  - In `savePendingJob(job)`: stamped `scanned_at = job.scanned_at || job.scannedAt || now` into `payload_json`.
  - In `getPendingJobs()`: guaranteed returned jobs contain `scanned_at: parsed.scanned_at || parsed.scannedAt || r.created_at`.
- **`src/routes/pipeline.js`**:
  - Ensured all scored jobs in streaming ingestion are stamped with `scanned_at: job.scanned_at || new Date().toISOString()`.
  - In `GET /api/pipeline/status`: returned `startedAt`, `completedAt`, and `durationMs` at the top level for both running and idle/persisted scans.
- **`scripts/engine/tailor-engine.js`**:
  - Preserved `scanned_at` from the original opportunity into the tailored application record.

### Plan 49.3: Scan Insights & Logs Scan Start Time, End Time & Duration Display
- **`public/index.html`**:
  - Embedded a 3-column `#scan-timing-bar` in the Scan Insights & Diagnostics modal (`#scan-modal`):
    - **Scan Start Time** (`#scan-start-time`): With clock icon, formatting local start time.
    - **Scan End Time** (`#scan-end-time`): With target check icon, formatting local completion time or pulsing `Running...` status.
    - **Duration** (`#scan-duration`): With lightning timer icon, formatting elapsed duration (e.g. `1m 24s`).
- **`public/js/opportunities.js`**:
  - In `renderScanDiagnostics(data)`:
    - Implemented `formatScanTime()` and `formatScanDuration()` helpers.
    - Dynamically populated `#scan-start-time`, `#scan-end-time`, and `#scan-duration`.
    - Formatted modal footer `#scan-footer-meta` to summarize execution window (e.g. `Last scan: 5:40 PM – 5:42 PM (1m 24s)`).

### Plan 49.4: Automated Test Suite & Regression Verification
- **`tests/test-phase49-scanned-time-sorting-and-scan-timing.test.js`**:
  - Verified dropdown `<option value="scanned_time">` presence in both Opportunities and My Applications toolbars.
  - Verified client sorting algorithms in `opportunities.js` and `applied.js` sort by `scanned_at` descending.
  - Verified SQLite database persistence and retrieval of `scanned_at` for both pending and applied jobs.
  - Verified `/api/pipeline/status` exposes `startedAt`, `completedAt`, and `durationMs`.
  - Verified `#scan-timing-bar` DOM elements and `renderScanDiagnostics` updating logic.
  - Result: 100% test pass rate with 0 regressions.

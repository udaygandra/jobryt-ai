# Phase 49 Research: Opportunity & Application Sorting by Scanned Time & Scan Insights Execution Timestamps

## 1. Context & Motivation
The user requested two specific enhancements:
1. **Sort by Scanned Time**: Add "Sort by scanned time" in the sorting filter dropdowns in both **Opportunities** (`#opp-sort-select`) and **My Applications** (`#applied-sort-select`).
2. **Scan Insights & Logs Timestamps**: In the "Scan Insights & Logs" modal (`#scan-modal`), explicitly display the **Scan Start Time** and **Scan End Time** (along with execution duration).

---

## 2. Deep Dive & Analysis

### A. Sorting Dropdowns Current Architecture
- **Opportunities Page** (`public/index.html` line 997, `public/js/opportunities.js` line 703):
  - Current options:
    - `relevance`: Relevance / Match Score (highest overall fit)
    - `skills`: Skill Match % (highest)
    - `distance`: Nearest / Distance
    - `date_desc`: Most Recent (currently evaluates `scanned_at || created || date_posted`)
  - Problem: Users could not specifically sort by when a job was discovered/scanned versus when the employer posted it.
  - Enhancement: Add `<option value="scanned_time">Scanned Time</option>` to `#opp-sort-select`.
  - In `opportunities.js`:
    - `sortBy === 'scanned_time'` orders jobs descending by `a.scanned_at || a.scannedAt || a.created_at || a.created`.
    - `sortBy === 'date_desc'` specifically orders by posting date `a.created || a.date_posted || a.scanned_at`.

- **My Applications Page** (`public/index.html` line 2290, `public/js/applied.js` line 196):
  - Current options:
    - `relevance`: Relevance / Match Score
    - `skills`: Skill Match % (highest)
    - `distance`: Nearest / Distance
    - `date_desc`: Most Recent (evaluates `applied_at || created`)
  - Enhancement: Add `<option value="scanned_time">Scanned Time</option>` to `#applied-sort-select`.
  - In `applied.js`:
    - `sortBy === 'scanned_time'` orders applications descending by `a.scanned_at || a.scannedAt || a.created_at || a.applied_at`.

### B. Database & Ingestion Data Flow for `scanned_at`
- **Pipeline Scored Jobs** (`src/routes/pipeline.js`):
  - When raw jobs are evaluated and scored, stamp each job with `scanned_at: new Date().toISOString()`.
- **Pending Jobs Table** (`scripts/core/jobs-db.js`):
  - `pending_jobs` table stores `created_at TEXT NOT NULL` and `payload_json TEXT`.
  - In `savePendingJob()`, ensure `job.scanned_at = job.scanned_at || now;`.
  - In `getPendingJobs()`, ensure each deserialized job object has `scanned_at: parsed.scanned_at || r.created_at`.
- **Applied Jobs Table** (`scripts/core/jobs-db.js`):
  - Add schema migration: `ALTER TABLE applied_jobs ADD COLUMN scanned_at TEXT;`.
  - In `saveAppliedJob()`, persist `scanned_at: job.scanned_at || job.scannedAt || job.created_at || appliedAt`.
  - In `getAppliedJobs()`, return `scanned_at: r.scanned_at || r.applied_at`.
- **Tailor Engine Integration** (`scripts/engine/tailor-engine.js`):
  - When tailoring a pending opportunity, carry over `scanned_at: job.scanned_at || job.created_at || new Date().toISOString()`.

### C. Scan Insights & Logs Timestamps Architecture
- **Backend Data Availability** (`src/routes/pipeline.js`):
  - `activeScanState` records `startedAt: new Date().toISOString()` when a scan begins.
  - When a scan completes or aborts, it records `completedAt: new Date().toISOString()` and `durationMs: Date.now() - new Date(startedAt).getTime()`.
  - `saveLastScanResult()` saves `startedAt`, `completedAt`, and `durationMs` to `data/tracking/last_scan_result.json`.
  - Endpoint `GET /api/pipeline/status`:
    Ensure it returns top-level `startedAt`, `completedAt`, and `durationMs` for both active and idle/persisted scans.
- **Frontend Modal UI** (`public/index.html` lines 2830–2925):
  - Inside `#scan-modal`, insert an execution timing banner/grid:
    - **Scan Start Time** (`#scan-start-time`): e.g. `Oct 18, 5:40:12 PM`
    - **Scan End Time** (`#scan-end-time`): e.g. `Oct 18, 5:42:05 PM` or `Running...`
    - **Total Duration** (`#scan-duration`): e.g. `1m 53s`
  - Style with clean theme-aware cards and micro-indicators.
- **Frontend Client Logic** (`public/js/opportunities.js`):
  - In `renderScanDiagnostics(data)`:
    - If scan is running: display formatted `startedAt`, set end time to `Scanning Feeds...`, and calculate live duration `Math.round((Date.now() - new Date(startedAt)) / 1000)s`.
    - If scan is completed/stopped: format `startedAt` and `completedAt` with locale date & time strings, and format `durationMs` into human-friendly minutes/seconds (e.g. `2m 14s`).
    - If idle without prior scan: display `—`.
    - Update `#scan-footer-meta` to summarize the execution window.

---

## 3. Verification Strategy
1. Validate HTML structure in `public/index.html` for `scanned_time` option and timing elements.
2. Validate sorting logic in `opportunities.js` and `applied.js` with simulated mock job arrays.
3. Validate database schema and persistence in `jobs-db.js` for both pending and applied jobs.
4. Validate `/api/pipeline/status` response format with `startedAt`, `completedAt`, and `durationMs`.
5. Run full automated test suite to ensure 0 regressions.

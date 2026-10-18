# Phase 49 Plan: Opportunity & Application Sorting by Scanned Time & Scan Insights Execution Timestamps

## Objective
Enable users to sort discovered opportunities and tracked applications by their exact scan ingestion timestamp ("Scanned Time"), and provide full visibility into background crawler execution by rendering the Scan Start Time, Scan End Time, and Duration inside the "Scan Insights & Logs" diagnostics modal.

---

## Detailed Plans

### Plan 49.1: Scanned Time Sorting in Opportunities & My Applications UI & Logic
- **Target Files:**
  - `public/index.html`
  - `public/js/opportunities.js`
  - `public/js/applied.js`
- **Actions:**
  - In `public/index.html`:
    - Add `<option value="scanned_time">Scanned Time</option>` to `#opp-sort-select` (in Opportunities toolbar).
    - Add `<option value="scanned_time">Scanned Time</option>` to `#applied-sort-select` (in My Applications toolbar).
  - In `public/js/opportunities.js`:
    - In `filterOpportunities()`, add a dedicated sort branch:
      ```javascript
      if (sortBy === 'scanned_time') {
        const timeA = new Date(a.scanned_at || a.scannedAt || a.created_at || a.created || 0).getTime() || 0;
        const timeB = new Date(b.scanned_at || b.scannedAt || b.created_at || b.created || 0).getTime() || 0;
        if (timeB !== timeA) return timeB - timeA;
      }
      ```
    - Refine `date_desc` branch to prioritize job posting date (`a.created || a.date_posted || a.scanned_at`).
  - In `public/js/applied.js`:
    - In `filterAppliedJobs()`, add a dedicated sort branch:
      ```javascript
      if (sortBy === 'scanned_time') {
        const timeA = new Date(a.scanned_at || a.scannedAt || a.created_at || a.applied_at || a.created || 0).getTime() || 0;
        const timeB = new Date(b.scanned_at || b.scannedAt || b.created_at || b.applied_at || b.created || 0).getTime() || 0;
        if (timeB !== timeA) return timeB - timeA;
      }
      ```

### Plan 49.2: Backend Persistence & Route Synchronization for Scanned Timestamps
- **Target Files:**
  - `scripts/core/jobs-db.js`
  - `src/routes/pipeline.js`
  - `scripts/engine/tailor-engine.js`
- **Actions:**
  - In `scripts/core/jobs-db.js`:
    - Run migration: `try { dbInstance.exec('ALTER TABLE applied_jobs ADD COLUMN scanned_at TEXT;'); } catch (_) { }`.
    - In `savePendingJob(job)`: ensure `job.scanned_at = job.scanned_at || now;` so it is serialized in `payload_json`.
    - In `getPendingJobs()`: enrich deserialized records with `scanned_at: parsed.scanned_at || r.created_at`.
    - In `saveAppliedJob(job)`: insert and update `scanned_at` column (`scannedAt = job.scanned_at || job.scannedAt || job.created_at || appliedAt`).
    - In `getAppliedJobs()`: return `scanned_at` for every applied job record.
  - In `src/routes/pipeline.js`:
    - Stamp `scanned_at: new Date().toISOString()` when scoring opportunities in the streaming pipeline.
    - In `GET /api/pipeline/status`: ensure top-level properties `startedAt`, `completedAt`, and `durationMs` are returned for both active and idle/persisted scans.
  - In `scripts/engine/tailor-engine.js`:
    - Preserve `scanned_at: job.scanned_at || job.created_at || new Date().toISOString()` when tailoring an opportunity into an applied application.

### Plan 49.3: Scan Insights & Logs Scan Start Time, End Time & Duration Display
- **Target Files:**
  - `public/index.html`
  - `public/js/opportunities.js`
- **Actions:**
  - In `public/index.html`:
    - Inside `#scan-modal` (between header and stepper or below stepper), add an execution timing container:
      - Scan Start Time: `#scan-start-time`
      - Scan End Time: `#scan-end-time`
      - Execution Duration: `#scan-duration`
      - Clean Linear/Raycast dark/light theme styling matching Jobryt design tokens.
  - In `public/js/opportunities.js`:
    - In `renderScanDiagnostics(data)`:
      - Read `data.startedAt` (or `data.state?.startedAt`) and `data.completedAt` (or `data.state?.completedAt`).
      - Format timestamps using readable localized dates & times (e.g. `Oct 18, 5:40:12 PM` or `5:40:12 PM`).
      - If scan is running:
        - Set `#scan-start-time` to formatted start time.
        - Set `#scan-end-time` to `Running...` with active indicator.
        - Set `#scan-duration` to elapsed seconds.
      - If scan is completed/stopped:
        - Set `#scan-start-time` to formatted start time.
        - Set `#scan-end-time` to formatted end time.
        - Set `#scan-duration` to formatted duration (e.g. `1m 24s`).
      - If idle without prior scan:
        - Set to `—`.
      - Update `#scan-footer-meta` with a concise execution range (e.g. `Last scan: 5:40 PM – 5:42 PM (1m 24s)`).

### Plan 49.4: Automated Test Suite & Regression Verification
- **Target File:**
  - `tests/test-phase49-scanned-time-sorting-and-scan-timing.test.js`
- **Actions:**
  - Write test suite verifying:
    1. `#opp-sort-select` contains `<option value="scanned_time">`.
    2. `#applied-sort-select` contains `<option value="scanned_time">`.
    3. Opportunities sorting algorithm orders mock jobs descending by `scanned_at`.
    4. My Applications sorting algorithm orders mock jobs descending by `scanned_at`.
    5. `jobs-db.js` persists and reads `scanned_at` for both pending and applied jobs.
    6. `pipeline.js` scored jobs contain `scanned_at` and `/api/pipeline/status` returns `startedAt`, `completedAt`, `durationMs`.
    7. `#scan-modal` contains `#scan-start-time`, `#scan-end-time`, `#scan-duration`.
    8. `renderScanDiagnostics` properly populates timing elements for running and completed states.
    9. Run entire test harness to guarantee zero regressions.

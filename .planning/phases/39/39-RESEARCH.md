# Phase 39 Research: Authentic Contract Type Detection, Holistic Workplace Filtering & High-Performance Optimistic Streaming Scan UX

## Executive Summary
This document synthesizes the engineering, product, and UI/UX design architecture for Phase 39, addressing three critical core platform needs:
1. **Accurate Job Contract Type Extraction (Replacing Hardcoded 'Full-time'):**
   - Currently, `node-logic.js` defaults missing contract types to `'Full-time'`, which causes every opportunity (even contracts, internships, part-time roles, or unstated postings) to display `Full-time`.
   - Implement an intelligent, multi-tier contract type detection engine that scans upstream board attributes, job titles, and job description text for authentic contract types: `Contract / Temp`, `Part-time`, `Internship / Co-op`, `Full-time`, or `Permanent`. If no explicit contract type is stated or detectable, omit the badge or display the detected employment arrangement without false assumptions.
2. **Holistic Remote & Hybrid Workplace Filter Alignment:**
   - In the Opportunities tab (`#view-feed`), clicking the `Remote` filter pill currently results in 0 jobs, even when listings clearly have `location: "Remote"`, `(Remote)`, or remote work signals.
   - Root cause: `filterOpportunities()` in `opportunities.js` checks `job.workplace_type || job.remote_status` (which are often undefined on lightweight job objects) and `job.is_remote`. It fails to inspect `job.location` (which frequently contains `"Remote"`, `"Worldwide (Remote)"`, `"Telework/Remote"`), `job.title`, or the unified `classifyWorkMode()` signals.
   - Refactor the client-side workplace filter to evaluate the location string, title, and `classifyWorkMode()` logic so all remote opportunities are accurately surfaced when `Remote` is clicked.
3. **High-Performance Optimistic Streaming Scan UX & Modal Elimination:**
   - Eliminate the disruptive blocking modal popup when clicking "Run Scan".
   - Introduce an **Optimistic Inline Live Scan Status Banner** directly at the top of the Opportunities view with a pulse indicator, live progress counter, and progressive card insertion.
   - The detailed diagnostic logs modal remains accessible on-demand via the **"Scan Insights & Logs"** button.
   - With client-side pagination already established in Phase 38, newly streamed qualified jobs hydrate the first page immediately so the user can begin browsing qualified jobs within seconds while remaining tasks finish in the background.

---

## Technical Architecture & Implementation Details

### 1. Contract Type Detection Engine (`scripts/engine/node-logic.js` & `scripts/engine/fetch-all-boards.js`)
- Detect contract type from:
  1. Direct board API attributes: `rawJob.contractType`, `rawJob.contract_time`, `rawJob.job_type`, `rawJob.employment_type`, `item.contract_type`.
  2. Title regex heuristics:
     - `Contract / Temporary`: `/\b(contract|contractor|fixed term|temp|temporary|c2c|w2 contract|freelance)\b/i`
     - `Part-time`: `/\b(part-time|part time|casual)\b/i`
     - `Internship / Co-op`: `/\b(intern|internship|co-op|coop|student|trainee|graduate program)\b/i`
     - `Full-time`: `/\b(full-time|full time|permanent)\b/i`
  3. Description snippet heuristics (first 500 chars).
  4. If completely unstated, return empty string `""` or `null` so the UI does not misrepresent contract status.

### 2. Client-Side Workplace Filter Refactor (`public/js/opportunities.js`)
- Update `filterOpportunities()`:
  ```javascript
  if (worktype !== 'all') {
    const loc = (job.location || '').toLowerCase();
    const title = (job.title || '').toLowerCase();
    const mode = (job.workplace_type || job.remote_status || '').toLowerCase();
    const isRemote = job.is_remote === true || 
                     loc.includes('remote') || 
                     loc.includes('telecommute') || 
                     loc.includes('anywhere') || 
                     loc.includes('work from home') || 
                     loc.includes('wfh') || 
                     title.includes('remote') ||
                     mode.includes('remote');
    const isHybrid = mode.includes('hybrid') || 
                     loc.includes('hybrid') || 
                     title.includes('hybrid');

    if (worktype === 'remote') {
      if (!isRemote) return false;
    } else if (worktype === 'hybrid') {
      if (!isHybrid) return false;
    }
  }
  ```

### 3. Non-Blocking Live Scanning UX
- Modify `triggerPipelineScan()`:
  - Do NOT call `openScanModal()` automatically.
  - Show an elegant inline progress banner: `#opp-live-scan-banner` above the opportunities toolbar.
  - Animate the top header "Run Scan" button into a live pulsing state: `Scanning...`.
  - Start lightweight polling of `/api/pipeline/status` (every 1,000ms).
  - Stream newly qualified jobs progressively into `window.allLoadedPendingJobs` and re-render page 1 seamlessly.
  - When the scan completes, transition the banner to a brief success notification ("Scan complete: X qualified jobs discovered") and dismiss after 4 seconds.
  - Keep "Scan Insights & Logs" button for full diagnostic drawer/modal.

# Phase 38 Research: Modern Pagination, Multi-Criterion Sorting & Board Source Filtering for Opportunities and Applied Queues

## Executive Summary
This document outlines the collaborative technical design and product architecture synthesized across **UI/UX Design**, **Senior Software Engineering**, **QA Engineering**, and **Product Ownership** for Phase 38.

The objective is to implement a unified, responsive, and aesthetically stunning sorting, board filtering, and pagination system across both the **Opportunities Queue** (`#view-feed`) and **Applied Pipeline** (`#view-applied`).

---

## 1. Stakeholder Perspectives Synthesis

### A. Product Owner (PO) Perspective
- **Problem Statement:** As job search yields scale to 100+ opportunities across 16 global boards, users experience cognitive overload scrolling through massive single-column lists. When applying or tracking jobs, users cannot easily find specific applications or sort by high skill match, proximity, or specific board sources.
- **Core Value Proposition:**
  1. Users can prioritize high-value leads by sorting by:
     - **Relevance / Total Fit** (default, highest overall match score first).
     - **Skill Match %** (pure skills alignment from resume parsing).
     - **Commute Distance** (closest to candidate's home base / remote).
     - **Recency / Date Posted** (newest scanned listings first).
  2. Users can filter by **Job Board Source** (e.g. LinkedIn, Indeed, Canada Job Bank, Adzuna, USAJOBS, WTTJ, etc.) to target preferred networks.
  3. Seamless **Pagination** (10, 25, 50, All per page) prevents DOM bloat, smooths UI rendering, and gives clear progress indicators ("Showing 1–10 of 48 opportunities").

### B. UI/UX Designer Perspective
- **Design Philosophy:** Clean, distraction-free, premium dark-mode styling (`#16191E` surfaces, `#2B3036` borders, `#D9A441` amber active states, `#5FA8A0` teal secondary accents) with flawless Light Mode contrast (`#FFFFFF` surfaces, `#E2E8F0` borders).
- **Control Anatomy:**
  - **Toolbar Organization:**
    - Line 1 (Primary Controls): Search input (flex-1) + Board Source selector + Sort Order selector.
    - Line 2 (Secondary Badges/Pills): Score threshold pills (Opportunities) or Lifecycle Stage pills (Applied) + Workplace arrangement pills + Result counter.
  - **Pagination Anatomy:**
    - Left side: "Showing **1–10** of **48** items" (subtle monospace/slate typography).
    - Center/Right side: Interactive page buttons:
      - `[Prev]` button with SVG chevron (disabled styling when on page 1).
      - Compact smart number pills: `[1] [2] [3] ... [10]` with active amber glow on current page.
      - `[Next]` button with SVG chevron (disabled on last page).
      - Per-Page dropdown / selector: `[10 / page ▼]` (10, 25, 50, All).
  - **Micro-interactions:**
    - Smooth scroll to top of list when page changes (`container.scrollIntoView({ behavior: 'smooth', block: 'start' })`).
    - Pill hover transitions (`transition-all active:scale-95`).
    - Dynamic badge counts on board filter dropdown (e.g., "LinkedIn (12)", "Indeed (8)").

### C. Senior Software Engineer Perspective
- **State Management & Decoupling:**
  - Independent state trackers for Opportunities and Applied to prevent cross-contamination:
    ```javascript
    // Opportunities State
    window.oppSearchQuery = '';
    window.currentScoreFilter = 'all';
    window.currentWorktypeFilter = 'all';
    window.oppBoardFilter = 'all';
    window.oppSortBy = 'relevance'; // 'relevance' | 'skills' | 'distance' | 'date_desc'
    window.oppCurrentPage = 1;
    window.oppPageSize = 10;

    // Applied State
    window.appliedSearchQuery = '';
    window.currentAppliedFilter = 'all';
    window.appliedBoardFilter = 'all';
    window.appliedSortBy = 'relevance'; // 'relevance' | 'skills' | 'distance' | 'date_desc'
    window.appliedCurrentPage = 1;
    window.appliedPageSize = 10;
    ```
- **Sorting Logic Implementation:**
  - **Relevance / Total Fit:** `(b.score ?? b.match_score ?? b.overall_score ?? 0) - (a.score ?? a.match_score ?? a.overall_score ?? 0)`
  - **Skill Match %:** 
    - Extract skills percentage from `job.score_breakdown?.skills_match` or `job.skills_score` or compute matched skills ratio.
    - Sort highest percentage to lowest.
  - **Commute Distance:**
    - Remote jobs treated with priority (0 km) or local proximity (`job.distance_km ?? (job.is_remote ? 0 : 999)`).
    - Sort lowest distance to highest distance.
  - **Recency / Date:**
    - Parse timestamp: `new Date(b.created || b.scanned_at || b.applied_at || 0) - new Date(a.created || a.scanned_at || a.applied_at || 0)`.
- **Dynamic Board Ingestion:**
  - Dynamically inspect loaded job list (`jobs.map(j => j.source).filter(Boolean)`) to populate the Board Filter options in real-time, handling varying country configurations gracefully without static hardcoding.
- **Pagination Math & Slice:**
  - `const totalPages = Math.ceil(filteredJobs.length / pageSize) || 1;`
  - `const clampedPage = Math.min(Math.max(1, currentPage), totalPages);`
  - `const pageSlice = filteredJobs.slice((clampedPage - 1) * pageSize, clampedPage * pageSize);`

### D. QA Engineer Perspective
- **Edge Cases & Failure Modes:**
  1. **Zero Results:** Clear, polite empty state with a "Reset All Filters" CTA.
  2. **Page Clamping:** If on Page 4 and a filter is applied reducing results to 15 items (2 pages), `currentPage` must clamp to Page 1 or 2 automatically without throwing out-of-bounds errors.
  3. **Tie-breaking Stability:** When two jobs have identical scores or distances, secondary sort by `id` or `created` prevents jittery re-ordering on re-render.
  4. **State Persistence & Rehydration:** Switching between Opportunities, Applied, and Settings tabs preserves active page and filter states.
  5. **Export & Bulk Actions Safety:** Exporting CSV/Excel from Applied tab should respect filtered set or export all with full metadata.

---

## 2. Component Design & Wireframe

```
+----------------------------------------------------------------------------------------------------+
| OPPORTUNITIES / APPLIED TOOLBAR                                                                    |
| [ 🔍 Search by title, company, skills...          ] [ 🌐 All Boards ▼ ] [ ⇅ Sort: Relevance ▼ ]     |
| [ All ] [ 85%+ Top ] [ 75%+ Strong ] [ 65%+ ]  [ Any ] [ Remote ] [ Hybrid ]  Showing 1-10 of 48   |
+----------------------------------------------------------------------------------------------------+
|                                                                                                    |
|  [ Job Card 1 ]                                                                                    |
|  [ Job Card 2 ]                                                                                    |
|  ...                                                                                               |
|  [ Job Card 10 ]                                                                                   |
|                                                                                                    |
+----------------------------------------------------------------------------------------------------+
| PAGINATION BAR                                                                                     |
| Showing 1 to 10 of 48 entries            [ < Prev ] [ 1 ] [ 2 ] [ 3 ] [ 4 ] [ 5 ] [ Next > ] [ 10/p ▼]|
+----------------------------------------------------------------------------------------------------+
```

---

## 3. Plan Decomposition Strategy
1. **Plan 38.1:** UI Components & Styling: Toolbar extensions & Pagination Bars in `public/index.html` & `public/css/components.css`.
2. **Plan 38.2:** Core Client Logic: Multi-criterion sorting, dynamic board filter extraction, and pagination controllers in `public/js/opportunities.js` & `public/js/applied.js`.
3. **Plan 38.3:** QA Automated Test Suite & Multi-Device Verification in `tests/test-pagination-sorting.test.js`.

# Phase 38 Plan: Modern Pagination, Multi-Criterion Sorting & Board Source Filtering (Opportunities & Applied)

## Objective
Implement an intuitive, high-performance, and visually refined UI/UX for both the **Opportunities Queue** (`#view-feed`) and **Applied Pipeline** (`#view-applied`), incorporating:
1. **Dynamic Multi-Criterion Sorting:** Sort by:
   - **Relevance / Total Fit** (default, highest overall match score first).
   - **Skill Match %** (pure resume-to-posting skill alignment percentage).
   - **Commute Distance** (closest physical proximity or remote priority).
   - **Recency / Date Posted** (newest scanned or applied jobs first).
2. **Job Board Source Filter:**
   - Multi-board selector (dynamically populated from loaded jobs: LinkedIn, Indeed, Adzuna, Canada Job Bank, USAJOBS, WTTJ, etc.) allowing users to isolate or combine results by source.
3. **Interactive & Responsive Pagination:**
   - Slick pagination controls with items-per-page selector (10, 25, 50, All), direct page numbers, Previous/Next navigation, and smooth scroll restoration.
4. **Unified Product Persona Execution:**
   - Synthesizes UI/UX polish (dark/light theme contrast, glassmorphism, micro-animations), Senior Software Architecture (decoupled state, defensive clamping, zero-flicker re-renders), QA test coverage, and clear PO value delivery.

---

## Plan 38.1: UI/UX Componentry & Styling for Sort, Board Filter & Pagination (Opportunities & Applied)
**Goal:** Deliver modern, responsive toolbars and pagination components in `public/index.html` and `public/css/components.css`.

### Tasks:
1. **Upgrade Opportunities Toolbar (`#opp-filter-bar` in `public/index.html`):**
   - Retain existing search input, score threshold pills, and workplace pills.
   - Add a styled **Job Board Source Dropdown/Pill Selector** (`#opp-board-filter`).
   - Add a styled **Sort By Dropdown** (`#opp-sort-select`):
     - `Relevance (Total Fit)`
     - `Skill Match % (Highest)`
     - `Distance (Nearest / Remote)`
     - `Date Posted (Newest First)`
   - Add an integrated **Pagination Bar** at the bottom of `#view-feed` (`#opp-pagination-controls`):
     - Summary label: "Showing **1–10** of **48** opportunities"
     - Previous / Next buttons with SVG icons
     - Numeric page buttons with active amber accent (`#D9A441`)
     - Items per page dropdown: `10`, `25`, `50`, `All`
2. **Upgrade Applied Pipeline Toolbar & Pagination (`#view-applied` in `public/index.html`):**
   - Add a comprehensive search and filter toolbar to `#view-applied` mirroring Opportunities:
     - Search input (`#applied-search-input`) for title, company, location, and notes.
     - Board Source selector (`#applied-board-filter`).
     - Sort selector (`#applied-sort-select`) with Relevance, Skill Match, Distance, and Date Applied.
     - Preserved lifecycle stage pills (`All Stages`, `Applied`, `Tailored`, `Interviewing`, `Offer`, `Archived`).
   - Add an integrated **Pagination Bar** at the bottom of `#view-applied` (`#applied-pagination-controls`).
3. **Aesthetic Design Tokens & CSS in `public/css/components.css`:**
   - Custom styling for `.pagination-btn`, `.pagination-pill-active`, `.custom-select-dark`, and smooth light mode token mappings (`--surface-base`, `--border-subtle`, `--text-primary`).
   - Responsive flex wrapping ensuring seamless display on mobile (<640px), tablet (640px–1024px), and desktop (>1024px).

---

## Plan 38.2: Client-side Engine for Multi-Criteria Sorting, Board Filtering & Page Navigation
**Goal:** Implement robust, state-managed sorting, filtering, and pagination in `public/js/opportunities.js` and `public/js/applied.js`.

### Tasks:
1. **Opportunities Pipeline Engine in `public/js/opportunities.js`:**
   - Define reactive state: `window.oppSortBy`, `window.oppBoardFilter`, `window.oppCurrentPage`, `window.oppPageSize`.
   - Implement `populateOppBoardFilter(jobs)` to dynamically discover unique board sources from loaded opportunities and render option tags with counts.
   - Update `filterOpportunities()`:
     - Apply search text query, score threshold, workplace arrangement, and board filter.
     - Sort the filtered array by selected criterion:
       - `relevance`: Match score descending.
       - `skills`: Skills match percentage descending (`job.score_breakdown?.skills_match` or `job.skills_score`).
       - `distance`: Commute distance ascending (`job.distance_km` or 0 for remote).
       - `date_desc`: Date posted / scanned descending.
     - Calculate page bounds, clamp current page, and slice jobs for current page.
     - Render sliced jobs via `renderPendingJobs(pageSlice)`.
     - Render pagination controls via `renderOppPagination(totalItems, currentPage, pageSize)`.
   - Add handlers for `changeOppPage(page)` and `changeOppPageSize(size)` with smooth scroll to top of job list.
2. **Applied Pipeline Engine in `public/js/applied.js`:**
   - Define reactive state: `window.appliedSortBy`, `window.appliedBoardFilter`, `window.appliedSearchQuery`, `window.appliedCurrentPage`, `window.appliedPageSize`.
   - Implement `populateAppliedBoardFilter(jobs)` dynamically.
   - Upgrade `filterAppliedJobs(status)` and create `applyAppliedFiltersAndSort()`:
     - Combine stage filtering, text search (title, company, notes), board filter, and multi-criterion sorting.
     - Slice for pagination and render page slice with responsive controls.
     - Retain full functionality for status transitions, notes editor drawers, resume downloads, and recruiter outreach.
3. **Reset & Clean State Handling:**
   - Implement `resetOppFilters()` and `resetAppliedFilters()` restoring default pagination (page 1) and sort order without page reloads.

---

## Plan 38.3: QA Automated Test Suite & Multi-Device Responsive Verification
**Goal:** Validate all sorting permutations, filter combinations, pagination math, boundary clamping, and responsive DOM rendering with a rigorous Node native test suite.

### Tasks:
1. **Build Automated Test Suite in `tests/test-pagination-sorting.test.js`:**
   - Test 1: **Sorting Accuracy** - Verify that `relevance`, `skills`, `distance`, and `date_desc` sort orders produce exact expected rankings on mock job datasets.
   - Test 2: **Board Filter Recall** - Verify single-board and all-board filtering returns exact expected items without bleed.
   - Test 3: **Pagination Math & Slice** - Verify slice calculations across 10, 25, 50, and All per page, including remainder page slices.
   - Test 4: **Boundary & Out-of-Bounds Clamping** - Verify that applying a restrictive filter when on page 5 automatically clamps `currentPage` to the new maximum page without error.
   - Test 5: **Compound Combinations** - Verify search query + score threshold + board filter + sorting + pagination work simultaneously without conflict.
2. **Execute Full Test Harness:**
   - Run `node --test tests/test-pagination-sorting.test.js` alongside existing test suites (`tests/benchmark-pipeline-yield.test.js`, `tests/test-all-jobboards.test.js`, and `tests/workplace-matrix.test.js`).
   - Confirm 100% pass rate.

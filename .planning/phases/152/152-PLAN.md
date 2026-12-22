---
phase: 152
plan: 1
wave: 1
---

# Plan 152.1: Fault-Tolerant Universal Feed Rendering, Delegated Global-ID Event Dispatch & Content-Hashed Zero-Stale Asset Delivery

## Objective
Eliminate the blank Pending Job Listings failure **and every related class of frontend rendering, state-desync, and browser/PWA stale-cache failure** using universal, zero-hardcoding systems engineering—with zero hardcoded version strings (`?v=...`), zero fragile inline-quote `onclick` interpolations, per-card fault isolation, `localStorage` quota protection for full-JD queues, and automatic SHA-256 content-hashed asset & Service Worker cache invalidation.

## Architectural & Engineering Root Causes Addressed in Wave 1
1. **Parse/Scope Single-Point-of-Failure (`public/js/opportunities.js`):**
   - An open-editor merge left an unclosed `if (panel.dataset.hydrated === '1') {` at line 277 and a duplicate `const isPartialJd` at line 745 (`SyntaxError`), preventing `window.loadPendingJobs` and `window.renderPendingJobs` from registering while `status.js` still displayed `144` pending.
2. **Whole-Feed Blank-Out on Any Single Malformed Record:**
   - `renderPendingJobs` previously mapped all jobs inside one outer `try / catch` and silently logged `console.error` on failure—meaning **1** malformed job field (e.g. non-object `breakdown`, unexpected array item, null field) blanked out all `N` healthy cards with zero recovery UI.
3. **Inline `onclick="fn('${job.id}')"` Quote/Unicode Fragility Across Global Job Boards:**
   - International job boards emit IDs containing `'`, `"`, `\`, `:`, `/`, or non-ASCII scripts. Interpolating `job.id` into inline JS strings inside HTML attributes breaks attribute/JS parsing. Delegated `data-opp-action` + escaped `data-job-id` event handling eliminates this class of bug universally.
4. **Orphaned Filter State, `localStorage` 5 MB Quota Overflow & Count-vs-DOM Desync:**
   - If `window.oppBoardFilter` holds a board name no longer present in `jobs`, `<select>` visually shows `"All Job Boards"` while filtering out 100% of cards.
   - Caching full 25 KB hydrated JDs for 200+ jobs in `localStorage` exceeds the 5 MB browser quota, silently failing `setItem` and leaving stale ghost snapshots in `localStorage`.
5. **PWA Service Worker (`public/sw.js`) Stale-While-Revalidate Trap & Static Asset Caching:**
   - `public/sw.js` used a hardcoded `CACHE_NAME = 'jobryt-pwa-v1'` with Stale-While-Revalidate (`return cached || networkFetch`), serving cached broken/old `.js` files even after container rebuilds, while `public/index.html` relied on manual `?v=1.2.0` strings that engineers can forget to bump.

## Context
- `public/js/opportunities.js`
- `public/js/app.js`
- `public/js/status.js`
- `public/sw.js`
- `public/index.html`
- `server.js`

## Tasks

<task type="auto">
  <name>Engineer Fault-Tolerant Per-Card Rendering, Delegated Event Dispatch, Filter Self-Healing & Quota-Safe SWR Cache</name>
  <files>
    public/js/opportunities.js
    public/js/app.js
    public/js/status.js
  </files>
  <action>
    1. **Restore Clean Top-Level Scope & Syntax in `public/js/opportunities.js`:**
       - Fix `hydrateJobDescription` (remove stray unclosed `if` at line 277), remove duplicate `const isPartialJd` (line 744) and duplicate legacy `Partial Preview` badge (lines 833–835), and export `window.loadFullDescriptionAndRescore`.
    2. **Per-Card Error Isolation (`renderSinglePendingJobCard(job)`):**
       - Extract individual card template generation into `renderSinglePendingJobCard(job)` with defensive normalization for every field (`breakdown`, `posting_signals`, `requirements`, `score`, `location`, `source`, `description`).
       - Inside `renderPendingJobs`, wrap each card call in its own `try / catch` so 1 corrupted record logs a warning and skips only that record while rendering all other `N - 1` jobs cleanly.
       - In the outer `renderPendingJobs` `catch` boundary, render an escaped, actionable recovery card (`Retry Loading` + `Reset Filters`) instead of leaving a blank or stuck-skeleton container.
    3. **Universal Delegated Event Handling (Zero Inline ID String Interpolation):**
       - Bind a single delegated `click` (and `mouseover` prefetch) listener on `#pending-jobs-list` handling `data-opp-action="toggle-jd" | "load-full-jd" | "delete-job" | "apply-job"` reading `btn.getAttribute('data-job-id')` directly—100% immune to quotes, backslashes, or non-Latin characters in `job.id`.
       - Use safe DOM lookup helpers (avoiding raw unescaped ID interpolation inside `querySelector`).
    4. **Orphaned Filter Auto-Healing, `localStorage` Quota Safety & Count-vs-DOM Reconciliation:**
       - In `populateOppBoardFilter(jobs)`, if `window.oppBoardFilter !== 'all' && !boardCounts[window.oppBoardFilter]`, automatically reset `window.oppBoardFilter = 'all'`.
       - Create `toCompactCachedJobSummary(job)` (capping cached `description` to 600 chars and array length to top 150 items for `localStorage` SWR preview only, while keeping full hydrated objects in `window.allLoadedPendingJobs` in RAM); on `QuotaExceededError`, remove the stale `localStorage` key so outdated ghost lists never flash on reload.
       - In `app.js` / `status.js`, after bootstrap or `/api/status` poll, if `counts.pending > 0` while `activeTab === 'feed'` and `#pending-jobs-list` has zero `.app-card` elements and no active empty-filter state, trigger a self-healing `loadPendingJobs(true)` (or render an explicit script-load diagnostic if `loadPendingJobs` is unavailable).
  </action>
  <verify>
    Run VM DOM execution checks verifying:
    - All `public/js/*.js` files parse and execute cleanly.
    - Jobs with adversarial IDs (`adzuna_o'reilly"42\test`, `job:münchen/99`, `東京_101`), null/corrupt `breakdown`, and a poisoned throwing object mixed with valid multi-industry jobs render all valid cards and dispatch delegated click actions accurately.
    - Orphaned `oppBoardFilter` auto-resets to `'all'` instead of hiding all jobs, and 300 × 25 KB full-JD jobs never throw or leave stale `localStorage` state.
  </verify>
  <done>
    Pending job feed is fault-isolated per card, immune to special-character IDs across all global boards, self-healing against stale filters/counts, and quota-safe for large full-JD queues.
  </done>
</task>

<task type="auto">
  <name>Build Dynamic Content-Hashed Asset Versioning & Network-First PWA Service Worker Cache Rotation</name>
  <files>
    server.js
    public/sw.js
    public/index.html
  </files>
  <action>
    1. **Automatic Startup Content Digest in `server.js` (Zero Hardcoded `?v=...` Strings):**
       - Compute `ASSET_BUILD_HASH` (12-char SHA-256 digest over `public/index.html`, `public/css/*.css`, `public/js/*.js`, and `public/sw.js`) once at server boot (`< 5 ms`).
       - Serve `/` and SPA HTML fallback (`index.html`) from an in-memory pre-stamped HTML buffer that rewrites local `/css/*.css` and `/js/*.js` URLs (stripping any legacy `?v=...`) to `?h=${ASSET_BUILD_HASH}` automatically! Remove hardcoded `?v=1.2.0` literals from `public/index.html`.
       - Configure `express.static(path.join(rootDir, 'public'), { etag: true, lastModified: true, setHeaders: ... })` so `.html`, `.js`, and `.css` send `Cache-Control: no-cache, must-revalidate` (instant `304 Not Modified` ETag check when unchanged, guaranteed immediate update when changed).
    2. **Content-Hashed & Network-First App-Shell Delivery in `/sw.js`:**
       - Serve `/sw.js` in `server.js` with `const CACHE_NAME = 'jobryt-pwa-${ASSET_BUILD_HASH}';` dynamically injected from `ASSET_BUILD_HASH` (replacing hardcoded `'jobryt-pwa-v1'`).
       - Update `public/sw.js` so HTML, JS, and CSS requests use **Network-First with Offline Cache Fallback** (updating cache on `200 OK` and only falling back to `caches.match(request, { ignoreSearch: true })` when the network is unreachable), while `activate` automatically purges all prior `jobryt-pwa-*` caches and claims clients immediately.
  </action>
  <verify>
    Start Express server on an ephemeral port and verify via HTTP:
    1. `GET /` returns `<script src="/js/opportunities.js?h=<12-hex-hash>">` with zero hardcoded version strings.
    2. `GET /sw.js` contains `jobryt-pwa-<same-12-hex-hash>` and `Cache-Control: no-cache, no-store, must-revalidate`, and `GET /js/opportunities.js` sends `Cache-Control: no-cache, must-revalidate` + `ETag`.
    3. Modifying any byte of a JS/CSS asset changes `ASSET_BUILD_HASH` automatically without touching a single version constant.
  </verify>
  <done>
    Browsers and installed PWAs automatically invalidate old caches and load updated frontend scripts on every build/deploy without any manual version numbers.
  </done>
</task>

## Success Criteria
- [ ] Zero hardcoded version numbers (`?v=...` or `'jobryt-pwa-v1'`); asset URLs and Service Worker cache names derive automatically from SHA-256 content hashes.
- [ ] Per-card error isolation + delegated `data-opp-action` event handling prevent malformed job fields or special-character global job IDs from breaking card rendering or clicks.
- [ ] Orphaned filters, count-vs-DOM mismatches, and `localStorage` 5 MB quota limits self-heal cleanly.

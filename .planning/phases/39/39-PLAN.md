# Phase 39 Plan: Authentic Contract Type Detection, Holistic Workplace Filtering & High-Performance Streaming Scan UX (All Countries & Boards)

## Objective
Deliver an authentic, globally accurate, and seamless job discovery experience across all **16+ job boards** and **all global scopes** (US, CA, UK/GB, DE, FR, NL, IT, ES, PL, AT, SE, CH, IE, IN, SG, AU, NZ, JP, AE/GCC, BR, MX, and Global Remote):
1. **Authentic Job Contract Type Extraction Across All Job Boards & Countries:**
   - Eliminate hardcoded `'Full-time'` fallback in `normalizeJob()`.
   - Implement an authentic multi-tier contract type classifier (`Contract`, `Part-time`, `Internship / Co-op`, `Full-time`, `Permanent`) across board payloads, job titles, and excerpts in English, French, German, Portuguese, and Spanish. Omit badge if completely unstated rather than making false claims.
2. **Holistic Remote & Hybrid Workplace Filter Across All Boards & Regions:**
   - Fix the Opportunities workplace filter (`Remote` / `Hybrid` pills) so that remote jobs (such as `Stripe - Remote`, `Worldwide (Remote)`, `Telework/Remote`, `Jobicy`, `ArbeitNow`, etc.) are reliably matched and displayed instead of yielding 0 results.
   - Fall back to showing unclassified jobs in `All` / `Any` without data loss.
3. **High-Performance Optimistic Streaming Scan UX (No Popup Modal):**
   - Decouple "Run Scan" from opening the full modal popup.
   - Introduce an inline, non-blocking live scan progress banner in the Opportunities tab with real-time status, progressive first-page card hydration, and animated header button state.
   - Keep detailed logs and diagnostics available on-demand via the "Scan Insights & Logs" button.

---

## Plan 39.1: Authentic Global Contract Type Detection Engine (Backend & Core)
**Goal:** Detect genuine contract/employment types from all 16+ board APIs, title heuristics, and description excerpts across all countries, removing the generic 'Full-time' default.

### Tasks:
1. **Build `detectContractType(rawJob)` in `scripts/engine/node-logic.js`:**
   - Support upstream properties across all boards:
     - Adzuna: `rawJob.contract_time`, `rawJob.contract_type`
     - Reed (UK): `rawJob.contractType`
     - Bundesagentur für Arbeit (DE/DACH): `rawJob.arbeitszeit`, `rawJob.vertragsart`
     - WTTJ (FR/EU): `rawJob.contract_type`
     - USAJOBS (US): `rawJob.work_type`, `rawJob.UserArea?.Details?.WorkType`
     - Vagas (BR/LATAM): `rawJob.tipo_contrato`
     - Global Remote Feeds (Jobicy, Remotive, ArbeitNow, Himalayas): `rawJob.jobType`, `rawJob.employment_type`
   - Apply robust multilingual regex detection on title and description:
     - **Contract / Temporary:** `/\b(contract|contractor|fixed[- ]term|temp|temporary|freelance|c2c|w2 contract|befristet|contrat pro|cdd|prestador|pj|autônomo)\b/i`
     - **Internship / Co-op:** `/\b(intern|internship|co-?op|student|trainee|praktikum|werkstudent|stage|alternance|estágio|estagiário|graduate program)\b/i`
     - **Part-time:** `/\b(part[- ]time|parttime|casual|teilzeit|temps partiel|meio período)\b/i`
     - **Full-time / Permanent:** `/\b(full[- ]time|fulltime|permanent|indefinido|vollzeit|festanstellung|cdi|clt)\b/i`
   - Return clean standardized badge label (`Contract`, `Part-time`, `Internship`, `Full-time`, `Permanent`) or `null` if unstated.
2. **Update `normalizeJob()` and `toLightweightJobDTO()`:**
   - Set `contract_type: detectContractType(rawJob)`.
   - Update `scripts/engine/fetch-all-boards.js` adapters to forward raw contract/employment attributes.
3. **Update Card Badge Rendering in `public/js/opportunities.js`:**
   - Display `contractType` badge ONLY when detected (non-empty). If unstated, omit the badge to prevent false assumptions.

---

## Plan 39.2: Holistic Remote & Hybrid Workplace Filter Alignment (Frontend Engine)
**Goal:** Ensure the client-side `Remote` and `Hybrid` pills accurately recognize all remote/hybrid opportunities across all global countries without producing false zero-result states.

### Tasks:
1. **Refactor Workplace Matcher in `public/js/opportunities.js` (`filterOpportunities`):**
   - Combine signals from:
     - `job.is_remote` (boolean)
     - `job.location` (e.g. "Remote", "Worldwide (Remote)", "Remote / Hybrid", "Telework/Remote", "Homeoffice", "Télétravail", "Remoto")
     - `job.title` (e.g. "Account Executive - Remote")
     - `job.workplace_type` / `job.remote_status`
   - Classify as `isRemote` if any remote token is present and no negative remote qualifier exists.
   - Classify as `isHybrid` if any hybrid token is present.
   - Ensure jobs without classification appear in `Any` / `All` without breaking.
2. **Update Counter Badges & Pagination Slices:**
   - Ensure the workplace filter updates `opp-filtered-count` and pagination slices seamlessly.

---

## Plan 39.3: Non-Blocking Optimistic Streaming Scan UX (UI/UX Polish)
**Goal:** Eliminate the disruptive popup modal on "Run Scan" and provide a fluid, optimistic inline scanning experience.

### Tasks:
1. **Add Inline Live Scanning Banner in `public/index.html`:**
   - Add `#opp-live-scan-banner` above `#opp-filter-bar` (hidden by default).
   - Display animated pulsing indicator, current board phase text, and live qualified counter.
2. **Update `triggerPipelineScan()` and `renderScanDiagnostics()` in `public/js/opportunities.js`:**
   - Remove automatic `openScanModal()` call on "Run Scan".
   - Activate the header button spinner: `Scanning...`.
   - Reveal the inline live scan banner.
   - As micro-batches stream in and `data.stats.qualifiedCount` increases, progressively hydrate `window.allLoadedPendingJobs` and update page 1 in real time so the user can immediately review the top jobs.
   - On completion, display a subtle success state on the inline banner and smoothly fade it out after 4 seconds.
   - Ensure clicking "Scan Insights & Logs" continues to open the detailed diagnostic modal as intended.

---

## Plan 39.4: Automated Test Suite & Multi-Country Verification (QA)
**Goal:** Validate contract type detection, workplace filtering, and non-blocking scan progression with an automated Node native test suite across all countries and job boards.

### Tasks:
1. **Create `tests/test-contract-workplace-scan.test.js`:**
   - Test 1: Contract type detection for contracts, internships, part-time, full-time, and unstated across multiple languages (English, German, French, Portuguese).
   - Test 2: Remote workplace filtering correctly catching location strings like "Remote", "(Remote)", "Worldwide (Remote)", "Telework/Remote", and "Remoto".
   - Test 3: Hybrid workplace filtering correctly catching hybrid listings across countries.
   - Test 4: Regression check ensuring existing 48 tests pass cleanly.

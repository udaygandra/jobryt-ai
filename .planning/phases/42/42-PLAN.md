# Phase 42 Plan: Instant Live Hydration Sync, Strict Role & Category Relevance Enforcement, Settings/Profile Auto-Save & Public Data Sanitization

## Objective
Deliver senior-software-engineer-grade solutions for the 4 core pipeline and UX gaps:
1. Guarantee that qualified opportunities stream onto the screen in real-time during live scans without requiring manual page reloads (`F5`), with high-speed evaluation and zero stalling.
2. Strictly enforce semantic role and category relevance against the user's selected preferences (`Data Analyst`, `BI Analyst`, `Business Intelligence Analyst`, `Power BI Developer`, `Reporting Analyst`, `Power Developer`, `SQL Analyst`), preventing cross-domain leakage (e.g., Financial/Credit/Tax/Chemist analysts).
3. Implement debounced auto-save (1.5s) and clear dirty/saving state feedback across "My Resume & Profile" and "Settings" so LLM and crawler runs immediately reflect edits and uploaded resumes.
4. Scrub all personal data placeholders across user-editable fields for public deployment readiness.

---

## Plan 42.1: Instant Live Hydration Sync & High-Speed Pipeline Evaluation (UI & Backend)
**Goal:** Opportunities deck dynamically synchronizes as jobs qualify; scans never stall on LLM timeouts.

### Tasks:
1. **Harden `public/js/opportunities.js` Hydration Controller:**
   - In `checkScanStatus()`: compare `currentQualified` against `(window.allLoadedPendingJobs && window.allLoadedPendingJobs.length) || 0`. If `currentQualified > 0` and rendered count is less than `currentQualified`, immediately call `loadPendingJobs(true)`.
   - Prevent `lastKnownQualifiedCount` from blocking hydration when cards are empty.
   - In `loadPendingJobs(silent)`: remove redundant `await fetch('/api/settings')` calls during polling cycles, using cached threshold to eliminate latency and network race conditions.
2. **Immediate Per-Slice SQLite Persistence in `src/routes/pipeline.js`:**
   - In `processMicroBatch()`: persist qualified jobs to SQLite (`jobsDb.savePendingJob(q)`) immediately after each concurrent slice completes scoring, rather than waiting for the entire micro-batch to finish.
   - Increment `currentScan.stats.qualifiedCount` immediately upon writing to SQLite.
3. **Pipeline LLM Scoring Circuit Breaker in `src/routes/pipeline.js`:**
   - Track consecutive LLM timeouts or 429 quota errors during a scan. If 2 consecutive failures occur, trip the circuit breaker and score remaining jobs with the instant (<1ms) heuristic scoring engine.
   - Reduce per-job LLM timeout from 7000ms to 4000ms to keep throughput snappy.

---

## Plan 42.2: Strict Role Category Relevance Enforcement (Core & Scoring Engine)
**Goal:** Guarantee that only jobs matching the candidate's target role category are accepted; eliminate cross-discipline analyst false positives.

### Tasks:
1. **Implement `verifyRoleCategoryRelevance(jobTitle, jobDescription, targetTitles)` in `scripts/core/geo-helper.js`:**
   - Disambiguate generic functional role nouns (`analyst`, `specialist`, `engineer`) from domain categories.
   - When candidate targets Data/BI/Analytics roles, require explicit technical data tokens (`data`, `bi`, `business intelligence`, `power bi`, `reporting`, `sql`, `analytics`, `etl`, `database`, `warehouse`, `dbt`, `tableau`, `looker`) in the title or core job description.
   - Disqualify non-data domain roles (`Financial Analyst`, `Credit Analyst`, `Investment Analyst`, `Policy Analyst`, `Chemist Analyst`, `Tax Analyst`, `Behavior Analyst`, `Sales Analyst`) unless the candidate explicitly listed them in `target_titles`.
2. **Integrate Early Relevance Gate in `src/routes/pipeline.js`:**
   - In `processMicroBatch()`: filter incoming jobs through `verifyRoleCategoryRelevance()` before deduplication and scoring. Jobs outside the candidate's role category are rejected early, saving CPU, database overhead, and LLM tokens.
3. **Calibrate Dynamic Title Fit & Disqualification in `scripts/engine/node-logic.js`:**
   - In `evaluateDynamicTitleFit()`: replace the hardcoded 90 return with dynamic score based on `verifyRoleCategoryRelevance()`.
   - In `computeHeuristicScore()` and `runParseScore()`: penalize `function_fit_score` to 15-20 and register disqualification reason if the role category is misaligned.

---

## Plan 42.3: Debounced Auto-Save & Dirty State Indicators (Profile & Settings UI)
**Goal:** Changes made to profile, preferences, and uploaded resumes persist automatically without losing state.

### Tasks:
1. **Debounced Auto-Save Engine in `public/js/profile.js`:**
   - Implement `debouncedSaveProfile(delay = 1500)` triggered by `syncFormToJson()`, tag additions/removals, and experience steppers.
   - Add status indicator next to "Save Profile" button:
     - `● Unsaved changes...` (amber)
     - `⟳ Auto-saving...` (blue)
     - `✓ All changes saved` (emerald, fades after 3s).
2. **Debounced Auto-Save Engine in `public/js/settings.js`:**
   - Implement `debouncedSaveSettings(delay = 1500)` triggered by role tag additions/removals, city additions/removals, workplace mode toggles, and radius slider moves.
   - Add matching visual status indicator next to "Save Settings".
3. **Instant Auto-Save on Resume Parse:**
   - In `handleResumeFileSelected()`: upon receiving parsed profile from `/api/profile/upload-resume`, immediately persist the master profile and synced settings to the server so subsequent scans read the new credentials without requiring a manual click.
4. **BeforeUnload Guard:**
   - Add a lightweight `beforeunload` listener if an auto-save request is currently in-flight to prevent lost edits on tab close.

---

## Plan 42.4: Personal Data Sanitization & Automated Regression Suite (Public Readiness & Testing)
**Goal:** Clean all personal information in placeholders for public deployment and verify 100% test coverage.

### Tasks:
1. **Sanitize Placeholders in `public/index.html`:**
   - Replace `placeholder="e.g. Sahana Rao D"` with `placeholder="e.g. Jane Doe"`.
   - Verify all contact, role, and location placeholders are generic SaaS examples.
2. **Sanitize Placeholders in `public/js/profile.js`:**
   - Replace domain-specific placeholders (`Power Trading Analytics`) with generic equivalents (`Enterprise Analytics Platform`).
3. **Automated Verification Suite:**
   - Create `tests/test-phase42-streaming-relevance-autosave.test.js` validating:
     - Live hydration sync when `currentQualified > 0` and DOM is initially empty.
     - Strict category relevance accepting Data/BI/SQL Analyst and rejecting Financial/Credit/Tax Analyst.
     - Auto-save debouncing and endpoint responses.
     - Zero personal names or email references in public UI placeholders.
   - Run the full workspace test suite to ensure 0 regressions.

# Phase 42 Research: Instant Live Hydration Sync, Strict Role & Category Relevance Enforcement, Settings/Profile Auto-Save & Public Data Sanitization

## Executive Summary
This research document establishes the architectural root causes and concrete engineering solutions for 4 core issues reported in Phase 42:
1. **Live Scan Hydration Desync & Sluggish Evaluation**: The live banner showed "Qualified found: 8", but the card deck showed 0 pending jobs and the empty state card ("Ready to Discover High-Match Opportunities"). The 8 jobs only surfaced upon manual page reload (`F5`). Furthermore, evaluation was sluggish due to sequential LLM scoring timeouts and delayed batch persistence.
2. **Role & Category Relevance Mismatch**: The candidate selected 7 specific target roles (`Data Analyst`, `BI Analyst`, `Business Intelligence Analyst`, `Power BI Developer`, `Reporting Analyst`, `Power Developer`, `SQL Analyst`), but the scan returned unrelated jobs (e.g. Financial Analyst, Credit Analyst, Marketing Analyst, generic administrative roles).
3. **Missing Auto-Save on Profile & Settings**: Edits made in "My Resume & Profile" and "Settings" (and parsed resumes) required manual button clicks; without saving, the backend scan read stale configuration on disk.
4. **Personal Data in Public Placeholders**: Hardcoded personal candidate names (`Sahana Rao D`) and domain placeholders existed in user-editable fields in `public/index.html` and `public/js/profile.js`.

---

## 1. Root Cause Analysis: Live Hydration Desync & Sluggish Evaluation

### 1.1 UI Hydration Gap (`public/js/opportunities.js`)
In `public/js/opportunities.js`:
```javascript
// Lines 865 & 1260
lastKnownQualifiedCount = (window.allLoadedPendingJobs && window.allLoadedPendingJobs.length) || 0;

// Lines 905-910 in checkScanStatus()
const currentQualified = (data.stats && typeof data.stats.qualifiedCount === 'number') ? data.stats.qualifiedCount : 0;
if (currentQualified > lastKnownQualifiedCount) {
  lastKnownQualifiedCount = currentQualified;
  loadPendingJobs(true);
}
```
**Failure modes identified:**
- **Boundary Failure**: If `lastKnownQualifiedCount` was initialized to 8 (from a previous session or existing DOM count before scan trigger), `currentQualified > lastKnownQualifiedCount` (`8 > 8`) is `false`. `loadPendingJobs(true)` is never invoked.
- **Race Condition**: If `checkScanStatus()` ran before SQLite completed saving the batch, `loadPendingJobs(true)` received 0 jobs. On subsequent polls, `currentQualified` remained 8, so `currentQualified > lastKnownQualifiedCount` remained `false`.
- **Render State Blindness**: The poll logic compared `currentQualified` to `lastKnownQualifiedCount` instead of comparing it to the **actual count of rendered jobs** currently in the DOM or `window.allLoadedPendingJobs.length`. If the UI has 0 jobs and the backend has 8, it must trigger a reload regardless of delta.
- **Redundant Network Bottleneck**: `loadPendingJobs(silent)` invoked `await fetch('/api/settings')` on every polling cycle, causing unnecessary HTTP round-trips and potential micro-delays.

### 1.2 Pipeline Persistence Stalling (`src/routes/pipeline.js`)
In `src/routes/pipeline.js`:
- In `processMicroBatch`, all jobs in `unseenBatch` were first scored through `SCORING_CONCURRENCY` chunks.
- Persistence to SQLite (`jobsDb.savePendingJob(q)`) and updating `currentScan.stats.qualifiedCount` occurred only **after** the entire `unseenBatch` finished scoring.
- If 40 jobs were fetched, and LLM scoring encountered Gemini 429 rate limits, each job waited 7 seconds (timeout), blocking persistence for several minutes.

### 1.3 Architectural Fix for Item 1
1. **Render-Aware Live Hydration**: In `opportunities.js`, check:
   ```javascript
   const renderedCount = (window.allLoadedPendingJobs && window.allLoadedPendingJobs.length) || 0;
   if (currentQualified > 0 && (renderedCount < currentQualified || currentQualified > lastKnownQualifiedCount)) {
     lastKnownQualifiedCount = currentQualified;
     loadPendingJobs(true);
   }
   ```
2. **Immediate Per-Slice SQLite Persistence**: In `pipeline.js`, persist qualified jobs to SQLite immediately after each concurrent slice completes scoring, updating `currentScan.stats.qualifiedCount` in real time.
3. **Pipeline LLM Circuit Breaker**: If `callLLMProvider` encounters 2 consecutive 429 rate limits or timeouts, trip the circuit breaker for that scan run and seamlessly execute the instant (<1ms) heuristic scoring engine.

---

## 2. Root Cause Analysis: Role & Category Relevance Mismatch

### 2.1 The "Analyst" Domain Stem Collision (`scripts/core/geo-helper.js`)
In `scripts/core/geo-helper.js`:
```javascript
// Lines 993-996 in isJobRoleRelevant()
if (clean === 'analyst') {
  targetDomainStems.add('analy');
}
```
Because `targetDomainStems` contained `analy`, and every `analyst` title has stem `analy`:
- When evaluating `Financial Analyst`, the token `analyst` matched `targetDomainStems.has('analy')`.
- `matchedDomainTokens.length >= 1` became `true`.
- `hasRoleNounMatch` (`analyst` is in `allowedRoleNouns`) became `true`.
- Consequently, **any job containing the word "Analyst" (Financial, Credit, Marketing, Policy, Chemist, Behavior) was accepted as a match for Data Analyst!**

### 2.2 Hardcoded Title Fit in Scoring (`scripts/engine/node-logic.js`)
In `scripts/engine/node-logic.js`:
```javascript
// Line 270
function evaluateDynamicTitleFit(jobTitle, targetRoles) {
  // Title fit is deprecated to prevent losing qualified roles across varied company titles
  return 90;
}
```
And:
```javascript
// Line 447 in computeHeuristicScore()
const fnScore = seniorityScore; // 85
```
Because title fit was hardcoded to 90 and function score mirrored seniority (85), an unrelated job with vague keywords easily scored:
`0.45 * 70 + 0.30 * 85 + 0.10 * 85 + 0.15 * 80 = 77.5%`, passing the 65% qualification threshold.

### 2.3 Architectural Fix for Item 2
1. **Universal Multi-Discipline Career Taxonomy (`UNIVERSAL_CAREER_TAXONOMY`)**:
   - The application is designed for **ANY career, job type, location, and industry** (Healthcare, Finance, Engineering, Marketing, Education, Legal, Supply Chain, Operations, Tech, Trades).
   - Rather than hardcoding single-domain checks, `verifyRoleCategoryRelevance` dynamically analyzes candidate target titles across 14 distinct global professional families:
     - `data_analytics`, `finance_accounting`, `healthcare_medical`, `software_it`, `mechanical_industrial`, `electrical_hardware`, `civil_construction`, `marketing_creative`, `human_resources`, `legal_compliance`, `sales_business_dev`, `supply_logistics`, `education_instruction`, `science_laboratory`.
   - The engine automatically detects candidate-chosen disciplines. When candidate targets a specific discipline (e.g., Healthcare / Nursing), any job title belonging to an explicitly conflicting discipline (e.g., Software Engineering or Financial Accounting) is immediately disqualified.
   - Cross-domain false positives are blocked across all professions symmetrically:
     - Healthcare candidates reject Software, Finance, and Mechanical roles.
     - Financial candidates reject Laboratory/Chemist, Software, and Civil Engineering roles.
     - Mechanical Engineers reject Software, Marketing, and Nursing roles.
     - Data Analysts reject Financial, Credit, Tax, Laboratory, and Clinical roles.
2. **Early Pipeline Filtering**:
   - In `processMicroBatch`, filter out jobs that fail `verifyRoleCategoryRelevance` before wasting CPU or LLM tokens on scoring.
3. **Multi-Industry UI Placeholders (5+ Diverse Examples Rule)**:
   - All input placeholders, helper hints, and quick-add suggestions across `public/index.html` and `public/js/profile.js` must present **more than 5 diverse, multi-industry examples** representing global locations, companies, and careers (never static or single-domain).
4. **Scoring Gate Calibration**:
   - In `computeHeuristicScore` and `runParseScore`, if `verifyRoleCategoryRelevance` fails, set `function_fit_score` to 15-20 and register a deterministic disqualification reason, ensuring the job does not pass the qualification threshold.

---

## 3. Root Cause Analysis: Missing Auto-Save on Profile & Settings

### 3.1 Unpersisted In-Memory State
In `public/js/profile.js` and `public/js/settings.js`:
- Changes made in form fields or tags only mutated in-memory variables (`currentProfile`, `window.targetRolesList`).
- Disk persistence only happened when the user explicitly clicked "Save Profile" or "Save Settings".
- When a user uploaded a resume, edited target roles, and ran a scan, the backend pipeline (`executePipelineScan`) read `master-profile.json` and `settings.json` from the disk, which contained old data.

### 3.2 Architectural Fix for Item 3
1. **Debounced Auto-Save Engine**:
   - In `profile.js`: Add `debouncedSaveProfile(delay = 1500)` triggered by `syncFormToJson()`, tag additions/removals, and experience steppers.
   - In `settings.js`: Add `debouncedSaveSettings(delay = 1500)` triggered on role tag edits, city tag edits, workplace mode selection, and slider updates.
2. **Instant Auto-Save on Resume Parse**:
   - Upon successful resume parsing (`/api/profile/upload-resume`), immediately persist the parsed master profile and synced settings without requiring any button click.
3. **Visual Dirty/Saved State Indicators**:
   - Display a status indicator near the Save button:
     - `● Unsaved changes...` (amber)
     - `⟳ Auto-saving...` (blue)
     - `✓ All changes saved` (emerald)

---

## 4. Root Cause Analysis: Personal Data Placeholders

### 4.1 Identified Personal Data Occurrences
- In `public/index.html` line 1696: `placeholder="e.g. Sahana Rao D"`.
- In `public/js/profile.js`: `placeholder="e.g. Power Trading Analytics"`.

### 4.2 Architectural Fix for Item 4
- Replace `e.g. Sahana Rao D` with generic SaaS placeholder `e.g. Jane Doe` or `e.g. Alex Mercer`.
- Replace `e.g. Power Trading Analytics` with `e.g. Enterprise Data Analytics`.
- Verify all placeholders across `public/index.html`, `public/js/profile.js`, `public/js/settings.js`, and `src/routes/profile.js` default profiles are 100% sanitized for public deployment.

---

## 5. Verification & Testing Strategy
- Automated unit test suite: `tests/test-phase42-streaming-relevance-autosave.test.js`.
- Test cases:
  1. Real-time streaming card hydration when `qualifiedCount > 0` and DOM is initially empty.
  2. Role category disambiguation: accept `Power BI Developer`, `Lead Data Analyst`, `SQL Reporting Analyst`; reject `Financial Analyst`, `Commercial Credit Analyst`, `Tax Analyst` when candidate targets Data/BI/SQL.
  3. Auto-save triggers and dirty-state transitions.
  4. Sanitization test ensuring zero occurrences of personal names (`Sahana`, etc.) in `public/index.html` placeholders.

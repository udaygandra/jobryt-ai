# Phase 165 Plan: Work-Mode Provenance Integrity & Universal Strict-Gate Architecture

> **Goal:** Eliminate all workplace-mode leaks (e.g., Onsite/Hybrid or unverified preview listings appearing under `Remote Only`) permanently across **all 5 workplace modes**, **20+ countries**, **19+ job boards**, and **all professions** — without hardcoding any board/city/role exceptions and without hurting yield on legitimate listings.

---

## 1. Forensic Root-Cause Analysis (Verified Against Live SQLite DB)

Inspection of the 7 listings from the latest scan (`2026-12-15T02:35–02:37Z`, `work_type: "Remote Only"`, `country_scope: "CA"`, `Toronto, ON`, `25km`) revealed **5 compounding architectural bugs** — NOT a one-off filter glitch:

| # | Root Cause | Location | Observed Impact in Recent Scan |
|---|---|---|---|
| **1** | **Tier-3 → Tier-2 Self-Promotion Corruption** | [pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js#L483-L488) | `board-response-normalizer.js` correctly kept noisy search filters (`board_filter_provenance`) out of `remote`/`work_mode`. Then `hydrateJob` unconditionally overwrote `job.work_mode = hydratedWork.mode` and `job.remote = true` even when `confidence === 'board_filter_provenance'`. Every downstream gate then saw Tier-2 `board_api_field` and bypassed the Full-JD Unverified-Filter Guard! |
| **2** | **Early Returns in `hydrateJob` Bypass Post-Hydration Gates** | [pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js#L428-L449) | Three early `return job;` branches (sufficient inline JD, hydration cache `hit`, hydration cache `negative`) returned **before** lines 482–520, completely skipping post-hydration `resolveCanonicalWorkMode`, `isJobWorkplaceEligible`, and `isJobLocationEligible`. Confirmed on `Lock Search Group` (`Markham, ON (On-site)`), which hit the JD cache! |
| **3** | **Incomplete Explicit Onsite Patterns in `RE_NEG_REMOTE`** | [board-requests.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/board-requests.js#L385) | `RE_NEG_REMOTE` missed standard global onsite notations such as `(On-site)`, `(Onsite)`, `(In-person)`, `(In-office)`, `Location: City (On-site)`, `Work Type: On-site`, `Work Mode: In-office`, and multilingual parenthetical equivalents (`(présentiel)`, `(vor Ort)`, `(presencial)`, `(op locatie)`). |
| **4** | **Unverified Preview Leakage When Hydration Fails** | [board-requests.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/board-requests.js#L449-L463), [geo-helper.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/core/geo-helper.js), [pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js#L493-L499) | When hydration failed (LinkedIn 46–77 char stubs for `Equitable`, `Cognizant`, `Desjardins`, `Beanfield`, `Spait Infotech`; Adzuna 500-char snippet for `Darkhorse Emergency`), `cleanDesc.length < 1000` skipped the Full-JD guard AND `hydrateJob` still passed `isPreview: true` AFTER hydration already ran. Result: 6 unverified previews from noisy filters (`f_WT=2`, Adzuna `what_or`) sailed straight through `Remote Only` AND bypassed the 25km commute radius as fake nationwide remote roles! |
| **5** | **Unbounded LinkedIn Guest JD Hydration Burst Triggers 429s** | [fetch-all-boards.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/fetch-all-boards.js#L617-L624) | `Promise.all(toHydrate.map(...))` fires all LinkedIn detail requests simultaneously, tripping LinkedIn's guest rate limiter (explaining why the previous scan got 6,000-char JDs while the next scan got 46–77 char stubs). |

> [!IMPORTANT]
> **Why the previous scan had 100% remote jobs:** In the earlier scan, LinkedIn guest hydration succeeded (`6,000+` chars), so the `>= 1000` char guard fired on non-cached listings. In the latest scan, LinkedIn hydration was throttled to 46–77 chars AND `Lock Search Group` hit the JD cache early-return — exposing all 5 latent bugs at once.

---

## 2. Architectural Design (Universal, Zero-Hardcoding)

```mermaid
flowchart LR
  A["Stage 1: Pre-Hydration Sieve<br/>(isPreview=true allowed only before hydration)"] --> B["Single-Exit hydrateJob()<br/>(inline | cache hit | cache neg | live fetch)"]
  B --> C["Post-Hydration Strict Gate<br/>(postHydration=true, isPreview=false)<br/>NEVER promote Tier-3 filter provenance"]
  C --> D["Scoring & locationGate()<br/>(postHydration=true, isPreview=false)<br/>Verified work_mode + grounded AI evidence"]
```

### Core Invariants
1. **Strict Provenance Separation:** Only `explicit_text`, `board_api_field`, `remote_first_board`, or verbatim-grounded `ai_work_mode` may ever set `job.work_mode` or `job.remote = true`. Noisy Tier-3 `board_filter_provenance` (`f_WT=2`, Adzuna `what_or`) is **never** promoted into Tier-2 fields.
2. **Two-Stage Gate Contract:**
   - **Pre-Hydration (`Stage 1`):** Permissive on unhydrated previews (`isPreview: true`) so genuine jobs whose board snippet omits "remote" still reach hydration.
   - **Post-Hydration & Scoring (`Stage 2 / locationGate`):** Hydration has already completed (`postHydration: true`, `isPreview: false`). Strict workplace modes (`Remote Only`, `Hybrid Only`, `Hybrid & Remote`) require **verified** evidence — never trusting a bare noisy search filter on a failed preview or a municipal-city listing with zero remote text.
3. **Single-Exit `hydrateJob()`:** Every listing — whether hydrated inline, from SQLite JD cache, negative-cached, or live-fetched — MUST pass through the exact same post-hydration work-mode re-evaluation and workplace/geo gate.
4. **Universal Multilingual Onsite/Hybrid Precedence:** `RE_HYBRID_DESC` runs before `RE_NEG_REMOTE` (so `"2 days on-site, 3 days remote"` stays `hybrid`), while `RE_NEG_REMOTE` catches parenthetical, labeled, and predicative onsite declarations globally.

---

## 3. Execution Waves

### Wave 1 — Canonical Work-Mode Normalizer & Onsite Detection (`board-requests.js`, `geo-helper.js`, `node-logic.js`)

- **Task 1.1: Harden `RE_NEG_REMOTE` & `resolveCanonicalWorkMode(..., { postHydration })`**
  - **File:** [scripts/engine/board-requests.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/board-requests.js)
  - Expand `RE_NEG_REMOTE` to catch universal explicit onsite declarations without false positives on hybrid roles (since `RE_HYBRID_LOC` / `RE_HYBRID_DESC` run first):
    - Parenthetical/bracket tags: `\(\s*(?:on[- ]?site|in[- ]?office|in[- ]?person|pr[ée]sentiel|vor\s+ort|presencial|op\s+locatie)\s*\)`
    - Labeled metadata: `(?:work(?:place)?\s*(?:type|mode|arrangement|setting|model|location)|location\s*type|job\s*type)\s*[:\-]\s*(?:on[- ]?site|in[- ]?office|in[- ]?person)`
    - Predicative clauses: `(?:this\s+(?:role|position|job)\s+is|working|based|located)\s+(?:fully\s+|100%\s+)?(?:on[- ]?site|in[- ]?office|in[- ]?person)`
  - Update `resolveCanonicalWorkMode(job, { postHydration = false } = {})`:
    - Add a helper `isVerifiedWorkModeConfidence(conf)` returning `true` ONLY for `explicit_text`, `board_api_field`, `remote_first_board`, `ai_grounded`.
    - In Tier 3 (`filterMode`):
      - When `postHydration === true` AND `filterMode` is `'remote'` or `'hybrid'` (strict modes), do **NOT** return `{ mode: filterMode }` unless corroborated by Tier 1/2/4! Return `{ mode: 'unknown', confidence: 'unverified_filter', contradictedBoardTag: false }`.
      - When `postHydration === false` (Stage 1 pre-hydration), keep the existing Full-JD Unverified-Filter Guard (`cleanDesc.length >= 1000` + municipal city → `unverified_filter`) while still letting short previews proceed to hydration.
  - Export `isVerifiedWorkModeConfidence`.

- **Task 1.2: Propagate `work_mode_confidence` & `postHydration` through `geo-helper.js`, `scoring-v2.js`, `node-logic.js`**
  - **Files:**
    - [scripts/core/geo-helper.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/core/geo-helper.js) (`isJobWorkplaceEligible`): forward `postHydration: Boolean(opts.postHydration)` into `resolveCanonicalWorkMode(...)`.
    - [scripts/engine/scoring-v2.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/scoring-v2.js) (`locationGate`): pass `{ postHydration: true }` to `resolveCanonicalWorkMode` and `isJobWorkplaceEligible`, and ignore `job.work_mode` / `job.remote` if `job.work_mode_confidence === 'board_filter_provenance' || job.work_mode_confidence === 'unverified_filter'` (defense-in-depth against any legacy/cached DB rows!).
    - [scripts/engine/node-logic.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/node-logic.js) (`normalizeJob`): preserve `work_mode_confidence: rawJob.work_mode_confidence || ''` (never silently promote `work_mode_from_filter`).

---

### Wave 2 — Single-Exit Post-Hydration Gate & Polite LinkedIn Concurrency (`pipeline.js`, `fetch-all-boards.js`)

- **Task 2.1: Refactor `hydrateJob()` to Single-Exit + Non-Promoting Work-Mode Re-Evaluation**
  - **File:** [src/routes/pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js)
  - Eliminate all 3 early `return job;` paths in `hydrateJob()` (inline sufficient JD, cache hit, cache negative). Resolve `job.description` & `job.jd_completeness` first, then ALWAYS run the unified post-hydration verification block.
  - In the post-hydration work-mode block:
    - Call `resolveCanonicalWorkMode(job, { postHydration: true })`.
    - Update `job.work_mode_confidence = hydratedWork.confidence`.
    - **ONLY** write `job.work_mode = hydratedWork.mode` and `job.remote = (hydratedWork.mode === 'remote')` when `isVerifiedWorkModeConfidence(hydratedWork.confidence)` is `true`.
    - Otherwise (when `unverified_filter` or `unknown`), explicitly set `job.work_mode = ''` and `job.remote = false` so downstream scoring/UI never sees a false `remote: true`.
  - Pass `isPreview: false, postHydration: true` to `isJobWorkplaceEligible(...)` inside `hydrateJob()` so failed-hydration previews from noisy filters are dropped BEFORE burning Gemini quota!
  - Ensure dropped listings are recorded with `seenReason: 'post_hydration_drop'` (which is preference-scoped via Phase 163 `scanPrefHash`, so switching to `Open to All` or `Onsite Only` immediately re-evaluates them!).

- **Task 2.2: Bounded Concurrent LinkedIn Guest Detail Hydration**
  - **File:** [scripts/engine/fetch-all-boards.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/fetch-all-boards.js)
  - Replace unbounded `Promise.all(toHydrate.map(...))` in LinkedIn fetcher with a small bounded worker pool (concurrency = `3`, polite spacing `180ms` between requests) so LinkedIn guest detail hydration succeeds reliably without tripping HTTP 429s, while keeping total fetch time fast.

---

### Wave 3 — Comprehensive Multi-Matrix Regression Suite & Empirical Verification

- **Task 3.1: Create `tests/test-phase165-workmode-provenance-integrity.test.js` & Wire into `npm test`**
  - **File:** `tests/test-phase165-workmode-provenance-integrity.test.js` + [package.json](file:///c:/Users/udays/Documents/jobryt-ai/package.json)
  - Test Matrix (real functions, real SQLite temp DB, zero mocks of core logic):
    1. **Exact Live-Scan Reproduction (7-Job Fixture):** Replay all 7 jobs from the recent scan (`Lock Search Group` cached `(On-site)`, 5 unhydrated LinkedIn stubs, 1 Adzuna Edmonton preview) under `Remote Only` → verify **0 non-remote jobs leak** (and legitimate verified remote jobs from `Jobgether`, `Jobicy`, `Remotive`, `pCPA`, `Canada Job Bank` telework, `USAJOBS RemoteIndicator` **all pass 100%**).
    2. **Provenance Non-Promotion Invariant:** Assert `hydrateJob` / `locationGate` NEVER promote `board_filter_provenance` into `job.remote = true` or `job.work_mode = 'remote'`.
    3. **Hydration Cache Hit & Inline-Sufficient Single-Exit Gate:** Populate SQLite JD cache with an `(On-site)` JD and run `hydrateJob` → assert post-hydration gate STILL fires and drops it under `Remote Only`.
    4. **All 5 Workplace Modes × Global Multilingual Matrix:** Test `Remote Only`, `Hybrid Only`, `Hybrid & Remote`, `Onsite Only`, and `Open to All` across US, CA, UK, DE (`Vor Ort`, `100% Homeoffice`, `2 Tage im Büro`), FR (`Télétravail complet`, `(Présentiel)`), NL (`Op locatie`, `Thuiswerken`), ES/BR (`Presencial`, `100% Remoto`), AU, IN, SG — including negative/edge cases (`"remote access"`, `"remote server monitoring"`, `"2 days on-site, 3 days remote"`).
    5. **Legacy Corrupted-Row Defense-in-Depth:** Feed a job object with `{ remote: true, work_mode: 'remote', work_mode_confidence: 'board_filter_provenance', location: 'Markham, ON' }` into `locationGate` → assert it is rejected under `Remote Only`.

- **Task 3.2: Full Unit & Security Verification**
  - Run `npm test` (all suites including Phase 160, 162, 163, 164, 165 must pass 100%).
  - Run `npm run verify:boot` and `npm run audit:security` (7/7).
  - Rebuild Docker `web` container and verify `/api/health`.

---

### Wave 4 — Iterative 5-Worktype Preference Verification Loop (Converge to 0 Leaks)

- **Task 4.1: Isolated Safe Preference-Cycling E2E Verification Loop**
  - **Production Data Safety First:** Snapshot `data/config/settings.json` and `data/tracking/jobs.db` (or run against a dedicated isolated temp DB + temp settings clone / restore original `settings.json` & DB in a `finally` block) so zero user data is lost or polluted.
  - **5-Worktype Loop:** Cycle sequentially through **all 5 workplace types** in Preferences:
    1. `Remote Only`
    2. `Hybrid Only`
    3. `Hybrid & Remote`
    4. `In-person / Onsite Only`
    5. `Open to All`
  - **Per-Worktype Audit Criteria:** For each worktype, run both the deterministic full-pipeline test (`executeLiveScan` with real SQLite + real hydration/cache + real `locationGate`) AND a live board-fetch verification pass (inspecting actual returned listings, `work_mode`, `work_mode_confidence`, `remote`, `distance_km`, `location`, and `description` snippet):
    - **`Remote Only`:** 0 Onsite, 0 Hybrid, 0 unverified municipal-city previews; every returned job has verified remote provenance (`explicit_text`, `board_api_field`, `remote_first_board`, or grounded `ai_work_mode`).
    - **`Hybrid Only`:** 0 pure Remote, 0 pure Onsite, 0 unverified previews; every returned job has verified `hybrid` evidence AND satisfies the configured commute radius.
    - **`Hybrid & Remote`:** 0 confirmed Onsite, 0 unverified previews; Remote jobs allowed nationwide in-country, Hybrid jobs enforced within commute radius.
    - **`In-person / Onsite Only`:** 0 Remote, 0 Hybrid; local Onsite and traditional unstated local postings allowed strictly within commute radius.
    - **`Open to All`:** All modes returned accurately with honest `work_mode` labels (no false promotion of `board_filter_provenance` to `remote: true`) and commute radius enforced for non-remote jobs.
  - **Convergent Fix Loop:** If ANY worktype exhibits a leak (wrong work-mode passing) or a false drop (legitimate job rejected), diagnose the root cause algorithmically (zero hardcoding), apply the minimal fix, add a permanent regression case to `tests/test-phase165-workmode-provenance-integrity.test.js`, and re-run the 5-worktype loop until **all 5 worktypes pass with 0 leaks** and `npm test` + `verify:boot` + `audit:security` + Docker `/api/health` are all 100% green.
  - **Restore:** Confirm original `data/config/settings.json` and production `data/tracking/jobs.db` are intact and unmodified after the loop completes.

---

## 4. Success Criteria

- [ ] **Zero non-remote leaks** under `Remote Only` across cached JDs, inline JDs, and failed-hydration previews.
- [ ] **Zero false drops** on legitimate remote jobs (remote-first boards, structured API remote fields, explicit multilingual remote text, or verbatim-grounded AI remote evidence).
- [ ] **All 5 workplace modes** (`Remote Only`, `Hybrid Only`, `Hybrid & Remote`, `In-person / Onsite Only`, `Open to All`) verified via the iterative preference-cycling loop with **0 leaks** and **0 false drops**.
- [ ] **LinkedIn guest hydration** uses bounded concurrency (`3` workers + `180ms` spacing) to avoid 429 bursts.
- [ ] **Zero hardcoding** of specific companies, cities, or roles — purely algorithmic provenance & structural gating.
- [ ] Original user `settings.json` and production `jobs.db` preserved intact; `npm test`, `verify:boot`, `audit:security` (7/7), and Docker `/api/health` all green.

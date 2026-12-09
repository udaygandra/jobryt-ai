# Phase 144 — Long-Term Performance Architecture: O(1) Taxonomy Indexing, NLP Memoization, SQLite Auto-Vacuum, Non-Blocking Feed & Instant Scans

## Root Causes (Empirically Profiled)
1. **`O(T × C × L)` Taxonomy Re-Scanning (`scripts/core/taxonomy-resolver.js`)**: `resolveTermToConcept()` iterates all 3 taxonomies (`NOC`, `ONET`, `ESCO`) and re-normalizes/singularizes every concept label on every single term lookup (`266 ms` for 96 candidates on 1 job; `> 25–125s` across 157 jobs).
2. **Per-Call `Set` Re-Allocation & Unmemoized NLP (`scripts/engine/term-matcher.js`)**: `isLegitimateCompetency()` allocates 120+ item `Set`s on every invocation and runs `compromise` NLP POS tagging repeatedly on identical skill strings (`81 ms` per job).
3. **Unconditional Synchronous Re-Reconciliation on HTTP Read (`src/routes/jobs.js`)**: `GET /api/jobs/pending` runs `reconcileJobRecordWithProfile()` synchronously on all 157+ pending jobs on every request (even when already reconciled), freezing Node's single-threaded event loop for **~125 seconds** and blocking `POST /api/pipeline/run` and healthchecks.
4. **SQLite 94.4% Dead Freelist Bloat (`scripts/core/jobs-db.js`)**: `jobs.db` is **73.7 MB** (`18,001` pages) with **16,991 dead freelist pages (69.6 MB wasted, only 4.1 MB live data)** because `auto_vacuum` / compaction was never enabled, multiplying disk & `fsync` latency on every write.
5. **Full-Table JSON Deserialization Just to Count Rows (`server.js` `/api/status`)**: `/api/status` calls `getPendingJobs().length`, `getAppliedJobs().length`, `getRejectedJobs().length` — parsing megabytes of `payload_json` on every status poll and Docker healthcheck.

## Tasks (3 Atomic Architectural Tasks)

<task type="auto">
<name>Task 1: Algorithmic Engine Speedup — O(1) Taxonomy Index & Hoisted/Memoized Term Matcher</name>
<files>scripts/core/taxonomy-resolver.js, scripts/engine/term-matcher.js</files>
<action>
- In `scripts/core/taxonomy-resolver.js`, build an `O(1)` lookup index once per loaded taxonomy (`exactMap`, `singularMap`, `partialMap`, `singularPartialMap`, `tokenKeyMap`) inside `loadTaxonomy()`, plus a bounded LRU cache (`MAX = 4000`) for `resolveTermToConcept(term, taxonomyName)` and cached profile evidence corpus per `(profile, confirmedSkills)` within a pass. Preserve 100% identical match semantics (`exact`, `partial_label`, `token_affinity` with `GENERIC_VENDOR_OR_MODIFIER` filtering).
- In `scripts/engine/term-matcher.js`, hoist `ACADEMIC_DEGREES_AND_MAJORS` and `NON_ADDABLE_LOGISTICS_OR_FLUFF` `Set`s to module scope (zero per-call allocation) and add a bounded LRU cache (`MAX = 4000`) for `compromise` NLP POS/entity classification results so repeated skill terms resolve in microseconds without changing a single classification outcome.
</action>
<verify>Profile 96 candidates + `reconcileJobSkills` on live job: drops from ~350–1,170 ms/job to < 15 ms/job; all 17 existing QA suites (`phase105`–`phase142`) pass 100% with zero behavior drift.</verify>
<done>Engine skill reconciliation is >25–50× faster algorithmically for all users, cold or warm.</done>
</task>

<task type="auto">
<name>Task 2: SQLite Compaction, O(1) Status Counts & Non-Blocking Profile-Fingerprinted Feed</name>
<files>scripts/core/jobs-db.js, server.js, src/routes/jobs.js, public/js/opportunities.js, Dockerfile</files>
<action>
- In `scripts/core/jobs-db.js`:
  - Add `getJobCounts()` executing fast SQL `SELECT COUNT(*)` for `pending_jobs`, `applied_jobs`, `rejected_jobs`, `seen_jobs` (zero JSON parsing).
  - Add automatic one-time / threshold freelist compaction (`compactDbIfBloated()`): if `freelist_count > 2000` (e.g. > 8 MB dead space), enable `PRAGMA auto_vacuum = INCREMENTAL` and run `VACUUM` once at startup (reclaiming 69.6 MB immediately), and run `PRAGMA incremental_vacuum(500)` after bulk `clear*` operations so DB size stays permanently lean for every user.
- In `server.js` & `Dockerfile`:
  - Switch `GET /api/status` to use `jobsDb.getJobCounts()` (eliminating full-table JSON parsing).
  - Add a dedicated 0ms `GET /api/health` endpoint (`{ status: 'ok', uptime }`) and point `Dockerfile` `HEALTHCHECK` to `/api/health`.
- In `src/routes/jobs.js` & `public/js/opportunities.js`:
  - Add `computeProfileLedgerFingerprint(profile)` (SHA-256 of profile skills, experience bullets, certs, titles).
  - Make `GET /api/jobs/pending` `async`: skip `reconcileJobRecordWithProfile()` when `_skill_ledger_version === SKILL_LEDGER_VERSION && _profile_fp === profileFp`; when reconciliation is needed, yield to the event loop (`await new Promise(r => setImmediate(r))`) every 5 jobs so `/api/pipeline/run`, `/api/pipeline/status`, and `/api/health` are never starved, and persist updates in 1 `withTransaction` batch.
  - In `public/js/opportunities.js` (`triggerPipelineScan`), dispatch `POST /api/pipeline/run` FIRST before calling `loadPendingJobs(true)` so clicking **Run Scan** starts immediately.
</action>
<verify>`jobs.db` shrinks from ~73.7 MB to < 6 MB with 100% identical row counts; `GET /api/status` < 15 ms; `GET /api/health` < 5 ms; `GET /api/jobs/pending` (157 jobs) < 100 ms warm and non-blocking cold.</verify>
<done>Database stays compact, status & health are instant, and `/api/jobs/pending` never blocks scans or UI.</done>
</task>

<task type="auto">
<name>Task 3: Performance Regression Suite, Docker Rebuild & Live Scan + Full E2E Verification</name>
<files>tests/test-phase144-performance-and-scans.test.js, package.json</files>
<action>
- Create `tests/test-phase144-performance-and-scans.test.js` asserting:
  1. `resolveTermToConcept()` x 500 calls completes in < 50 ms with exact parity across NOC/ONET/ESCO (`exact`, `partial_label`, `token_affinity`).
  2. `reconcileJobSkills()` completes in < 50 ms per job across tech, healthcare, finance, and trades JDs.
  3. `jobsDb.getJobCounts()` matches exact SQLite counts without JSON deserialization.
  4. Profile-fingerprint cache skip & invalidation when profile skills change.
- Add `test-phase144-performance-and-scans.test.js` to `package.json` `"test"` script.
- Rebuild & restart `jobryt-ai-web-1` (`docker compose up -d --build web`, preserving `USER node`, `cap_drop: ALL`, `0` Trivy CVEs).
- Verify live against `http://127.0.0.1:3000`:
  - `Health=healthy`, `uid=1000(node)`, `GET /api/health` < 20 ms, `GET /api/status` < 50 ms, `GET /api/jobs/pending` < 150 ms.
  - `POST /api/pipeline/run` starts immediately (< 500 ms) and `GET /api/pipeline/status` confirms `isRunning: true` with active scan progress (then cleanly cancel test scan via `POST /api/pipeline/cancel` so user's queue stays clean).
  - Run `npm test` (`18/18`), `npm run audit:security` (`Critical=0, Warnings=0`), and confirm `master-profile.json` SHA-256 & `jobs.db` row counts match baseline.
</action>
<verify>18/18 QA suites pass, live scan starts immediately over HTTP, container stays `healthy`, DB size < 6 MB, zero data loss.</verify>
<done>Long-term algorithmic & architectural performance fixes verified end-to-end across all professions and workloads.</done>
</task>

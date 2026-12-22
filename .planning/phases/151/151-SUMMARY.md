# Phase 151 Summary: Full-JD Scoring Engine — Bounded-Memory Concurrent Hydration, Benchmark-Gated Rubric & Evidence Confidence

## Status
✅ **Complete & Verified** (All 3 Waves Executed, 20/20 QA Suites + Security Audit + Live Docker Container Healthy)

## Problem Solved
Prior to Phase 151, ~85% of jobs ingested during multi-board scans (`70/71` Adzuna jobs and `8/16` LinkedIn jobs in SQLite diagnostics) arrived with ~500-character preview snippets (`avg 591 chars`) and were scored immediately without hydrating the full employer posting. Furthermore:
- `executePipelineScan` loaded full JSON rows from `pending_jobs`, `applied_jobs`, and `rejected_jobs` at scan boot just to construct known-ID sets, and retained unbounded full-object arrays (`allRawItems`, `allFreshItems`, `allUnseenJobs`, `allRejectedJobs`) in V8 heap.
- `keyword-coverage.js` re-copied and re-normalized the entire JD haystack on every synonym/skill lookup (`~180` full string copies + `RegExp` compilations per job).
- Truncated 500-char aggregator previews with zero visible skills received an inflated `75–90%` "concise posting" skills baseline with no indication to the user that the score was provisional.

## Architectural & Engineering Changes

### Wave 1 — Multi-Industry Scoring Benchmark (`tools/career-ops` & `tools/ai-job-search` vs JobRyt)
- Built a 24-fixture gold benchmark ([fixtures.js](../../tests/fixtures/scoring-benchmark/fixtures.js), [validate.js](../../tests/fixtures/scoring-benchmark/validate.js)) across **10 global professions** and **8 countries**, including 5 bottom-half truncation traps, seniority mismatch traps, commute-gate traps, and mandatory language traps.
- Executed [benchmark-scoring-logic.js](../../tests/benchmark-scoring-logic.js) and recorded adopt/reject decisions in [151-BENCHMARK-REPORT.md](./151-BENCHMARK-REPORT.md):
  - **Adopted:** (1) Full-JD Hydration before scoring, (2) `career-ops` Per-Dimension Evidence Status (`supported | partial | unknown`) + `score_confidence` (`high | medium | low`), (3) `ai-job-search` Mandatory Language-Requirement Veto (enforced only when candidate profile declares `languages`), and (4) `ai-job-search` Verdict Bands (`Strong Fit`, `Good Fit`, `Moderate Fit`, `Weak Fit`, `Poor Fit`).
  - **Kept Ours:** Deterministic 4-pillar weighted blend (`45% Skills + 30% Seniority + 10% Function + 15% Location Gate`) with radial `locationGate`.
  - **Rejected:** `career-ops` formula-free LLM global score (non-deterministic drift), `ai-job-search` 15% behavioral weight from JD prose (variance compression), and per-job company web search during batch scans (5–10x latency/quota cost).

### Wave 2 — Bounded-Memory Fair-Share Concurrent Hydration & Full-JD Extraction
- **Index-Only Scan Boot & Hydration Cache ([jobs-db.js](../../scripts/core/jobs-db.js)):** Added `getAllKnownJobIds()` (`SELECT id, job_id FROM ...` with zero JSON blob parsing), added `idx_pending_jobs_job_id` / `idx_rejected_jobs_job_id`, persisted `raw_jd_text` on `savePendingJob`, and added a 500-entry bounded LRU JD cache (`getCachedHydratedJd` / `setCachedHydratedJd` with 12h positive TTL and 6h negative TTL for unreachable URLs).
- **Abort-Safe & Byte-Capped JD Fetcher ([jd-fetcher.js](../../scripts/engine/jd-fetcher.js)):** Updated `fetchFullJobDescription` and `safeExternalFetch` to accept `{ signal, maxBytes = 512 * 1024, timeoutMs = 8000 }`, abort sockets immediately on `Stop Scan`, cache DNS `ENOTFOUND` dead hosts for 5m, never overwrite a longer snippet with a shorter fetch, and classify `jd_completeness` (`full | partial | preview`).
- **Fair-Share Concurrent Hydration + Overlapped Scoring Pool ([adaptive-concurrency.js](../../scripts/engine/adaptive-concurrency.js), [pipeline.js](../../src/routes/pipeline.js)):**
  - Stage 1 deterministic sieve eliminates ~85–95% of raw items in `< 1ms` and streams survivors in 16-item micro-chunks with O(1) counters (`totalFetchedCount`, `freshCount`, `unseenCount`, `rejectedTotalCount`).
  - Stage 2 fixed `K` reusable Hydration Workers pull round-robin across hostnames (`maxPerHost = 2`, `hostSpacingMs = 200`, dynamic V8 `isUnderMemoryPressure()` throttling) into a bounded ready buffer (`max 2 * K`).
  - Stage 3 Scoring Consumer overlaps LLM/heuristic scoring of slice `N` concurrently with hydration of slice `N+1`, commits full 25 KB JDs atomically via `jobsDb.persistScoredSlice`, and releases >400-char strings from in-memory return summaries.
- **Zero-Copy Keyword Scan Optimization ([keyword-coverage.js](../../scripts/engine/keyword-coverage.js)):** Eliminated `O(N*M)` full-JD string normalization copies via `hasOccurrenceInNormalized` (`String.prototype.includes` SIMD pre-check + bounded `BOUNDARY_REGEX_CACHE`), cutting 500-job CPU runtime by >50% and peak heap delta from `+70.3 MB` down to **`+21.5 MB`**.
- **Full-JD Structured Prompt & Honest Preview Baselines ([requirement-extractor.js](../../scripts/engine/requirement-extractor.js), [llm-provider.js](../../scripts/engine/llm-provider.js), [job-scoring.txt](../../prompts/job-scoring.txt), [node-logic.js](../../scripts/engine/node-logic.js)):** Injected `<extracted_requirements>` (`responsibilities`, `required_skills`, `preferred_skills`, `min_years`, `education`, `certifications`, `mandatory_languages`, `work_mode`) + `JD Completeness` into `buildDynamicScoringPrompt` and eliminated unverified `75–90%` inflation on truncated aggregator previews.

### Wave 3 — Language Veto, Atomic Rescore-on-Refresh & UI Confidence Surface
- **Atomic Rescore-on-Refresh ([jobs.js](../../src/routes/jobs.js)):** Upgraded `POST /api/jobs/:id/refresh-details` so successful hydration automatically re-scores against the newly loaded full JD, reconciles the canonical skill ledger, upgrades `jd_completeness: 'full'` and `score_confidence: 'high'`, and updates `pending_jobs.match_score`, `raw_jd_text`, and `payload_json` inside a single `BEGIN IMMEDIATE` SQLite transaction.
- **Universal UI Confidence Surface ([opportunities.js](../../public/js/opportunities.js)):** Replaced `Partial Preview` with universal `Full JD` (emerald) vs `Preview only — provisional` (amber, tooltip: *"Employer page could not be loaded; score is provisional"*) plus a 1-click **Load full description** button (disabled while in flight) that live-refreshes the card's `% Match` score, description, badge, and required skills pills.

## Before vs. After Empirical Metrics

| Metric | Before (Phase 150 / Preview Baseline) | After (Phase 151 Full-JD Engine) | Improvement |
|---|---|---|---|
| **Spearman Rank Correlation ($\rho$)** | `0.805 – 0.822` (500c preview) | **`0.919`** (Full JD Hybrid v2) | **`+0.10` to `+0.11`** |
| **Strong vs. Weak/Poor Separation** | `+27.5` to `+35.6` pts | **`+39.5` pts** (`83.4` vs `43.9`) | **`+4` to `+12` pts wider** |
| **False-High Rate ($\ge 70$ on Weak/Poor)** | `1/9` to `3/9` | **`0/9` (`0.0%`)** | **100% eliminated** |
| **Overall Required-Skill Recall** | `77.1%` | **`96.9%`** | **`+19.8` pp** |
| **Bottom-Half JD Skill Recall** | `0.0%` | **`95.0%`** | **`+95.0` pp** |
| **Low-Confidence Flagging on Previews** | `0%` (silent inflation) | **`100%`** (`Preview only — provisional`) | **100% transparent** |
| **500-Job × 20 KB Stress Peak Heap Delta** | Unbounded arrays + `70.3 MB` churn | **`+21.5 MB`** (`Peak Heap: 59.4 MB`, `maxPerHost <= 2`) | **69% lower heap delta** |
| **Active Hydration `Stop Scan` Latency** | Uncancellable in-flight fetches | **`15 ms`** (`< 600 ms` budget) | **Instant cancellation** |

## Verification Gate Results
- **`tests/test-phase151-hydration-memory.test.js`:** ✅ Passed (`500` × `20 KB` jobs across 6 hosts, `maxPerHost=1/2`, `parallelWorkers=6/6`, `maxReadyQueue=12/12`, `overlapTicks=840`, `peakHeapDelta=+21.5 MB`, `Stop Scan` abort in `15 ms`, 0-byte real `data/` mutation).
- **`tests/test-phase151-full-jd-e2e.test.js`:** ✅ Passed (6 professions × 5 countries Full-JD hydration & recall, mandatory language veto, live HTTP `refresh-details` atomic rescore `68 -> 91`, live HTTP `Stop Scan` + immediate `HTTP 200` re-scan, 0-byte real `data/` mutation).
- **Full Regression Suite (`npm test`):** ✅ **`20/20` QA suites passed (`exit 0`)**.
- **Security Audit (`npm run audit:security`):** ✅ **`Critical=0, Warnings=0, 0 vulnerabilities`**.
- **Live Docker Container (`jobryt-ai-web-1`):** ✅ Rebuilt and verified `(healthy)` at `http://127.0.0.1:3000/api/health`.

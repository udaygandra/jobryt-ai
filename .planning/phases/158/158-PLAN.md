---
phase: 158
plan: 1
wave: 1
depends_on: []
---

# Plan 158.1: Restore `NETWORK_CONCURRENCY` in `pipeline.js`, Surface Code-Level Fetch Errors & Verify Live Board Fetch Path

## Objective
Fix the `ReferenceError: NETWORK_CONCURRENCY is not defined` regression in `src/routes/pipeline.js` that caused live scans to complete in 22ms with 0 fetched jobs, ensure programming errors (`ReferenceError`/`TypeError`) in the fetch stage are logged as errors (not masked as benign `"Fetch note"` warnings), add a regression test exercising the `fetchAllJobs` branch, and restart/verify the live Docker container.

## Context
- `src/routes/pipeline.js` (line 336: missing `const NETWORK_CONCURRENCY = optimalProfile.networkConcurrency || 16;`; line 854: `concurrency: NETWORK_CONCURRENCY`; line 868: `catch (fetchErr)` swallowing `ReferenceError` as a benign `warn`)
- `tests/test-phase157-multikey-pool-and-scoring-timeout.test.js` (add `fetchAllJobsFn` branch verification)

## Tasks

<task type="auto">
  <name>Restore NETWORK_CONCURRENCY & harden fetchAllJobs error reporting in src/routes/pipeline.js</name>
  <files>src/routes/pipeline.js</files>
  <action>
    - Restore `const NETWORK_CONCURRENCY = optimalProfile.networkConcurrency || 16;` alongside `poolPlan` in `src/routes/pipeline.js`.
    - Allow an optional `overrides.fetchAllJobsFn` (defaulting to `fetchAllJobs`) so unit tests can exercise the exact `fetchAllJobs({ ..., concurrency: NETWORK_CONCURRENCY })` call path without hitting external networks.
    - In the `catch (fetchErr)` handler around `fetchAllJobs`, log `ReferenceError` / `TypeError` at `'error'` level and surface it on `currentScan.error` instead of hiding it as a mild `'warn'` `"Fetch note"`.
  </action>
  <verify>node --check src/routes/pipeline.js</verify>
  <done>`NETWORK_CONCURRENCY` is defined and passed to `fetchAllJobs`, and code-level errors are never silently disguised as benign warnings.</done>
</task>

<task type="auto">
  <name>Add fetchAllJobs branch regression test, run npm test, restart Docker & verify live scan starts fetching boards</name>
  <files>tests/test-phase157-multikey-pool-and-scoring-timeout.test.js, .planning/phases/158/158-SUMMARY.md, .planning/STATE.md</files>
  <action>
    - In `tests/test-phase157-multikey-pool-and-scoring-timeout.test.js`, add assertion verifying `executePipelineScan` passes a positive numeric `concurrency` (`NETWORK_CONCURRENCY`), `targetTitles`, `targetLocations`, `countryScope`, and `signal` into `fetchAllJobsFn` with zero `"is not defined"` warnings.
    - Run `npm run verify:boot`, `npm test` (`26/26`), and `npm run audit:security` (`7/7`).
    - Restart `jobryt-ai-web-1` (`docker compose restart web` — `./src` is bind-mounted and image stays up to date via `docker compose up -d --build web`) and verify `/api/health` + clean logs.
  </action>
  <verify>npm run verify:boot && npm test && npm run audit:security</verify>
  <done>26/26 QA suites pass, 7/7 security audit passes, and live Docker scans fetch multi-board feeds normally with 3 active Gemini keys.</done>
</task>

## Success Criteria
- [ ] Zero `NETWORK_CONCURRENCY is not defined` warnings in `docker compose logs web`.
- [ ] `executePipelineScan` calls `fetchAllJobs` with valid `concurrency` (`>= 4`) and fetches live multi-board jobs.
- [ ] `26/26` `npm test` + `7/7` `npm run audit:security` + healthy Docker container.

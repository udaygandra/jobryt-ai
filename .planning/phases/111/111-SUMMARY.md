# Phase 111 Summary: Fix Resume Download (`<!DOCTYPE` HTML Fallback & Artifact Build Reliability)

**Phase:** 111
**Status:** ✅ Complete
**Date:** 2026-11-22

---

## Changes Delivered
1. **Prevented `/api/*` from Returning SPA HTML (`<!DOCTYPE html>`)**
   - [server.js](file:///c:/Users/udays/Documents/jobryt-ai/server.js): Added explicit `/api` 404 JSON middleware before the SPA `index.html` fallback so unmatched API requests always return structured JSON (`404`) rather than HTML.
2. **Added Body-Safe Artifact & Reformulation Endpoints + Fallbacks**
   - [jobs.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/jobs.js): Added `POST /api/jobs/build-artifacts` and `POST /api/jobs/reformulations` (accepting `jobId` in JSON body, alongside `/:id/...` aliases) with `jobsDb.findJobRecord` / `passedJob` fallback when `resume.json` is not yet written on disk.
   - [opportunities.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js): Updated `ensureModalArtifactsBuilt` and `toggleReformulationApproval` to use `/api/jobs/build-artifacts` and `/api/jobs/reformulations` and guard `res.json()` against non-JSON responses.
3. **Restarted Live Docker Web Container (`jobryt-ai-web-1`)**
   - Restarted `jobryt-ai-web-1` so the live Node server on port `3000` loads the updated `src/routes/jobs.js` and `server.js`.

## Verification
- `node tests/test-phase111.js`: Passed (verified `/api/*` 404 JSON guard, `POST /api/jobs/build-artifacts`, and `GET /api/resume/download/:docx_filename` returning 10,323 bytes).
- `node tests/test-phase110.js`: **4/4 Passed**.
- Live `http://localhost:3000/api/jobs/build-artifacts` probe verified after `docker compose restart web`.

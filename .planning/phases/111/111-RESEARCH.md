# Phase 111 Research: Fix Resume Download (`<!DOCTYPE` HTML Response & Artifact Build Reliability)

## 1. Root Cause Analysis
From the user's screenshot (`Failed to build Word document: Unexpected token '<', "<!DOCTYPE "... is not valid JSON`) and live server probing (`curl -X POST http://localhost:3000/api/jobs/test_123/build-artifacts`):
1. **Stale Running Node Process in Docker (`jobryt-ai-web-1`)**: `docker-compose.yml` bind-mounts `./public`, `./src`, `./scripts`, and `./server.js` into `jobryt-ai-web-1`. Because the container had been running for 4+ hours without restart, `public/` served the new Phase 109/110 frontend (`build-artifacts` / `reformulations` calls), while the in-memory `node server.js` process was still running the pre-Phase-109 `src/routes/jobs.js` without `POST /api/jobs/:id/build-artifacts` or `POST /api/jobs/:id/reformulations`.
2. **`server.js` SPA Fallback Swallowing `/api/*` 404s**: In `server.js` (lines 173–176), `app.use((req, res) => res.sendFile(path.join(rootDir, 'public', 'index.html')))` intercepts unmatched `/api/*` routes and returns `200 OK` HTML (`<!DOCTYPE html>...`) instead of a JSON 404 response.
3. **Unsafe `res.json()` in `public/js/opportunities.js`**: `ensureModalArtifactsBuilt` calls `await res.json()` without checking `res.headers.get('content-type')` or `res.ok`, causing a raw JSON parse crash whenever HTML or an HTTP error is returned.
4. **URL-Param `:id` Fragility**: `POST /api/jobs/:id/build-artifacts` and `POST /api/jobs/:id/reformulations` put `jobId` in the URL path, which can fail if a job ID contains special/encoded characters. Supporting `POST /api/jobs/build-artifacts` and `POST /api/jobs/reformulations` (with `jobId` in `req.body`, plus keeping `/:id/...` aliases) eliminates path-param fragility.

## 2. Files Targeted
1. `server.js` — Return `404 JSON` for unmatched `/api/*` routes before the SPA `index.html` fallback.
2. `src/routes/jobs.js` — Add `POST /api/jobs/build-artifacts` and `POST /api/jobs/reformulations` (body `jobId` + existing `/:id/...` aliases), and ensure `resume.json` fallback / clear JSON errors.
3. `public/js/opportunities.js` — Update `ensureModalArtifactsBuilt` and `toggleReformulationApproval` to call `/api/jobs/build-artifacts` / `/api/jobs/reformulations` with `jobId` in JSON body and guard `res.json()` against non-JSON responses.
4. `tests/test-phase111.js` — Verify `/api/*` 404 JSON guard, `POST /api/jobs/build-artifacts` DOCX/PDF generation & download, and container restart verification against `http://localhost:3000`.

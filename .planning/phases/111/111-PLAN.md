# Phase 111 Plan: Fix Resume Download (`<!DOCTYPE` HTML Response & Artifact Build Reliability)

**Phase:** 111
**Status:** 📋 Planned
**Research:** [111-RESEARCH.md](.planning/phases/111/111-RESEARCH.md)

---

## Plan 111.1: Prevent `/api/*` SPA Fallback HTML & Add Body-Safe Artifact/Reformulation Routes
**Goal:** Ensure `/api/*` routes never return `<!DOCTYPE html>` and that building/downloading DOCX & PDF resumes works reliably regardless of `jobId` characters.

### Tasks
1. **`server.js`**:
   - Add an explicit `/api` 404 JSON middleware (`app.use('/api', (req, res) => res.status(404).json({ success: false, error: 'API endpoint not found: ' + req.originalUrl }))`) right before the SPA `index.html` fallback.
2. **`src/routes/jobs.js`**:
   - Extract shared `handleBuildArtifacts(id, body, res)` and `handleSaveReformulations(id, body, res)` helpers.
   - Mount both `POST /build-artifacts` (reading `jobId` from `req.body`) and `POST /:id/build-artifacts`, as well as `POST /reformulations` and `POST /:id/reformulations`.
3. **`public/js/opportunities.js`**:
   - Update `ensureModalArtifactsBuilt` to POST `/api/jobs/build-artifacts` with `{ jobId: targetId, approvedReformulations, commit }` and safely check `content-type` / `res.ok` before `res.json()`.
   - Update `toggleReformulationApproval` to POST `/api/jobs/reformulations` with `{ jobId: targetId, approvedReformulations }`.

---

## Plan 111.2: Restart Live Docker Web Container & Verify End-to-End Download (`tests/test-phase111.js`)
**Goal:** Restart `jobryt-ai-web-1` so the live server loads the updated routes and verify DOCX/PDF build + download end-to-end.

### Tasks
1. **`tests/test-phase111.js`**:
   - Verify unmatched `/api/nonexistent` returns HTTP `404` JSON (not `<!DOCTYPE html>`).
   - Verify `POST /api/jobs/build-artifacts` generates real `.docx` and `.pdf` files and returns `{ success: true, docx_filename, pdf_filename }`, and `GET /api/resume/download/:filename` serves the generated file bytes.
2. **Restart `docker compose restart web`** and probe `http://localhost:3000/api/jobs/build-artifacts` to confirm live server returns JSON instead of HTML.

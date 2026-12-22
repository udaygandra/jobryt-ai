---
phase: 156
plan: 1
wave: 1
depends_on: []
---

# Plan 156.1: Fix Container Crash-Loop, Mount Missing `prompts/` & Add Universal Build-Time Backend+Frontend Boot Gate

## Objective
Eliminate the immediate Docker startup crash-loop in `scripts/engine/posting-guard.js`, fix the missing `prompts/` copy/mount in `Dockerfile` and `docker-compose.yml`, and install an automated `<300ms` full-codebase syntax & boot preflight gate (`scripts/admin/verify-boot.js`) so no syntax typo, broken `require()`, or missing asset can ever reach a running container again.

## Context
- `scripts/engine/posting-guard.js` (line 103: corrupted ` unction cleanText(text) {` causing infinite crash-restart in Docker)
- `Dockerfile` (missing `COPY --chown=node:node prompts ./prompts`; only checks frontend JS via `verify-frontend.js`)
- `docker-compose.yml` (missing `./prompts:/app/prompts:ro` bind mount)
- `scripts/admin/verify-frontend.js`

## Tasks

<task type="auto">
  <name>Fix SyntaxError in scripts/engine/posting-guard.js</name>
  <files>scripts/engine/posting-guard.js</files>
  <action>
    - Fix line 103 from ` unction cleanText(text) {` to `function cleanText(text) {`.
    - Run `node --check scripts/engine/posting-guard.js` and verify `require('./scripts/engine/posting-guard')` loads cleanly.
  </action>
  <verify>node --check scripts/engine/posting-guard.js && node -e "const pg=require('./scripts/engine/posting-guard'); if(typeof pg.cleanText!=='function') process.exit(1);"</verify>
  <done>`posting-guard.js` parses cleanly and exports `cleanText` and `cleanJobPosting`.</done>
</task>

<task type="auto">
  <name>Create universal fail-fast preflight gate scripts/admin/verify-boot.js</name>
  <files>scripts/admin/verify-boot.js, package.json</files>
  <action>
    - Create `scripts/admin/verify-boot.js` that runs in `<500ms` and validates:
      1. CJS syntax compilation (`vm.Script(Module.wrap(src))`) across every `.js` file in `server.js`, `src/`, `scripts/` and browser syntax (`vm.Script(src)`) across `public/`.
      2. Presence of all critical runtime assets (`prompts/job-scoring.txt`, `prompts/tailor-resume.txt`, `public/index.html`, `data/taxonomies/skill-aliases.json`, `data/taxonomies/structural-stopwords.json`, `data/taxonomies/geo-hierarchy.json`).
      3. Sandboxed (`os.tmpdir()` `DATA_DIR`) dry-require of every Express route module (`src/routes/*.js`) and core engine (`jobs-db.js`, `settings-helper.js`, `posting-guard.js`) with zero uncaught errors and automatic temp-dir cleanup.
    - Register `"verify:boot": "node scripts/admin/verify-boot.js"` in `package.json`.
  </action>
  <verify>npm run verify:boot</verify>
  <done>`verify-boot.js` validates all 65+ JS files, critical prompt/taxonomy assets, and sandboxed route loading in under 1 second.</done>
</task>

<task type="auto">
  <name>Fix missing prompts/ in Dockerfile & docker-compose.yml and wire verify-boot.js + fast HEALTHCHECK</name>
  <files>Dockerfile, docker-compose.yml</files>
  <action>
    - In `Dockerfile`:
      - Add `COPY --chown=node:node prompts ./prompts`.
      - Run BOTH `node scripts/admin/verify-frontend.js` AND `node scripts/admin/verify-boot.js` during image build so broken backend or frontend code fails the build immediately.
      - Tune `HEALTHCHECK` to `--interval=5s --timeout=3s --start-period=3s --retries=3` for rapid healthy-state readiness.
    - In `docker-compose.yml`:
      - Add `./prompts:/app/prompts:ro` under `volumes:` so live containers always read up-to-date prompt templates.
  </action>
  <verify>Select-String -Path Dockerfile,docker-compose.yml -Pattern "prompts|verify-boot"</verify>
  <done>`Dockerfile` copies `prompts/`, enforces `verify-boot.js` at build time, uses 5s health polling, and `docker-compose.yml` mounts `./prompts:/app/prompts:ro`.</done>
</task>

## Success Criteria
- [ ] Zero `SyntaxError` across all 65+ JS files in `server.js`, `src/`, `scripts/`, `public/`.
- [ ] `npm run verify:boot` exits 0 in <1s.
- [ ] `prompts/` is baked into the Docker image and mounted read-only in `docker-compose.yml`.

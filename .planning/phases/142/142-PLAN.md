# Phase 142 — Security, ACID & Cleanup Hardening

Goal: close every real finding from npm audit, Trivy (image + Dockerfile), and the AppSec/ACID code audit; remove dead bloat. Universal (no hardcoded company/country/role values). Never touch `data/profiles/*`, `data/config/settings.json`, or real rows in `data/tracking/jobs.db`.

## Wave 1 — Web/AppSec (CRITICAL/HIGH)

<task type="auto">
<name>Task 1: Server, secrets, path, SSRF, upload, XSS hardening</name>
<files>server.js, src/routes/{settings,jobs,export,profile}.js, scripts/core/common-utils.js, scripts/engine/{jd-fetcher,local-resume-extractor,llm-provider,render-resume-docx,render-cover-letter}.js, public/js/{utils,opportunities,applied,custom-tailor,settings,guide}.js, public/index.html, public/sw.js</files>
<action>
- Remove `app.use('/data', express.static(dataDir))`; default HOST 127.0.0.1 (env override); security headers (CSP, nosniff, X-Frame-Options, Referrer-Policy); json limit 1mb (8mb on upload route only); drop express.urlencoded; same-origin/JSON-only guard on state-changing /api; light per-IP rate limit.
- Redact API keys in /api/status, GET/POST /api/settings, reset; Gemini key via `x-goog-api-key` header; drop keys from localStorage and SW cache.
- POST /api/env: allowlist keys, reject CR/LF/NUL and __proto__/constructor/prototype.
- Fix `safeJoin` (path.sep); enforce `/^[A-Za-z0-9._-]+\.(docx|pdf)$/` + basename on artifact filenames; download route extension allowlist, attachment, quote-safe header; confine `pdf_path` to tailored dir (realpath) and strip from untrusted body.
- `safeExternalFetch`: http/https only, DNS-resolve + block loopback/link-local/RFC1918/CGNAT/ULA/mapped IPv6, manual redirects (<=5, revalidate), 2MB streamed cap; exact/suffix host matching in ATS resolvers.
- Upload: size check before decode, ext allowlist, always magic bytes; DOCX zip-bomb caps (entries, total uncompressed, maxOutputLength); strip XML-illegal control chars in renderers; CSV/XLSX formula-injection neutralisation.
- Frontend: allowlist DOM sanitizer for JD HTML (no attributes, http/https hrefs only); remove document.write cache replay; escapeHtml encodes `'`; `sanitizeExternalUrl` on all href/window.open; replace inline-onclick data args with data-* attrs; escape role.title/company/dates and other innerHTML interpolations.
</action>
<verify>New tests/test-phase142-security.test.js (traversal, SSRF IP blocks, XSS sanitizer, env allowlist, redaction, /data not served); curl /data/config/settings.json => 404.</verify>
<done>All CRITICAL/HIGH app findings closed with tests.</done>
</task>

## Wave 2 — ACID + Docker

<task type="auto">
<name>Task 2: SQLite ACID, atomic file writes, Docker hardening</name>
<files>scripts/core/jobs-db.js, scripts/core/common-utils.js, src/routes/{jobs,pipeline,settings,profile}.js, scripts/engine/{model-discovery,resume-to-profile,llm-state-manager}.js, Dockerfile, docker-compose.yml, .dockerignore</files>
<action>
- `withTransaction(db, fn)` (BEGIN IMMEDIATE/COMMIT/ROLLBACK); wrap saveAppliedJob (+pending delete + status), new atomic rejectJob, markJobsSeen/batch persist, purgeOpportunity (BEGIN before SELECT), clear* resets, saveJdReplaySnapshot, startup backfills gated by PRAGMA user_version. Propagate errors (no silent catch).
- PRAGMAs: WAL + synchronous NORMAL (fallback DELETE + FULL), foreign_keys ON, temp_store MEMORY.
- Escape LIKE wildcards (ESCAPE '\'), min length for fuzzy fallback; replace updatePendingJobIfPresent with single UPDATE (no resurrection); add/export getAppliedJob.
- Delete hardcoded demo companies/URLs (jobs-db.js ~177-181) and stale n8n message.
- Shared `writeFileAtomicSync` (tmp+fsync+rename, EPERM retry, tmp cleanup) used by writeJsonFile and all route/engine writers incl. .env.
- Dockerfile: multi-stage (build tools only in builder), `USER node`, chown data, `npm ci --omit=dev` then remove bundled npm CLI (clears 48 npm CVEs), `apk upgrade` / newer base to fix 21 Alpine CVEs (openssl, busybox, expat, zlib), node-based HEALTHCHECK on a GET endpoint, copy data/config + data/taxonomies.
- compose: bind `${WEB_BIND_HOST:-127.0.0.1}:${WEB_PORT:-3000}:3000`, cap_drop ALL, no-new-privileges, source mounts `:ro`; .dockerignore adds tools/, scratch/, .planning/, data/profiles, .env*.
</action>
<verify>Concurrency/rollback tests in test-phase142; `docker run aquasec/trivy image jobryt-ai-web` => 0 CRITICAL/HIGH, `trivy config` DS-0002 cleared, container healthy and non-root (`id`).</verify>
<done>ACID tests pass; image scan clean; container healthy.</done>
</task>

## Wave 3 — Cleanup

<task type="auto">
<name>Task 3: Dead code & obsolete test cleanup</name>
<files>tools/rea/, cache/, data/bot/, data/benchmark/, tests/, package.json, scripts/admin/security-audit.js</files>
<action>
- Delete `tools/rea/` (0 references in server/src/scripts/package/Docker), root `cache/` after confirming code reads `data/cache/`, `data/bot/telegram_state.json` (Telegram removed), `data/benchmark/tailor-2026-10-24*.json`.
- Tests: run full suite first; remove/merge only tests that fail because they assert superseded behaviour or duplicate later phases (candidates: phase110-114, 117 stubs, test-cities-api, test-live-recruiters, test-us-jobs-matrix, benchmark-*); keep all phase 105-142 regression suites. Each deletion justified in 142-SUMMARY.md.
- Build a require graph; remove modules with zero inbound refs (verify by grep + test run); drop unused deps from package.json.
- Update `npm test` to run the real active suite (currently only phase 42-94); add `audit:security` to run npm audit + real checks; make security-audit.js check actual headers/bind/USER rather than printing static OK lines and fix its hang on large trees (skip data/, tools/).
</action>
<verify>Full suite green before and after; server boots; docker build OK; HTTP 200 on /api/jobs/pending.</verify>
<done>No dead dirs/modules; npm test covers current suites.</done>
</task>

## Non-Regression Protocol (applies to EVERY task — hard gate)

Rule: no change may alter existing user flows (scan, tailor, + Add Skill, rewrite approve, Apply, Applied list, downloads, settings, resume upload, Q&A/STAR, cover letter, export). Security changes must be additive/guarding, not behavioural rewrites.

1. **Baseline first (before any edit):** run full suite (`npm test` + all `tests/test-phase105..141*` + `test-all-features-e2e.js`) and `node scratch/verify-p141-25jobs-lifecycle.js`; record pass counts and a snapshot hash of `data/profiles/master-profile.json` (read-only; back up `data/tracking/jobs.db` copy to scratch).
2. **After EACH task:** re-run the same suites; any new failure => fix or revert that task's change before continuing. Do not batch tasks without a green run.
3. **Compat guards to preserve:** `/data/global-cities.json` must still load (served from `public/data`); UI still receives key presence/masked values (settings page, key pool edit/probe, wizard still work with redacted keys); `POST /api/env` allowlist must include every key the Settings/Wizard UI writes; same-origin guard must allow the app's own fetches (JSON + same Origin) and service worker; filename allowlist must accept all names the tailor engine generates (incl. unicode-safe slugs — verify against 25 real artifacts); SSRF guard must still allow all supported job boards/ATS hosts; sanitizer must keep JD paragraphs/lists/bold rendering identical for normal postings; localhost bind must still work from Docker (container listens 0.0.0.0 internally, host publishes 127.0.0.1); existing DB rows/schema untouched (migrations gated by user_version, no destructive change).
4. **Final E2E (after all 3 tasks + docker rebuild):** restart `jobryt-ai-web`, then
   - `node scratch/verify-p141-25jobs-lifecycle.js` (25 jobs × 5 stages: tailor → add skills → rewrites/summary → apply → download) must be 25/25 with 0 errors;
   - new `scratch/verify-p142-security-e2e.js`: asserts `/data/config/settings.json` → 404, `/api/settings` has no raw keys, traversal filename rejected, `127.0.0.1`/`169.254.169.254` job URL rejected, XSS payload JD rendered inert, bad `.docx` bomb rejected, normal resume upload + scan + tailor + apply still succeed, cross-origin POST rejected;
   - browser smoke (browser subagent): Opportunities feed, open Apply & Tailor modal, + Add Skill, approve rewrite, download DOCX/PDF, Applied tab, Settings save, resume upload;
   - `docker inspect` health = healthy, `id` = non-root, Trivy image/config re-scan results compared to baseline;
   - confirm `master-profile.json` hash unchanged and pending/applied counts in `jobs.db` equal baseline (except intentional test rows removed).
5. Write results to `142-SUMMARY.md`; phase is NOT complete until all of the above pass. No `git commit` unless asked.

## Findings baseline
- npm audit: 0 vulns. Trivy image: Alpine 21 (7 HIGH, 14 MED), bundled npm CLI 48 (1 CRITICAL cross-spawn, 32 HIGH) — runtime-unused. Trivy config: DS-0002 HIGH (root). docker scout needs login (skipped).
- App audit: 5 CRITICAL backend, 2 CRITICAL XSS, 5 HIGH, rest MEDIUM/LOW (see phase142-plan.md).
- Dead-code subagent hit quota; plan Task 3 requires its require-graph pass at execution time.

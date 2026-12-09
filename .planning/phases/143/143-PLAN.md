# Phase 143 — Fix Non-Root Docker `/app/data` Bind-Mount Permissions (`EACCES`) & Live Container HTTP E2E

## Root Cause (Empirically Verified)
- Container `jobryt-ai-web-1` is running (`Up (healthy)` on `127.0.0.1:3000`, `HTTP 200` on `/` and `/api/status`), **but** clicking **Apply & Tailor PDF** fails inside the container with:
  `Error: EACCES: permission denied, mkdir '/app/data/tailored/...'`
- Cause: Pre-Phase-142 containers ran as `uid=0(root)` and created `/app/data/tailored` (`drwxr-xr-x root:root`) and `/app/data/tracking/last_scan_result.json` (`-rw-r--r-- root:root`). After Phase 142 hardened the container to `USER node` (`uid=1000`) + `cap_drop: ["ALL"]`, `node` cannot write into `root`-owned `0755` bind-mounted subdirectories.
- Additionally, `writeFileAtomicSync()` in `scripts/core/common-utils.js` uses `0o600`, which can cause cross-UID permission conflicts on shared host/container bind mounts.

## Tasks

<task type="auto">
<name>Task 1: Fix bind-mount permissions, atomic file mode & startup write-check</name>
<files>scripts/core/common-utils.js, server.js, data/tailored/, data/tracking/</files>
<action>
- Run a one-time permission repair on the bind-mounted `./data` volume (`chown -R 1000:1000` / `chmod -R ug+rwX,o+rwX` on `data/tailored`, `data/tracking/last_scan_result.json`, `data/cache`, `data/uploads`) so `uid=1000(node)` has full read/write access while keeping `USER node`, `cap_drop: ALL`, and `no-new-privileges:true` intact.
- Update `writeFileAtomicSync()` in `scripts/core/common-utils.js` from `0o600` to `0o664` so files written by host or container remain mutually accessible.
- In `server.js`, ensure `/app/data/tailored`, `/app/data/uploads`, and `/app/data/cache` are created/checked at boot with a clear diagnostic log if any runtime data directory is not writable (`fs.accessSync(dir, fs.constants.W_OK)`).
</action>
<verify>Inside `jobryt-ai-web-1` (`uid=1000(node)`): `fs.accessSync('/app/data/tailored', fs.constants.W_OK)` succeeds and `docker logs` shows zero `EACCES` errors.</verify>
<done>Non-root container can create/read/write tailored artifacts, DB, and scan results with zero `EACCES`.</done>
</task>

<task type="auto">
<name>Task 2: Live Container HTTP E2E (Tailor, +Add Skill, Download, Settings, Health)</name>
<files>scratch/verify-p143-docker-http-e2e.js</files>
<action>
- Restart `jobryt-ai-web-1` and confirm `Status=running`, `Health=healthy`, `uid=1000(node)`, `127.0.0.1:3000` & `localhost:3000` both return `HTTP 200`.
- Run a live HTTP E2E script directly against `http://127.0.0.1:3000` exercising `GET /`, `GET /api/status`, `GET /api/jobs/pending`, `POST /api/jobs/apply` (`commit: false`, `generateArtifacts: true` on a real pending job so `/app/data/tailored/<id>` `mkdir` + DOCX/PDF rendering runs inside the non-root container!), `GET /api/resume/download/<filename>`, and cleanup of the temporary tailored test folder.
- Re-run `npm test` (`17/17`) and `npm run audit:security` (`Critical=0, Warnings=0`), and confirm `master-profile.json` SHA-256 & `jobs.db` counts remain unchanged.
</action>
<verify>Live HTTP `POST /api/jobs/apply` inside container returns `200` with valid `.docx` & `.pdf` downloads and zero `EACCES` in `docker logs`.</verify>
<done>Docker container is running, healthy, non-root, and 100% functional end-to-end over HTTP.</done>
</task>

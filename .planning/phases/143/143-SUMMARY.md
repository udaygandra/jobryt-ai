# Phase 143 Summary — Fix Non-Root Docker `/app/data` Bind-Mount Permissions (`EACCES`) & Live Container HTTP E2E

**Status:** ✅ Complete & Verified  
**Date:** 2026-12-07

## Root Cause
- Legacy pre-Phase-142 containers ran as `uid=0(root)` and created `/app/data/tailored` (`drwxr-xr-x root:root`) and `/app/data/tracking/last_scan_result.json` (`-rw-r--r-- root:root`).
- After Phase 142 hardened the container to `USER node` (`uid=1000`) + `cap_drop: ["ALL"]`, `POST /api/jobs/apply` threw `EACCES: permission denied, mkdir '/app/data/tailored/...'`.
- `writeFileAtomicSync` in `scripts/core/common-utils.js` also created temp files with mode `0o600`, risking cross-UID read/write conflicts on shared bind mounts.

## Fixes Applied
1. Repaired ownership & permissions on bind-mounted runtime directories (`data/tailored`, `data/uploads`, `data/cache`, `data/tracking/last_scan_result.json`) for `uid=1000(node)` while keeping `USER node`, `cap_drop: ALL`, and `no-new-privileges:true` intact.
2. Updated `writeFileAtomicSync()` in `scripts/core/common-utils.js` from `0o600` to `0o664`.
3. Added boot-time write-access verification (`fs.accessSync(dir, fs.constants.W_OK)`) in `server.js` for all runtime `/app/data/*` subdirectories.

## Verification
- **Container Status:** `jobryt-ai-web-1` `running` & **`healthy`** (`FailingStreak=0`, `uid=1000(node)`, `127.0.0.1:3000`, `CapDrop=["ALL"]`, zero startup permission warnings).
- **Live Container HTTP E2E (`verify-p143-docker-http-e2e.js`):** **3/3 PASS** directly against `http://127.0.0.1:3000`:
  - `GET /` & `GET /api/status` => `200`
  - `POST /api/jobs/apply` (`commit: false`, `generateArtifacts: true`, `skipLlm: true`) => `200` with zero `EACCES`
  - Live `/api/resume/download/*.docx` (`15764B`, PK magic bytes) & `*.pdf` (`13060B`, `%PDF` magic bytes) verified
- **Security & Data Integrity:** `npm run audit:security` => `Critical=0, Warnings=0, 0 npm vulnerabilities`; `master-profile.json` SHA-256 unchanged; `jobs.db` counts unchanged (`pending=157`, `applied=2`, `rejected=24`, `seen=470`, `tailored=2`).

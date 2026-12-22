---
phase: 148
plan: 1
wave: 1
depends_on: []
---

# Plan 148.1: Fix Gemini `HTTP 400 API_KEY_INVALID` — Stop Redacted `api_keys` Overwrite, Quarantine Invalid Keys & Fix Misleading Rate-Limit Logs

## Root Cause Diagnosed
Live container logs (`docker logs jobryt-ai-web-1`) and `data/config/settings.json` inspection revealed the exact 3-layer failure chain:
1. **Redacted `api_keys` Overwrite Bug (Primary Cause):** `GET /api/settings` returns `redactSettingsForClient(settings)`, which strips raw `key` from `api_keys.gemini_keys` and adds `{ masked, hasKey: true }`. When `POST /api/settings` saves preferences, `updateSettings()` in `scripts/core/settings-helper.js` blindly overwrote `current.api_keys` with the client's redacted `partial.api_keys`, **permanently deleting the raw `key` property** from all 3 pool entries (`key_e3ndne3t`, `key_tnkb3aq3`, `key_rpb1505b`).
2. **Unfiltered Empty Keys & No `API_KEY_INVALID` Quarantine:** `getGeminiKeys()` returned empty/missing-key entries as `is_active: true`, and `llm-provider.js` sent empty/invalid keys to Gemini across every model in the waterfall without quarantining `API_KEY_INVALID` keys.
3. **Misleading Circuit-Breaker & Log Classification:** `src/routes/pipeline.js` hid `API_KEY_INVALID` behind `"HTTP 400 error from Gemini upstream"` and logged `"LLM provider rate-limited ... Pausing Gemini for 25s"`, even though `HTTP 400 API_KEY_INVALID` is an auth/key error (not a rate limit).

## Context
- `scripts/core/settings-helper.js` (`updateSettings`, `getGeminiKeys`, `redactSettingsForClient`)
- `src/routes/settings.js` (`POST /api/settings`, `GET /api/settings/ai-keys`)
- `scripts/engine/llm-provider.js` & `scripts/engine/llm-state-manager.js`
- `src/routes/pipeline.js` (`formatConciseLLMReason`, circuit breaker in `executePipelineScan`)
- `public/js/settings.js` & `public/js/guide.js` (display `KEY MISSING` badge if a stored entry has no raw key instead of falsely showing `● ACTIVE`)

## Tasks

<task type="auto">
  <name>Prevent Redacted api_keys Overwrite in settings-helper.js & POST /api/settings</name>
  <files>
    scripts/core/settings-helper.js
    src/routes/settings.js
  </files>
  <action>
    1. In `src/routes/settings.js` (`POST /api/settings`):
       - Strip `api_keys` from the general preference update body (`delete updatePayload.api_keys`) so saving cities, roles, boards, or schedule can NEVER overwrite stored API keys (keys are exclusively managed by `/api/settings/ai-keys`, `/api/settings/llm-key`, `/api/settings/adzuna`, etc.).
    2. In `scripts/core/settings-helper.js` (`updateSettings`):
       - Add defense-in-depth preservation: if `partial.api_keys` is provided, merge carefully and NEVER allow a redacted object (`hasKey: true` without a non-empty raw `key`, or a masked string containing `...` or `***`) to overwrite an existing real key in `current.api_keys` (matching `gemini_keys` entries by `id` to preserve `existing.key`).
    3. In `scripts/core/settings-helper.js` (`getGeminiKeys`):
       - Annotate each entry with `has_raw_key: Boolean(k.key && typeof k.key === 'string' && k.key.trim().length >= 10 && !/\*|\.\.\./.test(k.key))`.
       - In `GET /api/settings/ai-keys` (`src/routes/settings.js`), expose `needs_reentry: !k.has_raw_key` so the UI clearly shows `RE-ENTER KEY` instead of falsely displaying `● ACTIVE` on corrupted entries.
  </action>
  <verify>
    Run a Node unit test that:
    1. Saves a real key via `addGeminiKey('test@example.com', 'AIzaSyRealTestKey1234567890abcdef')`.
    2. Calls `redactSettingsForClient(getSettings())` and feeds that redacted object back into `updateSettings(redacted)` (simulating a frontend save).
    3. Asserts the raw key in `settings.json` is 100% preserved and NOT wiped or replaced by `hasKey: true`.
  </verify>
  <done>
    General settings saves and redacted payloads can never wipe or corrupt stored API keys in `settings.json`.
  </done>
</task>

<task type="auto">
  <name>Filter Empty Pool Keys, Quarantine API_KEY_INVALID Keys & Fix Pipeline Diagnostics/UI Status</name>
  <files>
    scripts/engine/llm-provider.js
    scripts/engine/llm-state-manager.js
    src/routes/pipeline.js
    public/js/settings.js
    public/js/guide.js
  </files>
  <action>
    1. **Filter & Fallback in `scripts/engine/llm-provider.js` / `llm-state-manager.js`:**
       - When building the active Gemini key pool, skip any entry whose `key` is missing, empty, `< 10` chars, or masked (`/\*|\.\.\./`). If no valid pool keys exist, fall back cleanly to `process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY`.
       - On `HTTP 400` containing `API_KEY_INVALID` or `API key not valid` (or `HTTP 401`/`403` invalid key), immediately quarantine that specific `keyId` for the session (`markKeyInvalid(keyId)`) and break out of its model waterfall so it is NEVER retried across every model/job, allowing other valid keys in the pool to serve requests immediately.
    2. **Honest Error Reporting & Rate-Limit Separation in `src/routes/pipeline.js`:**
       - In `formatConciseLLMReason()`: detect `API_KEY_INVALID` / `API key not valid` and return `"Invalid or missing Gemini API key — re-add in Settings → AI Pool"`.
       - In the scoring catch/failure handler: only log `"LLM provider rate-limited ... Pausing Gemini for 25s"` on actual rate-limit/transient errors (`429`, `503`, `RESOURCE_EXHAUSTED`, `cooldown`, `timeout`). On `API_KEY_INVALID` / missing key, log a single clear auth warning and fall back to heuristic scoring without falsely claiming a 25s rate-limit pause.
    3. **Honest Pool UI Badge (`public/js/settings.js` & `public/js/guide.js`):**
       - When `k.needs_reentry` is `true`, render an amber/rose `⚠ RE-ENTER KEY` status badge (instead of `● ACTIVE`) and exclude it from active RPM capacity count so users immediately know which key needs to be re-pasted.
    4. **Zero-Regression Gate & Docker Rebuild:**
       - Run `npm test` (`18/18` QA suites) + new Phase 148 unit test, then rebuild & verify `jobryt-ai-web-1` (`healthy`).
  </action>
  <verify>
    1. Unit test confirms: (a) redacted `updateSettings()` preserves raw keys, (b) empty/masked pool keys are skipped and fall back to valid key, (c) `API_KEY_INVALID` quarantines only the bad key and formats as `"Invalid or missing Gemini API key..."` without tripping the 25s rate-limit message.
    2. `npm test` passes `18/18` QA suites (`0` regressions).
    3. `jobryt-ai-web-1` rebuilt and verified `(healthy)`.
  </verify>
  <done>
    Invalid/empty keys are never silently retried or misreported as rate limits, valid pool keys work uninterrupted, and `settings.json` keys can never be wiped by saving preferences again.
  </done>
</task>

## Success Criteria
- [ ] `POST /api/settings` and `updateSettings()` can never overwrite real API keys with redacted `{ hasKey: true }` payloads.
- [ ] Empty/missing/invalid keys are skipped or quarantined immediately without poisoning valid pool keys or logging fake "rate-limited 25s" pauses.
- [ ] UI accurately flags any key missing its raw secret as `⚠ RE-ENTER KEY` instead of `● ACTIVE`.
- [ ] `npm test` (`18/18`) passes with `0` regressions and Docker container is rebuilt & `healthy`.

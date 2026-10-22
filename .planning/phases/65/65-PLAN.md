# Phase 65 Plan: AI Key Detection & Zero-Delay Instant UI Hydration

## Executive Overview
Phase 65 resolves two critical user experience pain points:
1. **Eliminating the False "Missing: AI API Key" Warning Banner**:
   - Persist AI API keys across browser `localStorage`, durable volume `data/config/settings.json`, and environment variables.
   - Boot-hydrate `process.env` from `settings.json` on server startup so Docker container restarts never wipe credentials.
   - Update `server.js` `/api/status` to recognize keys from ALL providers (Gemini, OpenAI, Claude, Groq, DeepSeek, OpenRouter, and settings).
   - Fix the hyphen bug in `hasConnectedAiKey()` and dynamically synchronize the `#llm-active-status-badge`.
2. **Instant Zero-Delay Refresh UX (0ms Render on Existing Data)**:
   - When cached data exists in `localStorage`, render existing opportunity cards **immediately** (0ms) without flashing skeleton cards or waiting for the network.
   - Implement Stale-While-Revalidate (SWR) with non-destructive DOM reconciliation: when `/api/jobs/pending` responds, update in place without jumping.
   - Ensure Applied jobs and status counts also hydrate instantaneously.
   - Add asset version cache-busting to prevent browser caching of stale JavaScript files.

---

## Plan 65.1: Multi-Layer AI Key Persistence & Dynamic Status Synchronization

- **Files to Modify**:
  - `public/js/settings.js`
  - `public/js/guide.js`
  - `public/index.html`
  - `src/routes/settings.js`
  - `scripts/core/settings-helper.js`

- **Tasks**:
  1. **Browser LocalStorage Integration**:
     - In `verifyAndSaveLlmKey()` (`public/js/settings.js`) and `verifyWizardAiKey()` (`public/js/guide.js`):
       Save `localStorage.setItem('jobryt_llm_api_key', apiKey)` and `localStorage.setItem('jobryt_llm_provider', provider)`.
  2. **Durable Settings.json Persistence in `/api/settings/llm-key`**:
     - In `src/routes/settings.js`:
       Update `settings.api_keys.llm = { provider, key: cleanKey }` and call `settingsHelper.updateSettings(currSettings)`.
       This ensures the key is stored in the Docker persistent volume (`data/config/settings.json`).
  3. **Boot-Hydrate Environment Variables**:
     - In `scripts/core/settings-helper.js` (and `server.js`):
       On initialization, if `settings.api_keys?.llm?.key` exists and corresponding `process.env[envVarName]` is empty, automatically populate `process.env[envVarName] = settings.api_keys.llm.key`.
  4. **Fix `hasConnectedAiKey()` in `public/js/settings.js`**:
     - Check:
       1. `localStorage.getItem('jobryt_llm_api_key')`
       2. `window._llmKeyConnected`
       3. `window.currentStatus?.llm?.hasKey`
       4. `window.currentSettings?.api_keys?.llm?.key`
       5. `window.currentEnv` keys
       6. Fix model name check: `modelElem.innerText.trim() !== '-' && modelElem.innerText.trim() !== '—'` (remove invalid `.includes('-')` check).
  5. **Dynamic `#llm-active-status-badge`**:
     - In `public/index.html`: remove static hardcoded `● Connected` styling and initialize based on actual connection state.
     - In `updateSettingsTabBadges()`: toggle badge class between emerald (`● Connected`) and slate/amber (`● Not Connected`).

- **Plan 65.1 Fallback Instructions**:
  - *Fallback 1.1 (Read-Only .env)*: If `fs.writeFileSync('.env')` fails due to Docker bind-mount permissions, log a harmless notice and rely on `data/config/settings.json` + `localStorage`.
  - *Fallback 1.2 (Storage Disabled)*: If `localStorage` is disabled or blocked in private/incognito browsing, seamlessly fallback to in-memory `window._llmKeyConnected` and backend status.

---

## Plan 65.2: Backend Multi-Provider Key Resolution in `server.js` & `llm-provider.js`

- **Files to Modify**:
  - `server.js`
  - `scripts/engine/llm-provider.js`

- **Tasks**:
  1. **Comprehensive `hasKey` Resolution in `server.js`**:
     - Replace hardcoded `hasGeminiKey` with multi-provider detection:
       Check `GEMINI_API_KEY`, `GOOGLE_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `OPENROUTER_API_KEY`, and `settings.api_keys?.llm?.key`.
     - Reflect provider and model accurately in `GET /api/status`.
  2. **Multi-Source Key Extraction in `llm-provider.js`**:
     - If `env.GEMINI_API_KEY` is not present, check `settings.api_keys?.llm?.key` before failing.
     - Do the same for OpenAI and Claude providers.

- **Plan 65.2 Fallback Instructions**:
  - *Fallback 2.1 (Missing Provider Configuration)*: Default provider to `'gemini'` while accepting generic API key if supplied.

---

## Plan 65.3: Instant Zero-Delay Pre-Hydration Engine (0ms Refresh UX)

- **Files to Modify**:
  - `public/index.html`
  - `public/js/opportunities.js`
  - `public/js/applied.js`
  - `public/js/app.js`

- **Tasks**:
  1. **Inline Instant Pre-Hydrator in `index.html`**:
     - Add a fast inline hydration script right inside or before `#pending-jobs-list` in `public/index.html`:
       - If `localStorage.getItem('jobryt_cached_pending_jobs')` exists and contains valid jobs, immediately render the first page of cards into `#pending-jobs-list`.
       - If cached jobs exist: **DO NOT display skeleton cards**.
       - If cache is empty (first visit): display initial skeleton cards.
  2. **Zero-Delay SWR Background Revalidation in `opportunities.js`**:
     - In `loadPendingJobs()`:
       If cards are already rendered from cache, do NOT wipe the container or show skeletons.
       Perform `fetch('/api/jobs/pending')` silently.
       When response returns, check if data has changed (via length and ID hash); if identical, do nothing (no DOM reflow, 0 flicker).
       If updated, update the DOM smoothly.
  3. **Instant Applied Jobs Hydration in `applied.js`**:
     - Cache applied jobs in `localStorage.setItem('jobryt_cached_applied_jobs', ...)` and hydrate immediately on load/switch.
  4. **Instant Status & Badge Hydration in `status.js`**:
     - Keep header badges ("Find Jobs 85", "My Applications 11") hydrated instantly on page load.

- **Plan 65.3 Fallback Instructions**:
  - *Fallback 3.1 (Corrupted Cache in LocalStorage)*: Wrap parsing in `try/catch`. If invalid JSON, clear key and fallback to network fetch with skeletons.
  - *Fallback 3.2 (Stale Cache)*: SWR always revalidates in background and silently updates if newer jobs exist.

---

## Plan 65.4: Asset Cache-Busting & Clean Script Loading

- **Files to Modify**:
  - `public/index.html`

- **Tasks**:
  1. **Asset Versioning (`?v=1.2.0`)**:
     - Add `?v=1.2.0` query string to all `<script src="/js/...">` and `<link rel="stylesheet">` tags in `public/index.html`.
     - This forces browsers to fetch the latest version of `applied.js`, `opportunities.js`, and `settings.js`, immediately clearing any stale browser cached syntax errors.
  2. **Guard Telegram Status Check**:
     - In `public/js/settings.js`, verify `res.ok && res.headers.get('content-type')?.includes('application/json')` before calling `.json()` on `/api/settings/telegram/status` to prevent 404 HTML parse errors.

- **Plan 65.4 Fallback Instructions**:
  - *Fallback 4.1 (Static Hosting / CDNs)*: Cache-busting query strings work transparently on all modern web servers and browsers.

---

## Plan 65.5: Automated Test Suite & Multi-Scenario Verification

- **Files to Create**:
  - `tests/test-phase65-ai-key-detection-and-instant-hydration.test.js`

- **Tasks**:
  1. Test AI key detection across all layers (`localStorage`, `settings.json`, `process.env`, multi-provider).
  2. Test `server.js` `/api/status` multi-provider key reporting.
  3. Test hyphenated model names (`gemini-3.8-flash`) recognized as valid connected models.
  4. Test that `hasConnectedAiKey()` returns `true` and suppresses the warning banner when key is present.
  5. Test instant caching hydration logic (`jobryt_cached_pending_jobs` renders immediately without skeleton flash).
  6. Run full regression suite (`npm test`).
  7. Verify live container on `http://localhost:3000` via browser subagent.

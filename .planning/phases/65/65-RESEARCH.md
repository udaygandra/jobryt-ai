# Phase 65 Research: AI Key Detection & Zero-Delay Instant UI Hydration

## 1. Problem Statement & User Mandates

The user reported two critical UX issues on `localhost:3000`:
1. **False Missing AI API Key Warning**:
   - The UI displays a warning banner: `Finish setup to start getting matches. Missing: AI API key.` even when the user is configured, on the AI Connection tab (`#settings/ai-connection`), and has entered keys or models.
   - The `#llm-active-status-badge` had a hardcoded `● Connected` in `index.html` regardless of actual status, causing cognitive dissonance between the card and the banner.
2. **1–2 Second Blank / Skeleton Delay on Page Refresh**:
   - When the user refreshes the page, existing opportunities/results take 1–2 seconds to appear.
   - Skeletons are flashed unconditionally, wiping existing content while waiting for `/api/jobs/pending` to return over the network.
   - Requirement: **If there is already existing data, load the UI immediately with data (0ms delay) for the best possible user experience.**

---

## 2. Deep Dive & Root Cause Analysis

### Issue A: False "Missing: AI API Key" Warning Banner

#### 1. Frontend Key Detection (`hasConnectedAiKey`) Fragility & Regex Bug
In `public/js/settings.js` line 1862:
```javascript
function hasConnectedAiKey() {
  if (window._llmKeyConnected) return true;
  if (window.currentStatus && window.currentStatus.llm && window.currentStatus.llm.hasKey) return true;
  const env = window.currentEnv || {};
  const aiKeys = [
    'GEMINI_API_KEY',
    'GOOGLE_API_KEY',
    'OPENAI_API_KEY',
    'ANTHROPIC_API_KEY',
    'DEEPSEEK_API_KEY',
    'GROQ_API_KEY',
    'OPENROUTER_API_KEY'
  ];
  if (aiKeys.some(k => Boolean(env[k]))) return true;
  const modelElem = document.getElementById('metric-model');
  if (modelElem && modelElem.innerText && !modelElem.innerText.includes('-') && modelElem.innerText.trim() !== '') {
    return true;
  }
  return false;
}
```
**Bugs identified:**
1. `!modelElem.innerText.includes('-')`: Every single supported model name (`gemini-3.8-flash`, `gpt-4o-mini`, `claude-3-5-haiku`) contains hyphens! The author intended `modelElem.innerText !== '-' && modelElem.innerText !== '—'` (checking for empty dash placeholder). Because of `.includes('-')`, this check returned `false` for every valid model!
2. `window._llmKeyConnected` was only an ephemeral in-memory variable set in `verifyAndSaveLlmKey()`. When the user refreshes the page, this flag is lost.
3. `localStorage` was never checked for a saved client-side API key (`jobryt_llm_api_key`), even though the UI text explicitly tells the user: *"Your key is saved only in your private browser storage."*
4. `window.currentSettings.api_keys` was never checked for LLM keys.

#### 2. Backend `/api/status` Hardcoded Gemini Check
In `server.js` line 105:
```javascript
const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
...
llm: {
  hasKey: hasGeminiKey,
  ...
}
```
If a user configured OpenAI (`OPENAI_API_KEY`), Anthropic Claude (`ANTHROPIC_API_KEY`), Groq, DeepSeek, or saved keys in `settings.json`, `hasGeminiKey` was `false`, causing `/api/status` to report `hasKey: false`!

#### 3. Ephemeral Persistence in Docker
When the user connects an API key via `/api/settings/llm-key`:
- It attempted to edit `.env`.
- In Docker, `/app/.env` is a bind-mount from the host. If writing to `.env` fails or when the container restarts via `docker compose restart web`, the in-memory `process.env` is wiped, and if the host `.env` didn't have the key, it is lost!
- `/api/settings/llm-key` did NOT persist the key to `data/config/settings.json` (`settings.api_keys.llm` / `settings.api_keys[provider]`). Since `data/` is the durable persistent volume, keys must be stored in `settings.json` and loaded into `process.env` on server startup.

---

### Issue B: 1–2 Second Blank / Skeleton Delay on Page Refresh

#### 1. Static Skeletons in `index.html`
In `public/index.html` line 1057:
```html
<div id="pending-jobs-list" class="space-y-4">
  <!-- Static Zero-Flicker Skeletons (Shown instantaneously on cold start/reload) -->
  <div class="skeleton-card skeleton-shimmer space-y-3.5 ...">...</div>
  <div class="skeleton-card skeleton-shimmer space-y-3.5 ...">...</div>
</div>
```
Whenever the browser parses `index.html`, it immediately paints these gray skeleton boxes into the viewport.

#### 2. Asynchronous Delay Before Hydration
All application scripts (`utils.js`, `opportunities.js`, `app.js`) are at lines 3140–3149 of `index.html`.
`app.js` runs on `DOMContentLoaded`.
By the time `init()` runs:
1. Skeletons have already been visible for 500–1000ms.
2. If `hydrateFromCachedJobs()` ran, it called `filterOpportunities()`. But if `localStorage` was empty or `loadPendingJobs()` re-rendered skeletons via `renderPendingSkeletons()`, the skeletons stayed on screen until `fetch('/api/jobs/pending')` resolved (another 500–1000ms).
3. Total perceived delay: 1–2 seconds!

#### 3. SWR (Stale-While-Revalidate) & Instant Pre-Hydration Architecture
To make the UI feel instantaneous (0ms perceived latency):
1. **Immediate Head / Inline Pre-Hydration**:
   Right before or directly inside `#pending-jobs-list`:
   If `localStorage.getItem('jobryt_cached_pending_jobs')` exists, an inline script parses and renders the cached cards immediately into the DOM during initial HTML parsing.
   If cached jobs exist, **do not render skeletons**.
2. **Non-Destructive Background Revalidation**:
   When `loadPendingJobs()` runs, if cached jobs are already displayed, execute the network request silently (`silent = true`).
   Compare the incoming jobs with current jobs:
   - If identical: do not touch the DOM.
   - If new jobs arrived or status changed: update the DOM with smooth reconciliation (no layout flash).
3. **Comprehensive Entity Caching**:
   Cache:
   - `jobryt_cached_pending_jobs`: Active opportunity cards.
   - `jobryt_cached_applied_jobs`: Applied applications.
   - `jobryt_cached_status`: Counts, metrics, and candidate info.
   - `jobryt_cached_settings`: Target roles, locations, scope.
   - `jobryt_llm_api_key`: AI connection key.

---

## 3. Implementation Blueprint

### 1. Unified AI Key Persistence & Detection (Multi-Layer Security)
- **Layer 1: Browser Storage (`localStorage`)**:
  - Save `jobryt_llm_api_key` and `jobryt_llm_provider` on successful verification.
  - Check in `hasConnectedAiKey()`: if present, return `true`.
- **Layer 2: Backend Durable Volume (`data/config/settings.json`)**:
  - In `/api/settings/llm-key`: save `{ provider, key: cleanKey }` into `settings.api_keys.llm`.
  - On server boot (`server.js` and `settings-helper.js`): if `process.env.GEMINI_API_KEY` is missing but `settings.api_keys.llm` exists, populate `process.env[envVarName]` automatically.
- **Layer 3: Comprehensive `/api/status` & Environment Check**:
  - In `server.js`: check all providers:
    ```javascript
    const hasKey = Boolean(
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      process.env.OPENAI_API_KEY ||
      process.env.ANTHROPIC_API_KEY ||
      process.env.GROQ_API_KEY ||
      process.env.DEEPSEEK_API_KEY ||
      process.env.OPENROUTER_API_KEY ||
      settings.api_keys?.llm?.key
    );
    ```
- **Layer 4: Fix `hasConnectedAiKey()` & Status Badges**:
  - Fix model name check: `modelElem.innerText.trim() !== '-' && modelElem.innerText.trim() !== '—'`.
  - Fix `#llm-active-status-badge` to dynamically show `● Connected` (emerald) vs `● Not Connected` (slate/amber).

### 2. Zero-Delay Refresh & Instant UI Cache Hydration
- **Zero-Flicker Pre-Renderer**:
  - Add an inline hydration script directly adjacent to `#pending-jobs-list` in `public/index.html`.
  - If `localStorage.getItem('jobryt_cached_pending_jobs')` has data, render the first 10 cards instantly inline before scripts finish downloading.
  - Skeletons are only rendered as fallback when cache is truly empty.
- **Graceful DOM Reconciliation**:
  - When `loadPendingJobs()` finishes fetching, compare IDs and data; if unchanged, skip full DOM replacement to prevent card flickering.
- **Applied Tab & Status Instant Hydration**:
  - Instant hydration for applied cards (`jobryt_cached_applied_jobs`).
- **Asset Cache-Busting**:
  - Add version string query parameters (`/js/applied.js?v=1.2.0`, `/js/opportunities.js?v=1.2.0`, etc.) to script tags to eliminate browser stale-file SyntaxErrors.

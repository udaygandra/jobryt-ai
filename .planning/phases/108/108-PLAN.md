# Phase 108: Live Daily Top-10 Model Discovery & Self-Healing Waterfall

**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization
**Goal:** Replace the static hardcoded 10-model waterfall with a live daily auto-updating Top-10 model discovery engine (`models.list` + algorithmic version/tier ranking + 24h cache + 404 self-healing), and surface the live Top 10 models to users in Settings.

---

## Plan 108.1: Live Model Discovery & Algorithmic Top-10 Ranker (`scripts/engine/model-discovery.js`, `scripts/engine/gemini-models.js`)
**Wave:** 1
**Files:**
- `scripts/engine/model-discovery.js` (new)
- `scripts/engine/gemini-models.js`

**Tasks:**
1. Create `scripts/engine/model-discovery.js` implementing:
   - `fetchLiveModelsFromProvider(apiKey)`: calls `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=100` and filters to `generateContent`-capable text/multimodal models (excluding embeddings, imagen, veo, tts, aqa).
   - `rankTop10Models(rawModels, blacklistedIds)`: algorithmically parses `(major, minor)` version, tier (`flash`, `pro`, `flash-lite`, `gemma`), stability (`ga` > `preview` > `exp`), and `inputTokenLimit`, deduplicates snapshots/aliases, and selects the **Top 10** newest working models.
   - `getCachedOrRefreshTop10({ apiKey, forceRefresh })`: reads `data/config/live-models-cache.json`, refreshes automatically if `>24h` old (daily) or `forceRefresh === true`, and falls back gracefully to seed models when offline/unauthenticated.
   - `evictDeadModelAndReplace(modelId)`: removes a 404-blacklisted model from the active Top 10 and promotes the #11 ranked live candidate.
2. Update `scripts/engine/gemini-models.js` to export `getActiveWaterfall()` backed by `model-discovery.js` (keeping `GEMINI_WATERFALL` compatible).

---

## Plan 108.2: Dynamic Waterfall State Manager, Daily Scheduler & Settings API (`scripts/engine/llm-state-manager.js`, `src/routes/settings.js`, `public/js/settings.js`)
**Wave:** 1
**Files:**
- `scripts/engine/llm-state-manager.js`
- `src/routes/settings.js`
- `public/js/settings.js` (or Settings UI panel)

**Tasks:**
1. Update `scripts/engine/llm-state-manager.js` to call `getActiveWaterfall()` dynamically instead of freezing `const WATERFALL = [...GEMINI_WATERFALL]` at import time, and trigger `evictDeadModelAndReplace(modelId)` when `recordModelError()` sees HTTP 404 `NOT_FOUND`.
2. Add `GET /api/settings/models` (returns current Top 10 models + `updatedAt` + `nextRefreshAt`) and `POST /api/settings/models/refresh` (triggers immediate live refresh using an active pool key) in `src/routes/settings.js`.
3. Register a daily 24-hour background refresh check on server startup / scheduler and render the live Top-10 Model Waterfall + "Refresh Now" button in Settings.

---

## Plan 108.3: Dynamic Discovery, 404 Self-Healing & Daily Cache Verification
**Wave:** 2
**Files:**
- `tests/test-phase108-live-model-discovery.test.js` (new)

**Tasks:**
1. Write `tests/test-phase108-live-model-discovery.test.js` verifying:
   - Algorithmic ranking automatically places newly released versions (e.g., `gemini-4.0-flash`, `gemini-3.9-pro`) ahead of older ones (`gemini-2.5-flash`) without any hardcoded model list.
   - Deprecated/404 models are evicted and replaced by the next ranked live model.
   - 24-hour cache (`live-models-cache.json`) avoids redundant API calls within 24h and auto-refreshes when expired.
   - `llm-state-manager.js` dynamically picks up newly refreshed Top-10 models without restarting.
2. Run Phase 108 + Phase 87 + core regression suites and verify `0` failures.

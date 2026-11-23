# Phase 108 Research: Live Daily Top-10 Model Discovery & Self-Healing Waterfall

## 1. Problem
`scripts/engine/gemini-models.js` hardcodes 10 static model IDs (`gemini-3.8-flash`, `gemini-2.5-pro`, `gemini-2.5-flash`, etc.), and `scripts/engine/llm-state-manager.js` freezes `const WATERFALL = [...GEMINI_WATERFALL]` at startup. When Google deprecates old models (causing HTTP 404 `NOT_FOUND`) or launches newer generations, the app wastes latency hitting dead endpoints and never discovers the latest models automatically.

## 2. Solution Architecture (Zero-Hardcoding, Daily Auto-Refresh)
1. **Live Discovery via Official `models.list` API:**
   - Query `https://generativelanguage.googleapis.com/v1beta/models?key=<activeKey>` (with pagination support).
   - Filter to generative text/multimodal models (`supportedGenerationMethods.includes('generateContent')`) and exclude embeddings, image/video generators, audio-only, and AQA models.
2. **Algorithmic Version & Tier Ranking (`rankDiscoveredModels`):**
   - Parse semantic generation `(major, minor)` dynamically from model IDs (`gemini-3.8-flash` -> `3.8`, `gemma-4-31b-it` -> `4.0`).
   - Prefer stable GA over preview/experimental over dated snapshots, balance `flash`, `pro`, `flash-lite`, and `gemma` tiers into the **Top 10**, and infer safe default RPM/RPD/TPM limits from tier + `inputTokenLimit`.
3. **24-Hour Daily Cache & Self-Healing 404 Replacement:**
   - Persist Top 10 to `data/config/live-models-cache.json` (`updatedAt`, `expiresAt = +24h`, `models`).
   - Auto-refresh once every 24 hours (daily cron/scheduler hook + lazy TTL check on first LLM call) and immediately trigger background refresh if any model returns HTTP 404.
   - `llm-state-manager.js` reads `getActiveWaterfall()` dynamically so updates apply immediately without a server restart.
4. **User-Facing Top 10 Visibility in Settings:**
   - `GET /api/settings/models` & `POST /api/settings/models/refresh` + Settings UI panel showing the live Top 10 models, context windows, and last daily sync time.

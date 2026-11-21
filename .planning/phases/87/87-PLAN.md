# Phase 87: Gemini Multi-Key Pool, Highest-Model-First Round-Robin, Sanitized 10-Model Waterfall & Timely State Persistence

## 1. Executive Summary & Architectural Overview

### Purpose & Problem Statement
Currently, JobRyt AI relies on a single API key configuration and a model waterfall that included shut-down legacy models (such as 1.5 and 2.0 endpoints) or improperly formatted open-weight model strings. When that single key hits Google AI Studio free-tier rate limits (e.g., 2–15 RPM or daily project quotas), all subsequent requests stall or encounter 429 errors.

Furthermore, Google enforces Gemini API rate limits per Google Cloud Project, allowing developers to generate independent Gemini API keys across different Google/Gmail accounts and projects. By aggregating multiple keys into a **Multi-Key Pool** paired with their corresponding **Gmail ID / Account Label**, JobRyt AI multiplies available RPM and daily request quotas across the active Gemini 3.x, 2.5, and Gemma 4 families.

### Principal Architect Invariants & Design Principles
1. **Gemini Ecosystem Exclusivity**: Claude, OpenAI, and other third-party AI providers are deactivated in the Settings UI and provider routing; the entire pipeline is optimized exclusively for Google Gemini.
2. **API Key — Gmail ID Pairing**: While the Google Gemini API does not return user profile/email metadata via key-only queries, the system explicitly pairs each key with its owner's Gmail ID or account label in the Settings UI and durable storage.
3. **Highest-Model-First Round-Robin Selection**:
   - The system **always** prioritizes the highest tier model available (`gemini-3.8-flash` at Tier 1).
   - It performs round-robin rotation across all active, non-rate-limited Gemini keys on that top tier.
   - It **never** drops to a lower model tier unless all keys in the pool are currently rate-limited on the top tier.
   - When all keys are exhausted on Tier 1, it falls back to Tier 2 (`gemini-3.6-flash`) and round-robins across keys for Tier 2, cascading down the 10 models only as necessary.
   - **Immediate Auto-Revisit**: As soon as a cooldown expires on a higher tier for any key (e.g., after a 60-second rolling window), the very next request automatically jumps right back to that top model and key.
4. **Sanitized Top 10 Gemini Free-Tier Model Waterfall & Decoupled Configuration File**:
   - Purge all shut-down 1.5/2.0 endpoints (`gemini-2.0-flash`, `gemini-1.5-pro`, etc.) and paid-only tiers (`gemini-4-argon`, `gemini-3.1-pro-preview`).
   - Store the model list in a dedicated file (`scripts/engine/gemini-models.js`) so users can easily upgrade or customize model definitions, RPM, RPD, and TPM limits without touching state tracking or engine logic.
   - Implement the authentic top 10 Google AI Studio Free-Tier models with exact production RPM, RPD, TPM, and context window limits:
     1. `gemini-3.8-flash` (Current Flagship — 10 RPM, 1,500 RPD, 1M TPM, 1M context)
     2. `gemini-3.6-flash` (High-Reasoning Workhorse — 10 RPM, 1,500 RPD, 1M TPM, 1M context)
     3. `gemini-3-flash-preview` (Preview Reasoning Channel — 10 RPM, 500 RPD, 1M TPM, 1M context)
     4. `gemini-2.5-pro` (Legacy Deep Reasoning — 2 RPM, 50 RPD, 250k TPM, 1M context)
     5. `gemini-2.5-flash` (Proven 2.5 Workhorse — 10 RPM, 250 RPD, 250k TPM, 1M context)
     6. `gemma-4-31b-it` (Top Open-Weight Dense Model — 15 RPM, 1,500 RPD, 250k TPM, 256K context)
     7. `gemma-4-26b-a4b-it` (Fast MoE Open-Weight Model — 15 RPM, 1,500 RPD, 250k TPM, 256K context)
     8. `gemini-3.5-flash-lite` (Primary High-Volume Lite Model — 15 RPM, 1,500 RPD, 1M TPM, 1M context)
     9. `gemini-3.1-flash-lite` (Secondary Lite Fallback — 15 RPM, 1,500 RPD, 1M TPM, 1M context)
     10. `gemini-2.5-flash-lite` (Ultimate Safety Net — 15 RPM, 1,000 RPD, 250k TPM, 1M context)
5. **Timely State Persistence & $O(1)$ Zero-Latency Decision Engine**:
   - Maintain an in-memory cache of quota usage, timestamps, and cooldown periods.
   - Synchronize timely updates to `data/tracking/llm_state.json`.
   - Prevent trial-and-error network calls: pre-calculate whether a `(model, key)` is valid and available before dispatching HTTP requests, avoiding unnecessary 429 latency.

---

## 2. Multi-Key Round-Robin & Waterfall Architecture

```
                                  [Incoming LLM Request]
                                             │
                                             ▼
                             ┌────────────────────────────────┐
                             │  Tier 1 Model: gemini-3.8-flash│
                             └────────────────────────────────┘
                                             │
                         Any Key Available in Pool for Tier 1?
                                   ┌─────────┴─────────┐
                                  YES                  NO (All keys cooling down)
                                   │                   │
                  Round-Robin across available keys    ▼
                    (Key A ➔ Key B ➔ Key C)  ┌──────────────────────────────────┐
                                   │         │  Tier 2 Model: gemini-3.6-flash  │
                            [Execute Call]   └──────────────────────────────────┘
                                                        │
                                   ┌────────────────────┴──────────────────┐
                                  YES                                      NO
                                   │                                       │
                  Round-Robin across available keys                        ▼
                            [Execute Call]                   Cascade down Tiers 3-10
                                                     (gemini-3-flash-preview ➔ ... ➔
                                                          gemini-2.5-flash-lite)
```

---

## 3. Plan Breakdown

### Plan 87.1: Gemini Multi-Key State Manager, Decoupled Models Config & Sanitized 10-Model Waterfall Engine
- **Target Files**: `scripts/engine/gemini-models.js`, `scripts/engine/llm-state-manager.js`
- **Tasks**:
  1. Create decoupled `scripts/engine/gemini-models.js` defining `GEMINI_WATERFALL` with the verified top 10 free-tier models, their accurate RPM, RPD, TPM, and token ceilings:
     ```javascript
     export const GEMINI_WATERFALL = [
       {
         modelId: 'gemini-3.8-flash',
         rpm: 10,
         rpd: 1500,
         tpm: 1000000,
         contextWindow: 1048576,
         description: 'Current Flagship — frontier reasoning, agentic workflows & ATS critique'
       },
       {
         modelId: 'gemini-3.6-flash',
         rpm: 10,
         rpd: 1500,
         tpm: 1000000,
         contextWindow: 1048576,
         description: 'High-intelligence Flash — resume tailoring & cover letter synthesis'
       },
       {
         modelId: 'gemini-3-flash-preview',
         rpm: 10,
         rpd: 500,
         tpm: 1000000,
         contextWindow: 1048576,
         description: 'Preview 3.x Flash channel — isolated quota pool for complex tasks'
       },
       {
         modelId: 'gemini-2.5-pro',
         rpm: 2,
         rpd: 50,
         tpm: 250000,
         contextWindow: 1048576,
         description: 'Deep reasoning 2.5 Pro (available on established projects)'
       },
       {
         modelId: 'gemini-2.5-flash',
         rpm: 10,
         rpd: 250,
         tpm: 250000,
         contextWindow: 1048576,
         description: 'Proven 2.5 workhorse — general-purpose fallback'
       },
       {
         modelId: 'gemma-4-31b-it',
         rpm: 15,
         rpd: 1500,
         tpm: 250000,
         contextWindow: 262144,
         description: 'Gemma 4 31B Dense — high-ranking open-weight model with tool/JSON support'
       },
       {
         modelId: 'gemma-4-26b-a4b-it',
         rpm: 15,
         rpd: 1500,
         tpm: 250000,
         contextWindow: 262144,
         description: 'Gemma 4 26B MoE — ultra-fast 4B active parameter reasoning model'
       },
       {
         modelId: 'gemini-3.5-flash-lite',
         rpm: 15,
         rpd: 1500,
         tpm: 1000000,
         contextWindow: 1048576,
         description: 'Current generation Flash-Lite — fast keyword & skill extraction'
       },
       {
         modelId: 'gemini-3.1-flash-lite',
         rpm: 15,
         rpd: 1500,
         tpm: 1000000,
         contextWindow: 1048576,
         description: 'High-volume lightweight processing & schema formatting'
       },
       {
         modelId: 'gemini-2.5-flash-lite',
         rpm: 15,
         rpd: 1000,
         tpm: 250000,
         contextWindow: 1048576,
         description: 'Final high-capacity safety net for micro-tasks'
       }
     ];
     ```
  2. Implement multi-key state schema in `llm-state-manager.js`:
     ```javascript
     state = {
       keys: {
         [keyId]: {
           label: 'uday.primary@gmail.com',
           masked: 'AIzaSy...4x',
           models: {
             [modelId]: { calls_today: 0, minute: [], blocked_until: 0, day: 'YYYY-MM-DD', blacklisted: false }
           }
         }
       },
       round_robin_indexes: {
         [modelId]: 0
       }
     }
     ```
  3. Implement `getNextAvailableKeyAndModel(estTokens)`:
     - Iterates through the top 10 models in descending order (`gemini-3.8-flash` down to `gemini-2.5-flash-lite`), verifying `estTokens <= (model.contextWindow || model.max_tokens)`.
     - For each model, gathers all valid keys that are not cooling down, not blacklisted, under RPM limit, and under RPD limit.
     - If keys are found, selects one via round-robin pointer and returns `{ model, key, keyId, email, waitMs: 0 }`.
     - Only advances to the next model tier if zero keys are currently available for the current tier.
  4. Implement `recordCall(keyId, modelId)` and `recordError(keyId, modelId, error)`:
     - On 429, mark only that specific `(keyId, modelId)` as blocked for 60s (or parse retry-delay).
     - On daily limit, set `calls_today = model.rpd`.
     - On 404/403/invalid model (e.g., if a newer project key lacks free access to `gemini-2.5-pro`), mark model as `blacklisted: true` for that specific key so it skips directly to Tier 5 without penalty.
  5. Implement timely disk sync to `data/tracking/llm_state.json` with auto-reset at midnight Pacific Time.
  6. Maintain full backward compatibility for single-key legacy invocations and property access (`m.id || m.modelId`).

### Plan 87.2: Multi-Key LLM Provider Integration & Resilient Key-Level 429 Rotation
- **Target File**: `scripts/engine/llm-provider.js`
- **Tasks**:
  1. Update `callLLMProvider`:
     - Resolve the active key pool from `settings.json` (`api_keys.gemini_keys` or `GEMINI_API_KEY`).
     - Query `getNextAvailableKeyAndModel()` to retrieve the optimal `(model, key)`.
     - If all keys on all models are blocked, utilize the minimum `waitMs` or return clear structured telemetry.
  2. Implement intelligent key-level 429 retry:
     - If a request returns HTTP 429 with key $K_1$ on model $M$ (e.g. `gemini-3.8-flash`), record error on $(K_1, M)$.
     - Before dropping to model $M+1$ (`gemini-3.6-flash`), check if another key $K_2$ is available on model $M$.
     - If $K_2$ is available, immediately retry on model $M$ using $K_2$ without degrading model intelligence.
     - Only cascade to model $M+1$ when all keys for model $M$ have been exhausted.
  3. Deactivate Claude, OpenAI, and other third-party providers:
     - Set default provider to `gemini`.
     - Log deprecation notice if non-gemini provider is requested and safely route to Gemini pool.

### Plan 87.3: Settings Backend & Multi-Key Storage Architecture
- **Target Files**: `scripts/core/settings-helper.js`, `src/routes/settings.js`
- **Tasks**:
  1. Add settings helper functions in `scripts/core/settings-helper.js`:
     - `getGeminiKeyPool()`: returns array of registered keys `{ id, key, email, label, added_at, is_active, last_used }`.
     - `addGeminiKeyToPool({ key, email, label })`: generates unique ID, masks key, deduplicates against existing keys.
     - `removeGeminiKeyFromPool(id)`: removes key and cleans associated state.
     - `toggleGeminiKeyStatus(id, isActive)`: enables or pauses key.
  2. Implement REST endpoints in `src/routes/settings.js`:
     - `GET /api/settings/ai-keys`: returns all keys (masked), paired Gmail IDs, status, and active model telemetry.
     - `POST /api/settings/ai-keys`: validates key against Google Gemini API probe (`/v1beta/models?key=...`), saves `{ key, email, label }` to `settings.json`, and updates memory.
     - `DELETE /api/settings/ai-keys/:id`: deletes key from pool.
     - `PATCH /api/settings/ai-keys/:id/toggle`: toggles active state.
  3. Ensure backward compatibility with `POST /api/settings/llm-key`:
     - If a single key is submitted via legacy route, automatically add or update it in the multi-key pool with label `Default Account`.

### Plan 87.4: Settings Frontend UI: Gemini Key Pool & Paired Gmail ID Management
- **Target Files**: `public/index.html`, `public/js/settings.js`
- **Tasks**:
  1. Update Settings UI in `public/index.html`:
     - Disable Claude and OpenAI provider options.
     - Replace single-key input with **Gemini AI Key Pool Management**:
       - Input 1: `Gmail ID / Account Label` (e.g., `primary.jobsearch@gmail.com`).
       - Input 2: `Gemini API Key` (`AIzaSy...`).
       - "Add to Key Pool" button with live verification spinner.
     - Multi-Key Table / List rendering:
       - Column 1: Status Pill (`● Active`, `⏳ Cooldown (42s)`, `⚠️ Quota Reached`).
       - Column 2: Gmail Account / Label (`user@gmail.com`).
       - Column 3: API Key (`AIzaSy...Ab3x` with toggle reveal/copy).
       - Column 4: Health & Limits (e.g. `8/10 RPM | Model: gemini-3.8-flash`).
       - Column 5: Actions (Toggle Enable/Disable, Delete).
     - Live Waterfall Status Card:
       - Displays Current Top Model (`gemini-3.8-flash`).
       - Active Key in rotation.
       - Total pool capacity (e.g. `3 Accounts Connected • 30 RPM Flagship / 45 RPM Lite aggregate capacity`).
  2. Update `public/js/settings.js`:
     - Fetch and render `/api/settings/ai-keys`.
     - Handle adding, deleting, toggling keys with instantaneous UI feedback and toast messages.
     - Sync active status badge with pool health.

### Plan 87.5: Comprehensive Empirical Test Suite & System Verification
- **Target File**: `tests/test-phase87-gemini-multi-key-waterfall.test.js`
- **Tasks**:
  1. Test Multi-Key Round-Robin:
     - Register 3 mock keys.
     - Assert consecutive calls on Tier 1 (`gemini-3.8-flash`) cycle through Key 1 ➔ Key 2 ➔ Key 3.
  2. Test Key-Level 429 Isolation:
     - Simulate 429 on Key 1 on Tier 1 (`gemini-3.8-flash`).
     - Verify Key 1 is marked in cooldown on Tier 1, but Key 2 and Key 3 continue serving Tier 1 traffic.
  3. Test All-Keys-Exhausted Model Waterfall Fallback:
     - Simulate rate-limiting all 3 keys on Tier 1 (`gemini-3.8-flash`).
     - Verify subsequent request immediately falls back to Tier 2 (`gemini-3.6-flash`) using round-robin across keys, and test full cascade through `gemma-4-31b-it` down to `gemini-2.5-flash-lite`.
  4. Test Immediate Auto-Revisit on Cooldown Expiry:
     - Advance simulated time by 61 seconds.
     - Verify traffic immediately jumps back to Tier 1 (`gemini-3.8-flash`) without delay.
  5. Test State Persistence:
     - Save state, simulate server reboot (reload state from disk).
     - Verify active cooldowns and daily request counts are preserved.
  6. Test Non-Gemini Provider Disabling:
     - Verify legacy requests to Claude/OpenAI are redirected or cleanly handled without breaking the app.
  7. Run complete regression suite (`npm test`).

---

## 4. Verification Criteria & Deliverables
- [ ] Top 10 Gemini & Gemma 4 free-tier models (`gemini-3.8-flash` through `gemini-2.5-flash-lite`) defined in decoupled `scripts/engine/gemini-models.js` and verified with real production limits and zero shut-down 1.5/2.0 models.
- [ ] Multi-key pool reliably stores and pairs API keys with Gmail IDs (supporting separate Google Cloud projects for true quota multiplication).
- [ ] Highest model tier (`gemini-3.8-flash`) is always chosen first, round-robining across available keys.
- [ ] 429 on one key does not degrade model tier if other keys are available on that tier.
- [ ] Cooldown expiration immediately promotes subsequent requests back to higher tier models.
- [ ] Settings UI reflects the Gemini multi-key pool with active status and email pairings.
- [ ] 100% test pass rate across new and existing test suites.

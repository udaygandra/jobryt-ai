# Phase 56 Plan: Environment and AI Key Detection for Missing Setup Warning Banner

## Objective
Ensure the missing setup warning banner is strictly and cleanly hidden when all requirements are met (roles, locations, country scope, and AI key), including when keys are loaded via Docker container environment variables or server process.env.

---

## Plans

### Plan 56.1: Backend /api/env process.env Synchronization
- File: src/routes/settings.js
- Actions:
  - In GET /api/env, merge process.env for known API keys (GEMINI_API_KEY, GOOGLE_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, DEEPSEEK_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, USAJOBS_API_KEY, ADZUNA_APP_ID, ADZUNA_APP_KEY, TELEGRAM_BOT_TOKEN) into the returned envMap if missing from .env.
  - Mask sensitive values appropriately (•••••••• or first4...last4).

### Plan 56.2: Frontend Status & Settings LLM Key Detection Synchronization
- Files: public/js/status.js, public/js/settings.js
- Actions:
  - In public/js/status.js (applyStatusData):
    - When data.llm?.hasKey is true, set window._llmKeyConnected = true.
    - Cache window.currentStatus = data.
    - Call updateSettingsTabBadges() if defined so the banner instantly hides.
  - In public/js/settings.js:
    - Update hasConnectedAiKey(): return true if window._llmKeyConnected is true, or if window.currentStatus?.llm?.hasKey is true, or if any key exists in window.currentEnv, or if process/metric model is operational.
    - Update isSetupIncomplete(): evaluate roles (window.targetRolesList || currentSettings?.target_roles || []), locations (window.targetLocationsList || currentSettings?.target_locations || []), country scope (cfg-scope || currentSettings?.country_scope), and connected AI key.
    - Hide both global-setup-banner and settings-setup-banner when isSetupIncomplete is false.

### Plan 56.3: Verification Suite & Container Reload
- File: tests/test-phase56-ai-key-detection-and-banner-hide.test.js
- Actions:
  - Unit test /api/env process.env fallback.
  - Unit test hasConnectedAiKey and isSetupIncomplete with container-injected env vars.
  - Restart Docker container and verify banner is hidden in production environment.
# Phase 56 Research: Environment and AI Key Detection for Missing Setup Warning Banner

## Context
In Phase 55, the global missing setup warning banner was added to appear on all pages when scanning requirements are missing, and hide when complete.
However, in user testing, the user has roles, locations, country scope, and an active AI key configured (GEMINI_API_KEY in Docker, llm.hasKey = true in /api/status), yet the warning banner is still showing on both Settings and Find Jobs pages.

## Root Cause Analysis
1. /api/env endpoint in src/routes/settings.js reads .env file directly by parsing KEY=VALUE lines.
   - When running in Docker, Docker environment variables are injected into process.env rather than being written to the mounted .env file on disk.
   - As a result, /api/env returns GEMINI_API_KEY as empty.
2. In public/js/settings.js, hasConnectedAiKey() evaluates window.currentEnv directly, returning false.
3. On the backend, /api/status already reports llm.hasKey = true and model gemini-3.8-flash.
4. When applyStatusData runs, it receives data.llm.hasKey = true, but did not set window._llmKeyConnected or trigger updateSettingsTabBadges.
5. Fallbacks for targetRolesList and targetLocationsList should check currentSettings.target_roles and currentProfile.

## Proposed Fixes
1. In src/routes/settings.js (GET /api/env):
   - If known AI and service keys are in process.env, mask and include them in the returned env map.
2. In public/js/status.js:
   - In applyStatusData, if data.llm?.hasKey is true, set window._llmKeyConnected = true and call updateSettingsTabBadges().
3. In public/js/settings.js:
   - hasConnectedAiKey(): check window._llmKeyConnected, window.currentEnv, and window.currentStatus?.llm?.hasKey.
   - isSetupIncomplete(): check window.targetRolesList with fallback to currentSettings.target_roles, and targetLocationsList with fallback to currentSettings.target_locations.
4. Automated Test Suite in tests/test-phase56-ai-key-detection-and-banner-hide.test.js.
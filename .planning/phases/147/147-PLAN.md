---
phase: 147
plan: 1
wave: 1
depends_on: []
---

# Plan 147.1: Compact Onboarding Step 1 — Unified Multi-Key AI Connection Pool UX

## Objective
Redesign **Onboarding Wizard Step 1** (`#wizard-step-1` in `public/index.html` & `public/js/guide.js`) so it uses the popup space cleanly without verbose explanatory walls of text, giving users the exact same **Multi-Key AI Connection Pool** experience as **Settings & Preferences**:
- Compact header (`Google Gemini AI Pool` + live connected count pill + `Get Free Key ↗` link — no long paragraphs or duplicate "Skip for now" buttons).
- Clean inline form: **Gmail / Account Label** input + **API Key** input (with visibility toggle) + **`+`** button to verify & add directly to the AI Connection Pool (`POST /api/settings/ai-keys`).
- Live **Active Key Pool** table right inside the popup (showing account label, masked key, status, RPM capacity badge, and toggle/remove actions), staying 100% synchronized with Settings (`loadGeminiKeyPool()`) in both Light & Dark themes.

## Context
- `public/index.html` (lines 1710–1798 Settings AI Pool, lines 3705–3788 Wizard Step 1)
- `public/js/guide.js` (Wizard Step 1 init & `verifyWizardAiKey`)
- `public/js/settings.js` (`loadGeminiKeyPool`, `verifyAndSaveLlmKey`, `deleteGeminiKey`, `toggleGeminiKey`)

## Tasks

<task type="auto">
  <name>Redesign Wizard Step 1 Markup to Match Settings Multi-Key AI Pool Compactly</name>
  <files>
    public/index.html
  </files>
  <action>
    1. Replace the verbose `#wizard-step-1` body (`public/index.html:3707-3787`) with a compact, space-efficient Multi-Key AI Pool layout matching Settings/Preferences:
       - **Compact Header Row:** Title `🧠 Connect Google Gemini AI Pool` + live `#wizard-ai-status-badge` pill + `Get Free Key ↗` link (remove the verbose 2-line intro paragraph, redundant static "AI Engine" card, duplicate inline "Skip for now →" button since the modal footer already has "Skip for now", and bulky bottom lock notice box).
       - **Inline Add-to-Pool Form (`grid-cols-1 sm:grid-cols-12 gap-2.5`):**
         - Gmail / Account Label input (`#wizard-llm-email-input`, `sm:col-span-5`, placeholder `you@gmail.com or Account 1`)
         - Gemini API Key input (`#wizard-llm-key-input`, `sm:col-span-5`, password input + eye visibility toggle button)
         - **`+` Add to Pool button** (`#wizard-btn-verify-key`, `sm:col-span-2`, prominent `+` icon + `Add` label, `title="Add to AI Connection Pool"`, calling `verifyWizardAiKey()`)
         - Compact `#wizard-ai-feedback` container (hidden until feedback arrives)
       - **Live Active Key Pool Panel** right below the form (using the saved vertical space nicely):
         - Header row: `Active AI Pool (<span id="wizard-pool-count">0</span>)` + `<span id="wizard-pool-capacity-badge">0 RPM</span>`
         - Compact scrollable table (`max-h-44 overflow-y-auto`) with `<tbody id="wizard-gemini-keys-tbody">` showing Account, Masked Key, Status, and Toggle/Remove buttons, using the exact theme-aware classes (`gemini-key-form-card`, `gemini-key-pool-table-container`) so Light Mode and Dark Mode both look crisp and legible.
       - Preserve `#wizard-llm-provider` hidden input (`value="gemini"`) so no existing selector breaks.
  </action>
  <verify>
    Inspect `#wizard-step-1` in `public/index.html` and verify all IDs (`wizard-llm-email-input`, `wizard-llm-key-input`, `wizard-btn-verify-key`, `wizard-pool-count`, `wizard-pool-capacity-badge`, `wizard-gemini-keys-tbody`) exist, no duplicate IDs collide with Settings, and Light/Dark theme classes match `gemini-key-pool-table-container`.
  </verify>
  <done>
    Onboarding Step 1 uses the popup space cleanly with Gmail + API Key + `+` button and live Active AI Pool list, with zero clutter.
  </done>
</task>

<task type="auto">
  <name>Wire Wizard Step 1 Pool CRUD, Live Sync with Settings & Zero-Regression Verification</name>
  <files>
    public/js/guide.js
    public/js/settings.js
  </files>
  <action>
    1. In `public/js/guide.js`:
       - Add `loadWizardGeminiKeyPool()` fetching `GET /api/settings/ai-keys` and rendering the compact rows into `#wizard-gemini-keys-tbody` (escaping all dynamic fields via `escapeHtml()`), updating `#wizard-pool-count`, `#wizard-pool-capacity-badge`, and `#wizard-ai-status-badge` (`● N Account(s) Connected` or `● Not Connected`).
       - Call `loadWizardGeminiKeyPool()` whenever the Onboarding Wizard opens or navigates to Step 1 (`goToWizardStep(1)`).
       - Update `verifyWizardAiKey()` to read `#wizard-llm-email-input` and `#wizard-llm-key-input`, call `POST /api/settings/ai-keys` with `{ label, apiKey }` (the exact same endpoint Settings uses!), clear both inputs on success, refresh BOTH `loadWizardGeminiKeyPool()` AND `window.loadGeminiKeyPool?.()`, and update `updateSettingsTabBadges?.()`.
       - Wire compact per-row Toggle (`toggleGeminiKey`) and Remove (`deleteGeminiKey`) actions in `#wizard-gemini-keys-tbody` so both the Wizard pool and Settings pool stay 100% in sync.
    2. In `public/js/settings.js`:
       - When `loadGeminiKeyPool()` runs (after add/toggle/delete in Settings or Wizard), also invoke `window.loadWizardGeminiKeyPool?.()` if the wizard is open so both views never drift.
    3. Verify zero regressions:
       - Run `npm test` (`18/18` QA suites) to confirm zero regressions.
       - Rebuild Docker (`docker compose up -d --build web`) and verify live `http://127.0.0.1:3000/api/health` is `200` and `(healthy)`.
  </action>
  <verify>
    1. `npm test` exits `0` (`18/18` QA suites pass).
    2. Static XSS check confirms `0` unescaped dynamic `.innerHTML` sites in `public/js/guide.js` and `public/js/settings.js`.
    3. Rebuilt `jobryt-ai-web-1` is `(healthy)` and serves the updated Onboarding Step 1 HTML + JS.
  </verify>
  <done>
    Users can add multiple Gmail + API Key accounts via the `+` button directly inside the Onboarding Step 1 popup, see/manage the live AI Connection Pool immediately, and stay 100% synced with Settings & Preferences.
  </done>
</task>

## Success Criteria
- [ ] Onboarding Step 1 removes verbose copy/duplicate Skip button and cleanly displays Gmail + API Key + `+` button + live Active AI Pool list.
- [ ] Adding, toggling, or removing a key in Onboarding Step 1 uses `/api/settings/ai-keys` and stays 100% synced with Settings & Preferences.
- [ ] `npm test` (`18/18` QA suites) passes with `0` regressions and Docker container is rebuilt & `healthy`.

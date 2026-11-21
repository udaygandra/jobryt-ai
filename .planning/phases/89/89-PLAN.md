# Phase 89: AI Connection Settings UI Streamlining, Obsolete Multi-Provider Purge & Clean Model Telemetry

## 1. Executive Summary & Design Rationale

### Problem Statement & User Directive
Following the deployment of Phase 87 (Gemini Multi-Key Pool & Sanitized 10-Model Waterfall), the Settings -> AI Connection interface contains redundant visual noise and residual multi-provider references:
1. **Unnecessary Negative Messaging**: The form contains `"Claude & OpenAI disabled • Exclusively powered by Gemini"`, which adds unnecessary cognitive noise.
2. **Verbose Priority/Waterfall Explanations**: A bottom pill card displays `⚡ Priority Tier: gemini-3.8-flash • Round-robins across all non-rate-limited keys` and `Immediate auto-revisit to Tier 1 the second cooldowns expire`. This exposes low-level engine details that distract the user.
3. **Multi-Provider Residue**: Legacy copy throughout `public/index.html` and the Setup Wizard (`public/js/guide.js`) still references Claude and OpenAI (`"Gemini, Claude & OpenAI API keys"`).

### Design Invariants & Simplified Architecture
1. **Simple, Clean, Distraction-Free UI**: The AI Connection tab must only present what matters:
   - What service is connected (Google Gemini Multi-Key Pool)
   - A clean input to add an account (Gmail ID + API Key)
   - The active accounts table with status (Active / Cooldown / Paused) and actions (Pause / Delete)
2. **Direct Active Model Display from LLM State**: Rather than lecturing the user about priority tiers and fallback waterfalls, the interface displays the model currently in use from `llm-state-manager` (e.g., `Active Model: gemini-3.8-flash` in a sleek, compact badge).
3. **Complete Purge of Dead Multi-Provider References**: Remove all references to Claude and OpenAI across navigation cards, subtitles, and the Setup Wizard.

---

## 2. Plan Breakdown

### Plan 89.1: AI Connection Card Decluttering & Clean Active Model Badge
- **Target Files**: `public/index.html`, `public/js/settings.js`
- **Tasks**:
  1. In `public/index.html` (AI Connection section `#settings-sec-ai`):
     - Simplify section description from `"Connect Google Gemini, Anthropic Claude, or OpenAI..."` to `"Connect one or more Google Gemini API keys from different Gmail accounts to multiply request capacity and prevent rate limits."`
     - Remove the label `"Claude & OpenAI disabled • Exclusively powered by Gemini"` from the Add Key form header.
     - Remove the verbose bottom pill card (`#gemini-top-model-label` card with `⚡ Priority Tier` and `Immediate auto-revisit`).
     - Introduce a clean, compact active model indicator right in the pool header next to the connection status badge:
       ```html
       <span id="llm-active-status-badge" class="px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/25">
         ● 1 Account Connected
       </span>
       <span id="llm-current-model-badge" class="px-2 py-0.5 rounded-full text-[10px] font-mono font-medium text-[#9AA0A6] bg-[#14161A] border border-[#2B3036]">
         Active: gemini-3.8-flash
       </span>
       ```
  2. In `public/js/settings.js` (`loadGeminiKeyPool`):
     - Update DOM rendering to populate `llm-current-model-badge` with the real active model from `data.active_model_info.active_model || data.active_model_info.top_model || 'gemini-3.8-flash'`.
     - Remove references to deprecated `#gemini-top-model-label`.

### Plan 89.2: Obsolete Multi-Provider Residue Purge in Navigation & Setup Wizard
- **Target Files**: `public/index.html`, `public/js/guide.js`
- **Tasks**:
  1. In `public/index.html`:
     - Update navigation cards (lines ~384 and ~778) from `"Gemini, Claude & OpenAI API keys"` to `"Google Gemini API keys"`.
     - In the Setup Wizard AI Step (`#setup-wizard-modal`, lines ~3754-3765):
       - Remove provider dropdown `<select id="wizard-ai-provider">` containing OpenAI and Claude options.
       - Streamline copy to focus solely on connecting a free Google Gemini key with direct link to Google AI Studio.
  2. In `public/js/guide.js`:
     - Clean up provider switching logic in `onAiProviderChange` to ensure Setup Wizard seamlessly saves the key into `api_keys.gemini` and the multi-key pool without dead provider branches.

### Plan 89.3: Comprehensive Verification & Regression Pass
- **Target Files**: `tests/test-all-features-e2e.js`, `tests/test-phase87-gemini-multi-key-waterfall.test.js`
- **Tasks**:
  1. Verify DOM assertions in `test-all-features-e2e.js` pass with the simplified HTML structure.
  2. Run the full test suite (`npm test`) across all 9 suites to confirm 100% pass rate.
  3. Validate visual appearance against the user's aesthetic standards (clean typography, zero clutter, high contrast).

---

## 3. Definition of Done
1. The text `"Claude & OpenAI disabled • Exclusively powered by Gemini"` is completely removed.
2. The noisy bottom card (`⚡ Priority Tier: gemini-3.8-flash...`) is removed.
3. The active model in use is displayed cleanly and subtly via `llm-current-model-badge` driven by `llm-state-manager`.
4. All residual mentions of Claude and OpenAI in `public/index.html` navigation cards and the Setup Wizard are eliminated.
5. `npm test` runs with 100% pass rate across all suites.

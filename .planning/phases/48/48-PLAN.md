# Phase 48 Plan: Setup Wizard AI-First Flow Reordering & Dynamic Resume Role Extraction

## Objective
Reorder the Setup Wizard into an AI-First onboarding sequence so that when users upload their resume, their connected AI engine (Google Gemini, OpenAI, or Anthropic Claude) directly parses the document with real multimodal intelligence. Remove synthetic canned role archetypes from `market-role-discovery.js` so that target roles reflect the candidate's authentic resume experience without generic filler.

---

## Detailed Plans

### Plan 48.1: Setup Wizard HTML Reordering (AI-First 5-Step Architecture)
- **Target File:** `public/index.html`
- **Actions:**
  - In `#welcome-wizard-modal`, reorder the 5 step panels inside the scrollable body:
    - **`#wizard-step-1`:** AI Engine Connection (Google Gemini, OpenAI, Anthropic Claude; API key input; toggle visibility; "Test & Connect Key" button; "Skip for now" / Next to proceed without key).
    - **`#wizard-step-2`:** Provide Your Resume Baseline (Upload Resume button `#wizard-btn-upload`, status text `#wizard-resume-status`, skip note).
    - **`#wizard-step-3`:** Target Roles & Locations (`#wizard-roles-container`, `#wizard-role-input`, country select `#wizard-country-select`, `#wizard-locations-container`, suggestions).
    - **`#wizard-step-4`:** Automated Scan Schedule (Presets: `#wizard-preset-DAILY`, `#wizard-preset-TWICE`, `#wizard-preset-3X`, `#wizard-preset-5X`, `#wizard-preset-4H`).
    - **`#wizard-step-5`:** Review & Start Finding Jobs (`#wizard-summary-roles`, `#wizard-summary-locations`, `#wizard-summary-ai`, `#wizard-summary-schedule`, launch button `#wizard-btn-finish`).
  - Maintain viewport height containment: `max-w-2xl w-full mx-auto bg-[#1C1F24] border border-[#2B3036] rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden`.
  - Maintain pinned header and sticky bottom actions footer.

### Plan 48.2: Setup Wizard Client Logic & State Synchronization
- **Target File:** `public/js/guide.js`
- **Actions:**
  - Update `goToWizardStep(stepNum)` step title mappings:
    - Step 1: `Connect Your AI Scoring Engine`
    - Step 2: `Provide Your Resume Baseline`
    - Step 3: `Target Roles & Locations`
    - Step 4: `Automated Scan Schedule`
    - Step 5: `Review & Start Finding Jobs`
  - Update `openWelcomeWizard()` to initialize Step 1:
    - Check if AI key is already connected; if so, highlight badge `● Connected` and preselect provider.
    - If user connects a key in Step 1, it saves to backend `.env` via `/api/settings/llm-key`.
  - In Step 2 (Resume Upload):
    - When `triggerResumeUploadFromWizard()` is called, the file is uploaded to `/api/profile/upload-resume`.
    - Because the AI key was connected in Step 1, `/api/profile/upload-resume` now executes the real LLM parser (`parseResume`) with Gemini / OpenAI / Claude!
    - When `resume-parse-complete` fires, automatically populate `wizardRolesList` and `wizardLocationsList` so they are immediately visible when advancing to Step 3.
  - Update `updateWizardSummary()` to display correct summaries for Step 5.

### Plan 48.3: Authentic Resume Role Extraction & Purge of Canned Archetypes
- **Target File:** `scripts/engine/market-role-discovery.js`
- **Actions:**
  - In `discoverMarketRoles(existingTitles, profile)`:
    - Collect authentic titles from candidate's explicit target titles and actual work experience history (`profile.experience[].role`).
    - Clean and deduplicate titles (removing seniority inflation like Director/VP and duplicate level suffixes like II/III).
    - If the candidate has authentic titles from their resume, return those authentic titles directly.
    - Remove the hardcoded archetype fallback block that was dumping 10 generic roles (e.g. *Software Engineer, Full Stack Developer, Frontend Developer, React Developer, Backend Developer, Node.js Developer, Software Developer, Full Stack Engineer...*).
    - Ensure both **My Resume & Profile** and **Setup Wizard** yield identical, authentic, non-fabricated roles.

### Plan 48.4: Verification & Automated Test Suite
- **Target File:** `tests/test-phase48-wizard-ai-first-role-extraction.test.js`
- **Actions:**
  - Write unit tests validating:
    1. Step 1 is AI Engine Connection with provider selector and test button.
    2. Step 2 is Resume Baseline Upload.
    3. Step 3 is Target Roles & Locations.
    4. Step 4 is Scan Schedule with unified presets.
    5. Step 5 is Review & Launch.
    6. `market-role-discovery.js` extracts authentic resume roles without injecting synthetic archetype lists.
    7. All existing wizard upload guardrail tests pass without regressions.

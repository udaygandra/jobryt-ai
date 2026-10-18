# Phase 48 Research: Setup Wizard AI-First Flow Reordering & Dynamic Resume Role Extraction

## 1. Context & Motivation
During Phase 47 testing, uploading a resume in the Setup Wizard generated target roles in ~100ms with a message:
`✓ Resume parsed! Discovered 10 market roles.`
The user correctly noted:
> *"When I upload my resume the roles are generated so quickly can I know the reason why, there is no AI involved here, if there is a hardcoded logic where to return for this specific job return these target roles then please remove it use the same logic from the My Resume & Profile"*

### Root Cause Analysis:
1. **Setup Wizard Step Sequence Problem:**
   - In Phase 47, the Wizard flow was:
     - Step 1: Upload Resume
     - Step 2: Target Roles & Locations
     - Step 3: AI Engine Connection
     - Step 4: Schedule
     - Step 5: Review & Start Finding Jobs
   - Because Step 1 (Upload Resume) occurred *before* Step 3 (AI Connection), a first-time user never had an active API key when uploading their resume.
   - When the backend `/api/profile/upload-resume` attempted to call `parseResume`, it threw:
     `GEMINI_API_KEY or LLM_API_KEY is not configured in .env or settings.json`.
   - The route caught the error and immediately fell back to the local text parser (`extractResumeLocallyFromText` + `market-role-discovery.js`).
   - The local parser runs synchronously in-memory using regex and string matching in ~100ms without making any AI calls.

2. **Synthetic Archetype Dumping in `market-role-discovery.js`:**
   - In `scripts/engine/market-role-discovery.js` (lines 73–280), if fewer than 4 titles were found, a fallback switch dumped up to 10 canned titles into `profile.target_titles` (e.g. *Software Engineer, Full Stack Developer, Frontend Developer, React Developer, Backend Developer, Node.js Developer, Software Developer, Full Stack Engineer...*).
   - This caused the user to receive generic, hardcoded roles rather than the actual roles listed on their resume.

3. **Perceived Discrepancy with "My Resume & Profile":**
   - Both the Setup Wizard and the "My Resume & Profile" page call the exact same endpoint: `POST /api/profile/upload-resume`.
   - However, "My Resume & Profile" engaged a full-screen simulated loader (`resume-upload-blocking-overlay`) with timed text rotation over 6–8 seconds (`if (!isWizardOpen) showResumeUploadLoader()`), whereas the wizard bypassed that overlay. This visual difference made it feel as though the wizard was taking a fake shortcut.

---

## 2. Proposed Architecture for Phase 48

### A. Reordered 5-Step AI-First Setup Wizard
Reorder the wizard steps so AI is configured **first**, enabling real AI to parse the resume:

1. **Step 1: Connect Your AI Engine** (`wizard-step-1`)
   - Google Gemini (Recommended · Free tier available), OpenAI (GPT-4o), Anthropic Claude (Claude 3.5 Sonnet).
   - API Key input with visibility toggle, helper link, and live "Test & Connect Key" validation button.
   - 1-click **"Skip for now" / Next** button to proceed if the user wants to use local parsing.
   - Status badge indicating connection status (`● Connected` / `● Not Connected`).

2. **Step 2: Provide Your Resume Baseline** (`wizard-step-2`)
   - Because the AI key is connected in Step 1, uploading the resume calls `parseResume` with the active LLM key!
   - Real AI reads the document, extracts work experience, skills, and projects, and genuinely identifies target titles.
   - If Step 1 was skipped, the resilient local parser handles the document cleanly.
   - Clear parsing spinner and progress state.

3. **Step 3: Target Roles & Locations** (`wizard-step-3`)
   - Displays genuine AI-extracted roles (or verbatim experience roles).
   - Country scope selector and city autocomplete suggestions.
   - Users can add, remove, or customize their target roles.

4. **Step 4: Scan Schedule** (`wizard-step-4`)
   - Standard unified presets: `DAILY` (8:30 AM), `TWICE` (8:30 AM & 5:30 PM), `3X` (Workday Pulse), `5X` (Peak Coverage), `4H` (Every 4 Hours).

5. **Step 5: Review & Start Finding Jobs** (`wizard-step-5`)
   - Summary card displaying Target Roles, Target Locations, AI Engine status, and Scan Schedule.
   - Primary action: `🚀 Start Finding Jobs`.

---

### B. Eliminate Hardcoded Role Archetypes in `market-role-discovery.js`
1. Prioritize authentic resume titles:
   - Primary source: Explicit titles extracted from candidate headline/summary.
   - Secondary source: Verbatim roles from the candidate's actual work history (`profile.experience[].role`).
2. Deduplicate and clean titles (removing seniority inflation, numbers, punctuation).
3. If the candidate has authentic titles from their resume, return **only those authentic titles**.
4. Remove the synthetic 10-archetype dumping that injected canned roles like "React Developer", "Node.js Developer", "Software Developer" when they were not on the resume.

---

## 3. Verification & Guardrails
- Ensure all wizard buttons (`#wizard-btn-prev`, `#wizard-btn-next`, `#wizard-btn-finish`, `#wizard-btn-upload`, `#wizard-btn-verify-key`) maintain their IDs.
- Ensure step navigation functions seamlessly from Step 1 through Step 5.
- Ensure `tests/test-wizard-upload-guardrail.test.js` continues to pass without regression.
- Create `tests/test-phase48-wizard-ai-first-role-extraction.test.js` validating the reordered flow and authentic role discovery.

# Phase 68 Plan: Interactive Fit Summary, Prominent Gap Analysis & Modal Layout Overhaul

## Objective
Overhaul the single-step tailored application package modal (`applied-confirm-modal`) to completely eliminate height truncation/clipping, surface a comprehensive **Fit Summary** (Match Score, ATS Keyword Fit, Key Matching Strengths, Verified Core Competencies), and provide a prominent, crystal-clear **Gap Analysis** with interactive adjacent skill confirmations and metric prompts.

---

## Waves & Execution Steps

### Wave 1: Modal Container Overhaul & Scroll Architecture
- **Plan 68.1**:
  - In `public/index.html`:
    - Widen `applied-confirm-modal` to `max-w-3xl` (responsive from `w-full` on mobile).
    - Introduce an internal scrollable body container: `<div class="flex-1 overflow-y-auto min-h-0 space-y-4 pr-1.5 custom-scrollbar">`.
    - Anchor the Modal Header and Footer buttons with `shrink-0` so action buttons remain persistently accessible without clipping content.
    - Remove fixed or squishing constraints (`max-h-[35vh]` without parent scroll) that caused the text clipping shown in the user's screenshot.

### Wave 2: First-Class Fit Summary & Prominent Gap Analysis UI
- **Plan 68.2**:
  - In `public/index.html`:
    - Add a sleek Segmented Tab Controller:
      - `[Tab: Fit & Gap Analysis]` (Active by default)
      - `[Tab: Tailored Cover Letter]`
    - In the **Fit & Gap Analysis Panel**:
      - **Score & Alignment Banner**: Prominently display Match Score (e.g. `88% Match`), ATS Keyword Alignment (e.g. `92% Fit`), and Guarded Target Role.
      - **Why You Fit / Key Matching Strengths Card**: Dedicated card displaying `key_matching_strengths` bullet points explaining why the candidate matches this specific posting.
      - **Verified Core Competencies**: Highlighting top verified skills matched against the JD (`core_competencies`).
      - **Gap Analysis & Verification Card**:
        - Unmatched Requirements: High-contrast amber box itemizing unmet requirements, or prominent emerald banner when 100% covered.
        - Adjacent Skills to Confirm: Clean chips with interactive `[+ Confirm & Add]` buttons.
        - Quantified Metric Questions: Input fields for candidate to provide real metrics.
    - In the **Tailored Cover Letter Panel**:
      - Full-height scrollable preview with word count indicator and 1-click "Copy Cover Letter" button.

### Wave 3: Client-Side Telemetry & Tab Controller Logic
- **Plan 68.3**:
  - In `public/js/opportunities.js`:
    - Update `showApplicationPrompt(appliedJob, opts)`:
      - Hydrate Match Score, ATS Fit %, Key Matching Strengths (`key_matching_strengths`), Core Competencies (`core_competencies`), and Guarded Title.
      - Render Unmatched Requirements with clear status icons and zero vertical clipping.
      - Implement Tab Switching logic between `Fit & Gap Analysis` and `Tailored Cover Letter`.
      - Wire up interactive skill confirmation: clicking `[+ Confirm & Add]` updates candidate's confirmed additions and optionally triggers live re-tailoring.

### Wave 4: Automated Testing & Browser Verification
- **Plan 68.4**:
  - Create `tests/test-phase68-fit-summary-gap-analysis.test.js`:
    - Verify modal DOM hierarchy contains scrollable body, segmented tabs, and all telemetry nodes.
    - Test `showApplicationPrompt` populating `key_matching_strengths`, `core_competencies`, `ats_keyword_fit`, and gap items.
    - Verify zero clipping, proper tab toggling, and non-empty fit summary rendering.
  - Run regression suite (`npm test` and Phase 60–67 tests).
  - Restart Docker container and verify live in browser.

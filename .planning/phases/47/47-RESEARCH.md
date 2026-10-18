# Phase 47 Research: Settings UX Polish, Top Nav Sub-Menus, Responsive Mobile Layouts & Setup Wizard AI Key

## Executive Summary
This research addresses 6 high-impact UX, responsive layout, and pipeline onboarding gaps identified in testing:
1. **Pill Active State Bug & Rebranding:**
   - `#tab-btn-targeting` currently has inline Tailwind border/ring utility classes (`border-[#D9A441]/40 ring-1 ring-[#D9A441]/20`) statically in its HTML `class` attribute. When other tabs become active, toggling `.active` leaves the inline classes intact, so "What & Where" permanently displays an amber border ring.
   - User requirement: Cleanly separate base classes from `.active` state, and rename `What & Where` to the professional industry-standard `Job & Location`.
2. **Top Navigation Settings Dropdown Integration:**
   - The top navbar Settings dropdown (`#dropdown-menu-settings`) currently only contains 2 generic links.
   - User requirement: Expose all 5 sub-menu destinations directly in the dropdown (`🎯 Job & Location`, `🌐 Job Boards`, `⏰ Schedule`, `🧠 AI Connection`, `⚙️ Reset & Clean Slate`) with 1-click navigation to `#view-config` + instant subtab activation.
3. **Mobile & Tablet Viewport Layout Optimization:**
   - On narrow mobile devices (<640px) and tablets (640px-1023px), settings cards, pill navigation, and schedule builders require fluid touch-first layouts without clipping, overflow, or compressed inputs.
4. **Setup Wizard Dialog Viewport Overflow:**
   - `#welcome-wizard-modal` content exceeds viewport height on standard screens when roles and locations are populated. Because the modal lacks flex-column height containment with an internal scrollable body, the bottom action buttons (`Skip for now`, `Previous`, `Next`, `Finish`) overflow below the fold and become invisible.
   - User requirement: Fix dialog with `max-h-[90vh] flex flex-col`, fixed header, scrollable body (`overflow-y-auto flex-1`), and sticky bottom action bar.
5. **AI Key Integration in Setup Wizard:**
   - The pipeline cannot run without an LLM key (Gemini, Claude, or OpenAI). First-time users currently complete the wizard only to find that scanning fails because no AI key is connected.
   - User requirement: Add an AI Key connection step directly into the Setup Wizard (with provider picker, key input, live validation probe, and skip option).
6. **Scheduler Preset & Setting Synchronization:**
   - The Setup Wizard previously used legacy preset IDs (`daily9am`, `twice_daily`, `every_4h`, `manual`) that did not match the core settings presets (`DAILY`, `TWICE`, `3X`, `5X`, `4H`).
   - User requirement: Unify scheduler options between Setup Wizard and Settings to guarantee 100% parity across cron, custom times, and UI indicators.

---

## Technical Analysis & Code Touchpoints

### 1. `public/index.html`
- **Sub-Tabs Rail:**
  - Strip `bg-[#242830] text-[#E8E6E1] border border-[#D9A441]/40 ring-1 ring-[#D9A441]/20 shadow-xs` from `#tab-btn-targeting`.
  - Update label from `What & Where` to `Job & Location`.
  - Let all active styles be controlled dynamically via `.settings-subtab.active` in CSS.
- **Top Nav Settings Dropdown:**
  - Replace the 2 generic links in `#dropdown-menu-settings` with all 5 discrete sub-menus:
    - `Job & Location` (`selectNavTab('config'); switchSettingsSection('targeting');`)
    - `Job Boards` (`selectNavTab('config'); switchSettingsSection('boards');`)
    - `Schedule` (`selectNavTab('config'); switchSettingsSection('automation');`)
    - `AI Connection` (`selectNavTab('config'); switchSettingsSection('ai');`)
    - `Reset & Clean Slate` (`selectNavTab('config'); switchSettingsSection('hygiene');`)
  - Mirror this in the mobile drawer (`#mobile-drawer-panel`) under Settings.
- **Setup Wizard Modal:**
  - Convert dialog container to `max-h-[90vh] flex flex-col overflow-hidden`.
  - Move step indicator & header to fixed top area (`shrink-0`).
  - Wrap step content in `overflow-y-auto flex-1 p-5 sm:p-6 space-y-4`.
  - Move footer action buttons to fixed bottom area (`shrink-0 border-t border-[#2B3036] bg-[#17191E] p-4 sm:p-5 flex items-center justify-between`).
  - Introduce Step 3: AI Engine Connection (Gemini / OpenAI / Claude API key input + verify button).
  - Update Step 4: Schedule to use presets `DAILY`, `TWICE`, `3X`, `5X`, `4H`.
  - Update Step 5: Summary & Launch.

### 2. `public/css/theme.css`
- Ensure `.settings-subtab` and `.settings-subtab.active` cleanly apply background, border, text color, and focus rings in both dark and light modes.
- Ensure light mode `.settings-subtab:not(.active)` has `border: 1px solid transparent !important` and no lingering outline.
- Add responsive touch styling for `#settings-subtabs-nav` on mobile/tablet (scroll fade indicator, minimum 42px touch height, smooth scrolling).
- Ensure wizard modal max height and sticky footer display seamlessly across mobile viewports.

### 3. `public/js/settings.js`
- Update `SETTINGS_SECTION_SLUGS`:
  - `targeting: 'job-location'` (with fallback for `what-where`).
- In `switchSettingsSection`:
  - Ensure all tab buttons cleanly reset classes and attributes when switching.
- Export navigation helper `navigateToSettingsSubmenu(sectionId)` for top navbar dropdown items.

### 4. `public/js/guide.js`
- Expand wizard steps from 4 to 5:
  - Step 1: Upload Resume
  - Step 2: Target Roles & Locations
  - Step 3: AI Engine Connection (Gemini, Claude, OpenAI) with verify action
  - Step 4: Automated Schedule (using presets `DAILY`, `TWICE`, `3X`, `5X`, `4H`)
  - Step 5: Summary & Ready
- Update progress calculation (20%, 40%, 60%, 80%, 100%).
- Ensure `selectWizardSchedulePreset` and `finishWelcomeWizard` map cleanly to `currentCustomTimes` and `selectSchedulerPreset`.

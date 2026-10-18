# Phase 47 Plan: Settings UX Polish, Top Nav Sub-Menus, Responsive Layouts & Setup Wizard AI Key

## Objective
Elevate navigation, mobile responsiveness, and onboarding completion across the application:
1. **Pill Active State Bug & Rebranding:** Eliminate the persistent amber outline on the first tab by stripping hardcoded Tailwind border/ring utility classes from `#tab-btn-targeting`. Rename the tab from `What & Where` to the professional standard `Job & Location`.
2. **Top Nav Settings Dropdown:** Expose all 5 settings sub-menus in the main desktop navbar dropdown (`#dropdown-menu-settings`) and mobile drawer, enabling direct 1-click routing to any sub-section (`Job & Location`, `Job Boards`, `Schedule`, `AI Connection`, `Reset & Clean Slate`).
3. **Mobile & Tablet Responsive Layout Polish:** Enhance `#view-config` layout for mobile (<640px) and tablet (640px-1023px) viewports with fluid horizontal pill scrolling, proper touch targets (min 42px), clean card padding, and zero horizontal clipping.
4. **Setup Wizard Dialog Viewport Fix:** Convert `#welcome-wizard-modal` to a fixed-height container (`max-h-[90vh] flex flex-col`) with a scrollable step body (`overflow-y-auto flex-1`) and sticky bottom actions footer, guaranteeing footer buttons are 100% visible regardless of content height.
5. **AI Key Connection in Setup Wizard:** Add a dedicated step to the Setup Wizard allowing users to connect and verify their AI provider API key (Gemini, Claude, OpenAI) so the pipeline works immediately upon completing onboarding.
6. **Scheduler Parity Across Wizard & Settings:** Synchronize the Setup Wizard schedule options with Settings presets (`DAILY`, `TWICE`, `3X`, `5X`, `4H`), guaranteeing 100% parity across cron, custom times, and UI indicators.

---

## Detailed Plans

### Plan 47.1: Pill Active State Fix, Rebranding & CSS Isolation
- **Target Files:** `public/index.html`, `public/css/theme.css`, `public/js/settings.js`
- **Actions:**
  - In `public/index.html`, remove hardcoded inline active classes (`bg-[#242830] text-[#E8E6E1] border border-[#D9A441]/40 ring-1 ring-[#D9A441]/20 shadow-xs`) from `#tab-btn-targeting`.
  - Ensure all 5 buttons share identical base classes: `settings-subtab px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer border border-transparent text-[#9AA0A6] hover:text-[#E8E6E1] hover:bg-[#1C1F24] shrink-0`.
  - Rename label from `What & Where` to `Job & Location`.
  - Update `public/css/theme.css`: verify that `.settings-subtab.active` applies the border and background, and when `.active` is removed, the button returns to `border: 1px solid transparent` with zero lingering outline in both dark and light modes.
  - In `public/js/settings.js`, update slug mapping to support `job-location` (with backwards compatibility for `what-where`).

### Plan 47.2: Top Navbar Settings Dropdown & Mobile Drawer Sub-Menu Expansion
- **Target Files:** `public/index.html`, `public/js/settings.js`
- **Actions:**
  - In `public/index.html`, update `#dropdown-menu-settings` to list all 5 sub-menus:
    1. `🎯 Job & Location` (Target roles, country & city locations)
    2. `🌐 Job Boards` (Active sources & job board filters)
    3. `⏰ Schedule` (Daily scan times & automated frequency)
    4. `🧠 AI Connection` (LLM API key & connection status)
    5. `⚙️ Reset & Clean Slate` (Clear queue, new resume, or factory wipe)
  - Create global helper `navigateToSettingsSubmenu(sectionId)` in `public/js/settings.js`:
    - Switches active main tab to `config` (`selectNavTab('config')`).
    - Activates the target section (`switchSettingsSection(sectionId)`).
    - Closes open dropdowns or mobile drawer.
  - Update mobile drawer (`#mobile-drawer-panel`) to list all 5 settings sub-menus.

### Plan 47.3: Setup Wizard Viewport Height Containment & Sticky Footer
- **Target Files:** `public/index.html`, `public/css/theme.css`
- **Actions:**
  - Refactor `#welcome-wizard-modal`:
    - Outer modal overlay remains fixed backdrop (`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm`).
    - Modal card dialog: `max-w-2xl w-full mx-auto bg-[#1C1F24] border border-[#2B3036] rounded-2xl shadow-2xl flex flex-col max-h-[90vh] overflow-hidden`.
    - Modal header: `p-5 sm:p-6 pb-4 border-b border-[#2B3036] shrink-0`.
    - Step body container: `p-5 sm:p-6 overflow-y-auto flex-1 space-y-4`.
    - Modal footer: `p-4 sm:p-5 border-t border-[#2B3036] bg-[#17191E] shrink-0 flex items-center justify-between sticky bottom-0 z-10`.
  - Validate in browser across 768px, 900px, and 1080px viewport heights: footer buttons (`Skip for now`, `Previous`, `Next`, `Start Finding Jobs`) are ALWAYS pinned and 100% visible.

### Plan 47.4: Setup Wizard AI Key Step & Scheduler Parity
- **Target Files:** `public/index.html`, `public/js/guide.js`
- **Actions:**
  - Expand Wizard from 4 steps to 5 steps:
    - Step 1: Upload Resume Baseline (optional, can skip directly to Step 2)
    - Step 2: Target Roles & Locations (with multi-country and city suggestions)
    - Step 3: AI Engine Connection (Select provider: Gemini, OpenAI, Claude; input API key; live verify & connect button; helper text explaining why AI key is needed for scoring; option to continue if key already configured or skip)
    - Step 4: Automated Schedule (unified presets: `DAILY` 1x 8:30 AM, `TWICE` 2x 8:30 AM & 5:30 PM, `3X` 3x Workday, `5X` 5x Peak, `4H` Every 4 Hours)
    - Step 5: Summary & Launch (`🚀 Start Finding Jobs`)
  - Update step progress indicators: 20%, 40%, 60%, 80%, 100%.
  - In `public/js/guide.js`:
    - Add AI key handling in wizard (read existing connected key, handle validation probe).
    - Update `selectWizardSchedulePreset` and `finishWelcomeWizard` to use standard presets (`DAILY`, `TWICE`, `3X`, `5X`, `4H`).
    - Synchronize with `currentCustomTimes` and `selectSchedulerPreset`.

### Plan 47.5: Mobile & Tablet Settings Page UX Polish & Verification
- **Target Files:** `public/css/theme.css`, `public/index.html`, `tests/test-phase47-settings-nav-wizard-ux.test.js`
- **Actions:**
  - Polish mobile touch styling: `#settings-subtabs-nav` scroll padding, touch target sizing, indicator dots.
  - Ensure all form controls inside Settings sections have comfortable touch sizing on mobile devices.
  - Create comprehensive automated test suite `tests/test-phase47-settings-nav-wizard-ux.test.js`.
  - Run test suite and regression tests across phases 43-47.
  - Restart Docker container and perform browser validation.

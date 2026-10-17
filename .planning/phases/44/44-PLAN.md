# Phase 44 Plan: Settings Tabbed Sub-Menus, Polished Dual-Theme Toggle & Multi-Time Daily Scheduler (Up to 5 Custom Times)

## Objective
1. Refactor the Settings page into 5 clean, modular sub-menus so only the selected section is displayed, eliminating page bloat.
2. Fix the "Automatic Scanning" toggle switch with a robust, pixel-perfect, GPU-accelerated pill design tested in both light and dark themes.
3. Replace raw cron with an intuitive 24-hour daily scheduler where users can configure up to 5 custom scanning times per day in their local timezone.

---

## Plan 44.1: Settings Page Modular Sub-Menu Segregation
- **Goal**: De-clutter Settings by organizing content into 5 interactive sub-tabs:
  1. `🎯 Targeting & Location` (Target Roles, Country Scope, Cities Combobox, Workplace Mode, Radius, Freshness)
  2. `🌐 Job Boards Ingestion` (Active Boards, Country-Scoped Toggles, Global Sources)
  3. `⏰ Background Automation` (Crawler Schedule, Timezone Dropdown, Custom Daily Times)
  4. `🧠 AI Evaluation Engine` (Gemini, Claude, OpenAI Key Configuration & Connection Probe)
  5. `🛠️ Pipeline Hygiene & Reset` (Clear Queue, Rescan, Reset Preferences, Fresh Start)
- **Tasks**:
  1. In `public/index.html`, wrap settings content into 5 distinct section divs:
     - `#settings-sec-targeting`
     - `#settings-sec-boards`
     - `#settings-sec-automation`
     - `#settings-sec-ai`
     - `#settings-sec-hygiene`
  2. Add sub-navigation pill buttons at the top of the Settings page.
  3. In `public/js/settings.js`, implement `switchSettingsSection(sectionId)` with active tab highlighting and smooth transitions.
  4. Fix the broken HTML header text at line 1275 (`Autonomous Job Finder Schedul...`).

---

## Plan 44.2: Robust Dual-Theme Toggle Switch Overhaul
- **Goal**: Replace the fragile pseudo-element CSS toggle with an explicit track + thumb structure that looks stunning and functions reliably in both Dark and Light themes.
- **Tasks**:
  1. In `public/index.html`, replace the toggle markup with a clean container:
     - Track: `#sched-toggle-track` (`w-11 h-6 rounded-full relative transition-colors`)
     - Thumb: `#sched-toggle-thumb` (`w-5 h-5 bg-white rounded-full absolute top-[2px] left-[2px] transition-transform`)
  2. In `public/js/settings.js`, update `onSchedulerToggleChange()` to dynamically apply:
     - **Active (ON)**: Track `#D9A441`, thumb translated 20px (`translate-x-5`), label "Automatic Scanning Active".
     - **Inactive (OFF)**: Track `#2B3036` (dark) / `#D0D7DE` (light), thumb at origin (`translate-x-0`), label "Automatic Scanning Paused".
  3. Ensure both themes render properly with high contrast and zero visual clipping.

---

## Plan 44.3: Multi-Time Daily Scheduler (Up to 5 Custom Times / 24h Clock)
- **Goal**: Allow users to pick up to 5 specific times per day (e.g. 08:30, 13:00, 17:30) across 24 hours in their chosen timezone without touching cron syntax.
- **Tasks**:
  1. In `public/index.html`, create a dedicated "Daily Scan Times" builder inside `#settings-sec-automation`:
     - Quick chips: `1x (8:30 AM)`, `2x (8:30 AM, 5:30 PM)`, `3x (8:30 AM, 1 PM, 5:30 PM)`, `5x (Every 3-4 Hours)`.
     - Custom time slots list with up to 5 time inputs (`<input type="time">`) and a `+ Add Time Slot` button.
     - Remove `✕` button on each time slot (minimum 1 time slot).
  2. In `public/js/settings.js`:
     - Implement time-to-cron and cron-to-time converter (`buildCronFromTimes(timesArray)`).
     - Wire time slot addition/removal and time input change handlers.
     - Render active time slots on scheduler load.
  3. In `src/routes/scheduler.js`:
     - Support `custom_times` array (e.g. `["08:30", "13:00", "17:30"]`) in POST and GET payloads.
     - Persist `custom_times` in `settings.json`.
     - Execute cron schedule strictly within the user's selected timezone.

---

## Plan 44.4: Automated Test Suite & Multi-Theme Verification
- **Goal**: Validate sub-menu switching, toggle state transitions, and multi-time scheduling.
- **Tasks**:
  1. Create `tests/test-phase44-settings-submenus-scheduler-times.test.js`.
  2. Test:
     - 5 settings sub-menu sections and switching function.
     - Toggle track and thumb DOM element attributes.
     - Multi-time schedule converter supporting 1 to 5 times across 24 hours.
     - Persistence of custom times and timezone.
  3. Execute automated test suites and verify container stability.

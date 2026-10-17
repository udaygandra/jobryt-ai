# Phase 44 Research: Settings Tabbed Sub-Menus, Polished Dual-Theme Toggle & Multi-Time Daily Scheduler (Up to 5 Custom Times)

## Executive Summary
This research document establishes the architectural baseline, root causes, and implementation specifications for the 3 major features requested by the user:
1. **Settings Page Sub-Menu Segregation (Modular Tabbed Interface)**:
   - *Problem*: The Settings page currently stacks Search Preferences, City/Radius Comboboxes, Job Boards, Automated Crawler Schedule, AI Model Configuration, and Database Reset options on one massive, overwhelming page.
   - *Solution*: Segregate Settings into clear, intuitive sub-menu tabs (or sidebar pills):
     - **🎯 Targeting & Location** (Roles, Country, Cities, Workplace Mode, Radius, Freshness)
     - **🌐 Job Boards Ingestion** (Active feeds, country-scoped sources, credentials)
     - **⏰ Background Automation** (Schedule sweeps, candidate timezone, custom times)
     - **🧠 AI Evaluation Engine** (Gemini, Claude, OpenAI keys & live verification)
     - **🛠️ Pipeline Hygiene & Reset** (Clear queue, rescan, reset preferences, fresh start)
2. **Dual-Theme Polished Toggle Switch**:
   - *Problem*: As seen in the user's screenshot, the toggle currently renders as a thin disjointed line with a misaligned thumb in dark theme, and has poor contrast in light theme.
   - *Solution*: Build a bulletproof, GPU-accelerated pill toggle using standard inline flex/relative CSS (avoiding brittle Tailwind pseudo-element shifts). Ensure pixel-perfect rendering with clear contrast in both **Dark Mode** and **Light Mode**:
     - *Off (Disabled)*: Charcoal slate track (`#2B3036`), subtle border, muted silver knob (`#9AA0A6`).
     - *On (Active)*: Vibrant warm amber/gold track (`#D9A441`), bright white knob (`#FFFFFF`), with an elegant soft glow (`box-shadow: 0 0 10px rgba(217,164,65,0.4)`).
3. **Multi-Time Daily Scheduler (Up to 5 Custom Times / 24h Clock)**:
   - *Problem*: Technical cron syntax (`30 8 * * *`) confuses users, and fixed presets alone don't allow users to specify their own daily review routine (e.g., 7:00 AM, 12:30 PM, 7:00 PM).
   - *Solution*: Replace technical cron with an intuitive **"Custom Daily Times"** builder:
     - Users can select **1 to 5 specific times** across the 24-hour day using native `<input type="time">` chips.
     - Provide quick 1-click presets:
       - `1x Daily` (8:30 AM)
       - `2x Daily` (8:30 AM & 5:30 PM)
       - `3x Daily` (8:30 AM, 1:00 PM, 5:30 PM)
       - `5x Daily` (8:00 AM, 11:30 AM, 2:30 PM, 5:30 PM, 8:30 PM)
       - `Custom Times` (User adds up to 5 custom time slots, e.g. 07:15, 12:00, 18:30)
     - Backend automatically converts the array of times (e.g. `["08:30", "13:00", "17:30"]`) into standard cron syntax (`30 8,13,17 * * *`) evaluated within the candidate's chosen timezone!

---

## 1. Modular Settings Sub-Menu Architecture

### 1.1 UI Tab Layout
In `public/index.html` (inside `#view-settings`):
```html
<!-- Settings Sub-Navigation Tabs -->
<div class="flex items-center gap-2 border-b border-[#2B3036] pb-3 mb-6 overflow-x-auto no-scrollbar">
  <button type="button" onclick="switchSettingsSection('targeting')" id="settings-tab-targeting"
    class="settings-nav-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#D9A441] text-[#14161A] transition-all">
    🎯 Targeting & Location
  </button>
  <button type="button" onclick="switchSettingsSection('boards')" id="settings-tab-boards"
    class="settings-nav-btn px-3.5 py-1.5 rounded-lg text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] hover:bg-[#242830] transition-all">
    🌐 Job Boards Ingestion
  </button>
  <button type="button" onclick="switchSettingsSection('automation')" id="settings-tab-automation"
    class="settings-nav-btn px-3.5 py-1.5 rounded-lg text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] hover:bg-[#242830] transition-all">
    ⏰ Background Automation
  </button>
  <button type="button" onclick="switchSettingsSection('ai')" id="settings-tab-ai"
    class="settings-nav-btn px-3.5 py-1.5 rounded-lg text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] hover:bg-[#242830] transition-all">
    🧠 AI Evaluation Engine
  </button>
  <button type="button" onclick="switchSettingsSection('hygiene')" id="settings-tab-hygiene"
    class="settings-nav-btn px-3.5 py-1.5 rounded-lg text-xs font-medium text-[#9AA0A6] hover:text-[#E8E6E1] hover:bg-[#242830] transition-all">
    🛠️ Pipeline Hygiene & Reset
  </button>
</div>
```
- Each section is encapsulated in a dedicated container:
  - `#settings-section-targeting`
  - `#settings-section-boards`
  - `#settings-section-automation`
  - `#settings-section-ai`
  - `#settings-section-hygiene`
- Only the selected section is displayed (`hidden` on others), making Settings compact, fast to navigate, and uncluttered.

---

## 2. Robust Toggle Switch Design (Dual-Theme Tested)

### 2.1 The Root Cause of Misalignment
The toggle had Tailwind classes (`w-12 h-6.5 bg-[#2B3036] peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white...`) which broke because `h-6.5` is not a standard Tailwind class, causing the container height to collapse to zero or fail relative positioning, rendering the thumb detached from the track.

### 2.2 Fix Specification
Use clean, explicit classes with precise pixel dimensions:
```html
<label class="relative inline-flex items-center cursor-pointer select-none">
  <input type="checkbox" id="sched-enabled" onchange="onSchedulerToggleChange()" class="sr-only">
  <!-- Track -->
  <div id="sched-toggle-track"
    class="w-11 h-6 bg-[#2B3036] rounded-full transition-colors duration-200 border border-[#3D444D] relative">
    <!-- Thumb -->
    <div id="sched-toggle-thumb"
      class="absolute top-[2px] left-[2px] w-5 h-5 bg-white rounded-full transition-transform duration-200 shadow-md">
    </div>
  </div>
  <span id="sched-enabled-label" class="ml-3 text-xs font-semibold text-[#E8E6E1]">
    Automatic Scanning Active
  </span>
</label>
```
In JavaScript (`onSchedulerToggleChange`):
- When checked:
  - Track: `bg-[#D9A441] border-[#D9A441] shadow-[0_0_12px_rgba(217,164,65,0.4)]`
  - Thumb: `translate-x-5 bg-white`
  - Label: `text-[#E8E6E1] font-semibold`
- When unchecked:
  - Track: `bg-[#2B3036] border-[#3D444D]` (or `#D0D7DE` in light mode)
  - Thumb: `translate-x-0 bg-[#E8E6E1]` (or `#57606A` in light mode)
  - Label: `text-[#9AA0A6] font-normal`

---

## 3. Multi-Time Daily Scheduler (Up to 5 Times a Day)

### 3.1 UX Workflow
Instead of forcing users to write or read `30 8,11,14,17,20 * * *`:
1. Users see **Schedule Mode**:
   - Quick Frequency Cards (`1x Morning Sweep`, `2x Morning & Evening`, `3x Workday Pulse`, `Every 4 Hours`, `Custom Times`).
2. When clicking **"Custom Times"** (or in the time builder section):
   - Users see up to 5 time pills:
     - `Time 1`: `<input type="time" value="08:30">`
     - `Time 2`: `<input type="time" value="13:00">`
     - `Time 3`: `<input type="time" value="17:30">`
     - `+ Add Time Slot` button (enabled if count < 5).
     - Each slot has a remove `✕` icon.
3. Users can pick ANY time during the 24 hours (e.g., 07:00, 11:15, 14:00, 19:30, 22:00).
4. The client automatically converts the time list into a sorted cron expression:
   - Times: `["07:00", "12:30", "18:00"]`
   - Generated Cron: `0,30 7,12,18 * * *` (or specific minute/hour syntax).
5. The scheduler runs these times strictly within the candidate's selected timezone!

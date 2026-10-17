# Phase 43 Research: Universal 60%+ Score Floor, Unified Score-Tier Filter Tabs, Human-Centric Scheduler & In-App LLM Provider Key Management

## Executive Summary
This research document establishes the architectural baseline, root-cause insights, and concrete implementation specifications for 5 major UX & system enhancements requested by the user:
1. **Remove User Preference of Score Threshold (Always Show 60%+ Qualified Jobs)**: Remove the arbitrary `score_threshold` slider (40-95) from Settings so users do not accidentally suppress good opportunities. Permanently enforce a default score floor of **60/100** system-wide while preserving internal test customizability.
2. **Unified Score-Tier Filter Tabs in Opportunities and My Applications**: Update the quick-filter tabs across both the Opportunities queue and the My Applications pipeline to:
   - `ALL`
   - `85%+ Top`
   - `75%+ Strong`
   - `60%+ Qualified`
3. **Human-Centric Background Scheduler & Timezone Dropdown**: Replace obscure/odd schedule options with high-value job board scanning windows (Early Morning Sweep 8:00 AM, Post-Lunch Sweep 1:00 PM, Evening Posting Sweep 6:00 PM, Active Job Hunter every 4 hours, and Weekend Special). Add an intuitive Timezone selector pre-populated from candidate location / country with global fallback and simple human-readable time cards (completely abstracting raw cron syntax).
4. **Distinct Colored Toggle & Conditional Scheduler Visibility**: Redesign the "Automatic Scanning" toggle switch with high-contrast active coloring (emerald/amber glow) and visible inactive contrast so users immediately see the state. Ensure all scheduler configuration controls (frequency cards, timezone, time selectors, action buttons) are dynamically displayed **ONLY when the toggle is switched ON**; when turned OFF, collapse them cleanly to avoid visual clutter.
5. **Architectural Evaluation: UI-Based In-App LLM Provider API Key Management vs Terminal (.env)**:
   - Deeply analyze whether non-technical users should provide their Gemini, Claude (Anthropic), or OpenAI API keys directly from the Web UI vs editing `.env` / terminal commands.
   - Design a secure, seamless in-app settings modal with live key validation, masking, and disk/memory sync that empowers non-technical users without sacrificing security.

---

## 1. Score Threshold: Universal 60+ Floor & Settings Simplification

### 1.1 Current State
- `public/index.html` lines 1212-1221 contains:
  ```html
  <label>Min Match: <span id="lbl-score">60</span>/100</label>
  <input type="range" id="cfg-score" min="40" max="95" step="5" value="60">
  ```
- `scripts/core/settings-helper.js` clamps `score_threshold` between 40 and 95.
- Non-technical users often drag this slider too high (e.g. 80-90) and wonder why scans return "0 qualified opportunities found", or too low (40-50) and get low-quality noise.
- The user directive is explicit: **"We will remove user preference of selecting the score threshold I want always show 60 and above jobs."**

### 1.2 Proposed Architecture
1. **Remove the Slider from Settings UI**:
   - Replace the `cfg-score` slider with an informational lock pill or badge:
     ```html
     <div class="p-3 rounded-lg bg-[#111317] border border-[#2B3036] flex items-center justify-between">
       <div>
         <div class="text-xs font-semibold text-[#E8E6E1]">Minimum Match Threshold</div>
         <div class="text-[11px] text-[#9AA0A6]">Locked to 60/100 (Industry Standard for High-Relevance Opportunities)</div>
       </div>
       <span class="px-2.5 py-1 rounded bg-[#D9A441]/10 text-[#D9A441] border border-[#D9A441]/30 font-mono font-bold text-xs">60+ Qualified</span>
     </div>
     ```
2. **Permanent Backend Floor (`60/100`)**:
   - In `settings-helper.js`, set `DEFAULT_SETTINGS.score_threshold = 60`.
   - In `src/routes/pipeline.js` and `scripts/engine/node-logic.js`, default threshold to 60 if not specified.
   - Maintain compatibility for automated test harnesses that pass specific test options.

---

## 2. Unified Score-Tier Filter Tabs (Opportunities & My Applications)

### 2.1 Current State
- In `public/index.html` (Opportunities toolbar, line 927):
  - `All`
  - `85%+ Top`
  - `75%+ Strong`
  - `65%+ Qualified` (Currently 65%)
- In `public/index.html` (Applied toolbar, line 1996):
  - Only has stage buttons (`All Stages`, `Applied`, `Tailored`, `Interviewing`, `Offer`, `Archived`). It lacks score-tier tabs entirely!

### 2.2 Proposed Architecture
1. **Opportunities Tab Update (`public/index.html` & `public/js/opportunities.js`)**:
   - Change `65%+ Qualified` to `60%+ Qualified` (data-score="60").
   - Update `setScoreFilter(score)` in `opportunities.js` so:
     - `all`: All qualified jobs (all >= 60)
     - `85`: Top matches (score >= 85)
     - `75`: Strong matches (score >= 75)
     - `60`: Qualified matches (score >= 60)
2. **My Applications Tab Addition (`public/index.html` & `public/js/applied.js`)**:
   - Add a matching score-tier pill group in the Applied toolbar alongside or above the stage filters:
     - `ALL`
     - `85%+ Top`
     - `75%+ Strong`
     - `60%+ Qualified`
   - Wire `setAppliedScoreFilter(minScore)` into `applyAppliedFiltersAndSort()` in `public/js/applied.js` so users can filter their tailored/applied pipeline by match score.

---

## 3. Human-Centric Scheduler & Timezone Dropdown

### 3.1 Analysis of Current Limitations
- Current options in `index.html` (lines 1320-1372):
  - `DAILY`: 9:00 AM
  - `TWICE`: 9:00 AM & 5:00 PM
  - `4H`: Every 4 hours
  - `MANUAL`: Disabled
- In addition, there is an intimidating `⚙️ Advanced: Custom Cron Expression` with raw syntax (`min hr dom mon dow`) that confuses non-technical users.
- The schedule currently runs in UTC or server time, which may differ from candidate's local working timezone (e.g. 9 AM UTC is 4 AM in Toronto or 5 AM in New York).

### 3.2 High-Value Job Board Scanning Patterns
Real job board APIs (LinkedIn, Indeed, Adzuna, Reed, etc.) index jobs heavily during 3 key daily windows:
1. **Morning Prime (8:00 AM - 9:00 AM local)**: Overnight listings posted by international recruiters and early HR sweeps.
2. **Midday Refresh (1:00 PM local)**: Morning job releases and fresh agency uploads.
3. **End-of-Day Batch (6:00 PM local)**: Late afternoon releases before end-of-business.

### 3.3 Proposed Scheduler UX
1. **Preset Schedules**:
   - **Daily Morning Sweep (8:30 AM)**: Best for a clean daily routine.
   - **Twice Daily (8:30 AM & 5:30 PM)**: Morning review + evening wrap-up.
   - **3x Daily (Workday Pulse - 8:30 AM, 1:00 PM, 5:30 PM)**: Optimal for active seekers during business hours.
   - **Every 4 Hours (Aggressive Search)**: High-speed monitoring for competitive markets.
2. **Timezone Dropdown**:
   - Dynamic selector pre-filled with the candidate's detected local timezone (e.g. `America/Toronto`, `America/New_York`, `Europe/London`, `Asia/Kolkata`, `Asia/Tokyo`, `Australia/Sydney`).
   - Sourced automatically from `detectCandidateTimezone(profile)` or browser `Intl.DateTimeFormat().resolvedOptions().timeZone`.
   - Persisted in `settings.timezone`.
3. **Hide Technical Cron Syntax**:
   - By default, completely hide raw cron expressions. Provide an optional collapse marked "Developer / Custom Cron" for advanced users only.

---

## 4. Distinct Colored Toggle & Conditional Scheduler Visibility

### 4.1 Visual Issue with Toggle Switch
- As shown in the user's screenshot, the toggle is an ultra-pale gray background (`#2B3036` on `#181B20`) with no clear active visual signal. Users cannot easily discern whether automatic scanning is active or disabled at a glance.

### 4.2 Proposed UI Redesign
1. **High-Contrast Toggle Styling**:
   - When **Inactive (OFF)**: Slate dark track (`bg-[#242830] border border-[#3D444D]`) with muted thumb (`bg-[#9AA0A6]`) and clear label text "Disabled / Manual Only" (`text-[#9AA0A6]`).
   - When **Active (ON)**: Vibrant Gold/Amber or Emerald active state:
     - `peer-checked:bg-[#D9A441]` (or `peer-checked:bg-emerald-500`)
     - Glowing box-shadow: `peer-checked:shadow-[0_0_12px_rgba(217,164,65,0.4)]`
     - Thumb: Bright `#FFFFFF`
     - Label: "Automatic Scanning ACTIVE" (`text-[#E8E6E1] font-semibold`)
2. **Conditional Visibility**:
   - Wrap the scheduler configuration cards, presets, timezone selector, and save/trigger buttons inside an animated container:
     ```html
     <div id="scheduler-config-panel" class="transition-all duration-300">
       ...
     </div>
     ```
   - When toggle is OFF:
     - Hide `#scheduler-config-panel` (set `display: none` or collapsed height).
     - Display a clean banner: *"Automatic background scanning is currently turned off. Job boards will only be searched when you click 'Trigger Now' or search manually from the navigation."*
   - When toggle is ON:
     - Seamlessly expand `#scheduler-config-panel` with all options visible.

---

## 5. Architectural Evaluation: UI API Key Management vs Terminal (.env)

### 5.1 The Dilemma
Many non-technical job seekers (nurses, accountants, project managers, sales directors, marketers) do not know how to:
- Open a PowerShell or Bash terminal.
- Navigate directories (`cd ~/jobryt-ai`).
- Use `nano .env` or find hidden dotfiles on Windows/macOS.
- Restart Node processes or Docker containers.

Forcing non-technical users to edit `.env` creates a massive drop-off barrier where users abandon the software before evaluating their first job.

### 5.2 Comparative Security & UX Matrix

| Dimension | Terminal (.env File) | Web UI Modal / Settings | Hybrid In-App Key Manager (Recommended) |
|---|---|---|---|
| **Technical Barrier** | High (Requires terminal, shell commands, file editors) | Zero (Simple form input in browser) | Zero (Friendly UI with instant test button) |
| **User Friendliness** | Poor (Cryptic syntax errors if quotes missing) | High (Immediate validation feedback) | High (Instant green checkmark on valid key) |
| **Security Risk** | Low (File stored locally on user disk) | Medium (If transmitted over plain HTTP or stored insecurely) | Low (Stored locally in `.env` / encrypted `settings.json`, never exposed to third parties) |
| **Feedback Loop** | None (User doesn't know if key works until run fails) | Immediate (Pings provider test endpoint) | Immediate (Tests `/v1/models` in 200ms) |
| **Multi-Provider Support** | Cumbersome (Must remember variable names) | Intuitive (Radio select: Gemini, Claude, OpenAI) | Intuitive (Dropdown with guided "Get Free Key" link) |

### 5.3 Recommendation: Hybrid In-App Key Manager with Live Test
The right architectural path for Jobryt AI is an **In-App LLM Provider & Key Management Modal**:
1. **Accessible from Header & Settings**:
   - A sleek "AI Brain & API Keys" card in Settings (and an indicator pill in the top header navbar).
2. **Provider Selection**:
   - Google Gemini (Default / Free tier recommended)
   - Anthropic Claude (Claude 3.5 Sonnet / Haiku)
   - OpenAI (GPT-4o / GPT-4o-mini)
3. **One-Click "Test & Save"**:
   - User pastes their key and clicks "Verify & Connect".
   - Backend performs an instant lightweight probe (e.g. Gemini `models.list`, OpenAI `/v1/models`, Anthropic `/v1/messages`).
   - If valid: Persists to `.env` (so terminal users and docker containers stay in sync) and `settings.json`, updates in-memory `process.env`, and turns status pill to emerald: `● Gemini 3.8 Flash Connected`.
   - If invalid: Displays friendly, non-technical instructions with direct links: *"Invalid key. Get a free Gemini key in 1 click at aistudio.google.com"*.
4. **Masked Security**:
   - Always mask key on screen (`AIzaSy...****`) so screen-sharing and browser history remain protected.

---

## 6. Implementation Plan Breakdown
- **Plan 43.1**: Score Floor Universalization (60+) & Settings Slider Removal.
- **Plan 43.2**: Score-Tier Filter Tabs in Opportunities & My Applications (`ALL`, `85%+`, `75%+`, `60%+`).
- **Plan 43.3**: Human-Centric Scheduler Presets, Timezone Detection Dropdown, and Distinct Active Toggle with Conditional Visibility.
- **Plan 43.4**: In-App LLM Provider Key Management Modal with Live Verification Probe & Test Suite.

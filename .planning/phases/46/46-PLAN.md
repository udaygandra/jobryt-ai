# Phase 46 Plan: Segmented Pill Rail Navigation, Clean Slate Sub-Menu & Zero-Friction Autosave UX

## Objective
Implement top-tier navigation and maintenance UX for the Job Search Settings and Profile experiences:
1. **Ascending Score Filter Ladder:** Configure Opportunities and Applied filter tabs to exact ascending ladder: `ALL` (defaults to active, covering 60%+ floor) → `75%+ Strong` (`data-score="75"`) → `85%+ Top` (`data-score="85"`), removing redundant 60% pills.
2. **Segmented Pill Rail (5 Tabs):** Deliver an enclosed recessed track `#settings-subtabs-nav` with 5 outcome-based tabs: `🎯 What & Where`, `🌐 Job Boards`, `⏰ Schedule`, `🧠 AI Connection`, and `⚙️ Reset`.
3. **In-Page Reset Sub-Menu with 3 Clear Options:** Implement `#settings-sec-hygiene` with 3 clearly defined blast-radius actions:
   - **Option 1: Clear Opportunities (`clear_queue`):** Purges active unapplied opportunities and unblocks recent jobs. Preserves candidate profile, resumes, preferences, and all tracked job applications.
   - **Option 2: Reset Resume & Search (`reset_resume_and_opportunities`):** Wipes candidate profile, uploaded resumes, and active opportunities to start a fresh job search with a new resume. **Preserves all tracked job applications, interview notes, and API keys**.
   - **Option 3: Wipe All & Start Fresh (`fresh_start`):** Full factory wipe. Erases candidate profile, uploaded resumes, all job tracking (seen, pending, applied, rejected, notes), custom preferences, and configured API keys from `.env`.
4. **Zero-Friction Autosave (Purge Redundant Manual Buttons):**
   - In Settings header (`#view-config`): Remove redundant "Save Settings" and "Run Manual Scan" buttons. Rely on background autosave with `#settings-autosave-indicator` and keep ghost `Setup guide` link (`#btn-setup-wizard`).
   - In Profile header (`#view-profile`): Remove visible manual "Save Profile" button. Rely on background autosave with `#profile-autosave-indicator`.

---

### Plan 46.1: HTML Structure, Segmented Pill Rail & Header Hierarchy
- Update `public/index.html`:
  - Score filter ladders for `#opp-score-filter` and `#applied-score-filter`.
  - Settings header: Removed manual Save/Scan buttons, leaving `#settings-autosave-indicator` and `#btn-setup-wizard`.
  - Profile header: Removed visible manual Save button, leaving `#profile-autosave-indicator`.
  - Segmented pill rail `#settings-subtabs-nav` with 5 outcome-based tabs including `#tab-btn-hygiene` (`⚙️ Reset`).
  - In-page tabpanel `#settings-sec-hygiene` with 3 reset cards (`#btn-reset-queue`, `#btn-reset-resume-opps`, `#btn-reset-fresh`).

### Plan 46.2: Dual-Theme Segmented Pill Rail Styling
- Update `public/css/theme.css`:
  - Recessed track `#settings-subtabs-nav` (`bg-[#111317] border border-[#2B3036] rounded-xl p-1 sm:p-1.5`).
  - Tactile pill `.settings-subtab` with hover footprints and elevated `.active` state.
  - Status badges `.settings-tab-badge` and amber warning dot `.is-warn`.
  - Focus-visible ring separate from active styling (`outline: 2px solid #5FA8A0`).
  - Responsive breakpoints (mobile `< 640px`, tablet `640px-1023px`, desktop `>= 1024px`).
  - Light theme overrides `[data-theme="light"]` for track, pills, and badges.

### Plan 46.3: Client Logic, Keyboard Nav, Deep Linking & Reset Actions
- Update `public/js/settings.js`:
  - Add `hygiene: 'reset'` to `SETTINGS_SECTION_SLUGS` and `SETTINGS_SECTIONS`.
  - Update `switchSettingsSection(sectionId, opts)` to activate `#settings-sec-hygiene` as a standard panel.
  - Keyboard navigation (Left/Right, Up/Down, Home, End) on `#settings-subtabs-nav`.
  - Update `executeSettingsReset(action)` to handle `reset_resume_and_opportunities` and enhanced `fresh_start` confirmations.
  - Update `btnMap` and post-reset reload logic.

### Plan 46.4: Backend Reset Route Implementation
- Update `src/routes/settings.js`:
  - Add `reset_resume_and_opportunities` action: clears pipeline data, wipes `last_scan_result.json`, resets `master-profile.json`, deletes uploaded resumes, clears target titles/locations, while preserving `applied_jobs` and API keys.
  - Update `fresh_start` action: purges all tracking, profile, resumes, resets settings to factory defaults, and wipes API keys from `.env` and `process.env`.

### Plan 46.5: Verification & Automated Test Suite
- Create and run `tests/test-phase46-segmented-pill-tabs-ux.test.js`.
- Run regression tests (`test-phase43`, `test-phase44`, `test-phase45`).
- Restart docker web container.

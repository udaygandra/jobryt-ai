# Phase 43 Plan: Universal 60%+ Score Floor, Unified Score-Tier Filter Tabs, Human-Centric Scheduler & In-App LLM Provider Key Management

## Objective
Implement 5 high-impact enhancements:
1. Permanently lock minimum match qualification to 60/100 and remove the confusing score threshold slider from Settings.
2. Synchronize score-tier filter tabs across both Opportunities and My Applications pages (`ALL`, `85%+ Top`, `75%+ Strong`, `60%+ Qualified`).
3. Overhaul the background scheduler with high-yield job board scanning windows (Daily 8:30 AM, Twice Daily, 3x Workday Pulse, Every 4 Hours) and a dynamic Timezone dropdown matching candidate country/location.
4. Redesign the Automatic Scanning toggle switch with distinct active color/glow and display scheduler configuration ONLY when enabled.
5. Implement an In-App LLM Provider & API Key management interface (Gemini, Claude, OpenAI) with live probe verification, allowing non-technical users to configure their AI brain directly in the browser without touching a terminal.

---

## Plan 43.1: Universal 60+ Score Floor & Settings Slider Removal
- **Goal**: Lock candidate qualification score threshold to 60/100 permanently.
- **Tasks**:
  1. Remove `cfg-score` range slider from `public/index.html` and replace with locked informational badge: `Minimum Match: 60/100 (Standard High-Match Floor)`.
  2. Update `scripts/core/settings-helper.js` so default `score_threshold` is always 60.
  3. Ensure `src/routes/pipeline.js` and `scripts/engine/node-logic.js` qualify all opportunities >= 60.
  4. Update `public/js/settings.js` to eliminate slider listeners while preserving payload integrity.

## Plan 43.2: Score-Tier Filter Tabs in Opportunities & My Applications
- **Goal**: Provide identical, intuitive score-tier tabs across both pages: `ALL`, `85%+ Top`, `75%+ Strong`, `60%+ Qualified`.
- **Tasks**:
  1. In `public/index.html` (Opportunities toolbar), update the score button group to:
     - `ALL` (`data-score="all"`)
     - `85%+ Top` (`data-score="85"`)
     - `75%+ Strong` (`data-score="75"`)
     - `60%+ Qualified` (`data-score="60"`)
  2. In `public/index.html` (Applied toolbar), add the matching score-tier pill group.
  3. In `public/js/opportunities.js`, update `setScoreFilter` to filter jobs by `score >= 85`, `score >= 75`, `score >= 60`, or `all`.
  4. In `public/js/applied.js`, add `setAppliedScoreFilter(minScore)` and integrate into `applyAppliedFiltersAndSort()`.

## Plan 43.3: Human-Centric Scheduler, Timezone Dropdown & Distinct Conditional Toggle
- **Goal**: Make scheduling intuitive, timezone-aware, and visually clear.
- **Tasks**:
  1. In `public/index.html` & `public/js/settings.js`, replace odd schedule presets with 4 optimal job board scan presets:
     - `DAILY` (Morning Sweep at 8:30 AM)
     - `TWICE` (Morning & Evening: 8:30 AM, 5:30 PM)
     - `3X` (Workday Pulse: 8:30 AM, 1:00 PM, 5:30 PM)
     - `4H` (Aggressive Search: Every 4 Hours)
  2. Add a **Timezone Dropdown** in the scheduler card populated with major world timezones, pre-selected using `detectCandidateTimezone(profile)` or browser timezone.
  3. Redesign the **Automatic Scanning toggle switch** with high-contrast amber/gold or emerald active track (`peer-checked:bg-[#D9A441]`, `peer-checked:shadow-[0_0_12px_rgba(217,164,65,0.4)]`).
  4. Add conditional visibility so `#scheduler-config-panel` is displayed **only when the toggle is ON**. When OFF, collapse smoothly with a friendly paused notice.
  5. Keep raw custom cron expressions collapsed inside an optional "Advanced (Developer)" drawer.

## Plan 43.4: In-App LLM Provider API Key Management & Test Suite
- **Goal**: Enable non-technical users to provide Gemini, Claude, or OpenAI API keys directly from the browser UI with instant connection testing.
- **Tasks**:
  1. Create backend endpoint `POST /api/settings/llm-key` in `src/routes/settings.js` that:
     - Validates API key against provider probe (Gemini `models.list`, OpenAI `/v1/models`, or Claude message probe).
     - Persists valid key to `.env` (synchronizing server and terminal environments) and `settings.json`.
     - Updates in-memory `process.env[KEY]`.
  2. Add an in-app "AI Provider & API Key" section/modal in `public/index.html` and `public/js/settings.js` with:
     - Radio selector for Gemini (Free/Recommended), Claude, and OpenAI.
     - Masked password-style input with eye toggle.
     - "Test & Connect" button with animated status pill.
     - Direct links to get API keys without technical jargon.
  3. Create comprehensive automated test suite `tests/test-phase43-ux-scheduler-llm-keys.test.js` validating:
     - Universal 60+ score floor.
     - Opportunities and Applied score filter logic (all, 85, 75, 60).
     - Scheduler toggle conditional rendering and timezone persistence.
     - LLM key endpoint verification and masking.

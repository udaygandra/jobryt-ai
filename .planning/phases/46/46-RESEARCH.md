# Phase 46 Research: Segmented Pill Rail Navigation & In-Page Settings Architecture

## 1. Context & User Problem
The Settings sub-menu navigation currently feels camouflaged and difficult to identify as an interactive control:
- Inactive tabs look like plain, floating text labels with emojis on a dark canvas, lacking click affordance or container boundaries.
- The active tab looks like an accidental double-line focus ring rather than an intentional elevated selected state.
- "Reset" is a destructive action that is dangerously presented as a peer navigation tab.
- Form save states across tabs are ambiguous, and header actions (Setup Wizard, Save Settings, Run Manual Scan) lack clear visual hierarchy.

## 2. Selected Architecture: Linear / Raycast Segmented Pill Rail (Option 1)
Top-tier developer tools and modern productivity applications (Linear, Raycast, Vercel, macOS) solve in-page navigation through a self-contained, recessed segmented track:
1. **Recessed Outer Track (`#settings-subtabs-nav`)**:
   - Dark theme: `bg-[#111317] border border-[#2B3036] rounded-xl p-1 sm:p-1.5`
   - Light theme: `bg-[#F1F3F5] border border-[#D5DAE0] rounded-xl p-1 sm:p-1.5`
   - Provides immediate visual grouping (Law of Common Region).
2. **Elevated Active Pill**:
   - Dark theme: `bg-[#242830] text-[#E8E6E1] border border-[#D9A441]/45 ring-1 ring-[#D9A441]/20 shadow-xs font-semibold`
   - Light theme: `bg-[#FFFFFF] text-[#1E232B] border border-[#B45309]/35 ring-1 ring-[#B45309]/15 shadow-xs font-semibold`
3. **Interactive Inactive Pills**:
   - Inactive tabs have distinct hover footprints (`hover:bg-[#1C1F24] hover:text-[#E8E6E1]`, light `hover:bg-[#E2E6EB] hover:text-[#1E232B]`).
   - Smaller, muted icons that illuminate on active/hover.
4. **Outcome-Based Tab Names & Live Status Badges**:
   - `🎯 What & Where` (`#tab-btn-targeting`)
   - `🌐 Job Boards` (`#tab-btn-boards`) with count badge (`#tab-badge-boards`, e.g. `4`)
   - `⏰ Schedule` (`#tab-btn-automation`) with frequency badge (`#tab-badge-automation`, e.g. `2×/day` or `Off`)
   - `🧠 AI Connection` (`#tab-badge-ai`, amber indicator dot if API key is not connected)
5. **Separation of Reset / Danger Action**:
   - "Reset" is removed from the tab bar.
   - Positioned at the bottom of the page in a dedicated Clean Slate zone: `<button id="btn-open-reset-modal">Reset to defaults</button>`.
   - Triggers confirmation modal dialog `#settings-sec-hygiene` with backdrop blur, `Escape` key dismissal, and clear choices.
6. **Header Hierarchy & Truthful Save**:
   - `Save Settings` is the sole primary filled button (`bg-[#D9A441]`), disabled until inputs are dirty.
   - `Run Manual Scan` is a secondary outline button.
   - `Setup Wizard` is a ghost text link; if initial setup is incomplete, a banner appears with CTA.
   - Helper text: *"Saves changes from all tabs. AI key connects separately."*
7. **Keyboard & Accessibility**:
   - ARIA roles: `role="tablist"`, `role="tab"`, `role="tabpanel"`, `aria-selected`, `aria-controls`.
   - Left/Right arrow keys & Home/End keyboard navigation.
   - URL hash synchronization (`#settings/what-where`, `#settings/job-boards`, `#settings/schedule`, `#settings/ai-connection`).

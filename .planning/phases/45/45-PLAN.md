# Phase 45 Plan: Minimalist Responsive Settings Redesign, Plain Language Simplification & 60% Score Floor Alignment

## Objective
1. **Fix 65% Bug**: Eliminate the bug that causes the Opportunities filter tab to display `65%+ Qualified` instead of `60%+ Qualified`.
2. **Remove Match Threshold Clutter**: Remove the static `Minimum Match Threshold (Fixed floor for verified opportunities 60+)` card from the UI as directed.
3. **Responsive Minimalist Settings Redesign**: Redesign the Settings sub-navigation and panels for seamless, beautiful viewing on Mobile, iPad/Tablet, and Computer/Laptop.
4. **Plain Language Overhaul**: Replace all technical/system jargon across Settings and key UI areas with simple, everyday words that any non-technical user understands instantly.

---

## Plan 45.1: 60% Score Floor Bug Elimination & Opportunities Filter Fix
- **Goal**: Ensure `60%+ Qualified` is universally and permanently displayed on the Opportunities and Applied pages, fixing the `65%` bug caused by incorrect API property extraction.
- **Tasks**:
  1. In `public/js/opportunities.js`:
     - Line 497: Change `Number(sData?.settings?.score_threshold) || 65` to `Number(sData?.score_threshold ?? sData?.settings?.score_threshold) || 60`.
     - Line 272: Change fallback `(window.activeScoreThreshold || 65)` to `(window.activeScoreThreshold || 60)`.
  2. In `scripts/engine/node-logic.js`:
     - Lines 713-714: Update score tier logic from `>= 65` to `>= 60` for Qualified tier.
  3. Verify that on initial page load, background refresh, and tab click, the filter tab displays `60%+ Qualified` in both Opportunities and My Applications.

---

## Plan 45.2: Remove Minimum Match Threshold Card & Rebalance Grid
- **Goal**: Remove the redundant Minimum Match Threshold card from Settings and clean up the surrounding layout.
- **Tasks**:
  1. In `public/index.html`:
     - Remove the `Minimum Match Threshold` card (`#cfg-score` hidden input preserved for form serializations).
     - Move `Freshness Window` to pair cleanly alongside `Workplace Arrangement` or `Commute Radius`.
  2. Rebalance the layout in `#settings-sec-targeting` so inputs flow cleanly across 1 column on mobile and 2 balanced columns on tablet/desktop.

---

## Plan 45.3: Minimalist Responsive Settings Redesign (Mobile, iPad/Tablet, Laptop/Desktop)
- **Goal**: Create an intuitive, minimal, and touch-friendly navigation system that feels clean and modern on all screen sizes.
- **Tasks**:
  1. In `public/index.html`:
     - Simplify the 5 sub-tabs into compact, friendly labels:
       1. `🎯 Roles & Cities` (`#tab-btn-targeting`)
       2. `🌐 Job Sites` (`#tab-btn-boards`)
       3. `⏰ Auto Scan` (`#tab-btn-automation`)
       4. `🧠 AI Key` (`#tab-btn-ai`)
       5. `⚙️ Reset` (`#tab-btn-hygiene`)
     - Ensure the container uses responsive flex/grid with scrollbar-free touch gestures on mobile.
  2. In `public/css/theme.css`:
     - Add responsive media queries for `.settings-subtab`:
       - **Mobile (< 640px)**: Compact padding (`px-2.5 py-1.5`), text-xs, minimal borders, horizontal scroll with smooth swipe.
       - **Tablet / iPad (640px - 1024px)**: Auto-fit pill layout with clear visual touch targets.
       - **Laptop / Desktop (> 1024px)**: Elegant segmented control style.
     - Ensure crisp contrast in both Light and Dark themes.

---

## Plan 45.4: Plain Everyday Language Overhaul
- **Goal**: Purge developer/technical jargon across Settings and replace with simple, conversational English.
- **Tasks**:
  1. In `public/index.html` & `public/js/settings.js`:
     - Replace "Search & Targeting Preferences: Specify your target job roles, country market..." with **"Where & What to Search: Choose the roles you want and where you'd like to work."**
     - Replace "Step 1: Select Target Country / Scope" with **"Country"**.
     - Replace "Step 2: Target Cities (Strictly within selected country)" with **"Cities"**.
     - Replace "Workplace Arrangement" with **"Workplace Type"** (Remote / Hybrid / In-person).
     - Replace "Commute Radius (Onsite / Hybrid)" and math lecture ("Radial gradient scoring: 90-100% within 20% radius...") with **"Distance: Within 25 km of your selected cities"**.
     - Replace "Active Job Boards Ingestion (Free & Open Feeds)" with **"Job Sites: Pick which websites we search for listings."**
     - Replace "Autonomous Background Scanner & Multi-Time Daily Scheduler" with **"Automatic Search: Choose when you want us to look for fresh jobs each day."**
     - Replace "Pipeline Hygiene & Reset Options" with **"Clear & Reset: Start over or restore your default settings."**
     - Simplify reset button cards with clear, friendly descriptions of what happens.

---

## Plan 45.5: Automated Verification & Regression Testing
- **Goal**: Ensure 100% test coverage and stability.
- **Tasks**:
  1. Create `tests/test-phase45-minimal-settings-plain-language.test.js`.
  2. Validate:
     - Absolute absence of "65%" in Opportunities filter button and fallback logic.
     - Minimum Match Threshold card removed from DOM.
     - Responsive sub-tab elements present with plain English labels.
     - Jargon purged ("ingestion", "pipeline hygiene", "radial gradient").
     - Settings API endpoint persists and returns 60 score threshold.
  3. Run full test suite including Phase 43 and Phase 44 regressions.
  4. Restart web container and verify live application.

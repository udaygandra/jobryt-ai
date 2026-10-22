# Phase 57 Plan: Unified Single Warning Banner with Dynamic Missing Field Itemization
**Status:** ✅ Complete

## Objective
1. Ensure the setup warning banner is displayed exactly once (eliminate redundant duplicate banners on Settings and Opportunities pages).
2. Dynamically itemize and display the exact missing fields required for scanning (e.g. job titles, target locations, country scope, or AI API key) so the user knows exactly what needs to be filled in.

---

## Plans

### Plan 57.1: Deduplicate Setup Banners in public/index.html
- [x] File: public/index.html
- Actions:
  - Remove duplicate #settings-setup-banner in #view-config so the top #global-setup-banner is the single source of truth.
  - Align #fresh-start-banner so it does not collide or duplicate with #global-setup-banner.
  - Add id='global-setup-missing-text' to #global-setup-banner for dynamic message injection.

### Plan 57.2: Dynamic Missing Field Itemization Engine
- [x] File: public/js/settings.js
- Actions:
  - In getMissingSetupRequirements(): compute array of missing items:
    - If !roles.length -> job titles
    - If !locs.length -> target locations
    - If !scope -> country scope
    - If !connected -> AI API key
  - In updateSettingsTabBadges():
    - If missingItems.length === 0, hide #global-setup-banner.
    - If missingItems.length > 0, show #global-setup-banner and set text: Finish setup to start getting matches. Missing: [itemized list].

### Plan 57.3: Automated Test Suite & Regression Verification
- [x] File: tests/test-phase57-single-banner-and-missing-items.test.js
- Actions:
  - Test single banner presence (no duplicate setup banners in DOM).
  - Test dynamic missing fields itemization (partial missing, all missing, none missing).
  - Run regression suites, reload container, and verify.
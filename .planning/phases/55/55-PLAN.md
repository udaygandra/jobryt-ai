# Phase 55 Plan: Global Missing Setup Warning Banner & Real-Time Qualified Job Hydration Engine

## Objective
1. Show global setup warning banner across all tabs when scan requirements are missing, and hide it when complete.
2. Ensure Opportunities page loads qualified jobs immediately as they appear.

## Plans

### Plan 55.1: Global Setup Warning Banner
- Files: public/index.html, public/js/settings.js, public/js/app.js, public/js/navigation.js
- Action: Add global-setup-banner to main-content; wire updateSettingsTabBadges to show across all tabs when incomplete, hide when complete.

### Plan 55.2: Fix ReferenceError in geo-helper.js
- File: scripts/core/geo-helper.js
- Action: Fix isBlankOrCountryLevel -> isBlankOrUnspecified on line 760.

### Plan 55.3: Real-Time Qualified Job Hydration & Opportunities Rendering
- File: public/js/opportunities.js
- Action: Ensure loadPendingJobs populates cards, clears skeletons, and checkScanStatus updates cards progressively in real time.

### Plan 55.4: Test Suite & Verification
- File: tests/test-phase55-global-setup-banner-and-live-hydration.test.js
- Action: Automated tests for banner toggle, geo-helper fix, and live hydration.

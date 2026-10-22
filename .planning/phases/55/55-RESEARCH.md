# Phase 55 Research: Global Setup Warning Banner & Instant Opportunity Deck Live Hydration Engine

## Context & Objectives
1. Global Missing Setup Warning Banner:
   - Display a global alert banner (#global-setup-banner) across all pages/tabs (Find Jobs, Tailor Any Job, Recruiters, My Applications, Profile, Settings, Getting Started Guide) when any requirement required for the job scanning pipeline is missing.
   - Specifically require:
     - Target Job Roles (target_roles / window.targetRolesList)
     - Target Locations (target_locations / window.targetLocationsList)
     - Country Scope (cfg-scope or country_scope)
     - AI Connection (GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, or window._llmKeyConnected)
   - Crucial Rule: If all required setup elements are present and connected, the banner must be completely hidden across all pages.
   - Banner design: Clean warning bar matching the UI design language with message:
     "Finish setup to start getting matches: add your job titles, locations, and AI key."
     and an action button "Start setup guide" linking to openWelcomeWizard().

2. Opportunity Page Qualified Jobs Live Hydration:
   - When qualified jobs are found (either existing in the database or streamed during a live scan), the Opportunities page (#view-feed) must immediately hydrate and render the job cards as they appear without being blank, hung on skeleton cards, or delayed until scan termination.
   - Root Causes Identified:
     1. scripts/core/geo-helper.js: Line 760 referenced !isBlankOrCountryLevel instead of !isBlankOrUnspecified. This caused ReferenceError: isBlankOrCountryLevel is not defined inside resolveHierarchicalGeo, which threw an exception during micro-batch streaming in pipeline.js (Stream micro-batch warning: isBlankOrCountryLevel is not defined), aborting batch processing for listings.
     2. public/js/opportunities.js: In filterOpportunities(), query evaluation or empty-state checks can inadvertently trigger if window.currentScoreFilter is undefined or set to a value higher than incoming job scores, or if pagination bounds fail.
     3. In checkScanStatus(): When a scan is running, loadPendingJobs(true) was only called if renderedCount < currentQualified || currentQualified > lastKnownQualifiedCount. We must ensure immediate progressive hydration of newly qualified cards into window.allLoadedPendingJobs in real time with smooth DOM insertion and zero screen flicker.
     4. On page load / tab activation: loadPendingJobs() must reliably clear skeleton cards and populate all pending jobs from /api/jobs/pending.

## Component Architecture
1. HTML Layer (public/index.html):
   - Place <div id="global-setup-banner"> at the very top of <main id="main-content">, before <section class="border-b border-[#2B3036] pb-6 space-y-4">.
   - Keep #settings-setup-banner in #view-config synchronized or consolidated into #global-setup-banner.
2. Settings & State Sync Layer (public/js/settings.js & public/js/app.js):
   - Centralize setup completeness check:
     function isSetupIncomplete() {
       const roles = window.targetRolesList || [];
       const locs = window.targetLocationsList || [];
       const scope = document.getElementById('cfg-scope')?.value || window.currentSettings?.country_scope;
       const connected = hasConnectedAiKey();
       return roles.length === 0 || locs.length === 0 || !scope || !connected;
     }
   - Update updateSettingsTabBadges() to toggle #global-setup-banner visibility across all pages whenever settings or environment variables are loaded or updated.
3. Geo & Pipeline Scorer (scripts/core/geo-helper.js):
   - Fix line 760: replace !isBlankOrCountryLevel with !isBlankOrUnspecified so micro-batch streams evaluate cleanly without throwing runtime ReferenceErrors.
4. Opportunities Deck (public/js/opportunities.js):
   - In loadPendingJobs(silent):
     - Ensure /api/jobs/pending data is safely assigned to window.allLoadedPendingJobs.
     - In case of failure or network delay, fallback to localStorage cached jobs.
     - Call filterOpportunities() to render cards and tear down skeleton cards.
   - In checkScanStatus():
     - Whenever currentQualified > 0 and exceeds rendered count, fetch immediately and refresh the deck dynamically.
     - Handle live micro-batch streaming cleanly without flicker.

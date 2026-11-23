---
milestone: v1.1-Enhancements
version: 1.1.0
updated: 2026-10-08T17:36:00Z
---

# Roadmap

> **Current Phase:** All Phases Complete (Milestone v1.1 Verified)
> **Status:** 🎉 Complete

## Must-Haves (from SPEC)

- [x] Interactive UI dashboard with visual metrics, chart components, and glassmorphism styling
- [x] Custom RSS/Atom feed parser for company career pages (`scripts/engine/fetch-all-boards.js`)
- [x] High-match job alert notification engine (`scripts/core/settings-helper.js`, `src/routes/pipeline.js`)

---

## Phases

### Phase 1-4: Baseline System & Core Engine Verification
**Status:** ✅ Complete (Milestone v1.0)
**Objective:** Audit and solidify core routes, experience calculator, resume parser, and test harness execution.

---

### Phase 5: Visual UI & Analytics Dashboard
**Status:** ✅ Complete (Milestone v1.1)
**Objective:** Enhance single-page UI with rich interactive charts, glassmorphism aesthetics, board status pills, and responsive job filters.

---

### Phase 6: Specialist Board Adapters & RSS Feed Parser
**Status:** ✅ Complete (Milestone v1.1)
**Objective:** Add custom RSS/Atom feed parser and extend board registry for company career portals.

---

### Phase 7: Automated Alert Engine & Notification Bridge
**Status:** ✅ Complete (Milestone v1.1)
**Objective:** Dispatch real-time alerts for high-scoring job matches.

**Plans:**
- [x] Plan 7.1: Automated Alert Dispatcher & Milestone Completion Audit

---

### Phase 8: Responsive Layout Polish & Applied Page Presentation Fix
**Status:** ✅ Complete (Milestone v1.1)
**Objective:** Fix Applied page card presentation (unlabeled/clipped tailored pitch summary) and ensure seamless flexbox responsiveness across mobile, tablet, and desktop viewports.

**Plans:**
- [x] Plan 8.1: Applied Page Card Presentation & Tailored Pitch Clarification
- [x] Plan 8.2: Seamless Responsive Flexbox Across Screen Sizes & Viewports

### Phase 9: User Experience, Multi-Preference Search & Onboarding Simplification
**Status:** ✅ Complete (Milestone v1.1)
**Objective:** Enable multi-title/location tag inputs with Canadian cities autocomplete, default applied status to "Tailored", simplify scheduler for non-tech users, provide a seamless first-time onboarding wizard, use friendly plain English menu labels, eliminate 0-result loading flicker with skeleton cards, and perfect light mode contrast.

**Plans:**
- [x] Plan 9.1: Multi-Preference Tagging, Canadian Cities Autocomplete, Application Status Pipeline & Scheduler Simplification
- [x] Plan 9.2: First-Time Onboarding Setup Wizard, Plain English Navigation, Skeleton Loaders & Light Theme Polish

### Phase 10: Multi-Country Cities Dataset, Global Autocomplete & Country-Aware Location Intelligence
**Status:** ✅ Complete (Milestone v1.1)
**Objective:** Expand location autocomplete and suggestions to cover all 18+ countries supported in Settings (US, UK, CA, DE, AU, FR, IN, NL, AE, SG, JP, BR, IT, PL, ZA, AT, NZ, MX, GLOBAL) with comprehensive Tier 1, 2, and 3 cities, backend filtering API, dynamic country-aware quick chips, and Setup Wizard country picker.

**Plans:**
- [x] [Plan 10.1: Multi-Country Cities Dataset & Global Geo API](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/milestones/v1.1-phases/10/10.1-PLAN.md)
- [x] [Plan 10.2: Frontend Dynamic Country-Aware Autocomplete & Location Suggestions](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/milestones/v1.1-phases/10/10.2-PLAN.md)
- [x] [Plan 10.3: Comprehensive Tier 1, Tier 2 & Tier 3 Global Cities Dataset & Search API](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/milestones/v1.1-phases/10/10.3-PLAN.md)

---

### Phase 11: Production UI/UX Polish, Location Intelligence & Instant Bootstrap Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Elevate Settings city search with a premier job board-style Combobox with country intelligence; complete comprehensive light theme contrast and surface overhaul (eliminating pitch-black pitch box); optimize header layout by resolving top-right button overflow; eliminate cold-start loading delays and empty screen on `localhost:3000` via parallel SWR bootstrap; and deliver fullstack architecture roadmap.

**Plans:**
- [x] [Plan 11.1: Premier Job Board-Grade City & Country Combobox Search](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/11/11.1-PLAN.md)
- [x] [Plan 11.2: Comprehensive Light Theme Overhaul & Navbar Header Layout Optimization](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/11/11.2-PLAN.md)
- [x] [Plan 11.3: Instant Cold-Start Bootstrap, SWR Local Cache & Engaging Empty-State Deck](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/11/11.3-PLAN.md)

---

### Phase 12: Country-First Location Architecture, Instant-Load Hydration & Reactive State Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Move Target Country selector to Step 1 in Settings with dependent city combobox (disabled until country selected, strictly restricted to selected country's cities); implement instant zero-flicker cold start with static HTML skeleton placeholders, SWR job caching, and active tab persistence; and deliver ADR-004 frontend architecture evaluation with centralized observable state store.

**Plans:**
- [x] [Plan 12.1: Country-First Hierarchical Location Selector & Scoped City Combobox](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/12/12.1-PLAN.md)
- [x] [Plan 12.2: Instant Zero-Flicker Cold Start, Tab State Persistence & SWR Job Cache Hydration](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/12/12.2-PLAN.md)
- [x] [Plan 12.3: Architectural Decision Record (ADR) & Micro-Reactive State Management](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/12/12.3-PLAN.md)

---

### Phase 13: Live Geocoding City Search, Google Maps-Grade Hybrid Combobox & Resume-Driven Country Unlocking
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Interface with live edge geocoding APIs (Open-Meteo) for real-time city suggestions scoped to the target country; implement a Google Maps-grade hybrid combobox (0ms local top cities + debounced live geocoding + custom city fallback); and automate country detection from uploaded resumes to seamlessly unlock city search without manual friction.

**Plans:**
- [x] [Plan 13.1: Live Geocoding API Service & Backend Country-Scoped City Search Endpoint](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/13/13.1-PLAN.md)
- [x] [Plan 13.2: Google Maps-Grade Hybrid Combobox with Live Remote Suggestions & Custom City Fallback](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/13/13.2-PLAN.md)
- [x] [Plan 13.3: Resume-Driven Automatic Country Detection & Zero-Friction Scope Unlocking](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/13/13.3-PLAN.md)

### Phase 14: UX Guardrails, City Formatting Consistency, Role & City Quotas, and Settings Layout Refinement
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Resolve Setup Wizard auto-popup loop by respecting user dismissal and existing profile state with on-demand Settings launcher; standardize city formatting to concise City, ST, Country syntax; enforce quotas (max 5 cities, max 10 job roles); streamline Settings page by moving Background Scheduler to the bottom and eliminating redundant static Connected Integrations cards.

**Plans:**
- [x] [Plan 14.1: Setup Wizard Dismissal & On-Demand Launch Engine](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/14/14.1-PLAN.md)
- [x] [Plan 14.2: Standardized City Formatting, Flag Detection & 5-City Guardrail](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/14/14.2-PLAN.md)
- [x] [Plan 14.3: 10 Job Roles Guardrail & Slot Counter](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/14/14.3-PLAN.md)
- [x] [Plan 14.4: Settings Layout Streamlining & Redundant Integrations Cleanup](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/14/14.4-PLAN.md)

### Phase 15: UX Breathing Room, ATS Resume Editor Overhaul, Smart City Resets, Button Validations & Prompt Engineering
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Reset target cities when switching country scope with clear user feedback; introduce lightweight action-button field validations for Settings, Profile, and Tailor; remove dense technical jargon across the app; declutter navigation bar and component spacing for visual breathing room; overhaul Resume & Profile section into a full-width ATS-grade editor with on-demand "Format JSON" modal; and engineer production-grade prompts in `prompts/` with updated schema alignment.

**Plans:**
- [x] [Plan 15.1: Smart Country Scope City Reset & Action Button Validation Engine](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/15/15.1-PLAN.md)
- [x] [Plan 15.2: Jargon Removal, Header/Navigation Breathing Room & Clean Layout Overhaul](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/15/15.2-PLAN.md)
- [x] [Plan 15.3: Resume & Profile Section Full-Width ATS Editor & Modal Format JSON](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/15/15.3-PLAN.md)
- [x] [Plan 15.4: Forward-Deployed AI Prompt Engineering & Efficiency Optimization](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/15/15.4-PLAN.md)

### Phase 16: Workday-Style Skills Tag Manager, Experience Rounding, Navigation Fluidity & Profile Decluttering
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Remove redundant job sources card from My Resume & Profile; consolidate skills inputs into one large Workday-style interactive tag manager with fast add/delete; replace text experience input with a decimal stepper applying 0.5 rounding rules (2.25 rounds to 2, 2.3 rounds to 2.5); ensure fluid responsive navigation so "Run Scan" never overflows the container; enlarge the menu logo and synchronize the Chrome tab favicon.

**Plans:**
- [x] [Plan 16.1: Profile Decluttering & Workday-Style Unified Skills Tag Manager](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/16/16.1-PLAN.md)
- [x] [Plan 16.2: Clean Decimal Experience Stepper (0.5 Rounding Engine) & Contact Fields Standard Check](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/16/16.2-PLAN.md)
- [x] [Plan 16.3: Responsive Fluid Navigation, Overflow Guardrails & Chrome Tab Favicon Match](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/16/16.3-PLAN.md)

### Phase 17: Multi-LLM Provider Engine, Model State Tracking, Clean Environment & Application Card Recruiter Finder
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Purge dead n8n, Serper, and Hunter config; upgrade CLI setup wizard for multi-provider prompting; implement smart LLM state tracking and auto-revisiting for top model (`gemini-3.8-flash`); support all LLM providers across resume ingestion and tailoring with test harness; optimize application card space with Google Search fallback and embedded 1-click recruiter intelligence.

**Plans:**
- [x] [Plan 17.1: Environment Cleanup, Setup Wizard Overhaul & Complete Serper/Hunter Purge](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/17/17.1-PLAN.md)
- [x] [Plan 17.2: Smart LLM State Tracking, Active Model Revisit Logic & Latency Reduction (Priority: gemini-3.8-flash)](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/17/17.2-PLAN.md)
- [x] [Plan 17.3: Universal Multi-LLM Provider Support for Ingestion & Tailoring with Automated Tests](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/17/17.3-PLAN.md)
- [x] [Plan 17.4: Applications Page Card Space Optimization & Embedded Recruiter Intelligence](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/17/17.4-PLAN.md)

### Phase 18: Card Layout Space Optimization & Job Board URL Guarantee Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Resolve why certain jobs in Applications had search fallbacks instead of direct URLs; audit all 16 job board adapters in `fetch-all-boards.js` to guarantee valid canonical posting URLs; enrich manual/custom evaluations with realistic links; redesign application cards into a compact SaaS card layout with balanced multi-row action toolbars and reduced vertical height.

**Plans:**
- [x] [Plan 18.1: Job Board URL Audit, Ingestion Link Guarantees & Link Enrichment](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/18/18.1-PLAN.md)
- [x] [Plan 18.2: Compact Multi-Row Application Card Redesign & Space-Efficient Toolbar](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/18/18.2-PLAN.md)

### Phase 19: Recruiter Drawer Fix & 3-Tier Application Card UX Redesign
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Fix "Find Recruiters" button event handler failure by switching from inline argument passing to an ID-based Map lookup architecture; redesign application cards into a structured 3-tier layout (Header with metrics & stage, full-width executive pitch body, and bottom action toolbar) that eliminates the center empty void and maximizes space efficiency.

**Plans:**
- [x] [Plan 19.1: Fix Recruiter Drawer Execution & Event Handling Architecture](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/19/19.1-PLAN.md)
- [x] [Plan 19.2: Complete UX Redesign of Application Cards & Space Utilization](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/19/19.2-PLAN.md)

### Phase 20: Floating Toast Theme Adaptability, Eye-Friendly Light Palette & Container EROFS Fix
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Fix floating toast invisibility in light mode caused by text color inversion on dark backgrounds; implement dedicated theme-adaptive toast classes with semantic SVG icons; overhaul light theme palette with soothing low-glare warm-neutral tones (`#EDEFF2` canvas, soft off-white cards, frosted header) to eliminate eye strain and blinding brightness; resolve container `EROFS: read-only file system, open '/app/.env'` error when validating Adzuna and USAJOBS API keys.

**Plans:**
- [x] [Plan 20.1: Theme-Aware Toast Notification Engine & Text Inversion Fix](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/20/20.1-PLAN.md)
- [x] [Plan 20.2: Eye-Friendly Warm Light Theme Palette & Visual Ergonomics Overhaul](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/20/20.2-PLAN.md)
- [x] [Plan 20.3: Fix Container Read-Only .env Mount & API Key Persistence Resilience (EROFS Fix)](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/20/20.3-PLAN.md)

### Phase 21: Resume & Profile Input Clarity (#FFFFFF) & Applications Light Theme Palette Polish
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Enforce pure `#FFFFFF` background across all Resume and Profile form inputs, textareas, selects, and tag containers in light theme to eliminate the disabled/read-only perception; overhaul the Applications light theme color palette to eliminate the pitch-black LinkedIn outreach box, polish the action toolbar buttons (`Find Recruiters`, `Job Link`, `Cover Letter`), and modernize Recruiter Intelligence chips with vibrant, accessible contrast.

**Plans:**
- [x] [Plan 21.1: Pure #FFFFFF Backgrounds & Form Input Clarity for Resume, Profile & Settings in Light Theme](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/21/21.1-PLAN.md)
- [x] [Plan 21.2: Applications Light Theme Color Overhaul — Recruiter Drawer, Outreach Box, Action Toolbar & Notes Surface](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/21/21.2-PLAN.md)

### Phase 23: Clean Board Ingestion Payloads, Reliable Multi-Board Yield & Deterministic Scoring
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Eliminate false-remote leakages where out-of-province hybrid jobs (e.g. Vancouver hybrid roles) leak through geo-filtering; tailor API payloads cleanly to each specific board without confusing or conflicting parameters; expand usable candidate yield; and rebuild scoring so Location Fit is 100% deterministic (calculated via Haversine GPS distance in `geo-helper.js`), preventing LLM hallucinations from awarding 100% location scores to out-of-bounds jobs.

**Plans:**
- [x] [Plan 23.1: Clean Board Ingestion Payloads, Reliable Multi-Board Yield & False-Remote Bug Elimination](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/23/23.1-PLAN.md)
- [x] [Plan 23.2: Rebuilt Deterministic 3-Pillar Scoring Strategy & Anti-Hallucination Guardrails](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/23/23.2-PLAN.md)

---

### Phase 24: Concurrent Ingestion, Per-API Request Builders & Scoring v2
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Run all board/role/location/page fetches through a bounded, per-host rate-limited concurrent pool; build each board's request from only the user's Settings (radius, freshness, work type, scope) to raise yield and accuracy; and re-weight scoring so location is a code-computed gate driven by the user's radius (45% skills / 30% seniority / 10% function / 15% location).

**Plans:**
- [x] [Plan 24.1: Per-Task Search Context & Bounded-Concurrency Fetch Pool](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/24/24.1-PLAN.md)
- [x] [Plan 24.2: Per-API Request Builders](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/24/24.2-PLAN.md)
- [x] [Plan 24.3: Scoring v2 — Location as Gate, Re-weighted Pillars](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/24/24.3-PLAN.md)

---

### Phase 25: Unified Resume-to-Profile Extraction, Market Target Roles & Settings Sync
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Enhance the single resume parser prompt to extract all Master Profile UI fields and simultaneously identify up to 10 accurate, market-calibrated target roles (calibrated to seniority, industry, and location without padding), standardized location, and country code, directly synchronizing them into `settings.target_roles` upon resume upload in "My Resume and Profile".

**Plans:**
- [x] [Plan 25.1: Unified Resume-to-Profile & Market Target Roles Prompt Engineering](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/25/25.1-PLAN.md)
- [x] [Plan 25.2: Automatic Settings Sync Engine & Profile Upload Route Integration](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/25/25.2-PLAN.md)
- [x] [Plan 25.3: UI Presentation in "My Resume & Profile", Tag Cloud Sync & Regression Verification](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/25/25.3-PLAN.md)

---


### Phase 26: Universal Zero-Hardcoding, Dynamic Multi-Skillset Market Roles & Global Localization Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Purge all hardcoded locations, countries, timezones, and role assumptions across the codebase; upgrade the parser prompt and market role discovery engine so any candidate worldwide with any skillset (e.g. Full Stack Developer, DevOps, Product, Nursing, etc.) reliably gets 4 to 10 market-accurate job titles and localized dynamic settings.

**Plans:**
- [x] [Plan 26.1: Universal Zero-Hardcoding Audit & Purge](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/26/26.1-PLAN.md)
- [x] [Plan 26.2: Dynamic Universal Market Role Discovery for Any Global Skillset](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/26/26.2-PLAN.md)
- [x] [Plan 26.3: UI/API Dynamic Hydration, Hot Reloading & Multi-Skillset Regression Verification](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/26/26.3-PLAN.md)

### Phase 27: Resume Upload Full-Screen Animated Loader & Setup Wizard Guardrails
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Add a branded full-screen blocking loader with Jobryt AI logo, website branding, and modern animations for resume uploads in "My Resume & Profile", and implement disabled "Next" button guardrails with status messaging in the Setup Wizard popup until parsing finishes.

**Plans:**
- [x] [Plan 27.1: Full-Screen Blocking Loader with Jobryt AI Brand, Logo & Scanning Animation](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/27/27.1-PLAN.md)
- [x] [Plan 27.2: Setup Wizard Upload State Management & Disabled "Next" Button Guardrails](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/27/27.2-PLAN.md)

---

### Phase 28: Profile vs Settings Decoupling & Uncapped High-Performance Concurrent Scoring
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Decouple candidate profile from search settings: Master Profile only stores the candidate's singular current working role and resident city, while resume-discovered target roles (4-10) and locations route exclusively into Search Settings. Additionally, eliminate artificial job scoring limits (remove 30-job cap) and upgrade pipeline execution to high-throughput, non-blocking concurrent processing.

**Plans:**
- [x] [Plan 28.1: Profile vs Search Preferences Decoupling (Single Current Role & Resident City in Profile, Multi-Target Roles in Settings)](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/28/28.1-PLAN.md)
- [x] [Plan 28.2: Pure Settings-Driven Job Scan & Pipeline Execution](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/28/28.2-PLAN.md)
- [x] [Plan 28.3: Uncapped High-Performance Concurrent Ingestion & Non-Blocking Scoring Engine](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/28/28.3-PLAN.md)

---

### Phase 29: Opportunities Page Overhaul, Live Scan Controller & Multi-Board Diagnostics Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Overhaul the Opportunities page and pipeline execution: eliminate the duplicate "Scan Feeds" button and replace it with a dynamic "Scan Insights & Logs" button; implement a backend scan mutex/lock to prevent wasteful concurrent duplicate scans and protect LLM token quota; build an AbortController engine to stop scans mid-flight on demand; persist board-by-board yield breakdowns in `last_scan_result.json`; provide rich client-side search, score filtering, workplace mode filtering, and intelligent empty-state diagnostics.

**Plans:**
- [x] [Plan 29.1: Pipeline Scan Mutex, Abort Controller & Last Scan Diagnostics Persistence](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/29/29.1-PLAN.md)
- [x] [Plan 29.2: Opportunities Header Redesign, Dynamic Logs/Insights Button & Live Scan Modal with Abort Controller](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/29/29.2-PLAN.md)
- [x] [Plan 29.3: Opportunities Filtering, Empty-State Intelligence & End-to-End Automated Tests](file:///c:/Users/udays/Documents/jobryt-ai/.gsd/phases/29/29.3-PLAN.md)

---

### Phase 30: True Full Reset Engine, Settings Persistence Integrity & Pre-Scan Validation Guardrails
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Deliver an end-to-end reliable "Start from Fresh (Full Reset)" lifecycle: completely purge pipeline databases, erase master profile & uploaded resumes, reset settings to clean defaults without triggering premature background scans; fix settings loading & saving so user changes to target roles, country scope, and cities persist permanently; implement strict pre-scan validations on both frontend and backend to block empty or misconfigured scans; and build a guided post-reset onboarding workflow so users are never left disoriented.

**Plans:**
- [x] [Plan 30.1: True Full Reset (Zero-Residue Wipe of Profile, Resumes, Settings & Queues) & Settings Persistence Integrity](.gsd/phases/30/30.1-PLAN.md)
- [x] [Plan 30.2: Pre-Scan Comprehensive Validation Engine (Frontend Guardrails & Backend API Gate)](.gsd/phases/30/30.2-PLAN.md)
- [x] [Plan 30.3: Guided Post-Reset Onboarding Workflow & Automated End-to-End Test Suite](.gsd/phases/30/30.3-PLAN.md)

---

### Phase 31: High-Yield Multi-Board Ingestion, Precision Role Matching & Balanced HR-Calibrated Scoring Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Eliminate the board ingestion yield disparity (expand LinkedIn pagination with 25-step increments, multi-page Canada Job Bank, resilient fallbacks); enforce strict multi-token domain boundaries and discipline ceilings in role filtering to reject irrelevant engineering and cybersecurity false positives (e.g. "Power Systems / Power Grid SME", "Data Loss Prevention"); re-engineer scoring to think like an encouraging HR reviewer (eliminating artificial 85%+ inflation on 3-4 skills out of 30, calibrating unstated skills to 70%, and naturally distributing matches across 55%–95%); and dynamically align Opportunities page filter chips and threshold badges with user-configured thresholds (e.g. 65%).

**Plans:**
- [x] [Plan 31.1: Multi-Board Ingestion Debottlenecking (LinkedIn 25-Step Pagination, Canada Job Bank Multi-Page, Robust Fallbacks)](.gsd/phases/31/31.1-PLAN.md)
- [x] [Plan 31.2: Precision Role Relevance & Multi-Token Domain Boundary Filtering](.gsd/phases/31/31.2-PLAN.md)
- [x] [Plan 31.3: Balanced HR-Calibrated Scoring Engine & Opportunities Filter Alignment](.gsd/phases/31/31.3-PLAN.md)

---

### Phase 32: Single-Step Tailored Package Modal, Permanent Opportunity Delete & Light Theme Residual Sweep
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Replace the "Did you submit?" interstitial with a single cover-letter + resume modal ("Download & Submit" opens the job page, downloads the PDF, copies the cover letter with notification, and moves the job to My Applications as "Tailored (Ready to Submit)"; "Not Ready"/close keeps it in Opportunities via deferred commit). Replace "Pass" with a trash-can permanent delete that purges the job from the DB while preserving seen_jobs dedup memory. Eliminate all residual dark elements in light theme (score pills, avatar tiles, Start from Fresh card, etc.) with light-scoped overrides only.

**Plans:**
- [x] [Plan 32.1: Single-Step Tailored Package Modal with Deferred Commit](.gsd/phases/32/32.1-PLAN.md) (wave 1)
- [x] [Plan 32.2: Trash-Can Permanent Delete (Keep seen_jobs)](.gsd/phases/32/32.2-PLAN.md) (wave 2, after 32.1)
- [x] [Plan 32.3: Light Theme Residual Dark Element Sweep](.gsd/phases/32/32.3-PLAN.md) (wave 1)

---

## Progress Summary

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 1-4 | ✅ | 8/8 | 100% (v1.0) |
| 5 | ✅ | 2/2 | 100% (v1.1) |
| 6 | ✅ | 2/2 | 100% (v1.1) |
| 7 | ✅ | 1/1 | 100% (v1.1) |
| 8 | ✅ | 2/2 | 100% (v1.1) |
| 9 | ✅ | 2/2 | 100% (v1.1) |
| 10 | ✅ | 3/3 | 100% (v1.1) |
| 11 | ✅ | 3/3 | 100% (v1.2) |
| 12 | ✅ | 3/3 | 100% (v1.2) |
| 13 | ✅ | 3/3 | 100% (v1.2) |
| 14 | ✅ | 4/4 | 100% (v1.2) |
| 15 | ✅ | 4/4 | 100% (v1.2) |
| 16 | ✅ | 3/3 | 100% (v1.2) |
| 17 | ✅ | 4/4 | 100% (v1.2) |
| 18 | ✅ | 2/2 | 100% (v1.2) |
| 19 | ✅ | 2/2 | 100% (v1.2) |
| 20 | ✅ | 3/3 | 100% (v1.2) |
| 21 | ✅ | 2/2 | 100% (v1.2) |
| 22 | ✅ | 1/1 | 100% (v1.2) |
| 23 | ✅ | 2/2 | 100% (v1.2) |
| 24 | ✅ | 3/3 | 100% (v1.2) |
| 25 | ✅ | 3/3 | 100% (v1.2) |
| 26 | ✅ | 3/3 | 100% (v1.2) |
| 27 | ✅ | 2/2 | 100% (v1.2) |
| 28 | ✅ | 3/3 | 100% (v1.2) |
| 29 | ✅ | 3/3 | 100% (v1.2) |
| 30 | ✅ | 3/3 | 100% (v1.2) |
| 31 | ✅ | 3/3 | 100% (v1.2) |
| 32 | ✅ | 3/3 | 100% (v1.2) |
| 33 | ✅ | 3/3 | 100% (v1.2) |
| 34 | ✅ | 3/3 | 100% (v1.2) |
| 35 | ✅ | 3/3 | 100% (v1.2) |
| 36 | ✅ | 3/3 | 100% (v1.2) |

---

### Phase 33: Resume-Parser-Driven Target Roles & Settings Auto-Population
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** When user uploads resume, LLM extracts primary profession/title from resume header as highest-priority target role. Only includes past experience skills that match current profession or similar field. Auto-populates settings.json with target roles, country, and location from resume. Updates resume-parser.txt prompt to enforce this behavior.
 
**Plans:**
- [x] [Plan 33.1: Update prompts/resume-parser.txt — Add Two CRITICAL RULES](.planning/phases/33/33-PLAN.md)
- [x] [Plan 33.2: Add filterSkillsByPrimaryProfession() in scripts/engine/resume-to-profile.js](.planning/phases/33/33-PLAN.md)
- [x] [Plan 33.3: Integration Test & Verification](.planning/phases/33/33-PLAN.md)

---

### Phase 34: Light Mode Loader Contrast & Multi-Country Market Resume Ingestion Matrix
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Resolve light mode contrast in the resume upload loader popup (pure white card, dark readable typography, polished amber logo badge, crisp progress bar) and implement a comprehensive multi-country resume testing matrix across 6 markets (US, CA, DE, GB, SG, IN) to ensure resume parsing, settings sync, board routing, and ingestion filtering function reliably end-to-end.

**Plans:**
- [x] [Plan 34.1: Light Theme Loader Popup Redesign & Contrast Polish](.planning/phases/34/34-PLAN.md)
- [x] [Plan 34.2: Multi-Country Resume Dataset & Parser Verification Suite](.planning/phases/34/34-PLAN.md)
- [x] [Plan 34.3: End-to-End Market Board Ingestion & Country Routing Matrix](.planning/phases/34/34-PLAN.md)

---

### Phase 35: Auto-Scalable High-Performance Streaming Pipeline, Non-Blocking IO & Memory-Safe Concurrency
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Transform the "Run Scan" pipeline from a slow monolithic batch job into an auto-scalable, streaming, high-performance engine that utilizes non-blocking I/O, persistent HTTP keep-alive connection pooling, smart task deduplication, lightweight data transfer objects (preventing RAM bloat), and progressive client hydration so users see qualified job matches within seconds without overloading memory.

**Plans:**
- [x] [Plan 35.1: Non-Blocking Network IO, HTTP Keep-Alive Agent & Smart Task Deduplication Engine](.planning/phases/35/35-PLAN.md)
- [x] [Plan 35.2: Memory-Safe Streaming Ingestion, Lightweight DTOs & Adaptive Concurrency Controller](.planning/phases/35/35-PLAN.md)
- [x] [Plan 35.3: Real-Time Progressive Hydration, Streaming Updates & Performance Benchmark Suite](.planning/phases/35/35-PLAN.md)

---

### Phase 36: Pipeline Yield Optimization, Role Family Ingestion & Calibrated High-Fidelity Scoring
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Re-architected job scanning pipeline to aggregator-grade standard (Google Jobs / LinkedIn / Indeed). Eliminated premature crawler drop gates, added placeholder-safe deduplication, enabled nationwide/province-wide location acceptance for residents, calibrated snippet-aware scoring for brief excerpts, and established continuous seniority fit curves (Lead/Senior stretch without 45 hard caps) while strictly preserving all settings filters.

**Plans:**
- [x] [Plan 36.1: High-Yield Ingestion, Role-Family Acceptance & Dedup Collision Fix](.planning/phases/36/36-PLAN.md)
- [x] [Plan 36.2: Adaptive Freshness Window, Snippet-Aware Scoring & Seniority Recalibration](.planning/phases/36/36-PLAN.md)
- [x] [Plan 36.3: Multi-Board Yield Benchmark & Regression Test Suite](.planning/phases/36/36-PLAN.md)

---

### Phase 37: Commute Radius Slider Alignment & Global Workplace Arrangement Engine (All Countries)
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Correct visual misalignment between commute radius slider thumb and tick labels using exact percentage geometry; overhaul workplace arrangement query builders and eligibility filtering across all 16+ job boards for all supported global countries (Europe: UK, DE, FR, NL, IT, ES, PL, AT, SE, CH, IE; Asia-Pacific: IN, SG, AU, NZ, JP; Middle East: AE; Latin America: BR, MX; North America: US, CA; and Global Remote) so that Remote Only, Hybrid Only, Hybrid & Remote, Onsite Only, and Open to All produce distinctly tailored, verified job results without result collapse.

**Plans:**
- [x] [Plan 37.1: Commute Radius Slider & Tick Marks Geometric Alignment (UI)](.planning/phases/37/37-PLAN.md)
- [x] [Plan 37.2: Comprehensive Global Workplace Arrangement Engine Rewrite (Backend & Core)](.planning/phases/37/37-PLAN.md)
- [x] [Plan 37.3: Global Multi-Country Workplace Matrix Benchmark & Regression Verification (Testing)](.planning/phases/37/37-PLAN.md)

---

### Phase 38: Modern Pagination, Multi-Criterion Sorting & Board Source Filtering (Opportunities & Applied)
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Deliver a modern, high-performance, and visually polished sorting, board filtering, and pagination system across both the Opportunities Queue and Applied Pipeline. Provides multi-criterion sorting (Relevance / Total Fit, Skill Match %, Distance / Proximity, Recency / Date), dynamic job board source filtering, and responsive pagination controls (10, 25, 50, All) with smooth scroll restoration and boundary protection.

**Plans:**
- [x] [Plan 38.1: UI/UX Componentry & Styling for Sort, Board Filter & Pagination (Opportunities & Applied)](.planning/phases/38/38-PLAN.md)
- [x] [Plan 38.2: Client-side Engine for Multi-Criteria Sorting, Board Filtering & Page Navigation](.planning/phases/38/38-PLAN.md)
- [x] [Plan 38.3: QA Automated Test Suite & Multi-Device Responsive Verification](.planning/phases/38/38-PLAN.md)

---

### Phase 39: Authentic Contract Type Detection, Holistic Workplace Filtering & High-Performance Streaming Scan UX
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Eliminate generic hardcoded 'Full-time' contract type defaults with authentic multi-tier detection; overhaul client-side Remote and Hybrid workplace filtering so remote opportunities are accurately surfaced without 0-result collapse; replace the disruptive scan popup modal with a sleek, non-blocking inline streaming progress banner that progressively hydrates page 1 while scans run in the background.

**Plans:**
- [x] [Plan 39.1: Authentic Contract Type Detection & Extraction Engine](.planning/phases/39/39-PLAN.md)
- [x] [Plan 39.2: Holistic Remote & Hybrid Workplace Filter Alignment](.planning/phases/39/39-PLAN.md)
- [x] [Plan 39.3: Non-Blocking Optimistic Streaming Scan UX](.planning/phases/39/39-PLAN.md)
- [x] [Plan 39.4: Automated Test Suite & Multi-Country Verification](.planning/phases/39/39-PLAN.md)

---

### Phase 40: Autonomous Background Scan Lifecycle, Persistent Polling & Live Card Stream Hydration
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Completely eliminate the need for manual page refreshes during and after pipeline scans. Refactor the scan lifecycle so scanning runs non-blocking in the background with persistent, modal-independent polling, live delta hydration of opportunities cards and metric badges, smooth entrance animations, and automatic post-scan synchronization.

**Plans:**
- [x] [Plan 40.1: Client-Side Non-Blocking Dispatch & Independent Scan Watcher](.planning/phases/40/40-PLAN.md)
- [x] [Plan 40.2: Smooth Card Entry Micro-Animations & Real-Time Badge Sync](.planning/phases/40/40-PLAN.md)
- [x] [Plan 40.3: Automated Test Suite & Multi-Scenario Verification](.planning/phases/40/40-PLAN.md)

---

### Phase 41: Resilient Resume Parsing Engine, LLM Circuit Breaker & Non-Blocking Upload UX
**Status:** 📋 Ready for Execution (Milestone v1.2)
**Objective:** Eliminate indefinite loader hanging during resume uploads by enforcing strict request-level timeouts, instant quota-exhaustion short-circuiting in Gemini waterfall loops, an 8-second server-side circuit breaker with seamless fallback to `extractResumeLocallyFromText`, client-side safety timeouts, and dynamic progress animation with an escape hatch.

**Plans:**
- [ ] [Plan 41.1: LLM Waterfall Short-Circuiting & Request Timeout Hardening](.planning/phases/41/41-PLAN.md)
- [ ] [Plan 41.2: Client-Side Progress Animation, Safety Timeout & Modal Escape Hatch](.planning/phases/41/41-PLAN.md)
- [ ] [Plan 41.3: Automated Regression & Resilient Fallback Verification](.planning/phases/41/41-PLAN.md)

---

### Phase 42: Instant Live Hydration Sync, Strict Role & Category Relevance Enforcement, Settings/Profile Auto-Save & Public Data Sanitization
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Deliver real-time progressive job card hydration without requiring page reloads (`F5`) or suffering from LLM scoring stalls; enforce strict semantic role and category matching against candidate target roles (eliminating cross-domain analyst leakage like Financial/Credit/Tax); implement debounced auto-save and dirty state indicators across Profile and Settings; and sanitize all personal data placeholders across user-editable fields for public deployment.

**Plans:**
- [x] [Plan 42.1: Instant Live Hydration Sync & High-Speed Pipeline Evaluation](.planning/phases/42/42-PLAN.md)
- [x] [Plan 42.2: Strict Role Category Relevance Enforcement](.planning/phases/42/42-PLAN.md)
- [x] [Plan 42.3: Debounced Auto-Save & Dirty State Indicators](.planning/phases/42/42-PLAN.md)
- [x] [Plan 42.4: Personal Data Sanitization & Automated Regression Suite](.planning/phases/42/42-PLAN.md)

---

### Phase 43: Universal 60%+ Score Floor, Unified Score-Tier Filter Tabs, Human-Centric Scheduler & In-App LLM Provider Key Management
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Lock minimum match qualification to 60/100 and remove arbitrary score slider from Settings; synchronize score-tier filter tabs across Opportunities and My Applications (`ALL`, `85%+ Top`, `75%+ Strong`, `60%+ Qualified`); provide optimal job board scanning presets with dynamic candidate timezone detection; redesign the Automatic Scanning toggle switch with distinct active color and conditional visibility; and implement in-app LLM provider key management (Gemini, Claude, OpenAI) with live probe verification for non-technical users.

**Plans:**
- [x] [Plan 43.1: Universal 60+ Score Floor & Settings Slider Removal](.planning/phases/43/43-PLAN.md)
- [x] [Plan 43.2: Score-Tier Filter Tabs in Opportunities & My Applications](.planning/phases/43/43-PLAN.md)
- [x] [Plan 43.3: Human-Centric Scheduler, Timezone Dropdown & Distinct Conditional Toggle](.planning/phases/43/43-PLAN.md)
- [x] [Plan 43.4: In-App LLM Provider API Key Management & Test Suite](.planning/phases/43/43-PLAN.md)

---

### Phase 44: Settings Tabbed Sub-Menus, Polished Dual-Theme Toggle & Multi-Time Daily Scheduler (Up to 5 Custom Times)
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Segregate the massive Settings page into 5 clean, interactive sub-menus (Targeting, Boards, Automation, AI Engine, Hygiene); overhaul the Automatic Scanning toggle with explicit track and thumb elements rendering flawlessly in dark and light themes; and introduce an intuitive 24-hour daily time builder where users can select up to 5 custom scan times per day in their local timezone without touching cron syntax.

**Plans:**
- [x] [Plan 44.1: Settings Page Modular Sub-Menu Segregation](.planning/phases/44/44-PLAN.md)
- [x] [Plan 44.2: Robust Dual-Theme Toggle Switch Overhaul](.planning/phases/44/44-PLAN.md)
- [x] [Plan 44.3: Multi-Time Daily Scheduler (Up to 5 Custom Times / 24h Clock)](.planning/phases/44/44-PLAN.md)
- [x] [Plan 44.4: Automated Test Suite & Multi-Theme Verification](.planning/phases/44/44-PLAN.md)

---

### Phase 45: Minimalist Responsive Settings Redesign, Plain Language Simplification & 60% Score Floor Alignment
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Redesign Settings into an ultra-minimal, user-friendly interface optimized across Mobile, iPad/Tablet, and Laptop/Desktop; purge confusing technical jargon across the website; remove the redundant "Minimum Match Threshold" card; and permanently eliminate the 65% bug so that the Opportunities filter button consistently displays "60%+ Qualified".

**Plans:**
- [x] [Plan 45.1: 60% Score Floor Bug Elimination & Opportunities Filter Fix](.planning/phases/45/45-PLAN.md)
- [x] [Plan 45.2: Remove Minimum Match Threshold Card & Rebalance Grid](.planning/phases/45/45-PLAN.md)
- [x] [Plan 45.3: Minimalist Responsive Settings Redesign (Mobile, iPad/Tablet, Laptop/Desktop)](.planning/phases/45/45-PLAN.md)
- [x] [Plan 45.4: Plain Everyday Language Overhaul Across All Settings & Site Copy](.planning/phases/45/45-PLAN.md)
- [x] [Plan 45.5: Automated Verification & Responsive Layout Testing](.planning/phases/45/45-PLAN.md)

---

### Phase 46: Segmented Pill Rail Navigation, Clean Slate Sub-Menu & Zero-Friction Autosave UX
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Replace camouflaged settings sub-menu tabs with a distinct recessed segmented pill rail (Linear/Raycast style) and elevated active pills; arrange score filters in an ascending ladder (`ALL` -> `75%+ Strong` -> `85%+ Top`); provide an in-page Reset sub-menu with 3 clear blast-radius options (Clear Opportunities, Reset Resume & Search while preserving applied applications, and Full Factory Reset with API key wipe); purge redundant manual save and scan buttons in Settings and Profile headers in favor of zero-friction debounced autosave indicators; and provide full ARIA accessibility, arrow-key navigation, and deep-linking URL hash sync.

**Plans:**
- [x] [Plan 46.1: HTML Structure, Segmented Pill Rail & Header Hierarchy](.planning/phases/46/46-PLAN.md)
- [x] [Plan 46.2: Dual-Theme Segmented Pill Rail Styling](.planning/phases/46/46-PLAN.md)
- [x] [Plan 46.3: Client Logic, Keyboard Nav, Deep Linking & Reset Actions](.planning/phases/46/46-PLAN.md)
- [x] [Plan 46.4: Backend Reset Route Implementation](.planning/phases/46/46-PLAN.md)
- [x] [Plan 46.5: Verification & Automated Test Suite](.planning/phases/46/46-PLAN.md)

---

### Phase 47: Settings UX Polish, Top Nav Sub-Menus, Responsive Layouts & Setup Wizard AI Key
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Eliminate the sticky active border bug on the first settings pill and rebrand to professional standard `Job & Location`; expose all 5 settings sub-menus in the top navigation dropdown and mobile drawer for instant 1-click subtab navigation; optimize mobile and tablet viewports for smooth touch interactions; convert Setup Wizard to height-contained flex layout with pinned footer action buttons so buttons never overflow off screen; integrate an AI Engine API key connection step into Setup Wizard so scanning works out of the box; and unify scheduler presets between Wizard and Settings.

**Plans:**
- [x] [Plan 47.1: Pill Active State Fix, Rebranding & CSS Isolation](.planning/phases/47/47-PLAN.md)
- [x] [Plan 47.2: Top Navbar Settings Dropdown & Mobile Drawer Sub-Menu Expansion](.planning/phases/47/47-PLAN.md)
- [x] [Plan 47.3: Setup Wizard Viewport Height Containment & Sticky Footer](.planning/phases/47/47-PLAN.md)
- [x] [Plan 47.4: Setup Wizard AI Key Step & Scheduler Parity](.planning/phases/47/47-PLAN.md)
- [x] [Plan 47.5: Mobile & Tablet Settings Page UX Polish & Verification](.planning/phases/47/47-PLAN.md)

---

### Phase 48: Setup Wizard AI-First Flow Reordering & Dynamic Resume Role Extraction
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Reorder the Setup Wizard into an AI-First onboarding sequence (Step 1: AI Engine Connection -> Step 2: Resume Baseline Upload -> Step 3: Target Roles & Locations -> Step 4: Scan Schedule -> Step 5: Review & Start Finding Jobs) so that when candidates upload their resume, their connected AI model directly parses their experience with real multimodal intelligence. Remove synthetic canned role archetypes from market role discovery to reflect authentic work history without generic filler.

**Plans:**
- [x] [Plan 48.1: Setup Wizard HTML Reordering (AI-First 5-Step Architecture)](.planning/phases/48/48-PLAN.md)
- [x] [Plan 48.2: Setup Wizard Client Logic & State Synchronization](.planning/phases/48/48-PLAN.md)
- [x] [Plan 48.3: Authentic Resume Role Extraction & Purge of Canned Archetypes](.planning/phases/48/48-PLAN.md)
- [x] [Plan 48.4: Verification & Automated Test Suite](.planning/phases/48/48-PLAN.md)

---

### Phase 49: Opportunity & Application Sorting by Scanned Time & Scan Insights Execution Timestamps
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Add "Scanned Time" (newest first) sorting option to both Opportunities and My Applications sorting dropdowns, backed by end-to-end database persistence in SQLite and pipeline scoring. Add dedicated Scan Start Time, Scan End Time, and Duration execution metrics to the Scan Insights & Logs modal backed by `/api/pipeline/status`.

**Plans:**
- [x] [Plan 49.1: Scanned Time Sorting in Opportunities & My Applications UI & Logic](.planning/phases/49/49-PLAN.md)
- [x] [Plan 49.2: Backend Persistence & Route Synchronization for Scanned Timestamps](.planning/phases/49/49-PLAN.md)
- [x] [Plan 49.3: Scan Insights & Logs Scan Start Time, End Time & Duration Display](.planning/phases/49/49-PLAN.md)
- [x] [Plan 49.4: Automated Test Suite & Regression Verification](.planning/phases/49/49-PLAN.md)


---

### Phase 50: Scan Yield Funnel Diagnostics & Strict Role-Relevance Precision
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Explain per-gate why listings are dropped (2795 examined -> 16 qualified), eliminate off-role qualifiers (power engineer, data administrator, data engineer, financial data analyst) with a phrase-aware relevance engine, calibrate thin-posting scoring, expand default commute radius to 50 km, and fix ingestion hygiene (HTML entities, reposts).

**Plans:**
- [x] [Plan 50.1: Per-Gate Funnel Diagnostics](.planning/phases/50/50-PLAN.md)
- [x] [Plan 50.2: Phrase-Aware Role Relevance Engine](.planning/phases/50/50-PLAN.md)
- [x] [Plan 50.3: Scoring Calibration & LLM Coverage](.planning/phases/50/50-PLAN.md)
- [x] [Plan 50.4: Ingestion Hygiene](.planning/phases/50/50-PLAN.md)
- [x] [Plan 50.5: Tests & Regression](.planning/phases/50/50-PLAN.md)

---

### Phase 51: High-Yield AI Prompt Optimization & Real-World Job Hunt Calibration
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Modernize all AI prompts and scoring heuristics to adopt a real-world, high-yield job seeker perspective: stop AI hallucination on sparse/brief postings, grant favorable scores (75–85%) for core foundational skill matches while treating long requirement lists as HR wishlists, remove puritanical "zero-fabrication" constraints in resume tailoring and cover letters to enable confident transferable skill bridging and ATS optimization while preserving core factual anchors, craft high-converting recruiter cold emails, and calibrate the scoring pipeline for maximum opportunity yield.

**Plans:**
- [x] [Plan 51.1: Job Scoring Prompt Modernization (Advocate Mindset, Wishlist Realism & Sparse Data Grace)](.planning/phases/51/51-PLAN.md)
- [x] [Plan 51.2: High-Impact Adaptive Resume & Cover Letter Tailoring Engine](.planning/phases/51/51-PLAN.md)
- [x] [Plan 51.3: Recruiter Outreach & Cold Email Prompt Optimization](.planning/phases/51/51-PLAN.md)
- [x] [Plan 51.4: Pipeline Scoring Heuristics & Sparse Data Yield Calibration](.planning/phases/51/51-PLAN.md)
- [x] [Plan 51.5: Verification & Comprehensive Automated Test Suite](.planning/phases/51/51-PLAN.md)

---

### Phase 52: Business-Hours Freshness Window Ceiling & Hierarchical Geo-Inference Fallback Ladder
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Eliminate false job rejections and recover active opportunities by implementing a Business-Hours Freshness Window Ceiling (expanding N-hour preferences back to the previous day's opening business hours at 08:00 AM) and a 5-Level Hierarchical Geo-Inference Fallback Ladder (Exact Municipal GPS -> Metro Clusters -> Regional/Province -> Board Jurisdiction -> Remote Board Provenance).

**Plans:**
- [x] [Plan 52.1: Business-Hours Freshness Window Ceiling Engine](.planning/phases/52/52-PLAN.md)
- [x] [Plan 52.2: Hierarchical Geo-Inference Fallback Ladder Engine](.planning/phases/52/52-PLAN.md)
- [x] [Plan 52.3: Integration into Scoring Pipeline & Location Gate](.planning/phases/52/52-PLAN.md)
- [x] [Plan 52.4: Verification & Automated Test Suite](.planning/phases/52/52-PLAN.md)

---

### Phase 53: Strict Physical Commute Isolation & Conditioned Geo-Ladder Fallback
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Prevent out-of-province/out-of-radius on-site and hybrid positions (e.g. Calgary AB, Laval QC for Toronto candidate) from falsely qualifying via board jurisdiction, ensuring Level 1 GPS strictly isolates physical municipal commute bounds while preserving fallbacks for genuinely missing/unspecified locations and nationwide remote roles.

**Plans:**
- [x] [Plan 53.1: Conditioned Geo-Ladder Fallback in geo-helper.js](.planning/phases/53/53-PLAN.md)
- [x] [Plan 53.2: Scoring & Location Gate Harmonization](.planning/phases/53/53-PLAN.md)
- [x] [Plan 53.3: Verification Suite](.planning/phases/53/53-PLAN.md)

---

### Phase 54: Universal Multi-Country Engine & Global Career Matching Architecture
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Eliminate all geographic, role, seniority, and country-specific hardcoding across the application, ensuring seamless support for all 18 countries in the Settings dropdown, all global career disciplines, all seniority levels, and all workplace arrangements.

**Plans:**
- [x] [Plan 54.1: Universal Geographic Hierarchy & Dynamic Multi-Country Engine](.planning/phases/54/54-PLAN.md)
- [x] [Plan 54.2: Universal Agnostic Role & Career Discipline Matching](.planning/phases/54/54-PLAN.md)
- [x] [Plan 54.3: Ingestion Builders & UI Scope Synchronization](.planning/phases/54/54-PLAN.md)
- [x] [Plan 54.4: Verification Suite](.planning/phases/54/54-PLAN.md)
---

### Phase 55: Global Missing Setup Warning Banner & Real-Time Qualified Job Hydration Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Display the setup warning banner across all tabs/pages if and only if required scan criteria (Job Roles, Target Locations, Country Scope, AI Key) are missing, hiding it completely once setup is satisfied. (2) Resolve the Opportunities page job deck hydration so qualified opportunities render immediately in real time as they appear in Scan Insights and logs.

**Plans:**
- [x] [Plan 55.1: Global Missing Setup Warning Banner](.planning/phases/55/55-PLAN.md)
- [x] [Plan 55.2: Fix ReferenceError in geo-helper.js & Guard Micro-Batch Execution](.planning/phases/55/55-PLAN.md)
- [x] [Plan 55.3: Real-Time Qualified Job Hydration & Opportunities Page Rendering](.planning/phases/55/55-PLAN.md)
- [x] [Plan 55.4: Automated Test Suite & Regression Verification](.planning/phases/55/55-PLAN.md)
---

### Phase 56: Environment & AI Key Detection for Missing Setup Warning Banner
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** Ensure the missing setup warning banner is strictly and cleanly hidden when all requirements are met (roles, locations, country scope, and AI key), including when keys are loaded via Docker container environment variables or server process.env.

**Plans:**
- [x] [Plan 56.1: Backend /api/env process.env Synchronization](.planning/phases/56/56-PLAN.md)
- [x] [Plan 56.2: Frontend Status & Settings LLM Key Detection Synchronization](.planning/phases/56/56-PLAN.md)
- [x] [Plan 56.3: Verification Suite & Container Reload](.planning/phases/56/56-PLAN.md)
---

### Phase 57: Unified Single Warning Banner with Dynamic Missing Field Itemization
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Guarantee that the setup warning banner is displayed exactly once (eliminate redundant duplicate banners on Settings and Opportunities pages). (2) Dynamically itemize and display the exact missing fields required for scanning (job titles, target locations, country scope, or AI API key) so the user knows exactly what needs to be filled in.

**Plans:**
- [x] [Plan 57.1: Deduplicate Setup Banners in public/index.html](.planning/phases/57/57-PLAN.md)
- [x] [Plan 57.2: Dynamic Missing Field Itemization Engine](.planning/phases/57/57-PLAN.md)
- [x] [Plan 57.3: Automated Test Suite & Regression Verification](.planning/phases/57/57-PLAN.md)
---

### Phase 58: Remote Role Country Restriction Guard, Live Hydration, Modal Overflow & FOUC Elimination
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Guard remote job evaluation against out-of-country restrictions (e.g. US-only postings on Himalayas/Jobicy qualifying for Canadian candidates). (2) Fix TypeError in renderScanDiagnostics so live scan streaming hydration and post-scan completion immediately render qualified opportunities and badges without requiring a manual browser refresh. (3) Fix Scan Diagnostics modal viewport overflow and resolve start time, end time, and duration showing "—". (4) Eliminate setup warning banner flash-on-reload (FOUC) caused by uninitialized data evaluation during cold-boot tab restoration.

**Plans:**
- [x] [Plan 58.1: Remote Role Country Restriction Guard in geo-helper.js](.planning/phases/58/58-PLAN.md)
- [x] [Plan 58.2: Fix Scan Diagnostics Object Parsing, Execution Timing & Live Hydration Pipeline](.planning/phases/58/58-PLAN.md)
- [x] [Plan 58.3: Fix Scan Modal Viewport Overflow & Layout Constraints](.planning/phases/58/58-PLAN.md)
- [x] [Plan 58.4: Eliminate Setup Warning Banner Flash-on-Reload (FOUC)](.planning/phases/58/58-PLAN.md)
- [x] [Plan 58.5: Automated Test Suite & Regression Verification](.planning/phases/58/58-PLAN.md)
---

### Phase 59: Zero-Flicker Live Scan Hydration & DOM Reconciliation Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Diagnose and eliminate continuous 1-second card deck flickering and re-rendering during active pipeline scans. (2) Fix the broken delta condition in `checkScanStatus` that compared total queue length to current scan yield, causing unconditional DOM wipes every 1000ms. (3) Implement DOM stability and reconciliation so unchanged cards remain stable without reflow, and entry animations only target newly streamed postings.

**Plans:**
- [x] [Plan 59.1: Fix Scan Yield Delta Tracking & Stop 1-Second Polling Thrash](.planning/phases/59/59-PLAN.md)
- [x] [Plan 59.2: Implement DOM Reconciliation & Zero-Flicker Card Deck Rendering](.planning/phases/59/59-PLAN.md)
- [x] [Plan 59.3: Automated Test Suite & Regression Verification](.planning/phases/59/59-PLAN.md)
---

### Phase 60: Unified High-Impact ATS Resume & Cover Letter Tailoring Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Synthesize Jobryt AI's universal multi-discipline tailoring engine with the structured 3-tier requirement mapping, formulaic executive summaries, and action-verb impact architectures from the Tailored Resume Generator skill. (2) Upgrade `prompts/resume-tailoring.txt` and `scripts/engine/tailor-engine.js` with dual-term ATS optimization (`SQL (Structured Query Language)`, `KPIs`), targeted 3-paragraph cover letter hooks, and strategic interview talking points. (3) Verify 100% backward compatibility and factual grounding across all careers.

**Plans:**
- [x] [Plan 60.1: Upgrade `prompts/resume-tailoring.txt` with Union Specification](.planning/phases/60/60-PLAN.md)
- [x] [Plan 60.2: Synchronize `scripts/engine/tailor-engine.js` with the Unified Engine](.planning/phases/60/60-PLAN.md)
- [x] [Plan 60.3: Automated Test Suite & Regression Verification](.planning/phases/60/60-PLAN.md)
---

### Phase 61: Apply & Tailor PDF Modal Popup Fix & Client-Side Pipeline Resiliency
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Fix `SyntaxError: Unexpected token 'catch'` in `public/js/applied.js` that caused client script crashes and prevented modal handling. (2) Harden `applyToJob` in `public/js/opportunities.js` so button spinner always resets in `finally` and modal explicitly toggles `hidden` and `flex`. (3) Verify empirical browser rendering of the "Tailored Package Ready!" modal and automated regression coverage.

**Plans:**
- [x] [Plan 61.1: Syntax & Modal State Resiliency in `applied.js`, `opportunities.js` and `index.html`](.planning/phases/61/61-PLAN.md)
- [x] [Plan 61.2: Guarded Telegram Status and Exception Resilience](.planning/phases/61/61-PLAN.md)
- [x] [Plan 61.3: Automated Test Suite & Empirical Browser Verification](.planning/phases/61/61-PLAN.md)
---

### Phase 62: Top-Tier Hiring-Manager Resume Tailoring Engine (Adaptive Title, Tailored Experience Bullets & Dynamic Skill Prioritization)
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Fix static header subtitle in `generate-resume-pdf.js` so it dynamically renders the tailored target role (e.g. Senior Data Solutions Consultant, Power BI Consultant). (2) Upgrade `prompts/resume-tailoring.txt` and `tailor-engine.js` to dynamically curate verified skills and tailor/re-order experience bullet points around Priority 1 requirements while strictly preserving background-check facts (companies, dates). (3) Provide intelligent keyword-ranked fallback for bullet selection and skill curation.

**Plans:**
- [x] [Plan 62.1: Upgrade `prompts/resume-tailoring.txt` with Adaptive Title, Skill Curation & Experience Bullet Optimization](.planning/phases/62/62-PLAN.md)
- [x] [Plan 62.2: Upgrade `scripts/engine/tailor-engine.js` & `generate-resume-pdf.js` with Dynamic Title, Skills, and Bullet Integration](.planning/phases/62/62-PLAN.md)
- [x] [Plan 62.3: Automated Test Suite & Multi-Role Hiring-Manager Verification](.planning/phases/62/62-PLAN.md)
---

### Phase 63: Zero-Drop Skill Curation, Acronym/Subset Bridging & Anti-AI Humanized Tailoring Engine
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Ensure 100% of candidate's verified skills are preserved across all categories (zero skills dropped or truncated). (2) Dynamically sort skills within each category so JD-matching skills are front-loaded, and order categories by role relevance. (3) Bridge shortform/acronyms to JD full forms (e.g. `AML` ↔ `Anti-Money Laundering (AML)`, `ETL` ↔ `Extract, Transform, Load (ETL)`) and surface subset skills mentioned in JDs that map to verified responsibilities. (4) Humanize tailored resume copy, removing all generic AI buzzwords ("spearheaded", "orchestrated", "testament", "delve", "seamlessly", "tapestry") in favor of authentic, grounded practitioner voice across all roles, levels, work types, and domains.

**Plans:**
- [x] [Plan 63.1: Upgrade `prompts/resume-tailoring.txt` with Zero-Drop, Acronym Alignment, Subset Bridging & Anti-AI Directives](.planning/phases/63/63-PLAN.md)
- [x] [Plan 63.2: Upgrade `scripts/engine/tailor-engine.js` with Multi-Category Zero-Drop Architecture, Acronym Bridging & Humanized Fallbacks](.planning/phases/63/63-PLAN.md)
- [x] [Plan 63.3: Automated Test Suite & Multi-Role Verification](.planning/phases/63/63-PLAN.md)
---

### Phase 64: Empirical ATS Engine Optimization (Exact Title Lock, Seniority Guard, DOCX/PDF Dual-Engine & Multi-Stage Validation)
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Implement 10.6x exact job title matching guarded by candidate seniority scope (verified titles take precedence over chronological years, with adaptive bridging for extreme divergences). (2) Calibrate keyword density to the 25–35 exact-match sweet spot across Summary, Skills, and Experience. (3) Implement lightweight structured resume persistence (`resume.json`) and a high-fidelity Word (.docx) generation engine alongside PDF. (4) Upgrade the Apply modal with a format download selector (defaulting to Word .docx as recommended for ATS). (5) Implement multi-stage validation and detailed Fit/Gap evaluation for custom job postings on "Tailor Any Job". (6) Maintain universal multi-domain design across Tech, Healthcare, Finance, Commercial, Operations, and Trades.

**Plans:**
- [x] [Plan 64.1: Upgrade `prompts/resume-tailoring.txt` with Seniority Scope Guard, Exact Title Lock & Keyword Density Rules](.planning/phases/64/64-PLAN.md)
- [x] [Plan 64.2: Lightweight Structured Resume Persistence & Word (.docx) Resume Generator](.planning/phases/64/64-PLAN.md)
- [x] [Plan 64.3: "Tailor Any Job" Multi-Stage Validation & In-Depth Fit/Gap Evaluation](.planning/phases/64/64-PLAN.md)
- [x] [Plan 64.4: Dual-Format Modal Download Dropdown (Word .docx vs PDF)](.planning/phases/64/64-PLAN.md)
- [x] [Plan 64.5: Automated Test Suite & Multi-Domain Regression Verification](.planning/phases/64/64-PLAN.md)
---

### Phase 65: AI Key Detection & Zero-Delay Instant UI Hydration
**Status:** ✅ Complete (Milestone v1.2)
**Objective:** (1) Fix false "Missing: AI API key" warning banner by persisting AI credentials across browser `localStorage`, durable volume `data/config/settings.json`, and environment variables. (2) Boot-hydrate `process.env` from `settings.json` on server startup so Docker restarts never wipe keys. (3) Update `server.js` `/api/status` to recognize keys from ALL providers (Gemini, OpenAI, Claude, Groq, DeepSeek, OpenRouter). (4) Fix the hyphen bug in `hasConnectedAiKey()` and dynamically synchronize the `#llm-active-status-badge`. (5) Implement instant zero-delay refresh UX: render existing opportunity cards immediately (0ms) from `localStorage` without skeleton flash or layout jumps, with graceful SWR background revalidation. (6) Add asset cache-busting to prevent browser caching of stale scripts.

**Plans:**
- [x] [Plan 65.1: Multi-Layer AI Key Persistence & Dynamic Status Synchronization](.planning/phases/65/65-PLAN.md)
- [x] [Plan 65.2: Backend Multi-Provider Key Resolution in `server.js` & `llm-provider.js`](.planning/phases/65/65-PLAN.md)
- [x] [Plan 65.3: Instant Zero-Delay Pre-Hydration Engine (0ms Refresh UX)](.planning/phases/65/65-PLAN.md)
- [x] [Plan 65.4: Asset Cache-Busting & Clean Script Loading](.planning/phases/65/65-PLAN.md)
- [x] [Plan 65.5: Automated Test Suite & Multi-Scenario Verification](.planning/phases/65/65-PLAN.md)
---

### Phase 66: Rigorous Zero-Fabrication Tailoring Engine & Interactive Gap-Resolution Contract
**Status:** ✅ Completed (2026-10-21)
**Objective:** (1) Upgrade `prompts/resume-tailoring.txt` with rigorous non-negotiable truth rules, injected precomputed inputs (`{{GUARDED_TITLE}}`, `{{YEARS_EXPERIENCE}}`, `{{CONFIRMED_ADDITIONS_JSON}}`), locked historical facts, and zero-inventory metric discipline. (2) Upgrade `tailor-engine.js` and `llm-provider.js` to parse and persist `core_competencies`, `unmatched_requirements`, `suggested_skills_to_confirm`, and `metric_questions`. (3) Render `core_competencies` at-a-glance section in PDF and Word (.docx). (4) Expose interactive gap resolution, adjacent skill confirmations, and metric questions in the UI. (5) Full automated test coverage and regressions.

**Plans:**
- [x] [Plan 66.1: Prompt Specification & Dynamic Variable Injection Engine](.planning/phases/66/66-PLAN.md)
- [x] [Plan 66.2: Tailoring Engine Truth Enforcers & Gap Schema Persistence](.planning/phases/66/66-PLAN.md)
- [x] [Plan 66.3: Core Competencies Rendering in PDF & Word (.docx)](.planning/phases/66/66-PLAN.md)
- [x] [Plan 66.4: Interactive Gap Resolution & Metric Ingestion in UI](.planning/phases/66/66-PLAN.md)
- [x] [Plan 66.5: Automated Test Suite & Multi-Domain Regression Verification](.planning/phases/66/66-PLAN.md)
---

### Phase 67: Multi-Format Resume Parser & Word (.docx) Ingestion Engine
**Status:** ✅ Completed (2026-10-21)
**Objective:** (1) Enable industrial-grade `.docx` text extraction via `mammoth` with hardened OpenXML fallback in `extractTextFromFile`. (2) Integrate `.docx` support into `POST /api/profile/upload-resume` and `validateResumeDocument`. (3) Optimize local resilient parser (`extractResumeLocallyFromText`) and LLM parser (`resume-to-profile.js`) for Word documents. (4) Polish UI file upload handling and error prompts. (5) Build comprehensive automated test suite with `.docx` fixtures and zero regressions.

**Plans:**
- [x] [Plan 67.1: Unified Document Text Extractor (`extractTextFromFile`)](.planning/phases/67/67-PLAN.md)
- [x] [Plan 67.2: Resume Ingestion Route & Parser Integration](.planning/phases/67/67-PLAN.md)
- [x] [Plan 67.3: Local Extractor Enhancement for Word Documents](.planning/phases/67/67-PLAN.md)
- [x] [Plan 67.4: UI & Client-Side Ingestion Polish](.planning/phases/67/67-PLAN.md)
---

### Phase 68: Interactive Fit Summary, Prominent Gap Analysis & Modal Layout Overhaul
**Status:** ✅ Completed (2026-10-21)
**Objective:** (1) Overhaul `applied-confirm-modal` layout to eliminate vertical clipping and text squishing with a dedicated scrollable body container. (2) Introduce a first-class Segmented Tab Controller (`Fit & Gap Analysis` vs `Tailored Cover Letter`). (3) Display a comprehensive Fit Summary: Match Score badge, ATS Keyword Alignment %, Key Matching Strengths, and Verified Core Competencies. (4) Render a prominent Gap Analysis card with clear Unmatched Requirements, interactive Adjacent Skill Confirmations, and Quantified Metric Prompts. (5) Full automated testing and regressions.

**Plans:**
- [x] [Plan 68.1: Modal Container Overhaul & Scroll Architecture](.planning/phases/68/68-PLAN.md)
- [x] [Plan 68.2: First-Class Fit Summary & Prominent Gap Analysis UI](.planning/phases/68/68-PLAN.md)
- [x] [Plan 68.3: Client-Side Telemetry & Tab Controller Logic](.planning/phases/68/68-PLAN.md)
- [x] [Plan 68.4: Automated Testing & Browser Verification](.planning/phases/68/68-PLAN.md)
---

### Phase 69: Universal Multi-Career Prompt Calibration, Bullet Source-Ref Engine & Strict Truth Invariants
**Status:** ✅ Completed (2026-10-21)
**Objective:** (1) Implement universal, multi-career production prompt in `prompts/resume-tailoring.txt` with generic placeholders (`{{role}}`, `{{seniority}}`, `{{country}}`, `{{specialty}}`) and multi-industry examples (Healthcare, Engineering, Finance, Operations, Tech), Fit Assessment (`fit_level`, `fit_note`), provenance-tracked structured bullets (`source_refs`), locked employment facts with `role_descriptor`, verbatim skill qualifiers, and anti-boilerplate rules. (2) Calibrate `tailor-engine.js` to eliminate all hardcoded tech/data fallbacks, normalize structured object bullets and legacy string arrays, preserve provenance, scrub accidental employer mentions from resumes, and record fit level telemetry. (3) Upgrade PDF and Word (.docx) resume generators to safely render structured bullets, role descriptors, and headline keywords. (4) Expose fit level and note telemetry in UI modal. (5) Build multi-domain automated test suite and regression verification.

**Plans:**
- [x] [Plan 69.1: Multi-Domain Prompt Specification Integration & Invariant Enforcement](.planning/phases/69/69-PLAN.md)
- [x] [Plan 69.2: Domain-Agnostic Tailoring Engine & Provenance Pipeline](.planning/phases/69/69-PLAN.md)
- [x] [Plan 69.3: Document Generators Structured Bullet & Role Descriptor Rendering](.planning/phases/69/69-PLAN.md)
- [x] [Plan 69.4: UI Fit Level & Telemetry Hydration](.planning/phases/69/69-PLAN.md)
- [x] [Plan 69.5: Multi-Domain Automated Testing Suite & Regression Verification](.planning/phases/69/69-PLAN.md)

### Phase 70: Truth-Locked Resume and Cover Letter Tailoring Pipeline
**Status:** ✅ Completed (2026-10-22)
**Objective:** Upgrade existing resume and cover letter tailoring pipeline to truth-locked design: update original files in place (no migrations, no parallel v2 folders); clean `master-profile.json` directly (stable position `id`, `role_descriptor`, verbatim qualifiers, clean punctuation); implement multi-factor cache key (`buildCacheKey`); deploy deterministic guards (seniority regex boundaries, qualifier reconciliation, employer body scrubber); introduce post-parse validator with 1 repair retry and `needs_review` flag; update DOCX and PDF generators; add candidate confirmation store; and integrate 46 validator tests into `npm test`.

**Plans:**
- [x] [Plan 70.1: In-Place Profile Cleanup & Multi-Factor Cache Key](.planning/phases/70/70-PLAN.md)
- [x] [Plan 70.2: Prompt Specification, Schema v2 & Deterministic Guards](.planning/phases/70/70-PLAN.md)
- [x] [Plan 70.3: Post-Parse Validator & One Repair Retry](.planning/phases/70/70-PLAN.md)
- [x] [Plan 70.4: Document Generators (DOCX & PDF)](.planning/phases/70/70-PLAN.md)
- [x] [Plan 70.5: Candidate Confirmation Flow & Fit Gate](.planning/phases/70/70-PLAN.md)
- [x] [Plan 70.6: Comprehensive Test Suite & Acceptance](.planning/phases/70/70-PLAN.md)
---

### Phase 71: Tailoring Engine v3 — Job Brief, Evidence Selection, Honest ATS Scoring & Prompt Rewrite
**Status:** ✅ Completed (2026-10-24)
**Research:** [71-RESEARCH.md](.planning/phases/71/71-RESEARCH.md)
**Summary:** [71-SUMMARY.md](.planning/phases/71/71-SUMMARY.md)
**Objective:** Fix the root causes of identical resumes: (R1) the JD/title/company never reach the LLM (argument-key mismatch in `buildDynamicGenerationPrompt`), (R2) profile-copy output, (R3) meaningless TF-IDF ATS score, (R4) untrusted `fit_level`, (R5) single mega-call on small models. Deliver a local-first pipeline: JD Analyzer -> Term Matcher -> Evidence Selector -> 1 LLM rewrite call (slim schema, new universal prompt) -> deterministic Assembler -> hardened Validator + honest ATS Scorer v3 -> max 1 targeted repair. Includes the old Phase 71 validator rules (outcome/intensifier/level inflation, banned phrases, hygiene, first-person, dual signature). Universal across careers; zero hardcoded roles/skills.

**Plans:**
- [x] [Wave 0: Hotfix JD injection + LLM options plumbing](.planning/phases/71/71-PLAN.md)
- [x] [Wave 1: JD Analyzer (`jd-analyzer.js`)](.planning/phases/71/71-PLAN.md)
- [x] [Wave 2: Term Matcher + Evidence Selector](.planning/phases/71/71-PLAN.md)
- [x] [Wave 3: ATS Scorer v3 + derived `fit_level`](.planning/phases/71/71-PLAN.md)
- [x] [Wave 4: Prompt v3, Assembler, Engine refactor, Validator hardening, Repair loop](.planning/phases/71/71-PLAN.md)
---

### Phase 72: Document Fidelity, Persona x JD Benchmark & Iteration Gate
**Status:** ✅ Completed (2026-10-24)
**Summary:** [72-SUMMARY.md](.planning/phases/72/72-SUMMARY.md)
**Objective:** (1) Remove letter-spacing and other ATS-hostile output from PDF/DOCX; JD-ordered Key Skills block; parse round-trip tests. (2) Persona x JD matrix (>= 10 cross-domain personas x >= 3 JDs: varied seniority, work type, location, JD quality) with quantitative gates (validator, truth-lock, ATS vs ceiling, fit label, differentiation, documents, no-LLM fallback). (3) Live iteration loop: fix and re-run until two consecutive green live runs. (4) UI ATS report (matched / adjacent / missing, ceiling).

**Plans:**
- [x] [Wave 5: Document generators + parse round-trip](.planning/phases/72/72-PLAN.md)
- [x] [Wave 6: Matrix benchmark, live iteration loop, UI report](.planning/phases/72/72-PLAN.md)
---

### Phase 73: Tailoring Modal UX Overhaul, Clean Keyphrase Hygiene & Live Re-Tailoring Pipeline
**Status:** ✅ Complete (2026-10-24)
**Summary:** [73-SUMMARY.md](.planning/phases/73/73-SUMMARY.md)
**Objective:** (1) Fix [object Object] bug and sanitize JD keyphrase extraction to eliminate noisy trailing n-grams/connectors. (2) Re-architect tailoring modal into an intuitive, no-scroll UX with unified score status, sticky action bar, and clean tabbed navigation. (3) Connect adjacent skill confirmation to `confirmed-additions` store and live re-tailoring pipeline, dynamically updating candidate resume, ATS score, and generated PDF/DOCX documents in real time.

**Plans:**
- [x] [Plan 73.1: Clean Keyphrase Hygiene & [object Object] Resolution](.planning/phases/73/73-PLAN.md)
- [x] [Plan 73.2: Live Re-Tailoring Pipeline & Document Regeneration](.planning/phases/73/73-PLAN.md)
- [x] [Plan 73.3: Simplified No-Scroll Modal UX & Interactive Confirmations](.planning/phases/73/73-PLAN.md)
---

### Phase 74: Universal Keyphrase Token Hygiene, Deduplicated Skill Lists & Light-Theme Visual Polish
**Status:** ✅ Completed
**Plan:** [74-PLAN.md](.planning/phases/74/74-PLAN.md)
**Objective:** (1) Explain and unify discrepant skill lists between Boost Your Match and ATS Breakdown into a single source of truth. (2) Prevent HTML tag run-together and sliding-window n-gram bleed (`Desktop Power BI Service`, `Power BI Service DAX`, `understand business`, `con`). (3) Suppress redundant composite skills when candidate already has core skills verified. (4) Comprehensive light-mode CSS overhaul for the tailoring modal and all surface cards.

**Plans:**
- [x] [Plan 74.1: Universal Keyphrase Token Hygiene & Boundary Guard](.planning/phases/74/74-PLAN.md)
- [x] [Plan 74.2: Single Source of Truth for Adjacent Skills & Redundancy Suppression](.planning/phases/74/74-PLAN.md)
- [x] [Plan 74.3: Comprehensive Light-Theme Visual Polish](.planning/phases/74/74-PLAN.md)
- [x] [Plan 74.4: Full Regression & Verification](.planning/phases/74/74-PLAN.md)
---

### Phase 75: High-Precision Competency Extraction, Role-Relevant Gap Validation & Non-Skill Elimination
**Status:** ✅ Completed
**Plan:** [75-PLAN.md](.planning/phases/75/75-PLAN.md)
**Objective:** (1) Stop extracting target role titles as candidate skills. (2) Filter everyday conversational words/verbs (`companies`, `part`, `conversations`, `send`), seniority modifiers (`senior`, `junior`), broad isolated category nouns (`data`), and soft buzzwords (`clear thinking`). (3) Implement semantic competency validator `isLegitimateCompetency` to ensure adjacent and missing gap lists contain only genuine, role-relevant skills.

**Plans:**
- [x] [Plan 75.1: Non-Skill & Everyday Noise Elimination in JD Analyzer](.planning/phases/75/75-PLAN.md)
- [x] [Plan 75.2: Role-Relevant Competency Validator & Strict Matcher Guard](.planning/phases/75/75-PLAN.md)
- [x] [Plan 75.3: UI Presentation & Interactive Confirmation Polish](.planning/phases/75/75-PLAN.md)
- [x] [Plan 75.4: Comprehensive Market-Wide Regression & Verification](.planning/phases/75/75-PLAN.md)
---

### Phase 76: AI-Assisted Semantic Competency Extraction & Pure Requirement Gating
**Status:** ✅ Completed
**Plan:** [76-PLAN.md](.planning/phases/76/76-PLAN.md)
**Objective:** Replace noisy n-gram text slicing with an intelligent, section-isolated semantic competency extraction architecture. (1) Use fast LLM extraction when an API key is available to extract strictly authentic skills, tools, domain credentials, and technical proficiencies from the posting. (2) Strictly isolate skill extraction to explicit requirement sections (`Qualifications`, `Requirements`, `Skills`, `What you bring`), never extracting from marketing boilerplate, "About us", "What you get", or company overviews. (3) Guarantee that gap items suggested to candidates are 100% legitimate, role-relevant competencies, eliminating sentence fragments (`become part`, `iconic Canadian symbol`, `varied stakeholders`, `scaled companies`). (4) Clear stale tailored cache records so existing postings re-run through the new extraction engine.

**Plans:**
- [x] [Plan 76.1: Semantic Section Boundary Gate & Strict Boilerplate Isolation](.planning/phases/76/76-PLAN.md)
- [x] [Plan 76.2: AI-Assisted Semantic Skill Extractor with Resilient Fallback](.planning/phases/76/76-PLAN.md)
- [x] [Plan 76.3: Tailored Cache Migration & Pure UI Gap Presentation](.planning/phases/76/76-PLAN.md)
- [x] [Plan 76.4: Full Verification on Real-World Air Canada & Syntrace Postings](.planning/phases/76/76-PLAN.md)
---

### Phase 77: Universal Authentic Job Ingestion, Location Skill Immunity & Grounded Competency Integration
**Status:** ✅ Completed
**Plan:** [77-PLAN.md](.planning/phases/77/77-PLAN.md)
**Objective:** (1) Fix cross-source scraper URL collision (fence `fetchLinkedInJobDetails` to LinkedIn URLs and add native Canada Job Bank parser). (2) Enforce strict location immunity in `isLegitimateCompetency` and `extractKeyphrases` so cities/locations never become competencies. (3) Enable seamless zero-fabrication integration of confirmed competencies into skills categories, relevant responsibility phrases, and tailored cover letters. (4) Invalidate corrupted cache records and sanitize confirmed additions store.

**Plans:**
- [x] [Plan 77.1: Cross-Source Scraper Isolation & Authentic Job Bank Parsing](.planning/phases/77/77-PLAN.md)
- [x] [Plan 77.2: Universal Location Immunity & Non-Competency Barrier](.planning/phases/77/77-PLAN.md)
- [x] [Plan 77.3: Grounded Zero-Fabrication Competency Integration Engine](.planning/phases/77/77-PLAN.md)
- [x] [Plan 77.4: Verification with Real Snappay Job Bank Posting & Full Regression](.planning/phases/77/77-PLAN.md)
---

### Phase 78: Full-Depth JD Ingestion, Target-Role-Aligned Requirement Extraction & Human-in-the-Loop Confirmation
**Status:** ✅ Complete
**Plan:** [78-PLAN.md](.planning/phases/78/78-PLAN.md)
**Objective:** (1) Implement full-depth JD fetching via public ATS APIs (Workday, Greenhouse, Lever, Ashby, Workable, SmartRecruiters) and Schema.org JSON-LD to eliminate truncated 2-sentence teaser snippets. (2) Replace noisy n-grams with target-role-aligned requirement extraction (`existing`, `supportedByResume`, `hardGap`), discarding conversational filler. (3) Upgrade the Tailoring Modal to provide a clean Human-in-the-Loop confirmation UI with 1-click addition of experience-evidenced skills, preserving JobRyt's zero-fabrication Truth-Lock validator.

**Plans:**
- [x] [Plan 78.1: Full-Depth Universal JD Fetcher](.planning/phases/78/78-PLAN.md)
- [x] [Plan 78.2: Target-Role-Aligned Requirement Extractor](.planning/phases/78/78-PLAN.md)
- [x] [Plan 78.3: Clean Human-in-the-Loop Confirmation UI & Zero-Fabrication Grounding](.planning/phases/78/78-PLAN.md)
---

### Phase 79: CareerOps-Grade Universal End-Link JD Retrieval, First-Response Efficiency, HTML Preservation & Pure Competency Extraction
**Status:** ✅ Complete (Milestone v1.2)
**Plan:** [79-PLAN.md](.planning/phases/79/79-PLAN.md)
**Summary:** [79-SUMMARY.md](.planning/phases/79/79-SUMMARY.md)
**Objective:** (1) First-Response Efficiency Gate: If initial board response contains rich, non-truncated JD (>= 800 chars, structured bullets), reuse immediately with 0 extra network calls. (2) CareerOps-Grade End-Link Resolution Ladder: When initial response is a teaser snippet (< 800 chars, truncated mid-word), unfurl aggregator tracking redirects (Adzuna, Indeed, etc.) to canonical employer URLs, then route through known zero-token ATS APIs (Workday CXS, Greenhouse, Lever, Ashby, SmartRecruiters, Workable, JobBank, LinkedIn, Schema.org JSON-LD, clean DOM) and persist the full JD in SQLite. (3) Structured HTML Preservation: Remove the 1,500-char truncation cap and single-space tag flattening in `node-logic.js`, converting markup to structured markdown up to 25,000 characters. (4) Pure Competency Extraction: Close section boundaries on all duties/culture headers, disconnect raw sliding n-grams (`atsReport.missing`) from modal gap lists, and eliminate generic conversational dictionary noise. (5) 20+ Diverse Jobs Matrix: Empirically verify across 20+ diverse real-world postings spanning tech, healthcare, finance, engineering, skilled trades, sales, and public sector.

**Plans:**
- [x] [Plan 79.1: CareerOps-Grade ATS Resolver & Deep End-Link Resolution Ladder](.planning/phases/79/79-PLAN.md)
- [x] [Plan 79.2: Structured HTML Bullet Preservation & Truncation Removal](.planning/phases/79/79-PLAN.md)
- [x] [Plan 79.3: Generalized Requirement Boundary Gating & Non-Skill Elimination](.planning/phases/79/79-PLAN.md)
- [x] [Plan 79.4: 20+ Diverse Jobs Matrix & CareerOps Intelligence Regression Suite](.planning/phases/79/79-PLAN.md)
---

### Phase 80: Tailored Resume Format Polish, Atomic Bullet Segmentation, Responsibility Competency Weaving & Clean Skill Categorization
**Status:** ✅ Complete
**Plan:** [80-PLAN.md](.planning/phases/80/80-PLAN.md)
**Summary:** [80-SUMMARY.md](.planning/phases/80/80-SUMMARY.md)
**Objective:** (1) Atomic Bullet Normalization & Segmentation: Eliminate single-bullet paragraph walls in Professional Experience by decomposing dense multi-sentence text into crisp, high-impact individual bullet points (3-6 per role) starting with strong action verbs. (2) Context-Aware Responsibility Competency Weaving: When a candidate confirms a competency via the tailoring modal (e.g. INDEX, DAX, Power Query, Financial Planning), intelligently and naturally integrate it into the semantically best-fitting experience responsibility bullet (e.g. modeling, reporting, querying, or planning) without fabricating metrics. (3) Elimination of "Key Focus:" and "Confirmed Additions:": Completely eradicate artificial labels "Key Focus:" and "Confirmed Additions:" / "Confirmed Competencies" from PDF, DOCX, and preview outputs, dynamically routing all confirmed and unmapped skills into their appropriate professional subskill categories (Excel & Reporting, BI & Visualization, SQL & Databases, etc.). (4) Universal Multi-Role & Multi-Market Parity: Ensure all segmentation, routing, and styling rules operate reliably across all job types with 100% Truth-Lock compliance.

**Plans:**
- [x] [Plan 80.1: Atomic Bullet Segmentation & Paragraph Normalization](.planning/phases/80/80-PLAN.md)
- [x] [Plan 80.2: Universal Subskill Classification & Elimination of "Key Focus:" / "Confirmed Additions:"](.planning/phases/80/80-PLAN.md)
- [x] [Plan 80.3: Context-Aware Responsibility Competency Integration & Multi-Domain Parity Verification](.planning/phases/80/80-PLAN.md)
---

### Phase 81: Sub-Token & Category Noise Elimination, Semantic Skill Deduplication, and Education Formatting Hygiene
**Status:** ✅ Complete
**Plan:** [81-PLAN.md](.planning/phases/81/81-PLAN.md)
**Summary:** [81-SUMMARY.md](.planning/phases/81/81-SUMMARY.md)
**Objective:** (1) Generic Sub-Token & Isolated Noun Gating: Expand `ISOLATED_CATEGORY_NOUNS`, `REQUIREMENT_STOPWORDS`, and `isLegitimateCompetency` to prevent isolated database, transformation, and programming category words from ever being extracted or prompted as standalone skills. (2) Constituent Sub-Token & Super-String Suppression: When a JD contains compound technical tools, suppress individual generic tokens. (3) Profile-Aware Subsumption & Gating: When classifying requirements, check if a candidate's existing skills already subsume or encompass the requirement. (4) Dynamic Category Consolidation & Duplicate Sibling Elimination. (5) Education Parsing Punctuation & Institution Hygiene.

**Plans:**
- [x] [Plan 81.1: Generic Sub-Token Elimination & Constituent Word Suppression](.planning/phases/81/81-PLAN.md)
- [x] [Plan 81.2: Profile-Aware Competency Subsumption & Redundancy Guard](.planning/phases/81/81-PLAN.md)
- [x] [Plan 81.3: Category Reconciliation & Duplicate Sibling Merging](.planning/phases/81/81-PLAN.md)
- [x] [Plan 81.4: Education Parsing Punctuation Hygiene & Profile State Sanitization](.planning/phases/81/81-PLAN.md)
- [x] [Plan 81.5: Empirical Verification & Regression Testing](.planning/phases/81/81-PLAN.md)
---

### Phase 82: Production-Grade Linguistic NLP Skill Gating, Modern Boilerplate Shielding, Context-Aware Competency Weaving & Autonomous Validation
**Status:** ✅ Complete
**Plan:** [82-PLAN.md](.planning/phases/82/82-PLAN.md)
**Summary:** [82-SUMMARY.md](.planning/phases/82/82-SUMMARY.md)
**Objective:** (1) Production-Grade Linguistic POS Skill Gating: Integrate the lightweight, local, zero-network NLP library `compromise` to accurately tag parts of speech. Automatically eliminate single-word adverbs (Technically), standalone adjectives (Effective), bare gerunds/verbs (Planning, Buying), conjunction fragments (Buying and, or 1 - 2 years), and numeric ranges (3-4) from ever being prompted as skill gaps or added to resume skills. (2) Universal Boilerplate, HR, EEO & AI-Disclosure Section Shielding: Isolate and exclude modern JD disclosure blocks (AI Use, Accommodations, Salary Transparency, Company Awards, EEO statements) from ATS scoring and gap analysis. (3) Context-Aware Competency Weaving & Profile Sanitization. (4) Autonomous Browser Validation Across Jobs.

**Plans:**
- [x] [Plan 82.1: Production-Grade Linguistic NLP Skill Gating via `compromise`](.planning/phases/82/82-PLAN.md)
- [x] [Plan 82.2: Modern Boilerplate, HR, EEO & AI-Disclosure Section Shielding](.planning/phases/82/82-PLAN.md)
- [x] [Plan 82.3: Context-Aware Competency Weaving & Clean Profile Routing](.planning/phases/82/82-PLAN.md)
- [x] [Plan 82.4: End-to-End Autonomous Browser Validation Across Jobs](.planning/phases/82/82-PLAN.md)
---

### Phase 83: Reverse-Engineered Intelligence Integration: Zero-Auth LinkedIn Guest Ingestion, Security Posting Guard, Factual Grounding Engine & PDF Text-Layer ATS Verifier
**Status:** ✅ Complete
**Plan:** [83-PLAN.md](.planning/phases/83/83-PLAN.md)
**Summary:** [83-SUMMARY.md](.planning/phases/83/83-SUMMARY.md)
**Objective:** Reverse-engineer key architectural innovations from `ai-job-search` and integrate them into `jobryt-ai`: (1) Zero-Auth LinkedIn Guest Scraper: Free, unauthenticated global job search & full job description ingestion using LinkedIn's public `jobs-guest` endpoints, operating across any city/country without API fees. (2) Deterministic Security Posting Guard: Comprehensive HTML and character sanitization that strips hidden CSS styles, invisible Unicode, Unicode tag characters (ASCII smuggling), and flags prompt injection instruction lines. (3) Two-Agent Drafter-Reviewer & Factual Grounding Engine: Ground all tailored bullet points and competencies against the Candidate's Master Profile, eliminating random non-skill confirmation prompts and bridging genuine gaps honestly. (4) PDF Text-Layer ATS Verifier & Layout Geometry Inspector: Mechanically verify generated resume PDFs using embedded text extraction for contact literals, ASCII date ranges, and reading order integrity. (5) Universal Multi-Country & 0-Hardcoding Compliance across 20+ countries.

**Plans:**
- [x] [Plan 83.1: Zero-Auth LinkedIn Guest API & Global Portal Scraper Engine](.planning/phases/83/83-PLAN.md)
- [x] [Plan 83.2: Deterministic Posting Guard & Anti-Injection Sanitizer](.planning/phases/83/83-PLAN.md)
- [x] [Plan 83.3: Two-Agent Drafter-Reviewer & Zero-Hallucination Factual Grounding Engine](.planning/phases/83/83-PLAN.md)
- [x] [Plan 83.4: PDF Text-Layer ATS Verifier & Layout Geometry Inspector](.planning/phases/83/83-PLAN.md)
---

### Phase 84: Universal Multi-Industry Competency Canonicalization, Syntactic Status Gating, Global Subsumption & Legacy Code Purge
**Status:** ✅ Complete
**Plan:** [84-PLAN.md](.planning/phases/84/84-PLAN.md)
**Summary:** [84-SUMMARY.md](.planning/phases/84/84-SUMMARY.md)
**Objective:** Universal, domain-agnostic, zero-hardcoded competency extraction and confirmation architecture operating across all industries (Healthcare, Finance, Engineering, Software, Supply Chain, Skilled Trades) and 20+ global countries: (1) Universal Syntactic Status & Evaluative Qualifier Deconstruction: Algorithmic deconstruction separating nominal head entities from evaluative descriptors, delimiter criteria (`- In-depth`, `- Required`, `: Expert`, `- Mandatory`), and parenthetical criteria (`(5+ years)`). (2) Morphological Bound Morpheme Protection: Ensure prefixes (`multi-`, `cross-`, `pre-`, `sub-`) are never split into isolated tokens (e.g. `Multi`). (3) Universal Bidirectional Core Subsumption & Existing Skill Immunity: If a candidate possesses a competency (`SQL`, `AutoCAD`, `GAAP`, `ACLS`, `Power BI`), qualified variants automatically match the head entity, guaranteeing 0 false-positive gaps. (4) Linguistic Semantic Specificity & Head-Noun Gating: Reject high-frequency general discourse nouns (`portfolio`, `documentation`, `collaboration`, `meeting`, `business experience`) without hardcoded wordlists. (5) Dead Code Elimination & Legacy Workaround Purge: Remove unused legacy files (`scripts/engine/title-synonyms.js`), purge 1-off hardcoded company names (`starcom`, `publicis`, `omnicom`, `wpp`) from `term-matcher.js`, and consolidate overlapping word sets. (6) Global Empirical Verification across 20+ international job fixtures and personas.

**Plans:**
- [x] [Plan 84.1: Universal Syntactic Status & Evaluative Qualifier Deconstruction](.planning/phases/84/84-PLAN.md)
- [x] [Plan 84.2: Morphological Bound Morpheme Protection & Compound Entity Integrity](.planning/phases/84/84-PLAN.md)
- [x] [Plan 84.3: Universal Bidirectional Subsumption & Existing Skill Immunity Engine](.planning/phases/84/84-PLAN.md)
- [x] [Plan 84.4: Linguistic Semantic Specificity & Part-of-Speech Structural Noun Gating](.planning/phases/84/84-PLAN.md)
- [x] [Plan 84.5: Dead Code Elimination & Legacy Workaround Purge](.planning/phases/84/84-PLAN.md)
- [x] [Plan 84.6: Full-Stack UI Defense-in-Depth & 20+ Cross-Domain Real-World Verification Suite](.planning/phases/84/84-PLAN.md)
---

### Phase 85: Complete Removal & Purge of Legacy Tailored Resume, Cover Letter Engine, Document Generators, Prompts & Tests (Clean-Slate Preparation)
**Status:** ✅ Complete
**Plan:** [85-PLAN.md](.planning/phases/85/85-PLAN.md)
**Summary:** [85-SUMMARY.md](.planning/phases/85/85-SUMMARY.md)
**Objective:** Completely remove and purge all legacy tailored resume and cover letter related code, document generators, prompts, routes, modal logic, cached artifacts, and test cases across the entire codebase to establish a clean foundation for rebuilding from scratch: (1) Purge legacy tailoring engines (`tailor-engine.js`, `generate-resume-docx.js`, `generate-resume-pdf.js`, `pdf-ats-verifier.js`, `factual-grounding-engine.js`, `evidence-selector.js`, `validate-tailored.js`, `tailor-benchmark.js`), prompts (`resume-tailoring.txt`, `humanize.txt`), and all cached artifacts in `data/tailored/`. (2) Preserve core non-tailoring functionality (candidate profile extraction, job scraping, security guard, job scoring, LLM provider). (3) Decouple backend routes (`jobs.js`, `export.js`, `profile.js`, `pipeline.js`). (4) Purge 29+ legacy tailoring test suites, tailoring fixtures, and clean `package.json` test scripts. (5) Decouple frontend UI (`opportunities.js`, `applied.js`, `custom-tailor.js`). (6) Verify all remaining tests pass 100% and Docker runs healthy.

**Plans:**
- [x] [Plan 85.1: Purge Legacy Tailoring Engines, Document Generators, Prompts & Admin Benchmark](.planning/phases/85/85-PLAN.md)
- [x] [Plan 85.2: Backend Route Decoupling & Database Cleansing](.planning/phases/85/85-PLAN.md)
- [x] [Plan 85.3: Tailoring Test Suites, Fixtures & Package.json Scripts Purge](.planning/phases/85/85-PLAN.md)
- [x] [Plan 85.4: Frontend UI Decoupling & Tailored Data Artifacts Wipe](.planning/phases/85/85-PLAN.md)
- [x] [Plan 85.5: Clean-Slate Verification & Full Test Pass](.planning/phases/85/85-PLAN.md)
---

### Phase 86: Next-Gen Universal ATS Resume & Cover Letter Tailoring Engine (Reverse-Engineered from ai-job-search & career-ops)
**Status:** ✅ Complete
**Plan:** [86-PLAN.md](.planning/phases/86/86-PLAN.md)
**Summary:** [86-SUMMARY.md](.planning/phases/86/86-SUMMARY.md)
**Objective:** Build a modern, top-tier, zero-fabrication resume tailoring and cover letter generation engine reverse-engineered from `tools/ai-job-search` and `tools/career-ops`: (1) Deterministic 3-bucket gap classifier (`existing`, `supportedByResume`, `gap`) with zero hallucinations. (2) Anti-drift historical title lock and Voice DNA Tier 1 anti-AI-slop rule dictionary. (3) Production-grade system prompts implementing the Interview Backtrack Test, business-value bullet formula (`Action + scope + tool + outcome + proof`), and 6-second clarity. (4) Factual grounding & verification gate mechanically inspecting all metrics, numbers, dates, and tools against Master Profile truth. (5) ATS-grade dual document generators (clean single-column Word .docx and zero-ligature selectable text-layer PDF). (6) Task-solving forward-looking cover letter generator. (7) Route and UI modal integration with 10-persona multi-country cross-domain verification suite.

**Plans:**
- [x] [Plan 86.1: Deterministic Gap Classifier, Title Drift Lock & Voice DNA Dictionary](.planning/phases/86/86-PLAN.md)
- [x] [Plan 86.2: Core Tailoring Drafter & Reverse-Engineered System Prompts](.planning/phases/86/86-PLAN.md)
- [x] [Plan 86.3: Factual Grounding & Anti-Fabrication Verification Gate](.planning/phases/86/86-PLAN.md)
- [x] [Plan 86.4: ATS-Grade Dual Document Generators (DOCX & PDF) & Cover Letter Renderer](.planning/phases/86/86-PLAN.md)
- [x] [Plan 86.5: Route Integration, UI Modal Experience & 10-Persona Verification Suite](.planning/phases/86/86-PLAN.md)
---

### Phase 87: Gemini Multi-Key Pool, Highest-Model-First Round-Robin, Sanitized 10-Model Waterfall & Timely State Persistence
**Status:** ✅ Complete
**Plan:** [87-PLAN.md](.planning/phases/87/87-PLAN.md)
**Summary:** [87-SUMMARY.md](.planning/phases/87/87-SUMMARY.md)
**Objective:** Deliver an enterprise-grade Google Gemini Multi-Key pooling and intelligent rate-limit resilience architecture: (1) Gemini Ecosystem Exclusivity: Deactivate Claude and non-Gemini AI providers, focusing exclusively on Gemini. (2) API Key — Gmail ID Pairing: Pair each Gemini key with its Google account / Gmail ID in the Settings UI with live health indicators. (3) Highest-Model-First Round-Robin Pool: Always execute on the highest available model tier (`gemini-3.8-flash` at Tier 1), round-robining across non-rate-limited keys on that tier, and only falling back to lower tiers when all keys on the higher tier are exhausted. (4) Sanitized Top 10 Gemini Free-Tier Model Waterfall & Decoupled Configuration: Purge shut-down legacy endpoints and isolate the 10 free-tier models into a standalone configuration file (`scripts/engine/gemini-models.js`) for easy user upgrades: `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3-flash-preview`, `gemini-2.5-pro`, `gemini-2.5-flash`, `gemma-4-31b-it`, `gemma-4-26b-a4b-it`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-2.5-flash-lite`. (5) Timely State Persistence & Immediate Auto-Revisit: Persist quota and cooldown states to disk to prevent trial-and-error 429 latency and immediately promote calls back to top tiers as soon as cooldown windows elapse. (6) Empirical Test Suite.

**Plans:**
- [x] [Plan 87.1: Gemini Multi-Key State Manager, Decoupled Models Config & Sanitized 10-Model Waterfall Engine](.planning/phases/87/87-PLAN.md)
- [x] [Plan 87.2: Multi-Key LLM Provider Integration & Resilient Key-Level 429 Rotation](.planning/phases/87/87-PLAN.md)
- [x] [Plan 87.3: Settings Backend & Multi-Key Storage Architecture](.planning/phases/87/87-PLAN.md)
- [x] [Plan 87.4: Settings Frontend UI: Gemini Key Pool & Paired Gmail ID Management](.planning/phases/87/87-PLAN.md)
- [x] [Plan 87.5: Comprehensive Empirical Test Suite & System Verification](.planning/phases/87/87-PLAN.md)
---

### Phase 88: Advanced Tailoring Transparency, Deterministic Keyword Coverage Telemetry, Before/After Diff Generator & Adversarial Reviewer Pass
**Status:** ✅ Complete
**Plan:** [88-PLAN.md](.planning/phases/88/88-PLAN.md)
**Summary:** [88-SUMMARY.md](.planning/phases/88/88-SUMMARY.md)
**Objective:** Bring full tailoring transparency to the candidate experience by delivering: (1) Deterministic Keyword Coverage Telemetry Engine (`scripts/engine/keyword-coverage.js`) reverse-engineered from `tools/career-ops/scripts/keyword-match.mjs` calculating exact JD keyword coverage, matched tools, evidenced skills, and honest gaps. (2) Structured Before/After Tailoring Diff Generator (`scripts/engine/tailor-diff.js`) itemizing reordered bullets for 6-second recruiter clarity, natural keyword reformulation, and metric verification. (3) Two-Pass Adversarial Reviewer Pass (`scripts/engine/tailor-reviewer.js`) reverse-engineered from `tools/ai-job-search/application-reviewer.md` acting as a strict hiring manager proxy to evaluate factual grounding, the Interview Backtrack Test, and Voice DNA compliance. (4) Frontend SPA Modal Integration in `public/index.html` and `public/js/opportunities.js` providing an interactive "Tailoring Insights & Diff" tab with radial match meter, before/after diff viewer, and hiring manager readiness scorecard. (5) Comprehensive Empirical Verification Suite with 100% pass rate.

**Plans:**
- [x] [Plan 88.1: Deterministic Keyword Coverage Telemetry Engine](.planning/phases/88/88-PLAN.md)
- [x] [Plan 88.2: Structured Before/After Tailoring Diff Generator](.planning/phases/88/88-PLAN.md)
- [x] [Plan 88.3: Two-Pass Adversarial Reviewer Pass](.planning/phases/88/88-PLAN.md)
- [x] [Plan 88.4: Modal UI Integration — Tailoring Insights & Live Diff Tab](.planning/phases/88/88-PLAN.md)
- [x] [Plan 88.5: Comprehensive Empirical Test Suite & Verification](.planning/phases/88/88-PLAN.md)
---

### Phase 89: AI Connection Settings UI Streamlining, Obsolete Multi-Provider Purge & Clean Model Telemetry
**Status:** ✅ Complete
**Plan:** [89-PLAN.md](.planning/phases/89/89-PLAN.md)
**Summary:** [89-SUMMARY.md](.planning/phases/89/89-SUMMARY.md)
**Objective:** Streamline the Settings -> AI Connection tab and eliminate cognitive noise: (1) Remove the distracting "Claude & OpenAI disabled • Exclusively powered by Gemini" negative note. (2) Remove the noisy bottom pill card explaining priority tiers and auto-revisiting. (3) Replace verbose engine explanations with a sleek, compact active model indicator (`Active: gemini-3.8-flash`) dynamically wired to LLM state. (4) Purge legacy Claude/OpenAI references across navigation cards and the Setup Wizard modal. (5) Verify 100% test pass rate across all suites.

**Plans:**
- [x] [Plan 89.1: AI Connection Card Decluttering & Clean Active Model Badge](.planning/phases/89/89-PLAN.md)
- [x] [Plan 89.2: Obsolete Multi-Provider Residue Purge in Navigation & Setup Wizard](.planning/phases/89/89-PLAN.md)
- [x] [Plan 89.3: Comprehensive Verification & Regression Pass](.planning/phases/89/89-PLAN.md)
---

### Phase 90: Gemini Key Pool In-Place Edit & Key Lifecycle Management
**Status:** ✅ Complete
**Plan:** [90-PLAN.md](.planning/phases/90/90-PLAN.md)
**Summary:** [90-SUMMARY.md](.planning/phases/90/90-SUMMARY.md)
**Objective:** Add complete in-place key editing to the Settings AI Connection management interface: (1) Backend engine method `updateGeminiKeyInPool` and route `PUT /api/settings/ai-keys/:id` to edit Gmail ID, account label, and optionally rotate API key secrets. (2) Re-validation of key secret if a replacement key is provided. (3) Frontend table integration with clean `Edit` action button and responsive `#edit-gemini-key-modal`. (4) Empirical regression suite validation with 100% pass rate.

**Plans:**
- [x] [Plan 90.1: Backend In-Place Key Update Engine & Route](.planning/phases/90/90-PLAN.md)
- [x] [Plan 90.2: Frontend Edit Modal & Table Action Integration](.planning/phases/90/90-PLAN.md)
- [x] [Plan 90.3: Empirical Verification & Regression Testing](.planning/phases/90/90-PLAN.md)
---

### Phase 91: Universal Theme Consistency, High-Contrast Light Mode Polish, Color Palette Harmonization & Emoji De-Cluttering
**Status:** ✅ Complete
**Plan:** [91-PLAN.md](.planning/phases/91/91-PLAN.md)
**Summary:** [91-SUMMARY.md](.planning/phases/91/91-SUMMARY.md)
**Objective:** Eliminate all theme inconsistencies, pitch-black inverted blocks, and low-contrast text across the app when toggled to light mode: (1) Comprehensive CSS token architecture mapping hardcoded dark hex classes to clean light-mode equivalents. (2) Complete redesign of "Add Gemini API Key" box and "Active Key Pool" table with high-contrast inputs, headers, borders, and buttons. (3) Purge loud decorative emojis across subtabs, headers, and buttons in favor of sleek, professional SVG icons and typography. (4) Cross-page light/dark contrast verification across all views and modals.

**Plans:**
- [x] [Plan 91.1: Core CSS Design Token Architecture & Universal Light Mode Mapping](.planning/phases/91/91-PLAN.md)
- [x] [Plan 91.2: Settings & Multi-Key Pool Light Mode Redesign & Component Polish](.planning/phases/91/91-PLAN.md)
- [x] [Plan 91.3: Emoji De-Cluttering & Modern SVG Icon Replacement](.planning/phases/91/91-PLAN.md)
- [x] [Plan 91.4: Cross-Page Theme Verification & Regression Testing](.planning/phases/91/91-PLAN.md)
---

### Phase 92: CareerOps & AI-Job-Search Reverse-Engineered Tailoring Engine, Deep Hash Routing, Settings Emojis & Streamlined 3-Tab Modal
**Status:** ✅ Complete
**Plan:** [92-PLAN.md](.planning/phases/92/92-PLAN.md)
**Summary:** [92-SUMMARY.md](.planning/phases/92/92-SUMMARY.md)
**Objective:** Resolve URL hash navigation disconnects, restore requested Settings emojis, streamline Tailored Resume downloads (preserving persistent sticky footer Word/PDF buttons and removing redundant top banner dropdowns), expand modal size to `max-w-5xl`, consolidate tabs into a streamlined 3-tab layout, and rewrite the tailoring engine using reverse-engineered algorithms from `tools/career-ops` and `tools/ai-job-search` (leaving master profile immutable as ground truth, routing confirmed additions into tailored `resume.json` categories, and providing live Before & After ATS score boost telemetry): (1) Bidirectional URL hash routing with subtab deep-linking (`#settings/ai_connection`, `#settings/job-location`, etc.) and `hashchange` browser back/forward support. (2) Restore familiar Settings emojis (`🎯`, `🌐`, `⏰`, `🧠`, `⚙️`) in dropdown and subtabs. (3) Expand tailoring modal to `max-w-5xl`, merge tabs into a clean 3-tab architecture, remove top download redundancy, and preserve persistent sticky footer Word/PDF download buttons. (4) Rewrite tailoring engine with CareerOps 3-bucket zero-LLM classification, recruiter 6-second clarity gate, business-value formula bullets, anti-fabrication metric/title guards, and interactive application-scoped skill confirmations. (5) Replace old tailoring logic and tests with a unified 8-suite test matrix with 100% pass rate.

**Plans:**
- [x] [Plan 92.1: Bidirectional Deep URL Hash Routing & Settings Emoji Restoration](.planning/phases/92/92-PLAN.md)
- [x] [Plan 92.2: Tailoring Modal Size Expansion, Tab Consolidation & Download UX Cleanup](.planning/phases/92/92-PLAN.md)
- [x] [Plan 92.3: Rewrite Tailoring Engine with CareerOps & AI-Job-Search Algorithms](.planning/phases/92/92-PLAN.md)
- [x] [Plan 92.4: Application-Scoped Skill Confirmation, Category Routing & In-Place Document Regeneration](.planning/phases/92/92-PLAN.md)
- [x] [Plan 92.5: Replace Test Cases & Empirical Verification Suite](.planning/phases/92/92-PLAN.md)
---

### Phase 93: Fix Run Scan Button Syntax Breakage, Enable Instant Real-Time Job Streaming & Calibrate LLM Scoring Rate Limits
**Status:** ✅ Complete
**Plan:** [93-PLAN.md](.planning/phases/93/93-PLAN.md)
**Summary:** [93-SUMMARY.md](.planning/phases/93/93-SUMMARY.md)
**Objective:** Resolve the frontend script syntax error in `public/js/opportunities.js` breaking the "Run Scan" button; implement instant real-time progressive job card rendering as crawler adapters stream in opportunities; auto-switch to the Opportunities tab when scanning from any page; and calibrate LLM scoring concurrency to respect Gemini Free Tier rate limits with multi-key rotation: (1) Fix duplicate variable declaration in `opportunities.js` and restore global handlers. (2) Add automatic tab switching to Opportunities upon trigger. (3) Enable zero-delay progressive streaming hydration displaying newly ingested jobs on Page 1 in real time. (4) Calibrate LLM scoring concurrency and rate-limit pacing across active keys. (5) Validate with browser interaction and comprehensive automated test suite.

**Plans:**
- [x] [Plan 93.1: Fix SyntaxError in opportunities.js & Restore Global Handlers](.planning/phases/93/93-PLAN.md)
- [x] [Plan 93.2: Instant Progressive Job Card Streaming & Live Hydration](.planning/phases/93/93-PLAN.md)
- [x] [Plan 93.3: LLM Scoring Concurrency Calibration & Multi-Key Pool Integration](.planning/phases/93/93-PLAN.md)
- [x] [Plan 93.4: Browser Verification & End-to-End Test Suite](.planning/phases/93/93-PLAN.md)
---

### Phase 94: Job Card HTML Tag-Balancing & Modal Action Bar Responsive Flex Architecture
**Status:** ✅ Complete
**Plan:** [94-PLAN.md](.planning/phases/94/94-PLAN.md)
**Summary:** [94-SUMMARY.md](.planning/phases/94/94-SUMMARY.md)
**Objective:** Resolve two UI defects: (1) Fix scraped job cards where unclosed or malformed HTML descriptions (e.g. Canada Job Bank / Talent.com postings with unclosed `<span>`, `<ul>`, `<li>` or broken tags) break card DOM hierarchy and swallow the Required Stack and Action Bar buttons into the hidden drawer. (2) Fix Tailored Package modal where the download and submit action footer overflows outside the popup card due to a stray `</div>` tag; re-architect the footer with responsive flexbox across web, tablet, and mobile devices: (1) Replace regex passthrough with browser-native `DOMParser` tag balancer and sanitizer in `formatFullJobDescription` across `opportunities.js` and `custom-tailor.js`. (2) Relocate action footer inside `.app-card` and implement responsive flex layout across mobile (<640px), tablet (640px-1024px), and desktop (>1024px). (3) Invalidate stale localStorage card cache. (4) Create comprehensive test suite and verify across desktop, tablet, and mobile in browser.

**Plans:**
- [x] [Plan 94.1: Robust Native DOMParser Tag-Balancing in opportunities.js & custom-tailor.js](.planning/phases/94/94-PLAN.md)
- [x] [Plan 94.2: Modal Action Footer Flexbox Containment & Multi-Device Responsiveness](.planning/phases/94/94-PLAN.md)
- [x] [Plan 94.3: Automated Test Suite & Multi-Device Browser Verification](.planning/phases/94/94-PLAN.md)
---




### Phase 95: Synchronized CareerOps & AI-Job-Search Tailoring Pipeline, Word/PDF Parity, Per-Job Differentiation & Global Multi-Domain Adaptation
**Status:** ✅ Complete
**Plan:** [95-PLAN.md](.planning/phases/95/95-PLAN.md)
**Summary:** [95-SUMMARY.md](.planning/phases/95/95-SUMMARY.md)
**Objective:** Fix Word (`.docx`) download parity against matches/telemetry, eliminate identical resume output across jobs, and align the tailoring pipeline with `tools/career-ops` and `tools/ai-job-search` across all roles, careers, countries, and work types: (1) Fix `.skills` vs `.items` schema mismatch in `keyword-coverage.js` & `tailor-diff.js`, fresh filename/no-store download serving in `jobs.js` & `export.js`, and `commit` flag preservation in `opportunities.js`. (2) Extract JD requirements from raw `jdText` when `job.requirements` is empty, upgrade `buildDeterministicResume` to score/reorder bullets per JD and promote `supportedByResume` skills, and preserve `supportedByResume` in `tailor-fact-verifier.js`. (3) Reorder `POST /api/jobs/apply` to Draft -> Adversarial Reviewer -> Apply Part A `structuredEdits` -> Fact Gate -> Telemetry/Diff -> Render `.docx`/`.pdf` so Word/PDF and UI telemetry are 100% synchronized. (4) Add global `A4` vs `LETTER` paper size detection, multi-domain skill categories, and work-type/country adaptation. (5) Validate with a multi-country, multi-domain empirical test suite.

**Plans:**
- [ ] [Plan 95.1: Fix Word/PDF Download Staleness, Telemetry Schema & Apply-Flow Lifecycle](.planning/phases/95/95-PLAN.md)
- [ ] [Plan 95.2: Per-Job JD-Driven Tailoring Engine & supportedByResume Promotion](.planning/phases/95/95-PLAN.md)
- [ ] [Plan 95.3: Two-Pass Drafter -> Reviewer -> Apply-Edits -> Fact-Gate -> Render Pipeline](.planning/phases/95/95-PLAN.md)
- [ ] [Plan 95.4: Global Multi-Country Paper Format (A4 vs LETTER) & Work-Type Adaptation](.planning/phases/95/95-PLAN.md)
- [ ] [Plan 95.5: Empirical Verification Suite (Multi-Country, Multi-Domain)](.planning/phases/95/95-PLAN.md)
---

### Phase 96: Canonical Experience Metadata Lock (No Invented Locations/Title Truncation), Full Skill Preservation & Deeper JD Tailoring
**Status:** ✅ Complete
**Plan:** [96-PLAN.md](.planning/phases/96/96-PLAN.md)
**Summary:** [96-SUMMARY.md](.planning/phases/96/96-SUMMARY.md)
**Objective:** Ensure experience roles strictly preserve original `title`, `company`, `dates`, and `location` (never inventing `(City, Country)` on roles that had no location), preserve 100% of verified skills while prioritizing JD-matched ones first, and improve JD-aligned summary/bullet framing across all domains and countries.

**Plans:**
- [ ] [Plan 96.1: Canonical Role Metadata Lock (Zero Invented Locations, Exact Titles & Dates)](.planning/phases/96/96-PLAN.md)
- [ ] [Plan 96.2: Full Skill Preservation & JD-First Ordering](.planning/phases/96/96-PLAN.md)
- [ ] [Plan 96.3: Stronger JD-Aligned Summary & Bullet Framing](.planning/phases/96/96-PLAN.md)
- [ ] [Plan 96.4: Empirical Verification on Sahana Rao D x Inizio Partners + Global Personas](.planning/phases/96/96-PLAN.md)
---

### Phase 97: Multi-Resume, Multi-Template & Multi-Domain Real-World E2E Validation Suite
**Status:** ✅ Complete
**Plan:** [97-PLAN.md](.planning/phases/97/97-PLAN.md)
**Summary:** [97-SUMMARY.md](.planning/phases/97/97-SUMMARY.md)
**Objective:** Download and test diverse real-world resumes (from `hireitpeople.com` and open multi-domain sources across multiple template styles) through the full JobRyt AI E2E workflow, validating resume parsing, target roles, area coverage, job relevance, freshness, tailoring quality, Word/PDF parity, and exports.

**Plans:**
- [ ] [Plan 97.1: Open-Source Multi-Template Resume Corpus Acquisition](.planning/phases/97/97-PLAN.md)
- [ ] [Plan 97.2: E2E Resume Ingestion, Target Role Discovery & Area Coverage Validation](.planning/phases/97/97-PLAN.md)
- [ ] [Plan 97.3: E2E Job Discovery, Scoring Relevance & Freshness Validation](.planning/phases/97/97-PLAN.md)
- [ ] [Plan 97.4: E2E Tailoring, Word/PDF Download Parity & Full Feature Verification](.planning/phases/97/97-PLAN.md)
---

### Phase 98: Multi-Role Same-Employer Diff Pairing Fix, Zero Bullet Loss & Authentic JD Vocabulary Reformulation
**Status:** ✅ Complete
**Plan:** [98-PLAN.md](.planning/phases/98/98-PLAN.md)
**Summary:** [98-SUMMARY.md](.planning/phases/98/98-SUMMARY.md)
**Objective:** Fix the critical `tailor-diff.js` bug where multiple roles at the same employer (e.g. 3 roles at Wipro) all diff against Role #1's bullets (causing unrelated "Original vs Tailored" bullet pairs in the UI), prevent the LLM from silently deleting experience bullets, eliminate false reorder flags, and enforce genuine JD-aligned top-bullet reformulation and summary cliché scrubbing across all professions and countries.

**Plans:**
- [ ] [Plan 98.1: Fix Multi-Role Same-Employer Pairing & Relative Reorder Detection in tailor-diff.js](.planning/phases/98/98-PLAN.md)
- [ ] [Plan 98.2: Prevent Silent Bullet Loss & Enforce Genuine JD-Aligned Top-Bullet Reformulation](.planning/phases/98/98-PLAN.md)
- [ ] [Plan 98.3: Empirical Verification & Live Job Re-Tailoring](.planning/phases/98/98-PLAN.md)
---

### Phase 99: High-Speed Unified Single-Pass Tailoring Architecture (CareerOps + AI-Job-Search + HireRaft Strategy) & Legacy Slop Purge
**Status:** ✅ Complete
**Plan:** [99-PLAN.md](.planning/phases/99/99-PLAN.md)
**Summary:** [99-SUMMARY.md](.planning/phases/99/99-SUMMARY.md)
**Objective:** Reduce resume and cover letter tailoring latency from 45-90s down to ~2-4s without compromising quality by combining Resume + Cover Letter into a single unified JSON LLM pass, running CareerOps/AI-Job-Search pre-render verification gates deterministically in <15ms, skipping slow Gemma models during JSON synthesis, rendering all 4 Word/PDF artifacts concurrently via `Promise.all()`, and purging 23 obsolete historical phase test files.

**Plans:**
- [x] [Plan 99.1: Single-Pass Unified LLM Tailoring (Resume + Cover Letter in 1 JSON Call)](.planning/phases/99/99-PLAN.md)
- [x] [Plan 99.2: Instant Deterministic Gates, Fast-Path JD Guard & Parallel 4-Doc Rendering](.planning/phases/99/99-PLAN.md)
- [x] [Plan 99.3: Fast-First Gemini Flash Routing & 8s Fail-Fast Timeout](.planning/phases/99/99-PLAN.md)
- [x] [Plan 99.4: Purge 23 Obsolete Historical Test Files & Live Latency Benchmark](.planning/phases/99/99-PLAN.md)
---

### Phase 100: Universal Global Market Readiness, Sub-Second Tailoring & Comprehensive Dead-Code Purge
**Status:** ✅ Complete
**Plan:** [100-PLAN.md](.planning/phases/100/100-PLAN.md)
**Summary:** [100-SUMMARY.md](.planning/phases/100/100-SUMMARY.md)
**Objective:** Make JobRyt AI 100% universal across all jobs, industries, and 20+ countries, resolve the 4 live tailoring/telemetry/diff defects, and purge all unused/stale code across the repository: (1) Sub-second Gemini Flash-Lite/Preview routing (`fastTailor`) bypassing stalled `gemini-3.6-flash` + universal top-bullet JD reformulation across all professions. (2) Non-zero Keyword Match Coverage Telemetry combining `requirements`, `key_matched_skills`, `missing_skills`, `gapAnalysis`, and dynamic `extractRoleRequirements(jdText)` + `>= 650`-char JD enrichment threshold. (3) Strict upward-promotion check (`tBIdx < bestOrigIdx`) in `tailor-diff.js` and removal of remaining 1-off Data-Analyst hacks in `resume-to-profile.js` & `local-resume-extractor.js`. (4) Purge unused/stale files (`scratch/`, `scripts/scripts_sahana/`, `scripts/core/profile-validator.js`, `scripts/engine/ats-scorer.js`, `prompts/tailor-cover-letter.txt`, `tracking/`, `.gsd/`, and 16 unused `scripts/validate-*` / `search_repo*` / `setup_search*` scripts) and build `.planning/graphs/graph.json` & `GRAPH_REPORT.md`. (5) Validate with a global multi-country, multi-career verification suite.

**Plans:**
- [x] [Plan 100.1: Sub-Second Flash-Lite Routing & Universal Top-Bullet JD Reformulation](.planning/phases/100/100-PLAN.md)
- [x] [Plan 100.2: Universal Non-Zero Keyword Telemetry & Full JD Enrichment](.planning/phases/100/100-PLAN.md)
- [x] [Plan 100.3: Strict Upward-Promotion Diff (tBIdx < bestOrigIdx) & Universal Parser Hygiene](.planning/phases/100/100-PLAN.md)
- [x] [Plan 100.4: Dead-Code & Stale-File Purge + Knowledge Graph Build](.planning/phases/100/100-PLAN.md)
- [x] [Plan 100.5: Global Multi-Country, Multi-Domain Verification & Live Job Regeneration](.planning/phases/100/100-PLAN.md)
---

### Phase 101: Universal Multi-Industry Evidence-Grounded Tailoring, Bipartite Responsibility Alignment, Category-Peer Bridging & Profile Fidelity
**Status:** ✅ Complete
**Research:** [101-RESEARCH.md](.planning/phases/101/101-RESEARCH.md)
**Plan:** [101-PLAN.md](.planning/phases/101/101-PLAN.md)
**Summary:** [101-SUMMARY.md](.planning/phases/101/101-SUMMARY.md)
**Objective:** Upgrade resume and cover letter tailoring across all professions (Healthcare, Finance, Engineering, Supply Chain, Legal, Marketing, Hospitality, Technology) and 20+ countries with zero hardcoding: (1) IDF-weighted bipartite JD-Responsibility-to-Bullet alignment that promotes and reframes the candidate's strongest functional proof bullets while locking all structural evidence anchors (domain acronyms, parenthetical proofs, comparative analogies, and quantitative metrics) and eliminating generic AI filler. (2) Syntactic Exemplar & 16-Industry Category-Peer Bridging that positions verified peer tools in the same functional category (`<Functional Category> (<Verified Candidate Tools>)`) without claiming unverified tools. (3) Authentic multi-domain summary synthesis & Voice DNA sentence-case capitalization guard. (4) 3-Tier universal skill category routing (never dumping unmatched skills into `existingCategoryNames[0]`), global work-authorization/licensure (`profile.contact.status`) rendering in DOCX/PDF headers, and international `Degree — Institution (Dates)` normalization.

**Plans:**
- [x] [Plan 101.1: Universal Bipartite JD-Responsibility-to-Bullet Alignment & Evidence-Anchor Preservation](.planning/phases/101/101-PLAN.md)
- [x] [Plan 101.2: Universal Syntactic Exemplar & Category-Peer Functional Bridging and Authentic Multi-Domain Summary](.planning/phases/101/101-PLAN.md)
- [x] [Plan 101.3: Universal Skill Category Integrity, Work-Authorization Header & International Education Normalization](.planning/phases/101/101-PLAN.md)
- [x] [Plan 101.4: 8-Country, 8-Industry Global Empirical Verification Suite](.planning/phases/101/101-PLAN.md)
---

### Phase 102: Universal Role-Identity Truth Engine, Evidence-Traced Multi-Pillar Summary Synthesis & Multi-Industry In-Place Bullet Vocabulary Translation
**Status:** ✅ Complete
**Research:** [102-RESEARCH.md](.planning/phases/102/102-RESEARCH.md)
**Plan:** [102-PLAN.md](.planning/phases/102/102-PLAN.md)
**Summary:** [102-SUMMARY.md](.planning/phases/102/102-SUMMARY.md)
**Objective:** Upgrade tailoring across all professions (Healthcare, Finance, Engineering, Supply Chain, Legal, Marketing, Hospitality, Software/Data/BI/BA), countries, and job boards: (1) Occupational Head-Noun Verification (`resolveVerifiedCandidateIdentity`) so Sentence 1 always leads with the candidate's verified profession title and bridges to adjacent JD titles via functional specialty subtitles. (2) Evidence-Traced 3-Pillar Semicolon Summary Synthesizer (`synthesizeEvidenceTracedSummaryPillars`) that mirrors the JD's structure using concrete proofs from the candidate's experience bullets, deduplicates all tool references, filters out unrelated past-sector counterparts, and weaves shared delivery frameworks (`Agile teams (Jira, Confluence)`, `Lean Six Sigma`, `ISO 9001`, `SOX 404`). (3) Multi-Industry Evidence-Gated In-Place Bullet Vocabulary Translator (`translateBulletVocabularyInPlace`) that translates internal bullet clauses in-place into the target JD's exact functional vocabulary across all 8 global career families only where concrete evidence exists in the original bullet.

**Plans:**
- [x] [Plan 102.1: Universal Role-Identity Truth Engine & Adjacent-Role Headline Bridging](.planning/phases/102/102-PLAN.md)
- [x] [Plan 102.2: Evidence-Traced 3-Pillar Semicolon Summary & JD-Filtered Collaboration Synthesis](.planning/phases/102/102-PLAN.md)
- [x] [Plan 102.3: Universal Multi-Industry In-Place Bullet Vocabulary Translation Engine](.planning/phases/102/102-PLAN.md)
- [x] [Plan 102.4: Global 8-Industry Adjacent-Role & Deep Vocabulary Verification Suite](.planning/phases/102/102-PLAN.md)
---

### Phase 103: Universal Scraped-JD Hygiene, Purge of Profile-Specific Rules, Zero-Suffix Bullet Integrity, Lint Gate & Reconciled Telemetry
**Status:** ✅ Complete
**Research:** [103-RESEARCH.md](.planning/phases/103/103-RESEARCH.md)
**Plan:** [103-PLAN.md](.planning/phases/103/103-PLAN.md)
**Summary:** [103-SUMMARY.md](.planning/phases/103/103-SUMMARY.md)
**Objective:** Make tailoring, keyword extraction, linting, and telemetry 100% universal across all professions, job boards, and 20+ countries: (1) Strict JD section isolation (`stripJobBoardBoilerplate`) excluding salary, benefits, EEO, and similar-postings footers. (2) Purge all master-profile-specific regexes/branches from `tailor-drafter.js`, delete `"supporting ... objectives"` suffix padding, and add universal temporal-cadence normalization. (3) Remove target employer names from the resume summary, strip unbalanced parentheses, and isolate sector counterparts to boilerplate-free JD requirements. (4) Add `lintTailoredOutput` rejecting repeated words, unbalanced parentheses, employer-name leaks, and lowercase sentence starts. (5) Reconcile gap counts and keyword coverage telemetry into a single source of truth with meaningful coverage lift.

**Plans:**
- [x] [Plan 103.1: Strict JD Section Isolation & Boilerplate-Free Requirement/Clause Extraction](.planning/phases/103/103-PLAN.md)
- [x] [Plan 103.2: Purge Profile-Specific Tailoring Rules, Delete Garbled Bullet Suffixes & Add Universal Cadence Normalization](.planning/phases/103/103-PLAN.md)
- [x] [Plan 103.3: Universal Summary Hygiene, Employer-Name Exclusion, Balanced Parentheses & Post-Generation Lint Gate](.planning/phases/103/103-PLAN.md)
- [x] [Plan 103.4: Single-Source-of-Truth Telemetry Reconciliation & Honest Tailoring Lift](.planning/phases/103/103-PLAN.md)
- [x] [Plan 103.5: Global Multi-Industry Verification Suite & Active Job Artifact Regeneration](.planning/phases/103/103-PLAN.md)
---

### Phase 104: Truthful, Job-Agnostic & Locale-Driven Tailoring Rewrite + Stale Code Purge
**Status:** ✅ Complete
**Research:** [104-RESEARCH.md](.planning/phases/104/104-RESEARCH.md)
**Plan:** [104-PLAN.md](.planning/phases/104/104-PLAN.md)
**Summary:** [104-SUMMARY.md](.planning/phases/104/104-SUMMARY.md)
**Objective:** Rewrite resume tailoring to be truthful, readable, and JD-specific for any job type in any country and language with zero hardcoded industry terms, job titles, tools, or country rules in code, while deleting stale and unused code: (1) Declarative locale config (`data/config/locales.json`) and structured master profile with per-bullet evidence tags, `approved_extra_claims`, and visible missing-input prompts. (2) Confidence-scored JD block segmentation, multilingual support, and provenance-backed vocabulary extraction. (3) Source-normalized job pulling, cross-source deduplication, expired/reposted filtering, and replay storage in `jobs.db`. (4) Clean-slate truth-checked bullet rewriting (defaulting to verbatim), fact-only 3–4 sentence summary, JD-task bullet ordering with context preservation & unrelated-role compression, category-preserving skills, and blocking lint gate. (5) Single-source-of-truth gap/coverage telemetry with hard-gate licensure flags and cover-letter gap-bridging lines.

**Plans:**
- [x] [Plan 104.1: Locale Config Data Layer & Structured Master Profile Schema](.planning/phases/104/104-PLAN.md)
- [x] [Plan 104.2: Job-Agnostic JD Ingestion, Confidence Segmentation & Multilingual Provenance](.planning/phases/104/104-PLAN.md)
- [x] [Plan 104.3: Job-Pulling Adapters, Cross-Source Dedupe & Replay Storage](.planning/phases/104/104-PLAN.md)
- [x] [Plan 104.4: Clean-Slate Truth-First Rewriting, Summary, Ordering, Skills & Blocking Lint Gate](.planning/phases/104/104-PLAN.md)
- [x] [Plan 104.5: Single-Source-of-Truth Gaps, Hard-Gate Licensure & Reconciled Telemetry](.planning/phases/104/104-PLAN.md)
- [x] [Plan 104.6: Multi-Domain, Multi-Locale Acceptance Suite & Full Verification](.planning/phases/104/104-PLAN.md)
---

### Phase 105: Concept-Level Taxonomy Matching, Verb Policy, Bullet-Only Coverage, Context-First Ordering & Non-Resume Gates
**Status:** ✅ Complete
**Research:** [105-RESEARCH.md](.planning/phases/105/105-RESEARCH.md)
**Plan:** [105-PLAN.md](.planning/phases/105/105-PLAN.md)
**Summary:** [105-SUMMARY.md](.planning/phases/105/105-SUMMARY.md)
**Objective:** Eliminate false taxonomy gaps, inflating/ungrounded verb swaps, summary repetition/stuffing, context-stripping bullet order, and screening-gate leakage across all job types and national taxonomies: (1) Pluggable taxonomy layer (`NOC`, `ONET`, `ESCO` + LLM fallback) mapping generic terms to concepts and profile evidence with `matched`/`partial`/`gap` states and zero duplicate matched+gap entries. (2) Same-seniority JD-backed verb policy banning inflating verbs unless in source, and labeling `reformulated` only when a JD term was introduced. (3) Tool-deduplicated summary (at most once per tool, no slot labels, no JD title), bullet-only coverage scoring, and context-first role bullet locking. (4) Non-resume screening gates (`confirmBeforeApplying`) for background checks, authorization, licenses, language, and physical requirements, never extracted as keywords.

**Plans:**
- [x] [Plan 105.1: Pluggable Taxonomy & Concept-Level Matching Layer](.planning/phases/105/105-PLAN.md)
- [x] [Plan 105.2: Strict Verb Policy & Honest Reformulation Labeling](.planning/phases/105/105-PLAN.md)
- [x] [Plan 105.3: Tool-Deduplicated Summary, Bullet-Only Coverage & Context-First Ordering](.planning/phases/105/105-PLAN.md)
- [x] [Plan 105.4: Non-Resume Screening Gates ("confirm before applying") & UI Reconciliation](.planning/phases/105/105-PLAN.md)
- [x] [Plan 105.5: CDC Durham & Multi-Taxonomy Acceptance Suite](.planning/phases/105/105-PLAN.md)
---

### Phase 106: Universal Tailored-Package State Persistence & Instant Application-Scoped Skill Confirmation
**Status:** ✅ Complete
**Research:** [106-RESEARCH.md](.planning/phases/106/106-RESEARCH.md)
**Plan:** [106-PLAN.md](.planning/phases/106/106-PLAN.md)
**Summary:** [106-SUMMARY.md](.planning/phases/106/106-SUMMARY.md)
**Objective:** Persist full tailored resume/cover-letter/telemetry state on first **Apply & Tailor** click for any job globally, return saved state immediately on repeat clicks without re-calling AI, and make **+ Add to Skills** / **+ Confirm & Add** instantaneous (`< 200ms`, zero AI calls) while preserving all confirmed skills strictly within that job's application scope.

**Plans:**
- [x] [Plan 106.1: Cache-First Tailored-Package State Persistence](.planning/phases/106/106-PLAN.md)
- [x] [Plan 106.2: Instant Application-Scoped Skill Confirmation](.planning/phases/106/106-PLAN.md)
- [x] [Plan 106.3: Universal Multi-Domain Cache & Application-Scoped Isolation Tests](.planning/phases/106/106-PLAN.md)
---

### Phase 107: Job-Specific Universal Tailoring Differentiation, Fast LLM Routing & Multi-Skill Confirmation Fix
**Status:** ✅ Complete
**Research:** [107-RESEARCH.md](.planning/phases/107/107-RESEARCH.md)
**Plan:** [107-PLAN.md](.planning/phases/107/107-PLAN.md)
**Summary:** [107-SUMMARY.md](.planning/phases/107/107-SUMMARY.md)
**Objective:** Ensure every job receives distinct, well-reformulated, JD-specific tailoring across all professions globally while preserving instant cached state on repeat clicks, and fix the multi-skill / role-gap confirmation bug so 2nd, 3rd, and Nth confirmations accumulate reliably in `<300ms`.

**Plans:**
- [x] [Plan 107.1: Universal Job-Specific Bullet Reframing & Per-Job Summary Differentiation](.planning/phases/107/107-PLAN.md)
- [x] [Plan 107.2: Multi-Skill / Role-Gap Confirmation Bug Fix & Frontend State Sync](.planning/phases/107/107-PLAN.md)
- [x] [Plan 107.3: Healthy Gemini Model Waterfall & Multi-Job Differentiation Verification](.planning/phases/107/107-PLAN.md)
---

### Phase 108: Live Daily Top-10 Model Discovery & Self-Healing Waterfall
**Status:** ✅ Complete
**Research:** [108-RESEARCH.md](.planning/phases/108/108-RESEARCH.md)
**Plan:** [108-PLAN.md](.planning/phases/108/108-PLAN.md)
**Summary:** [108-SUMMARY.md](.planning/phases/108/108-SUMMARY.md)
**Objective:** Eliminate static hardcoded model lists that deprecate into 404s by introducing a live daily Top-10 model discovery engine (`models.list` + algorithmic version/tier ranking + 24h cache + 404 self-healing replacement) and surfacing the live Top-10 list in Settings.

**Plans:**
- [x] [Plan 108.1: Live Model Discovery & Algorithmic Top-10 Ranker](.planning/phases/108/108-PLAN.md)
- [x] [Plan 108.2: Dynamic Waterfall State Manager, Daily Scheduler & Settings API](.planning/phases/108/108-PLAN.md)
- [x] [Plan 108.3: Dynamic Discovery, 404 Self-Healing & Daily Cache Verification](.planning/phases/108/108-PLAN.md)
---

### Phase 109: Career-Ops Risk-Map Reformulation, Per-Bullet Approve/Deny (✓/✕) & Deferred DOCX/PDF Rendering
**Status:** ✅ Complete
**Research:** [109-RESEARCH.md](.planning/phases/109/109-RESEARCH.md)
**Plan:** [109-PLAN.md](.planning/phases/109/109-PLAN.md)
**Summary:** [109-SUMMARY.md](.planning/phases/109/109-SUMMARY.md)
**Objective:** Replace 1-word verb swaps with `tools/career-ops` Recruiter-Side Risk-Map reformulation, give users per-reformulation **Approve (`✓`) / Deny (`✕`)** buttons, and defer Word (`.docx`) / PDF (`.pdf`) rendering until the user clicks Apply or Download (using a **reordered + unchanged** ATS-boosted resume when reformulations are denied).

**Plans:**
- [x] [Plan 109.1: Career-Ops Recruiter-Side Risk Map & Substantive Reformulation](.planning/phases/109/109-PLAN.md)
- [x] [Plan 109.2: Per-Reformulation Approve (✓) / Deny (✕) Controls & Deferred DOCX/PDF Rendering](.planning/phases/109/109-PLAN.md)
- [x] [Plan 109.3: End-to-End Approval Gate & Deferred Rendering Verification](.planning/phases/109/109-PLAN.md)
---

### Phase 110: Tailored Package Modal Simplification, Green/Red Reformulation Approval & Light/Dark Contrast Fix
**Status:** ✅ Complete
**Research:** [110-RESEARCH.md](.planning/phases/110/110-RESEARCH.md)
**Plan:** [110-PLAN.md](.planning/phases/110/110-PLAN.md)
**Summary:** [110-SUMMARY.md](.planning/phases/110/110-SUMMARY.md)
**Objective:** Merge `Overview & Resume` and `Match & ATS Telemetry` into one minimal, clear `Resume & Match` tab (2 tabs total), fix per-bullet `✓ Approve` (green) and `✕ Deny` (red) with live visual feedback and backend persistence, and eliminate Light Mode dark-pill contrast bugs.

**Plans:**
- [x] [Plan 110.1: Merge Overview & Telemetry into One Minimal Tab (`Resume & Match`)](.planning/phases/110/110-PLAN.md)
- [x] [Plan 110.2: Fix Per-Reformulation Approve (Green) & Deny (Red) + State Persistence](.planning/phases/110/110-PLAN.md)
- [x] [Plan 110.3: Universal Light Mode & Dark Mode Contrast Fix](.planning/phases/110/110-PLAN.md)
- [x] [Plan 110.4: Phase 110 Verification (`tests/test-phase110.js`)](.planning/phases/110/110-PLAN.md)
---

### Phase 111: Fix Resume Download (`<!DOCTYPE` HTML Fallback & Artifact Build Reliability)
**Status:** ✅ Complete
**Research:** [111-RESEARCH.md](.planning/phases/111/111-RESEARCH.md)
**Plan:** [111-PLAN.md](.planning/phases/111/111-PLAN.md)
**Summary:** [111-SUMMARY.md](.planning/phases/111/111-SUMMARY.md)
**Objective:** Fix `Failed to build Word document: Unexpected token '<', "<!DOCTYPE "... is not valid JSON` by preventing `/api/*` routes from falling through to the SPA `index.html`, adding body-safe `/api/jobs/build-artifacts` & `/api/jobs/reformulations` endpoints, guarding frontend JSON parsing, and restarting the Docker `web` container.

**Plans:**
- [x] [Plan 111.1: Prevent `/api/*` SPA Fallback HTML & Add Body-Safe Artifact/Reformulation Routes](.planning/phases/111/111-PLAN.md)
- [x] [Plan 111.2: Restart Live Docker Web Container & Verify End-to-End Download (`tests/test-phase111.js`)](.planning/phases/111/111-PLAN.md)
---

### Phase 112: Real Responsibility Reformulation Engine, Parallel Role/Cover-Letter LLM Calls, Claim-Subset Validation & Diff Honesty
**Status:** ✅ Complete
**Research:** [112-RESEARCH.md](.planning/phases/112/112-RESEARCH.md)
**Plan:** [112-PLAN.md](.planning/phases/112/112-PLAN.md)
**Summary:** [112-SUMMARY.md](.planning/phases/112/112-SUMMARY.md)
**Objective:** Separate bullet ordering from rewrite candidate selection (2–4 high-concept/low-lexical candidates), split into parallel per-role rewrite calls + separate cover-letter call (`18s` timeout, 1 retry), remove regex rewriting on fallback with `tailoring_degraded` flag, enforce claim-subset + 60–130% length validation, align `tailor-resume.txt`, and prevent verb-only swaps from being labeled `reformulated`.

**Plans:**
- [x] [Plan 112.1: Rewrite Candidate Selection, Claim-Subset Validation & Prompt Alignment (P, S, T)](.planning/phases/112/112-PLAN.md)
- [x] [Plan 112.2: Split Parallel LLM Calls, Honest Timeout Fallback & `tailoring_degraded` Flag (Q, R)](.planning/phases/112/112-PLAN.md)
- [x] [Plan 112.3: Diff Honesty (`tailor-diff.js` & `voice-dna.js`) + Regression Fixtures (U, V)](.planning/phases/112/112-PLAN.md)
---

### Phase 113: Opt-In Reformulations (Pending by Default) & Zero Silent Bullet Deletion
**Status:** ✅ Complete
**Research:** [113-RESEARCH.md](.planning/phases/113/113-RESEARCH.md)
**Plan:** [113-PLAN.md](.planning/phases/113/113-PLAN.md)
**Summary:** [113-SUMMARY.md](.planning/phases/113/113-SUMMARY.md)
**Objective:** Make reformulations strictly opt-in (`pending` until user clicks `✓ Approve`), stop silently slicing off master resume bullets, surface duplicate/out-of-scope removal suggestions for explicit user approval, and thoroughly extract full JD compound skills/gaps without half-words across all industries.

**Plans:**
- [x] [Plan 113.1: Retain All Master Bullets & Generate Optional Deletion Suggestions](.planning/phases/113/113-PLAN.md)
- [x] [Plan 113.2: Opt-In Reformulation & Deletion Approval (`=== true` Only) + UI Controls](.planning/phases/113/113-PLAN.md)
- [x] [Plan 113.3: Thorough Universal JD Skill & Gap Extraction (Hiring-Manager Logic, Zero Half-Words)](.planning/phases/113/113-PLAN.md)
---

### Phase 114: ATS-Grade Universal Skill & Gap Extraction (Zero Prose Fragments, Zero Non-Skills)
**Status:** ✅ Complete
**Research:** [114-RESEARCH.md](.planning/phases/114/114-RESEARCH.md)
**Plan:** [114-PLAN.md](.planning/phases/114/114-PLAN.md)
**Summary:** [114-SUMMARY.md](.planning/phases/114/114-SUMMARY.md)
**Objective:** Rewrite skill & gap filtering and normalization to behave like a true ATS / Hiring Manager across all industries: extract only crisp hard skills, tools, platforms, certifications, and domain competencies while rejecting prose fragments, academic majors, and vague wrapper phrases.

**Plans:**
- [x] [Plan 114.1: Strict ATS Prose-Fragment & Academic-Major Gate (`term-matcher.js`)](.planning/phases/114/114-PLAN.md)
- [x] [Plan 114.2: ATS Wrapper Normalization & Degree-Line Guard (`requirement-extractor.js` & `tailor-gap-classifier.js`)](.planning/phases/114/114-PLAN.md)
---

### Phase 115: LLM-Powered Exact Skill Extraction, Single-Source Gap Reconciliation & Qualification-Aligned Reformulation
**Status:** ✅ Complete
**Research:** [115-RESEARCH.md](.planning/phases/115/115-RESEARCH.md)
**Plan:** [115-PLAN.md](.planning/phases/115/115-PLAN.md)
**Summary:** [115-SUMMARY.md](.planning/phases/115/115-SUMMARY.md)
**Objective:** Fix period-glued scraped JD lists and physical/suitability boilerplate, use an LLM skill extractor (with deterministic fallback) to identify exact hard skills/qualifications, unify `Skill Match` and `Missing Skills to Confirm` to a single source of truth, and align responsibility rewording with those JD qualifications.

**Plans:**
- [x] [Plan 115.1: Period-Delimiter Fix, Job-Board Boilerplate Closure & LLM Skill Extractor](.planning/phases/115/115-PLAN.md)
- [x] [Plan 115.2: Single Source of Truth for Skill Match & Missing Skills to Confirm](.planning/phases/115/115-PLAN.md)
---

### Phase 116: E2E Tailoring Quality — Zero False Skill Confirmations, Clean Summary Grammar & Imperative-Task Filtering
**Status:** ✅ Complete
**Research:** [116-RESEARCH.md](.planning/phases/116/116-RESEARCH.md)
**Plan:** [116-PLAN.md](.planning/phases/116/116-PLAN.md)
**Summary:** [116-SUMMARY.md](.planning/phases/116/116-SUMMARY.md)
**Objective:** Eliminate false skill confirmations for grouped/parenthetical master profile skills, fix ungrammatical `"Demonstrated background in <past-tense verb>"` summary slop, filter imperative task sentences out of gaps, and validate E2E across 5 global multi-industry personas.

**Plans:**
- [x] [Plan 116.1: Unfold Master Profile Skills in Gap Classifier & Frontend (`tailor-gap-classifier.js`, `opportunities.js`)](.planning/phases/116/116-PLAN.md)
- [x] [Plan 116.2: Fix Summary Grammar Slop & Filter Imperative Task Clauses From Gaps (`tailor-drafter.js`, `term-matcher.js`)](.planning/phases/116/116-PLAN.md)
---

### Phase 117: Dossier-Inspired Typed Requirement Extraction, Bullet-to-Requirement Traceability & Deterministic Tailoring Summary
**Status:** ✅ Complete
**Research:** [117-RESEARCH.md](.planning/phases/117/117-RESEARCH.md)
**Plan:** [117-PLAN.md](.planning/phases/117/117-PLAN.md)
**Summary:** [117-SUMMARY.md](.planning/phases/117/117-SUMMARY.md)
**Objective:** Catalogue `AienTech/dossier` (`tools/dossier`) and adopt typed JD requirement extraction (`skill` vs `years` vs `language`), per-bullet requirement traceability (`serves`), and code-computed plain-English `tailoringSummary`.

**Plans:**
- [x] [Plan 117.1: Typed JD Requirement Extraction (`skill` | `years` | `language` | `other`) & Non-Posting Guard](.planning/phases/117/117-PLAN.md)
- [x] [Plan 117.2: Bullet-to-Requirement Traceability (`serves`) & Deterministic Plain-English `tailoringSummary`](.planning/phases/117/117-PLAN.md)
- [x] [Plan 117.3: Dead-Code, Superseded Logic & Unused Test/Script Purge](.planning/phases/117/117-PLAN.md)
---
---
---
---
---
---
---
---
---
---
---
---

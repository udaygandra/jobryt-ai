# Phase 37 Plan: Commute Radius Slider Alignment & Global Workplace Arrangement Engine (All Countries)

## Objective
1. **Commute Radius Slider Precision Alignment:**
   Ensure the visual position of the commute radius slider thumb exactly matches the tick mark labels (`0 km`, `25 km`, `50 km`, `100 km`) across all viewport widths, eliminating the 8% to 16% position drift caused by flex spacing.
2. **Global Workplace Arrangement Architecture Rewrite Across ALL Countries & Boards:**
   This platform is **truly global**, serving candidates and jobs in Europe (UK, DE, FR, NL, IT, ES, PL, AT, SE, CH, IE), Asia-Pacific (IN, SG, AU, NZ, JP), the Middle East (AE/GCC), Latin America (BR, MX), and North America (US, CA), as well as Worldwide/Global Remote.
   Rewrite workplace arrangement query generation and filtering logic across **all 16+ job boards for all global scopes** so that `Remote Only`, `Hybrid Only`, `Hybrid & Remote`, `Onsite Only`, and `Open to All` produce distinct, accurate, and verified results without bleed or result collapse.

---

## Global Multi-Country Job Board Architecture
Every country in Jobryt AI maps to official government registers and leading market boards:
1. **Global / Multi-Country Aggregators:**
   - **LinkedIn Guest API:** `f_WT=1` (Onsite), `f_WT=2` (Remote), `f_WT=3` (Hybrid). Dual sweep for `Hybrid & Remote`.
   - **Indeed Public RSS:** Dedicated localized domains for US, CA, UK, DE, FR, AU, IN, BR, etc. Supports `l=Remote` vs city + radius.
   - **Adzuna REST API:** 16 global country endpoints (US, CA, GB, DE, FR, AU, IN, NL, BR, IT, PL, ZA, AT, NZ, SG, MX) with `where` & `distance`.
   - **Global Remote Feeds:** Jobicy, Remotive, ArbeitNow, Himalayas (worldwide remote listings).
2. **Official Government & Market-Leader Boards by Country:**
   - **United Kingdom & Great Britain (GB / UK):** Reed.co.uk (Official RSS & REST API with city slugs vs UK-wide remote).
   - **Germany & DACH (DE / AT / CH):** Bundesagentur für Arbeit (REST API `wo=city` vs nationwide).
   - **France & Francophone Europe (FR / BE / CH):** Welcome to the Jungle (WTTJ API with `aroundQuery=city` + radius vs remote).
   - **Singapore & Southeast Asia (SG):** MyCareersFuture (Gov SG API with physical SG vs remote).
   - **Australia & New Zealand (AU / NZ):** SEEK (`seek.com.au` & `seek.co.nz` with `where=city` vs nationwide).
   - **India & South Asia (IN):** Naukri.com (City slug queries vs nationwide corporate).
   - **UAE & Gulf / Middle East (AE / GCC):** Bayt.com (City vs Gulf-wide remote).
   - **Japan & East Asia (JP):** Daijob / GaijinPot (City param vs nationwide bilingual remote).
   - **Brazil & Latin America (BR / LATAM):** Vagas.com.br (`onde=city` vs nationwide remote).
   - **Canada (CA):** Canada Job Bank (Official Gov API with city vs `locationstring=Canada`).
   - **United States (US):** USAJOBS (Federal Gov API with `RemoteIndicator=True` vs city `LocationName`), Dice (US Tech careers with `l=Remote` vs city).

---

## Plan 37.1: Commute Radius Slider & Tick Marks Geometric Alignment (UI)
**Goal:** Align the slider track, thumb, and numeric tick labels with exact percentage geometry and responsive padding.

### Tasks:
1. **Overhaul Commute Slider Markup & CSS in `public/index.html`:**
   - Replace the flexbox `justify-content: space-between` with an absolute percentage-anchored positioning track:
     - `0 km (City Only)` -> `left: 0%`, left-aligned.
     - `25 km (Default)` -> `left: 25%`, centered (`transform: translateX(-50%)`).
     - `50 km` -> `left: 50%`, centered (`transform: translateX(-50%)`).
     - `100 km` -> `left: 100%`, right-aligned (`transform: translateX(-100%)`).
   - Add clean visual tick markers directly aligned with the slider thumb track for `0 km`, `25 km (Default)`, `50 km`, and `100 km`.
   - Ensure pixel-perfect contrast and legibility across both Dark and Light themes.
2. **Synchronize Slider Interactivity in `public/js/settings.js`:**
   - Ensure `cfg-radius` and `lbl-radius` maintain live two-way synchronization on input, drag, and settings load.
   - Verify that when the slider is dragged to 25 km, the thumb rests directly centered above the `25 km (Default)` tick mark.

---

## Plan 37.2: Comprehensive Global Workplace Arrangement Engine Rewrite (Backend & Core)
**Goal:** Rewrite query parameter generation and post-fetch eligibility filtering across all 16+ job boards for all countries to cleanly distinguish remote, hybrid, and onsite arrangements.

### Tasks:
1. **Upgrade Workplace Classification & Options in `public/index.html` & `public/js/settings.js`:**
   - Support 5 distinct workplace arrangement options in UI and settings schema:
     - `Open to All` (Remote / Hybrid / Onsite)
     - `Remote Only` (100% Remote only)
     - `Hybrid & Remote` (Remote OR Hybrid, strictly NO 100% Onsite)
     - `Hybrid Only` (Partial Remote / In-Office only)
     - `Onsite Only` (100% In-Office only)
2. **Rewrite Query Parameter Builders Across All Global Country Job Boards (`scripts/engine/board-requests.js` & `scripts/engine/fetch-all-boards.js`):**
   - Eliminate the naive `candidateWorkType.includes('remote')` conflation.
   - Implement clear mode handling per board:
     - **LinkedIn (All Global Countries):**
       - `Remote Only`: `f_WT=2` (country-wide location).
       - `Hybrid Only`: `f_WT=3` (candidate city + commute radius).
       - `Hybrid & Remote`: dual-sweep — country-wide `f_WT=2` AND local city `f_WT=3`.
       - `Onsite Only`: `f_WT=1` (candidate city + commute radius).
       - `Open to All`: local city (no `f_WT` restriction) + country-wide `f_WT=2`.
     - **Adzuna (16 Global Countries: US, CA, UK, DE, FR, AU, IN, NL, BR, IT, PL, ZA, AT, NZ, SG, MX):**
       - `Remote Only`: `where=''` (or nationwide).
       - `Hybrid Only`, `Hybrid & Remote`, `Onsite Only`: `where=city` with `distance=radius`.
     - **Canada Job Bank (CA):**
       - `Remote Only`: `locationstring=Canada`.
       - `Hybrid Only`, `Hybrid & Remote`, `Onsite Only`: `locationstring=city`.
     - **USAJOBS & Dice (US):**
       - `Remote Only`: `RemoteIndicator=True` / `l=Remote` without city constraint.
       - `Hybrid Only`, `Hybrid & Remote`, `Onsite Only`: `LocationName=city` / `l=city` with radius.
     - **Indeed (Global localized RSS domains for US, CA, UK, DE, FR, AU, IN, BR):**
       - `Remote Only`: `l=Remote`.
       - `Hybrid Only`, `Hybrid & Remote`, `Onsite Only`: `l=city` with radius.
     - **Germany (Arbeitsagentur), UK (Reed), France (WTTJ), Australia/NZ (SEEK), Singapore (MyCareersFuture), UAE/Gulf (Bayt), India (Naukri), Japan (Daijob), Brazil (Vagas):**
       - For `Remote Only`: Query remote feeds or country-wide role slugs without city constraint.
       - For `Hybrid Only`, `Hybrid & Remote`, `Onsite Only`: Query specific local city and commute radius.
     - **Specialist Remote Feeds (Jobicy, Remotive, ArbeitNow, Himalayas):**
       - Enabled for: `Remote Only`, `Hybrid & Remote`, `Open to All`.
       - Skipped for: `Hybrid Only`, `Onsite Only`.
3. **Rewrite `classifyWorkMode` and `isJobWorkplaceEligible` (`scripts/core/geo-helper.js` & `scripts/engine/board-requests.js`):**
   - Ensure `classifyWorkMode(title, loc, desc)` returns accurate `'remote' | 'hybrid' | 'onsite' | 'unknown'` tags:
     - Hybrid signals (`hybrid`, `flexible work model`, `in-office and remote`, `partially remote`, `hybride`) always take precedence over generic remote terms.
     - Pure remote signals (`100% remote`, `work from home anywhere`, `telecommute`, source remote).
     - Strict onsite signals (`100% on-site`, `in-person only`, `no remote`, negative remote).
   - In `isJobWorkplaceEligible(jobLoc, jobDesc, jobTitle, candidateWorkType, isExplicitRemoteSource)`:
     - `Remote Only`: MUST be `remote`. Reject `hybrid` and `onsite`.
     - `Hybrid Only`: MUST be `hybrid`. Reject pure `remote` and pure `onsite`.
     - `Hybrid & Remote`: MUST be `remote` OR `hybrid`. Strictly reject 100% `onsite`.
     - `Onsite Only`: MUST be `onsite` (or non-remote within commute radius). Strictly reject `remote` and `hybrid`.
     - `Open to All`: Accepts all modes (hybrid and onsite subject to commute radius).
4. **Global Country Hierarchy & City Coordinates Expansion (`scripts/core/geo-helper.js`):**
   - Ensure physical city matching and commute distance calculations work seamlessly across global cities (London, Berlin, Munich, Paris, Sydney, Melbourne, Singapore, Tokyo, Dubai, Bangalore, São Paulo, Zurich, Dublin, Amsterdam, Toronto, New York, etc.) without falling back only to North American conventions.

---

## Plan 37.3: Global Multi-Country Workplace Matrix Benchmark & Regression Verification (Testing)
**Goal:** Verify with rigorous automated tests that all 5 workplace arrangements produce distinct, verified result sets across all global country job boards.

### Tasks:
1. **Create Global Workplace Arrangement Matrix Unit & Integration Test (`tests/test-workplace-arrangements.test.js`):**
   - Test all 5 arrangements against mock and live listings across all 16+ boards (Adzuna, LinkedIn, Canada Job Bank, USAJOBS, Dice, Indeed, Arbeitsagentur, Seek, Reed, WTTJ, Naukri, Daijob, Vagas, and Global Remote Feeds).
   - Verify specific matrix invariants:
     - `Remote Only` yields strictly 100% remote roles (0 hybrid, 0 onsite).
     - `Hybrid & Remote` yields both remote and local hybrid roles, but strictly 0 onsite roles.
     - Comparing `Remote Only` vs `Hybrid & Remote` yields distinct result sets when local hybrid roles exist across all countries (solving user bug #2).
     - `Hybrid Only` yields strictly hybrid roles.
     - `Onsite Only` yields strictly onsite roles within commute distance.
     - `Open to All` yields all valid roles within commute distance.
2. **Run Full Regression Suite (`npm test` and sub-suites):**
   - Verify that all existing 23 E2E tests, 16 unit tests, 33 board tests, and multi-country matrix tests continue to pass 100%.

# Phase 54 Plan: Universal Multi-Country & Global Career Architecture

## Objective
Eliminate all geographic, role, seniority, and country-specific hardcoding across the application, ensuring seamless support for all 18 countries in the Settings dropdown, all global career disciplines, all seniority levels, and all workplace arrangements.

---

## Plans

### Plan 54.1: Universal Geographic Hierarchy & Dynamic Multi-Country Engine
- **File:** `scripts/core/geo-helper.js`
- **Actions:**
  - **Dynamic Multi-Country Regions:**
    - Update `loadGeoHierarchy()`:
      - Instead of only loading `caProvs` and `usStates`, dynamically load a comprehensive `countryRegions` map (`Map<countryCode, Set<regionNamesAndCodes>>`) covering:
        - `CA` (Provinces/Territories: ON, QC, BC, AB, MB, SK, NS, NB, NL, PE, NT, NU, YT)
        - `US` (50 States + DC)
        - `GB` (England, Scotland, Wales, Northern Ireland, Greater London, West Midlands, etc.)
        - `DE` (Bavaria, Berlin, Baden-Württemberg, NRW, Hesse, Saxony, Hamburg, etc.)
        - `AU` (NSW, VIC, QLD, WA, SA, TAS, ACT, NT)
        - `IN` (Karnataka, Maharashtra, Telangana, Delhi, Tamil Nadu, Uttar Pradesh, Gujarat, etc.)
        - `FR` (Île-de-France, Auvergne-Rhône-Alpes, PACA, Occitanie, etc.)
        - `NL` (North Holland, South Holland, Utrecht, North Brabant, etc.)
        - `AE` (Dubai, Abu Dhabi, Sharjah, Ajman, etc.)
        - `SG` (Central, East, West, North, North-East)
        - `JP` (Kanto, Kansai, Tokyo, Osaka, Kanagawa, Aichi, etc.)
        - `BR` (SP, RJ, MG, RS, PR, SC, BA, etc.)
        - `IT` (Lombardy, Lazio, Piedmont, Veneto, etc.)
        - `PL` (Masovian, Lesser Poland, Lower Silesian, Silesian, etc.)
        - `ZA` (Gauteng, Western Cape, KwaZulu-Natal, etc.)
        - `AT` (Vienna, Lower Austria, Upper Austria, Styria, etc.)
        - `NZ` (Auckland, Wellington, Canterbury, Waikato, etc.)
        - `MX` (CDMX, Jalisco, Nuevo León, Puebla, etc.)
      - Populate regions dynamically from `geo-hierarchy.json` cities and regional datasets.
  - **Dynamic Country Stripping & Nationwide Matching:**
    - Replace hardcoded `replace(/,\s*(canada|united states|usa|u\.s\.|us)\b/i, '')` with a dynamic regex matching all formal and colloquial country names across all 18 countries.
    - Implement `isCountryNationwide(clean, countryScope)` to support country-wide searches across all countries (`"UK Wide"`, `"Australia Wide"`, `"Bundesweit"`, `"India Wide"`, `"Nationwide"`, `"Entire Country"`).
    - Implement `isCountryRegion(clean, countryScope, geo)` to check if a location string represents a pure state/province/region for the candidate's country.
  - **Global Metros in `CITY_COORDINATES`:**
    - Add exact GPS coordinates for top metropolitan centers across all 18 countries (e.g. Manchester, Birmingham, Leeds, Edinburgh, Glasgow; Berlin, Munich, Frankfurt, Hamburg, Cologne, Stuttgart; Sydney, Melbourne, Brisbane, Perth, Adelaide; Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune; Paris, Lyon, Marseille, Toulouse; Amsterdam, Rotterdam, Utrecht; Dubai, Abu Dhabi; Tokyo, Osaka; São Paulo, Rio de Janeiro; Rome, Milan; Warsaw, Krakow; Johannesburg, Cape Town; Vienna; Auckland, Wellington; Mexico City, Guadalajara, Monterrey).
  - **Dynamic Timezone Detection:**
    - Map all supported country codes to standard timezone defaults (`GB` -> `Europe/London`, `DE/FR/NL/IT/AT/PL` -> `Europe/Berlin`, `IN` -> `Asia/Kolkata`, `AU` -> `Australia/Sydney`, `SG` -> `Asia/Singapore`, `JP` -> `Asia/Tokyo`, `BR` -> `America/Sao_Paulo`, `ZA` -> `Africa/Johannesburg`, `NZ` -> `Pacific/Auckland`, `MX` -> `America/Mexico_City`).
  - **Candidate Explicit Nationwide:**
    - Update `isCandidateExplicitNationwide` to recognize all country names and abbreviations from `SUPPORTED_COUNTRIES`.

### Plan 54.2: Universal Agnostic Role & Career Discipline Matching
- **File:** `scripts/core/geo-helper.js`
- **Actions:**
  - **Country-Aware Language Guard:**
    - In `isJobRoleRelevant`, only filter non-English titles (e.g. French, German) if the candidate's target country is strictly English-only AND the candidate did not request multi-lingual roles. Allow French for `FR` or `CA` (Quebec), German for `DE` or `AT`, Spanish for `MX`, etc.
  - **Universal Seniority & Discipline Coverage:**
    - Ensure seniority modifiers and role families encompass international titles across all sectors: Tech, Healthcare, Finance, Operations, Sales, Marketing, HR, Legal, Education, Trades.

### Plan 54.3: Ingestion Builders & UI Scope Synchronization
- **Files:** `scripts/engine/fetch-all-boards.js`, `public/js/settings.js`
- **Actions:**
  - **Jobicy & Remote Board Parameterization:**
    - In `fetch-all-boards.js`, map `countryScope` dynamically across all Jobicy geo zones (`usa`, `canada`, `uk`, `apac`, `europe`, `latam`, `australia`, etc.) rather than only US/CA.
    - Expand industry category mapping for Jobicy to include healthcare, legal, operations, education, customer service, and manufacturing.
  - **Settings UI Country Scope Matching:**
    - In `public/js/settings.js`, update `isLocationInCountryScope(locStr, countryScope)` to dynamically validate locations against `allGlobalCitiesDataset` and regex rules for all 18 countries.

### Plan 54.4: Verification Suite
- **File:** `tests/test-phase54-universal-multicountry-and-career-engine.test.js`
- **Actions:**
  - Verify Level 1 GPS and commute isolation in UK (London vs Manchester), Germany (Berlin vs Munich), Australia (Sydney vs Melbourne), India (Bengaluru vs Mumbai), France (Paris vs Lyon).
  - Verify Level 3 Nationwide and regional matching in UK ("UK Wide", "England"), Germany ("Bundesweit", "Bayern"), Australia ("Australia Wide", "NSW"), India ("India Wide", "Karnataka").
  - Verify Board Jurisdiction fallback across country-specific boards (`reed` in GB, `arbeitsagentur` in DE, `seek` in AU, `naukri` in IN, `mycareersfuture` in SG, `wttj` in FR, `daijob` in JP, `vagas` in BR).
  - Verify diverse career roles (Nurse, Financial Controller, Operations Manager, Mechanical Engineer, Software Engineer) across multiple international countries.
  - Run full regression suite to ensure 100% green status.

---

## Success Criteria
- Zero hardcoded country branches limited to US/Canada.
- Commute isolation and nationwide matching work with 100% mathematical precision across all 18 countries.
- All global career disciplines, seniorities, and work types are evaluated fairly and accurately.

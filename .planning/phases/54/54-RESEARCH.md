# Phase 54 Research: Universal Multi-Country & Global Career Architecture

## Executive Summary
The user requested an architectural expansion: eliminate all hardcoded biases toward the US and Canada in geography, roles, seniorities, and workplace types, ensuring JobRyt AI works universally for **all 18 countries in the Settings dropdown**, **all global job boards**, **all career professions**, **all seniority levels**, and **all work arrangements**.

Currently, several files contain lingering US/Canada-centric checks (e.g. `lowerWithoutCountry.replace(/canada|united states|usa/...)`, `isCAProvince`, `isUSState`, `isCANation`, `isUSNation`, language guards that reject French even for candidates targeting France/Quebec, and Jobicy request builders that only parameterize `usa` and `canada`).

---

## 1. Scope of Universal Transformation

### A. Countries in the Settings Dropdown (`SUPPORTED_COUNTRIES`)
The application currently supports 18 country scopes + 2 regional/global options:
1. `US` - United States
2. `GB` - United Kingdom
3. `CA` - Canada
4. `DE` - Germany (DACH)
5. `AU` - Australia
6. `FR` - France
7. `IN` - India
8. `NL` - Netherlands
9. `AE` - United Arab Emirates & Gulf
10. `SG` - Singapore
11. `JP` - Japan
12. `BR` - Brazil
13. `IT` - Italy
14. `PL` - Poland
15. `ZA` - South Africa
16. `AT` - Austria
17. `NZ` - New Zealand
18. `MX` - Mexico
19. `US_CA` - North America (USA & Canada)
20. `GLOBAL` - Worldwide / Global Remote

### B. Geographic Hierarchy & Regional Subdivisions
Every country has regional subdivisions (provinces, states, counties, lands, territories, emirates, prefectures):
- **Canada (`CA`):** 10 provinces + 3 territories (ON, QC, BC, AB, MB, SK, NS, NB, NL, PE, NT, NU, YT)
- **United States (`US`):** 50 states + DC
- **United Kingdom (`GB`):** England, Scotland, Wales, Northern Ireland, Greater London, Greater Manchester, West Midlands, etc.
- **Germany (`DE`):** 16 Bundesländer (Bavaria/Bayern, Berlin, Baden-Württemberg, North Rhine-Westphalia/NRW, Hesse/Hessen, Saxony/Sachsen, Hamburg, etc.)
- **Australia (`AU`):** 6 states + 2 territories (NSW, VIC, QLD, WA, SA, TAS, ACT, NT)
- **India (`IN`):** 28 states + 8 UTs (Karnataka, Maharashtra, Telangana, Delhi NCR, Tamil Nadu, Uttar Pradesh, Gujarat, West Bengal, Kerala, etc.)
- **France (`FR`):** 18 regions (Île-de-France, Auvergne-Rhône-Alpes, Provence-Alpes-Côte d’Azur, Occitanie, Hauts-de-France, etc.)
- **Netherlands (`NL`):** 12 provinces (North Holland, South Holland, Utrecht, North Brabant, Gelderland, etc.)
- **UAE (`AE`):** 7 Emirates (Dubai, Abu Dhabi, Sharjah, Ajman, Ras Al Khaimah, Fujairah, Umm Al Quwain)
- **Singapore (`SG`):** City-state regions (Central, East, West, North, North-East)
- **Japan (`JP`):** Prefectures & regions (Kanto, Kansai, Tokyo, Osaka, Kanagawa, Aichi, Fukuoka, Hokkaido)
- **Brazil (`BR`):** 26 states + Federal District (SP, RJ, MG, RS, PR, SC, BA, PE, DF)
- **Italy (`IT`):** 20 regions (Lombardy, Lazio, Piedmont, Veneto, Emilia-Romagna, Tuscany, Campania)
- **Poland (`PL`):** 16 voivodeships (Masovian/Mazowieckie, Lesser Poland/Małopolskie, Lower Silesian/Dolnośląskie, Silesian/Śląskie, etc.)
- **South Africa (`ZA`):** 9 provinces (Gauteng, Western Cape, KwaZulu-Natal, Eastern Cape, etc.)
- **Austria (`AT`):** 9 states (Vienna/Wien, Lower Austria, Upper Austria, Styria/Steiermark, Tyrol/Tirol, Salzburg, etc.)
- **New Zealand (`NZ`):** 16 regions (Auckland, Wellington, Canterbury, Waikato, Bay of Plenty, Otago)
- **Mexico (`MX`):** 31 states + CDMX (CDMX, Jalisco, Nuevo León, Estado de México, Puebla, Querétaro)

---

## 2. Technical Audit of Hardcoded Logic Across Codebase

### 1. `scripts/core/geo-helper.js`
- **Hardcoded Province/State Checks:**
  Lines 484–490 only check `isCAProvince`, `isUSState`, `isCANation`, `isUSNation`.
  **Fix:** Replace with dynamic `isCountryWide(clean, countryScope)` and `isRegionOfCountry(clean, countryScope, geo)`.
- **Country Name Stripping:**
  Lines 485, 521, 603 only strip `canada|united states|usa|u.s.|us`.
  **Fix:** Dynamically strip all country names and codes defined in `SUPPORTED_COUNTRIES`.
- **GPS Coordinates (`CITY_COORDINATES`):**
  Currently concentrated in US and Canada with only ~10 global cities.
  **Fix:** Expand `CITY_COORDINATES` with coordinates for major metropolitan centers across all 18 countries so Level 1 Haversine distance works worldwide.
- **Timezone Derivation (`detectCandidateTimezone`):**
  Currently defaults unknown scopes to America/New_York or America/Toronto.
  **Fix:** Add dynamic mapping from all supported country scopes to standard capital/major timezones.
- **Language Guard in `isJobRoleRelevant`:**
  Line 1056 rejects French titles unless candidate explicitly says bilingual.
  **Fix:** Only apply language filtering if candidate targets an English-only country AND did not specify bilingual; allow French for `FR` or `CA` (Quebec).
- **Candidate Explicit Nationwide (`isCandidateExplicitNationwide`):**
  Only checks CA and US country names.
  **Fix:** Check country names for all countries in `SUPPORTED_COUNTRIES`.

### 2. `scripts/engine/fetch-all-boards.js`
- Line 827: `const geoParam = countryScope === 'CA' ? 'canada' : (countryScope === 'US' ? 'usa' : '');`
  **Fix:** Map `countryScope` dynamically across Jobicy's supported regions (`usa`, `canada`, `uk`, `apac`, `europe`, `latam`, `australia`, etc.).
- Lines 816–825: Jobicy industry tags only cover software/product/design/marketing/sales/finance/hr.
  **Fix:** Expand industry tagging to cover healthcare, legal, operations, education, support, and engineering disciplines.

### 3. `public/js/settings.js`
- `isLocationInCountryScope`:
  Lines 495–502 only have branches for CA, US, GB, DE, IN, AU, FR.
  **Fix:** Use a generic, data-driven lookup against `allGlobalCitiesDataset` and dynamic country regex patterns for all 18 countries.

---

## 3. Recommended Plan Architecture

- **Plan 54.1: Universal Geographic Hierarchy & Dynamic Multi-Country Engine**
  - Implement dynamic regional dictionary loading across all 18 countries in `loadGeoHierarchy()`.
  - Expand `CITY_COORDINATES` with global metropolitan coordinates for all 18 countries.
  - Implement generic country-agnostic `isCountryWide(text, countryScope)` and `isRegionOfCountry(text, countryScope)`.
  - Generalize timezone detection for all 18 countries.

- **Plan 54.2: Universal Agnostic Role & Discipline Matching**
  - Make `isJobRoleRelevant` language guards aware of the candidate's selected country scope.
  - Ensure role family synonyms and seniority modifiers support global career paths (Trades, Healthcare, Legal, Operations, Education, Finance, Tech).

- **Plan 54.3: Ingestion Builders & UI Scope Synchronization**
  - Update `fetch-all-boards.js` (Jobicy, Remote boards) to dynamically parameterize country scopes and industry disciplines.
  - Update `public/js/settings.js` (`isLocationInCountryScope`) to cover all 18 countries.

- **Plan 54.4: Verification & Universal Test Suite**
  - Create `tests/test-phase54-universal-multicountry-and-career-engine.test.js` validating commute isolation, nationwide matching, and role evaluation across diverse countries (GB, DE, AU, IN, FR, NL, AE, SG, JP, BR, IT, PL, ZA, AT, NZ, MX) and diverse professions.

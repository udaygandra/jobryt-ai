---
phase: 162
plan: 1
wave: 1
---

# Plan 162: Unified Bidirectional Job Board Request & Response Normalizer, AI Anti-Hallucination Gate & 0ms Post-Scan Facets

## Objective
Standardize **every outbound job board API request** and **every inbound job board API response** across all **19+ boards**, **20+ countries**, **all 5 workplace types**, and **all cities/radii** via a single zero-hardcoding normalization architecture — paired with AI-first semantic verification (`detected_work_mode` + deterministic anti-hallucination guard) and 0ms post-scan facet filters.

## Context
- `data/config/board-query-protocols.json` (declarative outbound + inbound protocol registry)
- `scripts/engine/board-requests.js` (unified outbound request normalizer)
- `scripts/engine/board-response-normalizer.js` (new unified inbound response normalizer)
- `scripts/engine/fetch-all-boards.js` (all 19+ fetchers wired through both normalizers)
- `prompts/job-scoring.txt`, `scripts/engine/node-logic.js`, `scripts/engine/scoring-v2.js`
- `public/index.html`, `public/js/opportunities.js` (0ms post-scan Work Mode & Distance facet bar)
- `tests/test-phase162-all-boards-global-matrix.test.js`

## Tasks

<task type="auto">
  <name>Wave 1: Declarative Protocol Config + Unified Outbound Request Normalizer & Inbound Response Normalizer</name>
  <files>data/config/board-query-protocols.json, scripts/engine/board-requests.js, scripts/engine/board-response-normalizer.js</files>
  <action>
    1. Create `data/config/board-query-protocols.json` declaring for every board (`adzuna`, `linkedin`, `indeed`, `usajobs`, `canada_job_bank`, `dice`, `arbeitsagentur`, `mycareersfuture`, `seek`, `reed`, `bayt`, `wttj`, `naukri`, `daijob`, `vagas`, `remotive`, `jobicy`, `himalayas`, `arbeitnow`, `jobspresso`, `virtualvocations`):
       - `language_workmode_terms` (ISO-639-1: `en`, `fr`, `de`, `nl`, `es`, `pt`, `it`, `pl`, `ja`, `sv`) + `country_primary_languages`.
       - Outbound `request_protocol`: native param names/values for `work_type`, `radius` (with unit conversion: `km`, `miles`, `meters`, `linkedin_miles`), `freshness` (with unit: `days`, `hours`, `linkedin_tpr`), and `supported_filters` capabilities flags.
       - Inbound `response_protocol`: enum value maps (e.g. WTTJ `fulltime→remote`, `partial/punctual→hybrid`, `no→onsite`; Dice `workplaceTypes`; SEEK `workArrangements`; JSON-LD `TELECOMMUTE→remote`).
    2. In `scripts/engine/board-requests.js`:
       - Export `buildNormalizedBoardRequest(boardId, canonicalPrefs)` returning `{ queryParams, filterProvenance, supportedFilters, fallbackLocation }` with zero hardcoded JS board/country switches.
       - Upgrade Tier 3 (`filterMode`) in `resolveCanonicalWorkMode(job)` with the **Full-JD Unverified-Filter Guard** (using `isCountryNationwide()` dynamically, zero hardcoded country lists).
    3. Create `scripts/engine/board-response-normalizer.js`:
       - Export `normalizeBoardResponseItem(boardId, rawFields, requestMeta)` producing a strict canonical listing DTO: `{ id, source, title, company, location, created, remote, work_mode, work_mode_from_filter, work_mode_confidence, redirect_url, description }`.
       - Guarantees: (a) ZERO circular `remoteOnly` stamping, (b) honest enum mapping via `board-query-protocols.json`, (c) honest date parsing (`null` if missing/unparseable rather than fabricating `now()`), (d) HTML entity decoding & whitespace hygiene, (e) dynamic fallback location from `requestMeta.fallbackLocation` (never hardcoded `'Seattle'`/`'London'`/`'Paris'`/`'Bangalore'`).
  </action>
  <verify>node -e "const br = require('./scripts/engine/board-requests'); const rn = require('./scripts/engine/board-response-normalizer'); console.log(br.buildNormalizedBoardRequest('adzuna',{role:'Data Analyst',countryScope:'DE',workType:'Remote Only',radiusKm:25,freshnessHours:24})); console.log(rn.normalizeBoardResponseItem('wttj',{id:'1',title:'Analyst',company:'Acme',location:'',rawWorkMode:'punctual',description:'desc',redirect_url:'https://x.test/1'},{fallbackLocation:'France'}));"</verify>
  <done>Both outbound request normalization and inbound response normalization work declaratively from JSON for all boards across 20+ countries with zero hardcoded JS switches.</done>
</task>

<task type="auto">
  <name>Wave 2: Wire All 19 Board Fetchers Through Unified Request & Response Normalizers</name>
  <files>scripts/engine/fetch-all-boards.js</files>
  <action>
    Refactor all general-purpose & remote-first board fetchers in `scripts/engine/fetch-all-boards.js` to use `buildNormalizedBoardRequest()` for outbound query params and `normalizeBoardResponseItem()` for inbound item construction:
    - Eliminate ALL circular `remoteOnly` stamping (`fetchAdzuna`, `fetchLinkedIn`, `fetchIndeed`).
    - Eliminate ALL hardcoded fallback cities (`'Seattle'`, `'London, UK'`, `'Dubai, UAE'`, `'Paris, France'`, `'Bangalore, India'`, `'Tokyo, Japan'`, `'São Paulo, Brasil'`).
    - Wire native `what_or` (Adzuna), `RemoteIndicator` (USAJOBS), `arbeitszeit=ho` + `umkreis` (Arbeitsagentur), `workarrangement` + `daterange` (SEEK), `wfhType` (Naukri), `workFromHome` (Reed), `aroundRadius` + `item.remote` (WTTJ), `workplaceTypes` (Dice), `TELECOMMUTE` (Bayt), and `work_mode` on MyCareersFuture, Daijob, Vagas, Canada Job Bank, and remote-first feeds.
  </action>
  <verify>node --test tests/test-phase162-all-boards-global-matrix.test.js</verify>
  <done>Every fetcher uses the unified outbound/inbound normalizers with zero circular flags and zero hardcoded fallback cities.</done>
</task>

<task type="auto">
  <name>Wave 3: AI-First Work-Mode + Anti-Hallucination Guard, 0ms Post-Scan Facet Bar & Full Matrix Verification</name>
  <files>prompts/job-scoring.txt, scripts/engine/node-logic.js, scripts/engine/scoring-v2.js, public/index.html, public/js/opportunities.js, tests/test-phase162-all-boards-global-matrix.test.js, package.json</files>
  <action>
    1. In `prompts/job-scoring.txt`: add `"detected_work_mode": "remote|hybrid|onsite|unknown"` and `"work_mode_evidence": "<verbatim JD phrase or empty>"`.
    2. In `scripts/engine/node-logic.js` & `scripts/engine/scoring-v2.js`:
       - Implement deterministic `verifyGroundedWorkModeEvidence(mode, evidenceQuote, jdText)` anti-hallucination guard (rejects ungrounded AI quotes cleanly).
       - Compute & persist `distance_km` (Haversine distance from candidate's selected city, or `0` for remote) and grounded `work_mode` + `work_mode_evidence` on every scored job.
       - Feed grounded AI `detected_work_mode` into `locationGate()`.
    3. In `public/index.html` (`#opp-filter-bar`) & `public/js/opportunities.js`:
       - Add 0ms client-side **Work Mode filter pills** (`All`, `Remote`, `Hybrid`, `Onsite`, `Unstated`) + **Distance filter** (`Any`, `≤ 10 km`, `≤ 25 km`, `≤ 50 km`) + **Closest First** sort option driven by the persisted `work_mode` & `distance_km` fields.
    4. Create `tests/test-phase162-all-boards-global-matrix.test.js` verifying all 19 boards × 12+ countries × all 5 work types × cities/radii + AI anti-hallucination guard + live public board smoke check.
    5. Wire into `package.json` `test`, run `npm test`, `npm run verify:boot`, `npm run audit:security` (`7/7`), and rebuild healthy Docker `web` container.
  </action>
  <verify>npm run verify:boot && npm run audit:security && npm test</verify>
  <done>All QA suites, frontend verifier, 7/7 security audit, and healthy Docker rebuild pass.</done>
</task>

## Success Criteria
- [ ] Single declarative `data/config/board-query-protocols.json` normalizes outbound requests & inbound responses for all 19+ boards across 20+ countries.
- [ ] Zero circular `remoteOnly` stamping and zero hardcoded fallback cities.
- [ ] AI `detected_work_mode` + deterministic `verifyGroundedWorkModeEvidence()` anti-hallucination guard enforces 100% Settings compliance.
- [ ] 0ms Post-Scan Work Mode & Distance facet bar works in Find Jobs (`#opp-filter-bar`).
- [ ] `npm test`, `verify:boot`, `audit:security` (`7/7`), and healthy Docker rebuild pass.

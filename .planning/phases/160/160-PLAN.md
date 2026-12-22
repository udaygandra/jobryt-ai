---
phase: 160
plan: 1
wave: 1
depends_on: []
---

# Plan 160.1: Canonical 5-Tier Work-Mode Normalizer, Geo/Radius Leak Fixes, Settings Precedence & Workplace Scoring Gate

## Objective
Build a universal, failproof **5-Tier Canonical Work-Mode Normalizer (`resolveCanonicalWorkMode`)** that accurately normalizes jobs across all 20+ global job boards (handling missing work-mode descriptions, mis-tagged API responses, remote-first boards, false-positive `"remote monitoring/site"` phrases, and multilingual postings) without overblocking valid results — alongside fixing all 5 core geo/radius/scoring gaps exposed by the 30-combination simulation.

## 5-Tier Work-Mode Truth Precedence (`resolveCanonicalWorkMode(job)`)
1. **Tier 1 — Explicit Contradictory / Positive JD Text (`explicit_text`):** Explicit onsite (`100% onsite`, `no remote`, `5 days in office`, `vor Ort`, `présentiel`, `presencial`), explicit hybrid (`hybrid`, `2-3 days in office`, `hybride`, `híbrido`), or explicit pure remote (`100% remote`, `work from home`, `télétravail`, `Homeoffice`, `thuiswerken`) — WITH false-positive guards rejecting `"remote desktop/monitoring/telemetry/troubleshooting/site/branch/camp/mine/control"`. Always overrides noisy board tags (Scenario 1: API says Remote but JD says Onsite/Hybrid → caught & corrected!).
2. **Tier 2 — Structured Board API Field (`board_api_field`):** Explicit boolean/enum fields from board APIs (`remote: true`, `telework: true`, `work_mode: 'remote'|'hybrid'|'onsite'`).
3. **Tier 3 — Board Query Filter Provenance (`board_filter_provenance`):** Tag captured when queried with strict board filter (e.g. LinkedIn `&f_WT=2` Remote, `&f_WT=3` Hybrid, `&f_WT=1` Onsite) so postings omitting the word "Remote"/"Hybrid" in text are never falsely dropped.
4. **Tier 4 — Remote-First Board Default (`remote_first_board`):** Jobs from remote-first boards (`Remotive`, `Jobicy`, `WeWorkRemotely`, `RemoteOK`, `WorkingNomads`, `Himalayas`, `Global Remote Feeds`) normalize to `'remote'` unless contradicted by Tier 1 text (Scenario 2).
5. **Tier 5 — Unknown (`unknown`):** Missing everywhere — handled gracefully by `isJobWorkplaceEligible` (accepted for `Open to All` and local `Onsite Only`; never dropped pre-hydration on short previews; re-evaluated after full JD hydration!).

## Context
- `scripts/engine/board-requests.js` (`classifyWorkMode`, new `resolveCanonicalWorkMode`, `isRemoteFirstBoard`)
- `scripts/core/geo-helper.js` (`isJobLocationEligible`, `isJobWorkplaceEligible`, `calculateCommuteDistanceKm`)
- `scripts/engine/scoring-v2.js` (`locationGate`)
- `scripts/engine/node-logic.js` (`normalizeJob`, `runGeoFilter`, `computeHeuristicScore`, `runParseScore`)

## Tasks

<task type="auto">
  <name>Implement 5-Tier resolveCanonicalWorkMode in board-requests.js & fix geo/workplace/0km bugs in geo-helper.js</name>
  <files>scripts/engine/board-requests.js, scripts/core/geo-helper.js</files>
  <action>
    - In `scripts/engine/board-requests.js`:
      - Add `isRemoteFirstBoard(sourceName)` matching remote-first feeds (`remotive`, `jobicy`, `weworkremotely`, `remoteok`, `workingnomads`, `himalayas`, `global remote`).
      - Add `resolveCanonicalWorkMode(job = {})` returning `{ mode: 'remote'|'hybrid'|'onsite'|'unknown', confidence, contradictedBoardTag }` following the exact 5-tier precedence above, with:
        - False-positive remote phrase stripping (`remote (?:access|desktop|server|monitoring|telemetry|troubleshooting|support|control|site|branch|camp|mine|sensing|village|area)`).
        - Multilingual support (`télétravail`, `à distance`, `hybride`, `présentiel`, `sur site`, `homeoffice`, `mobiles arbeiten`, `vor ort`, `präsenz`, `remoto`, `teletrabajo`, `híbrido`, `presencial`, `thuiswerken`, `op afstand`, `op locatie`).
      - Update `classifyWorkMode` to delegate cleanly to `resolveCanonicalWorkMode`.
    - In `scripts/core/geo-helper.js`:
      - In `isJobLocationEligible`: preserve `commuteRadiusKm === 0` (`!== undefined && !== null`), enforce exact city (`<= 8 km`) when `radius === 0`, and reject distant same-country onsite cities (e.g. Amsterdam↔Groningen 185km, Rotterdam↔Groningen 245km, Zurich↔Geneva 275km) when candidate chose a specific city + finite radius.
      - In `isJobWorkplaceEligible`: accept optional `options` (`{ workMode, source, isPreview }`), delegate to `resolveCanonicalWorkMode`, handle all UI labels (`In-person / Onsite Only`, `Onsite Only`, `Hybrid Only`, `Hybrid & Remote`, `Remote Only`, `Open to All`), and apply zero-overblocking rules (`unknown` accepted for `Open to All`, local `Onsite Only`, and unhydrated `preview` snippets; rejected on full JDs for `Remote Only` / `Hybrid Only`).
  </action>
  <verify>node --check scripts/engine/board-requests.js && node --check scripts/core/geo-helper.js</verify>
  <done>All 8 work-mode normalization scenarios work cleanly with 0 distant-city leaks, 0 false-positive "remote monitoring" hits, and `0 km` exact-city enforcement.</done>
</task>

<task type="auto">
  <name>Enforce settings precedence, canonical work_mode & workplace gate in scoring-v2.js and node-logic.js</name>
  <files>scripts/engine/scoring-v2.js, scripts/engine/node-logic.js</files>
  <action>
    - In `scripts/engine/scoring-v2.js` (`locationGate`):
      - Resolve `locations`, `countryScope`, `workType`, and `commuteRadius` with explicit `settings` taking precedence over stale `profile` fields (`settings.locations` / `settings.target_locations`, `settings.country_scope`, `settings.work_type`, `settings.commute_radius_km` preserving `0`).
      - Resolve canonical `{ mode }` via `resolveCanonicalWorkMode(job)` and enforce `isJobWorkplaceEligible(...)` inside `locationGate`; if ineligible, return `{ pass: false, score: 15, reason: 'Job workplace mode (...) does not match candidate preference (...).', mode }`.
    - In `scripts/engine/node-logic.js`:
      - Attach normalized `work_mode` & `work_mode_confidence` in `normalizeJob`.
      - Fix `runGeoFilter` to preserve `commute_radius_km === 0` and pass full job metadata (`work_mode`, `source`, `isPreview`) to `isJobWorkplaceEligible`.
      - Fix `computeHeuristicScore` & `runParseScore` so updated `settings` always override stale `profile` preferences.
  </action>
  <verify>node --check scripts/engine/scoring-v2.js && node --check scripts/engine/node-logic.js</verify>
  <done>`locationGate`, `runGeoFilter`, and `computeHeuristicScore` enforce canonical work-mode and user `settings` precedence consistently.</done>
</task>

## Success Criteria
- [ ] Tier 1 explicit JD text overrides mis-tagged board APIs (Scenario 1) while Remote-First boards & board provenance rescue untagged remote/hybrid JDs (Scenarios 2 & 3).
- [ ] `unknown` work-mode never blocks valid local onsite jobs or unhydrated preview snippets (Scenarios 4 & 5).
- [ ] `locationGate` rejects 100% of confirmed workplace mismatches and honors updated `settings` over stale `profile`.

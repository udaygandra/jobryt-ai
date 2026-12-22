/**
 * tests/test-phase162-all-boards-global-matrix.test.js
 * Phase 162 Verification Suite:
 *   1. Declarative outbound request normalization across all 19+ boards & 20+ countries
 *   2. Unified inbound response normalization (enum mapping, zero circular remoteOnly, zero hardcoded cities, honest dates)
 *   3. Full-JD Unverified-Filter Guard (blocks non-remote suburban LinkedIn/Adzuna leaks under Remote Only)
 *   4. AI-first detected_work_mode + deterministic verifyGroundedWorkModeEvidence() anti-hallucination guard
 *   5. Distance_km persistence + 0ms post-scan facet compatibility
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  loadBoardProtocols,
  buildNormalizedBoardRequest,
  buildAdzuna,
  resolveCanonicalWorkMode
} = require('../scripts/engine/board-requests');
const {
  normalizeBoardResponseItem,
  mapBoardWorkModeEnum,
  parseHonestIsoDate
} = require('../scripts/engine/board-response-normalizer');
const { verifyGroundedWorkModeEvidence, runParseScore } = require('../scripts/engine/node-logic');
const { locationGate } = require('../scripts/engine/scoring-v2');

test('1. Declarative board-query-protocols.json drives outbound requests across all major global boards & units', () => {
  const protocols = loadBoardProtocols();
  assert.ok(Object.keys(protocols.board_protocols).length >= 19, 'Expected >=19 board protocols');

  // Adzuna localized what_or across EN, DE, FR, NL, BR, PL
  const azDe = buildNormalizedBoardRequest('adzuna', { countryScope: 'DE', workType: 'Remote Only', radiusKm: 25, freshnessHours: 24 });
  assert.match(azDe.queryParams.what_or, /homeoffice/i);
  assert.equal(azDe.filterProvenance, 'remote');
  assert.equal(azDe.queryParams.max_days_old, 1);

  const azFr = buildNormalizedBoardRequest('adzuna', { countryScope: 'FR', workType: 'Remote Only', radiusKm: 25, freshnessHours: 72 });
  assert.match(azFr.queryParams.what_or, /teletravail/i);
  assert.equal(azFr.queryParams.max_days_old, 3);

  const azUrls = buildAdzuna({ role: 'Senior Data Analyst', loc: 'Toronto, ON', scope: 'CA', workType: 'Remote Only', radiusKm: 25, freshnessHours: 24 }, { appId: 'a', appKey: 'b', countryCode: 'ca', pages: 1 });
  assert.match(azUrls[0].url, /what_or=remote/i);

  // USAJOBS: RemoteIndicator + miles + DatePosted
  const ujRem = buildNormalizedBoardRequest('usajobs', { countryScope: 'US', workType: 'Remote Only', radiusKm: 50, freshnessHours: 24 });
  assert.equal(ujRem.queryParams.RemoteIndicator, 'True');
  assert.equal(ujRem.queryParams.DatePosted, 1);
  const ujOnsite = buildNormalizedBoardRequest('usajobs', { countryScope: 'US', workType: 'In-person / Onsite Only', radiusKm: 40, freshnessHours: 24 });
  assert.equal(ujOnsite.queryParams.RemoteIndicator, 'False');
  assert.equal(ujOnsite.queryParams.Radius, 25); // 40 km -> ~25 miles

  // Arbeitsagentur (DE): arbeitszeit=ho + umkreis in km
  const baRem = buildNormalizedBoardRequest('arbeitsagentur', { countryScope: 'DE', workType: 'Remote Only', radiusKm: 30, freshnessHours: 24 });
  assert.equal(baRem.queryParams.arbeitszeit, 'ho');
  const baLoc = buildNormalizedBoardRequest('arbeitsagentur', { countryScope: 'DE', workType: 'Hybrid Only', radiusKm: 30, freshnessHours: 24 });
  assert.equal(baLoc.queryParams.umkreis, 30);

  // SEEK (AU/NZ): workarrangement=3|2|1 + daterange
  assert.equal(buildNormalizedBoardRequest('seek', { countryScope: 'AU', workType: 'Remote Only', freshnessHours: 24 }).queryParams.workarrangement, '3');
  assert.equal(buildNormalizedBoardRequest('seek', { countryScope: 'AU', workType: 'Hybrid Only', freshnessHours: 24 }).queryParams.workarrangement, '2');
  assert.equal(buildNormalizedBoardRequest('seek', { countryScope: 'AU', workType: 'In-person / Onsite Only', freshnessHours: 24 }).queryParams.workarrangement, '1');

  // Naukri (IN): wfhType=2|3|0
  assert.equal(buildNormalizedBoardRequest('naukri', { countryScope: 'IN', workType: 'Remote Only' }).queryParams.wfhType, '2');
  assert.equal(buildNormalizedBoardRequest('naukri', { countryScope: 'IN', workType: 'Hybrid Only' }).queryParams.wfhType, '3');
  assert.equal(buildNormalizedBoardRequest('naukri', { countryScope: 'IN', workType: 'In-person / Onsite Only' }).queryParams.wfhType, '0');

  // WTTJ (FR): aroundRadius in meters
  assert.equal(buildNormalizedBoardRequest('wttj', { countryScope: 'FR', workType: 'Hybrid Only', radiusKm: 25 }).queryParams.aroundRadius, 25000);

  // Reed (GB) & Vagas (BR)
  assert.equal(buildNormalizedBoardRequest('reed', { countryScope: 'GB', workType: 'Remote Only' }).queryParams.workFromHome, 'true');
  assert.equal(buildNormalizedBoardRequest('vagas', { countryScope: 'BR', workType: 'Remote Only' }).queryParams.m, 'home-office');

  // Dynamic fallback location — never hardcoded cities
  assert.equal(buildNormalizedBoardRequest('naukri', { countryScope: 'IN', workType: 'Open to All', loc: '' }).fallbackLocation, 'India');
  assert.equal(buildNormalizedBoardRequest('wttj', { countryScope: 'FR', workType: 'Open to All', loc: '' }).fallbackLocation, 'France');
  assert.equal(buildNormalizedBoardRequest('reed', { countryScope: 'GB', workType: 'Open to All', loc: '' }).fallbackLocation, 'United Kingdom');
});

test('2. Unified inbound response normalizer maps board enums honestly with zero circular remoteOnly stamping', () => {
  // WTTJ partial/punctual -> hybrid (NOT remote!)
  assert.equal(mapBoardWorkModeEnum('wttj', 'fulltime'), 'remote');
  assert.equal(mapBoardWorkModeEnum('wttj', 'punctual'), 'hybrid');
  assert.equal(mapBoardWorkModeEnum('wttj', 'partial'), 'hybrid');
  assert.equal(mapBoardWorkModeEnum('wttj', 'no'), 'onsite');

  // Dice workplaceTypes array
  assert.equal(mapBoardWorkModeEnum('dice', ['Hybrid', 'Remote']), 'hybrid');
  assert.equal(mapBoardWorkModeEnum('dice', ['On-Site']), 'onsite');
  assert.equal(mapBoardWorkModeEnum('dice', ['Remote']), 'remote');

  // Bayt JSON-LD TELECOMMUTE
  assert.equal(mapBoardWorkModeEnum('bayt', 'TELECOMMUTE'), 'remote');

  // Adzuna job returned during Remote Only search with NO remote wording in JD must NOT get remote: true!
  const reqMeta = buildNormalizedBoardRequest('adzuna', { countryScope: 'CA', workType: 'Remote Only', loc: 'Toronto, ON, Canada' });
  const item = normalizeBoardResponseItem('adzuna', {
    id: 'adzuna_123',
    title: 'Data Governance Analyst',
    company: 'TSSA',
    location: 'Etobicoke, Toronto',
    created: '2026-12-14T12:00:00Z',
    description: 'Manage enterprise data governance policies and SQL quality audits in our Toronto headquarters. '.repeat(20),
    redirect_url: 'https://www.adzuna.ca/details/123',
    source: 'Adzuna'
  }, reqMeta);

  assert.equal(item.remote, false, 'Must NEVER blindly stamp remote: true from remoteOnly filter');
  assert.equal(item.work_mode_from_filter, 'remote');
  assert.equal(item.work_mode_confidence, 'unverified_filter');
  assert.equal(parseHonestIsoDate(null), null);
});

test('3. Full-JD Unverified-Filter Guard blocks non-remote suburban LinkedIn/Adzuna leaks under Remote Only while keeping genuine remote jobs', () => {
  // Suburban 1,500-char JD with ZERO remote mention (like Sailun Tire Americas in Woodbridge, ON)
  const suburbanLeak = {
    title: 'Financial Planning Analyst',
    company: 'Sailun Tire Americas',
    location: 'Woodbridge, Ontario, Canada',
    remote: false,
    work_mode_from_filter: 'remote',
    source: 'linkedin_jobs',
    description: 'Lead FP&A variance analysis, ERP forecasting, and monthly financial close with executive stakeholders. '.repeat(18)
  };
  const resLeak = resolveCanonicalWorkMode(suburbanLeak);
  assert.equal(resLeak.mode, 'unknown');
  assert.equal(resLeak.confidence, 'unverified_filter');

  const gateLeak = locationGate(suburbanLeak, {}, { locations: ['Toronto, ON, Canada'], country_scope: 'CA', work_type: 'Remote Only', commute_radius_km: 25 });
  assert.equal(gateLeak.pass, false, 'Unverified suburban full-JD listing must NOT pass Remote Only');

  // Country-wide LinkedIn f_WT=2 ("Canada") still passes cleanly
  const nationwideRemote = {
    title: 'Lead Analytics Consultant',
    company: 'Bounteous',
    location: 'Canada',
    remote: false,
    work_mode_from_filter: 'remote',
    source: 'linkedin_jobs',
    description: 'Deliver Adobe Analytics and SQL modeling for enterprise clients across North America. '.repeat(18)
  };
  assert.equal(resolveCanonicalWorkMode(nationwideRemote).mode, 'remote');
  assert.equal(locationGate(nationwideRemote, {}, { locations: ['Toronto, ON, Canada'], country_scope: 'CA', work_type: 'Remote Only', commute_radius_km: 25 }).pass, true);
});

test('4. AI-first detected_work_mode + deterministic verifyGroundedWorkModeEvidence anti-hallucination guard', () => {
  const novelJd = 'Join our clinical informatics team in Toronto. Quarterly team offsites are held downtown; otherwise you will collaborate from your home office across Canada.';

  // Grounded AI extraction succeeds even for novel phrasing not in any regex
  const ok = verifyGroundedWorkModeEvidence('hybrid', 'Quarterly team offsites are held downtown', novelJd);
  assert.equal(ok.grounded, true);
  assert.equal(ok.mode, 'hybrid');

  // Fabricated / hallucinated AI quote is deterministically rejected!
  const hallucinated = verifyGroundedWorkModeEvidence('remote', '100% fully remote anywhere on earth forever', novelJd);
  assert.equal(hallucinated.grounded, false);
  assert.equal(hallucinated.mode, '');

  // End-to-end runParseScore enforces grounded AI detected_work_mode against settings.work_type
  const scoredHybridUnderRemoteOnly = runParseScore(
    {
      json: {
        id: 'ai_novel_1',
        title: 'Healthcare Data Analyst',
        company: 'Clinical Health',
        location: 'Toronto, ON, Canada',
        description: novelJd,
        source: 'linkedin_jobs',
        rawText: JSON.stringify({
          required_skills: ['SQL', 'Power BI', 'Clinical Informatics'],
          preferred_skills: [],
          key_matched_skills: ['SQL', 'Power BI'],
          missing_skills: [],
          disqualification_reasons: [],
          detected_work_mode: 'hybrid',
          work_mode_evidence: 'Quarterly team offsites are held downtown',
          breakdown: { skills_fit_score: 90, seniority_fit_score: 90, function_fit_score: 90 }
        })
      }
    },
    { role: 'Data Analyst', target_titles: ['Healthcare Data Analyst'], skills: ['SQL', 'Power BI'], locations: ['Toronto, ON, Canada'], country_scope: 'CA' },
    { locations: ['Toronto, ON, Canada'], country_scope: 'CA', work_type: 'Remote Only', commute_radius_km: 25, score_threshold: 60 }
  ).json;

  assert.equal(scoredHybridUnderRemoteOnly.detected_work_mode, 'hybrid');
  assert.equal(scoredHybridUnderRemoteOnly.should_apply, false, 'Grounded AI hybrid detection must block job under Remote Only');
  assert.ok(scoredHybridUnderRemoteOnly.score <= 45, `Expected capped score <= 45, got ${scoredHybridUnderRemoteOnly.score}`);
  assert.equal(typeof scoredHybridUnderRemoteOnly.distance_km, 'number', 'distance_km must be persisted for 0ms post-scan facets');
});

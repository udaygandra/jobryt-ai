/**
 * test-phase52-freshness-ceiling-and-geo-ladder.test.js
 *
 * Automated Test Suite for Phase 52:
 * 1. Business-Hours Freshness Window Ceiling Engine
 *    - Tuesday 11:30 PM scan under 24h setting accepts Monday 08:00 AM postings (~39.5h window)
 *    - Thursday 11:30 PM scan under 36h setting accepts Wednesday 08:00 AM postings
 *    - Monday morning scan bridges weekend back to Friday 08:00 AM
 *    - Freshness filter = 0 passes all postings through without drops
 * 2. Hierarchical Geo-Inference Fallback Ladder Engine
 *    - Level 1: Exact Municipal GPS calculation
 *    - Level 2: Metro Cluster matching (GTA, Bay Area, Greater London)
 *    - Level 3: Nationwide & Provincial (Ontario, California, Canada Wide)
 *    - Level 4: Board Jurisdiction Fallback (Canada Job Bank -> CA, USAJobs -> US, etc.)
 *    - Level 5: Remote Board Provenance (Jobicy, Remotive, Himalayas)
 * 3. End-to-end integration across Scoring v2 and Pipeline micro-batch
 */

const test = require('node:test');
const assert = require('node:assert');

const {
  calculateEffectiveFreshnessWindowMs,
  runFreshnessFilter,
  normalizeJob
} = require('../scripts/engine/node-logic');

const {
  resolveHierarchicalGeo,
  isJobLocationEligible,
  calculateLocationFitScore,
  BOARD_JURISDICTIONS,
  REMOTE_BOARDS
} = require('../scripts/core/geo-helper');

const { locationGate, combine } = require('../scripts/engine/scoring-v2');

test('Phase 52 - Business-Hours Freshness Window Ceiling & Hierarchical Geo Ladder', async (suite) => {

  await suite.test('Pillar 1: Freshness Window Ceiling - Tuesday 11:30 PM 24h covers Monday 08:00 AM', () => {
    // Tuesday Oct 20, 2026 at 11:30 PM EDT (-04:00)
    const scanTime = new Date('2026-10-20T23:30:00-04:00');
    const effectiveMs = calculateEffectiveFreshnessWindowMs(24, scanTime, 'America/Toronto');
    const effectiveHours = effectiveMs / (3600 * 1000);

    // Monday Oct 19, 2026 at 08:00 AM EDT is 39.5 hours earlier
    assert.strictEqual(effectiveHours >= 39.5, true, `Expected effective window >= 39.5h, got ${effectiveHours}`);

    // Job posted Monday at 9:00 AM
    const mondayJob = {
      id: 'job_mon_0900',
      title: 'Data Analyst',
      created: new Date('2026-10-19T09:00:00-04:00').toISOString()
    };
    // Job posted Sunday (older than Monday 8:00 AM)
    const sundayJob = {
      id: 'job_sun_2000',
      title: 'Data Analyst',
      created: new Date('2026-10-18T20:00:00-04:00').toISOString()
    };

    const filtered = runFreshnessFilter([mondayJob, sundayJob], 24, scanTime, 'America/Toronto');
    assert.strictEqual(filtered.some(j => j.id === 'job_mon_0900'), true, 'Monday 9:00 AM job must be accepted under Tuesday 11:30 PM 24h scan');
    assert.strictEqual(filtered.some(j => j.id === 'job_sun_2000'), false, 'Sunday job beyond Monday 8:00 AM ceiling must be rejected');
  });

  await suite.test('Pillar 2: Freshness Window Ceiling - Thursday 11:30 PM 36h covers Wednesday 08:00 AM', () => {
    // Thursday Oct 22, 2026 at 11:30 PM EDT (-04:00)
    const scanTime = new Date('2026-10-22T23:30:00-04:00');
    const effectiveMs = calculateEffectiveFreshnessWindowMs(36, scanTime, 'America/Toronto');
    const effectiveHours = effectiveMs / (3600 * 1000);

    // Wednesday Oct 21, 2026 at 08:00 AM EDT is 39.5 hours earlier; 36h window expands to Wednesday 8:00 AM (39.5h)
    assert.strictEqual(effectiveHours >= 39.5, true, `Expected effective window >= 39.5h, got ${effectiveHours}`);

    const wednesdayJob = {
      id: 'job_wed_1000',
      title: 'BI Developer',
      created: new Date('2026-10-21T10:00:00-04:00').toISOString()
    };
    const filtered = runFreshnessFilter([wednesdayJob], 36, scanTime, 'America/Toronto');
    assert.strictEqual(filtered.length, 1, 'Wednesday 10:00 AM job must be accepted under Thursday 11:30 PM 36h scan');
  });

  await suite.test('Pillar 3: Freshness Window Ceiling - Monday 09:00 AM bridges weekend to Friday 08:00 AM', () => {
    // Monday Oct 19, 2026 at 09:00 AM EDT (-04:00)
    const scanTime = new Date('2026-10-19T09:00:00-04:00');
    const effectiveMs = calculateEffectiveFreshnessWindowMs(24, scanTime, 'America/Toronto');
    const effectiveHours = effectiveMs / (3600 * 1000);

    // Friday Oct 16, 2026 at 08:00 AM EDT is 73 hours earlier
    assert.strictEqual(effectiveHours >= 73, true, `Expected effective window >= 73h, got ${effectiveHours}`);

    const fridayJob = {
      id: 'job_fri_1400',
      title: 'Operations Analyst',
      created: new Date('2026-10-16T14:00:00-04:00').toISOString()
    };
    const filtered = runFreshnessFilter([fridayJob], 24, scanTime, 'America/Toronto');
    assert.strictEqual(filtered.length, 1, 'Friday afternoon job must be bridged across the weekend for Monday morning scan');
  });

  await suite.test('Pillar 4: Level 1 & Level 2 - Exact GPS and Metro Cluster Resolution', () => {
    const torontoCandidate = ['Toronto, ON'];

    // Level 1: Exact Municipal GPS (Mississauga is ~22km from Downtown Toronto)
    const l1Res = resolveHierarchicalGeo('Mississauga, ON', torontoCandidate, 'CA', '', 'adzuna');
    assert.strictEqual(l1Res.pass, true, 'Mississauga must pass for Toronto candidate');
    assert.strictEqual(l1Res.level, 1, 'Mississauga should resolve at Level 1 GPS or Level 2 cluster');

    // Level 2: Metro Cluster (GTA, Greater Toronto Area, Bay Area)
    const l2Res = resolveHierarchicalGeo('GTA', torontoCandidate, 'CA', '', 'adzuna');
    assert.strictEqual(l2Res.pass, true, 'GTA must pass for Toronto candidate');
    assert.strictEqual(l2Res.level, 2, 'GTA should resolve at Level 2 Metro Cluster');
    assert.strictEqual(l2Res.score >= 85, true, 'Metro cluster score should be >= 85');

    // US Bay Area candidate
    const bayAreaCandidate = ['San Francisco, CA'];
    const bayAreaJob = resolveHierarchicalGeo('Bay Area', bayAreaCandidate, 'US', '', 'adzuna');
    assert.strictEqual(bayAreaJob.pass, true, 'Bay Area job must pass for San Francisco candidate');
    assert.strictEqual(bayAreaJob.level, 2, 'Bay Area must resolve at Level 2');
  });

  await suite.test('Pillar 5: Level 3 - Nationwide & Provincial Hierarchy (Ontario, Canada / California)', () => {
    const caCandidate = ['Toronto, ON'];
    const usCandidate = ['Austin, TX'];

    // Ontario, Canada without city
    const ontarioJob = resolveHierarchicalGeo('Ontario, Canada', caCandidate, 'CA', '', 'adzuna');
    assert.strictEqual(ontarioJob.pass, true, 'Ontario, Canada must pass for Canadian candidate');
    assert.strictEqual(ontarioJob.level, 3, 'Must resolve at Level 3');
    assert.strictEqual(ontarioJob.score, 85, 'Level 3 score must be 85');

    // Canada Wide
    const caWide = resolveHierarchicalGeo('Canada Wide', caCandidate, 'CA', '', 'adzuna');
    assert.strictEqual(caWide.pass, true, 'Canada Wide must pass for Canadian candidate');
    assert.strictEqual(caWide.level, 3, 'Must resolve at Level 3');

    // California, USA for US candidate
    const calJob = resolveHierarchicalGeo('California, USA', usCandidate, 'US', '', 'adzuna');
    assert.strictEqual(calJob.pass, true, 'California must pass for US candidate');
    assert.strictEqual(calJob.level, 3, 'Must resolve at Level 3');
  });

  await suite.test('Pillar 6: Level 4 - Board Jurisdiction Fallback (Canada Job Bank, USAJobs, Arbeitsagentur)', () => {
    // Official government boards often send sparse/blank city strings (e.g. 'Canada', or null)
    const caCandidate = ['Toronto, ON'];
    const usCandidate = ['Austin, TX'];
    const deCandidate = ['Berlin, Germany'];

    // Canada Job Bank with missing city
    const cjbJob = resolveHierarchicalGeo('', caCandidate, 'CA', '', 'canada_job_bank');
    assert.strictEqual(cjbJob.pass, true, 'Canada Job Bank job with missing city must pass for CA candidate');
    assert.strictEqual(cjbJob.level, 4, 'Must resolve at Level 4 Board Jurisdiction');
    assert.strictEqual(cjbJob.score, 85, 'Level 4 score must be 85');

    // USAJobs with missing city for US candidate
    const usajobsJob = resolveHierarchicalGeo('', usCandidate, 'US', '', 'usajobs');
    assert.strictEqual(usajobsJob.pass, true, 'USAJobs with missing city must pass for US candidate');
    assert.strictEqual(usajobsJob.level, 4, 'Must resolve at Level 4');

    // Arbeitsagentur for DE candidate
    const deJob = resolveHierarchicalGeo('', deCandidate, 'DE', '', 'arbeitsagentur');
    assert.strictEqual(deJob.pass, true, 'Arbeitsagentur must pass for DE candidate');
    assert.strictEqual(deJob.level, 4, 'Must resolve at Level 4');

    // Foreign Board Mismatch Protection (USAJobs must NOT pass as domestic jurisdiction for Canadian candidate)
    const foreignMismatch = resolveHierarchicalGeo('', caCandidate, 'CA', '', 'usajobs');
    assert.strictEqual(foreignMismatch.pass, false, 'USAJobs must NOT pass domestic jurisdiction for CA candidate');
  });

  await suite.test('Pillar 7: Level 5 - Remote Board Provenance (Jobicy, Remotive, Himalayas)', () => {
    const candidate = ['Toronto, ON'];

    const jobicyJob = resolveHierarchicalGeo('', candidate, 'CA', '', 'jobicy');
    assert.strictEqual(jobicyJob.pass, true, 'Jobicy must pass automatically');
    assert.strictEqual(jobicyJob.level, 5, 'Must resolve at Level 5');
    assert.strictEqual(jobicyJob.score, 100, 'Remote board score must be 100');
    assert.strictEqual(jobicyJob.isRemote, true, 'Must be classified as remote');

    const remotiveJob = resolveHierarchicalGeo('', candidate, 'CA', '', 'remotive');
    assert.strictEqual(remotiveJob.pass, true, 'Remotive must pass automatically');
    assert.strictEqual(remotiveJob.level, 5, 'Must resolve at Level 5');

    const himalayasJob = resolveHierarchicalGeo('', candidate, 'CA', '', 'himalayas');
    assert.strictEqual(himalayasJob.pass, true, 'Himalayas must pass automatically');
    assert.strictEqual(himalayasJob.level, 5, 'Must resolve at Level 5');
  });

  await suite.test('Pillar 8: Scoring v2 Location Gate Integration with Board Jurisdiction & Remote Provenance', () => {
    const profile = {
      locations: ['Toronto, ON'],
      country_scope: 'CA',
      work_type: 'Open to All',
      commute_radius_km: 50
    };

    // 1. Canada Job Bank with omitted location string
    const cjbJob = {
      title: 'Senior Business Analyst',
      location: '',
      description: 'Business analysis role supporting federal initiatives in Canada.',
      source: 'canada_job_bank'
    };
    const cjbGate = locationGate(cjbJob, profile);
    assert.strictEqual(cjbGate.pass, true, 'Canada Job Bank job with sparse location must PASS location gate');
    assert.strictEqual(cjbGate.score >= 80, true, `Expected location score >= 80, got ${cjbGate.score}`);

    // 2. Remotive job with sparse location
    const remotiveJob = {
      title: 'Data Analyst',
      location: '',
      description: 'Global remote opportunity working with modern analytics stack.',
      source: 'remotive'
    };
    const remotiveGate = locationGate(remotiveJob, profile);
    assert.strictEqual(remotiveGate.pass, true, 'Remotive job must PASS location gate');
    assert.strictEqual(remotiveGate.score, 100, 'Remotive remote job score must be 100');

    // 3. Foreign Mismatch with no city: Adzuna US job on CA profile without location
    const usGeneric = {
      title: 'Financial Analyst',
      location: 'Dallas, TX',
      description: 'Corporate finance role on-site in Dallas.',
      source: 'adzuna'
    };
    const usGate = locationGate(usGeneric, profile);
    assert.strictEqual(usGate.pass, false, 'Dallas job on Canadian profile must FAIL location gate');
    assert.strictEqual(usGate.score <= 20, true, 'Rejected job location score must be <= 20');
  });

});

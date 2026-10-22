/**
 * test-phase53-strict-commute-isolation-and-ladder.test.js
 *
 * Automated Test Suite for Phase 53:
 * 1. Strict Physical Commute Isolation:
 *    - Rejects distant out-of-province / out-of-commute physical jobs (e.g. Calgary AB, Laval QC for Toronto candidate).
 *    - Rejects even when originating from official national boards (e.g. Canada Job Bank).
 * 2. True Fallback Ladder Preservation:
 *    - Allows genuine blank / omitted / nationwide locations from national boards (score 85).
 *    - Allows genuine 100% remote roles from any board or province (score 100).
 *    - Allows nearby municipal and metro cluster matches (e.g. Mississauga ON, GTA for Toronto candidate).
 * 3. Multi-Country & Commute Radius Generality:
 *    - Works for US, UK, Germany, Singapore, etc. without hardcoding.
 */

const test = require('node:test');
const assert = require('node:assert');

const {
  resolveHierarchicalGeo,
  isJobLocationEligible,
  calculateLocationFitScore
} = require('../scripts/core/geo-helper');

const { locationGate } = require('../scripts/engine/scoring-v2');

test('Phase 53 - Strict Physical Commute Isolation & Conditioned Geo-Ladder Fallback', async (suite) => {

  const torontoProfile = {
    locations: ['Toronto, ON'],
    country_scope: 'CA',
    work_type: 'Open to All',
    commute_radius_km: 50
  };

  await suite.test('Pillar 1: Calgary, AB on Toronto candidate (50 km radius) is REJECTED', () => {
    const job = {
      title: 'data analyst – informatics and systems',
      location: 'Location Calgary (AB)',
      description: 'data analyst at Beima Global Inc. in Location Calgary (AB)',
      source: 'canada_job_bank'
    };

    const eligible = isJobLocationEligible(job.location, torontoProfile.locations, 'CA', false, job.description, job.source, 50);
    assert.strictEqual(eligible, false, 'Calgary (AB) on-site job must be rejected for Toronto candidate');

    const ladder = resolveHierarchicalGeo(job.location, torontoProfile.locations, 'CA', job.description, job.source, false, 50);
    assert.strictEqual(ladder.pass, false, 'Ladder must reject distant municipal city');
    assert.strictEqual(ladder.score, 15, 'Distant municipal city score must be 15');

    const gate = locationGate(job, torontoProfile);
    assert.strictEqual(gate.pass, false, 'locationGate must fail for Calgary job on Toronto candidate');
    assert.strictEqual(gate.score, 15, 'locationGate score must be 15');
  });

  await suite.test('Pillar 2: Laval, QC on Toronto candidate (50 km radius) is REJECTED', () => {
    const job = {
      title: 'data management specialist',
      location: 'Location Laval (QC)',
      description: 'data management specialist at Boutique LinenChest in Location Laval (QC)',
      source: 'canada_job_bank'
    };

    const eligible = isJobLocationEligible(job.location, torontoProfile.locations, 'CA', false, job.description, job.source, 50);
    assert.strictEqual(eligible, false, 'Laval (QC) on-site job must be rejected for Toronto candidate');

    const ladder = resolveHierarchicalGeo(job.location, torontoProfile.locations, 'CA', job.description, job.source, false, 50);
    assert.strictEqual(ladder.pass, false, 'Ladder must reject distant Laval (~500 km)');
    assert.strictEqual(ladder.score, 15, 'Distant Laval score must be 15');

    const gate = locationGate(job, torontoProfile);
    assert.strictEqual(gate.pass, false, 'locationGate must fail for Laval job on Toronto candidate');
    assert.strictEqual(gate.score, 15, 'locationGate score must be 15');
  });

  await suite.test('Pillar 2B: Montréal (QC) on Toronto candidate (50 km radius) is REJECTED', () => {
    const job = {
      title: 'business analyst, informatics',
      location: 'Location Montréal (QC)',
      description: 'business analyst at IMDS Software Inc. in Location Montréal (QC)',
      source: 'canada_job_bank'
    };

    const eligible = isJobLocationEligible(job.location, torontoProfile.locations, 'CA', false, job.description, job.source, 50);
    assert.strictEqual(eligible, false, 'Montréal (QC) on-site job must be rejected for Toronto candidate');

    const ladder = resolveHierarchicalGeo(job.location, torontoProfile.locations, 'CA', job.description, job.source, false, 50);
    assert.strictEqual(ladder.pass, false, 'Ladder must reject distant Montréal (~504 km)');
    assert.strictEqual(ladder.score, 15, 'Distant Montréal score must be 15');

    const gate = locationGate(job, torontoProfile);
    assert.strictEqual(gate.pass, false, 'locationGate must fail for Montréal job on Toronto candidate');
    assert.strictEqual(gate.score, 15, 'locationGate score must be 15');
  });

  await suite.test('Pillar 2C: Québec (QC) on Toronto candidate (50 km radius) is REJECTED', () => {
    const job = {
      title: 'data analyst - informatics and systems',
      location: 'Location Québec (QC)',
      description: 'data analyst at Efficience Ti inc. in Location Québec (QC)',
      source: 'canada_job_bank'
    };

    const eligible = isJobLocationEligible(job.location, torontoProfile.locations, 'CA', false, job.description, job.source, 50);
    assert.strictEqual(eligible, false, 'Québec (QC) on-site job must be rejected for Toronto candidate');

    const ladder = resolveHierarchicalGeo(job.location, torontoProfile.locations, 'CA', job.description, job.source, false, 50);
    assert.strictEqual(ladder.pass, false, 'Ladder must reject distant Québec City (~730 km)');
    assert.strictEqual(ladder.score, 15, 'Distant Québec City score must be 15');

    const gate = locationGate(job, torontoProfile);
    assert.strictEqual(gate.pass, false, 'locationGate must fail for Québec City job on Toronto candidate');
    assert.strictEqual(gate.score, 15, 'locationGate score must be 15');
  });

  await suite.test('Pillar 2D: New Jersey (NB) on Toronto candidate (50 km radius) is REJECTED', () => {
    const job = {
      title: 'data analyst - informatics and systems',
      location: 'Location New Jersey (NB)',
      description: 'data analyst at TURNKEY CONSULTANT SERVICES INC in Location New Jersey (NB)',
      source: 'canada_job_bank'
    };

    const eligible = isJobLocationEligible(job.location, torontoProfile.locations, 'CA', false, job.description, job.source, 50);
    assert.strictEqual(eligible, false, 'New Jersey (NB) on-site job must be rejected for Toronto candidate');

    const ladder = resolveHierarchicalGeo(job.location, torontoProfile.locations, 'CA', job.description, job.source, false, 50);
    assert.strictEqual(ladder.pass, false, 'Ladder must reject out-of-province New Jersey (NB)');
    assert.strictEqual(ladder.score, 15, 'Out-of-province New Jersey (NB) score must be 15');

    const gate = locationGate(job, torontoProfile);
    assert.strictEqual(gate.pass, false, 'locationGate must fail for New Jersey (NB) job on Toronto candidate');
    assert.strictEqual(gate.score, 15, 'locationGate score must be 15');
  });

  await suite.test('Pillar 3: In-commute suburb (Mississauga, ON ~22 km) is ACCEPTED', () => {
    const job = {
      title: 'Senior Business Analyst',
      location: 'Mississauga, ON',
      description: 'In-office/hybrid analytics role in Mississauga corporate center.',
      source: 'canada_job_bank'
    };

    const eligible = isJobLocationEligible(job.location, torontoProfile.locations, 'CA', false, job.description, job.source, 50);
    assert.strictEqual(eligible, true, 'Mississauga job within 50 km must be accepted');

    const ladder = resolveHierarchicalGeo(job.location, torontoProfile.locations, 'CA', job.description, job.source, false, 50);
    assert.strictEqual(ladder.pass, true, 'Ladder must pass Mississauga within radius');
    assert.strictEqual(ladder.score >= 80, true, `Expected score >= 80, got ${ladder.score}`);

    const gate = locationGate(job, torontoProfile);
    assert.strictEqual(gate.pass, true, 'locationGate must pass for Mississauga');
    assert.strictEqual(gate.score >= 80, true, 'locationGate score must be >= 80');
  });

  await suite.test('Pillar 4: Genuine blank/omitted location from Canada Job Bank triggers Level 4 fallback', () => {
    const job = {
      title: 'Data Consultant',
      location: '',
      description: 'Consulting role supporting provincial departments.',
      source: 'canada_job_bank'
    };

    const eligible = isJobLocationEligible(job.location, torontoProfile.locations, 'CA', false, job.description, job.source, 50);
    assert.strictEqual(eligible, true, 'Omitted location on Canada Job Bank must trigger board fallback');

    const ladder = resolveHierarchicalGeo(job.location, torontoProfile.locations, 'CA', job.description, job.source, false, 50);
    assert.strictEqual(ladder.pass, true, 'Level 4 board fallback must pass');
    assert.strictEqual(ladder.level, 4, 'Must be Level 4');
    assert.strictEqual(ladder.score, 85, 'Level 4 score must be 85');

    const gate = locationGate(job, torontoProfile);
    assert.strictEqual(gate.pass, true, 'locationGate must pass for blank CJB listing');
    assert.strictEqual(gate.score, 85, 'locationGate score must be 85');
  });

  await suite.test('Pillar 5: Remote role across Canada is ACCEPTED nationwide with 100% score', () => {
    const job = {
      title: 'Lead Data Analyst',
      location: 'Location Calgary (AB)',
      description: 'This is a 100% remote position available anywhere in Canada.',
      source: 'canada_job_bank'
    };

    const eligible = isJobLocationEligible(job.location, torontoProfile.locations, 'CA', true, job.description, job.source, 50);
    assert.strictEqual(eligible, true, 'Verified remote job must pass regardless of origin city');

    const ladder = resolveHierarchicalGeo(job.location, torontoProfile.locations, 'CA', job.description, job.source, true, 50);
    assert.strictEqual(ladder.pass, true, 'Remote role must pass');
    assert.strictEqual(ladder.score, 100, 'Remote role score must be 100');

    const gate = locationGate(job, torontoProfile);
    assert.strictEqual(gate.pass, true, 'locationGate must pass for remote job');
    assert.strictEqual(gate.score, 100, 'locationGate score must be 100');
  });

  await suite.test('Pillar 6: Universal multi-country generality (US candidate isolates Austin vs Seattle)', () => {
    const austinProfile = {
      locations: ['Austin, TX'],
      country_scope: 'US',
      work_type: 'Open to All',
      commute_radius_km: 50
    };

    // 1. Seattle, WA on-site job from USAJobs
    const seattleJob = {
      title: 'Budget Analyst',
      location: 'Seattle, WA',
      description: 'Federal budget analyst position on-site in Seattle facility.',
      source: 'usajobs'
    };
    const seattleGate = locationGate(seattleJob, austinProfile);
    assert.strictEqual(seattleGate.pass, false, 'Seattle job must be rejected for Austin TX candidate');
    assert.strictEqual(seattleGate.score, 15, 'Rejected Seattle job score must be 15');

    // 2. Blank location federal listing from USAJobs
    const blankUsajobs = {
      title: 'Economist',
      location: '',
      description: 'Nationwide positions available.',
      source: 'usajobs'
    };
    const blankGate = locationGate(blankUsajobs, austinProfile);
    assert.strictEqual(blankGate.pass, true, 'Blank USAJobs listing must trigger Level 4 fallback');
    assert.strictEqual(blankGate.score, 85, 'Level 4 fallback score must be 85');
  });

});

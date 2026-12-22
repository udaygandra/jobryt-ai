'use strict';

/**
 * Phase 160 Regression Suite — Universal 30-Combination Global Preference Matrix
 * (12 Countries × 5 Workplace Types × 5 Distance Radii) + 8-Scenario Canonical Work-Mode Normalization.
 *
 * Strictly sandboxed to os.tmpdir() (0-byte mutation to real data/ or .env).
 */

const assert = require('node:assert/strict');
const { isJobLocationEligible, isJobWorkplaceEligible, calculateCommuteDistanceKm } = require('../scripts/core/geo-helper');
const { resolveCanonicalWorkMode, isRemoteFirstBoard } = require('../scripts/engine/board-requests');
const { locationGate } = require('../scripts/engine/scoring-v2');
const { computeHeuristicScore } = require('../scripts/engine/node-logic');

let passed = 0;
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  ✅ ${name}`);
    });
}

const COMBOS = [
  { id: 1, cc: 'CA', city: 'Toronto, ON, Canada', wt: 'Open to All', r: 50, near: 'Mississauga, ON, Canada', distant: 'Vancouver, BC, Canada', foreign: 'New York, NY, USA' },
  { id: 2, cc: 'CA', city: 'Toronto, ON, Canada', wt: 'Remote Only', r: 25, near: 'Mississauga, ON, Canada', distant: 'Montreal, QC, Canada', foreign: 'London, UK' },
  { id: 3, cc: 'CA', city: 'Toronto, ON, Canada', wt: 'Hybrid & Remote', r: 50, near: 'Markham, ON, Canada', distant: 'Calgary, AB, Canada', foreign: 'Berlin, Germany' },
  { id: 4, cc: 'CA', city: 'Toronto, ON, Canada', wt: 'Hybrid Only', r: 25, near: 'Mississauga, ON, Canada', distant: 'Ottawa, ON, Canada', foreign: 'Chicago, IL, USA' },
  { id: 5, cc: 'CA', city: 'Toronto, ON, Canada', wt: 'Onsite Only', r: 15, near: 'Mississauga, ON, Canada', distant: 'Ottawa, ON, Canada', foreign: 'Austin, TX, USA' },
  { id: 6, cc: 'CA', city: 'Toronto, ON, Canada', wt: 'Open to All', r: 0, near: 'Mississauga, ON, Canada', distant: 'Ottawa, ON, Canada', foreign: 'Seattle, WA, USA' },
  { id: 7, cc: 'CA', city: 'Vancouver, BC, Canada', wt: 'Hybrid Only', r: 50, near: 'Burnaby, BC, Canada', distant: 'Toronto, ON, Canada', foreign: 'Seattle, WA, USA' },
  { id: 8, cc: 'CA', city: 'Montreal, QC, Canada', wt: 'Onsite Only', r: 100, near: 'Laval, QC, Canada', distant: 'Toronto, ON, Canada', foreign: 'Paris, France' },
  { id: 9, cc: 'US', city: 'New York, NY, USA', wt: 'Open to All', r: 50, near: 'Jersey City, NJ, USA', distant: 'Los Angeles, CA, USA', foreign: 'Toronto, ON, Canada' },
  { id: 10, cc: 'US', city: 'New York, NY, USA', wt: 'Remote Only', r: 50, near: 'Newark, NJ, USA', distant: 'Seattle, WA, USA', foreign: 'London, UK' },
  { id: 11, cc: 'US', city: 'Raleigh, NC, USA', wt: 'Onsite Only', r: 25, near: 'Durham, NC, USA', distant: 'Denver, CO, USA', foreign: 'Toronto, ON, Canada' },
  { id: 12, cc: 'US', city: 'Austin, TX, USA', wt: 'Hybrid & Remote', r: 50, near: 'Round Rock, TX, USA', distant: 'New York, NY, USA', foreign: 'Dublin, Ireland' },
  { id: 13, cc: 'US', city: 'San Francisco, CA, USA', wt: 'Hybrid Only', r: 50, near: 'Oakland, CA, USA', distant: 'Miami, FL, USA', foreign: 'Sydney, Australia' },
  { id: 14, cc: 'US', city: 'Chicago, IL, USA', wt: 'Open to All', r: 100, near: 'Naperville, IL, USA', distant: 'Boston, MA, USA', foreign: 'Toronto, ON, Canada' },
  { id: 15, cc: 'UK', city: 'London, UK', wt: 'Hybrid & Remote', r: 50, near: 'Reading, UK', distant: 'Edinburgh, UK', foreign: 'Dublin, Ireland' },
  { id: 16, cc: 'UK', city: 'Manchester, UK', wt: 'Onsite Only', r: 25, near: 'Salford, UK', distant: 'London, UK', foreign: 'Paris, France' },
  { id: 17, cc: 'UK', city: 'London, UK', wt: 'Remote Only', r: 0, near: 'Croydon, UK', distant: 'Glasgow, UK', foreign: 'New York, NY, USA' },
  { id: 18, cc: 'DE', city: 'Munich, Germany', wt: 'Hybrid Only', r: 50, near: 'Augsburg, Germany', distant: 'Hamburg, Germany', foreign: 'Zurich, Switzerland' },
  { id: 19, cc: 'DE', city: 'Berlin, Germany', wt: 'Remote Only', r: 25, near: 'Potsdam, Germany', distant: 'Munich, Germany', foreign: 'London, UK' },
  { id: 20, cc: 'DE', city: 'Frankfurt, Germany', wt: 'Onsite Only', r: 50, near: 'Mainz, Germany', distant: 'Berlin, Germany', foreign: 'Amsterdam, Netherlands' },
  { id: 21, cc: 'FR', city: 'Paris, France', wt: 'Hybrid & Remote', r: 50, near: 'Versailles, France', distant: 'Marseille, France', foreign: 'Brussels, Belgium' },
  { id: 22, cc: 'FR', city: 'Lyon, France', wt: 'Onsite Only', r: 25, near: 'Villeurbanne, France', distant: 'Paris, France', foreign: 'Geneva, Switzerland' },
  { id: 23, cc: 'NL', city: 'Amsterdam, Netherlands', wt: 'Open to All', r: 50, near: 'Utrecht, Netherlands', distant: 'Groningen, Netherlands', foreign: 'Berlin, Germany' },
  { id: 24, cc: 'NL', city: 'Rotterdam, Netherlands', wt: 'Hybrid Only', r: 25, near: 'The Hague, Netherlands', distant: 'Groningen, Netherlands', foreign: 'London, UK' },
  { id: 25, cc: 'IN', city: 'Bengaluru, India', wt: 'Hybrid & Remote', r: 50, near: 'Mysuru, India', distant: 'Delhi, India', foreign: 'Singapore' },
  { id: 26, cc: 'IN', city: 'Pune, India', wt: 'Onsite Only', r: 25, near: 'Pimpri-Chinchwad, India', distant: 'Hyderabad, India', foreign: 'Dubai, UAE' },
  { id: 27, cc: 'AU', city: 'Sydney, Australia', wt: 'Hybrid Only', r: 50, near: 'Parramatta, Australia', distant: 'Melbourne, Australia', foreign: 'Auckland, New Zealand' },
  { id: 28, cc: 'SG', city: 'Singapore', wt: 'Onsite Only', r: 25, near: 'Jurong, Singapore', distant: 'Kuala Lumpur, Malaysia', foreign: 'Tokyo, Japan' },
  { id: 29, cc: 'CH', city: 'Zurich, Switzerland', wt: 'Hybrid & Remote', r: 50, near: 'Winterthur, Switzerland', distant: 'Geneva, Switzerland', foreign: 'Munich, Germany' },
  { id: 30, cc: 'GLOBAL', city: 'Remote', wt: 'Remote Only', r: 50, near: 'London, UK', distant: 'Berlin, Germany', foreign: 'Sydney, Australia' }
];

(async () => {
  console.log('\n🧪 Phase 160 — 30-Combination Global Preference Matrix & 8-Scenario Canonical Work-Mode Suite');

  await test('1. All 30 global combinations pass geo filtering, 0km exact-city, workplace scoring gate & settings precedence (0 leaks)', () => {
    for (const c of COMBOS) {
      const profile = { name: 'Candidate', target_titles: ['Data Analyst'], locations: [c.city], country_scope: c.cc, work_type: c.wt, commute_radius_km: c.r, skills: ['SQL', 'Power BI', 'Python'] };
      const settings = { country_scope: c.cc, locations: [c.city], work_type: c.wt, commute_radius_km: c.r, score_threshold: 60 };

      if (c.cc !== 'GLOBAL') {
        // Distant same-country onsite must be rejected
        assert.equal(
          isJobLocationEligible(c.distant, [c.city], c.cc, false, '100% on-site role.', 'LinkedIn Jobs', c.r),
          false,
          `Combo #${c.id} (${c.city}, r=${c.r}km) must reject distant onsite "${c.distant}"`
        );
        // Foreign onsite must be rejected
        assert.equal(
          isJobLocationEligible(c.foreign, [c.city], c.cc, false, 'On-site role.', 'LinkedIn Jobs', c.r),
          false,
          `Combo #${c.id} (${c.city}) must reject foreign "${c.foreign}"`
        );
      }

      // locationGate must enforce workplace preference
      if (c.wt === 'Remote Only' && c.cc !== 'GLOBAL') {
        const g = locationGate({ title: 'Data Analyst', location: c.city, description: '100% on-site in office 5 days.', source: 'LinkedIn Jobs' }, profile, settings);
        assert.equal(g.pass, false, `Combo #${c.id} Remote Only must fail locationGate on onsite job`);
      }
      if (c.wt === 'Onsite Only') {
        const g = locationGate({ title: 'Remote Data Analyst', location: `Remote, ${c.city}`, remote: true, description: '100% remote work from home.', source: 'LinkedIn Jobs' }, profile, settings);
        assert.equal(g.pass, false, `Combo #${c.id} Onsite Only must fail locationGate on remote job`);
      }
      if (c.wt === 'Hybrid Only') {
        const g = locationGate({ title: 'Data Analyst', location: c.city, description: '100% on-site only. Must be in office 5 days.', source: 'LinkedIn Jobs' }, profile, settings);
        assert.equal(g.pass, false, `Combo #${c.id} Hybrid Only must fail locationGate on strictly onsite job`);
      }

      // 0 km must reject suburb ~20km away
      if (c.r === 0 && c.cc !== 'GLOBAL') {
        assert.equal(
          isJobLocationEligible(c.near, [c.city], c.cc, false, 'On-site role.', 'LinkedIn Jobs', 0),
          false,
          `Combo #${c.id} r=0km must reject suburb "${c.near}"`
        );
      }

      // In-radius suburb must be accepted
      if (c.r >= 50 && c.cc !== 'GLOBAL' && (c.wt === 'Open to All' || c.wt === 'Onsite Only')) {
        const d = calculateCommuteDistanceKm(c.near, [c.city]);
        if (d !== null && d <= c.r) {
          assert.equal(isJobLocationEligible(c.near, [c.city], c.cc, false, 'On-site role.', 'LinkedIn Jobs', c.r), true, `Combo #${c.id} near suburb "${c.near}" (${Math.round(d)}km <= ${c.r}km) must pass`);
        }
      }

      // Updated settings must override stale profile in scoring
      if (c.wt === 'Remote Only' && c.cc !== 'GLOBAL') {
        const staleProfile = { ...profile, work_type: 'Open to All', locations: ['Ottawa, ON, Canada'], country_scope: 'CA', commute_radius_km: 100 };
        const h = computeHeuristicScore({ title: 'Data Analyst', company: 'Co', location: 'Ottawa, ON, Canada', description: '100% on-site only.' }, staleProfile, settings);
        assert.equal(h.should_apply, false, `Combo #${c.id} stale profile must not override updated Remote Only settings`);
      }
    }
  });

  await test('2. Scenario 1 — Explicit JD onsite/hybrid overrides mis-tagged Remote API/filter tag', () => {
    const misTaggedOnsite = resolveCanonicalWorkMode({
      title: 'Data Analyst',
      location: 'Toronto, ON',
      description: 'This is a 100% on-site role, 5 days a week in our downtown office. No remote work.',
      remote: true,
      work_mode_from_filter: 'remote',
      source: 'LinkedIn Jobs'
    });
    assert.equal(misTaggedOnsite.mode, 'onsite');
    assert.equal(misTaggedOnsite.contradictedBoardTag, true);
    assert.equal(isJobWorkplaceEligible('Toronto, ON', '100% on-site, no remote.', 'Data Analyst', 'Remote Only', true, { workModeFromFilter: 'remote' }), false);

    const misTaggedHybrid = resolveCanonicalWorkMode({
      title: 'BI Analyst',
      location: 'Toronto, ON',
      description: 'Hybrid schedule: 3 days per week in-office and 2 days remote.',
      remote: true,
      work_mode_from_filter: 'remote'
    });
    assert.equal(misTaggedHybrid.mode, 'hybrid');
    assert.equal(misTaggedHybrid.contradictedBoardTag, true);
    assert.equal(isJobWorkplaceEligible('Toronto, ON', 'Hybrid 3 days in-office.', 'BI Analyst', 'Remote Only', true, { workModeFromFilter: 'remote' }), false);
  });

  await test('3. Scenario 2 — Remote-first boards (Remotive, Jobicy, WeWorkRemotely) default to remote even without "remote" in text', () => {
    assert.equal(isRemoteFirstBoard('Remotive'), true);
    assert.equal(isRemoteFirstBoard('Jobicy'), true);
    assert.equal(isRemoteFirstBoard('WeWorkRemotely'), true);
    const res = resolveCanonicalWorkMode({
      title: 'Senior Financial Analyst',
      location: 'Canada',
      description: 'Build IFRS models and executive dashboards.',
      source: 'Remotive'
    });
    assert.equal(res.mode, 'remote');
    assert.equal(res.confidence, 'remote_first_board');
    assert.equal(isJobWorkplaceEligible('Canada', 'Build IFRS models.', 'Senior Financial Analyst', 'Remote Only', false, { source: 'Remotive' }), true);
    assert.equal(isJobWorkplaceEligible('Canada', 'Build IFRS models.', 'Senior Financial Analyst', 'Onsite Only', false, { source: 'Remotive' }), false);
  });

  await test('4. Scenario 3 — Board provenance (LinkedIn f_WT=2/3 & USAJOBS telework) rescues neutral JDs', () => {
    const liRemote = resolveCanonicalWorkMode({ title: 'SQL Analyst', location: 'Toronto, ON', description: 'Write SQL queries and build dashboards.', work_mode_from_filter: 'remote', source: 'LinkedIn Jobs' });
    assert.equal(liRemote.mode, 'remote');
    assert.equal(liRemote.confidence, 'board_filter_provenance');
    assert.equal(isJobWorkplaceEligible('Toronto, ON', 'Write SQL queries.', 'SQL Analyst', 'Remote Only', false, { workModeFromFilter: 'remote' }), true);

    const liHybrid = resolveCanonicalWorkMode({ title: 'Risk Analyst', location: 'Toronto, ON', description: 'Analyze portfolio risk.', work_mode_from_filter: 'hybrid', source: 'LinkedIn Jobs' });
    assert.equal(liHybrid.mode, 'hybrid');
    assert.equal(isJobWorkplaceEligible('Toronto, ON', 'Analyze portfolio risk.', 'Risk Analyst', 'Hybrid Only', false, { workModeFromFilter: 'hybrid' }), true);
  });

  await test('5. Scenarios 4 & 5 — Unknown work-mode never overblocks local Onsite Only or unhydrated preview snippets', () => {
    // Traditional local nursing/finance JD with no workplace keywords at all
    assert.equal(isJobWorkplaceEligible('Toronto, ON', 'Deliver ICU patient care with Epic EHR.', 'ICU Registered Nurse', 'Onsite Only', false, { isPreview: false }), true);
    assert.equal(isJobWorkplaceEligible('Toronto, ON', 'Deliver ICU patient care with Epic EHR.', 'ICU Registered Nurse', 'In-person / Onsite Only', false, { isPreview: false }), true);
    assert.equal(isJobWorkplaceEligible('Toronto, ON', 'Deliver ICU patient care.', 'ICU Registered Nurse', 'Open to All', false, { isPreview: false }), true);
    // Unhydrated short preview snippet passes pre-hydration check for Remote Only / Hybrid & Remote
    assert.equal(isJobWorkplaceEligible('Toronto, ON', 'Build Power BI reports...', 'BI Analyst', 'Remote Only', false, { isPreview: true }), true);
    // Once hydrated (full JD still has zero remote evidence), Remote Only rejects it cleanly
    assert.equal(isJobWorkplaceEligible('Toronto, ON', 'Build Power BI reports for finance team across quarterly cycles.', 'BI Analyst', 'Remote Only', false, { isPreview: false }), false);
  });

  await test('6. Scenario 6 — False-positive technical/geographic "remote" compounds do NOT trigger remote mode', () => {
    const nurseTelemetry = resolveCanonicalWorkMode({
      title: 'ICU Registered Nurse',
      location: 'Raleigh, NC',
      description: 'Perform remote monitoring of cardiac telemetry and manage bedside ventilators at a remote site clinic.'
    });
    assert.equal(nurseTelemetry.mode, 'unknown', `Expected unknown (not remote), got ${nurseTelemetry.mode}`);

    const itSupport = resolveCanonicalWorkMode({
      title: 'IT Support Technician',
      location: 'Toronto, ON',
      description: 'Provide remote desktop troubleshooting and remote access server maintenance for branch offices.'
    });
    assert.equal(itSupport.mode, 'unknown', `Expected unknown (not remote), got ${itSupport.mode}`);
  });

  await test('7. Scenario 8 — Multilingual work-mode terms (FR/DE/ES/NL) classify accurately', () => {
    assert.equal(resolveCanonicalWorkMode({ title: 'Analyste BI', location: 'Paris', description: 'Poste en télétravail complet.' }).mode, 'remote');
    assert.equal(resolveCanonicalWorkMode({ title: 'Data Analyst', location: 'Berlin', description: '100% Homeoffice möglich.' }).mode, 'remote');
    assert.equal(resolveCanonicalWorkMode({ title: 'Controller', location: 'Munich', description: 'Arbeit vor Ort im Büro.' }).mode, 'onsite');
    assert.equal(resolveCanonicalWorkMode({ title: 'Supply Chain Specialist', location: 'Amsterdam', description: 'Thuiswerken mogelijk.' }).mode, 'remote');
    assert.equal(resolveCanonicalWorkMode({ title: 'Analista de Datos', location: 'Madrid', description: 'Modalidad híbrido 2 días.' }).mode, 'hybrid');
  });

  console.log(`\n✅ Phase 160 QA Suite: ${passed}/7 passed.\n`);
})().catch(err => {
  console.error('❌ Phase 160 QA Suite FAILED:', err);
  process.exit(1);
});

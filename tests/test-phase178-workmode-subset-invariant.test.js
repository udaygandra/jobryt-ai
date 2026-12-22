'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { buildLinkedIn, buildAdzuna } = require('../scripts/engine/board-requests');
const { isJobWorkplaceEligible, isJobLocationEligible } = require('../scripts/core/geo-helper');

const MARKETS = [
  { scope: 'CA', countryCode: 'ca', cityQuery: 'Toronto, ON, Canada', loc: 'Toronto, ON, Canada', role: 'Data Analyst' },
  { scope: 'US', countryCode: 'us', cityQuery: 'Austin, TX, USA', loc: 'Austin, TX, USA', role: 'Registered Nurse' },
  { scope: 'GB', countryCode: 'gb', cityQuery: 'London, UK', loc: 'London, UK', role: 'Financial Analyst' },
  { scope: 'DE', countryCode: 'de', cityQuery: 'Munich, Germany', loc: 'Munich, Germany', role: 'Mechanical Engineer' }
];

test('1. LinkedIn & Adzuna Query Lattice across CA, US, GB, DE: Hybrid Only & Remote Only ⊆ Hybrid & Remote; all ⊆ Open to All', () => {
  for (const m of MARKETS) {
    const baseCtx = { role: m.role, loc: m.loc, cityQuery: m.cityQuery, scope: m.scope, radiusKm: 50, freshnessHours: 24 };

    // A. LinkedIn variants
    const liRemote = buildLinkedIn({ ...baseCtx, workType: 'Remote Only' }, { pages: 1 });
    const liHybrid = buildLinkedIn({ ...baseCtx, workType: 'Hybrid Only' }, { pages: 1 });
    const liHybRem = buildLinkedIn({ ...baseCtx, workType: 'Hybrid & Remote' }, { pages: 1 });
    const liOnsite = buildLinkedIn({ ...baseCtx, workType: 'In-person / Onsite Only' }, { pages: 1 });
    const liAll = buildLinkedIn({ ...baseCtx, workType: 'Open to All' }, { pages: 1 });

    const toUrlSet = (variants) => new Set(variants.flatMap(v => v.urls));
    const sRemote = toUrlSet(liRemote);
    const sHybrid = toUrlSet(liHybrid);
    const sHybRem = toUrlSet(liHybRem);
    const sAll = toUrlSet(liAll);

    for (const u of sRemote) {
      assert.ok(sHybRem.has(u), `[LinkedIn ${m.scope}] Remote Only URL must be in Hybrid & Remote`);
      assert.ok(sAll.has(u), `[LinkedIn ${m.scope}] Remote Only URL must be in Open to All`);
    }
    for (const u of sHybrid) {
      assert.ok(sHybRem.has(u), `[LinkedIn ${m.scope}] Hybrid Only URL must be in Hybrid & Remote`);
    }
    assert.ok(liAll.some(v => v.mode === 'any-local' && !v.urls[0].includes('f_WT=')), `[LinkedIn ${m.scope}] Open to All must include unfiltered local query`);
    assert.ok(liOnsite.some(v => v.mode === 'onsite' && v.urls[0].includes('f_WT=1')), `[LinkedIn ${m.scope}] Onsite Only must use f_WT=1`);

    // B. Adzuna passes
    const azOpts = { appId: 'id', appKey: 'key', countryCode: m.countryCode, pages: 1 };
    const azRemote = new Set(buildAdzuna({ ...baseCtx, workType: 'Remote Only' }, azOpts).map(r => r.url));
    const azHybrid = new Set(buildAdzuna({ ...baseCtx, workType: 'Hybrid Only' }, azOpts).map(r => r.url));
    const azHybRem = new Set(buildAdzuna({ ...baseCtx, workType: 'Hybrid & Remote' }, azOpts).map(r => r.url));
    const azAll = new Set(buildAdzuna({ ...baseCtx, workType: 'Open to All' }, azOpts).map(r => r.url));

    for (const u of azRemote) {
      assert.ok(azHybRem.has(u), `[Adzuna ${m.scope}] Remote Only URL must be in Hybrid & Remote`);
      assert.ok(azAll.has(u), `[Adzuna ${m.scope}] Remote Only URL must be in Open to All`);
    }
    for (const u of azHybrid) {
      assert.ok(azHybRem.has(u), `[Adzuna ${m.scope}] Hybrid Only URL must be in Hybrid & Remote`);
    }
    assert.ok([...azAll].some(u => u.includes('where=') && !u.includes('what_or=')), `[Adzuna ${m.scope}] Open to All must include unfiltered local query`);
  }
});

test('2. Post-Hydration Workplace Filter Lattice + Strict 0-Leak Precision across all 5 work types', () => {
  const corpus = [
    {
      id: 'verified_remote',
      title: 'Senior Data Analyst (Remote)',
      location: 'Canada',
      description: 'This is a 100% remote position anywhere in Canada.',
      remote: true,
      opts: { workMode: 'remote', workModeConfidence: 'explicit_text', source: 'linkedin_jobs', postHydration: true }
    },
    {
      id: 'verified_hybrid',
      title: 'BI Analyst - Hybrid',
      location: 'Toronto, ON, Canada',
      description: 'Hybrid role: 2 days per week in our downtown Toronto office, 3 days work from home.',
      remote: false,
      opts: { workMode: 'hybrid', workModeConfidence: 'explicit_text', source: 'linkedin_jobs', postHydration: true }
    },
    {
      id: 'verified_onsite',
      title: 'Financial Analyst',
      location: 'Toronto, ON, Canada',
      description: 'This is a 100% onsite in-office role at our Toronto headquarters (5 days per week on-site).',
      remote: false,
      opts: { workMode: 'onsite', workModeConfidence: 'explicit_text', source: 'adzuna', postHydration: true }
    },
    {
      id: 'contradicted_remote_filter_actually_onsite',
      title: 'Operations Analyst',
      location: 'Toronto, ON, Canada',
      description: 'Must work 100% onsite at our Toronto facility. No remote work available.',
      remote: false,
      opts: { workMode: 'onsite', workModeFromFilter: 'remote', workModeConfidence: 'explicit_text', source: 'linkedin_jobs', postHydration: true }
    }
  ];

  const evalSet = (workType) => new Set(
    corpus
      .filter(j => isJobWorkplaceEligible(j.location, j.description, j.title, workType, j.remote, j.opts))
      .map(j => j.id)
  );

  const rOnly = evalSet('Remote Only');
  const hOnly = evalSet('Hybrid Only');
  const oOnly = evalSet('In-person / Onsite Only');
  const hAndR = evalSet('Hybrid & Remote');
  const openAll = evalSet('Open to All');

  // Strict 0-leak precision assertions
  assert.deepEqual([...rOnly], ['verified_remote'], 'Remote Only must accept ONLY verified remote (0 leaks)');
  assert.deepEqual([...hOnly], ['verified_hybrid'], 'Hybrid Only must accept ONLY verified hybrid (0 leaks)');
  assert.equal(oOnly.has('verified_remote'), false, 'Onsite Only must reject verified remote');
  assert.equal(oOnly.has('verified_hybrid'), false, 'Onsite Only must reject verified hybrid');
  assert.ok(oOnly.has('verified_onsite'), 'Onsite Only must accept verified onsite');
  assert.equal(hAndR.has('verified_onsite'), false, 'Hybrid & Remote must reject verified onsite (0 leaks)');
  assert.equal(hAndR.has('contradicted_remote_filter_actually_onsite'), false, 'Hybrid & Remote must reject contradicted onsite');

  // Strict mathematical subset lattice assertions
  for (const id of rOnly) {
    assert.ok(hAndR.has(id), 'Remote Only must be a subset of Hybrid & Remote');
    assert.ok(openAll.has(id), 'Remote Only must be a subset of Open to All');
  }
  for (const id of hOnly) {
    assert.ok(hAndR.has(id), 'Hybrid Only must be a subset of Hybrid & Remote');
    assert.ok(openAll.has(id), 'Hybrid Only must be a subset of Open to All');
  }
  for (const id of oOnly) {
    assert.ok(openAll.has(id), 'Onsite Only must be a subset of Open to All');
  }
  for (const id of hAndR) {
    assert.ok(openAll.has(id), 'Hybrid & Remote must be a subset of Open to All');
  }
});

test('3. Country-wide remote jobs pass geo-eligibility while far-away onsite jobs are strictly rejected', () => {
  assert.equal(
    isJobLocationEligible('Canada', ['Toronto, ON, Canada'], 'CA', true, 'Remote data analyst in Canada', 'linkedin_jobs', 50),
    true,
    'Country-wide remote job in Canada must pass geo-eligibility for Toronto candidate'
  );
  assert.equal(
    isJobLocationEligible('Vancouver, BC, Canada', ['Toronto, ON, Canada'], 'CA', false, 'Onsite in Vancouver 5 days/week', 'linkedin_jobs', 50),
    false,
    'Far-away onsite job in Vancouver must be rejected for Toronto candidate (50km radius)'
  );
});

test('4. fetch-all-boards.js fixes LinkedIn Open to All branch ordering and Global Remote Feeds gate', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'engine', 'fetch-all-boards.js'), 'utf8');
  const liStart = src.indexOf('async function fetchLinkedIn(');
  const liSlice = src.slice(liStart, liStart + 3500);
  const anyIdx = liSlice.indexOf('else if (modes.any || (modes.remote && modes.hybrid && modes.onsite))');
  const hybRemIdx = liSlice.indexOf('else if (modes.hybrid && modes.remote)');
  assert.ok(anyIdx > -1 && hybRemIdx > -1 && anyIdx < hybRemIdx, 'Open to All branch must precede Hybrid & Remote branch in fetchLinkedIn');
  assert.ok(src.includes('parseWorkModes(candidateWorkType).remote'), 'Global Remote Feeds must run whenever candidate accepts remote');
});

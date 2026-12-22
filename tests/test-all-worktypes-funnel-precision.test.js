/**
 * tests/test-all-worktypes-funnel-precision.test.js
 * Exhaustive regression verification across ALL 5 workplace preferences:
 *   1. Open to All
 *   2. Remote Only
 *   3. Hybrid & Remote
 *   4. Hybrid Only
 *   5. In-person / Onsite Only
 * Across 5 countries (CA, US, GB, DE, FR), multi-industry professions, DTO roundtrips,
 * post-hydration pre-LLM gating, Canada Job Bank date parsing, canonical URL/req dedup,
 * and EU-scoped ArbeitNow board routing.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  normalizeJob,
  toLightweightJobDTO,
  canonicalizeListingUrl,
  extractRequisitionToken
} = require('../scripts/engine/node-logic');
const { resolveCanonicalWorkMode, classifyWorkMode } = require('../scripts/engine/board-requests');
const { locationGate } = require('../scripts/engine/scoring-v2');
const { getBoardsForCountry } = require('../scripts/core/country-boards-registry');
const { parseJobBankPostedDate, ARBEITNOW_ELIGIBLE_SCOPES } = require('../scripts/engine/fetch-all-boards');

const WORK_TYPES = [
  'Open to All',
  'Remote Only',
  'Hybrid & Remote',
  'Hybrid Only',
  'In-person / Onsite Only'
];

const MATRIX_JOBS = [
  {
    name: 'LI f_WT=2 Remote (no remote word in JD)',
    raw: { id: 'li_1', source: 'LinkedIn Jobs', title: 'BI Analyst', company: 'Medavie', location: 'New Brunswick, Canada', remote: true, work_mode_from_filter: 'remote', description: 'Analyze SQL dashboards and Power BI reports for healthcare teams across Canada.' },
    expectedMode: 'remote',
    country: 'CA'
  },
  {
    name: 'LI f_WT=3 Hybrid (no hybrid word in JD)',
    raw: { id: 'li_2', source: 'LinkedIn Jobs', title: 'Financial Analyst', company: 'RBC', location: 'Toronto, ON, Canada', remote: false, work_mode_from_filter: 'hybrid', description: 'Support capital markets FP&A reporting and GAAP reconciliation.' },
    expectedMode: 'hybrid',
    country: 'CA'
  },
  {
    name: 'LI f_WT=1 Onsite (no onsite word in JD)',
    raw: { id: 'li_3', source: 'LinkedIn Jobs', title: 'Registered Nurse', company: 'UHN', location: 'Toronto, ON, Canada', remote: false, work_mode_from_filter: 'onsite', description: 'Deliver acute patient care in ICU and document in Epic EHR.' },
    expectedMode: 'onsite',
    country: 'CA'
  },
  {
    name: 'LI f_WT=2 Remote but hydrated JD says Hybrid',
    raw: { id: 'li_4', source: 'LinkedIn Jobs', title: 'BI Analyst II', company: 'Beanfield', location: 'Toronto, ON, Canada', remote: true, work_mode_from_filter: 'remote', description: 'Hybrid role: 3 days in office at downtown Toronto HQ, 2 days WFH.' },
    expectedMode: 'hybrid',
    country: 'CA'
  },
  {
    name: 'LI f_WT=3 Hybrid but hydrated JD says 100% On-site',
    raw: { id: 'li_5', source: 'LinkedIn Jobs', title: 'Mechanical Engineer', company: 'Magna', location: 'Markham, ON, Canada', remote: false, work_mode_from_filter: 'hybrid', description: 'This is a strictly on-site 5 days a week manufacturing plant role.' },
    expectedMode: 'onsite',
    country: 'CA'
  },
  {
    name: 'JobBank Hybrid phrased as eligible WFH part of time',
    raw: { id: 'jb_1', source: 'Canada Job Bank', title: 'Business Analyst', company: 'City of Calgary', location: 'Calgary (AB)', description: 'This position may be eligible to work from home for at least part of the time as one of several flexible options.' },
    expectedMode: 'hybrid',
    country: 'CA'
  },
  {
    name: 'Adzuna Onsite UK (no work-mode words in JD)',
    raw: { id: 'az_1', source: 'Adzuna', title: 'Civil Engineer', company: 'Balfour', location: 'London, UK', description: 'Design structural bridges and review site drainage blueprints in London.' },
    expectedMode: 'unknown',
    country: 'GB'
  },
  {
    name: 'Remotive Remote-first (no remote word in JD)',
    raw: { id: 'rm_1', source: 'Remotive', title: 'Data Analyst', company: 'Acme', location: 'Canada', description: 'Build dbt models and Looker dashboards for SaaS growth metrics.' },
    expectedMode: 'remote',
    country: 'CA'
  },
  {
    name: 'German Hybrid (2 Tage vor Ort + 3 Tage Homeoffice)',
    raw: { id: 'de_1', source: 'LinkedIn Jobs', title: 'Data Analyst', company: 'SAP', location: 'Berlin, Germany', description: 'Flexible Arbeitszeiten, 2 Tage vor Ort im Buero und 3 Tage Homeoffice.' },
    expectedMode: 'hybrid',
    country: 'DE'
  },
  {
    name: 'French Onsite (Presentiel a Paris)',
    raw: { id: 'fr_1', source: 'LinkedIn Jobs', title: 'Comptable Senior', company: 'BNP', location: 'Paris, France', description: 'Poste en presentiel a Paris, maitrise IFRS et SAP requise.' },
    expectedMode: 'onsite',
    country: 'FR'
  },
  {
    name: 'Hospital Nurse Onsite with remote patient monitoring false positive',
    raw: { id: 'us_1', source: 'Adzuna', title: 'ICU Nurse', company: 'Mayo Clinic', location: 'New York, NY, USA', description: 'Perform bedside ICU triage and remote patient monitoring telemetry.' },
    expectedMode: 'unknown',
    country: 'US'
  },
  {
    name: 'Hybrid role phrased as 2 days in office / 3 days WFH',
    raw: { id: 'ca_6', source: 'Adzuna', title: 'Product Manager', company: 'Shopify', location: 'Toronto, ON, Canada', description: 'We work 2 days in office and 3 days from home each week in Toronto.' },
    expectedMode: 'hybrid',
    country: 'CA'
  },
  {
    name: 'Explicit on-site position without 100% modifier',
    raw: { id: 'ca_7', source: 'LinkedIn Jobs', title: 'Business Analyst', company: 'Lock Search Group', location: 'Markham, ON, Canada', description: 'This is an on-site position located in Markham, Ontario.' },
    expectedMode: 'onsite',
    country: 'CA'
  }
];

const COUNTRY_PROFILES = {
  CA: { locations: ['Toronto, ON, Canada'], country_scope: 'CA', commute_radius_km: 25 },
  GB: { locations: ['London, UK'], country_scope: 'GB', commute_radius_km: 25 },
  DE: { locations: ['Berlin, Germany'], country_scope: 'DE', commute_radius_km: 25 },
  FR: { locations: ['Paris, France'], country_scope: 'FR', commute_radius_km: 25 },
  US: { locations: ['New York, NY, USA'], country_scope: 'US', commute_radius_km: 25 }
};

test('1. normalizeJob & toLightweightJobDTO preserve remote, work_mode, and work_mode_from_filter', () => {
  const norm = normalizeJob({
    id: 'li_999',
    source: 'LinkedIn Jobs',
    title: 'Data Analyst',
    company: 'Medavie',
    location: 'New Brunswick, Canada',
    remote: true,
    work_mode: 'remote',
    work_mode_from_filter: 'remote',
    description: 'SQL and Power BI analytics.'
  });
  assert.equal(norm.remote, true);
  assert.equal(norm.work_mode, 'remote');
  assert.equal(norm.work_mode_from_filter, 'remote');

  const dto = toLightweightJobDTO({
    id: 'li_998',
    source: 'LinkedIn Jobs',
    title: 'Financial Analyst',
    company: 'RBC',
    location: 'Toronto, ON, Canada',
    remote: false,
    work_mode_from_filter: 'hybrid',
    description: '<p>FP&amp;A reporting</p>'
  });
  assert.equal(dto.remote, false);
  assert.equal(dto.work_mode_from_filter, 'hybrid');
  assert.equal(resolveCanonicalWorkMode(dto).mode, 'hybrid');
});

test('2. All 5 workplace types x 5 countries x 13 edge-case jobs = 65/65 exact matches (0 gaps)', () => {
  for (const tc of MATRIX_JOBS) {
    const dto = toLightweightJobDTO(tc.raw, tc.raw.source);
    const resolved = resolveCanonicalWorkMode(dto);
    assert.equal(
      resolved.mode,
      tc.expectedMode,
      `Canonical mode mismatch for [${tc.name}]: expected ${tc.expectedMode}, got ${resolved.mode}`
    );

    const s1 = classifyWorkMode(dto.title, dto.location, dto.description, {
      sourceRemote: dto.remote === true,
      workMode: dto.work_mode || '',
      workModeFromFilter: dto.work_mode_from_filter || '',
      source: dto.source || ''
    });
    assert.equal(s1, tc.expectedMode, `Stage 1 classifyWorkMode mismatch for [${tc.name}]`);
  }

  for (const wt of WORK_TYPES) {
    for (const tc of MATRIX_JOBS) {
      const dto = toLightweightJobDTO(tc.raw, tc.raw.source);
      const settings = { ...COUNTRY_PROFILES[tc.country], work_type: wt };
      const gate = locationGate(dto, {}, settings);
      const isSameCity = /toronto|markham|london|berlin|paris|new york/i.test(tc.raw.location);

      let expectedPass = false;
      if (wt === 'Open to All') expectedPass = (tc.expectedMode === 'remote') || isSameCity;
      else if (wt === 'Remote Only') expectedPass = (tc.expectedMode === 'remote');
      else if (wt === 'Hybrid & Remote') expectedPass = (tc.expectedMode === 'remote') || (tc.expectedMode === 'hybrid' && isSameCity);
      else if (wt === 'Hybrid Only') expectedPass = (tc.expectedMode === 'hybrid' && isSameCity);
      else if (wt === 'In-person / Onsite Only') expectedPass = ((tc.expectedMode === 'onsite' || tc.expectedMode === 'unknown') && isSameCity);

      assert.equal(
        gate.pass,
        expectedPass,
        `Gate mismatch [wt="${wt}"] [${tc.name}]: expectedPass=${expectedPass}, actualPass=${gate.pass} (mode=${gate.mode}, score=${gate.score}, reason=${gate.reason})`
      );
    }
  }
});

test('3. Canada Job Bank date parser extracts English & French posting dates and returns null if absent', () => {
  const enIso = parseJobBankPostedDate('', 'Title posted on CareerBeacon\nPosted on\nNovember 16, 2026\nby City of Calgary');
  assert.ok(enIso && enIso.startsWith('2026-11-16'), `Expected 2026-11-16, got ${enIso}`);

  const frIso = parseJobBankPostedDate('<li class="date">Publié le 14 décembre 2026</li>', '');
  assert.ok(frIso && frIso.startsWith('2026-12-14'), `Expected 2026-12-14, got ${frIso}`);

  const missingIso = parseJobBankPostedDate('<div>No date here</div>', 'No posting date');
  assert.equal(missingIso, null);
});

test('4. canonicalizeListingUrl & extractRequisitionToken deduplicate tracking params and req IDs', () => {
  const u1 = canonicalizeListingUrl('https://www.linkedin.com/jobs/view/12345/?utm_source=email&trk=abc&refId=999');
  const u2 = canonicalizeListingUrl('https://www.linkedin.com/jobs/view/12345/');
  assert.equal(u1, u2);

  assert.equal(extractRequisitionToken('RQ00381 - Remote BI Analyst', ''), 'RQ00381');
  assert.equal(extractRequisitionToken('Senior Nurse', 'https://jobs.example.com/JR-48291'), 'JR48291');
});

test('5. ArbeitNow is geo-scoped to EU/UK/GLOBAL and excluded from Americas/APAC scans', () => {
  for (const nonEu of ['CA', 'US', 'AU', 'IN', 'SG', 'JP', 'BR', 'AE']) {
    const ids = getBoardsForCountry(nonEu).map(b => b.id);
    assert.ok(!ids.includes('arbeitnow'), `Expected arbeitnow excluded for ${nonEu}`);
    assert.ok(!ARBEITNOW_ELIGIBLE_SCOPES.has(nonEu), `ARBEITNOW_ELIGIBLE_SCOPES should exclude ${nonEu}`);
  }
  for (const eu of ['DE', 'NL', 'GB', 'FR', 'AT', 'CH', 'GLOBAL']) {
    const ids = getBoardsForCountry(eu).map(b => b.id);
    assert.ok(ids.includes('arbeitnow'), `Expected arbeitnow included for ${eu}`);
  }
});

test('6. Post-hydration pre-LLM gate drops mis-tagged Hybrid job BEFORE burning LLM call', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-funnel-'));
  const prevDataDir = process.env.DATA_DIR;
  const prevLastScan = process.env.TEST_LAST_SCAN_FILE;
  process.env.DATA_DIR = tmpDir;
  process.env.TEST_LAST_SCAN_FILE = path.join(tmpDir, 'last_scan.json');

  try {
    // Re-require pipeline with isolated DATA_DIR
    const { executePipelineScan } = require('../src/routes/pipeline');
    let llmCallCount = 0;

    const result = await executePipelineScan({
      source: 'test',
      skipValidation: true,
      targetTitles: ['Business Intelligence Analyst'],
      targetLocations: ['Toronto, ON, Canada'],
      countryScope: 'CA',
      work_type: 'Remote Only',
      freshnessHours: 24,
      minScore: 60,
      injectedRawJobs: [
        {
          id: 'li_mistagged_hybrid',
          title: 'Business Intelligence Analyst',
          company: 'Beanfield',
          location: 'Toronto, ON, Canada',
          remote: true,
          work_mode_from_filter: 'remote',
          created: new Date().toISOString(),
          description: 'BI Analyst preview.',
          redirect_url: 'https://example.com/jobs/mistagged-hybrid',
          source: 'LinkedIn Jobs'
        }
      ],
      hydrateFn: async () =>
        'Full Job Description: Business Intelligence Analyst at Beanfield. This is a Hybrid role requiring 3 days per week in-office in downtown Toronto. Requirements: SQL, Power BI, DAX, ETL, data modeling, and stakeholder reporting across enterprise finance teams.',
      callLlmFn: async () => {
        llmCallCount++;
        return { success: true, rawText: JSON.stringify({ score: 85 }) };
      }
    });

    assert.equal(llmCallCount, 0, 'Hydrated Hybrid job under Remote Only must be dropped BEFORE calling LLM');
    assert.equal(result.stats.scoredCount, 0, 'Dropped post-hydration job should not be scored');
    assert.equal(result.stats.qualifiedCount, 0, 'Dropped post-hydration job should not qualify');
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    if (prevLastScan === undefined) delete process.env.TEST_LAST_SCAN_FILE;
    else process.env.TEST_LAST_SCAN_FILE = prevLastScan;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

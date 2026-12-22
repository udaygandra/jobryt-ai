'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  resolveCanonicalWorkMode,
  isVerifiedWorkModeConfidence
} = require('../scripts/engine/board-requests');
const { normalizeBoardResponseItem } = require('../scripts/engine/board-response-normalizer');
const { isJobWorkplaceEligible } = require('../scripts/core/geo-helper');
const { locationGate } = require('../scripts/engine/scoring-v2');
const { normalizeJob } = require('../scripts/engine/node-logic');

function makeTempEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p165-'));
  fs.mkdirSync(path.join(tmpDir, 'tracking'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'config'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
  return tmpDir;
}

const TEST_PROFILE = {
  basics: { name: 'Global Test Candidate', title: 'Data Analyst', location: 'Toronto, ON, Canada' },
  target_titles: ['Data Analyst', 'Business Intelligence Analyst', 'Power BI Developer', 'Business Analyst'],
  locations: ['Toronto, ON, Canada'],
  country_scope: 'CA',
  skills: ['SQL', 'Python', 'Power BI', 'Tableau', 'Excel', 'Data Modeling'],
  experience: [{ title: 'Senior Data Analyst', company: 'Acme', duration: '4 years', highlights: ['Built SQL & Power BI dashboards'] }]
};

test('1. Explicit Onsite Patterns & Provenance Non-Promotion Guard', () => {
  // Parenthetical onsite (exact Lock Search Group pattern)
  const lockSearch = resolveCanonicalWorkMode({
    title: 'Business Analyst',
    location: 'Markham, Ontario, Canada',
    description: 'Business Analyst Location: Markham, ON (On-site) Lock Search Group is partnering with a mission-driven organization...',
    work_mode_from_filter: 'remote',
    source: 'linkedin_jobs'
  }, { postHydration: true });
  assert.equal(lockSearch.mode, 'onsite', 'Must detect "(On-site)" as explicit onsite');
  assert.equal(lockSearch.confidence, 'explicit_text');
  assert.equal(lockSearch.contradictedBoardTag, true);

  // Labeled metadata & multilingual parentheticals
  const onsiteCases = [
    'Work Type: On-site in downtown Toronto',
    'Workplace: In-office full time',
    'This role is on-site at our London headquarters',
    'Poste basé à Montréal (Présentiel)',
    'Standort: München (Vor Ort)',
    'Ubicación: Madrid (Presencial)',
    'Locatie: Amsterdam (Op locatie)'
  ];
  for (const desc of onsiteCases) {
    const r = resolveCanonicalWorkMode({
      title: 'Financial Analyst',
      location: 'Toronto, ON',
      description: desc,
      work_mode_from_filter: 'remote',
      source: 'linkedin_jobs'
    }, { postHydration: true });
    assert.equal(r.mode, 'onsite', `Expected onsite for: ${desc}`);
    assert.equal(r.confidence, 'explicit_text');
  }

  // Hybrid MUST still beat RE_NEG_REMOTE when both appear
  const hybridSplit = resolveCanonicalWorkMode({
    title: 'Registered Nurse Informatics Analyst',
    location: 'Toronto, ON',
    description: 'Hybrid schedule: 2 days on-site and 3 days remote each week.',
    source: 'adzuna'
  }, { postHydration: true });
  assert.equal(hybridSplit.mode, 'hybrid', 'Hybrid split schedule must stay hybrid');

  // False-positive technical "remote" compounds must NEVER trigger remote
  const falsePosRemote = resolveCanonicalWorkMode({
    title: 'Systems Analyst',
    location: 'Waterloo, ON',
    description: 'Responsible for remote server monitoring, remote access troubleshooting, and remote desktop support from our Waterloo office.',
    work_mode_from_filter: 'remote',
    source: 'adzuna'
  }, { postHydration: true });
  assert.notEqual(falsePosRemote.mode, 'remote', 'Technical remote compounds must never classify as remote work');

  // Confidence helper strictness
  assert.equal(isVerifiedWorkModeConfidence('explicit_text'), true);
  assert.equal(isVerifiedWorkModeConfidence('board_api_field'), true);
  assert.equal(isVerifiedWorkModeConfidence('remote_first_board'), true);
  assert.equal(isVerifiedWorkModeConfidence('ai_grounded'), true);
  assert.equal(isVerifiedWorkModeConfidence('board_filter_provenance'), false);
  assert.equal(isVerifiedWorkModeConfidence('unverified_filter'), false);
  assert.equal(isVerifiedWorkModeConfidence('unknown'), false);
});

test('2. Legacy Corrupted-Row Defense-in-Depth in locationGate & normalizeJob', () => {
  const settings = {
    country_scope: 'CA',
    locations: ['Toronto, ON, Canada'],
    commute_radius_km: 25,
    work_type: 'Remote Only'
  };

  // Corrupted row where board_filter_provenance was previously promoted into remote=true / work_mode='remote'
  const corruptedRow = {
    title: 'Business Analyst',
    location: 'Markham, Ontario, Canada',
    description: 'Lock Search Group is hiring a Business Analyst in Markham. Collaborate with stakeholders on reporting.',
    remote: true,
    work_mode: 'remote',
    work_mode_from_filter: 'remote',
    work_mode_confidence: 'board_filter_provenance',
    source: 'linkedin_jobs'
  };
  const gate = locationGate(corruptedRow, TEST_PROFILE, settings);
  assert.equal(gate.pass, false, 'locationGate must reject corrupted board_filter_provenance row under Remote Only');

  // Failed-hydration 54-char LinkedIn stub with noisy f_WT=2 filter
  const unhydratedStub = normalizeBoardResponseItem('linkedin', {
    id: 'li_4500947443',
    title: 'BI Analyst II',
    company: 'Beanfield',
    location: 'Toronto, Ontario, Canada',
    apiRemote: false,
    work_mode_from_filter: 'remote',
    description: 'BI Analyst II at Beanfield in Toronto, Ontario, Canada',
    redirect_url: 'https://ca.linkedin.com/jobs/view/bi-analyst-ii-4500947443',
    source: 'LinkedIn Jobs'
  }, { filterProvenance: 'remote', fallbackLocation: 'Canada' });
  assert.equal(unhydratedStub.remote, false);
  assert.equal(unhydratedStub.work_mode, '');
  assert.equal(locationGate(unhydratedStub, TEST_PROFILE, settings).pass, false, 'Unhydrated noisy-filter stub must fail Remote Only at locationGate');

  // normalizeJob preserves work_mode_confidence
  const norm = normalizeJob(unhydratedStub, 'linkedin_jobs');
  assert.equal(norm.work_mode_confidence, 'board_filter_provenance');
  assert.equal(norm.remote, false);
  assert.equal(norm.work_mode, '');
});

test('3. Full 5-Worktype Preference-Cycling Pipeline Loop (Real SQLite + Single-Exit Hydration + Cache Hit)', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  process.env.JOBRYT_DATA_DIR = tmpDir;

  // Clear module caches that bind DATA_DIR at load time
  for (const modPath of [
    '../scripts/core/common-utils',
    '../scripts/core/jobs-db',
    '../scripts/core/settings-helper',
    '../src/routes/pipeline'
  ]) {
    try { delete require.cache[require.resolve(modPath)]; } catch (_) {}
  }

  const jobsDb = require('../scripts/core/jobs-db');
  const { executePipelineScan } = require('../src/routes/pipeline');

  try {
    // Pre-seed SQLite JD cache with the exact Lock Search Group "(On-site)" JD to verify cache-hit single-exit gate!
    const cachedOnsiteUrl = 'https://ca.linkedin.com/jobs/view/business-analyst-at-lock-search-group-4501243458';
    const cachedOnsiteFullJd = 'Business Analyst Location: Markham, ON (On-site) Lock Search Group is partnering with a mission-driven organization in Markham to hire a Business Analyst. Must have SQL, Excel, Power BI, and stakeholder requirements gathering experience. '.repeat(6);
    jobsDb.setCachedHydratedJd(cachedOnsiteUrl, cachedOnsiteFullJd);

    const nowIso = new Date().toISOString();

    // 3a. Verify REAL SQLite Hydration Cache Hit STILL runs single-exit post-hydration gate (zero network calls!)
    const cachedLockSearchJob = normalizeBoardResponseItem('linkedin', {
      id: 'li_4501243458',
      title: 'Business Analyst',
      company: 'Lock Search Group',
      location: 'Markham, Ontario, Canada',
      apiRemote: false,
      work_mode_from_filter: 'remote',
      created: nowIso,
      description: 'Business Analyst at Lock Search Group in Markham, Ontario, Canada',
      redirect_url: cachedOnsiteUrl,
      source: 'LinkedIn Jobs'
    }, { filterProvenance: 'remote', fallbackLocation: 'Canada' });

    const cacheHitScan = await executePipelineScan({
      source: 'test',
      skipValidation: true,
      skipLLM: true,
      targetTitles: TEST_PROFILE.target_titles,
      targetLocations: ['Toronto, ON, Canada'],
      countryScope: 'CA',
      work_type: 'Remote Only',
      commute_radius_km: 25,
      freshnessHours: 24,
      minScore: 50,
      profile: TEST_PROFILE,
      injectedRawJobs: [cachedLockSearchJob]
      // Note: intentionally omitting hydrateFn so useDefaultHydrationCache=true hits SQLite cache!
    });
    assert.equal(
      (cacheHitScan.qualifiedJobs || []).length,
      0,
      'Cached "(On-site)" JD must be dropped by single-exit post-hydration gate under Remote Only'
    );
    assert.equal(cacheHitScan.stats.hydratedFullCount, 1, 'Must hydrate full JD from SQLite cache');
    assert.equal(cacheHitScan.stats.scoredCount, 0, 'Must drop cached "(On-site)" JD post-hydration BEFORE burning scoring quota');

    // Realistic mixed corpus simulating exact live scan failures + legitimate jobs across all 5 workplace modes
    const mixedFeedJobs = [
      // 1. LinkedIn Onsite job with noisy f_WT=2 filter (hydrated to full "(On-site)" JD)
      {
        ...cachedLockSearchJob,
        description: cachedOnsiteFullJd
      },

      // 2. Failed-hydration LinkedIn stub in Waterloo (noisy f_WT=2, 73 chars, zero remote evidence)
      normalizeBoardResponseItem('linkedin', {
        id: 'li_4498798424',
        title: 'Data Analyst',
        company: 'Equitable',
        location: 'Waterloo, Ontario, Canada',
        apiRemote: false,
        work_mode_from_filter: 'remote',
        created: nowIso,
        description: 'Data Analyst at Equitable in Waterloo, Ontario, Canada',
        redirect_url: 'https://ca.linkedin.com/jobs/view/data-analyst-equitable-4498798424',
        source: 'LinkedIn Jobs'
      }, { filterProvenance: 'remote', fallbackLocation: 'Canada' }),

      // 3. Failed-hydration Adzuna preview in Edmonton (noisy what_or=remote, 500 chars, zero remote evidence)
      normalizeBoardResponseItem('adzuna', {
        id: 'adz_6002709484',
        title: 'Data Analyst',
        company: 'Darkhorse Emergency',
        location: 'Edmonton, Alberta, Canada',
        apiRemote: false,
        work_mode_from_filter: 'remote',
        created: nowIso,
        description: 'Darkhorse Analytics is an Edmonton-based consulting firm specializing in predictive analytics and data visualization with SQL and Power BI.',
        redirect_url: 'https://www.adzuna.ca/land/ad/6002709484',
        source: 'Adzuna'
      }, { filterProvenance: 'remote', fallbackLocation: 'Canada' }),

      // 4. Legitimate Remote-First Board job (Jobicy, nationwide Canada)
      normalizeBoardResponseItem('jobicy', {
        id: 'jobicy_152859',
        title: 'Senior Data Analyst',
        company: 'Tremendous',
        location: 'Canada (Remote)',
        apiRemote: true,
        created: nowIso,
        description: 'Fully remote Senior Data Analyst role across Canada. Build SQL pipelines, Power BI dashboards, and Python analytics models. '.repeat(12),
        redirect_url: 'https://jobicy.com/jobs/152859-senior-data-analyst',
        source: 'Jobicy'
      }, { fallbackLocation: 'Canada' }),

      // 5. Legitimate Explicit Remote job from general board (Adzuna full JD)
      normalizeBoardResponseItem('adzuna', {
        id: 'adz_6002384477',
        title: 'Senior Data Analyst',
        company: 'pCPA Corp',
        location: 'Canada',
        apiRemote: false,
        work_mode_from_filter: 'remote',
        created: nowIso,
        description: 'This is a 100% remote position anywhere in Canada. You will build SQL data models, Power BI reports, and Python analytics for healthcare insights. '.repeat(12),
        redirect_url: 'https://www.adzuna.ca/land/ad/6002384477',
        source: 'Adzuna'
      }, { filterProvenance: 'remote', fallbackLocation: 'Canada' }),

      // 6. Legitimate Local Hybrid job in Toronto (within 25km radius)
      normalizeBoardResponseItem('linkedin', {
        id: 'li_hybrid_tor_01',
        title: 'Business Intelligence Analyst',
        company: 'Toronto FinCo',
        location: 'Toronto, Ontario, Canada',
        apiRemote: false,
        work_mode_from_filter: 'hybrid',
        created: nowIso,
        description: 'Hybrid role based in Toronto (2 days in-office, 3 days work from home). Strong SQL, Power BI, and Tableau required. '.repeat(12),
        redirect_url: 'https://ca.linkedin.com/jobs/view/bi-analyst-toronto-finco-01',
        source: 'LinkedIn Jobs'
      }, { filterProvenance: 'hybrid', fallbackLocation: 'Toronto, ON, Canada' }),

      // 7. Far-away Hybrid job in Vancouver (>3000km outside 25km radius — must be rejected in Hybrid Only!)
      normalizeBoardResponseItem('linkedin', {
        id: 'li_hybrid_van_02',
        title: 'Business Intelligence Analyst',
        company: 'Pacific BI Corp',
        location: 'Vancouver, British Columbia, Canada',
        apiRemote: false,
        work_mode_from_filter: 'hybrid',
        created: nowIso,
        description: 'Hybrid role in Vancouver (3 days in-office). Strong SQL, Power BI, and Python required. '.repeat(12),
        redirect_url: 'https://ca.linkedin.com/jobs/view/bi-analyst-vancouver-02',
        source: 'LinkedIn Jobs'
      }, { filterProvenance: 'hybrid', fallbackLocation: 'Canada' }),

      // 8. Legitimate Local Onsite job in Toronto (within 25km radius)
      normalizeBoardResponseItem('adzuna', {
        id: 'adz_onsite_tor_01',
        title: 'Power BI Developer',
        company: 'Downtown Metro Health',
        location: 'Toronto, Ontario, Canada',
        apiRemote: false,
        created: nowIso,
        description: 'Work Type: On-site in downtown Toronto. Build enterprise Power BI dashboards, SQL data models, and Python reporting scripts. '.repeat(12),
        redirect_url: 'https://www.adzuna.ca/land/ad/onsite_tor_01',
        source: 'Adzuna'
      }, { fallbackLocation: 'Toronto, ON, Canada' })
    ];

    const workTypeExpectations = [
      {
        workType: 'Remote Only',
        mustInclude: ['jobicy_152859', 'adz_6002384477'],
        mustExclude: ['li_4501243458', 'li_4498798424', 'adz_6002709484', 'li_hybrid_tor_01', 'li_hybrid_van_02', 'adz_onsite_tor_01']
      },
      {
        workType: 'Hybrid Only',
        mustInclude: ['li_hybrid_tor_01'],
        mustExclude: ['li_4501243458', 'li_4498798424', 'adz_6002709484', 'jobicy_152859', 'adz_6002384477', 'li_hybrid_van_02', 'adz_onsite_tor_01']
      },
      {
        workType: 'Hybrid & Remote',
        mustInclude: ['jobicy_152859', 'adz_6002384477', 'li_hybrid_tor_01'],
        mustExclude: ['li_4501243458', 'li_4498798424', 'adz_6002709484', 'li_hybrid_van_02', 'adz_onsite_tor_01']
      },
      {
        workType: 'In-person / Onsite Only',
        mustInclude: ['li_4501243458', 'adz_onsite_tor_01'],
        mustExclude: ['jobicy_152859', 'adz_6002384477', 'li_hybrid_tor_01', 'li_hybrid_van_02', 'li_4498798424', 'adz_6002709484']
      },
      {
        workType: 'Open to All',
        mustInclude: ['li_4501243458', 'jobicy_152859', 'adz_6002384477', 'li_hybrid_tor_01', 'adz_onsite_tor_01'],
        mustExclude: ['li_hybrid_van_02', 'li_4498798424', 'adz_6002709484']
      }
    ];

    for (const scenario of workTypeExpectations) {
      // Reset pending/rejected/seen tables in isolated temp DB so each preference starts clean
      const db = jobsDb.getDb();
      db.exec('DELETE FROM pending_jobs; DELETE FROM rejected_jobs; DELETE FROM seen_jobs;');

      const res = await executePipelineScan({
        source: 'test',
        skipValidation: true,
        skipLLM: true,
        targetTitles: TEST_PROFILE.target_titles,
        targetLocations: ['Toronto, ON, Canada'],
        countryScope: 'CA',
        work_type: scenario.workType,
        commute_radius_km: 25,
        freshnessHours: 24,
        minScore: 50,
        profile: TEST_PROFILE,
        injectedRawJobs: mixedFeedJobs.map(j => ({ ...j })),
        // Simulate failed hydration (returns unchanged snippet) for unhydrated previews
        hydrateFn: async (_url, prevDesc) => prevDesc
      });

      const returnedIds = new Set((res.qualifiedJobs || []).map(j => String(j.id)));
      const hasSuffix = (suffix) => [...returnedIds].some(id => id.endsWith(suffix));

      for (const reqId of scenario.mustInclude) {
        assert.equal(
          hasSuffix(reqId),
          true,
          `[${scenario.workType}] Expected legitimate job "${reqId}" to qualify. Got: ${[...returnedIds].join(', ')}`
        );
      }
      for (const badId of scenario.mustExclude) {
        assert.equal(
          hasSuffix(badId),
          false,
          `[${scenario.workType}] LEAK DETECTED: "${badId}" must NOT pass! Got: ${[...returnedIds].join(', ')}`
        );
      }

      // Verify NO returned job ever has corrupted board_filter_provenance promoted to remote=true
      for (const q of (res.qualifiedJobs || [])) {
        if (q.work_mode_confidence === 'board_filter_provenance' || q.work_mode_confidence === 'unverified_filter') {
          assert.equal(q.remote, false, `[${scenario.workType}] Job ${q.id} must NEVER promote unverified filter provenance to remote=true`);
        }
      }
    }
  } finally {
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR;
    else process.env.JOBRYT_DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

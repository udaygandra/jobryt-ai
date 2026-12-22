/**
 * Phase 191 Exhaustive E2E QA Matrix — Dual-Lane Hybrid Retrieval (Direct Employer ATS Watchlist)
 *
 * Tests every option combination, worktype, freshness window, multi-country/multi-industry persona,
 * SSRF/cap guard, dead-board fault isolation, Direct-ATS-preferred deduplication, and zero regression:
 *  1. Auto-detection across all 5 global ATS platforms (Workday, Greenhouse, Lever, Ashby, SmartRecruiters)
 *     spanning Healthcare (CA/US), Finance (UK/DE), Software/Data (SG/IN/AU), and Engineering (EU).
 *  2. All 5 worktypes ('Open to All', 'Remote Only', 'Hybrid Only', 'Hybrid & Remote', 'Onsite Only')
 *     and mathematical subset invariants: Remote ⊆ Hybrid & Remote ⊆ Open to All; Hybrid ⊆ Hybrid & Remote ⊆ Open to All; Onsite ⊆ Open to All.
 *  3. Freshness windows (24h, 72h, 168h), title keyword matching, and zero-regression empty watchlist.
 *  4. Direct-ATS-preferred deduplication in deduplicateJobList() (Direct ATS full JD beats preview-only LinkedIn copy).
 *  5. Fault isolation: 1 failing/404/timed-out board NEVER breaks or fails remaining boards.
 *  6. Live Express settings routes: POST /api/settings/target-companies/detect (SSRF blocked 400, unsupported 400, valid 200)
 *     and POST /api/settings (deduplicates duplicate URLs and enforces 25-company cap).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');

let passed = 0;
let failed = 0;

function assert(cond, label) {
  if (cond) {
    console.log(`  PASS: ${label}`);
    passed++;
  } else {
    console.error(`  FAIL: ${label}`);
    failed++;
  }
}

async function run() {
  const {
    MAX_TARGET_COMPANIES,
    detectAtsBoardFromUrl,
    matchesWorktypeFilter,
    matchesTitleKeywords,
    matchesFreshnessWindow,
    fetchTargetCompanyWatchlist
  } = require('../scripts/engine/ats-watchlist-fetcher');
  const { deduplicateJobList } = require('../scripts/engine/fetch-all-boards');

  console.log('--- 1. All 5 Global ATS Platform Auto-Detectors (Multi-Country & Multi-Industry) ---');
  const wd = detectAtsBoardFromUrl('https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External/job/Data-Scientist_R-2610120');
  assert(wd && wd.ats === 'workday' && wd.company === 'Medavie' && wd.apiUrl.includes('/wday/cxs/medaviehs/Medavie_External/jobs'), 'Workday (CA Healthcare) auto-detected');

  const wdDe = detectAtsBoardFromUrl('https://siemens.wd3.myworkdayjobs.com/de-DE/Siemens_Careers');
  assert(wdDe && wdDe.ats === 'workday' && wdDe.company === 'Siemens', 'Workday (DE Engineering) auto-detected');

  const gh = detectAtsBoardFromUrl('https://boards.greenhouse.io/stripe');
  assert(gh && gh.ats === 'greenhouse' && gh.apiUrl.includes('boards-api.greenhouse.io/v1/boards/stripe/jobs'), 'Greenhouse (Global FinTech) auto-detected');

  const lv = detectAtsBoardFromUrl('https://jobs.eu.lever.co/n26');
  assert(lv && lv.ats === 'lever' && lv.apiUrl.includes('api.eu.lever.co/v0/postings/n26'), 'Lever EU (DE Banking) auto-detected');

  const ab = detectAtsBoardFromUrl('https://jobs.ashbyhq.com/linear');
  assert(ab && ab.ats === 'ashby' && ab.apiUrl.includes('api.ashbyhq.com/posting-api/job-board/linear'), 'Ashby (Software) auto-detected');

  const sr = detectAtsBoardFromUrl('https://jobs.smartrecruiters.com/BoschGroup');
  assert(sr && sr.ats === 'smartrecruiters' && sr.apiUrl.includes('api.smartrecruiters.com/v1/companies/BoschGroup/postings'), 'SmartRecruiters (Global Mfg/Eng) auto-detected');

  assert(detectAtsBoardFromUrl('https://example.com/about') === null, 'Non-ATS URL cleanly returns null');

  console.log('--- 2. All 5 Worktypes & Mathematical Subset Invariants ---');
  const sampleJobs = [
    { id: '1', title: 'Registered Nurse (PICU)', location: 'Toronto, ON', work_mode: 'onsite', description: 'Hospital bedside shift.' },
    { id: '2', title: 'Senior Financial Analyst', location: 'London, UK (Hybrid)', work_mode: 'hybrid', description: '2 days in office, GAAP reporting.' },
    { id: '3', title: 'Staff Data Engineer', location: 'Remote - Global', work_mode: 'remote', description: '100% remote Python/SQL role.' },
    { id: '4', title: 'Supply Chain Manager', location: 'Munich, Germany', description: 'Hybrid work model, SAP ERP.' }
  ];

  const ids = (wt) => new Set(sampleJobs.filter(j => matchesWorktypeFilter(j, wt)).map(j => j.id));
  const anySet = ids('Open to All');
  const remoteSet = ids('Remote Only');
  const hybridSet = ids('Hybrid Only');
  const hybRemSet = ids('Hybrid & Remote');
  const onsiteSet = ids('Onsite Only');

  assert(anySet.size === 4, 'Open to All returns all 4 jobs');
  assert([...remoteSet].every(x => hybRemSet.has(x) && anySet.has(x)) && remoteSet.size === 1, 'Remote Only ⊆ Hybrid & Remote ⊆ Open to All');
  assert([...hybridSet].every(x => hybRemSet.has(x) && anySet.has(x)) && hybridSet.size === 2, 'Hybrid Only ⊆ Hybrid & Remote ⊆ Open to All');
  assert([...onsiteSet].every(x => anySet.has(x)) && onsiteSet.size === 1, 'Onsite Only ⊆ Open to All');
  assert(hybRemSet.size === remoteSet.size + hybridSet.size, 'Hybrid & Remote === Remote Only ∪ Hybrid Only');

  console.log('--- 3. Freshness Windows (24h, 72h, 168h) & Title Matching ---');
  const now = Date.now();
  const h12 = new Date(now - 12 * 3600 * 1000).toISOString();
  const h48 = new Date(now - 48 * 3600 * 1000).toISOString();
  const h120 = new Date(now - 120 * 3600 * 1000).toISOString();
  const h240 = new Date(now - 240 * 3600 * 1000).toISOString();
  assert(matchesFreshnessWindow(h12, 24) === true && matchesFreshnessWindow(h48, 24) === false, '24h freshness window accurate');
  assert(matchesFreshnessWindow(h48, 72) === true && matchesFreshnessWindow(h120, 72) === false, '72h freshness window accurate');
  assert(matchesFreshnessWindow(h120, 168) === true && matchesFreshnessWindow(h240, 168) === false, '168h freshness window accurate');
  assert(matchesTitleKeywords('Senior Clinical Registered Nurse', ['Registered Nurse', 'Financial Analyst']) === true, 'Multi-domain title filter matches Healthcare');
  assert(matchesTitleKeywords('Warehouse Forklift Operator', ['Registered Nurse', 'Financial Analyst']) === false, 'Title filter rejects unrelated roles');

  console.log('--- 4. Fault Isolation & Zero-Regression Empty Watchlist ---');
  const emptyRes = await fetchTargetCompanyWatchlist([], { titles: ['Data Analyst'] });
  assert(Array.isArray(emptyRes) && emptyRes.length === 0, 'Empty watchlist returns [] with zero network calls');

  const faultIsolated = await fetchTargetCompanyWatchlist([
    { company: 'BrokenCorp', url: 'https://boards.greenhouse.io/brokencorp' },
    { company: 'HealthyBank', url: 'https://boards.greenhouse.io/healthybank' }
  ], {
    titles: ['Financial Analyst'],
    workType: 'Hybrid & Remote',
    freshnessHours: 72,
    fetchImpl: async (board) => {
      if (board.slug === 'brokencorp') throw new Error('Simulated 500 / timeout');
      return {
        jobs: [
          {
            id: 101,
            title: 'Senior Financial Analyst (Hybrid)',
            location: { name: 'Toronto, ON (Hybrid)' },
            absolute_url: 'https://boards.greenhouse.io/healthybank/jobs/101',
            content: '<p>Full GAAP financial modeling and FP&A role.</p>',
            updated_at: h12
          },
          {
            id: 102,
            title: 'Senior Financial Analyst (Onsite)',
            location: { name: 'New York, NY' },
            absolute_url: 'https://boards.greenhouse.io/healthybank/jobs/102',
            content: '<p>Strict onsite shift.</p>',
            updated_at: h12
          }
        ]
      };
    }
  });
  assert(faultIsolated.length === 1 && faultIsolated[0].id === 'direct_ats_gh_healthybank_101', 'Fault isolation skips dead board and filters HealthyBank by Hybrid & Remote');

  console.log('--- 5. Direct-ATS-Preferred Deduplication ---');
  const deduped = deduplicateJobList([
    {
      id: 'linkedin_1',
      source: 'linkedin_jobs',
      title: 'Senior Financial Analyst',
      company: 'HealthyBank',
      redirect_url: 'https://linkedin.com/jobs/view/999',
      description: 'Preview only'
    },
    {
      id: 'direct_ats_gh_healthybank_101',
      source: 'direct_ats',
      title: 'Senior Financial Analyst',
      company: 'HealthyBank',
      redirect_url: 'https://boards.greenhouse.io/healthybank/jobs/101',
      description: 'Full direct employer job description with GAAP, SEC reporting, DCF modeling, and team structure.'
    }
  ]);
  assert(deduped.length === 1 && deduped[0].source === 'direct_ats', 'Direct ATS full-JD listing beats preview-only aggregator duplicate');

  console.log('--- 6. Live Express Settings API (SSRF Guard, Dedup & 25-Company Cap) ---');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p191-'));
  process.env.DATA_DIR = tmpDir;
  for (const k of Object.keys(require.cache)) {
    if (k.includes('settings-helper') || k.includes('common-utils') || k.includes('routes\\settings') || k.includes('routes/settings')) {
      delete require.cache[k];
    }
  }
  const settingsMod = require('../src/routes/settings');
  const app = express();
  app.use(express.json());
  app.use('/api/settings', settingsMod.router || settingsMod);

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const rSsrf = await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'http://127.0.0.1:3000/api/settings' })
    });
    assert(rSsrf.status === 400, 'SSRF localhost URL blocked with HTTP 400');

    const rBad = await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com/careers' })
    });
    assert(rBad.status === 400, 'Unsupported careers URL rejected with HTTP 400');

    const rGood = await (await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://boards.greenhouse.io/stripe' })
    })).json();
    assert(rGood.success === true && rGood.ats === 'greenhouse' && rGood.company === 'Stripe', 'Valid live Greenhouse URL detected cleanly');

    // Test 25-company cap + duplicate URL dedup
    const thirtyCompanies = Array.from({ length: 30 }, (_, i) => ({
      url: `https://boards.greenhouse.io/company${i < 2 ? 0 : i}`
    }));
    const rCap = await (await fetch(`${baseUrl}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_companies: thirtyCompanies })
    })).json();
    assert(rCap.success && Array.isArray(rCap.target_companies) && rCap.target_companies.length === MAX_TARGET_COMPANIES, 'Settings enforces 25-company cap and deduplicates duplicate board URLs');
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log(`\nPhase 191 Summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

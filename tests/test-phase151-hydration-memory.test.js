/**
 * tests/test-phase151-hydration-memory.test.js
 *
 * Wave 2 Architectural Stress & Concurrency Verification for Phase 151:
 *   1. 500-job multi-board / multi-industry scan with 20 KB hydrated payloads across 6 hosts.
 *   2. Strict per-hostname concurrency cap (<= 2 per host) + global K-worker fair-share parallelism.
 *   3. Overlapped hydration + scoring execution & bounded ready-queue backpressure (<= 2 * K).
 *   4. Bounded V8 heap delta (< 60 MB) with full JD persisted to SQLite & compact DTOs in RAM.
 *   5. Instant Stop Scan abort (< 600 ms) preserving already-persisted SQLite slices.
 *   6. Positive & 6h Negative JD hydration cache + index-only getAllKnownJobIds().
 *   7. Zero mutation to real user data/ directory (SHA-256 verified).
 */

'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const v8 = require('v8');

const ROOT_DIR = path.resolve(__dirname, '..');
const REAL_DATA_FILES = [
  path.join(ROOT_DIR, 'data', 'profiles', 'master-profile.json'),
  path.join(ROOT_DIR, 'data', 'config', 'settings.json'),
  path.join(ROOT_DIR, 'data', 'tracking', 'jobs.db'),
  path.join(ROOT_DIR, '.env')
];

function sha256IfExists(filePath) {
  if (!fs.existsSync(filePath)) return 'MISSING';
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function getUsedHeapMb() {
  return v8.getHeapStatistics().used_heap_size / (1024 * 1024);
}

async function run() {
  console.log('=== Phase 151: 500-Job Bounded-Memory & Fair-Share Hydration Stress Suite ===');

  const beforeHashes = Object.fromEntries(REAL_DATA_FILES.map(f => [f, sha256IfExists(f)]));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p151-mem-'));
  const prevDataDir = process.env.DATA_DIR;
  const prevEnvFile = process.env.ENV_FILE;

  try {
    process.env.DATA_DIR = tmpDir;
    process.env.ENV_FILE = path.join(tmpDir, '.env.test');
    fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'config'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'tracking'), { recursive: true });

    // Multi-domain universal profile so diverse roles pass role relevance & score cleanly
    const testProfile = {
      name: 'Alex Morgan',
      role: 'Operations & Analytics Specialist',
      headline: 'Senior Operations, Healthcare Analytics & Systems Specialist',
      contact: { location: 'Toronto, ON, Canada', email: 'alex@example.com' },
      skills: [
        'Process Improvement', 'SQL', 'Project Management', 'Lean Six Sigma',
        'Supply Chain', 'Financial Reporting', 'GAAP', 'Patient Care', 'Epic EHR',
        'Python', 'Compliance', 'Risk Assessment'
      ],
      experience: [
        {
          title: 'Senior Operations & Systems Analyst',
          company: 'Global Enterprise Corp',
          start: '2020-01',
          end: 'Present',
          bullets: [
            'Led cross-functional process improvement, SQL reporting, and ERP compliance across 12 facilities.',
            'Coordinated financial reporting, supply chain forecasting, and operational risk audits.'
          ]
        }
      ]
    };
    fs.writeFileSync(path.join(tmpDir, 'profiles', 'master-profile.json'), JSON.stringify(testProfile, null, 2));
    fs.writeFileSync(path.join(tmpDir, 'config', 'settings.json'), JSON.stringify({
      target_titles: [
        'Operations Analyst',
        'Supply Chain Analyst',
        'Financial Analyst',
        'Clinical Operations Analyst',
        'Systems Analyst'
      ],
      locations: ['Remote'],
      country_scope: 'GLOBAL',
      work_type: 'Remote',
      score_threshold: 55,
      freshness_hours: 72,
      boards_enabled: { linkedin: true, adzuna: true }
    }, null, 2));

    // Fresh module instances bound to isolated DATA_DIR
    for (const mod of [
      '../scripts/core/common-utils',
      '../scripts/core/settings-helper',
      '../scripts/core/jobs-db',
      '../scripts/engine/adaptive-concurrency',
      '../scripts/engine/jd-fetcher',
      '../src/routes/profile',
      '../src/routes/pipeline'
    ]) {
      try { delete require.cache[require.resolve(mod)]; } catch (_) {}
    }

    const jobsDb = require('../scripts/core/jobs-db');
    const { classifyJdCompleteness } = require('../scripts/engine/jd-fetcher');
    const { computeHeuristicScore } = require('../scripts/engine/node-logic');
    const { executePipelineScan, abortActiveScan } = require('../src/routes/pipeline');

    // Warm up one-time static O*NET/NOC/ESCO taxonomy index singleton (as server boot / first request does)
    computeHeuristicScore({ title: 'Operations Analyst', description: 'Responsibilities:\n- SQL and Lean Six Sigma process audits.' }, testProfile);

    // [1] Index-only getAllKnownJobIds + Hydration Positive/Negative Cache
    {
      jobsDb.savePendingJob({ id: 'seed_pend_1', job_id: 'jb_1', title: 'Analyst', company: 'SeedCo', match_score: 80 });
      jobsDb.saveRejectedJob({ id: 'seed_rej_1', job_id: 'jb_2', title: 'Role 2', company: 'SeedCo', match_score: 30 });
      const known = jobsDb.getAllKnownJobIds();
      assert(known.pendingIds.has('seed_pend_1') && known.pendingIds.has('jb_1'), 'pendingIds must include id and job_id');
      assert(known.rejectedIds.has('seed_rej_1') && known.rejectedIds.has('jb_2'), 'rejectedIds must include id and job_id');

      jobsDb.setCachedHydratedJd('https://careers.example.org/jobs/101?utm_source=adzuna', 'Responsibilities:\n- Build SQL pipelines\n'.repeat(35));
      const posHit = jobsDb.getCachedHydratedJd('https://careers.example.org/jobs/101');
      assert(posHit && posHit.status === 'hit' && posHit.text.length >= 800, 'Normalized URL must hit positive JD cache');

      jobsDb.setCachedHydratedJd('https://blocked.example.org/jobs/403', null);
      const negHit = jobsDb.getCachedHydratedJd('https://blocked.example.org/jobs/403');
      assert(negHit && negHit.status === 'negative', 'Blocked URL must hit 6h negative JD cache');

      assert.strictEqual(classifyJdCompleteness('Short 500c aggregator preview ending in ellipsis...', false), 'preview');
      assert.strictEqual(classifyJdCompleteness('Responsibilities:\n- Lead audits\n- Manage GAAP reporting\n' + 'Detailed requirement line.\n'.repeat(40), true), 'full');

      jobsDb.clearPipelineData();
      console.log('  [PASS] 1. O(1) getAllKnownJobIds() + positive/negative JD cache + completeness classifier verified');
    }

    // [2] 500-Job Stress Test across 6 Hosts (20 KB payloads each = 10 MB raw HTML stream)
    {
      const HOSTS = [
        'careers-hosp.org',
        'jobs-finbank.com',
        'portal-cloudco.io',
        'boards-engfirm.net',
        'talent-logistics.co',
        'ats-biomed.org'
      ];
      const TITLES = [
        'Operations Analyst',
        'Supply Chain Analyst',
        'Financial Analyst',
        'Clinical Operations Analyst',
        'Systems Analyst'
      ];

      const syntheticJobs = [];
      for (let i = 0; i < 500; i++) {
        const host = HOSTS[i % HOSTS.length];
        const title = TITLES[i % TITLES.length];
        syntheticJobs.push({
          id: `stress500_${i}`,
          source: i % 2 === 0 ? 'adzuna' : 'linkedin',
          title: `${title} #${i}`,
          company: `Enterprise_${i}_${host.split('.')[0]}`,
          location: 'Remote',
          created: new Date().toISOString(),
          url: `https://${host}/postings/job-${i}`,
          redirect_url: `https://${host}/postings/job-${i}`,
          description: `${title} role supporting global operations and reporting...` // 65-char truncated preview!
        });
      }

      const inFlightPerHost = new Map();
      let maxPerHostObserved = 0;
      let currentTotalInFlight = 0;
      let maxTotalInFlightObserved = 0;
      let hydratedCompleted = 0;
      let hydrationStillRunningWhenFirstScored = false;

      // Build reusable ~20 KB realistic full JD generator across domains
      const paddingBlock = (
        '- Execute cross-functional operational workflows, Lean Six Sigma audits, and KPI reporting.\n' +
        '- Maintain SQL dashboards, GAAP financial controls, Epic EHR operational metrics, and supply chain forecasts.\n'
      ).repeat(95); // ~20.3 KB

      if (global.gc) global.gc();
      const baselineHeapMb = getUsedHeapMb();
      let maxSampledHeapMb = baselineHeapMb;

      const sampler = setInterval(() => {
        const cur = getUsedHeapMb();
        if (cur > maxSampledHeapMb) maxSampledHeapMb = cur;
      }, 25);

      const K = 6;
      let scanRes;
      try {
        scanRes = await executePipelineScan({
          injectedRawJobs: syntheticJobs,
          skipLLM: true,
          skipValidation: true,
          hydrationConcurrency: K,
          scoringConcurrency: 4,
          maxPerHost: 2,
          hostSpacingMs: 2, // Fast pacing for deterministic 500-job test runtime (~1.5s) while enforcing <=2/host
          slicePacingMs: 0,
          targetTitles: TITLES,
          targetLocations: ['Remote'],
          countryScope: 'GLOBAL',
          work_type: 'Remote',
          minScore: 55,
          hydrateFn: async (url, existingSnippet, opts) => {
            assert(opts && opts.maxBytes === 512 * 1024, 'hydrateFn must receive 512 KB maxBytes cap');
            assert(opts && opts.signal, 'hydrateFn must receive shared AbortSignal');
            const host = new URL(url).hostname;
            const nextHost = (inFlightPerHost.get(host) || 0) + 1;
            inFlightPerHost.set(host, nextHost);
            if (nextHost > maxPerHostObserved) maxPerHostObserved = nextHost;

            currentTotalInFlight++;
            if (currentTotalInFlight > maxTotalInFlightObserved) {
              maxTotalInFlightObserved = currentTotalInFlight;
            }

            await new Promise(r => setTimeout(r, 8));

            currentTotalInFlight--;
            inFlightPerHost.set(host, Math.max(0, (inFlightPerHost.get(host) || 1) - 1));
            hydratedCompleted++;

            return `Responsibilities & Qualifications for ${url}:\n${paddingBlock}\nRequired Skills: SQL, Process Improvement, Project Management, Lean Six Sigma.`;
          }
        });
      } finally {
        clearInterval(sampler);
      }

      const finalHeapMb = getUsedHeapMb();
      const peakHeapDeltaMb = Math.max(0, maxSampledHeapMb - baselineHeapMb);

      assert.strictEqual(scanRes.success, true, '500-job scan must succeed');
      assert.strictEqual(scanRes.stats.unseenCount, 500, 'All 500 unique jobs must pass unseen sieve');
      assert.strictEqual(scanRes.stats.scoredCount, 500, 'All 500 jobs must be scored');
      assert.strictEqual(hydratedCompleted, 500, 'All 500 jobs must be hydrated');
      assert.strictEqual(scanRes.stats.hydratedFullCount, 500, 'All 500 hydrated jobs must classify as jd_completeness=full');

      // Assert Concurrency & Fair-Share Load Balancing Invariants
      assert(maxPerHostObserved <= 2, `Per-host concurrency exceeded 2! Observed: ${maxPerHostObserved}`);
      assert(maxTotalInFlightObserved >= 3 && maxTotalInFlightObserved <= K, `Expected multi-host parallel hydration (3..${K}), observed ${maxTotalInFlightObserved}`);
      assert(scanRes.poolDiagnostics.maxObservedReadyQueue <= 2 * K, `Ready queue exceeded 2*K (${2 * K}): ${scanRes.poolDiagnostics.maxObservedReadyQueue}`);
      assert(scanRes.poolDiagnostics.overlappedTicks > 0, 'Hydration and Scoring must overlap concurrently');

      // Assert Bounded Memory (< 60 MB delta across 500 x 20 KB = 10 MB text + scoring)
      assert(peakHeapDeltaMb < 60, `Peak heap delta must stay < 60 MB, observed ${peakHeapDeltaMb.toFixed(1)} MB`);

      // Assert Full JD persisted in SQLite while in-memory return summary is compact
      const sampleReturned = scanRes.allScored[0];
      assert(sampleReturned.description.length <= 800, 'In-memory return summary DTO must release >800c full JD string');
      const dbPending = jobsDb.getPendingJobs(5);
      assert(dbPending.length > 0, 'Qualified jobs must be persisted in SQLite pending_jobs');
      assert(dbPending[0].description.length > 15000, `SQLite pending_jobs must retain full 20 KB hydrated JD (got ${dbPending[0].description.length} chars)`);
      assert.strictEqual(dbPending[0].jd_completeness, 'full');

      console.log(
        `  [PASS] 2. 500-job stress test: maxPerHost=${maxPerHostObserved}/2, parallelWorkers=${maxTotalInFlightObserved}/${K}, ` +
        `maxReadyQueue=${scanRes.poolDiagnostics.maxObservedReadyQueue}/${2 * K}, overlapTicks=${scanRes.poolDiagnostics.overlappedTicks}, ` +
        `peakHeapDelta=+${peakHeapDeltaMb.toFixed(1)} MB (baseline=${baselineHeapMb.toFixed(1)} MB -> end=${finalHeapMb.toFixed(1)} MB)`
      );
    }

    // [3] Instant Stop Scan Abort (< 600 ms) during slow hydration with partial persistence preserved
    {
      jobsDb.clearPipelineData();
      const slowJobs = Array.from({ length: 120 }, (_, i) => ({
        id: `abort_test_${i}`,
        source: 'adzuna',
        title: `Operations Analyst AbortCase #${i}`,
        company: `AbortCorp_${i}`,
        location: 'Remote',
        created: new Date().toISOString(),
        url: `https://host${i % 4}.aborttest.org/jobs/${i}`,
        redirect_url: `https://host${i % 4}.aborttest.org/jobs/${i}`,
        description: 'Truncated preview snippet requiring hydration...'
      }));

      let abortTriggeredAt = 0;
      const scanPromise = executePipelineScan({
        injectedRawJobs: slowJobs,
        skipLLM: true,
        skipValidation: true,
        hydrationConcurrency: 4,
        scoringConcurrency: 2,
        hostSpacingMs: 5,
        slicePacingMs: 0,
        targetTitles: ['Operations Analyst'],
        targetLocations: ['Remote'],
        countryScope: 'GLOBAL',
        work_type: 'Remote',
        minScore: 40,
        hydrateFn: async (url, snippet, { signal }) => {
          // Fast for first 8 jobs so at least 1 slice persists to SQLite, then slow (5s) until aborted
          const idx = Number((url.match(/\/(\d+)$/) || [])[1] || 0);
          const delayMs = idx < 8 ? 10 : 5000;
          await new Promise((resolve, reject) => {
            const t = setTimeout(resolve, delayMs);
            if (signal) {
              if (signal.aborted) {
                clearTimeout(t);
                return reject(new Error('Aborted'));
              }
              signal.addEventListener('abort', () => {
                clearTimeout(t);
                reject(new Error('Aborted'));
              }, { once: true });
            }
          });
          return 'Responsibilities:\n' + '- Execute SQL & Lean Six Sigma operational audits.\n'.repeat(25);
        }
      });

      // Wait until first slice persists to SQLite (up to 1500ms), then fire Stop Scan while remaining slow hydrations are in-flight!
      const waitStart = Date.now();
      while (Date.now() - waitStart < 1500) {
        const c = jobsDb.getJobCounts();
        if ((c.pending + c.rejected) >= 2) break;
        await new Promise(r => setTimeout(r, 15));
      }
      abortTriggeredAt = Date.now();
      const stopRes = abortActiveScan('aborted');
      assert.strictEqual(stopRes.aborted, true, 'abortActiveScan must report aborted=true');

      const finalAbortScanRes = await scanPromise;
      const abortElapsedMs = Date.now() - abortTriggeredAt;

      assert.strictEqual(finalAbortScanRes.status, 'aborted', 'Scan must settle with status=aborted');
      assert(abortElapsedMs < 600, `Stop Scan must halt all workers in < 600 ms, took ${abortElapsedMs} ms`);

      const countsAfterAbort = jobsDb.getJobCounts();
      assert(countsAfterAbort.pending + countsAfterAbort.rejected >= 1, 'Already-scored slices before Stop Scan must remain persisted in SQLite');
      assert(countsAfterAbort.seen < 120, `Un-scored queued jobs must NOT be prematurely marked seen (${countsAfterAbort.seen} < 120)`);

      console.log(`  [PASS] 3. Stop Scan abort halted 120-job active hydration in ${abortElapsedMs} ms (< 600 ms) with ${countsAfterAbort.pending + countsAfterAbort.rejected} persisted jobs intact`);
    }

    jobsDb.getDb().close();
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    if (prevEnvFile === undefined) delete process.env.ENV_FILE;
    else process.env.ENV_FILE = prevEnvFile;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  // Verify 0-byte mutation to real data/ files
  for (const f of REAL_DATA_FILES) {
    assert.strictEqual(sha256IfExists(f), beforeHashes[f], `Real user file mutated during test: ${f}`);
  }
  console.log('  [PASS] 4. Zero-byte mutation verified on real user data/ & .env files');
  console.log('=== ALL PHASE 151 HYDRATION & MEMORY STRESS CHECKS PASSED ===');
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

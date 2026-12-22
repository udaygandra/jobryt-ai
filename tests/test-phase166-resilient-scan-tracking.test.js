'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function makeTempEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p166-'));
  fs.mkdirSync(path.join(tmpDir, 'tracking'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'config'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
  return tmpDir;
}

function loadFreshPipeline(tmpDir) {
  process.env.JOBRYT_DATA_DIR = tmpDir;
  process.env.TEST_LAST_SCAN_FILE = path.join(tmpDir, 'tracking', 'last_scan_result.json');
  for (const modPath of [
    '../scripts/core/common-utils',
    '../scripts/core/jobs-db',
    '../scripts/core/settings-helper',
    '../scripts/engine/fetch-all-boards',
    '../src/routes/pipeline'
  ]) {
    try { delete require.cache[require.resolve(modPath)]; } catch (_) {}
  }
  const jobsDb = require('../scripts/core/jobs-db');
  const fetchBoards = require('../scripts/engine/fetch-all-boards');
  const pipeline = require('../src/routes/pipeline');
  return { jobsDb, fetchBoards, pipeline };
}

const TEST_PROFILE = {
  basics: { name: 'Resilience QA Candidate', title: 'Data Analyst', location: 'Toronto, ON, Canada' },
  target_titles: ['Data Analyst', 'Senior Data Analyst', 'Business Intelligence Analyst'],
  locations: ['Toronto, ON, Canada'],
  country_scope: 'CA',
  skills: ['SQL', 'Python', 'Power BI', 'Tableau', 'Excel'],
  experience: [{ title: 'Data Analyst', company: 'Acme', duration: '4 years', highlights: ['Built SQL & Power BI dashboards'] }]
};

test('1. Hanging Board Torture Test: Per-task deadline isolates slow board while fast board qualifies & persists', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const prevLastFile = process.env.TEST_LAST_SCAN_FILE;
  const { jobsDb, fetchBoards, pipeline } = loadFreshPipeline(tmpDir);

  try {
    let hangingBoardAborted = false;
    const nowIso = new Date().toISOString();

    const res = await pipeline.executePipelineScan({
      source: 'test-p166-hang',
      skipValidation: true,
      skipLLM: true,
      targetTitles: ['Data Analyst'],
      targetLocations: ['Toronto, ON, Canada'],
      countryScope: 'CA',
      work_type: 'Remote Only',
      freshnessHours: 24,
      minScore: 50,
      profile: TEST_PROFILE,
      boardTaskTimeoutMs: 400, // Tight 400ms per-board deadline for fast test
      onlyExtraBoardTasks: true,
      extraBoardTasks: [
        {
          board: 'HangingRegionalBoard',
          role: 'Data Analyst',
          run: (sig) => new Promise((resolve) => {
            const t = setTimeout(resolve, 15000);
            if (typeof t.unref === 'function') t.unref();
            sig.addEventListener('abort', () => {
              hangingBoardAborted = true;
              clearTimeout(t);
              resolve();
            }, { once: true });
          })
        },
        {
          board: 'FastHealthyBoard',
          role: 'Data Analyst',
          run: async () => {
            fetchBoards.allFetchedJobs.push({
              id: 'jobicy_p166_fast_1',
              title: 'Senior Data Analyst',
              company: 'Global Health Analytics',
              location: 'Canada (Remote)',
              remote: true,
              work_mode: 'remote',
              work_mode_confidence: 'explicit_text',
              created: nowIso,
              description: 'Fully remote Senior Data Analyst role across Canada using SQL, Python, Power BI, and Excel. '.repeat(12),
              redirect_url: 'https://jobicy.com/jobs/p166-fast-1',
              source: 'Jobicy'
            });
          }
        }
      ]
    });

    assert.equal(res.status, 'completed', 'Scan must complete cleanly despite one hanging board');
    assert.equal(hangingBoardAborted, true, 'Hanging board must receive per-task AbortSignal at deadline');
    assert.equal(res.stats.qualifiedCount, 1, 'Healthy board job must still qualify and persist');
  } finally {
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    if (prevLastFile === undefined) delete process.env.TEST_LAST_SCAN_FILE; else process.env.TEST_LAST_SCAN_FILE = prevLastFile;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('2. Concurrent Scan Flood (5x simultaneous triggers) enforces strict mutex with zero collisions', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const prevLastFile = process.env.TEST_LAST_SCAN_FILE;
  const { jobsDb, pipeline } = loadFreshPipeline(tmpDir);

  try {
    let releaseFirstScan;
    const gatePromise = new Promise(r => { releaseFirstScan = r; });

    const p1 = pipeline.executePipelineScan({
      source: 'flood-1',
      skipValidation: true,
      skipLLM: true,
      targetTitles: ['Data Analyst'],
      targetLocations: ['Toronto, ON, Canada'],
      countryScope: 'CA',
      work_type: 'Remote Only',
      profile: TEST_PROFILE,
      fetchAllJobsFn: async ({ onHeartbeat }) => {
        if (onHeartbeat) onHeartbeat('MockBoard', 'alive');
        await gatePromise;
        return [];
      }
    });

    // Give p1 one tick to enter running state
    await new Promise(r => setTimeout(r, 40));

    // Fire 4 concurrent scan attempts while p1 is running
    const concurrentResults = await Promise.all([2, 3, 4, 5].map(i =>
      pipeline.executePipelineScan({
        source: `flood-${i}`,
        skipValidation: true,
        skipLLM: true,
        targetTitles: ['Data Analyst'],
        targetLocations: ['Toronto, ON, Canada'],
        countryScope: 'CA',
        work_type: 'Remote Only',
        profile: TEST_PROFILE,
        injectedRawJobs: []
      })
    ));

    for (const r of concurrentResults) {
      assert.equal(r.status, 'already_running', 'Concurrent scan attempts must receive already_running');
      assert.equal(r.success, false);
    }

    // Verify durable running checkpoint was written to disk while p1 is active
    const diskState = JSON.parse(fs.readFileSync(process.env.TEST_LAST_SCAN_FILE, 'utf8'));
    assert.equal(diskState.status, 'running', 'Active scan must be durably checkpointed to disk');

    releaseFirstScan();
    const r1 = await p1;
    assert.equal(r1.status, 'completed', 'Primary scan must complete cleanly');
  } finally {
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    if (prevLastFile === undefined) delete process.env.TEST_LAST_SCAN_FILE; else process.env.TEST_LAST_SCAN_FILE = prevLastFile;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('3. Mid-Scan User Cancel + Immediate Re-Scan Race drops zombie results & Honest Abort vs Timeout Semantics', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const prevLastFile = process.env.TEST_LAST_SCAN_FILE;
  const { jobsDb, fetchBoards, pipeline } = loadFreshPipeline(tmpDir);

  try {
    const nowIso = new Date().toISOString();

    // Start Scan #1 with a slow task that tries to push a zombie job AFTER abort
    const scan1Promise = pipeline.executePipelineScan({
      source: 'race-1',
      skipValidation: true,
      skipLLM: true,
      targetTitles: ['Data Analyst'],
      targetLocations: ['Toronto, ON, Canada'],
      countryScope: 'CA',
      work_type: 'Remote Only',
      minScore: 50,
      profile: TEST_PROFILE,
      onlyExtraBoardTasks: true,
      extraBoardTasks: [
        {
          board: 'SlowZombieBoard',
          role: 'Data Analyst',
          run: (sig) => new Promise((resolve) => {
            sig.addEventListener('abort', () => {
              // Attempt to push a zombie job AFTER abort — Proxy must drop it!
              fetchBoards.allFetchedJobs.push({
                id: 'zombie_job_999',
                title: 'Data Analyst',
                company: 'Zombie Corp',
                location: 'Canada (Remote)',
                remote: true,
                work_mode: 'remote',
                work_mode_confidence: 'explicit_text',
                created: nowIso,
                description: 'Fully remote Data Analyst zombie job with SQL and Python. '.repeat(12),
                redirect_url: 'https://jobicy.com/jobs/zombie-999',
                source: 'Jobicy'
              });
              resolve();
            }, { once: true });
          })
        }
      ]
    });

    await new Promise(r => setTimeout(r, 60));
    const stopRes = pipeline.abortActiveScan('aborted');
    assert.equal(stopRes.aborted, true);
    assert.equal(stopRes.reason, 'user');

    const r1 = await scan1Promise;
    assert.equal(r1.status, 'aborted');
    assert.match(r1.message, /stopped by user/i);

    // Immediately start Scan #2 — must NOT contain zombie_job_999!
    const r2 = await pipeline.executePipelineScan({
      source: 'race-2',
      skipValidation: true,
      skipLLM: true,
      targetTitles: ['Data Analyst'],
      targetLocations: ['Toronto, ON, Canada'],
      countryScope: 'CA',
      work_type: 'Remote Only',
      minScore: 50,
      profile: TEST_PROFILE,
      onlyExtraBoardTasks: true,
      extraBoardTasks: [
        {
          board: 'CleanScan2Board',
          role: 'Data Analyst',
          run: async () => {
            fetchBoards.allFetchedJobs.push({
              id: 'jobicy_clean_scan2',
              title: 'Data Analyst',
              company: 'Clean Analytics Inc',
              location: 'Canada (Remote)',
              remote: true,
              work_mode: 'remote',
              work_mode_confidence: 'explicit_text',
              created: nowIso,
              description: 'Fully remote Data Analyst role across Canada using SQL, Python, Power BI. '.repeat(12),
              redirect_url: 'https://jobicy.com/jobs/clean-scan2',
              source: 'Jobicy'
            });
          }
        }
      ]
    });
    assert.equal(r2.status, 'completed');
    const qIds = (r2.qualifiedJobs || []).map(j => j.id);
    assert.equal(qIds.some(id => id.includes('zombie_job_999')), false, 'Zombie job from aborted Scan #1 must never leak into Scan #2');
    assert.equal(qIds.some(id => id.includes('clean_scan2')), true, 'Clean Scan #2 job must qualify');

    // Verify watchdog timeout records 'timed_out' (never 'stopped by user')
    const scan3Promise = pipeline.executePipelineScan({
      source: 'timeout-check',
      skipValidation: true,
      skipLLM: true,
      targetTitles: ['Data Analyst'],
      targetLocations: ['Toronto, ON, Canada'],
      countryScope: 'CA',
      work_type: 'Remote Only',
      profile: TEST_PROFILE,
      onlyExtraBoardTasks: true,
      extraBoardTasks: [
        {
          board: 'WaitForTimeout',
          role: 'Data Analyst',
          run: (sig) => new Promise((resolve) => {
            sig.addEventListener('abort', () => resolve(), { once: true });
          })
        }
      ]
    });
    await new Promise(r => setTimeout(r, 60));
    const timeoutRes = pipeline.abortActiveScan('timed_out');
    assert.equal(timeoutRes.aborted, true);
    assert.equal(timeoutRes.reason, 'timed_out');
    const r3 = await scan3Promise;
    assert.equal(r3.status, 'timed_out');
    assert.doesNotMatch(r3.message, /stopped by user/i, 'Timeout must never claim stopped by user');
  } finally {
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    if (prevLastFile === undefined) delete process.env.TEST_LAST_SCAN_FILE; else process.env.TEST_LAST_SCAN_FILE = prevLastFile;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('4. Crash / Server Restart Recovery transitions orphaned running checkpoint cleanly to interrupted', () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const prevLastFile = process.env.TEST_LAST_SCAN_FILE;
  const lastFile = path.join(tmpDir, 'tracking', 'last_scan_result.json');

  try {
    // Simulate a container restart mid-scan: disk still says 'running', fresh process has activeScanState=null
    fs.writeFileSync(lastFile, JSON.stringify({
      scanId: 'scan_crashed_123',
      status: 'running',
      step: 'fetching',
      startedAt: new Date(Date.now() - 30000).toISOString(),
      completedAt: null,
      stats: { totalFetched: 120, qualifiedCount: 3 },
      logs: [{ timestamp: new Date().toISOString(), level: 'info', message: 'Scan triggered' }]
    }, null, 2));

    const { jobsDb, pipeline } = loadFreshPipeline(tmpDir);
    try {
      const recovered = pipeline.getLastScanResult();
      assert.equal(recovered.status, 'interrupted', 'Orphaned running disk state must recover as interrupted');
      assert.equal(recovered.step, 'interrupted');
      assert.ok(recovered.completedAt, 'Recovered scan must have completedAt timestamp');
      assert.ok(
        recovered.logs.some(l => /interrupted by a server restart/i.test(l.message)),
        'Recovered scan must log clear restart recovery notice'
      );
    } finally {
      try { jobsDb.closeDb?.(); } catch (_) {}
    }
  } finally {
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    if (prevLastFile === undefined) delete process.env.TEST_LAST_SCAN_FILE; else process.env.TEST_LAST_SCAN_FILE = prevLastFile;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('5. fetch-pool hostFetch honors external AbortSignal immediately without retrying', async () => {
  const { hostFetch } = require('../scripts/engine/fetch-pool');
  const ctrl = new AbortController();
  const t0 = Date.now();
  setTimeout(() => ctrl.abort(), 50);

  let caught = null;
  try {
    // Non-routable TEST-NET-1 IP that would otherwise hang until timeoutMs (10s) x 3 retries
    await hostFetch('http://192.0.2.1/hang', { timeoutMs: 8000, retries: 2, signal: ctrl.signal });
  } catch (err) {
    caught = err;
  }
  const elapsed = Date.now() - t0;
  assert.ok(caught, 'hostFetch must reject on external abort');
  assert.equal(caught.name, 'AbortError');
  assert.ok(elapsed < 1000, `hostFetch must abort immediately on externalSignal (took ${elapsed}ms)`);
});

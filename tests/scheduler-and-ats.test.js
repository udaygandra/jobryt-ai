/**
 * Phase 214 Integration Test Suite — Cron Scheduler, Multi-Country Timezones,
 * Pure Target-Company ATS Watchlist Readiness, and Case-Insensitive Role Dedupe.
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const TEST_PORT = 3514;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

function httpJson(method, urlPath, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port: TEST_PORT,
      path: urlPath,
      method,
      agent: false,
      headers: payload
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        : {}
    }, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, json: JSON.parse(data || '{}') }); }
        catch (_) { resolve({ status: res.statusCode, raw: data }); }
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function waitForHealth(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await httpJson('GET', '/api/health');
      if (r.status === 200) return;
    } catch (_) {}
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('Test server failed to start');
}

(async () => {
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p214-int-'));
  let serverProc = null;

  try {
    // 1. Unit check: readiness allows pure Target-Company Watchlist scans (0 standard boards enabled)
    const { computeAppReadiness } = require('../scripts/core/readiness');
    const watchlistOnlyReadiness = computeAppReadiness(
      { name: 'Hannah Miller', skills: ['ICU', 'ACLS', 'Epic EHR'], experience: [{ role: 'RN', company: 'WakeMed' }] },
      {
        target_titles: ['Registered Nurse'],
        locations: ['Raleigh, NC'],
        country_scope: 'US',
        boards_enabled: { linkedin: false, indeed: false, adzuna: false },
        target_companies: [{ company: 'Medavie', url: 'https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External', ats: 'workday' }]
      }
    );
    assert.strictEqual(watchlistOnlyReadiness.canScan, true, 'Pure Target-Company Watchlist should satisfy canScan even with 0 aggregator boards');
    console.log('✅ [1/5] Pure Target-Company Watchlist readiness gate passed');

    // 2. Unit check: 10-day-old direct ATS job survives 336h watchlist floor
    const { matchesFreshnessWindow } = require('../scripts/engine/ats-watchlist-fetcher');
    const tenDaysAgoIso = new Date(Date.now() - 10 * 24 * 3600 * 1000).toISOString();
    assert.strictEqual(matchesFreshnessWindow(tenDaysAgoIso, 24), false, '24h window drops 10-day-old job');
    assert.strictEqual(matchesFreshnessWindow(tenDaysAgoIso, 336), true, '336h watchlist floor preserves 10-day-old direct ATS job');
    console.log('✅ [2/5] Direct ATS 14-day freshness floor invariant passed');

    // 3. Boot isolated Express server and test multi-country AUTO timezone + role dedupe
    serverProc = spawn(process.execPath, ['server.js'], {
      cwd: ROOT_DIR,
      env: { ...process.env, PORT: String(TEST_PORT), DATA_DIR: tmpDataDir, NODE_ENV: 'test' },
      stdio: 'ignore'
    });
    await waitForHealth();

    const dedupeRes = await httpJson('POST', '/api/settings', {
      target_titles: ['Software Engineer', 'software engineer', 'Full Stack Engineer', 'FULL STACK ENGINEER'],
      locations: ['Toronto, Canada', 'toronto, canada'],
      country_scope: 'CA'
    });
    assert.strictEqual(dedupeRes.status, 200);
    assert.deepStrictEqual(dedupeRes.json.settings.target_titles, ['Software Engineer', 'Full Stack Engineer'], 'Case-insensitive role dedupe failed');
    assert.deepStrictEqual(dedupeRes.json.settings.locations, ['Toronto, Canada'], 'Case-insensitive location dedupe failed');
    console.log('✅ [3/5] Case-insensitive target_titles & locations deduplication passed');

    // 4. Verify Scheduler AUTO timezone resolves Toronto -> America/Toronto, London -> Europe/London, Pune -> Asia/Kolkata
    const schedCa = await httpJson('GET', '/api/scheduler');
    assert.strictEqual(schedCa.json.effectiveTimezone, 'America/Toronto', `Expected America/Toronto, got ${schedCa.json.effectiveTimezone}`);
    assert.ok(schedCa.json.armedJobsCount >= 1, 'Scheduler should have >=1 armed cron job');
    assert.ok(schedCa.json.nextRunAt, 'Scheduler should expose nextRunAt ISO timestamp');

    await httpJson('POST', '/api/settings', { locations: ['London, UK'], country_scope: 'GB' });
    const schedUk = await httpJson('GET', '/api/scheduler');
    assert.strictEqual(schedUk.json.effectiveTimezone, 'Europe/London', `Expected Europe/London, got ${schedUk.json.effectiveTimezone}`);

    await httpJson('POST', '/api/settings', { locations: ['Pune, India'], country_scope: 'IN' });
    const schedIn = await httpJson('GET', '/api/scheduler');
    assert.strictEqual(schedIn.json.effectiveTimezone, 'Asia/Kolkata', `Expected Asia/Kolkata, got ${schedIn.json.effectiveTimezone}`);
    console.log('✅ [4/5] Multi-country AUTO scheduler timezone auto-rearm passed (CA, GB, IN)');

    // 5. Verify Every 4 Hours (4H) arms true 0 */4 * * * (not shadowed by custom_times) + trigger classifies validation_failed honestly
    const set4h = await httpJson('POST', '/api/scheduler', {
      enabled: true,
      preset: '4H',
      schedule: '0 */4 * * *',
      timezone: 'AUTO',
      custom_times: ['08:30', '17:30']
    });
    assert.strictEqual(set4h.status, 200);
    assert.deepStrictEqual(set4h.json.scheduler.activeCronExpressions, ['0 */4 * * *'], '4H preset must arm exact 0 */4 * * * cron');
    assert.strictEqual(set4h.json.scheduler.armedJobsCount, 1);

    const trig = await httpJson('POST', '/api/scheduler/trigger');
    assert.strictEqual(trig.json.status, 'skipped_setup_incomplete', `Expected skipped_setup_incomplete on empty profile, got ${trig.json.status}`);
    assert.ok(trig.json.scheduler.lastRun, 'Trigger should persist lastRun timestamp');
    console.log('✅ [5/5] Scheduler 4H interval arming, outcome classification, and telemetry persistence passed');

    console.log('\n🎉 ALL 5 PHASE 214 INTEGRATION TESTS PASSED!');
  } finally {
    if (serverProc) try { serverProc.kill('SIGTERM'); } catch (_) {}
    try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
  }
})().catch(err => {
  console.error('❌ Phase 214 integration test failed:', err);
  process.exit(1);
});

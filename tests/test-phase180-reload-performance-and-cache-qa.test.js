/**
 * Phase 180 — Sub-200ms Page Reload Performance & Sneaky Adversarial QA Suite
 *
 * Actively attacks every caching, compression, immutable-asset, and frontend-reveal
 * optimization to guarantee zero stale reads, zero cache poisoning, zero SSE/health
 * breakage, and strict TTFB latency budgets.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p180-'));
for (const sub of ['config', 'profiles', 'tracking', 'tailored', 'cache', 'uploads']) {
  fs.mkdirSync(path.join(tmpDataDir, sub), { recursive: true });
}
process.env.DATA_DIR = tmpDataDir;
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';

// Seed realistic multi-domain data (UK Healthcare Nurse) so bootstrap payload is realistic
fs.writeFileSync(path.join(tmpDataDir, 'profiles', 'master-profile.json'), JSON.stringify({
  name: 'Dr. Priya Patel',
  country_code: 'GB',
  target_titles: ['Clinical Nurse Specialist', 'ICU Registered Nurse'],
  locations: ['London, UK'],
  skills: ['ICU', 'Patient Care', 'EHR', 'Triage', 'ACLS'],
  experience: [
    { role: 'Senior ICU Nurse', company: 'NHS Trust', bullets: ['Managed 12-bed intensive care unit', 'Led EHR triage modernization'] }
  ]
}, null, 2));

fs.writeFileSync(path.join(tmpDataDir, 'config', 'settings.json'), JSON.stringify({
  country_scope: 'GB',
  work_type: 'Open to All',
  score_threshold: 75,
  commute_radius_km: 30,
  freshness_hours: 48,
  target_titles: ['Clinical Nurse Specialist'],
  locations: ['London, UK'],
  boards_enabled: { linkedin: true, reed: true, indeed: true }
}, null, 2));

function rawHttpGet(port, reqPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method: 'GET',
      headers
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks)
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

let serverInstance = null;
let serverPort = 0;

test.before(async () => {
  const { server } = require('../server');
  serverInstance = server;
  if (!server.listening) {
    await new Promise((resolve) => server.once('listening', resolve));
  }
  serverPort = server.address().port;
});

test.after(async () => {
  try {
    const schedulerRoutes = require('../src/routes/scheduler');
    if (schedulerRoutes?.stopScheduler) schedulerRoutes.stopScheduler();
    if (Array.isArray(schedulerRoutes?.schedulerState?.tasks)) {
      for (const t of schedulerRoutes.schedulerState.tasks) {
        try { t.stop(); } catch (_) {}
      }
    }
  } catch (_) {}
  if (serverInstance) {
    try { serverInstance.closeAllConnections?.(); } catch (_) {}
    await new Promise((resolve) => serverInstance.close(() => resolve()));
  }
  try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
});

test('1. Sneaky QA: Cache Mutation Isolation & Same-Millisecond Write Invalidation', () => {
  const { readJsonFile, writeJsonFile } = require('../scripts/core/common-utils');
  const settingsHelper = require('../scripts/core/settings-helper');
  const settingsPath = path.join(tmpDataDir, 'config', 'settings.json');

  // Attack A: Mutate returned object in-place and verify cache is NOT poisoned
  const s1 = settingsHelper.getSettings();
  assert.equal(s1.score_threshold, 75);
  s1.score_threshold = 999;
  s1.boards_enabled.linkedin = false;

  const s2 = settingsHelper.getSettings();
  assert.equal(s2.score_threshold, 75, 'Caller mutation must never poison cached settings');
  assert.equal(s2.boards_enabled.linkedin, true, 'Nested object mutation must never poison cache');

  // Attack B: Same-millisecond, same-byte-length overwrite via writeJsonFile must invalidate immediately
  const raw = readJsonFile(settingsPath, {});
  raw.score_threshold = 82; // exact same byte length as 75 (2 digits)
  writeJsonFile(settingsPath, raw);
  const s3 = settingsHelper.getSettings();
  assert.equal(s3.score_threshold, 82, 'Same-ms same-size write must invalidate cache immediately');

  // Attack C: Out-of-band external fs.writeFileSync with different size/mtime must be detected
  raw.score_threshold = 68;
  raw.extra_qa_marker = 'external-write-detected';
  fs.writeFileSync(settingsPath, JSON.stringify(raw, null, 2), 'utf8');
  const reread = readJsonFile(settingsPath, {});
  assert.equal(reread.score_threshold, 68);
  assert.equal(reread.extra_qa_marker, 'external-write-detected');
});

test('2. Sneaky QA: Native Brotli/Gzip Compression, Vary Header & Uncompressed/Health Safety', async () => {
  // Brotli on GET /
  const brRes = await rawHttpGet(serverPort, '/', { 'Accept-Encoding': 'br, gzip' });
  assert.equal(brRes.status, 200);
  assert.equal(brRes.headers['content-encoding'], 'br', 'GET / should compress with Brotli when accepted');
  assert.match(String(brRes.headers['vary'] || ''), /Accept-Encoding/i);
  const decompressedHtml = zlib.brotliDecompressSync(brRes.body).toString('utf8');
  assert.ok(decompressedHtml.includes('id="jobryt-boot-data"'), 'Decompressed HTML must contain boot data');
  assert.ok(brRes.body.length < decompressedHtml.length * 0.35, `Expected >65% compression ratio (wire=${brRes.body.length} vs raw=${decompressedHtml.length})`);

  // Gzip on GET /api/bootstrap
  const gzRes = await rawHttpGet(serverPort, '/api/bootstrap', { 'Accept-Encoding': 'gzip' });
  assert.equal(gzRes.status, 200);
  assert.equal(gzRes.headers['content-encoding'], 'gzip', 'GET /api/bootstrap should compress with Gzip');
  const bootJson = JSON.parse(zlib.gunzipSync(gzRes.body).toString('utf8'));
  assert.equal(bootJson.profile.name, 'Dr. Priya Patel');
  assert.equal(bootJson.status.status, 'operational');

  // Identity (no compression requested)
  const idRes = await rawHttpGet(serverPort, '/api/bootstrap', { 'Accept-Encoding': 'identity' });
  assert.equal(idRes.status, 200);
  assert.equal(idRes.headers['content-encoding'], undefined, 'Identity request must not receive Content-Encoding');
  const idJson = JSON.parse(idRes.body.toString('utf8'));
  assert.equal(idJson.profile.name, 'Dr. Priya Patel');

  // Small /api/health (<1KB) must skip compression
  const healthRes = await rawHttpGet(serverPort, '/api/health', { 'Accept-Encoding': 'br, gzip' });
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.headers['content-encoding'], undefined, 'Tiny /api/health response should not be compressed');
  assert.equal(JSON.parse(healthRes.body.toString('utf8')).status, 'ok');
});

test('3. Sneaky QA: Hash-Stamped Immutable Assets vs Anti-Stale-Deploy Guard', async () => {
  const idxRes = await rawHttpGet(serverPort, '/', { 'Accept-Encoding': 'identity' });
  assert.match(String(idxRes.headers['cache-control'] || ''), /no-store/i, 'GET / HTML must NEVER be cached stale');

  const html = idxRes.body.toString('utf8');
  const m = html.match(/src="\/js\/app\.js\?h=([a-f0-9]{12})"/i);
  assert.ok(m, 'GET / must stamp 12-char SHA-256 ?h= hash onto /js/app.js');
  const buildHash = m[1];

  // Valid hash -> immutable
  const immRes = await rawHttpGet(serverPort, `/js/app.js?h=${buildHash}`, { 'Accept-Encoding': 'identity' });
  assert.equal(immRes.status, 200);
  assert.match(String(immRes.headers['cache-control'] || ''), /immutable/i);
  assert.match(String(immRes.headers['cache-control'] || ''), /max-age=31536000/i);

  // Tampered hash -> no-cache (NEVER immutable)
  const badHashRes = await rawHttpGet(serverPort, '/js/app.js?h=000000000000', { 'Accept-Encoding': 'identity' });
  assert.equal(badHashRes.status, 200);
  assert.match(String(badHashRes.headers['cache-control'] || ''), /no-cache/i);
  assert.ok(!/immutable/i.test(String(badHashRes.headers['cache-control'] || '')));

  // Unhashed -> no-cache
  const unhashedRes = await rawHttpGet(serverPort, '/js/app.js', { 'Accept-Encoding': 'identity' });
  assert.equal(unhashedRes.status, 200);
  assert.match(String(unhashedRes.headers['cache-control'] || ''), /no-cache/i);
});

test('4. Frontend Non-Blocking Fonts, Cache-First Hashed SW & Active-Tab-First Reveal Contract', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '..', 'public', 'sw.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');

  assert.ok(html.includes('media="print" onload="this.media=\'all\'"'), 'Google Fonts must load non-blocking');
  assert.ok(sw.includes("url.searchParams.has('h')"), 'SW must serve ?h= hash-stamped JS/CSS Cache-First');
  assert.ok(appJs.includes('function detectInitialActiveTab()'), 'app.js must detect active tab before hydrating');
  assert.ok(appJs.includes('criticalKeys') && appJs.includes('deferredKeys'), 'app.js must reveal active tab before hydrating hidden tabs');
});

test('5. Warm Reload TTFB Latency Budget Gate (<150ms for GET / and GET /api/bootstrap)', async () => {
  // Warm up 1 call
  await rawHttpGet(serverPort, '/', { 'Accept-Encoding': 'br, gzip' });
  await rawHttpGet(serverPort, '/api/bootstrap', { 'Accept-Encoding': 'br, gzip' });

  const rootTimes = [];
  const bootTimes = [];
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    const r = await rawHttpGet(serverPort, '/', { 'Accept-Encoding': 'br, gzip' });
    assert.equal(r.status, 200);
    rootTimes.push(performance.now() - t0);

    const t1 = performance.now();
    const b = await rawHttpGet(serverPort, '/api/bootstrap', { 'Accept-Encoding': 'br, gzip' });
    assert.equal(b.status, 200);
    bootTimes.push(performance.now() - t1);
  }
  rootTimes.sort((a, b) => a - b);
  bootTimes.sort((a, b) => a - b);
  const rootMedian = rootTimes[2];
  const bootMedian = bootTimes[2];
  assert.ok(rootMedian < 150, `Warm GET / median TTFB too slow: ${rootMedian.toFixed(1)}ms (budget <150ms)`);
  assert.ok(bootMedian < 150, `Warm GET /api/bootstrap median TTFB too slow: ${bootMedian.toFixed(1)}ms (budget <150ms)`);
});

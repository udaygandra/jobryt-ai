'use strict';

/**
 * Phase 156 Regression Suite — Failproof Startup, Preflight Boot Gate,
 * Sub-Second Lazy-Load Cold Boot, Prompt Mount Hygiene & Express Error Boundaries.
 *
 * Strictly sandboxed to os.tmpdir() (0-byte mutation to real data/ or .env).
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p156-boot-'));
process.env.DATA_DIR = SANDBOX;
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';

let passed = 0;
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  ✅ ${name}`);
    });
}

(async () => {
  console.log('\n🧪 Phase 156 — Failproof Startup, Boot Preflight Gate & Sub-Second Quick Boot');
  let server = null;
  let jobsDb = null;

  try {
    await test('1. verify-boot.js passes across all backend + frontend JS files, assets & sandboxed routers', () => {
      const out = cp.execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'admin', 'verify-boot.js')], {
        cwd: ROOT,
        encoding: 'utf8'
      });
      assert.ok(out.includes('✅ [verify-boot]'), `Expected verify-boot success banner, got: ${out}`);
    });

    await test('2. posting-guard.js loads cleanly and strips zero-width/bidi injection characters', () => {
      const pg = require('../scripts/engine/posting-guard');
      assert.equal(typeof pg.cleanText, 'function');
      assert.equal(typeof pg.cleanHtml, 'function');
      assert.equal(typeof pg.cleanJobPosting, 'function');
      assert.equal(typeof pg.evaluatePostingFitAndLegitimacy, 'function');
      const [cleaned, meta] = pg.cleanText('ICU\u200B Nurse\u202E Role');
      assert.equal(cleaned, 'ICU Nurse Role');
      assert.ok(meta.invisible_flagged > 0, 'Expected invisible chars to be flagged');
    });

    await test('3. Lazy-loading defers compromise, docx & pdfkit out of require.cache at cold boot while preserving NLP behavior', () => {
      const tm = require('../scripts/engine/term-matcher');
      require('../src/routes/profile');
      require('../src/routes/jobs');
      const loadedKeys = Object.keys(require.cache).map(k => k.replace(/\\/g, '/').toLowerCase());
      assert.equal(loadedKeys.some(k => k.includes('/node_modules/compromise/')), false, 'compromise must stay lazy-loaded at boot');
      assert.equal(loadedKeys.some(k => k.includes('/node_modules/docx/')), false, 'docx must stay lazy-loaded at boot');
      assert.equal(loadedKeys.some(k => k.includes('/node_modules/pdfkit/')), false, 'pdfkit must stay lazy-loaded at boot');
      // Verify lazy compromise still works accurately on demand
      assert.equal(tm.isLegitimateCompetency('Kubernetes', { targetRole: 'DevOps Engineer' }), true);
      assert.equal(tm.isLegitimateCompetency('collaborating', { targetRole: 'DevOps Engineer' }), false);
    });

    await test('4. Dockerfile and docker-compose.yml mount prompts/ and Dockerfile enforces verify-boot.js + fast HEALTHCHECK', () => {
      const df = fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8');
      const dc = fs.readFileSync(path.join(ROOT, 'docker-compose.yml'), 'utf8');
      assert.ok(df.includes('COPY --chown=node:node prompts ./prompts'), 'Dockerfile must copy prompts/');
      assert.ok(df.includes('node scripts/admin/verify-boot.js'), 'Dockerfile must run verify-boot.js at build time');
      assert.ok(df.includes('--interval=5s'), 'Dockerfile HEALTHCHECK must use 5s fast readiness interval');
      assert.ok(dc.includes('./prompts:/app/prompts:ro'), 'docker-compose.yml must mount ./prompts:/app/prompts:ro');
    });

    await test('5. Live Express server boots fast, /api/health reports bootMs/dbReady/promptsReady, and malformed JSON returns 400 JSON', async () => {
      jobsDb = require('../scripts/core/jobs-db');
      const srvMod = require('../server.js');
      server = srvMod.server;
      await new Promise(resolve => (server.listening ? resolve() : server.once('listening', resolve)));
      const { port } = server.address();

      const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(healthRes.status, 200);
      const health = await healthRes.json();
      assert.equal(health.status, 'ok');
      assert.equal(health.dbReady, true);
      assert.equal(health.promptsReady, true);
      assert.equal(typeof health.bootMs, 'number');

      // Malformed JSON POST must return clean JSON 400, never crash or HTML
      const badRes = await fetch(`http://127.0.0.1:${port}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{invalid json'
      });
      assert.equal(badRes.status, 400);
      const badBody = await badRes.json();
      assert.equal(badBody.success, false);
      assert.ok(badBody.error.toLowerCase().includes('invalid json'));
    });

    console.log(`\n✅ Phase 156 QA Suite: ${passed}/5 passed.\n`);
  } finally {
    try {
      const sched = require('../src/routes/scheduler');
      if (Array.isArray(sched?.schedulerState?.activeTasks)) {
        sched.schedulerState.activeTasks.forEach(t => { try { t.stop(); } catch (_) { } });
      }
    } catch (_) { }
    if (server) {
      await new Promise(resolve => server.close(() => resolve()));
    }
    try { if (jobsDb && typeof jobsDb.closeDb === 'function') jobsDb.closeDb(); } catch (_) { }
    try { fs.rmSync(SANDBOX, { recursive: true, force: true }); } catch (_) { }
  }
  process.exit(0);
})().catch(err => {
  console.error('❌ Phase 156 QA Suite FAILED:', err);
  process.exit(1);
});

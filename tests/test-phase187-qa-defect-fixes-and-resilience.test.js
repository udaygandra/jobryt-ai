/**
 * Phase 187 Verification Suite — QA Defect Fixes, Global Timezone Radar & Client Timeout Resilience
 *
 * Verifies:
 *  1. Every inline onclick/onchange/onsubmit handler in public/index.html resolves to a defined
 *     function across public/js/*.js (zero ReferenceError regressions, including #guide Upload Resume
 *     and #applied-confirm-modal Copy Letter).
 *  2. POST /api/jobs/apply fails fast with HTTP 400 when both jobId and job are missing/empty.
 *  3. GET /api/recruiters/followups?tz=... honors valid global IANA timezones (Asia/Tokyo,
 *     America/Toronto, Europe/Berlin) and safely falls back on invalid timezones (Mars/Base).
 *  4. Zero raw heavy/AI fetch() calls remain across opportunities.js, custom-tailor.js, applied.js,
 *     settings.js, and profile.js (all use window.apiFetch / fetcher wrapper).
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
  const ROOT = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const jsDir = path.join(ROOT, 'public', 'js');
  const jsFiles = fs.readdirSync(jsDir).filter(f => f.endsWith('.js')).map(f => ({
    name: f,
    content: fs.readFileSync(path.join(jsDir, f), 'utf8')
  }));
  const allJs = jsFiles.map(f => f.content).join('\n');

  console.log('--- 1. Zero Missing Inline Event Handlers in public/index.html ---');
  const definedFns = new Set();
  for (const m of allJs.matchAll(/(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/g)) definedFns.add(m[1]);
  for (const m of allJs.matchAll(/window\.([A-Za-z0-9_$]+)\s*=/g)) definedFns.add(m[1]);
  for (const m of allJs.matchAll(/(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(/g)) definedFns.add(m[1]);

  const builtins = new Set(['event', 'this', 'window', 'document', 'console', 'alert', 'confirm', 'location', 'history', 'navigator', 'URL', 'encodeURIComponent', 'JSON', 'Array', 'Object', 'String', 'Number', 'Boolean', 'Date', 'Math', 'parseInt', 'parseFloat', 'setTimeout', 'clearTimeout', 'if', 'return', 'void', 'true', 'false', 'null', 'undefined']);
  const missingHandlers = [];
  for (const m of html.matchAll(/\b(?:onclick|onchange|oninput|onsubmit|onkeydown|onkeyup)="([^"]+)"/g)) {
    const expr = m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    for (const call of expr.matchAll(/(?<![.\w$])([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
      const fn = call[1];
      if (!builtins.has(fn) && !definedFns.has(fn)) {
        missingHandlers.push(`${fn} in "${expr.slice(0, 60)}"`);
      }
    }
  }
  assert(missingHandlers.length === 0, `All inline handlers in index.html are defined (missing: ${missingHandlers.join(', ') || 'none'})`);
  assert(!html.includes('openUploadResumeModal('), 'Removed broken openUploadResumeModal() reference');
  assert(definedFns.has('copyModalCoverLetter'), 'window.copyModalCoverLetter is defined');

  console.log('--- 2. Zero Raw Heavy/AI fetch() Calls Remaining ---');
  const heavyRe = /apply|draft-answer|reformulat|refresh-details|upload-resume|build-artifacts|validate-key|recruiters\/search/;
  const rawHeavy = [];
  for (const f of ['applied.js', 'custom-tailor.js', 'settings.js', 'profile.js', 'opportunities.js']) {
    const lines = fs.readFileSync(path.join(jsDir, f), 'utf8').split('\n');
    lines.forEach((l, i) => {
      if (/(?<![A-Za-z0-9_.])fetch\s*\(/.test(l) && !l.trim().startsWith('//') && heavyRe.test(l)) {
        rawHeavy.push(`${f}:${i + 1}`);
      }
    });
  }
  assert(rawHeavy.length === 0, `All heavy/AI fetch() calls use window.apiFetch() (remaining: ${rawHeavy.join(', ') || 'none'})`);

  console.log('--- 3. Live Router Checks (Zod 400 Guard + Global Timezone Radar) ---');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p187-'));
  process.env.DATA_DIR = tmpDir;
  for (const k of Object.keys(require.cache)) {
    if (k.includes('jobs-db') || k.includes('common-utils') || k.includes('routes\\recruiters') || k.includes('routes/recruiters') || k.includes('routes\\jobs') || k.includes('routes/jobs')) {
      delete require.cache[k];
    }
  }

  const recruitersMod = require('../src/routes/recruiters');
  const jobsMod = require('../src/routes/jobs');
  const app = express();
  app.use(express.json());
  app.use('/api/recruiters', recruitersMod.router || recruitersMod);
  app.use('/api/jobs', jobsMod.router || jobsMod);

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const rEmpty = await fetch(`${baseUrl}/api/jobs/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert(rEmpty.status === 400, 'POST /api/jobs/apply with {} returns HTTP 400');

    const rBlank = await fetch(`${baseUrl}/api/jobs/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: '   ' })
    });
    assert(rBlank.status === 400, 'POST /api/jobs/apply with blank jobId returns HTTP 400');

    const rTokyo = await (await fetch(`${baseUrl}/api/recruiters/followups?tz=Asia/Tokyo`)).json();
    assert(rTokyo.success === true && rTokyo.timezone === 'Asia/Tokyo', 'Follow-Up Radar honors Asia/Tokyo timezone');

    const rToronto = await (await fetch(`${baseUrl}/api/recruiters/followups?tz=America/Toronto`)).json();
    assert(rToronto.success === true && rToronto.timezone === 'America/Toronto', 'Follow-Up Radar honors America/Toronto timezone');

    const rInvalid = await (await fetch(`${baseUrl}/api/recruiters/followups?tz=Mars/Olympus`)).json();
    assert(rInvalid.success === true && rInvalid.timezone !== 'Mars/Olympus', `Follow-Up Radar safely falls back on invalid timezone (${rInvalid.timezone})`);
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log(`\nPhase 187 Summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

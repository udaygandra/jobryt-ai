'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function makeTempEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p172-'));
  fs.mkdirSync(path.join(tmpDir, 'tracking'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'config'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
  return tmpDir;
}

test('1. GET / injects XSS-safe, key-redacted #jobryt-boot-data JSON & GET /api/bootstrap matches', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.DATA_DIR;
  const prevPort = process.env.PORT;
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOpenai = process.env.OPENAI_API_KEY;
  const prevAdzuna = process.env.ADZUNA_APP_KEY;

  const SECRET_GEMINI = 'AIzaSySecretBootLeakCheck998877665544';
  const SECRET_OPENAI = 'sk-proj-SecretOpenAiLeakCheck99887766';
  const SECRET_ADZUNA = 'adzuna_super_secret_key_99887766';
  const XSS_PAYLOAD = 'Alex </script><img src=x onerror=alert(1)>';

  process.env.DATA_DIR = tmpDir;
  process.env.PORT = '0';
  process.env.GEMINI_API_KEY = SECRET_GEMINI;
  process.env.OPENAI_API_KEY = SECRET_OPENAI;
  process.env.ADZUNA_APP_KEY = SECRET_ADZUNA;

  fs.writeFileSync(path.join(tmpDir, 'profiles', 'master-profile.json'), JSON.stringify({
    name: XSS_PAYLOAD,
    skills: ['Patient Triage', 'EHR', 'PICU'],
    experience: [{ title: 'Registered Nurse', company: 'City Hospital', duration: '5 years' }]
  }));
  fs.writeFileSync(path.join(tmpDir, 'config', 'settings.json'), JSON.stringify({
    country_scope: 'GB',
    locations: ['London, UK'],
    target_titles: ['Registered Nurse'],
    score_threshold: 70,
    api_keys: {
      gemini: SECRET_GEMINI,
      openai: SECRET_OPENAI,
      adzuna: { ADZUNA_APP_ID: 'app1234567890', ADZUNA_APP_KEY: SECRET_ADZUNA },
      gemini_keys: [
        { id: 'k1', label: 'Work Key', key: SECRET_GEMINI, masked: 'AIza...5544', is_active: true, models_count: 14 }
      ]
    }
  }));

  for (const modPath of [
    '../scripts/core/common-utils',
    '../scripts/core/jobs-db',
    '../scripts/core/settings-helper',
    '../scripts/core/readiness',
    '../src/routes/profile',
    '../src/routes/jobs',
    '../src/routes/pipeline',
    '../src/routes/scheduler',
    '../src/routes/settings',
    '../src/routes/recruiters',
    '../src/routes/export',
    '../server'
  ]) {
    try { delete require.cache[require.resolve(modPath)]; } catch (_) {}
  }

  const { server } = require('../server');
  const jobsDb = require('../scripts/core/jobs-db');
  if (!server.listening) {
    await new Promise(r => server.once('listening', r));
  }
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    jobsDb.savePendingJob({
      id: 'p172_job_1',
      title: 'ICU Nurse ' + XSS_PAYLOAD,
      company: 'Metro Health',
      location: 'London, UK',
      source: 'reed',
      score: 88,
      description: 'Clinical nursing care.',
      raw_jd_text: 'HEAVY_RAW_BLOB_SHOULD_BE_STRIPPED',
      created_at: new Date().toISOString()
    });

    // A. Inspect GET / HTML
    const htmlRes = await fetch(`${base}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('cache-control') || '', /no-store/i);
    const html = await htmlRes.text();

    // Zero raw secret leakage in HTML
    assert.equal(html.includes(SECRET_GEMINI), false, 'Raw GEMINI_API_KEY must NEVER appear in HTML');
    assert.equal(html.includes(SECRET_OPENAI), false, 'Raw OPENAI_API_KEY must NEVER appear in HTML');
    assert.equal(html.includes(SECRET_ADZUNA), false, 'Raw ADZUNA_APP_KEY must NEVER appear in HTML');
    assert.equal(html.includes('HEAVY_RAW_BLOB_SHOULD_BE_STRIPPED'), false, 'Heavy raw_jd_text must be stripped from SSR boot payload');

    // Extract #jobryt-boot-data script tag
    const match = html.match(/<script id="jobryt-boot-data" type="application\/json">([\s\S]*?)<\/script>/);
    assert.ok(match, 'GET / must inject <script id="jobryt-boot-data" type="application/json">');
    assert.equal(match[1].includes('</script>'), false, 'Inline boot JSON must escape </script> to prevent XSS');
    assert.ok(match[1].includes('\\u003c/script\\u003e'), 'Inline boot JSON must use \\u003c/script\\u003e escaping');

    const boot = JSON.parse(match[1]);
    assert.equal(boot.status.status, 'operational');
    assert.equal(boot.profile.name, XSS_PAYLOAD);
    assert.equal(boot.settings.country_scope, 'GB');
    assert.equal(boot.pending.length, 1);
    assert.equal(boot.pending[0].id, 'p172_job_1');
    assert.equal(boot.aiKeys.keys.length, 1);
    assert.equal(boot.aiKeys.keys[0].models_count, 14);
    assert.equal(boot.aiKeys.keys[0].key, undefined, 'aiKeys must strip raw key');

    // B. Inspect GET /api/bootstrap JSON
    const apiRes = await fetch(`${base}/api/bootstrap`);
    assert.equal(apiRes.status, 200);
    const apiText = await apiRes.text();
    assert.equal(apiText.includes(SECRET_GEMINI), false, 'Raw GEMINI_API_KEY must NEVER appear in /api/bootstrap');
    assert.equal(apiText.includes(SECRET_OPENAI), false, 'Raw OPENAI_API_KEY must NEVER appear in /api/bootstrap');
    assert.equal(apiText.includes(SECRET_ADZUNA), false, 'Raw ADZUNA_APP_KEY must NEVER appear in /api/bootstrap');
    const apiBoot = JSON.parse(apiText);
    assert.equal(apiBoot.success, true);
    assert.equal(apiBoot.pending.length, 1);
  } finally {
    try {
      const schedulerRoutes = require('../src/routes/scheduler');
      const tasks = schedulerRoutes?.schedulerState?.activeTasks;
      if (Array.isArray(tasks)) tasks.forEach(t => { try { t.stop(); } catch (_) {} });
    } catch (_) {}
    try { server.closeAllConnections?.(); } catch (_) {}
    await new Promise(r => server.close(r));
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = prevDataDir;
    if (prevPort === undefined) delete process.env.PORT; else process.env.PORT = prevPort;
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevGemini;
    if (prevOpenai === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = prevOpenai;
    if (prevAdzuna === undefined) delete process.env.ADZUNA_APP_KEY; else process.env.ADZUNA_APP_KEY = prevAdzuna;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('2. Atomic Boot Curtain, Dark/Light Theme Parity, and 3s Failsafe Reveal Contract', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');

  assert.ok(html.includes('data-boot-state="loading"'), 'body must start in data-boot-state="loading"');
  assert.ok(html.includes('id="app-boot-curtain"'), 'index.html must include #app-boot-curtain');
  assert.ok(html.includes('html[data-theme="light"] #app-boot-curtain'), 'Boot curtain must support Light Mode cleanly');
  assert.ok(appJs.includes('readServerBootData'), 'app.js must read server-injected boot snapshot');
  assert.ok(appJs.includes('revealAppShell'), 'app.js must reveal shell atomically after data hydration');
  assert.ok(appJs.includes('setTimeout(revealAppShell, 3000)'), 'app.js must arm 3s failsafe timer so offline mode never stalls');
});

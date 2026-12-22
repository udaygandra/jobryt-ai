'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

function makeTempEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p171-'));
  fs.mkdirSync(path.join(tmpDir, 'tracking'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'config'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
  return tmpDir;
}

function reloadSettingsStack() {
  for (const modPath of [
    '../scripts/core/common-utils',
    '../scripts/core/jobs-db',
    '../scripts/core/settings-helper',
    '../src/routes/settings'
  ]) {
    try { delete require.cache[require.resolve(modPath)]; } catch (_) {}
  }
  const jobsDb = require('../scripts/core/jobs-db');
  const settingsHelper = require('../scripts/core/settings-helper');
  const { router: settingsRouter } = require('../src/routes/settings');
  return { jobsDb, settingsHelper, settingsRouter };
}

test('1. Ironclad Key-Preservation Torture Test: non-destructive workflows NEVER delete or corrupt API keys', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const prevGemini = process.env.GEMINI_API_KEY;
  const rootEnvPath = path.join(__dirname, '..', '.env');
  const rootEnvBackup = fs.existsSync(rootEnvPath) ? fs.readFileSync(rootEnvPath, 'utf8') : null;

  const LIVE_KEY = 'AIzaSyTestPreservationKey1234567890ABCD';
  process.env.JOBRYT_DATA_DIR = tmpDir;
  process.env.GEMINI_API_KEY = LIVE_KEY;

  const { jobsDb, settingsHelper, settingsRouter } = reloadSettingsStack();
  settingsHelper.addGeminiKeyToPool({ key: LIVE_KEY, label: 'Primary Work Key' });

  const app = express();
  app.use(express.json());
  app.use('/api/settings', settingsRouter);
  app.use('/api', settingsRouter);
  const server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    // A. Direct updateSettings with empty/shrunk gemini_keys must NOT drop existing key
    settingsHelper.updateSettings({ api_keys: { gemini_keys: [], gemini: '' } });
    assert.equal(settingsHelper.getGeminiKeyPool().length, 1, 'updateSettings must never shrink gemini_keys without allowKeyDeletion');
    assert.equal(settingsHelper.getGeminiKeyPool()[0].key, LIVE_KEY);

    // B. POST /api/settings with redacted/empty api_keys must preserve key
    const rSave = await fetch(`${base}/api/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ score_threshold: 75, api_keys: { gemini: 'AIza...ABCD', gemini_keys: [] } })
    });
    assert.equal(rSave.status, 200);
    assert.equal(settingsHelper.getGeminiKeyPool()[0].key, LIVE_KEY);

    // C. POST /api/env with empty or masked GEMINI_API_KEY must NOT overwrite live key
    const rEnv = await fetch(`${base}/api/env`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ GEMINI_API_KEY: '', OPENAI_API_KEY: 'sk-p...1234' })
    });
    assert.equal(rEnv.status, 200);
    assert.equal(process.env.GEMINI_API_KEY, LIVE_KEY, 'POST /api/env with empty string must not wipe GEMINI_API_KEY');

    // D. All non-factory reset actions must preserve API keys
    for (const action of ['clear_queue', 'reset_preferences', 'reset_resume_and_opportunities']) {
      const rReset = await fetch(`${base}/api/settings/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action })
      });
      assert.equal(rReset.status, 200, `Reset action ${action} should succeed`);
      assert.equal(settingsHelper.getGeminiKeyPool().length, 1, `Reset action ${action} must preserve gemini_keys`);
      assert.equal(settingsHelper.getGeminiKeyPool()[0].key, LIVE_KEY, `Reset action ${action} must preserve raw key`);
      assert.equal(process.env.GEMINI_API_KEY, LIVE_KEY, `Reset action ${action} must preserve process.env.GEMINI_API_KEY`);
    }

    // E. Explicit fresh_start ("Wipe All & Start Fresh") DOES wipe everything
    const rFresh = await fetch(`${base}/api/settings/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'fresh_start' })
    });
    assert.equal(rFresh.status, 200);
    assert.equal(settingsHelper.getGeminiKeyPool().length, 0, 'fresh_start must wipe gemini_keys');
    assert.equal(process.env.GEMINI_API_KEY, undefined, 'fresh_start must wipe process.env.GEMINI_API_KEY');
  } finally {
    await new Promise(r => server.close(r));
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevGemini;
    if (rootEnvBackup !== null) fs.writeFileSync(rootEnvPath, rootEnvBackup, 'utf8');
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('2. Provider prefix guard rejects non-Gemini keys with actionable guidance', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  process.env.JOBRYT_DATA_DIR = tmpDir;

  const { jobsDb, settingsRouter } = reloadSettingsStack();
  const app = express();
  app.use(express.json());
  app.use('/api/settings', settingsRouter);
  const server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const wrongKeys = [
      { key: 'sk-ant-api03-1234567890abcdef1234567890', expect: /Anthropic/i },
      { key: 'sk-proj-1234567890abcdef1234567890abcdef', expect: /OpenAI/i },
      { key: 'gsk_1234567890abcdef1234567890abcdef', expect: /Groq/i },
      { key: 'sk-or-v1-1234567890abcdef1234567890', expect: /OpenRouter/i }
    ];
    for (const tc of wrongKeys) {
      const res = await fetch(`${base}/api/settings/ai-keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: tc.key })
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.match(body.error, tc.expect);
    }
  } finally {
    await new Promise(r => server.close(r));
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('3. Blank nickname auto-generates label, persists verified model metadata, and blocks duplicates with HTTP 409', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const prevGemini = process.env.GEMINI_API_KEY;
  process.env.JOBRYT_DATA_DIR = tmpDir;

  const { jobsDb, settingsRouter } = reloadSettingsStack();
  const app = express();
  app.use(express.json());
  app.use('/api/settings', settingsRouter);
  const server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  const realFetch = global.fetch;
  global.fetch = async (url, opts) => {
    if (String(url).includes('generativelanguage.googleapis.com')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          models: [
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] }
          ]
        })
      };
    }
    return realFetch(url, opts);
  };

  try {
    const key1 = 'AIzaSyCleanAutoLabelKey1234567890WXYZ';
    const rAdd = await fetch(`${base}/api/settings/ai-keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: key1 })
    });
    assert.equal(rAdd.status, 200);
    const addBody = await rAdd.json();
    assert.equal(addBody.success, true);
    assert.equal(addBody.models_count, 2);
    assert.equal(addBody.top_model, 'gemini-2.5-flash');
    assert.equal(addBody.keys[0].label, 'Gemini Key #1');
    assert.ok(addBody.keys[0].key_fingerprint && addBody.keys[0].key_fingerprint.length === 12);

    // Duplicate check returns HTTP 409 without mutating pool
    const rDup = await fetch(`${base}/api/settings/ai-keys`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: key1, label: 'Second Copy' })
    });
    assert.equal(rDup.status, 409);
    const dupBody = await rDup.json();
    assert.equal(dupBody.duplicate, true);
    assert.match(dupBody.error, /Gemini Key #1/);

    // GET /api/settings/ai-keys surfaces verified metadata
    const rList = await fetch(`${base}/api/settings/ai-keys`);
    const listBody = await rList.json();
    assert.equal(listBody.keys.length, 1);
    assert.equal(listBody.keys[0].models_count, 2);
    assert.equal(listBody.keys[0].top_model, 'gemini-2.5-flash');
  } finally {
    global.fetch = realFetch;
    await new Promise(r => server.close(r));
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevGemini;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('4. UI Hygiene: public/index.html has zero hardcoded personal email placeholders and uses Nickname (Optional)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.equal(/uday\.work@gmail\.com/i.test(html), false, 'index.html must not contain personal email placeholder');
  assert.ok(html.includes('Nickname (Optional)'), 'index.html must label key nickname as optional');
});

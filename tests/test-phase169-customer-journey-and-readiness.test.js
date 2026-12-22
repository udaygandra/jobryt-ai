'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

const { computeAppReadiness } = require('../scripts/core/readiness');

function makeTempEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p169-'));
  fs.mkdirSync(path.join(tmpDir, 'tracking'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'config'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
  return tmpDir;
}

test('1. Empty / Fresh-Start Readiness blocks both scanning and tailoring cleanly', () => {
  const r = computeAppReadiness({}, {}, {});
  assert.equal(r.canScan, false, 'Empty setup must not allow scanning');
  assert.equal(r.canTailor, false, 'Empty profile must not allow tailoring (prevents hallucination)');
  assert.equal(r.scorePct, 0);
  assert.equal(r.isComplete, false);
  assert.ok(r.missingForScan.length >= 3);
  assert.ok(r.missingForTailor.length >= 3);
  assert.equal(r.nextStep.id, 'ai_engine');
});

test('2. Wrong-Country-Boards Dead-End Detection (DE scope with only Canada Job Bank enabled)', () => {
  const r = computeAppReadiness(
    {
      name: 'Lena Weber',
      skills: ['SAP', 'GAAP', 'Audit', 'Financial Reporting'],
      experience: [{ title: 'Senior Financial Analyst', company: 'Siemens', duration: '5 years' }]
    },
    {
      country_scope: 'DE',
      locations: ['Munich, Germany'],
      target_titles: ['Financial Analyst'],
      boards_enabled: { canada_job_bank: true, linkedin: false, adzuna: false, arbeitsagentur: false, indeed: false },
      api_keys: { gemini: 'test-key' }
    },
    {}
  );
  assert.equal(r.canTailor, true, 'Verified profile is ready for tailoring');
  assert.equal(r.canScan, false, 'Scanning DE with only Canada Job Bank enabled must be blocked');
  assert.ok(r.missingForScan.some(m => m.field === 'boards' && /DE/.test(m.message)));
});

test('3. Global Non-Tech Ready State (UK Clinical Nurse) passes 100% with zero hardcoding', () => {
  const r = computeAppReadiness(
    {
      name: 'Priya Patel',
      skills: ['PICU', 'EHR', 'Patient Triage', 'IV Therapy'],
      experience: [{ title: 'Registered Nurse', company: 'NHS', duration: '6 years' }]
    },
    {
      country_scope: 'GB',
      locations: ['London, UK'],
      target_titles: ['Registered Nurse'],
      boards_enabled: { reed: true, linkedin: true },
      api_keys: { gemini: 'test-key' }
    },
    {}
  );
  assert.equal(r.canScan, true);
  assert.equal(r.canTailor, true);
  assert.equal(r.isComplete, true);
  assert.equal(r.scorePct, 100);
  assert.equal(r.nextStep, null);
});

test('4. POST /api/jobs/apply Anti-Hallucination Gate returns HTTP 422 on empty/skeleton profile', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  process.env.JOBRYT_DATA_DIR = tmpDir;

  // Write skeleton profile (missing experience & skills)
  fs.writeFileSync(path.join(tmpDir, 'profiles', 'master-profile.json'), JSON.stringify({
    name: 'Alex',
    skills: [],
    experience: []
  }));
  fs.writeFileSync(path.join(tmpDir, 'config', 'settings.json'), JSON.stringify({ country_scope: 'US' }));

  for (const modPath of [
    '../scripts/core/common-utils',
    '../scripts/core/jobs-db',
    '../scripts/core/settings-helper',
    '../src/routes/profile',
    '../src/routes/jobs'
  ]) {
    try { delete require.cache[require.resolve(modPath)]; } catch (_) {}
  }

  const jobsDb = require('../scripts/core/jobs-db');
  const { router: jobsRouter } = require('../src/routes/jobs');
  const app = express();
  app.use(express.json());
  app.use('/api/jobs', jobsRouter);
  const server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    jobsDb.savePendingJob({
      id: 'p169_gate_job_1',
      title: 'Operations Manager',
      company: 'Global Logistics Ltd',
      location: 'Austin, TX',
      source: 'adzuna',
      score: 80,
      description: 'Manage warehouse operations and Lean Six Sigma initiatives.',
      created_at: new Date().toISOString()
    });

    const res = await fetch(`${base}/api/jobs/apply`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: 'p169_gate_job_1' })
    });
    assert.equal(res.status, 422, 'Tailoring with empty/incomplete profile must return HTTP 422');
    const body = await res.json();
    assert.equal(body.status, 'profile_incomplete');
    assert.equal(body.actionTab, 'profile');
    assert.ok(Array.isArray(body.missingForTailor) && body.missingForTailor.length >= 2);
  } finally {
    await new Promise(r => server.close(r));
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('5. Welcome Wizard has ZERO hardcoded CA / Toronto / Full Stack Developer defaults & Journey Stepper is wired', () => {
  const guideJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'guide.js'), 'utf8');
  const statusJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'status.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

  assert.equal(guideJs.includes("['Full Stack Developer']"), false, 'guide.js must not hardcode Full Stack Developer fallback');
  assert.equal(guideJs.includes("['Toronto, Ontario', 'Remote']"), false, 'guide.js must not hardcode Toronto fallback');
  assert.equal(/let\s+wizardCountryCode\s*=\s*'CA'/.test(guideJs), false, 'guide.js must not hardcode CA country default');
  assert.ok(html.includes('id="app-journey-stepper"'), 'Unified journey stepper must exist in index.html');
  assert.ok(statusJs.includes('renderAppJourneyStepper'), 'status.js must render readiness stepper live');
});

test('6. Phase 170: POST /api/settings/reset (fresh_start) wipes Docker-injected process.env AI keys even when no .env file exists', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevGoogle = process.env.GOOGLE_API_KEY;
  const rootEnvPath = path.join(__dirname, '..', '.env');
  const rootEnvBackup = fs.existsSync(rootEnvPath) ? fs.readFileSync(rootEnvPath, 'utf8') : null;

  process.env.JOBRYT_DATA_DIR = tmpDir;
  process.env.GEMINI_API_KEY = 'fake-docker-env-key';
  process.env.GOOGLE_API_KEY = 'fake-google-env-key';

  for (const modPath of [
    '../scripts/core/common-utils',
    '../scripts/core/jobs-db',
    '../scripts/core/settings-helper',
    '../scripts/core/readiness',
    '../src/routes/settings'
  ]) {
    try { delete require.cache[require.resolve(modPath)]; } catch (_) {}
  }

  const jobsDb = require('../scripts/core/jobs-db');
  const { router: settingsRouter } = require('../src/routes/settings');
  const { computeAppReadiness: freshReadiness } = require('../scripts/core/readiness');
  const app = express();
  app.use(express.json());
  app.use('/api/settings', settingsRouter);
  const server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const res = await fetch(`${base}/api/settings/reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'fresh_start' })
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(process.env.GEMINI_API_KEY, undefined, 'GEMINI_API_KEY must be wiped from process.env even with no .env file');
    assert.equal(process.env.GOOGLE_API_KEY, undefined, 'GOOGLE_API_KEY must be wiped from process.env');

    const readiness = freshReadiness({}, body.settings || {}, process.env);
    assert.equal(readiness.aiConnected, false, 'Readiness must report aiConnected=false after fresh_start');
    assert.equal(readiness.scorePct, 0, 'Readiness scorePct must be 0 after fresh_start');
    assert.equal(readiness.nextStep.id, 'ai_engine');
  } finally {
    await new Promise(r => server.close(r));
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevGemini;
    if (prevGoogle === undefined) delete process.env.GOOGLE_API_KEY; else process.env.GOOGLE_API_KEY = prevGoogle;
    if (rootEnvBackup !== null) fs.writeFileSync(rootEnvPath, rootEnvBackup, 'utf8');
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('7. Phase 170: DELETE /api/settings/ai-keys/:id removing last key clears process.env.GEMINI_API_KEY', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const prevGemini = process.env.GEMINI_API_KEY;
  const rootEnvPath = path.join(__dirname, '..', '.env');
  const rootEnvBackup = fs.existsSync(rootEnvPath) ? fs.readFileSync(rootEnvPath, 'utf8') : null;

  process.env.JOBRYT_DATA_DIR = tmpDir;
  process.env.GEMINI_API_KEY = 'last-pool-key-value';
  fs.writeFileSync(path.join(tmpDir, 'config', 'settings.json'), JSON.stringify({
    api_keys: {
      gemini_keys: [
        { id: 'key-only-1', email: 'user@example.com', label: 'Primary', key: 'last-pool-key-value', is_active: true }
      ]
    }
  }));

  for (const modPath of [
    '../scripts/core/common-utils',
    '../scripts/core/settings-helper',
    '../src/routes/settings'
  ]) {
    try { delete require.cache[require.resolve(modPath)]; } catch (_) {}
  }

  const { router: settingsRouter } = require('../src/routes/settings');
  const app = express();
  app.use(express.json());
  app.use('/api/settings', settingsRouter);
  const server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const res = await fetch(`${base}/api/settings/ai-keys/key-only-1`, { method: 'DELETE' });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(process.env.GEMINI_API_KEY, undefined, 'Deleting last key from pool must clear process.env.GEMINI_API_KEY');
  } finally {
    await new Promise(r => server.close(r));
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = prevGemini;
    if (rootEnvBackup !== null) fs.writeFileSync(rootEnvPath, rootEnvBackup, 'utf8');
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

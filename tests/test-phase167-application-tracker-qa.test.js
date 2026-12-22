'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

function makeTempEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p167-'));
  fs.mkdirSync(path.join(tmpDir, 'tracking'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'config'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
  return tmpDir;
}

function loadFreshApp(tmpDir) {
  process.env.JOBRYT_DATA_DIR = tmpDir;
  for (const modPath of [
    '../scripts/core/common-utils',
    '../scripts/core/jobs-db',
    '../src/routes/jobs',
    '../src/routes/export'
  ]) {
    try { delete require.cache[require.resolve(modPath)]; } catch (_) {}
  }
  const jobsDb = require('../scripts/core/jobs-db');
  const { router: jobsRouter } = require('../src/routes/jobs');
  const { router: exportRouter } = require('../src/routes/export');
  const app = express();
  app.use(express.json());
  app.use('/api/jobs', jobsRouter);
  app.use('/api/export', exportRouter);
  return { app, jobsDb };
}

async function withServer(app, fn) {
  const server = http.createServer(app);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise(r => server.close(r));
  }
}

test('1. Strict status allowlist, status_history_json timeline, and 404 on unknown IDs', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const { app, jobsDb } = loadFreshApp(tmpDir);

  try {
    await withServer(app, async (base) => {
      // Create a manual application across a non-tech global domain (Clinical Nursing in UK)
      const createRes = await fetch(`${base}/api/jobs/applied/manual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Registered Nurse (PICU)',
          company: 'NHS Great Ormond Street',
          location: 'London, UK',
          job_url: 'https://www.jobs.nhs.uk/example-picu',
          status: 'Applied',
          follow_up_date: '2026-12-22',
          notes: 'Referred by ward lead'
        })
      });
      assert.equal(createRes.status, 201);
      const created = await createRes.json();
      assert.equal(created.success, true);
      const appId = created.job.id;

      // Reject invalid / oversized status with 400
      const badStatus = await fetch(`${base}/api/jobs/${encodeURIComponent(appId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'HACKED_INVALID_STAGE_' + 'X'.repeat(500) })
      });
      assert.equal(badStatus.status, 400, 'Invalid status must be rejected with HTTP 400');

      // Valid lifecycle transitions append to status_history_json
      const toInterview = await fetch(`${base}/api/jobs/${encodeURIComponent(appId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Interviewing', notes: 'Panel booked' })
      });
      assert.equal(toInterview.status, 200);

      const toOffer = await fetch(`${base}/api/jobs/${encodeURIComponent(appId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Offer' })
      });
      assert.equal(toOffer.status, 200);

      const stored = jobsDb.getAppliedJob(appId);
      assert.equal(stored.status, 'Offer');
      assert.ok(stored.updated_at, 'updated_at must be populated');
      const hist = JSON.parse(stored.status_history_json || '[]');
      assert.deepEqual(hist.map(h => h.status), ['Applied', 'Interviewing', 'Offer']);

      // Non-existent ID must return 404 (previously returned 200!)
      const missingRes = await fetch(`${base}/api/jobs/nonexistent_999/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Interviewing' })
      });
      assert.equal(missingRes.status, 404, 'Updating nonexistent job status must return 404');
    });
  } finally {
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('2. Manual Add blocks javascript: URLs, validates ISO dates, supports tracking update & delete', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  const { app, jobsDb } = loadFreshApp(tmpDir);

  try {
    await withServer(app, async (base) => {
      // Block XSS javascript: URL
      const xssRes = await fetch(`${base}/api/jobs/applied/manual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Financial Controller',
          company: 'Siemens AG',
          job_url: 'javascript:alert(1)'
        })
      });
      assert.equal(xssRes.status, 400, 'javascript: URL must be rejected');

      // Valid creation + tracking date update + formula-injection export check
      const okRes = await fetch(`${base}/api/jobs/applied/manual`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: '=CMD|calc!A0 Financial Analyst',
          company: 'Zurich Insurance',
          location: 'Zurich, Switzerland',
          notes: '+1+1 referral note'
        })
      });
      assert.equal(okRes.status, 201);
      const { job } = await okRes.json();

      // Reject malformed interview_date
      const badDate = await fetch(`${base}/api/jobs/${encodeURIComponent(job.id)}/tracking`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ interview_date: 'not-a-date' })
      });
      assert.equal(badDate.status, 400);

      // Accept valid follow_up_date + interview_date
      const goodTrack = await fetch(`${base}/api/jobs/${encodeURIComponent(job.id)}/tracking`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ follow_up_date: '2026-12-20', interview_date: '2026-12-23', notes: 'Updated prep note' })
      });
      assert.equal(goodTrack.status, 200);

      // Export CSV contains new columns and neutralizes formula injection
      const csvText = await fetch(`${base}/api/export/csv`).then(r => r.text());
      assert.ok(csvText.includes('Follow-Up Date,Interview Date,Last Updated'), 'CSV header must include new tracking columns');
      assert.ok(csvText.includes('2026-12-20') && csvText.includes('2026-12-23'), 'CSV must export follow-up and interview dates');
      assert.ok(csvText.includes("'=CMD|calc!A0"), 'CSV must neutralize leading = formula injection');

      // Delete cleanly
      const delRes = await fetch(`${base}/api/jobs/${encodeURIComponent(job.id)}`, { method: 'DELETE' });
      assert.equal(delRes.status, 200);
      assert.equal(jobsDb.getAppliedJob(job.id), null, 'Deleted application must no longer exist');
    });
  } finally {
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('3. Frontend applied.js security, quota, terminology, and data-applied-id invariants', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'applied.js'), 'utf8');
  assert.ok(src.includes('data-applied-id='), 'Cards must include data-applied-id to prevent skeleton flashes');
  assert.ok(src.includes('toSlimAppliedCacheRecord'), 'localStorage cache must strip heavy blobs to prevent 5MB quota overflow');
  assert.ok(src.includes('sanitizeExternalUrl(data.xRaySearchUrl'), 'Recruiter X-Ray URL must be sanitized');
  assert.ok(src.includes('sanitizeExternalUrl(data.leadershipSearchUrl'), 'Leadership URL must be sanitized');
  assert.ok(src.includes('sanitizeExternalUrl(data.linkedInSearchUrl'), 'LinkedIn People URL must be sanitized');
  assert.equal(/Find Engineering Managers/i.test(src), false, 'Must not hardcode tech-only "Find Engineering Managers" label');
  assert.ok(src.includes('Find Hiring Managers'), 'Must use universal "Find Hiring Managers & Dept. Leads" label');
  assert.ok(src.includes('window.jobrytExperiments'), 'Privacy-first local A/B UX experiment harness must be exposed');
});

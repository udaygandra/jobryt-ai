'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');

function makeTempEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p168-'));
  fs.mkdirSync(path.join(tmpDir, 'tracking'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'config'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
  return tmpDir;
}

test('1. GET /api/jobs/pending strips heavy internal NLP blobs while preserving UI/skill/geo fields', async () => {
  const tmpDir = makeTempEnv();
  const prevDataDir = process.env.JOBRYT_DATA_DIR;
  process.env.JOBRYT_DATA_DIR = tmpDir;

  for (const modPath of [
    '../scripts/core/common-utils',
    '../scripts/core/jobs-db',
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
      id: 'p168_slim_test_1',
      title: 'Clinical Supply Chain Analyst',
      company: 'MedTech Global',
      location: 'Munich, Germany',
      source: 'adzuna',
      score: 88,
      match_score: 88,
      work_mode: 'hybrid',
      distance_km: 8.4,
      required_skills: ['SAP', 'SQL', 'Inventory Forecasting'],
      key_matched_skills: ['SQL'],
      missing_skills: ['SAP'],
      description: 'Hybrid Clinical Supply Chain Analyst role in Munich using SAP, SQL, and Lean Six Sigma.',
      raw_jd_text: 'HEAVY_RAW_BLOB_'.repeat(500),
      segmented_sections_json: JSON.stringify({ responsibilities: ['a', 'b'] }),
      jd_vocabulary_json: JSON.stringify({ tokens: ['sap', 'sql'] }),
      created_at: new Date().toISOString()
    });

    const res = await fetch(`${base}/api/jobs/pending`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.count, 1);
    const item = data.jobs[0];
    assert.equal(item.raw_jd_text, undefined, 'raw_jd_text must be stripped from /api/jobs/pending list DTO');
    assert.equal(item.segmented_sections_json, undefined, 'segmented_sections_json must be stripped');
    assert.equal(item.jd_vocabulary_json, undefined, 'jd_vocabulary_json must be stripped');
    assert.equal(item.work_mode, 'hybrid');
    assert.equal(item.distance_km, 8.4);
    assert.ok(Array.isArray(item.required_skills) && item.required_skills.length > 0, 'required_skills must be preserved');
  } finally {
    await new Promise(r => server.close(r));
    try { jobsDb.closeDb?.(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.JOBRYT_DATA_DIR; else process.env.JOBRYT_DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('2. #find-jobs Figma UX simplicity, copy hygiene, collapsible filter bar, and multi-field skill search', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'opportunities.js'), 'utf8');

  // Zero over-promising engineering jargon in empty/banner states
  assert.equal(/autonomous crawler adapters/i.test(js), false, 'Empty state must not contain "autonomous crawler adapters" jargon');
  assert.equal(/ingest, score, and rank/i.test(js), false, 'Empty state must not contain "ingest, score, and rank" jargon');
  assert.equal(/Autonomous Multi-Board Ingestion Active/i.test(js), false, 'Empty state must not contain internal ingestion jargon');

  // Simplified collapsible filter bar + active badge + one-click Clear
  assert.ok(html.includes('id="btn-toggle-opp-filters"'), 'Filter toggle button must exist');
  assert.ok(html.includes('id="opp-active-filters-badge"'), 'Active filters count badge must exist');
  assert.ok(html.includes('id="btn-clear-opp-filters"'), 'One-click Clear filters button must exist');
  assert.ok(html.includes('id="opp-secondary-filters"'), 'Collapsible secondary filters row must exist');

  // Multi-field skill search covers required_skills, key_matched_skills, matched_skills, missing_skills
  assert.ok(js.includes('job.required_skills') && js.includes('job.key_matched_skills') && js.includes('job.missing_skills'),
    'filterOpportunities search must check all skill arrays');
  assert.ok(js.includes('toggleOppFiltersDrawer'), 'toggleOppFiltersDrawer must be defined');
  assert.ok(js.includes('updateOppActiveFilterBadge'), 'updateOppActiveFilterBadge must be defined');
});

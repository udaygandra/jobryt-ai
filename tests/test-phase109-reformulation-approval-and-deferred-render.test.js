'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');

const { router: jobsRouter } = require('../src/routes/jobs');
const { getDataDir } = require('../scripts/core/common-utils');
const { buildRecruiterRiskMap } = require('../scripts/engine/tailor-drafter');

function requestApp(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const app = express();
    app.use(express.json());
    app.use('/api/jobs', jobsRouter);

    const server = app.listen(0, '127.0.0.1', async () => {
      try {
        const port = server.address().port;
        const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined
        });
        const data = await res.json();
        server.close(() => resolve({ status: res.status, data }));
      } catch (err) {
        server.close(() => reject(err));
      }
    });
  });
}

const cleanupIds = [];

after(() => {
  const dataDir = getDataDir();
  for (const id of cleanupIds) {
    try { fs.rmSync(path.join(dataDir, 'tailored', id), { recursive: true, force: true }); } catch (_) { }
    try {
      for (const f of fs.readdirSync(dataDir)) {
        if (f.includes(id)) fs.unlinkSync(path.join(dataDir, f));
      }
    } catch (_) { }
  }
});

describe('Phase 109 — Career-Ops Risk Map, Per-Bullet Approve/Deny (✓/✕) & Deferred DOCX/PDF Rendering', () => {
  it('1. Preview (commit: false) defers DOCX/PDF creation (artifactsGenerated: false) and attaches Recruiter Risk Map', async () => {
    const job = {
      id: `phase109_defer_${Date.now()}`,
      title: 'Clinical Systems Analyst',
      company: 'Northern Health Trust',
      location: 'Toronto, ON',
      description: 'Responsibilities\nSupport SQL data validation and EHR reporting workflows.\nRequirements\nSQL, Power BI, Epic EHR.'
    };
    cleanupIds.push(job.id);

    const res = await requestApp('POST', '/api/jobs/apply', { jobId: job.id, job, commit: false, skipLlm: true });
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.artifactsGenerated, false);
    assert.equal(res.data.appliedJob.docx_filename, null);
    assert.equal(res.data.appliedJob.pdf_filename, null);
    assert.ok(Array.isArray(res.data.appliedJob.recruiterRiskMap) && res.data.appliedJob.recruiterRiskMap.length === 3);

    const riskMap = buildRecruiterRiskMap({}, job.description, { existing: ['SQL'], supportedByResume: ['Power BI'], gap: ['Epic EHR'] });
    assert.equal(riskMap.length, 3);
  });

  it('2. /build-artifacts applies approved (✓) reformulations, reverts denied (✕) ones to reordered+unchanged, and renders DOCX/PDF on demand', async () => {
    const job = {
      id: `phase109_approve_${Date.now()}`,
      title: 'Senior Data Analyst',
      company: 'Civic Analytics Inc',
      location: 'Toronto, ON',
      description: 'Responsibilities\nEnforce role-based access controls and SQL data quality validation.'
    };
    cleanupIds.push(job.id);

    // 1. Draft preview without artifacts
    const draft = await requestApp('POST', '/api/jobs/apply', { jobId: job.id, job, commit: false, skipLlm: true });
    assert.equal(draft.data.artifactsGenerated, false);

    // Inject a synthetic reformulated diff entry into resume.json to deterministically test ✓ vs ✕
    const tailoredDir = path.join(getDataDir(), 'tailored', job.id);
    const jsonPath = path.join(tailoredDir, 'resume.json');
    const rec = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    rec.tailored_experience = [{
      title: 'Data Analyst',
      company: 'TestCo',
      dates: '2022 - Present',
      bullets: [
        'Reframed bullet A enforcing role-based access controls.',
        'Reframed bullet B validating SQL data quality.'
      ]
    }];
    rec.tailoring_diff = {
      rolesDiff: [{
        bullets: [
          { status: 'reformulated', originalText: 'Original bullet A.', tailoredText: 'Reframed bullet A enforcing role-based access controls.' },
          { status: 'reformulated', originalText: 'Original bullet B.', tailoredText: 'Reframed bullet B validating SQL data quality.' }
        ]
      }]
    };
    fs.writeFileSync(jsonPath, JSON.stringify(rec, null, 2), 'utf8');

    // 2. Approve bullet 0:0 (✓), Deny bullet 0:1 (✕)
    const built = await requestApp('POST', `/api/jobs/${encodeURIComponent(job.id)}/build-artifacts`, {
      approvedReformulations: { '0:0': true, '0:1': false },
      commit: false
    });
    assert.equal(built.status, 200);
    assert.equal(built.data.success, true);
    assert.equal(built.data.artifactsGenerated, true);
    assert.ok(built.data.docx_filename && fs.existsSync(path.join(tailoredDir, built.data.docx_filename)));
    assert.ok(built.data.pdf_filename && fs.existsSync(path.join(tailoredDir, built.data.pdf_filename)));
    assert.equal(built.data.appliedJob.tailored_experience[0].bullets[0], 'Reframed bullet A enforcing role-based access controls.');
    assert.equal(built.data.appliedJob.tailored_experience[0].bullets[1], 'Original bullet B.');
  });
});

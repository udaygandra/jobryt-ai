'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const express = require('express');
const http = require('http');

const { getDataDir } = require('../scripts/core/common-utils');
const { router: jobsRouter } = require('../src/routes/jobs');
const { router: exportRouter } = require('../src/routes/export');

async function runTests() {
  console.log('\n🧪 Phase 111 Verification: Resume Download & /api/* JSON Guard');

  const serverJs = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const oppJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'opportunities.js'), 'utf8');

  // Test 1: server.js guards /api/* against SPA HTML fallback & opportunities.js guards res.json()
  assert.ok(serverJs.includes("app.use('/api'"), 'server.js must guard unmatched /api/* routes');
  assert.ok(oppJs.includes("fetch('/api/jobs/build-artifacts'"), 'opportunities.js must call body-safe /api/jobs/build-artifacts');
  assert.ok(oppJs.includes("contentType.includes('application/json')"), 'opportunities.js must guard against non-JSON responses');
  console.log('  ✅ Test 1: /api/* JSON 404 guard & frontend content-type check verified');

  // Test 2: POST /api/jobs/build-artifacts builds DOCX & PDF and GET /api/resume/download/:filename serves bytes
  const testId = `phase111_test_${Date.now()}`;
  const tailoredDir = path.join(getDataDir(), 'tailored', testId);
  fs.mkdirSync(tailoredDir, { recursive: true });
  const jsonPath = path.join(tailoredDir, 'resume.json');
  fs.writeFileSync(jsonPath, JSON.stringify({
    jobId: testId,
    title: 'Data Validation & Quality Analyst',
    company: 'General Motors',
    location: 'Canada',
    tailored_role_title: 'Data Validation & Quality Analyst',
    tailored_summary: 'Data Analyst with experience in Python, SQL, and quality validation.',
    categorized_skills: [{ category: 'Analytics', skills: ['Python', 'SQL'] }],
    tailored_experience: [
      {
        title: 'Data Analyst',
        company: 'Acme Corp',
        dates: '2023 - Present',
        bullets: ['Built Python data validation checks across 100K+ records.']
      }
    ],
    tailoring_diff: {
      rolesDiff: [
        {
          bullets: [
            {
              status: 'reformulated',
              originalText: 'Checked data quality using Python.',
              tailoredText: 'Built Python data validation checks across 100K+ records.'
            }
          ]
        }
      ]
    },
    cover_letter: 'Dear Hiring Team, I am excited to apply.'
  }, null, 2), 'utf8');

  const app = express();
  app.use(express.json());
  app.use('/api/jobs', jobsRouter);
  app.use('/api/resume', exportRouter);
  app.use('/api', (req, res) => res.status(404).json({ success: false, error: 'API endpoint not found' }));

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;

  try {
    // 2a. Unmatched /api/* returns 404 JSON, never HTML
    const missRes = await fetch(`http://127.0.0.1:${port}/api/does-not-exist`, { method: 'POST' });
    assert.strictEqual(missRes.status, 404);
    assert.ok((missRes.headers.get('content-type') || '').includes('application/json'));
    const missData = await missRes.json();
    assert.strictEqual(missData.success, false);
    console.log('  ✅ Test 2a: Unmatched /api/* returns 404 JSON instead of <!DOCTYPE html>');

    // 2b. POST /api/jobs/build-artifacts returns JSON with docx_filename & pdf_filename
    const buildRes = await fetch(`http://127.0.0.1:${port}/api/jobs/build-artifacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: testId, approvedReformulations: { '0:0': true } })
    });
    assert.strictEqual(buildRes.status, 200);
    const buildData = await buildRes.json();
    assert.strictEqual(buildData.success, true);
    assert.ok(buildData.docx_filename && buildData.docx_filename.endsWith('.docx'));
    assert.ok(buildData.pdf_filename && buildData.pdf_filename.endsWith('.pdf'));

    // 2c. GET /api/resume/download/:docx_filename downloads the real DOCX file
    const dlRes = await fetch(`http://127.0.0.1:${port}/api/resume/download/${encodeURIComponent(buildData.docx_filename)}`);
    assert.strictEqual(dlRes.status, 200);
    const buf = Buffer.from(await dlRes.arrayBuffer());
    assert.ok(buf.length > 1000, 'Downloaded DOCX should be non-empty');
    console.log(`  ✅ Test 2b/2c: POST /api/jobs/build-artifacts + DOCX download succeeded (${buf.length} bytes)`);
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(tailoredDir, { recursive: true, force: true });
  }

  console.log('\n🎉 Phase 111 Verification Complete (All Passed)\n');
}

runTests().catch(err => {
  console.error('❌ Phase 111 test failed:', err);
  process.exit(1);
});

'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const express = require('express');
const http = require('http');

const { getDataDir } = require('../scripts/core/common-utils');
const { router: jobsRouter } = require('../src/routes/jobs');

async function runTests() {
  console.log('\n🧪 Phase 110 Verification: 2-Tab Modal, Green/Red Approve/Deny & Light/Dark Contrast');

  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const oppJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'opportunities.js'), 'utf8');
  const themeCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'theme.css'), 'utf8');

  // Test 1: Merged 2-tab structure & removal of confusing internal jargon
  assert.ok(indexHtml.includes('<span>Resume &amp; Match</span>'), 'Expected merged Resume & Match tab');
  assert.ok(indexHtml.includes('<span>Cover Letter</span>'), 'Expected Cover Letter tab');
  assert.ok(!indexHtml.includes('<span>Overview &amp; Resume</span>'), 'Overview & Resume tab should be merged');
  assert.ok(!indexHtml.includes('<span>Match &amp; ATS Telemetry</span>'), 'Match & ATS Telemetry tab should be merged');
  assert.ok(!indexHtml.includes('ATS SCORE TELEMETRY'), 'Internal ATS SCORE TELEMETRY label should be removed');
  assert.ok(!indexHtml.includes('Adversarial Hiring Manager Reviewer'), 'Internal Adversarial Reviewer label should be removed');
  assert.ok(!indexHtml.includes('Zero-Fabrication Guard Active'), 'Internal Zero-Fabrication Guard label should be removed');
  console.log('  ✅ Test 1: Modal merged into 2 clean, minimal tabs without internal jargon');

  // Test 2: Approve (Green) & Deny (Red) styling, card feedback & backend persistence call
  assert.ok(oppJs.includes('bg-emerald-600 text-white border-emerald-600'), 'Approve button must be explicit green');
  assert.ok(oppJs.includes('bg-rose-600 text-white border-rose-600'), 'Deny button must be explicit red');
  assert.ok(oppJs.includes('.reform-status-pill'), 'Card status pill should update on Approve/Deny');
  assert.ok(oppJs.includes('/reformulations'), 'toggleReformulationApproval should persist to /api/jobs/:id/reformulations');
  console.log('  ✅ Test 2: Approve (green) & Deny (red) controls, live card state & persistence wired');

  // Test 3: Light Mode contrast fixes — no dark bg-slate-800 gap pill & full theme.css coverage
  assert.ok(!oppJs.includes('bg-slate-800 text-slate-300 border-slate-700'), 'Dark bg-slate-800 gap pill must be removed');
  assert.ok(!oppJs.includes('bg-slate-800/70'), 'Dark bg-slate-800/70 gate card must be removed');
  assert.ok(themeCss.includes('[data-theme="light"] .bg-\\[\\#1C2026\\]'), 'theme.css must override #1C2026 in light mode');
  assert.ok(themeCss.includes('[data-theme="light"] .bg-emerald-600.text-white'), 'theme.css must preserve white text on green Approve');
  assert.ok(themeCss.includes('[data-theme="light"] .bg-rose-600.text-white'), 'theme.css must preserve white text on red Deny');
  console.log('  ✅ Test 3: Light Mode & Dark Mode contrast rules verified');

  // Test 4: POST /api/jobs/:id/reformulations persists approved_reformulations in resume.json
  const testId = `phase110_test_${Date.now()}`;
  const tailoredDir = path.join(getDataDir(), 'tailored', testId);
  fs.mkdirSync(tailoredDir, { recursive: true });
  const jsonPath = path.join(tailoredDir, 'resume.json');
  fs.writeFileSync(jsonPath, JSON.stringify({
    jobId: testId,
    title: 'Registered Nurse',
    company: 'Mercy Health',
    approved_reformulations: { '0:0': true }
  }, null, 2), 'utf8');

  const app = express();
  app.use(express.json());
  app.use('/api/jobs', jobsRouter);

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/jobs/${testId}/reformulations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approvedReformulations: { '0:0': false, '0:1': true } })
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.approved_reformulations['0:0'], false);
    assert.strictEqual(data.approved_reformulations['0:1'], true);

    const saved = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    assert.strictEqual(saved.approved_reformulations['0:0'], false);
    assert.strictEqual(saved.approved_reformulations['0:1'], true);
    console.log('  ✅ Test 4: POST /api/jobs/:id/reformulations persists choices to resume.json');
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(tailoredDir, { recursive: true, force: true });
  }

  console.log('\n🎉 Phase 110 Verification Complete (4/4 Passed)\n');
}

runTests().catch(err => {
  console.error('❌ Phase 110 test failed:', err);
  process.exit(1);
});

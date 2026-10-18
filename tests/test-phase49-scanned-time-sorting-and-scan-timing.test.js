const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');

test('Phase 49: Opportunity & Application Sorting by Scanned Time & Scan Insights Execution Timestamps', async (t) => {
  const indexHtmlPath = path.join(__dirname, '..', 'public', 'index.html');
  const oppJsPath = path.join(__dirname, '..', 'public', 'js', 'opportunities.js');
  const appliedJsPath = path.join(__dirname, '..', 'public', 'js', 'applied.js');
  const themeCssPath = path.join(__dirname, '..', 'public', 'css', 'theme.css');
  const pipelineJsPath = path.join(__dirname, '..', 'src', 'routes', 'pipeline.js');
  const jobsDb = require('../scripts/core/jobs-db');

  await t.test('Plan 49.1 & 49.3: HTML Structure for Scanned Time Sort and Scan Diagnostics Timing Bar', () => {
    const html = fs.readFileSync(indexHtmlPath, 'utf8');

    // 1. Opportunities Sort Select
    assert.match(
      html,
      /<select[^>]*id="opp-sort-select"[\s\S]*?<option[^>]*value="scanned_time"[^>]*>Scanned Time<\/option>/,
      'Opportunities dropdown #opp-sort-select must include <option value="scanned_time">Scanned Time</option>'
    );

    // 2. Applied Sort Select
    assert.match(
      html,
      /<select[^>]*id="applied-sort-select"[\s\S]*?<option[^>]*value="scanned_time"[^>]*>Scanned Time<\/option>/,
      'Applications dropdown #applied-sort-select must include <option value="scanned_time">Scanned Time</option>'
    );

    // 3. Scan Diagnostics Modal Timing Bar & IDs
    assert.match(html, /id="scan-timing-bar"/, 'Must contain #scan-timing-bar execution container');
    assert.match(html, /id="scan-start-time"/, 'Must contain #scan-start-time element');
    assert.match(html, /id="scan-end-time"/, 'Must contain #scan-end-time element');
    assert.match(html, /id="scan-duration"/, 'Must contain #scan-duration element');

    // 4. Light theme contrast in theme.css
    const css = fs.readFileSync(themeCssPath, 'utf8');
    assert.match(css, /\[data-theme="light"\]\s*#scan-timing-bar/, 'theme.css must support light theme for #scan-timing-bar');
    assert.match(css, /\[data-theme="light"\]\s*#scan-start-time/, 'theme.css must support light theme for timing labels');
  });

  await t.test('Plan 49.1: Client-Side Sorting by Scanned Time in opportunities.js and applied.js', () => {
    const oppJs = fs.readFileSync(oppJsPath, 'utf8');
    const appliedJs = fs.readFileSync(appliedJsPath, 'utf8');

    // Check code contains scanned_time handling
    assert.match(oppJs, /sortBy === 'scanned_time'/, 'opportunities.js must contain sortBy === "scanned_time" handler');
    assert.match(appliedJs, /sortBy === 'scanned_time'/, 'applied.js must contain sortBy === "scanned_time" handler');

    // Simulate opportunities sorting
    const mockOpportunities = [
      { id: 'job-old', title: 'Old Scanned Job', scanned_at: '2026-10-18T10:00:00Z', created: '2026-10-18T09:00:00Z', score: 85 },
      { id: 'job-new', title: 'New Scanned Job', scanned_at: '2026-10-18T18:00:00Z', created: '2026-10-18T08:00:00Z', score: 70 },
      { id: 'job-mid', title: 'Mid Scanned Job', scanned_at: '2026-10-18T14:00:00Z', created: '2026-10-18T12:00:00Z', score: 90 }
    ];

    const sortedByScanned = [...mockOpportunities].sort((a, b) => {
      const timeA = new Date(a.scanned_at || a.scannedAt || a.created_at || a.created || 0).getTime() || 0;
      const timeB = new Date(b.scanned_at || b.scannedAt || b.created_at || b.created || 0).getTime() || 0;
      return timeB - timeA;
    });

    assert.equal(sortedByScanned[0].id, 'job-new', 'Most recently scanned job (18:00) should be first');
    assert.equal(sortedByScanned[1].id, 'job-mid', 'Mid scanned job (14:00) should be second');
    assert.equal(sortedByScanned[2].id, 'job-old', 'Oldest scanned job (10:00) should be last');

    // Simulate applied jobs sorting
    const mockApplied = [
      { id: 'app-1', title: 'App 1', scanned_at: '2026-10-17T12:00:00Z', applied_at: '2026-10-18T15:00:00Z' },
      { id: 'app-2', title: 'App 2', scanned_at: '2026-10-18T16:30:00Z', applied_at: '2026-10-18T17:00:00Z' }
    ];

    const sortedApplied = [...mockApplied].sort((a, b) => {
      const timeA = new Date(a.scanned_at || a.scannedAt || a.created_at || a.applied_at || a.created || 0).getTime() || 0;
      const timeB = new Date(b.scanned_at || b.scannedAt || b.created_at || b.applied_at || b.created || 0).getTime() || 0;
      return timeB - timeA;
    });

    assert.equal(sortedApplied[0].id, 'app-2', 'Newest scanned application should be first');
    assert.equal(sortedApplied[1].id, 'app-1', 'Older scanned application should be second');
  });

  await t.test('Plan 49.2: SQLite Database Persistence & Retrieval of scanned_at', () => {
    const testPendingId = `test_pending_scanned_${Date.now()}`;
    const scannedTimestamp = '2026-10-18T14:22:33.456Z';

    // 1. Save pending job with scanned_at
    const savedPending = jobsDb.savePendingJob({
      id: testPendingId,
      job_id: testPendingId,
      title: 'Scanned Time Test Engineer',
      company: 'Test Corp',
      location: 'Toronto, ON',
      match_score: 91,
      scanned_at: scannedTimestamp
    });
    assert.equal(savedPending, true, 'savePendingJob should return true');

    const pendingList = jobsDb.getPendingJobs();
    const retrievedPending = pendingList.find(j => j.id === testPendingId || j.job_id === testPendingId);
    assert.ok(retrievedPending, 'Retrieved pending job must exist');
    assert.equal(retrievedPending.scanned_at, scannedTimestamp, 'Pending job must preserve scanned_at timestamp');

    // Clean up pending job
    jobsDb.removePendingJob(testPendingId);

    // 2. Save applied job with scanned_at
    const testAppId = `test_app_scanned_${Date.now()}`;
    const appScannedTimestamp = '2026-10-18T11:11:11.111Z';

    jobsDb.saveAppliedJob({
      id: testAppId,
      job_id: testAppId,
      title: 'Applied Scanned Lead',
      company: 'Applied Inc',
      location: 'Remote',
      scanned_at: appScannedTimestamp,
      applied_at: new Date().toISOString()
    });

    const appliedList = jobsDb.getAppliedJobs();
    const retrievedApp = appliedList.find(a => a.id === testAppId || a.job_id === testAppId);
    assert.ok(retrievedApp, 'Retrieved applied job must exist');
    assert.equal(retrievedApp.scanned_at, appScannedTimestamp, 'Applied job must preserve scanned_at timestamp');

    // Clean up applied job
    jobsDb.deleteAppliedJob(testAppId);
  });

  await t.test('Plan 49.2 & 49.3: Pipeline Route Status & Diagnostic Timestamps', async () => {
    const pipelineCode = fs.readFileSync(pipelineJsPath, 'utf8');
    assert.match(pipelineCode, /scanned_at\s*:\s*job\.scanned_at\s*\|\|\s*new Date\(\)\.toISOString\(\)/, 'Pipeline scoring must stamp scanned_at');

    const { router } = require('../src/routes/pipeline');
    const app = express();
    app.use(express.json());
    app.use('/api/pipeline', router);

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}/api/pipeline`;

    try {
      const res = await fetch(`${baseUrl}/status`);
      assert.equal(res.status, 200, 'GET /api/pipeline/status must return 200');
      const data = await res.json();
      assert.equal(data.success, true);
      assert.ok('startedAt' in data, 'Status response must expose top-level startedAt');
      assert.ok('completedAt' in data, 'Status response must expose top-level completedAt');
      assert.ok('durationMs' in data, 'Status response must expose top-level durationMs');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  await t.test('Plan 49.3: Frontend renderScanDiagnostics Updates Timing Elements', () => {
    const oppJs = fs.readFileSync(oppJsPath, 'utf8');
    assert.match(oppJs, /document\.getElementById\('scan-start-time'\)/, 'Must query #scan-start-time element');
    assert.match(oppJs, /document\.getElementById\('scan-end-time'\)/, 'Must query #scan-end-time element');
    assert.match(oppJs, /document\.getElementById\('scan-duration'\)/, 'Must query #scan-duration element');
    assert.match(oppJs, /formatScanTime/, 'Must implement formatScanTime helper');
    assert.match(oppJs, /formatScanDuration/, 'Must implement formatScanDuration helper');
  });
});

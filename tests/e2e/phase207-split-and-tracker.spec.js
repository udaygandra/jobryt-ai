/**
 * Phase 207 Playwright E2E Suite:
 * - A/B Design Bake-off capture (Quiet vs Soft across Light/Dark & 1280->3840px)
 * - Fluid resize sweep (280px Galaxy Fold -> 3840px 4K) with zero overflow & preserved selection
 * - Find Jobs split workspace behaviour: selection, J/K/X keyboard triage, hash restore, XSS/long-title safety
 * - Applications Tracker behaviour: Today Strip, Pipeline Bar, Board/Table toggle, Drawer + Timeline, Soft-delete + Undo
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const TEST_PORT = 3507;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const SCREEN_DIR = process.env.PW_SCREEN_DIR || '';

let serverProc = null;
let tmpDataDir = null;

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${url}/api/health`);
      if (r.ok) return;
    } catch (_) {}
    await new Promise(res => setTimeout(res, 250));
  }
  throw new Error(`Phase 207 test server did not start within ${timeoutMs}ms`);
}

async function seedSandboxData(dataDir) {
  process.env.DATA_DIR = dataDir;
  delete require.cache[require.resolve('../../scripts/core/common-utils')];
  delete require.cache[require.resolve('../../scripts/core/jobs-db')];
  const jobsDb = require('../../scripts/core/jobs-db');

  const multiDomainJobs = [
    {
      id: 'p207_job_1',
      title: 'Full Stack Engineer (Platform & Cloud Infrastructure)',
      company: 'Vantage Systems',
      location: 'Toronto, Canada (Remote)',
      source: 'linkedin_jobs',
      match_score: 96,
      score: 96,
      job_url: 'https://example.com/jobs/p207-1',
      description: 'Build distributed web services with Node.js, TypeScript, React, and PostgreSQL across global multi-region clusters. Lead architecture reviews and mentor engineers.',
      why_this_fits: 'Strong alignment with TypeScript, Node.js, React, and distributed cloud systems.',
      breakdown: { skills_fit_score: 95, seniority_fit_score: 95, function_fit_score: 100, location_fit_score: 100 },
      key_matched_skills: ['TypeScript', 'Node.js', 'React', 'PostgreSQL', 'AWS'],
      missing_skills: ['Kubernetes']
    },
    {
      id: 'p207_job_2',
      title: 'Senior Quantitative Risk Analyst',
      company: 'Allianz Global Capital',
      location: 'Munich, Germany',
      source: 'ats_watchlist',
      match_score: 91,
      score: 91,
      job_url: 'https://example.com/jobs/p207-2',
      description: 'Model portfolio risk, stress testing, and regulatory capital compliance across European markets using Python, SQL, and Monte Carlo simulations.',
      why_this_fits: 'Direct quantitative analytics and Python modeling alignment.',
      breakdown: { skills_fit_score: 91, seniority_fit_score: 92, function_fit_score: 90, location_fit_score: 94 },
      key_matched_skills: ['Python', 'SQL', 'Risk Modeling'],
      missing_skills: ['Basel IV']
    },
    {
      id: 'p207_job_3',
      title: 'Registered ICU Clinical Nurse',
      company: 'St. Thomas Medical Centre',
      location: 'London, United Kingdom',
      source: 'direct',
      match_score: 88,
      score: 88,
      job_url: 'https://example.com/jobs/p207-3',
      description: 'Deliver critical care nursing in a modern intensive care unit using EHR workflows, patient triage, and interdisciplinary clinical rounds.',
      why_this_fits: 'Matched clinical critical care and EHR patient triage.',
      breakdown: { skills_fit_score: 86, seniority_fit_score: 90, function_fit_score: 88, location_fit_score: 90 },
      key_matched_skills: ['ICU', 'EHR', 'Patient Triage'],
      missing_skills: ['CRRT']
    },
    {
      id: 'p207_job_4',
      title: 'Chartered Accountant — SEC & IFRS Reporting <img src=x onerror="window.__xssFired=true"> Very Long Role Title For Overflow Testing In Narrow Containers',
      company: 'Tata Financial Services & Global Advisory Holdings International Limited',
      location: 'Mumbai, India / Hybrid',
      source: 'direct',
      match_score: 79,
      score: 79,
      job_url: 'https://example.com/jobs/p207-4',
      description: 'Lead quarterly IFRS and GAAP financial consolidations, internal audit controls, and statutory compliance across Asia-Pacific subsidiaries.',
      why_this_fits: 'Strong financial reporting and audit control background.',
      breakdown: { skills_fit_score: 78, seniority_fit_score: 82, function_fit_score: 80, location_fit_score: 76 },
      key_matched_skills: ['IFRS', 'GAAP', 'Audit'],
      missing_skills: ['SAP S/4HANA']
    },
    {
      id: 'p207_job_5',
      title: 'Supply Chain Operations Director',
      company: 'Emirates Logistics Group',
      location: 'Dubai, UAE',
      source: 'direct',
      match_score: 68,
      score: 68,
      job_url: 'https://example.com/jobs/p207-5',
      description: 'Oversee regional warehouse automation, Lean Six Sigma continuous improvement, and international freight procurement.',
      why_this_fits: 'Operations optimization and procurement leadership.',
      breakdown: { skills_fit_score: 68, seniority_fit_score: 70, function_fit_score: 65, location_fit_score: 72 },
      key_matched_skills: ['Lean Six Sigma', 'Procurement'],
      missing_skills: ['Oracle WMS']
    }
  ];

  for (const j of multiDomainJobs) {
    jobsDb.savePendingJob(j);
  }

  jobsDb.createManualAppliedJob({
    title: 'Lead Cloud Systems Architect',
    company: 'Siemens Healthineers AG',
    location: 'Erlangen, Germany',
    status: 'Interviewing',
    match_score: 93,
    interview_date: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    notes: 'Technical panel scheduled'
  });
  jobsDb.createManualAppliedJob({
    title: 'Senior Financial Data Analyst',
    company: 'Comtech Group',
    location: 'Toronto, Canada',
    status: 'Applied',
    match_score: 86,
    notes: 'Referred by alumni'
  });
  jobsDb.createManualAppliedJob({
    title: 'Clinical Nursing Supervisor',
    company: 'Royal Melbourne Hospital',
    location: 'Melbourne, Australia',
    status: 'Saved',
    match_score: 82,
    notes: 'Tailoring cover letter'
  });
}

test.beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p207-e2e-'));
  await seedSandboxData(tmpDataDir);
  serverProc = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env, PORT: String(TEST_PORT), DATA_DIR: tmpDataDir, NODE_ENV: 'test' },
    stdio: 'ignore'
  });
  await waitForServer(BASE_URL);
});

test.afterAll(async () => {
  if (serverProc) {
    try { serverProc.kill('SIGTERM'); } catch (_) {}
  }
  if (tmpDataDir) {
    try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('Phase 207: Fluid 280px->3840px sweep, split selection, J/K/X triage, hash restore & XSS guard', async ({ page, browserName }) => {
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
    localStorage.setItem('jobryt_theme', 'light');
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/#find-jobs`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-job-row="1"]', { timeout: 10000 });

  // 1. Verify match ring aria-label equals exact score
  const firstRingLabel = await page.locator('#job-card-p207_job_1 .jr-ring').first().getAttribute('aria-label');
  expect(firstRingLabel).toContain('96');

  // 2. Click row 3 -> detail pane updates to job 3 title + URL hash updates
  const t0 = Date.now();
  await page.locator('#job-card-p207_job_3').click();
  await expect(page.locator('#jr-detail-title')).toHaveText('Registered ICU Clinical Nurse');
  const swapMs = Date.now() - t0;
  expect(swapMs).toBeLessThan(1000);
  expect(page.url()).toContain('#find-jobs/job/p207_job_3');

  // 3. Reloading #find-jobs/job/p207_job_3 restores exact same job
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#jr-detail-title', { timeout: 10000 });
  await expect(page.locator('#jr-detail-title')).toHaveText('Registered ICU Clinical Nurse');

  // 4. Keyboard J/K triage + XSS check on job 4
  await page.keyboard.press('j');
  await expect(page.locator('#jr-detail-title')).toContainText('Chartered Accountant');
  const xssFired = await page.evaluate(() => Boolean(window.__xssFired));
  expect(xssFired).toBe(false);

  await page.keyboard.press('k');
  await expect(page.locator('#jr-detail-title')).toHaveText('Registered ICU Clinical Nurse');

  // 5. Fluid resize sweep from 280px (Galaxy Fold) to 3840px (4K): zero overflow + selection preserved
  const sweepWidths = [280, 320, 375, 768, 1024, 1279, 1280, 1440, 1920, 2560, 3840];
  for (const w of sweepWidths) {
    await page.setViewportSize({ width: w, height: w >= 1920 ? 1080 : 800 });
    await page.waitForTimeout(60);
    const metrics = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      selectedId: window._selectedPendingJobId,
      detailDisplay: getComputedStyle(document.getElementById('pending-job-detail-pane')).position
    }));
    expect(metrics.overflow, `Horizontal overflow at ${w}px (${browserName})`).toBeLessThanOrEqual(4);
    expect(metrics.selectedId).toBe('p207_job_3');
    if (w >= 1280) {
      expect(metrics.detailDisplay).toBe('sticky');
    } else {
      expect(metrics.detailDisplay).toBe('fixed');
    }
  }

  // 6. Mobile tap opens full-screen sheet and Back closes it
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator('#job-card-p207_job_2').click();
  await expect(page.locator('#pending-job-detail-pane')).toHaveAttribute('data-sheet-open', 'true');
  await expect(page.locator('#jr-detail-title')).toHaveText('Senior Quantitative Risk Analyst');
  await page.locator('[data-opp-action="close-detail-sheet"]').click();
  await expect(page.locator('#pending-job-detail-pane')).toHaveAttribute('data-sheet-open', 'false');

  // 7. Capture A/B bake-off screenshots in Chromium if PW_SCREEN_DIR is set
  if (SCREEN_DIR && browserName === 'chromium') {
    const abDir = path.join(SCREEN_DIR, 'phase207-ab');
    fs.mkdirSync(abDir, { recursive: true });
    for (const variant of ['a', 'b']) {
      for (const theme of ['light', 'dark']) {
        await page.evaluate(({ v, t }) => {
          document.documentElement.setAttribute('data-theme', t);
          const ws = document.getElementById('pending-split-workspace');
          if (ws) ws.setAttribute('data-split-variant', v);
        }, { v: variant, t: theme });
        for (const [w, h] of [[1280, 800], [1920, 1080], [2560, 1440]]) {
          await page.setViewportSize({ width: w, height: h });
          await page.waitForTimeout(100);
          await page.screenshot({ path: path.join(abDir, `split-${variant}-${theme}-${w}.png`) });
        }
      }
    }
  }

  // 8. Dismiss via X key removes job and auto-advances to next job
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('#job-card-p207_job_5').click();
  await expect(page.locator('#jr-detail-title')).toHaveText('Supply Chain Operations Director');
  await page.keyboard.press('x');
  await expect(page.locator('#job-card-p207_job_5')).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator('#jr-detail-title')).not.toHaveText('Supply Chain Operations Director');

  expect(pageErrors).toEqual([]);
});

test('Phase 207: Applications Tracker Today Strip, Pipeline Bar, Board/Table, Drawer & Soft-Delete Undo', async ({ page, browserName }) => {
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
    localStorage.setItem('jobryt_theme', 'light');
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/#applications`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.jr-kanban-board', { timeout: 10000 });

  // 1. Today Action Strip & Pipeline Bar visible
  await expect(page.locator('#applied-today-strip')).toBeVisible();
  await expect(page.locator('#applied-pipeline-bar .jr-pipeline-seg')).toHaveCount(6);

  // Capture Board screenshot in Chromium
  if (SCREEN_DIR && browserName === 'chromium') {
    const abDir = path.join(SCREEN_DIR, 'phase207-ab');
    fs.mkdirSync(abDir, { recursive: true });
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(abDir, 'tracker-board-light-1920.png') });
  }

  // 2. Toggle to Table view and back
  await page.locator('[data-applied-view="table"]').click();
  await expect(page.locator('#applied-jobs-list table')).toBeVisible();
  await page.locator('[data-applied-view="board"]').click();
  await expect(page.locator('.jr-kanban-board')).toBeVisible();

  // 3. Open Application Drawer, verify tabs, change stage, and verify Activity Timeline updates
  await page.locator('#applied-jobs-list .jr-kanban-card button:has-text("Open")').first().click();
  await expect(page.locator('#jr-application-drawer')).toHaveAttribute('data-open', 'true');

  // Switch stage to Offer -> event recorded in Activity Timeline
  await page.locator('#jr-drawer-stage').selectOption('Offer');
  await page.waitForTimeout(400);
  await expect(page.locator('#jr-drawer-timeline')).toContainText('Offer');

  // Switch tabs: Documents, Notes & Dates
  await page.locator('#jr-application-drawer [role="tab"]:has-text("Documents")').click();
  await expect(page.locator('#jr-application-drawer')).toContainText('Exact saved documents');
  await page.locator('#jr-application-drawer [role="tab"]:has-text("Notes & Dates")').click();
  await page.locator('#jr-drawer-notes').fill('Updated via Phase 207 E2E');
  await page.locator('#jr-application-drawer button:has-text("Save Notes & Dates")').click();
  await page.waitForTimeout(300);

  // 4. Soft-delete + 5s Undo restores application
  const countBefore = await page.locator('[data-applied-id]').count();
  await page.locator('#jr-application-drawer button:has-text("Archive")').click();
  await expect(page.locator('#jr-undo-toast')).toBeVisible({ timeout: 5000 });
  await expect(page.locator('[data-applied-id]')).toHaveCount(countBefore - 1, { timeout: 5000 });
  await page.locator('#jr-undo-restore-btn').click();
  await expect(page.locator('[data-applied-id]')).toHaveCount(countBefore, { timeout: 5000 });

  expect(pageErrors).toEqual([]);
});

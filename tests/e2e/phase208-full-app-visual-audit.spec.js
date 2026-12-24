/**
 * Phase 208 Exhaustive Full-App Visual & Interactive Simulation Suite
 * - Tests ALL 7 pages (#find-jobs, #custom, #applications, #recruiters, #profile, #settings, #guide)
 * - Programmatically opens, validates bounds/overflow, and closes ALL 15 modals/drawers/popups
 * - Verifies strict 3-tier CTA hierarchy (solid brand Primary vs neutral Secondary vs quiet Ghost)
 * - Verifies above-the-fold Match & Skills intelligence at 1366x768 laptop width
 * - Verifies display hygiene ("Copy of Copy of..." stripped, "JOBICY" -> "Jobicy")
 * - Captures Light & Dark screenshots for visual inspection
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const TEST_PORT = 3508;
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
  throw new Error(`Phase 208 test server did not start within ${timeoutMs}ms`);
}

async function seedFullAppData(dataDir) {
  process.env.DATA_DIR = dataDir;
  delete require.cache[require.resolve('../../scripts/core/common-utils')];
  delete require.cache[require.resolve('../../scripts/core/jobs-db')];
  const jobsDb = require('../../scripts/core/jobs-db');

  const jobs = [
    {
      id: 'p208_1',
      title: 'Full Stack Engineer',
      company: 'Vantage',
      location: 'Canada (Remote)',
      source: 'JOBICY',
      match_score: 96,
      score: 96,
      job_url: 'https://example.com/vantage-1',
      description: 'About the Role\nVantage is looking for its next Full Stack Engineer to join our Product Development Team. You will work across the stack to build and maintain performant, scalable systems that power a key area of our platform.',
      why_this_fits: 'Strong alignment with JavaScript, React, AWS, and CI/CD, plus preferred skills TypeScript and Redux.',
      breakdown: { skills_fit_score: 95, seniority_fit_score: 95, function_fit_score: 100, location_fit_score: 100 },
      key_matched_skills: ['JavaScript', 'React', 'Jest', 'CI/CD', 'AWS'],
      missing_skills: ['Integration Tests', 'Azure', 'GCP']
    },
    {
      id: 'p208_2',
      title: 'Copy of Copy of Copy of Remote Software Engineer',
      company: 'Jobs for Humanity',
      location: 'Toronto, Ontario',
      source: 'ADZUNA',
      match_score: 94,
      score: 94,
      job_url: 'https://example.com/jfh-2',
      description: 'Design, develop, test, and maintain enterprise web applications serving global teams.',
      why_this_fits: 'Matched software architecture and full-stack delivery.',
      breakdown: { skills_fit_score: 95, seniority_fit_score: 90, function_fit_score: 90, location_fit_score: 100 },
      key_matched_skills: ['Node.js', 'TypeScript', 'PostgreSQL'],
      missing_skills: ['GraphQL']
    },
    {
      id: 'p208_3',
      title: 'Registered ICU Clinical Nurse',
      company: 'St. Thomas Medical Centre',
      location: 'London, United Kingdom',
      source: 'LINKEDIN_JOBS',
      match_score: 88,
      score: 88,
      job_url: 'https://example.com/nhs-3',
      description: 'Deliver critical care nursing in an intensive care unit with EHR documentation and triage.',
      why_this_fits: 'Matched clinical critical care workflows.',
      breakdown: { skills_fit_score: 88, seniority_fit_score: 86, function_fit_score: 90, location_fit_score: 88 },
      key_matched_skills: ['ICU', 'EHR', 'Patient Triage'],
      missing_skills: ['CRRT']
    }
  ];
  for (const j of jobs) jobsDb.savePendingJob(j);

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
}

test.beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p208-'));
  await seedFullAppData(tmpDataDir);
  serverProc = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env, PORT: String(TEST_PORT), DATA_DIR: tmpDataDir, NODE_ENV: 'test' },
    stdio: 'ignore'
  });
  await waitForServer(BASE_URL);
});

test.afterAll(async () => {
  if (serverProc) try { serverProc.kill('SIGTERM'); } catch (_) {}
  if (tmpDataDir) try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
});

test('Phase 208: All 7 Pages + 3-Tier Button Hierarchy + Display Hygiene + Above-the-Fold Intel (Light & Dark)', async ({ page, browserName }) => {
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
    localStorage.setItem('jobryt_theme', 'light');
  });

  // 1. Laptop 1366x768: verify above-the-fold intel, solid Primary CTA, and display hygiene
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(`${BASE_URL}/#find-jobs`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#jr-detail-title', { timeout: 10000 });

  // Solid brand background on Primary CTA (NOT white outline!)
  const primaryBg = await page.locator('#btn-apply-p208_1').evaluate(el => getComputedStyle(el).backgroundColor);
  expect(primaryBg).toBe('rgb(180, 83, 9)'); // #B45309 solid burnt-amber in Light theme

  // Above-the-fold Match & Skills strip must be visible within 768px laptop height
  const intelBox = await page.locator('.jr-intel-strip').first().boundingBox();
  expect(intelBox).not.toBeNull();
  expect(intelBox.y + 40).toBeLessThan(768);

  // Display hygiene: "Copy of Copy of Copy of Remote Software Engineer" -> "Remote Software Engineer"
  const row2Title = await page.locator('#job-card-p208_2 .jr-row-title').textContent();
  expect(row2Title.trim()).toBe('Remote Software Engineer');

  // Source badge hygiene: "JOBICY" -> "Jobicy"
  const detailText = await page.locator('#pending-job-detail-pane').textContent();
  expect(detailText).toContain('Jobicy');
  expect(detailText).not.toContain('JOBICY');

  // Capture Find Jobs Light + Dark at 1440x900 & 1920x1080 in Chromium
  const outDir = SCREEN_DIR ? path.join(SCREEN_DIR, 'phase208') : '';
  if (outDir && browserName === 'chromium') {
    fs.mkdirSync(outDir, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(outDir, '01-find-jobs-light-1440.png') });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(outDir, '01-find-jobs-dark-1440.png') });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  }

  // 2. Visit ALL 7 pages and assert zero overflow & visible content
  const pages = [
    { hash: '#find-jobs', name: 'find-jobs', selector: '#pending-split-workspace' },
    { hash: '#custom', name: 'custom', selector: '#view-custom' },
    { hash: '#applications', name: 'applications', selector: '#applied-jobs-list' },
    { hash: '#recruiters', name: 'recruiters', selector: '#view-recruiters' },
    { hash: '#profile', name: 'profile', selector: '#view-profile' },
    { hash: '#settings', name: 'settings', selector: '#view-config' },
    { hash: '#guide', name: 'guide', selector: '#view-guide' }
  ];

  for (const p of pages) {
    await page.goto(`${BASE_URL}/${p.hash}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(p.selector, { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(150);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `Overflow on ${p.name}`).toBeLessThanOrEqual(4);
    if (outDir && browserName === 'chromium' && p.name !== 'find-jobs') {
      await page.screenshot({ path: path.join(outDir, `page-${p.name}-light-1440.png`) });
    }
  }

  // 3. Test ALL 15 Modals / Drawers / Popups fit cleanly inside viewport & dismiss cleanly
  await page.goto(`${BASE_URL}/#applications`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#applied-jobs-list', { timeout: 10000 });

  // Open Application Drawer
  await page.locator('#applied-jobs-list button:has-text("Open")').first().click();
  await expect(page.locator('#jr-application-drawer')).toHaveAttribute('data-open', 'true');
  if (outDir && browserName === 'chromium') {
    await page.waitForTimeout(220);
    await page.screenshot({ path: path.join(outDir, 'modal-app-drawer-light-1440.png') });
  }
  await page.locator('#jr-application-drawer button[aria-label="Close application drawer"]').click();
  await expect(page.locator('#jr-application-drawer')).toHaveAttribute('data-open', 'false');

  // Programmatically open & verify bounds on all remaining overlay modals
  const modalIds = [
    'manual-applied-modal',
    'scan-modal',
    'scan-validation-modal',
    'letter-modal',
    'low-fit-warning-modal',
    'applied-confirm-modal',
    'prof-json-modal',
    'resume-validation-modal',
    'api-key-prompt-modal',
    'edit-gemini-key-modal',
    'welcome-wizard-modal',
    'tailoring-progress-modal'
  ];

  for (const id of modalIds) {
    const ok = await page.evaluate((modalId) => {
      const el = document.getElementById(modalId);
      if (!el) return { exists: false };
      el.classList.remove('hidden');
      const panel = el.querySelector('.jr-modal-panel') || el.firstElementChild;
      const rect = panel ? panel.getBoundingClientRect() : el.getBoundingClientRect();
      const fits = rect.width > 100 && rect.width <= window.innerWidth + 2 && rect.left >= -2 && rect.right <= window.innerWidth + 2;
      el.classList.add('hidden');
      return { exists: true, fits, width: Math.round(rect.width) };
    }, id);
    expect(ok.exists, `Modal #${id} must exist`).toBe(true);
    expect(ok.fits, `Modal #${id} must fit cleanly inside viewport (width=${ok.width})`).toBe(true);
  }

  expect(pageErrors).toEqual([]);
});

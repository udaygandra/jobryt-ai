/**
 * Phase 209 Playwright E2E Suite:
 * 1. Source board micro-badges (LinkedIn, Adzuna, Jobicy, Workday) on every job row in Find Jobs & Applications
 * 2. 600-Application Skewed Stress Test (520 Applied, 2 Interviewing, 1 Offer, 3 Saved, 74 Closed):
 *    - Fixed-geometry stage tabs never crush Interviewing/Offer
 *    - Priority-Pinned List default pins 1 Offer + 2 Interviews above 520 Applied rows
 *    - Bounded DOM count (<= 55 rows on Page 1)
 *    - Skew-Safe Board caps each column at 25 cards + "Show 25 more" + hides bottom pagination
 * 3. Mobile (375x812) Vaul Bottom Sheet + Thumb Dock + Z-Index Contract + Auto-Handoff on Apply & Tailor
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const TEST_PORT = 3509;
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
  throw new Error(`Phase 209 test server did not start within ${timeoutMs}ms`);
}

function seed600SkewedApplicationsAndJobs(dataDir) {
  process.env.DATA_DIR = dataDir;
  delete require.cache[require.resolve('../../scripts/core/common-utils')];
  delete require.cache[require.resolve('../../scripts/core/jobs-db')];
  const jobsDb = require('../../scripts/core/jobs-db');
  const db = jobsDb.getDb();

  // Seed Find Jobs across diverse boards & ATS URLs
  const pending = [
    { id: 'p209_j1', title: 'Full Stack Engineer', company: 'Vantage', location: 'Canada (Remote)', source: 'JOBICY', match_score: 96, score: 96, job_url: 'https://jobicy.com/jobs/1', description: 'Build distributed SaaS web services with Node.js and React.' },
    { id: 'p209_j2', title: 'Data Scientist – Fraud Analytics', company: 'Medavie Inc.', location: 'Moncton, Canada', source: 'ATS_WATCHLIST', match_score: 94, score: 94, job_url: 'https://medaviehs.wd10.myworkdayjobs.com/en-US/job/1', description: 'Build ML fraud scoring models in Python and SQL.' },
    { id: 'p209_j3', title: 'Senior Financial Controller', company: 'Allianz SE', location: 'Munich, Germany', source: 'LINKEDIN_JOBS', match_score: 91, score: 91, job_url: 'https://www.linkedin.com/jobs/view/123', description: 'IFRS reporting and statutory financial controls.' },
    { id: 'p209_j4', title: 'Registered ICU Clinical Nurse', company: 'NHS Trust', location: 'London, UK', source: 'ADZUNA', match_score: 88, score: 88, job_url: 'https://www.adzuna.co.uk/jobs/456', description: 'Critical care nursing and EHR workflows.' }
  ];
  for (const j of pending) jobsDb.savePendingJob(j);

  // Fast bulk transaction: seed 600 skewed applications (520 Applied, 2 Interviewing, 1 Offer, 3 Saved, 74 Closed)
  const now = Date.now();
  const sources = ['LINKEDIN_JOBS', 'ADZUNA', 'JOBICY', 'workday', 'greenhouse'];
  const cities = ['Toronto, Canada', 'London, UK', 'Berlin, Germany', 'Sydney, Australia', 'Dubai, UAE', 'Bengaluru, India'];

  db.exec('BEGIN IMMEDIATE');
  try {
    const stmt = db.prepare(`
      INSERT INTO applied_jobs (
        id, job_id, title, company, company_key, location, job_url, source, match_score, ats_keyword_fit,
        applied_at, updated_at, stage_updated_at, status, notes, payload_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertApp = (idx, status, title, company, score, source) => {
      const id = `skew_${idx}`;
      const ts = new Date(now - idx * 3600000).toISOString();
      const loc = cities[idx % cities.length];
      stmt.run(id, id, title, company, company.toLowerCase(), loc, 'https://example.com/job/' + idx, source, score, 90, ts, ts, ts, status, '', '{}');
    };

    // 1 Offer + 2 Interviewing (older timestamps so without Priority Pinning they would drown at page 11!)
    insertApp(599, 'Offer', 'Principal Platform Architect', 'Stripe Global', 95, 'greenhouse');
    insertApp(598, 'Interviewing', 'Lead Cloud Systems Architect', 'Siemens Healthineers', 93, 'workday');
    insertApp(597, 'Interviewing', 'Clinical Nursing Supervisor', 'Royal Melbourne Hospital', 90, 'LINKEDIN_JOBS');

    // 3 Saved
    for (let i = 594; i <= 596; i++) {
      insertApp(i, 'Saved', `Operations Strategist #${i}`, `Global Corp ${i}`, 84, sources[i % sources.length]);
    }
    // 74 Closed (Ghosted / Rejected)
    for (let i = 520; i < 594; i++) {
      insertApp(i, i % 2 === 0 ? 'Ghosted' : 'Rejected', `Analyst Role #${i}`, `Enterprise ${i}`, 74, sources[i % sources.length]);
    }
    // 520 Applied (newest timestamps — would completely bury the 2 interviews if not pinned!)
    for (let i = 0; i < 520; i++) {
      insertApp(i, 'Applied', `Software & Data Specialist #${i + 1}`, `Company ${i + 1}`, 78 + (i % 18), sources[i % sources.length]);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

test.beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p209-'));
  seed600SkewedApplicationsAndJobs(tmpDataDir);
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

test('Phase 209: Source Badges + 600-App Skewed Tracker (Priority Pinning & Windowed Board) + Mobile Tailor Handoff', async ({ page, browserName }) => {
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
    localStorage.setItem('jobryt_theme', 'dark');
  });

  // 1. Find Jobs: Verify quiet source micro-badges on every list row
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/#find-jobs`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-job-row="1"]', { timeout: 10000 });

  const badges = await page.locator('#pending-jobs-list [data-source-badge="1"]').allTextContents();
  expect(badges).toEqual(expect.arrayContaining(['Jobicy', 'Workday', 'LinkedIn', 'Adzuna']));

  const outDir = SCREEN_DIR ? path.join(SCREEN_DIR, 'phase209') : '';
  if (outDir && browserName === 'chromium') {
    fs.mkdirSync(outDir, { recursive: true });
    await page.screenshot({ path: path.join(outDir, '01-find-jobs-badges-dark-1440.png') });
  }

  // 2. Mobile 375x812: Tap job -> Vaul bottom sheet + thumb dock -> Tap Apply & Tailor auto-closes sheet!
  await page.setViewportSize({ width: 375, height: 812 });
  await page.locator('#job-card-p209_j2').click();
  await expect(page.locator('#pending-job-detail-pane')).toHaveAttribute('data-sheet-open', 'true');
  await expect(page.locator('#jr-mobile-detail-backdrop')).toHaveAttribute('data-open', 'true');
  await expect(page.locator('.jr-mobile-thumb-dock')).toBeVisible();

  if (outDir && browserName === 'chromium') {
    await page.waitForTimeout(240);
    await page.screenshot({ path: path.join(outDir, '02-mobile-bottom-sheet-375.png') });
  }

  // Verify strict z-index contract: modals (80/90) > mobile sheet (55)
  const zOrder = await page.evaluate(() => ({
    sheet: Number(getComputedStyle(document.getElementById('pending-job-detail-pane')).zIndex) || 0,
    confirmModal: Number(getComputedStyle(document.getElementById('applied-confirm-modal')).zIndex) || 0,
    progressModal: Number(getComputedStyle(document.getElementById('tailoring-progress-modal')).zIndex) || 0
  }));
  expect(zOrder.confirmModal).toBeGreaterThan(zOrder.sheet);
  expect(zOrder.progressModal).toBeGreaterThan(zOrder.confirmModal);

  // Tapping Apply & Tailor PDF from mobile thumb dock auto-dismisses the bottom sheet (no "Back to matches" needed)
  await page.locator('.jr-mobile-thumb-dock button[data-opp-action="apply-job"]').click();
  await expect(page.locator('#pending-job-detail-pane')).toHaveAttribute('data-sheet-open', 'false', { timeout: 5000 });

  // 3. 600-Application Skewed Stress Test on #applications
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/#applications`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-applied-row="1"]', { timeout: 10000 });

  // Stage tab bar has fixed geometry — Interviewing tab is NOT crushed by 520 Applied
  const interviewTabBox = await page.locator('#applied-pipeline-bar button:has-text("Interviewing")').boundingBox();
  expect(interviewTabBox.width).toBeGreaterThanOrEqual(95);
  await expect(page.locator('#applied-pipeline-bar')).toContainText('600');
  await expect(page.locator('#applied-pipeline-bar')).toContainText('520');

  // Priority Pinning: 1 Offer + 2 Interviews appear AT THE TOP above the 520 Applied rows!
  await expect(page.locator('[data-priority-group="1"]')).toBeVisible();
  await expect(page.locator('[data-priority-group="1"]')).toContainText('Principal Platform Architect');
  await expect(page.locator('[data-priority-group="1"]')).toContainText('Lead Cloud Systems Architect');
  await expect(page.locator('[data-priority-group="1"]')).toContainText('Clinical Nursing Supervisor');

  // Bounded DOM count: <= 55 rows rendered (NOT 600!)
  const listRowCount = await page.locator('#applied-jobs-list [data-applied-row="1"]').count();
  expect(listRowCount).toBeLessThanOrEqual(55);
  expect(listRowCount).toBeGreaterThanOrEqual(20);

  // Source badge present on Applications list rows
  const appSourceCount = await page.locator('#applied-jobs-list [data-source-badge="1"]').count();
  expect(appSourceCount).toBe(listRowCount);

  if (outDir && browserName === 'chromium') {
    await page.screenshot({ path: path.join(outDir, '03-applications-600-list-dark-1440.png') });
  }

  // Switch to Board view: Applied column caps at 25 cards + "Show 25 more (495 remaining)" & hides bottom pagination
  await page.locator('[data-applied-view="board"]').click();
  await page.waitForSelector('.jr-kanban-board-scaled', { timeout: 5000 });
  await expect(page.locator('#applied-pagination-container')).toBeHidden();
  const appliedColCards = await page.locator('[data-kanban-col="Applied"] .jr-kanban-card').count();
  expect(appliedColCards).toBe(25);
  await expect(page.locator('[data-kanban-load-more="Applied"]')).toContainText('495 remaining');

  if (outDir && browserName === 'chromium') {
    await page.screenshot({ path: path.join(outDir, '04-applications-600-board-dark-1440.png') });
  }

  // Click "Show 25 more" -> Applied column grows cleanly to 50
  await page.locator('[data-kanban-load-more="Applied"]').click();
  await expect(page.locator('[data-kanban-col="Applied"] .jr-kanban-card')).toHaveCount(50);

  expect(pageErrors).toEqual([]);
});

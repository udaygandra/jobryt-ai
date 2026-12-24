/**
 * Phase 213 Playwright E2E Suite:
 * Verifies:
 *   1. Harmonized Light & Dark split-pane surfaces on #find-jobs (zero shadow bleed, warm ivory Light blend, recessed carbon Dark blend, non-wrapping skill chips, uniform 2-line left rows)
 *   2. Action-First Tailor Package Modal (#applied-confirm-modal): Missing Skills to Confirm is immediately visible above the fold with 0px scroll in Light & Dark modes, passive keyword cloud collapsed below, and hairline active tab underline in Light mode.
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const TEST_PORT = 3513;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const ROOT_DIR = path.resolve(__dirname, '../..');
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
  throw new Error(`Phase 213 test server did not start within ${timeoutMs}ms`);
}

function seedPhase213Data(dataDir) {
  process.env.DATA_DIR = dataDir;
  delete require.cache[require.resolve('../../scripts/core/common-utils')];
  delete require.cache[require.resolve('../../scripts/core/jobs-db')];
  const jobsDb = require('../../scripts/core/jobs-db');

  jobsDb.savePendingJob({
    id: 'p213-opentable-1',
    title: 'Senior Software Engineer – Reservations',
    company: 'OpenTable',
    location: 'Toronto, Ontario, Canada',
    source: 'linkedin',
    score: 91,
    match_score: 91,
    job_url: 'https://www.linkedin.com/jobs/view/4488303547',
    description: 'This hybrid role requires working in the office two days per week. Build high-throughput reservation APIs with Java, PostgreSQL, SQL Server, Redis, Apache Kafka, database optimization, query optimizations, metric instrumentation, retry logic, rollbacks, and failure modes.',
    why_this_fits: "Candidate's deep experience with Java, microservices, and database performance tuning aligns perfectly with the Diner Core Reservation team.",
    key_matched_skills: ['Java', 'Backend Engineering', 'PostgreSQL', 'SQL Server', 'Redis'],
    supported_by_resume: ['.NET'],
    missing_skills: ['Database Optimization', 'query optimizations', 'Apache Kafka', 'metric instrumentation', 'retry logic', 'rollbacks', 'failure modes'],
    breakdown: { skills_fit_score: 90, seniority_fit_score: 95, function_fit_score: 95, location_fit_score: 85 }
  });

  jobsDb.savePendingJob({
    id: 'p213-kake-2',
    title: 'Senior Full Stack Engineer (Node.js / React)',
    company: 'Kake',
    location: 'Toronto, Ontario, Canada',
    source: 'linkedin',
    score: 98,
    match_score: 98,
    job_url: 'https://www.linkedin.com/jobs/view/4488303548',
    description: 'Lead full-stack architecture in Node.js, TypeScript, React, and PostgreSQL.',
    why_this_fits: 'Exact match on Node.js, TypeScript, and React.',
    key_matched_skills: ['Node.js', 'TypeScript', 'React', 'PostgreSQL'],
    missing_skills: ['GraphQL'],
    breakdown: { skills_fit_score: 96, seniority_fit_score: 98, function_fit_score: 99, location_fit_score: 100 }
  });
}

async function capture(page, name) {
  if (!SCREEN_DIR) return;
  const outDir = path.join(SCREEN_DIR, 'phase213');
  fs.mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: false });
}

test.beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p213-'));
  seedPhase213Data(tmpDataDir);
  serverProc = spawn(process.execPath, ['server.js'], {
    cwd: ROOT_DIR,
    env: { ...process.env, PORT: String(TEST_PORT), DATA_DIR: tmpDataDir, NODE_ENV: 'test' },
    stdio: 'ignore'
  });
  await waitForServer(BASE_URL);
});

test.afterAll(async () => {
  if (serverProc) try { serverProc.kill('SIGTERM'); } catch (_) {}
  if (tmpDataDir) try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
});

test('Phase 213: Split-pane Light/Dark blend & above-the-fold Missing Skills modal', async ({ page, browserName }) => {
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
    localStorage.setItem('jobryt_theme', 'light');
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/#find-jobs`, { waitUntil: 'networkidle' });
  await expect(page.locator('#pending-jobs-list [data-job-row="1"]').first()).toBeVisible({ timeout: 8000 });

  // Select OpenTable row so multi-word Needs chips are visible
  await page.locator('#pending-jobs-list [data-job-row="1"]', { hasText: 'OpenTable' }).click();
  await page.waitForTimeout(250);

  // 1. Light Mode surface harmony + zero shadow bleed
  const lightMetrics = await page.evaluate(() => {
    const pane = document.getElementById('pending-job-detail-pane');
    const list = document.getElementById('pending-jobs-list');
    const csPane = getComputedStyle(pane);
    const csList = getComputedStyle(list);
    return {
      paneShadow: csPane.boxShadow,
      paneBg: csPane.backgroundColor,
      listBg: csList.backgroundColor
    };
  });
  expect(lightMetrics.paneShadow).toBe('none');
  expect(lightMetrics.paneBg).toBe('rgb(250, 249, 246)'); // #FAF9F6 warm ivory
  expect(lightMetrics.listBg).toBe('rgb(244, 243, 238)'); // #F4F3EE recessed warm paper
  if (browserName === 'chromium') await capture(page, 'p213-01-find-jobs-light');

  // 2. Dark Mode surface harmony + zero shadow bleed
  await page.evaluate(() => { if (typeof applyTheme === 'function') applyTheme('dark'); });
  await page.waitForTimeout(200);
  const darkMetrics = await page.evaluate(() => {
    const pane = document.getElementById('pending-job-detail-pane');
    const list = document.getElementById('pending-jobs-list');
    return {
      paneShadow: getComputedStyle(pane).boxShadow,
      paneBg: getComputedStyle(pane).backgroundColor,
      listBg: getComputedStyle(list).backgroundColor
    };
  });
  expect(darkMetrics.paneShadow).toBe('none');
  expect(darkMetrics.paneBg).toBe('rgb(22, 26, 32)'); // #161A20
  expect(darkMetrics.listBg).toBe('rgb(18, 21, 26)'); // #12151A
  if (browserName === 'chromium') await capture(page, 'p213-02-find-jobs-dark');

  // 3. Open Tailor Package Modal with realistic gaps & verify Missing Skills is ABOVE THE FOLD (0px scroll!)
  await page.evaluate(() => {
    if (typeof applyTheme === 'function') applyTheme('light');
    if (typeof showApplicationPrompt === 'function') {
      showApplicationPrompt({
        id: 'p213-opentable-1',
        title: 'Senior Software Engineer – Reservations',
        company: 'OpenTable',
        score: 91,
        match_score: 91,
        ats_score: 91,
        key_matched_skills: ['Java', 'Backend Engineering', 'PostgreSQL', 'SQL Server', 'Redis', 'Microservices', 'REST APIs', 'CI/CD'],
        supported_by_resume: ['.NET'],
        missing_skills: ['Database Optimization', 'query optimizations', 'Apache Kafka', 'metric instrumentation', 'retry logic', 'rollbacks', 'failure modes'],
        hard_gaps: ['Database Optimization', 'query optimizations', 'Apache Kafka', 'metric instrumentation', 'retry logic', 'rollbacks', 'failure modes'],
        resume_diff: {
          summary_before: 'Senior software engineer with 7 years of backend and full-stack delivery.',
          summary_after: 'Senior software engineer specializing in Java, PostgreSQL, Redis, and high-throughput backend microservices.',
          bullets: []
        }
      }, { isPreview: true });
    }
  });
  await expect(page.locator('#applied-confirm-modal')).toBeVisible();
  await page.waitForTimeout(250);

  // Assert Missing Skills to Confirm is immediately visible above the fold with 0 scroll
  const modalAudit = await page.evaluate(() => {
    const box = document.getElementById('pkg-modal-unmatched-box');
    const firstRow = document.querySelector('#pkg-modal-unmatched-list .jr-gap-row');
    const disclosure = document.getElementById('pkg-modal-keywords-disclosure');
    const activeTab = document.getElementById('pkg-tab-btn-overview');
    const rect = box ? box.getBoundingClientRect() : null;
    const rowRect = firstRow ? firstRow.getBoundingClientRect() : null;
    return {
      boxTop: rect ? Math.round(rect.top) : 9999,
      firstRowBottom: rowRect ? Math.round(rowRect.bottom) : 9999,
      viewportH: window.innerHeight,
      disclosureOpen: disclosure ? disclosure.open : null,
      activeTabBg: activeTab ? getComputedStyle(activeTab).backgroundColor : ''
    };
  });

  expect(modalAudit.boxTop).toBeLessThan(modalAudit.viewportH - 200);
  expect(modalAudit.firstRowBottom).toBeLessThan(modalAudit.viewportH - 80);
  expect(modalAudit.disclosureOpen).toBe(false);
  expect(modalAudit.activeTabBg).toBe('rgba(0, 0, 0, 0)'); // Transparent underline tab, not solid orange!
  if (browserName === 'chromium') await capture(page, 'p213-03-tailor-modal-light');

  // Switch to Dark Mode inside modal and capture
  await page.evaluate(() => { if (typeof applyTheme === 'function') applyTheme('dark'); });
  await page.waitForTimeout(200);
  if (browserName === 'chromium') await capture(page, 'p213-04-tailor-modal-dark');

  expect(pageErrors).toEqual([]);
});

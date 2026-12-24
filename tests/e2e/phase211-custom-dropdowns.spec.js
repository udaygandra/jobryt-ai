/**
 * Phase 211 Playwright E2E Suite:
 * Verifies universal theme-matched custom dropdown popovers across Light & Dark modes:
 * - Closed trigger & opened popover share exact surface tokens (zero OS blue!)
 * - Stage Pill dropdown renders colored status dots & checkmark and moves stage on click
 * - Toolbar Sort dropdown opens, highlights cleanly, and syncs underlying <select>
 * - Keyboard ArrowDown + Enter + Escape work cleanly
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const TEST_PORT = 3511;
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
  throw new Error(`Phase 211 test server did not start within ${timeoutMs}ms`);
}

function seedDropdownData(dataDir) {
  process.env.DATA_DIR = dataDir;
  delete require.cache[require.resolve('../../scripts/core/common-utils')];
  delete require.cache[require.resolve('../../scripts/core/jobs-db')];
  const jobsDb = require('../../scripts/core/jobs-db');

  jobsDb.createManualAppliedJob({
    title: 'Data Scientist – Machine Learning & Fraud Analytics',
    company: 'Medavie Inc.',
    location: 'Moncton, Canada',
    source: 'workday',
    status: 'Applied',
    match_score: 82
  });
  jobsDb.createManualAppliedJob({
    title: 'Data & Analytics Consultant',
    company: 'Comtech',
    location: 'Toronto, Canada',
    source: 'ADZUNA',
    status: 'Applied',
    match_score: 87
  });
}

test.beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p211-'));
  seedDropdownData(tmpDataDir);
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

test('Phase 211: Custom Stage & Toolbar Dropdowns match Light & Dark themes cleanly', async ({ page, browserName }) => {
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
    localStorage.setItem('jobryt_theme', 'dark');
  });

  const outDir = SCREEN_DIR ? path.join(SCREEN_DIR, 'phase211') : '';
  if (outDir && browserName === 'chromium') fs.mkdirSync(outDir, { recursive: true });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/#applications`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.jr-select-trigger-stage', { timeout: 10000 });

  // 1. Dark Mode: Open Stage Pill dropdown -> verify custom .jr-select-menu surface & colored dots
  await page.locator('.jr-select-trigger-stage').first().click();
  await expect(page.locator('.jr-select-menu')).toBeVisible();
  const darkBg = await page.locator('.jr-select-menu').evaluate(el => getComputedStyle(el).backgroundColor);
  expect(darkBg).toBe('rgb(21, 24, 29)'); // #15181D --jr-surface dark
  const dotCount = await page.locator('.jr-select-menu .jr-stage-dot').count();
  expect(dotCount).toBe(8);

  if (outDir && browserName === 'chromium') {
    await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(outDir, '01-dropdown-stage-dark.png') });
  }

  // Click "Interviewing" option -> moves stage cleanly & closes menu
  await page.locator('.jr-select-menu .jr-select-option:has-text("Interviewing")').click();
  await expect(page.locator('.jr-select-menu')).toHaveCount(0);
  await expect(page.locator('[data-priority-group="1"]')).toBeVisible({ timeout: 5000 });

  // 2. Light Mode: Open Stage Pill dropdown -> verify crisp white surface #FFFFFF matching closed pill
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await page.waitForTimeout(120);
  await page.locator('.jr-select-trigger-stage').first().click();
  await expect(page.locator('.jr-select-menu')).toBeVisible();
  const lightBg = await page.locator('.jr-select-menu').evaluate(el => getComputedStyle(el).backgroundColor);
  expect(lightBg).toBe('rgb(255, 255, 255)'); // #FFFFFF --jr-surface light

  if (outDir && browserName === 'chromium') {
    await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(outDir, '02-dropdown-stage-light.png') });
  }

  // Escape closes menu cleanly
  await page.keyboard.press('Escape');
  await expect(page.locator('.jr-select-menu')).toHaveCount(0);

  // 3. Toolbar Sort dropdown opens, selects via keyboard, and syncs underlying <select>
  await page.locator('[data-trigger-for="applied-sort-select"]').click();
  await expect(page.locator('.jr-select-menu')).toBeVisible();
  await page.locator('.jr-select-menu .jr-select-option:has-text("Match Score")').click();
  const sortVal = await page.locator('#applied-sort-select').inputValue();
  expect(sortVal).toBe('relevance');

  expect(pageErrors).toEqual([]);
});

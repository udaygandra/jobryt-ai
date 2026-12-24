'use strict';

const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SCREEN_DIR = process.env.PW_SCREEN_DIR
  ? path.join(process.env.PW_SCREEN_DIR, 'phase217')
  : path.join(os.tmpdir(), 'jobryt-p217-screens');

async function waitForHealth(baseUrl, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return true;
    } catch (_) {}
    await new Promise(r => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

let serverProc = null;
let tmpDataDir = null;
let baseUrl = '';

test.beforeAll(async () => {
  fs.mkdirSync(SCREEN_DIR, { recursive: true });
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p217-e2e-'));
  const port = 3450 + Math.floor(Math.random() * 400);
  baseUrl = `http://127.0.0.1:${port}`;
  serverProc = spawn(process.execPath, [path.join(REPO_ROOT, 'server.js')], {
    cwd: REPO_ROOT,
    env: { ...process.env, PORT: String(port), DATA_DIR: tmpDataDir, NODE_ENV: 'test' },
    stdio: 'ignore',
  });
  await waitForHealth(baseUrl);
});

test.afterAll(async () => {
  if (serverProc && !serverProc.killed) serverProc.kill();
  try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
});

test('Phase 217: Redesigned Schedule Studio, Opt-In Scan Alerts, Sub-Day Freshness & Light/Dark parity', async ({ page }) => {
  const consoleErrors = [];
  page.on('pageerror', err => consoleErrors.push(err.message));

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
    localStorage.setItem('jobryt_theme', 'light');
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/#settings/schedule`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#sched-card-FIRST_APPLICANT', { state: 'visible', timeout: 15000 });

  // 1. Verify 3 intent-driven cadence cards & collapsed custom drawer
  const cadenceCount = await page.locator('#scheduler-preset-grid .sched-preset-card').count();
  expect(cadenceCount).toBe(3);
  const drawerOpen = await page.evaluate(() => Boolean(document.getElementById('sched-custom-drawer')?.open));
  expect(drawerOpen).toBe(false);

  // 2. Click "First Applicant" cadence card and verify auto-save + active styling
  await page.click('#sched-card-FIRST_APPLICANT');
  await page.waitForTimeout(700);
  const isFirstApplicantActive = await page.evaluate(() =>
    document.getElementById('sched-card-FIRST_APPLICANT')?.classList.contains('jr-cadence-active')
  );
  expect(isFirstApplicantActive).toBe(true);

  // Verify backend persisted FIRST_APPLICANT preset & armed cron
  const schedApi = await page.evaluate(async () => (await fetch('/api/scheduler')).json());
  expect(schedApi.preset).toBe('FIRST_APPLICANT');
  expect(schedApi.schedule).toBe('*/30 8-19 * * 1-5');
  expect(schedApi.armedJobsCount).toBeGreaterThanOrEqual(1);

  // 3. Verify Scan Alerts default to opt-in (off) and Test Sound runs cleanly
  const initialNotif = await page.evaluate(() => ({
    sound: document.getElementById('notif-sound-enabled')?.checked,
    browser: document.getElementById('notif-browser-enabled')?.checked,
    onlyMatches: document.getElementById('notif-only-matches')?.checked,
  }));
  expect(initialNotif.sound).toBe(false);
  expect(initialNotif.browser).toBe(false);
  expect(initialNotif.onlyMatches).toBe(true);

  await page.click('#btn-test-sound');
  // Enable sound chime and confirm persistence across reload
  await page.evaluate(() => {
    const el = document.getElementById('notif-sound-enabled');
    if (el) { el.checked = true; el.dispatchEvent(new Event('change')); }
  });
  await page.waitForTimeout(400);

  // Capture Light Mode screenshot of redesigned Schedule Studio
  await page.screenshot({ path: path.join(SCREEN_DIR, 'p217-01-schedule-studio-light.png'), fullPage: false });

  // Switch to Dark Mode via toggleTheme() and capture Dark Mode screenshot
  await page.click('#theme-toggle');
  await page.waitForTimeout(950);
  await page.screenshot({ path: path.join(SCREEN_DIR, 'p217-02-schedule-studio-dark.png'), fullPage: false });

  // 4. Verify sub-day Listing Age options (1h, 2h, 6h) in Job & Location
  await page.click('#tab-btn-targeting');
  await page.waitForSelector('#cfg-freshness', { state: 'visible', timeout: 10000 });
  const freshnessValues = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#cfg-freshness option')).map(o => o.value)
  );
  expect(freshnessValues).toContain('1');
  expect(freshnessValues).toContain('2');
  expect(freshnessValues).toContain('6');

  // 5. Reload and verify sound chime opt-in persisted
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#tab-btn-automation', { state: 'visible', timeout: 15000 });
  await page.click('#tab-btn-automation');
  await page.waitForSelector('#notif-sound-enabled', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(400);
  const persistedSound = await page.evaluate(() => document.getElementById('notif-sound-enabled')?.checked);
  expect(persistedSound).toBe(true);

  // 6. Verify Newest + Best Fit sort option exists in Find Jobs
  await page.click('#nav-brand-logo');
  await page.waitForSelector('#opp-sort-select', { state: 'visible', timeout: 10000 });
  const sortValues = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#opp-sort-select option')).map(o => o.value)
  );
  expect(sortValues).toContain('early_applicant');

  expect(consoleErrors).toEqual([]);
});

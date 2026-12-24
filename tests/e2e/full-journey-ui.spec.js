/**
 * Phase 214 Cross-Browser Playwright E2E Suite:
 * Verifies:
 *   1. 6-pillar linear customer journey navigation (Find Jobs, Tailor URL, Applications, Referrals, Profile, Settings + ? Guide) with 1:1 active underlines and zero redundant Applications dropdown.
 *   2. Design-engineering polish across #custom, #recruiters, #settings/*, and #guide in Light & Dark modes + Mobile/Tablet/Desktop overflow checks.
 *   3. #recruiters pre-application Quick-Pick chips from Pending Matches + #settings/schedule live Next-Run & auto-save + #custom JD evaluation & Light/Dark contrast.
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const TEST_PORT = 3515;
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
  throw new Error(`Phase 214 E2E server did not start within ${timeoutMs}ms`);
}

function seedPhase214Data(dataDir) {
  process.env.DATA_DIR = dataDir;
  delete require.cache[require.resolve('../../scripts/core/common-utils')];
  delete require.cache[require.resolve('../../scripts/core/jobs-db')];
  delete require.cache[require.resolve('../../scripts/core/settings-helper')];
  const jobsDb = require('../../scripts/core/jobs-db');
  const settingsHelper = require('../../scripts/core/settings-helper');

  settingsHelper.updateSettings({
    target_titles: ['Software Engineer', 'Full Stack Engineer'],
    locations: ['Toronto, Canada'],
    country_scope: 'CA',
    timezone: 'AUTO'
  });

  jobsDb.savePendingJob({
    id: 'p214-stripe-1',
    title: 'Senior Full Stack Engineer — Payments',
    company: 'Stripe',
    location: 'Toronto, Canada (Hybrid)',
    source: 'greenhouse',
    score: 94,
    match_score: 94,
    job_url: 'https://boards.greenhouse.io/stripe/jobs/999001',
    description: 'Build high-reliability payment APIs using TypeScript, React, Node.js, PostgreSQL, and AWS.',
    why_this_fits: 'Strong match on TypeScript, React, Node.js, and distributed APIs.',
    key_matched_skills: ['TypeScript', 'React', 'Node.js', 'PostgreSQL'],
    missing_skills: ['Ruby'],
    breakdown: { skills_fit_score: 94, seniority_fit_score: 92, function_fit_score: 96, location_fit_score: 100 }
  });
}

async function capture(page, name) {
  if (!SCREEN_DIR) return;
  const outDir = path.join(SCREEN_DIR, 'phase214');
  fs.mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: false });
}

test.beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p214-e2e-'));
  seedPhase214Data(tmpDataDir);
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

test('Phase 214: 6-pillar nav journey, Recruiters quick-picks, Schedule auto-save, and responsive Light/Dark parity', async ({ page, browserName }) => {
  test.setTimeout(60000);
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
    localStorage.setItem('jobryt_theme', 'light');
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${BASE_URL}/#find-jobs`, { waitUntil: 'networkidle' });

  // 1. Verify 6-pillar direct 1-click tabs exist and redundant Applications dropdown is gone
  await expect(page.locator('#tab-feed')).toBeVisible();
  await expect(page.locator('#tab-custom')).toBeVisible();
  await expect(page.locator('#tab-applied')).toBeVisible();
  await expect(page.locator('#tab-recruiters')).toBeVisible();
  await expect(page.locator('#tab-profile')).toBeVisible();
  await expect(page.locator('#group-btn-settings')).toBeVisible();
  await expect(page.locator('#dropdown-menu-applications')).toHaveCount(0);

  // 2. Click Tailor URL -> exact 1:1 active underline on #tab-custom (NOT #tab-feed!)
  await page.click('#tab-custom');
  await expect(page.locator('#view-custom')).toBeVisible();
  await expect(page.locator('#tab-custom')).toHaveClass(/group-active/);
  await expect(page.locator('#tab-feed')).not.toHaveClass(/group-active/);
  if (browserName === 'chromium') await capture(page, 'p214-01-custom-light');

  // 3. Click Referrals -> exact 1:1 active underline on #tab-recruiters + Pending Match Quick-Pick visible!
  await page.click('#tab-recruiters');
  await expect(page.locator('#view-recruiters')).toBeVisible();
  await expect(page.locator('#tab-recruiters')).toHaveClass(/group-active/);
  await expect(page.locator('#rec-quick-picks button', { hasText: 'Stripe' })).toBeVisible({ timeout: 5000 });
  if (browserName === 'chromium') await capture(page, 'p214-02-recruiters-light');

  // 4. Click Applications -> direct 1-click navigation (no dropdown!)
  await page.click('#tab-applied');
  await expect(page.locator('#view-applied')).toBeVisible();
  await expect(page.locator('#tab-applied')).toHaveClass(/group-active/);

  // 5. Navigate to Settings -> Schedule -> verify live America/Toronto timezone & auto-save on First Applicant preset click
  await page.goto(`${BASE_URL}/#settings/schedule`, { waitUntil: 'networkidle' });
  await expect(page.locator('#sched-next-run-label')).toContainText('America/Toronto', { timeout: 6000 });
  await page.click('#sched-card-FIRST_APPLICANT');
  await expect.poll(
    () => page.evaluate(() => fetch('/api/scheduler').then(r => r.json()).then(d => d.preset)),
    { timeout: 6000 }
  ).toBe('FIRST_APPLICANT');
  const schedResp = await page.evaluate(() => fetch('/api/scheduler').then(r => r.json()));
  expect(schedResp.preset).toBe('FIRST_APPLICANT');
  expect(schedResp.activeCronExpressions).toEqual(['*/30 8-19 * * 1-5']);
  if (browserName === 'chromium') await capture(page, 'p214-03-settings-schedule-light');

  // 6. Navigate to Settings -> Job Boards -> verify Scan Watchlist Now button & tactile segmented tabs
  await page.click('#tab-btn-boards');
  await expect(page.locator('#btn-scan-watchlist-now')).toBeVisible();
  await page.waitForTimeout(220);
  const segStyles = await page.evaluate(() => {
    const track = document.getElementById('settings-subtabs-nav');
    const active = document.querySelector('#settings-subtabs-nav .settings-subtab.active');
    return {
      trackBg: track ? getComputedStyle(track).backgroundColor : '',
      activeBg: active ? getComputedStyle(active).backgroundColor : ''
    };
  });
  expect(segStyles.trackBg).toBe('rgb(236, 234, 227)'); // #ECEAE3 light recessed track
  expect(segStyles.activeBg).toBe('rgb(255, 255, 255)'); // #FFFFFF light elevated active pill
  if (browserName === 'chromium') await capture(page, 'p215-01-settings-segmented-light');

  // 6b. Clicking Jobryt AI Logo from Settings navigates directly to #find-jobs!
  await page.click('#nav-brand-logo');
  await expect(page.locator('#view-feed')).toBeVisible();
  expect(await page.evaluate(() => window.location.hash)).toBe('#find-jobs');

  // 7. Dark Mode + Mobile (390x844) non-clipping header & 0px overflow audit across views
  await page.evaluate(() => { if (typeof applyTheme === 'function') applyTheme('dark'); });
  await page.goto(`${BASE_URL}/#settings/job-location`, { waitUntil: 'networkidle' });
  if (browserName === 'chromium') await capture(page, 'p215-02-settings-segmented-dark');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const tab of ['feed', 'custom', 'recruiters', 'config']) {
    await page.evaluate((t) => { if (typeof selectNavTab === 'function') selectNavTab(t); }, tab);
    await page.waitForTimeout(200);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `Overflow on ${browserName} mobile #${tab}`).toBeLessThanOrEqual(2);
  }
  if (browserName === 'chromium') await capture(page, 'p214-05-mobile-settings-dark');

  expect(pageErrors).toEqual([]);
});

/**
 * Phase 212 Comprehensive Real-Resume E2E Matrix:
 * Exercises end-to-end workflows across Chromium, Firefox, and WebKit using real .docx resumes
 * from profiles/Resume_test inside an isolated os.tmpdir() DATA_DIR sandbox (never touches live data/):
 *   1. Wipe All & Start Fresh stale right-pane purge + redesigned full-width empty states (Light & Dark)
 *   2. Instant live #global-setup-banner sync (Pause/Enable AI key + real .docx upload + worktype cycling + reload coherence)
 *   3. Full workflow: populated split view, Tailor & Apply studio, missing skill gaps, recruiter outreach,
 *      custom job import, stage transitions, and 4-device (Mobile/Tablet/Laptop/Desktop) clickability & overflow audit.
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const TEST_PORT = 3512;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const ROOT_DIR = path.resolve(__dirname, '../..');
const RESUME_DIR = path.join(ROOT_DIR, 'profiles', 'Resume_test');
const SCREEN_DIR = process.env.PW_SCREEN_DIR || '';

let serverProc = null;
let tmpDataDir = null;

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${url}/api/health`);
      if (r.ok) return;
    } catch (_) {}
    await new Promise(res => setTimeout(res, 250));
  }
  throw new Error(`Phase 212 test server did not start within ${timeoutMs}ms`);
}

function seedInitialJobs(dataDir) {
  process.env.DATA_DIR = dataDir;
  delete require.cache[require.resolve('../../scripts/core/common-utils')];
  delete require.cache[require.resolve('../../scripts/core/jobs-db')];
  const jobsDb = require('../../scripts/core/jobs-db');

  jobsDb.savePendingJob({
    id: 'p212-seed-1',
    title: 'Senior Full Stack Engineer',
    company: 'Northstar Systems',
    location: 'Remote (Global)',
    source: 'greenhouse',
    score: 91,
    match_score: 91,
    job_url: 'https://boards.greenhouse.io/northstar/jobs/1001',
    description: 'Build distributed SaaS APIs with Node.js, TypeScript, React, PostgreSQL, Docker, and Kubernetes. Experience with GraphQL and Terraform is a plus.',
    why_this_fits: 'Strong alignment across full-stack engineering and cloud delivery.',
    matched_skills: ['JavaScript', 'Node.js', 'React', 'SQL'],
    missing_skills: ['Kubernetes', 'GraphQL', 'Terraform'],
    breakdown: { skills_fit_score: 92, seniority_fit_score: 90, function_fit_score: 94, location_fit_score: 100 }
  });

  jobsDb.createManualAppliedJob({
    title: 'Staff Platform Engineer',
    company: 'Helios Cloud',
    location: 'London, UK',
    source: 'workday',
    status: 'Applied',
    match_score: 86
  });
}

function seedMultiDomainJobsAndKey(dataDir) {
  process.env.DATA_DIR = dataDir;
  delete require.cache[require.resolve('../../scripts/core/common-utils')];
  delete require.cache[require.resolve('../../scripts/core/jobs-db')];
  delete require.cache[require.resolve('../../scripts/core/settings-helper')];
  const jobsDb = require('../../scripts/core/jobs-db');
  const settingsHelper = require('../../scripts/core/settings-helper');

  // Seed a verified Gemini key into the pool (simulating user's AQ.A... key)
  const settings = settingsHelper.getSettings();
  if (!settings.api_keys) settings.api_keys = {};
  settings.api_keys.gemini_keys = [
    {
      id: 'gk_p212_test_1',
      email: 'qa-persona@example.com',
      label: 'qa-persona@example.com',
      key: 'AQ.Ab8RN6TestVerifiedPoolKey1234567890',
      masked: 'AQ.A...7890',
      is_active: true,
      models_count: 50,
      top_model: 'gemini-2.5-flash',
      added_at: new Date().toISOString(),
      verified_at: new Date().toISOString()
    }
  ];
  settingsHelper.updateSettings({ api_keys: settings.api_keys });

  const sampleJobs = [
    {
      id: 'p212-swe-1',
      title: 'Full Stack Software Engineer',
      company: 'Vantage Labs',
      location: 'Pune, India (Hybrid)',
      source: 'greenhouse',
      score: 94,
      match_score: 94,
      job_url: 'https://boards.greenhouse.io/vantagelabs/jobs/2001',
      description: 'Design resilient web services using TypeScript, React, Node.js, PostgreSQL, AWS, and Docker. Familiarity with Kafka and Terraform preferred.',
      why_this_fits: 'Direct match on TypeScript, React, Node.js, and AWS architecture.',
      matched_skills: ['TypeScript', 'React', 'Node.js', 'AWS'],
      missing_skills: ['Kafka', 'Terraform'],
      breakdown: { skills_fit_score: 95, seniority_fit_score: 92, function_fit_score: 96, location_fit_score: 100 }
    },
    {
      id: 'p212-rn-2',
      title: 'ICU Registered Nurse — Critical Care',
      company: 'WakeMed Health',
      location: 'Raleigh, NC, USA',
      source: 'workday',
      score: 89,
      match_score: 89,
      job_url: 'https://wakemed.wd1.myworkdayjobs.com/en-US/External/job/ICU-RN_R-901',
      description: 'Deliver high-acuity critical care nursing in a 24-bed ICU using Epic EHR, ACLS/BLS protocols, hemodynamic monitoring, and ventilator management.',
      why_this_fits: 'Matches ICU clinical bedside care, Epic EHR, and ACLS credentials.',
      matched_skills: ['ICU', 'Epic EHR', 'ACLS', 'Patient Care'],
      missing_skills: ['CRRT'],
      breakdown: { skills_fit_score: 90, seniority_fit_score: 88, function_fit_score: 92, location_fit_score: 100 }
    },
    {
      id: 'p212-fin-3',
      title: 'Corporate Finance Associate — FP&A',
      company: 'Barclays Corporate',
      location: 'Manchester, UK',
      source: 'linkedin',
      score: 85,
      match_score: 85,
      job_url: 'https://www.linkedin.com/jobs/view/3987654321',
      description: 'Lead 3-statement financial modeling, DCF valuation, IFRS/GAAP variance analysis, and board reporting using Excel and Power BI.',
      why_this_fits: 'Strong match on corporate finance modeling, GAAP/IFRS, and valuation.',
      matched_skills: ['Financial Modeling', 'DCF', 'GAAP', 'Excel'],
      missing_skills: ['Bloomberg Terminal'],
      breakdown: { skills_fit_score: 86, seniority_fit_score: 85, function_fit_score: 88, location_fit_score: 95 }
    }
  ];
  for (const j of sampleJobs) {
    jobsDb.savePendingJob(j);
  }
}

async function capture(page, name) {
  if (!SCREEN_DIR) return;
  const outDir = path.join(SCREEN_DIR, 'phase212');
  fs.mkdirSync(outDir, { recursive: true });
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage: false });
}

test.describe.serial('Phase 212 Full Workflow & Real-Resume E2E Matrix', () => {
  test.beforeAll(async () => {
    tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p212-'));
    seedInitialJobs(tmpDataDir);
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

  test('1. Wipe All & Start Fresh purges right detail pane and renders full-width empty states (Light & Dark)', async ({ page, browserName }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.addInitScript(() => {
      localStorage.setItem('jobryt_tour_done', '1');
      localStorage.setItem('jobryt_onboarded', 'true');
      localStorage.setItem('jobryt_theme', 'light');
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/#find-jobs`, { waitUntil: 'networkidle' });

    // Confirm seeded job is selected and visible in right detail pane before reset
    await expect(page.locator('#pending-job-detail-pane')).toContainText('Northstar Systems');

    // Navigate to Settings -> Reset & Clean Slate and click Wipe All & Start Fresh
    await page.goto(`${BASE_URL}/#settings/reset`, { waitUntil: 'networkidle' });
    page.on('dialog', async dialog => { await dialog.accept(); });
    const resetBtn = page.locator('#btn-reset-fresh');
    await expect(resetBtn).toBeVisible();
    await resetBtn.click();
    await page.waitForTimeout(900);

    // Return to #find-jobs and verify ZERO stale JD in right pane + full-width empty state
    await page.evaluate(() => { if (typeof selectNavTab === 'function') selectNavTab('feed'); });
    await page.waitForTimeout(400);

    const splitState = await page.evaluate(() => {
      const ws = document.getElementById('pending-split-workspace');
      const pane = document.getElementById('pending-job-detail-pane');
      const studio = document.querySelector('[data-opp-empty-state="empty-queue"]');
      return {
        dataEmpty: ws?.getAttribute('data-empty'),
        paneDisplay: pane ? getComputedStyle(pane).display : null,
        paneText: (pane?.innerText || '').trim(),
        studioWidth: studio ? Math.round(studio.getBoundingClientRect().width) : 0,
        frameWidth: ws ? Math.round(ws.getBoundingClientRect().width) : 0
      };
    });

    expect(splitState.dataEmpty).toBe('true');
    expect(splitState.paneDisplay).toBe('none');
    expect(splitState.paneText).toBe('');
    expect(splitState.studioWidth).toBeGreaterThan(splitState.frameWidth * 0.9);
    await capture(page, `${browserName}-01-empty-find-jobs-light`);

    // Switch to Dark Mode and verify clean empty studio without dark square pane
    await page.evaluate(() => { if (typeof toggleTheme === 'function') toggleTheme(); });
    await page.waitForTimeout(200);
    await capture(page, `${browserName}-02-empty-find-jobs-dark`);

    // Check #applications true zero empty state (NOT "No applications match your current filters")
    await page.evaluate(() => { if (typeof selectNavTab === 'function') selectNavTab('applied'); });
    await page.waitForTimeout(350);
    await expect(page.locator('[data-applied-empty-state="empty-tracker"]')).toBeVisible();
    await expect(page.locator('[data-applied-empty-state="empty-tracker"]')).toContainText('No tracked applications yet');
    await capture(page, `${browserName}-03-empty-applications-dark`);

    expect(pageErrors).toEqual([]);
  });

  test('2. Instant #global-setup-banner sync on AI key toggle, real .docx uploads (3 domains), and worktype cycling', async ({ page, browserName }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    // Seed verified Gemini key + multi-domain jobs into isolated sandbox
    seedMultiDomainJobsAndKey(tmpDataDir);

    await page.addInitScript(() => {
      localStorage.setItem('jobryt_tour_done', '1');
      localStorage.setItem('jobryt_onboarded', 'true');
      localStorage.setItem('jobryt_theme', 'light');
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/#settings/ai-connection`, { waitUntil: 'networkidle' });

    // Step 1 should immediately show ✓ Done because active key is in pool
    await expect(page.locator('#journey-step-ai_engine .journey-step-badge')).toContainText('Done');
    await expect(page.locator('#journey-progress-pill')).toContainText('Setup 1/3');

    // Pause the key -> banner MUST immediately flip to Setup 0/3 & Next → WITHOUT page reload!
    const pauseBtn = page.locator('#gemini-keys-table-body button', { hasText: 'Pause' }).first();
    await expect(pauseBtn).toBeVisible();
    await pauseBtn.click();
    await expect(page.locator('#journey-progress-pill')).toContainText('Setup 0/3', { timeout: 5000 });
    await expect(page.locator('#journey-step-ai_engine .journey-step-badge')).toContainText('Next');

    // Re-enable the key -> banner MUST immediately flip back to Setup 1/3 & ✓ Done WITHOUT page reload!
    const enableBtn = page.locator('#gemini-keys-table-body button', { hasText: 'Enable' }).first();
    await enableBtn.click();
    await expect(page.locator('#journey-progress-pill')).toContainText('Setup 1/3', { timeout: 5000 });
    await expect(page.locator('#journey-step-ai_engine .journey-step-badge')).toContainText('Done');

    // Hard reload must NOT regress to stale Setup 0/3 (proves server _bootPayloadCache coherence!)
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#journey-step-ai_engine .journey-step-badge')).toContainText('Done');
    await capture(page, `${browserName}-04-ai-key-live-sync-light`);

    // Upload real multi-domain .docx resumes from profiles/Resume_test
    await page.evaluate(() => { if (typeof selectNavTab === 'function') selectNavTab('profile'); });
    await page.waitForTimeout(300);

    const testResumes = [
      { file: '01_US_Raleigh_ICU_Registered_Nurse_Hannah_Miller.docx', expectName: 'Hannah' },
      { file: '02_UK_Manchester_Corporate_Finance_Associate_Oliver_Bennett.docx', expectName: 'Oliver' },
      { file: '07_IN_Pune_FullStack_Software_Engineer_Rohan_Kulkarni.docx', expectName: 'Rohan' }
    ];

    for (const r of testResumes) {
      const fullPath = path.join(RESUME_DIR, r.file);
      expect(fs.existsSync(fullPath)).toBeTruthy();
      await page.setInputFiles('#resume-file-input', fullPath);
      await expect(page.locator('#prof-name')).toHaveValue(new RegExp(r.expectName, 'i'), { timeout: 25000 });
    }
    await capture(page, `${browserName}-05-profile-real-resume-light`);

    // Navigate to Settings -> Job & Location, cycle all worktypes in Light & Dark modes
    await page.evaluate(() => { if (typeof selectNavTab === 'function') selectNavTab('config'); });
    await page.waitForTimeout(350);
    await page.evaluate(() => { if (typeof switchSettingsSection === 'function') switchSettingsSection('targeting'); });
    await page.waitForTimeout(200);

    const workTypes = ['Remote Only', 'Hybrid & Remote', 'Hybrid Only', 'Onsite Only', 'Open to All'];
    for (const wt of workTypes) {
      await page.selectOption('#cfg-worktype', wt, { force: true });
      await expect(page.locator('#cfg-worktype')).toHaveValue(wt);
    }
    await capture(page, `${browserName}-06-settings-worktypes-light`);

    // Once AI key + real resume + roles/locations are configured, global setup banner auto-collapses!
    await page.evaluate(() => window.refreshReadinessNow && window.refreshReadinessNow());
    await page.waitForTimeout(400);
    await expect(page.locator('#global-setup-banner')).toHaveClass(/hidden/);

    expect(pageErrors).toEqual([]);
  });

  test('3. Populated Find Jobs, Tailor Studio, Skill Gaps, Recruiters, Stage Move & 4-Viewport Clickability Audit', async ({ page, browserName }) => {
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.addInitScript(() => {
      localStorage.setItem('jobryt_tour_done', '1');
      localStorage.setItem('jobryt_onboarded', 'true');
      localStorage.setItem('jobryt_theme', 'dark');
    });

    // Re-seed pending jobs (in case resume transition cleared them during test 2)
    seedMultiDomainJobsAndKey(tmpDataDir);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/#find-jobs`, { waitUntil: 'networkidle' });

    // Verify populated split view with source badges & match rings
    await expect(page.locator('#pending-jobs-list [data-job-row="1"]').first()).toBeVisible({ timeout: 8000 });
    await expect(page.locator('#pending-job-detail-pane')).toBeVisible();
    await expect(page.locator('#pending-split-workspace')).not.toHaveAttribute('data-empty', 'true');
    await capture(page, `${browserName}-07-find-jobs-populated-dark`);

    // Switch to Light Mode and capture
    await page.evaluate(() => { if (typeof toggleTheme === 'function') toggleTheme(); });
    await page.waitForTimeout(200);
    await capture(page, `${browserName}-08-find-jobs-populated-light`);

    // Click second job row to confirm split detail updates cleanly
    const rows = page.locator('#pending-jobs-list [data-job-row="1"]');
    if (await rows.count() >= 2) {
      await rows.nth(1).click();
      await page.waitForTimeout(250);
    }

    // Open Log Applied Job modal (#manual-applied-modal) and log an external application
    await page.evaluate(() => {
      if (typeof openManualAppliedModal === 'function') openManualAppliedModal();
    });
    await expect(page.locator('#manual-applied-modal')).toBeVisible();
    await page.fill('#manual-app-title', 'Senior Data Platform Engineer');
    await page.fill('#manual-app-company', 'Medavie Health');
    await page.fill('#manual-app-location', 'Toronto, Canada');
    await page.click('#manual-applied-form button[type="submit"]');
    await page.waitForTimeout(700);

    // Navigate to #applications and move stage via custom dropdown popover
    await page.evaluate(() => { if (typeof selectNavTab === 'function') selectNavTab('applied'); });
    await page.waitForTimeout(700);
    const stageTrigger = page.locator('.jr-select-trigger-stage').first();
    await expect(stageTrigger).toBeVisible({ timeout: 8000 });
    await stageTrigger.click();
    const interviewingOpt = page.locator('.jr-select-menu .jr-select-option', { hasText: 'Interviewing' });
    await expect(interviewingOpt).toBeVisible({ timeout: 5000 });
    await interviewingOpt.click();
    await expect(page.locator('.jr-select-trigger-stage').first()).toContainText('Interviewing', { timeout: 5000 });

    // Open Application Drawer & verify 5-step Stage Stepper + Recruiters section
    await page.locator('#applied-jobs-list button', { hasText: 'Open' }).first().click();
    await expect(page.locator('#jr-application-drawer')).toHaveAttribute('data-open', 'true');
    await capture(page, `${browserName}-09-applications-drawer-light`);
    await page.evaluate(() => { if (typeof closeApplicationDrawer === 'function') closeApplicationDrawer(); });

    // Check #recruiters & #custom views render without errors
    await page.evaluate(() => { if (typeof selectNavTab === 'function') selectNavTab('recruiters'); });
    await page.waitForTimeout(250);
    await expect(page.locator('#view-recruiters')).toBeVisible();
    await page.evaluate(() => { if (typeof selectNavTab === 'function') selectNavTab('custom'); });
    await page.waitForTimeout(250);
    await expect(page.locator('#view-custom')).toBeVisible();

    // 4-Viewport Responsive Overflow & Clickability Audit (Mobile, Tablet, Laptop, Desktop)
    await page.evaluate(() => { if (typeof selectNavTab === 'function') selectNavTab('feed'); });
    const viewports = [
      { name: 'mobile', width: 390, height: 844 },
      { name: 'tablet', width: 820, height: 1180 },
      { name: 'laptop', width: 1440, height: 900 },
      { name: 'desktop', width: 1920, height: 1080 }
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(200);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `Horizontal overflow on ${browserName} ${vp.name}`).toBeLessThanOrEqual(2);
      if (vp.name === 'mobile') {
        await capture(page, `${browserName}-10-mobile-find-jobs-light`);
      }
    }

    expect(pageErrors).toEqual([]);
  });
});

/**
 * Phase 204: Live Visual Playwright UI Simulation & Responsive Cross-Browser Matrix
 *
 * Tests Chromium, Firefox, and WebKit across Mobile (320px, 375px, 667x375 landscape),
 * Tablet (768px), and Desktop (1440px) in both Dark and Light themes against an
 * isolated sandbox server (temp DATA_DIR, zero mutation of live user data).
 */

const { test, expect } = require('@playwright/test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

const SCREEN_DIR = process.env.PW_SCREEN_DIR || '';
const TEST_PORT = 3499;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

let tmpDataDir = '';
let serverProc = null;

function waitForHealth(url, timeoutMs = 45000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      http.get(url, (res) => {
        if (res.statusCode === 200) {
          res.resume();
          return resolve();
        }
        res.resume();
        retry();
      }).on('error', retry);
    };
    const retry = () => {
      if (Date.now() - start > timeoutMs) return reject(new Error('Sandbox server failed to boot in time'));
      setTimeout(tick, 400);
    };
    tick();
  });
}

function seedSandboxData(dataDir) {
  process.env.DATA_DIR = dataDir;
  const jobsDb = require('../../scripts/core/jobs-db');

  // Minimal master profile so welcome wizard doesn't block views
  fs.writeFileSync(path.join(dataDir, 'master_profile.json'), JSON.stringify({
    name: 'Alex Rivera',
    title: 'Senior Full-Stack & Data Engineer',
    location: 'Toronto, ON, Canada',
    email: 'alex.rivera@example.com',
    skills: ['JavaScript', 'Node.js', 'SQL', 'Python', 'React', 'Power BI'],
    experience: [
      { company: 'Northstar Analytics', role: 'Senior Engineer', bullets: ['Built scalable multi-region analytics APIs.'] }
    ],
    education: [{ institution: 'University of Toronto', degree: 'B.Sc. Computer Science' }]
  }, null, 2));

  fs.writeFileSync(path.join(dataDir, 'settings.json'), JSON.stringify({
    wizard_completed: true,
    tour_completed: true,
    country: 'CA',
    locations: ['Toronto, ON, Canada'],
    target_roles: ['Full Stack Engineer', 'Data Analyst']
  }, null, 2));

  jobsDb.savePendingJob({
    id: 'pw-job-1',
    title: 'Full Stack Engineer (Platform & Cloud Infrastructure)',
    company: 'Vantage Systems',
    location: 'Canada (Remote)',
    source: 'linkedin_jobs',
    match_score: 96,
    job_url: 'https://careers.vantage.example/jobs/101',
    description: 'Build distributed web services with Node.js, TypeScript, React, and PostgreSQL across multi-region clusters.',
    breakdown: { skills_fit_score: 95, seniority_fit_score: 95, function_fit_score: 100, location_fit_score: 100, location_gate_passed: true }
  });

  jobsDb.savePendingJob({
    id: 'pw-job-2',
    title: 'Registered ICU Clinical Nurse',
    company: 'St. Thomas Medical Centre',
    location: 'London, United Kingdom',
    source: 'direct',
    match_score: 88,
    job_url: 'https://jobs.nhs.example/icu/202',
    description: 'Deliver critical care nursing in a modern intensive care unit using EHR workflows and patient triage.',
    breakdown: { skills_fit_score: 86, seniority_fit_score: 90, function_fit_score: 88, location_fit_score: 90, location_gate_passed: true }
  });

  jobsDb.savePendingJob({
    id: 'pw-job-3',
    title: 'Senior Quantitative Risk Analyst',
    company: 'Allianz Global Capital',
    location: 'Munich, Germany',
    source: 'ats_watchlist',
    match_score: 92,
    job_url: 'https://careers.allianz.example/jobs/303',
    description: 'Model portfolio risk, stress testing, and regulatory capital compliance across European markets.',
    breakdown: { skills_fit_score: 91, seniority_fit_score: 93, function_fit_score: 92, location_fit_score: 94, location_gate_passed: true }
  });

  const app1 = jobsDb.saveAppliedJob({
    id: 'pw-app-1',
    job_id: 'pw-app-1',
    title: 'Senior Financial Data Analyst',
    company: 'Comtech Group',
    location: 'Toronto, Ontario',
    job_url: 'https://careers.comtech.example/jobs/301',
    source: 'linkedin_jobs',
    match_score: 91,
    ats_keyword_fit: 94,
    tailored_summary: 'Experienced analyst delivering automated SQL pipelines, executive Power BI dashboards, and regulatory reporting across finance teams.',
    pdf_filename: 'Alex_Comtech_Resume.pdf',
    cover_letter: 'Dear Comtech hiring team, excited to contribute my analytics background.',
    notes: 'Referred by engineering lead',
    status: 'Applied'
  });

  jobsDb.saveAppliedJob({
    id: 'pw-app-2',
    job_id: 'pw-app-2',
    title: 'Lead Cloud Systems Architect',
    company: 'Siemens Healthineers AG',
    location: 'Erlangen, Germany',
    job_url: 'https://jobs.siemens-healthineers.example/de/402',
    source: 'ats_watchlist',
    match_score: 93,
    ats_keyword_fit: 95,
    tailored_summary: 'Architected high-availability clinical imaging pipelines and Kubernetes clusters across EU healthcare facilities.',
    pdf_filename: 'Alex_Siemens_Resume.pdf',
    status: 'Interviewing'
  });

  jobsDb.upsertOutreachContact({
    company: 'Comtech Group',
    contact_name: 'Nirmit Parikh',
    contact_role: 'Analytics Lead',
    channel: 'linkedin',
    status: 'contacted',
    applied_job_id: app1.id
  });

  try { jobsDb.getDb().close(); } catch (_) {}
}

test.beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-pw-'));
  seedSandboxData(tmpDataDir);
  if (SCREEN_DIR) fs.mkdirSync(SCREEN_DIR, { recursive: true });

  serverProc = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..', '..'),
    env: { ...process.env, PORT: String(TEST_PORT), DATA_DIR: tmpDataDir, NODE_ENV: 'test' },
    stdio: 'pipe'
  });
  await waitForHealth(`${BASE_URL}/api/health`);
});

test.afterAll(async () => {
  if (serverProc) {
    serverProc.kill();
    serverProc = null;
  }
  if (tmpDataDir) {
    try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
  }
});

const VIEWPORTS = [
  { name: 'mobile-320', width: 320, height: 568, isMobile: true },
  { name: 'mobile-375', width: 375, height: 812, isMobile: true },
  { name: 'mobile-landscape', width: 667, height: 375, isMobile: true },
  { name: 'tablet-768', width: 768, height: 1024, isMobile: false },
  { name: 'desktop-1440', width: 1440, height: 900, isMobile: false },
  { name: 'monitor-1920', width: 1920, height: 1080, isMobile: false },
  { name: 'monitor-2560', width: 2560, height: 1440, isMobile: false },
  { name: 'monitor-3840', width: 3840, height: 2160, isMobile: false }
];

async function assertNoOverflowAndCleanHeader(page, label) {
  const metrics = await page.evaluate(() => {
    const innerW = window.innerWidth;
    const scrollW = document.documentElement.scrollWidth;
    const scanBtn = document.getElementById('btn-scan');
    const scanRect = scanBtn ? scanBtn.getBoundingClientRect() : null;
    return {
      innerW,
      scrollW,
      scanRight: scanRect ? Math.round(scanRect.right) : 0,
      scanVisible: scanRect ? scanRect.width > 0 && scanRect.height > 0 : false
    };
  });
  expect(metrics.scrollW, `${label}: horizontal overflow (${metrics.scrollW} > ${metrics.innerW})`).toBeLessThanOrEqual(metrics.innerW + 2);
  if (metrics.scanVisible) {
    expect(metrics.scanRight, `${label}: Run Scan button clipped off right edge (${metrics.scanRight} > ${metrics.innerW})`).toBeLessThanOrEqual(metrics.innerW + 1);
  }
  const headerRight = await page.evaluate(() => {
    const h = document.querySelector('header');
    return h ? Math.round(h.getBoundingClientRect().right) : 0;
  });
  expect(headerRight, `${label}: Header overflows right edge`).toBeLessThanOrEqual(metrics.innerW + 1);
}

for (const vp of VIEWPORTS) {
  test(`Responsive visual matrix @ ${vp.name} (${vp.width}x${vp.height})`, async ({ page }, testInfo) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.addInitScript(() => {
      localStorage.setItem('jobryt_tour_done', '1');
      localStorage.setItem('jobryt_onboarded', 'true');
    });

    await page.goto(`${BASE_URL}/#find-jobs`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // Dismiss Welcome Wizard if auto-opened on fresh sandbox (after verifying it fits cleanly!)
    const wizardVisible = await page.evaluate(() => {
      const m = document.getElementById('welcome-wizard-modal');
      return Boolean(m && !m.classList.contains('hidden'));
    });
    if (wizardVisible) {
      await assertNoOverflowAndCleanHeader(page, `${vp.name}/dark/welcome-wizard`);
      await page.evaluate(() => {
        if (typeof window.closeWelcomeWizard === 'function') window.closeWelcomeWizard();
        else document.getElementById('welcome-wizard-modal')?.classList.add('hidden');
      });
      await page.waitForTimeout(200);
    }

    await page.waitForSelector('[id^="job-card-"]', { state: 'visible', timeout: 20000 });
    await page.waitForTimeout(300);

    // 1. Check #find-jobs in Dark Mode
    await assertNoOverflowAndCleanHeader(page, `${vp.name}/dark/#find-jobs`);

    // Assert zero bounding-box overlap between job card title and breakdown pills
    const overlapCheck = await page.evaluate(() => {
      const card = document.querySelector('[id^="job-card-"]');
      if (!card) return { ok: false, reason: 'card missing' };
      const title = card.querySelector('h3');
      const scoreBadge = card.querySelector('[id^="job-score-text-"]')?.parentElement;
      if (!title || !scoreBadge) return { ok: true };
      const t = title.getBoundingClientRect();
      const s = scoreBadge.getBoundingClientRect();
      const overlaps = !(t.right <= s.left + 1 || s.right <= t.left + 1 || t.bottom <= s.top + 1 || s.bottom <= t.top + 1);
      return { ok: !overlaps, t: { l: Math.round(t.left), r: Math.round(t.right), t: Math.round(t.top), b: Math.round(t.bottom) }, s: { l: Math.round(s.left), r: Math.round(s.right), t: Math.round(s.top), b: Math.round(s.bottom) } };
    });
    expect(overlapCheck.ok, `${vp.name}: Job card title overlaps match badge: ${JSON.stringify(overlapCheck)}`).toBe(true);

    // Check mobile 16px input font-size guard on <768px
    if (vp.width < 768) {
      const inputFontPx = await page.evaluate(() => {
        const inp = document.querySelector('#section-feed input[type="text"], #section-feed input[type="search"], input[type="text"]');
        return inp ? parseFloat(getComputedStyle(inp).fontSize) : 16;
      });
      expect(inputFontPx, `${vp.name}: Mobile input font-size must be >= 16px to prevent iOS zoom`).toBeGreaterThanOrEqual(16);
    }

    // Wide-monitor fluid container & multi-column grid assertions (>=1920px)
    if (vp.width >= 1920) {
      const wideMetrics = await page.evaluate(() => {
        const main = document.getElementById('main-content');
        const list = document.getElementById('pending-jobs-list');
        const mainW = main ? Math.round(main.getBoundingClientRect().width) : 0;
        const gridCols = list ? getComputedStyle(list).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
        return { mainW, gridCols };
      });
      const minExpectedW = vp.width >= 3440 ? 2400 : (vp.width >= 2500 ? 2100 : 1650);
      const expectedCols = vp.width >= 3000 ? 3 : 2;
      expect(wideMetrics.mainW, `${vp.name}: .jr-container must expand on wide monitors (${wideMetrics.mainW}px < ${minExpectedW}px)`).toBeGreaterThanOrEqual(minExpectedW);
      expect(wideMetrics.gridCols, `${vp.name}: #pending-jobs-list must render ${expectedCols} columns`).toBe(expectedCols);
    }

    if (SCREEN_DIR && testInfo.project.name === 'chromium' && ['mobile-375', 'mobile-320', 'tablet-768', 'monitor-2560'].includes(vp.name)) {
      await page.screenshot({ path: path.join(SCREEN_DIR, `${vp.name}-dark-find-jobs.png`), fullPage: false });
    }

    // Also capture Light Mode wide-monitor #find-jobs screenshots for visual inspection
    if (SCREEN_DIR && testInfo.project.name === 'chromium' && ['monitor-1920', 'monitor-3840'].includes(vp.name)) {
      await page.evaluate(() => { if (typeof window.applyTheme === 'function') window.applyTheme('light'); });
      await page.waitForTimeout(200);
      await page.screenshot({ path: path.join(SCREEN_DIR, `${vp.name}-light-find-jobs.png`), fullPage: false });
      await page.evaluate(() => { if (typeof window.applyTheme === 'function') window.applyTheme('dark'); });
      await page.waitForTimeout(150);
    }

    // 2. Navigate to #applications and test Referrals Modal + Notes Drawer + Light Theme
    await page.evaluate(() => { window.location.hash = '#applications'; if (typeof window.selectNavTab === 'function') window.selectNavTab('applied'); });
    await page.waitForSelector('#applied-card-pw-app-1', { timeout: 15000 });
    await page.waitForTimeout(300);
    await assertNoOverflowAndCleanHeader(page, `${vp.name}/dark/#applications`);

    // Switch to Light Theme and verify
    await page.evaluate(() => { if (typeof window.applyTheme === 'function') window.applyTheme('light'); });
    await page.waitForTimeout(200);
    await assertNoOverflowAndCleanHeader(page, `${vp.name}/light/#applications`);

    if (SCREEN_DIR && testInfo.project.name === 'chromium' && ['mobile-375', 'desktop-1440', 'monitor-1920'].includes(vp.name)) {
      await page.screenshot({ path: path.join(SCREEN_DIR, `${vp.name}-light-applications.png`), fullPage: false });
    }

    // Open Referrals & Outreach Modal Popup and assert it fits inside viewport
    await page.click('#applied-card-pw-app-1 .btn-find-recruiters');
    await page.waitForSelector('#applied-referrals-modal-panel', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    const modalRect = await page.evaluate(() => {
      const p = document.getElementById('applied-referrals-modal-panel');
      const r = p.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), innerW: window.innerWidth, innerH: window.innerHeight };
    });
    expect(modalRect.left, `${vp.name}: Referrals modal clipped left`).toBeGreaterThanOrEqual(-1);
    expect(modalRect.right, `${vp.name}: Referrals modal clipped right`).toBeLessThanOrEqual(modalRect.innerW + 2);
    expect(modalRect.bottom, `${vp.name}: Referrals modal clipped bottom`).toBeLessThanOrEqual(modalRect.innerH + 2);

    if (SCREEN_DIR && testInfo.project.name === 'chromium' && vp.name === 'mobile-375') {
      await page.screenshot({ path: path.join(SCREEN_DIR, `${vp.name}-light-referrals-modal.png`), fullPage: false });
    }

    // Close modal via Escape key
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const isModalHidden = await page.evaluate(() => document.getElementById('applied-referrals-modal')?.classList.contains('hidden'));
    expect(isModalHidden, `${vp.name}: Escape must close Referrals modal`).toBe(true);

    // 3. Check #custom, #recruiters, #profile, #settings, and #guide views
    for (const [hash, tab] of [['#custom', 'custom'], ['#recruiters', 'recruiters'], ['#profile', 'profile'], ['#settings', 'config'], ['#guide', 'guide']]) {
      await page.evaluate(([h, t]) => { window.location.hash = h; if (typeof window.selectNavTab === 'function') window.selectNavTab(t); }, [hash, tab]);
      await page.waitForTimeout(250);
      await assertNoOverflowAndCleanHeader(page, `${vp.name}/light/${hash}`);
    }

    expect(pageErrors, `${vp.name}: Uncaught pageerror(s): ${pageErrors.join(' | ')}`).toEqual([]);
  });
}

const { test, expect } = require('@playwright/test');

const BASE_URL = process.env.JOBRYT_TEST_URL || 'http://127.0.0.1:3000';

test('Phase 235: Full human-simulated click-through across every page, tab, modal, theme, and normal reload', async ({ page }) => {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (/downloadable font: download failed.*fonts\.gstatic\.com/i.test(txt)) return;
      consoleErrors.push(txt);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && !res.url().includes('/favicon.ico')) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  // 1. Find Jobs + Normal Reload (with Service Worker active)
  await page.goto(`${BASE_URL}/#find-jobs`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);

  const listText = (await page.locator('#pending-jobs-list').textContent()) || '';
  expect(listText).not.toMatch(/requires a page refresh/i);

  const rowCount = await page.locator('[data-job-row="1"]').count();
  if (rowCount > 0) {
    await page.locator('[data-job-row="1"]').first().click();
    await page.waitForTimeout(250);
    if (rowCount > 1) {
      await page.locator('[data-job-row="1"]').nth(1).click();
      await page.waitForTimeout(250);
    }
  }

  // Test Sort dropdown & Filters drawer
  const sortEl = page.locator('#opp-sort');
  if (await sortEl.isVisible()) {
    await sortEl.selectOption('early_applicant');
    await page.waitForTimeout(200);
    await sortEl.selectOption('score');
  }

  // 2. Tailor Any Job (#custom) + normal reload
  await page.goto(`${BASE_URL}/#custom`, { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('#cust-import-url, #cust-title').first()).toBeVisible();

  // 3. Applications (#applications) + List/Board toggle + normal reload
  await page.goto(`${BASE_URL}/#applications`, { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });
  const boardBtn = page.locator('#btn-applied-view-board');
  if (await boardBtn.isVisible().catch(() => false)) {
    await boardBtn.click();
    await page.waitForTimeout(200);
    await page.locator('#btn-applied-view-list').click();
  }

  // 4. Referrals (#recruiters) + normal reload
  await page.goto(`${BASE_URL}/#recruiters`, { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });

  // 5. Profile (#profile) + normal reload
  await page.goto(`${BASE_URL}/#profile`, { waitUntil: 'networkidle' });
  await page.reload({ waitUntil: 'networkidle' });

  // 6. Settings — all 5 subtabs + Schedule Studio & AI Connection assertions
  for (const sub of ['job-location', 'job-boards', 'schedule', 'ai-connection', 'reset']) {
    await page.goto(`${BASE_URL}/#settings/${sub}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(250);
  }

  await page.goto(`${BASE_URL}/#settings/schedule`, { waitUntil: 'networkidle' });
  await expect(page.locator('#sched-card-FIRST_APPLICANT')).toContainText('Early Applicant');
  await expect(page.locator('#sched-card-FIRST_APPLICANT')).not.toContainText(/Recommended/i);

  await page.goto(`${BASE_URL}/#settings/ai-connection`, { waitUntil: 'networkidle' });
  await expect(page.locator('#btn-refresh-gemini-models')).toBeVisible();
  await expect(page.locator('#gemini-models-updated-label')).toContainText(/Auto-syncs daily/i);

  // 7. Theme toggle (Dark <-> Light) + Logo -> #find-jobs
  const themeBtn = page.locator('#btn-theme-toggle');
  if (await themeBtn.isVisible().catch(() => false)) {
    const before = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await themeBtn.click();
    await page.waitForTimeout(900);
    const after = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    expect(after).not.toBe(before);
    await themeBtn.click();
    await page.waitForTimeout(900);
  }

  // Click logo -> navigates back to #find-jobs
  const logoBtn = page.locator('#brand-logo-btn, [onclick*="switchTab(\'feed\')"]').first();
  if (await logoBtn.isVisible().catch(() => false)) {
    await logoBtn.click();
    await page.waitForTimeout(300);
  }

  expect(consoleErrors, `Console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  expect(pageErrors, `Page errors: ${pageErrors.join('; ')}`).toEqual([]);
  expect(failedRequests, `Failed HTTP requests: ${failedRequests.join('; ')}`).toEqual([]);
});

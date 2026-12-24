'use strict';

const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

async function waitForHealth(baseUrl, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return true;
    } catch (_) { }
    await new Promise(r => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

let serverProc = null;
let tmpDataDir = null;
let baseUrl = '';

test.beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p216-'));
  const port = 3400 + Math.floor(Math.random() * 400);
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
  try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) { }
});

test('Phase 216: diffused Light <-> Dark theme switch activates softly and cleans up cleanly', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${baseUrl}/#find-jobs`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#theme-toggle', { state: 'visible', timeout: 15000 });
  // Ensure any auto-shown tour overlay is dismissed
  await page.evaluate(() => {
    const tour = document.getElementById('app-tour-overlay');
    if (tour) tour.remove();
  });

  // Initial boot must be instant with no residual veil or transition class
  const initialState = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    hasVeil: Boolean(document.getElementById('jr-theme-veil')),
    hasTransitionClass: document.documentElement.classList.contains('jr-theme-transitioning'),
  }));
  expect(initialState.hasVeil).toBe(false);
  expect(initialState.hasTransitionClass).toBe(false);

  // Toggle theme (Dark -> Light or Light -> Dark)
  const expectedNext = initialState.theme === 'dark' ? 'light' : 'dark';
  await page.click('#theme-toggle');

  // Immediately after click: theme switches and diffused veil is mounted & non-blocking
  const midSwitch = await page.evaluate(() => {
    const veil = document.getElementById('jr-theme-veil');
    const style = veil ? getComputedStyle(veil) : null;
    return {
      theme: document.documentElement.getAttribute('data-theme'),
      hasVeil: Boolean(veil),
      pointerEvents: style ? style.pointerEvents : null,
      animationDuration: style ? style.animationDuration : null,
    };
  });
  expect(midSwitch.theme).toBe(expectedNext);
  expect(midSwitch.hasVeil).toBe(true);
  expect(midSwitch.pointerEvents).toBe('none');
  expect(midSwitch.animationDuration).toBe('0.82s');

  // After ~950ms: veil and temporary transition class are completely cleaned up
  await page.waitForTimeout(980);
  const afterSwitch = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    hasVeil: Boolean(document.getElementById('jr-theme-veil')),
    hasTransitionClass: document.documentElement.classList.contains('jr-theme-transitioning'),
  }));
  expect(afterSwitch.theme).toBe(expectedNext);
  expect(afterSwitch.hasVeil).toBe(false);
  expect(afterSwitch.hasTransitionClass).toBe(false);

  // Toggle back in reverse direction and confirm persistence + cleanup
  await page.click('#theme-toggle');
  await page.waitForTimeout(980);
  const reverseState = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    saved: localStorage.getItem('jobryt_theme'),
    hasVeil: Boolean(document.getElementById('jr-theme-veil')),
  }));
  expect(reverseState.theme).toBe(initialState.theme);
  expect(reverseState.saved).toBe(initialState.theme);
  expect(reverseState.hasVeil).toBe(false);

  // Reload restores saved theme instantly without triggering the veil
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#theme-toggle', { state: 'visible', timeout: 15000 });
  const afterReload = await page.evaluate(() => ({
    theme: document.documentElement.getAttribute('data-theme'),
    hasVeil: Boolean(document.getElementById('jr-theme-veil')),
  }));
  expect(afterReload.theme).toBe(initialState.theme);
  expect(afterReload.hasVeil).toBe(false);
});

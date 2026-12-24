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
    } catch (_) {}
    await new Promise(r => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

let serverProc = null;
let tmpDataDir = null;
let baseUrl = '';

test.beforeAll(async () => {
  tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p218-e2e-'));
  const port = 3500 + Math.floor(Math.random() * 400);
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

test('Phase 218: JobrytAlerts boot hydration, running->complete, scheduled-scan, reload dedup & zero-match silence', async ({ page }) => {
  // 1. Persist opt-in alerts directly via API before visiting the app
  const saveRes = await fetch(`${baseUrl}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      notifications: { sound_enabled: true, browser_push_enabled: true, only_if_matches: true }
    })
  });
  expect(saveRes.ok).toBe(true);

  // Verify /api/pipeline/status exposes canonical top-level scanId key
  const statusJson = await (await fetch(`${baseUrl}/api/pipeline/status`)).json();
  expect('scanId' in statusJson).toBe(true);

  await page.addInitScript(() => {
    localStorage.setItem('jobryt_tour_done', '1');
    localStorage.setItem('jobryt_onboarded', 'true');
    localStorage.removeItem('jobryt_notification_prefs');
    localStorage.removeItem('jobryt_last_alerted_scan_id');

    // Spy on AudioContext oscillator starts & Notification creations
    window.__soundCalls = 0;
    window.__notifCalls = [];

    const OrigAudioCtx = window.AudioContext || window.webkitAudioContext;
    if (OrigAudioCtx) {
      window.AudioContext = class SpyAudioContext extends OrigAudioCtx {
        createOscillator() {
          const osc = super.createOscillator();
          const origStart = osc.start.bind(osc);
          osc.start = (...args) => {
            window.__soundCalls += 1;
            return origStart(...args);
          };
          return osc;
        }
      };
    }

    window.Notification = class SpyNotification {
      static get permission() { return 'granted'; }
      static async requestPermission() { return 'granted'; }
      constructor(title, opts) {
        window.__notifCalls.push({ title, body: opts?.body || '', via: 'window' });
      }
      close() {}
    };

    if (typeof ServiceWorkerRegistration !== 'undefined') {
      ServiceWorkerRegistration.prototype.showNotification = async function (title, opts) {
        window.__notifCalls.push({ title, body: opts?.body || '', via: 'sw' });
      };
    }
    if (navigator.serviceWorker) {
      Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
        configurable: true,
        value: async () => null
      });
    }
  });

  // 2. Navigate directly to #find-jobs (NEVER opening #settings!)
  await page.goto(`${baseUrl}/#find-jobs`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#nav-brand-logo', { state: 'visible', timeout: 15000 });

  // Assert JobrytAlerts hydrated immediately at boot from #jobryt-boot-data
  const bootPrefs = await page.evaluate(() => window.JobrytAlerts.getPrefs());
  expect(bootPrefs).toEqual({
    sound_enabled: true,
    browser_push_enabled: true,
    only_if_matches: true
  });
  expect(await page.evaluate(() => window.JobrytAlerts.hasAnyEnabled())).toBe(true);

  // 3. Scenario A: Scan was running on boot (wasRunning: true, no stored key yet) -> completes!
  //    MUST fire sound + browser notification (must NOT be swallowed as historical!)
  const outcomeA = await page.evaluate(() => {
    window.__soundCalls = 0;
    window.__notifCalls = [];
    return window.JobrytAlerts.onScanStatus(
      { scanId: 'scan_live_001', status: 'completed', stats: { qualifiedCount: 5, totalFetched: 120 } },
      { wasRunning: true }
    );
  });
  expect(outcomeA.isNewCompletion).toBe(true);
  expect(outcomeA.alerted).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__soundCalls), { timeout: 3000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => page.evaluate(() => window.__notifCalls.length), { timeout: 3000 }).toBe(1);

  // 4. Scenario B: Same scanId polled again -> MUST NOT double-alert
  const outcomeDup = await page.evaluate(async () => {
    window.__soundCalls = 0;
    window.__notifCalls = [];
    const res = window.JobrytAlerts.onScanStatus(
      { scanId: 'scan_live_001', status: 'completed', stats: { qualifiedCount: 5, totalFetched: 120 } },
      { wasRunning: false }
    );
    await new Promise(r => setTimeout(r, 50));
    return { res, sounds: window.__soundCalls, notifs: window.__notifCalls.length };
  });
  expect(outcomeDup.res.isNewCompletion).toBe(false);
  expect(outcomeDup.sounds).toBe(0);
  expect(outcomeDup.notifs).toBe(0);

  // 5. Scenario C: New background scheduled scan completes with new scanId -> MUST alert once
  const outcomeCron = await page.evaluate(() => {
    window.__soundCalls = 0;
    window.__notifCalls = [];
    return window.JobrytAlerts.onScanStatus(
      { scanId: 'scan_cron_002', status: 'completed', stats: { qualifiedCount: 8, totalFetched: 500 } },
      { wasRunning: false }
    );
  });
  expect(outcomeCron.isNewCompletion).toBe(true);
  expect(outcomeCron.alerted).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__soundCalls), { timeout: 3000 }).toBeGreaterThanOrEqual(2);
  await expect.poll(() => page.evaluate(() => window.__notifCalls.length), { timeout: 3000 }).toBe(1);
  const cronTitle = await page.evaluate(() => window.__notifCalls[0]?.title || '');
  expect(cronTitle).toContain('8 new matches');

  // 6. Scenario D: only_if_matches: true + qualifiedCount: 0 -> MUST stay quiet
  const outcomeZero = await page.evaluate(async () => {
    window.__soundCalls = 0;
    window.__notifCalls = [];
    const res = window.JobrytAlerts.onScanStatus(
      { scanId: 'scan_cron_003', status: 'completed', stats: { qualifiedCount: 0, totalFetched: 200 } },
      { wasRunning: false }
    );
    await new Promise(r => setTimeout(r, 50));
    return { res, sounds: window.__soundCalls, notifs: window.__notifCalls.length };
  });
  expect(outcomeZero.res.isNewCompletion).toBe(true);
  expect(outcomeZero.res.alerted).toBe(false);
  expect(outcomeZero.sounds).toBe(0);
  expect(outcomeZero.notifs).toBe(0);

  // 7. Verify clean cron_description saved when choosing FIRST_APPLICANT
  await page.goto(`${baseUrl}/#settings/schedule`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#sched-card-FIRST_APPLICANT', { state: 'visible', timeout: 15000 });
  await page.click('#sched-card-FIRST_APPLICANT');
  await expect.poll(
    () => page.evaluate(() => fetch('/api/scheduler').then(r => r.json()).then(d => d.preset)),
    { timeout: 6000 }
  ).toBe('FIRST_APPLICANT');
  const sched = await page.evaluate(async () => (await fetch('/api/scheduler')).json());
  expect(sched.preset).toBe('FIRST_APPLICANT');
  expect(sched.description).toContain('First Applicant');
});

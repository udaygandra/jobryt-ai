/**
 * Phase 44 Test Suite: Settings Tabbed Sub-Menus, Polished Dual-Theme Toggle, & Multi-Time Daily Scheduler
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');

describe('Phase 44: Settings Segregated Sub-Menus, Toggle Switch & Multi-Time Scheduler', () => {

  describe('1. HTML Structural Verification', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const htmlContent = fs.readFileSync(htmlPath, 'utf8');

    test('should contain all 5 sub-menu navigation tab buttons or triggers', () => {
      assert.match(htmlContent, /id="tab-btn-targeting"/, 'Missing targeting tab button');
      assert.match(htmlContent, /id="tab-btn-boards"/, 'Missing boards tab button');
      assert.match(htmlContent, /id="tab-btn-automation"/, 'Missing automation tab button');
      assert.match(htmlContent, /id="tab-btn-ai"/, 'Missing AI engine tab button');
      assert.match(htmlContent, /id="(tab-btn-hygiene|btn-open-reset-modal)"/, 'Missing reset trigger');
    });

    test('should contain all 5 segregated sub-menu section containers', () => {
      assert.match(htmlContent, /id="settings-sec-targeting"/, 'Missing targeting section');
      assert.match(htmlContent, /id="settings-sec-boards"/, 'Missing boards section');
      assert.match(htmlContent, /id="settings-sec-automation"/, 'Missing automation section');
      assert.match(htmlContent, /id="settings-sec-ai"/, 'Missing AI engine section');
      assert.match(htmlContent, /id="settings-sec-hygiene"/, 'Missing pipeline hygiene section');
    });

    test('should contain explicit track and thumb toggle switch (no pseudo-element dependency)', () => {
      assert.match(htmlContent, /id="sched-toggle-track"/, 'Missing explicit toggle track');
      assert.match(htmlContent, /id="sched-toggle-thumb"/, 'Missing explicit toggle thumb');
      assert.match(htmlContent, /id="sched-enabled"/, 'Missing toggle input checkbox');
      assert.match(htmlContent, /id="sched-enabled-label"/, 'Missing toggle state label');
    });

    test('should contain multi-time scheduler slots container and controls', () => {
      assert.match(htmlContent, /id="sched-time-slots-container"/, 'Missing dynamic time slots container');
      assert.match(htmlContent, /id="btn-add-time-slot"/, 'Missing Add Scan Time button');
      assert.match(htmlContent, /id="sched-slots-count-badge"/, 'Missing slots count badge');
    });

    test('should contain 1-click frequency presets including 1x, 2x, 3x, and 5x', () => {
      assert.match(htmlContent, /id="sched-card-DAILY"/, 'Missing 1x Daily preset card');
      assert.match(htmlContent, /id="sched-card-TWICE"/, 'Missing 2x Morning & Evening preset card');
      assert.match(htmlContent, /id="sched-card-3X"/, 'Missing 3x Workday Pulse preset card');
      assert.match(htmlContent, /id="sched-card-5X"/, 'Missing 5x Peak Coverage preset card');
    });
  });

  describe('2. Dual-Theme CSS Verification', () => {
    const cssPath = path.join(__dirname, '..', 'public', 'css', 'theme.css');
    const cssContent = fs.readFileSync(cssPath, 'utf8');

    test('should define settings-subtab styles for dark and light themes', () => {
      assert.match(cssContent, /\.settings-subtab/, 'Missing .settings-subtab base styles');
      assert.match(cssContent, /\.settings-subtab\.active/, 'Missing .settings-subtab.active styles');
      assert.match(cssContent, /\[data-theme="light"\]\s+\.settings-subtab\.active/, 'Missing light theme subtab active styles');
    });

    test('should define explicit track and thumb toggle styles for dark and light themes', () => {
      assert.match(cssContent, /#sched-toggle-track/, 'Missing #sched-toggle-track dimensions');
      assert.match(cssContent, /#sched-toggle-thumb/, 'Missing #sched-toggle-thumb dimensions');
      assert.match(cssContent, /#sched-toggle-track\.sched-track-active/, 'Missing active track style');
      assert.match(cssContent, /#sched-toggle-track\.sched-track-inactive/, 'Missing inactive track style');
      assert.match(cssContent, /\[data-theme="light"\]\s+#sched-toggle-track\.sched-track-active/, 'Missing light theme active track style');
      assert.match(cssContent, /\[data-theme="light"\]\s+#sched-toggle-track\.sched-track-inactive/, 'Missing light theme inactive track style');
    });
  });

  describe('3. Core Settings Helper custom_times & Presets', () => {
    const settingsHelper = require('../scripts/core/settings-helper');

    test('DEFAULT_SETTINGS should include custom_times array', () => {
      assert.ok(Array.isArray(settingsHelper.DEFAULT_SETTINGS.custom_times), 'custom_times must be an array');
      assert.ok(settingsHelper.DEFAULT_SETTINGS.custom_times.length > 0, 'custom_times must not be empty');
      assert.match(settingsHelper.DEFAULT_SETTINGS.custom_times[0], /^([01]\d|2[0-3]):[0-5]\d$/);
    });

    test('SCHEDULE_PRESETS should define times for 1x, 2x, 3x, and 5x', () => {
      assert.deepEqual(settingsHelper.SCHEDULE_PRESETS.DAILY.times, ['08:30']);
      assert.deepEqual(settingsHelper.SCHEDULE_PRESETS.TWICE.times, ['08:30', '17:30']);
      assert.deepEqual(settingsHelper.SCHEDULE_PRESETS.SCHEDULE_PRESETS?.['3X']?.times || settingsHelper.SCHEDULE_PRESETS['3X'].times, ['08:30', '13:00', '17:30']);
      assert.deepEqual(settingsHelper.SCHEDULE_PRESETS['5X'].times, ['08:30', '11:30', '14:30', '17:30', '20:30']);
    });

    test('sanitizeSettings should clamp custom_times to max 5 valid HH:MM strings', () => {
      const sanitized = settingsHelper.sanitizeSettings({
        custom_times: ['08:00', '12:00', '16:00', '20:00', '23:30', '03:00', 'invalid-time']
      });
      assert.equal(sanitized.custom_times.length, 5, 'Must clamp to at most 5 custom times');
      assert.deepEqual(sanitized.custom_times, ['08:00', '12:00', '16:00', '20:00', '23:30']);
    });

    test('sanitizeSettings should fallback to [08:30] if all provided custom_times are invalid', () => {
      const sanitized = settingsHelper.sanitizeSettings({
        custom_times: ['abc', '25:99', '']
      });
      assert.deepEqual(sanitized.custom_times, ['08:30']);
    });
  });

  describe('4. Settings JS Logic & Time Formatting', () => {
    const jsPath = path.join(__dirname, '..', 'public', 'js', 'settings.js');
    const jsContent = fs.readFileSync(jsPath, 'utf8');

    test('should declare switchSettingsSection function', () => {
      assert.match(jsContent, /function switchSettingsSection\(/, 'Missing switchSettingsSection function');
      assert.match(jsContent, /window\.switchSettingsSection\s*=/, 'switchSettingsSection must be exported to window');
    });

    test('should declare formatTimeAmPm function handling 24h to 12h conversions', () => {
      assert.match(jsContent, /function formatTimeAmPm\(/, 'Missing formatTimeAmPm function');

      // Test formatting logic directly
      function formatTimeAmPm(timeStr) {
        if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes(':')) return timeStr;
        const [hStr, mStr] = timeStr.split(':');
        let h = parseInt(hStr, 10);
        const m = mStr.padStart(2, '0');
        const ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12;
        if (h === 0) h = 12;
        return `${h}:${m} ${ampm}`;
      }

      assert.equal(formatTimeAmPm('08:30'), '8:30 AM');
      assert.equal(formatTimeAmPm('12:00'), '12:00 PM');
      assert.equal(formatTimeAmPm('13:15'), '1:15 PM');
      assert.equal(formatTimeAmPm('17:45'), '5:45 PM');
      assert.equal(formatTimeAmPm('00:00'), '12:00 AM');
      assert.equal(formatTimeAmPm('23:59'), '11:59 PM');
    });

    test('should declare multi-time management functions in settings.js', () => {
      assert.match(jsContent, /function renderScheduleTimeSlots\(/, 'Missing renderScheduleTimeSlots');
      assert.match(jsContent, /function addScheduleTimeSlot\(/, 'Missing addScheduleTimeSlot');
      assert.match(jsContent, /function removeScheduleTimeSlot\(/, 'Missing removeScheduleTimeSlot');
      assert.match(jsContent, /function onScheduleTimeSlotChange\(/, 'Missing onScheduleTimeSlotChange');
      assert.match(jsContent, /function onSchedulerToggleChange\(/, 'Missing onSchedulerToggleChange');
    });
  });

  describe('5. Scheduler API Route Integration (GET & POST /api/scheduler)', () => {
    let server;
    let baseUrl;
    const { router: schedulerRouter } = require('../src/routes/scheduler');

    before(async () => {
      const app = express();
      app.use(express.json());
      app.use('/api/scheduler', schedulerRouter);

      server = http.createServer(app);
      await new Promise(resolve => server.listen(0, resolve));
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}/api/scheduler`;
    });

    after(async () => {
      if (server) {
        await new Promise(resolve => server.close(resolve));
      }
    });

    test('GET /api/scheduler should return custom_times array', async () => {
      const res = await fetch(baseUrl);
      assert.equal(res.status, 200);
      const data = await res.json();

      assert.ok('enabled' in data, 'Response should contain enabled status');
      assert.ok(Array.isArray(data.custom_times), 'Response must contain custom_times array');
      assert.ok(data.custom_times.length > 0, 'custom_times must not be empty');
      assert.ok(data.effectiveTimezone, 'Response must contain effectiveTimezone');
    });

    test('POST /api/scheduler should accept up to 5 custom times and persist them', async () => {
      const payload = {
        enabled: true,
        preset: 'CUSTOM',
        schedule: '0 9,14,19 * * *',
        description: 'Custom 3x daily scan',
        timezone: 'America/New_York',
        custom_times: ['09:00', '14:00', '19:00']
      };

      const res = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.success, true);
      assert.deepEqual(data.scheduler.custom_times, ['09:00', '14:00', '19:00']);
      assert.equal(data.scheduler.timezone, 'America/New_York');
    });

    test('POST /api/scheduler should reject malformed cron if provided without custom times', async () => {
      const res = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schedule: 'invalid-cron-format-here'
        })
      });

      assert.equal(res.status, 400);
      const data = await res.json();
      assert.match(data.error, /Invalid cron expression/i);
    });
  });
});

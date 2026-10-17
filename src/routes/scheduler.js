/**
 * src/routes/scheduler.js — Native Background Cron Scheduler
 * Configures and manages autonomous job scanning without n8n or external services.
 */

const express = require('express');
const router = express.Router();
const cron = require('node-cron');
const settingsHelper = require('../../scripts/core/settings-helper');

let activeCronJob = null;
let pipelineScanHandler = null;

const schedulerState = {
  enabled: true,
  preset: 'DAILY',
  schedule: '30 8 * * *',
  description: 'Daily Morning Sweep (8:30 AM)',
  timezone: 'AUTO',
  isRunning: false,
  lastRun: null,
  lastRunStatus: null,
  lastRunQualifiedCount: 0
};

function getEffectiveTimezone() {
  if (schedulerState.timezone && schedulerState.timezone !== 'AUTO') {
    return schedulerState.timezone;
  }
  try {
    const { getSettings } = require('../../scripts/core/settings-helper');
    const settings = getSettings();
    if (settings.timezone && settings.timezone !== 'AUTO') return settings.timezone;
    const { detectCandidateTimezone } = require('../../scripts/core/geo-helper');
    const { getMasterProfile } = require('../../scripts/core/profile-helper');
    const profile = getMasterProfile();
    return detectCandidateTimezone(profile) || 'UTC';
  } catch (_) {
    return 'UTC';
  }
}

function applyCronSchedule() {
  if (activeCronJob) {
    activeCronJob.stop();
    activeCronJob = null;
  }

  if (!schedulerState.enabled || !schedulerState.schedule) {
    console.log('⏰ [Scheduler] Background Cron is currently DISABLED.');
    return;
  }

  if (!cron.validate(schedulerState.schedule)) {
    console.error(`❌ [Scheduler] Invalid cron expression: "${schedulerState.schedule}"`);
    return;
  }

  const effectiveTz = getEffectiveTimezone();
  const cronOptions = {};
  if (effectiveTz && effectiveTz !== 'AUTO') {
    cronOptions.timezone = effectiveTz;
  }

  activeCronJob = cron.schedule(schedulerState.schedule, async () => {
    if (schedulerState.isRunning) {
      console.log('⏰ [Scheduler] Previous scan still running, skipping tick.');
      return;
    }
    schedulerState.isRunning = true;
    schedulerState.lastRun = new Date().toISOString();
    console.log(`⏰ [Scheduler] Running automated background scan (${schedulerState.schedule}) [Timezone: ${effectiveTz}]...`);
    try {
      if (typeof pipelineScanHandler === 'function') {
        const result = await pipelineScanHandler({ source: 'cron' });
        schedulerState.lastRunStatus = 'success';
        schedulerState.lastRunQualifiedCount = result.stats?.qualifiedCount || 0;
        console.log(`✅ [Scheduler] Scan complete. Found ${schedulerState.lastRunQualifiedCount} qualified opportunities.`);
      }
    } catch (err) {
      schedulerState.lastRunStatus = `error: ${err.message}`;
      console.error('❌ [Scheduler] Scan failed:', err.message);
    } finally {
      schedulerState.isRunning = false;
    }
  }, cronOptions);

  console.log(`⏰ [Scheduler] Background Cron active: "${schedulerState.schedule}" (${schedulerState.description}) [TZ: ${effectiveTz}]`);
}

function initCronScheduler(scanFn) {
  if (typeof scanFn === 'function') {
    pipelineScanHandler = scanFn;
  }
  try {
    const settings = settingsHelper.getSettings();
    const isEnabled = settings.cron_enabled !== undefined ? Boolean(settings.cron_enabled) : true;
    const schedule = settings.cron_schedule || '30 8 * * *';
    const description = settings.cron_description || 'Daily Morning Sweep (8:30 AM)';
    const preset = settings.cron_preset || 'DAILY';
    const timezone = settings.timezone || 'AUTO';

    schedulerState.enabled = isEnabled;
    schedulerState.schedule = schedule;
    schedulerState.description = description;
    schedulerState.preset = preset;
    schedulerState.timezone = timezone;

    applyCronSchedule();
  } catch (err) {
    console.warn('[Scheduler] Init warning:', err.message);
  }
}

// GET /api/scheduler
router.get('/', (req, res) => {
  res.json({
    ...schedulerState,
    effectiveTimezone: getEffectiveTimezone(),
    presets: settingsHelper.SCHEDULE_PRESETS
  });
});

// POST /api/scheduler
router.post('/', (req, res) => {
  try {
    const { enabled, preset, schedule, description, timezone } = req.body;
    if (schedule && !cron.validate(schedule)) {
      return res.status(400).json({ error: `Invalid cron expression format: ${schedule}` });
    }

    const updated = settingsHelper.updateSettings({
      cron_enabled: enabled !== undefined ? Boolean(enabled) : schedulerState.enabled,
      cron_schedule: schedule || schedulerState.schedule,
      cron_description: description || schedulerState.description,
      cron_preset: preset || schedulerState.preset,
      timezone: timezone || schedulerState.timezone || 'AUTO'
    });

    schedulerState.enabled = updated.cron_enabled;
    schedulerState.schedule = updated.cron_schedule;
    schedulerState.description = updated.cron_description;
    schedulerState.preset = updated.cron_preset;
    schedulerState.timezone = updated.timezone || 'AUTO';

    applyCronSchedule();

    res.json({
      success: true,
      message: 'Background scheduler settings saved.',
      scheduler: {
        ...schedulerState,
        effectiveTimezone: getEffectiveTimezone(),
        presets: settingsHelper.SCHEDULE_PRESETS
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/scheduler/trigger
router.post('/trigger', async (req, res) => {
  if (schedulerState.isRunning) {
    return res.status(409).json({ error: 'A background scan is already in progress' });
  }
  schedulerState.isRunning = true;
  schedulerState.lastRun = new Date().toISOString();
  try {
    if (typeof pipelineScanHandler === 'function') {
      const result = await pipelineScanHandler({ source: 'manual-trigger' });
      schedulerState.lastRunStatus = 'success';
      schedulerState.lastRunQualifiedCount = result.stats?.qualifiedCount || 0;
      res.json({ success: true, result });
    } else {
      schedulerState.lastRunStatus = 'error: pipeline handler not initialized';
      res.status(500).json({ error: 'Pipeline scan handler not initialized' });
    }
  } catch (err) {
    schedulerState.lastRunStatus = `error: ${err.message}`;
    res.status(500).json({ error: err.message });
  } finally {
    schedulerState.isRunning = false;
  }
});

module.exports = { router, initCronScheduler, schedulerState };

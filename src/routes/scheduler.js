/**
 * src/routes/scheduler.js — Native Background Cron Scheduler
 * Configures and manages autonomous job scanning without n8n or external services.
 */

const express = require('express');
const router = express.Router();
const cron = require('node-cron');
const settingsHelper = require('../../scripts/core/settings-helper');

let activeCronJobs = [];
let pipelineScanHandler = null;

const schedulerState = {
  enabled: true,
  preset: 'DAILY',
  schedule: '30 8 * * *',
  custom_times: ['08:30'],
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

async function runScheduledScan(triggerLabel, effectiveTz) {
  if (schedulerState.isRunning) {
    console.log('⏰ [Scheduler] Previous scan still running, skipping tick.');
    return;
  }
  schedulerState.isRunning = true;
  schedulerState.lastRun = new Date().toISOString();
  console.log(`⏰ [Scheduler] Running automated background scan (${triggerLabel}) [Timezone: ${effectiveTz}]...`);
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
}

function applyCronSchedule() {
  // Clear any existing registered cron jobs
  activeCronJobs.forEach(job => {
    try { job.stop(); } catch (_) {}
  });
  activeCronJobs = [];

  if (!schedulerState.enabled) {
    console.log('⏰ [Scheduler] Background Cron is currently DISABLED.');
    return;
  }

  const effectiveTz = getEffectiveTimezone();
  const cronOptions = {};
  if (effectiveTz && effectiveTz !== 'AUTO') {
    cronOptions.timezone = effectiveTz;
  }

  // If custom times are specified, schedule a job for each custom time (up to 5 times/day)
  if (Array.isArray(schedulerState.custom_times) && schedulerState.custom_times.length > 0) {
    const validTimes = schedulerState.custom_times
      .filter(t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.trim()))
      .slice(0, 5);

    if (validTimes.length > 0) {
      validTimes.forEach(t => {
        const [hhStr, mmStr] = t.split(':');
        const hh = parseInt(hhStr, 10);
        const mm = parseInt(mmStr, 10);
        const cronExpr = `${mm} ${hh} * * *`;
        if (cron.validate(cronExpr)) {
          const job = cron.schedule(cronExpr, () => {
            runScheduledScan(`${t} (${cronExpr})`, effectiveTz);
          }, cronOptions);
          activeCronJobs.push(job);
        }
      });
      console.log(`⏰ [Scheduler] Active daily scan times [${validTimes.join(', ')}] (${activeCronJobs.length} jobs) [TZ: ${effectiveTz}]`);
      return;
    }
  }

  // Fallback to raw cron schedule expression
  if (schedulerState.schedule && cron.validate(schedulerState.schedule)) {
    const job = cron.schedule(schedulerState.schedule, () => {
      runScheduledScan(schedulerState.schedule, effectiveTz);
    }, cronOptions);
    activeCronJobs.push(job);
    console.log(`⏰ [Scheduler] Background Cron active: "${schedulerState.schedule}" (${schedulerState.description}) [TZ: ${effectiveTz}]`);
  } else {
    console.error(`❌ [Scheduler] Invalid cron expression: "${schedulerState.schedule}"`);
  }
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
    const custom_times = Array.isArray(settings.custom_times) ? settings.custom_times : ['08:30'];

    schedulerState.enabled = isEnabled;
    schedulerState.schedule = schedule;
    schedulerState.description = description;
    schedulerState.preset = preset;
    schedulerState.timezone = timezone;
    schedulerState.custom_times = custom_times;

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
    const { enabled, preset, schedule, description, timezone, custom_times } = req.body;
    if (schedule && !cron.validate(schedule)) {
      return res.status(400).json({ error: `Invalid cron expression format: ${schedule}` });
    }

    let sanitizedTimes = schedulerState.custom_times;
    if (Array.isArray(custom_times)) {
      sanitizedTimes = custom_times
        .filter(t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.trim()))
        .map(t => t.trim())
        .slice(0, 5);
      if (sanitizedTimes.length === 0) sanitizedTimes = ['08:30'];
    }

    const updated = settingsHelper.updateSettings({
      cron_enabled: enabled !== undefined ? Boolean(enabled) : schedulerState.enabled,
      cron_schedule: schedule || schedulerState.schedule,
      cron_description: description || schedulerState.description,
      cron_preset: preset || schedulerState.preset,
      timezone: timezone || schedulerState.timezone || 'AUTO',
      custom_times: sanitizedTimes
    });

    schedulerState.enabled = updated.cron_enabled;
    schedulerState.schedule = updated.cron_schedule;
    schedulerState.description = updated.cron_description;
    schedulerState.preset = updated.cron_preset;
    schedulerState.timezone = updated.timezone || 'AUTO';
    schedulerState.custom_times = updated.custom_times || sanitizedTimes;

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

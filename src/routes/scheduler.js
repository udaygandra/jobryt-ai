/**
 * src/routes/scheduler.js — Native Background Cron Scheduler
 * Configures and manages autonomous job scanning with multi-country timezone auto-detection,
 * true interval preset support (e.g. every 4 hours), persisted run telemetry, and live next-run computation.
 */

const express = require('express');
const router = express.Router();
const cron = require('node-cron');
const settingsHelper = require('../../scripts/core/settings-helper');

let activeCronJobs = [];
let activeCronExpressions = [];
let pipelineScanHandler = null;

const INTERVAL_PRESETS = new Set(['FIRST_APPLICANT', '4H', 'HOURLY', 'WEEKDAYS']);

const schedulerState = {
  enabled: true,
  preset: '5X',
  schedule: '30 8,11,14,17,20 * * *',
  custom_times: ['08:30', '11:30', '14:30', '17:30', '20:30'],
  description: '5 times daily (8:30 AM, 11:30 AM, 2:30 PM, 5:30 PM, 8:30 PM)',
  timezone: 'AUTO',
  timezoneExplicit: false,
  isRunning: false,
  lastRun: null,
  lastRunStatus: null,
  lastRunQualifiedCount: 0,
  lastTrigger: null
};

function getEffectiveTimezone() {
  try {
    const settings = settingsHelper.getSettings();
    const configuredTz = String(schedulerState.timezone || settings.timezone || 'AUTO').trim();
    const isExplicit = Boolean(schedulerState.timezoneExplicit || settings.timezone_explicit);

    // Respect explicit user-selected timezone; otherwise auto-detect dynamically from candidate geography
    if (isExplicit && configuredTz && configuredTz !== 'AUTO') {
      return configuredTz;
    }

    const { detectCandidateTimezone } = require('../../scripts/core/geo-helper');
    const { getMasterProfile } = require('./profile');
    const profile = (typeof getMasterProfile === 'function' ? getMasterProfile() : {}) || {};
    const mergedGeoProfile = {
      ...profile,
      country_scope: (settings.country_scope && settings.country_scope !== 'AUTO')
        ? settings.country_scope
        : profile.country_scope,
      locations: (Array.isArray(settings.locations) && settings.locations.length > 0)
        ? settings.locations
        : (Array.isArray(settings.target_locations) && settings.target_locations.length > 0
          ? settings.target_locations
          : profile.locations)
    };
    const detected = detectCandidateTimezone(mergedGeoProfile);
    if (detected && detected !== 'UTC') return detected;
    if (configuredTz && configuredTz !== 'AUTO') return configuredTz;
    return detected || 'UTC';
  } catch (_) {
    return schedulerState.timezone && schedulerState.timezone !== 'AUTO' ? schedulerState.timezone : 'UTC';
  }
}

function isIntervalSchedule(preset, schedule) {
  const p = String(preset || '').toUpperCase();
  const s = String(schedule || '').trim();
  if (INTERVAL_PRESETS.has(p)) return true;
  if (s.includes('*/') || /1-5$/.test(s)) return true;
  return false;
}

function computeNextRunAt(effectiveTz) {
  if (!schedulerState.enabled || activeCronExpressions.length === 0) {
    return { nextRunAt: null, nextRunLocal: 'Paused' };
  }
  const now = new Date();
  const tz = effectiveTz || 'UTC';

  try {
    // Get current local wall-clock parts in effectiveTz
    const partsFmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const WEEKDAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const getParts = (d) => {
      const map = {};
      for (const p of partsFmt.formatToParts(d)) map[p.type] = p.value;
      return {
        weekday: WEEKDAY_MAP[map.weekday] ?? 1,
        hour: Number(map.hour === '24' ? 0 : map.hour),
        minute: Number(map.minute)
      };
    };

    const cur = getParts(now);
    const curMinOfDay = cur.hour * 60 + cur.minute;
    let bestDeltaMin = Infinity;

    if (isIntervalSchedule(schedulerState.preset, schedulerState.schedule)) {
      const sched = String(schedulerState.schedule || '').trim();
      const bizMinStepMatch = sched.match(/^\*\/(\d+)\s+(\d+)-(\d+)\s+\*\s+\*\s+1-5$/);
      const stepMatch = sched.match(/^(\d+)\s+\*\/(\d+)\s+\*\s+\*\s+\*$/);
      if (bizMinStepMatch) {
        const minStep = Math.max(5, Number(bizMinStepMatch[1]));
        const startHr = Number(bizMinStepMatch[2]);
        const endHr = Number(bizMinStepMatch[3]);
        for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
          const wd = (cur.weekday + dayOffset) % 7;
          if (wd === 0 || wd === 6) continue; // Mon-Fri only
          for (let h = startHr; h <= endHr; h++) {
            for (let m = 0; m < 60; m += minStep) {
              const delta = (dayOffset * 1440) + (h * 60 + m) - curMinOfDay;
              if (delta > 0 && delta < bestDeltaMin) {
                bestDeltaMin = delta;
              }
            }
          }
          if (Number.isFinite(bestDeltaMin)) break;
        }
      } else if (stepMatch) {
        const targetMin = Number(stepMatch[1]);
        const stepHrs = Math.max(1, Number(stepMatch[2]));
        for (let h = 0; h < 24; h += stepHrs) {
          let delta = (h * 60 + targetMin) - curMinOfDay;
          if (delta <= 0) delta += 1440;
          if (delta < bestDeltaMin) bestDeltaMin = delta;
        }
      } else if (sched === '0 * * * *') {
        bestDeltaMin = 60 - cur.minute;
      } else {
        bestDeltaMin = 60;
      }
    } else {
      const times = Array.isArray(schedulerState.custom_times) && schedulerState.custom_times.length > 0
        ? schedulerState.custom_times
        : ['08:30'];
      for (const t of times) {
        const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t || '').trim());
        if (!m) continue;
        let delta = (Number(m[1]) * 60 + Number(m[2])) - curMinOfDay;
        if (delta <= 0) delta += 1440;
        if (delta < bestDeltaMin) bestDeltaMin = delta;
      }
    }

    if (!Number.isFinite(bestDeltaMin)) {
      return { nextRunAt: null, nextRunLocal: 'Scheduled' };
    }
    const nextDate = new Date(now.getTime() + bestDeltaMin * 60 * 1000);
    const displayFmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit'
    });
    return {
      nextRunAt: nextDate.toISOString(),
      nextRunLocal: `${displayFmt.format(nextDate)} (${tz})`
    };
  } catch (_) {
    return { nextRunAt: null, nextRunLocal: `Scheduled (${tz})` };
  }
}

function persistSchedulerTelemetry() {
  try {
    settingsHelper.updateSettings({
      scheduler_telemetry: {
        lastRun: schedulerState.lastRun,
        lastRunStatus: schedulerState.lastRunStatus,
        lastRunQualifiedCount: schedulerState.lastRunQualifiedCount,
        lastTrigger: schedulerState.lastTrigger
      }
    });
  } catch (_) {}
}

function classifyScanOutcome(result) {
  if (!result || typeof result !== 'object') {
    return { status: 'error: empty scan result', qualifiedCount: 0 };
  }
  if (result.success) {
    return {
      status: 'success',
      qualifiedCount: Number(result.stats?.qualifiedCount || 0)
    };
  }
  if (result.status === 'already_running') {
    return { status: 'skipped_already_running', qualifiedCount: schedulerState.lastRunQualifiedCount || 0 };
  }
  if (result.status === 'validation_failed') {
    return { status: 'skipped_setup_incomplete', qualifiedCount: 0 };
  }
  return { status: `error: ${result.message || result.error || 'scan failed'}`, qualifiedCount: 0 };
}

async function runScheduledScan(triggerLabel, effectiveTz) {
  if (schedulerState.isRunning) {
    console.log('⏰ [Scheduler] Previous scan still running, skipping tick.');
    return;
  }
  schedulerState.isRunning = true;
  schedulerState.lastRun = new Date().toISOString();
  schedulerState.lastTrigger = triggerLabel;
  console.log(`⏰ [Scheduler] Running automated background scan (${triggerLabel}) [Timezone: ${effectiveTz}]...`);
  try {
    if (typeof pipelineScanHandler === 'function') {
      const result = await pipelineScanHandler({ source: 'cron' });
      const outcome = classifyScanOutcome(result);
      schedulerState.lastRunStatus = outcome.status;
      schedulerState.lastRunQualifiedCount = outcome.qualifiedCount;
      console.log(`✅ [Scheduler] Scan finished (${outcome.status}). Qualified: ${outcome.qualifiedCount}.`);
    }
  } catch (err) {
    schedulerState.lastRunStatus = `error: ${err.message}`;
    console.error('❌ [Scheduler] Scan failed:', err.message);
  } finally {
    schedulerState.isRunning = false;
    persistSchedulerTelemetry();
  }
}

function applyCronSchedule() {
  activeCronJobs.forEach(job => {
    try { job.stop(); } catch (_) {}
  });
  activeCronJobs = [];
  activeCronExpressions = [];

  if (!schedulerState.enabled) {
    console.log('⏰ [Scheduler] Background Cron is currently DISABLED.');
    return;
  }

  const effectiveTz = getEffectiveTimezone();
  const cronOptions = {};
  if (effectiveTz && effectiveTz !== 'AUTO') {
    cronOptions.timezone = effectiveTz;
  }

  // 1. Interval presets (e.g., Every 4 Hours = 0 */4 * * *, Hourly, Weekdays) ALWAYS use true cron expression
  if (isIntervalSchedule(schedulerState.preset, schedulerState.schedule) && schedulerState.schedule && cron.validate(schedulerState.schedule)) {
    const job = cron.schedule(schedulerState.schedule, () => {
      runScheduledScan(`${schedulerState.preset} (${schedulerState.schedule})`, effectiveTz);
    }, cronOptions);
    activeCronJobs.push(job);
    activeCronExpressions.push(schedulerState.schedule);
    console.log(`⏰ [Scheduler] Interval Cron active: "${schedulerState.schedule}" (${schedulerState.description}) [TZ: ${effectiveTz}]`);
    return;
  }

  // 2. Daily custom times (up to 5 exact slots/day)
  if (Array.isArray(schedulerState.custom_times) && schedulerState.custom_times.length > 0) {
    const validTimes = Array.from(new Set(
      schedulerState.custom_times
        .filter(t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.trim()))
        .map(t => t.trim())
    )).slice(0, 5);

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
          activeCronExpressions.push(cronExpr);
        }
      });
      console.log(`⏰ [Scheduler] Active daily scan times [${validTimes.join(', ')}] (${activeCronJobs.length} jobs) [TZ: ${effectiveTz}]`);
      return;
    }
  }

  // 3. Fallback to raw cron schedule expression
  if (schedulerState.schedule && cron.validate(schedulerState.schedule)) {
    const job = cron.schedule(schedulerState.schedule, () => {
      runScheduledScan(schedulerState.schedule, effectiveTz);
    }, cronOptions);
    activeCronJobs.push(job);
    activeCronExpressions.push(schedulerState.schedule);
    console.log(`⏰ [Scheduler] Background Cron active: "${schedulerState.schedule}" (${schedulerState.description}) [TZ: ${effectiveTz}]`);
  } else {
    console.error(`❌ [Scheduler] Invalid cron expression: "${schedulerState.schedule}"`);
  }
}

function buildSchedulerResponsePayload() {
  const effectiveTimezone = getEffectiveTimezone();
  const { nextRunAt, nextRunLocal } = computeNextRunAt(effectiveTimezone);
  return {
    ...schedulerState,
    effectiveTimezone,
    armedJobsCount: activeCronJobs.length,
    activeCronExpressions: [...activeCronExpressions],
    nextRunAt,
    nextRunLocal,
    presets: settingsHelper.SCHEDULE_PRESETS
  };
}

function rearmSchedulerIfAutoTimezone() {
  if (!schedulerState.timezoneExplicit) {
    applyCronSchedule();
  }
}

function initCronScheduler(scanFn) {
  if (typeof scanFn === 'function') {
    pipelineScanHandler = scanFn;
  }
  try {
    const settings = settingsHelper.getSettings();
    const isEnabled = settings.cron_enabled !== undefined ? Boolean(settings.cron_enabled) : true;
    const schedule = settings.cron_schedule || '30 8,11,14,17,20 * * *';
    const description = settings.cron_description || '5 times daily (8:30 AM, 11:30 AM, 2:30 PM, 5:30 PM, 8:30 PM)';
    const preset = settings.cron_preset || (
      schedule === '*/30 8-19 * * 1-5' ? 'FIRST_APPLICANT'
        : (schedule === '0 */4 * * *' ? '4H' : '5X')
    );
    const timezone = settings.timezone || 'AUTO';
    const custom_times = Array.isArray(settings.custom_times) ? settings.custom_times : ['08:30'];

    schedulerState.enabled = isEnabled;
    schedulerState.schedule = schedule;
    schedulerState.description = description;
    schedulerState.preset = preset;
    schedulerState.timezone = timezone;
    schedulerState.timezoneExplicit = Boolean(settings.timezone_explicit);
    schedulerState.custom_times = custom_times;

    if (settings.scheduler_telemetry && typeof settings.scheduler_telemetry === 'object') {
      schedulerState.lastRun = settings.scheduler_telemetry.lastRun || null;
      schedulerState.lastRunStatus = settings.scheduler_telemetry.lastRunStatus || null;
      schedulerState.lastRunQualifiedCount = Number(settings.scheduler_telemetry.lastRunQualifiedCount || 0);
      schedulerState.lastTrigger = settings.scheduler_telemetry.lastTrigger || null;
    }

    applyCronSchedule();
  } catch (err) {
    console.warn('[Scheduler] Init warning:', err.message);
  }
}

// GET /api/scheduler
router.get('/', (req, res) => {
  res.json(buildSchedulerResponsePayload());
});

// POST /api/scheduler
router.post('/', (req, res) => {
  try {
    const { enabled, preset, schedule, description, timezone, custom_times } = req.body || {};
    if (schedule && !cron.validate(schedule)) {
      return res.status(400).json({ error: `Invalid cron expression format: ${schedule}` });
    }

    const nextPreset = preset || schedulerState.preset;
    const presetCanonCron = settingsHelper.SCHEDULE_PRESETS?.[nextPreset]?.cron;
    const nextSchedule = (INTERVAL_PRESETS.has(String(nextPreset || '').toUpperCase()) && presetCanonCron)
      ? presetCanonCron
      : (schedule || presetCanonCron || schedulerState.schedule);
    const isInterval = isIntervalSchedule(nextPreset, nextSchedule);

    let sanitizedTimes = isInterval ? [] : schedulerState.custom_times;
    if (!isInterval && Array.isArray(custom_times)) {
      sanitizedTimes = Array.from(new Set(
        custom_times
          .filter(t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.trim()))
          .map(t => t.trim())
      )).slice(0, 5);
      if (sanitizedTimes.length === 0) sanitizedTimes = ['08:30'];
    }

    const nextTimezone = timezone || schedulerState.timezone || 'AUTO';
    const nextTimezoneExplicit = Boolean(timezone && timezone !== 'AUTO');

    const updated = settingsHelper.updateSettings({
      cron_enabled: enabled !== undefined ? Boolean(enabled) : schedulerState.enabled,
      cron_schedule: nextSchedule,
      cron_description: description || settingsHelper.SCHEDULE_PRESETS?.[nextPreset]?.desc || schedulerState.description,
      cron_preset: nextPreset,
      timezone: nextTimezone,
      timezone_explicit: nextTimezoneExplicit,
      custom_times: sanitizedTimes
    });

    schedulerState.enabled = updated.cron_enabled;
    schedulerState.schedule = updated.cron_schedule;
    schedulerState.description = updated.cron_description;
    schedulerState.preset = updated.cron_preset;
    schedulerState.timezone = updated.timezone || 'AUTO';
    schedulerState.timezoneExplicit = Boolean(updated.timezone_explicit);
    schedulerState.custom_times = isInterval ? [] : (updated.custom_times || sanitizedTimes);

    applyCronSchedule();

    res.json({
      success: true,
      message: 'Background scheduler settings saved.',
      scheduler: buildSchedulerResponsePayload()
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
  schedulerState.lastTrigger = 'manual-trigger';
  try {
    if (typeof pipelineScanHandler === 'function') {
      const result = await pipelineScanHandler({ source: 'manual-trigger' });
      const outcome = classifyScanOutcome(result);
      schedulerState.lastRunStatus = outcome.status;
      schedulerState.lastRunQualifiedCount = outcome.qualifiedCount;
      persistSchedulerTelemetry();
      res.json({ success: Boolean(result?.success), status: outcome.status, result, scheduler: buildSchedulerResponsePayload() });
    } else {
      schedulerState.lastRunStatus = 'error: pipeline handler not initialized';
      persistSchedulerTelemetry();
      res.status(500).json({ error: 'Pipeline scan handler not initialized' });
    }
  } catch (err) {
    schedulerState.lastRunStatus = `error: ${err.message}`;
    persistSchedulerTelemetry();
    res.status(500).json({ error: err.message });
  } finally {
    schedulerState.isRunning = false;
  }
});

module.exports = {
  router,
  initCronScheduler,
  rearmSchedulerIfAutoTimezone,
  getEffectiveTimezone,
  computeNextRunAt,
  schedulerState
};

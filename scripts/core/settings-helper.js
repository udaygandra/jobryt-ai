/**
 * settings-helper.js — User Preferences & Configuration Manager
 *
 * PURPOSE:
 *   Manages all user-configurable settings: freshness filter, score threshold,
 *   cron schedule, enabled job boards, and work type preference.
 *   Provides Telegram interactive menus for changing settings via button taps.
 *
 * DATA FILE:
 *   Reads/writes data/config/settings.json
 *
 * USAGE:
 *   const { getSettings, updateSettings } = require('./settings-helper');
 *   const settings = getSettings();                   // Read current settings
 *   updateSettings({ score_threshold: 80 });          // Change a setting
 */

const path = require('path');
const crypto = require('crypto');
const { getDataDir, readJsonFile, writeJsonFile, maskSecret } = require('./common-utils');

function computeKeyFingerprint(key) {
  const clean = String(key || '').trim();
  if (!clean) return '';
  return crypto.createHash('sha256').update(clean).digest('hex').slice(0, 12);
}

function getSystemTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (_) {
    return 'UTC';
  }
}

/**
 * Hydrates process.env with API keys saved in settings.json.
 * Ensures credentials persist even across container restarts or read-only .env environments.
 */
function getSettingsPath() {
  return path.join(getDataDir(), 'config', 'settings.json');
}

function getProfilePath() {
  return path.join(getDataDir(), 'profiles', 'master-profile.json');
}

function bootHydrateApiKeys() {
  try {
    const settingsPath = getSettingsPath();
    const settings = readJsonFile(settingsPath, null);
    if (!settings || !settings.api_keys) return;

    // 1. LLM API Key
    const llm = settings.api_keys.llm;
    if (llm && llm.key) {
      const provider = (llm.provider || 'gemini').toLowerCase();
      if (provider === 'openai' && !process.env.OPENAI_API_KEY) {
        process.env.OPENAI_API_KEY = llm.key;
      } else if ((provider === 'claude' || provider === 'anthropic') && !process.env.ANTHROPIC_API_KEY) {
        process.env.ANTHROPIC_API_KEY = llm.key;
      } else if ((provider === 'gemini' || provider === 'google') && !process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
        process.env.GEMINI_API_KEY = llm.key;
      } else if (provider === 'groq' && !process.env.GROQ_API_KEY) {
        process.env.GROQ_API_KEY = llm.key;
      } else if (provider === 'deepseek' && !process.env.DEEPSEEK_API_KEY) {
        process.env.DEEPSEEK_API_KEY = llm.key;
      } else if (provider === 'openrouter' && !process.env.OPENROUTER_API_KEY) {
        process.env.OPENROUTER_API_KEY = llm.key;
      }
    }

    // Direct provider keys
    if ((settings.api_keys.gemini || settings.api_keys.google) && !process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
      process.env.GEMINI_API_KEY = settings.api_keys.gemini || settings.api_keys.google;
    }
    if (settings.api_keys.openai && !process.env.OPENAI_API_KEY) {
      process.env.OPENAI_API_KEY = settings.api_keys.openai;
    }
    if ((settings.api_keys.claude || settings.api_keys.anthropic) && !process.env.ANTHROPIC_API_KEY) {
      process.env.ANTHROPIC_API_KEY = settings.api_keys.claude || settings.api_keys.anthropic;
    }
    if (settings.api_keys.groq && !process.env.GROQ_API_KEY) {
      process.env.GROQ_API_KEY = settings.api_keys.groq;
    }
    if (settings.api_keys.deepseek && !process.env.DEEPSEEK_API_KEY) {
      process.env.DEEPSEEK_API_KEY = settings.api_keys.deepseek;
    }
    if (settings.api_keys.openrouter && !process.env.OPENROUTER_API_KEY) {
      process.env.OPENROUTER_API_KEY = settings.api_keys.openrouter;
    }
  } catch (_) {}
}
bootHydrateApiKeys();

// ── Default Settings ────────────────────────────────────────────────────────
// These values are used when settings.json is missing or has incomplete data.
// They define a sensible starting configuration for a new user.
const DEFAULT_SETTINGS = Object.freeze({
  freshness_hours: 72,           // Only show jobs posted in last 72 hours (3 days)
  score_threshold: 60,           // Minimum match score to notify (0-100)
  cron_schedule: '30 8,11,14,17,20 * * *',  // When to run the pipeline
  cron_description: '5 times daily (8:30 AM, 11:30 AM, 2:30 PM, 5:30 PM, 8:30 PM)',
  custom_times: ['08:30', '11:30', '14:30', '17:30', '20:30'], // Daily scan times (up to 5)
  work_type: 'Open to All',      // Remote, Hybrid, Onsite, or all
  commute_radius_km: 50,         // Commute radius in kilometers (0-100, default 50)
  country_scope: 'AUTO',         // CA, US, US_CA, GLOBAL, or AUTO-detect
  timezone: 'AUTO',              // Auto-resolved from candidate city/country (never trapped on Docker UTC)
  target_companies: [],          // Optional Direct Employer ATS Watchlist (max 25)
  notifications: {
    sound_enabled: false,        // Opt-in gentle Web Audio chime on scan complete
    browser_push_enabled: false, // Opt-in native OS / PWA browser notification on scan complete
    only_if_matches: true        // Only notify when >= 1 new match is found
  },
  boards_enabled: {
    linkedin: true,
    indeed: true,
    canada_job_bank: true,
    adzuna: true,
    usajobs: true,
    arbeitsagentur: true,
    mycareersfuture: true,
    seek: true,
    reed: true,
    naukri: true,
    bayt: true,
    wttj: true,
    daijob: true,
    vagas: true,
    jobicy: true,
    remotive: true,
    arbeitnow: true,
    himalayas: true,
  },
});

// ── Schedule Presets ────────────────────────────────────────────────────────
// Pre-defined cron schedules users can pick from settings UI and Telegram buttons.
const SCHEDULE_PRESETS = Object.freeze({
  'FIRST_APPLICANT': { cron: '*/30 8-19 * * 1-5', desc: 'First Applicant (Every 30 min, 8 AM–7 PM Mon–Fri)', times: [] },
  'DAILY':    { cron: '30 8 * * *',              desc: 'Daily Digest (8:30 AM)', times: ['08:30'] },
  'TWICE':    { cron: '30 8,17 * * *',           desc: 'Morning & Evening (8:30 AM & 5:30 PM)', times: ['08:30', '17:30'] },
  '3X':       { cron: '30 8,13,17 * * *',        desc: 'Balanced (8:30 AM, 1:00 PM, 5:30 PM)', times: ['08:30', '13:00', '17:30'] },
  '4H':       { cron: '0 */4 * * *',             desc: 'Every 4 Hours', times: [] },
  '5X':       { cron: '30 8,11,14,17,20 * * *', desc: '5 times daily (8:30 AM, 11:30 AM, 2:30 PM, 5:30 PM, 8:30 PM)', times: ['08:30', '11:30', '14:30', '17:30', '20:30'] },
  'CUSTOM':   { cron: '30 8 * * *',              desc: 'Custom Daily Schedule', times: ['08:30'] },
  'HOURLY':   { cron: '0 * * * *',               desc: 'Every hour' },
  'WEEKDAYS': { cron: '30 8 * * 1-5',            desc: 'Weekdays at 8:30 AM (Mon-Fri)', times: ['08:30'] },
});

// ── Work Mode Options ───────────────────────────────────────────────────────
// Maps short keys (used in Telegram callbacks) to display labels.
const WORK_MODES = Object.freeze({
  'REMOTE': 'Remote Only',
  'HYBRID': 'Hybrid & Remote',
  'ONSITE': 'Onsite / Any',
  'ALL':    'Open to All',
});

// ── Settings Validation ─────────────────────────────────────────────────────
// Merges user settings with defaults and validates numeric bounds.
// This ensures we never end up with invalid values (e.g., negative hours).
function sanitizeSettings(raw, masterProfile = null) {
  if (!raw || typeof raw !== 'object') raw = {};

  let candidateTz = getSystemTimezone();
  try {
    const { detectCandidateTimezone } = require('./geo-helper');
    candidateTz = detectCandidateTimezone(masterProfile || {}) || getSystemTimezone();
  } catch (_) {}

  // Merge user values on top of defaults
  const sanitized = {
    ...DEFAULT_SETTINGS,
    timezone: masterProfile?.timezone || raw.timezone || candidateTz,
    ...raw,
    boards_enabled: { ...DEFAULT_SETTINGS.boards_enabled, ...(raw.boards_enabled || {}) },
  };

  if (masterProfile && masterProfile.timezone) {
    sanitized.timezone = masterProfile.timezone;
  } else if (!sanitized.timezone) {
    sanitized.timezone = candidateTz;
  }

  // Allow freshness_hours between 0 and 720 (0 = Disabled / Any Time)
  const hours = parseInt(sanitized.freshness_hours, 10);
  sanitized.freshness_hours = (!isNaN(hours) && hours >= 0 && hours <= 720) ? hours : 24;

  // Clamp score_threshold between 40 and 95
  const score = parseInt(sanitized.score_threshold, 10);
  sanitized.score_threshold = (!isNaN(score) && score >= 40 && score <= 95) ? score : 60;

  // Normalize target roles/titles bidirectionally
  if (Array.isArray(raw.target_titles)) {
    sanitized.target_titles = raw.target_titles;
    sanitized.target_roles = raw.target_titles;
  } else if (Array.isArray(raw.target_roles)) {
    sanitized.target_titles = raw.target_roles;
    sanitized.target_roles = raw.target_roles;
  }

  // Normalize locations bidirectionally
  if (Array.isArray(raw.locations)) {
    sanitized.locations = raw.locations;
    sanitized.target_locations = raw.locations;
  } else if (Array.isArray(raw.target_locations)) {
    sanitized.locations = raw.target_locations;
    sanitized.target_locations = raw.target_locations;
  }

  // Clamp commute_radius_km between 0 and 100 (default 50)
  const radius = parseInt(sanitized.commute_radius_km, 10);
  sanitized.commute_radius_km = (!isNaN(radius) && radius >= 0 && radius <= 100) ? radius : 50;

  // Sanitize custom_times: up to 5 valid HH:MM times
  if (Array.isArray(raw.custom_times)) {
    const validTimes = raw.custom_times
      .filter(t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.trim()))
      .map(t => t.trim())
      .slice(0, 5);
    sanitized.custom_times = validTimes.length > 0 ? validTimes : ['08:30'];
  } else if (!sanitized.custom_times || !Array.isArray(sanitized.custom_times)) {
    sanitized.custom_times = ['08:30'];
  }

  const rawNotif = (raw.notifications && typeof raw.notifications === 'object') ? raw.notifications : {};
  sanitized.notifications = {
    sound_enabled: Boolean(rawNotif.sound_enabled),
    browser_push_enabled: Boolean(rawNotif.browser_push_enabled),
    only_if_matches: rawNotif.only_if_matches !== undefined ? Boolean(rawNotif.only_if_matches) : true
  };

  return sanitized;
}

// ── Factory Reset Settings ──────────────────────────────────────────────────
// Resets settings.json to clean defaults with empty target roles and locations.
function factoryResetSettings() {
  const resetData = {
    ...DEFAULT_SETTINGS,
    timezone: getSystemTimezone(),
    country_scope: 'AUTO',
    target_titles: [],
    target_roles: [],
    locations: [],
    target_locations: [],
    boards_enabled: { ...DEFAULT_SETTINGS.boards_enabled }
  };
  const settingsPath = getSettingsPath();
  writeJsonFile(settingsPath, resetData);
  return resetData;
}

// ── Read Current Settings ───────────────────────────────────────────────────
// Loads settings.json from the data directory and merges with defaults and profile.
function getSettings(masterProfile = null) {
  if (!masterProfile) {
    try {
      const profilePath = getProfilePath();
      masterProfile = readJsonFile(profilePath, {});
    } catch (_) {}
  }
  const settingsPath = getSettingsPath();
  const parsed = readJsonFile(settingsPath, null);
  return sanitizeSettings(parsed, masterProfile);
}

// ── Update Settings ─────────────────────────────────────────────────────────
// Merges partial updates into current settings and saves to disk.
// Returns the new settings object.
function isValidRawApiKey(v) {
  return typeof v === 'string' && v.trim().length >= 10 && !/\*|\.\.\.|•/.test(v);
}

function preserveExistingApiKeys(existingKeys, incomingKeys, { allowKeyDeletion = false } = {}) {
  if (!incomingKeys || typeof incomingKeys !== 'object') return existingKeys;
  if (!existingKeys || typeof existingKeys !== 'object') return incomingKeys;
  const out = allowKeyDeletion ? {} : { ...existingKeys };
  for (const [k, v] of Object.entries(incomingKeys)) {
    if (k === 'gemini_keys' && Array.isArray(v)) {
      const existingList = Array.isArray(existingKeys.gemini_keys) ? existingKeys.gemini_keys : [];
      const existingById = new Map(
        existingList.filter(x => x && x.id).map(x => [x.id, x])
      );
      const mergedList = v.map(item => {
        if (!item || typeof item !== 'object') return item;
        const prev = item.id ? existingById.get(item.id) : null;
        if (!isValidRawApiKey(item.key) && prev && isValidRawApiKey(prev.key)) {
          const { hasKey, ...rest } = item;
          return { ...rest, key: prev.key };
        }
        return item;
      });
      if (!allowKeyDeletion && existingList.length > 0) {
        // Never allow non-destructive updates to shrink or drop existing keys from the pool
        const incomingIds = new Set(mergedList.filter(x => x && x.id).map(x => x.id));
        const incomingRawKeys = new Set(mergedList.filter(x => x && x.key).map(x => x.key));
        for (const prev of existingList) {
          if (!prev) continue;
          const keptById = prev.id && incomingIds.has(prev.id);
          const keptByKey = prev.key && incomingRawKeys.has(prev.key);
          if (!keptById && !keptByKey) {
            mergedList.push(prev);
          }
        }
      }
      out.gemini_keys = mergedList;
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      const prevObj = (existingKeys[k] && typeof existingKeys[k] === 'object') ? existingKeys[k] : {};
      const mergedObj = { ...prevObj, ...v };
      if (!isValidRawApiKey(v.key) && isValidRawApiKey(prevObj.key)) mergedObj.key = prevObj.key;
      if (!isValidRawApiKey(v.app_key) && isValidRawApiKey(prevObj.app_key)) mergedObj.app_key = prevObj.app_key;
      if (!isValidRawApiKey(v.api_key) && isValidRawApiKey(prevObj.api_key)) mergedObj.api_key = prevObj.api_key;
      delete mergedObj.hasKey;
      out[k] = mergedObj;
    } else if (typeof v === 'string') {
      if (isValidRawApiKey(v)) {
        out[k] = v;
      } else if (!allowKeyDeletion && isValidRawApiKey(existingKeys[k])) {
        out[k] = existingKeys[k];
      }
    } else if (v != null || allowKeyDeletion) {
      out[k] = v;
    }
  }
  return out;
}

function updateSettings(partial = {}, masterProfile = null, options = {}) {
  if (!masterProfile) {
    try {
      const profilePath = getProfilePath();
      masterProfile = readJsonFile(profilePath, {});
    } catch (_) {}
  }
  const current = getSettings(masterProfile);

  // Deep merge boards_enabled & protect raw api_keys from redacted/accidental overwrites
  const safeApiKeys = partial.api_keys
    ? preserveExistingApiKeys(current.api_keys, partial.api_keys, {
        allowKeyDeletion: Boolean(options && options.allowKeyDeletion)
      })
    : current.api_keys;
  const merged = {
    ...current,
    ...partial,
    ...(safeApiKeys ? { api_keys: safeApiKeys } : {}),
    boards_enabled: { ...current.boards_enabled, ...(partial.boards_enabled || {}) },
  };

  const validated = sanitizeSettings(merged, masterProfile);
  const settingsPath = getSettingsPath();
  writeJsonFile(settingsPath, validated);

  // If timezone was explicitly updated, sync to master-profile.json as well
  if (partial.timezone && masterProfile && typeof masterProfile === 'object') {
    masterProfile.timezone = partial.timezone;
    try {
      const profilePath = getProfilePath();
      writeJsonFile(profilePath, masterProfile);
    } catch (_) {}
  }

  return validated;
}

// ── Parse Human-Readable Schedule Input ─────────────────────────────────────
// Converts natural language like "hourly" or "3 times daily" into a cron expression.
// Also accepts raw 5-field cron format (e.g. "0 8,13,18 * * *").
// Returns { cron, desc } or null if unrecognized.
function parseHumanSchedule(input) {
  if (!input || typeof input !== 'string') return null;
  const clean = input.toLowerCase().trim();

  // Map common phrases to schedule presets
  const humanMap = {
    'hourly':               SCHEDULE_PRESETS['HOURLY'],
    'every hour':           SCHEDULE_PRESETS['HOURLY'],
    '1h':                   SCHEDULE_PRESETS['HOURLY'],
    'every 2 hours':        SCHEDULE_PRESETS['2H'],
    'every 2h':             SCHEDULE_PRESETS['2H'],
    '2h':                   SCHEDULE_PRESETS['2H'],
    'every 3 hours':        { cron: '0 */3 * * *', desc: 'Every 3 hours' },
    'every 4 hours':        { cron: '0 */4 * * *', desc: 'Every 4 hours' },
    'every 6 hours':        { cron: '0 */6 * * *', desc: 'Every 6 hours' },
    'daily':                SCHEDULE_PRESETS['DAILY'],
    'once a day':           SCHEDULE_PRESETS['DAILY'],
    'every morning':        SCHEDULE_PRESETS['DAILY'],
    '9am':                  SCHEDULE_PRESETS['DAILY'],
    '5 times daily':        SCHEDULE_PRESETS['5X'],
    '5x daily':             SCHEDULE_PRESETS['5X'],
    '5x':                   SCHEDULE_PRESETS['5X'],
    '3 times daily':        SCHEDULE_PRESETS['3X'],
    '3x daily':             SCHEDULE_PRESETS['3X'],
    'twice daily':          SCHEDULE_PRESETS['TWICE'],
    '2x daily':             SCHEDULE_PRESETS['TWICE'],
    'weekdays':             SCHEDULE_PRESETS['WEEKDAYS'],
    'monday to friday':     SCHEDULE_PRESETS['WEEKDAYS'],
  };

  if (humanMap[clean]) return humanMap[clean];

  // Check if it's a raw cron expression (5 space-separated fields)
  const parts = clean.split(/\s+/);
  if (parts.length === 5) {
    return { cron: input.trim(), desc: `Custom cron: ${input.trim()}` };
  }

  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// TELEGRAM UI RENDERING
// Everything below builds Telegram bot inline keyboard menus for settings.
// ═══════════════════════════════════════════════════════════════════════════

// ── Main Settings Dashboard ─────────────────────────────────────────────────
// Shows all current settings at a glance with buttons to change each one.
function renderSettingsDashboard(settings, masterProfile = {}) {
  const b = settings.boards_enabled || {};

  // Build the job board status list
  const boardList = [
    `• LinkedIn: ${b.linkedin !== false ? '✅ On' : '❌ Off'}`,
    `• Canada Job Bank: ${b.canada_job_bank !== false ? '✅ On' : '❌ Off'}`,
    `• Adzuna: ${b.adzuna !== false ? '✅ On' : '❌ Off'}`,
    `• USAJOBS (Federal): ${b.usajobs !== false ? '✅ On' : '❌ Off'}`,
    `• Jobicy Remote: ${b.jobicy !== false ? '✅ On' : '❌ Off'}`,
    `• Remotive Remote: ${b.remotive !== false ? '✅ On' : '❌ Off'}`,
    `• ArbeitNow Remote: ${b.arbeitnow !== false ? '✅ On' : '❌ Off'}`,
    `• Himalayas Remote: ${b.himalayas !== false ? '✅ On' : '❌ Off'}`,
  ].join('\n');

  const roles = (masterProfile.target_titles || ['Not configured']).join(', ');
  const locs = (masterProfile.locations || ['Not configured']).join(', ');

  // Build the message text (Telegram HTML format)
  const text =
    `⚙️ <b>BOT PREFERENCES & SETTINGS DASHBOARD</b>\n\n` +
    `👤 <b>Candidate:</b> ${masterProfile.name || 'Candidate'}\n` +
    `🎯 <b>Target Roles:</b> ${roles}\n` +
    `📍 <b>Locations:</b> ${locs}\n` +
    `🏢 <b>Work Mode:</b> ${settings.work_type || 'Open to All'}\n\n` +
    `🕒 <b>Freshness Window:</b> <code>${settings.freshness_hours === 0 ? 'Disabled (Any Time)' : settings.freshness_hours + ' hours'}</code>\n` +
    `🎯 <b>Min Match Score:</b> <code>${settings.score_threshold}/100</code>\n` +
    `⏰ <b>Automation Schedule:</b> ${settings.cron_description || settings.cron_schedule} (<code>${settings.timezone || getSystemTimezone()}</code>)\n\n` +
    `📋 <b>Active Job Boards:</b>\n${boardList}\n\n` +
    `<i>Tap a button below to update any preference instantly:</i>`;

  // Build the inline keyboard buttons
  const keyboard = [
    [
      { text: `🕒 Freshness (${settings.freshness_hours === 0 ? 'Off' : settings.freshness_hours + 'h'})`, callback_data: 'SET_MENU:FRESH' },
      { text: `🎯 Threshold (${settings.score_threshold})`, callback_data: 'SET_MENU:SCORE' },
    ],
    [
      { text: '🏢 Work Mode', callback_data: 'SET_MENU:WORK' },
      { text: '⏰ Schedule', callback_data: 'SET_MENU:SCHED' },
    ],
    [
      { text: '📋 Toggle Job Boards', callback_data: 'SET_MENU:BOARDS' },
      { text: '🔄 Refresh', callback_data: 'SET_MENU:MAIN' },
    ],
  ];

  return { text, reply_markup: { inline_keyboard: keyboard } };
}

// ── Sub-Menu Renderer ───────────────────────────────────────────────────────
// Shows a focused settings page for one category (freshness, score, etc.).
// Each option shows ✅ if it's the currently selected value.
function renderSubMenu(menuKey, settings, masterProfile = {}) {
  const backBtn = { text: '🔙 Back to Settings Dashboard', callback_data: 'SET_MENU:MAIN' };

  // ─ Freshness filter sub-menu ─
  if (menuKey === 'FRESH') {
    const isOff = settings.freshness_hours === 0;
    return {
      text:
        `🕒 <b>Configure Freshness Filter Window</b>\n\n` +
        `Current Setting: <b>${isOff ? 'Disabled (Any Time)' : settings.freshness_hours + ' hours'}</b>\n\n` +
        `Select how recent job postings must be to be evaluated, or turn off the filter to review jobs of any age:`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: settings.freshness_hours === 24 ? '✅ 24 Hours (1 Day)' : '24 Hours (1 Day)', callback_data: 'SET_VAL:FRESH:24' },
            { text: settings.freshness_hours === 48 ? '✅ 48 Hours (2 Days)' : '48 Hours (2 Days)', callback_data: 'SET_VAL:FRESH:48' },
          ],
          [
            { text: settings.freshness_hours === 72 ? '✅ 72 Hours (3 Days)' : '72 Hours (3 Days)', callback_data: 'SET_VAL:FRESH:72' },
            { text: settings.freshness_hours === 168 ? '✅ 7 Days (1 Week)' : '7 Days (1 Week)', callback_data: 'SET_VAL:FRESH:168' },
          ],
          [
            { text: settings.freshness_hours === 720 ? '✅ 30 Days (1 Month)' : '30 Days (1 Month)', callback_data: 'SET_VAL:FRESH:720' },
            { text: isOff ? '✅ 🚫 Off (No Filter / Any Time)' : '🚫 Off (No Filter / Any Time)', callback_data: 'SET_VAL:FRESH:0' },
          ],
          [backBtn],
        ],
      },
    };
  }

  // ─ Score threshold sub-menu ─
  if (menuKey === 'SCORE') {
    return {
      text:
        `🎯 <b>Configure Match Score Threshold</b>\n\n` +
        `Current Setting: <b>${settings.score_threshold}/100</b>\n\n` +
        `Select the minimum score gate for job notifications:`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: settings.score_threshold === 60 ? '✅ 60+ (>60 Broad)' : '60+ (>60 Broad)', callback_data: 'SET_VAL:SCORE:60' },
            { text: settings.score_threshold === 70 ? '✅ 70+ (Standard)' : '70+ (Standard)', callback_data: 'SET_VAL:SCORE:70' },
          ],
          [
            { text: settings.score_threshold === 75 ? '✅ 75+ (Selective)' : '75+ (Selective)', callback_data: 'SET_VAL:SCORE:75' },
            { text: settings.score_threshold === 80 ? '✅ 80+ (Strict)' : '80+ (Strict)', callback_data: 'SET_VAL:SCORE:80' },
          ],
          [backBtn],
        ],
      },
    };
  }

  // ─ Work mode sub-menu ─
  if (menuKey === 'WORK') {
    return {
      text:
        `🏢 <b>Configure Workplace Preference</b>\n\n` +
        `Current Setting: <b>${settings.work_type || 'Open to All'}</b>\n\n` +
        `Select your work arrangement:`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: settings.work_type === 'Remote Only' ? '✅ 🌐 Remote Only' : '🌐 Remote Only', callback_data: 'SET_VAL:WORK:REMOTE' },
            { text: settings.work_type === 'Hybrid & Remote' ? '✅ 🏢 Hybrid & Remote' : '🏢 Hybrid & Remote', callback_data: 'SET_VAL:WORK:HYBRID' },
          ],
          [
            { text: settings.work_type === 'Onsite / Any' ? '✅ 📍 Onsite / Any' : '📍 Onsite / Any', callback_data: 'SET_VAL:WORK:ONSITE' },
            { text: settings.work_type === 'Open to All' ? '✅ ✨ Open to All' : '✨ Open to All', callback_data: 'SET_VAL:WORK:ALL' },
          ],
          [backBtn],
        ],
      },
    };
  }

  // ─ Schedule sub-menu ─
  if (menuKey === 'SCHED') {
    return {
      text:
        `⏰ <b>Configure Automation Schedule</b>\n\n` +
        `Current Setting: <b>${settings.cron_description || settings.cron_schedule}</b>\n` +
        `🕒 <b>Candidate Timezone:</b> <code>${settings.timezone || getSystemTimezone()}</code> <i>(Synced from master-profile.json)</i>\n\n` +
        `Select automated execution frequency:`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: '🎯 5x Daily (8:30, 11:30, 2:30, 5:30, 8:30)', callback_data: 'SET_VAL:SCHED:5X' },
            { text: '🌅 3x Daily (8am, 1pm, 6pm)', callback_data: 'SET_VAL:SCHED:3X' },
          ],
          [
            { text: '☀️ Daily (9:00 AM)', callback_data: 'SET_VAL:SCHED:DAILY' },
            { text: '⚡ Every 2 Hours', callback_data: 'SET_VAL:SCHED:2H' },
          ],
          [{ text: '⏱️ Hourly', callback_data: 'SET_VAL:SCHED:HOURLY' }],
          [backBtn],
        ],
      },
    };
  }

  // ─ Job boards toggle sub-menu ─
  if (menuKey === 'BOARDS') {
    const b = settings.boards_enabled || {};
    return {
      text:
        `📋 <b>Configure Enabled Job Boards</b>\n\n` +
        `Tap any board to toggle it On or Off:`,
      reply_markup: {
        inline_keyboard: [
          [
            { text: `LinkedIn: ${b.linkedin !== false ? '✅ On' : '❌ Off'}`, callback_data: 'SET_VAL:BOARD:TOGGLE_linkedin' },
            { text: `Canada Job Bank: ${b.canada_job_bank !== false ? '✅ On' : '❌ Off'}`, callback_data: 'SET_VAL:BOARD:TOGGLE_canada_job_bank' },
          ],
          [
            { text: `Adzuna: ${b.adzuna !== false ? '✅ On' : '❌ Off'}`, callback_data: 'SET_VAL:BOARD:TOGGLE_adzuna' },
            { text: `USAJOBS: ${b.usajobs !== false ? '✅ On' : '❌ Off'}`, callback_data: 'SET_VAL:BOARD:TOGGLE_usajobs' },
          ],
          [
            { text: `Jobicy: ${b.jobicy !== false ? '✅ On' : '❌ Off'}`, callback_data: 'SET_VAL:BOARD:TOGGLE_jobicy' },
            { text: `Remotive: ${b.remotive !== false ? '✅ On' : '❌ Off'}`, callback_data: 'SET_VAL:BOARD:TOGGLE_remotive' },
          ],
          [
            { text: `ArbeitNow: ${b.arbeitnow !== false ? '✅ On' : '❌ Off'}`, callback_data: 'SET_VAL:BOARD:TOGGLE_arbeitnow' },
            { text: `Himalayas: ${b.himalayas !== false ? '✅ On' : '❌ Off'}`, callback_data: 'SET_VAL:BOARD:TOGGLE_himalayas' },
          ],
          [backBtn],
        ],
      },
    };
  }

  // Unknown menu key → show main dashboard
  return renderSettingsDashboard(settings, masterProfile);
}

// ── Handle Telegram Callback Actions ────────────────────────────────────────
// Called when a user taps an inline keyboard button in Telegram.
// Updates the setting in settings.json and returns the refreshed menu.
function handleSettingCallback(data, masterProfile = {}) {
  let settings = getSettings();

  // ─ Handle value updates (SET_VAL:...) ─

  if (data.startsWith('SET_VAL:FRESH:')) {
    const hours = parseInt(data.replace('SET_VAL:FRESH:', ''), 10);
    settings = updateSettings({ freshness_hours: hours });
    return renderSubMenu('FRESH', settings, masterProfile);
  }

  if (data.startsWith('SET_VAL:SCORE:')) {
    const score = parseInt(data.replace('SET_VAL:SCORE:', ''), 10);
    settings = updateSettings({ score_threshold: score });
    return renderSubMenu('SCORE', settings, masterProfile);
  }

  if (data.startsWith('SET_VAL:WORK:')) {
    const modeKey = data.replace('SET_VAL:WORK:', '');
    const modeStr = WORK_MODES[modeKey] || 'Open to All';
    settings = updateSettings({ work_type: modeStr });

    // Also persist work_type to master-profile for scoring consistency
    if (masterProfile && typeof masterProfile === 'object') {
      masterProfile.work_type = modeStr;
      const profilePath = path.join(__dirname, '..', '..', 'data', 'profiles', 'master-profile.json');
      writeJsonFile(profilePath, masterProfile);
    }
    return renderSubMenu('WORK', settings, masterProfile);
  }

  if (data.startsWith('SET_VAL:SCHED:')) {
    const presetKey = data.replace('SET_VAL:SCHED:', '');
    const preset = SCHEDULE_PRESETS[presetKey] || SCHEDULE_PRESETS['3X'];
    settings = updateSettings({ cron_schedule: preset.cron, cron_description: preset.desc });
    return renderSubMenu('SCHED', settings, masterProfile);
  }

  if (data.startsWith('SET_VAL:BOARD:TOGGLE_')) {
    const boardKey = data.replace('SET_VAL:BOARD:TOGGLE_', '');
    const isCurrentlyOn = settings.boards_enabled?.[boardKey] !== false;
    settings = updateSettings({ boards_enabled: { [boardKey]: !isCurrentlyOn } });
    return renderSubMenu('BOARDS', settings, masterProfile);
  }

  // ─ Handle menu navigation (SET_MENU:...) ─

  if (data.startsWith('SET_MENU:')) {
    const menuKey = data.replace('SET_MENU:', '');
    if (menuKey === 'MAIN') return renderSettingsDashboard(settings, masterProfile);
    return renderSubMenu(menuKey, settings, masterProfile);
  }

  // Default: show main dashboard
  return renderSettingsDashboard(settings, masterProfile);
}


// ── Synchronize Master Profile to Settings ──────────────────────────────────
// Automatically populates target_roles, target_locations, and country_scope in settings.json
function syncProfileToSettings(profile) {
  if (!profile || typeof profile !== 'object') {
    return getSettings();
  }

  const bannedTitleRegex = /\b(?:ninja|guru|rockstar|wizard)\b|^(?:employee|professional|staff|worker|confidential)$/i;
  const rawRoles = Array.isArray(profile.target_titles) && profile.target_titles.length > 0
    ? profile.target_titles
    : (Array.isArray(profile.target_roles) && profile.target_roles.length > 0
      ? profile.target_roles
      : (profile.role ? [profile.role] : []));

  const { discoverMarketRoles } = require('../engine/market-role-discovery');
  const cleanRoles = discoverMarketRoles(rawRoles, profile);

  const rawLocs = Array.isArray(profile.locations) && profile.locations.length > 0
    ? profile.locations
    : (profile.contact?.location ? [profile.contact.location] : []);

  const seenLocs = new Set();
  const cleanLocs = [];
  for (const loc of rawLocs) {
    if (!loc || typeof loc !== 'string') continue;
    const cleaned = loc.trim();
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (!seenLocs.has(lower)) {
      seenLocs.add(lower);
      cleanLocs.push(cleaned);
    }
    if (cleanLocs.length >= 5) break;
  }

  const updates = {};
  if (cleanRoles.length > 0) {
    updates.target_roles = cleanRoles;
    updates.target_titles = cleanRoles;
  }
  if (cleanLocs.length > 0) {
    updates.target_locations = cleanLocs;
    updates.locations = cleanLocs;
  }

  const countryCode = profile.country_code || profile.contact?.country_code;
  if (countryCode && typeof countryCode === 'string') {
    const code = countryCode.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code) && code !== 'GLOBAL') {
      updates.country_scope = code;
    }
  }

  return updateSettings(updates, profile);
}

function getGeminiKeyPool() {
  const settings = getSettings();
  if (!settings || !settings.api_keys) return [];
  if (Array.isArray(settings.api_keys.gemini_keys)) {
    return settings.api_keys.gemini_keys;
  }
  if (settings.api_keys.gemini) {
    const k = settings.api_keys.gemini;
    return [{
      id: 'key_default',
      key: k,
      email: 'Default Account',
      label: 'Default Account',
      masked: k.length > 8 ? `${k.slice(0, 4)}...${k.slice(-4)}` : '••••••••',
      is_active: true,
      added_at: new Date().toISOString()
    }];
  }
  return [];
}

/**
 * Single source of truth for all active, usable, deduplicated Gemini API keys.
 * Merges settings.api_keys.gemini_keys (is_active !== false) with any unique fallback key
 * in settings.api_keys.gemini or env GEMINI_API_KEY / GOOGLE_API_KEY, excluding masked or quarantined keys.
 */
function getActiveGeminiKeys(options = {}) {
  const env = options.env || process.env;
  const quarantined = options.quarantinedKeys instanceof Set ? options.quarantinedKeys : null;
  const isUsableKey = (raw) => {
    if (typeof raw !== 'string') return false;
    const t = raw.trim();
    if (t.length < 16) return false;
    if (t.includes('•') || t.includes('...') || t.includes('****')) return false;
    if (/^(?:your_|placeholder|dummy|test_key|changeme)/i.test(t)) return false;
    return true;
  };

  const rawPool = getGeminiKeyPool();
  const seenKeys = new Set();
  const active = [];

  for (const item of rawPool) {
    if (!item || item.is_active === false) continue;
    const rawKey = typeof item.key === 'string' ? item.key.trim() : '';
    if (!isUsableKey(rawKey)) continue;
    if (quarantined && quarantined.has(rawKey)) continue;
    if (seenKeys.has(rawKey)) continue;
    seenKeys.add(rawKey);
    active.push({ ...item, key: rawKey, is_active: true });
  }

  // Merge unique fallback env/legacy key if not already present in the pool
  const settings = getSettings();
  const fallbackCandidates = [
    { id: 'key_legacy', key: settings?.api_keys?.gemini, label: 'Primary Account' },
    { id: 'key_env', key: env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY, label: 'Env Account' }
  ];
  for (const fb of fallbackCandidates) {
    const rawKey = typeof fb.key === 'string' ? fb.key.trim() : '';
    if (!isUsableKey(rawKey)) continue;
    if (quarantined && quarantined.has(rawKey)) continue;
    if (seenKeys.has(rawKey)) continue;
    seenKeys.add(rawKey);
    active.push({
      id: fb.id,
      key: rawKey,
      email: fb.label,
      label: fb.label,
      masked: `${rawKey.slice(0, 4)}...${rawKey.slice(-4)}`,
      is_active: true
    });
  }

  return active;
}

function addGeminiKeyToPool({ key, email = '', label = '', verified_at = null, models_count = null, top_model = null }) {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) throw new Error('API key cannot be empty');

  const settings = getSettings();
  settings.api_keys = settings.api_keys || {};
  let pool = Array.isArray(settings.api_keys.gemini_keys) ? [...settings.api_keys.gemini_keys] : [];

  const fingerprint = computeKeyFingerprint(cleanKey);
  const existingIdx = pool.findIndex(k => k.key === cleanKey || (k.key_fingerprint && k.key_fingerprint === fingerprint));
  const cleanEmail = String(email || '').trim();
  const cleanLabel = String(label || cleanEmail || `Gemini Key #${pool.length + 1}`).trim();
  const masked = cleanKey.length > 8 ? `${cleanKey.slice(0, 4)}...${cleanKey.slice(-4)}` : '••••••••';
  const id = 'key_' + Math.random().toString(36).substring(2, 10);
  const nowIso = new Date().toISOString();

  if (existingIdx !== -1) {
    pool[existingIdx].email = cleanEmail || pool[existingIdx].email;
    pool[existingIdx].label = cleanLabel || pool[existingIdx].label;
    pool[existingIdx].key_fingerprint = fingerprint;
    if (verified_at) pool[existingIdx].verified_at = verified_at;
    if (typeof models_count === 'number') pool[existingIdx].models_count = models_count;
    if (top_model) pool[existingIdx].top_model = top_model;
    pool[existingIdx].is_active = true;
    pool[existingIdx].updated_at = nowIso;
  } else {
    pool.push({
      id,
      key: cleanKey,
      key_fingerprint: fingerprint,
      email: cleanEmail,
      label: cleanLabel,
      masked,
      verified_at: verified_at || nowIso,
      ...(typeof models_count === 'number' ? { models_count } : {}),
      ...(top_model ? { top_model } : {}),
      is_active: true,
      added_at: nowIso
    });
  }

  settings.api_keys.gemini_keys = pool;
  settings.api_keys.gemini = pool.find(k => k.is_active)?.key || cleanKey;
  settings.llm_provider = 'gemini';
  updateSettings(settings);

  return pool;
}

function removeGeminiKeyFromPool(idOrKey) {
  const settings = getSettings();
  if (!settings || !settings.api_keys || !Array.isArray(settings.api_keys.gemini_keys)) {
    return [];
  }
  settings.api_keys.gemini_keys = settings.api_keys.gemini_keys.filter(
    k => k.id !== idOrKey && k.key !== idOrKey
  );
  if (settings.api_keys.gemini_keys.length > 0) {
    settings.api_keys.gemini = settings.api_keys.gemini_keys[0].key;
  } else {
    delete settings.api_keys.gemini;
  }
  updateSettings(settings, null, { allowKeyDeletion: true });
  return settings.api_keys.gemini_keys;
}

function toggleGeminiKeyStatus(id, isActive) {
  const settings = getSettings();
  if (!settings || !settings.api_keys || !Array.isArray(settings.api_keys.gemini_keys)) {
    return [];
  }
  const item = settings.api_keys.gemini_keys.find(k => k.id === id);
  if (item) {
    item.is_active = typeof isActive === 'boolean' ? isActive : !item.is_active;
    updateSettings(settings);
  }
  return settings.api_keys.gemini_keys;
}

function updateGeminiKeyInPool(id, updates = {}) {
  const settings = getSettings();
  if (!settings || !settings.api_keys || !Array.isArray(settings.api_keys.gemini_keys)) {
    return null;
  }
  const item = settings.api_keys.gemini_keys.find(k => k.id === id);
  if (!item) return null;

  if (typeof updates.email === 'string') {
    item.email = updates.email.trim();
  }
  if (typeof updates.label === 'string') {
    item.label = updates.label.trim() || item.email || 'Gemini Key';
  }
  if (typeof updates.key === 'string' && updates.key.trim().length > 0 && !updates.key.includes('•') && !updates.key.includes('...')) {
    const cleanKey = updates.key.trim();
    item.key = cleanKey;
    item.key_fingerprint = computeKeyFingerprint(cleanKey);
    item.masked = cleanKey.length > 8 ? `${cleanKey.slice(0, 4)}...${cleanKey.slice(-4)}` : '••••••••';
  }
  if (updates.verified_at) item.verified_at = updates.verified_at;
  if (typeof updates.models_count === 'number') item.models_count = updates.models_count;
  if (updates.top_model) item.top_model = updates.top_model;
  if (typeof updates.is_active === 'boolean') {
    item.is_active = updates.is_active;
  }
  item.updated_at = new Date().toISOString();

  // Update primary key in settings if needed
  if (item.is_active) {
    settings.api_keys.gemini = item.key;
  }
  updateSettings(settings);
  return item;
}

/**
 * Returns a deep clone of settings safe to send to browser clients:
 * strips all raw API keys while keeping `hasKey` / `masked` metadata so UI
 * indicators, key-pool management, and onboarding checks continue working identically.
 */
function redactSettingsForClient(rawSettings) {
  if (!rawSettings || typeof rawSettings !== 'object') return rawSettings;
  const clone = JSON.parse(JSON.stringify(rawSettings));
  if (!clone.api_keys || typeof clone.api_keys !== 'object') return clone;

  const redactedKeys = {};
  for (const [k, v] of Object.entries(clone.api_keys)) {
    if (k === 'gemini_keys' && Array.isArray(v)) {
      redactedKeys.gemini_keys = v.map(item => {
        if (!item || typeof item !== 'object') return item;
        const { key, ...rest } = item;
        return {
          ...rest,
          hasKey: Boolean(key || rest.masked),
          masked: rest.masked || maskSecret(key)
        };
      });
    } else if (k === 'llm' && v && typeof v === 'object') {
      const { key, ...rest } = v;
      redactedKeys.llm = {
        ...rest,
        hasKey: Boolean(key),
        masked: maskSecret(key)
      };
    } else if (typeof v === 'string') {
      redactedKeys[k] = v ? maskSecret(v) : '';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      const nested = {};
      for (const [nk, nv] of Object.entries(v)) {
        if (typeof nv === 'string' && nv.trim()) {
          nested[nk] = /key|token|secret|password|app_id/i.test(nk) ? maskSecret(nv) : nv;
        } else {
          nested[nk] = nv;
        }
      }
      redactedKeys[k] = nested;
    } else {
      redactedKeys[k] = v;
    }
  }
  clone.api_keys = redactedKeys;
  return clone;
}

module.exports = {
  DEFAULT_SETTINGS,
  SCHEDULE_PRESETS,
  WORK_MODES,
  getSettings,
  updateSettings,
  sanitizeSettings,
  redactSettingsForClient,
  factoryResetSettings,
  parseHumanSchedule,
  renderSettingsDashboard,
  renderSubMenu,
  handleSettingCallback,
  syncProfileToSettings,
  bootHydrateApiKeys,
  getGeminiKeyPool,
  getGeminiKeysPool: getGeminiKeyPool,
  getActiveGeminiKeys,
  addGeminiKeyToPool,
  removeGeminiKeyFromPool,
  toggleGeminiKeyStatus,
  updateGeminiKeyInPool,
  computeKeyFingerprint,
};


/**
 * settings-helper.js — User Preferences & Encrypted API Key Vault Coordinator
 *
 * PURPOSE:
 *   Manages all user-configurable preferences (data/config/settings.json)
 *   and delegates API credentials exclusively to the AES-256-GCM encrypted
 *   secrets vault (data/config/secrets.json via secrets-vault.js).
 *
 * INVARIANTS:
 *   - data/config/settings.json & settings.json.bak NEVER store raw API keys.
 *   - updateSettings() NEVER mutates data/config/secrets.json.
 *   - Only explicit user key actions (add / edit / toggle / delete / board-validate / explicit fresh_start)
 *     modify secrets.json, serialized via withSecretsLock with read-back verification.
 */

'use strict';

const path = require('path');
const { getDataDir, readJsonFile, writeJsonFile, maskSecret } = require('./common-utils');
const secretsVault = require('./secrets-vault');

const { computeKeyFingerprint, withSecretsLock } = secretsVault;

function getSystemTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (_) {
    return 'UTC';
  }
}

function getSettingsPath() {
  return path.join(getDataDir(), 'config', 'settings.json');
}

function getProfilePath() {
  return path.join(getDataDir(), 'profiles', 'master-profile.json');
}

/**
 * Reads decrypted api_keys from data/config/secrets.json, auto-migrating any legacy
 * plaintext api_keys from settings.json once on first access with cryptographic read-back proof.
 */
function readVaultApiKeys() {
  const settingsPath = getSettingsPath();
  try {
    secretsVault.migrateLegacyPlaintextKeys(settingsPath);
  } catch (migErr) {
    console.warn(`[settings-helper] Legacy key migration deferred: ${migErr.message}`);
  }
  const vaultKeys = secretsVault.readSecrets();
  if (vaultKeys && typeof vaultKeys === 'object') {
    return vaultKeys;
  }
  const rawSettings = readJsonFile(settingsPath, null);
  if (rawSettings && rawSettings.api_keys && typeof rawSettings.api_keys === 'object') {
    return rawSettings.api_keys;
  }
  return {};
}

/**
 * Hydrates process.env with API keys saved in the encrypted secrets vault.
 * Ensures credentials persist across container restarts or read-only .env environments.
 */
function bootHydrateApiKeys() {
  try {
    const apiKeys = readVaultApiKeys();
    if (!apiKeys || typeof apiKeys !== 'object') return;

    // 1. Multi-key Gemini pool takes precedence
    if (Array.isArray(apiKeys.gemini_keys)) {
      const firstActive = apiKeys.gemini_keys.find(k => k && k.is_active !== false && isValidRawApiKey(k.key));
      if (firstActive && !process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
        process.env.GEMINI_API_KEY = firstActive.key.trim();
      }
    }

    // 2. Legacy llm object
    const llm = apiKeys.llm;
    if (llm && isValidRawApiKey(llm.key)) {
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

    // 3. Direct provider keys
    if ((isValidRawApiKey(apiKeys.gemini) || isValidRawApiKey(apiKeys.google)) && !process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY) {
      process.env.GEMINI_API_KEY = isValidRawApiKey(apiKeys.gemini) ? apiKeys.gemini : apiKeys.google;
    }
    if (isValidRawApiKey(apiKeys.openai) && !process.env.OPENAI_API_KEY) {
      process.env.OPENAI_API_KEY = apiKeys.openai;
    }
    if ((isValidRawApiKey(apiKeys.claude) || isValidRawApiKey(apiKeys.anthropic)) && !process.env.ANTHROPIC_API_KEY) {
      process.env.ANTHROPIC_API_KEY = isValidRawApiKey(apiKeys.claude) ? apiKeys.claude : apiKeys.anthropic;
    }
    if (isValidRawApiKey(apiKeys.groq) && !process.env.GROQ_API_KEY) {
      process.env.GROQ_API_KEY = apiKeys.groq;
    }
    if (isValidRawApiKey(apiKeys.deepseek) && !process.env.DEEPSEEK_API_KEY) {
      process.env.DEEPSEEK_API_KEY = apiKeys.deepseek;
    }
    if (isValidRawApiKey(apiKeys.openrouter) && !process.env.OPENROUTER_API_KEY) {
      process.env.OPENROUTER_API_KEY = apiKeys.openrouter;
    }
  } catch (err) {
    console.warn(`[settings-helper] Boot API key hydration warning: ${secretsVault.redactSecretsInText(err.message)}`);
  }
}

// ── Default Settings ────────────────────────────────────────────────────────
const DEFAULT_SETTINGS = Object.freeze({
  freshness_hours: 72,
  score_threshold: 60,
  cron_schedule: '30 8,11,14,17,20 * * *',
  cron_description: '5 times daily (8:30 AM, 11:30 AM, 2:30 PM, 5:30 PM, 8:30 PM)',
  custom_times: ['08:30', '11:30', '14:30', '17:30', '20:30'],
  work_type: 'Open to All',
  commute_radius_km: 50,
  country_scope: 'AUTO',
  timezone: 'AUTO',
  target_companies: [],
  notifications: {
    sound_enabled: false,
    browser_push_enabled: false,
    only_if_matches: true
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

const WORK_MODES = Object.freeze({
  'REMOTE': 'Remote Only',
  'HYBRID': 'Hybrid & Remote',
  'ONSITE': 'Onsite / Any',
  'ALL':    'Open to All',
});

function isValidRawApiKey(v) {
  return typeof v === 'string' && v.trim().length >= 10 && !/\*|\.\.\.|•/.test(v);
}

// ── Settings Validation ─────────────────────────────────────────────────────
function sanitizeSettings(raw, masterProfile = null) {
  if (!raw || typeof raw !== 'object') raw = {};

  let candidateTz = getSystemTimezone();
  try {
    const { detectCandidateTimezone } = require('./geo-helper');
    candidateTz = detectCandidateTimezone(masterProfile || {}) || getSystemTimezone();
  } catch (_) {}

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

  const hours = parseInt(sanitized.freshness_hours, 10);
  sanitized.freshness_hours = (!isNaN(hours) && hours >= 0 && hours <= 720) ? hours : 24;

  const score = parseInt(sanitized.score_threshold, 10);
  sanitized.score_threshold = (!isNaN(score) && score >= 40 && score <= 95) ? score : 60;

  if (Array.isArray(raw.target_titles)) {
    sanitized.target_titles = raw.target_titles;
    sanitized.target_roles = raw.target_titles;
  } else if (Array.isArray(raw.target_roles)) {
    sanitized.target_titles = raw.target_roles;
    sanitized.target_roles = raw.target_roles;
  }

  if (Array.isArray(raw.locations)) {
    sanitized.locations = raw.locations;
    sanitized.target_locations = raw.locations;
  } else if (Array.isArray(raw.target_locations)) {
    sanitized.locations = raw.target_locations;
    sanitized.target_locations = raw.target_locations;
  }

  const radius = parseInt(sanitized.commute_radius_km, 10);
  sanitized.commute_radius_km = (!isNaN(radius) && radius >= 0 && radius <= 100) ? radius : 50;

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
function factoryResetSettings(options = {}) {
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
  if (options && options.wipeSecrets === true) {
    secretsVault.clearSecrets();
  }
  return resetData;
}

// ── Read Current Settings ───────────────────────────────────────────────────
function getSettings(masterProfile = null) {
  if (!masterProfile) {
    try {
      const profilePath = getProfilePath();
      masterProfile = readJsonFile(profilePath, {});
    } catch (_) {}
  }
  const apiKeys = readVaultApiKeys();
  const settingsPath = getSettingsPath();
  const parsed = readJsonFile(settingsPath, null) || {};
  const merged = (apiKeys && Object.keys(apiKeys).length > 0)
    ? { ...parsed, api_keys: apiKeys }
    : parsed;
  return sanitizeSettings(merged, masterProfile);
}

// ── Update Preferences (NEVER touches secrets.json) ─────────────────────────
function updateSettings(partial = {}, masterProfile = null) {
  if (!masterProfile) {
    try {
      const profilePath = getProfilePath();
      masterProfile = readJsonFile(profilePath, {});
    } catch (_) {}
  }
  const current = getSettings(masterProfile);
  const { api_keys: _ignoredIncomingKeys, ...safePartial } = (partial && typeof partial === 'object') ? partial : {};
  const { api_keys: currentVaultKeys, ...currentPrefs } = current;

  const mergedPrefs = {
    ...currentPrefs,
    ...safePartial,
    boards_enabled: { ...currentPrefs.boards_enabled, ...(safePartial.boards_enabled || {}) },
  };

  const validatedPrefs = sanitizeSettings(mergedPrefs, masterProfile);
  delete validatedPrefs.api_keys;

  const settingsPath = getSettingsPath();
  writeJsonFile(settingsPath, validatedPrefs);

  if (safePartial.timezone && masterProfile && typeof masterProfile === 'object') {
    masterProfile.timezone = safePartial.timezone;
    try {
      const profilePath = getProfilePath();
      writeJsonFile(profilePath, masterProfile);
    } catch (_) {}
  }

  return currentVaultKeys && Object.keys(currentVaultKeys).length > 0
    ? { ...validatedPrefs, api_keys: currentVaultKeys }
    : validatedPrefs;
}

// ── Parse Human-Readable Schedule Input ─────────────────────────────────────
function parseHumanSchedule(input) {
  if (!input || typeof input !== 'string') return null;
  const clean = input.toLowerCase().trim();

  const humanMap = {
    'hourly':               SCHEDULE_PRESETS['HOURLY'],
    'every hour':           SCHEDULE_PRESETS['HOURLY'],
    '1h':                   SCHEDULE_PRESETS['HOURLY'],
    'every 2 hours':        { cron: '0 */2 * * *', desc: 'Every 2 hours' },
    'every 2h':             { cron: '0 */2 * * *', desc: 'Every 2 hours' },
    '2h':                   { cron: '0 */2 * * *', desc: 'Every 2 hours' },
    'every 3 hours':        { cron: '0 */3 * * *', desc: 'Every 3 hours' },
    'every 4 hours':        SCHEDULE_PRESETS['4H'],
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

  const parts = clean.split(/\s+/);
  if (parts.length === 5) {
    return { cron: input.trim(), desc: `Custom cron: ${input.trim()}` };
  }

  return null;
}

// ── Synchronize Master Profile to Settings ──────────────────────────────────
function syncProfileToSettings(profile) {
  if (!profile || typeof profile !== 'object') {
    return getSettings();
  }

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

// ── Explicit Encrypted Vault Key Operations ─────────────────────────────────
function getGeminiKeyPool() {
  const apiKeys = readVaultApiKeys();
  if (!apiKeys || typeof apiKeys !== 'object') return [];
  if (Array.isArray(apiKeys.gemini_keys)) {
    return apiKeys.gemini_keys;
  }
  if (isValidRawApiKey(apiKeys.gemini)) {
    const k = apiKeys.gemini.trim();
    return [{
      id: 'key_default',
      key: k,
      key_fingerprint: computeKeyFingerprint(k),
      email: 'Default Account',
      label: 'Default Account',
      masked: k.length > 8 ? `${k.slice(0, 4)}...${k.slice(-4)}` : '••••••••',
      is_active: true,
      added_at: new Date().toISOString()
    }];
  }
  return [];
}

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

  const apiKeys = readVaultApiKeys();
  const fallbackCandidates = [
    { id: 'key_legacy', key: apiKeys?.gemini, label: 'Primary Account' },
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

  const apiKeys = { ...readVaultApiKeys() };
  let pool = Array.isArray(apiKeys.gemini_keys) ? [...apiKeys.gemini_keys] : [];

  const fingerprint = computeKeyFingerprint(cleanKey);
  const existingIdx = pool.findIndex(k => k && (k.key === cleanKey || (k.key_fingerprint && k.key_fingerprint === fingerprint)));
  const cleanEmail = String(email || '').trim();
  const cleanLabel = String(label || cleanEmail || `Gemini Key #${pool.length + 1}`).trim();
  const masked = cleanKey.length > 8 ? `${cleanKey.slice(0, 4)}...${cleanKey.slice(-4)}` : '••••••••';
  const id = 'key_' + Math.random().toString(36).substring(2, 10);
  const nowIso = new Date().toISOString();

  if (existingIdx !== -1) {
    pool[existingIdx] = {
      ...pool[existingIdx],
      key: cleanKey,
      email: cleanEmail || pool[existingIdx].email,
      label: cleanLabel || pool[existingIdx].label,
      key_fingerprint: fingerprint,
      masked,
      ...(verified_at ? { verified_at } : {}),
      ...(typeof models_count === 'number' ? { models_count } : {}),
      ...(top_model ? { top_model } : {}),
      is_active: true,
      updated_at: nowIso
    };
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

  apiKeys.gemini_keys = pool;
  apiKeys.gemini = pool.find(k => k && k.is_active !== false)?.key || cleanKey;
  secretsVault.writeSecrets(apiKeys);
  updateSettings({ llm_provider: 'gemini' });

  return pool;
}

function removeGeminiKeyFromPool(idOrKey) {
  const apiKeys = { ...readVaultApiKeys() };
  if (!Array.isArray(apiKeys.gemini_keys)) {
    return [];
  }
  apiKeys.gemini_keys = apiKeys.gemini_keys.filter(
    k => k && k.id !== idOrKey && k.key !== idOrKey
  );
  const nextActive = apiKeys.gemini_keys.find(k => k && k.is_active !== false && isValidRawApiKey(k.key)) || apiKeys.gemini_keys[0];
  if (nextActive && isValidRawApiKey(nextActive.key)) {
    apiKeys.gemini = nextActive.key;
  } else {
    delete apiKeys.gemini;
  }
  secretsVault.writeSecrets(apiKeys);
  return apiKeys.gemini_keys;
}

function toggleGeminiKeyStatus(id, isActive) {
  const apiKeys = { ...readVaultApiKeys() };
  if (!Array.isArray(apiKeys.gemini_keys)) {
    return [];
  }
  const item = apiKeys.gemini_keys.find(k => k && k.id === id);
  if (item) {
    item.is_active = typeof isActive === 'boolean' ? isActive : !item.is_active;
    item.updated_at = new Date().toISOString();
    const nextActive = apiKeys.gemini_keys.find(k => k && k.is_active !== false && isValidRawApiKey(k.key));
    if (nextActive) {
      apiKeys.gemini = nextActive.key;
    }
    secretsVault.writeSecrets(apiKeys);
  }
  return apiKeys.gemini_keys;
}

function updateGeminiKeyInPool(id, updates = {}) {
  const apiKeys = { ...readVaultApiKeys() };
  if (!Array.isArray(apiKeys.gemini_keys)) {
    return null;
  }
  const item = apiKeys.gemini_keys.find(k => k && k.id === id);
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

  if (item.is_active && isValidRawApiKey(item.key)) {
    apiKeys.gemini = item.key;
  }
  secretsVault.writeSecrets(apiKeys);
  return item;
}

function setBoardApiCredentials(boardKey, credsObj) {
  if (!boardKey || !credsObj || typeof credsObj !== 'object') {
    throw new Error('Board key and credentials object are required');
  }
  const apiKeys = { ...readVaultApiKeys() };
  apiKeys[boardKey] = { ...(apiKeys[boardKey] || {}), ...credsObj };
  secretsVault.writeSecrets(apiKeys);
  return apiKeys[boardKey];
}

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

bootHydrateApiKeys();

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
  syncProfileToSettings,
  bootHydrateApiKeys,
  getGeminiKeyPool,
  getGeminiKeysPool: getGeminiKeyPool,
  getActiveGeminiKeys,
  addGeminiKeyToPool,
  removeGeminiKeyFromPool,
  toggleGeminiKeyStatus,
  updateGeminiKeyInPool,
  setBoardApiCredentials,
  withSecretsLock,
  computeKeyFingerprint,
};

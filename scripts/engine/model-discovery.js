/**
 * scripts/engine/model-discovery.js
 * Live Daily Top-10 Model Discovery & Self-Healing Waterfall Engine.
 * Discovers active models from provider APIs (e.g. Google Gemini models.list),
 * algorithmically ranks the newest capable models into a Top 10 + Reserve pool,
 * caches for 24 hours, and auto-replaces any model that returns HTTP 404.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { readJsonFile, invalidateJsonFileCache } = require('../core/common-utils');

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours daily refresh
const EXCLUDED_FAMILY_RE = /\b(?:embedding|embed|imagen|veo|aqa|tts|audio|live|native-audio|robotics|computer-use|learnlm|vision-only|bison|gecko|deep-research|lyria|genie|nano-banana|image|transcribe|translate|decision|antigravity)\b/i;

function getLiveModelsCachePath() {
  const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data');
  const cfgDir = path.join(dataDir, 'config');
  if (!fs.existsSync(cfgDir)) {
    try { fs.mkdirSync(cfgDir, { recursive: true }); } catch (_) { }
  }
  return path.join(cfgDir, 'live-models-cache.json');
}

/**
 * Extracts semantic version, tier priority, and stability from any model ID.
 * Zero hardcoded model lists: works automatically for future versions (4.x, 5.x, etc.).
 */
function parseModelMetadata(raw = {}) {
  const rawName = String(raw.name || raw.modelId || raw.id || '');
  const modelId = rawName.replace(/^models\//i, '').trim();
  const lower = modelId.toLowerCase();

  // Extract major.minor version (e.g. gemini-3.8-flash -> 3.8, gemini-4-hydrogen -> 4.0, gemma-4-31b-it -> 4.0)
  const verMatch = lower.match(/(?:gemini|gemma)-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
  const versionScore = major * 100 + minor;

  const isGemma = lower.startsWith('gemma');
  const familyScore = isGemma ? 1 : 2;

  let tier = 'other';
  let tierScore = 1;
  let defaultRpm = 5;
  let defaultRpd = 20;
  let defaultTpm = 250000;
  let role = 'flagship';

  if (lower.includes('flash-lite')) {
    tier = 'flash-lite';
    tierScore = 2;
    defaultRpm = 15;
    defaultRpd = 500;
    defaultTpm = 250000;
    role = 'workhorse';
  } else if (lower.includes('flash') || /^gemini-\d+(?:\.\d+)?-[a-z]+/i.test(lower) && !lower.includes('pro')) {
    tier = 'flash';
    tierScore = 4;
    defaultRpm = 5;
    defaultRpd = 20;
    defaultTpm = 250000;
    role = 'flagship';
  } else if (lower.includes('pro')) {
    tier = 'pro';
    tierScore = 3;
    defaultRpm = 5;
    defaultRpd = 20;
    defaultTpm = 250000;
    role = 'flagship';
  } else if (isGemma) {
    tier = 'gemma';
    tierScore = 1;
    defaultRpm = 30;
    defaultRpd = 14400;
    defaultTpm = 16000;
    role = 'gemma';
  }

  let stabilityScore = 3; // GA
  if (/(?:-exp|\bexp\b)/i.test(lower)) stabilityScore = 1;
  else if (/preview/i.test(lower)) stabilityScore = 2;
  if (/-\d{3,}$|-\d{4}-\d{2}/.test(lower)) stabilityScore = 0; // dated/numbered snapshot

  const contextWindow = Number(raw.inputTokenLimit || raw.contextWindow || 1048576);

  return {
    modelId,
    id: modelId,
    displayName: raw.displayName || modelId,
    description: raw.description || `${tier} tier model (${modelId})`,
    role,
    rpm: raw.rpm || defaultRpm,
    rpd: raw.rpd || defaultRpd,
    tpm: raw.tpm || defaultTpm,
    contextWindow,
    max_tokens: contextWindow,
    _meta: {
      family: isGemma ? 'gemma' : 'gemini',
      familyScore,
      versionScore,
      tier,
      tierScore,
      stabilityScore,
      dedupeKey: `${isGemma ? 'gemma' : 'gemini'}:${versionScore}:${tier}`
    }
  };
}

/**
 * Ranks raw provider models into Top 10 + Reserve candidates.
 */
function rankTop10Models(rawModels = [], blacklistedIds = []) {
  const blacklistSet = new Set((Array.isArray(blacklistedIds) ? blacklistedIds : []).map(s => String(s).toLowerCase()));
  const candidates = [];

  for (const raw of rawModels) {
    const methods = Array.isArray(raw.supportedGenerationMethods) ? raw.supportedGenerationMethods : ['generateContent'];
    if (!methods.includes('generateContent')) continue;

    const parsed = parseModelMetadata(raw);
    if (!parsed.modelId) continue;
    if (EXCLUDED_FAMILY_RE.test(parsed.modelId)) continue;
    if (blacklistSet.has(parsed.modelId.toLowerCase())) continue;
    if (parsed._meta.versionScore === 0) continue;

    candidates.push(parsed);
  }

  // Sort by: familyScore DESC (Gemini before Gemma), versionScore DESC, tierScore DESC, stabilityScore DESC
  candidates.sort((a, b) => {
    if (b._meta.familyScore !== a._meta.familyScore) return b._meta.familyScore - a._meta.familyScore;
    if (b._meta.versionScore !== a._meta.versionScore) return b._meta.versionScore - a._meta.versionScore;
    if (b._meta.tierScore !== a._meta.tierScore) return b._meta.tierScore - a._meta.tierScore;
    if (b._meta.stabilityScore !== a._meta.stabilityScore) return b._meta.stabilityScore - a._meta.stabilityScore;
    return a.modelId.localeCompare(b.modelId);
  });

  // Deduplicate numbered/dated snapshots when canonical GA/preview exists for same family+version+tier
  const seenKeys = new Set();
  const deduped = [];
  for (const c of candidates) {
    if (!seenKeys.has(c._meta.dedupeKey)) {
      seenKeys.add(c._meta.dedupeKey);
      const { _meta, ...clean } = c;
      deduped.push(clean);
    }
  }

  return {
    top10: deduped.slice(0, 10),
    reserve: deduped.slice(10)
  };
}

/**
 * Fetches live models from Google Gemini models.list REST API (with pagination).
 */
async function fetchLiveModelsFromProvider(apiKey, fetchFn = global.fetch) {
  if (!apiKey || typeof fetchFn !== 'function') return [];
  const all = [];
  let pageToken = '';
  for (let page = 0; page < 5; page++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100${tokenParam}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetchFn(url, { method: 'GET' });
    if (!res.ok) {
      throw new Error(`models.list HTTP ${res.status}`);
    }
    const data = await res.json();
    if (Array.isArray(data?.models)) all.push(...data.models);
    if (!data?.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return all;
}

function readLiveModelsCache() {
  const cachePath = getLiveModelsCachePath();
  return readJsonFile(cachePath, null);
}

function writeLiveModelsCache(payload) {
  const cachePath = getLiveModelsCachePath();
  fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2), 'utf8');
  invalidateJsonFileCache(cachePath);
}

/**
 * Returns the active Top-10 waterfall (cached live models if valid, otherwise seedModels).
 */
function getActiveWaterfall(seedModels = []) {
  const cache = readLiveModelsCache();
  if (cache && Array.isArray(cache.models) && cache.models.length > 0) {
    return cache.models.map(m => ({
      ...m,
      id: m.modelId || m.id,
      modelId: m.modelId || m.id,
      max_tokens: m.contextWindow || m.max_tokens || 1048576
    }));
  }
  return seedModels;
}

/**
 * Refreshes the daily Top-10 cache if expired (>24h) or forceRefresh is true.
 */
async function refreshDailyTop10({ apiKey, forceRefresh = false, fetchFn = global.fetch, seedModels = [] } = {}) {
  const now = Date.now();
  const existing = readLiveModelsCache();
  if (!forceRefresh && existing && Array.isArray(existing.models) && existing.models.length > 0 && existing.expiresAt > now) {
    return { ...existing, refreshed: false, source: 'cache' };
  }

  if (!apiKey) {
    return {
      refreshed: false,
      source: 'seed',
      updatedAt: existing?.updatedAt || null,
      expiresAt: existing?.expiresAt || null,
      models: getActiveWaterfall(seedModels),
      reserve: existing?.reserve || []
    };
  }

  const rawModels = await fetchLiveModelsFromProvider(apiKey, fetchFn);
  const blacklisted = Array.isArray(existing?.blacklisted) ? existing.blacklisted : [];
  const { top10, reserve } = rankTop10Models(rawModels, blacklisted);

  if (top10.length === 0) {
    return {
      refreshed: false,
      source: 'seed_fallback',
      models: getActiveWaterfall(seedModels),
      reserve: []
    };
  }

  const payload = {
    updatedAt: new Date(now).toISOString(),
    expiresAt: now + CACHE_TTL_MS,
    source: 'live_api',
    blacklisted,
    models: top10,
    reserve
  };
  writeLiveModelsCache(payload);
  return { refreshed: true, ...payload };
}

/**
 * Self-healing 404 / zero-quota handler: evicts a deprecated/404 or limit:0 model
 * from Top 10 and immediately promotes the next live reserve model.
 * Seeds cache automatically from seedModels if live-models-cache.json doesn't exist yet.
 */
function evictDeadModelAndReplace(modelId, seedModels = []) {
  if (!modelId) return false;
  let cache = readLiveModelsCache();
  if (!cache || !Array.isArray(cache.models)) {
    if (!Array.isArray(seedModels) || seedModels.length === 0) return false;
    const now = Date.now();
    cache = {
      updatedAt: new Date(now).toISOString(),
      expiresAt: now + CACHE_TTL_MS,
      source: 'seed_eviction',
      blacklisted: [],
      models: seedModels.map(m => ({ ...m })),
      reserve: []
    };
  }

  const targetLower = String(modelId).toLowerCase();
  const idx = cache.models.findIndex(m => String(m.modelId || m.id).toLowerCase() === targetLower);
  if (idx === -1) return false;

  cache.blacklisted = [...new Set([...(cache.blacklisted || []), modelId])];
  cache.models.splice(idx, 1);
  if (Array.isArray(cache.reserve) && cache.reserve.length > 0) {
    const promoted = cache.reserve.shift();
    if (promoted) cache.models.push(promoted);
  }
  cache.updatedAt = new Date().toISOString();
  writeLiveModelsCache(cache);
  return true;
}

/**
 * Safely ensures live-models-cache.json is populated and < 24h fresh using
 * the first active Gemini key in settings or environment. Never throws.
 */
async function ensureFreshLiveModels({ forceRefresh = false, seedModels = [], fetchFn = global.fetch } = {}) {
  try {
    let apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
    if (!apiKey) {
      try {
        const settingsHelper = require('../core/settings-helper');
        const pool = settingsHelper.getGeminiKeysPool ? settingsHelper.getGeminiKeysPool() : [];
        const activeKeyObj = pool.find(k => k && k.is_active !== false && k.key);
        if (activeKeyObj?.key) apiKey = activeKeyObj.key;
        else {
          const s = settingsHelper.getSettings ? settingsHelper.getSettings() : {};
          apiKey = s?.api_keys?.gemini || s?.api_keys?.google || '';
        }
      } catch (_) { }
    }
    if (!apiKey) return { refreshed: false, source: 'no_api_key', models: getActiveWaterfall(seedModels) };
    return await refreshDailyTop10({ apiKey, forceRefresh, fetchFn, seedModels });
  } catch (err) {
    return { refreshed: false, source: 'error', error: err.message, models: getActiveWaterfall(seedModels) };
  }
}

module.exports = {
  CACHE_TTL_MS,
  parseModelMetadata,
  rankTop10Models,
  fetchLiveModelsFromProvider,
  getActiveWaterfall,
  refreshDailyTop10,
  evictDeadModelAndReplace,
  ensureFreshLiveModels,
  readLiveModelsCache,
  getLiveModelsCachePath
};

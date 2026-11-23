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

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours daily refresh
const EXCLUDED_FAMILY_RE = /\b(?:embedding|embed|imagen|veo|aqa|tts|audio|robotics|computer-use|learnlm|vision-only|bison|gecko)\b/i;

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

  // Extract major.minor version (e.g. gemini-3.8-flash -> 3.8, gemma-4-31b-it -> 4.0)
  const verMatch = lower.match(/(?:gemini|gemma)-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
  const versionScore = major * 100 + minor;

  let tier = 'other';
  let tierScore = 1;
  let defaultRpm = 10;
  let defaultRpd = 50;

  if (lower.includes('flash-lite')) {
    tier = 'flash-lite';
    tierScore = 2;
    defaultRpm = 15;
    defaultRpd = 1500;
  } else if (lower.includes('flash')) {
    tier = 'flash';
    tierScore = 4;
    defaultRpm = 10;
    defaultRpd = 250;
  } else if (lower.includes('pro')) {
    tier = 'pro';
    tierScore = 3;
    defaultRpm = 5;
    defaultRpd = 50;
  } else if (lower.startsWith('gemma')) {
    tier = 'gemma';
    tierScore = 1;
    defaultRpm = 10;
    defaultRpd = 50;
  }

  let stabilityScore = 3; // GA
  if (/(?:-exp|\bexp\b)/i.test(lower)) stabilityScore = 1;
  else if (/preview/i.test(lower)) stabilityScore = 2;
  if (/-\d{3,}$|-\d{4}-\d{2}/.test(lower)) stabilityScore = 0; // dated/numbered snapshot

  const contextWindow = Number(raw.inputTokenLimit || raw.contextWindow || 1048576);
  const tpm = Math.min(1000000, contextWindow);

  return {
    modelId,
    id: modelId,
    displayName: raw.displayName || modelId,
    description: raw.description || `${tier} tier model (${modelId})`,
    rpm: raw.rpm || defaultRpm,
    rpd: raw.rpd || defaultRpd,
    tpm: raw.tpm || tpm,
    contextWindow,
    max_tokens: contextWindow,
    _meta: {
      family: lower.startsWith('gemma') ? 'gemma' : 'gemini',
      versionScore,
      tier,
      tierScore,
      stabilityScore,
      dedupeKey: `${lower.startsWith('gemma') ? 'gemma' : 'gemini'}:${versionScore}:${tier}`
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

  // Sort by: versionScore DESC, tierScore DESC, stabilityScore DESC
  candidates.sort((a, b) => {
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
 * Fetches live models from Google Gemini models.list REST API.
 */
async function fetchLiveModelsFromProvider(apiKey, fetchFn = global.fetch) {
  if (!apiKey || typeof fetchFn !== 'function') return [];
  const url = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(apiKey)}`;
  const res = await fetchFn(url, { method: 'GET' });
  if (!res.ok) {
    throw new Error(`models.list HTTP ${res.status}`);
  }
  const data = await res.json();
  return Array.isArray(data?.models) ? data.models : [];
}

function readLiveModelsCache() {
  const cachePath = getLiveModelsCachePath();
  if (!fs.existsSync(cachePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cachePath, 'utf8'));
  } catch (_) {
    return null;
  }
}

function writeLiveModelsCache(payload) {
  const cachePath = getLiveModelsCachePath();
  fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2), 'utf8');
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
 * Self-healing 404 handler: evicts a deprecated/404 model from Top 10
 * and immediately promotes the next live reserve model.
 */
function evictDeadModelAndReplace(modelId) {
  if (!modelId) return false;
  const cache = readLiveModelsCache();
  if (!cache || !Array.isArray(cache.models)) return false;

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

module.exports = {
  CACHE_TTL_MS,
  parseModelMetadata,
  rankTop10Models,
  fetchLiveModelsFromProvider,
  getActiveWaterfall,
  refreshDailyTop10,
  evictDeadModelAndReplace,
  readLiveModelsCache,
  getLiveModelsCachePath
};

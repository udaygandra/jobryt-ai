/**
 * scripts/engine/model-discovery.js
 * Live Daily Top-10 Free-Tier Model Discovery & Self-Healing Waterfall Engine.
 * Discovers active models from Google Gemini models.list via x-goog-api-key header,
 * algorithmically ranks the newest capable models into a Top 10 + Reserve pool,
 * optionally runs a fast bounded-parallel 1-token free-tier liveness probe to filter
 * out billing-only / limit:0 models, caches for 24h, and auto-replaces any 404 model.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { readJsonFile, writeFileAtomicSync, invalidateJsonFileCache } = require('../core/common-utils');

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours daily refresh
const EXCLUDED_FAMILY_RE = /\b(?:embedding|embed|imagen|veo|aqa|tts|audio|live|native-audio|robotics|computer-use|learnlm|vision-only|bison|gecko|deep-research|lyria|genie|nano-banana|image|transcribe|translate|decision|antigravity)\b/i;

let _inflightRefreshPromise = null;

function getLiveModelsCachePath() {
  const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data');
  const cfgDir = path.join(dataDir, 'config');
  if (!fs.existsSync(cfgDir)) {
    try { fs.mkdirSync(cfgDir, { recursive: true }); } catch (_) { }
  }
  return path.join(cfgDir, 'live-models-cache.json');
}

/**
 * Extracts semantic version, tier priority, parameter size, and stability from any model ID.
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
  } else if (lower.includes('flash') || (/^gemini-\d+(?:\.\d+)?-[a-z]+/i.test(lower) && !lower.includes('pro'))) {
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

  // Preserve distinct parameter sizes (e.g. gemma-4-31b-it vs gemma-4-26b-a4b-it) and named channels
  // while still collapsing dated/numbered snapshots (e.g. -001, -04-17, -2025-05)
  const sizeMatch = lower.match(/-(\d+b)\b/);
  const sizeNum = sizeMatch ? parseInt(sizeMatch[1], 10) : 0;
  const canonicalBase = lower
    .replace(/-(?:preview|exp|latest)(?:-\d{2,4}(?:-\d{2}){0,2})?$/i, '')
    .replace(/-\d{3,}$/i, '')
    .replace(/-\d{4}-\d{2}(?:-\d{2})?$/i, '')
    .replace(/-\d{2}-\d{2}$/i, '');
  const dedupeKey = isGemma
    ? `gemma:${versionScore}:${sizeMatch ? sizeMatch[1] : canonicalBase}`
    : `gemini:${versionScore}:${tier}:${canonicalBase}`;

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
      sizeNum,
      stabilityScore,
      dedupeKey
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

  // Sort by: familyScore DESC (Gemini before Gemma), versionScore DESC, tierScore DESC, sizeNum DESC, stabilityScore DESC
  candidates.sort((a, b) => {
    if (b._meta.familyScore !== a._meta.familyScore) return b._meta.familyScore - a._meta.familyScore;
    if (b._meta.versionScore !== a._meta.versionScore) return b._meta.versionScore - a._meta.versionScore;
    if (b._meta.tierScore !== a._meta.tierScore) return b._meta.tierScore - a._meta.tierScore;
    if (b._meta.sizeNum !== a._meta.sizeNum) return b._meta.sizeNum - a._meta.sizeNum;
    if (b._meta.stabilityScore !== a._meta.stabilityScore) return b._meta.stabilityScore - a._meta.stabilityScore;
    return a.modelId.localeCompare(b.modelId);
  });

  // Deduplicate numbered/dated snapshots while preserving distinct parameter sizes & variants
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
 * Fetches live models from Google Gemini models.list REST API (with pagination)
 * using the x-goog-api-key header (never exposing API key in URL query strings).
 */
async function fetchLiveModelsFromProvider(apiKey, fetchFn = global.fetch) {
  if (!apiKey || typeof fetchFn !== 'function') return [];
  const all = [];
  let pageToken = '';
  for (let page = 0; page < 5; page++) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://generativelanguage.googleapis.com/v1beta/models?pageSize=100${tokenParam}`;
    const res = await fetchFn(url, {
      method: 'GET',
      headers: { 'x-goog-api-key': apiKey },
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined
    });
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

/**
 * Lightweight 1-token free-tier liveness probe for a single Gemini/Gemma model.
 * Returns { ok: boolean, exclude: boolean, reason: string }.
 */
async function probeSingleModelFreeTier(modelId, apiKey, fetchFn = global.fetch, timeoutMs = 4500) {
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
    const res = await fetchFn(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'ok' }] }],
        generationConfig: { maxOutputTokens: 1 }
      }),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined
    });

    if (res.ok) {
      return { ok: true, exclude: false, reason: 'ok' };
    }

    let bodyText = '';
    try { bodyText = await res.text(); } catch (_) {}

    if (res.status === 404 || res.status === 403) {
      return { ok: false, exclude: true, reason: `http_${res.status}` };
    }
    if (res.status === 429) {
      // Zero free-tier quota (limit: 0) or billing-only -> exclude; temporary RPM throttle -> free-tier capable!
      const isZeroQuota = /\blimit:\s*0\b|"quotaValue"\s*:\s*"0"|billing|free_tier_requests.*0/i.test(bodyText);
      if (isZeroQuota) {
        return { ok: false, exclude: true, reason: 'limit_zero' };
      }
      return { ok: true, exclude: false, reason: 'rpm_active' };
    }
    if (res.status === 400 && /not supported|not found|invalid/i.test(bodyText)) {
      return { ok: false, exclude: true, reason: 'http_400_unsupported' };
    }
    // Transient 5xx or indeterminate -> keep candidate
    return { ok: true, exclude: false, reason: `http_${res.status}_keep` };
  } catch (err) {
    return { ok: true, exclude: false, reason: 'timeout_keep' };
  }
}

/**
 * Bounded-parallel free-tier availability filter: probes candidates in small waves until
 * we have `targetCount` verified free-tier models (+ reserve), filtering out 404 / limit:0 models.
 */
async function probeFreeTierCandidates(candidates = [], apiKey, fetchFn = global.fetch, { targetCount = 10, maxConcurrency = 4, maxProbe = 20 } = {}) {
  if (!apiKey || typeof fetchFn !== 'function' || !Array.isArray(candidates) || candidates.length === 0) {
    return { verified: candidates.slice(0, targetCount), reserve: candidates.slice(targetCount), excluded: [], probedCount: 0 };
  }

  const verified = [];
  const excluded = [];
  let probedCount = 0;
  const toCheck = candidates.slice(0, maxProbe);
  const untouchedTail = candidates.slice(maxProbe);

  for (let i = 0; i < toCheck.length && verified.length < targetCount + 2; i += maxConcurrency) {
    const batch = toCheck.slice(i, i + maxConcurrency);
    const results = await Promise.all(
      batch.map(async (m) => {
        const res = await probeSingleModelFreeTier(m.modelId || m.id, apiKey, fetchFn);
        return { model: m, res };
      })
    );
    probedCount += results.length;
    for (const { model, res } of results) {
      if (res.exclude) {
        excluded.push(model.modelId || model.id);
      } else {
        verified.push(model);
      }
    }
    if (verified.length >= targetCount + 2) {
      const remainingUnprobed = toCheck.slice(i + maxConcurrency);
      return {
        verified: verified.slice(0, targetCount),
        reserve: [...verified.slice(targetCount), ...remainingUnprobed, ...untouchedTail],
        excluded,
        probedCount
      };
    }
  }

  return {
    verified: verified.slice(0, targetCount),
    reserve: [...verified.slice(targetCount), ...untouchedTail],
    excluded,
    probedCount
  };
}

function readLiveModelsCache() {
  const cachePath = getLiveModelsCachePath();
  return readJsonFile(cachePath, null);
}

function writeLiveModelsCache(payload) {
  const cachePath = getLiveModelsCachePath();
  writeFileAtomicSync(cachePath, JSON.stringify(payload, null, 2), 'utf8');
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
 * When verifyFreeTier is true (manual UI sync), probes live candidates to exclude 404/limit:0 models.
 */
async function refreshDailyTop10({
  apiKey,
  forceRefresh = false,
  verifyFreeTier = false,
  resetBlacklist = false,
  fetchFn = global.fetch,
  seedModels = []
} = {}) {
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

  // Single-flight guard: share an active refresh instead of firing duplicate Google API probes
  if (_inflightRefreshPromise) {
    return await _inflightRefreshPromise;
  }

  _inflightRefreshPromise = (async () => {
    const rawModels = await fetchLiveModelsFromProvider(apiKey, fetchFn);
    let blacklisted = (!resetBlacklist && Array.isArray(existing?.blacklisted)) ? [...existing.blacklisted] : [];
    let { top10, reserve } = rankTop10Models(rawModels, blacklisted);
    let probedCount = 0;

    if (verifyFreeTier && (top10.length > 0 || reserve.length > 0)) {
      const combined = [...top10, ...reserve];
      const probeRes = await probeFreeTierCandidates(combined, apiKey, fetchFn, { targetCount: 10 });
      probedCount = probeRes.probedCount;
      if (probeRes.verified.length > 0) {
        top10 = probeRes.verified;
        reserve = probeRes.reserve;
        blacklisted = [...new Set([...blacklisted, ...probeRes.excluded])];
      }
    }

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
      source: verifyFreeTier ? 'live_api_verified' : 'live_api',
      verifiedFreeTier: Boolean(verifyFreeTier),
      probedCount,
      blacklisted,
      models: top10,
      reserve
    };
    writeLiveModelsCache(payload);
    return { refreshed: true, ...payload };
  })();

  try {
    return await _inflightRefreshPromise;
  } finally {
    _inflightRefreshPromise = null;
  }
}

/**
 * Self-healing 404 / zero-quota handler: evicts a deprecated/404 or limit:0 model
 * from Top 10 and immediately promotes the next live reserve model.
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
 * the first active Gemini key in the encrypted vault or environment. Never throws.
 * Defaults to full free-tier verification + blacklist reset whenever the 24h cache expires.
 */
async function ensureFreshLiveModels({
  forceRefresh = false,
  verifyFreeTier = true,
  resetBlacklist = true,
  seedModels = [],
  fetchFn = global.fetch
} = {}) {
  try {
    let apiKey = '';
    try {
      const settingsHelper = require('../core/settings-helper');
      const activeKeys = typeof settingsHelper.getActiveGeminiKeys === 'function'
        ? settingsHelper.getActiveGeminiKeys()
        : [];
      if (activeKeys.length > 0 && activeKeys[0]?.key) {
        apiKey = activeKeys[0].key;
      }
    } catch (_) { }
    if (!apiKey) {
      apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
    }
    if (!apiKey) return { refreshed: false, source: 'no_api_key', models: getActiveWaterfall(seedModels) };
    return await refreshDailyTop10({ apiKey, forceRefresh, verifyFreeTier, resetBlacklist, fetchFn, seedModels });
  } catch (err) {
    return { refreshed: false, source: 'error', error: err.message, models: getActiveWaterfall(seedModels) };
  }
}

module.exports = {
  CACHE_TTL_MS,
  parseModelMetadata,
  rankTop10Models,
  fetchLiveModelsFromProvider,
  probeSingleModelFreeTier,
  probeFreeTierCandidates,
  getActiveWaterfall,
  refreshDailyTop10,
  evictDeadModelAndReplace,
  ensureFreshLiveModels,
  readLiveModelsCache,
  getLiveModelsCachePath
};

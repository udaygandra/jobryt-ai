/**
 * llm-state-manager.js — Gemini Multi-Key Pool & Waterfall Rate-Limiter Engine
 *
 * Implements:
 * 1. Multi-key pool rate tracking across different Google accounts/projects.
 * 2. Sliding-window RPM (requests per minute) and Pacific-midnight RPD tracking per (key, model).
 * 3. Highest-Model-First Round-Robin: Always attempts top tier (gemini-3.8-flash) round-robining
 *    across available keys, and only cascades to lower tiers when all keys are rate-limited on the top tier.
 * 4. Immediate Auto-Revisit: Promotes traffic back to higher tiers the exact second cooldowns expire.
 * 5. Timely State Persistence: Persists state to data/tracking/llm_state.json with zero trial-and-error latency.
 */

const fs = require('fs');
const path = require('path');
const { GEMINI_WATERFALL, getActiveWaterfall, getWaterfallForTask } = require('./gemini-models');
const { evictDeadModelAndReplace } = require('./model-discovery');

function getWaterfall() {
  return getActiveWaterfall();
}
const WATERFALL = getWaterfall();

function resolveStateFilePath() {
  const dataDir = (process.env.DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, '../../data'))).replace(/\\/g, '/');
  const trackingDir = dataDir.endsWith('/tracking') ? dataDir : path.join(dataDir, 'tracking');
  if (!fs.existsSync(trackingDir)) {
    try { fs.mkdirSync(trackingDir, { recursive: true }); } catch (_) {}
  }
  return path.join(trackingDir, 'llm_state.json');
}

function getPacificDateStr() {
  // Quotas reset at midnight Pacific (UTC-8)
  const nowUtc = new Date();
  const pacificTime = new Date(nowUtc.getTime() - (8 * 3600 * 1000));
  return pacificTime.toISOString().split('T')[0];
}

/**
 * Reads and normalizes LLM state from disk.
 * Supports both multi-key pool (`state.keys[keyId].models[modelId]`)
 * and legacy single-key top-level model state (`state[modelId]`).
 */
function getLLMState() {
  const filePath = resolveStateFilePath();
  let state = {};
  try {
    if (fs.existsSync(filePath)) {
      state = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.warn('[LLM State] Error reading state file:', err.message);
  }

  if (!state || typeof state !== 'object') state = {};
  if (!state.keys || typeof state.keys !== 'object') state.keys = {};
  if (!state.round_robin_indexes || typeof state.round_robin_indexes !== 'object') {
    state.round_robin_indexes = {};
  }

  const today = getPacificDateStr();
  const nowSec = Date.now() / 1000;

  // 1. Maintain multi-key state items
  for (const [kId, keyObj] of Object.entries(state.keys)) {
    if (!keyObj || typeof keyObj !== 'object') continue;
    keyObj.models = keyObj.models || {};
    for (const m of getWaterfall()) {
      const mid = m.modelId || m.id;
      if (!keyObj.models[mid]) {
        keyObj.models[mid] = { calls_today: 0, minute: [], blocked_until: 0, day: today, blacklisted: false };
      }
      const s = keyObj.models[mid];
      if (s.day !== today) {
        s.day = today;
        s.calls_today = 0;
        s.blocked_until = 0;
        s.blacklisted = false;
      }
      if (s.blocked_until && s.blocked_until <= nowSec) {
        s.blocked_until = 0;
      }
      if (Array.isArray(s.minute)) {
        s.minute = s.minute.filter(t => nowSec - t < 60);
      }
    }
  }

  // 2. Maintain legacy top-level model items for backward compatibility
  for (const m of getWaterfall()) {
    const mid = m.modelId || m.id;
    if (!state[mid]) {
      state[mid] = { calls_today: 0, minute: [], blocked_until: 0.0, day: today, blacklisted: false };
    }
    const s = state[mid];
    if (s.day !== today) {
      s.day = today;
      s.calls_today = 0;
      s.blocked_until = 0;
      s.blacklisted = false;
    }
    if (s.blocked_until && s.blocked_until <= nowSec) {
      s.blocked_until = 0;
    }
    if (Array.isArray(s.minute)) {
      s.minute = s.minute.filter(t => nowSec - t < 60);
    }
  }

  return state;
}

function saveLLMState(state) {
  const filePath = resolveStateFilePath();
  try {
    fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[LLM State] Error saving state file:', err.message);
  }
}

/**
 * Checks if a specific key is available for a given model.
 */
function isKeyModelAvailable(keyId, m, state, estTokens = 0) {
  const contextMax = m.contextWindow || m.max_tokens || 1048576;
  if (estTokens > contextMax) return false;
  if (m.tpm && estTokens > m.tpm * 0.85) return false;

  const keyObj = state.keys?.[keyId];
  if (!keyObj || keyObj.is_active === false) return false;

  const mid = m.modelId || m.id;
  const s = keyObj.models?.[mid];
  if (!s || s.blacklisted) return false;

  const today = getPacificDateStr();
  if (s.day !== today) {
    s.day = today;
    s.calls_today = 0;
    s.blocked_until = 0;
  }

  const nowSec = Date.now() / 1000;
  if (s.blocked_until && s.blocked_until <= nowSec) {
    s.blocked_until = 0;
  }

  s.minute = (s.minute || []).filter(t => nowSec - t < 60);
  s.minute_tokens = (s.minute_tokens || []).filter(entry => entry && (nowSec - entry.t < 60));

  if (m.tpm && estTokens > 0) {
    const recentTpm = s.minute_tokens.reduce((sum, entry) => sum + (Number(entry.tok) || 0), 0);
    if (recentTpm + estTokens > m.tpm) return false;
  }

  return (
    nowSec >= (s.blocked_until || 0) &&
    s.calls_today < m.rpd &&
    s.minute.length < m.rpm
  );
}

/**
 * Helper to ensure key entry exists in state.
 */
function ensureKeyInState(state, keyItem) {
  if (!keyItem || !keyItem.id) return;
  const today = getPacificDateStr();
  if (!state.keys[keyItem.id]) {
    state.keys[keyItem.id] = {
      id: keyItem.id,
      label: keyItem.label || keyItem.email || 'Default Account',
      email: keyItem.email || '',
      masked: keyItem.masked || (keyItem.key?.length > 8 ? `${keyItem.key.slice(0, 4)}...${keyItem.key.slice(-4)}` : '••••••••'),
      is_active: keyItem.is_active !== false,
      models: {}
    };
  }
  for (const m of getWaterfall()) {
    const mid = m.modelId || m.id;
    if (!state.keys[keyItem.id].models[mid]) {
      state.keys[keyItem.id].models[mid] = { calls_today: 0, minute: [], blocked_until: 0, day: today, blacklisted: false };
    }
  }
}

/**
 * HIGHEST-MODEL-FIRST ROUND-ROBIN KEY & MODEL SELECTION:
 *
 * 1. Iterates from Tier 1 (gemini-3.8-flash) down to Tier 10 (gemini-2.5-flash-lite).
 * 2. Checks all active keys in the pool for that model tier.
 * 3. If any keys are available on that tier, picks one via round-robin and returns immediately!
 * 4. Only if ALL keys are rate-limited on Tier N does it fall back to Tier N+1.
 * 5. As soon as cooldown expires on a higher tier, next request promotes back to top tier immediately.
 */
function getNextAvailableKeyAndModel({ keys = [], estTokens = 0, taskType = 'default' } = {}) {
  const state = getLLMState();
  const nowSec = Date.now() / 1000;

  // If no keys explicitly provided, resolve from settings helper or env
  let activeKeys = Array.isArray(keys) && keys.length > 0 ? keys : [];
  if (activeKeys.length === 0) {
    try {
      const { getSettings } = require('../core/settings-helper');
      const s = getSettings();
      if (s?.api_keys?.gemini_keys && Array.isArray(s.api_keys.gemini_keys) && s.api_keys.gemini_keys.length > 0) {
        activeKeys = s.api_keys.gemini_keys.filter(k => k.is_active !== false);
      } else if (s?.api_keys?.gemini) {
        activeKeys = [{ id: 'default_settings_key', key: s.api_keys.gemini, label: 'Default Account', is_active: true }];
      }
    } catch (_) {}
  }

  // Fallback to environment variable if still empty
  if (activeKeys.length === 0 && process.env.GEMINI_API_KEY) {
    activeKeys = [{ id: 'env_key', key: process.env.GEMINI_API_KEY, label: 'Environment Key', is_active: true }];
  }

  // Ensure all keys are represented in state
  for (const k of activeKeys) {
    ensureKeyInState(state, k);
  }

  let earliestUnlock = Infinity;
  let fallbackChoice = null;

  const taskWaterfall = getWaterfallForTask(taskType);

  // Iterate over models in strict task-aware waterfall priority order
  for (const m of taskWaterfall) {
    const mid = m.modelId || m.id;
    const contextMax = m.contextWindow || m.max_tokens || 1048576;
    if (estTokens > contextMax) continue;

    const availableKeys = [];

    for (const k of activeKeys) {
      if (isKeyModelAvailable(k.id, m, state, estTokens)) {
        availableKeys.push(k);
      } else {
        const s = state.keys?.[k.id]?.models?.[mid];
        if (s && !s.blacklisted && s.calls_today < m.rpd) {
          const unlockTime = Math.max(
            s.blocked_until || 0,
            (s.minute && s.minute.length >= m.rpm) ? (s.minute[0] + 60) : nowSec
          );
          if (unlockTime < earliestUnlock) {
            earliestUnlock = unlockTime;
            fallbackChoice = { model: m, key: k.key, keyId: k.id, email: k.email || k.label };
          }
        }
      }
    }

    // If one or more keys are available on this model tier, ROUND-ROBIN across them!
    if (availableKeys.length > 0) {
      const currentIndex = state.round_robin_indexes[mid] || 0;
      const chosenKey = availableKeys[currentIndex % availableKeys.length];
      state.round_robin_indexes[mid] = (currentIndex + 1) % availableKeys.length;
      saveLLMState(state);

      return {
        model: m,
        modelId: mid,
        key: chosenKey.key,
        keyId: chosenKey.id,
        email: chosenKey.email || chosenKey.label || '',
        label: chosenKey.label || chosenKey.email || '',
        waitMs: 0,
        state
      };
    }
  }

  // If ALL keys on ALL models in the waterfall are exhausted, calculate minimum waitMs
  saveLLMState(state);
  const waitMs = (earliestUnlock !== Infinity && earliestUnlock > nowSec)
    ? Math.round((earliestUnlock - nowSec) * 1000)
    : 0;

  const defaultKey = activeKeys[0] || { id: 'fallback', key: process.env.GEMINI_API_KEY || '', label: 'Default' };
  const defaultModel = taskWaterfall[0] || getWaterfall()[0];
  return {
    model: fallbackChoice?.model || defaultModel,
    modelId: fallbackChoice?.model?.modelId || defaultModel.modelId,
    key: fallbackChoice?.key || defaultKey.key,
    keyId: fallbackChoice?.keyId || defaultKey.id,
    email: fallbackChoice?.email || defaultKey.label || '',
    waitMs,
    state
  };
}

/**
 * Records a successful call for a specific key and model.
 */
function recordKeyModelCall(keyId, modelId, estTokens = 0) {
  const state = getLLMState();
  const nowSec = Date.now() / 1000;
  const today = getPacificDateStr();
  const tokenCount = Math.max(0, Number(estTokens) || 0);

  // 1. Update key-specific state
  if (keyId) {
    state.keys = state.keys || {};
    if (!state.keys[keyId]) {
      state.keys[keyId] = { id: keyId, label: keyId, is_active: true, models: {} };
    }
    const kObj = state.keys[keyId];
    kObj.models = kObj.models || {};
    const s = kObj.models[modelId] || { calls_today: 0, minute: [], minute_tokens: [], blocked_until: 0, day: today, blacklisted: false };
    s.minute = (s.minute || []).filter(t => nowSec - t < 60);
    s.minute.push(nowSec);
    s.minute_tokens = (s.minute_tokens || []).filter(e => e && (nowSec - e.t < 60));
    if (tokenCount > 0) s.minute_tokens.push({ t: nowSec, tok: tokenCount });
    s.calls_today = (s.calls_today || 0) + 1;
    kObj.models[modelId] = s;
  }

  // 2. Also update top-level model state for backward compatibility
  const topS = state[modelId] || { calls_today: 0, minute: [], minute_tokens: [], blocked_until: 0, day: today };
  topS.minute = (topS.minute || []).filter(t => nowSec - t < 60);
  topS.minute.push(nowSec);
  topS.minute_tokens = (topS.minute_tokens || []).filter(e => e && (nowSec - e.t < 60));
  if (tokenCount > 0) topS.minute_tokens.push({ t: nowSec, tok: tokenCount });
  topS.calls_today = (topS.calls_today || 0) + 1;
  state[modelId] = topS;

  saveLLMState(state);
}

/**
 * Records a rate limit or server error for a specific key and model.
 * On 429: marks only that key as blocked for 60s, allowing other keys to continue.
 * On daily quota: sets calls_today = model.rpd.
 * On limit:0 (zero free-tier quota) or 404/unsupported: blacklists and evicts model from Top 10.
 */
function recordKeyModelError(keyId, modelId, error) {
  const state = getLLMState();
  const nowSec = Date.now() / 1000;
  const today = getPacificDateStr();
  const errMsg = (typeof error === 'string' ? error : (error?.message || '')).toLowerCase();
  const modelConfig = getWaterfall().find(m => (m.modelId === modelId || m.id === modelId));

  const applyErrorToState = (s) => {
    const isZeroFreeQuota = /limit:\s*0\b/.test(errMsg) && (errMsg.includes('free_tier') || errMsg.includes('quota'));
    if (isZeroFreeQuota || errMsg.includes('404') || errMsg.includes('not found') || errMsg.includes('no longer available') || errMsg.includes('is not supported for this api') || errMsg.includes('is not supported for generatecontent')) {
      s.blacklisted = true;
      evictDeadModelAndReplace(modelId, GEMINI_WATERFALL);
      console.warn(`🚫 Model [${modelId}] blacklisted/evicted for key [${keyId || 'default'}] (${errMsg.slice(0, 80)}).`);
    } else if (errMsg.includes('429') || errMsg.includes('resource_exhausted') || errMsg.includes('quota exceeded')) {
      if (errMsg.includes('per day') || errMsg.includes('daily')) {
        s.calls_today = modelConfig ? modelConfig.rpd : 99999;
        console.warn(`⏳ Key [${keyId || 'default'}] reached daily quota on [${modelId}].`);
      } else {
        s.blocked_until = nowSec + 60; // 60s rolling cooldown
        console.warn(`⏳ Key [${keyId || 'default'}] blocked for 60s (RPM/TPM limit) on [${modelId}].`);
      }
    } else if (errMsg.includes('skipped slow')) {
      s.blocked_until = nowSec + 300; // 5-minute bypass for high-latency tiers during interactive requests
    } else if (errMsg.includes('timeout') || errMsg.includes('aborted') || errMsg.includes('504') || errMsg.includes('etimedout') || errMsg.includes('econnreset') || errMsg.includes('fetch failed')) {
      s.blocked_until = nowSec + 300; // 5-minute cooldown on upstream stall/timeout/network failure so waterfall routes directly to fast tiers
      console.warn(`⚠️ Key [${keyId || 'default'}] timeout/stall on [${modelId}]. Blocked for 300s.`);
    } else if (errMsg.includes('500') || errMsg.includes('503') || errMsg.includes('service unavailable')) {
      s.blocked_until = nowSec + 60; // 60s cooldown so waterfall advances immediately to next model/key
      console.warn(`⚠️ Key [${keyId || 'default'}] 500/503 error on [${modelId}]. Blocked for 60s.`);
    }
  };

  if (keyId) {
    state.keys = state.keys || {};
    if (!state.keys[keyId]) {
      state.keys[keyId] = { id: keyId, label: keyId, is_active: true, models: {} };
    }
    const kObj = state.keys[keyId];
    kObj.models = kObj.models || {};
    const s = kObj.models[modelId] || { calls_today: 0, minute: [], blocked_until: 0, day: today, blacklisted: false };
    applyErrorToState(s);
    kObj.models[modelId] = s;
  }

  // Also apply to top-level model state for backward compatibility
  const topS = state[modelId] || { calls_today: 0, minute: [], blocked_until: 0, day: today };
  applyErrorToState(topS);
  state[modelId] = topS;

  saveLLMState(state);
}

// ── Legacy Single-Key Compatibility Shims ────────────────────────────────────

function isModelAvailable(m, state, estTokens = 0) {
  const mid = m.modelId || m.id;
  const contextMax = m.contextWindow || m.max_tokens || 1048576;
  if (estTokens > contextMax) return false;
  const s = state[mid];
  if (!s || s.blacklisted) return false;

  const today = getPacificDateStr();
  if (s.day !== today) {
    s.day = today;
    s.calls_today = 0;
    s.blocked_until = 0;
  }

  const nowSec = Date.now() / 1000;
  if (s.blocked_until && s.blocked_until <= nowSec) {
    s.blocked_until = 0;
  }

  s.minute = (s.minute || []).filter(t => nowSec - t < 60);

  return (
    nowSec >= (s.blocked_until || 0) &&
    s.calls_today < m.rpd &&
    s.minute.length < m.rpm
  );
}

function getAvailableWaterfallModels(estTokens = 0) {
  const state = getLLMState();
  return getWaterfall().filter(m => isModelAvailable(m, state, estTokens));
}

function getNextWaterfallModel(estTokens = 0) {
  const state = getLLMState();
  const available = getAvailableWaterfallModels(estTokens);
  if (available.length > 0) {
    const chosen = available[0];
    return {
      model: chosen,
      waitMs: 0,
      state: state[chosen.modelId || chosen.id]
    };
  }

  // Calculate shortest wait time across all models
  const nowSec = Date.now() / 1000;
  let minWaitSec = Infinity;
  let fallbackModel = getWaterfall()[0];

  for (const m of getWaterfall()) {
    const mid = m.modelId || m.id;
    const s = state[mid];
    if (s && !s.blacklisted && s.calls_today < m.rpd) {
      const wait = Math.max(
        (s.blocked_until || 0) - nowSec,
        (s.minute && s.minute.length >= m.rpm) ? (s.minute[0] + 60 - nowSec) : 0
      );
      if (wait < minWaitSec) {
        minWaitSec = wait;
        fallbackModel = m;
      }
    }
  }

  return {
    model: fallbackModel,
    waitMs: minWaitSec === Infinity ? 60000 : Math.max(0, Math.ceil(minWaitSec * 1000)),
    state: state[fallbackModel.modelId || fallbackModel.id]
  };
}

function recordModelCall(modelId) {
  recordKeyModelCall(null, modelId);
}

function recordModelError(modelId, error) {
  recordKeyModelError(null, modelId, error);
}

/**
 * Returns comprehensive live model & key pool state for status endpoints and UI badges.
 */
function getActiveModelInfo(poolKeys = []) {
  const state = getLLMState();
  const next = getNextAvailableKeyAndModel({ keys: poolKeys });
  const topModel = getWaterfall()[0];
  const mid = topModel.modelId || topModel.id;
  const nowSec = Date.now() / 1000;

  // Calculate top model earliest revisit across keys
  let topRevisitSec = 0;
  const keyList = Object.values(state.keys || {});
  if (keyList.length > 0) {
    const unblockedKeys = keyList.filter(k => {
      const s = k.models?.[mid];
      return !s || !s.blocked_until || s.blocked_until <= nowSec;
    });
    if (unblockedKeys.length === 0) {
      const earliest = Math.min(...keyList.map(k => k.models?.[mid]?.blocked_until || Infinity));
      if (earliest !== Infinity && earliest > nowSec) {
        topRevisitSec = Math.ceil(earliest - nowSec);
      }
    }
  } else {
    const topState = state[mid] || {};
    if (topState.blocked_until && topState.blocked_until > nowSec) {
      topRevisitSec = Math.ceil(topState.blocked_until - nowSec);
    }
  }

  const activeModelId = next.model ? (next.model.modelId || next.model.id) : mid;
  const activeState = state[activeModelId] || {};

  return {
    provider: 'gemini',
    top_model: mid,
    active_model: activeModelId,
    active_key_id: next.keyId || null,
    active_key_email: next.email || '',
    revisit_in_seconds: topRevisitSec,
    wait_ms: next.waitMs,
    calls_today: activeState.calls_today || 0,
    rpd_limit: next.model?.rpd || 1500,
    is_cooling_down: topRevisitSec > 0,
    total_keys: Object.keys(state.keys || {}).length,
    active_keys: Object.values(state.keys || {}).filter(k => k.is_active !== false).length
  };
}

module.exports = {
  WATERFALL,
  GEMINI_WATERFALL,
  getLLMState,
  saveLLMState,
  getNextAvailableKeyAndModel,
  recordKeyModelCall,
  recordKeyModelError,
  isKeyModelAvailable,
  getNextWaterfallModel,
  getAvailableWaterfallModels,
  isModelAvailable,
  recordModelCall,
  recordModelError,
  getActiveModelInfo
};

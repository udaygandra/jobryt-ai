/**
 * server.js — Jobryt AI Agent Standalone Server
 *
 * Fully modularized Express application:
 *   - /api/status       : System health, candidate summary, metrics
 *   - /api/profile      : Master profile & resume ATS parsing
 *   - /api/jobs         : Pending/Applied/Rejected lists, tailoring, lifecycle tracking
 *   - /api/pipeline     : Multi-board job discovery & custom evaluation
 *   - /api/scheduler    : Autonomous background cron scanning
 *   - /api/settings     : Search parameters & .env configuration
 *   - /api/recruiters   : Hiring manager discovery & LinkedIn outreach
 *   - /api/export       : Excel / CSV application tracking & PDF downloads
 */

const BOOT_START_MS = Date.now();
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const zlib = require('zlib');

/**
 * Computes a deterministic 12-char SHA-256 build hash across all public shell files (HTML/CSS/JS/SW)
 * so browsers and PWA Service Workers automatically rotate caches on every code change with zero hardcoded versions.
 */
function buildPublicShellCache(publicDir) {
  const hash = crypto.createHash('sha256');
  const targets = [];
  for (const sub of ['', 'css', 'js']) {
    const dir = sub ? path.join(publicDir, sub) : publicDir;
    if (!fs.existsSync(dir)) continue;
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isFile() && /\.(?:html|css|js|webmanifest)$/i.test(e.name))
      .map(e => path.join(dir, e.name))
      .sort();
    targets.push(...entries);
  }
  for (const filePath of targets) {
    hash.update(path.relative(publicDir, filePath).replace(/\\/g, '/'));
    hash.update(fs.readFileSync(filePath));
  }
  const bootSalt = BOOT_START_MS.toString(36).slice(-5);
  const assetBuildHash = `${hash.digest('hex').slice(0, 12)}-${bootSalt}`;

  const rawIndexPath = path.join(publicDir, 'index.html');
  const rawIndexHtml = fs.existsSync(rawIndexPath) ? fs.readFileSync(rawIndexPath, 'utf8') : '';
  const stampedIndexHtml = rawIndexHtml
    .replace(/((?:src|href)=["']\/(?:js|css)\/[^"'?]+)(?:\?[^"']*)?(["'])/gi, `$1?h=${assetBuildHash}$2`);

  const rawSwPath = path.join(publicDir, 'sw.js');
  const rawSwJs = fs.existsSync(rawSwPath) ? fs.readFileSync(rawSwPath, 'utf8') : '';
  const stampedSwJs = rawSwJs.replace(/__ASSET_BUILD_HASH__/g, assetBuildHash);

  return { assetBuildHash, stampedIndexHtml, stampedSwJs };
}

// 1. Environment & Utilities
const { loadEnv } = require('./scripts/core/load-env');
loadEnv();

const { getDataDir } = require('./scripts/core/common-utils');
const storageHygiene = require('./scripts/core/storage-hygiene');
const settingsHelper = require('./scripts/core/settings-helper');
const jobsDb = require('./scripts/core/jobs-db');
const { getLLMState, getNextWaterfallModel, getActiveModelInfo } = require('./scripts/engine/llm-state-manager');
const { getActiveWaterfall } = require('./scripts/engine/gemini-models');
const { computeAppReadiness, hasAnyActiveAiKey } = require('./scripts/core/readiness');

// Hydrate board API credentials from persistent settings if not present in environment
const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
try {
  const currentSettings = settingsHelper.getSettings();
  if (currentSettings && currentSettings.api_keys) {
    for (const [, creds] of Object.entries(currentSettings.api_keys)) {
      if (typeof creds === 'object' && creds !== null && !Array.isArray(creds)) {
        for (const [k, v] of Object.entries(creds)) {
          if (FORBIDDEN_PROTO_KEYS.has(k)) continue;
          if (v && typeof v === 'string' && !process.env[k]) {
            process.env[k] = v.trim();
          }
        }
      }
    }
  }
} catch (_) { }

// 2. Modular Express Routers
const profileRoutes = require('./src/routes/profile');
const jobsRoutes = require('./src/routes/jobs');
const pipelineRoutes = require('./src/routes/pipeline');
const schedulerRoutes = require('./src/routes/scheduler');
const settingsRoutes = require('./src/routes/settings');
const recruitersRoutes = require('./src/routes/recruiters');
const exportRoutes = require('./src/routes/export');

const app = express();
app.disable('x-powered-by');
if (String(process.env.TRUST_PROXY || '').trim() === '1' || String(process.env.TRUST_PROXY || '').toLowerCase() === 'true') {
  app.set('trust proxy', 1);
}
const PORT = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 3000;
const HOST = process.env.HOST || '127.0.0.1';
const rootDir = __dirname;
const dataDir = getDataDir();

// Ensure required runtime directories exist & sync immutable static catalogs for Docker volumes
for (const dir of [
  dataDir,
  path.join(dataDir, 'tracking'),
  path.join(dataDir, 'profiles'),
  path.join(dataDir, 'config'),
  path.join(dataDir, 'tailored'),
  path.join(dataDir, 'cache'),
  path.join(rootDir, 'public')
]) {
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (dir !== path.join(rootDir, 'public')) {
      fs.accessSync(dir, fs.constants.W_OK);
    }
  } catch (dirErr) {
    console.error(`[Startup Permission Warning] Directory not writable (${dir}): ${dirErr.message}`);
  }
}
try { storageHygiene.syncStaticSeedData(dataDir); } catch (_) { }

// Initialize SQLite database
jobsDb.getDb();

// Security Headers Middleware (universal defense-in-depth)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
  );
  next();
});

// Optional Timing-Safe Cloud Access Gate (enabled automatically when APP_ACCESS_KEY is set in .env.prod)
// Localhost Docker leaves APP_ACCESS_KEY unset for zero-friction local development.
function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

app.use((req, res, next) => {
  const configuredKey = String(process.env.APP_ACCESS_KEY || '').trim();
  if (!configuredKey) return next();
  if (req.path === '/api/health') return next();

  const expectedUser = String(process.env.APP_ACCESS_USER || 'admin').trim() || 'admin';
  const authHeader = String(req.headers.authorization || '');

  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (timingSafeEqualStr(token, configuredKey)) return next();
  } else if (authHeader.startsWith('Basic ')) {
    try {
      const decoded = Buffer.from(authHeader.slice(6).trim(), 'base64').toString('utf8');
      const sepIdx = decoded.indexOf(':');
      if (sepIdx > -1) {
        const user = decoded.slice(0, sepIdx);
        const pass = decoded.slice(sepIdx + 1);
        if (timingSafeEqualStr(user, expectedUser) && timingSafeEqualStr(pass, configuredKey)) {
          return next();
        }
      }
    } catch (_) {}
  }

  res.setHeader('WWW-Authenticate', 'Basic realm="Jobryt AI", charset="UTF-8"');
  if (req.path.startsWith('/api/')) {
    return res.status(401).json({ success: false, error: 'Authentication required.' });
  }
  return res.status(401).send('Authentication required.');
});

// Lightweight Per-IP Sliding-Window Rate Limiter with bounded memory & periodic pruning
const rateBuckets = new Map();
const MAX_RATE_BUCKET_KEYS = 5000;
function pruneRateBuckets(now = Date.now(), maxWindowMs = 15 * 60 * 1000) {
  for (const [k, timestamps] of rateBuckets.entries()) {
    while (timestamps.length > 0 && now - timestamps[0] > maxWindowMs) {
      timestamps.shift();
    }
    if (timestamps.length === 0) rateBuckets.delete(k);
  }
  while (rateBuckets.size > MAX_RATE_BUCKET_KEYS) {
    const oldestKey = rateBuckets.keys().next().value;
    if (oldestKey === undefined) break;
    rateBuckets.delete(oldestKey);
  }
}
const _ratePruneTimer = setInterval(() => pruneRateBuckets(), 5 * 60 * 1000);
if (typeof _ratePruneTimer.unref === 'function') _ratePruneTimer.unref();

function createRateLimiter(maxRequests, windowMs, { methods = null } = {}) {
  return (req, res, next) => {
    if (Array.isArray(methods) && !methods.includes(req.method)) return next();
    const key = `${req.ip || 'local'}:${req.baseUrl || req.path}:${Array.isArray(methods) ? 'mut' : 'all'}`;
    const now = Date.now();
    if (rateBuckets.size >= MAX_RATE_BUCKET_KEYS && !rateBuckets.has(key)) {
      pruneRateBuckets(now, Math.max(windowMs, 60000));
    }
    let timestamps = rateBuckets.get(key);
    if (!timestamps) {
      timestamps = [];
      rateBuckets.set(key, timestamps);
    }
    while (timestamps.length > 0 && now - timestamps[0] > windowMs) {
      timestamps.shift();
    }
    if (timestamps.length >= maxRequests) {
      return res.status(429).json({ success: false, error: 'Too many requests. Please slow down and try again shortly.' });
    }
    timestamps.push(now);
    next();
  };
}
setInterval(() => {
  const cutoff = Date.now() - 120000;
  for (const [k, ts] of rateBuckets.entries()) {
    if (!ts.length || ts[ts.length - 1] < cutoff) rateBuckets.delete(k);
  }
}, 60000).unref();

// Same-Origin & Content-Type CSRF Guard on state-changing /api requests
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('application/x-www-form-urlencoded') || contentType.startsWith('text/plain')) {
    return res.status(415).json({ success: false, error: 'Unsupported Content-Type: JSON required for API mutations.' });
  }
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'same-site' && secFetchSite !== 'none') {
    return res.status(403).json({ success: false, error: 'Cross-site API mutation blocked.' });
  }
  const origin = req.headers.origin;
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const reqHost = String(req.get('host') || '').toLowerCase();
      if (reqHost && originHost !== reqHost) {
        return res.status(403).json({ success: false, error: 'Cross-origin API mutation blocked.' });
      }
    } catch (_) {
      return res.status(403).json({ success: false, error: 'Invalid Origin header.' });
    }
  }
  next();
});

// Global /api Hard-Deadline Middleware, AbortSignal Propagation & Slow-API Telemetry (Phase 184)
// Ensures NO interactive API call can hang forever; exempts SSE streams and background scan triggers.
app.use('/api', (req, res, next) => {
  const fullPath = `${req.baseUrl || ''}${req.path || ''}`;
  if (fullPath.startsWith('/api/pipeline/stream') || fullPath.startsWith('/api/pipeline/run') || fullPath === '/api/health') {
    return next();
  }
  const isHeavyPipeline = fullPath.startsWith('/api/jobs/apply')
    || fullPath.startsWith('/api/jobs/build-artifacts')
    || fullPath.startsWith('/api/profile/upload-resume');
  const deadlineMs = isHeavyPipeline ? 90000 : 25000;
  const startMs = Date.now();
  const ac = new AbortController();
  req.abortSignal = ac.signal;
  req.timedOut = false;

  const timer = setTimeout(() => {
    req.timedOut = true;
    try { ac.abort(new Error('API deadline exceeded')); } catch (_) { }
    if (!res.headersSent) {
      console.warn(`[API Timeout] ${req.method} ${fullPath} exceeded ${deadlineMs}ms deadline`);
      res.status(504).json({
        success: false,
        timedOut: true,
        error: 'This request took too long. Please try again in a moment.'
      });
    }
  }, deadlineMs);
  if (timer.unref) timer.unref();

  const cleanup = () => {
    clearTimeout(timer);
    const elapsed = Date.now() - startMs;
    if (elapsed >= 3000) {
      console.warn(`[Slow API] ${req.method} ${fullPath} took ${elapsed}ms`);
    }
  };
  res.once('finish', cleanup);
  res.once('close', () => {
    clearTimeout(timer);
    if (!res.writableEnded) {
      try { ac.abort(new Error('Client disconnected')); } catch (_) { }
    }
  });
  next();
});

// Route-scoped higher JSON body limit for resume uploads only; global JSON limit 1mb
app.use('/api/profile/upload-resume', createRateLimiter(30, 60000), express.json({ limit: '8mb' }));
app.use('/api/pipeline', createRateLimiter(60, 60000));
app.use('/api/settings', createRateLimiter(120, 60000, { methods: ['POST', 'PUT', 'PATCH', 'DELETE'] }));
app.use('/api/settings', createRateLimiter(600, 60000, { methods: ['GET'] }));
app.use('/api/env', createRateLimiter(60, 60000));
app.use(express.json({ limit: '1mb' }));

// Zero-dependency native HTTP compression (Brotli preferred, Gzip fallback) for HTML/JSON/JS/CSS >= 1KB.
// Strictly skips SSE streams, HEAD/204/304, and binary downloads so streaming & exports are never buffered.
const COMPRESSIBLE_CT_RE = /^(?:text\/(?:html|css|plain|javascript)|application\/(?:json|javascript|manifest\+json)|image\/svg\+xml)/i;
app.use((req, res, next) => {
  if (req.method === 'HEAD' || req.path.startsWith('/api/pipeline/stream') || req.path.startsWith('/api/export')) {
    return next();
  }
  const ae = String(req.headers['accept-encoding'] || '').toLowerCase();
  const enc = ae.includes('br') ? 'br' : (ae.includes('gzip') ? 'gzip' : '');
  if (!enc) return next();

  const origSend = res.send.bind(res);
  res.send = function compressedSend(body) {
    try {
      if (res.headersSent || res.getHeader('Content-Encoding')) {
        return origSend(body);
      }
      const ct = String(res.getHeader('Content-Type') || '');
      if (ct.includes('text/event-stream')) {
        return origSend(body);
      }
      let buf = null;
      if (Buffer.isBuffer(body)) {
        buf = body;
      } else if (typeof body === 'string') {
        buf = Buffer.from(body, 'utf8');
      }
      if (!buf || buf.length < 1024) {
        return origSend(body);
      }
      const effectiveCt = ct || (typeof body === 'string' && body.trimStart().startsWith('<') ? 'text/html; charset=utf-8' : 'application/json; charset=utf-8');
      if (!COMPRESSIBLE_CT_RE.test(effectiveCt)) {
        return origSend(body);
      }
      const compressed = enc === 'br'
        ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 1 } })
        : zlib.gzipSync(buf, { level: 3 });
      if (compressed.length < buf.length) {
        res.setHeader('Content-Encoding', enc);
        res.setHeader('Vary', 'Accept-Encoding');
        res.removeHeader('Content-Length');
        return origSend(compressed);
      }
    } catch (_) { }
    return origSend(body);
  };
  next();
});

const publicDir = path.join(rootDir, 'public');
const shellAssets = buildPublicShellCache(publicDir);

function serializeSafeInlineJson(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function stripHeavyPendingBlobs(job) {
  if (!job || typeof job !== 'object') return job;
  const { raw_jd_text, segmented_sections_json, jd_vocabulary_json, ...slim } = job;
  return slim;
}

function buildStatusPayload(ctx = null) {
  const profile = ctx?.profile || profileRoutes.getMasterProfile();
  const settings = ctx?.settings || settingsHelper.getSettings(profile);
  const counts = ctx?.counts || jobsDb.getJobCounts();

  let modelInfo = ctx?.modelInfo || {
    provider: process.env.LLM_PROVIDER || 'gemini',
    model: process.env.LLM_MODEL || 'gemini-3.8-flash',
    active_model: process.env.LLM_MODEL || 'gemini-3.8-flash',
    top_model: 'gemini-3.8-flash',
    revisit_in_seconds: 0,
    is_cooling_down: false,
    calls_today: 0,
    rpd_limit: 20
  };
  if (!ctx?.modelInfo) {
    try {
      const waterfall = ctx?.waterfall || getActiveWaterfall();
      const llmState = ctx?.llmState || getLLMState(waterfall);
      const pool = ctx?.pool || settingsHelper.getGeminiKeyPool();
      modelInfo = getActiveModelInfo(pool, { state: llmState, waterfall });
    } catch (_) { }
  }

  const hasAnyAiKey = Boolean(
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.OPENAI_API_KEY ||
    process.env.ANTHROPIC_API_KEY ||
    process.env.GROQ_API_KEY ||
    process.env.DEEPSEEK_API_KEY ||
    process.env.OPENROUTER_API_KEY ||
    settings.api_keys?.llm?.key ||
    settings.api_keys?.gemini ||
    settings.api_keys?.openai ||
    settings.api_keys?.claude
  );

  const readiness = computeAppReadiness(profile, settings);

  return {
    status: 'operational',
    environment: process.env.NODE_ENV || 'local',
    readiness,
    candidate: {
      name: profile.name || 'Not Configured',
      target_titles: profile.target_titles || [],
      locations: profile.locations || [],
      skills_count: (profile.skills || []).length,
      experience_count: (profile.experience || []).length
    },
    counts,
    settings: settingsHelper.redactSettingsForClient(settings),
    llm: {
      provider: modelInfo.provider,
      model: modelInfo.active_model,
      active_model: modelInfo.active_model,
      top_model: modelInfo.top_model,
      revisit_in_seconds: modelInfo.revisit_in_seconds,
      is_cooling_down: modelInfo.is_cooling_down,
      hasKey: hasAnyAiKey,
      callsToday: modelInfo.calls_today,
      rpdLimit: modelInfo.rpd_limit
    },
    integrations: {
      standalone: true,
      schedulerRunning: schedulerRoutes.schedulerState.enabled,
      adzunaConfigured: Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY),
      usajobsConfigured: Boolean(process.env.USAJOBS_API_KEY)
    }
  };
}

function buildAiKeysSnapshot(ctx = null) {
  const pool = ctx?.pool || settingsHelper.getGeminiKeyPool();
  const waterfall = ctx?.waterfall || getActiveWaterfall();
  const state = ctx?.llmState || getLLMState(waterfall);
  const activeInfo = ctx?.modelInfo || getActiveModelInfo(pool, { state, waterfall });
  const nowSec = Date.now() / 1000;
  const keys = pool.map(k => {
    const kState = state.keys?.[k.id];
    const topModelState = kState?.models?.[activeInfo.top_model] || {};
    const isCooling = topModelState.blocked_until && topModelState.blocked_until > nowSec;
    const cooldownSec = isCooling ? Math.ceil(topModelState.blocked_until - nowSec) : 0;
    const hasRawKey = typeof k.key === 'string' && k.key.trim().length >= 10 && !/\*|\.\.\.|•/.test(k.key);
    const needsReentry = !hasRawKey;
    return {
      id: k.id,
      email: k.email || '',
      label: k.label || k.email || 'Gemini Key',
      masked: k.masked || (k.key?.length > 8 ? `${k.key.slice(0, 4)}...${k.key.slice(-4)}` : '••••••••'),
      key_fingerprint: k.key_fingerprint || (hasRawKey ? settingsHelper.computeKeyFingerprint(k.key) : ''),
      verified_at: k.verified_at || k.added_at || null,
      models_count: typeof k.models_count === 'number' ? k.models_count : null,
      top_model: k.top_model || null,
      is_active: k.is_active !== false,
      has_raw_key: hasRawKey,
      needs_reentry: needsReentry,
      added_at: k.added_at,
      is_cooling: isCooling,
      cooldown_seconds: cooldownSec,
      calls_today: topModelState.calls_today || 0,
      status: needsReentry ? 'needs_reentry' : (!k.is_active ? 'disabled' : (isCooling ? 'cooldown' : 'active'))
    };
  });
  return { success: true, provider: 'gemini', keys, active_model_info: activeInfo };
}

let _bootPayloadCache = { sig: '', at: 0, payload: null, json: null, html: null, htmlBr: null, htmlGzip: null };
const BOOT_CACHE_TTL_MS = 60000;

function invalidateBootPayloadCache() {
  _bootPayloadCache = { sig: '', at: 0, payload: null, json: null, html: null, htmlBr: null, htmlGzip: null };
}

function getBootCacheSignature() {
  const wv = typeof jobsDb.getWriteVersion === 'function' ? jobsDb.getWriteVersion() : -1;
  const dataDir = getDataDir();
  let settingsMtime = 0;
  let profileMtime = 0;
  try { settingsMtime = fs.statSync(path.join(dataDir, 'settings.json')).mtimeMs || 0; } catch (_) { }
  try { profileMtime = fs.statSync(path.join(dataDir, 'profiles', 'master-profile.json')).mtimeMs || 0; } catch (_) { }
  return `${wv}:${settingsMtime}:${profileMtime}`;
}

function buildBootstrapPayload() {
  const sig = getBootCacheSignature();
  const now = Date.now();
  if (_bootPayloadCache.payload && _bootPayloadCache.sig === sig && (now - _bootPayloadCache.at) < BOOT_CACHE_TTL_MS) {
    return _bootPayloadCache.payload;
  }

  // Single-pass load: read each store ONCE per request and share across status + aiKeys snapshots
  const profile = profileRoutes.getMasterProfile();
  const settings = settingsHelper.getSettings(profile);
  const counts = jobsDb.getJobCounts();
  const pool = settingsHelper.getGeminiKeyPool();
  const waterfall = getActiveWaterfall();
  const llmState = getLLMState(waterfall);
  let modelInfo = null;
  try { modelInfo = getActiveModelInfo(pool, { state: llmState, waterfall }); } catch (_) { }

  const ctx = { profile, settings, counts, pool, waterfall, llmState, modelInfo };
  const status = buildStatusPayload(ctx);
  const pending = typeof jobsRoutes.getEnrichedSlimPendingJobs === 'function'
    ? jobsRoutes.getEnrichedSlimPendingJobs()
    : (jobsDb.getPendingJobs() || []).map(stripHeavyPendingBlobs);
  const applied = typeof jobsRoutes.getEnrichedSlimAppliedJobs === 'function'
    ? jobsRoutes.getEnrichedSlimAppliedJobs(profile)
    : (jobsDb.getAppliedJobs() || []);
  let aiKeys = { success: true, provider: 'gemini', keys: [], active_model_info: {} };
  try { aiKeys = buildAiKeysSnapshot(ctx); } catch (_) { }
  const payload = {
    status,
    settings: status.settings,
    profile,
    pending,
    applied,
    aiKeys
  };
  const bootJson = serializeSafeInlineJson(payload);
  let html = shellAssets.stampedIndexHtml;
  const bootTag = `<script id="jobryt-boot-data" type="application/json">${bootJson}</script>`;
  if (html.includes('<script src="/js/utils.js')) {
    html = html.replace('<script src="/js/utils.js', `${bootTag}\n  <script src="/js/utils.js`);
  } else {
    html = html.replace('</body>', `  ${bootTag}\n</body>`);
  }
  const htmlBuf = Buffer.from(html, 'utf8');
  let htmlBr = null;
  let htmlGzip = null;
  try { htmlBr = zlib.brotliCompressSync(htmlBuf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 1 } }); } catch (_) { }
  try { htmlGzip = zlib.gzipSync(htmlBuf, { level: 3 }); } catch (_) { }
  _bootPayloadCache = {
    sig: getBootCacheSignature(),
    at: Date.now(),
    payload,
    json: bootJson,
    html,
    htmlBr,
    htmlGzip
  };
  return payload;
}

function sendStampedIndexHtml(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  try {
    buildBootstrapPayload();
    const ae = String(req.headers['accept-encoding'] || '').toLowerCase();
    if (ae.includes('br') && _bootPayloadCache.htmlBr) {
      res.setHeader('Content-Encoding', 'br');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.send(_bootPayloadCache.htmlBr);
    }
    if (ae.includes('gzip') && _bootPayloadCache.htmlGzip) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.send(_bootPayloadCache.htmlGzip);
    }
    if (_bootPayloadCache.html) {
      return res.send(_bootPayloadCache.html);
    }
  } catch (err) {
    console.warn('[Bootstrap] Failed to inject initial state into HTML:', err.message);
  }
  return res.send(shellAssets.stampedIndexHtml);
}

// PWA Service Worker & Web App Manifest headers (must precede static middleware)
app.get('/sw.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.send(shellAssets.stampedSwJs);
});

app.get('/manifest.webmanifest', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.sendFile(path.join(publicDir, 'manifest.webmanifest'));
});

app.get(['/', '/index.html'], sendStampedIndexHtml);

// Static asset delivery (public/ only — never expose runtime data/ directory)
app.use((req, res, next) => {
  if (req.method === 'GET' && /^\/(?:js|css)\//.test(req.path)) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    const cached = shellAssets.fileCache && shellAssets.fileCache.get(req.path);
    if (cached) {
      res.setHeader('Content-Type', cached.ct);
      const ae = String(req.headers['accept-encoding'] || '').toLowerCase();
      if (ae.includes('br') && cached.br) {
        res.setHeader('Content-Encoding', 'br');
        res.setHeader('Vary', 'Accept-Encoding');
        return res.send(cached.br);
      }
      if (ae.includes('gzip') && cached.gzip) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        return res.send(cached.gzip);
      }
      return res.send(cached.buf);
    }
  }
  next();
});
app.use(express.static(publicDir, {
  index: false,
  etag: true,
  lastModified: true,
  setHeaders(res, filePath) {
    if (/\.(?:html|js|css)$/i.test(filePath) && !res.getHeader('Cache-Control')) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    }
  }
}));

// 2.9. Dedicated 0ms Health Endpoint for Docker HEALTHCHECK (zero DB/CPU blocking)
let _bootElapsedMs = null;
const _promptsReady = fs.existsSync(path.join(rootDir, 'prompts', 'job-scoring.txt')) &&
  fs.existsSync(path.join(rootDir, 'prompts', 'tailor-resume.txt'));
app.get('/api/health', (req, res) => {
  let dbReady = false;
  try { dbReady = Boolean(jobsDb.getDb()); } catch (_) { dbReady = false; }
  res.json({
    status: 'ok',
    uptime: Math.round(process.uptime()),
    bootMs: _bootElapsedMs ?? (Date.now() - BOOT_START_MS),
    dbReady,
    promptsReady: _promptsReady
  });
});

// 3. System Status Endpoint
// GET /api/readiness — Single authoritative customer-journey & anti-hallucination readiness contract
app.get('/api/readiness', (req, res) => {
  try {
    const { computeAppReadiness } = require('./scripts/core/readiness');
    const profile = profileRoutes.getMasterProfile();
    const settings = settingsHelper.getSettings();
    res.json({ success: true, ...computeAppReadiness(profile, settings) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/bootstrap', (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.json({ success: true, ...buildBootstrapPayload() });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/status', (req, res) => {
  try {
    res.json(buildStatusPayload());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. Mount Modular Routers
app.use('/api/profile', profileRoutes.router);
app.use('/api/jobs', jobsRoutes.router);
app.use('/api/pipeline', pipelineRoutes.router);
app.use('/api/scheduler', schedulerRoutes.router);
app.use('/api/settings', settingsRoutes.router);
app.use('/api/env', (req, res, next) => {
  req.url = '/env' + (req.url === '/' ? '' : req.url);
  settingsRoutes.router(req, res, next);
});
app.use('/api/recruiters', recruitersRoutes.router);
app.use('/api/export', exportRoutes.router);
app.use('/api/resume', exportRoutes.router);

// 3. System Status Endpoint
// GET /api/readiness — Single authoritative customer-journey & anti-hallucination readiness contract
app.get('/api/readiness', (req, res) => {
  try {
    const { computeAppReadiness, hasAnyActiveAiKey } = require('./scripts/core/readiness');
    const profile = profileRoutes.getMasterProfile();
    const settings = settingsHelper.getSettings();
    res.json({ success: true, ...computeAppReadiness(profile, settings) });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4.6. Global Express Error Boundary (clean JSON for malformed JSON bodies & unexpected errors)
app.use((err, req, res, next) => {
  if (!err) return next();
  const status = Number(err.status || err.statusCode) || (err.type === 'entity.parse.failed' ? 400 : 500);
  const safeMsg = status === 400 ? 'Invalid JSON request payload.' : (err.message || 'Internal server error');
  if (req.path && req.path.startsWith('/api')) {
    return res.status(status).json({ success: false, error: safeMsg });
  }
  return res.status(status).type('text/plain').send(safeMsg);
});

// 5. SPA Fallback (content-hash stamped HTML)
app.use((req, res) => {
  sendStampedIndexHtml(req, res);
});

// Invalidate inline bootstrap HTML cache immediately after any mutating API call
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        invalidateBootPayloadCache();
      }
    });
  }
  next();
});

// 6. Launch Server & Autonomous Scheduler
const server = app.listen(PORT, HOST, () => {
  _bootElapsedMs = Date.now() - BOOT_START_MS;
  console.log(`================================================================`);
  console.log(`🚀 Jobryt AI Agent active at http://${HOST}:${PORT} (booted in ${_bootElapsedMs}ms)`);
  console.log(`⚡ Standalone mode: 100% native Node.js & SQLite`);
  console.log(`================================================================`);
  schedulerRoutes.initCronScheduler(pipelineRoutes.executePipelineScan);

  // Warm SQLite in-memory read cache right after listen so first reload hits RAM in <30ms
  setImmediate(() => {
    try {
      jobsDb.getJobCounts();
      jobsDb.getPendingJobs();
      jobsDb.getAppliedJobs();
      jobsDb.getOutreachContacts();
    } catch (_) { }
  });

  // Autonomous daily live Gemini model discovery + storage orphan GC
  // Checks expiry every 1h (<1ms cache check) and calls Google AI Studio at most once every 24h when expired.
  const { GEMINI_WATERFALL } = require('./scripts/engine/gemini-models');
  const { ensureFreshLiveModels, CACHE_TTL_MS } = require('./scripts/engine/model-discovery');
  const MODEL_EXPIRY_CHECK_MS = 60 * 60 * 1000;
  const runDailyHygiene = () => {
    try {
      const activeKeyIds = new Set(settingsHelper.getGeminiKeyPool().map(k => k?.id).filter(Boolean));
      const activeModelIds = new Set(getActiveWaterfall().map(m => m.modelId || m.id).filter(Boolean));
      const res = storageHygiene.pruneOrphanedStorage({ dataDir, jobsDb, activeKeyIds, activeModelIds });
      if (res.removedRootArtifacts > 0 || res.removedOrphanTailoredDirs > 0 || res.removedDeadUploadsDir) {
        console.log(`[Storage Hygiene] Cleaned ${res.removedRootArtifacts} root artifact(s), ${res.removedOrphanTailoredDirs} orphan tailored dir(s).`);
      }
    } catch (_) { }
  };
  const runAutoModelSyncIfExpired = async () => {
    try {
      const res = await ensureFreshLiveModels({ seedModels: GEMINI_WATERFALL, verifyFreeTier: true, resetBlacklist: true });
      if (res && res.refreshed) {
        console.log(`[Model Discovery] Daily auto-sync updated Top ${res.models?.length || 0} free-tier Gemini models.`);
        runDailyHygiene();
      }
    } catch (_) { }
  };
  setImmediate(runDailyHygiene);
  runAutoModelSyncIfExpired();
  setInterval(runAutoModelSyncIfExpired, MODEL_EXPIRY_CHECK_MS).unref();
  setInterval(runDailyHygiene, CACHE_TTL_MS).unref();
});
server.setTimeout(300000);
server.keepAliveTimeout = 65000;

// 7. Failproof Process Guards & Graceful Shutdown (flush SQLite WAL cleanly on container stop/restart)
let _shuttingDown = false;
function gracefulShutdown(signal) {
  if (_shuttingDown) return;
  _shuttingDown = true;
  console.log(`[Shutdown] Received ${signal} — closing HTTP server and SQLite WAL cleanly...`);
  try {
    const tasks = schedulerRoutes?.schedulerState?.activeTasks;
    if (Array.isArray(tasks)) tasks.forEach(t => { try { t.stop(); } catch (_) { } });
  } catch (_) { }
  const forceTimer = setTimeout(() => process.exit(0), 5000);
  forceTimer.unref();
  server.close(() => {
    try { if (typeof jobsDb.closeDb === 'function') jobsDb.closeDb(); } catch (_) { }
    process.exit(0);
  });
}
if (require.main === module) {
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('unhandledRejection', (reason) => {
    console.error('[Process Guard] Unhandled Promise Rejection:', reason instanceof Error ? reason.stack : reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[Process Guard] Uncaught Exception:', err && err.stack ? err.stack : err);
    if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
      process.exit(1);
    }
  });
}

module.exports = { app, server };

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

const express = require('express');
const path = require('path');
const fs = require('fs');

// 1. Environment & Utilities
const { loadEnv } = require('./scripts/core/load-env');
loadEnv();

const { getDataDir } = require('./scripts/core/common-utils');
const settingsHelper = require('./scripts/core/settings-helper');
const jobsDb = require('./scripts/core/jobs-db');
const { getLLMState, getNextWaterfallModel, getActiveModelInfo } = require('./scripts/engine/llm-state-manager');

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
    const PORT = Number(process.env.PORT) || 3000;
    const HOST = process.env.HOST || '127.0.0.1';
    const rootDir = __dirname;
    const dataDir = getDataDir();

    // Ensure required runtime directories exist & verify write access for non-root containers
    for (const dir of [
      dataDir,
      path.join(dataDir, 'tracking'),
      path.join(dataDir, 'profiles'),
      path.join(dataDir, 'config'),
      path.join(dataDir, 'tailored'),
      path.join(dataDir, 'cache'),
      path.join(dataDir, 'uploads'),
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
        "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
      );
      next();
    });

    // Lightweight Per-IP Sliding-Window Rate Limiter for sensitive/expensive endpoints
    const rateBuckets = new Map();
    function createRateLimiter(maxRequests, windowMs) {
      return (req, res, next) => {
        const key = `${req.ip || 'local'}:${req.baseUrl || req.path}`;
        const now = Date.now();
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

    // Route-scoped higher JSON body limit for resume uploads only; global JSON limit 1mb
    app.use('/api/profile/upload-resume', createRateLimiter(30, 60000), express.json({ limit: '8mb' }));
    app.use('/api/pipeline', createRateLimiter(60, 60000));
    app.use('/api/settings', createRateLimiter(120, 60000));
    app.use('/api/env', createRateLimiter(60, 60000));
    app.use(express.json({ limit: '1mb' }));

    // PWA Service Worker & Web App Manifest headers (must precede static middleware)
    app.get('/sw.js', (req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      res.sendFile(path.join(rootDir, 'public', 'sw.js'));
    });

    app.get('/manifest.webmanifest', (req, res) => {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(path.join(rootDir, 'public', 'manifest.webmanifest'));
    });

    // Static asset delivery (public/ only — never expose runtime data/ directory)
    app.use(express.static(path.join(rootDir, 'public')));

    // 2.9. Dedicated 0ms Health Endpoint for Docker HEALTHCHECK (zero DB/CPU blocking)
    app.get('/api/health', (req, res) => {
      res.json({ status: 'ok', uptime: Math.round(process.uptime()) });
    });

    // 3. System Status Endpoint
    app.get('/api/status', (req, res) => {
      try {
        const profile = profileRoutes.getMasterProfile();
        const settings = settingsHelper.getSettings();
        const counts = jobsDb.getJobCounts();

        let modelInfo = {
          provider: process.env.LLM_PROVIDER || 'gemini',
          model: process.env.LLM_MODEL || 'gemini-3.8-flash',
          active_model: process.env.LLM_MODEL || 'gemini-3.8-flash',
          top_model: 'gemini-3.8-flash',
          revisit_in_seconds: 0,
          is_cooling_down: false,
          calls_today: 0,
          rpd_limit: 20
        };
        try {
          modelInfo = getActiveModelInfo();
        } catch (_) { }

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

        res.json({
          status: 'operational',
          environment: process.env.NODE_ENV || 'local',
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
        });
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

    // 4.5. Explicit JSON 404 for unmatched /api/* routes (never fall through to SPA HTML)
    app.use('/api', (req, res) => {
      res.status(404).json({ success: false, error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
    });

    // 5. SPA Fallback
    app.use((req, res) => {
      res.sendFile(path.join(rootDir, 'public', 'index.html'));
    });

    // 6. Launch Server & Autonomous Scheduler
    const server = app.listen(PORT, HOST, () => {
      console.log(`================================================================`);
      console.log(`🚀 Jobryt AI Agent active at http://${HOST}:${PORT}`);
      console.log(`⚡ Standalone mode: 100% native Node.js & SQLite`);
      console.log(`================================================================`);
      schedulerRoutes.initCronScheduler(pipelineRoutes.executePipelineScan);

      // Autonomous daily live Gemini model discovery (startup + 24h refresh)
      const { GEMINI_WATERFALL } = require('./scripts/engine/gemini-models');
      const { ensureFreshLiveModels, CACHE_TTL_MS } = require('./scripts/engine/model-discovery');
      ensureFreshLiveModels({ seedModels: GEMINI_WATERFALL }).catch(() => { });
      setInterval(() => {
        ensureFreshLiveModels({ seedModels: GEMINI_WATERFALL }).catch(() => { });
      }, CACHE_TTL_MS).unref();
    });
    server.setTimeout(300000);
    server.keepAliveTimeout = 65000;

    module.exports = { app, server };

/**
 * src/routes/settings.js — User Settings & Environment Configuration Routes
 */

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const { getDataDir, getRuntimeEnvFilePath, writeFileAtomicSync, maskSecret } = require('../../scripts/core/common-utils');
const settingsHelper = require('../../scripts/core/settings-helper');

const ALLOWED_ENV_KEYS = new Set([
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'GROQ_API_KEY',
  'DEEPSEEK_API_KEY',
  'OPENROUTER_API_KEY',
  'LLM_PROVIDER',
  'LLM_MODEL',
  'ADZUNA_APP_ID',
  'ADZUNA_APP_KEY',
  'USAJOBS_API_KEY',
  'USAJOBS_USER_AGENT',
  'REED_API_KEY',
  'THEIRSTACK_API_KEY',
  'JSEARCH_API_KEY',
  'RAPIDAPI_KEY',
  'COUNTRY_SCOPE',
  'TIMEZONE',
]);

const rootDir = path.resolve(__dirname, '../../');

function getEnvFilePath() {
  return getRuntimeEnvFilePath(rootDir);
}

// GET /api/settings
router.get('/', (req, res) => {
  try {
    const settings = settingsHelper.redactSettingsForClient(settingsHelper.getSettings());
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/countries
router.get('/countries', (req, res) => {
  try {
    const { SUPPORTED_COUNTRIES } = require('../../scripts/core/geo-helper');
    res.json({ success: true, countries: SUPPORTED_COUNTRIES });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/boards?country=CA
router.get('/boards', (req, res) => {
  try {
    const { getBoardsForCountry, getAllSupportedBoards } = require('../../scripts/core/country-boards-registry');
    const country = (req.query.country || 'GLOBAL').toUpperCase();
    const boards = getBoardsForCountry(country);
    res.json({ success: true, country, boards, all_boards: getAllSupportedBoards() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/settings/cities?country=CA&tier=1&q=toronto
router.get('/cities', (req, res) => {
  try {
    const rawCountry = (req.query.country || 'ALL').toUpperCase().trim();
    const queryTier = req.query.tier ? String(req.query.tier).toLowerCase().trim() : null;
    const querySearch = req.query.q ? String(req.query.q).toLowerCase().trim() : null;
    const globalCitiesPath = path.join(rootDir, 'public', 'data', 'global-cities.json');

    if (!fs.existsSync(globalCitiesPath)) {
      return res.status(404).json({ success: false, error: 'Cities dataset not found' });
    }

    const data = JSON.parse(fs.readFileSync(globalCitiesPath, 'utf8'));

    // Determine target cities pool
    let cityObjects = [];
    let countryName = 'Worldwide / All Supported Countries';
    let countryFlag = '🌐';
    let popularHubs = [
      'Toronto, ON, Canada',
      'New York, NY, USA',
      'London, UK',
      'San Francisco, CA, USA',
      'Bengaluru, KA, India',
      'Berlin, Germany',
      'Sydney, NSW, Australia',
      'Dubai, UAE',
      'Singapore',
      'Remote'
    ];

    if (rawCountry === 'ALL' || rawCountry === 'GLOBAL' || rawCountry === 'AUTO') {
      // Gather all city objects across all countries
      for (const countryMeta of Object.values(data.by_country || {})) {
        if (Array.isArray(countryMeta.cities)) {
          cityObjects.push(...countryMeta.cities);
        }
      }
    } else {
      const countryMeta = (data.by_country || {})[rawCountry];
      if (countryMeta) {
        countryName = countryMeta.name;
        countryFlag = countryMeta.flag;
        popularHubs = countryMeta.popular_hubs || [];
        cityObjects = [...(countryMeta.cities || [])];
      } else {
        cityObjects = [];
      }
    }

    // Apply tier filter if specified
    if (queryTier && queryTier !== 'all') {
      const allowedTiers = queryTier.split(',').map(t => parseInt(t.trim(), 10)).filter(Boolean);
      if (allowedTiers.length > 0) {
        cityObjects = cityObjects.filter(c => allowedTiers.includes(c.tier));
      }
    }

    // Apply text search query if specified (NFD diacritic-insensitive so "Krakow" matches "Kraków", "Munchen" matches "München", etc.)
    if (querySearch) {
      const stripDiacritics = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const normQuery = stripDiacritics(querySearch);
      cityObjects = cityObjects.filter(c =>
        stripDiacritics(c.city).includes(normQuery) ||
        stripDiacritics(c.formatted).includes(normQuery) ||
        stripDiacritics(c.region).includes(normQuery)
      );
    }

    const tier1 = cityObjects.filter(c => c.tier === 1).map(c => c.formatted);
    const tier2 = cityObjects.filter(c => c.tier === 2).map(c => c.formatted);
    const tier3 = cityObjects.filter(c => c.tier === 3).map(c => c.formatted);
    const formattedList = Array.from(new Set(cityObjects.map(c => c.formatted)));

    res.json({
      success: true,
      country: rawCountry,
      name: countryName,
      flag: countryFlag,
      total: formattedList.length,
      popular_hubs: popularHubs,
      by_tier: {
        tier1,
        tier2,
        tier3
      },
      cities: formattedList
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/settings/cities/live-search?q=markham&country=CA
router.get('/cities/live-search', async (req, res) => {
  try {
    const query = String(req.query.q || '').trim();
    const country = String(req.query.country || 'ALL').toUpperCase().trim();

    if (query.length < 2) {
      return res.json({ success: true, country, query, total: 0, cities: [] });
    }

    const { searchLiveCities } = require('../../scripts/core/geo-helper');
    const cities = await searchLiveCities(query, country);

    res.json({
      success: true,
      country,
      query,
      total: cities.length,
      cities
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/settings
router.post('/', (req, res) => {
  try {
    const newSettings = req.body;
    const dedupeTrim = (arr, limit) => {
      const seen = new Set();
      const out = [];
      for (const raw of arr) {
        const clean = String(raw || '').trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
        if (out.length >= limit) break;
      }
      return out;
    };
    if (Array.isArray(newSettings.target_titles)) {
      newSettings.target_titles = dedupeTrim(newSettings.target_titles, 10);
    }
    if (Array.isArray(newSettings.target_roles)) {
      newSettings.target_roles = dedupeTrim(newSettings.target_roles, 10);
    }
    if (Array.isArray(newSettings.locations)) {
      newSettings.locations = dedupeTrim(newSettings.locations, 5);
    }
    if (Array.isArray(newSettings.target_locations)) {
      newSettings.target_locations = dedupeTrim(newSettings.target_locations, 5);
    }
    if (Array.isArray(newSettings.target_companies)) {
      const { detectAtsBoardFromUrl, MAX_TARGET_COMPANIES } = require('../../scripts/engine/ats-watchlist-fetcher');
      const seenBoardUrls = new Set();
      const sanitized = [];
      for (const item of newSettings.target_companies) {
        if (!item || typeof item !== 'object' || !item.url) continue;
        const detected = detectAtsBoardFromUrl(String(item.url).trim());
        if (!detected) continue;
        const key = detected.apiUrl.toLowerCase();
        if (seenBoardUrls.has(key)) continue;
        seenBoardUrls.add(key);
        sanitized.push({
          id: String(item.id || `tc_${Date.now()}_${sanitized.length}`),
          company: String(item.company || detected.company).trim().slice(0, 120),
          url: String(item.url).trim().slice(0, 500),
          ats: detected.ats,
          added_at: String(item.added_at || new Date().toISOString())
        });
        if (sanitized.length >= MAX_TARGET_COMPANIES) break;
      }
      newSettings.target_companies = sanitized;
    }
    if (newSettings && typeof newSettings.notifications === 'object' && newSettings.notifications !== null) {
      newSettings.notifications = {
        sound_enabled: Boolean(newSettings.notifications.sound_enabled),
        browser_push_enabled: Boolean(newSettings.notifications.browser_push_enabled),
        only_if_matches: newSettings.notifications.only_if_matches !== undefined
          ? Boolean(newSettings.notifications.only_if_matches)
          : true
      };
    }
    // Never allow general preference saves to overwrite stored API keys (managed exclusively via /ai-keys, /llm-key, /adzuna)
    if (newSettings && typeof newSettings === 'object' && 'api_keys' in newSettings) {
      delete newSettings.api_keys;
    }
    const updated = settingsHelper.updateSettings(newSettings);
    if (newSettings.locations || newSettings.target_locations || newSettings.country_scope) {
      try {
        const { rearmSchedulerIfAutoTimezone } = require('./scheduler');
        if (typeof rearmSchedulerIfAutoTimezone === 'function') rearmSchedulerIfAutoTimezone();
      } catch (_) {}
    }
    const safeUpdated = settingsHelper.redactSettingsForClient(updated);

    res.json({ success: true, ...safeUpdated, settings: safeUpdated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/settings/target-companies/detect — Smart Company Name or Careers URL auto-discovery + live verification (SSRF-hardened, 0 LLM tokens)
router.post('/target-companies/detect', async (req, res) => {
  try {
    const rawInput = String(req.body?.query || req.body?.url || '').trim();
    if (!rawInput || rawInput.length < 2) {
      return res.status(400).json({ success: false, error: 'Enter at least 2 characters for a company name or paste a valid https:// careers URL.' });
    }
    if (rawInput.length > 500) {
      return res.status(400).json({ success: false, error: 'Input is too long (maximum 500 characters).' });
    }
    if (/^(?:javascript|data|file|vbscript):/i.test(rawInput)) {
      return res.status(400).json({ success: false, error: 'Blocked unsafe URL scheme. Only https:// URLs or company names are allowed.' });
    }
    if (/^https?:\/\//i.test(rawInput)) {
      const { validatePublicUrl } = require('../../scripts/engine/jd-fetcher');
      try {
        await validatePublicUrl(rawInput);
      } catch (ssrfErr) {
        return res.status(400).json({ success: false, error: `Blocked unsafe URL: ${ssrfErr.message}` });
      }
    }
    const { discoverAtsBoard, detectAtsBoardFromUrl } = require('../../scripts/engine/ats-watchlist-fetcher');
    const result = await discoverAtsBoard(rawInput, { timeoutMs: 6000 });
    if (!result.found) {
      return res.status(400).json({
        success: false,
        company: result.company || rawInput,
        findCareersSearchUrl: result.findCareersSearchUrl || '',
        error: result.error || 'Could not detect a supported ATS portal.'
      });
    }

    // Check if this exact ATS portal is already in target_companies
    const existingList = Array.isArray(settingsHelper.getSettings()?.target_companies)
      ? settingsHelper.getSettings().target_companies
      : [];
    const targetApiKey = String(result.apiUrl || result.boardUrl || '').toLowerCase();
    const alreadyFollowed = existingList.some((c) => {
      const d = detectAtsBoardFromUrl(c.url || '');
      return d && String(d.apiUrl || '').toLowerCase() === targetApiKey;
    });

    return res.json({
      success: true,
      verified: result.verified !== false,
      alreadyFollowed,
      company: result.company,
      ats: result.ats,
      url: result.url,
      boardUrl: result.boardUrl,
      openRolesCount: result.openRolesCount ?? null,
      method: result.method || 'direct-url'
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/settings/reset
router.post('/reset', async (req, res) => {
  try {
    const action = req.body?.action || 'clear_and_rescan';
    const jobsDb = require('../../scripts/core/jobs-db');
    let message = '';
    let updatedSettings = null;

    if (action === 'clear_queue' || action === 'clear_opportunities') {
      // 1. Purge pending jobs & seen jobs without initiating background scan
      jobsDb.clearPendingJobs();
      jobsDb.clearSeenJobs();
      message = 'Opportunities queue cleared. You can now run a manual scan when ready.';
    } else if (action === 'clear_and_rescan') {
      // Purge pending jobs & seen jobs so live boards can re-feed current criteria
      jobsDb.clearPendingJobs();
      jobsDb.clearSeenJobs();
      message = 'Opportunities cleared. Fresh job boards scan initiated in background.';

      // Run scan in background
      try {
        const { executePipelineScan } = require('./pipeline');
        executePipelineScan({ source: 'reset_rescan' }).catch(err => {
          console.warn('[Settings Reset] Background rescan error:', err.message);
        });
      } catch (_) {}
    } else if (action === 'reset_preferences') {
      // 2. Restore default settings (preserve user's titles/locations)
      const current = settingsHelper.getSettings();
      const defaultPrefs = {
        score_threshold: 60,
        commute_radius_km: 50,
        freshness_hours: 24,
        work_type: 'Open to All',
        country_scope: current.country_scope || 'AUTO',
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
        }
      };
      updatedSettings = settingsHelper.updateSettings(defaultPrefs);
      message = 'Preferences reset to defaults (60% score, 25 km radius, 24h freshness, all boards enabled).';
    } else if (action === 'reset_resume_and_opportunities') {
      // 2. Wipe candidate profile, uploaded resumes, and active opportunities
      // Explicitly preserves applied_jobs (applications & notes) and API keys!
      jobsDb.clearPendingJobs();
      jobsDb.clearSeenJobs();
      if (typeof jobsDb.clearRejectedJobs === 'function') {
        jobsDb.clearRejectedJobs();
      }

      // Wipe last_scan_result.json
      const activeDataDir = getDataDir();
      const activeProfilesDir = path.join(activeDataDir, 'profiles');
      const lastScanPath = path.join(activeDataDir, 'tracking', 'last_scan_result.json');
      if (fs.existsSync(lastScanPath)) {
        try { fs.unlinkSync(lastScanPath); } catch (_) {}
      }

      // Reset master-profile.json to clean empty initial state
      const profilePath = path.join(activeProfilesDir, 'master-profile.json');
      const cleanProfile = {
        name: '',
        role: '',
        headline: '',
        contact: { email: '', phone: '', location: '' },
        skills: [],
        skills_familiar: [],
        skills_unstated_default: false,
        experience: [],
        education: [],
        target_titles: [],
        locations: [],
        writing_sample: '',
        updated: new Date().toISOString()
      };
      writeFileAtomicSync(profilePath, JSON.stringify(cleanProfile, null, 2), 'utf8');

      // Unlink any uploaded resume documents in activeProfilesDir
      try {
        if (fs.existsSync(activeProfilesDir)) {
          const files = fs.readdirSync(activeProfilesDir);
          for (const f of files) {
            if (f.startsWith('upload-') || f.endsWith('.pdf') || f.endsWith('.docx') || f.endsWith('.txt')) {
              try { fs.unlinkSync(path.join(activeProfilesDir, f)); } catch (_) {}
            }
          }
        }
      } catch (_) {}

      // Clear targeting roles and locations in settings so user can start fresh with a new resume
      updatedSettings = settingsHelper.updateSettings({
        target_titles: [],
        target_locations: [],
        locations: []
      });

      message = 'Candidate profile, uploaded resumes, and search opportunities cleared. Tracked job applications and API keys were preserved.';
    } else if (action === 'fresh_start') {
      // 3. Full factory reset — abort any active scan first so reset never leaves a wedged 409 lock
      try {
        const { abortActiveScan } = require('./pipeline');
        if (typeof abortActiveScan === 'function') abortActiveScan('fresh_start_reset');
      } catch (_) {}

      jobsDb.clearAllTrackingData();

      // Wipe last_scan_result.json
      const activeDataDir = getDataDir();
      const activeProfilesDir = path.join(activeDataDir, 'profiles');
      const lastScanPath = path.join(activeDataDir, 'tracking', 'last_scan_result.json');
      if (fs.existsSync(lastScanPath)) {
        try { fs.unlinkSync(lastScanPath); } catch (_) {}
      }

      // Wipe all cached files (e.g., adzuna_loc_idx.json, adzuna_role_idx.json) inside activeDataDir/cache
      const cacheDir = path.join(activeDataDir, 'cache');
      try {
        if (fs.existsSync(cacheDir)) {
          for (const f of fs.readdirSync(cacheDir)) {
            try { fs.rmSync(path.join(cacheDir, f), { recursive: true, force: true }); } catch (_) {}
          }
        }
      } catch (_) {}

      // Reset master-profile.json to clean empty initial state
      const profilePath = path.join(activeProfilesDir, 'master-profile.json');
      const cleanProfile = {
        name: '',
        role: '',
        headline: '',
        contact: { email: '', phone: '', location: '' },
        skills: [],
        skills_familiar: [],
        skills_unstated_default: false,
        experience: [],
        education: [],
        target_titles: [],
        locations: [],
        writing_sample: '',
        updated: new Date().toISOString()
      };
      writeFileAtomicSync(profilePath, JSON.stringify(cleanProfile, null, 2), 'utf8');

      // Unlink any uploaded resume documents in activeProfilesDir
      try {
        if (fs.existsSync(activeProfilesDir)) {
          const files = fs.readdirSync(activeProfilesDir);
          for (const f of files) {
            if (f.startsWith('upload-') || f.endsWith('.pdf') || f.endsWith('.docx') || f.endsWith('.txt')) {
              try { fs.unlinkSync(path.join(activeProfilesDir, f)); } catch (_) {}
            }
          }
        }
      } catch (_) {}

      // Reset settings.json to clean factory defaults with empty roles & locations
      updatedSettings = settingsHelper.factoryResetSettings();

      // Unconditionally wipe all AI & job-board API keys from runtime process.env AND any .env files
      // (Previously delete process.env[k] was trapped inside if (fs.existsSync(envPath)), leaving Docker env vars alive!)
      const apiKeysToWipe = [
        'GEMINI_API_KEY',
        'GOOGLE_API_KEY',
        'OPENAI_API_KEY',
        'ANTHROPIC_API_KEY',
        'MISTRAL_API_KEY',
        'GROQ_API_KEY',
        'COHERE_API_KEY',
        'DEEPSEEK_API_KEY',
        'OPENROUTER_API_KEY',
        'OLLAMA_BASE_URL',
        'ADZUNA_APP_ID',
        'ADZUNA_APP_KEY',
        'USAJOBS_API_KEY',
        'USAJOBS_USER_AGENT',
        'REED_API_KEY',
        'THEIRSTACK_API_KEY',
        'JSEARCH_API_KEY',
        'RAPIDAPI_KEY'
      ];
      for (const k of apiKeysToWipe) {
        delete process.env[k];
      }
      const envCandidates = [...new Set([getEnvFilePath(), path.join(rootDir, '.env')].filter(Boolean))];
      for (const envFile of envCandidates) {
        if (!fs.existsSync(envFile)) continue;
        try {
          const envLines = fs.readFileSync(envFile, 'utf8').split(/\r?\n/);
          const filteredLines = envLines.filter(line => {
            const key = line.split('=')[0]?.trim();
            return !apiKeysToWipe.includes(key);
          });
          writeFileAtomicSync(envFile, filteredLines.join('\n'), 'utf8');
        } catch (_) {}
      }

      message = 'All profile data, uploaded resumes, job tracking queues, settings, and API keys have been fully wiped. Ready for fresh setup!';
    } else {
      return res.status(400).json({ error: `Unknown reset action: ${action}` });
    }

    try { require('../../scripts/core/common-utils').invalidateJsonFileCache(); } catch (_) {}

    res.json({
      success: true,
      action,
      message,
      settings: settingsHelper.redactSettingsForClient(updatedSettings || settingsHelper.getSettings())
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/env
router.get('/env', (req, res) => {
  try {
    const envPath = getEnvFilePath();
    let envMap = {};
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, 'utf8');
      for (const line of content.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx !== -1) {
          const key = trimmed.slice(0, eqIdx).trim();
          const val = trimmed.slice(eqIdx + 1).trim();
          // Mask sensitive keys & credentials
          if (/key|token|secret|password|app_id/i.test(key) && val) {
            envMap[key] = maskSecret(val);
          } else {
            envMap[key] = val;
          }
        }
      }
    }

    // Merge active process.env keys (e.g. from Docker container environment or server runtime)
    const knownProcessEnvKeys = [
      'GEMINI_API_KEY',
      'GOOGLE_API_KEY',
      'OPENAI_API_KEY',
      'ANTHROPIC_API_KEY',
      'DEEPSEEK_API_KEY',
      'GROQ_API_KEY',
      'OPENROUTER_API_KEY',
      'USAJOBS_API_KEY',
      'ADZUNA_APP_ID',
      'ADZUNA_APP_KEY',
      'TELEGRAM_BOT_TOKEN',
      'TELEGRAM_CHAT_ID'
    ];
    for (const key of knownProcessEnvKeys) {
      if (!envMap[key] && process.env[key]) {
        const val = String(process.env[key]).trim();
        if (/key|token|secret|password|app_id/i.test(key) && val) {
          envMap[key] = maskSecret(val);
        } else {
          envMap[key] = val;
        }
      }
    }

    // Also check settings.api_keys (durable volume persistence)
    try {
      const currSettings = settingsHelper.getSettings();
      if (currSettings && currSettings.api_keys) {
        if (currSettings.api_keys.llm && currSettings.api_keys.llm.key) {
          const p = (currSettings.api_keys.llm.provider || 'gemini').toLowerCase();
          const kName = p === 'openai' ? 'OPENAI_API_KEY' : (p === 'claude' || p === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY');
          if (!envMap[kName]) {
            envMap[kName] = maskSecret(String(currSettings.api_keys.llm.key));
          }
        }
        if (currSettings.api_keys.gemini && !envMap['GEMINI_API_KEY']) {
          envMap['GEMINI_API_KEY'] = maskSecret(String(currSettings.api_keys.gemini));
        }
        if (currSettings.api_keys.openai && !envMap['OPENAI_API_KEY']) {
          envMap['OPENAI_API_KEY'] = maskSecret(String(currSettings.api_keys.openai));
        }
        if (currSettings.api_keys.claude && !envMap['ANTHROPIC_API_KEY']) {
          envMap['ANTHROPIC_API_KEY'] = maskSecret(String(currSettings.api_keys.claude));
        }
      }
    } catch (_) {}

    res.json({ success: true, env: envMap });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/env
router.post('/env', (req, res) => {
  try {
    const updates = req.body || {};
    if (typeof updates !== 'object' || Array.isArray(updates)) {
      return res.status(400).json({ success: false, error: 'Invalid env payload.' });
    }

    const rejectedKeys = [];
    const validatedEntries = [];
    for (const [key, value] of Object.entries(updates)) {
      if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') {
        rejectedKeys.push(String(key));
        continue;
      }
      if (!ALLOWED_ENV_KEYS.has(key)) {
        rejectedKeys.push(key);
        continue;
      }
      const rawVal = String(value == null ? '' : value);
      if (/[\r\n\0]/.test(rawVal)) {
        return res.status(400).json({ success: false, error: `Invalid control characters in value for ${key}.` });
      }
      validatedEntries.push([key, rawVal.trim()]);
    }

    if (rejectedKeys.length > 0 && validatedEntries.length === 0) {
      return res.status(403).json({ success: false, error: `Disallowed environment key(s): ${rejectedKeys.join(', ')}` });
    }

    const envPath = getEnvFilePath();
    let lines = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8').split(/\r?\n/) : [];
    const preservedSecretKeys = [];

    for (const [key, cleanVal] of validatedEntries) {
      const isSecretKey = /_KEY$|_TOKEN$|_SECRET$|_APP_ID$/i.test(key);
      const isMaskedOrEmpty = !cleanVal || /\*|\.\.\.|•/.test(cleanVal);
      if (isSecretKey && isMaskedOrEmpty) {
        // Ironclad Key Preservation Invariant: never overwrite or wipe an existing secret key
        // with an empty string or masked placeholder from a general form save.
        preservedSecretKeys.push(key);
        continue;
      }

      process.env[key] = cleanVal;

      let found = false;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith(`${key}=`)) {
          lines[i] = `${key}=${cleanVal}`;
          found = true;
          break;
        }
      }
      if (!found) {
        lines.push(`${key}=${cleanVal}`);
      }
    }

    try {
      writeFileAtomicSync(envPath, lines.join('\n'), 'utf8');
      res.json({ success: true, message: 'Configuration saved to .env and loaded into memory', rejectedKeys, preservedSecretKeys });
    } catch (writeErr) {
      console.warn(`[Settings] Notice: Could not persist to ${envPath} (${writeErr.message}), configuration active in runtime memory.`);
      res.json({ success: true, message: 'Configuration loaded into runtime memory (Note: .env file is read-only)', rejectedKeys, preservedSecretKeys });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/settings/validate-key
router.post('/validate-key', async (req, res) => {
  try {
    const { board, credentials } = req.body || {};
    if (!board || !credentials) {
      return res.status(400).json({ success: false, error: 'Board identifier and credentials are required.' });
    }

    if (board === 'adzuna') {
      const appId = (credentials.ADZUNA_APP_ID || '').trim();
      const appKey = (credentials.ADZUNA_APP_KEY || '').trim();
      if (!appId || !appKey) {
        return res.status(400).json({ success: false, error: 'Both Adzuna App ID and App Key are required.' });
      }

      // Live probe test against Adzuna API
      try {
        const testUrl = `https://api.adzuna.com/v1/api/jobs/us/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(appKey)}&results_per_page=1`;
        const testRes = await fetch(testUrl, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6000) });
        if (!testRes.ok) {
          return res.status(400).json({ success: false, error: `Adzuna API returned authentication error (HTTP ${testRes.status}). Please verify your App ID and App Key.` });
        }
      } catch (probeErr) {
        return res.status(400).json({ success: false, error: `Could not verify Adzuna credentials: ${probeErr.message}` });
      }

      // Save to process.env
      process.env.ADZUNA_APP_ID = appId;
      process.env.ADZUNA_APP_KEY = appKey;
      
      const envPath = getEnvFilePath();
      try {
        let lines = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8').split('\n') : [];
        ['ADZUNA_APP_ID', 'ADZUNA_APP_KEY'].forEach(k => {
          const v = credentials[k];
          let found = false;
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].startsWith(`${k}=`)) { lines[i] = `${k}=${v}`; found = true; break; }
          }
          if (!found) lines.push(`${k}=${v}`);
        });
        fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
      } catch (writeErr) {
        console.warn(`[Settings] Notice: Could not persist to ${envPath} (${writeErr.message}), credentials preserved in memory and settings database.`);
      }

      // Enable board and persist credentials to settings.json
      const currSettings = settingsHelper.getSettings();
      currSettings.boards_enabled = currSettings.boards_enabled || {};
      currSettings.boards_enabled.adzuna = true;
      currSettings.api_keys = currSettings.api_keys || {};
      currSettings.api_keys.adzuna = { ADZUNA_APP_ID: appId, ADZUNA_APP_KEY: appKey };
      settingsHelper.updateSettings(currSettings);

      return res.json({ success: true, message: 'Adzuna API credentials verified and activated!', board: 'adzuna' });
    }

    if (board === 'usajobs') {
      const apiKey = (credentials.USAJOBS_API_KEY || '').trim();
      const userAgent = (credentials.USAJOBS_USER_AGENT || '').trim() || process.env.SMTP_USER || 'candidate@jobryt.ai';
      if (!apiKey) {
        return res.status(400).json({ success: false, error: 'USAJOBS Authorization Key is required.' });
      }

      try {
        const testUrl = `https://data.usajobs.gov/api/search?ResultsPerPage=1`;
        const testRes = await fetch(testUrl, {
          headers: { 'Authorization-Key': apiKey, 'User-Agent': userAgent, 'Host': 'data.usajobs.gov' },
          signal: AbortSignal.timeout(6000)
        });
        if (!testRes.ok) {
          return res.status(400).json({ success: false, error: `USAJOBS API returned authentication error (HTTP ${testRes.status}). Please verify your Authorization Key.` });
        }
      } catch (probeErr) {
        return res.status(400).json({ success: false, error: `Could not verify USAJOBS credentials: ${probeErr.message}` });
      }

      process.env.USAJOBS_API_KEY = apiKey;
      if (userAgent) process.env.USAJOBS_USER_AGENT = userAgent;

      const envPath = getEnvFilePath();
      try {
        let lines = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8').split('\n') : [];
        [['USAJOBS_API_KEY', apiKey], ['USAJOBS_USER_AGENT', userAgent]].forEach(([k, v]) => {
          let found = false;
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].startsWith(`${k}=`)) { lines[i] = `${k}=${v}`; found = true; break; }
          }
          if (!found) lines.push(`${k}=${v}`);
        });
        fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
      } catch (writeErr) {
        console.warn(`[Settings] Notice: Could not persist to ${envPath} (${writeErr.message}), credentials preserved in memory and settings database.`);
      }

      const currSettings = settingsHelper.getSettings();
      currSettings.boards_enabled = currSettings.boards_enabled || {};
      currSettings.boards_enabled.usajobs = true;
      currSettings.api_keys = currSettings.api_keys || {};
      currSettings.api_keys.usajobs = { USAJOBS_API_KEY: apiKey, USAJOBS_USER_AGENT: userAgent };
      settingsHelper.updateSettings(currSettings);

      return res.json({ success: true, message: 'USAJOBS API key verified and activated!', board: 'usajobs' });
    }

    // Generic boards without specific probe
    return res.json({ success: true, message: `Board ${board} credentials recorded.` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ── Gemini Multi-Key Pool Endpoints ──────────────────────────────────────────

function detectMismatchedGeminiKeyProvider(cleanKey) {
  if (/^sk-ant-/i.test(cleanKey)) return 'Anthropic (Claude)';
  if (/^sk-or-/i.test(cleanKey)) return 'OpenRouter';
  if (/^gsk_/i.test(cleanKey)) return 'Groq';
  if (/^sk-(proj-)?[a-zA-Z0-9_-]{20,}/i.test(cleanKey)) return 'OpenAI / DeepSeek';
  return null;
}

function summarizeGeminiProbeModels(probeJson) {
  const rawModels = Array.isArray(probeJson?.models) ? probeJson.models : [];
  const genModels = rawModels.filter(
    m => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent')
  );
  const pool = genModels.length > 0 ? genModels : rawModels;
  const names = pool.map(m => String(m?.name || '').replace(/^models\//, '')).filter(Boolean);
  const preferred = names.find(n => /gemini-2\.5-flash|gemini-3|gemini-2\.0-flash/i.test(n)) || names[0] || null;
  return {
    models_count: pool.length,
    top_model: preferred
  };
}

// GET /api/settings/ai-keys - Get list of configured Gemini keys with live pool status
router.get('/ai-keys', (req, res) => {
  try {
    const { getGeminiKeyPool } = settingsHelper;
    const { getActiveModelInfo, getLLMState } = require('../../scripts/engine/llm-state-manager');
    const pool = getGeminiKeyPool();
    const state = getLLMState();
    const activeInfo = getActiveModelInfo(pool);

    const nowSec = Date.now() / 1000;
    const enrichedKeys = pool.map(k => {
      const kState = state.keys?.[k.id];
      const topModelId = activeInfo.top_model;
      const topModelState = kState?.models?.[topModelId] || {};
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

    res.json({
      success: true,
      provider: 'gemini',
      keys: enrichedKeys,
      active_model_info: activeInfo
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/settings/ai-keys - Add and verify new Gemini key (nickname optional)
router.post('/ai-keys', async (req, res) => {
  try {
    const { apiKey, email = '', label = '' } = req.body || {};
    const cleanKey = String(apiKey || '').trim();

    if (!cleanKey) {
      return res.status(400).json({ success: false, error: 'API key cannot be empty.' });
    }

    // 1. Provider prefix guard — catch wrong-provider keys before calling Google
    const wrongProvider = detectMismatchedGeminiKeyProvider(cleanKey);
    if (wrongProvider) {
      return res.status(400).json({
        success: false,
        error: `This looks like a ${wrongProvider} API key, not a Google Gemini key (Gemini keys start with "AIza").`
      });
    }

    // 2. Explicit duplicate key detection via raw match or SHA-256 fingerprint
    const existingPool = settingsHelper.getGeminiKeyPool();
    const fingerprint = settingsHelper.computeKeyFingerprint(cleanKey);
    const duplicate = existingPool.find(k => k && (k.key === cleanKey || (k.key_fingerprint && k.key_fingerprint === fingerprint)));
    if (duplicate) {
      const existingLabel = duplicate.label || duplicate.email || 'Gemini Key';
      const existingMasked = duplicate.masked || `${cleanKey.slice(0, 4)}...${cleanKey.slice(-4)}`;
      return res.status(409).json({
        success: false,
        duplicate: true,
        existingId: duplicate.id,
        error: `This API key is already saved as "${existingLabel}" (${existingMasked}).`
      });
    }

    // 3. Lightweight live validation & capability probe against Google Generative Language API
    let probeMeta = { models_count: null, top_model: null };
    try {
      const probeUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`;
      const probeRes = await fetch(probeUrl, { signal: AbortSignal.timeout(6000) });
      if (!probeRes.ok) {
        if (probeRes.status === 429) {
          return res.status(429).json({
            success: false,
            error: 'Google Gemini recognized this key, but its quota is currently rate-limited (HTTP 429). Wait a moment and retry.'
          });
        }
        return res.status(400).json({
          success: false,
          error: `Google Gemini API rejected this key (HTTP ${probeRes.status}). Please verify your key at https://aistudio.google.com/`
        });
      }
      try {
        const probeJson = await probeRes.json();
        probeMeta = summarizeGeminiProbeModels(probeJson);
      } catch (_) {}
    } catch (probeErr) {
      return res.status(400).json({
        success: false,
        error: `Could not reach Google Gemini API: ${probeErr.message}`
      });
    }

    // 4. Add to multi-key pool with verified metadata
    const verifiedAt = new Date().toISOString();
    const updatedPool = settingsHelper.addGeminiKeyToPool({
      key: cleanKey,
      email: String(email || '').trim(),
      label: String(label || '').trim() || String(email || '').trim(),
      verified_at: verifiedAt,
      models_count: probeMeta.models_count,
      top_model: probeMeta.top_model
    });

    process.env.GEMINI_API_KEY = cleanKey;
    try {
      const { GEMINI_WATERFALL } = require('../../scripts/engine/gemini-models');
      const { ensureFreshLiveModels } = require('../../scripts/engine/model-discovery');
      ensureFreshLiveModels({ seedModels: GEMINI_WATERFALL }).catch(() => { });
    } catch (_) { }

    const maskedKey = cleanKey.length > 8 ? `${cleanKey.slice(0, 4)}...${cleanKey.slice(-4)}` : '••••••••';
    const modelNote = probeMeta.models_count ? ` (${probeMeta.models_count} models available)` : '';
    return res.json({
      success: true,
      message: `Gemini API key verified and added to pool${modelNote}!`,
      maskedKey,
      verified_at: verifiedAt,
      models_count: probeMeta.models_count,
      top_model: probeMeta.top_model,
      keys: updatedPool.map(k => ({ ...k, key: undefined }))
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/settings/ai-keys/:id - Remove key from pool
router.delete('/ai-keys/:id', (req, res) => {
  try {
    const { id } = req.params;
    const updatedPool = settingsHelper.removeGeminiKeyFromPool(id);
    const remainingActive = updatedPool.filter(k => k && k.is_active !== false && k.key);
    if (remainingActive.length === 0) {
      delete process.env.GEMINI_API_KEY;
      delete process.env.GOOGLE_API_KEY;
      const envCandidates = [...new Set([getEnvFilePath(), path.join(rootDir, '.env')].filter(Boolean))];
      for (const envFile of envCandidates) {
        if (!fs.existsSync(envFile)) continue;
        try {
          const filtered = fs.readFileSync(envFile, 'utf8').split(/\r?\n/).filter(line => {
            const k = line.split('=')[0]?.trim();
            return k !== 'GEMINI_API_KEY' && k !== 'GOOGLE_API_KEY';
          });
          writeFileAtomicSync(envFile, filtered.join('\n'), 'utf8');
        } catch (_) {}
      }
    } else {
      process.env.GEMINI_API_KEY = remainingActive[0].key;
    }
    res.json({
      success: true,
      message: 'Key removed from pool.',
      keys: updatedPool.map(k => ({ ...k, key: undefined }))
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/settings/ai-keys/:id/toggle - Toggle key active status
router.patch('/ai-keys/:id/toggle', (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;
    const updatedPool = settingsHelper.toggleGeminiKeyStatus(id, isActive);
    res.json({
      success: true,
      keys: updatedPool.map(k => ({ ...k, key: undefined }))
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// PUT /api/settings/ai-keys/:id - Update key details (email, label, and optionally replacement key)
router.put('/ai-keys/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { email, label, apiKey } = req.body;

    const updates = {};
    if (typeof email === 'string') updates.email = email;
    if (typeof label === 'string') updates.label = label;

    const cleanKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    if (cleanKey && !cleanKey.includes('•') && !cleanKey.includes('...')) {
      const wrongProvider = detectMismatchedGeminiKeyProvider(cleanKey);
      if (wrongProvider) {
        return res.status(400).json({
          success: false,
          error: `This looks like a ${wrongProvider} API key, not a Google Gemini key (Gemini keys start with "AIza").`
        });
      }
      // Validate replacement key against Google Generative Language API
      try {
        const probeUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`;
        const probeRes = await fetch(probeUrl, { signal: AbortSignal.timeout(6000) });
        if (!probeRes.ok) {
          if (probeRes.status === 429) {
            return res.status(429).json({
              success: false,
              error: 'Google Gemini recognized this replacement key, but its quota is currently rate-limited (HTTP 429).'
            });
          }
          return res.status(400).json({
            success: false,
            error: `Google Gemini API rejected replacement key (HTTP ${probeRes.status}).`
          });
        }
        try {
          const probeJson = await probeRes.json();
          const probeMeta = summarizeGeminiProbeModels(probeJson);
          updates.verified_at = new Date().toISOString();
          updates.models_count = probeMeta.models_count;
          updates.top_model = probeMeta.top_model;
        } catch (_) {}
      } catch (probeErr) {
        return res.status(400).json({
          success: false,
          error: `Could not reach Google Gemini API: ${probeErr.message}`
        });
      }
      updates.key = cleanKey;
      process.env.GEMINI_API_KEY = cleanKey;
    try {
      const { GEMINI_WATERFALL } = require('../../scripts/engine/gemini-models');
      const { ensureFreshLiveModels } = require('../../scripts/engine/model-discovery');
      ensureFreshLiveModels({ seedModels: GEMINI_WATERFALL }).catch(() => { });
    } catch (_) { }
    }

    const updatedItem = settingsHelper.updateGeminiKeyInPool(id, updates);
    if (!updatedItem) {
      return res.status(404).json({ success: false, error: 'Key not found in pool.' });
    }

    const pool = settingsHelper.getGeminiKeyPool();
    res.json({
      success: true,
      message: 'Gemini key details updated successfully.',
      key: { ...updatedItem, key: undefined },
      keys: pool.map(k => ({ ...k, key: undefined }))
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/settings/llm-key - Test, verify, and connect Gemini API key directly from UI (backward-compatible)
router.post('/llm-key', async (req, res) => {
  try {
    const { provider = 'gemini', apiKey, email = '' } = req.body;
    const cleanKey = (apiKey || '').trim();

    if (!cleanKey) {
      return res.status(400).json({ success: false, error: 'API key cannot be empty.' });
    }

    // 1. Lightweight live validation probe
    try {
      const probeUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${cleanKey}`;
      const probeRes = await fetch(probeUrl, { signal: AbortSignal.timeout(6000) });
      if (!probeRes.ok) {
        return res.status(400).json({
          success: false,
          error: `Google Gemini API rejected this key (HTTP ${probeRes.status}). Please verify your key at https://aistudio.google.com/`
        });
      }
    } catch (probeErr) {
      return res.status(400).json({
        success: false,
        error: `Could not reach Google Gemini API: ${probeErr.message}`
      });
    }

    process.env.GEMINI_API_KEY = cleanKey;
    try {
      const { GEMINI_WATERFALL } = require('../../scripts/engine/gemini-models');
      const { ensureFreshLiveModels } = require('../../scripts/engine/model-discovery');
      ensureFreshLiveModels({ seedModels: GEMINI_WATERFALL }).catch(() => { });
    } catch (_) { }

    // 2. Persist to .env for container & terminal persistence
    const rootDir = path.resolve(__dirname, '../../');
    const envPath = getEnvFilePath();
    const envVarName = 'GEMINI_API_KEY';

    try {
      let lines = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8').split('\n') : [];
      let found = false;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith(`${envVarName}=`)) {
          lines[i] = `${envVarName}=${cleanKey}`;
          found = true;
          break;
        }
      }
      if (!found) lines.push(`${envVarName}=${cleanKey}`);
      fs.writeFileSync(envPath, lines.join('\n'), 'utf8');
    } catch (writeErr) {
      console.warn(`[Settings] Notice: Could not write to .env (${writeErr.message}), key preserved in memory.`);
    }

    // 3. Persist to multi-key pool
    settingsHelper.addGeminiKeyToPool({
      key: cleanKey,
      email: email.trim(),
      label: email.trim() || 'Primary Account'
    });
    try {
      const { GEMINI_WATERFALL } = require('../../scripts/engine/gemini-models');
      const { ensureFreshLiveModels } = require('../../scripts/engine/model-discovery');
      ensureFreshLiveModels({ seedModels: GEMINI_WATERFALL }).catch(() => { });
    } catch (_) { }

    const maskedKey = cleanKey.length > 8 ? `${cleanKey.slice(0, 6)}...${cleanKey.slice(-4)}` : '••••••••';
    return res.json({
      success: true,
      message: 'Google Gemini API key verified and added to pool successfully!',
      provider: 'gemini',
      maskedKey
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});


// GET /api/settings/models — Returns live daily Top-10 model waterfall
router.get('/models', (req, res) => {
  try {
    const { getActiveWaterfall } = require('../../scripts/engine/gemini-models');
    const { readLiveModelsCache } = require('../../scripts/engine/model-discovery');
    const cache = readLiveModelsCache();
    const models = getActiveWaterfall();
    res.json({
      success: true,
      source: cache?.source || 'seed',
      updatedAt: cache?.updatedAt || null,
      expiresAt: cache?.expiresAt || null,
      models
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/settings/models/refresh — Forces live discovery of Top-10 models from Google AI Studio
router.post('/models/refresh', async (req, res) => {
  try {
    const { GEMINI_WATERFALL } = require('../../scripts/engine/gemini-models');
    const { refreshDailyTop10 } = require('../../scripts/engine/model-discovery');
    const pool = settingsHelper.getGeminiKeysPool ? settingsHelper.getGeminiKeysPool() : [];
    const activeKeyObj = pool.find(k => k && k.is_active !== false && k.key);
    const apiKey = req.body?.apiKey || activeKeyObj?.key || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
    const result = await refreshDailyTop10({
      apiKey,
      forceRefresh: true,
      seedModels: GEMINI_WATERFALL
    });
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = { router };

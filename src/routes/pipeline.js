/**
 * src/routes/pipeline.js — Autonomous Multi-Board Pipeline & Evaluation Engine
 * Pure standalone multi-board search, freshness & geo filtering, AI scoring, and persistence.
 * Zero external Telegram or n8n dependencies.
 */

const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const jobsDb = require('../../scripts/core/jobs-db');
const settingsHelper = require('../../scripts/core/settings-helper');
const { getDataDir, writeFileAtomicSync } = require('../../scripts/core/common-utils');
const { fetchAllJobs } = require('../../scripts/engine/fetch-all-boards');
const {
  normalizeJob,
  toLightweightJobDTO,
  canonicalizeListingUrl,
  extractRequisitionToken,
  calculateEffectiveFreshnessWindowMs,
  runFreshnessFilter,
  runDedupFilter,
  runGeoFilter,
  computeHeuristicScore,
  runParseScore,
} = require('../../scripts/engine/node-logic');
const {
  getOptimalConcurrency,
  computeKeyPoolExecutionPlan,
  getCurrentHeapMb,
  yieldEventLoop,
  createBoundedHydrationScoringPipeline
} = require('../../scripts/engine/adaptive-concurrency');
const {
  fetchFullJobDescription,
  isJobDescriptionSufficient,
  classifyJdCompleteness,
  extractStructuredJobFromUrl
} = require('../../scripts/engine/jd-fetcher');
const {
  callLLMProvider,
  callLLMWithResilience,
  buildDynamicScoringPrompt,
  buildBatchScoringPrompt,
  parseBatchScoringResponse
} = require('../../scripts/engine/llm-provider');
const { GEMINI_WATERFALL } = require('../../scripts/engine/gemini-models');
const { ensureFreshLiveModels } = require('../../scripts/engine/model-discovery');
const { verifyRoleCategoryRelevance, isJobLocationEligible, isJobWorkplaceEligible } = require('../../scripts/core/geo-helper');
const { classifyWorkMode, resolveCanonicalWorkMode, isVerifiedWorkModeConfidence } = require('../../scripts/engine/board-requests');
const { getMasterProfile } = require('./profile');

const GENERIC_COMPANY_PLACEHOLDERS = new Set([
  'employer', 'remoteemployer', 'techemployer', 'company', 'unknown',
  'techcompany', 'confidential', 'hiringcompany', 'govofcanadaemployer',
  'usfederalgovernment', 'confidentialemployer', 'recruitingfirm', 'client'
]);

function formatConciseLLMReason(rawMsg = '') {
  const s = String(rawMsg || '').replace(/\s+/g, ' ').trim();
  if (!s) return 'LLM response unavailable';
  if (/API_KEY_INVALID|API key not valid|GEMINI_API_KEY is not set/i.test(s)) {
    return 'Invalid or missing Gemini API key — re-add in Settings → AI Pool';
  }
  if (/http\s*429/i.test(s) || /resource_exhausted/i.test(s) || /quota exceeded/i.test(s)) {
    const modelMatch = s.match(/"model"\s*:\s*"([^"]+)"/i) || s.match(/model[:\s]+([a-z0-9.\-]+)/i);
    const retryMatch = s.match(/retry\s+in\s+(\d+(?:\.\d+)?)s/i) || s.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
    const isTpm = /input_token|tokens per minute|tpm/i.test(s);
    const isDaily = /per day|daily/i.test(s);
    const modelPart = modelMatch ? ` on ${modelMatch[1]}` : '';
    const kindPart = isDaily ? 'RPD daily quota' : (isTpm ? 'TPM limit' : 'RPM limit');
    const retryPart = retryMatch ? ` (retry in ${Math.ceil(parseFloat(retryMatch[1]))}s)` : '';
    return `HTTP 429 ${kindPart}${modelPart}${retryPart}`;
  }
  const httpMatch = s.match(/^(HTTP\s+\d{3})/i);
  if (httpMatch && s.length > 120) {
    return `${httpMatch[1]} error from Gemini upstream`;
  }
  return s.length > 120 ? `${s.slice(0, 117)}...` : s;
}

let activeScanState = null;
const SCAN_STALL_TIMEOUT_MS = Math.max(30000, parseInt(process.env.SCAN_STALL_TIMEOUT_MS || String(5 * 60 * 1000), 10) || (5 * 60 * 1000));
const SCAN_HARD_CAP_MS = Math.max(300000, parseInt(process.env.SCAN_HARD_CAP_MS || String(30 * 60 * 1000), 10) || (30 * 60 * 1000));
const SCAN_CHECKPOINT_INTERVAL_MS = 5000;

function abortActiveScan(reason = 'aborted') {
  if (activeScanState && activeScanState.status === 'running') {
    const isTimeout = reason === 'timed_out';
    activeScanState.abortReason = isTimeout ? 'timed_out' : 'user';
    try { activeScanState.abortController?.abort(); } catch (_) {}
    activeScanState.status = isTimeout ? 'timed_out' : 'aborted';
    activeScanState.step = activeScanState.status;
    activeScanState.completedAt = new Date().toISOString();
    activeScanState.durationMs = activeScanState.startedAt ? Date.now() - new Date(activeScanState.startedAt).getTime() : 0;
    saveLastScanResult(activeScanState);
    const snapshot = { scanId: activeScanState.scanId, stats: activeScanState.stats };
    return { aborted: true, reason: activeScanState.abortReason, ...snapshot };
  }
  return { aborted: false };
}

function getLastScanFilePath() {
  return process.env.TEST_LAST_SCAN_FILE || path.join(getDataDir(), 'tracking', 'last_scan_result.json');
}

function getLastScanResult() {
  const filePath = getLastScanFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      // Crash / server-restart recovery: if disk says 'running' but RAM has no active scan, recover cleanly as 'interrupted'
      if (parsed && parsed.status === 'running' && (!activeScanState || activeScanState.status !== 'running')) {
        parsed.status = 'interrupted';
        parsed.step = 'interrupted';
        parsed.completedAt = parsed.completedAt || new Date().toISOString();
        const logs = Array.isArray(parsed.logs) ? parsed.logs : [];
        const msg = 'Previous scan was interrupted by a server restart — all jobs found before restart were saved.';
        if (!logs.some(l => l && l.message === msg)) {
          logs.push({ timestamp: parsed.completedAt, level: 'warn', message: msg });
        }
        parsed.logs = logs.slice(-40);
        try { writeFileAtomicSync(filePath, JSON.stringify(parsed, null, 2), 'utf8'); } catch (_) {}
      }
      return parsed;
    }
  } catch (_) { }
  return null;
}

function saveLastScanResult(data) {
  const filePath = getLastScanFilePath();
  const dir = path.dirname(filePath);
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const isRunning = data.status === 'running';
    const payload = {
      scanId: data.scanId,
      status: data.status,
      step: data.step,
      startedAt: data.startedAt,
      completedAt: isRunning ? null : (data.completedAt || new Date().toISOString()),
      durationMs: data.durationMs || (data.startedAt ? Date.now() - new Date(data.startedAt).getTime() : 0),
      boardBreakdown: data.boardBreakdown || {},
      stats: data.stats || {},
      logs: (data.logs || []).slice(-40)
    };
    writeFileAtomicSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.warn('[Pipeline] Could not save last scan result:', err.message);
  }
}

/**
 * Dirty-checked throttled atomic checkpoint for an actively running scan.
 * Writes at most once every SCAN_CHECKPOINT_INTERVAL_MS AND only when state changed.
 */
function checkpointRunningScan(scan, force = false) {
  if (!scan || scan.status !== 'running') return;
  const now = Date.now();
  const sig = `${scan.step}|${scan.stats?.totalFetched || 0}|${scan.stats?.scoredCount || 0}|${scan.stats?.qualifiedCount || 0}`;
  if (!force) {
    if (scan._lastCheckpointSig === sig) return;
    if (scan._lastCheckpointAt && (now - scan._lastCheckpointAt) < SCAN_CHECKPOINT_INTERVAL_MS) return;
  }
  scan._lastCheckpointSig = sig;
  scan._lastCheckpointAt = now;
  saveLastScanResult(scan);
}

/**
 * Validates whether search preferences and candidate profile baseline satisfy preconditions for scanning.
 */
function validateScanCriteria({ targetTitles, targetLocations, boardsEnabled, profile, countryScope, workType }) {
  const { computeAppReadiness } = require('../../scripts/core/readiness');
  const readiness = computeAppReadiness(profile || {}, {
    target_titles: targetTitles || [],
    locations: targetLocations || [],
    boards_enabled: boardsEnabled || {},
    country_scope: countryScope || '',
    work_type: workType || 'Open to All'
  });

  const cleanRoles = (targetTitles || []).map(r => (r || '').trim()).filter(r => r && r.toLowerCase() !== 'target role' && r.toLowerCase() !== 'your role');
  const cleanLocs = (targetLocations || []).map(l => (l || '').trim()).filter(Boolean);

  return {
    isValid: readiness.canScan,
    cleanRoles,
    cleanLocs,
    errors: readiness.missingForScan
  };
}

/**
 * Executes a full multi-board pipeline scan with optional overrides.
 * Shared by manual API triggers and the autonomous cron scheduler.
 */
async function executePipelineScan(overrides = {}) {
  // Concurrency Mutex with true inactivity/stall watchdog (never kills healthy actively-scoring scans)
  if (activeScanState && activeScanState.status === 'running') {
    const nowMs = Date.now();
    const elapsedMs = activeScanState.startedAt ? nowMs - new Date(activeScanState.startedAt).getTime() : 0;
    const idleMs = activeScanState.lastProgressAt ? nowMs - activeScanState.lastProgressAt : elapsedMs;
    if (idleMs > SCAN_STALL_TIMEOUT_MS || elapsedMs > SCAN_HARD_CAP_MS) {
      console.warn(`[Pipeline] Watchdog aborting stalled scan ${activeScanState.scanId} (idle=${Math.round(idleMs / 1000)}s, elapsed=${Math.round(elapsedMs / 1000)}s)`);
      abortActiveScan('timed_out');
    } else {
      return {
        success: false,
        status: 'already_running',
        message: 'A pipeline scan is already in progress',
        scanId: activeScanState.scanId,
        startedAt: activeScanState.startedAt,
        durationMs: elapsedMs,
        stats: activeScanState.stats
      };
    }
  }

  const profile = getMasterProfile();
  const settings = settingsHelper.getSettings();

  // Target titles: solely from overrides or settings (fallback to profile.role only if settings empty)
  const targetTitles = (overrides.targetTitles && overrides.targetTitles.length > 0)
    ? overrides.targetTitles
    : ((settings.target_titles && settings.target_titles.length > 0)
      ? settings.target_titles
      : ((settings.target_roles && settings.target_roles.length > 0)
        ? settings.target_roles
        : (profile.role ? [profile.role] : [])));

  // Target locations: solely from overrides or settings (fallback to profile resident location only if settings empty)
  const targetLocations = (overrides.targetLocations && overrides.targetLocations.length > 0)
    ? overrides.targetLocations
    : ((settings.locations && settings.locations.length > 0)
      ? settings.locations
      : ((settings.target_locations && settings.target_locations.length > 0)
        ? settings.target_locations
        : (profile.contact?.location ? [profile.contact.location] : [])));

  // Pre-Scan Validation Gate: Ensure search criteria and profile baseline are valid
  const validation = validateScanCriteria({
    targetTitles,
    targetLocations,
    boardsEnabled: settings.boards_enabled,
    profile,
    countryScope: overrides.countryScope || settings.country_scope,
    workType: overrides.work_type || settings.work_type
  });

  if (!validation.isValid && !overrides.skipValidation && !overrides.injectedRawJobs) {
    return {
      success: false,
      status: 'validation_failed',
      validationErrors: validation.errors,
      message: 'Scan cannot proceed because required search preferences or candidate profile data are missing.'
    };
  }

  const minThreshold = overrides.minScore !== undefined
    ? Number(overrides.minScore)
    : (settings.score_threshold || 60);

  const freshnessHours = overrides.freshnessHours !== undefined
    ? Number(overrides.freshnessHours)
    : (settings.freshness_hours !== undefined ? settings.freshness_hours : 24);

  const activeScope = overrides.countryScope || settings.country_scope || 'AUTO';
  const activeWorkType = overrides.work_type || settings.work_type || profile.work_type || 'Open to All';
  const effectiveRadiusKm = overrides.commute_radius_km !== undefined && overrides.commute_radius_km !== null
    ? Number(overrides.commute_radius_km)
    : ((settings && settings.commute_radius_km !== undefined && settings.commute_radius_km !== null)
      ? Number(settings.commute_radius_km)
      : 50);

  // Single source of truth for all pipeline stages (Stage 1, Post-Hydration, Scoring, Dedup Fingerprint)
  const effectiveSettings = {
    ...settings,
    country_scope: activeScope,
    locations: targetLocations,
    target_locations: targetLocations,
    work_type: activeWorkType,
    commute_radius_km: effectiveRadiusKm,
    target_titles: targetTitles,
    target_roles: targetTitles,
    score_threshold: minThreshold,
    freshness_hours: freshnessHours
  };

  const scanId = overrides.scanId || `scan_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  activeScanState = {
    scanId,
    status: 'running',
    step: 'fetching',
    progress: { current: 0, total: 0, message: 'Initializing multi-board sweep...' },
    startedAt: new Date().toISOString(),
    lastProgressAt: Date.now(),
    completedAt: null,
    durationMs: 0,
    logs: [],
    boardBreakdown: {},
    stats: {
      totalFetched: 0,
      freshCount: 0,
      unseenCount: 0,
      scoredCount: 0,
      scoredByGemini: 0,
      scoredByHeuristic: 0,
      heuristicReasons: {},
      qualifiedCount: 0,
      rejectedCount: 0,
      hydratedFullCount: 0,
      hydratedPartialCount: 0,
      hydratedPreviewCount: 0,
      peakHeapMb: getCurrentHeapMb(),
      rejectedFreshness: 0,
      rejectedGeo: 0,
      rejectedWorkplace: 0,
      rejectedRole: 0,
      rejectedDuplicate: 0,
      rejectedScore: 0,
      rejectSamples: {
        freshness: [],
        geo: [],
        workplace: [],
        role: [],
        duplicate: [],
        score: []
      }
    },
    abortController: new AbortController(),
    abortReason: null,
    _lastCheckpointAt: 0,
    _lastCheckpointSig: ''
  };

  const currentScan = activeScanState;
  const signal = currentScan.abortController.signal;
  // Durable start checkpoint so container restarts mid-scan are cleanly tracked & recovered
  checkpointRunningScan(currentScan, true);

  function addLog(message, level = 'info') {
    currentScan.lastProgressAt = Date.now();
    const entry = { timestamp: new Date().toISOString(), level, message };
    currentScan.logs.push(entry);
    if (currentScan.logs.length > 300) currentScan.logs.shift();
    console.log(`[Pipeline ${level.toUpperCase()}] ${message}`);
  }

  addLog(`Scan triggered (source: ${overrides.source || 'api'}) with roles: ${targetTitles.join(', ')} | Locs: ${targetLocations.join(', ')} | Scope: ${activeScope} | Threshold: ${minThreshold}+`);
  if (!overrides.skipLLM) {
    ensureFreshLiveModels({ seedModels: GEMINI_WATERFALL }).catch(() => { });
  }

  if (targetTitles[0]) process.env.ADZUNA_SEARCH_ROLE = targetTitles[0];
  if (targetLocations[0]) process.env.ADZUNA_SEARCH_LOCATION = targetLocations[0];

  // Dynamic Host Resource & Elastic N-Key Pool Profiling for Auto-Scaling Concurrency
  const optimalProfile = getOptimalConcurrency();
  const activePoolKeys = typeof settingsHelper.getActiveGeminiKeys === 'function'
    ? settingsHelper.getActiveGeminiKeys()
    : (typeof settingsHelper.getGeminiKeyPool === 'function'
      ? settingsHelper.getGeminiKeyPool().filter(k => k && k.is_active !== false && k.key)
      : []);
  const activeKeyCount = Math.max(1, activePoolKeys.length || (process.env.GEMINI_API_KEY ? 1 : 0));
  const poolPlan = computeKeyPoolExecutionPlan(activeKeyCount, optimalProfile, { skipLLM: Boolean(overrides.skipLLM) });
  const SCORING_CONCURRENCY = overrides.scoringConcurrency
    ? Math.max(1, Number(overrides.scoringConcurrency))
    : poolPlan.scoringConcurrency;
  const SCORE_BATCH_SIZE = overrides.scoreBatchSize
    ? Math.max(1, Math.min(5, Number(overrides.scoreBatchSize)))
    : (overrides.skipLLM ? 1 : poolPlan.scoreBatchSize);
  const SLICE_PACING_MS = overrides.slicePacingMs !== undefined
    ? Math.max(0, Number(overrides.slicePacingMs))
    : poolPlan.batchPacingMs;
  const HYDRATION_CONCURRENCY = overrides.hydrationConcurrency
    ? Math.max(1, Number(overrides.hydrationConcurrency))
    : poolPlan.hydrationConcurrency;
  const NETWORK_CONCURRENCY = optimalProfile.networkConcurrency || 16;
  const HYDRATION_TIMEOUT_MS = overrides.hydrationTimeoutMs ? Math.max(250, Number(overrides.hydrationTimeoutMs)) : 8000;
  const HOST_SPACING_MS = overrides.hostSpacingMs !== undefined ? Math.max(0, Number(overrides.hostSpacingMs)) : 200;
  const hydrateFn = typeof overrides.hydrateFn === 'function' ? overrides.hydrateFn : fetchFullJobDescription;
  const llmInvoker = typeof overrides.callLlmFn === 'function' ? overrides.callLlmFn : callLLMProvider;
  const useDefaultHydrationCache = typeof overrides.hydrateFn !== 'function';

  addLog(`Gemini Key Pool: ${activeKeyCount} active key(s) | Hydration Workers: ${HYDRATION_CONCURRENCY} | Scoring Concurrency: ${SCORING_CONCURRENCY} (Batch K=${SCORE_BATCH_SIZE}) | Pacing: ${SLICE_PACING_MS}ms`);

  // O(1) scalar counters & compact return summaries (no unbounded raw/fresh/unseen/rejected object arrays)
  const seenThisScan = new Set();
  let totalFetchedCount = 0;
  let freshCount = 0;
  let unseenCount = 0;
  let rejectedTotalCount = 0;
  const allScoredJobs = [];
  const allQualifiedJobs = [];

  const scanPrefHash = jobsDb.computeScanPreferenceFingerprint({
    settings: effectiveSettings,
    profile
  });

  const {
    pendingIds: existingPendingIds,
    appliedIds: existingAppliedIds,
    rejectedIds: existingRejectedIds
  } = jobsDb.getAllKnownJobIds(scanPrefHash);

  let streamChain = Promise.resolve();
  let activeScanLLMFailures = 0;
  let circuitOpenUntil = 0;

  function toCompactScanReturnJob(item) {
    const compact = { ...item };
    delete compact.rawText;
    delete compact._seenKeys;
    if (typeof compact.description === 'string' && compact.description.length > 400) {
      compact.description = compact.description.slice(0, 400);
    }
    return compact;
  }

  function recordCompletenessStat(completeness) {
    if (completeness === 'full') currentScan.stats.hydratedFullCount++;
    else if (completeness === 'partial') currentScan.stats.hydratedPartialCount++;
    else currentScan.stats.hydratedPreviewCount++;
  }

  // Stage 2 & 3: Bounded Fair-Share Hydration Worker Pool overlapped with Concurrent Scoring Consumer
  const boundedPipeline = createBoundedHydrationScoringPipeline({
    hydrationConcurrency: HYDRATION_CONCURRENCY,
    scoringConcurrency: SCORING_CONCURRENCY * SCORE_BATCH_SIZE,
    minBatchFill: SCORE_BATCH_SIZE,
    maxPerHost: overrides.maxPerHost || 2,
    hostSpacingMs: HOST_SPACING_MS,
    slicePacingMs: SLICE_PACING_MS,
    signal,
    onTelemetry: (tel) => {
      if (tel.peakHeapMb > currentScan.stats.peakHeapMb) {
        currentScan.stats.peakHeapMb = tel.peakHeapMb;
      }
    },
    hydrateJob: async (job) => {
      if (signal.aborted) return job;
      currentScan.lastProgressAt = Date.now();
      const prevDesc = String(job.description || '').trim();
      const targetUrl = String(job.redirect_url || job.job_url || job.apply_url || job.url || '').trim();

      let grew = false;
      let resolvedCompleteness = null;

      if (overrides.skipHydration === true || isJobDescriptionSufficient(prevDesc)) {
        resolvedCompleteness = classifyJdCompleteness(prevDesc, false);
      } else {
        let handledByCache = false;
        if (useDefaultHydrationCache && targetUrl) {
          const cached = jobsDb.getCachedHydratedJd(targetUrl);
          if (cached) {
            if (cached.status === 'hit' && cached.text && cached.text.length > prevDesc.length) {
              job.description = cached.text;
              grew = true;
              resolvedCompleteness = classifyJdCompleteness(job.description, true);
              handledByCache = true;
            } else if (cached.status === 'negative') {
              resolvedCompleteness = classifyJdCompleteness(prevDesc, false);
              handledByCache = true;
            }
          }
        }

        if (!handledByCache) {
          if (targetUrl && !targetUrl.includes('google.com/search')) {
            try {
              if (currentScan.step === 'fetching') {
                currentScan.step = 'hydrating';
              }
              const fetchedDesc = await hydrateFn(targetUrl, prevDesc, {
                signal,
                maxBytes: 512 * 1024,
                timeoutMs: HYDRATION_TIMEOUT_MS
              });
              if (typeof fetchedDesc === 'string') {
                const cleaned = fetchedDesc.trim();
                if (cleaned.length > prevDesc.length) {
                  job.description = cleaned.length > 25000 ? cleaned.slice(0, 25000) : cleaned;
                  grew = true;
                }
              }
            } catch (_) {}

            if (useDefaultHydrationCache && !signal.aborted) {
              if (isJobDescriptionSufficient(job.description) || String(job.description || '').length >= 800) {
                jobsDb.setCachedHydratedJd(targetUrl, job.description);
              } else if (!grew && prevDesc.length < 600) {
                jobsDb.setCachedHydratedJd(targetUrl, null);
              }
            }
          }
          resolvedCompleteness = classifyJdCompleteness(job.description, grew);
        }
      }

      currentScan.lastProgressAt = Date.now();
      job.jd_completeness = resolvedCompleteness || classifyJdCompleteness(job.description, grew);

      // Single-exit Post-Hydration Canonical Work-Mode Re-Evaluation:
      // NEVER promote noisy Tier-3 board_filter_provenance into Tier-2 job.work_mode / job.remote!
      const hydratedWork = resolveCanonicalWorkMode(job, { postHydration: true });
      job.work_mode_confidence = hydratedWork.confidence;
      if (isVerifiedWorkModeConfidence(hydratedWork.confidence) && hydratedWork.mode !== 'unknown') {
        job.work_mode = hydratedWork.mode;
        job.remote = hydratedWork.mode === 'remote';
      } else {
        job.work_mode = '';
        job.remote = false;
      }

      // Single-exit Post-Hydration Pre-LLM Gate: drop confirmed workplace/geo mismatches BEFORE burning Gemini quota
      const effectiveRadiusKm = (settings && settings.commute_radius_km !== undefined && settings.commute_radius_km !== null)
        ? Number(settings.commute_radius_km)
        : 50;
      if (typeof isJobWorkplaceEligible === 'function' && !isJobWorkplaceEligible(job.location, job.description, job.title, activeWorkType, job.remote === true, {
        workMode: job.work_mode || '',
        workModeFromFilter: job.work_mode_from_filter || '',
        workModeConfidence: job.work_mode_confidence || '',
        source: job.source || '',
        isPreview: false,
        postHydration: true
      })) {
        job._postHydrationDrop = 'workplace';
        currentScan.stats.rejectedWorkplace++;
        if (currentScan.stats.rejectSamples.workplace.length < 5) {
          currentScan.stats.rejectSamples.workplace.push({
            title: job.title,
            company: job.company,
            reason: `Hydrated JD workplace (${hydratedWork.mode}/${hydratedWork.confidence}) does not match ${activeWorkType}`
          });
        }
      } else {
        const treatAsRemoteForGeo = job.remote === true ||
          hydratedWork.mode === 'remote' ||
          (job.work_mode_from_filter === 'remote' && hydratedWork.mode !== 'onsite' && hydratedWork.mode !== 'hybrid');
        if (!isJobLocationEligible(job.location, targetLocations, activeScope, treatAsRemoteForGeo, job.description, job.source, effectiveRadiusKm)) {
          job._postHydrationDrop = 'geo';
          currentScan.stats.rejectedGeo++;
          if (currentScan.stats.rejectSamples.geo.length < 5) {
            currentScan.stats.rejectSamples.geo.push({
              title: job.title,
              company: job.company,
              location: job.location,
              reason: 'Hydrated JD outside target location / commute radius'
            });
          }
        }
      }
      recordCompletenessStat(job.jd_completeness);
      return job;
    },
    scoreSlice: async (slice) => {
      if (signal.aborted || !Array.isArray(slice) || slice.length === 0) return;

      // Filter out post-hydration workplace/geo drops BEFORE invoking Gemini LLM
      const droppedPostHydration = slice.filter(j => j && j._postHydrationDrop);
      if (droppedPostHydration.length > 0) {
        const droppedSeenIds = [];
        for (const d of droppedPostHydration) {
          if (Array.isArray(d._seenKeys)) {
            for (const k of d._seenKeys) droppedSeenIds.push(k);
          }
          delete d._seenKeys;
        }
        if (droppedSeenIds.length > 0) {
          try { jobsDb.persistScoredSlice({ qualified: [], rejected: [], seenIds: droppedSeenIds, prefHash: scanPrefHash, seenReason: 'post_hydration_drop' }); } catch (_) {}
        }
      }
      slice = slice.filter(j => j && !j._postHydrationDrop);
      if (slice.length === 0) return;

      currentScan.step = 'scoring';
      currentScan.lastProgressAt = Date.now();
      currentScan.progress.message = `Evaluating full descriptions: ${currentScan.stats.scoredCount}/${unseenCount} opportunities...`;

      if (circuitOpenUntil > 0 && Date.now() >= circuitOpenUntil) {
        activeScanLLMFailures = 0;
        circuitOpenUntil = 0;
        addLog('[Gemini Scoring] Circuit breaker cooldown elapsed — resuming Gemini scoring.', 'info');
      }

      const finalizeJobResult = (job, seenKeys, scoredItem, fallbackReason, modelUsed) => {
        if (!scoredItem || typeof scoredItem.score !== 'number') {
          const reasonText = formatConciseLLMReason(fallbackReason || 'LLM response unavailable');
          const heuristic = computeHeuristicScore(
            job,
            { ...profile, locations: targetLocations, target_titles: targetTitles, country_scope: activeScope, work_type: activeWorkType },
            effectiveSettings
          );
          scoredItem = {
            ...heuristic,
            scored_by: 'Heuristic',
            heuristic_reason: reasonText
          };
        }

        if (scoredItem.scored_by === 'Heuristic') {
          const reasonText = formatConciseLLMReason(scoredItem.heuristic_reason || fallbackReason || 'Fallback heuristic scoring');
          scoredItem.heuristic_reason = reasonText;
          currentScan.stats.scoredByHeuristic++;
          currentScan.stats.heuristicReasons[reasonText] = (currentScan.stats.heuristicReasons[reasonText] || 0) + 1;
          addLog(`[Heuristic Scoring] "${job.title}" at ${job.company}: ${scoredItem.score}/100 — Reason: ${reasonText}`, 'warn');
        } else {
          scoredItem.scored_by = 'Gemini';
          currentScan.stats.scoredByGemini++;
        }

        return {
          ...job,
          ...scoredItem,
          _seenKeys: seenKeys,
          id: job.id || scoredItem.id,
          title: (job.title || scoredItem.title || 'Target Role').trim(),
          company: (job.company || scoredItem.company || 'Direct Employer').trim(),
          location: (job.location || scoredItem.location || 'Remote / Hybrid').trim(),
          source: job.source || scoredItem.source || 'Direct',
          jd_completeness: scoredItem.jd_completeness || job.jd_completeness || 'preview',
          match_score: scoredItem.score,
          score: scoredItem.score,
          scored_by: scoredItem.scored_by,
          scoring_model: scoredItem.scoring_model || modelUsed || '',
          heuristic_reason: scoredItem.heuristic_reason || '',
          job_url: job.job_url || job.redirect_url || scoredItem.job_url || '',
          redirect_url: job.redirect_url || job.job_url || scoredItem.redirect_url || '',
          why_this_fits: scoredItem.why_this_fits || scoredItem.reasoning || 'Profile alignment verified',
          scanned_at: job.scanned_at || new Date().toISOString()
        };
      };

      // Partition slice into precision micro-batches (K=2 for multi-key = 0.0 drift; K=3 for single-key)
      const microBatches = [];
      for (let i = 0; i < slice.length; i += SCORE_BATCH_SIZE) {
        microBatches.push(slice.slice(i, i + SCORE_BATCH_SIZE));
      }

      const scoredBatches = await Promise.all(microBatches.map(async (batch) => {
        const batchSeenKeys = batch.map(job => {
          const keys = Array.isArray(job._seenKeys) ? job._seenKeys : [];
          delete job._seenKeys;
          return keys;
        });

        if (overrides.skipLLM) {
          return batch.map((job, idx) => finalizeJobResult(job, batchSeenKeys[idx], null, 'Skip LLM mode enabled', ''));
        }
        if (signal.aborted) {
          return batch.map((job, idx) => finalizeJobResult(job, batchSeenKeys[idx], null, 'Scan aborted', ''));
        }
        if (circuitOpenUntil > Date.now()) {
          return batch.map((job, idx) => finalizeJobResult(job, batchSeenKeys[idx], null, 'Circuit breaker cooling down (auto-resuming Gemini shortly)', ''));
        }

        let timeoutTimer = null;
        let onAbort = null;
        let batchFallbackReason = '';
        let modelUsed = '';
        let parsedMap = null;
        let singleRawText = null;

        try {
          const scorerProfile = { ...profile, locations: targetLocations, target_titles: targetTitles, country_scope: activeScope, commute_radius_km: settings.commute_radius_km };
          const isMulti = batch.length > 1;
          const prompt = isMulti
            ? buildBatchScoringPrompt(scorerProfile, batch, { work_type: activeWorkType })
            : buildDynamicScoringPrompt(scorerProfile, batch[0].title, batch[0].description, { jd_completeness: batch[0].jd_completeness, location: batch[0].location, work_type: activeWorkType });

          const batchAbortCtrl = new AbortController();
          const attemptTimeoutMs = isMulti ? poolPlan.batchAttemptTimeoutMs : poolPlan.perAttemptTimeoutMs;
          const maxTotalMs = poolPlan.scoringMaxTotalMs;
          const hardWallMs = maxTotalMs + 5000;

          const llmPromise = llmInvoker({
            prompt,
            options: {
              taskType: 'score',
              maxTotalMs,
              timeoutMs: attemptTimeoutMs,
              signal: batchAbortCtrl.signal
            }
          });
          const timeoutPromise = new Promise((_, reject) => {
            timeoutTimer = setTimeout(() => {
              batchAbortCtrl.abort(new Error(`LLM scoring timeout (${Math.round(hardWallMs / 1000)}s)`));
              reject(new Error(`LLM scoring timeout (${Math.round(hardWallMs / 1000)}s)`));
            }, hardWallMs);
            if (signal) {
              onAbort = () => {
                batchAbortCtrl.abort(new Error('Scan aborted'));
                reject(new Error('Scan aborted'));
              };
              if (signal.aborted) onAbort();
              else signal.addEventListener('abort', onAbort, { once: true });
            }
          });

          const llmRes = await Promise.race([llmPromise, timeoutPromise]);
          if (llmRes && llmRes.success) {
            activeScanLLMFailures = 0;
            circuitOpenUntil = 0;
            modelUsed = llmRes.model_used || llmRes.model || '';
            if (isMulti) {
              parsedMap = parseBatchScoringResponse(llmRes.rawText, batch);
            } else {
              singleRawText = llmRes.rawText;
            }
          } else {
            activeScanLLMFailures++;
            batchFallbackReason = formatConciseLLMReason((llmRes && llmRes.error) ? llmRes.error : 'LLM provider returned failure');
            const isPermanentAuthOrDaily = /invalid or missing gemini api key|api_key_invalid|daily quota|per day/i.test(batchFallbackReason);
            if (isPermanentAuthOrDaily) {
              circuitOpenUntil = Date.now() + 600000;
              if (activeScanLLMFailures === 1) {
                addLog(`⚠️ ${batchFallbackReason}. Using heuristic scoring for remaining jobs.`, 'warn');
              }
            }
          }
        } catch (llmErr) {
          activeScanLLMFailures++;
          batchFallbackReason = formatConciseLLMReason(llmErr.message || 'LLM scoring error');
          const isPermanentAuthOrDaily = /invalid or missing gemini api key|api_key_invalid|daily quota|per day/i.test(batchFallbackReason);
          if (isPermanentAuthOrDaily) {
            circuitOpenUntil = Date.now() + 600000;
            if (activeScanLLMFailures === 1) {
              addLog(`⚠️ ${batchFallbackReason}. Using heuristic scoring for remaining jobs.`, 'warn');
            }
          }
        } finally {
          if (timeoutTimer) clearTimeout(timeoutTimer);
          if (signal && onAbort) signal.removeEventListener('abort', onAbort);
        }

        return batch.map((job, idx) => {
          let scoredItem = null;
          let itemFallbackReason = batchFallbackReason;
          const itemRaw = batch.length > 1
            ? (parsedMap && parsedMap.has(`J${idx}`) ? JSON.stringify(parsedMap.get(`J${idx}`)) : null)
            : singleRawText;

          if (itemRaw) {
            job.rawText = itemRaw;
            scoredItem = runParseScore(
              { json: { ...job, scoring_model: modelUsed } },
              { ...profile, locations: targetLocations, target_titles: targetTitles, country_scope: activeScope, work_type: activeWorkType },
              effectiveSettings
            ).json;
            delete job.rawText;
            if (scoredItem && typeof scoredItem.score === 'number') {
              if (scoredItem.scored_by === 'Heuristic') {
                itemFallbackReason = scoredItem.heuristic_reason || 'Malformed or unparseable LLM JSON response';
              } else {
                scoredItem.scored_by = 'Gemini';
                scoredItem.scoring_model = modelUsed || scoredItem.scoring_model || '';
                addLog(`[Gemini Scoring] Scored "${job.title}" at ${job.company}: ${scoredItem.score}/100 match [${scoredItem.jd_completeness || job.jd_completeness || 'full'}]${scoredItem.scoring_model ? ` (${scoredItem.scoring_model})` : ''}`, 'info');
              }
            }
          } else if (!itemFallbackReason) {
            itemFallbackReason = 'Batch item omitted by LLM — heuristic fallback';
          }

          return finalizeJobResult(job, batchSeenKeys[idx], scoredItem, itemFallbackReason, modelUsed);
        });
      }));

      const scoredSlice = scoredBatches.flat();

      if (signal.aborted) return;

      // Immediate ACID Progressive Persistence to SQLite per slice (persists FULL hydrated description + preference-scoped seen IDs)
      const sliceQualified = scoredSlice.filter(j => (j.score || 0) >= minThreshold && j.should_apply !== false);
      const sliceRejected = scoredSlice.filter(j => (j.score || 0) < minThreshold || j.should_apply === false);

      const qualSeenIds = [];
      for (const q of sliceQualified) {
        if (Array.isArray(q._seenKeys)) {
          for (const k of q._seenKeys) qualSeenIds.push(k);
        } else if (q.id) {
          qualSeenIds.push(String(q.id));
        }
        delete q._seenKeys;
      }
      const rejSeenIds = [];
      for (const r of sliceRejected) {
        if (Array.isArray(r._seenKeys)) {
          for (const k of r._seenKeys) rejSeenIds.push(k);
        } else if (r.id) {
          rejSeenIds.push(String(r.id));
        }
        delete r._seenKeys;
      }

      if (sliceQualified.length > 0) {
        jobsDb.persistScoredSlice({ qualified: sliceQualified, rejected: [], seenIds: qualSeenIds, prefHash: scanPrefHash, seenReason: 'pending' });
      }
      if (sliceRejected.length > 0) {
        jobsDb.persistScoredSlice({ qualified: [], rejected: sliceRejected, seenIds: rejSeenIds, prefHash: scanPrefHash, seenReason: 'auto_rejected' });
      }

      for (const q of sliceQualified) {
        existingPendingIds.add(String(q.id));
        allQualifiedJobs.push(toCompactScanReturnJob(q));
      }
      for (const r of sliceRejected) {
        existingRejectedIds.add(String(r.id));
        rejectedTotalCount++;
        currentScan.stats.rejectedScore++;
        if (currentScan.stats.rejectSamples.score.length < 5) {
          currentScan.stats.rejectSamples.score.push({
            title: r.title,
            company: r.company,
            score: r.score,
            reason: `Match score ${r.score} below threshold ${minThreshold}`
          });
        }
      }

      for (const item of scoredSlice) {
        allScoredJobs.push(toCompactScanReturnJob(item));
        currentScan.stats.scoredCount++;
        currentScan.progress.current = currentScan.stats.scoredCount;
        // Release large full-JD string reference on temporary scoredSlice entry now that SQLite has it
        item.description = '';
      }

      currentScan.stats.qualifiedCount = allQualifiedJobs.length;
      currentScan.stats.rejectedCount = rejectedTotalCount;
      currentScan.lastProgressAt = Date.now();
      checkpointRunningScan(currentScan, false);
    }
  });

  // Stage 1: Deterministic Sieve (< 1ms per micro-batch) feeding Bounded Hydration + Scoring Pool
  async function processMicroBatch(batch, sourceInfo = {}) {
    if (signal.aborted || !Array.isArray(batch) || batch.length === 0) return;
    currentScan.lastProgressAt = Date.now();

    const normBatch = batch.map(j => toLightweightJobDTO(j, j.source || sourceInfo.board || 'unknown')).filter(Boolean);
    if (normBatch.length === 0) return;

    for (const job of normBatch) {
      const src = job.source || 'Other';
      currentScan.boardBreakdown[src] = (currentScan.boardBreakdown[src] || 0) + 1;
      totalFetchedCount++;
    }
    currentScan.stats.totalFetched = totalFetchedCount;

    // Step 2a: Freshness filtering with business-hours ceiling & drop telemetry
    const maxAgeMs = (freshnessHours > 0) ? calculateEffectiveFreshnessWindowMs(freshnessHours) : Infinity;
    const nowMs = Date.now();
    const freshBatch = [];

    for (const job of normBatch) {
      let isFresh = true;
      if (job.created && maxAgeMs !== Infinity) {
        try {
          const createdMs = new Date(job.created).getTime();
          if (!isNaN(createdMs) && (nowMs - createdMs) > maxAgeMs) {
            isFresh = false;
          }
        } catch (_) { }
      }

      if (!isFresh) {
        currentScan.stats.rejectedFreshness++;
        if (currentScan.stats.rejectSamples.freshness.length < 5) {
          currentScan.stats.rejectSamples.freshness.push({
            title: job.title,
            company: job.company,
            reason: `Posted older than ${freshnessHours}h`
          });
        }
      } else {
        freshBatch.push(job);
      }
    }

    // Step 2b: Geo & Workplace filtering with per-gate drop telemetry
    const effectiveRadiusKm = (settings && settings.commute_radius_km !== undefined && settings.commute_radius_km !== null)
      ? Number(settings.commute_radius_km)
      : 50;
    const geoBatch = [];
    for (const job of freshBatch) {
      const mode = classifyWorkMode(job.title, job.location, job.description, {
        sourceRemote: job.remote === true,
        workMode: job.work_mode || '',
        workModeFromFilter: job.work_mode_from_filter || '',
        source: job.source || ''
      });
      const isRemote = mode === 'remote';

      if (!isJobLocationEligible(job.location, targetLocations, activeScope, isRemote, job.description, job.source, effectiveRadiusKm)) {
        currentScan.stats.rejectedGeo++;
        if (currentScan.stats.rejectSamples.geo.length < 5) {
          currentScan.stats.rejectSamples.geo.push({
            title: job.title,
            company: job.company,
            location: job.location,
            reason: 'Outside target location / commute radius'
          });
        }
        continue;
      }

      const isPreviewSnippet = String(job.description || '').trim().length < 350;
      if (typeof isJobWorkplaceEligible === 'function' && !isJobWorkplaceEligible(job.location, job.description, job.title, activeWorkType, isRemote, {
        workMode: job.work_mode || '',
        workModeFromFilter: job.work_mode_from_filter || '',
        source: job.source || '',
        isPreview: isPreviewSnippet
      })) {
        currentScan.stats.rejectedWorkplace++;
        if (currentScan.stats.rejectSamples.workplace.length < 5) {
          currentScan.stats.rejectSamples.workplace.push({
            title: job.title,
            company: job.company,
            reason: `Workplace mode does not match ${activeWorkType}`
          });
        }
        continue;
      }

      geoBatch.push(job);
    }

    if (normBatch.length > 50) {
      await yieldEventLoop();
    }

    // Step 2c: Strict Role Category Relevance Gate with per-gate drop telemetry
    const roleBatch = [];
    for (const job of geoBatch) {
      if (!verifyRoleCategoryRelevance(job.title, job.description, targetTitles)) {
        currentScan.stats.rejectedRole++;
        if (currentScan.stats.rejectSamples.role.length < 5) {
          currentScan.stats.rejectSamples.role.push({
            title: job.title,
            company: job.company,
            reason: 'Role title / category not congruent with target roles'
          });
        }
        continue;
      }
      roleBatch.push(job);
    }

    freshCount += roleBatch.length;
    currentScan.stats.freshCount = freshCount;

    if (signal.aborted || roleBatch.length === 0) return;

    // Step 3: Deduplication filtering against SQLite and active scan cache with telemetry
    const unseenBatch = [];

    for (const job of roleBatch) {
      const id = job.id ? String(job.id) : null;
      const rawUrl = String(job.redirect_url || job.job_url || '');
      const cleanUrl = canonicalizeListingUrl(rawUrl);
      const compClean = (job.company || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const titClean = (job.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const isPlaceholderComp = !compClean || compClean.length < 3 || GENERIC_COMPANY_PLACEHOLDERS.has(compClean);
      const sig = (!isPlaceholderComp && compClean && titClean) ? `comp_${compClean}_tit_${titClean}` : null;
      const reqToken = extractRequisitionToken(job.title, rawUrl);
      const reqKey = (!isPlaceholderComp && compClean && reqToken) ? `req_${compClean}_${reqToken}` : null;

      const isSeen = (id && (seenThisScan.has(id) || jobsDb.isJobSeen(id, scanPrefHash) || existingPendingIds.has(id) || existingAppliedIds.has(id) || existingRejectedIds.has(id))) ||
        (cleanUrl && cleanUrl.length > 15 && !cleanUrl.includes('google.com/search') && (seenThisScan.has(cleanUrl) || jobsDb.isJobSeen(cleanUrl, scanPrefHash))) ||
        (sig && (seenThisScan.has(sig) || jobsDb.isJobSeen(sig, scanPrefHash))) ||
        (reqKey && (seenThisScan.has(reqKey) || jobsDb.isJobSeen(reqKey, scanPrefHash)));

      if (isSeen) {
        currentScan.stats.rejectedDuplicate++;
        if (currentScan.stats.rejectSamples.duplicate.length < 5) {
          currentScan.stats.rejectSamples.duplicate.push({
            title: job.title,
            company: job.company,
            reason: 'Already in database or duplicate listing'
          });
        }
        continue;
      }

      const seenKeys = [];
      if (id) { seenThisScan.add(id); seenKeys.push(id); }
      if (cleanUrl) {
        seenThisScan.add(cleanUrl);
        if (cleanUrl.length > 15 && !cleanUrl.includes('google.com/search')) seenKeys.push(cleanUrl);
      }
      if (sig) { seenThisScan.add(sig); seenKeys.push(sig); }
      if (reqKey) { seenThisScan.add(reqKey); seenKeys.push(reqKey); }

      job._seenKeys = seenKeys;
      unseenBatch.push(job);
      unseenCount++;
      currentScan.stats.unseenCount = unseenCount;
      currentScan.progress.total = unseenCount;

      // Stream unseen survivors progressively in 16-item chunks so hydration + scoring start in <5ms
      if (unseenBatch.length >= 16) {
        const chunk = unseenBatch.splice(0, unseenBatch.length);
        await boundedPipeline.enqueueBatch(chunk);
        if (signal.aborted) return;
      }
    }

    if (signal.aborted || unseenBatch.length === 0) return;

    // Enqueue remaining unseen survivors into Bounded Fair-Share Hydration + Scoring Pool
    await boundedPipeline.enqueueBatch(unseenBatch);
  }

  const queueBatch = (batch, sourceInfo) => {
    streamChain = streamChain.then(() => processMicroBatch(batch, sourceInfo)).catch(err => {
      addLog(`Stream micro-batch warning: ${err.message}`, 'warn');
    });
    return streamChain;
  };

  // Step 1: Ingest from job boards with dynamic search payload and abort signal
  if (Array.isArray(overrides.injectedRawJobs)) {
    const taggedBatch = overrides.injectedRawJobs.map(j => (
      j && typeof j === 'object'
        ? { ...j, _synthetic_injection: overrides.persistInjectedAsReal === true ? false : true }
        : j
    ));
    queueBatch(taggedBatch, { board: 'Injected' });
  } else {
    try {
      currentScan.progress.message = 'Fetching multi-board feeds...';
      const fetchRunner = typeof overrides.fetchAllJobsFn === 'function' ? overrides.fetchAllJobsFn : fetchAllJobs;
      const fetched = await fetchRunner({
        targetTitles,
        targetLocations,
        countryScope: activeScope,
        candidateWorkType: activeWorkType,
        boardsEnabled: settings.boards_enabled,
        freshnessHours,
        commuteRadiusKm: effectiveRadiusKm,
        signal,
        concurrency: NETWORK_CONCURRENCY,
        boardTaskTimeoutMs: overrides.boardTaskTimeoutMs,
        extraBoardTasks: overrides.extraBoardTasks,
        onlyExtraBoardTasks: overrides.onlyExtraBoardTasks,
        onHeartbeat: () => {
          currentScan.lastProgressAt = Date.now();
          checkpointRunningScan(currentScan, false);
        },
        onBatch: (batch, meta) => {
          currentScan.lastProgressAt = Date.now();
          checkpointRunningScan(currentScan, false);
          queueBatch(batch, meta);
        }
      });

      // Safety check: if any jobs in returned list were not captured by onBatch
      if (Array.isArray(fetched) && fetched.length > 0) {
        const remaining = fetched.filter(j => {
          const id = j.id ? String(j.id) : null;
          return id ? !seenThisScan.has(id) : true;
        });
        if (remaining.length > 0) {
          queueBatch(remaining, { board: 'Final Sweep' });
        }
      }
    } catch (fetchErr) {
      const isCodeErr = fetchErr instanceof ReferenceError || fetchErr instanceof TypeError || fetchErr instanceof SyntaxError;
      if (isCodeErr) {
        addLog(`Fetch error: ${fetchErr.message}`, 'error');
        currentScan.error = fetchErr.message;
      } else {
        addLog(`Fetch note: ${fetchErr.message}`, 'warn');
      }
    }
  }

  // Wait for all stream micro-batches to enqueue, then drain Bounded Hydration + Scoring Pool
  await streamChain;
  const poolDiagnostics = await boundedPipeline.finish();
  if (poolDiagnostics.peakHeapMb > currentScan.stats.peakHeapMb) {
    currentScan.stats.peakHeapMb = poolDiagnostics.peakHeapMb;
  }

  if (signal.aborted) {
    const isTimeout = currentScan.abortReason === 'timed_out';
    currentScan.status = isTimeout ? 'timed_out' : 'aborted';
    currentScan.step = currentScan.status;
    currentScan.completedAt = new Date().toISOString();
    currentScan.durationMs = Date.now() - new Date(currentScan.startedAt).getTime();
    addLog(
      isTimeout
        ? 'Scan timed out after prolonged inactivity — all jobs found so far were saved.'
        : 'Scan aborted by user',
      'warn'
    );
    saveLastScanResult(currentScan);
    return {
      success: false,
      status: currentScan.status,
      message: isTimeout ? 'Scan timed out after prolonged inactivity' : 'Scan stopped by user',
      scanId,
      stats: currentScan.stats,
      poolDiagnostics
    };
  }

  currentScan.status = 'completed';
  currentScan.step = 'completed';
  currentScan.completedAt = new Date().toISOString();
  currentScan.durationMs = Date.now() - new Date(currentScan.startedAt).getTime();
  addLog(`Scan finished: ${allQualifiedJobs.length} qualified opportunities added to approval queue! (${rejectedTotalCount} below threshold) | Full JD: ${currentScan.stats.hydratedFullCount}, Partial: ${currentScan.stats.hydratedPartialCount}, Preview: ${currentScan.stats.hydratedPreviewCount} | Peak Heap: ${currentScan.stats.peakHeapMb} MB | Scored by Gemini: ${currentScan.stats.scoredByGemini}, Heuristic: ${currentScan.stats.scoredByHeuristic}.`);

  saveLastScanResult(currentScan);

  return {
    success: true,
    scanId,
    status: 'completed',
    boardBreakdown: currentScan.boardBreakdown,
    poolDiagnostics,
    stats: {
      totalFetched: totalFetchedCount,
      freshCount,
      unseenCount,
      scoredCount: allScoredJobs.length,
      scoredByGemini: currentScan.stats.scoredByGemini,
      scoredByHeuristic: currentScan.stats.scoredByHeuristic,
      heuristicReasons: currentScan.stats.heuristicReasons,
      qualifiedCount: allQualifiedJobs.length,
      rejectedCount: rejectedTotalCount,
      hydratedFullCount: currentScan.stats.hydratedFullCount,
      hydratedPartialCount: currentScan.stats.hydratedPartialCount,
      hydratedPreviewCount: currentScan.stats.hydratedPreviewCount,
      peakHeapMb: currentScan.stats.peakHeapMb,
      rejectedFreshness: currentScan.stats.rejectedFreshness,
      rejectedGeo: currentScan.stats.rejectedGeo,
      rejectedWorkplace: currentScan.stats.rejectedWorkplace,
      rejectedRole: currentScan.stats.rejectedRole,
      rejectedDuplicate: currentScan.stats.rejectedDuplicate,
      rejectedScore: currentScan.stats.rejectedScore
    },
    qualifiedJobs: allQualifiedJobs,
    allScored: allScoredJobs
  };
}

// POST /api/pipeline/run
router.post('/run', async (req, res) => {
  try {
    const overrides = req.body || {};
    const result = await executePipelineScan(overrides);
    if (result.status === 'already_running') {
      return res.status(409).json(result);
    }
    if (result.status === 'validation_failed') {
      return res.status(422).json(result);
    }
    res.json(result);
  } catch (err) {
    console.error('Pipeline error:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/pipeline/validate
router.get('/validate', (req, res) => {
  try {
    const profile = getMasterProfile();
    const settings = settingsHelper.getSettings();
    const targetTitles = (settings.target_titles && settings.target_titles.length > 0)
      ? settings.target_titles
      : ((settings.target_roles && settings.target_roles.length > 0)
        ? settings.target_roles
        : (profile.role ? [profile.role] : []));
    const targetLocations = (settings.locations && settings.locations.length > 0)
      ? settings.locations
      : ((settings.target_locations && settings.target_locations.length > 0)
        ? settings.target_locations
        : (profile.contact?.location ? [profile.contact.location] : []));
    const validation = validateScanCriteria({
      targetTitles,
      targetLocations,
      boardsEnabled: settings.boards_enabled,
      profile
    });
    res.json(validation);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pipeline/stop
router.post('/stop', (req, res) => {
  try {
    const result = abortActiveScan('aborted');
    if (result.aborted) {
      return res.json({
        success: true,
        status: 'aborted',
        message: 'Scan stopped — all qualified jobs found so far have been saved.',
        scanId: result.scanId,
        stats: result.stats
      });
    }
    return res.json({
      success: false,
      status: 'idle',
      message: 'No active scan is currently running'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/pipeline/status
router.get('/status', (req, res) => {
  try {
    if (activeScanState && activeScanState.status === 'running') {
      const stateObj = {
        scanId: activeScanState.scanId,
        status: activeScanState.status,
        step: activeScanState.step,
        progress: activeScanState.progress,
        startedAt: activeScanState.startedAt,
        durationMs: Date.now() - new Date(activeScanState.startedAt).getTime(),
        logs: activeScanState.logs.slice(-35),
        boardBreakdown: activeScanState.boardBreakdown,
        stats: activeScanState.stats
      };
      return res.json({
        success: true,
        scanId: activeScanState.scanId || null,
        isRunning: true,
        status: activeScanState.status,
        currentStep: activeScanState.step,
        logs: stateObj.logs,
        boardBreakdown: stateObj.boardBreakdown,
        stats: stateObj.stats,
        lastScanTimestamp: activeScanState.startedAt,
        startedAt: activeScanState.startedAt,
        completedAt: null,
        durationMs: Date.now() - new Date(activeScanState.startedAt).getTime(),
        state: stateObj
      });
    }

    const last = getLastScanResult();
    const fallback = last || {
      status: 'idle',
      step: 'idle',
      logs: [],
      boardBreakdown: {},
      stats: { totalFetched: 0, freshCount: 0, unseenCount: 0, scoredCount: 0, qualifiedCount: 0, rejectedCount: 0 }
    };
    return res.json({
      success: true,
      scanId: fallback.scanId || fallback.completedAt || null,
      isRunning: false,
      status: fallback.status || 'idle',
      currentStep: fallback.step || 'idle',
      logs: fallback.logs || [],
      boardBreakdown: fallback.boardBreakdown || {},
      stats: fallback.stats || {},
      lastScanTimestamp: fallback.completedAt || fallback.startedAt || null,
      startedAt: fallback.startedAt || null,
      completedAt: fallback.completedAt || null,
      durationMs: fallback.durationMs || 0,
      state: fallback
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const HttpUrlSchema = z.string().trim().url().refine(
  (u) => /^https?:\/\//i.test(u),
  { message: 'URL must start with http:// or https://' }
);

const ImportJobUrlSchema = z.object({
  url: HttpUrlSchema
});

const CustomPrepSchema = z.object({
  mode: z.enum(['answer', 'interview_brief']).default('answer'),
  question: z.string().trim().max(600).optional().default(''),
  job: z.object({
    title: z.string().trim().min(2).max(160),
    company: z.string().trim().max(140).optional().default('Employer'),
    location: z.string().trim().max(140).optional().default(''),
    description: z.string().trim().min(40).max(30000),
    matched_skills: z.array(z.string()).optional(),
    missing_skills: z.array(z.string()).optional()
  })
});

function stripPlaceholderBrackets(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/\[(?:Your Name|Company Name|Role|Hiring Manager|Date|City|Insert[^\]]*)\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// POST /api/pipeline/import-job-url — 1-Click SSRF-Safe Structured Job Importer
router.post('/import-job-url', async (req, res) => {
  try {
    const parsedBody = ImportJobUrlSchema.safeParse(req.body || {});
    if (!parsedBody.success) {
      return res.status(400).json({
        success: false,
        error: parsedBody.error.issues?.[0]?.message || 'Please provide a valid http:// or https:// job posting URL.'
      });
    }
    const extracted = await extractStructuredJobFromUrl(parsedBody.data.url, { timeoutMs: 10000 });
    const knownContacts = (extracted.company && typeof jobsDb.getOutreachContactsByCompany === 'function')
      ? jobsDb.getOutreachContactsByCompany(extracted.company).slice(0, 3).map(c => ({
          id: c.id,
          contact_name: c.contact_name || '',
          contact_role: c.contact_role || '',
          status: c.status || 'saved'
        }))
      : [];
    return res.json({
      success: true,
      job: {
        title: extracted.title || '',
        company: extracted.company || '',
        location: extracted.location || '',
        work_mode: extracted.work_mode || '',
        salary: extracted.salary || '',
        description: extracted.description || '',
        url: extracted.url || parsedBody.data.url,
        extraction_method: extracted.extraction_method || 'dom-parser',
        known_contacts: knownContacts
      }
    });
  } catch (err) {
    const msg = String(err?.message || 'Unable to import job posting from this URL.');
    const isSecurityBlock = /ssrf|private|reserved|protocol|invalid url/i.test(msg);
    return res.status(isSecurityBlock ? 400 : 422).json({
      success: false,
      error: isSecurityBlock ? `Blocked unsafe URL: ${msg}` : msg
    });
  }
});

// POST /api/pipeline/custom-prep — Grounded Screening Q&A & STAR Interview Brief
router.post('/custom-prep', async (req, res) => {
  try {
    const parsedBody = CustomPrepSchema.safeParse(req.body || {});
    if (!parsedBody.success) {
      return res.status(400).json({
        success: false,
        error: parsedBody.error.issues?.[0]?.message || 'Invalid job preparation request.'
      });
    }
    const { mode, question, job } = parsedBody.data;
    if (mode === 'answer' && (!question || question.length < 4)) {
      return res.status(400).json({ success: false, error: 'Please enter or pick a screening question (at least 4 characters).' });
    }

    const profile = getMasterProfile();
    const candidateName = (profile.name && profile.name !== 'Your Name') ? profile.name : 'Candidate';
    const rawSkills = Array.isArray(profile.skills)
      ? profile.skills.flatMap(s => typeof s === 'string' ? [s] : (Array.isArray(s?.skills) ? s.skills : [s?.name || ''])).filter(Boolean)
      : [];
    const expHighlights = (Array.isArray(profile.experience) ? profile.experience : [])
      .slice(0, 4)
      .map(e => `${e.role || e.title || 'Role'} at ${e.company || 'Organization'}: ${(Array.isArray(e.bullets) ? e.bullets : []).slice(0, 2).join(' ')}`)
      .filter(Boolean);

    const matched = Array.isArray(job.matched_skills) && job.matched_skills.length > 0 ? job.matched_skills.slice(0, 8) : rawSkills.slice(0, 8);
    const missing = Array.isArray(job.missing_skills) ? job.missing_skills.slice(0, 5) : [];

    if (mode === 'answer') {
      const prompt = [
        'You are a career coach writing a truthful, concise application screening answer in first person ("I").',
        'STRICT RULES:',
        '- Use ONLY verified facts from the candidate profile below. NEVER invent employers, degrees, certifications, or metrics.',
        '- Never output placeholder brackets like [Company Name] or [Your Name].',
        '- Keep the answer crisp (90-160 words), directly answering the employer question and tying to the role.',
        `TARGET ROLE: ${job.title} at ${job.company}`,
        `MATCHED SKILLS: ${matched.join(', ') || 'See experience'}`,
        `EXPERIENCE:\n${expHighlights.join('\n') || 'Experienced professional'}`,
        `JOB EXCERPT:\n${job.description.slice(0, 1800)}`,
        `SCREENING QUESTION: ${question}`,
        'Return ONLY the plain-text answer.'
      ].join('\n');

      let answerText = '';
      let usedLlm = false;
      try {
        const llmRes = await callLLMWithResilience({
          prompt,
          timeoutMs: 12000,
          retries: 1,
          cacheable: true,
          taskType: 'custom_qa',
          signal: req.abortSignal || null
        });
        if (llmRes.success && llmRes.rawText && llmRes.rawText.trim().length >= 30) {
          answerText = stripPlaceholderBrackets(llmRes.rawText.replace(/^["']|["']$/g, '').trim());
          usedLlm = true;
        }
      } catch (_) { }

      if (!answerText) {
        const topSkillStr = matched.slice(0, 4).join(', ') || 'my core domain expertise';
        const topExp = expHighlights[0] ? `Most recently, in my work as ${expHighlights[0].slice(0, 180)}, I delivered measurable results aligned with this team's priorities.` : 'My hands-on track record aligns directly with the deliverables outlined in this role.';
        answerText = stripPlaceholderBrackets(
          `I am excited about the ${job.title} opportunity at ${job.company} because it directly builds on my verified background in ${topSkillStr}. ${topExp} I focus on clear execution, cross-functional collaboration, and measurable outcomes, and I would welcome the chance to bring that discipline to ${job.company}.`
        );
      }

      return res.json({ success: true, mode: 'answer', question, answer: answerText, source: usedLlm ? 'ai' : 'profile_grounded' });
    }

    // mode === 'interview_brief'
    const InterviewBriefOutputSchema = z.object({
      questions: z.array(z.object({
        question: z.string().min(5),
        star_angle: z.string().min(10)
      })).min(2).max(6),
      gap_script: z.string().min(10)
    });

    const briefPrompt = [
      'Return ONLY valid JSON matching: {"questions":[{"question":"...","star_angle":"..."}],"gap_script":"..."}',
      'Generate 4 likely role-specific interview questions for this posting, each paired with a grounded STAR talking-point angle using ONLY the candidate profile below (zero invented facts, zero bracket placeholders).',
      'Also provide 1 concise gap_script addressing missing requirements honestly.',
      `CANDIDATE: ${candidateName}`,
      `ROLE: ${job.title} at ${job.company}`,
      `MATCHED SKILLS: ${matched.join(', ')}`,
      `MISSING SKILLS: ${missing.join(', ') || 'None identified'}`,
      `EXPERIENCE:\n${expHighlights.join('\n') || 'Verified professional background'}`,
      `JD EXCERPT:\n${job.description.slice(0, 1800)}`
    ].join('\n');

    let brief = null;
    let usedLlm = false;
    try {
      const llmRes = await callLLMWithResilience({
        prompt: briefPrompt,
        timeoutMs: 12000,
        retries: 1,
        cacheable: true,
        taskType: 'custom_star_brief',
        signal: req.abortSignal || null
      });
      if (llmRes.success && llmRes.rawText) {
        const jsonMatch = llmRes.rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const validated = InterviewBriefOutputSchema.safeParse(JSON.parse(jsonMatch[0]));
          if (validated.success) {
            brief = {
              questions: validated.data.questions.map(q => ({
                question: stripPlaceholderBrackets(q.question),
                star_angle: stripPlaceholderBrackets(q.star_angle)
              })),
              gap_script: stripPlaceholderBrackets(validated.data.gap_script)
            };
            usedLlm = true;
          }
        }
      }
    } catch (_) { }

    if (!brief) {
      const s1 = matched[0] || 'core role skills';
      const s2 = matched[1] || 'stakeholder collaboration';
      const exp1 = expHighlights[0] || `your recent work applying ${s1}`;
      brief = {
        questions: [
          {
            question: `Walk us through a high-impact deliverable where you applied ${s1} in a setting similar to ${job.company}.`,
            star_angle: `Anchor on ${exp1.slice(0, 160)} — state the initial bottleneck (Situation), your exact ownership (Task/Action), and the concrete outcome (Result).`
          },
          {
            question: `How do you balance quality, deadlines, and cross-functional alignment when executing ${job.title} priorities?`,
            star_angle: `Highlight how you combined ${s1} and ${s2} to keep stakeholders informed and resolve trade-offs early without sacrificing accuracy.`
          },
          {
            question: `What interests you most about joining ${job.company} as a ${job.title}?`,
            star_angle: `Connect ${job.company}'s scope in the job description directly to your verified strengths in ${matched.slice(0, 3).join(', ') || 'this domain'}.`
          },
          {
            question: `Tell us about a complex problem you diagnosed from scratch and how you verified the fix.`,
            star_angle: `Walk step-by-step through root-cause analysis, the tools/methods you verified, and how you prevented recurrence.`
          }
        ],
        gap_script: missing.length > 0
          ? `If asked about ${missing.slice(0, 3).join(', ')}, acknowledge honestly what you have not used in production, pivot immediately to your closest verified strength (${matched.slice(0, 2).join(', ') || 'adjacent domain foundations'}), and outline how you ramp rapidly on new workflows.`
          : `No major technical blockers were detected — keep examples tightly anchored to measurable outcomes from your verified experience.`
      };
    }

    return res.json({ success: true, mode: 'interview_brief', brief, source: usedLlm ? 'ai' : 'profile_grounded' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/pipeline/evaluate-custom (Paste Any Job Posting to Score)
router.post('/evaluate-custom', async (req, res) => {
  try {
    const { title, company, location, description, url, source } = req.body;

    // ── Stage 1: Basic Presence & Spam Filtering ──────────────────────────
    if (!title || typeof title !== 'string' || title.trim().length < 3) {
      return res.status(400).json({ success: false, error: 'Job title is required and must be at least 3 characters.' });
    }
    if (title.trim().length > 150) {
      return res.status(400).json({ success: false, error: 'Job title is too long (maximum 150 characters).' });
    }

    if (!description || typeof description !== 'string') {
      return res.status(400).json({ success: false, error: 'Job description is required.' });
    }

    // Check for spam, 404, or security challenge text first
    const SPAM_DETECTORS = [
      { regex: /\b(?:404\s*not\s*found|page\s*(?:not\s*found|doesn't\s*exist)|access\s*denied|403\s*forbidden)\b/i, error: 'The provided text appears to be a 404 error or access-denied page rather than an authentic job description.' },
      { regex: /\b(?:please\s*enable\s*javascript|checking\s*your\s*browser|cloudflare|ddos\s*protection)\b/i, error: 'The provided text is a bot-protection or Cloudflare security notice. Please copy and paste the job description text directly.' },
      { regex: /\b(?:sign\s*in\s*to\s*(?:your\s*)?account|log\s*in\s*with\s*(?:google|linkedin|apple)|forgot\s*password)\b/i, error: 'The provided text appears to be a login or authentication page rather than a job description.' },
      { regex: /\b(?:we\s*use\s*cookies|cookie\s*policy|all\s*rights\s*reserved\s*privacy\s*policy)\b/i, error: 'The provided text appears to be a cookie or privacy disclaimer rather than a job description.' }
    ];

    for (const detector of SPAM_DETECTORS) {
      if (detector.regex.test(description)) {
        return res.status(400).json({ success: false, error: detector.error });
      }
    }

    // Now enforce minimum length for legitimate job descriptions
    if (description.trim().length < 150) {
      return res.status(400).json({
        success: false,
        error: 'Job description is too brief (minimum 150 characters). Please paste the full job posting including requirements and responsibilities.'
      });
    }

    const providedUrl = (url || '').trim();
    if (providedUrl.length > 0) {
      const urlPattern = /^https?:\/\/[^\s$.?#].[^\s]*$/i;
      if (!urlPattern.test(providedUrl)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid Job URL format. Please provide a valid web link (starting with http:// or https://) or leave it blank.'
        });
      }
    }

    // ── Stage 2: Multilingual Content Authenticity & JD Marker Verification ─
    // Supports EN, FR, DE, ES, NL, PT, IT postings across all 20+ global markets
    const JD_MARKERS = /\b(responsibilities|requirements|qualifications|skills|experience|duties|proficient|knowledge of|tools|role|degree|collaborat\w*|responsabilit\w*|comp[eé]tences|exp[eé]rience|profil|missions|aufgaben|anforderungen|qualifikationen|erfahrung|kenntnisse|fähigkeiten|requisitos|experiencia|habilidades|funciones|vereisten|ervaring|vaardigheden|verantwoordelijkheden|compet[eê]ncias|requisiti|esperienze)\b/gi;
    const markerMatches = description.match(JD_MARKERS) || [];
    if (markerMatches.length < 2) {
      return res.status(400).json({
        success: false,
        error: 'The text does not appear to be an authentic job description. It lacks standard job requirements, skills, or responsibilities. Please paste the actual job posting.'
      });
    }

    // ── Stage 3: Fit & Gap Evaluation ──────────────────────────────────────
    const profile = getMasterProfile();
    const trimmedTitle = title.trim();
    const trimmedCompany = (company || 'Employer').trim();
    const canonicalUrl = providedUrl || `https://www.google.com/search?q=${encodeURIComponent(trimmedTitle + ' ' + trimmedCompany + ' job')}`;

    const rawJob = {
      id: `manual_${Date.now()}`,
      title: trimmedTitle,
      company: trimmedCompany,
      location: (location || 'Remote').trim(),
      description: description.trim(),
      job_url: canonicalUrl,
      redirect_url: canonicalUrl,
      apply_url: canonicalUrl,
      source: source || 'Manual Entry',
      created: new Date().toISOString()
    };

    let scoredItem = null;
    try {
      const prompt = buildDynamicScoringPrompt(profile, rawJob.title, rawJob.description);
      const llmRes = await callLLMWithResilience({
        prompt,
        timeoutMs: 15000,
        retries: 1,
        cacheable: false,
        taskType: 'custom_eval',
        signal: req.abortSignal || null
      });
      if (llmRes.success) {
        rawJob.rawText = llmRes.rawText;
        scoredItem = runParseScore({ json: { ...rawJob } }, profile).json;
      }
    } catch (_) { }

    if (!scoredItem || typeof scoredItem.score !== 'number') {
      const heur = computeHeuristicScore(rawJob, profile);
      try {
        // Stamp Canonical Skill Ledger v5 so #custom has 100% skill parity with #find-jobs & Tailor Modal
        scoredItem = runParseScore({
          json: {
            ...rawJob,
            rawText: JSON.stringify({
              score: heur.score || 70,
              sub_scores: heur.sub_scores || { skills: heur.score || 70, seniority: 80, role: 80, location: 90 },
              reasoning: heur.reasoning || 'Evaluated against verified candidate profile.'
            })
          }
        }, profile).json;
      } catch (_) {
        scoredItem = heur;
      }
    }

    const matchedSkillsList = Array.isArray(scoredItem.matched_skills) && scoredItem.matched_skills.length > 0
      ? scoredItem.matched_skills
      : (Array.isArray(scoredItem.key_matched_skills) ? scoredItem.key_matched_skills : []);
    const missingSkillsList = Array.isArray(scoredItem.missing_skills) ? scoredItem.missing_skills : [];

    const fitPoints = [];
    if (matchedSkillsList.length > 0) {
      fitPoints.push(`Strong verified technical and functional overlap in: ${matchedSkillsList.slice(0, 6).join(', ')}.`);
    }
    if (profile.experience && profile.experience.length > 0) {
      fitPoints.push(`Proven career record executing relevant deliverables in operational environments.`);
    }
    if (scoredItem.why_this_fits || scoredItem.reasoning) {
      fitPoints.push(scoredItem.why_this_fits || scoredItem.reasoning);
    }

    const gapPoints = [];
    if (/director|vp|chief/i.test(trimmedTitle) && !/director|vp|chief/i.test(profile.headline || '')) {
      gapPoints.push(`Seniority Scope Gap: Role asks for Executive/Director leadership; your verified profile reflects Senior Individual Contributor scope.`);
    }

    if (missingSkillsList.length > 0) {
      gapPoints.push(`Unverified tool/competency requirements: ${missingSkillsList.slice(0, 5).join(', ')}.`);
    } else if (Array.isArray(scoredItem.disqualifiers) && scoredItem.disqualifiers.length > 0) {
      gapPoints.push(...scoredItem.disqualifiers);
    } else if (gapPoints.length === 0) {
      gapPoints.push(`No critical hard blockers detected; ready to tailor resume emphasizing your core hands-on strengths.`);
    }

    const finalJob = {
      ...rawJob,
      ...scoredItem,
      id: rawJob.id,
      title: rawJob.title,
      company: rawJob.company,
      location: rawJob.location,
      matched_skills: matchedSkillsList,
      missing_skills: missingSkillsList,
      key_matched_skills: matchedSkillsList.slice(0, 10),
      why_this_fits: fitPoints.join(' '),
      why_not_fit_gaps: gapPoints.join(' '),
      can_tailor: true
    };

    // Save to pending if qualified
    const settings = settingsHelper.getSettings();
    if ((finalJob.score || 0) >= (settings.score_threshold || 60)) {
      jobsDb.savePendingJob(finalJob);
    }

    res.json({ success: true, evaluatedJob: finalJob });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = { router, executePipelineScan, validateScanCriteria, formatConciseLLMReason, abortActiveScan, getLastScanResult };

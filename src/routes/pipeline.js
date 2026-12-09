/**
 * src/routes/pipeline.js — Autonomous Multi-Board Pipeline & Evaluation Engine
 * Pure standalone multi-board search, freshness & geo filtering, AI scoring, and persistence.
 * Zero external Telegram or n8n dependencies.
 */

const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const jobsDb = require('../../scripts/core/jobs-db');
const settingsHelper = require('../../scripts/core/settings-helper');
const { fetchAllJobs } = require('../../scripts/engine/fetch-all-boards');
const {
  normalizeJob,
  toLightweightJobDTO,
  calculateEffectiveFreshnessWindowMs,
  runFreshnessFilter,
  runDedupFilter,
  runGeoFilter,
  computeHeuristicScore,
  runParseScore,
} = require('../../scripts/engine/node-logic');
const { getOptimalConcurrency, yieldEventLoop } = require('../../scripts/engine/adaptive-concurrency');
const { callLLMProvider, buildDynamicScoringPrompt } = require('../../scripts/engine/llm-provider');
const { GEMINI_WATERFALL } = require('../../scripts/engine/gemini-models');
const { ensureFreshLiveModels } = require('../../scripts/engine/model-discovery');
const { verifyRoleCategoryRelevance, isJobLocationEligible, isJobWorkplaceEligible } = require('../../scripts/core/geo-helper');
const { classifyWorkMode } = require('../../scripts/engine/board-requests');
const { getMasterProfile } = require('./profile');

const GENERIC_COMPANY_PLACEHOLDERS = new Set([
  'employer', 'remoteemployer', 'techemployer', 'company', 'unknown',
  'techcompany', 'confidential', 'hiringcompany', 'govofcanadaemployer',
  'usfederalgovernment', 'confidentialemployer', 'recruitingfirm', 'client'
]);

function formatConciseLLMReason(rawMsg = '') {
  const s = String(rawMsg || '').replace(/\s+/g, ' ').trim();
  if (!s) return 'LLM response unavailable';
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

function getLastScanResult() {
  const filePath = process.env.TEST_LAST_SCAN_FILE || path.join(process.cwd(), 'data', 'tracking', 'last_scan_result.json');
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (_) { }
  return null;
}

function saveLastScanResult(data) {
  const filePath = process.env.TEST_LAST_SCAN_FILE || path.join(process.cwd(), 'data', 'tracking', 'last_scan_result.json');
  const dir = path.dirname(filePath);
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const payload = {
      scanId: data.scanId,
      status: data.status,
      step: data.step,
      startedAt: data.startedAt,
      completedAt: data.completedAt || new Date().toISOString(),
      durationMs: data.durationMs || (data.startedAt ? Date.now() - new Date(data.startedAt).getTime() : 0),
      boardBreakdown: data.boardBreakdown || {},
      stats: data.stats || {},
      logs: (data.logs || []).slice(-40)
    };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.warn('[Pipeline] Could not save last scan result:', err.message);
  }
}

/**
 * Validates whether search preferences and candidate profile baseline satisfy preconditions for scanning.
 */
function validateScanCriteria({ targetTitles, targetLocations, boardsEnabled, profile }) {
  const errors = [];

  // 1. Roles validation: must have at least 1 real role, not placeholder
  const cleanRoles = (targetTitles || []).map(r => (r || '').trim()).filter(r => r && r.toLowerCase() !== 'target role' && r.toLowerCase() !== 'your role');
  if (cleanRoles.length === 0) {
    errors.push({
      field: 'roles',
      title: 'Target Job Roles Missing',
      message: 'Please add at least 1 target job title in Search Settings (e.g. Software Engineer, Data Analyst).'
    });
  }

  // 2. Locations validation: must have at least 1 location/city
  const cleanLocs = (targetLocations || []).map(l => (l || '').trim()).filter(Boolean);
  if (cleanLocs.length === 0) {
    errors.push({
      field: 'locations',
      title: 'Target Cities / Locations Missing',
      message: 'Please specify at least 1 target city, state/province, or "Remote" in Search Settings.'
    });
  }

  // 3. Active boards validation: at least 1 board enabled
  const boards = boardsEnabled || {};
  const hasActiveBoard = Object.values(boards).some(v => v === true);
  if (!hasActiveBoard) {
    errors.push({
      field: 'boards',
      title: 'All Job Boards Disabled',
      message: 'Please enable at least 1 job board (e.g. LinkedIn, Adzuna, Canada Job Bank) in Search Settings.'
    });
  }

  // 4. Candidate profile baseline: must have at least basic skills or role/experience
  const prof = profile || {};
  const hasSkills = Array.isArray(prof.skills) && prof.skills.length > 0;
  const hasRole = Boolean((prof.role || prof.headline || '').trim());
  const hasExp = Array.isArray(prof.experience) && prof.experience.length > 0;
  const hasSummary = Boolean((prof.writing_sample || prof.summary || '').trim());
  if (!hasSkills && !hasRole && !hasExp && !hasSummary) {
    errors.push({
      field: 'profile',
      title: 'Candidate Profile / Resume Empty',
      message: 'Please upload a resume or specify your current role & skills in My Resume & Profile so jobs can be accurately scored.'
    });
  }

  return {
    isValid: errors.length === 0,
    cleanRoles,
    cleanLocs,
    errors
  };
}

/**
 * Executes a full multi-board pipeline scan with optional overrides.
 * Shared by manual API triggers and the autonomous cron scheduler.
 */
async function executePipelineScan(overrides = {}) {
  // Concurrency Mutex: Prevent duplicate overlapping scans to protect CPU, network & LLM tokens
  if (activeScanState && activeScanState.status === 'running') {
    return {
      success: false,
      status: 'already_running',
      message: 'A pipeline scan is already in progress',
      scanId: activeScanState.scanId,
      startedAt: activeScanState.startedAt,
      durationMs: Date.now() - new Date(activeScanState.startedAt).getTime(),
      stats: activeScanState.stats
    };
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
    profile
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

  const scanId = overrides.scanId || `scan_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  activeScanState = {
    scanId,
    status: 'running',
    step: 'fetching',
    progress: { current: 0, total: 0, message: 'Initializing multi-board sweep...' },
    startedAt: new Date().toISOString(),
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
    abortController: new AbortController()
  };

  const currentScan = activeScanState;
  const signal = currentScan.abortController.signal;

  function addLog(message, level = 'info') {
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

  // Dynamic Host Resource & Multi-Key Pool Profiling for Auto-Scaling Concurrency
  const optimalProfile = getOptimalConcurrency();
  const activePoolKeys = settingsHelper.getGeminiKeysPool ? settingsHelper.getGeminiKeysPool().filter(k => k && k.is_active !== false && k.key) : [];
  const activeKeyCount = Math.max(1, activePoolKeys.length || (process.env.GEMINI_API_KEY ? 1 : 0));
  const SCORING_CONCURRENCY = activeKeyCount <= 1 ? 1 : Math.min(activeKeyCount, optimalProfile.scoringConcurrency || 4, 4);
  const SLICE_PACING_MS = activeKeyCount <= 1 ? 450 : 250;
  const NETWORK_CONCURRENCY = optimalProfile.networkConcurrency || 16;
  addLog(`Gemini Key Pool: ${activeKeyCount} active key(s) | Scoring Concurrency: ${SCORING_CONCURRENCY} | Pacing: ${SLICE_PACING_MS}ms`);

  // Real-time tracking structures for progressive streaming ingestion
  const seenThisScan = new Set();
  const allRawItems = [];
  const allFreshItems = [];
  const allUnseenJobs = [];
  const allScoredJobs = [];
  const allQualifiedJobs = [];
  const allRejectedJobs = [];

  const existingPendingIds = new Set((jobsDb.getPendingJobs() || []).map(j => String(j.id || j.job_id || '')));
  const existingAppliedIds = new Set((jobsDb.getAppliedJobs() || []).map(j => String(j.id || j.job_id || '')));
  const existingRejectedIds = new Set((jobsDb.getRejectedJobs() || []).map(j => String(j.id || j.job_id || '')));

  let streamChain = Promise.resolve();
  let activeScanLLMFailures = 0;
  let circuitOpenUntil = 0;

  // Progressive Micro-Batch Streaming Handler
  async function processMicroBatch(batch, sourceInfo = {}) {
    if (signal.aborted || !Array.isArray(batch) || batch.length === 0) return;

    // Convert raw feeds into lightweight DTOs (stripping heavy HTML, inline styles, capping descriptions to 1500 chars)
    const normBatch = batch.map(j => toLightweightJobDTO(j, j.source || sourceInfo.board || 'unknown')).filter(Boolean);
    if (normBatch.length === 0) return;

    for (const job of normBatch) {
      const src = job.source || 'Other';
      currentScan.boardBreakdown[src] = (currentScan.boardBreakdown[src] || 0) + 1;
      allRawItems.push(job);
    }
    currentScan.stats.totalFetched = allRawItems.length;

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
    const geoBatch = [];
    for (const job of freshBatch) {
      const mode = classifyWorkMode(job.title, job.location, job.description, { sourceRemote: job.remote === true });
      const isRemote = mode === 'remote';

      if (!isJobLocationEligible(job.location, targetLocations, activeScope, isRemote, job.description, job.source, settings.commute_radius_km || 50)) {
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

      if (typeof isJobWorkplaceEligible === 'function' && !isJobWorkplaceEligible(job.location, job.description, job.title, activeWorkType, isRemote)) {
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

    allFreshItems.push(...roleBatch);
    currentScan.stats.freshCount = allFreshItems.length;

    if (signal.aborted || roleBatch.length === 0) return;

    // Step 3: Deduplication filtering against SQLite and active scan cache with telemetry
    const unseenBatch = [];
    const newlySeenIds = [];

    for (const job of roleBatch) {
      const id = job.id ? String(job.id) : null;
      const rawUrl = String(job.redirect_url || job.job_url || '');
      const cleanUrl = rawUrl.split('?')[0].replace(/\/+$/, '').trim().toLowerCase();
      const compClean = (job.company || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const titClean = (job.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const isPlaceholderComp = !compClean || compClean.length < 3 || GENERIC_COMPANY_PLACEHOLDERS.has(compClean);
      const sig = (!isPlaceholderComp && compClean && titClean) ? `comp_${compClean}_tit_${titClean}` : null;

      const isSeen = (id && (seenThisScan.has(id) || jobsDb.isJobSeen(id) || existingPendingIds.has(id) || existingAppliedIds.has(id) || existingRejectedIds.has(id))) ||
        (cleanUrl && cleanUrl.length > 15 && !cleanUrl.includes('google.com/search') && (seenThisScan.has(cleanUrl) || jobsDb.isJobSeen(cleanUrl))) ||
        (sig && (seenThisScan.has(sig) || jobsDb.isJobSeen(sig)));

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

      if (id) seenThisScan.add(id);
      if (cleanUrl) seenThisScan.add(cleanUrl);
      if (sig) seenThisScan.add(sig);

      if (id) newlySeenIds.push(id);
      if (cleanUrl && cleanUrl.length > 15 && !cleanUrl.includes('google.com/search')) newlySeenIds.push(cleanUrl);
      if (sig) newlySeenIds.push(sig);

      unseenBatch.push(job);
    }

    allUnseenJobs.push(...unseenBatch);
    currentScan.stats.unseenCount = allUnseenJobs.length;

    if (signal.aborted || unseenBatch.length === 0) return;

    // Step 4: Progressive Concurrent Scoring with Per-Slice SQLite Persistence
    currentScan.step = 'scoring';
    currentScan.progress.message = `Streaming evaluation: ${allUnseenJobs.length} opportunities received...`;

    const batchScored = [];
    for (let i = 0; i < unseenBatch.length; i += SCORING_CONCURRENCY) {
      if (signal.aborted) break;
      const slice = unseenBatch.slice(i, i + SCORING_CONCURRENCY);
      if (circuitOpenUntil > 0 && Date.now() >= circuitOpenUntil) {
        activeScanLLMFailures = 0;
        circuitOpenUntil = 0;
        addLog('[Gemini Scoring] Circuit breaker cooldown elapsed — resuming Gemini scoring.', 'info');
      }

      const scoredSlice = await Promise.all(slice.map(async (job) => {
        let scoredItem = null;
        let fallbackReason = '';
        let modelUsed = '';

        if (overrides.skipLLM) {
          fallbackReason = 'Skip LLM mode enabled';
        } else if (signal.aborted) {
          fallbackReason = 'Scan aborted';
        } else if (circuitOpenUntil > Date.now()) {
          fallbackReason = 'Circuit breaker cooling down (auto-resuming Gemini shortly)';
        } else {
          try {
            const prompt = buildDynamicScoringPrompt(
              { ...profile, locations: targetLocations, target_titles: targetTitles, country_scope: activeScope, commute_radius_km: settings.commute_radius_km },
              job.title,
              job.description
            );
            const llmPromise = callLLMProvider({ prompt, options: { taskType: 'score' } });
            const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('LLM scoring timeout (30s)')), 30000));
            const llmRes = await Promise.race([llmPromise, timeoutPromise]);
            if (llmRes && llmRes.success) {
              activeScanLLMFailures = 0;
              circuitOpenUntil = 0;
              modelUsed = llmRes.model_used || llmRes.model || '';
              job.rawText = llmRes.rawText;
              scoredItem = runParseScore(
                { json: { ...job, scoring_model: modelUsed } },
                { ...profile, locations: targetLocations, target_titles: targetTitles, country_scope: activeScope },
                settings
              ).json;
              if (scoredItem && typeof scoredItem.score === 'number') {
                if (scoredItem.scored_by === 'Heuristic') {
                  fallbackReason = scoredItem.heuristic_reason || 'Malformed or unparseable LLM JSON response';
                } else {
                  scoredItem.scored_by = 'Gemini';
                  scoredItem.scoring_model = modelUsed || scoredItem.scoring_model || '';
                  addLog(`[Gemini Scoring] Scored "${job.title}" at ${job.company}: ${scoredItem.score}/100 match${scoredItem.scoring_model ? ` (${scoredItem.scoring_model})` : ''}`, 'info');
                }
              }
            } else {
              activeScanLLMFailures++;
              fallbackReason = formatConciseLLMReason((llmRes && llmRes.error) ? llmRes.error : 'LLM provider returned failure');
              if (activeScanLLMFailures >= 8 && circuitOpenUntil <= Date.now()) {
                circuitOpenUntil = Date.now() + 25000;
                addLog(`LLM provider rate-limited (${fallbackReason}). Pausing Gemini for 25s before auto-resuming.`, 'warn');
              }
            }
          } catch (llmErr) {
            activeScanLLMFailures++;
            fallbackReason = formatConciseLLMReason(llmErr.message || 'LLM scoring error');
            if (activeScanLLMFailures >= 8 && circuitOpenUntil <= Date.now()) {
              circuitOpenUntil = Date.now() + 25000;
              addLog(`LLM provider rate-limited (${fallbackReason}). Pausing Gemini for 25s before auto-resuming.`, 'warn');
            }
          }
        }

        if (!scoredItem || typeof scoredItem.score !== 'number') {
          const reasonText = formatConciseLLMReason(fallbackReason || 'LLM response unavailable');
          const heuristic = computeHeuristicScore(
            job,
            { ...profile, locations: targetLocations, target_titles: targetTitles, country_scope: activeScope, work_type: activeWorkType },
            settings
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
          id: job.id || scoredItem.id,
          title: (job.title || scoredItem.title || 'Target Role').trim(),
          company: (job.company || scoredItem.company || 'Direct Employer').trim(),
          location: (job.location || scoredItem.location || 'Remote / Hybrid').trim(),
          source: job.source || scoredItem.source || 'Direct',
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
      }));

      // Immediate ACID Progressive Persistence to SQLite per slice
      const sliceQualified = scoredSlice.filter(j => (j.score || 0) >= minThreshold && j.should_apply !== false);
      const sliceRejected = scoredSlice.filter(j => (j.score || 0) < minThreshold || j.should_apply === false);

      jobsDb.persistScoredSlice({ qualified: sliceQualified, rejected: sliceRejected });

      for (const q of sliceQualified) {
        allQualifiedJobs.push(q);
        existingPendingIds.add(String(q.id));
      }
      for (const r of sliceRejected) {
        allRejectedJobs.push(r);
        existingRejectedIds.add(String(r.id));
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
        batchScored.push(item);
        allScoredJobs.push(item);
        currentScan.stats.scoredCount++;
        currentScan.progress.current = allScoredJobs.length;
      }

      currentScan.stats.qualifiedCount = allQualifiedJobs.length;
      currentScan.stats.rejectedCount = allRejectedJobs.length;

      await yieldEventLoop();
      if (!overrides.skipLLM && i + SCORING_CONCURRENCY < unseenBatch.length) {
        await new Promise(r => setTimeout(r, SLICE_PACING_MS));
      }
    }

    if (newlySeenIds.length > 0) jobsDb.markJobsSeen(newlySeenIds);
  }

  const queueBatch = (batch, sourceInfo) => {
    streamChain = streamChain.then(() => processMicroBatch(batch, sourceInfo)).catch(err => {
      addLog(`Stream micro-batch warning: ${err.message}`, 'warn');
    });
    return streamChain;
  };

  // Step 1: Ingest from job boards with dynamic search payload and abort signal
  if (Array.isArray(overrides.injectedRawJobs)) {
    queueBatch(overrides.injectedRawJobs, { board: 'Injected' });
  } else {
    try {
      currentScan.progress.message = 'Fetching multi-board feeds...';
      const fetched = await fetchAllJobs({
        targetTitles,
        targetLocations,
        countryScope: activeScope,
        candidateWorkType: activeWorkType,
        boardsEnabled: settings.boards_enabled,
        freshnessHours,
        commuteRadiusKm: settings.commute_radius_km,
        signal,
        concurrency: NETWORK_CONCURRENCY,
        onBatch: (batch, meta) => queueBatch(batch, meta)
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
      addLog(`Fetch note: ${fetchErr.message}`, 'warn');
    }
  }

  // Wait for all stream micro-batches to complete processing
  await streamChain;

  if (signal.aborted) {
    currentScan.status = 'aborted';
    currentScan.step = 'aborted';
    currentScan.completedAt = new Date().toISOString();
    currentScan.durationMs = Date.now() - new Date(currentScan.startedAt).getTime();
    addLog('Scan aborted by user', 'warn');
    saveLastScanResult(currentScan);
    return { success: false, status: 'aborted', message: 'Scan stopped by user', scanId, stats: currentScan.stats };
  }

  currentScan.status = 'completed';
  currentScan.step = 'completed';
  currentScan.completedAt = new Date().toISOString();
  currentScan.durationMs = Date.now() - new Date(currentScan.startedAt).getTime();
  addLog(`Scan finished: ${allQualifiedJobs.length} qualified opportunities added to approval queue! (${allRejectedJobs.length} below threshold) | Scored by Gemini: ${currentScan.stats.scoredByGemini}, Heuristic: ${currentScan.stats.scoredByHeuristic}.`);

  saveLastScanResult(currentScan);

  return {
    success: true,
    scanId,
    status: 'completed',
    boardBreakdown: currentScan.boardBreakdown,
    stats: {
      totalFetched: allRawItems.length,
      freshCount: allFreshItems.length,
      unseenCount: allUnseenJobs.length,
      scoredCount: allScoredJobs.length,
      scoredByGemini: currentScan.stats.scoredByGemini,
      scoredByHeuristic: currentScan.stats.scoredByHeuristic,
      heuristicReasons: currentScan.stats.heuristicReasons,
      qualifiedCount: allQualifiedJobs.length,
      rejectedCount: allRejectedJobs.length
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
    if (activeScanState && activeScanState.status === 'running') {
      activeScanState.abortController.abort();
      activeScanState.status = 'aborted';
      activeScanState.step = 'aborted';
      activeScanState.completedAt = new Date().toISOString();
      activeScanState.durationMs = Date.now() - new Date(activeScanState.startedAt).getTime();
      saveLastScanResult(activeScanState);
      return res.json({
        success: true,
        message: 'Scan abort signal sent successfully',
        scanId: activeScanState.scanId,
        stats: activeScanState.stats
      });
    }
    return res.json({
      success: false,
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

// POST /api/pipeline/evaluate-custom (Paste Any Job Posting to Score)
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

    // ── Stage 2: Content Authenticity & JD Requirements Marker Verification ─
    const JD_MARKERS = /\b(responsibilities|requirements|qualifications|skills|experience|duties|proficient|knowledge of|tools|role|degree|collaborat)\b/gi;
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
      const llmRes = await callLLMProvider({ prompt });
      if (llmRes.success) {
        rawJob.rawText = llmRes.rawText;
        scoredItem = runParseScore({ json: { ...rawJob } }, profile).json;
      }
    } catch (_) { }

    if (!scoredItem || typeof scoredItem.score !== 'number') {
      scoredItem = computeHeuristicScore(rawJob, profile);
    }

    // Extract detail-oriented Fit Pros vs Gap Cons
    const rawSkills = profile.skills || [];
    const flatSkills = Array.isArray(rawSkills)
      ? rawSkills.flatMap(s => typeof s === 'string' ? s : (s.name || s.skills || []))
      : Object.values(rawSkills).flatMap(v => Array.isArray(v) ? v : [v]);

    const descLower = description.toLowerCase();
    const matchedSkillsList = flatSkills.filter(s => {
      if (!s || s.length < 2) return false;
      return descLower.includes(String(s).toLowerCase().trim());
    });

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

    if (Array.isArray(scoredItem.missing_skills) && scoredItem.missing_skills.length > 0) {
      gapPoints.push(`Unverified tool/competency requirements: ${scoredItem.missing_skills.slice(0, 4).join(', ')}.`);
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

module.exports = { router, executePipelineScan, validateScanCriteria, formatConciseLLMReason };

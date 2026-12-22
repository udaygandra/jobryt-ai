/**
 * scoring-v2.js — Unified 4-Pillar Scoring Engine with Location as Deterministic Gate
 *
 * FORMULA:
 *   45% Skills + 30% Seniority + 10% Function/Role + 15% Location (Gate)
 *
 * PHILOSOPHY:
 *   Location is a HARD GATE: if a physical/hybrid job is outside the candidate's commute
 *   radius, it is disqualified immediately and capped at <= 45%. Inside the radius or
 *   for genuine remote roles, proximity contributes up to 15 points, allowing skills
 *   and seniority to dictate true candidate quality without geographic distortion.
 */

const { resolveCanonicalWorkMode } = require('./board-requests');
const { calculateLocationFitScore, isJobLocationEligible, isJobWorkplaceEligible, calculateCommuteDistanceKm } = require('../core/geo-helper');

const WEIGHTS = Object.freeze({
  skills: 0.45,
  seniority: 0.30,
  fn: 0.10,
  location: 0.15
});

/**
 * Evaluates geographic eligibility and computes the deterministic location score.
 * @param {Object} job - Normalized job object { title, location, description, remote }
 * @param {Object} profile - User profile { locations, country_scope, work_type, commute_radius_km }
 * @param {Object} settings - User settings { target_locations, target_country, work_type, commute_radius_km }
 * @returns {{ pass: boolean, score: number, reason: string|null, mode: string }}
 */
function locationGate(job = {}, profile = {}, settings = {}) {
  const jobLoc = job.location || '';
  const jobTitle = job.title || '';
  const jobDesc = job.description || job.snippet || '';
  const boardSource = job.source || '';

  // Explicit user Settings preferences ALWAYS take precedence over stale resume-parsed profile defaults
  const locations = (Array.isArray(settings?.locations) && settings.locations.length > 0)
    ? settings.locations
    : ((Array.isArray(settings?.target_locations) && settings.target_locations.length > 0)
      ? settings.target_locations
      : (Array.isArray(profile?.locations) && profile.locations.length > 0
        ? profile.locations
        : (profile?.basics?.location ? [profile.basics.location] : [])));
  const countryScope = (settings?.country_scope && settings.country_scope !== 'AUTO')
    ? settings.country_scope
    : (settings?.target_country || profile?.country_scope || 'GLOBAL');
  const workType = settings?.work_type || profile?.work_type || 'Open to All';
  const commuteRadius = (settings && settings.commute_radius_km !== undefined && settings.commute_radius_km !== null)
    ? Number(settings.commute_radius_km)
    : ((settings && settings.target_radius !== undefined && settings.target_radius !== null)
      ? Number(settings.target_radius)
      : ((profile && profile.commute_radius_km !== undefined && profile.commute_radius_km !== null)
        ? Number(profile.commute_radius_km)
        : ((profile && profile.target_radius !== undefined && profile.target_radius !== null) ? Number(profile.target_radius) : 50)));

  const canonicalWork = resolveCanonicalWorkMode({
    title: jobTitle,
    location: jobLoc,
    description: jobDesc,
    remote: job.remote === true,
    work_mode: job.work_mode || '',
    work_mode_from_filter: job.work_mode_from_filter || '',
    work_mode_confidence: job.work_mode_confidence || '',
    source: boardSource
  }, { postHydration: true });
  const aiMode = ['remote', 'hybrid', 'onsite'].includes(String(job.ai_work_mode || '').toLowerCase())
    ? String(job.ai_work_mode).toLowerCase()
    : '';
  // Grounded AI work-mode (verified verbatim against JD by verifyGroundedWorkModeEvidence) overrides noisy/unknown tags
  const mode = aiMode || canonicalWork.mode;
  const isRemote = mode === 'remote';

  let distanceKm = null;
  if (isRemote) {
    distanceKm = 0;
  } else if (typeof calculateCommuteDistanceKm === 'function' && jobLoc && locations.length > 0) {
    try {
      const d = calculateCommuteDistanceKm(jobLoc, locations);
      if (Number.isFinite(d) && d < 20000) distanceKm = Math.round(d * 10) / 10;
    } catch (_) {}
  }

  // 1. Enforce Workplace Type preference inside scoring gate (prevents Onsite passing Remote Only, etc.)
  const workEligible = isJobWorkplaceEligible(jobLoc, jobDesc, jobTitle, workType, isRemote, {
    workMode: aiMode || (canonicalWork.confidence === 'board_api_field' || canonicalWork.confidence === 'explicit_text' || canonicalWork.confidence === 'remote_first_board' ? (job.work_mode || mode) : ''),
    workModeFromFilter: aiMode ? '' : (job.work_mode_from_filter || ''),
    workModeConfidence: aiMode ? 'ai_grounded' : (canonicalWork.confidence || job.work_mode_confidence || ''),
    resolvedModeOverride: aiMode || '',
    source: boardSource,
    isPreview: false,
    postHydration: true
  });
  if (!workEligible) {
    return {
      pass: false,
      score: 15,
      reason: `Job workplace mode (${mode}) does not match candidate preference (${workType}).`,
      mode,
      distance_km: distanceKm
    };
  }

  // 2. Check basic geographic eligibility with Hierarchical Geo Ladder
  const eligible = isJobLocationEligible(jobLoc, locations, countryScope, isRemote, jobDesc, boardSource, commuteRadius);
  if (!eligible) {
    return {
      pass: false,
      score: 15,
      reason: 'Job location is outside candidate commuting area and is not a 100% remote nationwide role.',
      mode,
      distance_km: distanceKm
    };
  }

  // 2. Compute deterministic radial / remote score with Hierarchical Geo Ladder
  let geoScore = 85;
  try {
    geoScore = calculateLocationFitScore(jobLoc, locations, countryScope, isRemote, workType, commuteRadius, jobDesc, boardSource, mode);
  } catch (_) {
    geoScore = isRemote ? 100 : 85;
  }

  if (geoScore < 40) {
    return {
      pass: false,
      score: geoScore,
      reason: 'Job location is outside candidate commuting area and is not a 100% remote nationwide role.',
      mode,
      distance_km: distanceKm
    };
  }

  return {
    pass: true,
    score: geoScore,
    reason: null,
    mode,
    distance_km: distanceKm
  };
}

/**
 * Combines pillar scores into a single weighted overall score.
 * Caps at 45 if gate failed or any disqualifications exist.
 */
function combine({ skills = 70, seniority = 80, fn = 85, location = 85, gateFailed = false, disqs = [] } = {}) {
  const s = Number(skills) || 0;
  const sen = Number(seniority) || 0;
  const f = Number(fn) || 0;
  const loc = Number(location) || 0;

  let overall = Math.round(
    (s * WEIGHTS.skills) +
    (sen * WEIGHTS.seniority) +
    (f * WEIGHTS.fn) +
    (loc * WEIGHTS.location)
  );

  const hasDisqs = Array.isArray(disqs) && disqs.length > 0;
  if (gateFailed || hasDisqs || loc < 40 || sen < 40) {
    overall = Math.min(overall, 45);
  }

  return Math.max(0, Math.min(100, overall));
}

module.exports = {
  WEIGHTS,
  locationGate,
  combine
};

/**
 * scripts/core/readiness.js — Single Authoritative App Readiness & Anti-Hallucination Precondition Engine
 *
 * Evaluates the 5 core customer-journey checkpoints dynamically across 20+ countries and all professions:
 *   1. ai_engine        — AI provider key connected (warns if missing; never silently degrades)
 *   2. profile_complete — Verified candidate name + >=3 skills + >=1 experience/education (required for tailoring)
 *   3. target_roles     — Non-placeholder target job roles configured
 *   4. location_scope   — Explicit country scope and target city/remote preference
 *   5. active_boards    — At least 1 enabled job board that actually serves the selected country
 */

'use strict';

const { getBoardsForCountry, GLOBAL_REMOTE_BOARDS } = require('./country-boards-registry');

const PLACEHOLDER_NAMES = new Set(['not configured', 'candidate', 'your name', 'full name', 'unknown', 'n/a']);
const PLACEHOLDER_ROLES = new Set(['target role', 'your role', 'job title', 'role']);

function countProfileSkills(profile = {}) {
  if (!profile || typeof profile !== 'object') return 0;
  if (Array.isArray(profile.skills)) {
    return profile.skills.filter(s => String(s || '').trim().length > 0).length;
  }
  if (profile.skills && typeof profile.skills === 'object') {
    let total = 0;
    for (const v of Object.values(profile.skills)) {
      if (Array.isArray(v)) total += v.filter(s => String(s || '').trim().length > 0).length;
    }
    return total;
  }
  if (Array.isArray(profile.core_skills)) {
    return profile.core_skills.filter(s => String(s || '').trim().length > 0).length;
  }
  return 0;
}

function hasAnyActiveAiKey(settings = {}, env = process.env) {
  const pool = settings?.api_keys?.gemini_keys;
  if (Array.isArray(pool) && pool.some(k => k && k.is_active !== false && (k.key || k.hasKey))) {
    return true;
  }
  return Boolean(
    env?.GEMINI_API_KEY ||
    env?.GOOGLE_API_KEY ||
    env?.OPENAI_API_KEY ||
    env?.ANTHROPIC_API_KEY ||
    env?.GROQ_API_KEY ||
    env?.DEEPSEEK_API_KEY ||
    env?.OPENROUTER_API_KEY ||
    settings?.api_keys?.llm?.key ||
    settings?.api_keys?.gemini ||
    settings?.api_keys?.openai ||
    settings?.api_keys?.claude
  );
}

function computeAppReadiness(profile = {}, settings = {}, env = process.env) {
  const prof = profile && typeof profile === 'object' ? profile : {};
  const sett = settings && typeof settings === 'object' ? settings : {};

  // 1. AI Engine Key
  const aiConnected = hasAnyActiveAiKey(sett, env);

  // 2. Profile Completeness (Anti-Hallucination Gate for Resume Tailoring)
  const rawName = String(prof.name || prof.basics?.name || '').trim();
  const hasRealName = rawName.length >= 2 && !PLACEHOLDER_NAMES.has(rawName.toLowerCase());
  const skillsCount = countProfileSkills(prof);
  const experienceCount = Array.isArray(prof.experience) ? prof.experience.length : 0;
  const educationCount = Array.isArray(prof.education) ? prof.education.length : 0;
  const projectsCount = Array.isArray(prof.projects) ? prof.projects.length : 0;
  const hasHistory = experienceCount > 0 || educationCount > 0 || projectsCount > 0;
  const hasBaselineRole = Boolean(String(prof.role || prof.headline || prof.basics?.title || '').trim());
  const hasSummary = Boolean(String(prof.writing_sample || prof.summary || prof.basics?.summary || '').trim());

  const profileComplete = hasRealName && skillsCount >= 3 && hasHistory;
  const hasScanProfileBaseline = profileComplete || skillsCount > 0 || hasHistory || hasBaselineRole || hasSummary;

  const missingForTailor = [];
  if (!hasRealName) {
    missingForTailor.push({
      field: 'name',
      title: 'Candidate Name Missing',
      message: 'Add your full name in My Resume & Profile before generating a tailored resume.',
      actionTab: 'profile'
    });
  }
  if (!hasHistory) {
    missingForTailor.push({
      field: 'experience',
      title: 'Work History or Education Missing',
      message: 'Upload your resume or add at least 1 work experience, project, or education entry so AI never invents background details.',
      actionTab: 'profile'
    });
  }
  if (skillsCount < 3) {
    missingForTailor.push({
      field: 'skills',
      title: 'Verified Skills Incomplete',
      message: `Add at least 3 verified skills in My Resume & Profile (currently ${skillsCount}) for accurate skill matching and tailoring.`,
      actionTab: 'profile'
    });
  }

  // 3. Target Roles
  const rawRoles = (Array.isArray(sett.target_titles) && sett.target_titles.length > 0)
    ? sett.target_titles
    : ((Array.isArray(sett.target_roles) && sett.target_roles.length > 0)
      ? sett.target_roles
      : (Array.isArray(prof.target_titles) && prof.target_titles.length > 0
        ? prof.target_titles
        : (hasBaselineRole ? [prof.role || prof.basics?.title] : [])));
  const cleanRoles = rawRoles
    .map(r => String(r || '').trim())
    .filter(r => r && !PLACEHOLDER_ROLES.has(r.toLowerCase()));
  const hasTargetRoles = cleanRoles.length > 0;

  // 4. Country & Location Scope
  const rawLocs = (Array.isArray(sett.locations) && sett.locations.length > 0)
    ? sett.locations
    : ((Array.isArray(sett.target_locations) && sett.target_locations.length > 0)
      ? sett.target_locations
      : (Array.isArray(prof.locations) && prof.locations.length > 0
        ? prof.locations
        : (prof.contact?.location || prof.basics?.location ? [prof.contact?.location || prof.basics?.location] : [])));
  const cleanLocs = rawLocs.map(l => String(l || '').trim()).filter(Boolean);
  const countryScope = String(sett.country_scope || prof.country_scope || '').trim().toUpperCase();
  const workType = String(sett.work_type || prof.work_type || 'Open to All').trim();
  const isRemotePref = /^remote\s*only$/i.test(workType);
  const hasLocationScope = cleanLocs.length > 0 || (isRemotePref && Boolean(countryScope && countryScope !== 'AUTO'));

  // 5. Country-Compatible Active Boards
  const boardsMap = sett.boards_enabled || {};
  const enabledBoardIds = Object.entries(boardsMap)
    .filter(([, enabled]) => enabled === true)
    .map(([id]) => id);
  const effectiveScope = countryScope && countryScope !== 'AUTO' ? countryScope : 'GLOBAL';
  let countrySupportedIds = new Set();
  try {
    const regBoards = getBoardsForCountry(effectiveScope) || [];
    for (const b of regBoards) {
      if (b && b.id) countrySupportedIds.add(String(b.id));
    }
    for (const gb of (GLOBAL_REMOTE_BOARDS || [])) {
      if (gb && gb.id) countrySupportedIds.add(String(gb.id));
    }
    // Always treat linkedin/indeed/adzuna as multi-country supported if listed in enabled map
    ['linkedin', 'indeed', 'adzuna'].forEach(id => countrySupportedIds.add(id));
  } catch (_) {}

  const compatibleEnabledBoards = enabledBoardIds.filter(id => countrySupportedIds.size === 0 || countrySupportedIds.has(id));
  const hasTargetCompanies = Array.isArray(sett.target_companies) && sett.target_companies.length > 0;
  // Allow scanning if >=1 compatible job board is enabled OR user added >=1 Target Company ATS Watchlist board
  const hasExplicitBoardsConfig = Object.keys(boardsMap).length > 0;
  const hasActiveCompatibleBoards = hasTargetCompanies
    ? true
    : (hasExplicitBoardsConfig ? compatibleEnabledBoards.length > 0 : true);

  const missingForScan = [];
  if (!hasTargetRoles) {
    missingForScan.push({
      field: 'roles',
      title: 'Target Job Roles Missing',
      message: 'Add at least 1 target job title in Search Settings (e.g. Registered Nurse, Financial Analyst, Mechanical Engineer, Software Developer).',
      actionTab: 'config'
    });
  }
  if (!hasLocationScope) {
    missingForScan.push({
      field: 'locations',
      title: 'Country or Target City Missing',
      message: 'Choose your country and at least 1 target city (or Remote Only) in Search Settings.',
      actionTab: 'config'
    });
  }
  if (!hasActiveCompatibleBoards) {
    missingForScan.push({
      field: 'boards',
      title: 'No Compatible Job Boards Enabled',
      message: enabledBoardIds.length === 0
        ? 'Enable at least 1 job board in Search Settings → Job Boards.'
        : `None of your enabled boards cover country "${effectiveScope}". Enable a regional or global board in Search Settings → Job Boards.`,
      actionTab: 'config'
    });
  }
  if (!hasScanProfileBaseline) {
    missingForScan.push({
      field: 'profile',
      title: 'Candidate Profile Empty',
      message: 'Upload your resume or add your role & skills in My Resume & Profile so opportunities can be matched accurately.',
      actionTab: 'profile'
    });
  }

  const steps = [
    {
      id: 'ai_engine',
      number: 1,
      title: 'Connect AI Key',
      done: aiConnected,
      requiredFor: ['ai_scoring', 'tailoring'],
      actionTab: 'config',
      actionSubtab: 'ai-connection',
      hint: aiConnected ? 'AI engine connected' : 'Add a free Gemini key in Settings → AI Connection'
    },
    {
      id: 'profile_complete',
      number: 2,
      title: 'Upload Resume & Skills',
      done: profileComplete,
      requiredFor: ['tailoring'],
      actionTab: 'profile',
      hint: profileComplete
        ? `${rawName} · ${skillsCount} skills`
        : (missingForTailor[0]?.message || 'Upload your resume to populate verified experience and skills')
    },
    {
      id: 'preferences',
      number: 3,
      title: 'Roles & Location',
      done: hasTargetRoles && hasLocationScope && hasActiveCompatibleBoards,
      requiredFor: ['scan'],
      actionTab: 'config',
      actionSubtab: 'job-location',
      hint: (hasTargetRoles && hasLocationScope && hasActiveCompatibleBoards)
        ? `${cleanRoles.length} role(s) · ${effectiveScope}`
        : (missingForScan[0]?.message || 'Set target roles, country, and city')
    }
  ];

  const completedCount = steps.filter(s => s.done).length;
  const scorePct = Math.round((completedCount / steps.length) * 100);
  const nextStep = steps.find(s => !s.done) || null;
  const warnings = [];
  if (!aiConnected) {
    warnings.push({
      field: 'ai_engine',
      message: 'No AI key connected — job scoring will use basic keyword heuristics until you add a free Gemini API key.'
    });
  }

  return {
    scorePct,
    completedCount,
    totalSteps: steps.length,
    isComplete: completedCount === steps.length,
    canScan: missingForScan.length === 0,
    canTailor: missingForTailor.length === 0,
    aiConnected,
    steps,
    nextStep,
    missingForScan,
    missingForTailor,
    warnings,
    summary: {
      rolesCount: cleanRoles.length,
      locationsCount: cleanLocs.length,
      countryScope: effectiveScope,
      skillsCount,
      experienceCount,
      compatibleBoardsCount: compatibleEnabledBoards.length
    }
  };
}

module.exports = {
  computeAppReadiness,
  countProfileSkills,
  hasAnyActiveAiKey
};

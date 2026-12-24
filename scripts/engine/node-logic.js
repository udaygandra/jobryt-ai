/**
 * node-logic.js — Core Evaluation and Filtering Logic
 *
 * PURPOSE:
 *   Provides the deterministic filtering (freshness, deduplication, geo) and
 *   scoring heuristics used by the n8n pipelines before and after LLM calls.
 *
 * EXPORTS:
 *   - normalizeJob: Standardizes job payload formats across different APIs.
 *   - runFreshnessFilter: Drops jobs older than the user's setting.
 *   - runDedupFilter: Drops jobs already present in seen_jobs.
 *   - computeHeuristicScore: Fallback CPU-based scoring if the LLM fails.
 *   - evaluateDynamicTitleFit: String-matching algorithm for job titles.
 */

const assert = require('assert');
const { classifyWorkMode } = require('./board-requests');
const { locationGate, combine, WEIGHTS } = require('./scoring-v2');
const { htmlToStructuredText, classifyJdCompleteness } = require('./jd-fetcher');
const {
  detectMandatoryLanguages,
  checkMandatoryLanguageVeto,
  extractRoleRequirements
} = require('./requirement-extractor');

function computeVerdictBand(score) {
  const s = Number(score) || 0;
  if (s >= 75) return 'Strong Fit';
  if (s >= 60) return 'Good Fit';
  if (s >= 45) return 'Moderate Fit';
  if (s >= 30) return 'Weak Fit';
  return 'Poor Fit';
}

/**
 * Deterministic Anti-Hallucination Guard for AI-extracted work mode.
 * Verifies that Gemini's `work_mode_evidence` quote actually appears in the JD/title/location
 * before trusting `detected_work_mode`. Rejects fabricated/ungrounded AI quotes cleanly.
 */
function verifyGroundedWorkModeEvidence(detectedMode, evidenceQuote, jdText = '') {
  const mode = String(detectedMode || '').toLowerCase().trim();
  if (!['remote', 'hybrid', 'onsite'].includes(mode)) {
    return { grounded: false, mode: '', evidence: '' };
  }
  const rawQuote = String(evidenceQuote || '').trim();
  if (rawQuote.length < 4) {
    return { grounded: false, mode: '', evidence: '' };
  }
  const norm = (s) => String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const normJd = norm(jdText);
  const normQuote = norm(rawQuote);
  if (!normJd || normQuote.length < 4) {
    return { grounded: false, mode: '', evidence: '' };
  }

  if (normJd.includes(normQuote)) {
    return { grounded: true, mode, evidence: rawQuote };
  }

  const quoteTokens = normQuote.split(' ').filter(t => t.length >= 3);
  if (quoteTokens.length >= 2) {
    const jdTokenSet = new Set(normJd.split(' '));
    const hits = quoteTokens.filter(t => jdTokenSet.has(t)).length;
    if (hits / quoteTokens.length >= 0.75) {
      return { grounded: true, mode, evidence: rawQuote };
    }
  }

  return { grounded: false, mode: '', evidence: '' };
}

function computeScoreEvidenceAndConfidence({ jdCompleteness = 'full', totalObservedSkills = 0, hasTitle = true, hasLocation = true } = {}) {
  const skills = totalObservedSkills >= 3 ? 'supported' : (totalObservedSkills > 0 ? 'partial' : 'unknown');
  const seniority = jdCompleteness === 'full' ? 'supported' : (hasTitle ? 'partial' : 'unknown');
  const role = hasTitle ? (jdCompleteness === 'full' ? 'supported' : 'partial') : 'unknown';
  const location = hasLocation ? 'supported' : 'partial';

  let scoreConfidence = 'medium';
  if (jdCompleteness === 'preview' || skills === 'unknown') {
    scoreConfidence = 'low';
  } else if (jdCompleteness === 'full' && skills === 'supported') {
    scoreConfidence = 'high';
  }

  return {
    score_confidence: scoreConfidence,
    score_evidence: { skills, seniority, role, location }
  };
}

const GENERIC_COMPANY_PLACEHOLDERS = new Set([
  'employer', 'remoteemployer', 'techemployer', 'company', 'unknown',
  'techcompany', 'confidential', 'hiringcompany', 'govofcanadaemployer',
  'usfederalgovernment', 'confidentialemployer', 'recruitingfirm', 'client'
]);

// ── 1. Job Normalization & Authentic Contract Type Detection ─────────────────
const RE_CONTRACT = /\b(contract|contractor|fixed[- _]term|temp|temporary|freelance|c2c|w2[- _]contract|befristet|contrat[- _]pro|cdd|prestador|pj|aut[ôo]nomo)\b/i;
const RE_INTERNSHIP = /\b(intern|internship|co-?op|coop|student|trainee|praktikum|werkstudent|stage|alternance|est[áa]gio|estagi[áa]rio|graduate[- _]program)\b/i;
const RE_PART_TIME = /\b(part[- _]time|parttime|casual|teilzeit|temps[- _]partiel|meio[- _]per[íi]odo)\b/i;
const RE_FULL_TIME = /\b(full[- _]time|fulltime|permanent|indefinido|vollzeit|festanstellung|cdi|clt)\b/i;

function detectContractType(rawJob) {
  if (!rawJob) return '';

  // 1. Check raw explicit properties from upstream APIs
  const rawType = String(
    rawJob.contractType ||
    rawJob.contract_time ||
    rawJob.contract_type ||
    rawJob.job_type ||
    rawJob.employment_type ||
    rawJob.jobType ||
    rawJob.arbeitszeit ||
    rawJob.tipo_contrato ||
    rawJob.work_type ||
    rawJob.UserArea?.Details?.WorkType ||
    ''
  ).trim();

  if (rawType) {
    if (RE_CONTRACT.test(rawType)) return 'Contract';
    if (RE_INTERNSHIP.test(rawType)) return 'Internship';
    if (RE_PART_TIME.test(rawType)) return 'Part-time';
    if (RE_FULL_TIME.test(rawType)) return 'Full-time';
    // If upstream sent a clean capitalized label, respect it
    if (/^(permanent|temporary|freelance|apprenticeship)$/i.test(rawType)) {
      return rawType.charAt(0).toUpperCase() + rawType.slice(1).toLowerCase();
    }
  }

  // 2. Check title heuristics
  const title = String(rawJob.title || rawJob.job_title || '');
  if (RE_CONTRACT.test(title)) return 'Contract';
  if (RE_INTERNSHIP.test(title)) return 'Internship';
  if (RE_PART_TIME.test(title)) return 'Part-time';
  if (RE_FULL_TIME.test(title)) return 'Full-time';

  // 3. Check description excerpt (first 600 characters)
  const desc = String(rawJob.description || rawJob.snippet || rawJob.descriptionHtml || '').substring(0, 600);
  if (RE_CONTRACT.test(desc)) return 'Contract';
  if (RE_INTERNSHIP.test(desc)) return 'Internship';
  if (RE_PART_TIME.test(desc)) return 'Part-time';
  if (RE_FULL_TIME.test(desc)) return 'Full-time';

  // 4. Default: Unstated (empty string) to prevent false claims
  return '';
}

function decodeHtmlEntities(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(dec))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function canonicalizeListingUrl(rawUrl = '') {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    const trackingParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'trk', 'trkinfo', 'refid', 'trackingid', 'position', 'pagenum', 'euid', 'fbclid', 'gclid', 'mc_cid', 'mc_eid'];
    for (const key of [...parsed.searchParams.keys()]) {
      if (trackingParams.includes(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
        parsed.searchParams.delete(key);
      }
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    const qs = parsed.searchParams.toString();
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${cleanPath.toLowerCase()}${qs ? `?${qs}` : ''}`;
  } catch (_) {
    return s.split('?')[0].replace(/\/+$/, '').trim().toLowerCase();
  }
}

function extractRequisitionToken(title = '', rawUrl = '') {
  const titleStr = String(title || '');
  const mTitle = titleStr.match(/\b((?:RQ|JR|REQ|JOB|ID)[-_#]?\d{4,9})\b/i);
  if (mTitle) return mTitle[1].toUpperCase().replace(/[^A-Z0-9]/g, '');
  const urlStr = String(rawUrl || '');
  const mUrl = urlStr.match(/(?:req(?:uisition)?[_-]?id=|job[_-]?id=|\/)((?:RQ|JR|REQ)[-_]?\d{4,9})\b/i);
  if (mUrl) return mUrl[1].toUpperCase().replace(/[^A-Z0-9]/g, '');
  return '';
}

function normalizeJob(rawJob, defaultSource = 'unknown') {
  if (!rawJob) return null;

  let source = defaultSource;
  if (rawJob.source) source = String(rawJob.source).toLowerCase().replace(/\s+/g, '_');
  else if (rawJob.jobUrl?.includes('linkedin.com')) source = 'linkedin';
  else if (rawJob.adref || String(rawJob.__CLASS__ || '').includes('Adzuna')) source = 'adzuna';

  const rawId = String(rawJob.id || rawJob.jobUrl || rawJob.redirect_url || Math.random().toString(36).substring(7));
  const cleanId = rawId.startsWith(`${source}_`) ? rawId : `${source}_${rawId}`;

  const title = decodeHtmlEntities(rawJob.title || rawJob.job_title || 'Untitled Role');
  const company = decodeHtmlEntities(typeof rawJob.company === 'string' ? rawJob.company : rawJob.company?.display_name || rawJob.companyName || 'Unknown Company');
  const location = decodeHtmlEntities(typeof rawJob.location === 'string' ? rawJob.location : rawJob.location?.display_name || 'Remote / Unspecified');
  const created = rawJob.created !== undefined
    ? rawJob.created
    : (rawJob.publishedAt || rawJob.postedTime || new Date().toISOString());
  let targetUrl = (rawJob.redirect_url || rawJob.job_url || rawJob.apply_url || rawJob.jobUrl || rawJob.applyUrl || rawJob.url || rawJob.link || '').trim();
  if (!targetUrl) {
    if (source === 'linkedin' || source === 'linkedin_jobs') {
      targetUrl = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(title + ' ' + company)}`;
    } else {
      targetUrl = `https://www.google.com/search?q=${encodeURIComponent(title + ' ' + company + ' job')}`;
    }
  }

  const detectedContract = detectContractType(rawJob);

  return {
    id: cleanId,
    source,
    title,
    company,
    location,
    created,
    remote: rawJob.remote === true,
    work_mode: rawJob.work_mode || '',
    work_mode_from_filter: rawJob.work_mode_from_filter || '',
    work_mode_confidence: rawJob.work_mode_confidence || '',
    contract_type: detectedContract,
    experience_level: rawJob.experienceLevel || rawJob.experience_level || 'Mid-Senior level',
    apply_url: targetUrl,
    job_url: targetUrl,
    redirect_url: targetUrl,
    url: targetUrl,
    link: targetUrl,
    description: rawJob.description || rawJob.descriptionHtml || '',
  };
}

/**
 * Memory-safe lightweight job DTO for high-performance pipeline streaming.
 * Preserves structured text, converting HTML bullets and linebreaks into clean markdown.
 */
function toLightweightJobDTO(rawJob, defaultSource = 'unknown') {
  if (!rawJob) return null;
  const norm = normalizeJob(rawJob, defaultSource);
  if (!norm) return null;
  if (rawJob._synthetic_injection === true) {
    norm._synthetic_injection = true;
  }

  let desc = String(norm.description || '');
  if (desc.includes('<') && desc.includes('>')) {
    desc = htmlToStructuredText(desc);
  } else {
    desc = decodeHtmlEntities(desc)
      .replace(/[ \t\u00a0]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  // Safe ceiling at 25,000 characters (covers 100% of authentic job postings without OOM)
  if (desc.length > 25000) {
    desc = desc.substring(0, 25000);
  }

  return {
    ...norm,
    title: decodeHtmlEntities(norm.title),
    company: decodeHtmlEntities(norm.company),
    location: decodeHtmlEntities(norm.location),
    description: desc
  };
}

// ── 2. Deterministic Filtering ──────────────────────────────────────────────
/**
 * Calculates effective freshness window in milliseconds with business-hours ceiling.
 * If user scans at 11:30 PM on Tuesday with 24h setting, the window ceils back to
 * previous day's business hours (Monday 08:00 AM), covering ~39.5 hours.
 * Similarly for 36h (Thursday 11:30 PM -> Wednesday 08:00 AM) and weekend bridging
 * (Monday/Tuesday morning scans bridge across the weekend back to Friday 08:00 AM).
 */
function calculateEffectiveFreshnessWindowMs(freshnessHours, now = new Date(), timezone = null) {
  const hours = parseFloat(freshnessHours);
  if (isNaN(hours) || hours <= 0) return Infinity;

  const standardWindowMs = hours * 3600 * 1000;
  const nowMs = (now instanceof Date) ? now.getTime() : new Date(now).getTime();
  if (isNaN(nowMs)) return standardWindowMs;

  let tz = timezone;
  if (!tz) {
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch (_) {
      tz = 'UTC';
    }
  }

  // Anchor point: standard window start in time
  const rawStartMs = nowMs - standardWindowMs;

  // Format raw start date in candidate local timezone
  let parts;
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      weekday: 'short',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hour12: false
    });
    parts = {};
    for (const p of formatter.formatToParts(new Date(rawStartMs))) {
      parts[p.type] = p.value;
    }
  } catch (_) {
    return standardWindowMs;
  }

  const weekdayMap = { 'Sun': 0, 'Mon': 1, 'Tue': 2, 'Wed': 3, 'Thu': 4, 'Fri': 5, 'Sat': 6 };
  let startWeekday = weekdayMap[parts.weekday] !== undefined ? weekdayMap[parts.weekday] : new Date(rawStartMs).getDay();
  let localYear = parseInt(parts.year, 10);
  let localMonth = parseInt(parts.month, 10);
  let localDay = parseInt(parts.day, 10);

  // If the standard start lands on Saturday (6) or Sunday (0), push back to Friday (5)
  let daysBackToFriday = 0;
  if (startWeekday === 0) { // Sunday -> push back 2 days to Friday
    daysBackToFriday = 2;
  } else if (startWeekday === 6) { // Saturday -> push back 1 day to Friday
    daysBackToFriday = 1;
  }

  let targetDayOffset = daysBackToFriday;
  const startHour = parseInt(parts.hour, 10);
  if (daysBackToFriday === 0 && startHour < 8) {
    // If it started before 8:00 AM on a weekday, step back to previous business day
    if (startWeekday === 1) { // Monday early morning -> Friday
      targetDayOffset = 3;
    } else {
      targetDayOffset = 1;
    }
  }

  function local8amToEpochMs(y, m, d, offsetDays, timeZone) {
    const dObj = new Date(Date.UTC(y, m - 1, d - offsetDays, 8, 0, 0));
    const utcFormatted = new Date(dObj.toLocaleString('en-US', { timeZone: 'UTC' }));
    const tzFormatted = new Date(dObj.toLocaleString('en-US', { timeZone }));
    const diff = utcFormatted.getTime() - tzFormatted.getTime();
    return dObj.getTime() + diff;
  }

  const ceiledStartMs = local8amToEpochMs(localYear, localMonth, localDay, targetDayOffset, tz);
  const effectiveWindowMs = nowMs - ceiledStartMs;
  return Math.max(standardWindowMs, effectiveWindowMs);
}

function runFreshnessFilter(items, maxHours = null, now = new Date(), timezone = null) {
  let limitHours = maxHours;

  if (limitHours == null) {
    try {
      const fs = require('fs');
      const path = require('path');
      const settingsPath = process.env.DATA_DIR
        ? path.join(process.env.DATA_DIR, 'config', 'settings.json')
        : (fs.existsSync('/data/config/settings.json')
          ? '/data/config/settings.json'
          : path.join(__dirname, '..', '..', 'data', 'config', 'settings.json'));
      const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      if (settings.freshness_hours !== undefined) limitHours = parseFloat(settings.freshness_hours);
    } catch (_) { }
  }

  if (limitHours == null || isNaN(limitHours)) limitHours = 24;

  // If freshness filter is disabled (0 or negative), pass all items through without date filtering
  if (limitHours <= 0) {
    return items;
  }

  const effectiveWindowMs = calculateEffectiveFreshnessWindowMs(limitHours, now, timezone);
  const nowMs = (now instanceof Date) ? now.getTime() : new Date(now).getTime();

  return items.filter(item => {
    const job = item.json || item;
    if (!job.created) return true;
    try {
      const createdMs = new Date(job.created).getTime();
      return isNaN(createdMs) || (nowMs - createdMs) <= effectiveWindowMs;
    } catch (_) {
      return true;
    }
  });
}

function runDedupFilter(items, seenIds) {
  const seenSet = new Set(seenIds.map(s => String(s).toLowerCase()));

  return items.filter(item => {
    const job = item.json || item;

    const isSeenId = job.id && seenSet.has(String(job.id).toLowerCase());
    const isSeenUrl = job.job_url && seenSet.has(String(job.job_url).toLowerCase());

    // Create a composite key for fuzzy deduping (Company + Title + Desc Snippet)
    const company = (job.company || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const title = (job.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const isPlaceholderCompany = !company || company.length < 3 || GENERIC_COMPANY_PLACEHOLDERS.has(company);

    // Hash the description to catch real differences. We hash the entire description to ensure we don't falsely dedup different jobs with the same boilerplate prefix.
    const cleanDesc = String(job.description || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    let descHash = '';
    if (cleanDesc) {
      descHash = require('crypto').createHash('md5').update(cleanDesc).digest('hex').substring(0, 8);
    }

    const compositeKey = (!isPlaceholderCompany && company && title) ? `comp_${company}_tit_${title}_desc_${descHash}` : null;

    const isSeenComposite = compositeKey && seenSet.has(compositeKey);

    if (isSeenId || isSeenUrl || isSeenComposite) {
      return false; // Skip duplicate
    }

    // Mark as seen for subsequent items and future runs
    if (job.id) {
      seenIds.push(String(job.id).toLowerCase());
      seenSet.add(String(job.id).toLowerCase());
    }
    if (compositeKey) {
      seenIds.push(compositeKey);
      seenSet.add(compositeKey);
    }

    return true; // Keep unique job
  });
}

function runGeoFilter(items, profileObj = null) {
  let isJobLocationEligible, detectTargetCountryScope, isJobWorkplaceEligible;
  try {
    const gh = require('../core/geo-helper');
    isJobLocationEligible = gh.isJobLocationEligible;
    detectTargetCountryScope = gh.detectTargetCountryScope;
    isJobWorkplaceEligible = gh.isJobWorkplaceEligible;
  } catch (_) {
    return items; // Fallback if geo-helper is missing
  }

  const profile = profileObj || getMasterProfile();
  const locations = profile.locations || [];
  const countryScope = (profileObj && profileObj.country_scope && profileObj.country_scope !== 'AUTO')
    ? profileObj.country_scope
    : (detectTargetCountryScope ? detectTargetCountryScope(locations) : 'GLOBAL');
  const workType = profile.work_type || 'Open to All';

  return items.filter(item => {
    const job = item.json || item;
    const loc = job.location || '';
    const title = job.title || '';
    const desc = job.description || job.snippet || '';

    // Unified work-mode classification (hybrid in external city is strictly rejected)
    const mode = classifyWorkMode(title, loc, desc, { sourceRemote: job.remote === true });
    const isRemote = mode === 'remote';

    const radius = (profile.commute_radius_km !== undefined && profile.commute_radius_km !== null)
      ? Number(profile.commute_radius_km)
      : 50;
    if (!isJobLocationEligible(loc, locations, countryScope, isRemote, desc, job.source, radius)) {
      return false;
    }
    if (typeof isJobWorkplaceEligible === 'function' && !isJobWorkplaceEligible(loc, desc, title, workType, isRemote, {
      workMode: job.work_mode || (mode !== 'unknown' ? mode : ''),
      workModeFromFilter: job.work_mode_from_filter || '',
      source: job.source || '',
      isPreview: String(desc || '').trim().length < 350
    })) {
      return false;
    }
    return true;
  });
}

// ── 3. Heuristic Scoring (CPU Fallback) ─────────────────────────────────────
function getMasterProfile() {
  const fs = require('fs');
  const path = require('path');
  const { getDataDir } = require('../core/common-utils');
  const p = path.join(getDataDir(), 'profiles', 'master-profile.json');
  try {
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (_) { }
  return {};
}

// Algorithmic JD competency extraction (zero hardcoded domain/skill lists; unified with tailoring)
const { extractJDKeywords } = require('./keyword-coverage');

function computeHeuristicScore(job, profileObj = null, settingsObj = null) {
  if (!job) job = {};
  const desc = (job.description || '').toLowerCase();
  const title = (job.title || '').toLowerCase();
  const fullText = `${title} ${desc}`;

  const profile = profileObj || getMasterProfile();
  const settings = settingsObj || {};

  // Extract skills from profile / resume object or job.profile_skills
  let rawSkills = profile.skills || job.profile_skills || [];
  let flatSkillsList = [];
  if (Array.isArray(rawSkills)) {
    flatSkillsList = rawSkills.flatMap(s => typeof s === 'string' ? s : (s && s.name ? s.name : (s && s.skills ? s.skills : [])));
  } else if (rawSkills && typeof rawSkills === 'object') {
    flatSkillsList = Object.values(rawSkills).flatMap(v => Array.isArray(v) ? v : (typeof v === 'string' ? [v] : []));
  }
  const candidateSkills = flatSkillsList.map(s => String(s).toLowerCase()).filter(Boolean);
  const supplementalEvidence = [
    ...(Array.isArray(profile.projects) ? profile.projects.map(p => `${p?.name || ''} ${Array.isArray(p?.technologies) ? p.technologies.join(' ') : ''} ${p?.description || ''}`) : []),
    ...(Array.isArray(profile.custom_sections) ? profile.custom_sections.map(s => `${s?.heading || ''} ${Array.isArray(s?.items) ? s.items.join(' ') : ''}`) : []),
    ...(Array.isArray(profile.experience) ? profile.experience.map(e => `${e?.role || e?.title || ''} ${Array.isArray(e?.bullets) ? e.bullets.join(' ') : ''}`) : []),
    ...(Array.isArray(profile.certifications) ? profile.certifications.map(c => typeof c === 'string' ? c : (c?.name || '')) : [])
  ].join(' ').toLowerCase();

  const targetTitles = profile.target_titles || settings.target_roles || (profile.basics?.title ? [profile.basics.title] : []);
  const locations = (Array.isArray(settings?.locations) && settings.locations.length > 0)
    ? settings.locations
    : ((Array.isArray(settings?.target_locations) && settings.target_locations.length > 0)
      ? settings.target_locations
      : (profile.locations || (profile.basics?.location ? [profile.basics.location] : [])));
  const countryScope = (settings?.country_scope && settings.country_scope !== 'AUTO')
    ? settings.country_scope
    : (settings?.target_country || profile.country_scope || 'GLOBAL');
  const workType = settings?.work_type || profile.work_type || 'Open to All';

  const disqs = [];
  let skillsScore = 70;
  let matchedSkills = [];
  let skillsUnstated = false;

  // Check if job description mentions specific technical skills or requirements
  const hasSkillKeywords = /\b(requirements|qualifications|skills|experience with|proficient in|technologies|tools|knowledge of|stack|responsibilities)\b/i.test(fullText);

  if (candidateSkills.length > 0) {
    matchedSkills = candidateSkills.filter(s => {
      if (!s || s.length < 2) return false;
      if (s.length <= 3) {
        const rx = new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
        return rx.test(fullText);
      }
      return fullText.includes(s);
    });
  }

  // Unified algorithmic JD demand extraction (works identically across all 100+ industries)
  let jobDemands = [];
  try {
    const extracted = extractJDKeywords(job.description || '', Array.isArray(job.requirements) ? job.requirements : [], profile);
    jobDemands = extracted
      .map(k => (typeof k === 'string' ? k : (k?.term || '')).toLowerCase().trim())
      .filter(t => t.length >= 2);
  } catch (_) { }

  const matchesEvidence = (term, evidenceStr) => {
    if (!term || !evidenceStr) return false;
    if (term.length <= 3) {
      return new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(evidenceStr);
    }
    return evidenceStr.includes(term);
  };

  const missingDemandsFromJob = jobDemands.filter(term =>
    !matchedSkills.some(ms => ms.includes(term) || term.includes(ms)) &&
    !matchesEvidence(term, supplementalEvidence)
  );

  // Also credit JD demands evidenced in supplementalEvidence (projects/custom_sections/experience)
  const extraMatchedFromDemands = jobDemands.filter(term =>
    !matchedSkills.some(ms => ms.includes(term) || term.includes(ms)) &&
    matchesEvidence(term, supplementalEvidence)
  );
  if (extraMatchedFromDemands.length > 0) {
    matchedSkills = [...new Set([...matchedSkills, ...extraMatchedFromDemands])];
  }

  const totalJobDemands = Math.max(matchedSkills.length + missingDemandsFromJob.length, matchedSkills.length);

  // Check if role domain is aligned with candidate target titles
  let isRoleAligned = true;
  try {
    const { verifyRoleCategoryRelevance } = require('../core/geo-helper');
    if (typeof verifyRoleCategoryRelevance === 'function') {
      isRoleAligned = verifyRoleCategoryRelevance(title, desc, targetTitles);
    }
  } catch (_) { }

  if (!isRoleAligned) {
    disqs.push('Role category is not aligned with target preferences.');
  }

  const rawDesc = String(job.description || '');
  const jdCompleteness = job.jd_completeness || classifyJdCompleteness(rawDesc, false);
  const isTruncatedPreview = jdCompleteness === 'preview' && (/(?:\.{3,}|[…\u2026])\s*$/.test(rawDesc.trim()) || job.jd_completeness === 'preview');
  const isBriefSnippet = desc.trim().length < 400 || desc.trim().split(/\s+/).length < 60;

  const hasExactTitleMatch = targetTitles.some(t => {
    const tLow = (t || '').toLowerCase().trim();
    return tLow && title.toLowerCase().includes(tLow);
  });

  if (!hasSkillKeywords && totalJobDemands === 0) {
    if (isTruncatedPreview) {
      // Truncated aggregator preview with 0 visible skills: provisional non-inflated score
      skillsScore = hasExactTitleMatch ? 58 : (isRoleAligned ? 52 : 40);
      skillsUnstated = false;
    } else {
      // Genuine concise full/partial posting with unstated skills
      skillsScore = hasExactTitleMatch ? 75 : (isRoleAligned ? 65 : 45);
      skillsUnstated = true;
    }
  } else if (isBriefSnippet && isRoleAligned && (totalJobDemands <= 1 || matchedSkills.length === 0)) {
    if (isTruncatedPreview && matchedSkills.length === 0) {
      skillsScore = hasExactTitleMatch ? 58 : 52;
      skillsUnstated = false;
    } else {
      skillsScore = hasExactTitleMatch ? 75 : 65;
      skillsUnstated = !isTruncatedPreview;
    }
  } else if (matchedSkills.length === 0) {
    // 0 skills matched on technical JD: poor fit (38% baseline for transferable/soft skills)
    skillsScore = 38;
  } else {
    // HR-Calibrated scoring curve with encouraging positive favorability (+20% baseline):
    const matchRatio = matchedSkills.length / Math.max(totalJobDemands, 1);
    let calculated;

    if (totalJobDemands >= 10 && matchedSkills.length <= 3) {
      // Wishlist realism: 2-3 core skills against a 10-25 item wishlist indicates solid foundation -> 65-74%
      calculated = Math.round(55 + (matchRatio * 35) + (matchedSkills.length * 4));
    } else if (matchedSkills.length >= 6 || (matchRatio >= 0.70 && matchedSkills.length >= 3)) {
      // Exceptional fit: high volume of tools or majority of stack -> 85-96%
      calculated = Math.round(75 + (matchRatio * 20) + Math.min(matchedSkills.length, 5));
    } else if (matchedSkills.length >= 3 && matchRatio >= 0.40) {
      // Solid fit: 3-5 core tools and reasonable coverage -> 72-82%
      calculated = Math.round(62 + (matchRatio * 25) + (matchedSkills.length * 2));
    } else if (matchedSkills.length >= 2) {
      // Moderate/partial fit: 2 tools -> 60-68%
      calculated = Math.round(54 + (matchRatio * 25) + (matchedSkills.length * 3));
    } else {
      // 1 tool match -> 50-58%
      calculated = Math.round(48 + (matchRatio * 25) + 3);
    }

    skillsScore = Math.min(98, Math.max(35, calculated));
  }

  // Seniority & Title Hierarchy Alignment
  const wantsExec = targetTitles.some(t => /\b(director|vp|vice president|head of|chief|svp|avp)\b/i.test(t));
  const wantsManager = wantsExec || targetTitles.some(t => /\b(manager|management)\b/i.test(t));
  const wantsLead = targetTitles.some(t => /\b(lead|principal|staff|architect)\b/i.test(t));
  const wantsSenior = wantsLead || targetTitles.some(t => /\b(senior|sr\.?|lead|principal)\b/i.test(t));

  const isExecTitle = /\b(director|vp|vice president|head of|chief|svp|avp)\b/i.test(title);
  const isManagerTitle = (/\b(manager|general manager)\b/i.test(title) || isExecTitle) && !/\b(product manager|project manager)\b/i.test(targetTitles.join(' '));
  const isLeadTitle = /\b(team lead|tech lead|technical lead|lead analyst|lead developer|lead engineer|reporting lead|solutions lead)\b/i.test(title) || /^(lead|principal|staff|architect)\b/i.test(title);
  const isSeniorTitle = /\b(senior|sr\.?)\b/i.test(title);
  const isJuniorTitle = /\b(junior|jr\.?|intern|internship|co-op|entry level|graduate)\b/i.test(title);

  let seniorityScore = 85;

  if (isExecTitle && !wantsExec) {
    seniorityScore = 20;
    disqs.push('Role is an Executive/Director position; candidate targets individual contributor roles.');
  } else if (isManagerTitle && !wantsManager) {
    seniorityScore = 25;
    disqs.push('Role is a Manager/Executive level position; candidate targets individual contributor roles.');
  } else if (isLeadTitle && !wantsLead) {
    // Unrequested Lead/Staff roles capped below qualification threshold
    seniorityScore = 55;
    disqs.push('Role is a Lead/Principal position; candidate targets individual contributor / senior roles.');
  } else if (isSeniorTitle && !wantsSenior) {
    // Senior stretch match (78%) for mid-level candidates
    seniorityScore = 78;
  } else if (isLeadTitle && wantsLead) {
    seniorityScore = 90;
  } else if ((wantsExec || wantsManager) && isJuniorTitle) {
    seniorityScore = 20;
    disqs.push('Role is an entry-level/junior position; candidate is seeking management or executive roles.');
  }

  // Deterministic Mandatory Language Veto (only enforced when candidate profile declares languages)
  const requiredLangs = detectMandatoryLanguages(rawDesc);
  const langCheck = checkMandatoryLanguageVeto(requiredLangs, profile.languages);
  if (langCheck.veto) {
    disqs.push(`Mandatory language requirement not in candidate profile: ${langCheck.missing.join(', ')}`);
  }

  // Deterministic Location Gate & Radial Score
  const gateRes = locationGate(job, profile, settings);
  const locationScore = gateRes.score;
  if (!gateRes.pass && gateRes.reason) {
    disqs.push(gateRes.reason);
  }

  const fnScore = isRoleAligned ? seniorityScore : 15;

  // 4-Pillar Scoring v2: 45% Skills + 30% Seniority + 10% Function + 15% Location (Gate)
  let overall = combine({
    skills: skillsScore,
    seniority: seniorityScore,
    fn: fnScore,
    location: locationScore,
    gateFailed: !gateRes.pass,
    disqs
  });
  if (langCheck.veto) {
    overall = Math.min(overall, 32);
  }

  const minThreshold = (settings.score_threshold !== undefined)
    ? Number(settings.score_threshold)
    : ((typeof process !== 'undefined' && process.env?.MIN_SCORE_THRESHOLD) ? Number(process.env.MIN_SCORE_THRESHOLD) : 60);
  const isQualified = overall >= minThreshold && disqs.length === 0 && gateRes.pass;
  const { score_confidence, score_evidence } = computeScoreEvidenceAndConfidence({
    jdCompleteness,
    totalObservedSkills: totalJobDemands,
    hasTitle: Boolean(title.trim()),
    hasLocation: Boolean(job.location)
  });
  const verdictBand = computeVerdictBand(overall);
  const previewNotice = (jdCompleteness === 'preview')
    ? 'Preview only — employer page could not be loaded; score is provisional.'
    : '';

  return {
    ...job,
    score: overall,
    overall_score: overall,
    should_apply: isQualified,
    jd_completeness: jdCompleteness,
    score_confidence,
    score_evidence,
    verdict_band: verdictBand,
    languages_required: requiredLangs,
    skills_edge_case: skillsUnstated,
    scoring_pillars: {
      formula: '45% skills + 30% seniority + 10% function + 15% location (gate)',
      skills_fit_score: skillsScore,
      seniority_fit_score: seniorityScore,
      function_fit_score: fnScore,
      location_fit_score: locationScore,
      location_gate_passed: gateRes.pass,
      matched_skills: matchedSkills,
      unstated_skills_default: skillsUnstated
    },
    breakdown: {
      skills_fit_score: skillsScore,
      seniority_fit_score: seniorityScore,
      function_fit_score: fnScore,
      location_fit_score: locationScore,
      title_fit_score: fnScore
    },
    disqualification_reasons: disqs,
    priority_level: overall >= 85 ? 'High' : overall >= minThreshold ? 'Medium' : 'Low',
    key_matched_skills: matchedSkills.slice(0, 10).map(s => s.toUpperCase()),
    missing_skills: missingDemandsFromJob.slice(0, 10),
    notes_concerns: previewNotice || (skillsUnstated ? 'Brief or unstated skills posting — positive baseline applied on target role alignment.' : ''),
    reasoning: disqs.length > 0 ? disqs[0] : (previewNotice || (skillsUnstated ? 'Brief posting evaluated with positive baseline on target role alignment.' : `Evaluated core skills (${skillsScore}%), seniority (${seniorityScore}%), and location (${locationScore}%).`)),
    why_this_fits: disqs.length > 0 ? (langCheck.veto ? 'Language requirement mismatch' : 'Seniority / level mismatch') : `Alignment across skills (${skillsScore}%) and location (${locationScore}%)`,
    parse_error: false
  };
}

// ── LLM Parse Score ─────────────────────────────────────────────────────────
const { extractLLMResponseText, parseLLMJsonResponse } = require('./llm-provider');

function runParseScore(item, profileObj = null, settingsObj = null) {
  let prof = profileObj;
  let sett = settingsObj;

  // Support invocation both as runParseScore(n8nItem, profile) and runParseScore(rawLlmText, job, profile, settings)
  if (typeof item === 'string') {
    const rawText = item;
    const jobData = (typeof profileObj === 'object' && profileObj && (profileObj.title || profileObj.description || profileObj.id)) ? profileObj : {};
    prof = (typeof settingsObj === 'object' && settingsObj && (settingsObj.skills || settingsObj.target_titles || settingsObj.basics)) ? settingsObj : (arguments[2] || null);
    sett = arguments[3] || null;
    item = { json: { ...jobData, rawText } };
  } else if (!item || !item.json) {
    item = { json: (item && typeof item === 'object') ? item : {} };
  }

  if (item.json?.disqualified_deterministic) {
    const res = {
      score: 0,
      overall_score: 0,
      breakdown: { title_fit_score: 0, skills_fit_score: 0, seniority_fit_score: 0, location_fit_score: 0 },
      scoring_pillars: { formula: '40% skills + 30% seniority + 30% location', skills_fit_score: 0, seniority_fit_score: 0, location_fit_score: 0 },
      should_apply: false,
      priority_level: 'Low',
      reasoning: item.json.deterministic_reasoning,
      parse_error: false
    };
    Object.assign(item.json, res);
    Object.assign(item, res);
    return item;
  }

  // 1. If LLM provided rawText, parse it safely
  let parsed = null;
  if (item.json?.rawText) {
    parsed = parseLLMJsonResponse(item.json.rawText);
  } else if (item.json?.breakdown) {
    parsed = item.json;
  }

  // 2. Fallback: If LLM failed or response unparseable
  if (item.json?.llm_failed === true || !parsed) {
    const heuristic = computeHeuristicScore(item.json, prof, sett);
    const reason = item.json?.heuristic_reason || (item.json?.llm_failed === true ? 'LLM provider call failed' : 'Malformed or unparseable LLM JSON response');
    item.json = { ...item.json, ...heuristic, scored_by: 'Heuristic', heuristic_reason: reason };
    item.json.reasoning = item.json.reasoning || "Heuristic Scorer evaluated this job because LLM was offline.";
    Object.assign(item, item.json);
    return item;
  }

  // 3. Deterministic Code Node Computation:
  const profile = prof || getMasterProfile();
  const settings = sett || {};
  const b = parsed.breakdown || {};
  const descText = String(item.json.description || item.json.snippet || item.json.details || '').trim();
  const jdCompleteness = item.json.jd_completeness || (descText ? classifyJdCompleteness(descText, false) : 'full');
  const isTruncatedPreview = jdCompleteness === 'preview' && (/(?:\.{3,}|[…\u2026])\s*$/.test(descText) || item.json.jd_completeness === 'preview');
  const initialLlmSkillsCount = (Array.isArray(parsed.key_matched_skills) ? parsed.key_matched_skills.length : 0) +
    (Array.isArray(parsed.missing_skills) ? parsed.missing_skills.length : 0);

  // Pillar 1: Skills Match (45% Weight) with Honest Preview vs Concise Full-Posting Handling
  let skillsFit = typeof b.skills_fit_score === 'number'
    ? b.skills_fit_score
    : (typeof parsed.skills_fit_score === 'number' ? parsed.skills_fit_score : (isTruncatedPreview ? 58 : 75));

  const hasNoSkillsListed = !isTruncatedPreview && initialLlmSkillsCount === 0 && (
    parsed.skills_edge_case === true ||
    parsed.skills_unstated_default === true ||
    ((b.skills_fit_score === 90 || b.skills_fit_score === 75 || b.skills_fit_score === 70) && /skills not specified|concise posting|positive baseline/i.test(parsed.notes_concerns || '')) ||
    (skillsFit === 0 && descText.length < 300 && !/\b(requirements|qualifications|skills|experience with|proficient in|technologies|tools|requir)\b/i.test(descText))
  );

  if (isTruncatedPreview && initialLlmSkillsCount === 0 && skillsFit > 62) {
    // Prevent unverified 75-95% inflation on truncated aggregator previews with zero visible skills
    skillsFit = 58;
    parsed.skills_edge_case = false;
    parsed.skills_unstated_default = false;
    if (!/provisional|preview only/i.test(parsed.notes_concerns || '')) {
      parsed.notes_concerns = 'Preview only — employer page could not be loaded; score is provisional.';
    }
  } else if (hasNoSkillsListed) {
    skillsFit = 75;
    parsed.skills_edge_case = true;
    parsed.skills_unstated_default = true;
    parsed.notes_concerns = parsed.notes_concerns ? `${parsed.notes_concerns} (Concise posting — positive baseline applied on target role alignment.)` : 'Concise posting — positive baseline applied on target role alignment.';
  } else if (Array.isArray(parsed.missing_skills) && parsed.missing_skills.length >= 8 && Array.isArray(parsed.key_matched_skills) && parsed.key_matched_skills.length <= 1 && skillsFit > 65) {
    // Guard against LLM hallucinated score inflation on heavy missing stack without core tools
    skillsFit = 60;
  }

  // Pillar 2: Seniority Match (30% Weight)
  let seniorityFit = typeof b.seniority_fit_score === 'number'
    ? b.seniority_fit_score
    : (typeof parsed.seniority_fit_score === 'number' ? parsed.seniority_fit_score : 75);
  const targetTitles = profile.target_titles || settings.target_roles || (profile.basics?.title ? [profile.basics.title] : []);
  const wantsExec = targetTitles.some(t => /\b(director|vp|vice president|head of|chief|svp|avp)\b/i.test(t));
  const wantsManager = wantsExec || targetTitles.some(t => /\b(manager|management)\b/i.test(t));
  const wantsLead = targetTitles.some(t => /\b(lead|principal|staff|architect)\b/i.test(t));
  const jobTitle = String(item.json.title || '').toLowerCase();

  const isExecTitle = /\b(director|vp|vice president|head of|chief|svp|avp)\b/i.test(jobTitle);
  const isManagerTitle = /\b(manager|general manager)\b/i.test(jobTitle) || isExecTitle;
  const isLeadTitle = /\b(team lead|tech lead|technical lead|lead analyst|lead developer|lead engineer|reporting lead|solutions lead)\b/i.test(jobTitle) || /^(lead|principal|staff|architect)\b/i.test(jobTitle);
  const isJuniorTitle = /\b(junior|jr\.?|intern|internship|co-op|entry level|graduate)\b/i.test(jobTitle);

  const disqs = Array.isArray(parsed.disqualification_reasons) ? [...parsed.disqualification_reasons] : [];

  if (isExecTitle && !wantsExec) {
    seniorityFit = Math.min(seniorityFit, 20);
    disqs.push('Role is an Executive/Director position; candidate targets individual contributor roles.');
  } else if (isManagerTitle && !wantsManager) {
    seniorityFit = Math.min(seniorityFit, 25);
    disqs.push('Role is a Manager/Executive level position; candidate targets individual contributor roles.');
  } else if (isLeadTitle && !wantsLead) {
    seniorityFit = Math.min(seniorityFit, 70); // Smooth progression curve, not hard disqualification
  } else if ((wantsExec || wantsManager) && isJuniorTitle) {
    seniorityFit = Math.min(seniorityFit, 20);
    disqs.push('Role is an entry-level/junior position; candidate is seeking management or executive roles.');
  }

  // Deterministic Mandatory Language Veto (only enforced when candidate profile declares languages)
  const requiredLangs = detectMandatoryLanguages(descText);
  const langCheck = checkMandatoryLanguageVeto(requiredLangs, profile.languages);
  if (langCheck.veto) {
    const langReason = `Mandatory language requirement not in candidate profile: ${langCheck.missing.join(', ')}`;
    if (!disqs.some(d => /mandatory language/i.test(String(d)))) {
      disqs.push(langReason);
    }
  }

  // Deterministic Location Gate & Radial Score (with AI-verified grounded work-mode when available)
  const rawAiWorkMode = parsed.detected_work_mode || parsed.work_type || '';
  const rawAiWorkEvidence = parsed.work_mode_evidence || '';
  const fullContextForWork = `${item.json?.title || ''} ${item.json?.location || ''} ${descText}`;
  const groundedAiWork = verifyGroundedWorkModeEvidence(rawAiWorkMode, rawAiWorkEvidence, fullContextForWork);
  const gateInputJob = groundedAiWork.grounded
    ? { ...item.json, ai_work_mode: groundedAiWork.mode, ai_work_mode_evidence: groundedAiWork.evidence }
    : item.json;
  const gateRes = locationGate(gateInputJob, profile, settings);
  const locationFit = gateRes.score;
  if (!gateRes.pass && gateRes.reason) {
    disqs.push(gateRes.reason);
  }

  let fnFit = typeof b.function_fit_score === 'number'
    ? b.function_fit_score
    : (typeof b.title_fit_score === 'number' ? b.title_fit_score : 85);

  let isParseRoleAligned = true;
  try {
    const { verifyRoleCategoryRelevance } = require('../core/geo-helper');
    if (typeof verifyRoleCategoryRelevance === 'function') {
      isParseRoleAligned = verifyRoleCategoryRelevance(item.json.title || '', descText, targetTitles);
    }
  } catch (_) { }

  if (!isParseRoleAligned) {
    fnFit = 15;
    disqs.push('Role category is not aligned with target preferences.');
  }

  // 4-Pillar Scoring v2: 45% Skills + 30% Seniority + 10% Function + 15% Location (Gate)
  let overall = combine({
    skills: skillsFit,
    seniority: seniorityFit,
    fn: fnFit,
    location: locationFit,
    gateFailed: !gateRes.pass,
    disqs
  });
  if (langCheck.veto) {
    overall = Math.min(overall, 32);
  }

  const minThreshold = (settings.score_threshold !== undefined)
    ? Number(settings.score_threshold)
    : ((typeof process !== 'undefined' && process.env?.MIN_SCORE_THRESHOLD) ? Number(process.env.MIN_SCORE_THRESHOLD) : 60);
  const shouldApply = overall >= minThreshold && disqs.length === 0 && gateRes.pass;
  const priorityLevel = overall >= 80 ? 'High' : overall >= 60 ? 'Medium' : 'Low';
  const safetyTier = overall >= 80 ? 'Strongest Application' : overall >= 60 ? 'Safe Opportunity' : 'Stretch Opportunity';

  // Ground & clean LLM/board skill lists against candidate profile using Single Canonical Skill Ledger
  // Phase 154: AI-First Authoritative Skill Ledger — when Gemini emits structured required_skills (>= 3)
  // or rich matched+missing (>= 5), trust AI extraction directly via profession-neutral structural guard
  // instead of polluting with regex guesses. Fall back to hybrid deterministic extraction only when sparse.
  const llmRequiredSkills = Array.isArray(parsed.required_skills) ? parsed.required_skills : [];
  const llmPreferredSkills = Array.isArray(parsed.preferred_skills) ? parsed.preferred_skills : [];
  const hasAuthoritativeLlmSkills = llmRequiredSkills.length >= 3 || (initialLlmSkillsCount >= 5 && llmRequiredSkills.length >= 1);

  let extractedFromFullJd = [];
  let extractedReqFromFullJd = [];
  let extractedPrefFromFullJd = [];
    if (!hasAuthoritativeLlmSkills && jdCompleteness === 'full' && descText.length >= 400) {
      try {
        const ext = extractRoleRequirements(descText, profile, {
          targetRole: item.json?.title || '',
          company: item.json?.company || '',
          location: item.json?.location || ''
        });
        if (Array.isArray(ext?.requiredCandidates)) extractedReqFromFullJd = ext.requiredCandidates.slice(0, 25);
        if (Array.isArray(ext?.preferredCandidates)) extractedPrefFromFullJd = ext.preferredCandidates.slice(0, 15);
        if (Array.isArray(ext?.allCandidates)) extractedFromFullJd = ext.allCandidates.slice(0, 35);
      } catch (_) { }
    }

    const rawScoreSkillCandidates = hasAuthoritativeLlmSkills
      ? [
        ...llmRequiredSkills,
        ...llmPreferredSkills,
        ...(Array.isArray(parsed.key_matched_skills) ? parsed.key_matched_skills : []),
        ...(Array.isArray(parsed.missing_skills) ? parsed.missing_skills : [])
      ]
      : [
        ...llmRequiredSkills,
        ...llmPreferredSkills,
        ...(Array.isArray(parsed.key_matched_skills) ? parsed.key_matched_skills : []),
        ...(Array.isArray(parsed.missing_skills) ? parsed.missing_skills : []),
        ...(Array.isArray(item.json?.skills) ? item.json.skills : []),
        ...(Array.isArray(item.json?.required_skills) ? item.json.required_skills : []),
        ...extractedFromFullJd
      ];
    let reconciledSkillFields = {};
    if (rawScoreSkillCandidates.length > 0) {
      const { reconcileJobSkills, buildCanonicalSkillLedger, SKILL_LEDGER_V5 } = require('./tailor-gap-classifier');
      const { canonicalizeSkillAlias, isProseClauseNoise } = require('./canonical-skill-registry');
      const jobsDb = require('../core/jobs-db');
      const liveSemanticMatches = Array.isArray(parsed.semantic_matches) ? parsed.semantic_matches : [];
      if (liveSemanticMatches.length > 0 && typeof jobsDb.upsertSkillEquivalences === 'function') {
        try { jobsDb.upsertSkillEquivalences(liveSemanticMatches); } catch (_) { }
      }
      const cachedSemanticMatches = typeof jobsDb.getCachedSkillEquivalences === 'function'
        ? jobsDb.getCachedSkillEquivalences(rawScoreSkillCandidates)
        : [];
      const combinedSemanticMatches = [...liveSemanticMatches, ...cachedSemanticMatches];
      const reqInputs = hasAuthoritativeLlmSkills
        ? llmRequiredSkills
        : [...llmRequiredSkills, ...extractedReqFromFullJd];
      const prefInputs = hasAuthoritativeLlmSkills
        ? llmPreferredSkills
        : [...llmPreferredSkills, ...extractedPrefFromFullJd];
      const altGroups = Array.isArray(parsed.alternative_skill_groups) ? parsed.alternative_skill_groups : [];

      if (reqInputs.length > 0) {
        const v5 = buildCanonicalSkillLedger(item.json, profile, {
          requiredSkills: reqInputs,
          preferredSkills: prefInputs,
          alternativeSkillGroups: altGroups,
          targetRole: item.json?.title || '',
          company: item.json?.company || '',
          location: item.json?.location || '',
          confirmedSkills: Array.isArray(item.json?.confirmed_skills) ? item.json.confirmed_skills : [],
          trustAiSkills: hasAuthoritativeLlmSkills,
          semanticMatches: combinedSemanticMatches
        });
        reconciledSkillFields = {
          _skill_ledger_version: SKILL_LEDGER_V5,
          requirements: v5.requirements,
          required_skills: v5.required_skills,
          preferred_skills: v5.preferred_skills,
          alternative_skill_groups: v5.alternative_skill_groups,
          key_matched_skills: v5.key_matched_skills,
          supported_by_resume: v5.supported_by_resume,
          missing_skills: v5.missing_skills.slice(0, 20),
          hard_gaps: v5.hard_gaps.slice(0, 20),
          _skill_source: hasAuthoritativeLlmSkills ? 'llm_v1' : 'hybrid_fallback'
        };
      } else {
        const ledger = reconcileJobSkills(rawScoreSkillCandidates, profile, {
          targetRole: item.json?.title || '',
          company: item.json?.company || '',
          location: item.json?.location || '',
          confirmedSkills: Array.isArray(item.json?.confirmed_skills) ? item.json.confirmed_skills : [],
          trustAiSkills: hasAuthoritativeLlmSkills,
          semanticMatches: combinedSemanticMatches
        });
        const allowedSet = new Set(ledger.requirements.map(s => s.toLowerCase()));
        const normList = (arr, excl = new Set()) => {
          const out = [];
          const seen = new Set();
          for (const s of arr) {
            const c = canonicalizeSkillAlias(String(s || '').trim());
            if (!c || isProseClauseNoise(c)) continue;
            const k = c.toLowerCase();
            if (!allowedSet.has(k) || excl.has(k) || seen.has(k)) continue;
            seen.add(k);
            out.push(c);
          }
          return out;
        };
        const required_skills = normList([...llmRequiredSkills, ...extractedReqFromFullJd]);
        const reqLow = new Set(required_skills.map(s => s.toLowerCase()));
        const preferred_skills = normList([...llmPreferredSkills, ...extractedPrefFromFullJd], reqLow);
        const orderedMissing = [...ledger.missing_skills].sort((a, b) => {
          const aReq = reqLow.has(a.toLowerCase()) ? 1 : 0;
          const bReq = reqLow.has(b.toLowerCase()) ? 1 : 0;
          return bReq - aReq;
        }).slice(0, 20);
        reconciledSkillFields = {
          _skill_ledger_version: SKILL_LEDGER_V5,
          requirements: ledger.requirements,
          required_skills,
          preferred_skills,
          alternative_skill_groups: altGroups,
          key_matched_skills: ledger.key_matched_skills,
          supported_by_resume: ledger.supported_by_resume,
          missing_skills: orderedMissing,
          hard_gaps: orderedMissing,
          _skill_source: hasAuthoritativeLlmSkills ? 'llm_v1' : 'hybrid_fallback'
        };
      }
    }

    const finalMatchedCount = Array.isArray(reconciledSkillFields.key_matched_skills)
      ? reconciledSkillFields.key_matched_skills.length
      : (Array.isArray(parsed.key_matched_skills) ? parsed.key_matched_skills.length : 0);
    const finalMissingCount = Array.isArray(reconciledSkillFields.missing_skills)
      ? reconciledSkillFields.missing_skills.length
      : (Array.isArray(parsed.missing_skills) ? parsed.missing_skills.length : 0);

    const { score_confidence, score_evidence } = computeScoreEvidenceAndConfidence({
      jdCompleteness,
      totalObservedSkills: finalMatchedCount + finalMissingCount,
      hasTitle: Boolean(item.json?.title),
      hasLocation: Boolean(item.json?.location)
    });
    const verdictBand = computeVerdictBand(overall);

    const merged = {
      ...parsed,
      ...reconciledSkillFields,
      work_mode: gateRes.mode || item.json?.work_mode || 'unknown',
      detected_work_mode: groundedAiWork.grounded ? groundedAiWork.mode : (gateRes.mode || 'unknown'),
      work_mode_evidence: groundedAiWork.grounded ? groundedAiWork.evidence : '',
      distance_km: gateRes.distance_km !== undefined ? gateRes.distance_km : null,
      score: overall,
      overall_score: overall,
      should_apply: shouldApply,
      jd_completeness: jdCompleteness,
      score_confidence,
      score_evidence,
      verdict_band: verdictBand,
      languages_required: requiredLangs,
      priority_level: priorityLevel,
      safety_tier: safetyTier,
      disqualification_reasons: disqs,
      skills_edge_case: parsed.skills_edge_case || parsed.skills_unstated_default || false,
      scoring_pillars: {
        formula: '45% skills + 30% seniority + 10% function + 15% location (gate)',
        skills_fit_score: skillsFit,
        seniority_fit_score: seniorityFit,
        function_fit_score: fnFit,
        location_fit_score: locationFit,
        location_gate_passed: gateRes.pass,
        unstated_skills_default: Boolean(parsed.skills_edge_case || parsed.skills_unstated_default)
      },
      breakdown: {
        skills_fit_score: skillsFit,
        seniority_fit_score: seniorityFit,
        function_fit_score: fnFit,
        location_fit_score: locationFit,
        title_fit_score: fnFit
      },
      scored_by: item.json?.scored_by || 'Gemini',
      scoring_model: item.json?.scoring_model || parsed.scoring_model || '',
      parse_error: false
    };

    Object.assign(item.json, merged);
    Object.assign(item, item.json);

    return item;
  }

  module.exports = {
    decodeHtmlEntities,
    detectContractType,
    canonicalizeListingUrl,
    extractRequisitionToken,
    verifyGroundedWorkModeEvidence,
    normalizeJob,
    toLightweightJobDTO,
    calculateEffectiveFreshnessWindowMs,
    runFreshnessFilter,
    runDedupFilter,
    runGeoFilter,
    runParseScore,
    computeHeuristicScore,
    computeVerdictBand,
    computeScoreEvidenceAndConfidence
  };

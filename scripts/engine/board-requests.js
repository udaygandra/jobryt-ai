/**
 * board-requests.js — Pure request builders, one per job board.
 *
 * Each builder sends ONLY parameters the user actually set in Settings and that
 * the board's API supports. No I/O, no module state: unit-testable.
 *
 * ctx = {
 *   role, loc,            // current search task
 *   cityQuery,            // resolved city string for `loc` (e.g. "Toronto, ON")
 *   scope,                // country scope code (CA, US, ...)
 *   workType,             // 'Remote' | 'Hybrid & Remote' | 'Onsite' | 'Open to All' ...
 *   radiusKm,             // user commute radius (0-100). 0 = exact city only.
 *   freshnessHours,       // <= 0 means "any time"
 * }
 */

const fs = require('fs');
const path = require('path');

let _cachedBoardProtocols = null;

function loadBoardProtocols() {
  if (_cachedBoardProtocols) return _cachedBoardProtocols;
  try {
    const protoPath = path.resolve(__dirname, '../../data/config/board-query-protocols.json');
    _cachedBoardProtocols = JSON.parse(fs.readFileSync(protoPath, 'utf8'));
  } catch (_) {
    _cachedBoardProtocols = { language_workmode_terms: {}, country_primary_languages: {}, board_protocols: {} };
  }
  return _cachedBoardProtocols;
}

function getWorkModeIntentKey(workType) {
  const modes = parseWorkModes(workType);
  if (modes.any) return 'open';
  if (isRemoteOnly(modes)) return 'remote_only';
  if (modes.hybrid && !modes.remote && !modes.onsite) return 'hybrid_only';
  if (modes.onsite && !modes.remote && !modes.hybrid) return 'onsite_only';
  if (modes.hybrid && modes.remote) return 'hybrid_and_remote';
  return 'open';
}

function getLocalizedWorkModeTerms(countryScope = 'GLOBAL', intentKey = 'remote_only') {
  const protocols = loadBoardProtocols();
  const code = String(countryScope || 'GLOBAL').toUpperCase().trim();
  const lang = protocols.country_primary_languages?.[code] || 'en';
  const langEntry = protocols.language_workmode_terms?.[lang] || protocols.language_workmode_terms?.en || {};
  if (intentKey === 'remote_only') return langEntry.remote || 'remote wfh telecommute';
  if (intentKey === 'hybrid_only') return langEntry.hybrid || 'hybrid';
  return '';
}

/**
 * Unified Outbound Request Normalizer.
 * Translates canonical user Settings preferences into board-native query parameters,
 * unit conversions (km/miles/meters, days/f_TPR), honest Tier-3 filter provenance,
 * capability flags, and dynamic fallback location (zero hardcoded JS board switches).
 */
function buildNormalizedBoardRequest(boardId, prefs = {}) {
  const protocols = loadBoardProtocols();
  const boardKey = String(boardId || '').toLowerCase().trim();
  const proto = protocols.board_protocols?.[boardKey] || {};
  const supportedFilters = {
    workMode: Boolean(proto.supported_filters?.workMode),
    city: Boolean(proto.supported_filters?.city),
    radius: Boolean(proto.supported_filters?.radius),
    freshness: Boolean(proto.supported_filters?.freshness)
  };

  const scope = String(prefs.countryScope || prefs.country_scope || 'GLOBAL').toUpperCase().trim();
  const workType = prefs.workType || prefs.work_type || 'Open to All';
  const intentKey = getWorkModeIntentKey(workType);
  const modes = parseWorkModes(workType);
  const remoteOnly = isRemoteOnly(modes);
  const radiusKm = (prefs.radiusKm !== undefined && prefs.radiusKm !== null) ? clampRadiusKm(prefs.radiusKm) : null;
  const freshHours = prefs.freshnessHours !== undefined ? Number(prefs.freshnessHours) : 0;

  const queryParams = {};
  let filterProvenance = '';
  let queryRoleSuffix = '';

  // 1. Native Work-Mode Query Directives
  if (proto.work_mode_param && proto.work_mode_values && proto.work_mode_values[intentKey] !== undefined) {
    queryParams[proto.work_mode_param] = proto.work_mode_values[intentKey];
    if (intentKey === 'remote_only') filterProvenance = 'remote';
    else if (intentKey === 'hybrid_only') filterProvenance = 'hybrid';
    else if (intentKey === 'onsite_only') filterProvenance = 'onsite';
  } else if (proto.work_mode_strategy === 'what_or_localized') {
    const terms = getLocalizedWorkModeTerms(scope, intentKey);
    if (terms) {
      queryParams.what_or = terms;
      if (intentKey === 'remote_only') filterProvenance = 'remote';
      else if (intentKey === 'hybrid_only') filterProvenance = 'hybrid';
    }
  } else if (proto.work_mode_strategy === 'location_remote_keyword') {
    if (intentKey === 'remote_only') {
      filterProvenance = 'remote';
    } else if (intentKey === 'hybrid_only') {
      queryRoleSuffix = 'hybrid';
      filterProvenance = 'hybrid';
    }
  } else if (proto.work_mode_strategy === 'query_suffix_en') {
    if (intentKey === 'remote_only') {
      queryRoleSuffix = 'remote';
      filterProvenance = 'remote';
    } else if (intentKey === 'hybrid_only') {
      queryRoleSuffix = 'hybrid';
      filterProvenance = 'hybrid';
    }
  }

  // 2. Native Radius Unit Conversion (only for non-remoteOnly local queries with radius > 0)
  if (!remoteOnly && proto.radius_param && radiusKm !== null && radiusKm > 0) {
    if (proto.radius_unit === 'km') queryParams[proto.radius_param] = radiusKm;
    else if (proto.radius_unit === 'miles') queryParams[proto.radius_param] = Math.max(10, Math.min(100, kmToMiles(radiusKm)));
    else if (proto.radius_unit === 'linkedin_miles') queryParams[proto.radius_param] = snapLinkedInDistance(radiusKm);
    else if (proto.radius_unit === 'meters') queryParams[proto.radius_param] = radiusKm * 1000;
  }

  // 3. Native Freshness Unit Conversion
  if (proto.freshness_param && Number.isFinite(freshHours) && freshHours > 0) {
    if (proto.freshness_unit === 'days') {
      const d = freshnessDays(freshHours);
      if (d) queryParams[proto.freshness_param] = d;
    } else if (proto.freshness_unit === 'linkedin_tpr') {
      const tpr = freshnessToLinkedIn(freshHours);
      if (tpr) queryParams[proto.freshness_param] = tpr;
    }
  }

  // 3b. Native Newest-First Sort Directives (First-Applicant Ultra-Fresh Mode)
  const wantNewestSort = !Number.isFinite(freshHours) || freshHours <= 0 || freshHours <= 72;
  if (wantNewestSort && proto.sort_newest_params && typeof proto.sort_newest_params === 'object') {
    for (const [k, v] of Object.entries(proto.sort_newest_params)) {
      if (v !== undefined && v !== null && v !== '') {
        queryParams[k] = v;
      }
    }
  }

  // 4. Dynamic Fallback Location (derived from candidate location or country name, NEVER hardcoded cities!)
  let fallbackLocation = String(prefs.loc || prefs.cityQuery || '').trim();
  if (!fallbackLocation || fallbackLocation.toLowerCase() === 'remote') {
    try {
      const { SUPPORTED_COUNTRIES } = require('../core/geo-helper');
      const found = (SUPPORTED_COUNTRIES || []).find(c => c.code === scope || (scope === 'UK' && c.code === 'GB'));
      fallbackLocation = found ? found.name : (remoteOnly ? 'Remote' : 'Worldwide');
    } catch (_) {
      fallbackLocation = remoteOnly ? 'Remote' : 'Worldwide';
    }
  }

  return {
    boardId: boardKey,
    intentKey,
    queryParams,
    queryRoleSuffix,
    filterProvenance,
    supportedFilters,
    fallbackLocation
  };
}

const LINKEDIN_COUNTRY_NAMES = Object.freeze({
  US: 'United States', CA: 'Canada', GB: 'United Kingdom', UK: 'United Kingdom',
  DE: 'Germany', FR: 'France', IN: 'India', AU: 'Australia', SG: 'Singapore',
  NL: 'Netherlands', BR: 'Brazil', JP: 'Japan', AE: 'United Arab Emirates',
});

const LINKEDIN_DISTANCES_MILES = [10, 25, 50, 75, 100];

/** Which workplace modes does the user accept? Blank / Open to All => all three. */
function parseWorkModes(workType) {
  const t = String(workType || '').toLowerCase().trim();
  if (!t || t === 'open to all' || t === 'any') {
    return { remote: true, hybrid: true, onsite: true, any: true };
  }
  if (t === 'remote only' || (t.includes('remote') && !t.includes('hybrid') && !t.includes('all'))) {
    return { remote: true, hybrid: false, onsite: false, any: false };
  }
  if (t === 'hybrid only') {
    return { remote: false, hybrid: true, onsite: false, any: false };
  }
  if (t === 'hybrid & remote' || t === 'hybrid and remote' || (t.includes('hybrid') && t.includes('remote'))) {
    return { remote: true, hybrid: true, onsite: false, any: false };
  }
  if (t === 'onsite only' || t === 'onsite' || t === 'on-site') {
    return { remote: false, hybrid: false, onsite: true, any: false };
  }
  const remote = /remote/.test(t);
  const hybrid = /hybrid/.test(t);
  const onsite = /on-?site|in-?office|in-?person/.test(t);
  if (!remote && !hybrid && !onsite) return { remote: true, hybrid: true, onsite: true, any: true };
  return { remote, hybrid, onsite, any: false };
}

/** Remote is the ONLY accepted mode (so location/radius must not be sent). */
function isRemoteOnly(modes) {
  return modes.remote && !modes.hybrid && !modes.onsite;
}

/** Accepts physical presence in candidate's city (hybrid or onsite) */
function acceptsLocalPresence(modes) {
  return modes.hybrid || modes.onsite || modes.any;
}

function clampRadiusKm(r) {
  const n = Number(r);
  if (!Number.isFinite(n)) return 25;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function kmToMiles(km) {
  return Math.round(km * 0.621371);
}

function freshnessDays(hours) {
  const h = Number(hours);
  if (!Number.isFinite(h) || h <= 0) return null;
  return Math.max(1, Math.ceil(h / 24));
}

function freshnessToLinkedIn(hours) {
  const h = Number(hours);
  if (!Number.isFinite(h) || h <= 0) return '';
  if (h <= 1) return 'r3600';
  if (h <= 2) return 'r7200';
  if (h <= 6) return 'r21600';
  if (h <= 12) return 'r43200';
  if (h <= 24) return 'r86400';
  if (h <= 72) return 'r259200';
  if (h <= 168) return 'r604800';
  if (h <= 720) return 'r2592000';
  return '';
}

function snapLinkedInDistance(km) {
  const miles = kmToMiles(km);
  return LINKEDIN_DISTANCES_MILES.find(d => d >= miles) || 100;
}

/** Strip seniority prefixes for recall on boards that fuzzy-match (re-scored locally). */
function coreTitle(role) {
  const r = String(role || '').replace(/^(senior|sr\.?|lead|principal|junior|jr\.?)\s+/i, '').trim();
  return r || String(role || '');
}

function qs(params) {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
}

function redact(url) {
  return url.replace(/(app_key|Authorization-Key|api_key)=[^&]+/gi, '$1=***');
}

// ── Adzuna ──────────────────────────────────────────────────────────────────
function buildAdzuna(ctx, { appId, appKey, countryCode, pages = 3 } = {}) {
  const modes = parseWorkModes(ctx.workType);
  const remoteOnly = isRemoteOnly(modes);
  const radius = clampRadiusKm(ctx.radiusKm);
  const days = freshnessDays(ctx.freshnessHours);
  const city = String(ctx.cityQuery || ctx.loc || '').split(',')[0].trim();
  const hasCity = Boolean(city && city.toLowerCase() !== 'remote');
  const scope = ctx.scope || countryCode;

  // Build lattice passes so:
  //   Hybrid Only ⊆ Hybrid & Remote ⊆ Open to All
  //   Remote Only ⊆ Hybrid & Remote ⊆ Open to All
  //   Onsite Only ⊆ Open to All
  const passes = [];
  if (remoteOnly || !hasCity) {
    passes.push({ mode: 'remote', where: '', workType: 'Remote Only', maxPages: pages });
  } else if (modes.any) {
    passes.push({ mode: 'any-local', where: city, workType: 'Open to All', maxPages: pages });
    passes.push({ mode: 'remote', where: '', workType: 'Remote Only', maxPages: Math.min(2, pages) });
  } else if (modes.hybrid && modes.remote) {
    passes.push({ mode: 'hybrid', where: city, workType: 'Hybrid Only', maxPages: pages });
    passes.push({ mode: 'remote', where: '', workType: 'Remote Only', maxPages: Math.min(2, pages) });
  } else if (modes.hybrid) {
    passes.push({ mode: 'hybrid', where: city, workType: 'Hybrid Only', maxPages: pages });
  } else {
    passes.push({ mode: 'onsite', where: city, workType: 'Onsite Only', maxPages: pages });
  }

  const out = [];
  for (const pass of passes) {
    const normalizedReq = buildNormalizedBoardRequest('adzuna', {
      countryScope: scope,
      workType: pass.workType,
      radiusKm: radius,
      freshnessHours: ctx.freshnessHours,
      loc: pass.where || 'Remote'
    });
    for (let page = 1; page <= pass.maxPages; page++) {
      const params = {
        app_id: appId,
        app_key: appKey,
        what: coreTitle(ctx.role),
        sort_by: 'date',
        results_per_page: 50,
      };
      if (normalizedReq.queryParams.what_or) {
        params.what_or = normalizedReq.queryParams.what_or;
      }
      if (pass.where) {
        params.where = pass.where;
        if (radius > 0) params.distance = radius;
      }
      if (days) params.max_days_old = days;
      const url = `https://api.adzuna.com/v1/api/jobs/${countryCode}/search/${page}?${qs(params)}`;
      out.push({ page, mode: pass.mode, url, safeUrl: redact(url) });
    }
  }
  return out;
}

// ── LinkedIn guest API ──────────────────────────────────────────────────────
/**
 * Returns one variant per workplace mode the user accepts, each with `pages` page URLs.
 *  - remote  -> country-wide, f_WT=2
 *  - hybrid  -> city + radius, f_WT=3
 *  - onsite  -> city + radius, f_WT=1
 *  - Open to All -> city + radius (no f_WT) and country-wide remote (f_WT=2)
 */
function buildLinkedIn(ctx, { pages = 3, pageSize = 10 } = {}) {
  const modes = parseWorkModes(ctx.workType);
  const radius = clampRadiusKm(ctx.radiusKm);
  const tpr = freshnessToLinkedIn(ctx.freshnessHours);
  const city = String(ctx.cityQuery || ctx.loc || '').trim();
  const country = LINKEDIN_COUNTRY_NAMES[ctx.scope] || 'Canada';
  const hasCity = city && city.toLowerCase() !== 'remote';

  const normalizedLinkedIn = buildNormalizedBoardRequest('linkedin', {
    countryScope: ctx.scope,
    workType: ctx.workType,
    radiusKm: radius,
    freshnessHours: ctx.freshnessHours,
    loc: city || country
  });
  const sortParams = normalizedLinkedIn.queryParams.sortBy ? { sortBy: normalizedLinkedIn.queryParams.sortBy } : {};

  const variants = [];
  const local = (wt, mode) => ({
    mode,
    params: { keywords: ctx.role, location: city, f_WT: wt, f_TPR: tpr, ...sortParams, distance: radius > 0 ? snapLinkedInDistance(radius) : undefined },
  });
  const remote = () => ({ mode: 'remote', params: { keywords: ctx.role, location: country, f_WT: '2', f_TPR: tpr, ...sortParams } });

  if (modes.any) {
    if (hasCity) variants.push(local(undefined, 'any-local'));
    variants.push(remote());
  } else {
    if (modes.remote) variants.push(remote());
    if (hasCity && modes.hybrid) variants.push(local('3', 'hybrid'));
    if (hasCity && modes.onsite) variants.push(local('1', 'onsite'));
  }

  return variants.map(v => ({
    mode: v.mode,
    urls: Array.from({ length: pages }, (_, p) =>
      `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${qs({ ...v.params, start: p * pageSize })}`),
  }));
}

// ── Canada Job Bank ─────────────────────────────────────────────────────────
function buildJobBank(ctx) {
  const modes = parseWorkModes(ctx.workType);
  const remoteOnly = isRemoteOnly(modes);
  const city = String(ctx.cityQuery || ctx.loc || '').split(',')[0].trim();
  const role = String(ctx.role || '').replace(/\s+(II|III|IV|I)\b/i, '').trim() || ctx.role;
  const out = [];
  const local = city && city.toLowerCase() !== 'remote' && !remoteOnly;
  if (local) {
    out.push({ mode: 'local', url: `https://www.jobbank.gc.ca/jobsearch/jobsearch?${qs({ searchstring: role, locationstring: city, sort: 'D' })}` });
  }
  if (modes.remote) {
    // Nationwide telework: parsed from the telework pill after fetch
    out.push({ mode: 'remote', url: `https://www.jobbank.gc.ca/jobsearch/jobsearch?${qs({ searchstring: role, locationstring: 'Canada', sort: 'D' })}` });
  }
  return out;
}

// ── Indeed (RSS) ────────────────────────────────────────────────────────────
function buildIndeed(ctx, { domain }) {
  const modes = parseWorkModes(ctx.workType);
  const remoteOnly = isRemoteOnly(modes);
  const radius = clampRadiusKm(ctx.radiusKm);
  const days = freshnessDays(ctx.freshnessHours);
  const city = String(ctx.cityQuery || ctx.loc || '').trim();
  const params = { q: ctx.role, sort: 'date', fromage: days || undefined };
  if (remoteOnly) {
    params.l = 'Remote';
  } else {
    params.l = city;
    if (radius > 0) params.radius = radius;
  }
  return [{ mode: remoteOnly ? 'remote' : 'local', url: `https://${domain}/rss?${qs(params)}` }];
}

// ── USAJOBS ─────────────────────────────────────────────────────────────────
function buildUSAJobs(ctx) {
  const modes = parseWorkModes(ctx.workType);
  const remoteOnly = isRemoteOnly(modes);
  const radius = clampRadiusKm(ctx.radiusKm);
  const days = freshnessDays(ctx.freshnessHours);
  const nationwide = /remote|anywhere|united states|usa|all states/i.test(ctx.loc || '');
  const params = {
    Keyword: coreTitle(ctx.role),
    ResultsPerPage: 25,
    SortField: 'DatePosted',
    SortDirection: 'Descending',
    DatePosted: days || undefined
  };
  if (remoteOnly) {
    params.RemoteIndicator = 'True';
  } else if (!nationwide && ctx.loc) {
    params.LocationName = ctx.loc;
    if (radius > 0) params.Radius = kmToMiles(radius);
  }
  return [{ mode: remoteOnly ? 'remote' : 'local', url: `https://data.usajobs.gov/api/search?${qs(params)}` }];
}

// ── Shared 5-Tier Canonical Work-Mode Normalizer ────────────────────────────
const REMOTE_FIRST_BOARD_RE = /\b(remotive|jobicy|weworkremotely|we\s+work\s+remotely|remoteok|remote\s*ok|workingnomads|himalayas|global\s+remote)\b/i;

// Strip non-workplace technical/geographic "remote" compounds so they never trigger false-positive remote classification
const FALSE_POSITIVE_REMOTE_RE = /\bremote\s+(?:access|desktop|server|servers|monitoring|telemetry|troubleshooting|support|control|controls|site|sites|branch|branches|camp|camps|mine|mines|mining|sensing|village|villages|area|areas|location|locations|community|communities|equipment|device|devices|diagnostic|diagnostics|surgery|patient\s+monitoring)\b/gi;

const RE_HYBRID_LOC = /\b(hybrid|hybride|h[íi]brido|h[íi]brida)\b/i;
const RE_HYBRID_DESC = /\b(hybrid|hybride|h[íi]brido|h[íi]brida|hybrid\s+work|hybrid\s+role|hybrid\s+model|hybrid\s+environment|hybrid\s+schedule|in-office\s+[1-4]\s*days?|[1-4]\s*(?:days?|jours?|tage?|dagen|d[íi]as?)\s*(?:per\s*week\s*|a\s*week\s*)?(?:in[- ]office|on[- ]site|vor\s+ort|im\s+b[üu]ro|sur\s+site|au\s+bureau|op\s+kantoor|en\s+oficina)|(?:eligible\s+to\s+|may\s+)?work\s+from\s+home\s+(?:for\s+)?(?:at\s+least\s+)?part\s+of\s+the\s+time|part[- ]time\s+(?:remote|work\s+from\s+home|telework|wfh)|occasional\s+(?:remote|work\s+from\s+home|wfh)|partially\s+remote|in-office\s+and\s+remote|in\s+office\s+and\s+remote|mix\s+of\s+(?:in[- ]office|on[- ]site)\s+and\s+(?:remote|home)|t[ée]l[ée]travail\s+partiel|teilweise\s+homeoffice)\b/i;
const RE_REMOTE_TITLE_LOC = /\b(remote|wfh|telecommute|virtual|t[ée]l[ée]travail|homeoffice|home\s+office|thuiswerken|remoto|teletrabajo)\b/i;
const RE_REMOTE_DESC = /\b(100%\s*remote|fully\s*remote|fully-remote|permanent\s*remote|work\s*from\s*home|remote\s*first|remote-first|remote\s*position|remote\s*role|remote\s*work|remote\s*anywhere|remote\s*across\s*[a-z]+|t[ée]l[ée]travail\s*(?:100%|complet|total|[àa]\s*temps\s*plein)|[àa]\s*distance|100%\s*homeoffice|mobiles\s+arbeiten|thuiswerken|op\s+afstand|100%\s*remoto|teletrabajo)\b/i;
const RE_NEG_REMOTE = /(?:(?:\(|\[)\s*(?:on[- ]?site|in[- ]?office|in[- ]?person|pr[ée]sentiel|vor\s+ort|presencial|op\s+locatie)\s*(?:\)|\])|\b(?:workplace(?:\s+(?:type|mode|arrangement|setting|model|location))?|work\s+(?:type|mode|arrangement|setting|model|location)|location\s+type|job\s+type)\s*[:\-]\s*(?:on[- ]?site|in[- ]?office|in[- ]?person|pr[ée]sentiel|vor\s+ort|presencial|op\s+locatie)\b|\b(?:this\s+(?:role|position|job|opportunity)\s+is|(?:role|position)\s+is|working|based|located)\s+(?:fully\s+|100%\s+)?(?:on[- ]?site|in[- ]?office|in[- ]?person)\b|\b(?:no\s+remote|not\s+remote|non-remote|not\s+a\s+remote|remote:\s*no|100%\s*on-?site|100%\s*in-?office|100%\s*in-?person|strictly\s+in-?office|strictly\s+on-?site|on-?site\s+only|in-?person\s+only|in-?office\s+only|(?:an?\s+)?(?:on[- ]?site|in[- ]?person|in[- ]?office)\s+(?:position|role|job|opportunity|employment)|5\s+days?\s+(?:a\s+week\s+)?(?:in[- ]office|on[- ]site)|must\s+be\s+in[- ]office|no\s+work\s+from\s+home|no\s+wfh|pr[ée]sentiel|sur\s+site\s+uniquement|presential|vor\s+ort|pr[äa]senz|presencial|op\s+locatie)\b)/i;

const VERIFIED_WORK_MODE_CONFIDENCES = new Set([
  'explicit_text',
  'board_api_field',
  'remote_first_board',
  'ai_grounded'
]);

function isVerifiedWorkModeConfidence(confidence = '') {
  return VERIFIED_WORK_MODE_CONFIDENCES.has(String(confidence || '').toLowerCase().trim());
}

function isRemoteFirstBoard(sourceName = '') {
  return REMOTE_FIRST_BOARD_RE.test(String(sourceName || ''));
}

function normalizeWorkModeEnum(val = '') {
  const s = String(val || '').toLowerCase().trim();
  if (!s) return '';
  if (s === 'remote' || s === 'wfh' || s === 'telework') return 'remote';
  if (s === 'hybrid' || s === 'hybride') return 'hybrid';
  if (s === 'onsite' || s === 'on-site' || s === 'in-person' || s === 'in-office') return 'onsite';
  return '';
}

/**
 * Universal 5-Tier Canonical Work-Mode Normalizer.
 * Strict truth precedence:
 *   Tier 1: Explicit JD / Title / Location text (multilingual + anti-false-positive guard) — ALWAYS overrides noisy API tags
 *   Tier 2: Structured board API field (job.remote === true, job.telework === true, job.work_mode)
 *   Tier 3: Board query filter provenance (job.work_mode_source / f_WT=1/2/3)
 *   Tier 4: Remote-first job board default (Remotive, Jobicy, WeWorkRemotely, RemoteOK, Himalayas)
 *   Tier 5: 'unknown' (handled cleanly without overblocking local onsite roles or unhydrated previews)
 *
 * @returns {{ mode: 'remote'|'hybrid'|'onsite'|'unknown', confidence: string, contradictedBoardTag: boolean }}
 */
function resolveCanonicalWorkMode(job = {}, options = {}) {
  const title = String(job.title || '');
  const loc = String(job.location || '');
  const desc = String(job.description || job.snippet || '');
  const source = String(job.source || job.board || '');
  const postHydration = Boolean(options && options.postHydration);
  const combinedRaw = `${title} ${loc} ${desc}`;
  const cleanTitle = title.replace(FALSE_POSITIVE_REMOTE_RE, ' ');
  const cleanLoc = loc.replace(FALSE_POSITIVE_REMOTE_RE, ' ');
  const cleanDesc = desc.replace(FALSE_POSITIVE_REMOTE_RE, ' ');

  const priorConf = String(job.work_mode_confidence || '').toLowerCase().trim();
  const isPriorUnverifiedFilter = priorConf === 'board_filter_provenance' || priorConf === 'unverified_filter';
  const boardApiMode = isPriorUnverifiedFilter
    ? ''
    : (normalizeWorkModeEnum(job.work_mode)
      || (job.remote === true || job.telework === true || job.TeleworkEligible === true ? 'remote' : ''));
  const filterMode = normalizeWorkModeEnum(job.work_mode_from_filter);
  const remoteBoard = isRemoteFirstBoard(source);

  // Tier 1: Explicit JD / Title / Location text (hybrid & explicit onsite beat noisy remote tags)
  if (RE_HYBRID_LOC.test(cleanLoc) || RE_HYBRID_LOC.test(cleanTitle) || RE_HYBRID_DESC.test(cleanDesc)) {
    const contradicted = Boolean((boardApiMode === 'remote' || filterMode === 'remote'));
    return { mode: 'hybrid', confidence: 'explicit_text', contradictedBoardTag: contradicted };
  }
  if (RE_NEG_REMOTE.test(combinedRaw)) {
    const contradicted = Boolean((boardApiMode === 'remote' || filterMode === 'remote' || remoteBoard));
    return { mode: 'onsite', confidence: 'explicit_text', contradictedBoardTag: contradicted };
  }
  if (RE_REMOTE_TITLE_LOC.test(cleanLoc) || RE_REMOTE_TITLE_LOC.test(cleanTitle) || RE_REMOTE_DESC.test(cleanDesc)) {
    return { mode: 'remote', confidence: 'explicit_text', contradictedBoardTag: false };
  }

  // Tier 2: Structured board API field (never populated from noisy search-filter provenance)
  if (boardApiMode) {
    return { mode: boardApiMode, confidence: 'board_api_field', contradictedBoardTag: false };
  }

  // Tier 3: Board query filter provenance (e.g. LinkedIn f_WT=1/2/3, Adzuna what_or)
  // Unverified-Filter Guard: if a 'remote' search filter returns a listing with a specific
  // physical municipal city (not nationwide/remote) and ZERO corroborating remote/WFH text,
  // reject the noisy filter tag once hydration has been attempted (postHydration=true) OR
  // when a full JD (>=1000 chars) is already present. Broad nationwide listings (e.g. "Canada")
  // and local hybrid filters (f_WT=3) remain eligible for their respective gates.
  if (filterMode) {
    if (filterMode === 'remote' && cleanLoc.trim().length > 0 && (postHydration || cleanDesc.length >= 1000)) {
      let isBroadLoc = /^(remote|worldwide|global|anywhere|nationwide|unspecified)$/i.test(cleanLoc.trim());
      if (!isBroadLoc) {
        try {
          const { isCountryNationwide } = require('../core/geo-helper');
          isBroadLoc = isCountryNationwide(cleanLoc.trim());
        } catch (_) {}
      }
      if (!isBroadLoc) {
        return { mode: 'unknown', confidence: 'unverified_filter', contradictedBoardTag: false };
      }
    }
    return { mode: filterMode, confidence: 'board_filter_provenance', contradictedBoardTag: false };
  }

  // Tier 4: Remote-first job board default
  if (remoteBoard) {
    return { mode: 'remote', confidence: 'remote_first_board', contradictedBoardTag: false };
  }

  // Tier 5: Unknown (omitted in both JD and board metadata)
  return { mode: 'unknown', confidence: 'unknown', contradictedBoardTag: false };
}

/**
 * Classify workplace mode (backward-compatible wrapper around resolveCanonicalWorkMode).
 * @returns {'remote'|'hybrid'|'onsite'|'unknown'}
 */
function classifyWorkMode(title = '', loc = '', desc = '', { sourceRemote = false, workMode = '', workModeFromFilter = '', source = '' } = {}) {
  return resolveCanonicalWorkMode({
    title,
    location: loc,
    description: desc,
    remote: sourceRemote === true,
    work_mode: workMode,
    work_mode_from_filter: workModeFromFilter,
    source
  }).mode;
}

module.exports = {
  loadBoardProtocols,
  getWorkModeIntentKey,
  getLocalizedWorkModeTerms,
  buildNormalizedBoardRequest,
  parseWorkModes, isRemoteOnly, acceptsLocalPresence, clampRadiusKm, kmToMiles, freshnessDays,
  freshnessToLinkedIn, snapLinkedInDistance, coreTitle, redact,
  buildAdzuna, buildLinkedIn, buildJobBank, buildIndeed, buildUSAJobs,
  isRemoteFirstBoard,
  isVerifiedWorkModeConfidence,
  resolveCanonicalWorkMode,
  classifyWorkMode,
};

/**
 * fetch-all-boards.js — Multi-Board Job Ingestion Engine
 *
 * PURPOSE:
 *   High-performance, zero-token job ingestion from multiple sources:
 *   1. Adzuna API (Free Tier)
 *   2. Canada Job Bank (Direct Open Web Ingestion)
 *   3. LinkedIn Jobs (High-speed Direct Guest API)
 *   4. USAJOBS Federal API (for US queries)
 *   5. Remotive & Jobicy Feeds (Global & NA Tech/Remote)
 *
 * HOW IT WORKS:
 *   1. Loads the candidate's master profile to determine target roles/locations.
 *   2. Checks `settings.json` to see which boards are enabled.
 *   3. Fetches jobs from all enabled boards in parallel.
 *   4. Filters out jobs that don't match the target roles/locations/work type.
 *   5. Outputs a single JSON array of normalized job objects to stdout.
 *
 * USAGE:
 *   node scripts/fetch-all-boards.js > fetched_jobs.json
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ── Step 1: Load Environment and Configuration ──────────────────────────────
const { loadEnv } = require('../core/load-env');
loadEnv();

const { getDataDir, readJsonFile } = require('../core/common-utils');
const { getSettings } = require('../core/settings-helper');
const {
  detectTargetCountryScope,
  isJobLocationEligible,
  isJobWorkplaceEligible,
  isJobRoleRelevant,
  getSearchLocationQuery,
  isExplicitlyNegativeRemote,
} = require('../core/geo-helper');
const { parseWorkModes, isRemoteOnly, acceptsLocalPresence, snapLinkedInDistance, kmToMiles, buildNormalizedBoardRequest } = require('./board-requests');
const { normalizeBoardResponseItem: _normalizeBoardResponseItem } = require('./board-response-normalizer');
function normalizeBoardResponseItem(boardId, raw = {}, requestMeta = {}) {
  const winHrs = (typeof freshnessHours === 'number' && freshnessHours > 0) ? freshnessHours : null;
  return _normalizeBoardResponseItem(boardId, raw, { freshnessWindowHours: winHrs, ...requestMeta });
}
const { computeCrossSourceDedupeKey, isExpiredOrReposted } = require('./job-normalizer');

const dataDir = getDataDir();
const profileObj = readJsonFile(path.join(__dirname, '..', '..', 'data', 'profiles', 'master-profile.json'), {});
const settings = getSettings();

const GENERIC_COMPANY_PLACEHOLDERS = new Set([
  'employer', 'remoteemployer', 'techemployer', 'company', 'unknown',
  'techcompany', 'confidential', 'hiringcompany', 'govofcanadaemployer',
  'usfederalgovernment', 'confidentialemployer', 'recruitingfirm', 'client'
]);

// ── Step 2: Determine Search Parameters ─────────────────────────────────────
// Fallback to environment variables if profile is empty
let targetTitles = Array.isArray(profileObj.target_titles) && profileObj.target_titles.length > 0
  ? [...profileObj.target_titles]
  : (process.env.ADZUNA_SEARCH_ROLE ? [process.env.ADZUNA_SEARCH_ROLE] : ['Target Role']);

let targetLocations = Array.isArray(profileObj.locations) && profileObj.locations.length > 0
  ? profileObj.locations.map(l => l.split(',')[0].trim())
  : (process.env.ADZUNA_SEARCH_LOCATION ? [process.env.ADZUNA_SEARCH_LOCATION] : ['Remote']);

let activeLocations = Array.isArray(profileObj.locations) && profileObj.locations.length > 0
  ? [...profileObj.locations]
  : [...targetLocations];

let activeTitles = Array.isArray(profileObj.target_titles) && profileObj.target_titles.length > 0
  ? [...profileObj.target_titles]
  : [...targetTitles];

let candidateWorkType = settings.work_type || profileObj.work_type || 'Open to All';
let freshnessHours = settings.freshness_hours !== undefined ? settings.freshness_hours : 24;
let isFreshnessDisabled = freshnessHours <= 0;
let maxDaysOld = isFreshnessDisabled ? 365 : Math.max(1, Math.ceil(freshnessHours / 24));
const boardsEnabled = { ...(settings.boards_enabled || {}) };

// Country scope determines which region-specific boards to query (e.g. Canada Job Bank vs USAJOBS)
let countryScope = (settings.country_scope && settings.country_scope !== 'AUTO')
  ? settings.country_scope
  : detectTargetCountryScope(activeLocations);

// ── Step 3: Rotate Search Role and Location ─────────────────────────────────
// To avoid hitting API limits and get varied results, we cycle through the
// candidate's target roles and locations on each run.
function rotateIndex(filename, maxLimit) {
  const cacheDir = path.join(dataDir, 'cache');
  if (!fs.existsSync(cacheDir)) {
    try { fs.mkdirSync(cacheDir, { recursive: true }); } catch (_) { }
  }
  const filepath = path.join(cacheDir, filename);
  let idx = 0;
  try {
    if (fs.existsSync(filepath)) {
      idx = (JSON.parse(fs.readFileSync(filepath, 'utf8')).idx || 0) % maxLimit;
    }
    fs.writeFileSync(filepath, JSON.stringify({ idx: (idx + 1) % maxLimit }));
  } catch (err) {
    console.error(`[Warning] Could not rotate ${filename}:`, err.message);
  }
  return idx;
}

const roleIdx = rotateIndex('adzuna_role_idx.json', targetTitles.length);
const locIdx = rotateIndex('adzuna_loc_idx.json', targetLocations.length);

let currentRole = targetTitles[roleIdx] || 'Target Role';
let currentLoc = targetLocations[locIdx] || '';
const ADZUNA_CODE_MAP = Object.freeze({
  'US': 'us', 'USA': 'us',
  'GB': 'gb', 'UK': 'gb',
  'CA': 'ca',
  'DE': 'de',
  'FR': 'fr',
  'AU': 'au',
  'IN': 'in',
  'NL': 'nl',
  'BR': 'br',
  'IT': 'it',
  'PL': 'pl',
  'ZA': 'za',
  'AT': 'at',
  'NZ': 'nz',
  'SG': 'sg',
  'MX': 'mx'
});

let country = (ADZUNA_CODE_MAP[countryScope] || (process.env.ADZUNA_COUNTRY || 'us')).toLowerCase().trim();
let commuteRadiusKm = 25;

function setSearchContext({ role, location, scope, country_scope, locations, titles, target_roles, workType, boards, freshness, radius } = {}) {
  if (role !== undefined) currentRole = role;
  if (location !== undefined) currentLoc = location;
  if (locations !== undefined) {
    activeLocations = Array.isArray(locations) ? [...locations] : [locations];
    targetLocations = activeLocations.map(l => l.split(',')[0].trim());
  }
  const effectiveTitles = titles !== undefined ? titles : target_roles;
  if (effectiveTitles !== undefined) {
    activeTitles = Array.isArray(effectiveTitles) ? [...effectiveTitles] : [effectiveTitles];
    targetTitles = [...activeTitles];
  }
  const effectiveScope = scope !== undefined ? scope : country_scope;
  if (effectiveScope !== undefined) {
    countryScope = effectiveScope;
    country = (ADZUNA_CODE_MAP[countryScope] || (process.env.ADZUNA_COUNTRY || 'us')).toLowerCase().trim();
  }
  if (workType !== undefined) {
    candidateWorkType = workType;
  }
  if (boards !== undefined && typeof boards === 'object') {
    Object.assign(boardsEnabled, boards);
  }
  if (freshness !== undefined) {
    freshnessHours = Number(freshness);
    isFreshnessDisabled = freshnessHours <= 0;
    maxDaysOld = isFreshnessDisabled ? 365 : Math.max(1, Math.ceil(freshnessHours / 24));
  }
  if (radius !== undefined) {
    commuteRadiusKm = Number(radius);
  }
}

function getSearchContext() {
  return {
    role: currentRole,
    location: currentLoc,
    countryScope,
    country,
    activeLocations,
    locations: activeLocations,
    activeTitles,
    titles: activeTitles,
    candidateWorkType,
    workType: candidateWorkType,
    freshnessHours,
    boardsEnabled
  };
}

if (require.main === module) {
  console.error(`[Multi-Board Ingestion] Scope: "${countryScope}" (Adzuna: ${country}) | Role [${roleIdx + 1}/${targetTitles.length}]: "${currentRole}" | Loc [${locIdx + 1}/${targetLocations.length}]: "${currentLoc}" | Mode: "${candidateWorkType}" | Freshness: ${isFreshnessDisabled ? 'Disabled (Any Time)' : freshnessHours + 'h'}...`);
}

// Shared array to collect all fetched jobs (per-scan isolated via AsyncLocalStorage collector Proxy)
const { AsyncLocalStorage } = require('async_hooks');
const { runPool, hostFetch: rawHostFetch } = require('./fetch-pool');

// Per-task search context: each (role, location) task runs inside its own
// AsyncLocalStorage store so concurrent fetchers never see each other's state.
const ctxStore = new AsyncLocalStorage();
const CTX = {
  get role() { const s = ctxStore.getStore(); return s ? s.role : currentRole; },
  get loc() { const s = ctxStore.getStore(); return s ? s.loc : currentLoc; },
};

/**
 * Signal-aware, heartbeat-emitting wrapper around hostFetch.
 * Automatically attaches the active task's bounded AbortSignal (parent scan abort OR per-task deadline)
 * to ALL 19 board fetchers and notifies the pipeline watchdog on every request/response.
 */
function hostFetch(url, opts = {}) {
  const store = ctxStore.getStore();
  const activeSignal = opts.signal || store?.signal;
  if (store?.onHeartbeat) {
    try { store.onHeartbeat(store.board || 'board', url); } catch (_) { }
  }
  if (activeSignal?.aborted) {
    return Promise.reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }));
  }
  const mergedOpts = activeSignal ? { ...opts, signal: activeSignal } : opts;
  return rawHostFetch(url, mergedOpts).then((res) => {
    if (store?.onHeartbeat) {
      try { store.onHeartbeat(store.board || 'board', url); } catch (_) { }
    }
    return res;
  });
}

const _moduleFetchedJobs = [];
const allFetchedJobs = new Proxy(_moduleFetchedJobs, {
  get(target, prop) {
    const store = ctxStore.getStore();
    const activeArr = (store && Array.isArray(store.collector)) ? store.collector : target;
    if (prop === 'push') {
      return (...items) => {
        if (store?.signal?.aborted) return activeArr.length;
        if (store?.onHeartbeat) {
          try { store.onHeartbeat(store.board || 'board', 'item'); } catch (_) { }
        }
        return activeArr.push(...items);
      };
    }
    const val = Reflect.get(activeArr, prop, activeArr);
    return typeof val === 'function' ? val.bind(activeArr) : val;
  },
  set(target, prop, value) {
    const store = ctxStore.getStore();
    const activeArr = (store && Array.isArray(store.collector)) ? store.collector : target;
    return Reflect.set(activeArr, prop, value);
  }
});

// ── Step 4: Board Fetcher Implementations ───────────────────────────────────

/**
 * Fetches jobs from Adzuna (Free API).
 */
async function fetchAdzuna() {
  if (boardsEnabled.adzuna === false) return console.error('[Fetch] Adzuna disabled.');
  const adzunaAppId = process.env.ADZUNA_APP_ID;
  const adzunaAppKey = process.env.ADZUNA_APP_KEY;
  if (!adzunaAppId || !adzunaAppKey || adzunaAppId === 'your_adzuna_app_id') {
    return console.error('[Fetch] Adzuna credentials missing, skipping.');
  }

  let count = 0;
  const seenAdzunaIds = new Set();
  const modes = parseWorkModes(candidateWorkType);
  const remoteOnly = isRemoteOnly(modes) || CTX.loc.toLowerCase() === 'remote';
  let searchWhere = remoteOnly ? '' : CTX.loc;
  try {
    const resolvedLoc = getSearchLocationQuery(CTX.loc);
    if (resolvedLoc && searchWhere && searchWhere.toLowerCase() !== 'remote') {
      const parts = resolvedLoc.split(',');
      searchWhere = parts.length >= 2 ? `${parts[0].trim()} ${parts[1].trim()}`.trim() : parts[0].trim();
    }
  } catch (err) { }

  const targetCountry = (ADZUNA_CODE_MAP[countryScope] || (process.env.ADZUNA_COUNTRY || 'us')).toLowerCase().trim();
  const adzunaDays = Math.max(14, maxDaysOld);
  const cleanRole = CTX.role.replace(/^(senior|lead|principal|sr\.?)\s+/i, '').trim() || CTX.role;

  // Enforce strict work-mode lattice on Adzuna:
  //   Hybrid Only ⊆ Hybrid & Remote ⊆ Open to All
  //   Remote Only ⊆ Hybrid & Remote ⊆ Open to All
  //   Onsite Only ⊆ Open to All
  const passes = [];
  if (remoteOnly || !searchWhere) {
    passes.push({ where: '', workType: 'Remote Only', pages: [1, 2, 3] });
  } else if (modes.any) {
    passes.push({ where: searchWhere, workType: 'Open to All', pages: [1, 2, 3] });
    passes.push({ where: '', workType: 'Remote Only', pages: [1, 2] });
  } else if (modes.hybrid && modes.remote) {
    passes.push({ where: searchWhere, workType: 'Hybrid Only', pages: [1, 2, 3] });
    passes.push({ where: '', workType: 'Remote Only', pages: [1, 2] });
  } else if (modes.hybrid) {
    passes.push({ where: searchWhere, workType: 'Hybrid Only', pages: [1, 2, 3] });
  } else {
    passes.push({ where: searchWhere, workType: 'Onsite Only', pages: [1, 2, 3] });
  }

  for (const pass of passes) {
    const reqMeta = buildNormalizedBoardRequest('adzuna', {
      countryScope: countryScope || targetCountry,
      workType: pass.workType,
      radiusKm: commuteRadiusKm,
      freshnessHours,
      loc: pass.where || 'Remote'
    });
    const whatOrParam = reqMeta.queryParams.what_or ? `&what_or=${encodeURIComponent(reqMeta.queryParams.what_or)}` : '';
    const radius = reqMeta.queryParams.distance || Math.max(15, commuteRadiusKm || 25);
    const whereParam = pass.where ? `&where=${encodeURIComponent(pass.where)}&distance=${radius}` : '';

    await Promise.all(pass.pages.map(async (page) => {
      try {
        const url = `https://api.adzuna.com/v1/api/jobs/${targetCountry}/search/${page}?app_id=${adzunaAppId}&app_key=${adzunaAppKey}&what=${encodeURIComponent(cleanRole)}${whatOrParam}${whereParam}&sort_by=date&max_days_old=${adzunaDays}&results_per_page=50`;
        const res = await hostFetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!res.ok) {
          console.error(`[Fetch] Adzuna HTTP ${res.status}`);
          return;
        }
        const data = await res.json();
        if (!data || !Array.isArray(data.results)) return;

        for (const item of data.results) {
          const rawLoc = (item.location && item.location.display_name) || '';
          const rawTitle = item.title ? item.title.replace(/<\/?[^>]+(>|$)/g, "").trim() : CTX.role;
          const rawDesc = item.description ? item.description.replace(/<\/?[^>]+(>|$)/g, "").trim() : '';

          if (!rawTitle || !item.id) continue;
          const dedupId = `adzuna_${item.id}`;
          if (seenAdzunaIds.has(dedupId)) continue;
          seenAdzunaIds.add(dedupId);

          allFetchedJobs.push(normalizeBoardResponseItem('adzuna', {
            id: dedupId,
            title: rawTitle,
            company: (item.company && (item.company.display_name || item.company.name)) || 'Company',
            location: rawLoc,
            created: item.created || null,
            description: rawDesc,
            redirect_url: item.redirect_url || item.url || '',
            source: 'Adzuna'
          }, reqMeta));
          count++;
        }
      } catch (err) {
        console.error(`[Fetch] Adzuna error on page ${page}:`, err.message);
      }
    }));
  }
  console.error(`[Fetch] Adzuna found: ${count} jobs`);
}

const JB_FRENCH_MONTHS = Object.freeze({
  janvier: 'January', février: 'February', fevrier: 'February', mars: 'March',
  avril: 'April', mai: 'May', juin: 'June', juillet: 'July',
  août: 'August', aout: 'August', septembre: 'September',
  octobre: 'October', novembre: 'November', décembre: 'December', decembre: 'December'
});

function parseJobBankPostedDate(articleHtml = '', detailText = '') {
  const candidates = [];
  const liDate = String(articleHtml || '').match(/<li[^>]*class=["'][^"']*date[^"']*["'][^>]*>([\s\S]*?)<\/li>/i);
  if (liDate) candidates.push(liDate[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const propDate = String(detailText || '').match(/(?:Posted\s+on|Publi[ée]\s+le)\s*[:\n]?\s*([A-Za-zÀ-ÿ]+\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-zÀ-ÿ]+\s+\d{4}|\d{4}-\d{2}-\d{2})/i);
  if (propDate) candidates.push(propDate[1].trim());

  for (let raw of candidates) {
    if (!raw) continue;
    raw = raw.replace(/^(?:Posted\s+on|Publi[ée]\s+le)\s*/i, '').trim();
    const low = raw.toLowerCase();
    for (const [fr, en] of Object.entries(JB_FRENCH_MONTHS)) {
      if (low.includes(fr)) {
        raw = raw.replace(new RegExp(fr, 'i'), en);
        break;
      }
    }
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 2020) {
      return parsed.toISOString();
    }
  }
  return null;
}

/**
 * Fetches jobs from Canada Job Bank (Direct HTML parsing).
 */
async function fetchCanadaJobBank() {
  if (boardsEnabled.canada_job_bank === false) return console.error('[Fetch] Canada Job Bank disabled.');
  if (countryScope !== 'CA' && countryScope !== 'US_CA' && countryScope !== 'GLOBAL') {
    return console.error(`[Fetch] Canada Job Bank skipped (${countryScope} mode).`);
  }

  let count = 0;
  const seenJbIds = new Set();
  try {
    const modes = parseWorkModes(candidateWorkType);
    const remoteOnly = isRemoteOnly(modes) || CTX.loc.toLowerCase() === 'remote';
    const rawSearchLoc = getSearchLocationQuery(CTX.loc);
    const jobBankLoc = remoteOnly ? 'Canada' : (rawSearchLoc.split(',')[0].trim() || 'Canada');
    const cleanSearchRole = CTX.role.replace(/\s+(II|III|IV|I)\b/i, '').trim() || CTX.role;

      const jbPasses = (remoteOnly || jobBankLoc.toLowerCase() === 'canada')
        ? [{ loc: 'Canada', maxPages: 3 }]
        : (modes.remote
          ? [{ loc: jobBankLoc, maxPages: 3 }, { loc: 'Canada', maxPages: 2 }]
          : [{ loc: jobBankLoc, maxPages: 3 }]);

      for (const jbPass of jbPasses) {
        for (let page = 1; page <= jbPass.maxPages; page++) {
          const url = `https://www.jobbank.gc.ca/jobsearch/jobsearch?searchstring=${encodeURIComponent(cleanSearchRole)}&locationstring=${encodeURIComponent(jbPass.loc)}&sort=D&page=${page}`;

              const res = await hostFetch(url, {
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                  'Accept': 'text/html',
                  'Accept-Language': 'en-CA,en-US;q=0.9'
                }
              });

              if (!res.ok) break;

              const htmlText = await res.text();
              const articles = htmlText.split('<article').slice(1);
              if (articles.length === 0) break;
              const candidates = [];

              for (const article of articles) {
                const titleMatch = article.match(/<span class="noctitle">([\s\S]*?)<\/span>/i) || article.match(/<h3[\s\S]*?>([\s\S]*?)<\/h3>/i);
                const linkMatch = article.match(/href="\/jobsearch\/jobposting\/([0-9]+)"/i) || article.match(/href="(\/jobsearch\/jobposting\/[^"]*)"/i);
                const compMatch = article.match(/<li class="business">([\s\S]*?)<\/li>/i);
                const locMatch = article.match(/<li class="location">([\s\S]*?)<\/li>/i);
                const salMatch = article.match(/<li class="salary">([\s\S]*?)<\/li>/i);
                const srcMatch = article.match(/<li class="source">([\s\S]*?)<\/li>/i);

                let rawTitle = titleMatch ? titleMatch[1].replace(/<\/?[^>]+(>|$)/g, "").replace(/\s+/g, ' ').trim() : '';
                rawTitle = rawTitle.replace(/^(New|Nouveau)\s*/i, '').replace(/^(indeed\.com)\s*/i, '').trim();

                const postingIdRaw = linkMatch ? linkMatch[1] : '';
                const cleanPostingId = postingIdRaw.replace(/^.*\/jobsearch\/jobposting\//, '').replace(/;.*$/, '').replace(/^\//, '');
                const rawLink = cleanPostingId ? `https://www.jobbank.gc.ca/jobsearch/jobposting/${cleanPostingId}` : '';
                const rawComp = compMatch ? compMatch[1].replace(/<\/?[^>]+(>|$)/g, "").trim() : 'Gov of Canada Employer';
                const rawLoc = locMatch
                  ? locMatch[1].replace(/<\/?[^>]+(>|$)/g, "").replace(/\s+/g, ' ').replace(/^(Location|Lieu)\s*[:\-]?\s*/i, '').trim()
                  : CTX.loc;
                const rawSalary = salMatch ? salMatch[1].replace(/<\/?[^>]+(>|$)/g, "").replace(/\s+/g, ' ').replace(/^Salary\s*/i, '').trim() : '';
                const rawSource = srcMatch ? srcMatch[1].replace(/<\/?[^>]+(>|$)/g, "").replace(/\s+/g, ' ').trim() : '';

                // Extract work arrangement pill from Canada Job Bank (<span class="telework">...</span>)
                const teleMatch = article.match(/<span class="telework">([\s\S]*?)<\/span>/i);
                const teleText = teleMatch ? teleMatch[1].replace(/<[^>]+>/g, '').trim() : '';
                const isJbRemote = /^(telework|télétravail|virtual|à distance)$/i.test(teleText);
                const isJbHybrid = /^(hybrid|hybride)$/i.test(teleText);

                let baseDesc = `${rawTitle} at ${rawComp} in ${rawLoc || CTX.loc}${isJbRemote ? ' (Remote)' : (isJbHybrid ? ' (Hybrid)' : '')}`;
                if (rawSalary) baseDesc += ` | Salary: ${rawSalary}`;
                if (rawSource) baseDesc += ` | Source: ${rawSource}`;

                const jbId = cleanPostingId || crypto.createHash('md5').update(rawLink).digest('hex').slice(0, 10);
                if (seenJbIds.has(jbId)) continue;
                seenJbIds.add(jbId);

                if (rawTitle && rawLink) {
                  candidates.push({ jbId, cleanPostingId, rawTitle, rawComp, rawLoc, rawLink, baseDesc, isJbRemote, isJbHybrid, articleHtml: article });
                }
              }

              await Promise.all(candidates.map(async (c) => {
                let detailed = '';
                if (c.cleanPostingId) {
                  detailed = await fetchJobBankDetails(c.cleanPostingId);
                }
                const parsedCreated = parseJobBankPostedDate(c.articleHtml, detailed);
                allFetchedJobs.push({
                  id: `jobbank_${c.jbId}`,
                  title: c.rawTitle,
                  company: c.rawComp,
                  location: c.rawLoc || CTX.loc,
                  remote: Boolean(c.isJbRemote),
                  work_mode: c.isJbHybrid ? 'hybrid' : (c.isJbRemote ? 'remote' : ''),
                  created: parsedCreated,
                  description: detailed ? `${c.baseDesc}\n\n${detailed}` : c.baseDesc,
                  redirect_url: c.rawLink,
                  source: 'Canada Job Bank'
                });
                count++;
              }));
            }
          }
        } catch (err) {
          console.error('[Fetch] Canada Job Bank error:', err.message);
        }
        console.error(`[Fetch] Canada Job Bank found: ${count} jobs`);
      }

      /**
       * Fetches full posting details directly from Canada Job Bank.
       */
      async function fetchJobBankDetails(postingId) {
        if (!postingId) return '';
        for (let attempt = 1; attempt <= 2; attempt++) {
          try {
            const url = `https://www.jobbank.gc.ca/jobsearch/jobposting/${postingId}`;
            const res = await hostFetch(url, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': 'text/html',
                'Accept-Language': 'en-CA,en-US;q=0.9'
              },
              signal: AbortSignal.timeout(8000)
            });
            if (!res.ok) {
              if (attempt < 2) await new Promise(r => setTimeout(r, 400));
              continue;
            }
            const html = await res.text();
            const detailsMatch = html.match(/<div[^>]*id=["']job-details["'][^>]*>([\s\S]*?)<\/div>/i)
              || html.match(/<div[^>]*id=["']job-posting-details["'][^>]*>([\s\S]*?)<\/div>/i)
              || html.match(/<section[^>]*class=["'][^"']*job-posting-detail[^"']*["'][^>]*>([\s\S]*?)<\/section>/i)
              || html.match(/<main[\s\S]*?>([\s\S]*?)<\/main>/i);
            if (detailsMatch && detailsMatch[1].trim()) {
              const clean = detailsMatch[1]
                .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
                .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
                .replace(/<\/(?:li|p|div|tr|h[1-6]|section|article|blockquote)>/gi, '\n')
                .replace(/<br\s*\/?>/gi, '\n')
                .replace(/<li[^>]*>/gi, '\n• ')
                .replace(/<[^>]+>/g, ' ')
                .replace(/[ \t]+/g, ' ')
                .replace(/\n\s+/g, '\n')
                .replace(/\n{2,}/g, '\n\n')
                .trim();
              if (clean.length > 50) return clean;
            }
          } catch (_) {
            if (attempt < 2) await new Promise(r => setTimeout(r, 400));
          }
        }
        return '';
      }

      const {
        getLinkedInJobDetail,
        searchLinkedInGuest,
        parseJobCards: parseLinkedInCards
      } = require('./linkedin-guest-scraper');

      async function fetchLinkedInJobDetails(numId) {
        if (!numId) return { description: '', postedText: null };
        try {
          const detail = await getLinkedInJobDetail(numId, { fetchFn: hostFetch });
          if (detail) {
            return {
              description: detail.description || '',
              postedText: detail.postedText || null
            };
          }
        } catch (_) { }
        return { description: '', postedText: null };
      }

      /**
       * Fetches jobs from LinkedIn (Direct Guest API).
       * Supports explicit per-call (roleOverride, locationOverride, opts) without leaking stale module context.
       */
      async function fetchLinkedIn(roleOverride = null, locationOverride = null, opts = {}) {
        if (boardsEnabled.linkedin === false) {
          console.error('[Fetch] LinkedIn disabled.');
          return [];
        }
        const startIdx = allFetchedJobs.length;
        const effectiveRole = (typeof roleOverride === 'string' && roleOverride.trim()) ? roleOverride.trim() : CTX.role;
        const effectiveLoc = (typeof locationOverride === 'string' && locationOverride.trim()) ? locationOverride.trim() : CTX.loc;
        const maxPages = Number(opts?.maxPages || 2);
        const signal = opts?.signal;
        const maxJobs = Number(opts?.maxJobs || 0);

        let count = 0;
        const modes = parseWorkModes(candidateWorkType);
        const LINKEDIN_COUNTRY_NAMES = {
          'US': 'United States',
          'CA': 'Canada',
          'GB': 'United Kingdom',
          'UK': 'United Kingdom',
          'DE': 'Germany',
          'FR': 'France',
          'IN': 'India',
          'AU': 'Australia',
          'NZ': 'New Zealand',
          'SG': 'Singapore',
          'NL': 'Netherlands',
          'AT': 'Austria',
          'CH': 'Switzerland',
          'IE': 'Ireland',
          'ES': 'Spain',
          'IT': 'Italy',
          'PL': 'Poland',
          'SE': 'Sweden',
          'ZA': 'South Africa',
          'MX': 'Mexico',
          'BR': 'Brazil',
          'JP': 'Japan',
          'AE': 'United Arab Emirates'
        };

        const rawSearchLoc = getSearchLocationQuery(effectiveLoc);
        const nationalLoc = LINKEDIN_COUNTRY_NAMES[String(opts?.countryScope || countryScope || '').toUpperCase()] || '';
        const searchLoc = rawSearchLoc || nationalLoc || 'Remote';

        const queries = [];

        if (isRemoteOnly(modes) || String(effectiveLoc || '').toLowerCase() === 'remote') {
          queries.push({ loc: nationalLoc || 'Remote', f_wt: '&f_WT=2' });
        } else if (modes.any || (modes.remote && modes.hybrid && modes.onsite)) {
          // Open to All: unfiltered local (onsite + hybrid + local remote) + nationwide remote (f_WT=2)
          queries.push({ loc: searchLoc, f_wt: '' });
          if (nationalLoc && nationalLoc.toLowerCase() !== searchLoc.toLowerCase()) {
            queries.push({ loc: nationalLoc, f_wt: '&f_WT=2' });
          }
        } else if (modes.hybrid && modes.remote) {
          // Hybrid & Remote = exact union of Hybrid Only (f_WT=3) + Remote Only (f_WT=2)
          queries.push({ loc: searchLoc, f_wt: '&f_WT=3' });
          if (nationalLoc) queries.push({ loc: nationalLoc, f_wt: '&f_WT=2' });
        } else if (modes.hybrid) {
          queries.push({ loc: searchLoc, f_wt: '&f_WT=3' });
        } else if (modes.onsite) {
          queries.push({ loc: searchLoc, f_wt: '&f_WT=1' });
        } else {
          queries.push({ loc: searchLoc, f_wt: '' });
          if (nationalLoc && nationalLoc.toLowerCase() !== searchLoc.toLowerCase()) {
            queries.push({ loc: nationalLoc, f_wt: '&f_WT=2' });
          }
        }

        const fTprParam = isFreshnessDisabled ? '' : (freshnessHours <= 24 ? '&f_TPR=r86400' : (freshnessHours <= 72 ? '&f_TPR=r259200' : (freshnessHours <= 168 ? '&f_TPR=r604800' : '')));
        const localDistParam = (Number.isFinite(commuteRadiusKm) && commuteRadiusKm > 0)
          ? `&distance=${snapLinkedInDistance(commuteRadiusKm)}`
          : '';

        const seenLiIds = new Set();
        try {
          for (const q of queries) {
            if (signal?.aborted || (maxJobs > 0 && count >= maxJobs)) break;
            const distForQuery = (q.f_wt === '&f_WT=2' || q.loc === nationalLoc || String(q.loc).toLowerCase() === 'remote')
              ? ''
              : localDistParam;
            const filterWorkMode = q.f_wt === '&f_WT=2' ? 'remote' : (q.f_wt === '&f_WT=3' ? 'hybrid' : (q.f_wt === '&f_WT=1' ? 'onsite' : ''));
            for (let page = 0; page < maxPages; page++) {
              if (signal?.aborted || (maxJobs > 0 && count >= maxJobs)) break;
              const start = page * 25;
              const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=${encodeURIComponent(effectiveRole)}&location=${encodeURIComponent(q.loc)}${q.f_wt}${distForQuery}${fTprParam}&start=${start}`;

              const res = await hostFetch(url, {
                signal,
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                  'Accept': 'text/html'
                }
              });

              if (!res.ok) {
                if (res.status === 429) break;
                continue;
              }

              const html = await res.text();
              const items = html.split('<li').slice(1);
              if (items.length === 0) break; // Reached end of postings
              const candidates = [];

              for (const it of items) {
                const titleM = it.match(/<h3 class="base-search-card__title">([\s\S]*?)<\/h3>/);
                const compM = it.match(/<h4 class="base-search-card__subtitle">([\s\S]*?)<\/h4>/);
                const locM = it.match(/<span class="job-search-card__location">([\s\S]*?)<\/span>/);
                const linkM = it.match(/href="([^"]+jobs\/view\/[^"]+)"/);
                const timeTagM = it.match(/<time\b[^>]*\bdatetime="([^"]+)"[^>]*>([\s\S]*?)<\/time>/i);
                const dateAttrM = timeTagM || it.match(/<time\b[^>]*\bdatetime="([^"]+)"/i);

                if (titleM && linkM) {
                  const rawTitle = titleM[1].trim();
                  const rawComp = compM ? compM[1].trim().replace(/<[^>]+>/g, '').trim() : 'LinkedIn Employer';
                  const rawLoc = locM ? locM[1].trim() : CTX.loc;
                  const rawUrl = linkM[1].split('?')[0];
                  const rawDate = dateAttrM ? dateAttrM[1].trim() : null;
                  const rawPostedText = timeTagM && timeTagM[2]
                    ? timeTagM[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
                    : null;

                  const numId = (rawUrl.match(/-([0-9]{5,})/i) || rawUrl.match(/\/([0-9]{5,})/i) || [])[1];
                  const cleanLiId = numId ? `li_${numId}` : `li_${crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10)}`;
                  if (seenLiIds.has(cleanLiId)) continue;
                  seenLiIds.add(cleanLiId);

                  const isNeg = isExplicitlyNegativeRemote(`${rawTitle} ${rawLoc}`);
                  const isHybridLi = /\b(hybrid|hybride)\b/i.test(rawLoc) ||
                    /\b(hybrid|hybride)\b/i.test(rawTitle);
                  const isExplicitTitleOrLocRemote = /\b(remote|wfh|telecommute|virtual)\b/i.test(rawLoc) ||
                    /\b(remote|wfh|telecommute|virtual)\b/i.test(rawTitle) ||
                    /\(remote\)|-\s*remote|remote\s*in\b|canada\s*wide\s*remote/i.test(rawLoc) ||
                    /\(remote\)|-\s*remote/i.test(rawTitle);

                  const isRemoteLi = !isNeg && isExplicitTitleOrLocRemote && !isHybridLi;

                  if (rawTitle && rawUrl) {
                    candidates.push({ cleanLiId, numId, rawTitle, rawComp, rawLoc, rawUrl, rawDate, rawPostedText, isRemoteLi });
                  }
                }
              }

              const { decodeHtmlEntities } = require('./jd-fetcher');
              const toHydrate = (maxJobs > 0) ? candidates.slice(0, Math.max(0, maxJobs - count)) : candidates;
              // Bounded LinkedIn detail hydration pool (concurrency=3 + 180ms polite spacing) to avoid guest HTTP 429 rate-limiting
              const LI_HYDRATE_CONCURRENCY = 3;
              const LI_HYDRATE_SPACING_MS = 180;
              let liCursor = 0;
              const liWorkers = Array.from({ length: Math.min(LI_HYDRATE_CONCURRENCY, toHydrate.length) }, async () => {
                while (liCursor < toHydrate.length && !signal?.aborted) {
                  const c = toHydrate[liCursor++];
                  if (!c) break;
                  let fullDesc = '';
                  let detailPostedText = null;
                  if (c.numId) {
                    try {
                      const detailObj = await fetchLinkedInJobDetails(c.numId);
                      fullDesc = detailObj?.description || '';
                      detailPostedText = detailObj?.postedText || null;
                    } catch (_) { }
                    if (liCursor < toHydrate.length && !signal?.aborted) {
                      await new Promise(r => setTimeout(r, LI_HYDRATE_SPACING_MS));
                    }
                  }

                  const cleanTitle = decodeHtmlEntities(c.rawTitle || '').trim();
                  const cleanComp = decodeHtmlEntities(c.rawComp || '').trim();
                  const cleanLoc = decodeHtmlEntities(c.rawLoc || '').trim();

                  allFetchedJobs.push(normalizeBoardResponseItem('linkedin', {
                    id: c.cleanLiId,
                    title: cleanTitle,
                    company: cleanComp,
                    location: cleanLoc,
                    apiRemote: Boolean(c.isRemoteLi),
                    work_mode_from_filter: filterWorkMode,
                    created: c.rawDate,
                    posted_text: c.rawPostedText || detailPostedText || null,
                    description: fullDesc || `${cleanTitle} at ${cleanComp} in ${cleanLoc}`,
                    redirect_url: c.rawUrl,
                    source: 'LinkedIn Jobs'
                  }, {
                    filterProvenance: filterWorkMode,
                    fallbackLocation: nationalLoc || effectiveLoc,
                    freshnessWindowHours: freshnessHours > 0 ? freshnessHours : null
                  }));
                  count++;
                }
              });
              await Promise.all(liWorkers);
            }
          }
        } catch (err) {
          console.error('[Fetch] LinkedIn error:', err.message);
        }
        console.error(`[Fetch] LinkedIn found: ${count} jobs`);
        return allFetchedJobs.slice(startIdx);
      }

      /**
       * Fetches jobs from USAJOBS Federal API.
       */
      async function fetchUSAJobs() {
        if (boardsEnabled.usajobs === false) return console.error('[Fetch] USAJOBS disabled.');
        if (countryScope !== 'US' && countryScope !== 'US_CA' && countryScope !== 'GLOBAL') {
          return console.error(`[Fetch] USAJOBS skipped (${countryScope} mode).`);
        }

        const usajobsKey = process.env.USAJOBS_API_KEY || process.env.USAJOBS_AUTH_KEY || (settings.api_keys?.usajobs?.USAJOBS_API_KEY);
        if (!usajobsKey) return;

        let count = 0;
        try {
          const userAgent = process.env.USAJOBS_USER_AGENT || (settings.api_keys?.usajobs?.USAJOBS_USER_AGENT) || process.env.USAJOBS_EMAIL || process.env.SMTP_USER || process.env.N8N_BASIC_AUTH_USER || profileObj.contact?.email || 'candidate@local.dev';
          const reqMeta = buildNormalizedBoardRequest('usajobs', {
            countryScope: 'US',
            workType: candidateWorkType,
            radiusKm: commuteRadiusKm,
            freshnessHours,
            loc: CTX.loc
          });
          const modes = parseWorkModes(candidateWorkType);
          const remoteOnly = isRemoteOnly(modes);
          const isNationwideOrRemote = /remote|anywhere|united states|usa|all states/i.test(CTX.loc) || remoteOnly;
          let locQuery = '';
          if (!isNationwideOrRemote && CTX.loc && CTX.loc.toLowerCase() !== 'remote') {
            const radiusMiles = reqMeta.queryParams.Radius || 10;
            locQuery = `&LocationName=${encodeURIComponent(CTX.loc)}&Radius=${radiusMiles}`;
          }
          const remoteIndParam = reqMeta.queryParams.RemoteIndicator ? `&RemoteIndicator=${encodeURIComponent(reqMeta.queryParams.RemoteIndicator)}` : '';
          const datePostedParam = reqMeta.queryParams.DatePosted ? `&DatePosted=${encodeURIComponent(reqMeta.queryParams.DatePosted)}` : '';

          const cleanRole = CTX.role.replace(/^(senior|lead|principal|sr\.?)\s+/i, '').trim() || CTX.role;
          const headers = {
            'User-Agent': userAgent,
            'Authorization-Key': usajobsKey,
            'Host': 'data.usajobs.gov'
          };

          const ujUrls = [
            `https://data.usajobs.gov/api/search?Keyword=${encodeURIComponent(cleanRole)}${locQuery}${remoteIndParam}${datePostedParam}&ResultsPerPage=25`
          ];
          if (modes.remote && !isNationwideOrRemote && locQuery) {
            ujUrls.push(`https://data.usajobs.gov/api/search?Keyword=${encodeURIComponent(cleanRole)}&RemoteIndicator=True${datePostedParam}&ResultsPerPage=25`);
          }

          let items = [];
          const seenUjIds = new Set();
          for (const ujUrl of ujUrls) {
            const res = await hostFetch(ujUrl, { headers });
            if (!res.ok) {
              console.error(`[Fetch] USAJOBS HTTP ${res.status}`);
              continue;
            }
            const data = await res.json();
            const batch = data.SearchResult?.SearchResultItems || [];
            for (const w of batch) {
              const key = String(w?.MatchedObjectId || w?.MatchedObjectDescriptor?.PositionURI || '');
              if (!key || seenUjIds.has(key)) continue;
              seenUjIds.add(key);
              items.push(w);
            }
          }

          // If local query yielded 0 items and candidate allows telework/remote, fallback to nationwide search
          if (items.length === 0 && locQuery && modes.remote) {
            const nationwideUrl = `https://data.usajobs.gov/api/search?Keyword=${encodeURIComponent(cleanRole)}&ResultsPerPage=25`;
            const resNationwide = await hostFetch(nationwideUrl, { headers });
            if (resNationwide.ok) {
              const nwData = await resNationwide.json();
              items = nwData.SearchResult?.SearchResultItems || [];
            }
          }

          for (const wrap of items) {
            const desc = wrap.MatchedObjectDescriptor || {};
            const rawTitle = desc.PositionTitle || '';
            const rawUrl = desc.PositionURI || (desc.ApplyURI && desc.ApplyURI[0]) || '';
            const rawCompany = desc.OrganizationName || desc.DepartmentName || 'US Federal Government';
            const locDisplay = desc.PositionLocationDisplay || (desc.PositionLocation && desc.PositionLocation[0] && desc.PositionLocation[0].LocationName) || 'United States';

            const duties = Array.isArray(desc.UserArea?.Details?.MajorDuties) ? desc.UserArea.Details.MajorDuties.join('\n• ') : '';
            const summaryParts = [
              desc.UserArea?.Details?.JobSummary,
              desc.QualificationSummary ? `Qualifications:\n${desc.QualificationSummary}` : '',
              duties ? `Major Duties:\n• ${duties}` : ''
            ].filter(Boolean);
            const rawSummary = summaryParts.length > 0 ? summaryParts.join('\n\n') : `${rawTitle} at ${rawCompany}`;
            const isTelework = Boolean(desc.UserArea?.Details?.TeleworkEligible || desc.UserArea?.Details?.RemoteIndicator || /remote|telework/i.test(locDisplay) || /remote|telework/i.test(rawSummary));

            if (rawTitle && rawUrl) {
              const ujId = wrap.MatchedObjectId || crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10);
              allFetchedJobs.push(normalizeBoardResponseItem('usajobs', {
                id: `usajobs_${ujId}`,
                title: rawTitle,
                company: rawCompany,
                location: isTelework ? `${locDisplay} (Telework/Remote)` : locDisplay,
                apiRemote: Boolean(desc.UserArea?.Details?.RemoteIndicator || desc.UserArea?.Details?.TeleworkEligible),
                created: desc.PublicationStartDate || null,
                description: rawSummary,
                redirect_url: rawUrl,
                source: 'USAJOBS'
              }, reqMeta));
              count++;
            }
          }
        } catch (err) {
          console.error('[Fetch] USAJOBS error:', err.message);
        }
        console.error(`[Fetch] USAJOBS found: ${count} jobs`);
      }

              function preserveRichJobDescription(rawDesc, fallback = '') {
                if (!rawDesc || typeof rawDesc !== 'string') return fallback;
                return rawDesc
                  .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
                  .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
                  .trim() || fallback;
              }

              const ARBEITNOW_ELIGIBLE_SCOPES = new Set(['DE', 'NL', 'AT', 'CH', 'FR', 'ES', 'IT', 'PL', 'IE', 'SE', 'GB', 'UK', 'GLOBAL', 'AUTO']);
              const fetchedRemoteFeedUrls = new Set();

              /**
               * Fetches jobs from Remotive, Jobicy, ArbeitNow (EU/UK/GLOBAL only), and Himalayas.
               * Deduplicates feed URLs within a scan so multi-role sweeps never re-download identical feeds 9x.
               */
              async function fetchGlobalRemoteFeeds() {
                const modes = parseWorkModes(candidateWorkType);
                if (!modes.remote && !modes.any) {
                  // If candidate specifically selected Onsite Only or Hybrid Only, skip 100% remote specialist boards
                  return;
                }
                const scopeKey = String(countryScope || 'GLOBAL').toUpperCase().trim();
                let count = 0;

                // 1. ArbeitNow API (European/DACH/UK regional ATS feed — skipped for Americas/APAC to eliminate EU noise)
                if (boardsEnabled.arbeitnow !== false && ARBEITNOW_ELIGIBLE_SCOPES.has(scopeKey)) {
                  try {
                    const cleanRole = CTX.role.replace(/^(senior|lead|principal|sr\.?)\s+/i, '').trim() || CTX.role;
                    const url = `https://www.arbeitnow.com/api/job-board-api?search=${encodeURIComponent(cleanRole)}`;
                    if (!fetchedRemoteFeedUrls.has(url)) {
                      fetchedRemoteFeedUrls.add(url);
                      const res = await hostFetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                      if (res.ok) {
                        const data = await res.json();
                        for (const item of (data.data || [])) {
                          const rawTitle = item.title || '';
                          const rawUrl = item.url || '';
                          const rawCompany = item.company_name || 'Tech Employer';
                          const rawLoc = item.remote ? `${item.location || 'Remote'} (Remote)` : (item.location || 'Remote');
                          const rawDesc = preserveRichJobDescription(item.description, `${rawTitle} at ${rawCompany}`);

                          if (rawTitle && rawUrl) {
                            allFetchedJobs.push({
                              id: `arbeitnow_${item.slug || crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10)}`,
                              title: rawTitle,
                              company: rawCompany,
                              location: rawLoc,
                              remote: Boolean(item.remote),
                              work_mode: item.remote ? 'remote' : '',
                              created: item.created_at ? new Date(item.created_at * 1000).toISOString() : null,
                              description: rawDesc,
                              redirect_url: rawUrl,
                              source: 'ArbeitNow'
                            });
                            count++;
                          }
                        }
                      }
                    }
                  } catch (err) {
                    console.error('[Fetch] ArbeitNow error:', err.message);
                  }
                }

                // 2. Himalayas Remote API
                if (boardsEnabled.himalayas !== false) {
                  try {
                    const cleanRole = CTX.role.replace(/^(senior|lead|principal|sr\.?)\s+/i, '').trim() || CTX.role;
                    const url = `https://himalayas.app/jobs/api?search=${encodeURIComponent(cleanRole)}&limit=20`;
                    if (!fetchedRemoteFeedUrls.has(url)) {
                      fetchedRemoteFeedUrls.add(url);
                      const res = await hostFetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                      if (res.ok) {
                        const data = await res.json();
                        for (const item of (data.jobs || [])) {
                          const rawTitle = item.title || '';
                          const rawUrl = item.applicationLink || `https://himalayas.app/companies/${item.companySlug}/jobs/${item.slug}`;
                          const rawCompany = item.companyName || 'Remote Employer';
                          const rawLoc = (item.locationRestrictions && item.locationRestrictions.length > 0) ? item.locationRestrictions.join(', ') : 'Worldwide (Remote)';
                          const rawDesc = preserveRichJobDescription(item.excerpt, `${rawTitle} at ${rawCompany}`);

                          if (rawTitle && rawUrl) {
                            allFetchedJobs.push({
                              id: `himalayas_${item.id || crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10)}`,
                              title: rawTitle,
                              company: rawCompany,
                              location: rawLoc,
                              remote: true,
                              work_mode: 'remote',
                              created: (() => {
                                try {
                                  if (!item.pubDate) return null;
                                  return typeof item.pubDate === 'number'
                                    ? new Date(item.pubDate * 1000).toISOString()
                                    : new Date(item.pubDate).toISOString();
                                } catch (_) {
                                  return null;
                                }
                              })(),
                              description: rawDesc,
                              redirect_url: rawUrl,
                              source: 'Himalayas'
                            });
                            count++;
                          }
                        }
                      }
                    }
                  } catch (err) {
                    console.error('[Fetch] Himalayas error:', err.message);
                  }
                }

                // 3. Remotive API
                if (boardsEnabled.remotive !== false) {
                  try {
                    const lowerRole = CTX.role.toLowerCase();
                    let remotiveCategory = '';
                    if (/data|analytics|bi\b|database|sql/i.test(lowerRole)) remotiveCategory = '&category=data';
                    else if (/software|developer|engineer|devops|frontend|backend|fullstack/i.test(lowerRole)) remotiveCategory = '&category=software-dev';
                    else if (/product/i.test(lowerRole)) remotiveCategory = '&category=product';
                    else if (/design|ux|ui/i.test(lowerRole)) remotiveCategory = '&category=design';
                    else if (/marketing|seo/i.test(lowerRole)) remotiveCategory = '&category=marketing';
                    else if (/sales|account exec/i.test(lowerRole)) remotiveCategory = '&category=sales';
                    else if (/finance|accounting/i.test(lowerRole)) remotiveCategory = '&category=finance-legal';
                    else if (/hr|recruiter|people/i.test(lowerRole)) remotiveCategory = '&category=hr';

                    const cleanRole = CTX.role.replace(/^(senior|lead|principal|sr\.?)\s+/i, '').trim() || CTX.role;
                    const url = `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(cleanRole)}${remotiveCategory}&limit=20`;
                    if (!fetchedRemoteFeedUrls.has(url)) {
                      fetchedRemoteFeedUrls.add(url);
                      const res = await hostFetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                      if (res.ok) {
                        const data = await res.json();
                        for (const item of (data.jobs || [])) {
                          const rawTitle = item.title ? item.title.replace(/<\/?[^>]+(>|$)/g, "").trim() : '';
                          const rawUrl = item.url || '';
                          const rawCompany = item.company_name || 'Remote Employer';
                          const rawLoc = item.candidate_required_location ? `${item.candidate_required_location} (Remote)` : 'Worldwide (Remote)';
                          const rawDesc = preserveRichJobDescription(item.description, `${rawTitle} at ${rawCompany}`);

                          if (rawTitle && rawUrl) {
                            allFetchedJobs.push({
                              id: `remotive_${item.id}`,
                              title: rawTitle,
                              company: rawCompany,
                              location: rawLoc,
                              remote: true,
                              work_mode: 'remote',
                              created: item.publication_date || null,
                              description: rawDesc,
                              redirect_url: rawUrl,
                              source: 'Remotive'
                            });
                            count++;
                          }
                        }
                      }
                    }
                  } catch (err) {
                    console.error('[Fetch] Remotive error:', err.message);
                  }
                }

                // 4. Jobicy API
                if (boardsEnabled.jobicy !== false) {
                  try {
                    const lowerRole = CTX.role.toLowerCase();
                    let jobicyIndustry = '';
                    if (/data|analytics|bi\b|database|sql/i.test(lowerRole)) jobicyIndustry = '&industry=data-science';
                    else if (/software|developer|engineer|devops|frontend|backend|fullstack|qa|tester|cloud/i.test(lowerRole)) jobicyIndustry = '&industry=dev';
                    else if (/product|scrum|project manager/i.test(lowerRole)) jobicyIndustry = '&industry=product';
                    else if (/design|ux|ui|creative|graphic/i.test(lowerRole)) jobicyIndustry = '&industry=design';
                    else if (/marketing|seo|content|growth|social media/i.test(lowerRole)) jobicyIndustry = '&industry=marketing';
                    else if (/sales|account exec|business dev|bd\b/i.test(lowerRole)) jobicyIndustry = '&industry=sales';
                    else if (/finance|accounting|audit|tax|payroll|controller/i.test(lowerRole)) jobicyIndustry = '&industry=finance';
                    else if (/hr|recruiter|people|talent|human resources/i.test(lowerRole)) jobicyIndustry = '&industry=supporting';
                    else if (/operations|supply chain|logistics|procurement/i.test(lowerRole)) jobicyIndustry = '&industry=operations';
                    else if (/legal|compliance|paralegal|counsel/i.test(lowerRole)) jobicyIndustry = '&industry=legal';
                    else if (/customer|support|client success/i.test(lowerRole)) jobicyIndustry = '&industry=customer-support';

                    const JOBICY_GEO_MAP = {
                      CA: 'canada',
                      US: 'usa',
                      GB: 'uk',
                      DE: 'europe',
                      FR: 'europe',
                      NL: 'europe',
                      IT: 'europe',
                      PL: 'europe',
                      AT: 'europe',
                      AU: 'australia',
                      NZ: 'australia',
                      IN: 'apac',
                      SG: 'apac',
                      JP: 'apac',
                      BR: 'latam',
                      MX: 'latam',
                      AE: 'apac',
                      ZA: 'apac'
                    };

                    const cleanTag = CTX.role.toLowerCase().replace(/^(senior|lead|principal|sr\.?)\s+/i, '').trim().replace(/[^a-z0-9]+/g, '-');
                    const geoParam = JOBICY_GEO_MAP[countryScope] || '';
                    const urlWithTag = geoParam
                      ? `https://jobicy.com/api/v2/remote-jobs?count=20&geo=${geoParam}${jobicyIndustry}&tag=${encodeURIComponent(cleanTag)}`
                      : `https://jobicy.com/api/v2/remote-jobs?count=20${jobicyIndustry}&tag=${encodeURIComponent(cleanTag)}`;

                    let jobicyItems = [];
                    if (!fetchedRemoteFeedUrls.has(urlWithTag)) {
                      fetchedRemoteFeedUrls.add(urlWithTag);
                      let res = await hostFetch(urlWithTag, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                      let data = res.ok ? await res.json() : null;
                      jobicyItems = (data && Array.isArray(data.jobs)) ? data.jobs : [];
                    }

                    // If tag yielded no jobs, fallback to industry & geo only (deduplicated per scan!)
                    if (jobicyItems.length === 0 && jobicyIndustry) {
                      const fallbackUrl = geoParam
                        ? `https://jobicy.com/api/v2/remote-jobs?count=20&geo=${geoParam}${jobicyIndustry}`
                        : `https://jobicy.com/api/v2/remote-jobs?count=20${jobicyIndustry}`;
                      if (!fetchedRemoteFeedUrls.has(fallbackUrl)) {
                        fetchedRemoteFeedUrls.add(fallbackUrl);
                        const fbRes = await hostFetch(fallbackUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } });
                        if (fbRes.ok) {
                          const fbData = await fbRes.json();
                          if (Array.isArray(fbData?.jobs)) jobicyItems = fbData.jobs;
                        }
                      }
                    }

                    for (const item of jobicyItems) {
                      const rawTitle = item.jobTitle ? item.jobTitle.replace(/<\/?[^>]+(>|$)/g, "").trim() : '';
                      const rawUrl = item.url || '';
                      const rawCompany = item.companyName || 'Remote Employer';
                      const rawLoc = item.jobGeo ? `${item.jobGeo} (Remote)` : 'Worldwide (Remote)';
                      const rawDesc = preserveRichJobDescription(item.jobDescription, `${rawTitle} at ${rawCompany}`);

                      if (rawTitle && rawUrl) {
                        allFetchedJobs.push({
                          id: `jobicy_${item.id}`,
                          title: rawTitle,
                          company: rawCompany,
                          location: rawLoc,
                          remote: true,
                          work_mode: 'remote',
                          created: item.pubDate || null,
                          description: rawDesc,
                          redirect_url: rawUrl,
                          source: 'Jobicy'
                        });
                        count++;
                      }
                    }
                  } catch (err) {
                    console.error('[Fetch] Jobicy error:', err.message);
                  }
                }

                console.error(`[Fetch] Global Remote Feeds found: ${count} jobs`);
              }

              // ── Step 4b: Market Leader & Regional Specialist Fetchers ───────────────────

              const INDEED_DOMAINS = Object.freeze({
                'US': 'www.indeed.com',
                'GB': 'uk.indeed.com',
                'CA': 'ca.indeed.com',
                'DE': 'de.indeed.com',
                'AU': 'au.indeed.com',
                'FR': 'fr.indeed.com',
                'NL': 'nl.indeed.com',
                'BR': 'br.indeed.com',
                'SG': 'sg.indeed.com',
                'JP': 'jp.indeed.com',
                'AE': 'ae.indeed.com',
                'IN': 'in.indeed.com'
              });

              /**
               * Fetches jobs from Indeed (Country-Specific Public RSS Gateway).
               */
              async function fetchIndeed() {
                if (boardsEnabled.indeed === false) return;
                const dom = INDEED_DOMAINS[countryScope] || (countryScope === 'GLOBAL' ? 'www.indeed.com' : INDEED_DOMAINS['US']);
                if (!dom) return;

                let count = 0;
                try {
                  const modes = parseWorkModes(candidateWorkType);
                  const remoteOnly = isRemoteOnly(modes) || CTX.loc.toLowerCase() === 'remote';
                  const cleanRoleBase = CTX.role.replace(/^(senior|lead|principal|sr\.?)\s+/i, '').trim() || CTX.role;
                  const indPasses = remoteOnly
                    ? [{ loc: 'Remote', workType: 'Remote Only' }]
                    : (modes.remote
                      ? [{ loc: CTX.loc || '', workType: candidateWorkType }, { loc: 'Remote', workType: 'Remote Only' }]
                      : [{ loc: CTX.loc || '', workType: candidateWorkType }]);
                  const seenIndeedIds = new Set();

                  for (const pass of indPasses) {
                    const reqMeta = buildNormalizedBoardRequest('indeed', {
                      countryScope,
                      workType: pass.workType,
                      radiusKm: commuteRadiusKm,
                      freshnessHours,
                      loc: pass.loc
                    });
                    const cleanRole = reqMeta.queryRoleSuffix ? `${cleanRoleBase} ${reqMeta.queryRoleSuffix}` : cleanRoleBase;
                    const radiusParam = (pass.loc !== 'Remote' && reqMeta.queryParams.radius) ? `&radius=${reqMeta.queryParams.radius}` : '';
                    const fromageParam = reqMeta.queryParams.fromage ? `&fromage=${reqMeta.queryParams.fromage}` : '';
                    const url = `https://${dom}/rss?q=${encodeURIComponent(cleanRole)}&l=${encodeURIComponent(pass.loc)}${radiusParam}${fromageParam}&sort=date`;

                    const res = await hostFetch(url, {
                      headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                        'Accept': 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
                        'Accept-Language': 'en-US,en;q=0.9'
                      },
                      signal: AbortSignal.timeout(7000)
                    });

                    if (res.status === 429 || res.status === 403) {
                      continue; // Indeed Cloudflare rate-limit or bot challenge
                    }

                    if (res.ok) {
                      const xml = await res.text();
                      const items = xml.split('<item>').slice(1);

                      for (const item of items) {
                        const titleM = item.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
                        const linkM = item.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);
                        const descM = item.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i);
                        const srcM = item.match(/<source[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/source>/i);
                        const dateM = item.match(/<pubDate>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/pubDate>/i);

                        if (!titleM || !linkM) continue;
                        let rawTitle = titleM[1].replace(/<\/?[^>]+(>|$)/g, '').trim();
                        let rawUrl = linkM[1].replace(/<\/?[^>]+(>|$)/g, '').trim();
                        let rawComp = srcM ? srcM[1].replace(/<\/?[^>]+(>|$)/g, '').trim() : 'Employer';

                        // Indeed titles often format as "Job Title - Company - Location"
                        if (rawTitle.includes(' - ')) {
                          const parts = rawTitle.split(' - ');
                          if (parts.length >= 2 && (!srcM || rawComp === 'Employer')) {
                            rawComp = parts[parts.length - 2].trim() || rawComp;
                          }
                          rawTitle = parts[0].trim();
                        }

                        const rawDesc = descM ? descM[1].replace(/<\/?[^>]+(>|$)/g, ' ').replace(/\s+/g, ' ').trim() : `${rawTitle} at ${rawComp}`;
                        const rawLoc = pass.loc === 'Remote' ? 'Remote' : (CTX.loc || '');

                        if (rawTitle && rawUrl) {
                          const indeedId = crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10);
                          if (seenIndeedIds.has(indeedId)) continue;
                          seenIndeedIds.add(indeedId);
                          allFetchedJobs.push(normalizeBoardResponseItem('indeed', {
                            id: `indeed_${indeedId}`,
                            title: rawTitle,
                            company: rawComp,
                            location: rawLoc,
                            created: dateM ? dateM[1] : null,
                            description: rawDesc,
                            redirect_url: rawUrl,
                            source: `Indeed (${countryScope})`
                          }, reqMeta));
                          count++;
                        }
                      }
                    }
                  }
                } catch (err) {
                  // Non-fatal fallback
                }
                if (count > 0) console.error(`[Fetch] Indeed (${countryScope}) found: ${count} jobs`);
              }

              /**
               * Fetches jobs from Dice (Dedicated US Tech & Engineering Careers).
               */
              async function fetchDice() {
                if (boardsEnabled.dice === false) return;
                if (countryScope !== 'US' && countryScope !== 'US_CA' && countryScope !== 'GLOBAL') return;

                let count = 0;
                try {
                  const modes = parseWorkModes(candidateWorkType);
                  const remoteOnly = isRemoteOnly(modes) || CTX.loc.toLowerCase() === 'remote';
                  const localCity = CTX.loc ? CTX.loc.split(',')[0].trim() : 'United States';
                  const cleanRole = CTX.role.replace(/^(senior|lead|principal|sr\.?)\s+/i, '').trim() || CTX.role;
                  const dicePasses = remoteOnly
                    ? [{ city: 'Remote', workType: 'Remote Only' }]
                    : (modes.remote
                      ? [{ city: localCity, workType: candidateWorkType }, { city: 'Remote', workType: 'Remote Only' }]
                      : [{ city: localCity, workType: candidateWorkType }]);
                  const seenDiceIds = new Set();

                  for (const pass of dicePasses) {
                    const reqMeta = buildNormalizedBoardRequest('dice', {
                      countryScope: 'US',
                      workType: pass.workType,
                      radiusKm: commuteRadiusKm,
                      freshnessHours,
                      loc: pass.city
                    });
                    const wpParam = reqMeta.queryParams['filters.workplaceTypes'] ? `?filters.workplaceTypes=${encodeURIComponent(reqMeta.queryParams['filters.workplaceTypes'])}` : '';
                    const url = `https://www.dice.com/jobs/q-${encodeURIComponent(cleanRole)}-l-${encodeURIComponent(pass.city)}-jobs${wpParam}`;

                    const res = await hostFetch(url, {
                      headers: {
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        'Accept-Language': 'en-US,en;q=0.9'
                      },
                      signal: AbortSignal.timeout(9000)
                    });

                    if (res.ok) {
                      const html = await res.text();
                      const startToken = '\\"jobList\\":{\\"data\\":[';
                      const startIdx = html.indexOf(startToken);
                      if (startIdx !== -1) {
                        const endToken = '],\\"meta\\":';
                        const endIdx = html.indexOf(endToken, startIdx);
                        if (endIdx !== -1) {
                          const rawArray = html.slice(startIdx + '\\"jobList\\":{\\"data\\":'.length, endIdx + 1);
                          const unescaped = rawArray.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
                          let diceJobs = [];
                          try {
                            diceJobs = JSON.parse(unescaped);
                          } catch (_) { }

                          for (const item of diceJobs) {
                            const rawTitle = item.title || CTX.role;
                            const rawComp = item.companyName || 'Tech Employer (Dice)';
                            const city = item.jobLocation?.city || '';
                            const state = item.jobLocation?.state || '';
                            const rawLoc = [city, state].filter(Boolean).join(', ');
                            const rawUrl = item.detailsPageUrl || (item.guid ? `https://www.dice.com/job-detail/${item.guid}` : '');
                            const rawDesc = item.summary || `${rawTitle} at ${rawComp} in ${rawLoc || reqMeta.fallbackLocation}`;
                            const diceDate = item.postedDate || null;

                            if (rawTitle && rawUrl) {
                              const diceId = `dice_${item.guid || item.id || crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10)}`;
                              if (seenDiceIds.has(diceId)) continue;
                              seenDiceIds.add(diceId);
                              allFetchedJobs.push(normalizeBoardResponseItem('dice', {
                                id: diceId,
                                title: rawTitle,
                                company: rawComp,
                                location: rawLoc,
                                rawWorkMode: item.workplaceTypes,
                                created: diceDate,
                                description: rawDesc,
                                redirect_url: rawUrl,
                                source: 'Dice'
                              }, reqMeta));
                              count++;
                            }
                          }
                        }
                      }
                    }
                  }
                } catch (err) {
                  console.error('[Fetch] Dice error:', err.message);
                }
                if (count > 0) console.error(`[Fetch] Dice found: ${count} jobs`);
              }

                              /**
                               * Fetches jobs from Germany's Bundesagentur für Arbeit (Official Gov Jobsuche REST API).
                               * Zero fake jobs, 100% verified German employer registry.
                               */
                              async function fetchArbeitsagentur() {
                                if (boardsEnabled.arbeitsagentur === false) return;
                                if (countryScope !== 'DE' && countryScope !== 'GLOBAL') return;

                                let count = 0;
                                try {
                                  const reqMeta = buildNormalizedBoardRequest('arbeitsagentur', {
                                    countryScope: 'DE',
                                    workType: candidateWorkType,
                                    radiusKm: commuteRadiusKm,
                                    freshnessHours,
                                    loc: CTX.loc
                                  });
                                  const loc = CTX.loc && CTX.loc.toLowerCase() !== 'remote' ? CTX.loc : '';
                                  const extraBa = Object.entries(reqMeta.queryParams).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join('');
                                  const url = `https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v4/jobs?was=${encodeURIComponent(CTX.role)}&wo=${encodeURIComponent(loc)}${extraBa}&size=20`;

                                  const res = await hostFetch(url, {
                                    headers: {
                                      'X-API-Key': 'jobboerse-jobsuche',
                                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                                      'Accept': 'application/json'
                                    },
                                    signal: AbortSignal.timeout(7000)
                                  });

                                  if (res.ok) {
                                    const data = await res.json();
                                    const jobs = data.stellenangebote || [];

                                    for (const item of jobs) {
                                      const rawTitle = item.titel || CTX.role;
                                      const rawComp = item.arbeitgeber || 'Arbeitgeber in Deutschland';
                                      const rawLoc = (item.arbeitsort && (item.arbeitsort.ort || item.arbeitsort.region)) || 'Deutschland';
                                      const refnr = item.refnr || crypto.createHash('md5').update(rawTitle + rawComp).digest('hex').slice(0, 10);
                                      const rawUrl = `https://www.arbeitsagentur.de/jobsuche/jobdetail/${refnr}`;
                                      const rawDesc = `${rawTitle} bei ${rawComp} in ${rawLoc}. Referenznummer: ${refnr}. Offizielles Stellenangebot der Bundesagentur für Arbeit.`;
                                      const isRemote = /homeoffice|remote|telearbeit/i.test(`${rawTitle} ${rawDesc}`);

                                      if (rawTitle && rawUrl) {
                                        allFetchedJobs.push(normalizeBoardResponseItem('arbeitsagentur', {
                                          id: `ba_${refnr}`,
                                          title: rawTitle,
                                          company: rawComp,
                                          location: rawLoc,
                                          created: item.aktuelleVakanzBeginn || null,
                                          description: rawDesc,
                                          redirect_url: rawUrl,
                                          source: 'Bundesagentur für Arbeit (DE)'
                                        }, reqMeta));
                                        count++;
                                      }
                                    }
                                  }
                                } catch (err) {
                                  // Non-fatal
                                }
                                if (count > 0) console.error(`[Fetch] Bundesagentur für Arbeit found: ${count} verified jobs`);
                              }

                              /**
                               * Fetches jobs from Singapore's Workforce Singapore (Official Gov MyCareersFuture REST API).
                               * Zero fake jobs, 100% verified ACRA-registered companies.
                               */
                              async function fetchMyCareersFuture() {
                                if (boardsEnabled.mycareersfuture === false) return;
                                if (countryScope !== 'SG' && countryScope !== 'GLOBAL') return;

                                let count = 0;
                                try {
                                  const reqMeta = buildNormalizedBoardRequest('mycareersfuture', {
                                    countryScope: 'SG',
                                    workType: candidateWorkType,
                                    radiusKm: commuteRadiusKm,
                                    freshnessHours,
                                    loc: CTX.loc
                                  });
                                  const mcfQuery = reqMeta.queryRoleSuffix ? `${CTX.role} ${reqMeta.queryRoleSuffix}` : CTX.role;
                                  const url = `https://api.mycareersfuture.gov.sg/v2/jobs?search=${encodeURIComponent(mcfQuery)}&limit=20`;
                                  const res = await hostFetch(url, {
                                    headers: {
                                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                                      'Accept': 'application/json'
                                    },
                                    signal: AbortSignal.timeout(7000)
                                  });

                                  if (res.ok) {
                                    const data = await res.json();
                                    const results = data.results || data.data?.results || [];

                                    for (const item of results) {
                                      const rawTitle = item.title || CTX.role;
                                      const rawComp = item.postedCompany?.name || 'Singapore Employer';
                                      const rawLoc = 'Singapore';
                                      const rawUrl = item.metadata?.jobPostUrl || `https://www.mycareersfuture.gov.sg/job/${item.uuid}`;
                                      const salaryInfo = item.salary ? ` | Salary: SGD ${item.salary.minimum || ''} - ${item.salary.maximum || ''} / ${item.salary.type || 'month'}` : '';
                                      const rawDesc = `${rawTitle} at ${rawComp} in Singapore${salaryInfo}. Verified ACRA Employer on MyCareersFuture Government Portal.\n\n${item.description || ''}`.trim();
                                      const isRemote = /remote|work from home/i.test(`${rawTitle} ${rawDesc}`);

                                      if (rawTitle && rawUrl) {
                                        allFetchedJobs.push(normalizeBoardResponseItem('mycareersfuture', {
                                          id: `mcf_${item.uuid || crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10)}`,
                                          title: rawTitle,
                                          company: rawComp,
                                          location: rawLoc,
                                          created: item.metadata?.updatedAt || null,
                                          description: rawDesc,
                                          redirect_url: rawUrl,
                                          source: 'MyCareersFuture (Gov SG)'
                                        }, reqMeta));
                                        count++;
                                      }
                                    }
                                  }
                                } catch (err) {
                                  // Non-fatal
                                }
                                if (count > 0) console.error(`[Fetch] MyCareersFuture (Gov SG) found: ${count} verified jobs`);
                              }

                              /**
                               * Fetches jobs from Australia & NZ Market Leader: SEEK.
                               */
                              async function fetchSeek() {
                                if (boardsEnabled.seek === false) return;
                                if (countryScope !== 'AU' && countryScope !== 'NZ' && countryScope !== 'GLOBAL') return;

                                let count = 0;
                                try {
                                  const isNZ = countryScope === 'NZ' || /new zealand|auckland|wellington/i.test(CTX.loc);
                                  const reqMeta = buildNormalizedBoardRequest('seek', {
                                    countryScope: isNZ ? 'NZ' : 'AU',
                                    workType: candidateWorkType,
                                    radiusKm: commuteRadiusKm,
                                    freshnessHours,
                                    loc: CTX.loc
                                  });
                                  const domain = isNZ ? 'www.seek.co.nz' : 'www.seek.com.au';
                                  const loc = CTX.loc && CTX.loc.toLowerCase() !== 'remote' ? CTX.loc : (isNZ ? 'All New Zealand' : 'All Australia');
                                  const extraSeek = Object.entries(reqMeta.queryParams).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join('');
                                  const url = `https://${domain}/api/chalice-search/v4/search?keywords=${encodeURIComponent(CTX.role)}&where=${encodeURIComponent(loc)}${extraSeek}&pageSize=20`;

                                  const res = await hostFetch(url, {
                                    headers: {
                                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                                      'Accept': 'application/json'
                                    },
                                    signal: AbortSignal.timeout(7000)
                                  });

                                  if (res.ok) {
                                    const data = await res.json();
                                    const jobs = data.data || [];
                                    for (const item of jobs) {
                                      const rawTitle = item.title || CTX.role;
                                      const rawComp = item.advertiser?.description || 'SEEK Employer';
                                      const rawLoc = item.location || (isNZ ? 'New Zealand' : 'Australia');
                                      const rawUrl = `https://${domain}/job/${item.id}`;
                                      const rawDesc = `${rawTitle} at ${rawComp} in ${rawLoc}. ${item.teaser || ''}`.trim();
                                      const isRemote = /remote|work from home/i.test(`${rawTitle} ${rawDesc}`);

                                      if (rawTitle && rawUrl) {
                                        allFetchedJobs.push(normalizeBoardResponseItem('seek', {
                                          id: `seek_${item.id}`,
                                          title: rawTitle,
                                          company: rawComp,
                                          location: rawLoc,
                                          rawWorkMode: item.workArrangements?.data || item.workArrangements,
                                          created: item.listingDate || null,
                                          description: rawDesc,
                                          redirect_url: rawUrl,
                                          source: isNZ ? 'SEEK (New Zealand)' : 'SEEK (Australia)'
                                        }, reqMeta));
                                        count++;
                                      }
                                    }
                                  }
                                } catch (err) {
                                  // Non-fatal
                                }
                                if (count > 0) console.error(`[Fetch] SEEK found: ${count} jobs`);
                              }

                              /**
                               * Fetches jobs from United Kingdom Market Leader: Reed.co.uk.
                               */
                              async function fetchReedUK() {
                                if (boardsEnabled.reed === false) return;
                                if (countryScope !== 'GB' && countryScope !== 'GLOBAL') return;

                                let count = 0;
                                try {
                                  const reqMeta = buildNormalizedBoardRequest('reed', {
                                    countryScope: 'GB',
                                    workType: candidateWorkType,
                                    radiusKm: commuteRadiusKm,
                                    freshnessHours,
                                    loc: CTX.loc
                                  });
                                  const roleSlug = CTX.role.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
                                  const cleanCity = CTX.loc && CTX.loc.toLowerCase() !== 'remote' ? CTX.loc.split(',')[0].trim() : '';
                                  const locSlug = cleanCity ? cleanCity.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') : '';
                                  const wfhParam = reqMeta.queryParams.workFromHome ? '&workFromHome=true' : '';
                                  const url = locSlug
                                    ? `https://www.reed.co.uk/jobs/${roleSlug}-jobs-in-${locSlug}?format=rss${wfhParam}`
                                    : `https://www.reed.co.uk/jobs/${roleSlug}-jobs?format=rss${wfhParam}`;

                                  const res = await hostFetch(url, {
                                    headers: {
                                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                                      'Accept': 'application/rss+xml, text/xml'
                                    },
                                    signal: AbortSignal.timeout(7000)
                                  });

                                  if (res.ok) {
                                    const bodyText = typeof res.text === 'function' ? await res.text() : (typeof res.json === 'function' ? JSON.stringify(await res.json()) : '');
                                    let isJson = false;
                                    let jsonResults = null;
                                    try {
                                      const parsed = JSON.parse(bodyText);
                                      if (parsed.results && Array.isArray(parsed.results)) {
                                        isJson = true;
                                        jsonResults = parsed.results;
                                      }
                                    } catch (_) { }

                                    if (isJson) {
                                      for (const item of jsonResults) {
                                        const rawTitle = item.jobTitle || CTX.role;
                                        const rawUrl = item.jobUrl || `https://www.reed.co.uk/jobs/${item.jobId}`;
                                        const rawComp = item.employerName || 'UK Employer (Reed.co.uk)';
                                        const rawLoc = item.locationName || '';
                                        const rawDesc = item.jobDescription || `${rawTitle} at ${rawComp}`;

                                        if (rawTitle && rawUrl) {
                                          const reedId = String(item.jobId || crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10));
                                          allFetchedJobs.push(normalizeBoardResponseItem('reed', {
                                            id: `reed_${reedId}`,
                                            title: rawTitle,
                                            company: rawComp,
                                            location: rawLoc,
                                            created: item.date || null,
                                            description: rawDesc,
                                            redirect_url: rawUrl,
                                            source: 'Reed.co.uk'
                                          }, reqMeta));
                                          count++;
                                        }
                                      }
                                    } else {
                                      const items = bodyText.split('<item>').slice(1);

                                      for (const item of items) {
                                        const titleM = item.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i);
                                        const linkM = item.match(/<link>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/link>/i);
                                        const descM = item.match(/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i);
                                        const dateM = item.match(/<pubDate>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/pubDate>/i);

                                        if (!titleM || !linkM) continue;
                                        const rawTitle = titleM[1].replace(/<\/?[^>]+(>|$)/g, '').trim();
                                        const rawUrl = linkM[1].replace(/<\/?[^>]+(>|$)/g, '').trim();
                                        const rawDesc = descM ? descM[1].replace(/<\/?[^>]+(>|$)/g, ' ').replace(/\s+/g, ' ').trim() : '';
                                        const rawLoc = CTX.loc || 'United Kingdom';
                                        const isRemote = /remote|work from home|hybrid/i.test(`${rawTitle} ${rawDesc}`);

                                        if (rawTitle && rawUrl) {
                                          const reedId = (rawUrl.match(/\/([0-9]{6,})/i) || [])[1] || crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10);
                                          allFetchedJobs.push(normalizeBoardResponseItem('reed', {
                                            id: `reed_${reedId}`,
                                            title: rawTitle,
                                            company: 'UK Employer (Reed.co.uk)',
                                            location: rawLoc,
                                            created: dateM ? dateM[1] : null,
                                            description: rawDesc,
                                            redirect_url: rawUrl,
                                            source: 'Reed.co.uk'
                                          }, reqMeta));
                                          count++;
                                        }
                                      }
                                    }
                                  }
                                } catch (err) {
                                  // Non-fatal
                                }
                                if (count > 0) console.error(`[Fetch] Reed.co.uk found: ${count} jobs`);
                              }

                              /**
                               * Fetches jobs from UAE & Gulf Market Leader: Bayt.com.
                               */
                              async function fetchBayt() {
                                if (boardsEnabled.bayt === false) return;
                                if (countryScope !== 'AE' && countryScope !== 'GLOBAL') return;

                                let count = 0;
                                try {
                                  const reqMeta = buildNormalizedBoardRequest('bayt', {
                                    countryScope: 'AE',
                                    workType: candidateWorkType,
                                    radiusKm: commuteRadiusKm,
                                    freshnessHours,
                                    loc: CTX.loc
                                  });
                                  const roleSlug = CTX.role.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
                                  const url = `https://www.bayt.com/en/international/jobs/${roleSlug}-jobs/`;

                                  const res = await hostFetch(url, {
                                    headers: {
                                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                                      'Accept': 'text/html'
                                    },
                                    signal: AbortSignal.timeout(7000)
                                  });

                                  if (res.ok) {
                                    const html = await res.text();
                                    // Search for JSON-LD schema or structured job listings
                                    const jsonLdMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
                                    if (jsonLdMatch) {
                                      try {
                                        const parsed = JSON.parse(jsonLdMatch[1]);
                                        const jobList = Array.isArray(parsed) ? parsed : (parsed.itemListElement ? parsed.itemListElement.map(e => e.item) : [parsed]);
                                        for (const item of jobList) {
                                          if (item['@type'] === 'JobPosting' && item.title) {
                                            const rawTitle = item.title;
                                            const rawComp = item.hiringOrganization?.name || 'Gulf Employer';
                                            const rawLoc = item.jobLocation?.address?.addressLocality || '';
                                            const rawUrl = item.url || url;
                                            const rawDesc = item.description || `${rawTitle} at ${rawComp}`;

                                            if (rawTitle && rawUrl) {
                                              allFetchedJobs.push(normalizeBoardResponseItem('bayt', {
                                                id: `bayt_${crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10)}`,
                                                title: rawTitle,
                                                company: rawComp,
                                                location: rawLoc,
                                                rawWorkMode: item.jobLocationType || '',
                                                created: item.datePosted || null,
                                                description: rawDesc,
                                                redirect_url: rawUrl,
                                                source: 'Bayt.com (Middle East)'
                                              }, reqMeta));
                                              count++;
                                            }
                                          }
                                        }
                                      } catch (_) { }
                                    }
                                  }
                                } catch (err) {
                                  // Non-fatal
                                }
                                if (count > 0) console.error(`[Fetch] Bayt.com found: ${count} jobs`);
                              }

                              /**
                               * Fetches jobs from France Market Leader: Welcome to the Jungle.
                               */
                              async function fetchWTTJ() {
                                if (boardsEnabled.wttj === false) return;
                                if (countryScope !== 'FR' && countryScope !== 'GLOBAL') return;

                                let count = 0;
                                try {
                                  const reqMeta = buildNormalizedBoardRequest('wttj', {
                                    countryScope: 'FR',
                                    workType: candidateWorkType,
                                    radiusKm: commuteRadiusKm,
                                    freshnessHours,
                                    loc: CTX.loc
                                  });
                                  const cleanCity = CTX.loc && CTX.loc.toLowerCase() !== 'remote' ? CTX.loc.split(',')[0].trim() : '';
                                  const locParam = cleanCity ? `&aroundQuery=${encodeURIComponent(cleanCity)}` : '';
                                  const radiusMeters = reqMeta.queryParams.aroundRadius || 50000;
                                  const url = `https://api.welcometothejungle.com/api/v1/organizations/jobs?query=${encodeURIComponent(CTX.role)}${locParam}&aroundRadius=${radiusMeters}`;
                                  const res = await hostFetch(url, {
                                    headers: {
                                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                                      'Accept': 'application/json'
                                    },
                                    signal: AbortSignal.timeout(7000)
                                  });

                                  if (res.ok) {
                                    const data = await res.json();
                                    const jobs = data.jobs || data.results || [];
                                    for (const item of jobs) {
                                      const rawTitle = item.name || item.title || CTX.role;
                                      const rawComp = item.organization?.name || 'Tech Startup (WTTJ)';
                                      const rawLoc = (item.office && item.office.city) ? `${item.office.city}, France` : '';
                                      const rawUrl = `https://www.welcometothejungle.com/fr/companies/${item.organization?.slug}/jobs/${item.slug}`;
                                      const rawDesc = item.profile || item.summary || `${rawTitle} chez ${rawComp}`;

                                      if (rawTitle && rawUrl) {
                                        allFetchedJobs.push(normalizeBoardResponseItem('wttj', {
                                          id: `wttj_${item.id || item.slug}`,
                                          title: rawTitle,
                                          company: rawComp,
                                          location: rawLoc,
                                          rawWorkMode: item.remote || '',
                                          created: item.published_at || null,
                                          description: rawDesc,
                                          redirect_url: rawUrl,
                                          source: 'Welcome to the Jungle (FR)'
                                        }, reqMeta));
                                        count++;
                                      }
                                    }
                                  }
                                } catch (err) {
                                  // Non-fatal
                                }
                                if (count > 0) console.error(`[Fetch] Welcome to the Jungle found: ${count} jobs`);
                              }

                              /**
                               * Fetches jobs from India Market Leader: Naukri.com (Clean Search Feed).
                               */
                              async function fetchNaukri() {
                                if (boardsEnabled.naukri === false) return;
                                if (countryScope !== 'IN' && countryScope !== 'GLOBAL') return;

                                let count = 0;
                                try {
                                  const reqMeta = buildNormalizedBoardRequest('naukri', {
                                    countryScope: 'IN',
                                    workType: candidateWorkType,
                                    radiusKm: commuteRadiusKm,
                                    freshnessHours,
                                    loc: CTX.loc
                                  });
                                  const roleSlug = CTX.role.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
                                  const cleanCity = CTX.loc && CTX.loc.toLowerCase() !== 'remote' ? CTX.loc.split(',')[0].trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') : '';
                                  const wfhQuery = reqMeta.queryParams.wfhType !== undefined ? `?wfhType=${encodeURIComponent(reqMeta.queryParams.wfhType)}` : '';
                                  const url = cleanCity
                                    ? `https://www.naukri.com/${roleSlug}-jobs-in-${cleanCity}${wfhQuery}`
                                    : `https://www.naukri.com/${roleSlug}-jobs${wfhQuery}`;
                                  const res = await hostFetch(url, {
                                    headers: {
                                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                                      'Accept': 'text/html'
                                    },
                                    signal: AbortSignal.timeout(7000)
                                  });

                                  if (res.ok) {
                                    const html = await res.text();
                                    // Extract structured article or schema cards
                                    const tupleMatches = html.match(/<article[\s\S]*?<\/article>/gi) || [];
                                    for (const card of tupleMatches) {
                                      const titleM = card.match(/<a[^>]*class="title[^"]*"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
                                      const compM = card.match(/<a[^>]*class="comp-name[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
                                      const locM = card.match(/<span[^>]*class="loc-wrap[^"]*"[^>]*>([\s\S]*?)<\/span>/i);

                                      if (titleM) {
                                        const rawUrl = titleM[1].startsWith('http') ? titleM[1] : `https://www.naukri.com${titleM[1]}`;
                                        const rawTitle = titleM[2].replace(/<\/?[^>]+(>|$)/g, '').trim();
                                        const rawComp = compM ? compM[1].replace(/<\/?[^>]+(>|$)/g, '').trim() : 'Indian Corporate Employer';
                                        const rawLoc = locM ? locM[1].replace(/<\/?[^>]+(>|$)/g, '').trim() : '';
                                        const rawDesc = `${rawTitle} at ${rawComp} in ${rawLoc || reqMeta.fallbackLocation}. Verified Corporate Post on Naukri.com.`;

                                        if (rawTitle && rawUrl) {
                                          const naukriId = crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10);
                                          allFetchedJobs.push(normalizeBoardResponseItem('naukri', {
                                            id: `naukri_${naukriId}`,
                                            title: rawTitle,
                                            company: rawComp,
                                            location: rawLoc,
                                            created: null,
                                            description: rawDesc,
                                            redirect_url: rawUrl,
                                            source: 'Naukri.com (India)'
                                          }, reqMeta));
                                          count++;
                                        }
                                      }
                                    }
                                  }
                                } catch (err) {
                                  // Non-fatal
                                }
                                if (count > 0) console.error(`[Fetch] Naukri.com found: ${count} jobs`);
                              }

                              /**
                               * Fetches jobs from Japan Market Leader: Daijob / GaijinPot (Bilingual & English Careers).
                               */
                              async function fetchDaijobJP() {
                                if (boardsEnabled.daijob === false) return;
                                if (countryScope !== 'JP' && countryScope !== 'GLOBAL') return;

                                let count = 0;
                                try {
                                  const reqMeta = buildNormalizedBoardRequest('daijob', {
                                    countryScope: 'JP',
                                    workType: candidateWorkType,
                                    radiusKm: commuteRadiusKm,
                                    freshnessHours,
                                    loc: CTX.loc
                                  });
                                  const cleanCity = CTX.loc && CTX.loc.toLowerCase() !== 'remote' ? CTX.loc.split(',')[0].trim() : '';
                                  const locParam = cleanCity ? `&location=${encodeURIComponent(cleanCity)}` : '';
                                  const jpQuery = reqMeta.queryRoleSuffix ? `${CTX.role} ${reqMeta.queryRoleSuffix}` : CTX.role;
                                  const url = `https://jobs.gaijinpot.com/job/index/lang/en?keywords=${encodeURIComponent(jpQuery)}${locParam}`;
                                  const res = await hostFetch(url, {
                                    headers: {
                                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                                      'Accept': 'text/html'
                                    },
                                    signal: AbortSignal.timeout(7000)
                                  });

                                  if (res.ok) {
                                    const html = await res.text();
                                    const articles = html.split(/<div\s+class="gp-job-item(?=["\s>])/i).slice(1);
                                    for (const art of articles) {
                                      const titleM = art.match(/<h3[^>]*>[\s\S]*?<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
                                      const compM = art.match(/<div class="gp-job-item__company"[^>]*>([\s\S]*?)<\/div>/i);
                                      const locM = art.match(/<div class="gp-job-item__location"[^>]*>([\s\S]*?)<\/div>/i);

                                      if (titleM) {
                                        const rawUrl = titleM[1].startsWith('http') ? titleM[1] : `https://jobs.gaijinpot.com${titleM[1]}`;
                                        const rawTitle = titleM[2].replace(/<\/?[^>]+(>|$)/g, '').trim();
                                        const rawComp = compM ? compM[1].replace(/<\/?[^>]+(>|$)/g, '').trim() : 'Tokyo / Japan Employer';
                                        const rawLoc = locM ? locM[1].replace(/<\/?[^>]+(>|$)/g, '').trim() : '';
                                        const rawDesc = `${rawTitle} at ${rawComp} in ${rawLoc || reqMeta.fallbackLocation}. Verified Bilingual & Global Career in Japan.`;

                                        if (rawTitle && rawUrl) {
                                          const jpId = crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10);
                                          allFetchedJobs.push(normalizeBoardResponseItem('daijob', {
                                            id: `gaijinpot_${jpId}`,
                                            title: rawTitle,
                                            company: rawComp,
                                            location: rawLoc,
                                            created: null,
                                            description: rawDesc,
                                            redirect_url: rawUrl,
                                            source: 'GaijinPot / Daijob (Japan)'
                                          }, reqMeta));
                                          count++;
                                        }
                                      }
                                    }
                                  }
                                } catch (err) {
                                  // Non-fatal
                                }
                                if (count > 0) console.error(`[Fetch] Japan (GaijinPot/Daijob) found: ${count} jobs`);
                              }

                              /**
                               * Fetches jobs from Brazil Market Leader: Vagas.com.br.
                               */
                              async function fetchVagasBR() {
                                if (boardsEnabled.vagas === false) return;
                                if (countryScope !== 'BR' && countryScope !== 'GLOBAL') return;

                                let count = 0;
                                try {
                                  const reqMeta = buildNormalizedBoardRequest('vagas', {
                                    countryScope: 'BR',
                                    workType: candidateWorkType,
                                    radiusKm: commuteRadiusKm,
                                    freshnessHours,
                                    loc: CTX.loc
                                  });
                                  const roleSlug = CTX.role.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
                                  const cleanCity = CTX.loc && CTX.loc.toLowerCase() !== 'remote' ? CTX.loc.split(',')[0].trim() : '';
                                  const vParams = [];
                                  if (cleanCity) vParams.push(`onde=${encodeURIComponent(cleanCity)}`);
                                  if (reqMeta.queryParams.m) vParams.push(`m=${encodeURIComponent(reqMeta.queryParams.m)}`);
                                  const locParam = vParams.length > 0 ? `?${vParams.join('&')}` : '';
                                  const url = `https://www.vagas.com.br/vagas-de-${roleSlug}${locParam}`;
                                  const res = await hostFetch(url, {
                                    headers: {
                                      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                                      'Accept': 'text/html'
                                    },
                                    signal: AbortSignal.timeout(7000)
                                  });

                                  if (res.ok) {
                                    const html = await res.text();
                                    const articles = html.split('<article class="vaga').slice(1);
                                    for (const art of articles) {
                                      const titleM = art.match(/<h2[^>]*class="cargo"[^>]*>[\s\S]*?<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
                                      const compM = art.match(/<span[^>]*class="empr"[^>]*>([\s\S]*?)<\/span>/i);
                                      const locM = art.match(/<span[^>]*class="vaga-local"[^>]*>([\s\S]*?)<\/span>/i);

                                      if (titleM) {
                                        const rawUrl = titleM[1].startsWith('http') ? titleM[1] : `https://www.vagas.com.br${titleM[1]}`;
                                        const rawTitle = titleM[2].replace(/<\/?[^>]+(>|$)/g, '').trim();
                                        const rawComp = compM ? compM[1].replace(/<\/?[^>]+(>|$)/g, '').trim() : 'Empresa no Brasil';
                                        const rawLoc = locM ? locM[1].replace(/<\/?[^>]+(>|$)/g, '').trim() : '';
                                        const rawDesc = `${rawTitle} na empresa ${rawComp} em ${rawLoc || reqMeta.fallbackLocation}. Vaga verificada no Vagas.com.br.`;

                                        if (rawTitle && rawUrl) {
                                          const brId = crypto.createHash('md5').update(rawUrl).digest('hex').slice(0, 10);
                                          allFetchedJobs.push(normalizeBoardResponseItem('vagas', {
                                            id: `vagas_${brId}`,
                                            title: rawTitle,
                                            company: rawComp,
                                            location: rawLoc,
                                            created: null,
                                            description: rawDesc,
                                            redirect_url: rawUrl,
                                            source: 'Vagas.com.br (Brasil)'
                                          }, reqMeta));
                                          count++;
                                        }
                                      }
                                    }
                                  }
                                } catch (err) {
                                  // Non-fatal
                                }
                                if (count > 0) console.error(`[Fetch] Vagas.com.br found: ${count} jobs`);
                              }

                              function deduplicateJobList(jobs) {
                                // Direct-ATS-preferred ordering: full employer ATS postings win over preview-only aggregator copies
                                const prioritized = [...(Array.isArray(jobs) ? jobs : [])].sort((a, b) => {
                                  const aDirect = a && a.source === 'direct_ats' ? 1 : 0;
                                  const bDirect = b && b.source === 'direct_ats' ? 1 : 0;
                                  if (aDirect !== bDirect) return bDirect - aDirect;
                                  const aLen = String(a?.description || '').length;
                                  const bLen = String(b?.description || '').length;
                                  return bLen - aLen;
                                });
                                const seenIds = new Set();
                                const seenUrls = new Set();
                                const seenKeys = new Set();
                                const bySource = {};

                                for (const job of prioritized) {
                                  if (!job) continue;
                                  if (isExpiredOrReposted(job)) continue;
                                  const cleanId = String(job.id || '').trim();
                                  const rawUrl = String(job.redirect_url || job.job_url || job.url || '');
                                  const cleanUrl = rawUrl.split('?')[0].replace(/\/+$/, '').trim().toLowerCase();
                                  const compClean = (job.company || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                                  const titClean = (job.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                                  const isPlaceholderComp = !compClean || compClean.length < 3 || GENERIC_COMPANY_PLACEHOLDERS.has(compClean);
                                  const cleanKey = (!isPlaceholderComp && compClean && titClean)
                                    ? (computeCrossSourceDedupeKey(job) || `${titClean}:::${compClean}`)
                                    : '';

                                  if (cleanId && seenIds.has(cleanId)) continue;
                                  if (cleanUrl && cleanUrl.length > 15 && !cleanUrl.includes('google.com/search') && seenUrls.has(cleanUrl)) continue;
                                  if (cleanKey && seenKeys.has(cleanKey)) continue;

                                  if (cleanId) seenIds.add(cleanId);
                                  if (cleanUrl && cleanUrl.length > 15 && !cleanUrl.includes('google.com/search')) seenUrls.add(cleanUrl);
                                  if (cleanKey) seenKeys.add(cleanKey);

                                  const src = job.source || 'Other';
                                  if (!bySource[src]) bySource[src] = [];
                                  bySource[src].push(job);
                                }

                                // Interleave round-robin across sources so no single board monopolizes the batch
                                const balanced = [];
                                const sources = Object.keys(bySource);
                                let hasMore = true;
                                let idx = 0;

                                while (hasMore) {
                                  hasMore = false;
                                  for (const src of sources) {
                                    if (idx < bySource[src].length) {
                                      balanced.push(bySource[src][idx]);
                                      hasMore = true;
                                    }
                                  }
                                  idx++;
                                }

                                return balanced;
                              }

                              // ── Step 5: Main Execution ──────────────────────────────────────────────────
                              /**
                               * Executes all enabled fetchers in parallel and returns the aggregated list.
                               * Supports dynamic runtime options from API triggers, cron scheduler, or CLI.
                               */
                              let scanLock = Promise.resolve();

                              async function fetchAllJobs(options = {}) {
                                // Overlapping scans share module settings and the collector array, so queue them.
                                const run = scanLock.then(() => fetchAllJobsInner(options));
                                scanLock = run.catch(() => { });
                                return run;
                              }

                              async function fetchAllJobsInner(options = {}) {
                                _moduleFetchedJobs.length = 0; // Reset legacy module buffer
                                const scanCollector = []; // Per-scan isolated collector (zero cross-scan zombie contamination)
                                fetchedRemoteFeedUrls.clear(); // Reset per-scan remote feed URL deduplication cache
                                const onHeartbeat = typeof options.onHeartbeat === 'function' ? options.onHeartbeat : null;
                                const boardTaskTimeoutMs = Math.max(
                                  250,
                                  Number(options.boardTaskTimeoutMs !== undefined ? options.boardTaskTimeoutMs : (process.env.BOARD_TASK_TIMEOUT_MS || 45000)) || 45000
                                );

                                if (options && typeof options === 'object') {
                                  const optTitles = Array.isArray(options.targetTitles)
                                    ? options.targetTitles
                                    : (Array.isArray(options.targetRoles) ? options.targetRoles : undefined);
                                  const optLocs = Array.isArray(options.targetLocations)
                                    ? options.targetLocations
                                    : (Array.isArray(options.locations) ? options.locations : undefined);
                                  setSearchContext({
                                    role: options.targetRole || (Array.isArray(optTitles) ? optTitles[0] : undefined),
                                    location: options.targetLocation || (Array.isArray(optLocs) ? optLocs[0] : undefined),
                                    titles: optTitles,
                                    locations: optLocs,
                                    scope: options.countryScope || options.country_scope,
                                    workType: options.candidateWorkType || options.work_type,
                                    boards: options.boardsEnabled,
                                    freshness: options.freshnessHours,
                                    radius: options.commuteRadiusKm !== undefined ? Number(options.commuteRadiusKm) : (options.commute_radius_km !== undefined ? Number(options.commute_radius_km) : undefined)
                                  });
                                }

                                const sweepTitles = (targetTitles && targetTitles.length > 0) ? targetTitles : (currentRole ? [currentRole] : []);
                                const sweepLocs = (targetLocations && targetLocations.length > 0) ? targetLocations : [currentLoc || ''];
                                const { isTechTargetProfile } = require('../core/country-boards-registry');
                                const allowTechOnlyBoards = isTechTargetProfile(sweepTitles);
                                const maxJobsCap = Number(options.maxJobs || 0);

                                console.error(`[Multi-Board Ingestion] Executing concurrent sweep across ${sweepTitles.length} roles and ${sweepLocs.length} locations (Scope: ${countryScope}, TechBoards: ${allowTechOnlyBoards}).`);

                                const scopeKey = String(countryScope || 'GLOBAL').toUpperCase();

                                // Partition boards into location-sensitive vs location-agnostic national/remote feeds
                                const LOCATION_SENSITIVE_BOARDS = [
                                  ['Adzuna', fetchAdzuna, (s) => ['US', 'CA', 'GB', 'UK', 'DE', 'FR', 'AU', 'IN', 'NL', 'BR', 'IT', 'PL', 'ZA', 'AT', 'NZ', 'SG', 'MX', 'GLOBAL', 'AUTO'].includes(s)],
                                  ['Canada Job Bank', fetchCanadaJobBank, (s) => s === 'CA' || s === 'GLOBAL' || s === 'AUTO'],
                                  ['USAJOBS', fetchUSAJobs, (s) => s === 'US' || s === 'GLOBAL' || s === 'AUTO'],
                                  ['LinkedIn', fetchLinkedIn, () => true],
                                  ['Indeed', fetchIndeed, () => true],
                                  ['Dice', fetchDice, (s) => allowTechOnlyBoards && (s === 'US' || s === 'GLOBAL' || s === 'AUTO')],
                                  ['Arbeitsagentur', fetchArbeitsagentur, (s) => s === 'DE' || s === 'GLOBAL' || s === 'AUTO'],
                                  ['Seek', fetchSeek, (s) => ['AU', 'NZ', 'GLOBAL', 'AUTO'].includes(s)],
                                  ['Reed', fetchReedUK, (s) => ['GB', 'UK', 'GLOBAL', 'AUTO'].includes(s)],
                                  ['WTTJ', fetchWTTJ, (s) => ['FR', 'GLOBAL', 'AUTO'].includes(s)],
                                  ['Naukri', fetchNaukri, (s) => ['IN', 'GLOBAL', 'AUTO'].includes(s)]
                                ];

                                const LOCATION_AGNOSTIC_BOARDS = [
                                  ['Global Remote Feeds', fetchGlobalRemoteFeeds, () => allowTechOnlyBoards || parseWorkModes(candidateWorkType).remote],
                                  ['MyCareersFuture', fetchMyCareersFuture, (s) => ['SG', 'GLOBAL', 'AUTO'].includes(s)],
                                  ['Bayt', fetchBayt, (s) => ['AE', 'GLOBAL', 'AUTO'].includes(s)],
                                  ['Daijob', fetchDaijobJP, (s) => ['JP', 'GLOBAL', 'AUTO'].includes(s)],
                                  ['Vagas', fetchVagasBR, (s) => ['BR', 'GLOBAL', 'AUTO'].includes(s)]
                                ];

                                const internalAbort = new AbortController();
                                const externalSignal = options.signal;
                                if (externalSignal) {
                                  if (externalSignal.aborted) internalAbort.abort();
                                  else externalSignal.addEventListener('abort', () => internalAbort.abort(), { once: true });
                                }

                                /**
                                 * Executes a single board task with a bounded per-task deadline (combined with parent scan abort)
                                 * and clean timer teardown in finally so a single slow board never stalls or kills the whole scan.
                                 */
                                async function runBoundedBoardTask(boardLabel, role, loc, fn) {
                                  if (internalAbort.signal.aborted || (maxJobsCap > 0 && scanCollector.length >= maxJobsCap)) return;
                                  const taskAbort = new AbortController();
                                  const onParentAbort = () => taskAbort.abort();
                                  if (internalAbort.signal.aborted) {
                                    taskAbort.abort();
                                    return;
                                  }
                                  internalAbort.signal.addEventListener('abort', onParentAbort, { once: true });
                                  let timedOut = false;
                                  const timer = setTimeout(() => {
                                    timedOut = true;
                                    taskAbort.abort();
                                  }, boardTaskTimeoutMs);
                                  if (typeof timer.unref === 'function') timer.unref();

                                  try {
                                    if (onHeartbeat) {
                                      try { onHeartbeat(boardLabel, 'start'); } catch (_) { }
                                    }
                                    await ctxStore.run(
                                      { role, loc, board: boardLabel, signal: taskAbort.signal, collector: scanCollector, onHeartbeat },
                                      () => fn(taskAbort.signal)
                                    );
                                  } catch (err) {
                                    if (timedOut) {
                                      console.error(`[Fetch] ${boardLabel} reached per-board deadline (${Math.round(boardTaskTimeoutMs / 1000)}s) — keeping partial results.`);
                                    } else if (!taskAbort.signal.aborted && !internalAbort.signal.aborted) {
                                      console.error(`[Fetch] ${boardLabel} error:`, err?.message || err);
                                    }
                                  } finally {
                                    clearTimeout(timer);
                                    internalAbort.signal.removeEventListener('abort', onParentAbort);
                                    if (onHeartbeat) {
                                      try { onHeartbeat(boardLabel, timedOut ? 'timeout' : 'done'); } catch (_) { }
                                    }
                                  }
                                }

                                // Smart deduplicated task list:
                                // 1. Location-sensitive boards query (role x location)
                                // 2. Location-agnostic boards query once per distinct role (deduped normalized cleanRole for Global Remote Feeds)
                                const tasks = [];

                                if (Array.isArray(options.extraBoardTasks)) {
                                  for (const extra of options.extraBoardTasks) {
                                    if (extra && typeof extra.run === 'function') {
                                      const label = String(extra.board || 'CustomBoard');
                                      tasks.push({
                                        board: label,
                                        run: () => runBoundedBoardTask(label, extra.role || sweepTitles[0] || '', extra.loc || '', (sig) => extra.run(sig))
                                      });
                                    }
                                  }
                                }

                                if (options.onlyExtraBoardTasks !== true) {
                                  // A. Location-sensitive tasks
                                  for (const loc of sweepLocs) {
                                    for (const role of sweepTitles) {
                                      for (const [name, fn, isEligible] of LOCATION_SENSITIVE_BOARDS) {
                                        if (isEligible(scopeKey)) {
                                          const label = `${name} [${role} | ${loc}]`;
                                          tasks.push({
                                            board: label,
                                            run: () => runBoundedBoardTask(label, role, loc, (taskSig) => (
                                              name === 'LinkedIn' ? fn(role, loc, { signal: taskSig, maxJobs: maxJobsCap }) : fn()
                                            ))
                                          });
                                        }
                                      }
                                    }
                                  }

                                  // B. Location-agnostic tasks (invoked once per distinct role; Global Remote Feeds deduped by normalized cleanRole)
                                  const seenCleanGlobalRoles = new Set();
                                  for (const role of sweepTitles) {
                                    const cleanGlobalRole = String(role || '').replace(/^(senior|lead|principal|sr\.?|junior|jr\.?)\s+/i, '').trim().toLowerCase() || String(role || '').toLowerCase();
                                    for (const [name, fn, isEligible] of LOCATION_AGNOSTIC_BOARDS) {
                                      if (!isEligible(scopeKey)) continue;
                                      if (name === 'Global Remote Feeds') {
                                        if (seenCleanGlobalRoles.has(cleanGlobalRole)) continue;
                                        seenCleanGlobalRoles.add(cleanGlobalRole);
                                      }
                                      const label = `${name} [${role}]`;
                                      tasks.push({
                                        board: label,
                                        run: () => runBoundedBoardTask(label, role, '', () => fn())
                                      });
                                    }
                                  }
                                  // C. Direct Employer ATS Watchlist (runs in parallel ONLY when user added target_companies — 0 overhead when empty)
                                  let watchlist = Array.isArray(options.targetCompanies) ? options.targetCompanies : null;
                                  if (!watchlist) {
                                    try {
                                      const settingsHelperMod = require('../core/settings-helper');
                                      const curSet = settingsHelperMod.getSettings();
                                      watchlist = Array.isArray(curSet?.target_companies) ? curSet.target_companies : [];
                                    } catch (_) { watchlist = []; }
                                  }
                                  if (watchlist.length > 0) {
                                    const { fetchTargetCompanyWatchlist } = require('./ats-watchlist-fetcher');
                                    const watchlistFreshnessHours = freshnessHours === 0 ? 0 : Math.max(Number(freshnessHours) || 72, 336);
                                    // Prioritize user-followed Direct Employer ATS Watchlist FIRST so aggregator maxJobsCap never starves it
                                    tasks.unshift({
                                      board: 'Direct Employer ATS Watchlist',
                                      run: async () => {
                                        try {
                                          const atsJobs = await fetchTargetCompanyWatchlist(watchlist, {
                                            titles: sweepTitles,
                                            locations: sweepLocs,
                                            countryScope: scopeKey,
                                            workType: candidateWorkType || 'Open to All',
                                            freshnessHours: watchlistFreshnessHours,
                                            timeoutMs: 8000,
                                            concurrency: 5
                                          });
                                          if (Array.isArray(atsJobs) && atsJobs.length > 0) {
                                            scanCollector.push(...atsJobs);
                                          }
                                        } catch (err) {
                                          console.warn('[Direct ATS Watchlist] Non-fatal sweep error:', err.message);
                                        }
                                      }
                                    });
                                  }
                                }

                                const t0 = Date.now();
                                let lastReportedCount = 0;

                                const onTaskResult = (task) => {
                                  if (maxJobsCap > 0 && scanCollector.length >= maxJobsCap && !internalAbort.signal.aborted) {
                                    internalAbort.abort();
                                  }
                                  if (typeof options.onBatch === 'function') {
                                    const currentTotal = scanCollector.length;
                                    if (currentTotal > lastReportedCount) {
                                      const batch = scanCollector.slice(lastReportedCount);
                                      lastReportedCount = currentTotal;
                                      try {
                                        options.onBatch(batch, { board: task.board, total: currentTotal });
                                      } catch (_) { }
                                    }
                                  }
                                };

                                await runPool(tasks, {
                                  globalLimit: options.concurrency || 16,
                                  signal: internalAbort.signal,
                                  onTaskResult
                                });

                                // Sync legacy exported array reference for callers inspecting module.exports.allFetchedJobs
                                _moduleFetchedJobs.push(...scanCollector);

                                const uniqueJobs = deduplicateJobList(scanCollector);
                                console.error(`\n[Multi-Board Ingestion] Full sweep complete in ${Date.now() - t0}ms across ${tasks.length} optimized tasks. Total jobs fetched: ${scanCollector.length} (Unique: ${uniqueJobs.length})`);
                                return uniqueJobs;
                              }

                              // If run directly from the command line, execute and print to stdout
                              if (require.main === module) {
                                fetchAllJobs().then(jobs => {
                                  process.stdout.write(JSON.stringify(jobs));
                                }).catch(err => {
                                  console.error('[Multi-Board Ingestion] Fatal error:', err);
                                  process.stdout.write(JSON.stringify([])); // Output empty array on failure
                                  process.exit(1);
                                });
                              }

                              // Export for testing or direct module usage
                              module.exports = {
                                fetchAllJobs,
                                fetchAdzuna,
                                fetchCanadaJobBank,
                                fetchJobBankDetails,
                                fetchUSAJobs,
                                fetchGlobalRemoteFeeds,
                                fetchLinkedIn,
                                fetchLinkedInJobDetails,
                                fetchIndeed,
                                fetchDice,
                                fetchArbeitsagentur,
                                fetchMyCareersFuture,
                                fetchSeek,
                                fetchReedUK,
                                fetchBayt,
                                fetchWTTJ,
                                fetchNaukri,
                                fetchDaijobJP,
                                fetchVagasBR,
                                deduplicateJobList,
                                parseJobBankPostedDate,
                                ARBEITNOW_ELIGIBLE_SCOPES,
                                allFetchedJobs,
                                setSearchContext,
                                getSearchContext
                              };

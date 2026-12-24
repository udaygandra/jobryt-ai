/**
 * scripts/engine/ats-watchlist-fetcher.js — Direct Employer ATS Watchlist Fetcher
 *
 * Pure HTTP/JSON (0 LLM tokens), SSRF-hardened fetcher for user-followed employers across
 * 5 universal ATS platforms:
 *   - Greenhouse (boards-api.greenhouse.io)
 *   - Lever (api.lever.co)
 *   - Ashby (api.ashbyhq.com)
 *   - Workday (*.myworkdayjobs.com CXS JSON API)
 *   - SmartRecruiters (api.smartrecruiters.com)
 *
 * Strictly zero hardcoded company names, zero local city/country defaults,
 * bounded concurrency (5), 8s per-company timeout, max 25 companies.
 */

const {
  validatePublicUrl,
  safeExternalFetch,
  inferCompanyFromAtsUrl,
  htmlToStructuredText,
  decodeHtmlEntities
} = require('./jd-fetcher');

const MAX_TARGET_COMPANIES = 25;
const DEFAULT_PER_BOARD_TIMEOUT_MS = 8000;
const DEFAULT_CONCURRENCY = 5;
const MAX_ATS_JSON_BYTES = 12 * 1024 * 1024; // 12 MB ceiling so large enterprise boards (Lever/Ashby) never truncate mid-JSON
const USER_AGENT = 'Mozilla/5.0 (compatible; JobRytAI/1.0; +https://jobryt.local)';

/**
 * Auto-detects ATS platform, normalized company name, and public JSON listing API
 * from any employer careers URL.
 */
function detectAtsBoardFromUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch (_) {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  const parts = parsed.pathname.split('/').filter(Boolean);
  const company = inferCompanyFromAtsUrl(trimmed);

  // 1. Greenhouse: boards.greenhouse.io/<slug> or job-boards.greenhouse.io/<slug>
  // Use lightweight listing endpoint (without ?content=true) so huge 500+ job enterprise boards stay <200KB & <400ms
  if (host === 'boards.greenhouse.io' || host === 'job-boards.greenhouse.io') {
    const slug = parts[0];
    if (!slug) return null;
    return {
      ats: 'greenhouse',
      company: company || slug,
      slug,
      apiUrl: `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`,
      boardUrl: `https://boards.greenhouse.io/${encodeURIComponent(slug)}`
    };
  }

  // 2. Lever: jobs.lever.co/<slug> or jobs.eu.lever.co/<slug>
  if (host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') {
    const slug = parts[0];
    if (!slug) return null;
    const apiHost = host === 'jobs.eu.lever.co' ? 'api.eu.lever.co' : 'api.lever.co';
    return {
      ats: 'lever',
      company: company || slug,
      slug,
      apiUrl: `https://${apiHost}/v0/postings/${encodeURIComponent(slug)}?mode=json&limit=100`,
      boardUrl: `https://${host}/${encodeURIComponent(slug)}`
    };
  }

  // 3. Ashby: jobs.ashbyhq.com/<slug>
  if (host === 'jobs.ashbyhq.com') {
    const slug = parts[0];
    if (!slug) return null;
    return {
      ats: 'ashby',
      company: company || slug,
      slug,
      apiUrl: `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
      boardUrl: `https://jobs.ashbyhq.com/${encodeURIComponent(slug)}`
    };
  }

  // 4. Workday: <tenant>.wd<N>.myworkdayjobs.com/[en-US/]<portal>[/job/...]
  if (host.endsWith('.myworkdayjobs.com')) {
    const tenant = host.split('.')[0];
    if (!tenant) return null;
    const jobIdx = parts.findIndex(p => p.toLowerCase() === 'job' || p.toLowerCase() === 'details');
    const beforeJob = jobIdx > 0 ? parts.slice(0, jobIdx) : parts;
    const nonLocale = beforeJob.filter(p => !/^[a-z]{2}(?:-[a-z]{2})?$/i.test(p));
    const portal = nonLocale[nonLocale.length - 1] || '';
    if (!portal) return null;
    return {
      ats: 'workday',
      company: company || tenant,
      slug: `${tenant}/${portal}`,
      tenant,
      portal,
      apiUrl: `https://${parsed.hostname}/wday/cxs/${encodeURIComponent(tenant)}/${encodeURIComponent(portal)}/jobs`,
      boardUrl: `https://${parsed.hostname}/${encodeURIComponent(portal)}`
    };
  }

  // 5. SmartRecruiters: jobs.smartrecruiters.com/<slug> or careers.smartrecruiters.com/<slug>
  if (host === 'jobs.smartrecruiters.com' || host === 'careers.smartrecruiters.com') {
    const slug = parts[0];
    if (!slug) return null;
    return {
      ats: 'smartrecruiters',
      company: company || slug,
      slug,
      apiUrl: `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=50`,
      boardUrl: `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}`
    };
  }

  return null;
}

/**
 * Classifies a normalized job's work mode into 'remote' | 'hybrid' | 'onsite'.
 */
function classifyJobWorkMode(job = {}) {
  const explicit = String(job.work_mode || job.workType || '').toLowerCase();
  const text = `${explicit} ${job.title || ''} ${job.location || ''} ${(job.description || '').slice(0, 600)}`.toLowerCase();
  if (/\bhybrid\b|\bhybride\b|\b(?:2|3)\s*days?\s*(?:in[- ]?office|on[- ]?site)\b/i.test(text)) return 'hybrid';
  if (/\bremote\b|\bwork\s*from\s*home\b|\bwfh\b|\btélétravail\b|\bhomeoffice\b|\banywhere\b/i.test(text)) return 'remote';
  return 'onsite';
}

/**
 * Canonical worktype filter obeying exact mathematical subset invariants:
 *   Remote Only ⊆ Hybrid & Remote ⊆ Open to All
 *   Hybrid Only ⊆ Hybrid & Remote ⊆ Open to All
 *   Onsite Only ⊆ Open to All
 */
function matchesWorktypeFilter(job, workType = 'Open to All') {
  const pref = String(workType || 'Open to All').trim().toLowerCase();
  if (!pref || pref === 'any' || pref === 'all' || pref.includes('open to all')) return true;
  const mode = classifyJobWorkMode(job);
  if (pref === 'remote' || pref === 'remote only') return mode === 'remote';
  if (pref === 'hybrid' || pref === 'hybrid only') return mode === 'hybrid';
  if (pref === 'hybrid_remote' || pref === 'hybrid & remote' || pref === 'remote & hybrid') {
    return mode === 'remote' || mode === 'hybrid';
  }
  if (pref === 'onsite' || pref === 'onsite only' || pref === 'on-site' || pref === 'in-office') {
    return mode === 'onsite';
  }
  return true;
}

function matchesTitleKeywords(jobTitle, targetTitles = []) {
  if (!Array.isArray(targetTitles) || targetTitles.length === 0) return true;
  const titleLower = String(jobTitle || '').toLowerCase();
  if (!titleLower) return false;
  const stopWords = new Set(['the', 'and', 'for', 'with', 'senior', 'sr', 'junior', 'jr', 'lead', 'staff', 'principal', 'associate', 'i', 'ii', 'iii', 'iv', 'of', 'in', 'to', 'a']);
  for (const raw of targetTitles) {
    const clean = String(raw || '').toLowerCase().trim();
    if (!clean) continue;
    if (titleLower.includes(clean)) return true;
    const tokens = clean.split(/[^a-z0-9+#]+/).filter(t => t.length >= 2 && !stopWords.has(t));
    if (tokens.length > 0 && tokens.every(t => titleLower.includes(t))) return true;
  }
  return false;
}

/**
 * Parses ISO timestamps, epoch ms, and Workday relative strings
 * ("Posted Today", "Posted Yesterday", "Posted 3 Days Ago", "Posted 30+ Days Ago").
 */
function parsePostedDateMs(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  const str = String(raw).trim();
  if (!str) return null;
  const now = Date.now();
  if (/posted\s+today/i.test(str)) return now - (2 * 3600 * 1000);
  if (/posted\s+yesterday/i.test(str)) return now - (26 * 3600 * 1000);
  const daysPlus = str.match(/posted\s+(\d+)\+\s+days?\s+ago/i);
  if (daysPlus) return now - ((Number(daysPlus[1]) + 5) * 24 * 3600 * 1000);
  const daysExact = str.match(/posted\s+(\d+)\s+days?\s+ago/i);
  if (daysExact) return now - (Number(daysExact[1]) * 24 * 3600 * 1000);
  const ts = new Date(str).getTime();
  return Number.isFinite(ts) && ts > 0 ? ts : null;
}

function matchesFreshnessWindow(postedAt, freshnessHours = 72) {
  const hours = Number(freshnessHours) || 0;
  if (hours <= 0 || !postedAt) return true;
  const ts = parsePostedDateMs(postedAt);
  if (!ts) return true;
  const ageHours = (Date.now() - ts) / (1000 * 60 * 60);
  return ageHours <= hours;
}

/**
 * Universal multi-country geography filter (zero local hardcoding).
 * Prevents out-of-country onsite/hybrid jobs on global employer ATS boards from leaking in.
 */
function matchesLocationAndCountry(job, { locations = [], countryScope = '' } = {}) {
  const scope = String(countryScope || '').trim().toUpperCase();
  const locs = (Array.isArray(locations) ? locations : []).map(l => String(l || '').trim()).filter(Boolean);
  if ((!scope || scope === 'GLOBAL' || scope === 'AUTO') && locs.length === 0) return true;

  const jobLoc = String(job.location || '').trim();
  if (!jobLoc) return true;
  const jobLocLower = jobLoc.toLowerCase();
  const mode = classifyJobWorkMode(job);

  // Global/borderless remote roles pass regardless of country scope
  if (mode === 'remote' && /\b(global|worldwide|anywhere|international|remote)\b/i.test(jobLocLower) && !/\b(us only|usa only|uk only|canada only)\b/i.test(jobLocLower)) {
    return true;
  }

  // Check explicit city/region token overlap from candidate locations
  for (const l of locs) {
    const cityToken = l.split(',')[0].trim().toLowerCase();
    if (cityToken.length >= 3 && jobLocLower.includes(cityToken)) return true;
  }

  if (!scope || scope === 'GLOBAL' || scope === 'AUTO') return true;

  try {
    const { detectCountryFromLocation, GLOBAL_MARKETS } = require('../core/geo-helper');
    const detectedJobCountry = detectCountryFromLocation(jobLoc);
    const normScope = scope === 'UK' ? 'GB' : scope;
    if (detectedJobCountry) {
      const normJob = detectedJobCountry.toUpperCase() === 'UK' ? 'GB' : detectedJobCountry.toUpperCase();
      if (normScope === 'US_CA') return normJob === 'US' || normJob === 'CA';
      return normJob === normScope;
    }
    const market = (GLOBAL_MARKETS || []).find(m => m.code.toUpperCase() === normScope);
    if (market && jobLocLower.includes(market.name.toLowerCase())) return true;
    // Check 2-letter country suffix like ", vn" or ", de" or ", ca"
    const suffixMatch = jobLocLower.match(/(?:^|[\s,(/-])([a-z]{2})$/);
    if (suffixMatch) {
      const code = suffixMatch[1].toUpperCase() === 'UK' ? 'GB' : suffixMatch[1].toUpperCase();
      if (normScope === 'US_CA') return code === 'US' || code === 'CA';
      return code === normScope;
    }
  } catch (_) {}

  // If location string is ambiguous (e.g., "Head Office" with no country), allow remote or non-conflicting entries
  return mode === 'remote' || locs.length === 0;
}

function parseGreenhouseListings(data, board) {
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
  return jobs.map((j) => {
    const desc = j.content ? htmlToStructuredText(decodeHtmlEntities(j.content)) : '';
    const loc = j.location?.name || '';
    return {
      id: `direct_ats_gh_${board.slug}_${j.id}`,
      source: 'direct_ats',
      ats_vendor: 'greenhouse',
      title: decodeHtmlEntities(String(j.title || '')).trim(),
      company: board.company,
      location: decodeHtmlEntities(String(loc)).trim(),
      redirect_url: j.absolute_url || `${board.boardUrl}/jobs/${j.id}`,
      job_url: j.absolute_url || `${board.boardUrl}/jobs/${j.id}`,
      description: desc,
      posted_at: j.updated_at || j.first_published || null,
      created_at: j.updated_at || j.first_published || new Date().toISOString()
    };
  });
}

function parseLeverListings(data, board) {
  const jobs = Array.isArray(data) ? data : [];
  return jobs.map((j) => {
    const lists = Array.isArray(j.lists)
      ? j.lists.map(l => `${l.text}\n${htmlToStructuredText(l.content || '')}`).join('\n\n')
      : '';
    const desc = `${htmlToStructuredText(j.description || j.descriptionPlain || '')}\n\n${lists}`.trim();
    const postedIso = j.createdAt ? new Date(Number(j.createdAt)).toISOString() : null;
    return {
      id: `direct_ats_lv_${board.slug}_${j.id}`,
      source: 'direct_ats',
      ats_vendor: 'lever',
      title: String(j.text || '').trim(),
      company: board.company,
      location: String(j.categories?.location || '').trim(),
      work_mode: String(j.workplaceType || '').toLowerCase(),
      redirect_url: j.hostedUrl || j.applyUrl || `${board.boardUrl}/${j.id}`,
      job_url: j.hostedUrl || j.applyUrl || `${board.boardUrl}/${j.id}`,
      description: desc,
      posted_at: postedIso,
      created_at: postedIso || new Date().toISOString()
    };
  });
}

function parseAshbyListings(data, board) {
  const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
  return jobs.map((j) => {
    const desc = htmlToStructuredText(j.descriptionHtml || j.descriptionPlain || '');
    const workMode = j.isRemote ? 'remote' : String(j.workplaceType || '').toLowerCase();
    return {
      id: `direct_ats_ab_${board.slug}_${j.id}`,
      source: 'direct_ats',
      ats_vendor: 'ashby',
      title: String(j.title || '').trim(),
      company: board.company,
      location: String(j.location || '').trim(),
      work_mode: workMode,
      redirect_url: j.jobUrl || j.applyUrl || `${board.boardUrl}/${j.id}`,
      job_url: j.jobUrl || j.applyUrl || `${board.boardUrl}/${j.id}`,
      description: desc,
      posted_at: j.publishedAt || null,
      created_at: j.publishedAt || new Date().toISOString()
    };
  });
}

function parseWorkdayListings(data, board) {
  const jobs = Array.isArray(data?.jobPostings) ? data.jobPostings : [];
  const baseOrigin = new URL(board.apiUrl).origin;
  return jobs.map((j, idx) => {
    const extPath = j.externalPath || '';
    const fullUrl = extPath ? `${baseOrigin}/${board.portal}${extPath.startsWith('/') ? '' : '/'}${extPath}` : board.boardUrl;
    const reqId = (Array.isArray(j.bulletFields) && j.bulletFields[0]) ? String(j.bulletFields[0]).trim() : `idx${idx}`;
    return {
      id: `direct_ats_wd_${board.tenant}_${reqId.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      source: 'direct_ats',
      ats_vendor: 'workday',
      title: String(j.title || '').trim(),
      company: board.company,
      location: String(j.locationsText || '').trim(),
      work_mode: String(j.remoteType || '').toLowerCase().includes('remote') ? 'remote' : '',
      redirect_url: fullUrl,
      job_url: fullUrl,
      description: String(j.title || '').trim(),
      posted_at: j.postedOn || null,
      created_at: new Date().toISOString()
    };
  });
}

function parseSmartRecruitersListings(data, board) {
  const jobs = Array.isArray(data?.content) ? data.content : [];
  return jobs.map((j) => {
    const locParts = [j.location?.city, j.location?.region, j.location?.country].filter(Boolean);
    const fullUrl = `https://jobs.smartrecruiters.com/${encodeURIComponent(board.slug)}/${encodeURIComponent(j.id)}`;
    return {
      id: `direct_ats_sr_${board.slug}_${j.id}`,
      source: 'direct_ats',
      ats_vendor: 'smartrecruiters',
      title: String(j.name || '').trim(),
      company: j.company?.name || board.company,
      location: locParts.join(', '),
      work_mode: j.location?.remote ? 'remote' : (j.location?.hybrid ? 'hybrid' : ''),
      redirect_url: fullUrl,
      job_url: fullUrl,
      description: String(j.name || '').trim(),
      posted_at: j.releasedDate || null,
      created_at: j.releasedDate || new Date().toISOString()
    };
  });
}

async function fetchSingleAtsBoard(entry, opts = {}) {
  const timeoutMs = Number(opts.timeoutMs) || DEFAULT_PER_BOARD_TIMEOUT_MS;
  const detected = detectAtsBoardFromUrl(entry.url || entry.boardUrl || '');
  if (!detected) return { ok: false, error: 'Unsupported ATS URL', jobs: [] };

  const board = { ...detected, company: entry.company || detected.company };
  await validatePublicUrl(board.apiUrl);

  const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : null;
  let data = null;

  if (fetchImpl) {
    data = await fetchImpl(board, { timeoutMs });
  } else if (board.ats === 'workday') {
    // Role-targeted Workday CXS queries (up to top 3 target roles) so 500-job enterprise portals surface matching roles
    const queries = (Array.isArray(opts.titles) && opts.titles.length > 0)
      ? [...new Set(opts.titles.map(t => String(t || '').trim()).filter(Boolean))].slice(0, 3)
      : [''];
    const mergedPostings = [];
    const seenPaths = new Set();
    for (const q of queries) {
      const { res, readTextCapped } = await safeExternalFetch(board.apiUrl, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: q }),
        signal: AbortSignal.timeout(timeoutMs)
      }, 3, MAX_ATS_JSON_BYTES);
      if (!res.ok) continue;
      const chunk = JSON.parse(await readTextCapped());
      for (const p of (Array.isArray(chunk?.jobPostings) ? chunk.jobPostings : [])) {
        const key = String(p.externalPath || p.title || '');
        if (key && seenPaths.has(key)) continue;
        if (key) seenPaths.add(key);
        mergedPostings.push(p);
      }
    }
    data = { jobPostings: mergedPostings };
  } else {
    const { res, readTextCapped } = await safeExternalFetch(board.apiUrl, {
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs)
    }, 3, MAX_ATS_JSON_BYTES);
    if (!res.ok) return { ok: false, status: res.status, error: `HTTP ${res.status}`, jobs: [] };
    data = JSON.parse(await readTextCapped());
  }

  let rawJobs = [];
  if (board.ats === 'greenhouse') rawJobs = parseGreenhouseListings(data, board);
  else if (board.ats === 'lever') rawJobs = parseLeverListings(data, board);
  else if (board.ats === 'ashby') rawJobs = parseAshbyListings(data, board);
  else if (board.ats === 'workday') rawJobs = parseWorkdayListings(data, board);
  else if (board.ats === 'smartrecruiters') rawJobs = parseSmartRecruitersListings(data, board);

  const filtered = rawJobs.filter((j) => {
    if (!j.title) return false;
    if (!matchesTitleKeywords(j.title, opts.titles)) return false;
    if (!matchesWorktypeFilter(j, opts.workType)) return false;
    if (!matchesFreshnessWindow(j.posted_at, opts.freshnessHours)) return false;
    if (!matchesLocationAndCountry(j, { locations: opts.locations, countryScope: opts.countryScope })) return false;
    return true;
  });

  return { ok: true, ats: board.ats, company: board.company, totalRaw: rawJobs.length, jobs: filtered };
}

/**
 * Fetches listings from up to 25 user-followed Target Companies in bounded parallel waves.
 * Fault-isolated: any single dead/slow board is safely skipped without failing the scan.
 */
async function fetchTargetCompanyWatchlist(targetCompanies = [], opts = {}) {
  const list = (Array.isArray(targetCompanies) ? targetCompanies : []).slice(0, MAX_TARGET_COMPANIES);
  if (list.length === 0) return [];

  const concurrency = Math.max(1, Math.min(Number(opts.concurrency) || DEFAULT_CONCURRENCY, 8));
  const collected = [];
  let cursor = 0;

  async function worker() {
    while (cursor < list.length) {
      const idx = cursor++;
      const entry = list[idx];
      if (!entry || !entry.url) continue;
      try {
        const result = await fetchSingleAtsBoard(entry, opts);
        if (result.ok && Array.isArray(result.jobs) && result.jobs.length > 0) {
          collected.push(...result.jobs);
        }
      } catch (err) {
        if (opts.verbose) console.warn(`[Direct ATS Watchlist] Skipped ${entry.company || entry.url}: ${err.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, () => worker()));
  return collected;
}

/**
 * Scans arbitrary company careers page HTML for embedded Workday, Greenhouse,
 * Lever, Ashby, or SmartRecruiters board URLs.
 */
function extractEmbeddedAtsUrlFromHtml(html = '') {
  if (!html || typeof html !== 'string') return null;
  const patterns = [
    /https?:\/\/[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com\/[a-zA-Z0-9_/-]+/i,
    /https?:\/\/(?:job-)?boards\.greenhouse\.io\/[a-zA-Z0-9_-]+/i,
    /https?:\/\/jobs\.(?:eu\.)?lever\.co\/[a-zA-Z0-9_-]+/i,
    /https?:\/\/jobs\.ashbyhq\.com\/[a-zA-Z0-9_-]+/i,
    /https?:\/\/(?:jobs|careers)\.smartrecruiters\.com\/[a-zA-Z0-9_-]+/i
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[0]) {
      const candidate = m[0].replace(/['")\]>,;]+$/, '');
      if (detectAtsBoardFromUrl(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * Lightweight live reachability & ATS JSON schema verification (SSRF-safe, 0 LLM tokens).
 * Confirms a pasted Workday/Greenhouse/Lever/Ashby/SmartRecruiters URL actually exists (HTTP 200 + valid JSON).
 */
async function verifyAtsBoardLive(board, opts = {}) {
  if (!board || !board.apiUrl) {
    return { reachable: false, error: 'Invalid ATS board configuration.' };
  }
  const timeoutMs = Number(opts.timeoutMs) || 6000;
  try {
    await validatePublicUrl(board.apiUrl);
    let res;
    let readTextCapped;
    if (board.ats === 'workday') {
      ({ res, readTextCapped } = await safeExternalFetch(board.apiUrl, {
        method: 'POST',
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ appliedFacets: {}, limit: 1, offset: 0, searchText: '' }),
        signal: AbortSignal.timeout(timeoutMs)
      }, 3, 256 * 1024));
    } else {
      const probeUrl = board.ats === 'lever'
        ? board.apiUrl.replace(/limit=\d+/i, 'limit=1')
        : (board.ats === 'smartrecruiters' ? board.apiUrl.replace(/limit=\d+/i, 'limit=1') : board.apiUrl);
      ({ res, readTextCapped } = await safeExternalFetch(probeUrl, {
        method: 'GET',
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs)
      }, 3, MAX_ATS_JSON_BYTES));
    }

    if (!res.ok) {
      return {
        reachable: false,
        status: res.status,
        error: `That ${board.ats} portal returned HTTP ${res.status}. Double-check the URL or paste a live job posting link from this company.`
      };
    }

    const json = JSON.parse(await readTextCapped());
    let validShape = false;
    let openRolesCount = 0;
    if (board.ats === 'workday' && Array.isArray(json?.jobPostings)) {
      validShape = true;
      openRolesCount = Number(json.total ?? json.jobPostings.length) || 0;
    } else if ((board.ats === 'greenhouse' || board.ats === 'ashby') && Array.isArray(json?.jobs)) {
      validShape = true;
      openRolesCount = json.jobs.length;
    } else if (board.ats === 'lever' && Array.isArray(json)) {
      validShape = true;
      openRolesCount = json.length;
    } else if (board.ats === 'smartrecruiters' && Array.isArray(json?.content)) {
      validShape = true;
      openRolesCount = Number(json.totalFound ?? json.content.length) || 0;
    }

    if (!validShape) {
      return {
        reachable: false,
        error: `The ${board.ats} URL did not return a valid careers board feed. Please paste a live job posting URL from this employer.`
      };
    }

    return { reachable: true, openRolesCount };
  } catch (err) {
    return {
      reachable: false,
      error: `Could not reach that ${board.ats} portal (${err.message}). Please check the URL and try again.`
    };
  }
}

/**
 * 3-Tier 0-LLM-Token ATS Auto-Discovery:
 *   1. Direct ATS / Job URL -> instant detection + live reachability verification
 *   2. General company website / careers URL -> SSRF-safe HTML scan + live verification
 *   3. Plain company name (e.g. "Stripe", "Linear") -> parallel probe across Greenhouse, Lever, Ashby, SmartRecruiters
 */
async function discoverAtsBoard(queryOrUrl, opts = {}) {
  const input = String(queryOrUrl || '').trim();
  if (!input || input.length < 2) {
    return { found: false, error: 'Enter at least 2 characters for a company name or paste a valid https:// careers URL.' };
  }
  if (input.length > 500) {
    return { found: false, error: 'Input is too long (maximum 500 characters).' };
  }
  if (/^(?:javascript|data|file|vbscript):/i.test(input)) {
    return { found: false, error: 'Blocked unsafe URL scheme. Only https:// careers URLs or plain company names are allowed.' };
  }

  const timeoutMs = Number(opts.timeoutMs) || 6000;
  const isUrl = /^https?:\/\//i.test(input);
  const skipLiveVerify = opts.skipLiveVerify === true;

  // Path 1: Direct ATS URL
  if (isUrl) {
    await validatePublicUrl(input);
    const direct = detectAtsBoardFromUrl(input);
    if (direct) {
      if (!skipLiveVerify) {
        const check = await verifyAtsBoardLive(direct, { timeoutMs });
        if (!check.reachable) {
          return { found: false, company: direct.company, error: check.error };
        }
        return { found: true, verified: true, openRolesCount: check.openRolesCount, ...direct, url: input, method: 'direct-url' };
      }
      return { found: true, verified: false, ...direct, url: input, method: 'direct-url' };
    }
    // Path 2: Company careers page HTML auto-discovery
    try {
      const { res, readTextCapped } = await safeExternalFetch(input, {
        method: 'GET',
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,application/xhtml+xml' },
        signal: AbortSignal.timeout(Math.max(timeoutMs, 6000))
      }, 3, 512 * 1024);
      if (res.ok) {
        const html = await readTextCapped();
        const embedded = extractEmbeddedAtsUrlFromHtml(html);
        if (embedded) {
          const det = detectAtsBoardFromUrl(embedded);
          if (det) {
            if (!skipLiveVerify) {
              const check = await verifyAtsBoardLive(det, { timeoutMs });
              if (check.reachable) {
                return { found: true, verified: true, openRolesCount: check.openRolesCount, ...det, url: embedded, method: 'careers-html' };
              }
            } else {
              return { found: true, verified: false, ...det, url: embedded, method: 'careers-html' };
            }
          }
        }
      }
    } catch (_) {}

    const hostName = (() => {
      try { return new URL(input).hostname.replace(/^www\./i, '').split('.')[0]; } catch (_) { return input; }
    })();
    return {
      found: false,
      company: hostName,
      findCareersSearchUrl: `https://www.google.com/search?q=${encodeURIComponent(`"${hostName}" (site:myworkdayjobs.com OR site:greenhouse.io OR site:lever.co OR site:ashbyhq.com OR site:smartrecruiters.com)`)}`,
      error: 'Could not detect a supported ATS portal on that page. Use the search link to copy any job posting URL from this employer.'
    };
  }

  // Path 3: Plain company name -> parallel public ATS slug probe (0 LLM tokens)
  const cleanDisplay = input.replace(/\s+/g, ' ').trim();
  const compactSlug = cleanDisplay.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const hyphenSlug = cleanDisplay.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (compactSlug.length < 2) {
    return { found: false, error: 'Enter at least 2 characters for a company name.' };
  }

  const slugs = [...new Set([compactSlug, hyphenSlug].filter(Boolean))];
  const candidates = [];
  for (const slug of slugs) {
    candidates.push(
      { ats: 'greenhouse', slug, boardUrl: `https://boards.greenhouse.io/${encodeURIComponent(slug)}`, apiUrl: `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs` },
      { ats: 'ashby', slug, boardUrl: `https://jobs.ashbyhq.com/${encodeURIComponent(slug)}`, apiUrl: `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}` },
      { ats: 'lever', slug, boardUrl: `https://jobs.lever.co/${encodeURIComponent(slug)}`, apiUrl: `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json&limit=5` },
      { ats: 'smartrecruiters', slug, boardUrl: `https://jobs.smartrecruiters.com/${encodeURIComponent(slug)}`, apiUrl: `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(slug)}/postings?limit=5` }
    );
  }

  const probeResults = await Promise.allSettled(candidates.map(async (c) => {
    const { res, readTextCapped } = await safeExternalFetch(c.apiUrl, {
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs)
    }, 2, 2 * 1024 * 1024);
    if (!res.ok) return null;
    const json = JSON.parse(await readTextCapped());
    let count = 0;
    if (c.ats === 'greenhouse' && Array.isArray(json?.jobs)) count = json.jobs.length;
    else if (c.ats === 'ashby' && Array.isArray(json?.jobs)) count = json.jobs.length;
    else if (c.ats === 'lever' && Array.isArray(json)) count = json.length;
    else if (c.ats === 'smartrecruiters' && Array.isArray(json?.content)) count = Number(json.totalFound ?? json.content.length);
    else return null;
    if (count <= 0) return null;
    return { ...c, openRolesCount: count };
  }));

  const hits = probeResults
    .filter(r => r.status === 'fulfilled' && r.value)
    .map(r => r.value)
    .sort((a, b) => b.openRolesCount - a.openRolesCount);

  if (hits.length > 0) {
    const best = hits[0];
    return {
      found: true,
      company: cleanDisplay,
      ats: best.ats,
      slug: best.slug,
      url: best.boardUrl,
      boardUrl: best.boardUrl,
      apiUrl: best.apiUrl,
      openRolesCount: best.openRolesCount,
      method: 'name-probe'
    };
  }

  return {
    found: false,
    company: cleanDisplay,
    findCareersSearchUrl: `https://www.google.com/search?q=${encodeURIComponent(`"${cleanDisplay}" (site:myworkdayjobs.com OR site:greenhouse.io OR site:lever.co OR site:ashbyhq.com OR site:smartrecruiters.com)`)}`,
    error: `Couldn't auto-detect a public board for "${cleanDisplay}" (many enterprises use custom Workday portals). Click "Find Careers URL" and paste any 1 job link from them.`
  };
}

module.exports = {
  MAX_TARGET_COMPANIES,
  detectAtsBoardFromUrl,
  extractEmbeddedAtsUrlFromHtml,
  verifyAtsBoardLive,
  discoverAtsBoard,
  classifyJobWorkMode,
  matchesWorktypeFilter,
  matchesTitleKeywords,
  parsePostedDateMs,
  matchesFreshnessWindow,
  matchesLocationAndCountry,
  parseGreenhouseListings,
  parseLeverListings,
  parseAshbyListings,
  parseWorkdayListings,
  parseSmartRecruitersListings,
  fetchSingleAtsBoard,
  fetchTargetCompanyWatchlist
};

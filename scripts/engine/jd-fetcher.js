'use strict';

/**
 * jd-fetcher.js
 * Universal Full-Depth Job Description Ingestion Engine.
 *
 * Solves the truncated job board scan problem (where RSS feeds and board aggregators
 * return only a 2-3 sentence teaser snippet of ~200-300 characters).
 *
 * Resolution Ladder:
 * 1. Cache/Existing: if existing text >= 500 chars with structured requirement lines, use it.
 * 2. Public ATS Direct APIs (Zero browser overhead, 100% clean JSON):
 *    - Workday CXS API (*.myworkdayjobs.com)
 *    - Greenhouse Job Board API (boards.greenhouse.io)
 *    - Lever Postings API (jobs.lever.co)
 *    - Ashby Public Posting API (jobs.ashbyhq.com)
 *    - Canada Job Bank Parser (jobbank.gc.ca)
 * 3. Schema.org / JSON-LD Extraction:
 *    - Extracts <script type="application/ld+json"> JobPosting.description across corporate career portals.
 * 4. Structured Main-DOM Normalization:
 *    - Isolates <main> / <article>, strips chrome/nav/footers, converts <li> to bullets, and decodes entities.
 */

const { fetchJobBankDetails, fetchLinkedInJobDetails } = require('./fetch-all-boards');
const { parse: parseHtml } = require('node-html-parser');

const DEFAULT_TIMEOUT_MS = 10000;
const BATCH_HYDRATION_MAX_BYTES = 512 * 1024;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

function createCombinedSignal(externalSignal, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const effectiveTimeout = Math.max(250, Number(timeoutMs) || DEFAULT_TIMEOUT_MS);
  if (externalSignal) {
    if (externalSignal.aborted) {
      const err = new Error('Hydration aborted');
      err.name = 'AbortError';
      throw err;
    }
    if (typeof AbortSignal.any === 'function') {
      return AbortSignal.any([externalSignal, AbortSignal.timeout(effectiveTimeout)]);
    }
    return externalSignal;
  }
  return AbortSignal.timeout(effectiveTimeout);
}

function withAbortSignal(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) {
    const err = new Error('Hydration aborted');
    err.name = 'AbortError';
    return Promise.reject(err);
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      const err = new Error('Hydration aborted');
      err.name = 'AbortError';
      reject(err);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      val => { signal.removeEventListener('abort', onAbort); resolve(val); },
      err => { signal.removeEventListener('abort', onAbort); reject(err); }
    );
  });
}

/**
 * HTML entity decoder supporting standard and numerical entities.
 */
function decodeHtmlEntities(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Converts raw HTML markup into structured plain text, converting <li> to bullet lines
 * and block closures to newlines.
 */
function htmlToStructuredText(html) {
  if (!html || typeof html !== 'string') return '';
  let text = html
    .replace(/<(script|style|svg|nav|header|footer|noscript)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(p|div|ul|ol|h[1-6]|tr|section|article|blockquote)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  // Double-decode to resolve escaped entities inside markup
  text = decodeHtmlEntities(decodeHtmlEntities(text));

  return text
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Extracts schema.org/JobPosting from HTML page.
 */
function extractJsonLdJobPosting(html) {
  if (!html || typeof html !== 'string') return null;
  const scriptRegex = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = scriptRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const items = Array.isArray(parsed) ? parsed : [parsed];

      for (const item of items) {
        if (!item) continue;
        // Handle Graph objects or direct JobPosting
        const candidates = item['@graph'] && Array.isArray(item['@graph']) ? item['@graph'] : [item];
        for (const c of candidates) {
          const type = String(c['@type'] || c.type || '');
          if (/JobPosting/i.test(type)) {
            const desc = c.description || c.jobDescription || '';
            const title = c.title || '';
            if (desc && desc.length > 120) {
              // Extract structured location & remote work mode from schema.org/JobPosting
              let locationStr = '';
              const rawLoc = Array.isArray(c.jobLocation) ? c.jobLocation[0] : c.jobLocation;
              if (rawLoc && typeof rawLoc === 'object') {
                const addr = rawLoc.address || rawLoc;
                if (typeof addr === 'string') {
                  locationStr = addr.trim();
                } else if (addr && typeof addr === 'object') {
                  locationStr = [addr.addressLocality, addr.addressRegion, typeof addr.addressCountry === 'object' ? addr.addressCountry.name : addr.addressCountry]
                    .filter(Boolean).join(', ').trim();
                }
              }
              const locType = String(c.jobLocationType || '').toUpperCase();
              const workMode = locType.includes('TELECOMMUTE') ? 'remote' : '';
              if (!locationStr && workMode === 'remote') {
                const appLoc = Array.isArray(c.applicantLocationRequirements) ? c.applicantLocationRequirements[0] : c.applicantLocationRequirements;
                locationStr = (appLoc && appLoc.name) ? `Remote (${appLoc.name})` : 'Remote';
              }
              let salaryStr = '';
              if (c.baseSalary && typeof c.baseSalary === 'object') {
                const val = c.baseSalary.value || c.baseSalary;
                const cur = c.baseSalary.currency || val.currency || '';
                if (val && (val.minValue || val.maxValue || val.value)) {
                  salaryStr = val.minValue && val.maxValue
                    ? `${cur} ${val.minValue} - ${val.maxValue}`.trim()
                    : `${cur} ${val.value || val.minValue || val.maxValue}`.trim();
                }
              }
              return {
                title: typeof title === 'string' ? decodeHtmlEntities(title).trim() : '',
                description: htmlToStructuredText(desc),
                company: c.hiringOrganization && typeof c.hiringOrganization === 'object'
                  ? decodeHtmlEntities(String(c.hiringOrganization.name || '')).trim()
                  : (typeof c.hiringOrganization === 'string' ? decodeHtmlEntities(c.hiringOrganization).trim() : ''),
                location: decodeHtmlEntities(locationStr),
                work_mode: workMode,
                salary: salaryStr
              };
            }
          }
        }
      }
    } catch (_) {
      // Continue to next script tag if invalid JSON
    }
  }

  return null;
}

const dns = require('dns').promises;
const net = require('net');

/**
 * Checks whether an IPv4 or IPv6 address is private, loopback, link-local (IMDS), CGNAT, or reserved.
 */
function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== 'string') return true;
  let addr = ip.trim().toLowerCase();
  if (addr.startsWith('::ffff:')) addr = addr.slice(7);

  if (net.isIPv4(addr)) {
    const parts = addr.split('.').map(Number);
    if (parts.length !== 4 || parts.some(p => Number.isNaN(p) || p < 0 || p > 255)) return true;
    const [a, b] = parts;
    if (a === 0) return true;                          // 0.0.0.0/8
    if (a === 10) return true;                         // 10.0.0.0/8 (RFC1918)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true;                        // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return true;           // 169.254.0.0/16 (link-local / cloud IMDS)
    if (a === 172 && b >= 16 && b <= 31) return true;  // 172.16.0.0/12 (RFC1918)
    if (a === 192 && b === 168) return true;           // 192.168.0.0/16 (RFC1918)
    if (a >= 224) return true;                         // multicast / reserved
    return false;
  }

  if (net.isIPv6(addr)) {
    if (addr === '::' || addr === '::1') return true;
    if (addr.startsWith('fe80:') || addr.startsWith('fe9') || addr.startsWith('fea') || addr.startsWith('feb')) return true;
    if (addr.startsWith('fc') || addr.startsWith('fd')) return true; // unique local
    if (addr.startsWith('ff')) return true;                          // multicast
    return false;
  }

  return true;
}

const dnsDeadHostCache = new Map();
const DNS_DEAD_HOST_TTL_MS = 5 * 60 * 1000;

/**
 * Validates that a URL uses http/https, standard ports, non-local hostname,
 * and resolves solely to public routable IPs (SSRF guard).
 */
async function validatePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (_) {
    throw new Error('SSRF guard: invalid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`SSRF guard: disallowed scheme ${parsed.protocol}`);
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    throw new Error(`SSRF guard: disallowed port ${parsed.port}`);
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new Error(`SSRF guard: blocked local hostname ${host}`);
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error(`SSRF guard: blocked private/reserved IP ${host}`);
    }
    return parsed;
  }
  const deadAt = dnsDeadHostCache.get(host);
  if (deadAt && (Date.now() - deadAt) < DNS_DEAD_HOST_TTL_MS) {
    throw new Error(`SSRF guard: cached DNS ENOTFOUND for ${host}`);
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true });
  } catch (dnsErr) {
    if (dnsErr && (dnsErr.code === 'ENOTFOUND' || dnsErr.code === 'EAI_NONAME')) {
      if (dnsDeadHostCache.size >= 256) {
        const oldest = dnsDeadHostCache.keys().next().value;
        if (oldest) dnsDeadHostCache.delete(oldest);
      }
      dnsDeadHostCache.set(host, Date.now());
    }
    throw dnsErr;
  }
  if (!records || records.length === 0) {
    throw new Error(`SSRF guard: DNS resolution failed for ${host}`);
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`SSRF guard: hostname ${host} resolved to private IP ${rec.address}`);
    }
  }
  return parsed;
}

/**
 * SSRF-safe external fetch: validates every hop manually (<= 5 redirects) and caps body size.
 */
async function safeExternalFetch(rawUrl, opts = {}, maxRedirects = 5, maxBytes = 2 * 1024 * 1024) {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (opts.signal && opts.signal.aborted) {
      const err = new Error('Hydration aborted');
      err.name = 'AbortError';
      throw err;
    }
    await validatePublicUrl(currentUrl);
    const res = await fetch(currentUrl, {
      ...opts,
      redirect: 'manual'
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return { res, finalUrl: currentUrl, text: async () => '' };
      currentUrl = new URL(loc, currentUrl).href;
      continue;
    }
    return {
      res,
      finalUrl: currentUrl,
      async readTextCapped() {
        if (!res.body || typeof res.body.getReader !== 'function') {
          const t = await res.text();
          return t.length > maxBytes ? t.slice(0, maxBytes) : t;
        }
        const reader = res.body.getReader();
        const chunks = [];
        let total = 0;
        while (true) {
          if (opts.signal && opts.signal.aborted) {
            try { await reader.cancel(); } catch (_) { }
            const err = new Error('Hydration aborted');
            err.name = 'AbortError';
            throw err;
          }
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > maxBytes) {
            chunks.push(value.slice(0, Math.max(0, value.byteLength - (total - maxBytes))));
            try { await reader.cancel(); } catch (_) { }
            break;
          }
          chunks.push(value);
        }
        return Buffer.concat(chunks.map(c => Buffer.from(c))).toString('utf8');
      }
    };
  }
  throw new Error('SSRF guard: too many redirects');
}

function hostMatchesDomain(hostname, domain) {
  const h = String(hostname || '').toLowerCase();
  const d = String(domain || '').toLowerCase();
  return h === d || h.endsWith('.' + d);
}

/**
 * Resolves Workday CXS public API endpoint from a *.myworkdayjobs.com URL.
 */
function resolveWorkdayCxs(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!hostMatchesDomain(parsed.hostname, 'myworkdayjobs.com')) return null;

    // Pattern: https://{tenant}.{subdomain}.myworkdayjobs.com/{locale}/{site}/job/{path}
    const parts = parsed.pathname.split('/').filter(Boolean);
    const jobIdx = parts.indexOf('job');
    if (jobIdx > 0 && parts[jobIdx + 1]) {
      const site = parts[jobIdx - 1];
      const jobPath = parts.slice(jobIdx + 1).join('/');
      const apiUrl = `${parsed.origin}/wday/cxs/${parsed.hostname.split('.')[0]}/${site}/job/${jobPath}`;
      return apiUrl;
    }
  } catch (_) { }
  return null;
}

/**
 * Resolves Greenhouse Public API endpoint.
 */
function resolveGreenhouseApi(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    // boards.greenhouse.io/{board}/jobs/{id}
    if (hostMatchesDomain(parsed.hostname, 'greenhouse.io')) {
      const match = parsed.pathname.match(/\/([^/]+)\/jobs\/(\d+)/i);
      if (match) {
        return `https://boards-api.greenhouse.io/v1/boards/${match[1]}/jobs/${match[2]}`;
      }
    }
    // Company site with ?gh_jid={id}
    const ghJid = parsed.searchParams.get('gh_jid');
    if (ghJid && /^\d+$/.test(ghJid)) {
      const board = parsed.hostname.split('.')[0];
      return `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${ghJid}`;
    }
  } catch (_) { }
  return null;
}

/**
 * Resolves Lever Public API endpoint.
 */
function resolveLeverApi(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (hostMatchesDomain(parsed.hostname, 'lever.co')) {
      // jobs.lever.co/{company}/{id}
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2) {
        return `https://api.lever.co/v0/postings/${parts[0]}/${parts[1]}`;
      }
    }
  } catch (_) { }
  return null;
}

/**
 * Resolves Ashby Public API endpoint.
 */
function resolveAshbyApi(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (hostMatchesDomain(parsed.hostname, 'ashbyhq.com')) {
      // jobs.ashbyhq.com/{company}/{id}
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2) {
        return `https://api.ashbyhq.com/posting-api/job-board/${parts[0]}/job/${parts[1]}`;
      }
    }
  } catch (_) { }
  return null;
}

/**
 * Resolves SmartRecruiters Public Posting API endpoint.
 */
function resolveSmartRecruitersApi(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (hostMatchesDomain(parsed.hostname, 'smartrecruiters.com')) {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2) {
        return `https://api.smartrecruiters.com/v1/companies/${parts[0]}/postings/${parts[1]}`;
      }
    }
  } catch (_) { }
  return null;
}

/**
 * Resolves Workable Public API endpoint.
 */
function resolveWorkableApi(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (hostMatchesDomain(parsed.hostname, 'workable.com')) {
      const match = parsed.pathname.match(/\/([^/]+)\/j\/([A-Za-z0-9]+)/i);
      if (match) {
        return `https://apply.workable.com/api/v3/accounts/${match[1]}/jobs/${match[2]}`;
      }
    }
  } catch (_) { }
  return null;
}

/**
 * Universal ATS Resolver: maps a URL to its canonical ATS vendor and API endpoint.
 */
function resolveAtsApi(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const url = rawUrl.trim();

  const workdayUrl = resolveWorkdayCxs(url);
  if (workdayUrl) return { ats: 'workday', apiUrl: workdayUrl };

  const ghUrl = resolveGreenhouseApi(url);
  if (ghUrl) return { ats: 'greenhouse', apiUrl: ghUrl };

  const leverUrl = resolveLeverApi(url);
  if (leverUrl) return { ats: 'lever', apiUrl: leverUrl };

  const ashbyUrl = resolveAshbyApi(url);
  if (ashbyUrl) return { ats: 'ashby', apiUrl: ashbyUrl };

  const srUrl = resolveSmartRecruitersApi(url);
  if (srUrl) return { ats: 'smartrecruiters', apiUrl: srUrl };

  const workableUrl = resolveWorkableApi(url);
  if (workableUrl) return { ats: 'workable', apiUrl: workableUrl };

  try {
    const parsed = new URL(url);
    if (hostMatchesDomain(parsed.hostname, 'jobbank.gc.ca')) return { ats: 'jobbank', apiUrl: url };
    if (hostMatchesDomain(parsed.hostname, 'linkedin.com') || hostMatchesDomain(parsed.hostname, 'licdn.com')) return { ats: 'linkedin', apiUrl: url };
  } catch (_) { }

  return null;
}

/**
 * Unfurls redirect and tracking links (e.g. Adzuna, Indeed, bit.ly) to the canonical target URL.
 * Validates every redirect hop against SSRF private-IP rules.
 */
async function unfurlUrl(rawUrl, timeoutMs = 8000, externalSignal = null, maxBytes = 64 * 1024) {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  try {
    const combinedSignal = createCombinedSignal(externalSignal, timeoutMs);
    const { finalUrl } = await safeExternalFetch(rawUrl, {
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT },
      signal: combinedSignal
    }, 5, maxBytes);
    return finalUrl || rawUrl;
  } catch (_) {
    return rawUrl;
  }
}

/**
 * Checks if an existing job description is already complete, rich, and non-truncated.
 * Returns true if text is >= 800 characters, does not end in mid-sentence truncation markers,
 * and contains structured requirements or bullet lines.
 */
function isJobDescriptionSufficient(desc) {
  if (!desc || typeof desc !== 'string') return false;
  const trimmed = desc.trim();
  if (trimmed.length < 800) return false;
  // If text ends with an ellipsis or mid-word truncation marker, it is not sufficient
  if (/\.{3,}$|[…\u2026]$/.test(trimmed)) return false;
  // Must contain structured bullet breaks or standard section markers
  return /(?:\n[-*•] |\n\d{1,2}[.)] |(?:requirements|qualifications|responsibilities|experience|skills|what you'll bring|what you will bring|must have|who you are))/i.test(trimmed);
}

/**
 * Classifies how complete a job description is for scoring confidence & UI transparency:
 *   - 'full'    : Rich, non-truncated posting (>= 800 chars with structure or >= 1200 chars clean)
 *   - 'partial' : Medium non-truncated posting (>= 600 chars without trailing aggregator ellipsis)
 *   - 'preview' : Short (< 600 chars) or trailing-ellipsis aggregator teaser snippet
 */
function classifyJdCompleteness(desc, wasHydrated = false) {
  if (!desc || typeof desc !== 'string') return 'preview';
  const trimmed = desc.trim();
  if (!trimmed) return 'preview';
  const endsWithEllipsis = /(?:\.{3,}|[…\u2026])\s*$/.test(trimmed);
  if (isJobDescriptionSufficient(trimmed) || (!endsWithEllipsis && trimmed.length >= 1200)) {
    return 'full';
  }
  if (!endsWithEllipsis && trimmed.length >= 600 && (wasHydrated || /\n/.test(trimmed))) {
    return 'partial';
  }
  return 'preview';
}

/**
 * Fetches full job description using native HTTPS / fetch with timeout, byte cap, and abort signal.
 * Reuses sufficient initial descriptions immediately (0 network overhead),
 * never overwrites existingSnippet with a shorter string, and resolves end-links via ATS routing.
 */
async function fetchFullJobDescription(jobUrl, existingSnippet = '', opts = {}) {
  const currentSnippet = String(existingSnippet || '').trim();
  const externalSignal = opts && opts.signal ? opts.signal : null;
  const timeoutMs = (opts && Number(opts.timeoutMs) > 0) ? Number(opts.timeoutMs) : DEFAULT_TIMEOUT_MS;
  const maxBytes = (opts && Number(opts.maxBytes) > 0) ? Number(opts.maxBytes) : (externalSignal ? BATCH_HYDRATION_MAX_BYTES : 2 * 1024 * 1024);

  if (externalSignal && externalSignal.aborted) {
    return currentSnippet;
  }

  // First-Response Gate: If existing text is already rich and non-truncated, reuse it immediately (0 network calls)
  if (isJobDescriptionSufficient(currentSnippet)) {
    return currentSnippet;
  }

  if (!jobUrl || typeof jobUrl !== 'string') {
    return currentSnippet;
  }

  let url = jobUrl.trim();
  if (!url || url.includes('google.com/search')) {
    return currentSnippet;
  }

  // 0. Aggregator redirect unfurling
  if (/(?:adzuna\.[a-z.]+\/land|indeed\.[a-z.]+\/rc\/clk|indeed\.[a-z.]+\/viewjob|ziprecruiter\.[a-z.]+\/clk|bit\.ly|t\.co|lnkd\.in)/i.test(url)) {
    try {
      const unfurled = await unfurlUrl(url, Math.min(timeoutMs, 8000), externalSignal);
      if (unfurled && unfurled !== url) {
        url = unfurled;
      }
    } catch (_) { }
  }

  if (externalSignal && externalSignal.aborted) return currentSnippet;

  // 1. Direct Public ATS APIs & Board Endpoints
  const atsInfo = resolveAtsApi(url);

  // A. Canada Job Bank check
  if (atsInfo && atsInfo.ats === 'jobbank') {
    try {
      const numMatch = url.match(/jobposting\/([0-9]+)/i) || url.match(/\/([0-9]{5,})/i);
      const jbResult = await withAbortSignal(fetchJobBankDetails(numMatch ? numMatch[1] : url), externalSignal);
      if (jbResult) {
        const formatted = htmlToStructuredText(jbResult);
        if (formatted.length > currentSnippet.length) return formatted;
      }
    } catch (_) { }
  }

  // B. LinkedIn Guest API check
  if (atsInfo && atsInfo.ats === 'linkedin') {
    try {
      const numMatch = url.match(/-([0-9]{5,})/i) || url.match(/\/([0-9]{5,})/i);
      if (numMatch && numMatch[1]) {
        const fullDesc = await withAbortSignal(fetchLinkedInJobDetails(numMatch[1]), externalSignal);
        if (fullDesc) {
          const formatted = htmlToStructuredText(fullDesc);
          if (formatted.length > currentSnippet.length) return formatted;
        }
      }
    } catch (_) { }
  }

  if (externalSignal && externalSignal.aborted) return currentSnippet;

  // C. Workday CXS
  if (atsInfo && atsInfo.ats === 'workday') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: createCombinedSignal(externalSignal, timeoutMs)
      });
      if (res.ok) {
        const data = await res.json();
        const posting = data.jobPostingInfo || data;
        const body = posting.jobDescription || posting.description || '';
        if (body && body.length > 200) {
          const formatted = htmlToStructuredText(body);
          if (formatted.length > currentSnippet.length) return formatted;
        }
      }
    } catch (_) { }
  }

  // D. Greenhouse API
  if (atsInfo && atsInfo.ats === 'greenhouse') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: createCombinedSignal(externalSignal, timeoutMs)
      });
      if (res.ok) {
        const data = await res.json();
        const content = data.content || '';
        if (content && content.length > 200) {
          const formatted = htmlToStructuredText(content);
          if (formatted.length > currentSnippet.length) return formatted;
        }
      }
    } catch (_) { }
  }

  // E. Lever API
  if (atsInfo && atsInfo.ats === 'lever') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: createCombinedSignal(externalSignal, timeoutMs)
      });
      if (res.ok) {
        const data = await res.json();
        let fullText = (data.description || '') + '\n';
        if (Array.isArray(data.lists)) {
          for (const list of data.lists) {
            fullText += `\n### ${list.text || 'Requirements'}\n` + (list.content || '');
          }
        }
        if (data.additional) fullText += '\n' + data.additional;
        if (fullText.length > 200) {
          const formatted = htmlToStructuredText(fullText);
          if (formatted.length > currentSnippet.length) return formatted;
        }
      }
    } catch (_) { }
  }

  // F. Ashby API
  if (atsInfo && atsInfo.ats === 'ashby') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: createCombinedSignal(externalSignal, timeoutMs)
      });
      if (res.ok) {
        const data = await res.json();
        const body = data.descriptionHtml || data.description || '';
        if (body && body.length > 200) {
          const formatted = htmlToStructuredText(body);
          if (formatted.length > currentSnippet.length) return formatted;
        }
      }
    } catch (_) { }
  }

  // G. SmartRecruiters API
  if (atsInfo && atsInfo.ats === 'smartrecruiters') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: createCombinedSignal(externalSignal, timeoutMs)
      });
      if (res.ok) {
        const data = await res.json();
        const sections = (data.jobAd && data.jobAd.sections) || {};
        let body = '';
        if (sections.jobDescription && sections.jobDescription.text) body += sections.jobDescription.text + '\n';
        if (sections.qualifications && sections.qualifications.text) body += '\n### Qualifications\n' + sections.qualifications.text + '\n';
        if (sections.additionalInformation && sections.additionalInformation.text) body += sections.additionalInformation.text;
        if (body && body.length > 200) {
          const formatted = htmlToStructuredText(body);
          if (formatted.length > currentSnippet.length) return formatted;
        }
      }
    } catch (_) { }
  }

  // H. Workable API
  if (atsInfo && atsInfo.ats === 'workable') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: createCombinedSignal(externalSignal, timeoutMs)
      });
      if (res.ok) {
        const data = await res.json();
        let body = (data.description || '') + '\n';
        if (data.requirements) body += '\n### Requirements\n' + data.requirements + '\n';
        if (data.benefits) body += '\n### Benefits\n' + data.benefits;
        if (body && body.length > 200) {
          const formatted = htmlToStructuredText(body);
          if (formatted.length > currentSnippet.length) return formatted;
        }
      }
    } catch (_) { }
  }

  if (externalSignal && externalSignal.aborted) return currentSnippet;

  // 2. General Web Page: Schema.org JSON-LD and clean DOM extraction (SSRF-guarded & byte-capped)
  try {
    const { res: pageRes, readTextCapped } = await safeExternalFetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
      signal: createCombinedSignal(externalSignal, timeoutMs)
    }, 5, maxBytes);

    if (pageRes.ok) {
      const html = await readTextCapped();

      // Check Schema.org JSON-LD first (beats messy DOM rendering)
      const structured = parseStructuredJobHtml(html, url);
      if (structured && structured.description && structured.description.length > 300 && structured.description.length > currentSnippet.length) {
        return structured.description;
      }
    }
  } catch (_) { }

  // Fallback to original snippet if network/extraction did not produce a richer text
  return currentSnippet;
}

/**
 * Parses an HTML job posting page using node-html-parser (zero-CVE CSS-selector DOM engine)
 * to extract structured { title, company, location, work_mode, salary, description, extraction_method }.
 * Shared by both Job Scan hydration and #custom 1-click URL auto-import.
 */
function humanizeCompanySlug(slug) {
  if (!slug) return '';
  let s = decodeURIComponent(String(slug)).trim();
  s = s.replace(/(?:[_-](?:external|internal|careers?|jobs?|global|portal|site|us|ca|uk|eu|apac|corp|corporate|recruiting|talent))+$/i, '');
  s = s.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || /^(external|internal|careers?|jobs?|apply|boards?|portal|workday|greenhouse|lever|ashby|smartrecruiters|linkedin|indeed)$/i.test(s)) {
    return '';
  }
  return s.split(' ').map(w => (w.length <= 3 && w === w.toUpperCase()) ? w : (w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

function inferCompanyFromAtsUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    const parts = parsed.pathname.split('/').filter(Boolean);

    // Workday: <tenant>.wd<N>.myworkdayjobs.com/[en-US/]<PortalSlug>/job/...
    if (host.endsWith('.myworkdayjobs.com') || host.endsWith('.myworkdaysite.com')) {
      const jobIdx = parts.findIndex(p => p.toLowerCase() === 'job' || p.toLowerCase() === 'details');
      const beforeJob = jobIdx > 0 ? parts.slice(0, jobIdx) : parts;
      const nonLocale = beforeJob.filter(p => !/^[a-z]{2}(?:-[a-z]{2})?$/i.test(p));
      if (nonLocale.length > 0) {
        const fromSlug = humanizeCompanySlug(nonLocale[nonLocale.length - 1]);
        if (fromSlug) return fromSlug;
      }
      const tenant = host.split('.')[0];
      return humanizeCompanySlug(tenant);
    }

    // Greenhouse / Lever / Ashby / SmartRecruiters: <host>/<company>/...
    if (
      host === 'boards.greenhouse.io' ||
      host === 'job-boards.greenhouse.io' ||
      host === 'jobs.lever.co' ||
      host === 'jobs.ashbyhq.com' ||
      host === 'jobs.smartrecruiters.com'
    ) {
      if (parts.length > 0) return humanizeCompanySlug(parts[0]);
    }

    // Subdomain ATS: <company>.bamboohr.com / breezy.hr / recruitee.com / applytojob.com
    if (
      host.endsWith('.bamboohr.com') ||
      host.endsWith('.breezy.hr') ||
      host.endsWith('.recruitee.com') ||
      host.endsWith('.applytojob.com')
    ) {
      return humanizeCompanySlug(host.split('.')[0]);
    }
  } catch (_) {}
  return '';
}

function parseStructuredJobHtml(html, sourceUrl = '') {
  if (!html || typeof html !== 'string') return null;

  // 1. Schema.org JSON-LD JobPosting (highest fidelity)
  const jsonLd = extractJsonLdJobPosting(html);
  if (jsonLd && jsonLd.description && jsonLd.description.length >= 120) {
    return {
      title: jsonLd.title || '',
      company: jsonLd.company || inferCompanyFromAtsUrl(sourceUrl) || '',
      location: jsonLd.location || '',
      work_mode: jsonLd.work_mode || '',
      salary: jsonLd.salary || '',
      description: jsonLd.description,
      extraction_method: 'json-ld'
    };
  }

  // 2. DOM + OpenGraph extraction via node-html-parser
  let root;
  try {
    root = parseHtml(html, { lowerCaseTagName: false, comment: false });
  } catch (_) {
    return null;
  }

  const getMeta = (sel) => {
    try {
      const el = root.querySelector(sel);
      return el ? decodeHtmlEntities(String(el.getAttribute('content') || '')).trim() : '';
    } catch (_) { return ''; }
  };

  let rawTitle = getMeta('meta[property="og:title"]')
    || getMeta('meta[name="twitter:title"]')
    || (root.querySelector('h1') ? decodeHtmlEntities(root.querySelector('h1').text).replace(/\s+/g, ' ').trim() : '')
    || (root.querySelector('title') ? decodeHtmlEntities(root.querySelector('title').text).replace(/\s+/g, ' ').trim() : '');

  let company = getMeta('meta[property="og:site_name"]') || '';
  if (/^(workday|greenhouse|lever|ashby|smartrecruiters|bamboohr|linkedin|indeed|glassdoor|adzuna)$/i.test(company.trim())) {
    company = '';
  }
  if (!company && sourceUrl) {
    company = inferCompanyFromAtsUrl(sourceUrl);
  }
  if (rawTitle && /\s+(?:at|@|\||-|–|—)\s+/.test(rawTitle)) {
    const parts = rawTitle.split(/\s+(?:at|@|\||–|—)\s+/);
    if (parts.length >= 2) {
      rawTitle = parts[0].trim();
      if (!company) company = parts[1].replace(/\s*[-|–—].*$/, '').trim();
    }
  }
  if (!company && sourceUrl) {
    try {
      const host = new URL(sourceUrl).hostname.replace(/^www\./i, '');
      const base = host.split('.')[0];
      if (base && !/^(jobs|careers|boards|apply|linkedin|indeed|adzuna|glassdoor|workday)$/i.test(base)) {
        company = base.charAt(0).toUpperCase() + base.slice(1);
      }
    } catch (_) { }
  }

  // Strip chrome nodes before isolating primary job container
  for (const tag of ['script', 'style', 'noscript', 'nav', 'footer', 'svg', 'iframe']) {
    try { root.querySelectorAll(tag).forEach(n => n.remove()); } catch (_) { }
  }

  const containerSelectors = [
    '[class*="job-description"]',
    '[id*="job-description"]',
    '[class*="job_description"]',
    '[class*="posting-content"]',
    '[class*="description-section"]',
    '[class*="jobDetail"]',
    '[class*="job-content"]',
    'main',
    'article'
  ];

  let bestHtml = '';
  for (const sel of containerSelectors) {
    try {
      const node = root.querySelector(sel);
      if (node) {
        const inner = node.innerHTML || '';
        if (inner.length > bestHtml.length) bestHtml = inner;
        if (bestHtml.length >= 600) break;
      }
    } catch (_) { }
  }

  const description = htmlToStructuredText(bestHtml || (root.querySelector('body')?.innerHTML || html));
  const locHint = /\b(remote|télétravail|homeoffice|remoto)\b/i.test(`${rawTitle} ${description.slice(0, 600)}`) ? 'Remote' : '';
  const workMode = locHint ? 'remote' : (/\b(hybrid|hybride|híbrido)\b/i.test(`${rawTitle} ${description.slice(0, 600)}`) ? 'hybrid' : '');

  return {
    title: rawTitle.slice(0, 150),
    company: company.slice(0, 120),
    location: locHint,
    work_mode: workMode,
    salary: '',
    description,
    extraction_method: 'dom-parser'
  };
}

/**
 * SSRF-hardened structured job importer for #custom 1-click URL auto-fill.
 * Tries public ATS JSON APIs first, then falls back to node-html-parser JSON-LD + DOM extraction.
 */
async function extractStructuredJobFromUrl(rawUrl, opts = {}) {
  const timeoutMs = (opts && Number(opts.timeoutMs) > 0) ? Number(opts.timeoutMs) : 10000;
  const maxBytes = (opts && Number(opts.maxBytes) > 0) ? Number(opts.maxBytes) : 1536 * 1024;
  await validatePublicUrl(rawUrl);

  const atsInfo = resolveAtsApi(rawUrl);
  if (atsInfo && ['greenhouse', 'lever', 'ashby', 'workday'].includes(atsInfo.ats)) {
    try {
      const { res, readTextCapped } = await safeExternalFetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs)
      }, 5, maxBytes);
      if (res.ok) {
        const data = JSON.parse(await readTextCapped());
        if (atsInfo.ats === 'greenhouse' && data.content) {
          return {
            title: decodeHtmlEntities(String(data.title || '')).trim(),
            company: decodeHtmlEntities(String(data.company_name || '')).trim() || inferCompanyFromAtsUrl(rawUrl),
            location: decodeHtmlEntities(String(data.location?.name || '')).trim(),
            work_mode: /\bremote\b/i.test(String(data.location?.name || '')) ? 'remote' : '',
            salary: '',
            description: htmlToStructuredText(data.content),
            extraction_method: 'ats-greenhouse'
          };
        }
        if (atsInfo.ats === 'lever' && (data.descriptionPlain || data.description)) {
          const lists = Array.isArray(data.lists) ? data.lists.map(l => `${l.text}\n${htmlToStructuredText(l.content || '')}`).join('\n\n') : '';
          return {
            title: String(data.text || '').trim(),
            company: inferCompanyFromAtsUrl(rawUrl),
            location: String(data.categories?.location || '').trim(),
            work_mode: String(data.workplaceType || '').toLowerCase(),
            salary: '',
            description: `${htmlToStructuredText(data.description || data.descriptionPlain || '')}\n\n${lists}`.trim(),
            extraction_method: 'ats-lever'
          };
        }
        if (atsInfo.ats === 'workday' && (data.jobPostingInfo?.jobDescription || data.description)) {
          const p = data.jobPostingInfo || data;
          return {
            title: String(p.title || '').trim(),
            company: String(p.hiringOrganization?.name || data.hiringOrganization?.name || '').trim() || inferCompanyFromAtsUrl(rawUrl),
            location: String(p.location || '').trim(),
            work_mode: String(p.remoteType || '').toLowerCase().includes('remote') ? 'remote' : '',
            salary: '',
            description: htmlToStructuredText(p.jobDescription || p.description || ''),
            extraction_method: 'ats-workday'
          };
        }
      }
    } catch (_) { }
  }

  const { res: pageRes, finalUrl, readTextCapped } = await safeExternalFetch(rawUrl, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9'
    },
    signal: AbortSignal.timeout(timeoutMs)
  }, 5, maxBytes);

  if (!pageRes.ok) {
    throw new Error(`Employer site returned HTTP ${pageRes.status}. Please copy and paste the job description directly.`);
  }

  const html = await readTextCapped();
  const parsed = parseStructuredJobHtml(html, finalUrl || rawUrl);
  if (!parsed || !parsed.description || parsed.description.length < 120) {
    throw new Error('This employer page requires JavaScript or login to display the posting. Please copy and paste the job description text below.');
  }
  return { ...parsed, url: finalUrl || rawUrl };
}

module.exports = {
  fetchFullJobDescription,
  isJobDescriptionSufficient,
  classifyJdCompleteness,
  unfurlUrl,
  resolveAtsApi,
  decodeHtmlEntities,
  htmlToStructuredText,
  extractJsonLdJobPosting,
  parseStructuredJobHtml,
  inferCompanyFromAtsUrl,
  extractStructuredJobFromUrl,
  resolveWorkdayCxs,
  resolveGreenhouseApi,
  resolveLeverApi,
  resolveAshbyApi,
  isPrivateOrReservedIp,
  validatePublicUrl,
  safeExternalFetch,
  resolveSmartRecruitersApi,
  resolveWorkableApi
};

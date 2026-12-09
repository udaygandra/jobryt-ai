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

const DEFAULT_TIMEOUT_MS = 10000;
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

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
            if (desc && desc.length > 200) {
              return {
                title: typeof title === 'string' ? title.trim() : '',
                description: htmlToStructuredText(desc),
                company: c.hiringOrganization && typeof c.hiringOrganization === 'object' ? c.hiringOrganization.name : ''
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
  const records = await dns.lookup(host, { all: true });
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
 * SSRF-safe external fetch: validates every hop manually (<= 5 redirects) and caps body size (2 MB).
 */
async function safeExternalFetch(rawUrl, opts = {}, maxRedirects = 5, maxBytes = 2 * 1024 * 1024) {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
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
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > maxBytes) {
            chunks.push(value.slice(0, Math.max(0, value.byteLength - (total - maxBytes))));
            try { await reader.cancel(); } catch (_) {}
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
  } catch (_) {}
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
  } catch (_) {}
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
  } catch (_) {}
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
  } catch (_) {}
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
  } catch (_) {}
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
  } catch (_) {}
  return null;
}

/**
 * CareerOps-Grade ATS Resolver: maps a URL to its canonical ATS vendor and API endpoint.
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
  } catch (_) {}

  return null;
}

/**
 * Unfurls redirect and tracking links (e.g. Adzuna, Indeed, bit.ly) to the canonical target URL.
 * Validates every redirect hop against SSRF private-IP rules.
 */
async function unfurlUrl(rawUrl, timeoutMs = 8000) {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  try {
    const { finalUrl } = await safeExternalFetch(rawUrl, {
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(timeoutMs)
    });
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
 * Fetches full job description using native HTTPS / fetch with timeout.
 * Reuses sufficient initial descriptions immediately (0 network overhead),
 * and resolves end-links via CareerOps ATS routing for thin or truncated snippets.
 */
async function fetchFullJobDescription(jobUrl, existingSnippet = '') {
  const currentSnippet = String(existingSnippet || '').trim();

  // First-Response Gate: If existing text is already rich and non-truncated, reuse it immediately (0 network calls)
  if (isJobDescriptionSufficient(currentSnippet)) {
    return currentSnippet;
  }

  if (!jobUrl || typeof jobUrl !== 'string') {
    return currentSnippet;
  }

  let url = jobUrl.trim();

  // 0. Aggregator redirect unfurling
  if (/(?:adzuna\.[a-z.]+\/land|indeed\.[a-z.]+\/rc\/clk|indeed\.[a-z.]+\/viewjob|ziprecruiter\.[a-z.]+\/clk|bit\.ly|t\.co|lnkd\.in)/i.test(url)) {
    try {
      const unfurled = await unfurlUrl(url);
      if (unfurled && unfurled !== url) {
        url = unfurled;
      }
    } catch (_) {}
  }

  // 1. Direct Public ATS APIs & Board Endpoints
  const atsInfo = resolveAtsApi(url);

  // A. Canada Job Bank check
  if (atsInfo && atsInfo.ats === 'jobbank') {
    try {
      const numMatch = url.match(/jobposting\/([0-9]+)/i) || url.match(/\/([0-9]{5,})/i);
      const jbResult = await fetchJobBankDetails(numMatch ? numMatch[1] : url);
      if (jbResult && jbResult.length > currentSnippet.length) {
        return htmlToStructuredText(jbResult);
      }
    } catch (_) {}
  }

  // B. LinkedIn Guest API check
  if (atsInfo && atsInfo.ats === 'linkedin') {
    try {
      const numMatch = url.match(/-([0-9]{5,})/i) || url.match(/\/([0-9]{5,})/i);
      if (numMatch && numMatch[1]) {
        const fullDesc = await fetchLinkedInJobDetails(numMatch[1]);
        if (fullDesc && fullDesc.length > currentSnippet.length) {
          return htmlToStructuredText(fullDesc);
        }
      }
    } catch (_) {}
  }

  // C. Workday CXS
  if (atsInfo && atsInfo.ats === 'workday') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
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
    } catch (_) {}
  }

  // D. Greenhouse API
  if (atsInfo && atsInfo.ats === 'greenhouse') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
      });
      if (res.ok) {
        const data = await res.json();
        const content = data.content || '';
        if (content && content.length > 200) {
          const formatted = htmlToStructuredText(content);
          if (formatted.length > currentSnippet.length) return formatted;
        }
      }
    } catch (_) {}
  }

  // E. Lever API
  if (atsInfo && atsInfo.ats === 'lever') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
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
    } catch (_) {}
  }

  // F. Ashby API
  if (atsInfo && atsInfo.ats === 'ashby') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
      });
      if (res.ok) {
        const data = await res.json();
        const body = data.descriptionHtml || data.description || '';
        if (body && body.length > 200) {
          const formatted = htmlToStructuredText(body);
          if (formatted.length > currentSnippet.length) return formatted;
        }
      }
    } catch (_) {}
  }

  // G. SmartRecruiters API
  if (atsInfo && atsInfo.ats === 'smartrecruiters') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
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
    } catch (_) {}
  }

  // H. Workable API
  if (atsInfo && atsInfo.ats === 'workable') {
    try {
      const res = await fetch(atsInfo.apiUrl, {
        headers: { 'User-Agent': USER_AGENT, 'Accept': 'application/json' },
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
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
    } catch (_) {}
  }

  // 2. General Web Page: Schema.org JSON-LD and clean DOM extraction (SSRF-guarded)
  try {
    const { res: pageRes, readTextCapped } = await safeExternalFetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
    });

    if (pageRes.ok) {
      const html = await readTextCapped();

      // Check Schema.org JSON-LD first (beats messy DOM rendering)
      const jsonLdPosting = extractJsonLdJobPosting(html);
      if (jsonLdPosting && jsonLdPosting.description && jsonLdPosting.description.length > 300) {
        return jsonLdPosting.description;
      }

      // Isolate main content body
      const mainMatch = html.match(/<(?:main|article|section)\b[^>]*>([\s\S]*?)<\/(?:main|article|section)>/i)
        || html.match(/<div\b[^>]*(?:id|class)=["'][^"']*(?:job-description|job_description|posting-content|description-section|jobDetail|job-content)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);

      const targetHtml = mainMatch ? mainMatch[1] : html;
      const parsedText = htmlToStructuredText(targetHtml);

      if (parsedText && parsedText.length > 300 && parsedText.length > currentSnippet.length) {
        return parsedText;
      }
    }
  } catch (_) {}

  // Fallback to original snippet if network/extraction did not produce a richer text
  return currentSnippet;
}

module.exports = {
  fetchFullJobDescription,
  isJobDescriptionSufficient,
  unfurlUrl,
  resolveAtsApi,
  decodeHtmlEntities,
  htmlToStructuredText,
  extractJsonLdJobPosting,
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

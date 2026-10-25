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

/**
 * Resolves Workday CXS public API endpoint from a *.myworkdayjobs.com URL.
 */
function resolveWorkdayCxs(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.includes('myworkdayjobs.com')) return null;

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
    if (parsed.hostname.includes('greenhouse.io')) {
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
    if (parsed.hostname.includes('lever.co')) {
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
    if (parsed.hostname.includes('ashbyhq.com')) {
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
 * Fetches full job description using native HTTPS / fetch with timeout.
 */
async function fetchFullJobDescription(jobUrl, existingSnippet = '') {
  const currentSnippet = String(existingSnippet || '').trim();

  // If existing text is already rich (>= 500 chars and has bullet or requirement markers), reuse it
  if (currentSnippet.length >= 500 && /(?:requirements|qualifications|responsibilities|experience|skills|what you'll bring|\n- |\n\* )/i.test(currentSnippet)) {
    return currentSnippet;
  }

  if (!jobUrl || typeof jobUrl !== 'string') {
    return currentSnippet;
  }

  const url = jobUrl.trim();

  // 1. Canada Job Bank check
  if (/(?:jobbank\.gc\.ca)/i.test(url)) {
    try {
      const numMatch = url.match(/jobposting\/([0-9]+)/i) || url.match(/\/([0-9]{5,})/i);
      const jbResult = await fetchJobBankDetails(numMatch ? numMatch[1] : url);
      if (jbResult && jbResult.length > currentSnippet.length) {
        return jbResult;
      }
    } catch (_) {}
  }

  // 2. LinkedIn Guest API check
  if (/(?:linkedin\.com|licdn\.com)/i.test(url)) {
    try {
      const numMatch = url.match(/-([0-9]{5,})/i) || url.match(/\/([0-9]{5,})/i);
      if (numMatch && numMatch[1]) {
        const fullDesc = await fetchLinkedInJobDetails(numMatch[1]);
        if (fullDesc && fullDesc.length > currentSnippet.length) {
          return fullDesc;
        }
      }
    } catch (_) {}
  }

  // 2. Direct Public ATS APIs
  // A. Workday CXS
  const workdayUrl = resolveWorkdayCxs(url);
  if (workdayUrl) {
    try {
      const res = await fetch(workdayUrl, {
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

  // B. Greenhouse API
  const ghUrl = resolveGreenhouseApi(url);
  if (ghUrl) {
    try {
      const res = await fetch(ghUrl, {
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

  // C. Lever API
  const leverUrl = resolveLeverApi(url);
  if (leverUrl) {
    try {
      const res = await fetch(leverUrl, {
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

  // D. Ashby API
  const ashbyUrl = resolveAshbyApi(url);
  if (ashbyUrl) {
    try {
      const res = await fetch(ashbyUrl, {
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

  // 3. General Web Page: Schema.org JSON-LD and clean DOM extraction
  try {
    const pageRes = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, 'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      redirect: 'follow'
    });

    if (pageRes.ok) {
      const html = await pageRes.text();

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
  decodeHtmlEntities,
  htmlToStructuredText,
  extractJsonLdJobPosting,
  resolveWorkdayCxs,
  resolveGreenhouseApi,
  resolveLeverApi,
  resolveAshbyApi
};

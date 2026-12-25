/**
 * linkedin-guest-scraper.js — High-Speed Zero-Auth LinkedIn Guest Portal Scraper
 *
 * Uses public unauthenticated LinkedIn guest job search and detail endpoints:
 *   - Search: https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search
 *   - Detail: https://www.linkedin.com/jobs-guest/jobs/api/jobPosting/{id}
 *
 * Features:
 *   - Zero authentication / API keys required.
 *   - Exponential backoff with jitter on 429 / 5xx responses.
 *   - Stream-safe HTML depth tracking (`extractDivContent`) avoiding regex nested div truncation.
 *   - Invisible character stripping and hidden element suppression.
 *   - Universal multi-country location handling.
 */

'use strict';

const crypto = require('crypto');

const SEARCH_URL = 'https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search';
const DETAIL_URL = 'https://www.linkedin.com/jobs-guest/jobs/api/jobPosting';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const INVISIBLE_CHARS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F­؜᠎​-‏‪-‮⁠-⁯︀-️﻿\u{E0000}-\u{E007F}\u{E0100}-\u{E01EF}]/gu;

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'
]);

/** Convert Unicode code point to string */
function numericEntity(cp) {
  return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
}

/** Decode common and numeric HTML entities */
function decodeHtmlEntities(text) {
  if (!text) return '';
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => numericEntity(parseInt(dec, 10)))
    .replace(/&#[xX]([0-9a-fA-F]+);/g, (_, hex) => numericEntity(parseInt(hex, 16)))
    .replace(/&nbsp;/g, ' ');
}

/** Recursively strip invisible characters */
function stripInvisible(value) {
  if (typeof value === 'string') return value.replace(INVISIBLE_CHARS, '');
  if (Array.isArray(value)) return value.map(stripInvisible);
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const res = {};
    for (const [k, v] of Object.entries(value)) {
      res[k] = stripInvisible(v);
    }
    return res;
  }
  return value;
}

/** Detect if an opening tag hides content via CSS or attributes */
function isHiddenTag(attrs) {
  if (!attrs) return false;
  if (/\bhidden\b/i.test(attrs)) return true;
  if (/style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)[^"']*["']/i.test(attrs)) {
    return true;
  }
  return false;
}

/**
 * Drops comments, script/style/template blocks, and hidden elements
 */
function visibleHtml(html) {
  if (!html) return '';
  const src = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<(script|style|template)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, '');

  const open = /<([a-zA-Z][a-zA-Z0-9-]*)(\s[^>]*)?>/g;
  const kept = [];
  let from = 0;
  let m;

  while ((m = open.exec(src)) !== null) {
    if (!m[2] || !isHiddenTag(m[2])) continue;
    const tag = m[1].toLowerCase();
    let end = open.lastIndex;

    if (!VOID_TAGS.has(tag) && !m[0].endsWith('/>')) {
      const same = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
      same.lastIndex = end;
      end = src.length;
      let depth = 1;
      let s;
      while ((s = same.exec(src)) !== null) {
        if (s[1]) depth--;
        else if (!s[0].endsWith('/>')) depth++;
        if (depth === 0) {
          end = same.lastIndex;
          break;
        }
      }
    }
    kept.push(src.slice(from, m.index));
    from = end;
    open.lastIndex = end;
  }
  kept.push(src.slice(from));
  return kept.join('');
}

function stripTags(html) {
  return visibleHtml(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function clean(html) {
  return decodeHtmlEntities(stripTags(html));
}

/**
 * Extract inner HTML of a div by class, counting tag depth so nested divs don't truncate early
 */
function extractDivContent(html, className) {
  if (!html || !className) return null;
  const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const openRe = new RegExp(`<div[^>]*class="[^"]*${escaped}[^"]*"[^>]*>`, 'i');
  const open = openRe.exec(html);
  if (!open) return null;

  let i = open.index + open[0].length;
  let depth = 1;

  while (depth > 0 && i < html.length) {
    const nextOpen = html.indexOf('<div', i);
    const nextClose = html.indexOf('</div>', i);

    if (nextClose === -1) return null;

    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth++;
      i = nextOpen + 4;
    } else {
      depth--;
      i = nextClose + 6;
    }
  }

  return html.slice(open.index + open[0].length, i - 6);
}

/**
 * Fetch HTML with exponential backoff on 429 / 5xx
 */
async function htmlFetch(url, options = {}) {
  const maxRetries = options.maxRetries !== undefined ? options.maxRetries : 4;
  let delay = options.initialDelay || 500;
  const fetchFn = options.fetchFn || globalThis.fetch;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchFn(url, {
        headers: {
          'User-Agent': UA,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'X-Requested-With': 'XMLHttpRequest',
          ...(options.headers || {})
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(options.timeout || 12000)
      });

      if (response.status === 429 || response.status >= 500) {
        if (attempt === maxRetries) {
          throw new Error(`Request failed after ${maxRetries} retries: HTTP ${response.status}`);
        }
        const jitter = Math.floor(Math.random() * 400);
        await new Promise((r) => setTimeout(r, delay + jitter));
        delay = Math.min(delay * 2, 8000);
        continue;
      }

      if (response.status === 404) return '';
      if (!response.ok) {
        throw new Error(`Request failed: HTTP ${response.status} ${response.statusText}`);
      }

      return await response.text();
    } catch (err) {
      if (attempt === maxRetries) throw err;
      const jitter = Math.floor(Math.random() * 400);
      await new Promise((r) => setTimeout(r, delay + jitter));
      delay = Math.min(delay * 2, 8000);
    }
  }
  return '';
}

/**
 * Parse job cards from search response HTML
 */
function parseJobCards(html) {
  if (!html) return [];
  const results = [];
  const chunks = html.split(/data-entity-urn="urn:li:jobPosting:/).slice(1);

  for (const chunk of chunks) {
    const idMatch = chunk.match(/^(\d+)/);
    if (!idMatch) continue;
    const id = idMatch[1];

    const linkMatch = chunk.match(/class="base-card__full-link[^"]*"[^>]*href="([^"]+)"/i);
    const url = linkMatch ? decodeHtmlEntities(linkMatch[1]).split('?')[0] : `https://www.linkedin.com/jobs/view/${id}`;

    let title = null;
    const h3 = chunk.match(/class="base-search-card__title"[^>]*>([\s\S]*?)<\/h3>/i);
    if (h3) title = clean(h3[1]);
    if (!title) {
      const sr = chunk.match(/class="sr-only"[^>]*>([\s\S]*?)<\/span>/i);
      if (sr) title = clean(sr[1]);
    }
    if (!title) continue;

    let company = null;
    let companyUrl = null;
    const sub = chunk.match(/class="base-search-card__subtitle"[^>]*>([\s\S]*?)<\/h4>/i);
    if (sub) {
      const a = sub[1].match(/href="([^"]+)"/i);
      if (a) companyUrl = decodeHtmlEntities(a[1]).split('?')[0];
      company = clean(sub[1]) || null;
    }

    const loc = chunk.match(/class="job-search-card__location"[^>]*>([\s\S]*?)<\/span>/i);
    const location = loc ? clean(loc[1]) || null : null;
    const dt = chunk.match(/class="job-search-card__listdate[^"]*"[^>]*datetime="([^"]+)"/i);
    const date = dt ? dt[1] : null;

    results.push({
      id,
      title,
      company,
      companyUrl,
      location,
      date,
      url
    });
  }

  return results;
}

/**
 * Parse single job detail HTML
 */
function parseJobDetail(html, id) {
  if (!html) return null;
  const titleMatch = html.match(/class="(?:top-card-layout__title|topcard__title)[^"]*"[^>]*>([\s\S]*?)<\/h[12]>/i);
  const title = titleMatch ? clean(titleMatch[1]) : '(untitled)';

  const orgMatch = html.match(/class="topcard__org-name-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
  const company = orgMatch ? clean(orgMatch[2]) || null : null;
  const companyUrl = orgMatch ? decodeHtmlEntities(orgMatch[1]).split('?')[0] : null;

  const locMatch = html.match(/class="topcard__flavor topcard__flavor--bullet"[^>]*>([\s\S]*?)<\/span>/i);
  const location = locMatch ? clean(locMatch[1]) || null : null;

  // Extract description block cleanly
  let description = null;
  const descHtml =
    extractDivContent(html, 'show-more-less-html__markup') ||
    extractDivContent(html, 'description__text');

  if (descHtml) {
    const withBreaks = visibleHtml(descHtml)
      .replace(/\s+/g, ' ')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/(p|li|ul|ol|div|h\d)>/gi, '\n');

    description = withBreaks
      .split('\n')
      .map(clean)
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() || null;
  }

  // Job criteria
  const criteria = {};
  const itemRe =
    /class="description__job-criteria-subheader"[^>]*>([\s\S]*?)<\/h3>[\s\S]*?class="description__job-criteria-text[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
  let cm;
  while ((cm = itemRe.exec(html)) !== null) {
    criteria[clean(cm[1]).toLowerCase()] = clean(cm[2]);
  }

  // Closed status detection & posted-time-ago text extraction
  const descStart = html.search(/class="(?:show-more-less-html__markup|description__text)/i);
  const topcard = descStart === -1 ? html : html.slice(0, descStart);
  const isActive = !/closed-job__flavor|no longer accepting applications/i.test(topcard);
  const postedMatch = topcard.match(/class="[^"]*posted-time-ago__text[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
  const postedText = postedMatch ? clean(postedMatch[1]) || null : null;

  return {
    id,
    title,
    company,
    companyUrl,
    location,
    date: null,
    postedText,
    url: `https://www.linkedin.com/jobs/view/${id}`,
    description,
    seniority: criteria['seniority level'] || null,
    employmentType: criteria['employment type'] || null,
    jobFunction: criteria['job function'] || null,
    industries: criteria['industries'] || null,
    isActive
  };
}

/** Convert job-age in days to LinkedIn f_TPR parameter */
function jobageToTPR(days) {
  if (!days || days <= 0 || days >= 9999) return null;
  return `r${days * 86400}`;
}

/** Workplace-type flag: on-site=1, remote=2, hybrid=3 */
function workTypeFlag(mode) {
  switch ((mode || '').toLowerCase()) {
    case 'remote':
      return '2';
    case 'hybrid':
      return '3';
    case 'onsite':
    case 'on-site':
      return '1';
    default:
      return null;
  }
}

/** Normalize LinkedIn ID from raw ID, URN, or URL */
function normalizeLinkedInId(input) {
  if (!input) return null;
  const trimmed = String(input).trim();
  const urn = trimmed.match(/urn:li:jobPosting:(\d+)/);
  if (urn) return urn[1];
  if (/^\d{6,}$/.test(trimmed)) return trimmed;

  const hasScheme = /^https?:\/\//i.test(trimmed);
  if (hasScheme || /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
    try {
      const parsed = new URL(hasScheme ? trimmed : `https://${trimmed}`);
      if (!/(^|\.)linkedin\.com$/i.test(parsed.hostname)) return null;
      const path = parsed.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d{6,})\/?$/);
      return path ? path[1] : null;
    } catch {
      return null;
    }
  }

  const slug = trimmed.match(/^[a-z0-9-]*-(\d{6,})$/i);
  return slug ? slug[1] : null;
}

/**
 * High-level search function
 */
async function searchLinkedInGuest(options = {}) {
  const params = new URLSearchParams();
  if (options.query) params.set('keywords', options.query);
  if (options.location) params.set('location', options.location);

  const tpr = jobageToTPR(options.jobage);
  if (tpr) params.set('f_TPR', tpr);

  const wt = workTypeFlag(options.remote);
  if (wt) params.set('f_WT', wt);

  const page = options.page || 1;
  params.set('start', String((page - 1) * 25));

  const targetUrl = `${SEARCH_URL}?${params.toString()}`;
  const html = await htmlFetch(targetUrl, options);
  let cards = stripInvisible(parseJobCards(html));

  if (options.limit !== undefined && options.limit > 0) {
    cards = cards.slice(0, options.limit);
  }

  return {
    url: targetUrl,
    page,
    count: cards.length,
    results: cards
  };
}

/**
 * High-level job detail retrieval
 */
async function getLinkedInJobDetail(idOrUrl, options = {}) {
  const id = normalizeLinkedInId(idOrUrl);
  if (!id) return null;

  const targetUrl = `${DETAIL_URL}/${id}`;
  const html = await htmlFetch(targetUrl, options);
  if (!html) return null;

  return stripInvisible(parseJobDetail(html, id));
}

module.exports = {
  SEARCH_URL,
  DETAIL_URL,
  htmlFetch,
  extractDivContent,
  visibleHtml,
  stripInvisible,
  decodeHtmlEntities,
  parseJobCards,
  parseJobDetail,
  jobageToTPR,
  workTypeFlag,
  normalizeLinkedInId,
  searchLinkedInGuest,
  getLinkedInJobDetail
};

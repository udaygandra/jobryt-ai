/**
 * scripts/engine/job-normalizer.js
 * Source-specific job-pulling adapters, nullable canonical schema,
 * cross-source deduplication (title + company + location + date),
 * and expired/reposted listing detection.
 */

'use strict';

const { extractJdVocabularyWithProvenance, normalizeJdMetadata } = require('./jd-analyzer');

function cleanMetaField(val) {
  if (!val) return null;
  let decodeFn = null;
  try { decodeFn = require('./jd-fetcher').decodeHtmlEntities; } catch (_) { }
  const decoded = typeof decodeFn === 'function' ? decodeFn(String(val)) : String(val);
  return decoded.replace(/\s+/g, ' ').trim() || null;
}

const EXPIRED_RE = /\b(?:this job is no longer available|no longer accepting applications|position has been filled|job expired|posting closed|applications? closed)\b/i;
const REPOST_RE = /\b(?:reposted\s+\d+\s+(?:hour|day|week|month)s?\s+ago|re-?posted)\b/i;

function normalizeToken(val) {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function dateBucket(postedAt) {
  if (!postedAt) return 'undated';
  const d = new Date(postedAt);
  if (Number.isNaN(d.getTime())) return 'undated';
  return d.toISOString().slice(0, 10);
}

/**
 * Computes cross-source dedupe key: title + company + location + date.
 */
function computeCrossSourceDedupeKey(job = {}) {
  const t = normalizeToken(job.title);
  const c = normalizeToken(job.company);
  if (!t || !c || c.length < 2) return '';
  const l = normalizeToken(job.location) || 'anyloc';
  const d = dateBucket(job.posted_at || job.created || job.postedDate);
  return `${t}:::${c}:::${l}:::${d}`;
}

/**
 * Detects expired or reposted listings.
 */
function isExpiredOrReposted(job = {}, now = Date.now()) {
  if (!job || typeof job !== 'object') return false;
  if (job.expired === true || job.is_expired === true) return true;
  if (job.is_repost === true || job.reposted === true) return true;

  if (job.expires_at) {
    const expMs = new Date(job.expires_at).getTime();
    if (!Number.isNaN(expMs) && expMs < now) return true;
  }

  const text = `${job.title || ''}\n${job.status_text || ''}\n${job.description || job.snippet || ''}`;
  if (EXPIRED_RE.test(text)) return true;
  if (REPOST_RE.test(text)) return true;

  return false;
}

/**
 * Source-specific adapter normalization. Missing fields stay null (never guessed).
 */
function normalizeJobFromSource(raw = {}, sourceOverride = null) {
  const src = String(sourceOverride || raw.source || raw.board || 'unknown').toLowerCase();
  const rawText = raw.raw_jd_text || raw.description || raw.snippet || '';

  const adapterFields = {
    title: raw.title || raw.job_title || raw.MatchedObjectDescriptor?.PositionTitle || null,
    company: raw.company || raw.company_name || raw.company?.display_name || raw.MatchedObjectDescriptor?.OrganizationName || null,
    location: raw.location?.display_name || raw.location || raw.city || raw.MatchedObjectDescriptor?.PositionLocationDisplay || null,
    url: raw.redirect_url || raw.job_url || raw.url || raw.PositionURI || null,
    posted_at: raw.posted_at || raw.created || raw.publication_date || raw.date_posted || null,
    expires_at: raw.expires_at || raw.closing_date || raw.ApplicationCloseDate || null
  };

  if (adapterFields.company && typeof adapterFields.company === 'object') {
    adapterFields.company = adapterFields.company.display_name || adapterFields.company.name || null;
  }

  const meta = normalizeJdMetadata({ ...raw, ...adapterFields }, rawText);
  const segmented = rawText ? extractJdVocabularyWithProvenance(rawText, adapterFields.title || '') : { language: 'en', blocks: [], vocabulary: [] };

  return {
    id: raw.id ? String(raw.id) : null,
    source: src,
    title: cleanMetaField(adapterFields.title),
    company: cleanMetaField(adapterFields.company),
    location: cleanMetaField(adapterFields.location),
    url: adapterFields.url ? String(adapterFields.url).trim() : null,
    posted_at: adapterFields.posted_at || null,
    expires_at: adapterFields.expires_at || null,
    is_repost: Boolean(raw.is_repost || raw.reposted || REPOST_RE.test(`${raw.title || ''}\n${raw.status_text || ''}`)),
    salary: meta.salary || null,
    work_model: meta.work_model || null,
    experience_years: meta.experience_years ?? null,
    education_req: meta.education_req || null,
    authorization_req: meta.authorization_req || null,
    language: segmented.language || null,
    raw_jd_text: rawText || null,
    segmented_sections: segmented.blocks || [],
    jd_vocabulary: segmented.vocabulary || []
  };
}

module.exports = {
  normalizeJobFromSource,
  computeCrossSourceDedupeKey,
  isExpiredOrReposted
};

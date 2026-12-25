/**
 * scripts/engine/board-response-normalizer.js — Unified Inbound Job Board Response Normalizer
 *
 * Normalizes heterogeneous raw responses from any global job board into a single
 * canonical listing DTO with:
 *   - Declarative board enum mapping via data/config/board-query-protocols.json
 *   - Zero circular remoteOnly flag fabrication
 *   - Zero hardcoded fallback cities (derives fallback from candidate request context)
 *   - Honest ISO date parsing (null if absent/unparseable, never fabricated "now")
 */

'use strict';

const {
  loadBoardProtocols,
  resolveCanonicalWorkMode
} = require('./board-requests');

function decodeBasicEntities(str = '') {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .trim();
}

function parseHonestIsoDate(rawDate) {
  if (rawDate === null || rawDate === undefined || rawDate === '') return null;
  try {
    if (typeof rawDate === 'number') {
      const ms = rawDate < 1e12 ? rawDate * 1000 : rawDate;
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? null : d.toISOString();
    }
    const d = new Date(String(rawDate).trim());
    if (Number.isNaN(d.getTime()) || d.getFullYear() < 2015) return null;
    return d.toISOString();
  } catch (_) {
    return null;
  }
}

/**
 * Maps a board-specific raw work-mode value (string or array of strings) to canonical
 * 'remote' | 'hybrid' | 'onsite' | '' using declarative response_enum_map in board-query-protocols.json.
 */
function mapBoardWorkModeEnum(boardId = '', rawWorkMode = null) {
  if (!rawWorkMode) return '';
  const protocols = loadBoardProtocols();
  const boardProto = protocols.board_protocols?.[String(boardId || '').toLowerCase().trim()] || {};
  const enumMap = boardProto.response_enum_map || {};

  const candidates = Array.isArray(rawWorkMode) ? rawWorkMode : [rawWorkMode];
  const mapped = [];
  for (const entry of candidates) {
    const rawStr = typeof entry === 'object' && entry !== null
      ? String(entry.label || entry.name || entry.text || entry.id || '')
      : String(entry || '');
    const key = rawStr.toLowerCase().trim();
    if (!key) continue;
    if (enumMap[key]) {
      mapped.push(enumMap[key]);
      continue;
    }
    for (const [k, v] of Object.entries(enumMap)) {
      if (key.includes(k)) {
        mapped.push(v);
        break;
      }
    }
    if (mapped.length === 0) {
      if (/\bhybrid|hybride|h[íi]brid/i.test(key)) mapped.push('hybrid');
      else if (/\bremote|telecommute|telework|t[ée]l[ée]travail|home\s*office\b/i.test(key)) mapped.push('remote');
      else if (/\bon[- ]?site|in[- ]?office|in[- ]?person\b/i.test(key)) mapped.push('onsite');
    }
  }

  // If a board lists multiple tags (e.g. ['Hybrid', 'Remote']), hybrid takes precedence over pure remote
  if (mapped.includes('hybrid')) return 'hybrid';
  if (mapped.includes('remote') && mapped.includes('onsite')) return 'hybrid';
  return mapped[0] || '';
}

/**
 * Parses relative posting-age strings (e.g. "45 minutes ago", "2 hours ago", "2 days ago",
 * "1 week ago", "Just now") into { iso, precision: 'exact' | 'day' }.
 */
function parseRelativePostedTime(rawText, nowMs = Date.now()) {
  if (!rawText || typeof rawText !== 'string') return null;
  const s = rawText.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!s) return null;

  if (/\b(?:just\s+now|moments?\s+ago|seconds?\s+ago)\b/.test(s)) {
    return { iso: new Date(nowMs).toISOString(), precision: 'exact' };
  }
  const minM = s.match(/\b(\d+)\s*(?:min(?:ute)?s?|m)\s*ago\b/);
  if (minM) {
    const mins = Math.max(0, parseInt(minM[1], 10));
    return { iso: new Date(nowMs - mins * 60 * 1000).toISOString(), precision: 'exact' };
  }
  const hrM = s.match(/\b(\d+)\s*(?:hour|hr)s?\s*ago\b/);
  if (hrM) {
    const hrs = Math.max(0, parseInt(hrM[1], 10));
    return { iso: new Date(nowMs - hrs * 3600 * 1000).toISOString(), precision: 'exact' };
  }
  if (/\btoday\b/.test(s)) {
    return { iso: new Date(nowMs).toISOString().slice(0, 10), precision: 'day' };
  }
  if (/\byesterday\b/.test(s)) {
    return { iso: new Date(nowMs - 86400 * 1000).toISOString().slice(0, 10), precision: 'day' };
  }
  const dayM = s.match(/\b(\d+)\s*days?\s*ago\b/);
  if (dayM) {
    const days = Math.max(1, parseInt(dayM[1], 10));
    return { iso: new Date(nowMs - days * 86400 * 1000).toISOString().slice(0, 10), precision: 'day' };
  }
  const wkM = s.match(/\b(\d+)\s*(?:week|wk)s?\s*ago\b/);
  if (wkM) {
    const weeks = Math.max(1, parseInt(wkM[1], 10));
    return { iso: new Date(nowMs - weeks * 7 * 86400 * 1000).toISOString().slice(0, 10), precision: 'day' };
  }
  const moM = s.match(/\b(\d+)\s*(?:month|mo)s?\s*ago\b/);
  if (moM) {
    const months = Math.max(1, parseInt(moM[1], 10));
    return { iso: new Date(nowMs - months * 30 * 86400 * 1000).toISOString().slice(0, 10), precision: 'day' };
  }
  return null;
}

/**
 * Resolves honest 4-tier posting-time metadata for any normalized board item:
 *   - 'exact': true sub-day ISO timestamp or sub-day relative age ("45 minutes ago", "2 hours ago")
 *   - 'day': calendar-day date (YYYY-MM-DD) or day/week relative age ("2 days ago")
 *   - 'window': no per-listing date, but board enforced a freshness filter (e.g. <= 72h -> "≤ 3d")
 *   - 'unknown': no per-listing date and no server-side freshness filter active
 */
function resolveHonestPostedMetadata(raw = {}, requestMeta = {}, nowMs = Date.now()) {
  const relParsed = parseRelativePostedTime(raw.posted_text || raw.postedText || '', nowMs);
  if (relParsed && relParsed.precision === 'exact') {
    return {
      posted_at: relParsed.iso,
      posted_at_precision: 'exact',
      posted_at_window_hours: null
    };
  }

  const rawDateStr = typeof raw.created === 'string' ? raw.created.trim() : (typeof raw.posted_at === 'string' ? raw.posted_at.trim() : '');
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(rawDateStr);

  if (rawDateStr && !isDateOnly) {
    const parsedIso = parseHonestIsoDate(rawDateStr);
    if (parsedIso) {
      // Midnight-exact timestamps like "2026-12-23T00:00:00.000Z" from date-only sources treated as day if relParsed says day
      if (relParsed && relParsed.precision === 'day') {
        return { posted_at: relParsed.iso, posted_at_precision: 'day', posted_at_window_hours: null };
      }
      return { posted_at: parsedIso, posted_at_precision: 'exact', posted_at_window_hours: null };
    }
  }

  if (relParsed && relParsed.precision === 'day') {
    return { posted_at: relParsed.iso, posted_at_precision: 'day', posted_at_window_hours: null };
  }

  if (isDateOnly) {
    return { posted_at: rawDateStr, posted_at_precision: 'day', posted_at_window_hours: null };
  }

  const winHrs = Number(raw.posted_at_window_hours ?? requestMeta.freshnessWindowHours ?? 0);
  if (Number.isFinite(winHrs) && winHrs > 0) {
    return { posted_at: null, posted_at_precision: 'window', posted_at_window_hours: winHrs };
  }

  return { posted_at: null, posted_at_precision: 'unknown', posted_at_window_hours: null };
}

/**
 * Normalizes a single raw listing from any board fetcher into a strict canonical DTO.
 *
 * @param {string} boardId - Canonical board key (e.g. 'adzuna', 'wttj', 'seek', 'linkedin')
 * @param {Object} raw - Extracted raw fields from the board response
 * @param {Object} [requestMeta] - Output from buildNormalizedBoardRequest()
 */
function normalizeBoardResponseItem(boardId, raw = {}, requestMeta = {}) {
  const protocols = loadBoardProtocols();
  const boardKey = String(boardId || '').toLowerCase().trim();
  const boardProto = protocols.board_protocols?.[boardKey] || {};

  const title = decodeBasicEntities(raw.title || '');
  const company = decodeBasicEntities(raw.company || 'Direct Employer');
  const rawLoc = decodeBasicEntities(raw.location || '');
  const fallbackLoc = decodeBasicEntities(requestMeta.fallbackLocation || '');
  const location = rawLoc || fallbackLoc || 'Unspecified';
  const description = String(raw.description || '').trim() || `${title} at ${company} in ${location}`;
  const redirectUrl = String(raw.redirect_url || raw.url || '').trim();
  const source = String(raw.source || boardId || 'Unknown').trim();

  // 1. Structured board API work-mode (ONLY from actual board response fields, NEVER from user preference!)
  let structuredMode = mapBoardWorkModeEnum(boardKey, raw.rawWorkMode);
  if (!structuredMode && raw.apiRemote === true) {
    structuredMode = 'remote';
  }
  if (!structuredMode && boardProto.default_work_mode) {
    structuredMode = boardProto.default_work_mode;
  }

  // 2. Honest Tier-3 filter provenance (only when the board query actually sent a work-mode filter)
  const filterProvenance = String(raw.work_mode_from_filter || requestMeta.filterProvenance || '').toLowerCase().trim();

  // 3. Resolve canonical mode cleanly across Tiers 1-5
  const resolved = resolveCanonicalWorkMode({
    title,
    location,
    description,
    remote: structuredMode === 'remote',
    work_mode: structuredMode,
    work_mode_from_filter: filterProvenance,
    source
  });

  // Only set remote=true when explicitly verified by text, structured API field, or remote-first board
  // (NEVER promote noisy Tier-3 filter provenance into Tier-2 remote=true!)
  const verifiedRemote = resolved.mode === 'remote' && resolved.confidence !== 'board_filter_provenance';

  const postedMeta = resolveHonestPostedMetadata(raw, requestMeta);

  return {
    id: String(raw.id || ''),
    title,
    company,
    location,
    created: postedMeta.posted_at,
    posted_at: postedMeta.posted_at,
    posted_at_precision: postedMeta.posted_at_precision,
    posted_at_window_hours: postedMeta.posted_at_window_hours,
    remote: verifiedRemote,
    work_mode: structuredMode || (resolved.confidence === 'explicit_text' || resolved.confidence === 'remote_first_board' ? resolved.mode : ''),
    work_mode_from_filter: filterProvenance,
    work_mode_confidence: resolved.confidence,
    description,
    redirect_url: redirectUrl,
    source
  };
}

module.exports = {
  parseHonestIsoDate,
  parseRelativePostedTime,
  resolveHonestPostedMetadata,
  mapBoardWorkModeEnum,
  normalizeBoardResponseItem
};

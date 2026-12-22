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

  return {
    id: String(raw.id || ''),
    title,
    company,
    location,
    created: parseHonestIsoDate(raw.created),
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
  mapBoardWorkModeEnum,
  normalizeBoardResponseItem
};

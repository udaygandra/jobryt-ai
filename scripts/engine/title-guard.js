/**
 * scripts/engine/title-guard.js — Historical Employment Title-Drift Lock & Verified Role-Identity Engine
 *
 * Core Guarantees:
 * 1. Zero Historical Employment Title Drift: Past employment titles at previous companies cannot inflate or drift.
 * 2. Universal Role-Identity Truth Lock (resolveVerifiedCandidateIdentity):
 *    - Never falsely claims the candidate has X years of experience in an occupational title they have never held.
 *    - Bridges adjacent JD titles honestly via functional specialty subtitles (<Verified Title> — <JD Specialty Focus>).
 */

'use strict';

const { isLocationOrScheduleTag } = require('../core/geo-helper');

/**
 * Normalizes a company name or string for fuzzy identity matching.
 * @param {string} str
 * @returns {string}
 */
function normalizeIdentifier(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Enforces canonical historical job titles from master profile onto tailored experience entries.
 *
 * @param {Array<object>} tailoredExperience - The drafted experience array
 * @param {Array<object>} masterExperience - The ground-truth master profile experience array
 * @returns {Array<object>} - Experience array with historical titles guaranteed strictly preserved
 */
function lockHistoricalTitles(tailoredExperience, masterExperience) {
  if (!Array.isArray(masterExperience) || masterExperience.length === 0) {
    return Array.isArray(tailoredExperience) ? tailoredExperience : [];
  }
  if (!Array.isArray(tailoredExperience) || tailoredExperience.length === 0) {
    return masterExperience.map(role => ({ ...role }));
  }

  const usedMasterIndices = new Set();

  return tailoredExperience.map((tailoredRole, idx) => {
    const tailoredCompanyNorm = normalizeIdentifier(tailoredRole.company || tailoredRole.organization);
    const tailoredDatesNorm = normalizeIdentifier(tailoredRole.dates || tailoredRole.date_range || `${tailoredRole.start_date}-${tailoredRole.end_date}`);
    const tailoredTitleNorm = normalizeIdentifier(tailoredRole.title || tailoredRole.role);

    let bestIdx = -1;
    let bestScore = -1;
    for (let mIdx = 0; mIdx < masterExperience.length; mIdx++) {
      if (usedMasterIndices.has(mIdx)) continue;
      const m = masterExperience[mIdx];
      const masterCompanyNorm = normalizeIdentifier(m.company || m.organization);
      const masterDatesNorm = normalizeIdentifier(m.dates || m.date_range || `${m.start_date}-${m.end_date}`);
      const masterTitleNorm = normalizeIdentifier(`${m.title || m.role || ''} ${m.project || ''}`);

      let score = 0;
      if (masterCompanyNorm && tailoredCompanyNorm && masterCompanyNorm === tailoredCompanyNorm) score += 4;
      if (masterDatesNorm && tailoredDatesNorm && masterDatesNorm === tailoredDatesNorm) score += 6;
      if (masterTitleNorm && tailoredTitleNorm && (masterTitleNorm.includes(tailoredTitleNorm) || tailoredTitleNorm.includes(masterTitleNorm))) score += 3;
      if (mIdx === idx) score += 2;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = mIdx;
      }
    }

    let matchedMaster = null;
    if (bestIdx !== -1 && bestScore >= 2) {
      usedMasterIndices.add(bestIdx);
      matchedMaster = masterExperience[bestIdx];
    } else if (idx < masterExperience.length && !usedMasterIndices.has(idx)) {
      usedMasterIndices.add(idx);
      matchedMaster = masterExperience[idx];
    }

    if (matchedMaster && (matchedMaster.title || matchedMaster.role)) {
      let canonicalTitle = (matchedMaster.title || matchedMaster.role || '').trim();
      const masterProj = (matchedMaster.project || '').trim();
      if (masterProj && !canonicalTitle.toLowerCase().includes(masterProj.toLowerCase())) {
        canonicalTitle = `${canonicalTitle} — ${masterProj}`;
      }
      return {
        ...tailoredRole,
        title: canonicalTitle,
        company: matchedMaster.company || tailoredRole.company,
        location: matchedMaster.location !== undefined ? matchedMaster.location : '',
        dates: matchedMaster.dates || tailoredRole.dates || `${matchedMaster.start_date || ''} - ${matchedMaster.end_date || ''}`.trim()
      };
    }

    return tailoredRole;
  });
}

/**
 * Cleans requisition IDs and normalizes case on a headline title.
 */
function cleanHeadlineTitle(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw
    .replace(/\s*[\(\[](?:[A-Z]{1,5}[-#]?\d{2,}[A-Z0-9-]*|Req\.?\s*#?\s*\w+|Job\s*ID[:\s]*\w+|Ref\.?\s*[:#]?\s*\w+)[\)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip unbalanced parentheses/brackets (e.g. "IT)" or "(IT")
  const openParens = (s.match(/\(/g) || []).length;
  const closeParens = (s.match(/\)/g) || []).length;
  if (openParens !== closeParens) {
    if (openParens === 0) s = s.replace(/\)+/g, '');
    else if (closeParens === 0) s = s.replace(/\(+/g, '');
  }
  s = s.replace(/\s*,\s*$/g, '').replace(/\s{2,}/g, ' ').trim();

  if (s && s === s.toLowerCase() && /[a-z]/.test(s)) {
    const minor = new Set(['and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'a', 'an', 'the']);
    s = s.split(' ').map((w, idx) => {
      if (idx > 0 && minor.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }
  return s;
}

/**
 * Decomposes any role title across global industries into its base occupational identity,
 * stripped core head noun phrase, and specialty/domain focus.
 */
function parseRoleStructure(rawTitle = '') {
  const cleaned = cleanHeadlineTitle(rawTitle);
  if (!cleaned) {
    return { cleaned: '', baseSegment: '', coreHeadNoun: '', specialtyFocus: '' };
  }

  // Split on structural delimiters (—, –, -, |, :, ()
  const parts = cleaned
    .split(/\s*(?:—|–|\s-\s|\||:|\()\s*/)
    .map(p => p.replace(/^[(\s,]+|[)\s,]+$/g, '').trim())
    .filter(Boolean);
  const baseSegment = parts[0] || cleaned;
  const baseCore = baseSegment
    .replace(/^(?:Junior|Jr\.?|Senior|Sr\.?|Lead|Principal|Staff|Chief|Head\s+of|Associate|Assistant|Regional|Global|Corporate|Enterprise)\s+/gi, '')
    .trim()
    .toLowerCase();
  const dedupedFocusParts = [];
  for (const part of parts.slice(1)) {
    const pLower = part.toLowerCase();
    if (pLower === baseSegment.toLowerCase() || pLower === baseCore || baseSegment.toLowerCase().includes(pLower)) continue;
    if (!dedupedFocusParts.some(d => d.toLowerCase() === pLower)) {
      dedupedFocusParts.push(part);
    }
  }
  const specialtyFocus = dedupedFocusParts.join(' & ').trim();

  // Strip seniority and level modifiers to isolate the occupational head noun phrase
  const coreHeadNoun = baseSegment
    .replace(/^(?:Junior|Jr\.?|Senior|Sr\.?|Lead|Principal|Staff|Chief|Head\s+of|Associate|Assistant|Regional|Global|Corporate|Enterprise)\s+/gi, '')
    .replace(/^(?:Junior|Jr\.?|Senior|Sr\.?|Lead|Principal|Staff|Chief|Associate|Assistant|Regional|Global|Corporate|Enterprise)\s+/gi, '')
    .replace(/\s+(?:II|III|IV|V|1|2|3)$/i, '')
    .trim();

  return {
    cleaned,
    baseSegment,
    coreHeadNoun: coreHeadNoun || baseSegment,
    specialtyFocus
  };
}

function stripWorkplaceAndNoiseTokens(raw = '') {
  return String(raw || '')
    .replace(/\s*\(([^)]+)\)/g, (full, inner) => (isLocationOrScheduleTag(inner) ? '' : full))
    .replace(/\s*(?:[-–—|]\s*)(?:Remote|Hybrid|Onsite|On-Site|WFO|WFH|Night\s+Shift|Day\s+Shift|Rotating\s+Shifts?|Per\s+Diem|PRN|Full[- ]Time|Part[- ]Time|Contract|FTC|Mac\s+Expert)\b.*$/gi, '')
    .replace(/\s*(?:[-–—|,]\s*)?(?:\b(?:Remote|Hybrid|Onsite|On-Site|WFO|WFH)\b)/gi, '')
    .replace(/\s*\b(?:Mac\s+Expert)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s\-–—,|/:]+$/g, '')
    .trim();
}

const MODIFIER_DEPENDENT_HEAD_NOUNS = new Set([
  'engineer', 'analyst', 'manager', 'director', 'specialist', 'coordinator', 'consultant',
  'advisor', 'associate', 'assistant', 'officer', 'administrator', 'lead', 'head', 'chief',
  'vp', 'president', 'partner', 'representative', 'executive', 'technician', 'operator',
  'inspector', 'designer', 'supervisor', 'planner', 'researcher', 'scientist', 'worker'
]);

const GENERIC_TITLE_MODIFIERS = new Set([
  'senior', 'junior', 'jr', 'sr', 'lead', 'principal', 'staff', 'associate', 'assistant',
  'chief', 'corporate', 'commercial', 'industrial', 'clinical', 'regional', 'global',
  'enterprise', 'intermediate', 'mid-level', 'mid', 'certified', 'registered', 'licensed'
]);

const SOFTWARE_CONTEXT_RE = /\b(?:software|full[- ]?stack|front[- ]?end|back[- ]?end|web|cloud|devops|site\s+reliability|sre|platform|mobile|ios|android|ui|ux|application|api|systems?\s+integration|data|ml|ai|embedded|firmware|qa|automation)\b/i;

function normalizeOccupationFamily(coreStr = '') {
  let s = String(coreStr || '')
    .toLowerCase()
    .replace(/\b(?:fullstack|full-stack)\b/g, 'full stack')
    .replace(/\b(?:front-end|frontend)\b/g, 'frontend')
    .replace(/\b(?:back-end|backend)\b/g, 'backend')
    .replace(/\b(?:solicitor|barrister|attorney|legal\s+counsel)\b/g, 'lawyer')
    .replace(/\bphysical\s+therapist\b/g, 'physiotherapist')
    .replace(/\b(?:educator|instructor|schoolteacher)\b/g, 'teacher')
    .replace(/\b(?:chartered\s+accountant|certified\s+public\s+accountant|cpa)\b/g, 'accountant')
    .replace(/\bindustrial\s+mechanic\b/g, 'millwright')
    .replace(/\b(?:intermediate|mid-level|mid)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (/\b(?:developer|programmer)\b/i.test(s) || (/\bengineer\b/i.test(s) && SOFTWARE_CONTEXT_RE.test(s))) {
    s = s.replace(/\b(?:developer|engineer|programmer)\b/g, 'software_builder');
  }
  return s;
}

function filterFocusByVerifiedProfile(focusStr = '', profile = {}) {
  const clean = stripWorkplaceAndNoiseTokens(focusStr);
  if (!clean) return '';
  // If slash-separated tech stack like "TypeScript/Python/C#", keep only tokens verified in profile
  if (/\/|,/.test(clean) && !/\b(?:CI\/CD|UI\/UX|R&D|S&OP)\b/i.test(clean)) {
    const profileCorpus = [
      ...(Array.isArray(profile.skills) ? profile.skills : []),
      ...(Array.isArray(profile.all_skills) ? profile.all_skills : []),
      profile.summary || '',
      ...((Array.isArray(profile.experience) ? profile.experience : []).flatMap(e => e.bullets || []))
    ].join(' ').toLowerCase();
    const tokens = clean.split(/[\/,&]+/).map(t => t.trim()).filter(Boolean);
    const verified = tokens.filter(t => {
      const esc = t.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?:^|[^a-z0-9+#])${esc}(?:$|[^a-z0-9+#])`, 'i').test(profileCorpus);
    });
    return verified.length > 0 ? verified.join(' & ') : '';
  }
  return clean;
}

/**
 * Resolves the candidate's verified occupational identity and determines whether a target JD title
 * is a direct occupation match or an adjacent role transition.
 */
function resolveVerifiedCandidateIdentity(profile = {}, jdTitle = '') {
  const rawCandidatePrimary = profile?.title ||
    profile?.role ||
    (Array.isArray(profile?.experience) && profile.experience[0] && (profile.experience[0].title || profile.experience[0].role)) ||
    (Array.isArray(profile?.target_titles) && profile.target_titles[0]) ||
    'Professional';

  const candStruct = parseRoleStructure(rawCandidatePrimary);
  // Keep candidate's clean primary title (without level numerals like II/III or project subtitles)
  const verifiedTitle = candStruct.baseSegment.replace(/\s+(?:II|III|IV|V|1|2|3)$/i, '').trim() || 'Professional';

  if (!jdTitle || !String(jdTitle).trim()) {
    return {
      verifiedTitle,
      hasHeldJdOccupation: true,
      headlineTitle: verifiedTitle
    };
  }

  const jdStruct = parseRoleStructure(stripWorkplaceAndNoiseTokens(jdTitle));
  const jdCoreLower = jdStruct.coreHeadNoun.toLowerCase();
  const jdFamilyLower = normalizeOccupationFamily(jdCoreLower);

  // Collect held titles + explicitly declared target_titles for equivalent builder titles
  const heldTitles = [
    profile?.title,
    profile?.role,
    ...((Array.isArray(profile?.experience) ? profile.experience : []).map(e => e.title || e.role))
  ].filter(Boolean);

  let hasHeldJdOccupation = false;
  for (const ht of heldTitles) {
    const htStruct = parseRoleStructure(ht);
    const htCoreLower = htStruct.coreHeadNoun.toLowerCase();
    if (!htCoreLower || !jdCoreLower) continue;

    if (htCoreLower === jdCoreLower) {
      hasHeldJdOccupation = true;
      break;
    }
    const htFamily = normalizeOccupationFamily(htCoreLower);
    if (htFamily === jdFamilyLower) {
      hasHeldJdOccupation = true;
      break;
    }
    const htWords = htFamily.split(/\s+/).filter(Boolean);
    const jdWords = jdFamilyLower.split(/\s+/).filter(Boolean);
    const htLast = htWords[htWords.length - 1];
    const jdLast = jdWords[jdWords.length - 1];
    if (htLast && htLast === jdLast) {
      if (htLast.length >= 4 && !MODIFIER_DEPENDENT_HEAD_NOUNS.has(htLast)) {
        hasHeldJdOccupation = true;
        break;
      }
      if (MODIFIER_DEPENDENT_HEAD_NOUNS.has(htLast)) {
        const htDomainMods = htWords.slice(0, -1).filter(w => w.length >= 2 && !GENERIC_TITLE_MODIFIERS.has(w));
        const jdDomainMods = jdWords.slice(0, -1).filter(w => w.length >= 2 && !GENERIC_TITLE_MODIFIERS.has(w));
        if (htDomainMods.length > 0 && jdDomainMods.length > 0 && htDomainMods.some(m => jdDomainMods.includes(m))) {
          hasHeldJdOccupation = true;
          break;
        }
      }
    }
  }

  if (!hasHeldJdOccupation && Array.isArray(profile?.target_titles)) {
    const jdNoLevel = jdCoreLower.replace(/\b(?:intermediate|junior|jr\.?|i|ii|iii|1|2|3)\b/gi, '').replace(/\s+/g, ' ').trim();
    if (profile.target_titles.some(tt => {
      const tLow = String(tt || '').toLowerCase().trim();
      return tLow === jdNoLevel || normalizeOccupationFamily(tLow) === normalizeOccupationFamily(jdNoLevel);
    })) {
      hasHeldJdOccupation = true;
    }
  }

  // Clean headline: avoid injecting unverified stack tokens or workplace fluff
  let cleanHeadline = stripWorkplaceAndNoiseTokens(jdStruct.cleaned)
    .replace(/\b(?:Intermediate)\s+/i, '')
    .trim();
  const parenStackMatch = cleanHeadline.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (parenStackMatch) {
    const keptParen = filterFocusByVerifiedProfile(parenStackMatch[2], profile);
    cleanHeadline = keptParen
      ? `${parenStackMatch[1].trim()} (${keptParen})`
      : parenStackMatch[1].trim();
  }

  let headlineTitle = cleanHeadline || verifiedTitle;
  if (!hasHeldJdOccupation) {
    const rawFocus = filterFocusByVerifiedProfile(jdStruct.specialtyFocus || jdStruct.coreHeadNoun, profile);
    const trivialOrRedundant = !rawFocus ||
      verifiedTitle.toLowerCase().includes(rawFocus.toLowerCase()) ||
      /^(?:software|engineering|developer|specialist|analyst|manager|engineer)$/i.test(rawFocus) ||
      (rawFocus.split(/\s+/).some(w => w.length >= 5 && verifiedTitle.toLowerCase().includes(w.toLowerCase())) && rawFocus.split(/\s+/).length <= 3);
    headlineTitle = !trivialOrRedundant
      ? `${verifiedTitle} — ${rawFocus}`
      : verifiedTitle;
  } else if (headlineTitle.toLowerCase().startsWith(verifiedTitle.toLowerCase())) {
    const trailingWords = headlineTitle
      .slice(verifiedTitle.length)
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
    const verifiedTokenSet = new Set(verifiedTitle.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
    if (trailingWords.length > 0 && trailingWords.every(w => verifiedTokenSet.has(w) || /^(?:role|position|specialist|professional)$/i.test(w))) {
      headlineTitle = verifiedTitle;
    }
  }

  return {
    verifiedTitle,
    hasHeldJdOccupation,
    headlineTitle
  };
}

function resolveTargetHeadline(arg1, arg2, arg3) {
  let targetRole = '';
  let jdTitle = '';
  let profile = {};

  if (typeof arg1 === 'string') {
    targetRole = arg1;
    if (typeof arg2 === 'string') jdTitle = arg2;
    else if (arg2 && typeof arg2 === 'object') profile = arg2;
  } else if (arg1 && typeof arg1 === 'object') {
    profile = arg1;
    if (typeof arg2 === 'string') targetRole = arg2;
    if (typeof arg3 === 'string') jdTitle = arg3;
  }

  if (targetRole && targetRole.trim().length > 2) {
    return cleanHeadlineTitle(targetRole);
  }
  if (jdTitle && jdTitle.trim().length > 2) {
    return cleanHeadlineTitle(jdTitle);
  }
  if (profile && Array.isArray(profile.target_titles) && profile.target_titles.length > 0) {
    return cleanHeadlineTitle(profile.target_titles[0]);
  }
  if (profile && profile.title) {
    return cleanHeadlineTitle(profile.title);
  }
  return 'Professional Candidate';
}

module.exports = {
  lockHistoricalTitles,
  resolveTargetHeadline,
  parseRoleStructure,
  resolveVerifiedCandidateIdentity
};

/**
 * scripts/engine/title-guard.js — Historical Employment Title-Drift Lock
 *
 * Reverse-engineered from career-ops cv-title-check.mjs:
 * Enforces zero-drift on candidate's historical employment titles.
 * A candidate's past job titles at previous companies cannot silently inflate or drift
 * (e.g. "Junior Analyst" cannot become "Lead Architect").
 * Target role headline customization is preserved exclusively at the top-of-resume headline.
 */

'use strict';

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
    // 1. Try matching unused master role by company + dates + title/index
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
        title: canonicalTitle, // Strict canonical lock (including domain subtitles)
        company: matchedMaster.company || tailoredRole.company,
        location: matchedMaster.location !== undefined ? matchedMaster.location : '',
        dates: matchedMaster.dates || tailoredRole.dates || `${matchedMaster.start_date || ''} - ${matchedMaster.end_date || ''}`.trim()
      };
    }

    return tailoredRole;
  });
}

/**
 * Resolves the top-of-resume target role headline.
 *
 * @param {object} profile - Master profile
 * @param {string} [targetRole] - Target role requested
 * @param {string} [jdTitle] - Job title from posting
 * @returns {string} - Clean, honest target headline
 */
function cleanHeadlineTitle(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw
    // Strip parenthetical or bracketed requisition IDs / job codes e.g. "(PL867)", "[Req #1234]"
    .replace(/\s*[\(\[](?:[A-Z]{1,5}[-#]?\d{2,}[A-Z0-9-]*|Req\.?\s*#?\s*\w+|Job\s*ID[:\s]*\w+|Ref\.?\s*[:#]?\s*\w+)[\)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Convert all-lowercase job board titles to clean Title Case
  if (s && s === s.toLowerCase() && /[a-z]/.test(s)) {
    const minor = new Set(['and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'a', 'an', 'the']);
    s = s.split(' ').map((w, idx) => {
      if (idx > 0 && minor.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }
  return s;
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
  resolveTargetHeadline
};

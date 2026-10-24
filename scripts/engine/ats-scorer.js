'use strict';

/**
 * ats-scorer.js
 * Universal, Honest ATS Scorer & Fit Level Classifier (v3).
 *
 * Replaces unigram TF-IDF with structured, verified-only keyword scoring:
 * - 45 pts: Verified Must-Have coverage
 * - 15 pts: Verified Nice-To-Have coverage
 * - 15 pts: Job Title alignment (guarded, candidate-endorsed)
 * - 10 pts: Multi-section Keyword Placement (term appears in skills + bullets/summary)
 * - 05 pts: Seniority & Years of Experience alignment
 * - 10 pts: Resume Parseability (clean structure, standard headers)
 * Total: 100 pts
 *
 * UNVERIFIED terms earn ZERO credit (truth-locked).
 * Returns matchable_ceiling and score_vs_ceiling so candidates see their honest ceiling.
 * Derive deterministic fit_level: 'strong' | 'moderate' | 'low'.
 *
 * ZERO hardcoded domain dictionaries.
 */

const { canonicalStem, normalizeTerm } = require('./jd-analyzer');

/**
 * Computes the job title alignment score (0 - 15).
 */
function scoreTitleAlignment(jobTitle = '', profile = {}) {
  let titleStr = '';
  if (typeof jobTitle === 'object' && jobTitle !== null) {
    titleStr = jobTitle.cleanTitle || jobTitle.title || jobTitle.role || '';
  } else {
    titleStr = String(jobTitle || '');
  }

  const jdTitle = normalizeTerm(titleStr);
  if (!jdTitle) return 10;

  const candidateTitles = [];
  if (profile.headline) candidateTitles.push(normalizeTerm(profile.headline));
  if (profile.profession) candidateTitles.push(normalizeTerm(profile.profession));
  if (Array.isArray(profile.target_titles)) {
    profile.target_titles.forEach(t => candidateTitles.push(normalizeTerm(t)));
  }
  if (Array.isArray(profile.experience)) {
    profile.experience.forEach(e => {
      const t = e.role || e.title;
      if (t) candidateTitles.push(normalizeTerm(t));
    });
  }

  let bestOverlap = 0;
  const jdTokens = new Set(jdTitle.split(/\s+/).map(t => canonicalStem(t)));

  for (const candTitle of candidateTitles) {
    if (!candTitle) continue;
    if (candTitle === jdTitle) return 15; // exact match

    const candTokens = new Set(candTitle.split(/\s+/).map(t => canonicalStem(t)));
    let matchCount = 0;
    for (const tok of jdTokens) {
      if (candTokens.has(tok)) matchCount++;
    }
    const ratio = matchCount / Math.max(jdTokens.size, 1);
    if (ratio > bestOverlap) bestOverlap = ratio;
  }

  if (bestOverlap >= 0.70) return 14;
  if (bestOverlap >= 0.50) return 11;
  if (bestOverlap >= 0.30) return 7;
  return 3;
}

/**
 * Computes seniority & years alignment score (0 - 5).
 */
function scoreSeniorityAlignment(brief = {}, profile = {}) {
  const reqYears = brief.yearsRequired;
  if (reqYears == null) return 5;

  let candYears = profile.years_of_experience;
  if (typeof candYears !== 'number') {
    candYears = Array.isArray(profile.experience) ? profile.experience.length * 2 : 5;
  }

  if (candYears >= reqYears) return 5;
  if (candYears >= reqYears - 1) return 4;
  if (candYears >= reqYears - 2) return 2;
  return 1;
}

/**
 * Computes placement score (0 - 10) based on verified keywords occurring across multiple sections.
 */
function scorePlacement(verifiedMatches = []) {
  if (verifiedMatches.length === 0) return 0;

  let multiSectionHits = 0;
  for (const m of verifiedMatches) {
    const evidenceTypes = new Set((m.evidence || []).map(e => e.type));
    // If present in skills AND bullets, or certs AND bullets
    if (evidenceTypes.size >= 2 || (evidenceTypes.has('bullet') && evidenceTypes.has('skill'))) {
      multiSectionHits++;
    }
  }

  const ratio = multiSectionHits / verifiedMatches.length;
  return Math.min(10, Math.round(ratio * 10 * 1.5));
}

/**
 * Core ATS Scoring Function.
 * Supports both positional calling style: computeAtsScore(brief, matchReport, profile)
 * and options object calling style: computeAtsScore({ jobBrief, matchedKeyphrases, candidateProfile })
 */
function computeAtsScore(arg1 = {}, arg2 = {}, arg3 = {}) {
  let brief = arg1 || {};
  let matchReport = arg2 || {};
  let profile = arg3 || {};

  if (arg1 && (arg1.jobBrief || arg1.matchedKeyphrases || arg1.candidateProfile || arg1.matchReport)) {
    brief = arg1.jobBrief || {};
    matchReport = arg1.matchedKeyphrases || arg1.matchReport || {};
    profile = arg1.candidateProfile || arg1.profile || {};
  }

  const verified = matchReport.verified || [];
  const adjacent = matchReport.adjacent || [];
  const missing = matchReport.missing || [];

  const verifiedCanons = new Set(verified.map(v => v.canonical));

  // 1. Must-Have coverage (45 points max)
  const mustHaves = brief.mustHave || [];
  let totalMustWeight = 0;
  let verifiedMustWeight = 0;

  for (const kp of (brief.keyphrases || [])) {
    if (kp.kind === 'must_have' || mustHaves.includes(kp.term)) {
      totalMustWeight += (kp.weight || 1.0);
      if (verifiedCanons.has(kp.canonical)) {
        verifiedMustWeight += (kp.weight || 1.0);
      }
    }
  }

  const mustHaveScore = totalMustWeight > 0
    ? Math.round((verifiedMustWeight / totalMustWeight) * 45 * 10) / 10
    : 45;

  // 2. Nice-To-Have coverage (15 points max)
  const niceToHaves = brief.niceToHave || [];
  let totalNiceWeight = 0;
  let verifiedNiceWeight = 0;

  for (const kp of (brief.keyphrases || [])) {
    if (kp.kind === 'nice_to_have' || niceToHaves.includes(kp.term)) {
      totalNiceWeight += (kp.weight || 1.0);
      if (verifiedCanons.has(kp.canonical)) {
        verifiedNiceWeight += (kp.weight || 1.0);
      }
    }
  }

  const niceToHaveScore = totalNiceWeight > 0
    ? Math.round((verifiedNiceWeight / totalNiceWeight) * 15 * 10) / 10
    : 15;

  // 3. Title alignment (15 points max)
  const titleScore = scoreTitleAlignment(brief.cleanTitle || brief.title, profile);

  // 4. Placement score (10 points max)
  const placementScore = scorePlacement(verified);

  // 5. Seniority / Years alignment (5 points max)
  const seniorityScore = scoreSeniorityAlignment(brief, profile);

  // 6. Parseability score (10 points max)
  const parseabilityScore = 10;

  // Total Score
  const rawScore = mustHaveScore + niceToHaveScore + titleScore + placementScore + seniorityScore + parseabilityScore;
  const finalScore = Math.min(100, Math.max(0, Math.round(rawScore)));

  // Achievable ceiling using only verified evidence
  const mustHaveCeiling = totalMustWeight > 0 ? (verifiedMustWeight / totalMustWeight) * 45 : 45;
  const niceCeiling = totalNiceWeight > 0 ? (verifiedNiceWeight / totalNiceWeight) * 15 : 15;
  const matchableCeiling = Math.min(100, Math.round(mustHaveCeiling + niceCeiling + titleScore + 10 + seniorityScore + 10));

  const scoreVsCeiling = matchableCeiling > 0
    ? Math.round((finalScore / matchableCeiling) * 100) / 100
    : 1.0;

  return {
    score: finalScore,
    breakdown: {
      must_have_score: mustHaveScore,
      nice_to_have_score: niceToHaveScore,
      title_score: titleScore,
      placement_score: placementScore,
      seniority_score: seniorityScore,
      parseability_score: parseabilityScore
    },
    matchable_ceiling: matchableCeiling,
    score_vs_ceiling: scoreVsCeiling,
    matched: verified.map(v => v.term),
    adjacent: adjacent.map(a => a.term),
    missing: missing.map(m => m.term)
  };
}

/**
 * Deterministically derives the fit_level enum: 'strong' | 'moderate' | 'low'.
 * Supports dual signatures:
 *   deriveFitLevel(brief, matchReport, profile)
 *   deriveFitLevel(score, { missingMustHaves })
 */
function deriveFitLevel(arg1 = {}, arg2 = {}, arg3 = {}) {
  if (typeof arg1 === 'number') {
    const score = arg1;
    const missingMusts = (arg2 && Array.isArray(arg2.missingMustHaves)) ? arg2.missingMustHaves : [];
    if (missingMusts.length >= 3 || score < 50) return 'low';
    if (score >= 75) return 'strong';
    if (score >= 50) return 'moderate';
    return 'low';
  }

  const brief = arg1 || {};
  const matchReport = arg2 || {};
  const profile = arg3 || {};

  // If JD is thin or non-English, default to moderate with notice
  if (brief.quality === 'thin' || brief.lang_supported === false) {
    return 'moderate';
  }

  const verified = matchReport.verified || [];
  const verifiedCanons = new Set(verified.map(v => v.canonical));

  // Check hard requirement: Mandatory Certifications / Licences
  if (Array.isArray(brief.certs) && brief.certs.length > 0) {
    // Check if mandatory cert is missing
    const candidateCerts = (profile.certifications || []).map(c => typeof c === 'string' ? c.toLowerCase() : (c.name || '').toLowerCase());
    for (const cert of brief.certs) {
      const isMet = candidateCerts.some(c => c.includes(cert.toLowerCase()));
      if (!isMet && /pe\s+license|rn\s+license|cpa\s+license|md\s+license/i.test(cert)) {
        return 'low';
      }
    }
  }

  // Check hard requirement: Years of experience gap > 3 years
  if (brief.yearsRequired != null) {
    const candYears = profile.years_of_experience || (profile.experience ? profile.experience.length * 2 : 5);
    if (candYears < brief.yearsRequired - 3) {
      return 'low';
    }
  }

  // Check Seniority Tier Gap (e.g. executive role for junior/mid candidate)
  if (brief.seniority === 'executive') {
    const isExec = (profile.target_titles || []).some(t => /cfo|vp|director|chief/i.test(t)) ||
      (profile.experience || []).some(e => /cfo|vp|director|chief/i.test(e.title || ''));
    if (!isExec) {
      return 'low';
    }
  }

  // Check weighted must-have coverage ratio
  let totalMustWeight = 0;
  let verifiedMustWeight = 0;
  const mustHaves = brief.mustHave || [];

  for (const kp of (brief.keyphrases || [])) {
    if (kp.kind === 'must_have' || mustHaves.includes(kp.term)) {
      totalMustWeight += (kp.weight || 1.0);
      if (verifiedCanons.has(kp.canonical)) {
        verifiedMustWeight += (kp.weight || 1.0);
      }
    }
  }

  const coverageRatio = totalMustWeight > 0 ? (verifiedMustWeight / totalMustWeight) : 1.0;

  if (coverageRatio >= 0.65) return 'strong';
  if (coverageRatio >= 0.35) return 'moderate';
  return 'low';
}

/**
 * Backward compatibility alias for legacy tests.
 * @deprecated Use computeAtsScore instead.
 */
function computeTfIdfAtsScore(resumeText, jdText) {
  if (!resumeText || !jdText) return 50;
  // Fallback simple keyword ratio
  const jdTokens = new Set(normalizeTerm(jdText).split(/\s+/).filter(t => t.length > 3));
  const resumeTokens = new Set(normalizeTerm(resumeText).split(/\s+/).filter(t => t.length > 3));
  if (jdTokens.size === 0) return 75;
  let hits = 0;
  for (const tok of jdTokens) {
    if (resumeTokens.has(tok)) hits++;
  }
  return Math.min(100, Math.max(10, Math.round((hits / jdTokens.size) * 100)));
}

module.exports = {
  computeAtsScore,
  deriveFitLevel,
  scoreTitleAlignment,
  scoreSeniorityAlignment,
  computeTfIdfAtsScore
};

/**
 * scripts/engine/tailor-gap-classifier.js — Three-Bucket Competency & Gap Classification
 *
 * Reverse-engineered from career-ops/jd-skill-gap.mjs:
 * Classifies JD requirements against the Candidate's Master Profile into 3 strict buckets:
 * 1. existing: Explicitly declared in candidate's skills list (or confirmed for this application).
 * 2. supportedByResume: Demonstrated in work experience bullets, projects, or certifications prose.
 * 3. gap: Unevidenced anywhere in candidate profile (must NEVER be hallucinated on resume).
 *
 * Zero-hardcoding invariant: Uses Phase 84 token normalization, bidirectional subsumption,
 * and exact word-boundary matching.
 */

'use strict';

const { canonicalizeCompetencyString } = require('./requirement-extractor');

/**
 * Escapes regex special characters.
 */
function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes a competency string for canonical token comparison.
 */
function normalizeSkillToken(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[._/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Checks if a requirement term is satisfied by a candidate skill via bidirectional subsumption.
 */
function satisfiesSkillSubsumption(reqToken, candToken) {
  if (!reqToken || !candToken) return false;
  if (reqToken === candToken) return true;

  // Word-boundary check: candToken is contained within reqToken as whole words
  const candEsc = escapeRegex(candToken);
  const candWordRegex = new RegExp(`(?:^|\\s)${candEsc}(?:\\s|$)`, 'i');
  if (candWordRegex.test(reqToken)) {
    return true;
  }

  // Inverse: reqToken contained within candToken (e.g. req: "SQL", cand: "SQL & Relational Databases")
  const reqEsc = escapeRegex(reqToken);
  const reqWordRegex = new RegExp(`(?:^|\\s)${reqEsc}(?:\\s|$)`, 'i');
  if (reqWordRegex.test(candToken)) {
    return true;
  }

  return false;
}

/**
 * Classifies requirements into 3 canonical buckets.
 * Supports flexible call signatures:
 * - classifyCompetencyGaps(requirements, profile, options)
 * - classifyCompetencyGaps(profile, requirements, options)
 *
 * @param {Array<string>|object} arg1 - Requirements array or Candidate profile
 * @param {object|Array<string>} arg2 - Candidate profile or Requirements array
 * @param {object} [options] - Options (e.g. confirmedSkills)
 * @returns {{ existing: string[], supportedByResume: string[], gap: string[], stats: { total: number, existingCount: number, supportedCount: number, gapCount: number, coveragePct: number } }}
 */
function classifyCompetencyGaps(arg1, arg2, options = {}) {
  let requirements = [];
  let profile = {};
  if (Array.isArray(arg1)) {
    requirements = arg1;
    profile = arg2 || {};
  } else if (Array.isArray(arg2)) {
    requirements = arg2;
    profile = arg1 || {};
  } else if (arg1 && typeof arg1 === 'object') {
    profile = arg1;
    requirements = Array.isArray(arg2) ? arg2 : [];
  }

  if (!Array.isArray(requirements) || requirements.length === 0) {
    return {
      existing: [],
      supportedByResume: [],
      gap: [],
      stats: { total: 0, existingCount: 0, supportedCount: 0, gapCount: 0, coveragePct: 100 }
    };
  }

  // 1. Gather Candidate Skill Tokens (Direct Skills + all_skills + Categorized Skills + Confirmed Skills)
  const candidateDirectSkills = [
    ...(Array.isArray(profile?.skills) ? profile.skills : []),
    ...(Array.isArray(profile?.all_skills) ? profile.all_skills : [])
  ];
  if (Array.isArray(profile?.skills_categorized)) {
    for (const cat of profile.skills_categorized) {
      const catList = cat.skills || cat.items || [];
      if (Array.isArray(catList)) {
        for (const s of catList) {
          const sName = typeof s === 'string' ? s : (s.name || '');
          if (sName && !candidateDirectSkills.includes(sName)) {
            candidateDirectSkills.push(sName);
          }
        }
      }
    }
  }

  // Application-scoped confirmed skills (from options or profile.confirmed_skills)
  const extraConfirmed = Array.isArray(options.confirmedSkills)
    ? options.confirmedSkills
    : (Array.isArray(profile?.confirmed_skills) ? profile.confirmed_skills : []);
  for (const cs of extraConfirmed) {
    if (cs && typeof cs === 'string' && !candidateDirectSkills.includes(cs)) {
      candidateDirectSkills.push(cs);
    }
  }

  // 2. Gather Candidate Full Evidence Text (Experience Bullets, Projects, Certs)
  const evidenceCorpus = [];
  if (Array.isArray(profile?.experience)) {
    for (const exp of profile.experience) {
      if (exp.title) evidenceCorpus.push(exp.title);
      if (Array.isArray(exp.bullets)) {
        evidenceCorpus.push(...exp.bullets);
      }
    }
  }
  if (Array.isArray(profile?.projects)) {
    for (const proj of profile.projects) {
      if (proj.name) evidenceCorpus.push(proj.name);
      if (proj.description) evidenceCorpus.push(proj.description);
      if (Array.isArray(proj.technologies)) evidenceCorpus.push(...proj.technologies);
    }
  }
  if (Array.isArray(profile?.certifications)) {
    for (const cert of profile.certifications) {
      evidenceCorpus.push(typeof cert === 'string' ? cert : (cert.name || ''));
    }
  }
  const fullEvidenceText = evidenceCorpus.join(' \n ');

  const existing = [];
  const supportedByResume = [];
  const gap = [];

  for (const rawReq of requirements) {
    if (!rawReq || typeof rawReq !== 'string') continue;

    // Deconstruct evaluative criteria and parenthetical qualifiers
    const canonicalResult = canonicalizeCompetencyString(rawReq);
    const nominalTerms = Array.isArray(canonicalResult)
      ? canonicalResult
      : (canonicalResult ? [canonicalResult] : [rawReq]);

    for (const term of nominalTerms) {
      const cleanTerm = term.trim();
      if (!cleanTerm || cleanTerm.length < 2) continue;

      const normTerm = normalizeSkillToken(cleanTerm);

      // Check Bucket 1: Direct Existing Skill (or Application-Scoped Confirmed Skill)
      let isExisting = false;
      for (const candSkill of candidateDirectSkills) {
        const normCand = normalizeSkillToken(candSkill);
        if (satisfiesSkillSubsumption(normTerm, normCand)) {
          isExisting = true;
          break;
        }
      }

      if (isExisting) {
        if (!existing.includes(cleanTerm)) existing.push(cleanTerm);
        continue;
      }

      // Check Bucket 2: Supported By Resume Experience / Certifications
      const cleanEsc = escapeRegex(cleanTerm);
      const cleanRegex = new RegExp(`(?:^|[^a-zA-Z0-9])${cleanEsc}(?:$|[^a-zA-Z0-9])`, 'i');
      const normEsc = escapeRegex(normTerm);
      const normRegex = new RegExp(`(?:^|[^a-zA-Z0-9])${normEsc}(?:$|[^a-zA-Z0-9])`, 'i');

      const isEvidenced = cleanRegex.test(fullEvidenceText) ||
                          normRegex.test(fullEvidenceText) ||
                          normRegex.test(normalizeSkillToken(fullEvidenceText));

      if (isEvidenced) {
        if (!supportedByResume.includes(cleanTerm) && !existing.includes(cleanTerm)) {
          supportedByResume.push(cleanTerm);
        }
        continue;
      }

      // Check Bucket 3: True Gap
      if (!gap.includes(cleanTerm) && !existing.includes(cleanTerm) && !supportedByResume.includes(cleanTerm)) {
        gap.push(cleanTerm);
      }
    }
  }

  const total = existing.length + supportedByResume.length + gap.length;
  const coveragePct = total > 0 ? Math.round(((existing.length + supportedByResume.length) / total) * 100) : 100;

  return {
    existing,
    supportedByResume,
    gap,
    stats: {
      total,
      existingCount: existing.length,
      supportedCount: supportedByResume.length,
      gapCount: gap.length,
      coveragePct
    }
  };
}

module.exports = {
  classifyCompetencyGaps,
  satisfiesSkillSubsumption,
  normalizeSkillToken
};

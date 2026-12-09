/**
 * scripts/engine/tailor-fact-verifier.js — Factual Grounding & Anti-Fabrication Verification Gate
 *
 * Reverse-engineered from career-ops/verify-cv-facts.mjs:
 * Inspects all drafted content (resume summary, bullets, skills, cover letter) against
 * the Candidate's Master Profile before document rendering.
 *
 * Core Guarantees:
 * 1. Zero Metric Hallucination: Quantified numbers (percentages, multipliers, scale metrics)
 *    must be grounded in the candidate's real profile evidence.
 * 2. Zero Historical Title Drift: Past employment titles must match Master Profile.
 * 3. Zero Fabricated Skills: Drops unevidenced gap skills that slipped through drafting,
 *    while preserving verified application-scoped confirmed skills.
 */

'use strict';

const { lockHistoricalTitles } = require('./title-guard');
const { cleanVoiceDna, lintTailoredOutput } = require('./voice-dna');

/**
 * Flattens profile.skills whether stored as an array or a category-keyed object map.
 */
function flattenProfileSkills(skills) {
  if (Array.isArray(skills)) return skills;
  if (skills && typeof skills === 'object') return Object.values(skills).flat();
  return [];
}

/**
 * Extracts all quantified metrics and numeric figures from a text string.
 * Matches: 40%, 10M, $500k, 3x, 50,000, 2.5s, 100+
 * Excludes: 4-digit years (2020, 2024), bullet numbers (1., 2.)
 *
 * @param {string} text
 * @returns {Array<string>}
 */
function extractMetrics(text) {
  if (!text || typeof text !== 'string') return [];

  const metrics = [];
  // 1. Percentage: 50%, 99.9%
  const percentMatches = text.match(/\b\d+(?:\.\d+)?%/g) || [];
  metrics.push(...percentMatches);

  // 2. Currency: $50k, €1.2M, £500,000
  const currencyMatches = text.match(/[\$€£]\s*\d+(?:,\d{3})*(?:\.\d+)?(?:\s*[kKmMbB])?\b/g) || [];
  metrics.push(...currencyMatches);

  // 3. Multipliers: 3x, 10X
  const multiplierMatches = text.match(/\b\d+(?:\.\d+)?[xX]\b/g) || [];
  metrics.push(...multiplierMatches);

  // 4. Large Numbers / Scale: 40,000, 10M, 500k, 100+
  const scaleMatches = text.match(/\b\d+(?:,\d{3})+(?:\+)?\b|\b\d+(?:\.\d+)?\s*[kKmMbB]\+?\b/g) || [];
  metrics.push(...scaleMatches);

  return [...new Set(metrics.map(m => m.trim().toLowerCase()))];
}

/**
 * Collects all verified metrics present anywhere in the master profile.
 *
 * @param {object} profile
 * @returns {Set<string>}
 */
function getMasterMetricSet(profile) {
  const allMasterText = [];
  if (profile.summary) allMasterText.push(profile.summary);
  if (Array.isArray(profile.experience)) {
    for (const exp of profile.experience) {
      if (Array.isArray(exp.bullets)) allMasterText.push(...exp.bullets);
    }
  }
  if (Array.isArray(profile.projects)) {
    for (const p of profile.projects) {
      if (p.description) allMasterText.push(p.description);
    }
  }

  const combined = allMasterText.join(' ');
  return new Set(extractMetrics(combined));
}

/**
 * Verifies and repairs drafted tailored content against Master Profile facts.
 *
 * @param {object} draftedApplication - { targetRole, tailoredSummary, categorizedSkills, tailoredExperience, coverLetter }
 * @param {object} masterProfile - Ground truth candidate master profile
 * @param {object} [jobContext] - Optional job context containing confirmed_skills
 * @returns {{ isValid: boolean, findings: Array<{ type: string, message: string }>, repaired: object }}
 */
function verifyFactualGrounding(draftedApplication, masterProfile, jobContext = {}) {
  if (!draftedApplication || typeof draftedApplication !== 'object') {
    throw new Error('Drafted application object is required');
  }
  if (!masterProfile || typeof masterProfile !== 'object') {
    throw new Error('Master profile object is required');
  }

  const findings = [];
  const ungroundedMetricsList = [];
  const unsupportedSkillsList = [];
  const masterMetrics = getMasterMetricSet(masterProfile);
  // Preserve human-entered / user-confirmed metrics (never scrub metrics explicitly typed by the candidate)
  const extraMetricSources = [
    ...(Array.isArray(jobContext.confirmed_metrics) ? jobContext.confirmed_metrics : []),
    ...(Array.isArray(jobContext.user_authored_texts) ? jobContext.user_authored_texts : [])
  ];
  for (const srcTxt of extraMetricSources) {
    if (typeof srcTxt === 'string' && srcTxt.trim()) {
      for (const m of extractMetrics(srcTxt)) {
        masterMetrics.add(m);
      }
    }
  }

  // 1. Guard Historical Past Titles
  const rawExperience = Array.isArray(draftedApplication.tailoredExperience)
    ? draftedApplication.tailoredExperience
    : (Array.isArray(draftedApplication.experience) ? draftedApplication.experience : []);
  const lockedExperience = lockHistoricalTitles(rawExperience, masterProfile.experience || []);

  // Check if any title was corrected
  for (let i = 0; i < rawExperience.length; i++) {
    const raw = rawExperience[i];
    const locked = lockedExperience[i];
    if (raw && locked && raw.title !== locked.title) {
      findings.push({
        type: 'TITLE_RESTORED',
        message: `Restored canonical title "${locked.title}" for ${locked.company} (prevented drift from "${raw.title}")`
      });
    }
  }

  function scrubMetricFromText(text, metric) {
    if (!text || !metric) return text;
    const escaped = metric.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![a-zA-Z0-9])${escaped}(?![a-zA-Z0-9])`, 'gi');
    return text.replace(regex, '').replace(/\s{2,}/g, ' ').trim();
  }

  // 2. Audit & Repair Experience Bullets for Hallucinated Metrics
  const repairedExperience = lockedExperience.map(exp => {
    const originalBullets = Array.isArray(exp.bullets) ? exp.bullets : [];
    const auditedBullets = originalBullets.map(b => {
      let bulletText = cleanVoiceDna(b, false);
      const bulletMetrics = extractMetrics(bulletText);

      // Check if bullet introduces an unsupported metric
      for (const m of bulletMetrics) {
        if (!masterMetrics.has(m)) {
          findings.push({
            type: 'METRIC_AUDIT',
            metric: m,
            message: `Removed ungrounded metric "${m}" from bullet at ${exp.company}`
          });
          if (!ungroundedMetricsList.includes(m)) ungroundedMetricsList.push(m);
          bulletText = scrubMetricFromText(bulletText, m);
        }
      }
      return bulletText;
    }).filter(b => b.length > 15);

    return {
      ...exp,
      bullets: auditedBullets
    };
  });

  // 3. Audit Summary for Hallucinated Metrics
  let repairedSummary = cleanVoiceDna(draftedApplication.tailoredSummary || '', false);
  const summaryMetrics = extractMetrics(repairedSummary);
  for (const m of summaryMetrics) {
    if (!masterMetrics.has(m)) {
      findings.push({
        type: 'METRIC_AUDIT',
        metric: m,
        message: `Removed ungrounded metric "${m}" from executive summary`
      });
      if (!ungroundedMetricsList.includes(m)) ungroundedMetricsList.push(m);
      repairedSummary = scrubMetricFromText(repairedSummary, m);
    }
  }

  // 4. Audit Categorized & Flat Skills (Allowing master skills, all_skills, categorized skills, supportedByResume evidence, PLUS user confirmed additions)
  const masterSkillsSet = new Set([
    ...flattenProfileSkills(masterProfile.skills),
    ...(Array.isArray(masterProfile.all_skills) ? masterProfile.all_skills : [])
  ].map(s => String(s).toLowerCase().trim()));
  if (Array.isArray(masterProfile.skills_categorized)) {
    for (const cat of masterProfile.skills_categorized) {
      const catList = cat.skills || cat.items || [];
      for (const s of catList) {
        const sName = typeof s === 'string' ? s : (s?.name || '');
        if (sName) masterSkillsSet.add(sName.toLowerCase().trim());
      }
    }
  }

  // Build full evidence corpus (experience bullets, projects, certs) so legitimately promoted supportedByResume skills pass
  const evidenceParts = [];
  if (masterProfile.summary) evidenceParts.push(masterProfile.summary);
  if (Array.isArray(masterProfile.experience)) {
    for (const exp of masterProfile.experience) {
      if (exp.title) evidenceParts.push(exp.title);
      if (Array.isArray(exp.bullets)) evidenceParts.push(...exp.bullets);
    }
  }
  if (Array.isArray(masterProfile.projects)) {
    for (const proj of masterProfile.projects) {
      if (proj.name) evidenceParts.push(proj.name);
      if (proj.description) evidenceParts.push(proj.description);
      if (Array.isArray(proj.technologies)) evidenceParts.push(...proj.technologies);
    }
  }
  if (Array.isArray(masterProfile.certifications)) {
    for (const cert of masterProfile.certifications) {
      evidenceParts.push(typeof cert === 'string' ? cert : (cert.name || ''));
    }
  }
  const evidenceCorpusLower = evidenceParts.join(' \n ').toLowerCase();

  const isSkillGrounded = (skillName) => {
    const sNorm = String(skillName || '').toLowerCase().trim();
    if (!sNorm) return false;
    if (masterSkillsSet.has(sNorm)) return true;
    const escaped = sNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    return regex.test(evidenceCorpusLower);
  };

  // Allow application-scoped confirmed skills
  const confirmedAdditions = [
    ...(Array.isArray(draftedApplication.confirmedSkills) ? draftedApplication.confirmedSkills : []),
    ...(Array.isArray(draftedApplication.confirmed_skills) ? draftedApplication.confirmed_skills : []),
    ...(Array.isArray(jobContext.confirmed_skills) ? jobContext.confirmed_skills : []),
    ...(Array.isArray(jobContext.confirmedSkills) ? jobContext.confirmedSkills : [])
  ];
  for (const cs of confirmedAdditions) {
    if (cs) masterSkillsSet.add(String(cs).toLowerCase().trim());
  }

  const repairedCategories = [];

  // Check flat skills if provided
  if (Array.isArray(draftedApplication.skills)) {
    for (const s of draftedApplication.skills) {
      const isMaster = isSkillGrounded(s);
      if (!isMaster) {
        findings.push({
          type: 'SKILL_DROPPED',
          message: `Dropped unevidenced skill "${s}"`
        });
        if (!unsupportedSkillsList.includes(s)) unsupportedSkillsList.push(s);
      }
    }
  }

  if (Array.isArray(draftedApplication.categorizedSkills)) {
    for (const cat of draftedApplication.categorizedSkills) {
      const catList = cat.skills || cat.items || [];
      const validSkills = catList.filter(s => {
        const rawSkillName = typeof s === 'string' ? s : (s?.name || '');
        const isValid = isSkillGrounded(rawSkillName);
        if (!isValid) {
          findings.push({
            type: 'SKILL_DROPPED',
            message: `Dropped unevidenced skill "${s}" from category "${cat.category}"`
          });
          if (!unsupportedSkillsList.includes(s)) unsupportedSkillsList.push(s);
        }
        return isValid;
      }).map(s => typeof s === 'string' ? s : s.name);

      if (validSkills.length > 0) {
        repairedCategories.push({
          category: cat.category,
          skills: validSkills
        });
      }
    }
  }

  // Fallback: if categorizedSkills is empty, generate from verified skills
  if (repairedCategories.length === 0) {
    const verifiedSkills = flattenProfileSkills(masterProfile.skills).slice(0, 10);
    if (verifiedSkills.length > 0) {
      repairedCategories.push({
        category: 'Core Competencies',
        skills: verifiedSkills
      });
    }
  }

  // 5. Audit Cover Letter for Hallucinated Metrics & Clean Voice DNA
  let repairedCoverLetter = cleanVoiceDna(draftedApplication.coverLetter || '', true);
  const coverMetrics = extractMetrics(repairedCoverLetter);
  for (const m of coverMetrics) {
    if (!masterMetrics.has(m)) {
      findings.push({
        type: 'METRIC_AUDIT',
        metric: m,
        message: `Removed ungrounded metric "${m}" from cover letter`
      });
      if (!ungroundedMetricsList.includes(m)) ungroundedMetricsList.push(m);
      repairedCoverLetter = scrubMetricFromText(repairedCoverLetter, m);
    }
  }

  const isValid = ungroundedMetricsList.length === 0 && unsupportedSkillsList.length === 0;

  const repaired = lintTailoredOutput({
    targetRole: draftedApplication.targetRole || masterProfile.title || 'Professional',
    tailoredSummary: repairedSummary,
    categorizedSkills: repairedCategories,
    tailoredExperience: repairedExperience,
    coverLetter: repairedCoverLetter
  }, {
    company: jobContext.company || '',
    masterProfile
  });

  return {
    isValid,
    findings,
    repaired
  };
}

module.exports = {
  verifyFactualGrounding,
  extractMetrics,
  getMasterMetricSet
};

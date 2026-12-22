/**
 * scripts/engine/keyword-coverage.js — Deterministic Keyword Coverage Telemetry Engine
 *
 * Deterministic Keyword Coverage Telemetry:
 * Analyzes target Job Description keywords against the Tailored Resume and Master Profile.
 *
 * Classifies JD keywords into three transparent ATS buckets:
 * 1. matched: Found explicitly in the tailored resume (summary, skills grid, experience).
 *    - Flags "thin" keywords (count === 1) vs reinforced keywords (count >= 2).
 * 2. supported: Evidenced in the candidate's Master Profile (experience, certs, projects) but omitted from tailored resume.
 * 3. missing_gap: Stated in JD but unevidenced in candidate background (genuine gap; must never be fabricated).
 *
 * Zero-hardcoding invariant: Uses boundary-delimited token matching, plural/singular variance,
 * and canonical synonym group expansions across tech, healthcare, finance, engineering, and ops.
 */

'use strict';

const { canonicalizeCompetencyString, extractRoleRequirements } = require('./requirement-extractor');
const { stripJobBoardBoilerplate } = require('./jd-analyzer');
const { matchConceptToProfileEvidence } = require('../core/taxonomy-resolver');

/**
 * Universal cross-domain synonym equivalence groups.
 * Bidirectional matching: encountering any form searches all group variants.
 */
const SYNONYMS = [
  // Tech, Cloud & Data
  ['javascript', 'js'],
  ['typescript', 'ts'],
  ['kubernetes', 'k8s', 'container orchestration'],
  ['machine learning', 'ml'],
  ['artificial intelligence', 'ai'],
  ['ci/cd', 'cicd', 'continuous integration', 'continuous delivery', 'jenkins', 'github actions', 'gitlab ci'],
  ['infrastructure as code', 'iac', 'terraform'],
  ['natural language processing', 'nlp'],
  ['large language model', 'large language models', 'llm', 'llms'],
  ['amazon web services', 'aws'],
  ['google cloud platform', 'gcp'],
  ['microsoft azure', 'azure'],
  ['postgresql', 'postgres'],
  ['react', 'react.js', 'reactjs'],
  ['node', 'node.js', 'nodejs'],
  ['vue', 'vue.js', 'vuejs'],
  ['python', 'py'],
  ['golang', 'go'],
  ['rest', 'rest api', 'rest apis', 'restful api', 'restful apis', 'restful'],
  ['object oriented programming', 'oop', 'object-oriented'],
  ['etl', 'elt', 'etl/elt', 'data pipeline', 'data pipelines'],
  // Healthcare, Clinical & Pharmacy
  ['registered nurse', 'rn'],
  ['intensive care unit', 'icu'],
  ['pediatric intensive care unit', 'picu'],
  ['emergency room', 'emergency department', 'er', 'ed'],
  ['electronic health records', 'electronic medical records', 'ehr', 'emr', 'epic', 'cerner'],
  ['advanced cardiovascular life support', 'advanced cardiac life support', 'acls'],
  ['basic life support', 'bls'],
  ['medication therapy management', 'mtm'],
  // Finance, Accounting & Investment Banking
  ['generally accepted accounting principles', 'gaap', 'us gaap'],
  ['international financial reporting standards', 'ifrs'],
  ['certified public accountant', 'cpa'],
  ['chartered financial analyst', 'cfa'],
  ['discounted cash flow', 'dcf'],
  ['profit and loss', 'p&l', 'p and l', 'general ledger'],
  ['securities and exchange commission', 'sec', 'sec reporting'],
  // Operations, Engineering, Trades, Legal, Marketing, Sales, Education, Hospitality, UX & HR
  ['lean six sigma', 'six sigma', 'kaizen'],
  ['enterprise resource planning', 'erp', 'sap', 'sap erp'],
  ['programmable logic controller', 'plc', 'scada'],
  ['lockout/tagout', 'loto'],
  ['customer relationship management', 'crm', 'salesforce', 'hubspot'],
  ['search engine optimization', 'seo'],
  ['conversion rate optimization', 'cro'],
  ['computer aided design', 'cad', 'autocad', 'solidworks'],
  ['building information modeling', 'bim', 'revit'],
  ['finite element analysis', 'fea', 'structural analysis'],
  ['contract lifecycle management', 'clm'],
  ['learning management system', 'lms'],
  ['food safety', 'haccp'],
  ['human resources information system', 'hris', 'workday']
];

/**
 * Normalizes text: lowercases and collapses multiple whitespaces.
 */
function normalizeText(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Escapes regex special characters.
 */
function escapeRegex(s) {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const BOUNDARY_REGEX_CACHE = new Map();
const MAX_BOUNDARY_REGEX_CACHE = 2048;

function getBoundaryRegex(normTerm) {
  let re = BOUNDARY_REGEX_CACHE.get(normTerm);
  if (!re) {
    if (BOUNDARY_REGEX_CACHE.size >= MAX_BOUNDARY_REGEX_CACHE) {
      const oldest = BOUNDARY_REGEX_CACHE.keys().next().value;
      if (oldest !== undefined) BOUNDARY_REGEX_CACHE.delete(oldest);
    }
    re = new RegExp(`(?<![a-z0-9])${escapeRegex(normTerm)}(?![a-z0-9])`, 'gi');
    BOUNDARY_REGEX_CACHE.set(normTerm, re);
  }
  return re;
}

/**
 * Fast zero-copy occurrence counter when `normHay` has ALREADY been normalized via normalizeText().
 * Uses SIMD-accelerated String.prototype.includes pre-check so absent terms allocate 0 bytes.
 */
function countOccurrencesInNormalized(term, normHay) {
  const t = normalizeText(term);
  if (!t || !normHay || !normHay.includes(t)) return 0;
  const re = getBoundaryRegex(t);
  re.lastIndex = 0;
  const matches = normHay.match(re);
  return matches ? matches.length : 0;
}

function hasOccurrenceInNormalized(term, normHay) {
  const t = normalizeText(term);
  if (!t || !normHay || !normHay.includes(t)) return false;
  const re = getBoundaryRegex(t);
  re.lastIndex = 0;
  return re.test(normHay);
}

/**
 * Generates singular and plural variants of a term.
 * Conservative rules: Never strip 's' from short acronyms (aws, k8s, js).
 * Appends 's' for >= 3 chars.
 */
function variantForms(term) {
  const t = normalizeText(term);
  const forms = new Set([t]);
  if (t.length < 3) return [...forms];
  if (!t.endsWith('s')) {
    forms.add(t + 's');
  } else if (t.length > 3) {
    forms.add(t.slice(0, -1));
  }
  return [...forms];
}

/**
 * Expands a term into its own variants plus all synonym group members and their variants.
 */
function expandTerms(keyword) {
  const k = normalizeText(keyword);
  const forms = variantForms(k);
  const terms = new Set(forms);

  for (const group of SYNONYMS) {
    if (forms.some(form => group.includes(form))) {
      for (const member of group) {
        if (member === k) continue;
        for (const v of variantForms(member)) {
          terms.add(v);
        }
      }
    }
  }

  return [...terms];
}

/**
 * Counts occurrences of a keyword across all its variant and synonym surface forms.
 */
function keywordCount(keyword, text) {
  if (!text) return 0;
  const normHay = normalizeText(text);
  return keywordCountInNormalized(keyword, normHay);
}

function keywordCountInNormalized(keyword, normHay) {
  if (!normHay) return 0;
  let total = 0;
  for (const term of expandTerms(keyword)) {
    total += countOccurrencesInNormalized(term, normHay);
  }
  return total;
}

/**
 * Converts a structured resume object or string into consolidated plain text
 * and sections for location-aware keyword analysis.
 */
function extractResumeSections(resume) {
  if (!resume) {
    return { fullText: '', summary: '', skills: '', experience: '', projects: '', education: '', certs: '' };
  }
  if (typeof resume === 'string') {
    return {
      fullText: resume,
      summary: resume,
      skills: '',
      experience: '',
      projects: ''
    };
  }

  const summary = resume.summary || resume.professional_summary || '';
  const skills = Array.isArray(resume.skills)
    ? resume.skills.map(s => (typeof s === 'object' ? `${s.category || ''}: ${(s.skills || s.items || []).map(x => (typeof x === 'string' ? x : (x?.name || ''))).filter(Boolean).join(', ')}` : String(s))).join('\n')
    : (typeof resume.skills === 'object' ? JSON.stringify(resume.skills) : String(resume.skills || ''));

  const experience = (resume.experience || resume.work_history || []).map(exp => {
    const bullets = (exp.bullets || exp.highlights || []).join('\n');
    return `${exp.title || ''} ${exp.company || ''}\n${bullets}`;
  }).join('\n\n');

  const projects = (resume.projects || []).map(p => {
    const techs = Array.isArray(p.technologies) ? p.technologies.join(' ') : (Array.isArray(p.skills) ? p.skills.join(' ') : '');
    const bullets = (p.bullets || p.highlights || []).join('\n');
    return `${p.name || p.title || ''} ${techs}\n${p.description || ''}\n${bullets}`;
  }).join('\n\n');

  const education = (resume.education || []).map(ed => `${ed.degree || ''} ${ed.institution || ''} ${ed.field || ''}`).join('\n');
  const certs = (resume.certifications || []).map(c => (typeof c === 'object' ? `${c.name || ''} ${c.issuer || ''}` : String(c))).join('\n');

  const fullText = [summary, skills, experience, projects, education, certs].filter(Boolean).join('\n\n');

  return {
    fullText,
    summary,
    skills,
    experience,
    projects,
    education,
    certs
  };
}

/**
 * Converts a candidate master profile into consolidated plain text for evidence verification.
 */
function extractProfileEvidenceText(profile) {
  if (!profile) return '';
  if (typeof profile === 'string') return profile;

  const parts = [];
  if (profile.summary) parts.push(profile.summary);
  if (Array.isArray(profile.skills)) {
    parts.push(profile.skills.map(s => (typeof s === 'object' ? `${s.category || ''}: ${(s.skills || s.items || []).map(x => (typeof x === 'string' ? x : (x?.name || ''))).filter(Boolean).join(', ')}` : String(s))).join(' '));
  } else if (typeof profile.skills === 'object') {
    parts.push(JSON.stringify(profile.skills));
  }
  if (Array.isArray(profile.experience)) {
    for (const exp of profile.experience) {
      if (exp.title) parts.push(exp.title);
      if (exp.company) parts.push(exp.company);
      if (Array.isArray(exp.bullets)) parts.push(exp.bullets.join(' '));
    }
  }
  if (Array.isArray(profile.certifications)) {
    parts.push(profile.certifications.map(c => (typeof c === 'object' ? `${c.name || ''} ${c.issuer || ''}` : String(c))).join(' '));
  }
  if (Array.isArray(profile.projects)) {
    parts.push(profile.projects.map(p => `${p.name || ''} ${Array.isArray(p.technologies) ? p.technologies.join(' ') : ''} ${p.description || ''}`).join(' '));
  }
  if (Array.isArray(profile.languages) && profile.languages.length > 0) {
    parts.push(profile.languages.join(' '));
  }
  if (Array.isArray(profile.custom_sections)) {
    for (const sec of profile.custom_sections) {
      if (!sec) continue;
      if (sec.heading) parts.push(sec.heading);
      if (Array.isArray(sec.items)) parts.push(sec.items.join(' '));
    }
  }

  return parts.filter(Boolean).join('\n\n');
}

/**
 * Extracts distinct, meaningful keywords from JD text, structured requirements, and candidate profile skills present in the JD.
 */
function extractJDKeywords(jdText, jdRequirements = [], masterProfile = null) {
  const keywordMap = new Map();
  const cleanJd = stripJobBoardBoilerplate(jdText) || String(jdText || '');

  // 1. Ingest explicitly identified requirements
  if (Array.isArray(jdRequirements)) {
    for (const req of jdRequirements) {
      const raw = typeof req === 'string' ? req : (req.skill || req.competency || req.name || '');
      const trimmed = String(raw || '').trim();
      if (trimmed && trimmed.length > 1) {
        const key = normalizeText(trimmed);
        if (!keywordMap.has(key)) {
          keywordMap.set(key, {
            term: trimmed,
            priority: (req && typeof req === 'object' && req.priority) ? req.priority : 'medium',
            isRequired: Boolean(req && typeof req === 'object' && (req.required || req.priority === 'high'))
          });
        }
      }
    }
  }

  // 2. Scan boilerplate-free JD text for synonym terms and high-frequency domain markers
  const normJD = normalizeText(cleanJd);
  for (const group of SYNONYMS) {
    for (const member of group) {
      if (hasOccurrenceInNormalized(member, normJD)) {
        const hasExisting = group.some(m => keywordMap.has(normalizeText(m)));
        if (!hasExisting) {
          const key = normalizeText(member);
          keywordMap.set(key, {
            term: member,
            priority: 'medium',
            isRequired: false
          });
        }
        break;
      }
    }
  }

  // 3. Universal candidate profile skill intersection against JD text (catches domain skills on short 500-char snippets across all professions)
  if (masterProfile && typeof masterProfile === 'object' && normJD.length > 15) {
    const candidateSkills = new Set();
    for (const s of [...(Array.isArray(masterProfile.skills) ? masterProfile.skills : []), ...(Array.isArray(masterProfile.all_skills) ? masterProfile.all_skills : [])]) {
      const sName = typeof s === 'string' ? s : (s?.name || '');
      if (sName && sName.trim().length > 1) candidateSkills.add(sName.trim());
    }
    if (Array.isArray(masterProfile.skills_categorized)) {
      for (const cat of masterProfile.skills_categorized) {
        for (const s of (cat.skills || cat.items || [])) {
          const sName = typeof s === 'string' ? s : (s?.name || '');
          if (sName && sName.trim().length > 1) candidateSkills.add(sName.trim());
        }
      }
    }
    for (const sName of candidateSkills) {
      const key = normalizeText(sName);
      if (!keywordMap.has(key) && keywordCountInNormalized(sName, normJD) > 0) {
        keywordMap.set(key, {
          term: sName,
          priority: 'medium',
          isRequired: false
        });
      }
    }
  }

  // 4. Universal requirement-extractor fallback when explicit requirements were omitted or sparse
  if (keywordMap.size < 5 && normJD.length > 20) {
    try {
      const extracted = extractRoleRequirements(jdText);
      const candidates = Array.isArray(extracted?.allCandidates) ? extracted.allCandidates.slice(0, 15) : [];
      for (const cand of candidates) {
        const trimmed = String(cand || '').trim();
        const key = normalizeText(trimmed);
        if (trimmed.length > 1 && !keywordMap.has(key)) {
          keywordMap.set(key, {
            term: trimmed,
            priority: 'medium',
            isRequired: false
          });
        }
      }
    } catch (_) { }
  }

  return Array.from(keywordMap.values());
}

/**
 * Computes deterministic keyword coverage telemetry.
 *
 * @param {Object} options
 * @param {string} options.jdText - Full raw text of the job description.
 * @param {Array}  options.jdRequirements - Array of requirement items/strings.
 * @param {Object|string} options.tailoredResume - The tailored resume JSON payload or text.
 * @param {Object|string} options.masterProfile - The candidate's master profile.
 *
 * @returns {Object} Comprehensive coverage telemetry report.
 */
function computeKeywordCoverage({ jdText = '', jdRequirements = [], tailoredResume = null, masterProfile = null, taxonomy = 'NOC', gapAnalysis = null } = {}) {
  const resumeSections = extractResumeSections(tailoredResume);
  const profileText = extractProfileEvidenceText(masterProfile);

  // Single Source of Truth: When authoritative gapAnalysis is supplied, use its exact buckets
  // so Skill Match (Matched / In Experience / Missing) and Missing Skills to Confirm never diverge.
  if (gapAnalysis && Array.isArray(gapAnalysis.existing) && Array.isArray(gapAnalysis.gap)) {
    const matched = [];
    const supported = [];
    const missing = [];
    const thin = [];
    const itemized = [];
    const seen = new Set();

    const addBucket = (list, status) => {
      for (const raw of (Array.isArray(list) ? list : [])) {
        const term = String(typeof raw === 'string' ? raw : (raw?.term || raw?.skill || '')).trim();
        if (!term) continue;
        const norm = term.toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);

        if (status === 'matched') {
          const bulletCount = keywordCount(term, resumeSections.experience) + keywordCount(term, resumeSections.projects || '');
          const skillCount = keywordCount(term, resumeSections.skills);
          const effectiveCount = Math.max(1, bulletCount + skillCount);
          const isThin = effectiveCount === 1;
          matched.push(term);
          if (isThin) thin.push(term);
          itemized.push({ keyword: term, status: 'matched', frequency: effectiveCount, thin: isThin, locations: ['Resume'], isRequired: true });
        } else if (status === 'supported') {
          supported.push(term);
          itemized.push({ keyword: term, status: 'supported', frequency: 0, thin: false, locations: ['Master Profile Evidence'], isRequired: true });
        } else {
          missing.push(term);
          itemized.push({ keyword: term, status: 'missing', frequency: 0, thin: false, locations: [], isRequired: true });
        }
      }
    };

    addBucket(gapAnalysis.existing, 'matched');
    addBucket(gapAnalysis.supportedByResume, 'supported');
    addBucket(gapAnalysis.gap, 'missing');

    const total = itemized.length;
    const coveragePct = total > 0 ? Math.round(((matched.length + supported.length * 0.5) / total) * 100) : 100;
    return {
      totalKeywords: total,
      matchedCount: matched.length,
      partialCount: 0,
      supportedCount: supported.length,
      missingCount: missing.length,
      thinCount: thin.length,
      coveragePct,
      baselineCoveragePct: coveragePct,
      tailoringLiftPct: 0,
      requiredCoveragePct: coveragePct,
      matched,
      partial: [],
      supported,
      missing,
      thin,
      itemized
    };
  }

  const jdKeywords = extractJDKeywords(jdText, jdRequirements, masterProfile);

  // Requirement M: Coverage score must be computed from evidence in bullets (and skills), NEVER from summary stuffing
  const bulletAndSkillsEvidence = `${resumeSections.experience}\n${resumeSections.skills}`.trim() || resumeSections.experience;
  const tailoredProfileProxy = tailoredResume && typeof tailoredResume === 'object'
    ? {
      experience: Array.isArray(tailoredResume.experience) ? tailoredResume.experience : (masterProfile?.experience || []),
      projects: Array.isArray(tailoredResume.projects) ? tailoredResume.projects : (masterProfile?.projects || []),
      skills_categorized: Array.isArray(tailoredResume.skills) ? tailoredResume.skills : [],
      skills: Array.isArray(tailoredResume.skills)
        ? tailoredResume.skills.flatMap(s => (typeof s === 'string' ? [s] : (s?.skills || s?.items || [])))
        : []
    }
    : masterProfile;

  const matched = [];
  const partial = [];
  const thin = [];
  const supported = [];
  const missing = [];
  const itemized = [];

  let requiredCount = 0;
  let requiredMatchedCount = 0;

  for (const item of jdKeywords) {
    const term = item.term;
    const isRequired = item.isRequired || item.priority === 'high';
    if (isRequired) requiredCount++;

    const bulletCount = keywordCount(term, resumeSections.experience);
    const projectCount = keywordCount(term, resumeSections.projects || '');
    const skillCount = keywordCount(term, resumeSections.skills);
    const evidenceCount = bulletCount + projectCount + skillCount;
    const conceptHit = evidenceCount === 0
      ? matchConceptToProfileEvidence(term, tailoredProfileProxy || {}, { taxonomy })
      : null;

    if (evidenceCount > 0 || (conceptHit && conceptHit.status === 'matched')) {
      const locations = [];
      if (bulletCount > 0 || (conceptHit && conceptHit.evidencedBy?.length > 0)) locations.push('Experience');
      if (projectCount > 0) locations.push('Projects');
      if (skillCount > 0) locations.push('Skills');
      if (locations.length === 0) locations.push('Experience');

      const effectiveCount = Math.max(1, evidenceCount);
      const isThin = effectiveCount === 1;
      matched.push(term);
      if (isThin) thin.push(term);
      if (isRequired) requiredMatchedCount++;

      itemized.push({
        keyword: term,
        status: 'matched',
        frequency: effectiveCount,
        thin: isThin,
        locations,
        evidencedBy: conceptHit ? conceptHit.evidencedBy : [term],
        isRequired
      });
    } else if (conceptHit && conceptHit.status === 'partial') {
      partial.push({ term, evidencedBy: conceptHit.evidencedBy });
      itemized.push({
        keyword: term,
        status: 'partial',
        frequency: 0,
        thin: false,
        locations: ['Partial Concept Match'],
        evidencedBy: conceptHit.evidencedBy,
        isRequired
      });
    } else {
      // Check if evidenced in candidate's master profile (bullets/skills/certs)
      const profileConcept = matchConceptToProfileEvidence(term, masterProfile || {}, { taxonomy });
      const profileCount = keywordCount(term, profileText);
      if (profileCount > 0 || profileConcept.status === 'matched') {
        supported.push(term);
        itemized.push({
          keyword: term,
          status: 'supported',
          frequency: 0,
          thin: false,
          locations: ['Master Profile Evidence'],
          isRequired
        });
      } else {
        missing.push(term);
        itemized.push({
          keyword: term,
          status: 'missing',
          frequency: 0,
          thin: false,
          locations: [],
          isRequired
        });
      }
    }
  }

  const total = jdKeywords.length;
  const matchedCount = matched.length;
  const partialCount = partial.length;
  const supportedCount = supported.length;
  const missingCount = missing.length;

  const coveragePct = total === 0 ? 100 : Math.round(((matchedCount + partialCount * 0.5) / total) * 100);
  const readinessPct = total === 0 ? 100 : Math.round(((matchedCount + partialCount * 0.5 + (supportedCount * 0.75)) / total) * 100);
  const coreSkillsPct = requiredCount === 0 ? coveragePct : Math.round((requiredMatchedCount / requiredCount) * 100);

  // Measure baseline coverage on raw Master Profile bullets vs. tailored resume bullets
  let baselineMatchedCount = 0;
  if (masterProfile) {
    for (const item of jdKeywords) {
      const baseHit = matchConceptToProfileEvidence(item.term, masterProfile, { taxonomy });
      if (baseHit.status === 'matched' || keywordCount(item.term, profileText) > 0) baselineMatchedCount++;
    }
  } else {
    baselineMatchedCount = matchedCount;
  }
  const baselineCoveragePct = total === 0 ? 100 : Math.round((baselineMatchedCount / total) * 100);
  const tailoringLiftPct = Math.max(0, coveragePct - baselineCoveragePct);

  return {
    totalKeywords: total,
    matchedCount,
    partialCount,
    supportedCount,
    missingCount,
    coveragePct,
    baselineCoveragePct,
    tailoringLiftPct,
    readinessPct,
    coreSkillsPct,
    matched,
    partial,
    thin,
    supported,
    missing,
    itemized
  };
}

module.exports = {
  SYNONYMS,
  normalizeText,
  variantForms,
  expandTerms,
  keywordCount,
  extractJDKeywords,
  computeKeywordCoverage
};

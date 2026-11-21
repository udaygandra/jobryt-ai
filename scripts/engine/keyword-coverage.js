/**
 * scripts/engine/keyword-coverage.js — Deterministic Keyword Coverage Telemetry Engine
 *
 * Reverse-engineered from career-ops/keyword-match.mjs:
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

/**
 * Universal cross-domain synonym equivalence groups.
 * Bidirectional matching: encountering any form searches all group variants.
 */
const SYNONYMS = [
  // Tech & Cloud
  ['javascript', 'js'],
  ['typescript', 'ts'],
  ['kubernetes', 'k8s'],
  ['machine learning', 'ml'],
  ['artificial intelligence', 'ai'],
  ['ci/cd', 'cicd', 'continuous integration', 'continuous delivery'],
  ['infrastructure as code', 'iac'],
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
  ['rest api', 'rest apis', 'restful api', 'restful'],
  ['object oriented programming', 'oop'],
  // Healthcare & Clinical
  ['registered nurse', 'rn'],
  ['intensive care unit', 'icu'],
  ['pediatric intensive care unit', 'picu'],
  ['emergency room', 'emergency department', 'er', 'ed'],
  ['electronic health records', 'electronic medical records', 'ehr', 'emr', 'epic'],
  ['advanced cardiovascular life support', 'acls'],
  ['basic life support', 'bls'],
  // Finance & Accounting
  ['generally accepted accounting principles', 'gaap'],
  ['international financial reporting standards', 'ifrs'],
  ['certified public accountant', 'cpa'],
  ['chartered financial analyst', 'cfa'],
  ['discounted cash flow', 'dcf'],
  ['profit and loss', 'p&l', 'p and l'],
  ['securities and exchange commission', 'sec'],
  // Operations, Management & Engineering
  ['lean six sigma', 'six sigma'],
  ['enterprise resource planning', 'erp', 'sap'],
  ['customer relationship management', 'crm', 'salesforce'],
  ['search engine optimization', 'seo'],
  ['computer aided design', 'cad', 'autocad'],
  ['building information modeling', 'bim'],
  ['finite element analysis', 'fea']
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

/**
 * Counts boundary-delimited occurrences of `term` in `text`, case-insensitively.
 * Ensures "java" does not falsely match inside "javascript", while symbols
 * like "c++", "ci/cd", and "node.js" match accurately.
 */
function countOccurrences(term, text) {
  const t = normalizeText(term);
  if (!t) return 0;
  const hay = normalizeText(text);
  const escaped = escapeRegex(t);
  const re = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'gi');
  const matches = hay.match(re);
  return matches ? matches.length : 0;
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
  let total = 0;
  for (const term of expandTerms(keyword)) {
    total += countOccurrences(term, text);
  }
  return total;
}

/**
 * Converts a structured resume object or string into consolidated plain text
 * and sections for location-aware keyword analysis.
 */
function extractResumeSections(resume) {
  if (typeof resume === 'string') {
    return {
      fullText: resume,
      summary: resume,
      skills: '',
      experience: ''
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

  const education = (resume.education || []).map(ed => `${ed.degree || ''} ${ed.institution || ''} ${ed.field || ''}`).join('\n');
  const certs = (resume.certifications || []).map(c => (typeof c === 'object' ? `${c.name || ''} ${c.issuer || ''}` : String(c))).join('\n');

  const fullText = [summary, skills, experience, education, certs].filter(Boolean).join('\n\n');

  return {
    fullText,
    summary,
    skills,
    experience,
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
    parts.push(profile.projects.map(p => `${p.name || ''} ${p.description || ''}`).join(' '));
  }

  return parts.filter(Boolean).join('\n\n');
}

/**
 * Extracts distinct, meaningful keywords from JD text, structured requirements, and candidate profile skills present in the JD.
 */
function extractJDKeywords(jdText, jdRequirements = [], masterProfile = null) {
  const keywordMap = new Map();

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

  // 2. Scan JD text for synonym terms and high-frequency domain markers
  const normJD = normalizeText(jdText);
  for (const group of SYNONYMS) {
    for (const member of group) {
      if (countOccurrences(member, normJD) > 0) {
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
      if (!keywordMap.has(key) && keywordCount(sName, normJD) > 0) {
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
    } catch (_) {}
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
function computeKeywordCoverage({ jdText = '', jdRequirements = [], tailoredResume = null, masterProfile = null } = {}) {
  const jdKeywords = extractJDKeywords(jdText, jdRequirements, masterProfile);
  const resumeSections = extractResumeSections(tailoredResume);
  const profileText = extractProfileEvidenceText(masterProfile);

  const matched = [];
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

    const fullCount = keywordCount(term, resumeSections.fullText);

    if (fullCount > 0) {
      // Matched directly in tailored resume
      const locations = [];
      if (keywordCount(term, resumeSections.summary) > 0) locations.push('Summary');
      if (keywordCount(term, resumeSections.skills) > 0) locations.push('Skills');
      if (keywordCount(term, resumeSections.experience) > 0) locations.push('Experience');
      if (locations.length === 0) locations.push('Resume Body');

      const isThin = fullCount === 1;
      matched.push(term);
      if (isThin) thin.push(term);
      if (isRequired) requiredMatchedCount++;

      const record = {
        keyword: term,
        status: 'matched',
        frequency: fullCount,
        thin: isThin,
        locations,
        isRequired
      };
      itemized.push(record);
    } else {
      // Check if evidenced in candidate's master profile
      const profileCount = keywordCount(term, profileText);
      if (profileCount > 0) {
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
  const supportedCount = supported.length;
  const missingCount = missing.length;

  const coveragePct = total === 0 ? 100 : Math.round((matchedCount / total) * 100);
  const readinessPct = total === 0 ? 100 : Math.round(((matchedCount + (supportedCount * 0.75)) / total) * 100);
  const coreSkillsPct = requiredCount === 0 ? coveragePct : Math.round((requiredMatchedCount / requiredCount) * 100);

  return {
    totalKeywords: total,
    matchedCount,
    supportedCount,
    missingCount,
    coveragePct,
    readinessPct,
    coreSkillsPct,
    matched,
    thin,
    supported,
    missing,
    itemized
  };
}

module.exports = {
  SYNONYMS,
  normalizeText,
  countOccurrences,
  variantForms,
  expandTerms,
  keywordCount,
  extractJDKeywords,
  computeKeywordCoverage
};

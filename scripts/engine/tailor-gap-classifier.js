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
const { isLegitimateCompetency } = require('./term-matcher');
const { resolveTermToConcept, matchConceptToProfileEvidence } = require('../core/taxonomy-resolver');
const { canonicalizeSkillAlias, isProseClauseNoise, hasExactToken, normalizeGlobalEnglishSpelling } = require('./canonical-skill-registry');

/**
 * Escapes regex special characters.
 */
function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes a competency string for canonical token comparison.
 */
const SOFT_SKILL_RE = /\b(?:communication|teamwork|collaboration|collaborative|leadership|interpersonal|problem[- ]solving|time management|attention to detail|adaptability|self[- ]starter|work ethic|fast[- ]paced|organizational skills|people skills|stakeholder management)\b/i;
const HARD_GATE_LICENSE_RE = /\b(?:licen[cs]e|licensure|certif|ticket|permit|clearance|registration|rn\b|lpn\b|cpa\b|cfa\b|pmp\b|cdl\b|forklift|osha|whmis|red seal|p\.?eng)\b/i;

function classifyGapTerm(term = '') {
  const clean = String(term || '').trim();
  if (!clean) return { type: 'soft', isHardGateLicense: false };
  if (SOFT_SKILL_RE.test(clean)) return { type: 'soft', isHardGateLicense: false };
  return { type: 'hard', isHardGateLicense: HARD_GATE_LICENSE_RE.test(clean) };
}

function normalizeSkillToken(str) {
  return normalizeGlobalEnglishSpelling(str)
    .replace(/[()[\]{}.,;_/\\-]+/g, ' ')
    .replace(/\b(databases|controls|containers|apis|frameworks|systems|languages|pipelines|tools|technologies|metrics|concepts)\b/g, (m) => {
      if (m === 'apis') return 'api';
      if (m === 'technologies') return 'technology';
      return m.slice(0, -1);
    })
    .replace(/\s+/g, ' ')
    .trim();
}

const GENERIC_SKILL_QUALIFIER_WORDS = new Set([
  'development', 'developer', 'developers', 'engineering', 'engineer', 'programming',
  'language', 'languages', 'framework', 'frameworks', 'library', 'libraries',
  'api', 'apis', 'service', 'services', 'database', 'databases', 'server',
  'testing', 'test', 'automation', 'management', 'administration', 'admin',
  'fundamental', 'fundamentals', 'concept', 'concepts', 'principle', 'principles',
  'practice', 'practices', 'tool', 'tools', 'scripting', 'script', 'query', 'queries',
  'optimization', 'integration', 'architecture', 'design', 'workflow', 'workflows',
  'system', 'systems', 'software', 'platform', 'platforms', 'environment',
  'troubleshooting', 'maintenance', 'operation', 'operations', 'care',
  'compliance', 'reporting', 'modeling', 'analysis', 'knowledge', 'skills', 'skill',
  'web', 'application', 'applications', 'driven', 'based', 'oriented',
  'active', 'valid', 'current', 'licensed', 'certified', 'registered', 'unrestricted',
  'ehr', 'emr', 'erp', 'crm', 'wms', 'lims', 'pos', 'hmi', 'ide'
]);

const SKILL_SYNONYM_GROUPS = [
  ['oauth', 'oauth2'],
  ['mvc', 'model view controller'],
  ['oop', 'object oriented programming', 'object oriented programming language'],
  ['wcag', 'web accessibility', 'accessibility'],
  ['sap erp', 'sap s 4hana', 'sap s4hana', 'sap ecc', 'sap fico', 'sap'],
  ['loto', 'lockout tagout'],
  ['sdlc', 'sdlc knowledge', 'software development lifecycle'],
  ['ui ux', 'ux ui'],
  ['data modeling', 'data modelling']
];

const CONCRETE_UMBRELLA_SATISFACTION = [
  { umbrella: 'container', children: ['docker', 'kubernetes', 'containerization', 'container orchestration'] },
  { umbrella: 'application monitoring', children: ['appdynamics', 'datadog', 'splunk', 'prometheus', 'grafana', 'new relic'] },
  { umbrella: 'version control', children: ['git', 'github', 'gitlab', 'svn', 'source control'] },
  { umbrella: 'relational database', children: ['postgresql', 'mysql', 'ms sql server', 'sql server', 'oracle', 'sqlite'] },
  { umbrella: 'ehr', children: ['epic', 'epic ehr', 'cerner', 'meditech', 'allscripts', 'athenahealth', 'emr', 'electronic health record', 'electronic medical record'] },
  { umbrella: 'patient monitoring', children: ['telemetry', 'arterial line monitoring', 'ventilator management', 'ecg', 'ekg', 'hemodynamic monitoring', 'cardiac monitoring'] },
  { umbrella: 'lims', children: ['labware', 'starlims', 'veeva', 'veeva vault', 'benchling'] },
  { umbrella: 'laboratory information management system', children: ['labware', 'starlims', 'veeva', 'veeva vault', 'lims', 'benchling'] },
  { umbrella: 'qms', children: ['veeva vault', 'mastercontrol', 'etq', 'capa', 'iso 9001', 'iso 13485', 'gmp'] },
  { umbrella: 'quality management system', children: ['veeva vault', 'mastercontrol', 'etq', 'qms', 'capa', 'iso 9001', 'iso 13485'] },
  { umbrella: 'legal research', children: ['westlaw', 'lexisnexis', 'lexis', 'heinonline', 'bloomberg law'] },
  { umbrella: 'clm', children: ['ironclad', 'docusign clm', 'icertis', 'conga', 'contract lifecycle management', 'contract management'] },
  { umbrella: 'contract lifecycle management', children: ['ironclad', 'docusign clm', 'icertis', 'conga', 'clm'] },
  { umbrella: 'ediscovery', children: ['relativity', 'everlaw', 'logikcull', 'nuix'] },
  { umbrella: 'lms', children: ['canvas', 'blackboard', 'moodle', 'google classroom', 'brightspace', 'schoology', 'learning management system'] },
  { umbrella: 'learning management system', children: ['canvas', 'blackboard', 'moodle', 'google classroom', 'brightspace', 'schoology', 'lms'] },
  { umbrella: 'hris', children: ['workday', 'workday hcm', 'bamboohr', 'adp', 'ukg', 'successfactors', 'dayforce', 'rippling'] },
  { umbrella: 'human resource information system', children: ['workday', 'workday hcm', 'bamboohr', 'adp', 'ukg', 'successfactors', 'dayforce', 'hris'] },
  { umbrella: 'ats', children: ['greenhouse', 'lever', 'icims', 'taleo', 'workday recruiting', 'ashby'] },
  { umbrella: 'applicant tracking system', children: ['greenhouse', 'lever', 'icims', 'taleo', 'workday recruiting', 'ashby', 'ats'] },
  { umbrella: 'crm', children: ['salesforce', 'hubspot', 'dynamics 365', 'dynamics crm', 'pipedrive', 'zoho crm'] },
  { umbrella: 'marketing automation', children: ['hubspot', 'marketo', 'pardot', 'klaviyo', 'braze', 'mailchimp', 'eloqua'] },
  { umbrella: 'construction management', children: ['procore', 'primavera p6', 'bluebeam', 'bluebeam revu', 'plangrid', 'autodesk construction cloud'] },
  { umbrella: 'bim', children: ['revit', 'navisworks', 'civil 3d', 'archicad', 'building information modeling'] },
  { umbrella: 'wms', children: ['manhattan wms', 'blue yonder', 'sap ewm', 'oracle wms'] },
  { umbrella: 'warehouse management system', children: ['manhattan wms', 'blue yonder', 'sap ewm', 'oracle wms', 'wms'] },
  { umbrella: 'property management system', children: ['opera pms', 'mews', 'cloudbeds', 'hotel pms'] },
  { umbrella: 'accounting software', children: ['quickbooks', 'xero', 'netsuite', 'sap fico', 'freshbooks', 'sage'] }
];

const SAFE_TWO_LETTER_INITIALISMS = new Set([
  'ai', 'ml', 'bi', 'qa', 'qc', 'gl', 'rn', 'pe', 'hr', 'pr', 'ux', 'ui', 'iv', 'er', 'or'
]);

const INITIALISM_MINOR_WORDS = new Set([
  'and', 'or', 'of', 'for', 'in', 'the', 'to', 'a', 'an', 'with', 'by', 'on'
]);

/**
 * Algorithmic initialism matcher across all professions (e.g., CAPA <-> Corrective and Preventive Action,
 * IEP <-> Individualized Education Program, GMP <-> Good Manufacturing Practice, KYC <-> Know Your Customer).
 */
function isInitialismOf(shortStr = '', longStr = '') {
  const cleanShort = String(shortStr || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!cleanShort || cleanShort.length < 2 || cleanShort.length > 6) return false;
  if (cleanShort.length === 2 && !SAFE_TWO_LETTER_INITIALISMS.has(cleanShort)) return false;

  const words = String(longStr || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return false;

  const initAll = words.map(w => w[0]).join('');
  const majorWords = words.filter(w => !INITIALISM_MINOR_WORDS.has(w));
  const initMajor = majorWords.length >= 2 ? majorWords.map(w => w[0]).join('') : '';

  return cleanShort === initAll || Boolean(initMajor && cleanShort === initMajor);
}

function canonicalEquivSet(normStr) {
  const out = new Set(normStr ? [normStr] : []);
  for (const grp of SKILL_SYNONYM_GROUPS) {
    if (grp.includes(normStr)) {
      grp.forEach(g => out.add(g));
    }
  }
  return out;
}

/**
 * Unfolds grouped master profile skill entries like "US GAAP (ASC 606, SOX)" or
 * "Ventilator Management, Triage" into individual normalized candidate tokens.
 */
function expandCandidateSkillTokens(rawSkill) {
  const s = String(rawSkill || '').trim();
  if (!s) return [];
  const results = new Set([normalizeSkillToken(s)]);
  const parenMatch = s.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  const splitList = (str) => str.replace(/\b([A-Za-z0-9]{1,8})\/([A-Za-z0-9]{1,8})\b/g, '$1__SLASH__$2')
    .split(/[,;/|]+/)
    .map(p => p.replace(/__SLASH__/g, '/'));
  if (parenMatch) {
    const head = normalizeSkillToken(parenMatch[1]);
    if (head) results.add(head);
    for (const part of splitList(parenMatch[2])) {
      const p = normalizeSkillToken(part);
      if (p) results.add(p);
    }
  } else if (/[,;/|]/.test(s)) {
    for (const part of splitList(s)) {
      const p = normalizeSkillToken(part);
      if (p) results.add(p);
    }
  }
  const splitSlashSide = (tok) => {
    const cleanT = String(tok || '').trim();
    if (/^[a-z0-9]{2,6}\/[a-z0-9]{2,6}$/i.test(cleanT) && !/^(?:ci\/cd|ui\/ux|ux\/ui|pl\/sql|t-sql|tcp\/ip|c\/c\+\+|html\/css)$/i.test(cleanT)) {
      return cleanT.split('/').map(p => normalizeSkillToken(p)).filter(Boolean);
    }
    return [];
  };
  for (const existingTok of [...results]) {
    const origPiece = s.split(/[,;|]+/).map(x => x.trim()).find(x => normalizeSkillToken(x) === existingTok);
    for (const sub of splitSlashSide(origPiece || s)) {
      results.add(sub);
    }
  }
  return [...results].filter(Boolean);
}

/**
 * Checks if a requirement term is satisfied by a candidate skill via directional subsumption:
 * - Upward: candidate skill is more specific than JD requirement ("SAP S/4HANA" satisfies "SAP", "PostgreSQL tuning" satisfies "PostgreSQL").
 * - Bounded downward: JD requirement wraps candidate skill ONLY with generic qualifiers ("React" -> "React development", NOT "React" -> "React Native" or "AWS" -> "AWS Lambda").
 */
function satisfiesSkillSubsumption(reqToken, candToken) {
  if (!reqToken || !candToken) return false;
  if (reqToken === candToken) return true;
  if (isInitialismOf(reqToken, candToken) || isInitialismOf(candToken, reqToken)) return true;

  const reqEq = canonicalEquivSet(reqToken);
  const candEq = canonicalEquivSet(candToken);
  for (const re of reqEq) {
    if (candEq.has(re)) return true;
  }

  for (const rule of CONCRETE_UMBRELLA_SATISFACTION) {
    if (reqToken === rule.umbrella && rule.children.some(ch => candToken === ch || candToken.includes(ch))) {
      return true;
    }
  }

  // Inverse (Upward child -> parent): reqToken contained as whole word(s) inside more specific candToken
  const reqEsc = escapeRegex(reqToken);
  const reqWordRegex = new RegExp(`(?:^|\\s)${reqEsc}(?:\\s|$)`, 'i');
  if (reqWordRegex.test(candToken)) {
    return true;
  }

  // Bounded downward match: candToken inside reqToken ONLY if remaining words are generic qualifiers
  // OR candToken & reqToken share a domain stem base with generic qualifiers (e.g. "PLC Programming" -> "PLC Troubleshooting")
  const candEsc = escapeRegex(candToken);
  const candWordRegex = new RegExp(`(?:^|\\s)${candEsc}(?:\\s|$)`, 'i');
  if (candWordRegex.test(reqToken)) {
    const remainder = reqToken.replace(new RegExp(`(?:^|\\s)${candEsc}(?:\\s|$)`, 'ig'), ' ').trim();
    if (!remainder) return true;
    const remWords = remainder.split(/\s+/).filter(Boolean);
    if (remWords.every(w => GENERIC_SKILL_QUALIFIER_WORDS.has(w))) {
      return true;
    }
  }

  // Stem base sharing when remaining modifiers on BOTH sides are generic qualifiers (e.g., "plc programming" vs "plc troubleshooting", "vfd motor drives" vs "vfd drives")
  const reqCore = reqToken.split(/\s+/).filter(w => w && !GENERIC_SKILL_QUALIFIER_WORDS.has(w));
  const candCore = candToken.split(/\s+/).filter(w => w && !GENERIC_SKILL_QUALIFIER_WORDS.has(w));
  if (reqCore.length > 0 && candCore.length > 0 && reqCore.every(w => candCore.includes(w)) &&
    !(reqCore.length === 1 && reqCore[0].length <= 2)) {
    // Protect compound brand sub-services (e.g. "aws lambda" has core ['aws','lambda'] != ['aws'])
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

  // 1. Gather Candidate Skill Tokens (Direct Skills Array/Map + all_skills + Categorized Skills + Confirmed Skills)
  const candidateDirectSkills = [
    ...(Array.isArray(profile?.skills) ? profile.skills : []),
    ...(Array.isArray(profile?.all_skills) ? profile.all_skills : [])
  ];
  const candidateCategoryNames = new Set();

  if (profile?.skills && typeof profile.skills === 'object' && !Array.isArray(profile.skills)) {
    for (const [catName, list] of Object.entries(profile.skills)) {
      const cleanCat = String(catName || '').trim();
      if (cleanCat) candidateCategoryNames.add(normalizeSkillToken(cleanCat));
      if (Array.isArray(list)) {
        for (const s of list) {
          const sName = typeof s === 'string' ? s : (s?.name || '');
          if (sName && !candidateDirectSkills.includes(sName)) {
            candidateDirectSkills.push(sName);
          }
        }
      }
    }
  }

  if (Array.isArray(profile?.skills_categorized)) {
    for (const cat of profile.skills_categorized) {
      if (!cat) continue;
      const cleanCat = String(cat.category || cat.name || '').trim();
      if (cleanCat) candidateCategoryNames.add(normalizeSkillToken(cleanCat));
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
  for (const s of [...candidateDirectSkills]) {
    const alias = canonicalizeSkillAlias(s);
    if (alias && !candidateDirectSkills.includes(alias)) {
      candidateDirectSkills.push(alias);
    }
  }

  // 2. Gather Candidate Full Evidence Text (Experience Titles/Roles/Bullets, Summary, Targets, Projects, Certs)
  const evidenceCorpus = [];
  if (profile?.summary && typeof profile.summary === 'string') {
    evidenceCorpus.push(profile.summary);
  }
  if (profile?.current_role && typeof profile.current_role === 'string') {
    evidenceCorpus.push(profile.current_role);
  }
  if (Array.isArray(profile?.target_titles)) {
    evidenceCorpus.push(...profile.target_titles.filter(Boolean));
  }
  if (Array.isArray(profile?.experience)) {
    for (const exp of profile.experience) {
      if (exp.title) evidenceCorpus.push(exp.title);
      if (exp.role) evidenceCorpus.push(exp.role);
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
  if (Array.isArray(profile?.languages) && profile.languages.length > 0) {
    evidenceCorpus.push(...profile.languages.map(l => String(l || '').trim()).filter(Boolean));
  }
  if (Array.isArray(profile?.custom_sections)) {
    for (const sec of profile.custom_sections) {
      if (!sec) continue;
      if (sec.heading) evidenceCorpus.push(sec.heading);
      if (Array.isArray(sec.items)) evidenceCorpus.push(...sec.items.map(i => String(i || '').trim()).filter(Boolean));
    }
  }
  const fullEvidenceText = evidenceCorpus.join(' \n ');

  const existing = [];
  const supportedByResume = [];
  const partial = [];
  const gap = [];
  const seenNormTerms = new Set();
  const taxonomyName = options.taxonomy || 'NOC';
  const confirmedList = extraConfirmed;

  for (const rawReq of requirements) {
    if (!rawReq || typeof rawReq !== 'string') continue;

    // Preserve official taxonomy umbrella labels OR full expansions of candidate initialisms intact; otherwise deconstruct
    const exactTaxConcept = resolveTermToConcept(rawReq.trim(), taxonomyName);
    const isExactTaxonomyLabel = Boolean(exactTaxConcept && (exactTaxConcept.matchKind === 'exact' || exactTaxConcept.matchKind === 'exact_label'));
    const normRawReq = normalizeSkillToken(rawReq);
    const matchesCandidateInitialism = candidateDirectSkills.some(cs =>
      expandCandidateSkillTokens(cs).some(candTok => isInitialismOf(candTok, normRawReq))
    );
    const canonicalResult = (isExactTaxonomyLabel || matchesCandidateInitialism)
      ? [rawReq.trim()]
      : canonicalizeCompetencyString(rawReq);
    const nominalTerms = Array.isArray(canonicalResult)
      ? canonicalResult
      : (canonicalResult ? [canonicalResult] : [rawReq]);

    for (const term of nominalTerms) {
      const cleanTerm = canonicalizeSkillAlias(term.trim());
      if (!cleanTerm || cleanTerm.length < 2) continue;
      if (!isExactTaxonomyLabel && isProseClauseNoise(cleanTerm)) continue;
      if (!isExactTaxonomyLabel && !isLegitimateCompetency(cleanTerm, options, profile)) continue;

      const normTerm = normalizeSkillToken(cleanTerm);
      if (seenNormTerms.has(normTerm)) continue;
      seenNormTerms.add(normTerm);

      // Check Bucket 1: Direct Existing Skill (exact category name OR composite pair like HTML/CSS OR subsumed skill OR Confirmed Skill)
      let isExisting = candidateCategoryNames.has(normTerm);
      if (!isExisting && normTerm === 'html css') {
        const hasHtml = candidateDirectSkills.some(s => /\bhtml5?\b/i.test(String(s || '')));
        const hasCss = candidateDirectSkills.some(s => /\bcss3?\b/i.test(String(s || '')));
        if (hasHtml && hasCss) isExisting = true;
      }
      if (!isExisting) {
        for (const candSkill of candidateDirectSkills) {
          const expandedCandTokens = expandCandidateSkillTokens(candSkill);
          if (expandedCandTokens.some(normCand => satisfiesSkillSubsumption(normTerm, normCand))) {
            isExisting = true;
            break;
          }
        }
      }

      if (isExisting) {
        if (!existing.includes(cleanTerm)) existing.push(cleanTerm);
        continue;
      }

      // Check Bucket 2: Supported By Resume Experience / Certifications (literal OR concept-level taxonomy match)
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

      // Concept-level taxonomy match (NOC / O*NET / ESCO + partial match support)
      const conceptMatch = matchConceptToProfileEvidence(cleanTerm, profile, {
        taxonomy: taxonomyName,
        confirmedSkills: confirmedList,
        llmConceptMatches: options.llmConceptMatches
      });

      if (conceptMatch.status === 'matched') {
        if (!existing.includes(cleanTerm) && !supportedByResume.includes(cleanTerm)) {
          supportedByResume.push(cleanTerm);
        }
        continue;
      }

      if (conceptMatch.status === 'partial') {
        if (!partial.some(p => p.term === cleanTerm)) {
          partial.push({ term: cleanTerm, conceptId: conceptMatch.conceptId, evidencedBy: conceptMatch.evidencedBy });
        }
        continue;
      }

      // Check Bucket 3: Hard vs Soft classification (soft skills are evidenced/excluded, never counted as gaps)
      const gapMeta = classifyGapTerm(cleanTerm);
      if (gapMeta.type === 'soft') {
        if (!supportedByResume.includes(cleanTerm) && !existing.includes(cleanTerm)) {
          supportedByResume.push(cleanTerm);
        }
        continue;
      }

      if (!gap.includes(cleanTerm) && !existing.includes(cleanTerm) && !supportedByResume.includes(cleanTerm)) {
        gap.push(cleanTerm);
      }
    }
  }

  // Maximal-span suppression: never emit a half-word if its parent compound or slash/& compound exists
  const allMultiWord = [...existing, ...supportedByResume, ...gap]
    .filter(t => t.includes(' ') || t.includes('/') || t.includes('&'))
    .map(t => t.toLowerCase().split(/[\s/&]+/).filter(Boolean));
  const suppressHalfWords = (arr) => arr.filter(t => {
    if (t.includes(' ') || t.includes('/') || t.includes('&')) return true;
    const tl = t.toLowerCase();
    return !allMultiWord.some(words => words.includes(tl));
  });
  const ACRONYM_TWINS = [
    ['ai', 'artificial intelligence'],
    ['eai', 'enterprise applications integration'],
    ['eai', 'enterprise application integration'],
    ['mvc', 'model view controller'],
    ['loto', 'lockout tagout'],
    ['oop', 'object oriented programming'],
    ['oop', 'object oriented programming language'],
    ['rag', 'retrieval augmented generation'],
    ['crrt', 'continuous renal replacement therapy'],
    ['sop', 'standard operating procedures']
  ];
  const dedupeAcronymTwins = (arr) => {
    const normPresent = arr.map(x => normalizeSkillToken(x));
    const normSet = new Set(normPresent);
    return arr.filter((item, idx) => {
      const nl = normPresent[idx];
      for (const [shortForm, longForm] of ACRONYM_TWINS) {
        if ((nl === longForm || nl.startsWith(`${longForm} `)) && normSet.has(shortForm)) {
          return false;
        }
      }
      return true;
    });
  };
  const cleanSupported = dedupeAcronymTwins(suppressHalfWords(supportedByResume));
  const cleanGap = dedupeAcronymTwins(suppressHalfWords(gap));

  const hardGateLicenses = cleanGap.filter(g => classifyGapTerm(g).isHardGateLicense);
  const gapBridgingLines = cleanGap.slice(0, 3).map(g =>
    classifyGapTerm(g).isHardGateLicense
      ? `Note regarding ${g}: I do not currently list this credential on my resume and would welcome discussing formal certification/licensing requirements.`
      : `Regarding ${g}: while not listed as a primary tool in my prior roles, my verified experience provides a strong foundation to ramp up quickly.`
  );

  const total = existing.length + cleanSupported.length + partial.length + cleanGap.length;
  const coveragePct = total > 0 ? Math.round(((existing.length + cleanSupported.length + partial.length * 0.5) / total) * 100) : 100;

  return {
    existing,
    supportedByResume: cleanSupported,
    partial,
    gap: cleanGap,
    hardGaps: cleanGap,
    hardGateLicenses,
    gapBridgingLines,
    stats: {
      total,
      existingCount: existing.length,
      supportedCount: cleanSupported.length,
      partialCount: partial.length,
      gapCount: cleanGap.length,
      hardGateCount: hardGateLicenses.length,
      coveragePct
    }
  };
}

/**
 * Single Canonical Skill Ledger reconciler used by BOTH job scoring (Main Feed Card)
 * and resume tailoring (Apply & Tailor Modal) so skills never diverge.
 */
function reconcileJobSkills(rawCandidates = [], profile = {}, options = {}) {
  const flatCandidates = Array.isArray(rawCandidates)
    ? rawCandidates.flat(Infinity)
    : [];
  const cleanedTerms = [];
  const seenCleaned = new Set();

  for (const raw of flatCandidates) {
    const rawStr = String(
      typeof raw === 'string'
        ? raw
        : (raw?.term || raw?.skill || raw?.name || '')
    ).trim();
    if (!rawStr) continue;
    const rawClean = canonicalizeCompetencyString(rawStr);
    const expanded = Array.isArray(rawClean) ? rawClean : [rawClean];
    for (const piece of expanded) {
      const candidateStr = String(piece || '').trim();
      if (!candidateStr) continue;
      const cleanTerm = canonicalizeSkillAlias(candidateStr);
      if (!cleanTerm || isProseClauseNoise(cleanTerm)) continue;
      if (!isLegitimateCompetency(cleanTerm, {
        targetRole: options.targetRole || '',
        company: options.company || '',
        location: options.location || ''
      }, profile)) continue;
      const key = cleanTerm.toLowerCase();
      if (seenCleaned.has(key)) continue;
      seenCleaned.add(key);
      cleanedTerms.push(cleanTerm);
    }
  }

  const gapAnalysis = classifyCompetencyGaps(cleanedTerms, profile, {
    confirmedSkills: Array.isArray(options.confirmedSkills) ? options.confirmedSkills : [],
    taxonomy: options.taxonomy || 'NOC'
  });

  const key_matched_skills = Array.isArray(gapAnalysis.existing) ? [...gapAnalysis.existing] : [];
  const supported_by_resume = (Array.isArray(gapAnalysis.supportedByResume) ? gapAnalysis.supportedByResume : [])
    .map(x => (typeof x === 'string' ? x : (x?.term || '')))
    .filter(Boolean);
  const missing_skills = Array.isArray(gapAnalysis.gap) ? [...gapAnalysis.gap] : [];
  const hard_gaps = [...missing_skills];

  const requirements = [];
  const seenReq = new Set();
  for (const term of [...key_matched_skills, ...supported_by_resume, ...missing_skills]) {
    const t = String(term || '').trim();
    if (!t) continue;
    const k = t.toLowerCase();
    if (seenReq.has(k)) continue;
    seenReq.add(k);
    requirements.push(t);
  }

  return {
    requirements,
    key_matched_skills,
    supported_by_resume,
    missing_skills,
    hard_gaps,
    gapAnalysis
  };
}

module.exports = {
  classifyCompetencyGaps,
  classifyGapTerm,
  reconcileJobSkills,
  satisfiesSkillSubsumption,
  normalizeSkillToken,
  isInitialismOf
};

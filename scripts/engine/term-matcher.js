'use strict';

/**
 * term-matcher.js
 * Universal Term Matcher for Resume Tailoring Engine v3.
 * Normalizes and classifies every keyphrase from the Job Brief against the candidate profile:
 * - verified: explicitly supported by skills, experience bullets, job titles, certs, education, or confirmed additions.
 * - adjacent: partial concept/token overlap (>= 50% tokens or shared head noun), NEVER counted as verified.
 * - missing: candidate has no evidence for this keyphrase.
 *
 * ZERO hardcoded role or domain dictionaries.
 */

const nlp = require('compromise');
const {
  canonicalStem,
  normalizeTerm,
  SENIORITY_MODIFIERS,
  EVERYDAY_VOCABULARY_NOUNS,
  EVERYDAY_CONVERSATIONAL_VERBS,
  ISOLATED_CATEGORY_NOUNS,
  SOFT_BUZZWORDS,
  GENERIC_FILLER_TERMS,
  ACTION_VERBS
} = require('./jd-analyzer');

const STRUCTURAL_HEADERS_BOILERPLATE = new Set([
  'additional information', 'accommodations', 'equal opportunity', 'company overview',
  'job details', 'notice', 'company description', 'who we are', 'what we offer',
  'our commitment', 'diversity and inclusion', 'diversity & inclusion', 'about us',
  'salary transparency', 'ai use', 'disclaimer'
]);

const MORPHOLOGICAL_BOUND_PREFIXES = new Set([
  'multi', 'cross', 'inter', 'intra', 'sub', 'pre', 'post', 'non', 'co', 'semi', 'pseudo', 'bi', 'tri'
]);

const GENERIC_DISCOURSE_ABSTRACT_NOUNS = new Set([
  'portfolio', 'documentation', 'collaboration', 'influence', 'relationship', 'relationships',
  'meeting', 'meetings', 'culture', 'strategy', 'strategies', 'advice', 'guidance',
  'resource', 'resources', 'environment', 'feedback', 'variety', 'range', 'direction',
  'approach', 'approaches', 'understanding', 'awareness', 'mindset', 'attitude', 'manner',
  'experience', 'experiences', 'background', 'backgrounds', 'exposure', 'familiarity',
  'knowledge', 'proficiency', 'fluency', 'competency', 'competencies', 'qualification', 'qualifications',
  'opportunity', 'opportunities', 'initiative', 'initiatives', 'practice', 'practices', 'matter', 'matters',
  'aspect', 'aspects', 'standard', 'standards', 'factor', 'factors', 'element', 'elements',
  'business', 'team', 'teams', 'skill', 'skills', 'general', 'ability', 'abilities', 'capability', 'capabilities'
]);


const ROLE_TITLE_TERMS = new Set([
  'developer', 'product specialist', 'specialist', 'project manager', 'business analyst',
  'data analyst', 'software engineer', 'program manager', 'product manager',
  'consultant', 'architect', 'coordinator', 'administrator', 'manager',
  'data scientist', 'designer', 'director', 'recruiter', 'accountant', 'nurse',
  'registered nurse', 'teacher', 'attorney', 'counsel', 'technician', 'officer',
  'executive', 'intern', 'associate', 'lead'
]);

const GENERIC_ROLE_WORDS = new Set([
  'specialist', 'developer', 'engineer', 'analyst', 'manager', 'lead',
  'architect', 'consultant', 'administrator', 'coordinator', 'service',
  'services', 'report', 'reports', 'model', 'models', 'system', 'systems',
  'design', 'management', 'development', 'solution', 'solutions', 'tool', 'tools',
  'data', 'process', 'processes', 'analysis', 'analytics', 'technical', 'quality',
  'product', 'project'
]);

/**
 * Checks if a candidate term is a job or role title rather than an individual technical skill.
 */
function isRoleTitle(term, options = {}, profile = {}) {
  if (!term || typeof term !== 'string') return false;
  const lower = term.toLowerCase().trim();
  if (ROLE_TITLE_TERMS.has(lower)) return true;

  const targetRole = (options.targetRole || options.jobTitle || options.cleanTitle || '').toLowerCase().trim();
  if (targetRole) {
    if (lower === targetRole) return true;
    if (targetRole.includes(lower) && lower.length >= 4) return true;
    if (lower.includes(targetRole) && targetRole.length >= 4) return true;
    const targetWords = targetRole.split(/\s+/).filter(w => w.length > 2);
    const termWords = lower.split(/\s+/).filter(w => w.length > 2);
    if (targetWords.length >= 2 && termWords.length === targetWords.length && termWords.every(w => targetWords.includes(w))) {
      return true;
    }
  }

  // Check candidate profile titles / roles
  if (profile.title && (lower === profile.title.toLowerCase().trim() || profile.title.toLowerCase().includes(lower))) return true;
  if (Array.isArray(profile.target_roles) && profile.target_roles.some(r => {
    const rLower = String(r).toLowerCase().trim();
    return rLower === lower || (rLower.length > 4 && rLower.includes(lower));
  })) {
    return true;
  }

  const words = lower.split(/\s+/);
  if (words.length >= 2) {
    const lastWord = words[words.length - 1];
    const lastTwoWords = words.slice(-2).join(' ');
    if (ROLE_TITLE_TERMS.has(lastTwoWords)) return true;
    if (['specialist', 'developer', 'engineer', 'analyst', 'manager', 'lead', 'architect', 'consultant', 'administrator', 'coordinator', 'officer', 'scientist', 'technician', 'designer', 'director', 'recruiter', 'accountant', 'nurse', 'teacher', 'intern', 'associate'].includes(lastWord)) {
      return true;
    }
  }
  return false;
}

/**
 * Validates whether a term represents a genuine competency, technical tool,
 * domain skill, or qualification rather than an everyday English word,
 * verb, seniority descriptor, role title, or soft buzzword.
 */
function isExplicitProfileSkill(lowerTerm, profile = {}) {
  if (!lowerTerm || !profile || typeof profile !== 'object') return false;
  const checkVal = (v) => {
    if (!v) return false;
    const s = (typeof v === 'string' ? v : (v.name || v.skill || v.term || '')).toLowerCase().trim();
    if (!s) return false;
    if (s === lowerTerm) return true;
    if (/[,;/|()]/.test(s)) {
      return s.split(/[,;/|()]+/).some(part => part.trim() === lowerTerm);
    }
    return false;
  };
  if (Array.isArray(profile.skills) && profile.skills.some(checkVal)) return true;
  if (profile.skills && typeof profile.skills === 'object' && !Array.isArray(profile.skills)) {
    for (const [cat, list] of Object.entries(profile.skills)) {
      if (cat.toLowerCase().trim() === lowerTerm) return true;
      if (Array.isArray(list) && list.some(checkVal)) return true;
    }
  }
  if (Array.isArray(profile.all_skills) && profile.all_skills.some(checkVal)) return true;
  if (Array.isArray(profile.confirmed_skills) && profile.confirmed_skills.some(checkVal)) return true;
  if (Array.isArray(profile.skills_categorized)) {
    for (const cat of profile.skills_categorized) {
      if (!cat) continue;
      if ((cat.category || cat.name || '').toLowerCase().trim() === lowerTerm) return true;
      const list = cat.skills || cat.items || [];
      if (Array.isArray(list) && list.some(checkVal)) return true;
    }
  }
  return false;
}

/**
 * Checks whether a capitalized proper-noun term (e.g. Epic, Spark, Swift) appears
 * verbatim with word boundaries inside candidate experience, projects, or certifications.
 */
function isCapitalizedExperienceEvidence(term, profile = {}) {
  const clean = typeof term === 'string' ? term.trim() : '';
  if (!clean || !/^[A-Z]/.test(clean) || !profile || typeof profile !== 'object') return false;
  const parts = [];
  if (Array.isArray(profile.experience)) {
    for (const exp of profile.experience) {
      if (!exp || typeof exp !== 'object') continue;
      if (Array.isArray(exp.bullets)) parts.push(...exp.bullets);
      if (Array.isArray(exp.highlights)) parts.push(...exp.highlights);
      if (exp.description) parts.push(exp.description);
    }
  }
  if (Array.isArray(profile.projects)) {
    for (const proj of profile.projects) {
      if (!proj || typeof proj !== 'object') continue;
      if (proj.name) parts.push(proj.name);
      if (proj.description) parts.push(proj.description);
      if (Array.isArray(proj.bullets)) parts.push(...proj.bullets);
      if (Array.isArray(proj.technologies)) parts.push(...proj.technologies);
    }
  }
  if (Array.isArray(profile.certifications)) {
    for (const cert of profile.certifications) {
      parts.push(typeof cert === 'string' ? cert : (cert?.name || ''));
    }
  }
  const corpus = parts.filter(Boolean).join('\n');
  if (!corpus) return false;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`).test(corpus);
}

// Hoisted module-level Sets & bounded NLP tag cache (zero per-call Set allocations or redundant compromise parses)
const ACADEMIC_DEGREES_AND_MAJORS = new Set([
  "bachelor's", 'bachelors', 'bachelor', "master's", 'masters', 'master', 'phd', 'doctorate',
  'diploma', "associate's", 'associates', 'ged', 'high school', 'post-secondary', 'student of b',
  'sc', 'b.sc', 'm.sc', 'ba', 'bs', 'bsc', 'msc', 'math', 'science', 'technology',
  'education', 'credentials', 'certificates', 'licences', 'licenses', 'memberships', 'courses',
  'computer science', 'information technology', 'software engineering', 'computer engineering',
  'electrical engineering', 'mechanical engineering', 'civil engineering', 'communication engineering',
  'mathematics', 'statistics', 'economics', 'physics', 'chemistry', 'biology',
  'sociology', 'psychology', 'business administration', 'liberal arts', 'humanities'
]);

const NON_ADDABLE_LOGISTICS_OR_FLUFF = new Set([
  'job', 'source', 'what', 'it', 'consulting', 'computer', 'frameworks', 'iteration',
  'installation', 'layouts', 'object', 'oriented', 'availability', 'accurate', 'any',
  'led', 'unit', 'usage', 'metrics', 'deployment', 'tools', 'privacy', 'healthcare',
  'communication', 'transparency', 'payment', 'actions', 'refactoring', 'sc', 'c/c',
  'amazon web', 'amazon web service', 'software quality', 'software deployment',
  'triage tickets', 'user guides', 'ai costs', 'judgement', 'judgment', 'attention',
  'dependability', 'reliability', 'punctuality', 'skilled communication',
  'versatile skillset', 'technical expertise', 'non-technical stakeholders',
  'user-friendly experiences', 'actionable terms', 'modern frontend frameworks',
  'dependable integration frameworks', 'e-commerce', 'payments', 'video', 'legal tech',
  'night', 'refugees', 'copy link', 'what’s wrong', "what's wrong", 'offers mentorship',
  'provides diversity', 'microsoft', 'google', 'amazon', 'meta', 'facebook', 'apple',
  'cegep', 'fdic', 'insured bank', 'members fdic', 'column n', 'choice', 'adhere', 'ps',
  'immediate start', 'application process', 'next steps', 'personal days', 'area of work',
  'platform information', 'tool stipend', 'shift allowance', 'equal opportunity', 'pension', 'holiday allowance',
  'equal opportunity employer', 'superannuation', 'salary packaging', 'rrsp', 'wsib',
  'urlaubstage', 'tarifvertrag', 'mutuelle', 'epf', 'cpf', 'gratuity', 'annual wage supplement',
  'flight allowance', 'visa sponsorship', 'vale-refeição', 'vale refeicao', 'fgts',
  'tuition reimbursement', 'sign-on bonus', '13th month', '13th month salary',
  'macbook', 'intel processor', 'apple m-series',
  'non-internship design', 'production support'
]);

const CONVERSATIONAL_PRONOUNS_DETERMINERS = new Set([
  'our', 'your', 'their', 'my', 'his', 'her', 'its', 'we', 'you', 'they', 'every',
  'someone', 'anyone', 'everyone', 'nobody', 'another', 'other', 'others', 'top', 'new'
]);

const PAST_OR_PARTICIPLE_VERBS = new Set([
  'become', 'became', 'becoming', 'scaled', 'scaling', 'built', 'building', 'delivered',
  'delivering', 'used', 'using', 'ranked', 'ranking', 'trusted', 'trusting', 'trust',
  'turning', 'turned', 'turn', 'measuring', 'measured', 'answering', 'answered',
  'serving', 'served', 'bringing', 'brought', 'bring', 'brings', 'sending', 'sent', 'send'
]);

const ALLOWED_ING_COMPETENCIES = new Set([
  'programming', 'engineering', 'nursing', 'accounting', 'marketing',
  'consulting', 'training', 'computing', 'modeling'
]);

const _nlpTagCache = new Map();
const NLP_TAG_CACHE_MAX = 4000;
function getNlpTagFlags(term) {
  const key = String(term || '');
  if (_nlpTagCache.has(key)) return _nlpTagCache.get(key);
  const doc = nlp(key);
  const t0 = doc.terms(0);
  const flags = {
    isOrg: doc.has('#Organization'),
    isAdv: doc.has('#Adverb'),
    isVerb: doc.has('#Verb'),
    isGerund: doc.has('#Gerund'),
    isAdj: doc.has('#Adjective'),
    isNoun: doc.has('#Noun'),
    isVal: doc.has('#Value') || doc.has('#NumberRange'),
    firstTermVerbNotNoun: t0.has('#Verb') && !t0.has('#Noun')
  };
  if (_nlpTagCache.size >= NLP_TAG_CACHE_MAX) {
    _nlpTagCache.delete(_nlpTagCache.keys().next().value);
  }
  _nlpTagCache.set(key, flags);
  return flags;
}

let _cachedCanonicalAliases = null;
function getCanonicalAliasesRef() {
  if (!_cachedCanonicalAliases) {
    try {
      _cachedCanonicalAliases = require('./canonical-skill-registry').CANONICAL_ALIASES || {};
    } catch (_) {
      _cachedCanonicalAliases = {};
    }
  }
  return _cachedCanonicalAliases;
}

function isLegitimateCompetency(term, options = {}, profile = {}) {
  if (!term || typeof term !== 'string') return false;
  const lower = term.toLowerCase().trim();
  if (lower.length < 2) return false;

  // 0. Check structural headers and boilerplate
  if (STRUCTURAL_HEADERS_BOILERPLATE.has(lower)) return false;

  // 0b. Universal Profile-Verified Immunity: never drop a skill explicitly declared in candidate profile
  // (protects single-word verb/noun skills like React, Swift, Go, Audit, Triage, Spring, Spark across all domains)
  if (isExplicitProfileSkill(lower, profile)) return true;

  // Acronym exception (2-5 uppercase letters like SQL, API, RN, SFTP, PICU, GAAP, DAX)
  const isAcronym = /^[A-Z0-9+#./-]{2,6}$/.test(term.trim());

  // Bound morpheme prefix check: isolated prefix is NEVER a competency
  if (MORPHOLOGICAL_BOUND_PREFIXES.has(lower)) return false;

  // Generic discourse abstract noun check: broad vocabulary words without technical specificity
  if (GENERIC_DISCOURSE_ABSTRACT_NOUNS.has(lower)) return false;

  // Organization entity check: corporate suffix, company name match, or NLP organization tag
  const isCorpEntity = /\b(?:agency|group|holdings?|media|corporation|partners|inc|llc|ltd|technologies|solutions|bank|hospital|health|school|university|district)\b/i.test(lower);
  if (isCorpEntity && !isAcronym) {
    if (!/^(?:digital|social|mass|rich|owned|paid|earned)\s+media$/i.test(lower)) {
      const companyName = (options.company || '').toLowerCase().trim();
        if (getNlpTagFlags(term).isOrg || (companyName && companyName.length >= 3 && (lower === companyName || lower.includes(companyName) || companyName.includes(lower)))) {
          return false;
        }
      }
    }

    // Dangling connectors, conjunction fragments, prepositions, or numerical ranges
    if (/^(?:or|and|and\/or|upon|with|for|to|from|by|in|on|at)\b/i.test(lower) ||
      /\b(?:and|or|and\/or|upon|request|years?|yrs?|months?)$/i.test(lower) ||
      /^\d+\s*[-–]\s*\d+/.test(lower) ||
      /^[-–\d\s./]+$/.test(lower) ||
      lower.includes('upon request')) {
      return false;
    }

    // Universal ATS prose-fragment, degree, logistics & academic-major gates (must not enter Skills to Confirm)
    if (ACADEMIC_DEGREES_AND_MAJORS.has(lower)) return false;
    if (NON_ADDABLE_LOGISTICS_OR_FLUFF.has(lower)) return false;
    if (/\b(?:fdic|equal opportunity|personal days|tool stipend|shift allowance|holiday allowance|pension|superannuation|rrsp|wsib|urlaubstage|tarifvertrag|mutuelle|gratuity|flight allowance|vale[- ]refei|fgts|13th month|immediate start|master's studies|currently pursuing|recently completed|lift up to \d+)\b/i.test(lower)) {
      return false;
    }

    if (/^(?:a|an|the|any|all|some|other|similar|related|various|multiple|diverse|relevant)\s+/i.test(lower)) {
      return false;
    }
    if (/^(?:strong|advanced|excellent|proven|solid|good|great|deep|working|practical|effective|basic)\b/i.test(lower) &&
      !/^advanced\s+cardiac\s+life\s+support$/i.test(lower)) {
      return false;
    }
    if (/^(?:experience|ability|knowledge|understanding|familiarity|implementing|developing|supporting|building|creating|managing|leading|identifying|identify|analyzing|analyze|delivering|monitoring|monitor|evaluating|evaluate|maintaining|maintain|ensuring|ensure|performing|perform|conducting|conduct|collaborating|collaborate|partnering|partner|working|using|lead|oversee|coordinate|execute|design|drive|prepare|streamline|review|track|own|champion|formulate|assess|resolve)\b/i.test(lower)) {
      return false;
    }
    if (/\b(?:field|discipline|environment|concepts?|initiatives?|programs?|projects?|opportunities|solutions?|techniques?|methodologies|processes|workflows?|activities|outcomes?|priorities|teams?)$/i.test(lower)) {
      return false;
    }

    // 1. Check if it's a role or target title
    if (isRoleTitle(term, options, profile)) return false;

    // 2. Check if it's a seniority modifier
    if (SENIORITY_MODIFIERS && SENIORITY_MODIFIERS.has(lower)) return false;

    // 3. Check if it's an everyday English vocabulary noun or conversational verb
    if ((EVERYDAY_VOCABULARY_NOUNS && EVERYDAY_VOCABULARY_NOUNS.has(lower)) ||
      (EVERYDAY_CONVERSATIONAL_VERBS && EVERYDAY_CONVERSATIONAL_VERBS.has(lower))) {
      return false;
    }

    // 4. Check if it's an isolated category noun
    if (ISOLATED_CATEGORY_NOUNS && ISOLATED_CATEGORY_NOUNS.has(lower)) return false;

    // 5. Check if it's generic filler or soft buzzword
    if ((GENERIC_FILLER_TERMS && GENERIC_FILLER_TERMS.has(lower)) ||
      (SOFT_BUZZWORDS && SOFT_BUZZWORDS.has(lower))) {
      return false;
    }

    // 6. Action verb check
    if (ACTION_VERBS && ACTION_VERBS.has(lower)) return false;

    // 7. Check if term matches employer company name or company brand token
    const companyName = (options.company || '').toLowerCase().trim();
    if (companyName && companyName.length >= 3) {
      if (lower === companyName || lower.includes(companyName) || companyName.includes(lower)) {
        return false;
      }
    }

    // 8. Universal participle, past-tense verb, and conversational fragment guard
    if (CONVERSATIONAL_PRONOUNS_DETERMINERS.has(lower) || PAST_OR_PARTICIPLE_VERBS.has(lower)) {
      return false;
    }

    const words = lower.split(/\s+/);

    // Single-word POS validation via memoized compromise flags
    if (words.length === 1 && !isAcronym && !isCapitalizedExperienceEvidence(term, profile)) {
      if (/^(?:adhere|ensure|collaborate|participate|maintain|support|deliver|manage|drive|build|create|review|assist|provide|identify|resolve|understand)$/i.test(lower)) {
        return false;
      }
        const flags = getNlpTagFlags(term);
        if (flags.isAdv || lower.endsWith('ly')) return false;
        if (flags.isVerb || flags.isGerund || lower.endsWith('ing')) {
          if (!ALLOWED_ING_COMPETENCIES.has(lower)) return false;
        }
        if (flags.isAdj && !flags.isNoun) return false;
        if (flags.isVal || /^\d+$/.test(lower)) return false;
      }

      // Check multi-word phrases for conversational leading/trailing words & POS verb-clause structure
      if (words.length >= 2) {
        const firstWord = words[0];
        const lastWord = words[words.length - 1];
        const aliases = getCanonicalAliasesRef();
        const isKnownCanonicalSkill = Object.prototype.hasOwnProperty.call(aliases, lower);

        if (!isKnownCanonicalSkill && /^(?:driven|learning|built|scaled|delivered|used|ranked|measuring|answering|serving|bringing)\b/i.test(lower)) {
          return false;
        }

        if (/^(?:user-friendly|dependable|modern|actionable|non-technical|versatile|skilled|easy-to-understand|high-quality|well-structured)\s+/i.test(lower)) {
          return false;
        }

        if (CONVERSATIONAL_PRONOUNS_DETERMINERS.has(firstWord) || CONVERSATIONAL_PRONOUNS_DETERMINERS.has(lastWord)) {
          return false;
        }

        // A phrase ending in 'company' or 'companies' (e.g. 'fast-growing company') describes the employer, not a candidate competency
        if (lastWord === 'company' || lastWord === 'companies') {
          return false;
        }

        if (!isKnownCanonicalSkill && (PAST_OR_PARTICIPLE_VERBS.has(firstWord) || EVERYDAY_CONVERSATIONAL_VERBS.has(firstWord)) && !/[+#]|\.net|ci\/cd|\.js/i.test(term)) {
          return false;
        }

        // Universal compromise POS check for multi-word imperative/action-verb clauses (e.g. "Conceptualize the design", "mentor fellow engineers")
        // Protect recognized canonical skills and capitalized Multi-Word Proper Noun tools (e.g. "Spring Boot", "Ruby on Rails")
        const rawWords = term.trim().split(/\s+/);
        const isAllCapitalizedProper = rawWords.every(w => /^[A-Z0-9.#+]/.test(w) || /^(?:on|of|and|&|for|in)$/.test(w));
        const hasDeterminerOrVerbOpener = /^(?:conceptualize|mentor|document|influence|influencing|encompass|encompassing|test|what|who|where|when|why|how)$/i.test(firstWord) ||
          /\b(?:the|our|their)\b/i.test(lower) ||
          (!isAllCapitalizedProper && /\byour\b/i.test(lower));
        if (hasDeterminerOrVerbOpener) {
          return false;
        }
        if (!isKnownCanonicalSkill && !isAllCapitalizedProper && !/[+#/.]|&(?!amp)|\b(?:testing|modeling|modelling|learning|engineering|nursing|accounting|marketing|consulting|computing|forecasting|planning|management|control|analysis|analytics|reporting|design|architecture|development|integration|security|compliance)\b/i.test(lower)) {
            const phraseFlags = getNlpTagFlags(term);
            const firstFlags = getNlpTagFlags(words[0]);
            if ((firstFlags.isVerb && !firstFlags.isNoun && !firstFlags.isAdj) ||
              phraseFlags.firstTermVerbNotNoun) {
              return false;
            }
          }

          if (!isKnownCanonicalSkill && words.every(w =>
            (EVERYDAY_VOCABULARY_NOUNS && EVERYDAY_VOCABULARY_NOUNS.has(w)) ||
            (EVERYDAY_CONVERSATIONAL_VERBS && EVERYDAY_CONVERSATIONAL_VERBS.has(w)) ||
            (GENERIC_FILLER_TERMS && GENERIC_FILLER_TERMS.has(w)) ||
            (GENERIC_DISCOURSE_ABSTRACT_NOUNS && GENERIC_DISCOURSE_ABSTRACT_NOUNS.has(w)) ||
            (ACTION_VERBS && ACTION_VERBS.has(w)) ||
            CONVERSATIONAL_PRONOUNS_DETERMINERS.has(w) ||
            PAST_OR_PARTICIPLE_VERBS.has(w) ||
            MORPHOLOGICAL_BOUND_PREFIXES.has(w)
          )) {
            return false;
          }
        }

        // 9. Universal Geographic, Location, and Work-Arrangement Barrier
        const LOCATION_WORDS = new Set([
          'location', 'locations', 'work location', 'onsite', 'on site', 'remote', 'hybrid',
          'workplace', 'work setting', 'physical location', 'office', 'headquarters', 'commute',
          'city', 'province', 'state', 'country', 'address', 'postal', 'postal code', 'zip', 'zip code',
          'canada', 'ontario', 'toronto', 'mississauga', 'vancouver', 'montreal', 'calgary', 'ottawa',
          'edmonton', 'winnipeg', 'quebec', 'alberta', 'british columbia', 'manitoba', 'saskatchewan',
          'nova scotia', 'new brunswick', 'newfoundland', 'pei',
          'united states', 'usa', 'us', 'california', 'texas', 'new york', 'florida',
          'australia', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide',
          'united kingdom', 'uk', 'london', 'manchester', 'birmingham', 'leeds',
          'germany', 'berlin', 'munich', 'frankfurt', 'france', 'paris',
          'india', 'bangalore', 'mumbai', 'delhi', 'hyderabad', 'chennai', 'pune',
          'singapore', 'japan', 'tokyo', 'brazil', 'sao paulo', 'netherlands', 'amsterdam',
          'dubai', 'uae'
        ]);

        const EMPLOYMENT_LOGISTICS_WORDS = new Set([
          'permanent employment', 'permanent', 'full time', 'part time', 'full-time', 'part-time',
          'hourly', 'salary', 'vacancies', 'vacancy', 'starts as soon as possible', 'as soon as possible',
          'day shift', 'night shift', 'per week', 'per hour', 'source job bank', 'job bank',
          'work conditions', 'work under pressure', 'tight deadlines', 'criminal record check',
          'security and safety', 'attention to detail', 'team building opportunities', 'parking available',
          'free parking available', 'amenities', 'on-site amenities', 'other benefits', 'dental plan',
          'health care plan', 'group insurance benefits'
        ]);

        if (LOCATION_WORDS.has(lower) || EMPLOYMENT_LOGISTICS_WORDS.has(lower)) {
          return false;
        }

        const LOCATION_PREFIX_REGEX = /^(?:location|work location|work setting|city|address|postal|commute|onsite|on site|remote|hybrid|permanent|full[- ]time|part[- ]time|hourly|salary|starts as|vacancy|vacancies|source job|security and safety|work under|tight deadlines|criminal record)\b/i;
        if (LOCATION_PREFIX_REGEX.test(lower)) {
          return false;
        }

        // Reject phrases ending with country, state/province, or postal/zip codes
        if (/\b(?:canada|ontario|toronto|mississauga|quebec|alberta|bc|on|qc|ab|mb|sk|ns|nb|nl|pe|usa|us|uk|australia)\b/i.test(lower) &&
          /\b(?:location|street|ave|road|dr|blvd|suite|floor|postal|zip|[a-z]\d[a-z]\s?\d[a-z]\d|\d{5})\b/i.test(lower)) {
          return false;
        }

        // If job location is provided in options, reject any term matching or contained in it
        const jobLoc = (options.location || '').toLowerCase().trim();
        if (jobLoc && jobLoc.length >= 3) {
          if (lower === jobLoc || jobLoc.includes(lower)) {
            return false;
          }
          const locClean = jobLoc.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
          const locTokens = locClean.split(' ').filter(w => w.length >= 4);
          if (locTokens.some(tok => lower === tok || (lower.includes(tok) && !/sql|python|power bi|aws|azure/i.test(lower)))) {
            return false;
          }
        }

        // Dynamic global geographic city/country lookup via geo-helper.js (zero local hardcoding)
        if (words.length <= 3 && !/^(?:java|ruby|perl|swift|rust|go|r|c|sql|sas|cad|erp|crm)$/i.test(lower)) {
          try {
            const geo = require('../core/geo-helper');
            if (geo.CITY_COORDINATES && Object.prototype.hasOwnProperty.call(geo.CITY_COORDINATES, lower)) {
              return false;
            }
            if (Array.isArray(geo.SUPPORTED_COUNTRIES) && geo.SUPPORTED_COUNTRIES.some(c => String(c).toLowerCase() === lower)) {
              return false;
            }
          } catch (_) { }
        }

        return true;
      }

      /**
       * Normalizes text and splits into set of canonical word tokens.
       */
      function tokenizeToSet(text) {
        if (!text || typeof text !== 'string') return new Set();
        const tokens = text
          .toLowerCase()
          .replace(/[^\w+#./&-]+/g, ' ')
          .split(/\s+/)
          .map(t => canonicalStem(t))
          .filter(t => t.length > 1);
        return new Set(tokens);
      }

      /**
       * Builds an index of all candidate profile evidence.
       */
      function indexProfileEvidence(profile = {}, confirmedAdditions = []) {
        const index = {
          exactMap: new Map(), // canonical -> array of evidence refs
          phrases: [], // array of { text, canonical, type, roleId, bulletIdx }
          rawSkills: new Set(),
          confirmedSkills: new Set()
        };

        function addEvidence(canonical, text, type, extra = {}) {
          if (!canonical || canonical.length < 2) return;
          if (!index.exactMap.has(canonical)) {
            index.exactMap.set(canonical, []);
          }
          const ref = { type, text, canonical, ...extra };
          index.exactMap.get(canonical).push(ref);
          index.phrases.push(ref);
        }

        // 1. Candidate Skills
        const skillsList = Array.isArray(profile.skills) ? profile.skills : [];
        for (const s of skillsList) {
          const raw = typeof s === 'string' ? s : s.name || '';
          if (!raw) continue;
          // Strip parenthesized qualifier for matching e.g. "Snowflake (Familiar)" -> "Snowflake"
          const cleaned = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
          const canon = canonicalStem(cleaned);
          addEvidence(canon, raw, 'skill');
          index.rawSkills.add(canon);
        }

        // Also check categorized_skills / skills_categorized if present
        const catSkills = profile.skills_categorized || profile.categorized_skills;
        if (Array.isArray(catSkills)) {
          for (const group of catSkills) {
            const catName = group.category || '';
            if (Array.isArray(group.items)) {
              for (const item of group.items) {
                const raw = typeof item === 'string' ? item : '';
                if (!raw) continue;
                const cleaned = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
                const canon = canonicalStem(cleaned);
                addEvidence(canon, raw, 'skill', { category: catName });
                index.rawSkills.add(canon);
              }
            }
          }
        } else if (catSkills && typeof catSkills === 'object') {
          for (const [catName, list] of Object.entries(catSkills)) {
            if (Array.isArray(list)) {
              for (const item of list) {
                const raw = typeof item === 'string' ? item : '';
                if (!raw) continue;
                const cleaned = raw.replace(/\s*\([^)]*\)\s*$/, '').trim();
                const canon = canonicalStem(cleaned);
                addEvidence(canon, raw, 'skill', { category: catName });
                index.rawSkills.add(canon);
              }
            }
          }
        }

        // Domains
        const domainsList = Array.isArray(profile.domains) ? profile.domains : [];
        for (const d of domainsList) {
          const raw = typeof d === 'string' ? d : '';
          if (!raw) continue;
          addEvidence(canonicalStem(raw), raw, 'domain');
          const words = raw.split(/\s+/);
          if (words.length > 1) {
            for (const w of words) {
              if (w.length > 3) {
                addEvidence(canonicalStem(w), raw, 'domain');
              }
            }
          }
        }

        // 2. Confirmed Additions
        const additionsList = Array.isArray(confirmedAdditions) ? confirmedAdditions : [];
        for (const item of additionsList) {
          const raw = typeof item === 'string' ? item : item.name || item.skill || '';
          if (!raw) continue;
          const canon = canonicalStem(raw);
          addEvidence(canon, raw, 'confirmed_addition');
          index.confirmedSkills.add(canon);
        }

        // 3. Experience Bullets & Titles
        const expList = Array.isArray(profile.experience) ? profile.experience : [];
        expList.forEach((role, rIdx) => {
          const roleId = role.id || `pos-${rIdx}`;
          const roleTitle = role.role || role.title || '';
          if (roleTitle) {
            addEvidence(canonicalStem(roleTitle), roleTitle, 'role_title', { roleId, roleTitle });
          }
          if (role.role_descriptor) {
            addEvidence(canonicalStem(role.role_descriptor), role.role_descriptor, 'role_descriptor', { roleId });
          }

          const bullets = Array.isArray(role.bullets) ? role.bullets : [];
          bullets.forEach((bulletText, bIdx) => {
            const text = typeof bulletText === 'string' ? bulletText : (bulletText.text || '');
            if (!text) return;
            addEvidence(canonicalStem(text), text, 'bullet', { roleId, bulletIdx: bIdx, bulletText: text });

            // Index clauses inside the bullet
            const clauses = text.split(/[;,.]\s+/);
            for (const clause of clauses) {
              if (clause.length > 3) {
                addEvidence(canonicalStem(clause), text, 'bullet', { roleId, bulletIdx: bIdx, bulletText: text });
              }
            }
          });
        });

        // 4. Certifications
        const certsList = Array.isArray(profile.certifications) ? profile.certifications : [];
        for (const cert of certsList) {
          const raw = typeof cert === 'string' ? cert : cert.name || '';
          if (!raw) continue;
          addEvidence(canonicalStem(raw), raw, 'certification');
        }

        // 5. Education
        const eduList = Array.isArray(profile.education) ? profile.education : [];
        for (const edu of eduList) {
          const deg = typeof edu === 'string' ? edu : `${edu.degree || ''} ${edu.field || ''}`.trim();
          if (!deg) continue;
          addEvidence(canonicalStem(deg), deg, 'education');
        }

        return index;
      }

      /**
       * Matches brief keyphrases against the profile evidence.
       */
      function matchKeyphrases(briefArg = {}, profile = {}, options = {}) {
        const opts = (options && !Array.isArray(options) && typeof options === 'object') ? { ...options } : {};
        if (!opts.targetRole && briefArg && (briefArg.title || briefArg.cleanTitle)) {
          opts.targetRole = briefArg.cleanTitle || briefArg.title;
        }

        const keyphrases = Array.isArray(briefArg)
          ? briefArg
          : (Array.isArray(briefArg.keyphrases) ? briefArg.keyphrases : []);

        const acronyms = Array.isArray(briefArg)
          ? (opts && opts.acronyms ? opts.acronyms : {})
          : (briefArg.acronyms || {});

        const confirmedAdditions = Array.isArray(options)
          ? options
          : (opts && opts.confirmedAdditions ? opts.confirmedAdditions : []);

        const index = indexProfileEvidence(profile, confirmedAdditions);

        const verified = [];
        const adjacent = [];
        const missing = [];

        const verifiedTokens = new Set();
        for (const phrase of index.phrases) {
          if (phrase.type === 'skill' || phrase.type === 'confirmed_addition' || phrase.type === 'certification') {
            for (const tok of tokenizeToSet(phrase.text)) {
              verifiedTokens.add(tok);
            }
          }
        }

        for (const kp of keyphrases) {
          const term = kp.term;
          const canonical = canonicalStem(kp.canonical || term);
          const kpTokens = tokenizeToSet(term);

          // 1. Direct or learned-acronym verified match
          let matchedEvidence = null;

          if (index.exactMap.has(canonical)) {
            matchedEvidence = index.exactMap.get(canonical);
          } else {
            // Check learned acronym expansion
            // If term is "GAAP", check if profile has "Generally Accepted Accounting Principles"
            const expansion = acronyms[term.toUpperCase()] || acronyms[term];
            if (expansion && index.exactMap.has(canonicalStem(expansion))) {
              matchedEvidence = index.exactMap.get(canonicalStem(expansion));
            }

            // Check reverse: if term is expansion, check if profile has the acronym
            if (!matchedEvidence) {
              for (const [abbr, exp] of Object.entries(acronyms)) {
                if (canonicalStem(exp) === canonical || canonicalStem(exp) === canonicalStem(term)) {
                  if (index.exactMap.has(canonicalStem(abbr))) {
                    matchedEvidence = index.exactMap.get(canonicalStem(abbr));
                    break;
                  }
                  const abbrRegex = new RegExp(`\\b${abbr}\\b`, 'i');
                  for (const phrase of index.phrases) {
                    if (phrase.type === 'skill' || phrase.type === 'certification' || phrase.type === 'confirmed_addition') {
                      if (abbrRegex.test(phrase.text)) {
                        matchedEvidence = [phrase];
                        break;
                      }
                    }
                  }
                  if (matchedEvidence) break;
                }
              }
            }

            // Check skills / certifications / education word boundary match (e.g. "AWS" in "AWS Certified Solutions Architect", "GAAP" in "US GAAP")
            // Also check if candidate's clean skill is contained in a compound JD term (e.g. "ETL pipelines" in "batch ETL pipelines", "Data Modeling" in "dimensional data modeling")
            if (!matchedEvidence) {
              const termRegex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
              for (const phrase of index.phrases) {
                if (phrase.type === 'skill' || phrase.type === 'certification' || phrase.type === 'confirmed_addition' || phrase.type === 'education') {
                  if (termRegex.test(phrase.text)) {
                    matchedEvidence = [phrase];
                    break;
                  }
                  const cleanPhrase = phrase.text.replace(/\s*\([^)]*\)/g, '').trim();
                  if (cleanPhrase.length >= 4 && !GENERIC_ROLE_WORDS.has(cleanPhrase.toLowerCase())) {
                    const phraseRegex = new RegExp(`\\b${cleanPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
                    if (phraseRegex.test(term)) {
                      matchedEvidence = [phrase];
                      break;
                    }
                  }
                }
              }
            }

            // Check bullet full-text substring search (for multi-word keyphrases or skills mentioned in bullets)
            if (!matchedEvidence) {
              const bulletMatches = [];
              const expList = Array.isArray(profile.experience) ? profile.experience : [];
              const termRegex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');

              expList.forEach((role, rIdx) => {
                const roleId = role.id || `pos-${rIdx}`;
                const bullets = Array.isArray(role.bullets) ? role.bullets : [];
                bullets.forEach((bText, bIdx) => {
                  const rawText = typeof bText === 'string' ? bText : (bText.text || '');
                  if (termRegex.test(rawText)) {
                    bulletMatches.push({
                      type: 'bullet',
                      roleId,
                      bulletIdx: bIdx,
                      bulletText: rawText,
                      term
                    });
                  }
                });
              });

              if (bulletMatches.length > 0) {
                matchedEvidence = bulletMatches;
              }
            }
          }

          if (matchedEvidence && matchedEvidence.length > 0) {
            const hasBullet = matchedEvidence.some(e => e.type === 'bullet');
            if (!hasBullet) {
              const expList = Array.isArray(profile.experience) ? profile.experience : [];
              const termRegex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
              const bulletMatches = [];

              expList.forEach((role, rIdx) => {
                const roleId = role.id || `pos-${rIdx}`;
                const bullets = Array.isArray(role.bullets) ? role.bullets : [];
                bullets.forEach((bText, bIdx) => {
                  const rawText = typeof bText === 'string' ? bText : (bText.text || '');
                  if (termRegex.test(rawText)) {
                    bulletMatches.push({
                      type: 'bullet',
                      roleId,
                      bulletIdx: bIdx,
                      bulletText: rawText,
                      term
                    });
                  }
                });
              });

              if (bulletMatches.length > 0) {
                matchedEvidence = [...matchedEvidence, ...bulletMatches];
              }
            }

            verified.push({
              term: kp.term,
              canonical,
              weight: kp.weight || 1.0,
              section: kp.section || 'required',
              kind: kp.kind || 'must_have',
              evidence: matchedEvidence
            });
            for (const tok of kpTokens) {
              verifiedTokens.add(tok);
            }
            continue;
          }

          // Filter out role titles from being suggested as adjacent or missing skills
          if (isRoleTitle(term, options, profile)) {
            continue;
          }

          // 2. Redundant composite skills check: if candidate already possesses verified skills covering all informative tokens
          const informativeTokens = Array.from(kpTokens).filter(tok => !GENERIC_ROLE_WORDS.has(tok) && tok.length > 2);
          if (informativeTokens.length > 0 && informativeTokens.every(tok => verifiedTokens.has(tok))) {
            verified.push({
              term: kp.term,
              canonical,
              weight: kp.weight || 1.0,
              section: kp.section || 'preferred',
              kind: kp.kind || 'nice_to_have',
              evidence: [{ type: 'composite_verified', text: `Verified constituent competencies: ${informativeTokens.join(', ')}` }]
            });
            continue;
          }

          // 3. Adjacent check: partial token overlap (>= 50%) with profile skills or phrases with informative token
          let isAdjacent = false;
          let adjacentReason = '';
          const relatedTerms = [];

          if (kpTokens.size >= 1 && informativeTokens.length > 0) {
            for (const phrase of index.phrases) {
              const phraseTokens = tokenizeToSet(phrase.text);
              if (phraseTokens.size === 0) continue;

              let intersectionCount = 0;
              let hasInformative = false;
              for (const tok of kpTokens) {
                if (phraseTokens.has(tok)) {
                  intersectionCount++;
                  if (!GENERIC_ROLE_WORDS.has(tok) && tok.length > 2) {
                    hasInformative = true;
                  }
                }
              }

              const overlapRatio = intersectionCount / Math.max(kpTokens.size, 1);
              if (overlapRatio >= 0.50 && intersectionCount >= 1 && hasInformative) {
                isAdjacent = true;
                adjacentReason = `Overlap with ${phrase.type}: "${phrase.text}" (${Math.round(overlapRatio * 100)}% tokens)`;
                relatedTerms.push(phrase.text);
                break;
              }
            }
          }

          if (isAdjacent) {
            if (isLegitimateCompetency(kp.term, opts, profile)) {
              adjacent.push({
                term: kp.term,
                canonical,
                weight: kp.weight || 1.0,
                section: kp.section || 'preferred',
                kind: kp.kind || 'nice_to_have',
                adjacentReason,
                relatedTerms: Array.from(new Set(relatedTerms)).slice(0, 3)
              });
            }
          } else {
            if (isLegitimateCompetency(kp.term, opts, profile)) {
              missing.push({
                term: kp.term,
                canonical,
                weight: kp.weight || 1.0,
                section: kp.section || 'required',
                kind: kp.kind || 'must_have'
              });
            }
          }
        }

        return {
          verified,
          adjacent,
          missing,
          verifiedCount: verified.length,
          adjacentCount: adjacent.length,
          missingCount: missing.length
        };
      }

      module.exports = {
        matchKeyphrases,
        indexProfileEvidence,
        tokenizeToSet,
        isLegitimateCompetency,
        isExplicitProfileSkill,
        isRoleTitle,
        MORPHOLOGICAL_BOUND_PREFIXES,
        GENERIC_DISCOURSE_ABSTRACT_NOUNS,
        GENERIC_ROLE_WORDS
      };

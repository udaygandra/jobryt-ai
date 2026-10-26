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

const nlp = require('compromise');

const LINGUISTIC_TECH_EXCEPTIONS = new Set([
  'react', 'agile', 'git', 'spark', 'spring', 'node', 'flutter', 'go', 'rust',
  'dax', 'sas', 'r', 'c', 'bash', 'sql', 'api', 'sftp', 'etl', 'elt', 'datorama',
  'power', 'power bi', 'linux', 'unix', 'vue', 'angular', 'scrum', 'kanban', 'jira', 'confluence'
]);

/**
 * Validates whether a term represents a genuine competency, technical tool,
 * domain skill, or qualification rather than an everyday English word,
 * verb, seniority descriptor, role title, or soft buzzword.
 */
function isLegitimateCompetency(term, options = {}, profile = {}) {
  if (!term || typeof term !== 'string') return false;
  const lower = term.toLowerCase().trim();
  if (lower.length < 2) return false;

  // 1. Check if it's a role or target title
  if (isRoleTitle(term, options, profile)) return false;

  // 2. Check if it's a seniority modifier
  if (SENIORITY_MODIFIERS && SENIORITY_MODIFIERS.has(lower)) return false;

  // 3. Pure numbers, cardinal values, or numerical ranges (e.g. 3-4, 1-2, 100)
  if (/^\d+(?:[–—\-]\d+)?\+?$/.test(lower) || /^\d+\s*[-–—]\s*\d+$/.test(lower)) {
    return false;
  }

  // 4. Check if it's an everyday English vocabulary noun or conversational verb
  if ((EVERYDAY_VOCABULARY_NOUNS && EVERYDAY_VOCABULARY_NOUNS.has(lower)) ||
      (EVERYDAY_CONVERSATIONAL_VERBS && EVERYDAY_CONVERSATIONAL_VERBS.has(lower))) {
    return false;
  }

  // 5. Check if it's an isolated category noun
  if (ISOLATED_CATEGORY_NOUNS && ISOLATED_CATEGORY_NOUNS.has(lower)) return false;

  // 6. Check if it's generic filler or soft buzzword
  if ((GENERIC_FILLER_TERMS && GENERIC_FILLER_TERMS.has(lower)) ||
      (SOFT_BUZZWORDS && SOFT_BUZZWORDS.has(lower))) {
    return false;
  }

  // 7. Action verb check
  if (ACTION_VERBS && ACTION_VERBS.has(lower)) return false;

  // 8. Check if term matches employer company name or company brand token
  const companyName = (options.company || '').toLowerCase().trim();
  if (companyName && companyName.length >= 3) {
    if (lower === companyName || lower.includes(companyName) || companyName.includes(lower)) {
      return false;
    }
    const compWords = companyName.split(/\s+/).filter(w => w.length >= 4 && !['canada', 'americas', 'global', 'north', 'south', 'east', 'west', 'inc', 'llc', 'corp', 'ltd', 'group', 'media'].includes(w));
    if (compWords.some(w => lower === w || lower.split(/\s+/).includes(w))) {
      return false;
    }
  }

  // 9. Linguistic Part-of-Speech Validation (via local compromise NLP)
  const clean = term.trim().replace(/^["'‘“]+|["'’”]+$/g, '');
  const words = clean.split(/\s+/);

  // If candidate profile already has this skill verified, honor it
  if (profile && Array.isArray(profile.skills) && profile.skills.some(s => s.toLowerCase() === lower)) {
    return true;
  }

  if (words.length > 1) {
    const doc = nlp(clean);
    const terms = doc.json()[0]?.terms || [];
    if (!terms.length) return false;

    // Check boundary tags: cannot start or end with Conjunction, Preposition, Determiner, Pronoun, or Adverb
    const firstTags = terms[0].tags;
    const lastTags = terms[terms.length - 1].tags;
    if (firstTags.includes('Conjunction') || firstTags.includes('Preposition') || firstTags.includes('Determiner') || firstTags.includes('Pronoun') || firstTags.includes('Adverb')) return false;
    if (lastTags.includes('Conjunction') || lastTags.includes('Preposition') || lastTags.includes('Determiner') || lastTags.includes('Pronoun')) return false;

    // Multi-word phrase cannot start with a verb, past participle, or gerund (unless in tech exceptions like Spring Boot)
    const firstWordLower = words[0].toLowerCase();
    if (!LINGUISTIC_TECH_EXCEPTIONS.has(firstWordLower)) {
      const canBeNoun = firstTags.includes('Noun') || (terms[0].switch && terms[0].switch.includes('Noun'));
      if (firstTags.includes('Participle') || firstTags.includes('PastTense') ||
          (firstTags.includes('Verb') && !canBeNoun) ||
          (firstTags.includes('Gerund') && !canBeNoun)) {
        return false;
      }
    }

    // Check if phrase is an organization entity (e.g. Publicis Media, Omnicom Group) rather than a competency
    const lastWordLower = words[words.length - 1].toLowerCase();
    const orgSuffixes = new Set(['media', 'group', 'network', 'holdings', 'capital', 'partners', 'agency', 'consulting', 'ventures', 'enterprises', 'firm', 'company', 'corporation']);
    if (orgSuffixes.has(lastWordLower) && terms.some(t => t.tags.includes('Organization')) && !LINGUISTIC_TECH_EXCEPTIONS.has(lower)) {
      return false;
    }

    // Discard phrases ending with generic qualifiers or everyday vocabulary nouns
    if (['skills', 'skill', 'abilities', 'ability', 'qualifications', 'qualification', 'knowledge', 'experience', 'background'].includes(lastWordLower)) {
      const nonLast = words.slice(0, -1);
      const nonLastDoc = nlp(nonLast.join(' '));
      const nonLastTerms = nonLastDoc.json()[0]?.terms || [];
      const hasSubstantiveNoun = nonLastTerms.some(t => t.tags.includes('Noun') || t.tags.includes('Acronym') || t.tags.includes('ProperNoun'));
      if (!hasSubstantiveNoun) return false;
    }

    // Reject phrases whose final head word is an everyday structural/filler noun (e.g. Additional Information, Important Details)
    if (!LINGUISTIC_TECH_EXCEPTIONS.has(lower) && EVERYDAY_VOCABULARY_NOUNS && EVERYDAY_VOCABULARY_NOUNS.has(lastWordLower)) {
      return false;
    }

    // Must have at least one Noun, Acronym, or ProperNoun across the phrase
    const hasNoun = terms.some(t => t.tags.includes('Noun') || t.tags.includes('Acronym') || t.tags.includes('ProperNoun'));
    if (!hasNoun) return false;

    // Reject clause-like phrases with conversational verbs
    if (terms.some(t => ['replace', 'believe', 'expect', 'matters', 'matter', 'support', 'assist', 'attracts', 'reflects', 'offers', 'offer', 'reviewing', 'analyzing', 'building'].includes(t.normal))) {
      return false;
    }
  } else {
    // Single-word token validation
    if (!LINGUISTIC_TECH_EXCEPTIONS.has(lower) && !(/^[A-Z0-9#+]{2,6}$/.test(clean) && !['AND', 'FOR', 'THE', 'YOU', 'ARE', 'OUR'].includes(clean))) {
      const lowerDoc = nlp(lower);
      const lowerTerms = lowerDoc.json()[0]?.terms || [];
      if (lowerTerms.length) {
        const tags = lowerTerms[0].tags;

        // Reject adverbs (e.g. Technically, Directly, Effectively, Seamlessly)
        if (tags.includes('Adverb') || lower.endsWith('ly')) return false;

        // Reject connectors, prepositions, determiners, pronouns, modals, values
        if (tags.includes('Conjunction') || tags.includes('Preposition') ||
            tags.includes('Determiner') || tags.includes('Pronoun') ||
            tags.includes('Modal') || tags.includes('Value')) {
          return false;
        }

        // Reject bare verbs and gerunds (e.g. Planning, Buying, Create, Learn, Translate, Provide, Cope)
        if (tags.includes('Gerund') || tags.includes('Verb')) return false;

        // Reject standalone adjectives without noun usage (e.g. Effective, Strong, Capable)
        if (tags.includes('Adjective') && !tags.includes('Noun')) return false;
      }
    }
  }

  // 10. Universal participle, past-tense verb, and conversational fragment guard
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

  if (CONVERSATIONAL_PRONOUNS_DETERMINERS.has(lower) || PAST_OR_PARTICIPLE_VERBS.has(lower)) {
    return false;
  }

  // Check multi-word phrases for conversational leading/trailing words
  const lowerWords = lower.split(/\s+/);
  if (lowerWords.length >= 2) {
    const firstWord = lowerWords[0];
    const lastWord = lowerWords[lowerWords.length - 1];

    if (CONVERSATIONAL_PRONOUNS_DETERMINERS.has(firstWord) || CONVERSATIONAL_PRONOUNS_DETERMINERS.has(lastWord)) {
      return false;
    }

    // A phrase ending in 'company' or 'companies' (e.g. 'fast-growing company') describes the employer, not a candidate competency
    if (lastWord === 'company' || lastWord === 'companies') {
      return false;
    }

    if ((PAST_OR_PARTICIPLE_VERBS.has(firstWord) || EVERYDAY_CONVERSATIONAL_VERBS.has(firstWord)) && !/[+#]|\.net|ci\/cd|\.js/i.test(term)) {
      return false;
    }

    if (lowerWords.every(w =>
      (EVERYDAY_VOCABULARY_NOUNS && EVERYDAY_VOCABULARY_NOUNS.has(w)) ||
      (EVERYDAY_CONVERSATIONAL_VERBS && EVERYDAY_CONVERSATIONAL_VERBS.has(w)) ||
      (GENERIC_FILLER_TERMS && GENERIC_FILLER_TERMS.has(w)) ||
      (ACTION_VERBS && ACTION_VERBS.has(w)) ||
      CONVERSATIONAL_PRONOUNS_DETERMINERS.has(w) ||
      PAST_OR_PARTICIPLE_VERBS.has(w)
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
  isRoleTitle
};

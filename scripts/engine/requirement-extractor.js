'use strict';

/**
 * requirement-extractor.js
 * Target-Role-Aligned Requirement Extractor & 3-Bucket Competency Classifier.
 *
 * Implements CareerOps-grade requirement section isolation:
 * - Scans exclusively within authentic requirement blocks (Qualifications, Requirements, Must-Have, Who You Are).
 * - Closes blocks when non-requirement sections begin (Benefits, Perks, About Us, How to Apply, Culture).
 * - Extracts bullet-level items and structured technical tokens instead of sliding n-grams across company marketing prose.
 * - Categorizes requirements into 3 unambiguous buckets:
 *     1. existing: Already declared in candidate skills list.
 *     2. supportedByResume: Evidenced in work experience prose or project bullets (safe for 1-click promotion).
 *     3. hardGap: Genuine technical tool or domain qualification not evidenced in candidate background.
 * - Filters out role titles, seniorities, and conversational fillers (e.g. 'provide advice', 'assist users').
 */

const {
  isLegitimateCompetency,
  isRoleTitle,
  tokenizeToSet,
  MORPHOLOGICAL_BOUND_PREFIXES
} = require('./term-matcher');

const {
  canonicalStem,
  normalizeTerm,
  ACTION_VERBS,
  EVERYDAY_VOCABULARY_NOUNS,
  SENIORITY_MODIFIERS,
  GENERIC_FILLER_TERMS
} = require('./jd-analyzer');

// Header regex matching start of qualifications/requirements sections
const REQUIREMENT_HEADER_RE = new RegExp(
  '^#{0,6}\\s*\\u3010?\\s*(?:(?:' + [
    'required', 'requirements', 'qualifications', 'must[- ]have', 'preferred', 'nice[- ]to[- ]have',
    "what\\s+we(?:(?:'|’)?\\s*re|\\s+are)\\s+looking\\s+for",
    "what\\s+you(?:(?:'|’)ll|\\s+will)?\\s+bring(?:\\s+to\\s+succeed)?",
    "what\\s+you(?:(?:'|’)ll|\\s+will)?\\s+need",
    'preferred\\s+(?:and|&)\\s+good\\s+to\\s+have',
    'good\\s+to\\s+have',
    'who\\s+you\\s+are',
    'about\\s+you',
    'your\\s+(?:background|experience|profile|qualifications)',
    'you\\s+(?:may|might|could)\\s+be\\s+a\\s+good\\s+fit',
    "you(?:(?:'|’)ll|\\s+will)?\\s+have",
    "it(?:'|’)?s\\s+important\\s+to\\s+us\\s+that\\s+you\\s+have",
    'it\\s+would\\s+be\\s+great\\s+if\\s+you\\s+ha(?:ve|d)',
    'ideal\\s+candidate',
    'skills\\s+(?:and|&)\\s+experience',
    'key\\s+skills',
    'technical\\s+skills',
    'minimum\\s+qualifications',
    'basic\\s+qualifications',
    'preferred\\s+qualifications',
    'experience\\s+(?:and|&)\\s+specialization',
    'area\\s+of\\s+specialization',
    'computer\\s+and\\s+(?:technology|clinical|technical)\\s+knowledge',
    'core\\s+competencies',
    'technical\\s+competencies'
  ].join('|') + ')s?\\b).*$',
  'im'
);

// Header regex that explicitly ends a requirement block
const NON_REQUIREMENT_HEADER_RE = new RegExp(
  '^#{0,6}\\s*\\u3010?\\s*(?:(?:' + [
    'you\\s+will(?!\\s+have)',
    'responsibilities', 'duties', 'what\\s+you(?:(?:\'|’)ll|\\s+will)?\\s+do',
    'what\\s+(?:will\\s+we|do\\s+we|we)\\s+expect',
    'the\\s+workplace', 'our\\s+workplace',
    'the\\s+team', 'the\\s+role', 'team', 'role', 'location(?:s)?',
    'benefits?', 'perks?', 'benefits\\s+and\\s+perks', 'compensation', 'salary', 'pay\\s+range',
    'what\\s+we\\s+offer', 'why\\s+(?:join|work|this\\s+role)',
    'about\\s+(?:us|the\\s+company|the\\s+team|the\\s+role)',
    'who\\s+we\\s+are',
    'how\\s+(?:and\\s+where\\s+)?we\\s+work',
    'equal\\s+opportunity', 'eeo', 'diversity', 'inclusion',
    'interview\\s+process', 'how\\s+to\\s+apply', 'to\\s+apply',
    'our\\s+(?:stack|process|values|mission|culture)',
    'additional\\s+information', 'accommodations?', 'accessibility',
    'salary\\s+transparency', 'ai\\s+use', 'disclaimer',
    'work\\s+conditions(?:\\s+and\\s+physical\\s+capabilities)?',
    'physical\\s+capabilities', 'personal\\s+suitability',
    'who\\s+can\\s+apply', 'employment\\s+groups', 'work\\s+setting'
  ].join('|') + ')\\b).*$',
  'im'
);


// Bullet line regex (dash, asterisk, bullet point, or numbered list)
const BULLET_LINE_RE = /^\s*(?:[-*•]|\d{1,2}(?:[.)]\s|[、．）])|[(（]\d{1,2}[)）]|[\u2460-\u2473])\s*(.+)\r?$/;

// Conservative regex for technical tool / skill tokens
const SKILL_TOKEN_RE = /\b([A-Z][A-Za-z0-9+.#]{0,29}[A-Za-z0-9+#](?:\.[a-z]{2,4})?)(?!\w)/g;

// Stopwords that should never be treated as technical skills
const REQUIREMENT_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'you', 'your', 'our', 'this', 'that', 'these', 'those',
  'must', 'able', 'ability', 'strong', 'excellent', 'proven', 'a', 'an', 'or', 'in', 'of', 'to', 'as', 'is', 'are',
  'bachelor', 'bachelors', 'master', 'masters', 'degree', 'diploma', 'certification', 'certificate',
  'experience', 'years', 'year', 'senior', 'junior', 'entry', 'level', 'minimum', 'preferred', 'required',
  'candidates', 'candidate', 'applicants', 'applicant', 'ideal', 'successful', 'responsible', 'committed', 'inclusive',
  'knowledge', 'understanding', 'familiarity', 'exposure', 'background',
  'skills', 'skill', 'communication', 'team', 'teams', 'work', 'working',
  'deep', 'interest', 'genuine', 'solid', 'comfortable', 'passion', 'passionate',
  'track', 'record', 'real', 'bonus', 'plus', 'hands', 'proficiency', 'fluency',
  'expertise', 'demonstrated', 'extensive', 'practical', 'good', 'great', 'clear',
  'provide', 'advice', 'assist', 'user', 'users', 'inquiry', 'inquiries',
  'tools', 'tool', 'methods', 'methodology', 'requisition', 'results', 'result',
  'initiative', 'initiatives', 'bugs', 'bug', 'language', 'devise', 'expect', 'expectation',
  'design', 'problems', 'problem', 'architecture', 'infrastructure', 'responsiveness', 'culture',
  'registered', 'register', 'licensure', 'license',
  'query', 'queries', 'querying', 'database', 'databases', 'table', 'tables', 'transformation', 'transformations', 'development', 'optimization'
]);

// Generic single words that must NEVER be emitted standalone as skills/gaps (must appear inside a multi-word competency like "Data Analysis" or "Patient Care")
const STANDALONE_GENERIC_TERMS = new Set([
  'data', 'analysis', 'analytics', 'system', 'systems', 'process', 'processes', 'quality',
  'management', 'reporting', 'modeling', 'modelling', 'support', 'solutions', 'environment',
  'projects', 'project', 'reports', 'report', 'patient', 'patients', 'care', 'financial',
  'clinical', 'supply', 'chain', 'risk', 'security', 'software', 'engineering', 'operations',
  'compliance', 'testing', 'strategy', 'planning', 'review', 'control', 'controls', 'service',
  'services', 'delivery', 'governance', 'program', 'programs', 'platform', 'platforms'
]);

const COMPOUND_SKILL_RE = /\b([A-Z][a-zA-Z0-9+#/-]{1,20}(?:\s+(?:of|and|&|for|in)?\s*[A-Z][a-zA-Z0-9+#/-]{1,20}){1,2})\b/g;

function stripBoldMarkers(line) {
  return String(line || '').replace(/\*\*|__/g, '');
}

/**
 * Isolates requirement lines from full JD text using authentic section boundaries.
 */
function isolateRequirementLines(jdText) {
  if (!jdText || typeof jdText !== 'string') return [];
  const lines = jdText.split(/\r?\n/);
  const requirementLines = [];
  let inRequirementsBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const headerLine = stripBoldMarkers(rawLine).trim();

    if (NON_REQUIREMENT_HEADER_RE.test(headerLine)) {
      inRequirementsBlock = false;
      continue;
    }

    if (REQUIREMENT_HEADER_RE.test(headerLine)) {
      inRequirementsBlock = true;
      const colon = headerLine.search(/[:：]/);
      const inline = colon === -1 ? '' : headerLine.slice(colon + 1).trim();
      if (inline && /[;,、，；]/.test(inline)) {
        requirementLines.push(inline);
      }
      continue;
    }

    if (inRequirementsBlock && rawLine.trim() === '') continue;
    if (inRequirementsBlock && /^#{1,6}\s/.test(rawLine) && !REQUIREMENT_HEADER_RE.test(headerLine)) {
      inRequirementsBlock = false;
      continue;
    }

    if (!inRequirementsBlock) continue;

    const cleanRaw = stripBoldMarkers(rawLine).trim();
    if (/^(?:post-secondary\s+education|bachelor(?:'s)?|master(?:'s)?|phd|doctorate|university\s+degree|college\s+diploma)\s+(?:in|or)\b/i.test(cleanRaw) &&
        !/\b(?:RN|LPN|CPA|CFA|PMP|PE|P\.Eng|OSHA|BLS|ACLS|PALS|CNA)\b/.test(cleanRaw)) {
      continue;
    }

    const bulletMatch = BULLET_LINE_RE.exec(rawLine);
    if (bulletMatch) {
      requirementLines.push(bulletMatch[1].trim());
      continue;
    }

    const isolated = (lines[i - 1] ?? '').trim() === '' && (lines[i + 1] ?? '').trim() === '';
    if (isolated) {
      inRequirementsBlock = false;
      continue;
    }

    requirementLines.push(rawLine.trim());
  }

  // Fallback if no explicit headers found: extract bullet lines across the entire JD
  if (requirementLines.length === 0) {
    for (const rawLine of lines) {
      const bulletMatch = BULLET_LINE_RE.exec(rawLine);
      if (bulletMatch) {
        requirementLines.push(bulletMatch[1].trim());
      }
    }
  }

  return requirementLines;
}

const RESPONSIBILITY_HEADER_RE = new RegExp(
  '^#{0,6}\\s*\\u3010?\\s*(?:(?:' + [
    'responsibilities', 'duties', 'what\\s+you(?:(?:\'|’)ll|\\s+will)?\\s+do',
    'key\\s+accountabilities', 'core\\s+deliverables', 'tasks', 'scope\\s+of\\s+work'
  ].join('|') + ')\\b).*$',
  'im'
);

function isolateResponsibilityLines(jdText) {
  if (!jdText || typeof jdText !== 'string') return [];
  const lines = jdText.split(/\r?\n/);
  const respLines = [];
  let inRespBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const headerLine = stripBoldMarkers(rawLine).trim();

    if (RESPONSIBILITY_HEADER_RE.test(headerLine)) {
      inRespBlock = true;
      continue;
    }

    if (inRespBlock && (NON_REQUIREMENT_HEADER_RE.test(headerLine) || REQUIREMENT_HEADER_RE.test(headerLine))) {
      inRespBlock = false;
      continue;
    }

    if (inRespBlock && rawLine.trim() === '') continue;
    if (inRespBlock && /^#{1,6}\s/.test(rawLine) && !RESPONSIBILITY_HEADER_RE.test(headerLine)) {
      inRespBlock = false;
      continue;
    }

    if (!inRespBlock) continue;

    const bulletMatch = BULLET_LINE_RE.exec(rawLine);
    if (bulletMatch) {
      respLines.push(bulletMatch[1].trim());
    } else {
      respLines.push(rawLine.trim());
    }
  }

  return respLines;
}

// Evaluative qualification descriptors, seniority/proficiency tiers, or constraint attributes
const EVALUATIVE_STATUS_PATTERN = /^(?:in[- ]depth(?:\s+knowledge)?|mandatory|required|essential|preferred|desirable|expert(?:\s+level)?|advanced|intermediate|basic|familiarity|asset|level\s+\d+|\d+\+?\s*(?:years?|yrs?)(?:\s+experience)?|a\s+plus|nice\s+to\s+have|must\s+have|skills?|experience)$/i;

const EVALUATIVE_PREFIX_PATTERN = /^(?:(?:proficien(?:cy|t)\s+(?:in|with)|hands[- ]on\s+(?:experience\s+(?:in|with|using)?|knowledge\s+of)?|knowledge\s+of|experience\s+(?:in|with|using)|familiarity\s+with|understanding\s+of|exposure\s+to|demonstrated\s+ability\s+(?:in|to)|(?:solid|strong|advanced|basic|in[- ]depth|deep|working)\s+(?:knowledge\s+of|understanding\s+of|experience\s+(?:in|with|using)?|familiarity\s+with))\s+)+/i;

const EVALUATIVE_SUFFIX_PATTERN = /[\s\-_:]+(?:in[- ]depth(?:\s+knowledge)?|mandatory|required|essential|preferred|desirable|expert(?:\s+level)?|advanced|intermediate|basic|familiarity|asset|level\s+\d+|\d+\+?\s*(?:years?|yrs?)(?:\s+experience)?|a\s+plus|nice\s+to\s+have|must\s+have|skills?|experience)$/i;

/**
 * Universal Syntactic Status & Evaluative Qualifier Deconstruction.
 * Algorithmic deconstruction of job posting qualification phrases into pure nominal head entities
 * and auxiliary constraint attributes across any industry worldwide.
 */
function canonicalizeCompetencyString(rawTerm) {
  if (!rawTerm || typeof rawTerm !== 'string') return '';
  let term = rawTerm.trim();
  if (!term) return '';

  // 1. Unfold parenthetical enumerations e.g. "BI Tools (Looker, Tableau, Power BI)" or "EHR (Epic, Cerner)"
  const parenEnumMatch = term.match(/^(.*?)\s*\(([^)]+)\)$/);
  if (parenEnumMatch) {
    const head = parenEnumMatch[1].trim();
    const inner = parenEnumMatch[2].trim();

    // If inner contains commas, semicolons, slashes or 'or' / 'and' enumeration
    if (/[;,/]|(?:\s+and\s+)|\s+or\s+/i.test(inner)) {
      const items = inner.split(/[,;/]|(?:\s+and\s+)|\s+or\s+/i)
        .map(s => canonicalizeCompetencyString(s))
        .flat()
        .filter(s => typeof s === 'string' && s.length >= 2);
      if (items.length > 0) {
        return items;
      }
    } else if (EVALUATIVE_STATUS_PATTERN.test(inner)) {
      // Parenthetical is just an evaluative constraint like (5+ years) or (Mandatory) or (Familiarity)
      term = head;
    }
  }

  // 2. Strip leading/trailing quotes and orphaned brackets
  term = term.replace(/^["']+|["']+$/g, '').trim();
  if (/^[(\[{].*[)\]}]$/.test(term)) {
    term = term.replace(/^[(\[{]+|[)\]}]+$/g, '').trim();
  }
  if (/^[(\[{]/.test(term) && !/[)\]}]/.test(term)) {
    term = term.replace(/^[(\[{]+/, '').trim();
  }
  if (/[)\]}]$/.test(term) && !/[(\[{]/.test(term)) {
    term = term.replace(/[)\]}]+$/, '').trim();
  }

  // 3. Delimiter-based attribute splitter: partition on " - ", " – ", " — ", ": ", " | ", " • "
  const delimiterParts = term.split(/\s*[-–—:|•]\s*/);
  if (delimiterParts.length >= 2) {
    const head = delimiterParts[0].trim();
    const tail = delimiterParts.slice(1).join(' ').trim();
    if (EVALUATIVE_STATUS_PATTERN.test(tail)) {
      term = head;
    }
  }

  // 4. Syntactic Prefix Deconstruction: "Proficiency in SQL" -> "SQL", "Experience using Python" -> "Python"
  term = term.replace(EVALUATIVE_PREFIX_PATTERN, '').trim();

  // 4.5. Universal unwrap: "Tool for <prose domain>" -> "Tool" (e.g. "Python for analytics", "CCPA for privacy", "CAD for civil design")
  term = term.replace(/^([A-Z0-9+.#/-]{2,15}|[A-Z][a-zA-Z0-9+.#/-]{2,20})\s+for\s+[a-z][a-z\s-]{2,30}$/i, '$1').trim();
  term = term.replace(/^([A-Z0-9+.#/-]{2,12})\s+(?:processes|concepts|tools|technologies|techniques|systems|platforms)$/i, '$1').trim();

  // 5. Syntactic Suffix Deconstruction: "US GAAP - In-depth Knowledge" -> "US GAAP"
  term = term.replace(EVALUATIVE_SUFFIX_PATTERN, '').trim();

  // 6. Clean dangling edge delimiters (preserving balanced parentheses)
  term = term.replace(/^[•\-–—*#.,:;&/+\\]+|[•\-–—*#.,:;&/+\\]+$/g, '').trim();

  return term;
}

/**
 * Extracts candidate skill tokens and clean phrases from requirement lines.
 */
function extractSkillCandidatesFromLines(lines, options = {}, profile = {}) {
  const extracted = new Set();
  const targetRole = options.targetRole || options.jobTitle || '';

  const isStandaloneAllowed = (cand) => {
    const clean = String(cand || '').trim();
    if (!clean) return false;
    if (clean.includes(' ')) return true;
    const lower = clean.toLowerCase();
    if (/^(?:js|ts|py|rb|cs|go|md)$/i.test(lower)) return false;
    if (STANDALONE_GENERIC_TERMS.has(lower) && !/^[A-Z]{2,6}$/.test(clean)) return false;
    return true;
  };

  for (const rawLine of lines) {
    // Split period-delimited list items (e.g. "Tool A. Tool B. Platform C") while protecting dotted names (Node.js, ASP.NET, P.Eng)
    const subLines = String(rawLine || '')
      .replace(/\b(Angular|Node|Vue|React|Next|Nuxt|Express)\.(js|ts)\b/gi, '$1__DOT__$2')
      .replace(/\b(ASP)\.NET\b/gi, '$1__DOT__NET')
      .replace(/\b(P)\.Eng\b/gi, '$1__DOT__Eng')
      .split(/\.\s+|\.(?=[A-Z])/)
      .map(s => s.replace(/__DOT__/g, '.').trim())
      .filter(Boolean);

    for (const line of subLines) {
      // 0. Extract multi-word compound phrases first (e.g. "Data Analysis", "Patient Care", "Financial Modeling")
    let cm;
    COMPOUND_SKILL_RE.lastIndex = 0;
    while ((cm = COMPOUND_SKILL_RE.exec(line)) !== null) {
      const phrase = cm[1].trim();
      const canonicalResult = canonicalizeCompetencyString(phrase);
      const candidates = Array.isArray(canonicalResult) ? canonicalResult : [canonicalResult];
      for (const cand of candidates) {
        if (!cand || cand.length < 3 || cand.length > 40 || cand.split(/\s+/).length > 4) continue;
        if (isStandaloneAllowed(cand) && isLegitimateCompetency(cand, { ...options, targetRole }, profile)) {
          extracted.add(cand);
        }
      }
    }

    // 1. Split on commas, semicolons, slashes (protecting compound slash tokens like A/B, CI/CD, UI/UX, ETL/ELT, PL/SQL), "and", "or", etc.
    const protectedLine = line.replace(/\b([A-Za-z0-9]{1,4})\/([A-Za-z0-9]{1,4})\b/g, '$1__SLASH__$2');
    const segments = protectedLine.split(/[,;/•|]|\s+\b(?:and|or|and\/or|via|mainly|such as|including)\b\s+/i)
      .map(s => s.replace(/__SLASH__/g, '/'));
    for (const seg of segments) {
      let trimmed = seg.replace(/^[•\-–—*#.,:;()&/+\\]+|[•\-–—*#.,:;()&/+\\]+$/g, '').trim();
      trimmed = trimmed.replace(/\b(?:etc|and\/or)\.?$/i, '').trim();
      if (!trimmed || trimmed.length < 2 || trimmed.length > 50) continue;

      const canonicalResult = canonicalizeCompetencyString(trimmed);
      const candidates = Array.isArray(canonicalResult) ? canonicalResult : [canonicalResult];
      for (const cand of candidates) {
        if (!cand || cand.length < 2 || cand.length > 35 || cand.split(/\s+/).length > 4) continue;
        if (isStandaloneAllowed(cand) && isLegitimateCompetency(cand, { ...options, targetRole }, profile)) {
          extracted.add(cand);
        }
      }
    }

    // 2. Extract uppercase technical tokens (e.g. Python, AWS, Docker, GraphQL, CI/CD, SQL, SFTP, API)
    let m;
    SKILL_TOKEN_RE.lastIndex = 0;
    while ((m = SKILL_TOKEN_RE.exec(line)) !== null) {
      const tok = m[1].trim();
      if (line[m.index + tok.length] === '-' && MORPHOLOGICAL_BOUND_PREFIXES.has(tok.toLowerCase())) {
        continue;
      }
      if (MORPHOLOGICAL_BOUND_PREFIXES.has(tok.toLowerCase())) {
        continue;
      }
      if (tok.length > 1 && !REQUIREMENT_STOPWORDS.has(tok.toLowerCase())) {
        const canonicalResult = canonicalizeCompetencyString(tok);
        const candidates = Array.isArray(canonicalResult) ? canonicalResult : [canonicalResult];
        for (const cand of candidates) {
          if (isStandaloneAllowed(cand) && isLegitimateCompetency(cand, { ...options, targetRole }, profile)) {
            extracted.add(cand);
          }
        }
      }
    }
    }
  }

  // Filter out single-word tokens that are constituents of multi-word or slash-joined competencies (e.g. CI/CD pipelines -> suppress CI, CD)
  const rawList = Array.from(extracted);
  const multiWordPhrases = rawList.filter(t => t.includes(' ') || t.includes('/')).map(t => t.toLowerCase());
  return rawList.filter(tok => {
    if (tok.includes(' ') || tok.includes('/')) return true;
    if (!isStandaloneAllowed(tok)) return false;
    const lowerTok = tok.toLowerCase();
    const isSubToken = multiWordPhrases.some(phrase => {
      const words = phrase.split(/[\s/]+/);
      return words.includes(lowerTok);
    });
    return !isSubToken;
  });
}

// Global acronym & domain synonym parity map for cross-industry canonical matching
const ACRONYM_EXPANSIONS = new Map([
  ['sql', 'structured query language'],
  ['structured query language', 'sql'],
  ['gcp', 'google cloud platform'],
  ['google cloud platform', 'gcp'],
  ['aws', 'amazon web services'],
  ['amazon web services', 'aws'],
  ['ai', 'artificial intelligence'],
  ['artificial intelligence', 'ai'],
  ['ml', 'machine learning'],
  ['machine learning', 'ml'],
  ['bi', 'business intelligence'],
  ['business intelligence', 'bi'],
  ['kpi', 'key performance indicators'],
  ['key performance indicators', 'kpi'],
  ['key performance indicator', 'kpi'],
  ['kri', 'key risk indicators'],
  ['key risk indicators', 'kri'],
  ['key risk indicator', 'kri'],
  ['acls', 'advanced cardiac life support'],
  ['advanced cardiac life support', 'acls'],
  ['bls', 'basic life support'],
  ['basic life support', 'bls'],
  ['pals', 'pediatric advanced life support'],
  ['pediatric advanced life support', 'pals'],
  ['cpr', 'cardiopulmonary resuscitation'],
  ['cardiopulmonary resuscitation', 'cpr'],
  ['rn', 'registered nurse'],
  ['registered nurse', 'rn'],
  ['ehr', 'electronic health records'],
  ['electronic health records', 'ehr'],
  ['electronic health record', 'ehr'],
  ['emr', 'electronic medical records'],
  ['electronic medical records', 'emr'],
  ['electronic medical record', 'emr'],
  ['gaap', 'us gaap'],
  ['us gaap', 'gaap'],
  ['generally accepted accounting principles', 'gaap'],
  ['ifrs', 'international financial reporting standards'],
  ['international financial reporting standards', 'ifrs'],
  ['sox', 'sarbanes oxley'],
  ['sarbanes oxley', 'sox'],
  ['sarbanes-oxley', 'sox'],
  ['cpa', 'certified public accountant'],
  ['certified public accountant', 'cpa'],
  ['cfa', 'chartered financial analyst'],
  ['chartered financial analyst', 'cfa'],
  ['cad', 'autocad'],
  ['autocad', 'cad'],
  ['computer aided design', 'cad'],
  ['bim', 'building information modeling'],
  ['building information modeling', 'bim'],
  ['fea', 'finite element analysis'],
  ['finite element analysis', 'fea'],
  ['plc', 'programmable logic controller'],
  ['programmable logic controller', 'plc'],
  ['scada', 'supervisory control and data acquisition'],
  ['supervisory control and data acquisition', 'scada'],
  ['erp', 'enterprise resource planning'],
  ['enterprise resource planning', 'erp'],
  ['crm', 'customer relationship management'],
  ['customer relationship management', 'crm'],
  ['seo', 'search engine optimization'],
  ['search engine optimization', 'seo'],
  ['sem', 'search engine marketing'],
  ['search engine marketing', 'sem'],
  ['hris', 'human resources information system'],
  ['human resources information system', 'hris']
]);

/**
 * Universal Bidirectional Subsumption Evaluator.
 * Determines if a candidate competency requirement is already satisfied by declared skills.
 */
function isSubsumedByDeclared(cleanTermLower, declaredList, declaredStems) {
  const cleanStem = canonicalStem(cleanTermLower);
  if (declaredStems.has(cleanStem)) return true;

  const mappedAcronym = ACRONYM_EXPANSIONS.get(cleanTermLower);

  for (const ds of declaredList) {
    if (ds === cleanTermLower) return true;
    if (mappedAcronym && (ds === mappedAcronym || ds.includes(mappedAcronym) || mappedAcronym.includes(ds))) return true;
    const dsMapped = ACRONYM_EXPANSIONS.get(ds);
    if (dsMapped && (cleanTermLower === dsMapped || cleanTermLower.includes(dsMapped) || dsMapped.includes(cleanTermLower))) return true;

    // Nominal Head Subsumption
    if (cleanTermLower.startsWith(ds + ' ') || cleanTermLower.startsWith(ds + '-') || cleanTermLower.startsWith(ds + '/')) return true;
    if (ds.startsWith(cleanTermLower + ' ') || ds.startsWith(cleanTermLower + '-') || ds.startsWith(cleanTermLower + '/')) return true;
    if (ds.endsWith(' ' + cleanTermLower) || ds.endsWith('-' + cleanTermLower)) return true;
    if (cleanTermLower.endsWith(' ' + ds) || cleanTermLower.endsWith('-' + ds)) return true;

    // Compound word containment
    const dsTokens = ds.split(/[\s/&,-]+/);
    if (dsTokens.includes(cleanTermLower)) return true;
    const cleanTokens = cleanTermLower.split(/[\s/&,-]+/);
    if (cleanTokens.length > 1 && cleanTokens.every(tok => dsTokens.includes(tok))) return true;
  }
  return false;
}

/**
 * Classifies extracted requirements into 3 buckets:
 * 1. existing: Already listed in profile.skills (immune to false gaps)
 * 2. supportedByResume: Found in experience bullets/projects/certs
 * 3. hardGap: Genuine missing technical competency
 */
function classifyRequirementsIntoBuckets(candidates, profile = {}, options = {}) {
  const existing = [];
  const supportedByResume = [];
  const hardGap = [];

  // Index profile declared skills
  const declaredStems = new Set();
  const allDeclaredSkillNames = [];

  const registerDeclaredSkill = (s) => {
    if (!s) return;
    const str = typeof s === 'string' ? s : (s && s.name ? s.name : '');
    if (!str) return;
    const lower = str.toLowerCase().trim();
    declaredStems.add(canonicalStem(lower));
    allDeclaredSkillNames.push(lower);

    // Also register canonicalized form
    const canon = canonicalizeCompetencyString(str);
    const cList = Array.isArray(canon) ? canon : [canon];
    for (const c of cList) {
      if (c && typeof c === 'string') {
        const cLower = c.toLowerCase().trim();
        declaredStems.add(canonicalStem(cLower));
        if (!allDeclaredSkillNames.includes(cLower)) {
          allDeclaredSkillNames.push(cLower);
        }
      }
    }
  };

  const rawSkills = profile.skills || [];
  if (Array.isArray(rawSkills)) {
    for (const s of rawSkills) registerDeclaredSkill(s);
  } else if (typeof rawSkills === 'object') {
    for (const list of Object.values(rawSkills)) {
      if (Array.isArray(list)) {
        for (const s of list) registerDeclaredSkill(s);
      }
    }
  }

  // Include skills_categorized if available
  if (Array.isArray(profile.skills_categorized)) {
    for (const cat of profile.skills_categorized) {
      const items = cat.items || cat.skills || [];
      if (Array.isArray(items)) {
        for (const item of items) registerDeclaredSkill(item);
      }
    }
  }

  // Include confirmed additions as existing
  const confirmedAdditions = options.confirmedAdditions || profile.confirmed_additions || [];
  for (const ca of confirmedAdditions) {
    const sName = typeof ca === 'string' ? ca : (ca.name || ca.skill || '');
    registerDeclaredSkill(sName);
  }

  // Index experience bullets & project text for evidenced skills
  const experienceList = Array.isArray(profile.experience) ? profile.experience : [];
  const projectsList = Array.isArray(profile.projects) ? profile.projects : [];

  for (const rawCandidate of candidates) {
    const canonResult = canonicalizeCompetencyString(rawCandidate);
    const candidateTerms = Array.isArray(canonResult) ? canonResult : [canonResult];

    for (const term of candidateTerms) {
      if (!term || typeof term !== 'string' || term.trim().length < 2) continue;
      const cleanTerm = term.trim();
      const lowerTerm = cleanTerm.toLowerCase();

      // 1. Universal Bidirectional Subsumption & Existing Immunity
      if (isSubsumedByDeclared(lowerTerm, allDeclaredSkillNames, declaredStems)) {
        if (!existing.some(e => e.term.toLowerCase() === cleanTerm.toLowerCase())) {
          existing.push({
            term: cleanTerm,
            canonical: normalizeTerm(cleanTerm),
            status: 'existing'
          });
        }
        continue;
      }

      // Linguistic Semantic Specificity & Head-Noun Gating:
      // Non-competencies (e.g. portfolio, business experience, collaboration) must never enter gaps
      if (!isLegitimateCompetency(cleanTerm, options, profile)) {
        continue;
      }

      // 2. Is it supported by experience bullets or projects?
      // Match terms against experience bullets strictly using whole-token word boundaries: (?<![\w-])${escaped}(?![\w-])
      const escapedTerm = cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const termRegex = new RegExp(`(?<![\\w-])${escapedTerm}(?![\\w-])`, 'i');

      let matchedEvidence = null;
      for (let rIdx = 0; rIdx < experienceList.length; rIdx++) {
        const role = experienceList[rIdx];
        const roleTitle = role.title || `Role ${rIdx + 1}`;
        const bullets = Array.isArray(role.bullets) ? role.bullets : [];
        for (let bIdx = 0; bIdx < bullets.length; bIdx++) {
          const rawBullet = typeof bullets[bIdx] === 'string' ? bullets[bIdx] : (bullets[bIdx].text || '');
          if (termRegex.test(rawBullet)) {
            matchedEvidence = {
              source: 'experience',
              roleTitle,
              bulletText: rawBullet,
              bulletIdx: bIdx
            };
            break;
          }
        }
        if (matchedEvidence) break;
      }

      if (!matchedEvidence) {
        for (const proj of projectsList) {
          const projName = proj.name || 'Project';
          const projDesc = proj.description || '';
          const projBullets = Array.isArray(proj.bullets) ? proj.bullets : [];
          if (termRegex.test(projDesc) || projBullets.some(b => termRegex.test(typeof b === 'string' ? b : b.text || ''))) {
            matchedEvidence = {
              source: 'project',
              roleTitle: projName,
              bulletText: projDesc || (projBullets[0] ? (typeof projBullets[0] === 'string' ? projBullets[0] : projBullets[0].text) : '')
            };
            break;
          }
        }
      }

      if (matchedEvidence) {
        if (!supportedByResume.some(s => s.term.toLowerCase() === cleanTerm.toLowerCase())) {
          supportedByResume.push({
            term: cleanTerm,
            canonical: normalizeTerm(cleanTerm),
            status: 'supportedByResume',
            evidence: matchedEvidence
          });
        }
      } else {
        if (!hardGap.some(g => g.term.toLowerCase() === cleanTerm.toLowerCase())) {
          hardGap.push({
            term: cleanTerm,
            canonical: normalizeTerm(cleanTerm),
            status: 'hardGap'
          });
        }
      }
    }
  }

  return {
    existing,
    supportedByResume,
    hardGap
  };
}

/**
 * Main entry point: extracts role requirements from JD text and classifies into 3 buckets.
 */
function extractRoleRequirements(jdText, profileArg = {}, optionsArg = {}) {
  let profile = profileArg || {};
  let options = optionsArg || {};
  if (profileArg && (profileArg.targetRole || profileArg.jobTitle || profileArg.company) && !profileArg.skills && !profileArg.experience) {
    options = profileArg;
    profile = optionsArg || {};
  }
  const reqLines = isolateRequirementLines(jdText);
  const respLines = isolateResponsibilityLines(jdText);
  const combinedLines = [...reqLines, ...respLines];
  const candidates = extractSkillCandidatesFromLines(combinedLines, options, profile);
  const buckets = classifyRequirementsIntoBuckets(candidates, profile, options);

  return {
    requirementLinesCount: reqLines.length,
    rawCandidatesCount: candidates.length,
    existing: buckets.existing,
    supportedByResume: buckets.supportedByResume,
    hardGap: buckets.hardGap,
    allCandidates: candidates
  };
}

module.exports = {
  extractRoleRequirements,
  isolateRequirementLines,
  extractSkillCandidatesFromLines,
  classifyRequirementsIntoBuckets,
  canonicalizeCompetencyString,
  REQUIREMENT_HEADER_RE,
  NON_REQUIREMENT_HEADER_RE,
  BULLET_LINE_RE,
  SKILL_TOKEN_RE,
  REQUIREMENT_STOPWORDS
};

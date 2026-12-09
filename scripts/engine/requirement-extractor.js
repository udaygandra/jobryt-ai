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

const { canonicalizeSkillAlias, isProseClauseNoise } = require('./canonical-skill-registry');

// Header regex matching start of qualifications/requirements sections
const REQUIREMENT_HEADER_RE = new RegExp(
  '^#{0,6}\\s*\\u3010?\\s*(?:(?:' + [
    'required', 'requirements', 'qualifications', 'essential(?:\\s+(?:criteria|skills|requirements|qualifications))?', 'desirable(?:\\s+(?:criteria|skills|requirements|qualifications))?', 'must[- ]have', 'preferred', 'nice[- ]to[- ]have',
    "what\\s+we(?:(?:'|’)?\\s*re|\\s+are)\\s+looking\\s+for",
    "what\\s+you(?:(?:'|’)ll|\\s+will)?\\s+bring(?:\\s+to\\s+succeed)?",
    "what\\s+you(?:(?:'|’)ll|\\s+will)?\\s+need",
    'preferred\\s+(?:and|&)\\s+good\\s+to\\s+have',
    'bonus\\s+points(?:\\s+for)?',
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
    'responsibilities', 'duties', 'tasks', 'what\\s+you(?:(?:\'|’)ll|\\s+will)?\\s+do',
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
    'education(?:\\s+level)?', 'security(?:\\s+and\\s+safety)?', 'personal\\s+suitability',
    'employment\\s+terms(?:\\s+options)?', 'workplace\\s+information',
    'screening\\s+questions?', 'weight\\s+handling', 'area\\s+of\\s+work',
    'transportation(?:\\/travel\\s+information)?', 'travel\\s+information', 'refugees',
    'work\\s+conditions(?:\\s+and\\s+physical\\s+capabilities)?',
    'physical\\s+capabilities', 'personal\\s+suitability',
    'who\\s+can\\s+apply', 'employment\\s+groups', 'work\\s+setting'
  ].join('|') + ')\\b).*$',
  'im'
);

const SCRAPED_UI_CHROME_RE = /^(?:copy\s+link|what['’]?s\s+wrong\??|report\s+(?:this\s+)?job|save\s+job|apply\s+now|share(?:\s+this\s+job)?|print(?:\s+job)?|source|skip\s+to\s+main\s+content|sign\s+in|register\s+now|back\s+to\s+search|next\s+job|previous\s+job)$/i;
const METADATA_SKIP_PREFIX_RE = /^(?:education|tasks|security(?:\s+and\s+safety)?|safety|personal\s+suitability|employment\s+terms(?:\s+options)?|workplace\s+information|work\s+setting|work\s+conditions(?:\s+and\s+physical\s+capabilities)?|employment\s+groups|screening\s+questions?|weight\s+handling|area\s+of\s+work|transportation(?:\s*\/\s*travel\s+information)?|travel\s+information|refugees|experience|language|languages|work\s+location|salary|job\s+type|shift|annual\s+leave|pension|benefits|equal\s+opportunity)\s*[:：]/i;
const METADATA_UNWRAP_SKILL_PREFIX_RE = /^(?:computer\s+and\s+(?:technology|technical|clinical)\s+knowledge|certificates?,?\s*licen[cs]es?(?:\s*,\s*memberships)?(?:\s*(?:and|or)\s*courses)?|technical\s+skills?|key\s+skills?|core\s+competencies|bonus|preferred\s+skills?|required\s+skills?)\s*[:：]\s*(.+)$/i;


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

const PREFERRED_HEADER_RE = new RegExp(
  '^#{0,6}\\s*\\u3010?\\s*(?:' + [
    'preferred(?:\\s+qualifications|\\s+(?:and|&)\\s+good\\s+to\\s+have)?',
    'nice[- ]to[- ]have',
    'bonus\\s+points(?:\\s+for)?',
    'good\\s+to\\s+have',
    'desirable',
    'assets?'
  ].join('|') + ')s?\\b.*$',
  'im'
);

/**
 * Isolates requirement lines split into mandatory (requiredLines) vs optional (preferredLines) blocks.
 */
function isolateRequirementLinesSplit(jdText) {
  if (!jdText || typeof jdText !== 'string') {
    return { requiredLines: [], preferredLines: [], allLines: [] };
  }
  const normalizedJdText = jdText
    .replace(/(^|[.;!?]\s+)((?:Essential|Desirable|Requirements?|Required|Qualifications?|Must[- ]Have|Key\s+Skills|Technical\s+Skills|Core\s+Competencies|Bonus(?:\s+Points(?:\s+For)?)?|Preferred|Nice[- ]to[- ]Have)\s*[:：])/gi, '$1\n$2 ')
    .replace(/(^|[.;!?]\s+)((?:Annual\s+leave|NHS\s+pension|Pension(?:\s+(?:plan|scheme))?|Holiday\s+allowance|Equal\s+Opportunity\s+Employer|401\(k\)|403\(b\)|HSA\/?FSA|Medical\/?dental|Shift\s+allowance|Tool\s+stipend|Superannuation|Salary\s+packaging|RRSP(?:\s+matching)?|WSIB|Urlaubstage|13(?:\.|th)\s*(?:month|monatsgehalt)|Tarifvertrag|mutuelle|EPF|CPF(?:\s+contribution)?|Gratuity|Annual\s+Wage\s+Supplement|Flight\s+allowance|Visa\s+sponsorship|Vale[- ]refei[cç][aã]o|FGTS|Tuition\s+reimbursement|Relocation\s+assistance|Sign[- ]on\s+bonus|Must\s+be\s+eligible\s+to\s+work)\b)/gi, '$1\nEmployment Terms: $2');
  const lines = normalizedJdText.split(/\r?\n/);
  const requiredLines = [];
  const preferredLines = [];
  let inRequirementsBlock = false;
  let inPreferredBlock = false;

  const pushTargetLine = (lineText) => {
    const cleanLine = stripBoldMarkers(lineText).trim();
    if (!cleanLine || SCRAPED_UI_CHROME_RE.test(cleanLine) || METADATA_SKIP_PREFIX_RE.test(cleanLine)) {
      return;
    }
    const unwrapMatch = METADATA_UNWRAP_SKILL_PREFIX_RE.exec(cleanLine);
    const finalLine = unwrapMatch ? unwrapMatch[1].trim() : cleanLine;
    if (!finalLine || /^(?:none|n\/a|not applicable)$/i.test(finalLine)) return;
    if (inPreferredBlock) preferredLines.push(finalLine);
    else requiredLines.push(finalLine);
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const headerLine = stripBoldMarkers(rawLine).trim();
    if (!headerLine || SCRAPED_UI_CHROME_RE.test(headerLine)) continue;

    if (METADATA_SKIP_PREFIX_RE.test(headerLine)) {
      inRequirementsBlock = false;
      inPreferredBlock = false;
      continue;
    }

    const directSkillMetadata = METADATA_UNWRAP_SKILL_PREFIX_RE.exec(headerLine);
    if (directSkillMetadata) {
      inRequirementsBlock = true;
      inPreferredBlock = /^(?:bonus|preferred)/i.test(headerLine);
      pushTargetLine(directSkillMetadata[1]);
      continue;
    }

    if (NON_REQUIREMENT_HEADER_RE.test(headerLine)) {
      inRequirementsBlock = false;
      inPreferredBlock = false;
      continue;
    }

    if (REQUIREMENT_HEADER_RE.test(headerLine)) {
      inRequirementsBlock = true;
      inPreferredBlock = PREFERRED_HEADER_RE.test(headerLine);
      const colon = headerLine.search(/[:：]/);
      const inline = colon === -1 ? '' : headerLine.slice(colon + 1).trim();
      if (inline && /[;,、，；]/.test(inline)) {
        pushTargetLine(inline);
      }
      continue;
    }

    if (inRequirementsBlock && rawLine.trim() === '') continue;
    if (inRequirementsBlock && /^#{1,6}\s/.test(rawLine) && !REQUIREMENT_HEADER_RE.test(headerLine)) {
      inRequirementsBlock = false;
      inPreferredBlock = false;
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
      pushTargetLine(bulletMatch[1].trim());
      continue;
    }

    const isolated = (lines[i - 1] ?? '').trim() === '' && (lines[i + 1] ?? '').trim() === '';
    if (isolated) {
      inRequirementsBlock = false;
      inPreferredBlock = false;
      continue;
    }

    pushTargetLine(rawLine.trim());
  }

  // Fallback if no explicit headers found: extract bullet lines across non-blocked JD sections
  if (requiredLines.length === 0 && preferredLines.length === 0) {
    let blockedSection = false;
    for (const rawLine of lines) {
      const cleanLine = stripBoldMarkers(rawLine).trim();
      if (!cleanLine || SCRAPED_UI_CHROME_RE.test(cleanLine)) continue;
      if (METADATA_SKIP_PREFIX_RE.test(cleanLine) || NON_REQUIREMENT_HEADER_RE.test(cleanLine)) {
        blockedSection = true;
        continue;
      }
      if (/^#{1,6}\s/.test(rawLine) || REQUIREMENT_HEADER_RE.test(cleanLine)) {
        blockedSection = false;
      }
      if (blockedSection) continue;
      const bulletMatch = BULLET_LINE_RE.exec(rawLine);
      if (bulletMatch) {
        pushTargetLine(bulletMatch[1].trim());
      }
    }
  }

  return {
    requiredLines,
    preferredLines,
    allLines: [...requiredLines, ...preferredLines]
  };
}

/**
 * Isolates requirement lines from full JD text using authentic section boundaries.
 */
function isolateRequirementLines(jdText) {
  return isolateRequirementLinesSplit(jdText).allLines;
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

const PROTECTED_ATOMIC_COMPOUNDS_RE = /^(?:ci\/cd|ui\/ux|ux\/ui|m&a|p&l|r&d|pl\/sql|t-sql|tcp\/ip|a\/b|s&op|q&a|f&b|etl\/elt|html\/css|c\/c\+\+|\.net\/c#|ob\/gyn|ap\/ar|fp&a|aml\/kyc|gmp\/glp|gcp\/ich|qa\/qc|i\/o|med\/surg|medical\/surgical|lockout\/tagout|labor\/delivery|labour\/delivery|obstetrics\/gyn(?:aecology|ecology)|h(?:aem|em)atology\/oncology|payable\/receivable|shipping\/receiving|import\/export|heating\/cooling|loading\/unloading|landlord\/tenant|object[- ]oriented|data structures & algorithms|health & safety|research & development|mergers & acquisitions|accounts payable & receivable|risk & compliance|supply chain & logistics|corrective and preventive action|heating,? ventilation,? and air conditioning|financial planning and analysis|sales and operations planning|environment,? health,? and safety)$/i;
const EVALUATIVE_COLON_PREFIX_RE = /^(?:bonus|preferred|required|plus|must[- ]have|nice[- ]to[- ]have|optional|desired|skills?|tools?|technologies|computer\s+and\s+(?:technology|technical|clinical)\s+knowledge|certificates?,?\s*licen[cs]es?(?:\s*,\s*memberships)?(?:\s*(?:and|or)\s*courses)?)\s*[:：]\s*/i;
const DURATION_PREFIX_RE = /^\d+\+?\s*(?:to\s*\d+\+?\s*)?(?:years?|yrs?|months?)\s+(?:of\s+)?(?:experience\s+(?:with|in|using)\s+|development\s+(?:experience\s+)?(?:with|in)\s+)?/i;

/**
 * Universal Syntactic Status & Evaluative Qualifier Deconstruction.
 * Algorithmic deconstruction of job posting qualification phrases into pure nominal head entities
 * and auxiliary constraint attributes across any industry worldwide.
 */
function canonicalizeCompetencyString(rawTerm) {
  if (!rawTerm || typeof rawTerm !== 'string') return '';
  let term = rawTerm.trim();
  if (!term) return '';

  // 0. Strip evaluative colon prefixes (e.g. "Bonus: experience with React", "Required: SQL")
  if (EVALUATIVE_COLON_PREFIX_RE.test(term)) {
    term = term.replace(EVALUATIVE_COLON_PREFIX_RE, '').trim();
    if (!term) return '';
  }

  // Reject broken dangling right-paren prose (e.g. "Copilot) to accelerate delivery")
  const openParens = (term.match(/\(/g) || []).length;
  const closeParens = (term.match(/\)/g) || []).length;
  if (closeParens > openParens && /\)\s+[a-z]/i.test(term)) {
    return '';
  }
  if (openParens > closeParens && /\([^)]*$/.test(term)) {
    const truncated = term.replace(/\s*\([^)]*$/, '').trim();
    if (truncated.length >= 2) term = truncated;
    else return '';
  }
  if (closeParens > openParens && /^[^(]*\)\s*$/.test(term)) {
    term = term.replace(/\)\s*$/, '').trim();
  }

  // Strip leading duration phrases (e.g. "5+ years of Python" -> "Python", "7+ years of development" -> "")
  if (DURATION_PREFIX_RE.test(term)) {
    term = term.replace(DURATION_PREFIX_RE, '').trim();
    if (!term) return '';
  }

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
    } else if (EVALUATIVE_STATUS_PATTERN.test(inner) || /^(?:bonus|optional|required|preferred|plus)$/i.test(inner)) {
      // Parenthetical is just an evaluative constraint like (5+ years), (Mandatory), or (Bonus)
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

  // 5.5. Universal Boolean Compound Splitter (e.g. "Spring Boot & Node", "Oracle and MS SQL", "Ruby on Rails or Django", "React / TypeScript")
  if (!PROTECTED_ATOMIC_COMPOUNDS_RE.test(term) &&
    (/\s+(?:&|and|or|and\/or)\s+/i.test(term) || /\s+\/\s+/.test(term))) {
    const parts = term.split(/\s+(?:&|and|or|and\/or)\s+|\s+\/\s+/i)
      .map(s => s.replace(/^[•\-–—*#.,:;&/+\\]+|[•\-–—*#.,:;&/+\\]+$/g, '').trim())
      .filter(s => s.length >= 2);
    if (parts.length >= 2 && parts.length <= 4 && parts.every(p => p.split(/\s+/).length <= 4)) {
      return parts.map(p => canonicalizeCompetencyString(p)).flat().filter(Boolean);
    }
  }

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
      .replace(/\b(?:Equal\s+Opportunity\s+Employer|401\(k\)|403\(b\)|NHS\s+pension|Pension(?:\s+(?:plan|scheme))?|Holiday\s+allowance|Annual\s+leave|medical\/dental\/vision|paid\s+parental\s+leave|shift\s+allowance|tool\s+stipend|Superannuation|salary\s+packaging|RRSP(?:\s+matching)?|WSIB|Urlaubstage|13(?:\.|th)\s*(?:month|monatsgehalt)(?:\s+salary)?|Tarifvertrag|mutuelle|EPF|CPF(?:\s+contribution)?|Gratuity|Annual\s+Wage\s+Supplement|Flight\s+allowance|Visa\s+sponsorship|Vale[- ]refei[cç][aã]o|FGTS|Tuition\s+reimbursement|Sign[- ]on\s+bonus|lift\s+up\s+to\s+\d+\s*(?:lbs?|kg))\b.*$/i, '')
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

      // 1. Split on commas, semicolons, slashes (protecting uppercase acronym pairs + paired domain compounds), "and", "or", etc.
      const protectedLine = line
        .replace(/\b(Heating,?\s*Ventilation,?\s+and\s+Air\s+Conditioning|Environment,?\s*Health,?\s+and\s+Safety|Corrective\s+and\s+Preventive\s+Action|Financial\s+Planning\s+and\s+Analysis|Sales\s+and\s+Operations\s+Planning)\b/gi, (m) =>
          m.replace(/,/g, '__COMMA__').replace(/\band\b/gi, '__AND__')
        )
        .replace(/\b(Lockout|Med|Medical|Labor|Labour|Obstetrics|Ha?ematology|Payable|Shipping|Import|Heating|Loading|Landlord)\/(Tagout|Surg|Surgical|Delivery|Gyn(?:aecology|ecology)|Oncology|Receivable|Receiving|Export|Cooling|Unloading|Tenant)\b/gi, '$1__SLASH__$2')
        .replace(/\b(HTML|CSS|C|C\+\+|\.NET|C#)\/(CSS|C\+\+|C#|\.NET)\b/gi, '$1__SLASH__$2')
        .replace(/\b([A-Z0-9]{1,5})\/([A-Z0-9]{1,5})\b/g, '$1__SLASH__$2');
      const segments = protectedLine.split(/[,;/•|]|\s+\b(?:and|or|and\/or|via|mainly|such as|including)\b\s+/i)
        .map(s => s.replace(/__SLASH__/g, '/').replace(/__COMMA__/g, ',').replace(/__AND__/g, 'and'));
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
          const prevCh = m.index > 0 ? line[m.index - 1] : '';
          const nextCh = line[m.index + tok.length] || '';
          if (prevCh === '-' || nextCh === '-') {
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

    // Canonicalize exact spelling aliases, reject sentence prose, and suppress constituent sub-tokens
    const rawList = [];
    const seenCanon = new Set();
    for (const item of extracted) {
      const canon = canonicalizeSkillAlias(item);
      if (!canon || isProseClauseNoise(canon)) continue;
      const key = canon.toLowerCase();
      if (seenCanon.has(key)) continue;
      seenCanon.add(key);
      rawList.push(canon);
    }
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
    const splitLines = isolateRequirementLinesSplit(jdText);
    const respLines = isolateResponsibilityLines(jdText);
    const requiredCandidates = extractSkillCandidatesFromLines([...splitLines.requiredLines, ...respLines], options, profile);
    const reqLowerSet = new Set(requiredCandidates.map(s => s.toLowerCase()));
    const preferredCandidates = extractSkillCandidatesFromLines(splitLines.preferredLines, options, profile)
      .filter(s => !reqLowerSet.has(s.toLowerCase()));
    const candidates = [...requiredCandidates, ...preferredCandidates];
    const buckets = classifyRequirementsIntoBuckets(candidates, profile, options);

    return {
      requirementLinesCount: splitLines.allLines.length,
      rawCandidatesCount: candidates.length,
      existing: buckets.existing,
      supportedByResume: buckets.supportedByResume,
      hardGap: buckets.hardGap,
      requiredCandidates,
      preferredCandidates,
      allCandidates: candidates
    };
  }

  module.exports = {
    extractRoleRequirements,
    isolateRequirementLines,
    isolateRequirementLinesSplit,
    extractSkillCandidatesFromLines,
    classifyRequirementsIntoBuckets,
    canonicalizeCompetencyString,
    REQUIREMENT_HEADER_RE,
    PREFERRED_HEADER_RE,
    NON_REQUIREMENT_HEADER_RE,
    BULLET_LINE_RE,
    SKILL_TOKEN_RE,
    REQUIREMENT_STOPWORDS
  };

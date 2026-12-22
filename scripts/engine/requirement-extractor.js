'use strict';

/**
 * requirement-extractor.js
 * Target-Role-Aligned Requirement Extractor & 3-Bucket Competency Classifier.
 *
 * Implements deterministic requirement section isolation:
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
  isVerifiedCanonicalOrTaxonomySkill,
  isExplicitProfileSkill,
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

const {
  CANONICAL_ALIASES,
  canonicalizeSkillAlias,
  isProseClauseNoise,
  stripLeadingListMarker
} = require('./canonical-skill-registry');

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
    'benefits?', 'perks?', 'benefits\\s+and\\s+perks', 'total\\s+rewards', 'our\\s+rewards', 'compensation', 'salary', 'pay\\s+range',
    'what\\s+we\\s+offer', 'what\\s+you\\s+can\\s+expect(?:\\s+from\\s+us)?',
    "some\\s+of\\s+the\\s+ways\\s+we(?:(?:'|’)?ll|\\s+will)\\s+help\\s+you",
    'why\\s+(?:join|work(?:\\s+(?:at|for|with))?|this\\s+role|choose\\s+us)',
    'awards?(?:\\s+(?:and|&)\\s+(?:designations?|recognitions?))?',
    'designations?(?!\\s+(?:such\\s+as|like|including|in\\b|or\\b|are\\b|is\\b|preferred|required|would\\b|an?\\b))',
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


// Universal Unicode & ASCII bullet line regex (dots, middle-dots ·, triangles ▸/►, squares ▪/▫, hollow ◦, arrows →, checkmarks ✓/✔, en/em dashes, numbered/lettered markers)
const BULLET_LINE_RE = /^\s*(?:[-*•\u00B7\u2022\u2023\u2043\u2219\u25AA\u25AB\u25A0\u25A1\u25CF\u25CB\u25E6\u25C6\u25C7\u25B8-\u25BB\u203A\u00BB\u2192\u2794\u279C\u27A2\u27A4\u2713\u2714\u2611\u2013\u2014\u2212\u2460-\u2473]+|\d{1,2}(?:[.)]\s|[、．）])|[(（][a-zA-Z0-9]{1,2}[)）]\s*|(?:[a-z][.)]|[A-Z]\))\s)\s*(.+)\r?$/;

const STRUCTURAL_BOILERPLATE_CLOSE_RE = /\b(?:equal\s+opportunity\s+employer|we\s+are\s+an?\s+equal\s+opportunity|proud\s+to\s+be\s+an?\s+equal|hiring\s+assistant|no\s+(?:telephone|phone|agency)\s+inquir(?:y|ies)|unsolicited\s+resumes?|reasonable\s+accommodation|accommodations?\s+(?:are|will\s+be)\s+available|accessibility\s+for\s+ontarians|americans\s+with\s+disabilities\s+act|we\s+thank\s+all\s+applicants|only\s+(?:those|candidates)\s+selected\s+for\s+an?\s+interview|base\s+salary\s+range|estimated\s+(?:pay|salary|compensation)\s+range|pay\s+transparency)\b/i;

const INLINE_PREFERRED_CUE_RE = /\b(?:is\s+an?\s+asset|are\s+an?\s+asset|would\s+be\s+an?\s+asset|considered\s+an?\s+asset|nice[- ]to[- ]have|preferred|desirable|bonus|a\s+plus)\b/i;

const QUALIFICATION_SENTENCE_CUE_RE = /\b(?:experience\s+(?:with|in|using)|knowledge\s+of|understanding\s+of|proficien(?:cy|t)\s+(?:in|with)|must\s+have|required|certif(?:ied|ication)|licen[cs](?:ed|ure)|familiar(?:ity)?\s+with|hands[- ]on|is\s+an?\s+asset|would\s+be\s+an?\s+asset|nice[- ]to[- ]have|preferred|desirable|bonus|a\s+plus)\b/i;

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
    .replace(/\s+\*\*([A-Z][^*]{2,65}?)\*\*\s+/g, '\n$1\n')
    .replace(/\s+[·•\u2022\u2023\u25AA\u25E6]\s+/g, '\n• ')
    .replace(/(^|[.;!?]\s+)((?:Essential|Desirable|Requirements?|Required|Qualifications?|Must[- ]Have|Key\s+Skills|Technical\s+Skills|Core\s+Competencies|Bonus(?:\s+Points(?:\s+For)?)?|Preferred|Nice[- ]to[- ]Have)\s*[:：])/gi, '$1\n$2 ')
    .replace(/(^|[.;!?]\s+)((?:Annual\s+leave|NHS\s+pension|Pension(?:\s+(?:plan|scheme))?|Holiday\s+allowance|Equal\s+Opportunity\s+Employer|401\(k\)|403\(b\)|HSA\/?FSA|Medical\/?dental|Shift\s+allowance|Tool\s+stipend|Superannuation|Salary\s+packaging|RRSP(?:\s+matching)?|WSIB|Urlaubstage|13(?:\.|th)\s*(?:month|monatsgehalt)|Tarifvertrag|mutuelle|EPF|CPF(?:\s+contribution)?|Gratuity|Annual\s+Wage\s+Supplement|Flight\s+allowance|Visa\s+sponsorship|Vale[- ]refei[cç][aã]o|FGTS|Tuition\s+reimbursement|Relocation\s+assistance|Sign[- ]on\s+bonus|Must\s+be\s+eligible\s+to\s+work)\b)/gi, '$1\nEmployment Terms: $2');
  const lines = normalizedJdText.split(/\r?\n/);
  const requiredLines = [];
  const preferredLines = [];
  let inRequirementsBlock = false;
  let inPreferredBlock = false;

  const pushTargetLine = (lineText) => {
    const cleanLine = stripLeadingListMarker(stripBoldMarkers(lineText)).trim();
    if (!cleanLine || SCRAPED_UI_CHROME_RE.test(cleanLine) || METADATA_SKIP_PREFIX_RE.test(cleanLine)) {
      return;
    }
    const unwrapMatch = METADATA_UNWRAP_SKILL_PREFIX_RE.exec(cleanLine);
    const finalLine = unwrapMatch ? stripLeadingListMarker(unwrapMatch[1]).trim() : cleanLine;
    if (!finalLine || /^(?:none|n\/a|not applicable)$/i.test(finalLine)) return;
    if (inPreferredBlock || INLINE_PREFERRED_CUE_RE.test(finalLine)) preferredLines.push(finalLine);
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
      if (inline && (/[;,、，；()]/.test(inline) || QUALIFICATION_SENTENCE_CUE_RE.test(inline))) {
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
    if (STRUCTURAL_BOILERPLATE_CLOSE_RE.test(cleanRaw)) {
      inRequirementsBlock = false;
      inPreferredBlock = false;
      continue;
    }

    if (/^(?:post-secondary\s+education|bachelor(?:'s)?|master(?:'s)?|phd|doctorate|university\s+degree|college\s+diploma)\s+(?:in|or)\b/i.test(cleanRaw) &&
      !/\b(?:RN|LPN|CPA|CFA|PMP|PE|P\.Eng|OSHA|BLS|ACLS|PALS|CNA)\b/.test(cleanRaw)) {
      continue;
    }

    const bulletMatch = BULLET_LINE_RE.exec(rawLine);
    if (bulletMatch) {
      pushTargetLine(bulletMatch[1].trim());
      continue;
    }

    // Paragraph-safe continuation: <p>-formatted JDs separate every requirement with blank lines (\n\n).
    // Keep block active until an explicit NON_REQUIREMENT_HEADER_RE or STRUCTURAL_BOILERPLATE_CLOSE_RE closes it.
    pushTargetLine(rawLine.trim());
  }

  // Fallback if no explicit requirement lines found: extract bullet lines and un-bulleted qualification sentences across non-blocked JD sections
  if (requiredLines.length === 0) {
    let blockedSection = false;
    for (const rawLine of lines) {
      const cleanLine = stripBoldMarkers(rawLine).trim();
      if (!cleanLine || SCRAPED_UI_CHROME_RE.test(cleanLine)) continue;
      if (METADATA_SKIP_PREFIX_RE.test(cleanLine) || NON_REQUIREMENT_HEADER_RE.test(cleanLine) || STRUCTURAL_BOILERPLATE_CLOSE_RE.test(cleanLine)) {
        blockedSection = true;
        continue;
      }
      if (/^#{1,6}\s/.test(rawLine) || REQUIREMENT_HEADER_RE.test(cleanLine)) {
        blockedSection = false;
      }
      if (blockedSection) continue;
      const bulletMatch = BULLET_LINE_RE.exec(rawLine);
      if (bulletMatch) {
        const candidateLine = bulletMatch[1].trim();
        if (!requiredLines.includes(candidateLine) && !preferredLines.includes(candidateLine)) {
          pushTargetLine(candidateLine);
        }
        continue;
      }
      if (QUALIFICATION_SENTENCE_CUE_RE.test(cleanLine)) {
        const protectedSentences = cleanLine
          .replace(/\be\.g\./gi, 'e__DOT__g__DOT__')
          .replace(/\bi\.e\./gi, 'i__DOT__e__DOT__')
          .replace(/\b([A-Za-z0-9]+)\.(js|ts|net)\b/gi, '$1__DOT__$2')
          .replace(/\b(P)\.Eng\b/gi, '$1__DOT__Eng')
          .split(/\.\s+/)
          .map(s => s.replace(/__DOT__/g, '.').trim())
          .filter(Boolean);
        for (const sent of protectedSentences) {
          if (QUALIFICATION_SENTENCE_CUE_RE.test(sent) && !STRUCTURAL_BOILERPLATE_CLOSE_RE.test(sent)) {
            if (!requiredLines.includes(sent) && !preferredLines.includes(sent)) {
              pushTargetLine(sent);
            }
          }
        }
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
      respLines.push(stripLeadingListMarker(bulletMatch[1]).trim());
    } else {
      respLines.push(stripLeadingListMarker(rawLine).trim());
    }
  }

  return respLines;
}

// Evaluative qualification descriptors, seniority/proficiency tiers, or constraint attributes
const EVALUATIVE_STATUS_PATTERN = /^(?:in[- ]depth(?:\s+knowledge)?|mandatory|required|essential|preferred|desirable|expert(?:\s+level)?|advanced|intermediate|basic|familiarity|asset|level\s+\d+|\d+\+?\s*(?:years?|yrs?)(?:\s+experience)?|a\s+plus|nice\s+to\s+have|must\s+have|skills?|experience)$/i;

const EVALUATIVE_PREFIX_PATTERN = /^(?:(?:(?:candidates?|applicants?|you)\s+(?:must|should|will)\s+(?:have|possess|hold|bring)(?:\s+an?)?|(?:must|should)\s+(?:have|possess|hold)(?:\s+an?)?|certif(?:ication|ied)\s+(?:in|with|for)|licen[cs](?:e|ed)\s+(?:in|as|for)|expertise\s+(?:in|with)|background\s+in|proficien(?:cy|t)\s+(?:in|with)|hands[- ]on\s+(?:proficien(?:cy|t)\s+(?:in|with)|experience\s+(?:in|with|using)?|knowledge\s+of)?|knowledge\s+of|experience\s+(?:in|with|using)|familiarity\s+with|understanding\s+of|exposure\s+to|demonstrated\s+ability\s+(?:in|to)|(?:solid|strong|advanced|basic|in[- ]depth|deep|working)\s+(?:knowledge\s+of|understanding\s+of|experience\s+(?:in|with|using)?|familiarity\s+with|proficien(?:cy|t)\s+(?:in|with)|expertise\s+(?:in|with)))\s+)+/i;

const EVALUATIVE_SUFFIX_PATTERN = /[\s\-_:]+(?:in[- ]depth(?:\s+knowledge)?|mandatory|required|essential|preferred|desirable|expert(?:\s+level)?|advanced|intermediate|basic|familiarity|asset|level\s+\d+|\d+\+?\s*(?:years?|yrs?)(?:\s+experience)?|a\s+plus|nice\s+to\s+have|must\s+have|skills?|experience)$/i;

const PROTECTED_ATOMIC_COMPOUNDS_RE = /^(?:ci\/cd|ui\/ux|ux\/ui|m&a|p&l|r&d|pl\/sql|pl\/i|pl\/1|t-sql|tcp\/ip|a\/b(?:\s+testing)?|s\/4hana|sap\s+s\/4hana|r\/3|sap\s+r\/3|s&op|q&a|f&b|etl\/elt|html\/css|html5\/css3|c\/c\+\+|\.net\/c#|ob\/gyn|ap\/ar|fp&a|aml\/kyc|gmp\/glp|gcp\/ich|qa\/qc|qa\/uat|cad\/avl|i\/o|z\/os|os\/2|as\/400|http\/2|http\/3|med\/surg|medical\/surgical|lockout\/tagout|labor\/delivery|labour\/delivery|obstetrics\/gyn(?:aecology|ecology)|h(?:aem|em)atology\/oncology|payable\/receivable|shipping\/receiving|import\/export|heating\/cooling|loading\/unloading|landlord\/tenant|object[- ]oriented|data structures & algorithms|health & safety|research & development|mergers & acquisitions|accounts payable & receivable|risk & compliance|supply chain & logistics|corrective and preventive action|heating,? ventilation,? and air conditioning|financial planning and analysis|sales and operations planning|environment,? health,? and safety)$/i;
const EVALUATIVE_COLON_PREFIX_RE = /^(?:bonus|preferred|required|plus|must[- ]have|nice[- ]to[- ]have|optional|desired|skills?|tools?|technologies|computer\s+and\s+(?:technology|technical|clinical)\s+knowledge|certificates?,?\s*licen[cs]es?(?:\s*,\s*memberships)?(?:\s*(?:and|or)\s*courses)?)\s*[:：]\s*/i;
const DURATION_PREFIX_RE = /^\d+\+?\s*(?:to\s*\d+\+?\s*)?(?:years?|yrs?|months?)\s+(?:of\s+)?(?:experience\s+(?:with|in|using)\s+|development\s+(?:experience\s+)?(?:with|in)\s+)?/i;
const INLINE_ASSET_CLAUSE_SUFFIX_RE = /\s+(?:experience\s+)?(?:would\s+be\s+an?\s+asset|is\s+an?\s+asset|are\s+an?\s+asset|considered\s+an?\s+asset|is\s+preferred|are\s+preferred|is\s+required|are\s+required|is\s+desirable|is\s+a\s+(?:plus|bonus)|would\s+be\s+beneficial)\b.*$/i;

const CATEGORY_WRAPPER_HEAD_NOUNS = new Set([
  'language', 'languages', 'platform', 'platforms', 'service', 'services', 'system', 'systems',
  'standard', 'standards', 'tool', 'tools', 'technology', 'technologies', 'framework', 'frameworks',
  'library', 'libraries', 'database', 'databases', 'db', 'dbs', 'environment', 'environments',
  'application', 'applications', 'software', 'solution', 'solutions', 'methodology', 'methodologies',
  'protocol', 'protocols', 'suite', 'suites', 'package', 'packages', 'product', 'products',
  'equipment', 'instrument', 'instruments', 'modality', 'modalities', 'provider', 'providers',
  'vendor', 'vendors', 'utility', 'utilities', 'stack', 'stacks', 'server', 'servers',
  'repository', 'repositories', 'practice', 'practices', 'process', 'processes', 'concept', 'concepts',
  'technique', 'techniques', 'skill', 'skills', 'knowledge', 'experience', 'infrastructure',
  'component', 'components', 'control', 'controls', 'regulation', 'regulations', 'code', 'codes'
]);

/**
 * Repairs malformed adjacent scraped parentheses (e.g. "SOAP)DB (Oracle" -> "SOAP, DB (Oracle").
 */
function repairAdjacentParentheses(str) {
  return String(str || '')
    .replace(/(\([^()\n]{2,}\))(?=[A-Za-z0-9+#.])/g, '$1, ')
    .replace(/^([^(\n]*?[A-Za-z0-9+#]{2,})\)(?=[A-Za-z0-9+#.])/g, '$1, ');
}

/**
 * Collapses slash-paired base/version variants ("HTML/HTML5" -> "HTML5", "CSS/CSS3" -> "CSS3", "OAuth/OAuth2" -> "OAuth2").
 */
function collapseSlashVersionPair(str) {
  const s = String(str || '').trim();
  const fwd = s.match(/^([A-Za-z][A-Za-z0-9+.#-]{1,15})\s*\/\s*(\1\s*v?\d+(?:\.\d+)?)$/i);
  if (fwd) return fwd[2].trim();
  const rev = s.match(/^(([A-Za-z][A-Za-z0-9+.#-]{1,15})\s*v?\d+(?:\.\d+)?)\s*\/\s*\2$/i);
  if (rev) return rev[1].trim();
  return s;
}

/**
 * Protects true atomic slash-acronyms & domain pairs while collapsing version-slash variants before delimiter splitting.
 */
function protectAtomicSlashAndCompounds(str) {
  return String(str || '')
    .replace(/\b(Heating,?\s*Ventilation,?\s+and\s+Air\s+Conditioning|Environment,?\s*Health,?\s+and\s+Safety|Corrective\s+and\s+Preventive\s+Action|Financial\s+Planning\s+and\s+Analysis|Sales\s+and\s+Operations\s+Planning)\b/gi, (m) =>
      m.replace(/,/g, '__COMMA__').replace(/\band\b/gi, '__AND__')
    )
    .replace(/\b([A-Za-z][A-Za-z0-9+.#-]{1,15})\/(\1\d+(?:\.\d+)?)\b/gi, '$2')
    .replace(/\b(([A-Za-z][A-Za-z0-9+.#-]{1,15})\d+(?:\.\d+)?)\/\2\b/gi, '$1')
    .replace(/\b(Lockout|Med|Medical|Labor|Labour|Obstetrics|Ha?ematology|Payable|Shipping|Import|Heating|Loading|Landlord)\/(Tagout|Surg|Surgical|Delivery|Gyn(?:aecology|ecology)|Oncology|Receivable|Receiving|Export|Cooling|Unloading|Tenant)\b/gi, '$1__SLASH__$2')
    .replace(/\b(CI\/CD|PL\/SQL|PL\/I|PL\/1|TCP\/IP|UI\/UX|UX\/UI|AML\/KYC|QA\/QC|QA\/UAT|OB\/GYN|AP\/AR|GMP\/GLP|GCP\/ICH|CAD\/AVL|ETL\/ELT|HTML5?\/CSS3?|I\/O|z\/OS|OS\/2|AS\/400|HTTP\/[23]|S\/4HANA|R\/3)\b/gi, (m) =>
      m.replace(/\//g, '__SLASH__')
    )
    .replace(/(^|[^A-Za-z0-9])(C\/C\+\+|\.NET\/C#|A\/B(?:\s+Testing)?|C\/C)(?=$|[^A-Za-z0-9+])/gi, (m, p1, p2) =>
      p1 + p2.replace(/\//g, '__SLASH__')
    );
}

/**
 * Determines whether a noun phrase immediately preceding `(Item 1, Item 2, ...)` is a
 * generic category wrapper ("Internet programming languages", "database platforms", "DB", "cloud services")
 * rather than a concrete canonical competency ("EHR", "CMS", "AWS", "US GAAP", "CI/CD").
 */
function isGenericCategoryWrapperPhrase(rawWrapper) {
  let clean = stripLeadingListMarker(String(rawWrapper || '')).trim();
  if (!clean) return true;
  clean = clean.replace(EVALUATIVE_COLON_PREFIX_RE, '').replace(DURATION_PREFIX_RE, '').replace(EVALUATIVE_PREFIX_PATTERN, '').trim();
  clean = clean.replace(/^(?:various|modern|enterprise|relational|common|popular|standard|core|key|primary|major|multiple|relevant|related|clinical|financial|cloud|web|internet|frontend|front-end|backend|back-end|mobile|data|business|accounting|engineering|industrial)\s+/i, '').trim();
  if (!clean) return true;
  const lowerFull = stripLeadingListMarker(String(rawWrapper || '')).replace(EVALUATIVE_PREFIX_PATTERN, '').trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(CANONICAL_ALIASES, lowerFull)) {
    return false;
  }
  if (/^[A-Z0-9+#./-]{2,6}$/.test(clean) && !/^(?:DB|DBS|IT|IS|OS|SW|HW)$/i.test(clean)) {
    return false;
  }
  const words = clean.toLowerCase().split(/\s+/).filter(Boolean);
  const lastWord = words[words.length - 1] || '';
  return CATEGORY_WRAPPER_HEAD_NOUNS.has(lastWord);
}

/**
 * Universal Syntactic Status & Evaluative Qualifier Deconstruction.
 * Algorithmic deconstruction of job posting qualification phrases into pure nominal head entities
 * and auxiliary constraint attributes across any industry worldwide.
 */
function canonicalizeCompetencyString(rawTerm) {
  if (!rawTerm || typeof rawTerm !== 'string') return '';
  let term = repairAdjacentParentheses(stripLeadingListMarker(rawTerm)).trim();
  if (!term) return '';

  // 0. Strip evaluative colon prefixes (e.g. "Bonus: experience with React", "Required: SQL")
  if (EVALUATIVE_COLON_PREFIX_RE.test(term)) {
    term = term.replace(EVALUATIVE_COLON_PREFIX_RE, '').trim();
    if (!term) return '';
  }

  // Collapse slash-paired base/version variants ("HTML/HTML5" -> "HTML5", "CSS/CSS3" -> "CSS3")
  term = collapseSlashVersionPair(term);

  // Strip trailing inline asset/preference clauses ("Content Management System experience would be an asset" -> "Content Management System")
  if (INLINE_ASSET_CLAUSE_SUFFIX_RE.test(term)) {
    term = term.replace(INLINE_ASSET_CLAUSE_SUFFIX_RE, '').trim();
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

  // 1. Unfold parenthetical enumerations e.g. "BI Tools (Looker, Tableau, Power BI)" or "DB (Oracle)" or "EHR (Epic, Cerner)"
  const parenEnumMatch = term.match(/^(.*?)\s*\(([^)]+)\)$/);
  if (parenEnumMatch) {
    const head = parenEnumMatch[1].trim();
    const innerRaw = parenEnumMatch[2].trim();
    const inner = innerRaw.replace(/^(?:e\.g\.|i\.e\.|such\s+as|including|specifically|for\s+example|like)\s*[,:]?\s*/i, '').trim();

    if (EVALUATIVE_STATUS_PATTERN.test(innerRaw) || /^(?:bonus|optional|required|preferred|plus|asset)$/i.test(innerRaw)) {
      term = head;
    } else {
      const protectedInner = protectAtomicSlashAndCompounds(inner);
      if (/[;,/]|(?:\s+and\s+)|\s+or\s+/i.test(protectedInner)) {
        const items = protectedInner.split(/[,;/]|(?:\s+and\s+)|\s+or\s+/i)
          .map(s => s.replace(/__SLASH__/g, '/').replace(/__COMMA__/g, ',').replace(/__AND__/g, 'and'))
          .map(s => canonicalizeCompetencyString(s))
          .flat()
          .filter(s => typeof s === 'string' && s.length >= 2);
        if (items.length > 0) {
          if (head && !isGenericCategoryWrapperPhrase(head)) {
            const headClean = canonicalizeCompetencyString(head);
            const headArr = (Array.isArray(headClean) ? headClean : [headClean]).filter(Boolean);
            return [...headArr, ...items];
          }
          return items;
        }
      } else if (inner && isGenericCategoryWrapperPhrase(head)) {
        return canonicalizeCompetencyString(inner);
      } else if (inner && head) {
        const headAlias = canonicalizeSkillAlias(head);
        const innerAlias = canonicalizeSkillAlias(inner);
        if (headAlias.toLowerCase() === innerAlias.toLowerCase()) {
          term = headAlias;
        }
      }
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

  // 4.5. Universal unwrap: "Tool for <prose domain>" -> "Tool", "Active RN licensure" / "BLS certification" / "CPA designation" -> "RN" / "BLS" / "CPA"
  term = term.replace(/^(?:active|valid|current|unrestricted)\s+([A-Z][A-Z0-9.]{1,8})\s+(?:licen[cs]es?|licensure|certifications?|designations?|registrations?)$/i, (_m, cred) =>
    /^[A-Z][A-Z0-9.]{1,8}$/.test(cred) ? cred : _m
  ).trim();
  term = term.replace(/^([A-Z][A-Z0-9+.#/-]{1,9})\s+(?:certifications?|licen[cs]es?|licensure|designations?|registrations?|credentials?)$/, (_m, cred) =>
    /^[A-Z][A-Z0-9+.#/-]{1,9}$/.test(cred) ? cred : _m
  ).trim();
  term = term.replace(/^([A-Z0-9+.#/-]{2,15}|[A-Z][a-zA-Z0-9+.#/-]{2,20})\s+for\s+[a-z][a-z\s-]{2,30}$/i, '$1').trim();
  term = term.replace(/^([A-Z0-9+.#/-]{2,12})\s+(?:processes|concepts|tools|technologies|techniques|systems|platforms)$/i, '$1').trim();

  // 5. Syntactic Suffix Deconstruction: "US GAAP - In-depth Knowledge" -> "US GAAP"
  term = term.replace(EVALUATIVE_SUFFIX_PATTERN, '').trim();
  if (INLINE_ASSET_CLAUSE_SUFFIX_RE.test(term)) {
    term = term.replace(INLINE_ASSET_CLAUSE_SUFFIX_RE, '').trim();
  }
  term = collapseSlashVersionPair(term);

  // 5.5. Universal Boolean & Non-Atomic Slash Compound Splitter (e.g. "Spring Boot & Node", "Oracle and MS SQL", "GAAP/IFRS", "React / TypeScript")
  if (!PROTECTED_ATOMIC_COMPOUNDS_RE.test(term)) {
    const protBool = protectAtomicSlashAndCompounds(term);
    if (/\s+(?:&|and|or|and\/or)\s+/i.test(protBool) || /\//.test(protBool)) {
      const parts = protBool.split(/\s+(?:&|and|or|and\/or)\s+|\s*\/\s*/i)
        .map(s => s.replace(/__SLASH__/g, '/').replace(/__COMMA__/g, ',').replace(/__AND__/g, 'and'))
        .map(s => s.replace(/^[•\-–—*#.,:;&/+\\]+|[•\-–—*#.,:;&/+\\]+$/g, '').trim())
        .filter(s => s.length >= 2);
      if (parts.length >= 2 && parts.length <= 6 && parts.every(p => p.split(/\s+/).length <= 4)) {
        return parts.map(p => canonicalizeCompetencyString(p)).flat().filter(Boolean);
      }
    }
  }

  // 6. Clean dangling edge delimiters (preserving balanced parentheses)
  term = stripLeadingListMarker(term).replace(/^[•\-–—*#.,:;&/+\\]+|[•\-–—*#.,:;&/+\\]+$/g, '').trim();

  return term;
}

/**
 * Unfolds `<Wrapper> (Item 1, Item 2, ...)` and inline `specifically / such as / including / e.g.` exemplar clauses
 * BEFORE sentence comma-splitting so parenthetical lists never shatter on internal commas and generic category wrappers
 * ("Internet programming languages", "database platforms", "DB") are cleanly discarded.
 */
function unfoldParentheticalsAndExemplarsBeforeCommaSplit(rawLine) {
  let workLine = repairAdjacentParentheses(stripLeadingListMarker(rawLine));
  const unfoldedItems = [];

  // 1. Unfold balanced parenthetical clauses `Wrapper (Inner)`
  workLine = workLine.replace(/([^,;:\n()]{0,70}?)\s*\(([^()\n]{1,260})\)/g, (fullMatch, beforeRaw, innerRaw) => {
    const before = String(beforeRaw || '').trim();
    const innerTrim = String(innerRaw || '').trim();
    if (!innerTrim) return before;

    // Evaluative qualifier parenthetical e.g. "(5+ years)", "(Mandatory)", "(Asset)" -> strip parens, keep head
    if (EVALUATIVE_STATUS_PATTERN.test(innerTrim) || /^(?:bonus|optional|required|preferred|plus|asset)s?$/i.test(innerTrim)) {
      return before;
    }
    // Protected benefit token 401(k) / 403(b) or plural marker (s)
    if (/^[ksb]$/i.test(innerTrim)) {
      return fullMatch;
    }

    const innerClean = innerTrim.replace(/^(?:e\.g\.|i\.e\.|such\s+as|including|specifically|for\s+example|like)\s*[,:]?\s*/i, '').trim();
    const protInner = protectAtomicSlashAndCompounds(innerClean);
    const innerParts = protInner
      .split(/[,;/•|]|\s+\b(?:and|or|and\/or|as\s+well\s+as)\b\s+/i)
      .map(s => s.replace(/__SLASH__/g, '/').replace(/__COMMA__/g, ',').replace(/__AND__/g, 'and').trim())
      .filter(Boolean);

    // Isolate the local noun phrase right after prepositions like "of / with / in / using / across"
    const prepSplit = before.split(/\b(?:understanding\s+of|knowledge\s+of|experience\s+(?:with|in|using)|proficiency\s+(?:in|with)|proficient\s+(?:in|with)|familiarity\s+with|expertise\s+(?:in|with)|working\s+with|such\s+as|including|across|using|with|of|in)\s+/i);
    const localHead = (prepSplit[prepSplit.length - 1] || '').trim();
    const prefixContext = before
      .slice(0, Math.max(0, before.length - localHead.length))
      .replace(/\s+\b(?:(?:strong|solid|deep|working|hands[- ]on)\s+)?(?:understanding\s+of|knowledge\s+of|experience\s+(?:with|in|using)|proficiency\s+(?:in|with)|proficient\s+(?:in|with)|familiarity\s+with|expertise\s+(?:in|with)|working\s+with|such\s+as|including|across|using|with|of|in)\s*$/i, '')
      .trim();

    if (innerParts.length >= 2) {
      unfoldedItems.push(...innerParts);
      if (localHead && !isGenericCategoryWrapperPhrase(localHead)) {
        unfoldedItems.push(localHead);
      }
      return prefixContext ? `${prefixContext} ; ` : ' ; ';
    }

    // Single-item parenthetical: e.g. "DB (Oracle)", "Electronic Health Records (EHR)", "CRRT (Continuous Renal Replacement Therapy)"
    const singleInner = innerParts[0] || innerClean;
    if (!localHead || isGenericCategoryWrapperPhrase(localHead)) {
      unfoldedItems.push(singleInner);
      return prefixContext ? `${prefixContext} ; ` : ' ; ';
    }

    const headAlias = canonicalizeSkillAlias(localHead);
    const innerAlias = canonicalizeSkillAlias(singleInner);
    if (headAlias && innerAlias && headAlias.toLowerCase() === innerAlias.toLowerCase()) {
      unfoldedItems.push(headAlias);
      return prefixContext ? `${prefixContext} ; ` : ' ; ';
    }
    // Acronym + Expansion pair e.g. "CRRT (Continuous Renal Replacement Therapy)"
    if (/^[A-Z0-9/-]{2,6}$/.test(localHead) && singleInner.split(/\s+/).length >= 2) {
      unfoldedItems.push(localHead);
      return prefixContext ? `${prefixContext} ; ` : ' ; ';
    }
    if (/^[A-Z0-9/-]{2,6}$/.test(singleInner) && localHead.split(/\s+/).length >= 2) {
      unfoldedItems.push(singleInner);
      return prefixContext ? `${prefixContext} ; ` : ' ; ';
    }

    unfoldedItems.push(localHead, singleInner);
    return prefixContext ? `${prefixContext} ; ` : ' ; ';
  });

  // 2. Unfold inline syntactic exemplar clauses ("specifically Adobe Experience Manager", "such as AutoCAD, Revit, and Civil 3D")
  workLine = workLine.replace(/[,:]?\s*\b(?:specifically|such\s+as|including|e\.g\.|i\.e\.|for\s+example)\s*[,:]?\s*([^.;\n()]+)/gi, (_m, tail) => {
    const protTail = protectAtomicSlashAndCompounds(String(tail || '').trim());
    const parts = protTail
      .split(/[,;/•|]|\s+\b(?:and|or|and\/or|as\s+well\s+as)\b\s+/i)
      .map(s => s.replace(/__SLASH__/g, '/').replace(/__COMMA__/g, ',').replace(/__AND__/g, 'and').trim())
      .map(s => s.replace(/\b(?:etc|and\/or)\.?$/i, '').replace(INLINE_ASSET_CLAUSE_SUFFIX_RE, '').trim())
      .filter(Boolean);
    unfoldedItems.push(...parts);
    return ' ; ';
  });

  return { workLine, unfoldedItems };
}

/**
 * Extracts candidate skill tokens and clean phrases from requirement lines.
 */
function extractSkillCandidatesFromLines(lines, options = {}, profile = {}) {
  const extracted = new Set();
  const independentSingleWordSet = new Set();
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

  const tryRegisterSegmentCandidate = (rawSeg, markIndependent = true) => {
    let trimmed = stripLeadingListMarker(String(rawSeg || ''))
      .replace(/^[•\-–—*#.,:;()&/+\\]+|[•\-–—*#.,:;()&/+\\]+$/g, '')
      .trim();
    trimmed = trimmed.replace(/\b(?:etc|and\/or)\.?$/i, '').replace(INLINE_ASSET_CLAUSE_SUFFIX_RE, '').trim();
    if (!trimmed || trimmed.length < 2 || trimmed.length > 55) return;

    const canonicalResult = canonicalizeCompetencyString(trimmed);
    const candidates = Array.isArray(canonicalResult) ? canonicalResult : [canonicalResult];
    for (const cand of candidates) {
      const maxWords = PROTECTED_ATOMIC_COMPOUNDS_RE.test(cand) ? 6 : 4;
      if (!cand || cand.length < 2 || cand.length > 48 || cand.split(/\s+/).length > maxWords) continue;
      if (isStandaloneAllowed(cand) && isLegitimateCompetency(cand, { ...options, targetRole }, profile)) {
        extracted.add(cand);
        if (markIndependent && !cand.includes(' ') && !cand.includes('/')) {
          const canonSingle = canonicalizeSkillAlias(cand);
          if (canonSingle) independentSingleWordSet.add(canonSingle.toLowerCase());
        }
      }
    }
  };

  for (const rawLine of lines) {
    // Split period-delimited list items while protecting abbreviations (e.g., i.e.) and dotted names (Node.js, ASP.NET, P.Eng)
    const subLines = String(rawLine || '')
      .replace(/\be\.g\./gi, 'e__DOT__g__DOT__')
      .replace(/\bi\.e\./gi, 'i__DOT__e__DOT__')
      .replace(/\betc\./gi, 'etc__DOT__')
      .replace(/\b([A-Za-z0-9]+)\.(js|ts|py|io|net)\b/gi, '$1__DOT__$2')
      .replace(/\b(ASP|VB)\.NET\b/gi, '$1__DOT__NET')
      .replace(/\b(P)\.Eng\b/gi, '$1__DOT__Eng')
      .replace(/\b(Ph)\.D\b/gi, '$1__DOT__D')
      .replace(/\b([BM])\.S(c|N)?\b/gi, '$1__DOT__S$2')
      .replace(/\b(?:Equal\s+Opportunity\s+Employer|401\(k\)|403\(b\)|NHS\s+pension|Pension(?:\s+(?:plan|scheme))?|Holiday\s+allowance|Annual\s+leave|medical\/dental\/vision|paid\s+parental\s+leave|shift\s+allowance|tool\s+stipend|Superannuation|salary\s+packaging|RRSP(?:\s+matching)?|WSIB|Urlaubstage|13(?:\.|th)\s*(?:month|monatsgehalt)(?:\s+salary)?|Tarifvertrag|mutuelle|EPF|CPF(?:\s+contribution)?|Gratuity|Annual\s+Wage\s+Supplement|Flight\s+allowance|Visa\s+sponsorship|Vale[- ]refei[cç][aã]o|FGTS|Tuition\s+reimbursement|Sign[- ]on\s+bonus|lift\s+up\s+to\s+\d+\s*(?:lbs?|kg))\b.*$/i, '')
      .split(/\.\s+|\.(?=[A-Z])/)
      .map(s => s.replace(/__DOT__/g, '.').trim())
      .filter(Boolean);

    for (const rawSubLine of subLines) {
      // 0. Unfold parenthetical lists & syntactic exemplar clauses BEFORE comma-splitting
      const { workLine, unfoldedItems } = unfoldParentheticalsAndExemplarsBeforeCommaSplit(rawSubLine);
      const lineMultiWordPhrases = [];

      for (const item of unfoldedItems) {
        tryRegisterSegmentCandidate(item, true);
      }

      // 1. Split remaining line on commas, semicolons, non-atomic slashes, "and", "or", etc.
      const protectedLine = protectAtomicSlashAndCompounds(workLine);
      const segments = protectedLine.split(/[,;/•|]|\s+\b(?:and|or|and\/or|via|mainly|such as|including|specifically)\b\s+/i)
        .map(s => s.replace(/__SLASH__/g, '/').replace(/__COMMA__/g, ',').replace(/__AND__/g, 'and'));
      for (const seg of segments) {
        tryRegisterSegmentCandidate(seg, true);
      }

      // 1b. Extract multi-word compound phrases from remaining prose (e.g. "Data Analysis", "Patient Care", "Financial Modeling")
      let cm;
      COMPOUND_SKILL_RE.lastIndex = 0;
      while ((cm = COMPOUND_SKILL_RE.exec(workLine)) !== null) {
        const phrase = cm[1].trim();
        const canonicalResult = canonicalizeCompetencyString(phrase);
        const candidates = Array.isArray(canonicalResult) ? canonicalResult : [canonicalResult];
        for (const cand of candidates) {
          if (!cand || cand.length < 2 || cand.length > 42 || cand.split(/\s+/).length > 4) continue;
          if (isStandaloneAllowed(cand) && isLegitimateCompetency(cand, { ...options, targetRole }, profile)) {
            extracted.add(cand);
            if (cand.includes(' ')) lineMultiWordPhrases.push(cand);
          }
        }
      }

      for (const ex of extracted) {
        if (ex.includes(' ')) lineMultiWordPhrases.push(ex);
      }

      // Mask already-extracted multi-word spans on workLine so SKILL_TOKEN_RE does not harvest sub-tokens ("Spring" from "Spring Boot", "Adobe" from "Adobe Experience Manager")
      let maskedProse = workLine;
      for (const mw of lineMultiWordPhrases) {
        const escMw = mw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        maskedProse = maskedProse.replace(new RegExp(`\\b${escMw}\\b`, 'gi'), ' ');
      }
      const isProseSentence = workLine.trim().split(/\s+/).filter(Boolean).length >= 4;

      // 2. Gated SKILL_TOKEN_RE fallback for prose sentences: require structural competency signals
      let m;
      SKILL_TOKEN_RE.lastIndex = 0;
      while ((m = SKILL_TOKEN_RE.exec(maskedProse)) !== null) {
        const tok = m[1].trim();
        const prevCh = m.index > 0 ? maskedProse[m.index - 1] : '';
        const nextCh = maskedProse[m.index + tok.length] || '';
        // Skip hyphenated fragments and apostrophe contractions ("Don't" -> reject "Don")
        if (prevCh === '-' || nextCh === '-' || nextCh === '\'' || nextCh === '’' || prevCh === '\'' || prevCh === '’') {
          continue;
        }
        if (MORPHOLOGICAL_BOUND_PREFIXES.has(tok.toLowerCase())) {
          continue;
        }
        if (tok.length <= 1 || REQUIREMENT_STOPWORDS.has(tok.toLowerCase())) {
          continue;
        }

        if (isProseSentence) {
          const isUpperAcronym = /^[A-Z0-9]{2,10}$/.test(tok) && /[A-Z]/.test(tok) && !/^(?:AA|AAA|II|III|IV|VI|VII|VIII|AM|PM|TBD|TBA)$/.test(tok);
          const hasPunctOrVersion = /[a-z][A-Z]|[+#]|\.[A-Za-z]{1,4}|[A-Za-z]\d/.test(tok);
          const isKnownSkill = isVerifiedCanonicalOrTaxonomySkill(tok) || isExplicitProfileSkill(tok.toLowerCase(), profile);
          if (!isUpperAcronym && !hasPunctOrVersion && !isKnownSkill) {
            continue;
          }
        }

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

  // Canonicalize exact spelling aliases, reject sentence prose, and suppress non-sibling constituent sub-tokens
  const rawList = [];
  const seenCanon = new Set();
  for (const item of extracted) {
    const canon = canonicalizeSkillAlias(item);
    if (!canon || isProseClauseNoise(canon)) continue;
    if (!isLegitimateCompetency(canon, { ...options, targetRole }, profile)) continue;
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
    // Sibling-safe rule: preserve independently enumerated canonical/taxonomy competencies (e.g. "Spring" + "Spring Boot", "SQL" + "PL/SQL")
    if (independentSingleWordSet.has(lowerTok) && isVerifiedCanonicalOrTaxonomySkill(tok)) {
      return true;
    }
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

// Universal mandatory world-language patterns (strictly requires mandatory/fluent/bilingual/C1-C2/JLPT N1-N2 context and excludes optional/asset phrasing)
const OPTIONAL_LANG_CONTEXT_RE = /\b(?:nice[- ]to[- ]have|optional|not\s+required|is\s+a\s+(?:plus|bonus|asset)|an?\s+asset|preferred|desirable|advantageous|helpful)\b/i;
const WORLD_LANGUAGE_SPECS = [
  { canonical: 'French', aliases: ['french', 'fran[çc]ais'], rx: /\b(?:french|fran[çc]ais)\b/i },
  { canonical: 'German', aliases: ['german', 'deutsch'], rx: /\b(?:german|deutsch)\b/i },
  { canonical: 'Spanish', aliases: ['spanish', 'espa[ñn]ol'], rx: /\b(?:spanish|espa[ñn]ol)\b/i },
  { canonical: 'Japanese', aliases: ['japanese', 'nihongo', 'jlpt'], rx: /\b(?:japanese|jlpt\s*n[12])\b/i },
  { canonical: 'Mandarin', aliases: ['mandarin', 'chinese'], rx: /\b(?:mandarin)\b/i },
  { canonical: 'Cantonese', aliases: ['cantonese'], rx: /\b(?:cantonese)\b/i },
  { canonical: 'Dutch', aliases: ['dutch', 'nederlands'], rx: /\b(?:dutch|nederlands)\b/i },
  { canonical: 'Portuguese', aliases: ['portuguese', 'portugu[êe]s'], rx: /\b(?:portuguese|portugu[êe]s)\b/i },
  { canonical: 'Arabic', aliases: ['arabic'], rx: /\b(?:arabic)\b/i },
  { canonical: 'Korean', aliases: ['korean', 'topik'], rx: /\b(?:korean)\b/i },
  { canonical: 'Italian', aliases: ['italian', 'italiano'], rx: /\b(?:italian|italiano)\b/i },
  { canonical: 'Swedish', aliases: ['swedish', 'svenska'], rx: /\b(?:swedish|svenska)\b/i }
];

const MANDATORY_LANG_MARKER_RE = /\b(?:mandatory|must\s+(?:speak|be\s+fluent|have\s+fluency)|fluent\s+in|fluency\s+in|native[- ]level|bilingual\s*\(?[^)\n]{0,35}|required\s+language|language\s*:\s*bilingual|flie[ßs]end|verhandlungssicher|courant|bilingue|imprescindible|c[12]\s+(?:level|proficiency)|jlpt\s*n[12]|essential)\b/i;

/**
 * Detects explicitly mandatory spoken/written languages in a job description.
 * Ignores optional ("asset", "plus", "preferred", "nice to have") mentions.
 */
function detectMandatoryLanguages(jdText = '') {
  if (!jdText || typeof jdText !== 'string') return [];
  const found = [];
  const clauses = jdText.split(/[\r\n.!?;]+/);
  for (const rawClause of clauses) {
    const clause = rawClause.trim();
    if (!clause || clause.length > 260) continue;
    if (OPTIONAL_LANG_CONTEXT_RE.test(clause)) continue;
    for (const spec of WORLD_LANGUAGE_SPECS) {
      if (found.includes(spec.canonical)) continue;
      if (!spec.rx.test(clause)) continue;
      const explicitPair = new RegExp(
        `\\b(?:mandatory|fluent|fluency|native|bilingual|must\\s+speak|flie[ßs]end|verhandlungssicher|c[12]|jlpt\\s*n[12])[^.\\n]{0,45}${spec.rx.source}|${spec.rx.source}[^.\\n]{0,45}\\b(?:mandatory|required|essential|fluent|fluency|c[12]|jlpt\\s*n[12]|verhandlungssicher)\\b`,
        'i'
      );
      if (explicitPair.test(clause) || (MANDATORY_LANG_MARKER_RE.test(clause) && clause.length <= 120)) {
        found.push(spec.canonical);
      }
    }
  }
  return found;
}

/**
 * Checks whether mandatory JD languages conflict with the candidate's declared profile languages.
 * Only enforces veto when the candidate profile explicitly declares `languages` (zero false positives on legacy profiles).
 */
function checkMandatoryLanguageVeto(requiredLangs = [], candidateLangs = []) {
  if (!Array.isArray(requiredLangs) || requiredLangs.length === 0) {
    return { veto: false, missing: [] };
  }
  if (!Array.isArray(candidateLangs) || candidateLangs.length === 0) {
    return { veto: false, missing: [] };
  }
  const normalizedCandBlob = candidateLangs
    .map(l => typeof l === 'string' ? l : (l && (l.language || l.name) ? String(l.language || l.name) : ''))
    .join(' | ')
    .toLowerCase();
  if (!normalizedCandBlob.trim()) {
    return { veto: false, missing: [] };
  }

  const missing = [];
  for (const reqLang of requiredLangs) {
    const spec = WORLD_LANGUAGE_SPECS.find(s => s.canonical.toLowerCase() === String(reqLang).toLowerCase());
    const matched = spec
      ? spec.rx.test(normalizedCandBlob)
      : normalizedCandBlob.includes(String(reqLang).toLowerCase());
    if (!matched) missing.push(reqLang);
  }
  return { veto: missing.length > 0, missing };
}

/**
 * Extracts universal structured job requirements & metadata from full JD text across all professions:
 * responsibilities, required_skills, preferred_skills, min_years, education, certifications, mandatory_languages, work_mode.
 */
function extractStructuredJobRequirements(jdText = '', profileArg = {}, optionsArg = {}) {
  const text = String(jdText || '').trim();
  const roleReqs = extractRoleRequirements(text, profileArg, optionsArg);
  const rawRespLines = isolateResponsibilityLines(text);
  const responsibilities = rawRespLines
    .map(l => l.replace(/^\s*(?:[-*•]|\d{1,2}[.)])\s*/, '').trim())
    .filter(l => l.length >= 15 && l.length <= 220 && !SCRAPED_UI_CHROME_RE.test(l))
    .slice(0, 6);

  // Minimum years of experience (universal international phrasing)
  let minYears = null;
  const yearsMatches = [
    ...text.matchAll(/\b(?:minimum(?:\s+of)?|at\s+least|mindestens|au\s+moins)?\s*(\d{1,2})\s*(?:\+|\s*(?:to|–|-)\s*\d{1,2})?\s*(?:years?|yrs?|jahre|ans)\s+(?:of\s+)?(?:relevant\s+|professional\s+|clinical\s+|hands[- ]on\s+|practical\s+|industry\s+)?(?:experience|berufserfahrung|exp[ée]rience)\b/gi),
    ...text.matchAll(/\b(?:experience\s*[:：]\s*)(\d{1,2})\s*\+?\s*(?:years?|yrs?)\b/gi)
  ];
  for (const m of yearsMatches) {
    const n = parseInt(m[1], 10);
    if (!Number.isNaN(n) && n >= 1 && n <= 25) {
      minYears = minYears === null ? n : Math.min(minYears, n);
    }
  }

  // Universal education tier detection
  let education = null;
  if (/\b(?:ph\.?d\.?|doctorate|doctoral|md|pharm\.?d\.?|j\.?d\.?)\b/i.test(text)) education = 'Doctorate / Professional Degree';
  else if (/\b(?:master['’]?s|m\.?sc\.?|m\.?eng\.?|mba|m\.?s\.?\s+in|post[- ]graduate\s+degree)\b/i.test(text)) education = "Master's Degree";
  else if (/\b(?:bachelor['’]?s|b\.?sc\.?|b\.?eng\.?|b\.?a\.?\s+in|b\.?s\.?\s+in|bsn|undergraduate\s+degree|university\s+degree|four[- ]year\s+degree)\b/i.test(text)) education = "Bachelor's Degree";
  else if (/\b(?:associate['’]?s\s+degree|college\s+diploma|technical\s+diploma|vocational|red\s+seal|apprenticeship|trade\s+certificate)\b/i.test(text)) education = 'Diploma / Vocational / Trade Credential';

  // Universal regulated licenses & professional certifications mentioned in JD
  const certMatches = text.match(/\b(?:RN|LPN|RPN|NP|ACLS|BLS|PALS|CEN|CCRN|CPA|CFA|ACCA|CA|CMA|CIA|FRM|PMP|PRINCE2|CAPM|PE|P\.Eng\.?|FE|EIT|LEED\s+AP|Lean\s+Six\s+Sigma(?:\s+(?:Black|Green)\s+Belt)?|CISSP|CISM|CISA|CompTIA\s+Security\+|AWS\s+Certified[^,.\n]{0,35}|Azure\s+Certified[^,.\n]{0,35}|OSHA\s*(?:10|30)|Red\s+Seal|HACCP|SHRM-(?:CP|SCP)|PHR|SPHR)\b/g) || [];
  const certifications = Array.from(new Set(certMatches.map(c => c.trim()))).slice(0, 8);

  const mandatoryLanguages = detectMandatoryLanguages(text);

  let workMode = 'unspecified';
  try {
    const { classifyWorkMode } = require('./board-requests');
    workMode = classifyWorkMode(optionsArg.jobTitle || optionsArg.targetRole || '', optionsArg.location || '', text) || 'unspecified';
  } catch (_) { }

  return {
    responsibilities,
    required_skills: (roleReqs.requiredCandidates || []).slice(0, 18),
    preferred_skills: (roleReqs.preferredCandidates || []).slice(0, 12),
    min_years: minYears,
    education,
    certifications,
    mandatory_languages: mandatoryLanguages,
    work_mode: workMode
  };
}

/**
 * Formats extracted structured requirements into a compact, deterministic prompt block (< 1.2 KB).
 */
function formatExtractedRequirementsForPrompt(structured, jdCompleteness = 'full') {
  if (!structured || typeof structured !== 'object') return 'None extracted.';
  const lines = [`JD Completeness: ${jdCompleteness}`];
  if (structured.work_mode && structured.work_mode !== 'unspecified') {
    lines.push(`Detected Work Mode: ${structured.work_mode}`);
  }
  if (structured.min_years !== null && structured.min_years !== undefined) {
    lines.push(`Stated Minimum Experience: ${structured.min_years}+ years`);
  }
  if (structured.education) {
    lines.push(`Stated Education Credential: ${structured.education}`);
  }
  if (Array.isArray(structured.certifications) && structured.certifications.length > 0) {
    lines.push(`Licenses / Certifications: ${structured.certifications.join(', ')}`);
  }
  if (Array.isArray(structured.mandatory_languages) && structured.mandatory_languages.length > 0) {
    lines.push(`Mandatory Languages: ${structured.mandatory_languages.join(', ')}`);
  }
  if (Array.isArray(structured.required_skills) && structured.required_skills.length > 0) {
    lines.push(`Extracted Required Skills: ${structured.required_skills.join(', ')}`);
  }
  if (Array.isArray(structured.preferred_skills) && structured.preferred_skills.length > 0) {
    lines.push(`Extracted Preferred Skills: ${structured.preferred_skills.join(', ')}`);
  }
  if (Array.isArray(structured.responsibilities) && structured.responsibilities.length > 0) {
    lines.push(`Key Responsibilities:\n- ${structured.responsibilities.slice(0, 5).join('\n- ')}`);
  }
  return lines.join('\n');
}

module.exports = {
  extractRoleRequirements,
  extractStructuredJobRequirements,
  formatExtractedRequirementsForPrompt,
  detectMandatoryLanguages,
  checkMandatoryLanguageVeto,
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

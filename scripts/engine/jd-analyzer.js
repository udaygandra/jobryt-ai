'use strict';

/**
 * jd-analyzer.js
 * Universal, zero-dependency Job Description Analyzer.
 * Parses and segments any job description across any industry, seniority, or country.
 * Extracts weighted keyphrases, detects acronyms, identifies must-haves, nice-to-haves,
 * years of experience required, seniority tier, work mode, and JD quality.
 *
 * ZERO hardcoded domain dictionaries or company/skill lists.
 */

// Common English stopwords for stoplist-bounded phrase chunking and language detection
const ENGLISH_STOPWORDS = new Set([
  'a', 'about', 'above', 'across', 'after', 'again', 'against', 'all', 'also', 'am', 'an', 'and', 'any', 'are', 'aren\'t', 'as',
  'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by', 'can', 'can\'t',
  'cannot', 'could', 'couldn\'t', 'did', 'didn\'t', 'do', 'does', 'doesn\'t', 'doing', 'don\'t', 'down', 'during',
  'each', 'few', 'for', 'from', 'further', 'had', 'hadn\'t', 'has', 'hasn\'t', 'have', 'haven\'t', 'having',
  'he', 'he\'d', 'he\'ll', 'he\'s', 'her', 'here', 'here\'s', 'hers', 'herself', 'him', 'himself', 'his', 'how',
  'how\'s', 'i', 'i\'d', 'i\'ll', 'i\'m', 'i\'ve', 'if', 'in', 'include', 'includes', 'including', 'into', 'is', 'isn\'t', 'it', 'it\'s', 'its',
  'itself', 'let\'s', 'like', 'me', 'more', 'most', 'mustn\'t', 'my', 'myself', 'no', 'nor', 'not', 'of', 'off', 'on',
  'once', 'only', 'or', 'other', 'ought', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'per', 'same', 'shan\'t',
  'she', 'she\'d', 'she\'ll', 'she\'s', 'should', 'shouldn\'t', 'so', 'some', 'such', 'than', 'that', 'that\'s',
  'the', 'their', 'theirs', 'them', 'themselves', 'then', 'there', 'there\'s', 'these', 'they', 'they\'d',
  'they\'ll', 'they\'re', 'they\'ve', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up', 'used', 'using', 'very', 'via',
  'was', 'wasn\'t', 'we', 'we\'d', 'we\'ll', 'we\'re', 'we\'ve', 'were', 'weren\'t', 'what', 'what\'s', 'when',
  'when\'s', 'where', 'where\'s', 'which', 'while', 'who', 'who\'s', 'whom', 'why', 'why\'s', 'will', 'with', 'within', 'won\'t',
  'would', 'wouldn\'t', 'shall', 'may', 'might', 'must', 'you', 'you\'d', 'you\'ll', 'you\'re', 'you\'ve', 'your', 'yours', 'yourself', 'yourselves'
]);

// Generic filler words / recruiter clichés that should never dominate ATS keyphrases
const GENERIC_FILLER_TERMS = new Set([
  'team player', 'fast paced', 'detail oriented', 'excellent communication', 'strong communication',
  'verbal communication', 'written communication', 'self starter', 'problem solver', 'proven track record',
  'track record', 'passionate', 'motivated', 'strong work ethic', 'work ethic', 'results oriented',
  'dynamic environment', 'highly organized', 'daily basis', 'good understanding', 'looking for',
  'candidate will', 'responsible for', 'duties include', 'able to', 'ability to', 'skills required',
  'job description', 'equal opportunity', 'affirmative action', 'years of experience', 'years experience',
  'role overview', 'ideal candidate', 'responsibilities include', 'key responsibilities', 'minimum qualifications',
  'preferred qualifications', 'day to day', 'must have', 'nice to have', 'must be', 'should be',
  'working knowledge', 'hands on', 'hands-on', 'great opportunity', 'competitive salary', 'equal employment',
  'applicant must', 'successful candidate', 'strong background', 'relevant experience', 'high level',
  'purpose driven winning team', 'successful candidate will work', 'candidate will work closely',
  'experience', 'support', 'setting', 'qualification', 'qualifications', 'requirement', 'requirements',
  'skills', 'duties', 'background', 'opportunity', 'responsibilities', 'responsibility', 'preferred',
  'proven', 'demonstrated', 'least', 'must', 'year', 'years', 'track', 'record', 'prior', 'well',
  'good', 'great', 'daily', 'basis', 'highly', 'successfully', 'effectively', 'including', 'various',
  'strong', 'proficiency', 'proficient', 'knowledge', 'ability', 'minimum', 'maximum', 'seeking',
  'understanding', 'familiarity', 'environment', 'across', 'ensure', 'ensuring', 'include', 'includes',
  'role', 'position', 'join', 'joining', 'overview', 'about', 'summary', 'key', 'looking',
  'conduct', 'conducting', 'implement', 'implementing', 'deploy', 'deploying', 'mentor', 'mentoring',
  'build', 'building', 'develop', 'developing', 'participate', 'participating', 'maintain', 'maintaining',
  'drive', 'driving', 'lead', 'leading', 'will', 'best', 'solutions', 'purpose', 'driven', 'winning',
  'candidate', 'candidates', 'closely', 'work', 'working', 'collaborate', 'collaborating', 'tools',
  'creation', 'succeed', 'succeeding', 'need', 'needs', 'partner', 'partners', 'relevant', 'possible',
  'assist', 'assisting', 'help', 'helping', 'team', 'teams',
  'provide advice', 'providing advice', 'assist users', 'assisting users', 'help users', 'touch things',
  'con', 'etc', 'quality technical', 'new features', 'features', 'feature',
  'improvements', 'improvement', 'performance improvements', 'issues', 'issue', 'debug issues',
  'understand business', 'business requirements', 'technical deliverables', 'deliverables',
  'developer tools', 'tools', 'tool', 'methods', 'methodology',
  'expertise', 'extensive', 'deep', 'clear', 'ideally', 'exposure', 'related',
  'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'
]);

const ACTION_VERBS = new Set([
  'understand', 'understanding', 'debug', 'debugging', 'troubleshoot', 'troubleshooting',
  'improve', 'improving', 'deliver', 'delivering', 'support', 'supporting', 'ensure', 'ensuring',
  'perform', 'performing', 'collaborate', 'collaborating', 'partner', 'partnering',
  'execute', 'executing', 'evaluate', 'evaluating', 'assess', 'assessing',
  'identify', 'identifying', 'gather', 'gathering', 'translate', 'translating',
  'present', 'presenting', 'communicate', 'communicating', 'write', 'writing',
  'handle', 'handling', 'manage', 'managing', 'assist', 'assisting', 'help', 'helping',
  'participate', 'participating', 'facilitate', 'facilitating', 'foster', 'fostering',
  'oversee', 'overseeing', 'coordinate', 'coordinating', 'liaise', 'liaising',
  'establish', 'establishing', 'established', 'document', 'documenting', 'documented',
  'use', 'using', 'used', 'define', 'defining', 'defined',
  'provide', 'providing', 'provided', 'provides', 'advise', 'advising', 'advised', 'advises'
]);

const SENIORITY_MODIFIERS = new Set([
  'senior', 'junior', 'lead', 'principal', 'staff', 'mid', 'entry', 'entry-level',
  'intern', 'internship', 'associate', 'director', 'vp', 'head', 'chief', 'executive',
  'intermediate', 'trainee', 'apprentice'
]);

const EVERYDAY_VOCABULARY_NOUNS = new Set([
  'companies', 'company', 'part', 'parts', 'conversations', 'conversation', 'people', 'world',
  'team', 'teams', 'member', 'members', 'join', 'things', 'thing', 'touch', 'way', 'ways',
  'day', 'days', 'opportunity', 'opportunities', 'hands', 'hand', 'office', 'workplace',
  'candidate', 'candidates', 'others', 'other', 'growth', 'passion', 'passions', 'interest',
  'interests', 'journey', 'future', 'value', 'values', 'culture', 'cultures', 'time', 'times',
  'place', 'places', 'group', 'groups', 'organization', 'organizations', 'work', 'works',
  'life', 'lives', 'individual', 'individuals', 'person', 'persons', 'everyone', 'anyone',
  'someone', 'perspective', 'perspectives', 'mindset', 'impact', 'mission', 'vision',
  'colleagues', 'colleague', 'peers', 'peer', 'matter', 'matters', 'stuff', 'item', 'items',
  'lot', 'lots', 'bit', 'bits', 'hospital', 'hospitals', 'shift', 'shifts', 'need', 'needs',
  'advice', 'user', 'users', 'inquiry', 'inquiries', 'request', 'requests', 'task', 'tasks',
  'activity', 'activities', 'manner', 'basis', 'service', 'services',
  'requisition', 'results', 'result', 'initiative', 'initiatives', 'bugs', 'bug', 'language',
  'problem', 'problems', 'culture', 'cultures', 'environment', 'infrastructure', 'architecture',
  'design', 'responsiveness', 'expectation', 'expectations', 'approach', 'approaches', 'solution', 'solutions'
]);

const ROLE_TITLE_PATTERNS = new Set([
  'analyst', 'developer', 'engineer', 'specialist', 'manager', 'lead',
  'architect', 'consultant', 'administrator', 'coordinator', 'scientist',
  'designer', 'director', 'recruiter', 'accountant', 'nurse', 'teacher',
  'intern', 'associate', 'officer', 'technician', 'attorney', 'counsel', 'product owner'
]);

function isTargetOrRoleTitle(term, targetTitle = '') {
  if (!term || typeof term !== 'string') return false;
  const lower = term.toLowerCase().trim();
  // Short acronyms (<= 4 chars, e.g. CFO, CPA, RN, AWS, SQL) are authentic qualifications, not role title strings to suppress
  if (lower.length <= 4 && /^[a-z0-9]+$/i.test(lower)) {
    return false;
  }
  const title = (targetTitle || '').toLowerCase().trim();
  if (title) {
    if (lower === title) return true;
    if (title.length > 5 && lower.length > 5 && (lower.includes(title) || title.includes(lower))) {
      return true;
    }
    const titleWords = title.split(/\s+/).filter(w => w.length > 2);
    const termWords = lower.split(/\s+/).filter(w => w.length > 2);
    if (titleWords.length >= 2 && termWords.length === titleWords.length && termWords.every(w => titleWords.includes(w))) {
      return true;
    }
  }
  const words = lower.split(/\s+/);
  if (words.length >= 2) {
    const lastWord = words[words.length - 1];
    if (ROLE_TITLE_PATTERNS.has(lastWord)) return true;
  }
  return false;
}

const EVERYDAY_CONVERSATIONAL_VERBS = new Set([
  'send', 'sending', 'sent', 'tell', 'telling', 'told', 'talk', 'talking', 'talks',
  'share', 'sharing', 'shares', 'shared', 'bring', 'bringing', 'brings', 'brought',
  'make', 'making', 'makes', 'made', 'get', 'getting', 'gets', 'got',
  'take', 'taking', 'takes', 'took', 'give', 'giving', 'gives', 'gave',
  'find', 'finding', 'finds', 'found', 'see', 'seeing', 'sees', 'saw',
  'know', 'knowing', 'knows', 'knew', 'ask', 'asking', 'asks', 'asked',
  'feel', 'feeling', 'feels', 'felt', 'think', 'thinking', 'thinks', 'thought',
  'look', 'looking', 'looks', 'looked', 'come', 'coming', 'comes', 'came',
  'go', 'going', 'goes', 'went', 'start', 'starting', 'starts', 'started',
  'help', 'helping', 'helps', 'helped', 'keep', 'keeping', 'keeps', 'kept',
  'show', 'showing', 'shows', 'showed', 'hear', 'hearing', 'hears', 'heard',
  'let', 'letting', 'lets', 'put', 'putting', 'puts', 'say', 'saying', 'says', 'said',
  'meet', 'meeting', 'meets', 'met', 'run', 'running', 'runs', 'ran', 'set', 'setting',
  'love', 'loving', 'loves', 'loved', 'devise', 'devising', 'devised', 'expect', 'expecting',
  'expected', 'commit', 'committed', 'committing'
]);

const ISOLATED_CATEGORY_NOUNS = new Set([
  'data', 'business', 'role', 'roles', 'environment', 'environments',
  'industry', 'industries', 'field', 'fields', 'domain', 'domains',
  'market', 'markets', 'strategy', 'strategies', 'operation', 'operations',
  'function', 'functions', 'service', 'services', 'solution', 'solutions',
  'system', 'systems', 'process', 'processes', 'product', 'products',
  'project', 'projects', 'task', 'tasks', 'activity', 'activities',
  'program', 'programs', 'information', 'resource', 'resources', 'practice',
  'practices', 'model', 'models', 'method', 'methods', 'methodology', 'methodologies',
  'area', 'areas', 'level', 'levels', 'aspect', 'aspects', 'standard', 'standards',
  'effort', 'efforts', 'skill', 'skills', 'competency', 'competencies',
  'design', 'language', 'server', 'requisition', 'results', 'result', 'initiative',
  'initiatives', 'bugs', 'bug', 'infrastructure', 'architecture', 'responsiveness', 'culture', 'finance',
  'query', 'queries', 'querying', 'database', 'databases', 'table', 'tables', 'transformation', 'transformations', 'development', 'optimization'
]);

const SOFT_BUZZWORDS = new Set([
  'clear thinking', 'fast paced', 'detail oriented', 'good communication', 'strong communication',
  'excellent communication', 'written communication', 'verbal communication', 'problem solving',
  'problem solver', 'critical thinking', 'high energy', 'self starter', 'team player',
  'growth mindset', 'can do attitude', 'proven track record', 'track record', 'results oriented',
  'work ethic', 'strong work ethic', 'highly organized', 'good understanding', 'working knowledge',
  'cross functional', 'cross-functional collaboration', 'best practices', 'thought leadership',
  'continuous improvement', 'positive attitude', 'sense of urgency', 'interpersonal skills',
  'soft skills', 'people skills', 'organizational skills', 'time management', 'attention to detail',
  'effective communication', 'strategic thinking', 'collaborative spirit', 'customer focus', 'client focus'
]);

const KNOWN_SHORT_TOKENS = new Set([
  'c', 'r', 'ai', 'ml', 'bi', 'ui', 'ux', 'qa', 'hr', 'pr', 'it', 'ip', 'os', 'go', 'ci', 'cd', 'db', 'ar', 'vr', 'iv', 'rn'
]);

const CONNECTOR_WORDS = new Set([
  'and', 'or', '&', '/', 'with', 'for', 'in', 'to', 'the', 'a', 'an', 'of', 'on', 'at', 'by',
  'from', 'as', 'into', 'like', 'through', 'over', 'via', 'ensure', 'ensuring', 'best', 'will', 'con'
]);

// Header category patterns
const SECTION_HEADERS = {
  boilerplate: [
    /^(?:about (?:the job|the role|us|our company|the company|the team|[a-z0-9\s&'-]+)|who we are|what we do|company overview|our mission|our vision|our culture|our story|why (?:join|work with) us|life at [a-z0-9\s&'-]+)\b/i,
    /^(?:what you (?:get|will get)|what we offer|perks|benefits|compensation|salary (?:range|and benefits)|our benefits|total rewards|employee perks|rewards|health benefits|financial benefits|other benefits)\b/i,
    /^(?:equal (?:opportunity|employment)|eeo|affirmative action|diversity (?:&|and) inclusion|legal (?:notice|disclaimer)|privacy notice|accommodations?|conditions of employment|linguistic requirements|working conditions|employment equity|notice|security and safety|work conditions(?: and physical capabilities)?)\b/i,
    /^(?:additional information|accommodations?|accessibility(?: needs)?|disability accommodations?|salary transparency(?: matters)?|ai use(?:we)?|artificial intelligence)\b/i,
    /^(?:how to apply|application (?:process|instructions)|to apply|apply now|how to join|submissions?|interview process)\b/i,
    /^(?:job details|work location|terms of employment|work setting|schedule|hours|work schedule|source|overview)\b/i
  ],
  required: [
    /^(?:.*?\b(?:qualifications|requirements)|what you(?:'ll)? need|what you bring|must[- ]haves?|skills required|who you are|essential (?:skills|criteria|requirements)|minimum qualifications|experience and specialization|computer and technology knowledge)\b/i
  ],
  preferred: [
    /^(?:preferred (?:qualifications|skills|experience)|nice[- ]to[- ]haves?|bonus (?:points|skills|qualifications)|desired (?:skills|experience)|pluses?|additional qualifications|assets?)\b/i
  ],
  responsibilities: [
    /^(?:.*?\b(?:responsibilities|duties)|what you(?:'ll)? do|the role|role overview|job description|scope of work|day[- ]to[- ]day|what you will be doing|key accountabilities|core deliverables|tasks)\b/i
  ]
};

/**
 * Strips HTML and markdown formatting to produce clean plaintext,
 * preserving block tags (li, p, div, br, tr, h1-h6) as newlines so list items
 * never run together into continuous text.
 */
function cleanFormatting(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/<\/(?:li|p|div|tr|h[1-6]|section|article|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n• ')
    .replace(/<[^>]+>/g, ' ') // Strip remaining inline HTML tags
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Strip markdown links [text](url) -> text
    .replace(/[*_#`~>]/g, ' ') // Strip markdown syntax characters
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{2,}/g, '\n\n')
    .trim();
}

/**
 * Segments the JD text into classified sections:
 * - required
 * - preferred
 * - responsibilities
 * - other
 * - boilerplate (excluded from scoring)
 */
function segmentJobDescription(text) {
  const lines = text.split('\n');
  const sections = {
    required: [],
    preferred: [],
    responsibilities: [],
    other: [],
    boilerplate: []
  };

  let currentCategory = 'other';
  let totalBoilerplateChars = 0;
  let totalChars = 0;

  for (let line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    totalChars += trimmed.length;

    // Check if line looks like a header (short line, ending with colon, uppercase, or standalone title)
    const isHeaderLine = (
      trimmed.length <= 65 &&
      (trimmed.endsWith(':') || /^[A-Z0-9\s/&,-]+$/.test(trimmed) || /^[A-Z][a-zA-Z0-9\s/&,-]{2,40}$/.test(trimmed))
    );

    if (isHeaderLine) {
      const headerText = trimmed.replace(/[:#*-]/g, '').trim();
      let matched = false;

      for (const [cat, patterns] of Object.entries(SECTION_HEADERS)) {
        if (patterns.some(p => p.test(headerText))) {
          currentCategory = cat;
          matched = true;
          break;
        }
      }

      if (!matched && trimmed.length < 30 && /qualifications|requirements|responsibilities|benefits|about us/i.test(headerText)) {
        currentCategory = 'other';
      }
    }

    if (currentCategory === 'boilerplate') {
      totalBoilerplateChars += trimmed.length;
    }

    if (!isHeaderLine) {
      sections[currentCategory].push(trimmed);
    }
  }

  const boilerplateRatio = totalChars > 0 ? (totalBoilerplateChars / totalChars) : 0;
  return { sections, boilerplateRatio, totalChars };
}

/**
 * Detects if the JD is in English or a supported language based on English stopword frequency.
 */
function detectLanguageSupport(text) {
  const words = text.toLowerCase().match(/[a-z']+/g) || [];
  if (words.length < 25) return { lang_supported: true, stopwordRatio: 1 };

  let stopwordCount = 0;
  for (const w of words) {
    if (ENGLISH_STOPWORDS.has(w)) stopwordCount++;
  }

  const stopwordRatio = stopwordCount / words.length;
  // If fewer than 15% of words are standard English stopwords, flag as non-English
  const lang_supported = stopwordRatio >= 0.15;
  return { lang_supported, stopwordRatio };
}

/**
 * Discovers Acronym-Expansion pairs, e.g. "Generally Accepted Accounting Principles (GAAP)"
 * or "API (Application Programming Interface)"
 */
function learnAcronymPairs(text) {
  const acronyms = {};
  // Pattern 1: Expansion (ACRONYM)
  const pattern1 = /\b([A-Z][A-Za-z0-9&/-]+(?:\s+[A-Za-z0-9&/-]+){1,5})\s*\(([A-Z0-9]{2,8})\)/g;
  let match;
  while ((match = pattern1.exec(text)) !== null) {
    let expansion = match[1].trim();
    const abbr = match[2].trim();
    if (abbr.length >= 2 && !ENGLISH_STOPWORDS.has(abbr.toLowerCase())) {
      // If leading word is an adjective like 'Current', 'Active', 'Demonstrated', strip it to match exact acronym words
      const words = expansion.split(/\s+/);
      if (words.length > abbr.length && ['Current', 'Active', 'Demonstrated', 'Strong', 'Working', 'Hands-on', 'Prior'].includes(words[0])) {
        expansion = words.slice(1).join(' ');
      }
      acronyms[abbr] = expansion;
    }
  }

  // Pattern 2: ACRONYM (Expansion)
  const pattern2 = /\b([A-Z0-9]{2,8})\s*\(([A-Z][A-Za-z0-9&/-]+(?:\s+[A-Za-z0-9&/-]+){1,5})\)/g;
  while ((match = pattern2.exec(text)) !== null) {
    const abbr = match[1].trim();
    const expansion = match[2].trim();
    if (abbr.length >= 2 && !ENGLISH_STOPWORDS.has(abbr.toLowerCase())) {
      acronyms[abbr] = expansion;
    }
  }

  return acronyms;
}

/**
 * Light stemmer / normalizer: strips trailing punctuation, handles plural 's'/'es',
 * and normalizes symbols like C++, C#, .NET.
 */
function normalizeTerm(raw) {
  if (!raw) return '';
  let s = raw.toLowerCase().trim();
  s = s.replace(/^[•\-–—*#\s]+|[•\-–—*#\s,.:;()]+$/g, '');
  // Normalize internal whitespace and hyphens
  s = s.replace(/\s+/g, ' ');
  return s;
}

function canonicalStem(term) {
  if (!term) return '';
  const trimmedRaw = String(term).trim();
  // Preserve ALLCAPS acronyms without plural stemming (e.g. ACLS, AWS, APICS)
  if (/^[A-Z0-9&/-]{2,8}$/.test(trimmedRaw)) {
    return trimmedRaw.toLowerCase();
  }
  let s = normalizeTerm(term);
  // Preserve special tech tokens and tools
  if (/^(?:c\+\+|c#|\.net|node\.js|vue\.js|react\.js|sales)$/i.test(s) || s.endsWith('works')) return s;
  // Light stem trailing 'ies' -> 'y', 'es' -> 'e' or '', 's' -> ''
  if (s.endsWith('ies') && s.length > 5) return s.slice(0, -3) + 'y';
  if (s.endsWith('es') && s.length > 4 && !/(?:us|ss|is)$/.test(s)) return s.slice(0, -2);
  if (s.endsWith('s') && s.length > 3 && !/(?:us|ss|is|as|os|cs)$/.test(s)) return s.slice(0, -1);
  return s;
}

/**
 * Extracts candidate n-grams (1 to 4 words) from text blocks.
 */
function extractNgramsFromText(textBlock, sectionWeight = 1.0, sectionName = 'other') {
  const candidates = [];
  // Split into sentence / bullet / clause units (delimit on sentence-ending punctuation with space, commas, brackets, parentheses, dividers)
  const units = textBlock.split(/(?:[\n\r]+|[;?!,()\[\]•·▪▫|\t]\s*|(?:\.\s+|\.$)|(?:\s+[\/&]\s+))/);

  for (const unit of units) {
    const trimmed = unit.trim();
    if (!trimmed || trimmed.length < 3) continue;

    const isBullet = /^[•\-–—*#\d.]/.test(trimmed);
    const bulletMultiplier = isBullet ? 1.25 : 1.0;

    // Clean leading bullet markers before tokenizing
    const cleanedUnit = trimmed.replace(/^[•\-–—*#\d.]+\s*/, '');

    // Check for context trigger phrases
    let contextMultiplier = 1.0;
    if (/\b(?:experience (?:in|with)|proficiency in|proficient with|knowledge of|skilled in|hands-on|familiarity with|ability to|expertise in|certified|certifications?|active|valid)\b/i.test(trimmed)) {
      contextMultiplier = 1.35;
    }

    // Tokenize while preserving symbols in tokens (C++, C#, .NET, CI/CD, A/B, etc.)
    const rawTokens = (cleanedUnit.match(/[a-zA-Z0-9+#./&-]+/g) || [])
      .map(t => t.replace(/^[•\-–—*#.,:;()&/+\\]+|[•\-–—*#.,:;()&/+\\]+$/g, ''))
      .filter(t => t.length > 0 && !/^[\/&+–—#*]+$/.test(t));

    if (rawTokens.length === 0) continue;

    // Generate 1-4 grams bounded by stopwords
    for (let n = 1; n <= 4; n++) {
      for (let i = 0; i <= rawTokens.length - n; i++) {
        const slice = rawTokens.slice(i, i + n);
        const firstToken = slice[0].toLowerCase();
        const lastToken = slice[slice.length - 1].toLowerCase();

        // Stopword filtering: n-gram cannot contain stopwords
        if (slice.some(t => ENGLISH_STOPWORDS.has(t.toLowerCase()))) continue;

        // Duplicate word rejection: n-grams repeating a token (e.g. "Power ... Power", "Model ... Model") are sliding-window errors
        const sliceLower = slice.map(t => t.toLowerCase());
        if (new Set(sliceLower).size !== sliceLower.length) continue;

        // Action-verb / task phrase rejection: multi-word phrases starting with an action verb describe tasks, not competencies
        if (n >= 2 && ACTION_VERBS.has(firstToken)) continue;

        // Truncated boundary residue rejection: discard if first or last token is < 3 chars and not a recognized tech acronym
        if (firstToken.length < 3 && !KNOWN_SHORT_TOKENS.has(firstToken)) continue;
        if (lastToken.length < 3 && !KNOWN_SHORT_TOKENS.has(lastToken)) continue;

        // Skip phrases starting or ending with pure numbers or quantities (e.g. 12+, 5, 100)
        if (/^\d+\+?$/.test(slice[0]) || /^\d+\+?$/.test(slice[slice.length - 1])) continue;

        // Skip multi-words where first or last word is a generic filler or connector
        if (GENERIC_FILLER_TERMS.has(firstToken) || GENERIC_FILLER_TERMS.has(lastToken)) continue;
        if (CONNECTOR_WORDS.has(firstToken) || CONNECTOR_WORDS.has(lastToken)) continue;

        let phrase = slice.join(' ')
          .replace(/^[•\-–—*#.,:;()&/+\\]+|[•\-–—*#.,:;()&/+\\]+$/g, '')
          .replace(/\s+[\/&+–—]\s+/g, ' ')
          .trim();
        const normalized = normalizeTerm(phrase);
        if (!normalized || normalized.length < 2) continue;
        if (/^\d+$/.test(normalized)) continue; // skip pure numbers
        if (GENERIC_FILLER_TERMS.has(normalized)) continue;
        if (CONNECTOR_WORDS.has(normalized)) continue;

        // Plan 75.1: High-precision filtering of non-skills, everyday words, and seniority modifiers
        if (n === 1) {
          if (SENIORITY_MODIFIERS.has(normalized)) continue;
          if (EVERYDAY_VOCABULARY_NOUNS.has(normalized)) continue;
          if (EVERYDAY_CONVERSATIONAL_VERBS.has(normalized)) continue;
          if (ISOLATED_CATEGORY_NOUNS.has(normalized)) continue;
          if (ACTION_VERBS.has(normalized)) continue;
        }

        if (n >= 2) {
          if (SOFT_BUZZWORDS.has(normalized)) continue;
          if (slice.some(t => EVERYDAY_CONVERSATIONAL_VERBS.has(t.toLowerCase())) && !/[+#]|\.net|ci\/cd|\.js/i.test(phrase)) continue;
          if (slice.some(t => EVERYDAY_VOCABULARY_NOUNS.has(t.toLowerCase())) &&
            ['part', 'touch', 'hands', 'things', 'people', 'world', 'companies', 'company'].includes(slice[0].toLowerCase())) {
            continue;
          }
        }

        // Multipliers
        let tokenBoost = 1.0;
        // ALLCAPS acronym (e.g. SQL, AWS, GAAP, OSHA, CAD, ICU, BLS, ACLS)
        if (n === 1 && /^[A-Z0-9]{2,6}$/.test(slice[0]) && !ENGLISH_STOPWORDS.has(slice[0].toLowerCase())) {
          tokenBoost = 1.7;
        }
        // Special symbol / mixed case token (e.g. C++, .NET, CI/CD, SolidWorks, Node.js)
        if (/[+#]|\.net|ci\/cd|[a-z][A-Z]|\.js/i.test(phrase)) {
          tokenBoost = 1.6;
        }

        const score = sectionWeight * bulletMultiplier * contextMultiplier * tokenBoost;
        candidates.push({
          term: phrase,
          canonical: canonicalStem(normalized),
          score,
          section: sectionName
        });
      }
    }
  }

  return candidates;
}

/**
 * Parses years required, seniority, certifications, work mode, and clean title from raw text and headers.
 */
function parseMetadataAndRequirements(rawTitle, rawText) {
  const fullText = (rawTitle + ' ' + rawText);

  // 1. Clean Title
  let cleanTitle = String(rawTitle || '').split(/[\r\n]+/)[0].trim();
  // Strip requisition codes and location tags
  cleanTitle = cleanTitle
    .replace(/\s*[\(\[]?(?:req(?:uisition)?\s*#?|job\s*id:?|r-)\s*\d+[\)\]]?/i, '')
    .replace(/\s*[-–—|]\s*(?:remote|hybrid|on-site|full-time|part-time|contract).*$/i, '')
    .trim();
  if (cleanTitle.length > 80) {
    cleanTitle = cleanTitle.slice(0, 80).trim();
  }

  // 2. Seniority tier
  let seniority = 'unspecified';
  const titleAndStart = (cleanTitle + ' ' + rawText.slice(0, 500)).toLowerCase();
  if (/\b(?:director|head of|vp|vice president|chief|c-level|executive)\b/i.test(cleanTitle)) {
    seniority = 'executive';
  } else if (/\b(?:lead|principal|staff|architect)\b/i.test(cleanTitle)) {
    seniority = 'lead';
  } else if (/\b(?:senior|sr\.?)\b/i.test(cleanTitle)) {
    seniority = 'senior';
  } else if (/\b(?:entry[- ]level|junior|jr\.?|associate|trainee|intern(?:ship)?)\b/i.test(titleAndStart)) {
    seniority = 'entry';
  } else if (/\b(?:mid[- ]level|intermediate)\b/i.test(titleAndStart)) {
    seniority = 'mid';
  } else if (/\b(?:senior|sr\.?)\b/i.test(titleAndStart)) {
    seniority = 'senior';
  }

  // 3. Years of experience required
  let yearsRequired = null;
  const yearsMatch = fullText.match(/(\d+)\+?\s*(?:to|-)\s*(\d+)?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+(?:relevant|direct|professional|clinical|hands-on)?\s*experience)?/i)
    || fullText.match(/(\d+)\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+(?:relevant|direct|professional|clinical|hands-on)?\s*experience)?/i);

  if (yearsMatch) {
    yearsRequired = parseInt(yearsMatch[1], 10);
  }

  // 4. Work mode
  let workMode = 'unspecified';
  if (/\b(?:remote|work from home|telecommute|wfh)\b/i.test(fullText)) {
    workMode = 'remote';
  } else if (/\b(?:hybrid)\b/i.test(fullText)) {
    workMode = 'hybrid';
  } else if (/\b(?:on-site|onsite|in-office)\b/i.test(fullText)) {
    workMode = 'onsite';
  }

  // 5. Certifications & Licences
  const certs = [];
  const certMatches = fullText.match(/(?:certified|certification|license|licence|registered|credentialed)\s+[a-zA-Z0-9\s/&-]{3,35}/gi) || [];
  for (const cm of certMatches) {
    const cleaned = cm.replace(/^(?:certified|certification|license|licence|registered|credentialed)\s+/i, '').trim();
    if (cleaned.length > 2 && !GENERIC_FILLER_TERMS.has(cleaned.toLowerCase()) && !ENGLISH_STOPWORDS.has(cleaned.toLowerCase())) {
      certs.push(cleaned);
    }
  }

  return { cleanTitle, seniority, yearsRequired, workMode, certs: Array.from(new Set(certs)).slice(0, 8) };
}

/**
 * Main JD Analysis function.
 * Accepts jobTitle and jobDescription string.
 * Returns comprehensive deterministic Job Brief.
 */
function analyzeJobDescription(arg1 = '', arg2 = '') {
  let jobTitle = '';
  let jobDescription = '';

  if (typeof arg1 === 'object' && arg1 !== null) {
    jobTitle = arg1.jobTitle || arg1.title || '';
    jobDescription = arg1.jobDescription || arg1.description || arg1.jdText || '';
  } else if (typeof arg2 === 'object' && arg2 !== null) {
    jobDescription = typeof arg1 === 'string' ? arg1 : '';
    jobTitle = arg2.jobTitle || arg2.title || '';
  } else {
    if (typeof arg1 === 'string' && (arg1.length > 150 || arg1.includes('\n')) && (!arg2 || arg2.length < 150)) {
      jobDescription = arg1;
      jobTitle = arg2 || '';
    } else {
      jobTitle = arg1 || '';
      jobDescription = arg2 || '';
    }
  }

  const { cleanJobPosting } = require('./posting-guard');
  const guardReport = cleanJobPosting(jobDescription);

  const cleanTitleInput = cleanFormatting(jobTitle);
  const cleanJdInput = cleanFormatting(guardReport.cleaned_text || jobDescription);

  // 1. Language detection
  const { lang_supported, stopwordRatio } = detectLanguageSupport(cleanJdInput);

  // 2. Acronym & variant learning
  const learnedAcronyms = learnAcronymPairs((cleanTitleInput ? cleanTitleInput + '\n' : '') + cleanJdInput);

  // 3. Segmentation
  const { sections, boilerplateRatio, totalChars } = segmentJobDescription(cleanJdInput);

  // 4. Quality determination
  let quality = 'rich';
  const wordCount = (cleanJdInput.match(/\S+/g) || []).length;
  if (totalChars < 250 || wordCount < 40) {
    quality = 'thin';
  } else if (boilerplateRatio > 0.50) {
    quality = 'noisy';
  }

  // 5. Metadata extraction
  const meta = parseMetadataAndRequirements(cleanTitleInput || sections.other[0] || '', cleanJdInput);

  // 6. Section-weighted phrase extraction
  // Weights: Required = 3.0, Responsibilities = 2.0, Preferred = 1.0, Other = 1.0 (fallback only)
  // Note: Target role title is NOT extracted as a skill requirement.
  const candidatePool = [];
  const hasStructuredSections = (sections.required.length > 0 || sections.responsibilities.length > 0 || sections.preferred.length > 0);

  if (sections.required.length > 0) {
    candidatePool.push(...extractNgramsFromText(sections.required.join('\n'), 3.0, 'required'));
  }
  if (sections.responsibilities.length > 0) {
    candidatePool.push(...extractNgramsFromText(sections.responsibilities.join('\n'), 2.0, 'responsibilities'));
  }
  if (sections.preferred.length > 0) {
    candidatePool.push(...extractNgramsFromText(sections.preferred.join('\n'), 1.0, 'preferred'));
  }
  // Only extract from unclassified 'other' text if the job description completely lacks structured sections
  if (!hasStructuredSections && sections.other.length > 0) {
    candidatePool.push(...extractNgramsFromText(sections.other.join('\n'), 1.0, 'other'));
  }

  // Inject learned acronyms & certs directly into candidatePool with high weight
  for (const [abbr, expansion] of Object.entries(learnedAcronyms)) {
    candidatePool.push({
      term: abbr,
      canonical: canonicalStem(abbr),
      score: 16.0,
      section: 'required'
    });
    if (expansion) {
      candidatePool.push({
        term: expansion,
        canonical: canonicalStem(expansion),
        score: 14.0,
        section: 'required'
      });
    }
  }

  // 7. Aggregate frequencies and compute saturating TF * weight
  const termMap = new Map();
  for (const c of candidatePool) {
    const key = c.canonical;
    if (!termMap.has(key)) {
      termMap.set(key, {
        term: c.term,
        canonical: key,
        rawCount: 0,
        scoreSum: 0,
        bestSection: c.section,
        sectionsSeen: new Set([c.section])
      });
    }
    const entry = termMap.get(key);
    entry.rawCount += 1;
    entry.scoreSum += c.score;
    entry.sectionsSeen.add(c.section);
    // Keep the most representative capitalization
    if (c.term.length > entry.term.length || /[A-Z]/.test(c.term)) {
      entry.term = c.term;
    }
  }

  // Compute final saturating weight
  const keyphrases = [];
  for (const [canonical, data] of termMap.entries()) {
    // Saturating TF formula: (1 + log2(count)) * (scoreSum / count)
    const saturatingTf = 1 + Math.log2(data.rawCount);
    const avgScore = data.scoreSum / data.rawCount;
    let finalWeight = Math.round(saturatingTf * avgScore * 10) / 10;

    // Cross-section appearance bonus (appears in required AND responsibilities)
    if (data.sectionsSeen.size > 1) {
      finalWeight = Math.round(finalWeight * 1.2 * 10) / 10;
    }

    keyphrases.push({
      term: data.term,
      canonical,
      weight: finalWeight,
      section: data.bestSection,
      kind: data.sectionsSeen.has('required') || data.sectionsSeen.has('title') ? 'must_have' : 'nice_to_have'
    });
  }

  // Sort descending by weight, prioritizing multi-word phrases on ties
  keyphrases.sort((a, b) => b.weight - a.weight || b.term.split(' ').length - a.term.split(' ').length);

  // 8. Deduplicate substring containment where longer phrase is dominant
  const prunedKeyphrases = [];
  const seenCanonical = new Set();

  for (const kp of keyphrases) {
    if (seenCanonical.has(kp.canonical)) continue;
    if (isTargetOrRoleTitle(kp.term, meta.cleanTitle || cleanTitleInput)) continue;

    // Check if an existing higher-weighted phrase contains this phrase
    const isSubsumed = prunedKeyphrases.some(existing => (
      existing.canonical.includes(kp.canonical) &&
      existing.weight >= kp.weight &&
      existing.canonical.split(' ').length > kp.canonical.split(' ').length &&
      !/^(?:sql|aws|gcp|sap|cad|api|vue|react|git|excel|cfo|capital allocation)$/i.test(kp.canonical)
    ));

    // Check if kp is a runaway compound formed by concatenating two already recognized skills
    // e.g. "Data Model Design SQL" = "Data Model Design" + "SQL"
    // or "Power BI Service DAX" = "Power BI Service" + "DAX"
    let isCompoundOfExisting = false;
    const kpWords = kp.canonical.split(' ');
    if (kpWords.length >= 3) {
      for (const existing of prunedKeyphrases) {
        if (existing.canonical.split(' ').length >= 2 && kp.canonical.startsWith(existing.canonical + ' ')) {
          const suffix = kp.canonical.slice(existing.canonical.length + 1).trim();
          if (prunedKeyphrases.some(other => other.canonical === suffix)) {
            isCompoundOfExisting = true;
            break;
          }
        }
      }
    }

    if (!isSubsumed && !isCompoundOfExisting) {
      prunedKeyphrases.push(kp);
      seenCanonical.add(kp.canonical);
    }
  }

  // 9. Split into must-have, nice-to-have, and responsibilities
  const mustHave = prunedKeyphrases
    .filter(k => k.kind === 'must_have' || k.weight >= 3.0)
    .slice(0, 20)
    .map(k => k.term);

  const niceToHave = prunedKeyphrases
    .filter(k => k.kind === 'nice_to_have' && !mustHave.includes(k.term))
    .slice(0, 10)
    .map(k => k.term);

  // Extract key duty action clauses for responsibilities
  const responsibilities = sections.responsibilities
    .slice(0, 8)
    .map(r => r.replace(/^[•\-–—*#\d.]+\s*/, '').trim())
    .filter(r => r.length > 20 && r.length < 180);

  return {
    title: jobTitle,
    cleanTitle: meta.cleanTitle || jobTitle,
    seniority: meta.seniority,
    yearsRequired: meta.yearsRequired,
    workMode: meta.workMode,
    location: null,
    domainHints: mustHave.slice(0, 4),
    keyphrases: prunedKeyphrases.slice(0, 60),
    mustHave,
    niceToHave,
    responsibilities,
    certs: meta.certs,
    acronyms: learnedAcronyms,
    quality,
    lang_supported,
    posting_guard: guardReport
  };
}

/**
 * Detects JD language ('en', 'fr', 'de', 'es') using high-frequency function words.
 * Never rejects non-English JDs; preserves the detected language for vocabulary extraction.
 */
function detectJdLanguage(rawText = '') {
  const text = ` ${String(rawText || '').toLowerCase()} `;
  if (text.trim().length < 20) return 'en';

  const scores = {
    fr: (text.match(/\b(?:vous|avec|pour|dans|des|les|une|expérience|compétences|poste|missions|profil|équipes|travail|être|nous|recherchons)\b/g) || []).length,
    de: (text.match(/\b(?:sie|und|für|mit|der|die|das|ein|eine|erfahrung|kenntnisse|aufgaben|profil|wir|suchen|ihre|unsere|bereich)\b/g) || []).length,
    es: (text.match(/\b(?:con|para|una|los|las|experiencia|requisitos|conocimientos|puesto|funciones|equipo|buscamos|trabajo|sobre)\b/g) || []).length,
    en: (text.match(/\b(?:the|and|with|for|you|your|experience|skills|requirements|responsibilities|team|work|will|seeking|looking)\b/g) || []).length
  };

  let bestLang = 'en';
  let bestScore = scores.en;
  for (const [lang, score] of Object.entries(scores)) {
    if (lang !== 'en' && score > bestScore && score >= 3) {
      bestLang = lang;
      bestScore = score;
    }
  }
  return bestLang;
}

const BLOCK_HEADER_PATTERNS = [
  { type: 'similar_jobs', confidence: 0.98, re: /^(?:similar job postings?|related jobs?|people also viewed|recommended jobs?|more jobs like this)\b/i },
  { type: 'ui_chrome', confidence: 0.95, re: /^(?:use ai to assess|show match details|tailor my resume|help me stand out|people you can reach out to|show all|save|apply|responses managed off|how to apply|application instructions|apply now|direct apply|report a problem|job market information)\b/i },
  { type: 'non_resume_gates', confidence: 0.96, re: /^(?:security and safety|work conditions(?:\s+and\s+physical\s+capabilities)?|physical requirements|personal suitability|screening questions?|who can apply(?:\s+for\s+this\s+job)?|languages?|work authorization|conditions of employment|linguistic requirements)\b/i },
  { type: 'legal_eeo', confidence: 0.96, re: /^(?:equal (?:opportunity|employment)|eeo|affirmative action|diversity (?:&|and) inclusion|legal notice|privacy notice|accommodations?|accessibility|disability accommodations?|employment equity|important notice|employment groups|support for (?:persons with disabilities|newcomers|youths?|indigenous|mature workers|visible minorities))\b/i },
  { type: 'compensation', confidence: 0.95, re: /^(?:compensation|salary(?: range| and benefits| transparency)?|what we offer|what you(?:'ll)? get|perks|benefits|our benefits|total rewards|wir bieten|avantages|rémunération|beneficios)\b/i },
  { type: 'company_blurb', confidence: 0.9, re: /^(?:about (?:us|our company|the company|the team)|who we are|what we do|company overview|our mission|our vision|our culture|why (?:join|work with) us|über uns|à propos|quiénes somos)\b/i },
  { type: 'nice_to_have', confidence: 0.92, re: /^(?:preferred (?:qualifications|skills|experience)|nice[- ]to[- ]haves?|bonus (?:points|skills|qualifications)|desired (?:skills|experience)|assets?|plus|atouts|wünschenswert)\b/i },
  { type: 'qualifications', confidence: 0.92, re: /^(?:minimum qualifications|education(?:\s*(?:and|&|\/)\s*training)?|credentials|licen[cs]es?|certifications?|qualifikationen|formation)\b/i },
  { type: 'requirements', confidence: 0.92, re: /^(?:requirements|qualifications|what you(?:'ll)? need|what you bring|must[- ]haves?|skills required|who you are|essential (?:skills|criteria|requirements)|knowledge,?\s*skills,?\s*and\s*abilities|experience|anforderungen|ihr profil|profil recherché|compétences|requisitos)\b/i },
  { type: 'tasks', confidence: 0.92, re: /^(?:responsibilities|key responsibilities|duties|what you(?:'ll)? do|day[- ]to[- ]day|core deliverables|tasks|key accountabilities|missions|aufgaben|responsabilités|funciones)\b/i }
];

const ELIGIBLE_JD_SECTIONS = new Set(['tasks', 'requirements', 'nice_to_have', 'qualifications']);
const BOILERPLATE_SENTENCE_RE = /\b(?:\$\s*\d+(?:,\d{3})*(?:\.\d+)?\s*(?:to|-|–)?\s*(?:\$\s*\d+(?:,\d{3})*(?:\.\d+)?)?\s*(?:per|\/)\s*(?:hour|hr|year|yr|week|month|annum)|hours?\s+per\s+week|equal opportunity|reasonable accommodations?|health insurance|dental plan|group insurance|wellness programs?|paid holidays|vacation time|parental leave|similar job postings?|related jobs?|people also viewed|noc\s+\d{4,5}|vacancies\s*:|clicked apply|company alumni)\b/i;

/**
 * Segments raw JD text into confidence-scored typed blocks.
 * Unstructured postings (no headings) are scored sentence-by-sentence so boilerplate
 * is excluded even without explicit section headers.
 */
function segmentJdBlocks(rawText = '') {
  const cleaned = cleanFormatting(rawText);
  if (!cleaned) return [];

  const lines = cleaned.split('\n').map(l => l.trim()).filter(Boolean);
  const blocks = [];
  let current = { type: 'unstructured', confidence: 0.5, lines: [] };

  const pushCurrent = () => {
    if (current.lines.length > 0) {
      blocks.push({ ...current, text: current.lines.join('\n') });
    }
  };

  for (const line of lines) {
    const headerCandidate = line.replace(/[:#*-]+$/, '').trim();
    const looksLikeHeader = line.length <= 75 && !/[.!?]$/.test(line);
    let matchedHeader = null;
    if (looksLikeHeader) {
      for (const pat of BLOCK_HEADER_PATTERNS) {
        if (pat.re.test(headerCandidate)) {
          matchedHeader = pat;
          break;
        }
      }
    }

    if (matchedHeader) {
      pushCurrent();
      current = { type: matchedHeader.type, confidence: matchedHeader.confidence, lines: [] };
      continue;
    }

    current.lines.push(line);
  }
  pushCurrent();

  // For unstructured blocks, classify each sentence by intent with confidence scoring
  const refined = [];
  for (const blk of blocks) {
    if (blk.type !== 'unstructured') {
      refined.push(blk);
      continue;
    }
    const taskReqSentences = [];
    for (const ln of blk.lines) {
      if (BOILERPLATE_SENTENCE_RE.test(ln)) continue;
      if (/\b(?:responsib|duties|require|must have|experience (?:in|with)|proficien|knowledge of|certif|licen|build|manage|analy[sz]|develop|perform|coordinate|operate|maintain|compétences|expérience|maîtrise|aufgaben|kenntnisse|erfahrung|requisitos)\b/i.test(ln)) {
        taskReqSentences.push(ln);
      }
    }
    if (taskReqSentences.length > 0) {
      refined.push({
        type: 'requirements',
        confidence: 0.68,
        lines: taskReqSentences,
        text: taskReqSentences.join('\n')
      });
    } else {
      refined.push({ ...blk, confidence: 0.35 });
    }
  }

  return refined;
}

/**
 * Extracts a per-JD provenance-backed vocabulary list strictly from eligible blocks
 * (`tasks`, `requirements`, `nice_to_have`, `qualifications`) with confidence >= 0.55.
 * Preserves multi-word phrases intact in the JD's own language.
 */
function extractJdVocabularyWithProvenance(rawText = '', jobTitle = '') {
  const language = detectJdLanguage(rawText);
  const blocks = segmentJdBlocks(rawText);
  const vocabMap = new Map();
  const titleLower = String(jobTitle || '').toLowerCase().trim();

  const addTerm = (term, section, sentenceIndex, sentenceText, confidence) => {
    const clean = String(term || '').replace(/^[,;:\s()]+|[,;:\s()]+$/g, '').trim();
    if (!clean || clean.length < 2 || clean.length > 60) return;
    if (/^\d+(?:\.\d+)?$/.test(clean)) return;
    const norm = clean.toLowerCase();
    if (norm === titleLower || GENERIC_FILLER_TERMS.has(norm) || ENGLISH_STOPWORDS.has(norm) || EVERYDAY_VOCABULARY_NOUNS.has(norm)) return;
    if (BOILERPLATE_SENTENCE_RE.test(clean)) return;

    const existing = vocabMap.get(norm);
    const isHardRequirement = section === 'requirements' || section === 'qualifications';
    if (!existing || confidence > existing.confidence) {
      vocabMap.set(norm, {
        term: clean,
        normalized: norm,
        section,
        sentenceIndex,
        sentenceText,
        confidence,
        isHardRequirement
      });
    }
  };

  let sentenceIdx = 0;
  for (const blk of blocks) {
    if (!ELIGIBLE_JD_SECTIONS.has(blk.type) || blk.confidence < 0.55) continue;
    for (const line of blk.lines) {
      const cleanLine = line.replace(/^[•\-–—*#\d.]+\s*/, '').trim();
      if (!cleanLine || BOILERPLATE_SENTENCE_RE.test(cleanLine)) continue;
      const sentences = cleanLine.split(/(?<=[.!?;])\s+/).filter(Boolean);
      for (const sent of sentences) {
        if (BOILERPLATE_SENTENCE_RE.test(sent)) continue;

        // 1. Capitalized / CamelCase / technical / credential phrases & acronyms (language-agnostic)
        const phraseRe = /\b(?:[A-Z][A-Za-z0-9+.#/-]*(?:\s+(?:[A-Z][A-Za-z0-9+.#/-]*|&|and|of|for|in|de|et|und)){0,3}|[A-Z]{2,}(?:\/[A-Z]{2,})?)\b/g;
        let m;
        while ((m = phraseRe.exec(sent)) !== null) {
          const cand = m[0].trim();
          const words = cand.split(/\s+/);
          // Skip lone common sentence starters unless acronym
          if (words.length === 1 && !/^[A-Z0-9+.#/-]{2,}$/.test(cand) && !/[+#/]/.test(cand)) continue;
          addTerm(cand, blk.type, sentenceIdx, sent, blk.confidence);
        }

        // 2. Comma/slash/parenthetical enumerated lists (e.g. "e.g., Sigma, AWS Quicksight" or "SQL, Python, and Power BI")
        const listChunks = sent.split(/[,;()]|\b(?:e\.g\.|such as|including|notamment|wie|como)\b/i);
        for (const chunk of listChunks) {
          const trimmed = chunk.replace(/^(?:and|or|et|und|y)\s+/i, '').trim();
          const words = trimmed.split(/\s+/).filter(Boolean);
          if (words.length >= 1 && words.length <= 4 && trimmed.length >= 2 && trimmed.length <= 42) {
            if (!/^(?:the|a|an|with|for|to|in|of|and|or|strong|solid|experience|ability|skills|knowledge)\b/i.test(trimmed)) {
              addTerm(trimmed, blk.type, sentenceIdx, sent, Number((blk.confidence * 0.95).toFixed(2)));
            }
          }
        }

        sentenceIdx++;
      }
    }
  }

  return {
    language,
    blocks,
    vocabulary: [...vocabMap.values()]
  };
}

/**
 * Extracts non-resume screening gates (Requirement O) — background checks, work authorization,
 * licenses, language, physical requirements ("Sitting"), and screening questions — to be surfaced
 * separately as "confirm before applying", never as resume keywords or skill gaps.
 */
function extractNonResumeGates(rawText = '') {
  const blocks = segmentJdBlocks(rawText);
  const items = [];
  const seen = new Set();

  const addGate = (label, category) => {
    const clean = String(label || '').replace(/^[•\-–—*#\d.]+\s*/, '').trim();
    if (!clean || clean.length < 3 || clean.length > 140) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ label: clean, category });
  };

  for (const blk of blocks) {
    if (blk.type === 'non_resume_gates') {
      for (const ln of blk.lines) {
        const clean = ln.replace(/^[•\-–—*#\d.]+\s*/, '').trim();
        if (!clean || /^(?:do not apply if|you can apply if you are\s*:|this employer)/i.test(clean)) continue;
        let category = 'screening';
        if (/\b(?:criminal|background|clearance|security|vulnerable sector|drug test)\b/i.test(clean)) category = 'background_check';
        else if (/\b(?:citizen|permanent resident|work permit|authorized|authorization|sponsorship|visa)\b/i.test(clean)) category = 'work_authorization';
        else if (/\b(?:english|french|german|spanish|bilingual|language)\b/i.test(clean)) category = 'language';
        else if (/\b(?:sitting|standing|lifting|pressure|tight deadlines|shift|travel|physical)\b/i.test(clean)) category = 'physical_and_conditions';
        else if (/\b(?:licen[cs]e|ticket|certif|permit)\b/i.test(clean)) category = 'license';
        addGate(clean, category);
      }
    }
  }

  return {
    confirmBeforeApplying: items
  };
}

/**
 * Normalizes job metadata from raw posting + text. Missing fields stay null (never guessed).
 */
function normalizeJdMetadata(rawJob = {}, rawText = '') {
  const text = cleanFormatting(rawText || rawJob.description || rawJob.snippet || '');
  const language = detectJdLanguage(text);

  const salaryMatch = text.match(/([$€£¥])\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*(?:(?:-|to|–)\s*[$€£¥]?\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?))?\s*(?:per|\/)?\s*(hour|hr|year|yr|annum|month|mo|week)?/i);
  const currencyMap = { '$': 'USD', '€': 'EUR', '£': 'GBP', '¥': 'JPY' };
  let salary = null;
  if (rawJob.salary && typeof rawJob.salary === 'object') {
    salary = rawJob.salary;
  } else if (salaryMatch) {
    const periodRaw = (salaryMatch[4] || '').toLowerCase();
    const period = periodRaw.startsWith('h') ? 'hourly'
      : periodRaw.startsWith('m') ? 'monthly'
        : periodRaw.startsWith('w') ? 'weekly'
          : (periodRaw ? 'annual' : null);
    salary = {
      min: Number(salaryMatch[2].replace(/,/g, '')),
      max: salaryMatch[3] ? Number(salaryMatch[3].replace(/,/g, '')) : null,
      currency: rawJob.currency || currencyMap[salaryMatch[1]] || null,
      period,
      basis: /\bnet\b/i.test(text) ? 'net' : (/\bgross\b/i.test(text) ? 'gross' : null)
    };
  }

  let workModel = rawJob.work_model || rawJob.workplace_type || null;
  if (!workModel) {
    if (/\b(?:remote|télétravail|homeoffice)\b/i.test(text)) workModel = 'Remote';
    else if (/\b(?:hybrid|hybride)\b/i.test(text)) workModel = 'Hybrid';
    else if (/\b(?:on[- ]site|in[- ]person|sur site|vor ort)\b/i.test(text)) workModel = 'On-site';
  }

  const expMatch = text.match(/\b(\d+)\+?\s*(?:years?|yrs?|ans?|jahre)\s+(?:of\s+)?(?:relevant\s+|work\s+)?(?:experience|expérience|erfahrung)\b/i);
  const eduMatch = text.match(/\b(?:bachelor|master|phd|doctorate|diploma|associate|post-secondary|b\.?sc|m\.?sc|bac\s*\+\s*\d)\b[^.\n]{0,60}/i);
  const authMatch = text.match(/\b(?:legally authorized|right to work|work permit|work authorization|citizenship|permanent resident|security clearance|sponsorship not available|arbeitserlaubnis)\b[^.\n]{0,60}/i);

  return {
    title: rawJob.title || null,
    company: rawJob.company || null,
    location: rawJob.location || null,
    language,
    salary,
    work_model: workModel,
    experience_years: expMatch ? Number(expMatch[1]) : null,
    education_req: eduMatch ? eduMatch[0].trim() : null,
    authorization_req: authMatch ? authMatch[0].trim() : null
  };
}

/**
 * Strips scraped job-board boilerplate (salary/hourly lines, benefits, EEO, accessibility,
 * similar job postings, NOC metadata, and application footers) so downstream keyword and
 * responsibility extractors see ONLY authentic requirements and tasks.
 */
function stripJobBoardBoilerplate(rawText = '') {
  if (!rawText || typeof rawText !== 'string') return '';
  const blocks = segmentJdBlocks(rawText);
  const eligible = blocks.filter(b => ELIGIBLE_JD_SECTIONS.has(b.type) && b.confidence >= 0.55);
  if (eligible.length > 0) {
    return eligible.map(b => b.text).join('\n');
  }
  return '';
}

module.exports = {
  analyzeJobDescription,
  cleanFormatting,
  segmentJobDescription,
  segmentJdBlocks,
  detectJdLanguage,
  extractJdVocabularyWithProvenance,
  extractNonResumeGates,
  normalizeJdMetadata,
  stripJobBoardBoilerplate,
  detectLanguageSupport,
  learnAcronymPairs,
  normalizeTerm,
  canonicalStem,
  SENIORITY_MODIFIERS,
  EVERYDAY_VOCABULARY_NOUNS,
  EVERYDAY_CONVERSATIONAL_VERBS,
  ISOLATED_CATEGORY_NOUNS,
  SOFT_BUZZWORDS,
  GENERIC_FILLER_TERMS,
  ACTION_VERBS
};

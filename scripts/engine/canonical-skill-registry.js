'use strict';

/**
 * scripts/engine/canonical-skill-registry.js
 * Universal Cross-Domain Canonical Skill Alias Registry & Prose-Clause Guard.
 *
 * Implements career-ops exact-alias canonicalization across global industries:
 * - Maps alternate spellings of the SAME competency (e.g. "REST APIs" / "REST API"
 *   -> "RESTful APIs", "k8s" -> "Kubernetes", "EMR" -> "EHR", "US GAAP" -> "GAAP")
 *   so Feed Cards and Tailor Modals never split one skill into duplicate chips.
 * - Strictly NO umbrella aliasing ("cloud" never aliases to "AWS"; "backend"
 *   never aliases to "Spring Boot"). Upward child->parent satisfaction belongs in
 *   taxonomy-resolver + noc.json, never here.
 */

const CANONICAL_ALIASES = Object.freeze({
  // Software, Cloud, APIs & Data
  'rest api': 'RESTful APIs',
  'rest apis': 'RESTful APIs',
  'restful': 'RESTful APIs',
  'restful api': 'RESTful APIs',
  'restful apis': 'RESTful APIs',
  'rest api development': 'RESTful APIs',
  'restful web services': 'RESTful APIs',
  'k8s': 'Kubernetes',
  'kubernetes': 'Kubernetes',
  'postgres': 'PostgreSQL',
  'postgresql': 'PostgreSQL',
  'nodejs': 'Node.js',
  'node.js': 'Node.js',
  'vuejs': 'Vue.js',
  'vue.js': 'Vue.js',
  'nextjs': 'Next.js',
  'next.js': 'Next.js',
  'cicd': 'CI/CD',
  'ci/cd': 'CI/CD',
  'ci/cd pipeline': 'CI/CD',
  'ci/cd pipelines': 'CI/CD',
  'continuous integration': 'CI/CD',
  'continuous delivery': 'CI/CD',
  'microservices': 'Microservices',
  'microservices architecture': 'Microservices',
  'golang': 'Go',
  'llm': 'LLMs',
  'llms': 'LLMs',
  'large language model': 'LLMs',
  'large language models': 'LLMs',
  'rag': 'RAG',
  'retrieval augmented generation': 'RAG',
  'retrieval-augmented generation': 'RAG',
  'nlp': 'NLP',
  'natural language processing': 'NLP',
  'otel': 'OpenTelemetry',
  'opentelemetry': 'OpenTelemetry',
  'graphql': 'GraphQL',
  'typescript': 'TypeScript',
  'javascript': 'JavaScript',
  'sql': 'SQL',
  'aws': 'AWS',
  'amazon web services': 'AWS',
  'gcp': 'GCP',
  'google cloud platform': 'GCP',
  'azure': 'Azure',
  'microsoft azure': 'Azure',
  'github actions': 'GitHub Actions',
  'gitlab ci': 'GitLab CI',
  'power bi': 'Power BI',
  'c#': 'C#',
  'c++': 'C++',
  '.net': '.NET',
  'asp.net core': 'ASP.NET Core',
  'entity framework core': 'Entity Framework Core',
  'ef core': 'Entity Framework Core',
  'scikit-learn': 'scikit-learn',
  'sklearn': 'scikit-learn',
  'hugging face': 'Hugging Face',
  'huggingface': 'Hugging Face',
  'spring boot': 'Spring Boot',

  // Healthcare & Clinical Nursing
  'ehr': 'EHR',
  'emr': 'EHR',
  'electronic health record': 'EHR',
  'electronic health records': 'EHR',
  'electronic medical record': 'EHR',
  'electronic medical records': 'EHR',
  'icu': 'ICU',
  'intensive care unit': 'ICU',
  'picu': 'PICU',
  'pediatric intensive care unit': 'PICU',
  'bls': 'BLS',
  'basic life support': 'BLS',
  'acls': 'ACLS',
  'advanced cardiovascular life support': 'ACLS',
  'advanced cardiac life support': 'ACLS',
  'rn': 'RN',
  'registered nurse': 'RN',

  // Finance, Accounting & Compliance
  'gaap': 'GAAP',
  'us gaap': 'US GAAP',
  'generally accepted accounting principles': 'GAAP',
  'ifrs': 'IFRS',
  'international financial reporting standards': 'IFRS',
  'cpa': 'CPA',
  'certified public accountant': 'CPA',
  'cfa': 'CFA',
  'chartered financial analyst': 'CFA',
  'dcf': 'DCF',
  'discounted cash flow': 'DCF',
  'sec reporting': 'SEC Reporting',

  // Engineering, Operations, Delivery & Marketing
  'autocad': 'AutoCAD',
  'bim': 'BIM',
  'building information modeling': 'BIM',
  'fea': 'FEA',
  'finite element analysis': 'FEA',
  'lean six sigma': 'Lean Six Sigma',
  'lean six-sigma': 'Lean Six Sigma',
  'six sigma': 'Six Sigma',
  'six-sigma': 'Six Sigma',
  'certified scrum master': 'Certified ScrumMaster',
  'certified scrummaster': 'Certified ScrumMaster',
  'certified scrum product owner': 'CSPO',
  'cspo': 'CSPO',
  'pmp': 'PMP',
  'pmi acp': 'PMI-ACP',
  'pmi-acp': 'PMI-ACP',
  'prince 2': 'PRINCE2',
  'prince2': 'PRINCE2',
  'revops': 'RevOps',
  'revenue operations': 'RevOps',
  'abm': 'ABM',
  'account based marketing': 'ABM',
  'account-based marketing': 'ABM',
  'seo': 'SEO',
  'search engine optimization': 'SEO',
  'know your customer': 'Know Your Customer',
  'kyc': 'KYC',
  'aml/kyc': 'AML/KYC',
  'ga4': 'GA4',
  'sap erp': 'SAP ERP',
  'erp': 'ERP'
});

const CASE_SENSITIVE_ALIASES = Object.freeze({
  go: 'Go',
  safe: 'SAFe',
  r: 'R',
  c: 'C'
});

const MODAL_OR_FILLER_CLAUSE_RE = /\b(?:is not|are not|not required|will be|should be|must be|ability to|with the|to ensure|how to|such as|who can|you will|you have|we are|looking for|no direct|people management|demonstrated capability|make tradeoffs|adhere to|currently pursuing|recently completed|immediate start|application process|next steps|equal opportunity|fdic|insured bank|members fdic|personal days|tool stipend|shift allowance|holiday allowance|pension|superannuation|salary packaging|rrsp|wsib|urlaubstage|tarifvertrag|mutuelle|epf|cpf|gratuity|annual wage supplement|flight allowance|visa sponsorship|vale[- ]refei[cç][aã]o|fgts|tuition reimbursement|sign[- ]on bonus|13th month|concepts like|expertise with|non-internship)\b|\bto\s+(?:ship|develop|build|deliver|support|ensure|drive|manage|create|maintain)\b/i;
const IMPERATIVE_OR_GERUND_CLAUSE_RE = /^(?:implement|implementing|enhance|enhancing|deliver|delivering|participate|participating|troubleshoot|troubleshooting|contribute|contributing|explain|explaining|adapt|adapting|collaborate|collaborating|maintain|maintaining|develop|developing|integrate|integrating|resolve|resolving|write|writing|work|working|strengthen|strengthening|understand|understanding|ensure|ensuring|identify|identifying|support|supporting|focus|focusing|align|aligning|translate|translating|produce|producing|conceptualize|conceptualizing|mentor|mentoring|document|documenting|influence|influencing|encompass|encompassing|test|testing|triage|triaging|adhere|adhering|critically|effectively)\s+/i;
const SOFT_PROSE_MODIFIER_RE = /^(?:well-structured|high-quality|low-latency|scalable|maintainable|practical|iterative|meaningful|effective|clear|efficient|clean|user-friendly|dependable|modern|actionable|non-technical|versatile|skilled|easy-to-understand|excited|curious|intellectually|proactive|comfortable|actively|constructively|equivalent|especially|additional|limited|collaborative|measurable|reliable)\s+/i;
const GENERIC_PEOPLE_NOUN_RE = /^(?:testers?|developers?|stakeholders?|colleagues?|teammates?|coworkers?|clients?|customers?|users?|patients?|students?|guests?|vendors?|suppliers?|managers?|audiences?|technical audiences?)$/i;
const GENERIC_OUTCOME_HEAD_RE = /^(?:(?:[a-z-]+\s+){0,2})(?:performance|reliability|maintainability|efficiency|functionality|standards?|cycles?|challenges?|outcomes?|enhancements?|improvements?|deliverables?|practices?|code|experiences?|terms?|skillset|expertise|roadmaps?|framework|frameworks|environments?|supervision|manner|interactions|guidelines|meetings|tradeoffs|authority|pace|capability|guides|tickets|costs|architecture|architectures|records|consistency|calls|designs|controls|process|steps|information|days|stipend|studies)$/i;
const UI_WIDGET_OR_QUESTION_RE = /^(?:(?:copy\s+link|what['’]?s\s+wrong\??|report\s+(?:this\s+)?job|save\s+job|apply\s+now|offers?\s+mentorship|provides?\s+diversity|equal\s+opportunity(?:\s+employer)?|area\s+of\s+work|immediate\s+start|application\s+process|platform\s+information|next\s+steps|column\s+[a-z0-9]+|not\s+an?\s+fdic.*|members?\s+fdic|choice|cegep|ps)|(?:what|who|where|when|why|how)\s+(?:we|you|they|it|is|are|can|to)\b|(?:student|graduate)\s+of\b|(?:operation|development)\s+of\s+(?:computer-based|applied)\s+(?:systems?|software)|integrated\s+information\s+systems?|reliability\s+of\s+system\s+designs?)/i;
const DANGLING_EDGE_MODIFIER_RE = /(?:(?:^|\s)(?:in|of|to|for|with|on|at|from|by|the|an|and|or|fast|any|easy-to-understand)|\s+a|\b(?:with|in|of|to|for|around|about)\s+(?:a|an|the)\s+[a-z-]+)$/i;
const TRUNCATED_FRAGMENT_RE = /(?:[\/&+]\s*$|^[A-Z]\/[A-Z]$|\b(?:of|in|for|with|and|or)\s+[A-Z]\.?$|^(?:sc|ba|bs|ma|ms|bsc|msc|beng|meng|llb|mba)$)/i;
const PROTECTED_TWO_LETTER_PAIRS_RE = /^(?:a\/b|p&l|m&a|r&d|q&a|f&b)$/i;
const UNBALANCED_OR_COLON_PREFIX_RE = /(?:^[A-Za-z][^:]{1,35}:\s+.+|\)\s+[a-z])/i;

/**
 * Resolves exact spelling aliases to a canonical display string.
 * Unknown terms pass through trimmed without aggressive title-casing.
 *
 * @param {string} rawTerm
 * @returns {string}
 */
function canonicalizeSkillAlias(rawTerm) {
  const cleaned = String(rawTerm || '')
    .replace(/\s+/g, ' ')
    .replace(/^[•\-*\u2022]+\s*/, '')
    .replace(/[.,;:!?]+$/, '')
    .trim();
  if (!cleaned) return '';

  const exactCase = CASE_SENSITIVE_ALIASES[cleaned.toLowerCase()];
  if (exactCase && cleaned === exactCase) {
    return exactCase;
  }
  if (cleaned === 'Node') {
    return 'Node.js';
  }

  const lower = cleaned.toLowerCase();
  // Avoid aliasing lowercase English words 'go' / 'safe' / 'c' / 'r' as skills via lower lookup
  if (Object.prototype.hasOwnProperty.call(CASE_SENSITIVE_ALIASES, lower)) {
    return cleaned;
  }

  return CANONICAL_ALIASES[lower] || cleaned;
}

/**
 * Rejects full-sentence responsibility prose, negated clauses, and long fragments
 * so they never leak into skill chips or Missing Skills to Confirm.
 *
 * @param {string} term
 * @returns {boolean}
 */
function isProseClauseNoise(term) {
  const clean = String(term || '').trim();
  if (!clean) return true;
  if (clean.length > 52) return true;

  const openP = (clean.match(/\(/g) || []).length;
  const closeP = (clean.match(/\)/g) || []).length;
  const openB = (clean.match(/\[/g) || []).length;
  const closeB = (clean.match(/\]/g) || []).length;
  if (openP !== closeP || openB !== closeB) return true;
  if (UNBALANCED_OR_COLON_PREFIX_RE.test(clean)) return true;
  if (/^\d+\+?\s*(?:to\s*\d+\+?\s*)?(?:years?|yrs?|months?)\b/i.test(clean)) return true;
  if (TRUNCATED_FRAGMENT_RE.test(clean) && !PROTECTED_TWO_LETTER_PAIRS_RE.test(clean)) return true;
  if (UI_WIDGET_OR_QUESTION_RE.test(clean)) return true;
  if (DANGLING_EDGE_MODIFIER_RE.test(clean) && !/^(?:ci\/cd|go|c)$/i.test(clean)) return true;

  const words = clean.split(/\s+/);
  if (words.length > 5) return true;
  if (MODAL_OR_FILLER_CLAUSE_RE.test(clean)) return true;
  if (words.length >= 2 && (IMPERATIVE_OR_GERUND_CLAUSE_RE.test(clean) || SOFT_PROSE_MODIFIER_RE.test(clean))) return true;
  if (GENERIC_PEOPLE_NOUN_RE.test(clean)) return true;
  if (!CANONICAL_ALIASES[clean.toLowerCase()] && !/^(?:microservices[- ]based\s+)?(?:enterprise|cloud|event[- ]driven|software|system)\s+architecture$/i.test(clean) && GENERIC_OUTCOME_HEAD_RE.test(clean)) return true;
  if (/^(?:[a-z]+\s+delivery|delivery\s+[a-z]+)$/i.test(clean) && !/\b(?:ci\/cd|continuous)\b/i.test(clean)) return true;
  if (/\b(?:is|are|was|were|be|been|being)\s*$/i.test(clean)) return true;

  return false;
}

/**
 * Boundary-aware exact token/phrase matcher across all languages, frameworks, and credentials.
 * Uses `[a-z0-9+#]` token boundaries with dot-prefix awareness so `"Java."`, `"REST/GraphQL"`,
 * `"Node.js"`, `"Vue.js"`, and `"ASP.NET"` (`".NET"`) match cleanly, while `"JavaScript"` never
 * matches `"Java"`, `"NoSQL"` never matches `"SQL"`, `"SCADA"` never matches `"CAD"`, `"Django"`
 * never matches `"Go"`, `"React"` never matches `"R"`, `"C#"`/`"C++"` never match `"C"`, and
 * `"Rails"` never matches `"AI"`.
 *
 * @param {string} text
 * @param {string} term
 * @returns {boolean}
 */
function hasExactToken(text, term) {
  const haystack = String(text || '').toLowerCase();
  const needle = String(term || '').toLowerCase().trim();
  if (!haystack || !needle) return false;

  const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const startBoundary = needle.startsWith('.')
    ? '(?:^|[^0-9+#]|[a-z])'
    : '(?:^|[^a-z0-9+#])';
  const endBoundary = '(?:$|[^a-z0-9+#])';
  return new RegExp(`${startBoundary}${esc}${endBoundary}`, 'i').test(haystack);
}

/**
 * Universal Commonwealth / UK / US / International English spelling normalizer
 * across clinical, engineering, legal, and business domains.
 */
function normalizeGlobalEnglishSpelling(str = '') {
  return String(str || '')
    .toLowerCase()
    .replace(/\bpaed(iatric\w*|agog\w*)\b/g, 'ped$1')
    .replace(/\banaesth(esi\w*|etic\w*)\b/g, 'anesth$1')
    .replace(/\bhaem(atolog\w*|orrhag\w*|oglobin|odialysis|ostasis)\b/g, 'hem$1')
    .replace(/\borthopaed(ic\w*)\b/g, 'orthoped$1')
    .replace(/\bgynaec(olog\w*)\b/g, 'gynec$1')
    .replace(/\boesophag(\w*)\b/g, 'esoph$1')
    .replace(/\bdiarrhoea\b/g, 'diarrhea')
    .replace(/([a-z]{3,})isation(s?)\b/g, '$1ization$2')
    .replace(/([a-z]{3,})ising\b/g, '$1izing')
    .replace(/([a-z]{3,})ised\b/g, '$1ized')
    .replace(/([a-z]{3,})iser(s?)\b/g, '$1izer$2')
    .replace(/\b(anal|catal|par|dial)ys(e|es|ing|ed)\b/g, '$1yz$2')
    .replace(/\b(col|behavi|lab|fav|hon|vig|endeav|harb|val)our(s?|ed|ing)\b/g, '$1or$2')
    .replace(/\b(cent|met|lit|fib|calib|theat)re(s?)\b/g, '$1er$2')
    .replace(/\b(catalog|dialog|analog|homolog)ue(s?)\b/g, '$1$2')
    .replace(/\b(licen|defen|offen|preten)ce(s?)\b/g, '$1se$2')
    .replace(/\bpractise(d|s)?\b/g, 'practice$1')
    .replace(/\bpractising\b/g, 'practicing')
    .replace(/\baluminium\b/g, 'aluminum')
    .replace(/\btyre(s?)\b/g, 'tire$1')
    .replace(/\bcheque(s?)\b/g, 'check$1')
    .replace(/\b(model|counsel|label|travel|signal|cancel|channel|panel|level|tunnel)l(ing|ed|er|ers)\b/g, '$1$2');
}

module.exports = {
  CANONICAL_ALIASES,
  canonicalizeSkillAlias,
  isProseClauseNoise,
  hasExactToken,
  normalizeGlobalEnglishSpelling
};

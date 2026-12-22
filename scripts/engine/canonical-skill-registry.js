'use strict';

/**
 * scripts/engine/canonical-skill-registry.js
 * Universal Cross-Domain Canonical Skill Alias Registry & Prose-Clause Guard.
 *
 * Implements exact-alias canonicalization across global industries:
 * - Maps alternate spellings of the SAME competency (e.g. "REST APIs" / "REST API"
 *   -> "RESTful APIs", "k8s" -> "Kubernetes", "EMR" -> "EHR", "US GAAP" -> "GAAP")
 *   so Feed Cards and Tailor Modals never split one skill into duplicate chips.
 * - Strictly NO umbrella aliasing ("cloud" never aliases to "AWS"; "backend"
 *   never aliases to "Spring Boot"). Upward child->parent satisfaction belongs in
 *   taxonomy-resolver + noc.json, never here.
 */

const fs = require('fs');
const path = require('path');

/**
 * Loads balanced 15-industry canonical skill aliases & standalone tools from
 * data/taxonomies/skill-aliases.json once at module boot (Phase 154: zero hardcoded JS dictionaries).
 */
function loadExternalSkillRegistry() {
  const aliases = {};
  const standaloneTools = [];
  let caseSensitive = { go: 'Go', safe: 'SAFe', r: 'R', c: 'C' };
  const familyStats = {};

  try {
    const jsonPath = path.join(__dirname, '..', '..', 'data', 'taxonomies', 'skill-aliases.json');
    if (fs.existsSync(jsonPath)) {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      if (parsed && typeof parsed.case_sensitive_aliases === 'object') {
        caseSensitive = { ...caseSensitive, ...parsed.case_sensitive_aliases };
      }
      for (const [familyName, fam] of Object.entries(parsed.families || {})) {
        let count = 0;
        if (fam && typeof fam.aliases === 'object') {
          for (const [k, v] of Object.entries(fam.aliases)) {
            aliases[String(k).toLowerCase().trim()] = String(v).trim();
            count++;
          }
        }
        if (fam && Array.isArray(fam.standalone_tools)) {
          for (const tool of fam.standalone_tools) {
            const clean = String(tool || '').trim();
            if (clean) {
              standaloneTools.push(clean);
              count++;
            }
          }
        }
        familyStats[familyName] = count;
      }
    }
  } catch (err) {
    console.warn(`⚠️ [SkillRegistry] Failed to load data/taxonomies/skill-aliases.json: ${err.message}`);
  }

  return {
    CANONICAL_ALIASES: Object.freeze(aliases),
    STANDALONE_GLOBAL_TOOLS: Object.freeze([...new Set(standaloneTools)]),
    CASE_SENSITIVE_ALIASES: Object.freeze(caseSensitive),
    SKILL_REGISTRY_FAMILY_STATS: Object.freeze(familyStats)
  };
}

const {
  CANONICAL_ALIASES,
  STANDALONE_GLOBAL_TOOLS,
  CASE_SENSITIVE_ALIASES,
  SKILL_REGISTRY_FAMILY_STATS
} = loadExternalSkillRegistry();

const LEADING_UNICODE_LIST_MARKER_RE = /^(?:\s*(?:[-*•\u00B7\u2022\u2023\u2043\u2219\u25AA\u25AB\u25A0\u25A1\u25CF\u25CB\u25E6\u25C6\u25C7\u25B8-\u25BB\u203A\u00BB\u2192\u2794\u279C\u27A2\u27A4\u2713\u2714\u2611\u2013\u2014\u2212\u2460-\u2473]+|\d{1,2}(?:[.)]\s+|[、．）]\s*)|[(（][a-zA-Z0-9]{1,2}[)）]\s+|(?:[a-z][.)]|[A-Z]\))\s+))+/;

/**
 * Strips all leading global Unicode bullet glyphs, en/em dashes, and numbered/lettered list markers.
 * Protects dotted/symbolic skill names (.NET, C#, C++, Node.js, P.Eng).
 *
 * @param {string} rawStr
 * @returns {string}
 */
function stripLeadingListMarker(rawStr) {
  return String(rawStr || '').replace(LEADING_UNICODE_LIST_MARKER_RE, '').trim();
}

const MODAL_OR_FILLER_CLAUSE_RE = /\b(?:is not|are not|not required|will be|should be|must be|must have|must possess|must hold|candidates? must|applicants? must|ability to|with the|to ensure|how to|such as|who can|you will|you have|we are|looking for|no direct|people management|demonstrated capability|make tradeoffs|adhere to|currently pursuing|recently completed|immediate start|application process|next steps|equal opportunity|fdic|insured bank|members fdic|personal days|tool stipend|shift allowance|holiday allowance|pension|superannuation|salary packaging|rrsp|wsib|urlaubstage|tarifvertrag|mutuelle|epf|cpf|gratuity|annual wage supplement|flight allowance|visa sponsorship|vale[- ]refei[cç][aã]o|fgts|tuition reimbursement|sign[- ]on bonus|13th month|concepts like|expertise with|non-internship)\b|\bto\s+(?:ship|develop|build|deliver|support|ensure|drive|manage|create|maintain|design|evolve|continuously|rapidly|effectively)\b/i;
const IMPERATIVE_OR_GERUND_CLAUSE_RE = /^(?:implement|implementing|enhance|enhancing|deliver|delivering|participate|participating|troubleshoot|troubleshooting|contribute|contributing|explain|explaining|adapt|adapting|collaborate|collaborating|maintain|maintaining|develop|developing|integrate|integrating|resolve|resolving|write|writing|work|working|strengthen|strengthening|understand|understanding|ensure|ensuring|identify|identifying|support|supporting|focus|focusing|align|aligning|translate|translating|produce|producing|conceptualize|conceptualizing|mentor|mentoring|document|documenting|influence|influencing|encompass|encompassing|test|testing|triage|triaging|adhere|adhering|deploy|deploying|diagnose|diagnosing|monitor|monitoring|evolve|evolving|inform|informing|configure|configuring|automate|automating|facilitate|facilitating|prepare|preparing|critically|effectively|continuously|rapidly|collaboratively|proactively|independently|consistently|efficiently|seamlessly|accurately)\s+/i;
const SOFT_PROSE_MODIFIER_RE = /^(?:well-structured|high-quality|low-latency|scalable|maintainable|practical|iterative|meaningful|effective|clear|efficient|clean|user-friendly|dependable|modern|actionable|non-technical|versatile|skilled|easy-to-understand|excited|curious|intellectually|proactive|comfortable|actively|constructively|equivalent|especially|additional|limited|collaborative|measurable|reliable|prior|previous|former|earlier|job-necessary|demonstrable|demonstrated|verbal|written|passionate|supporter|defining|use)\s+/i;
const COMMITMENT_OR_PURPOSIVE_CLAUSE_RE = /^(?:(?:commitment|willingness|eagerness|desire|dedication|readiness|motivation)\s+to\b|.*\bteams?\s+to\s+[a-z]+\b|(?:enhancement|maintenance|preparation|response)\s+(?:to|of)\b|.*\bto\s+existing(?:\s+ones)?$)/i;
const RFP_WEIGHTED_RUBRIC_RE = /(?:\b\d{1,3}(?:\.\d+)?\s*%$|\b(?:skills?|experience|knowledge|criteria|qualifications?|competenc(?:y|ies)|evaluation)\s*[:\-–]?\s*\d{1,3}(?:\.\d+)?\s*(?:%|pts?|points?)\b)/i;
const GENERIC_PEOPLE_NOUN_RE = /^(?:(?:[a-z/&'-]+\s+){0,2})?(?:testers?|developers?|stakeholders?|colleagues?|teammates?|coworkers?|clients?|customers?|users?|patients?|students?|guests?|vendors?|suppliers?|managers?|audiences?|merchandisers?|marketers?|designers?|administrators?|specialists?|dbas?|architects?|owners?|staff|partners?)$/i;
const GENERIC_OUTCOME_HEAD_RE = /^(?:(?:[a-z-]+\s+){0,2})(?:performance|reliability|maintainability|efficiency|functionality|standards?|cycles?|challenges?|outcomes?|enhancements?|improvements?|deliverables?|practices?|code|experiences?|terms?|skillset|expertise|roadmaps?|framework|frameworks|environments?|supervision|manner|interactions|guidelines|meetings|tradeoffs|authority|pace|capability|guides|tickets|costs|architecture|architectures|records|consistency|calls|designs|controls|process|steps|information|days|stipend|studies)$/i;
const UI_WIDGET_OR_QUESTION_RE = /^(?:(?:copy\s+link|what['’]?s\s+wrong\??|report\s+(?:this\s+)?job|save\s+job|apply\s+now|offers?\s+mentorship|provides?\s+diversity|equal\s+opportunity(?:\s+employer)?|area\s+of\s+work|immediate\s+start|application\s+process|platform\s+information|next\s+steps|column\s+[a-z0-9]+|not\s+an?\s+fdic.*|members?\s+fdic|choice|cegep|ps|b2b|b2c|d2c|ai|domain-specific\s+.*)|(?:what|who|where|when|why|how)\s+(?:we|you|they|it|is|are|can|to)\b|(?:student|graduate)\s+of\b|(?:operation|development)\s+of\s+(?:computer-based|applied)\s+(?:systems?|software)|integrated\s+information\s+systems?|reliability\s+of\s+system\s+designs?)/i;
const DANGLING_EDGE_MODIFIER_RE = /(?:(?:^|\s)(?:in|of|to|for|with|on|at|from|by|the|an|and|or|fast|any|easy-to-understand)|\s+a|\b(?:with|in|of|to|for|around|about)\s+(?:a|an|the)\s+[a-z-]+)$/i;
const TRUNCATED_FRAGMENT_RE = /(?:[\/&]\s*$|(?<!\+)\+\s*$|^[A-Z]\/[A-Z]$|\b(?:of|in|for|with|and|or)\s+[A-Z]\.?$|^(?:sc|ba|bs|ma|ms|bsc|msc|beng|meng|llb|mba)$)/i;
const PROTECTED_TRAILING_PLUS_RE = /(?:\+\+|(?:^|\s)(?:security|network|linux|cloud|server|project|data|cysa|pentest|a)\+)$/i;
const PROTECTED_TWO_LETTER_PAIRS_RE = /^(?:a\/b|i\/o|p&l|m&a|r&d|q&a|f&b)$/i;
const UNBALANCED_OR_COLON_PREFIX_RE = /(?:^[A-Za-z][^:]{1,35}:\s+.+|\)\s+[a-z])/i;

/**
 * Resolves exact spelling aliases to a canonical display string.
 * Unknown terms pass through trimmed without aggressive title-casing.
 *
 * @param {string} rawTerm
 * @returns {string}
 */
function canonicalizeSkillAlias(rawTerm) {
  const cleaned = stripLeadingListMarker(
    String(rawTerm || '').replace(/\s+/g, ' ')
  )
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
  const rawTrimmed = String(term || '').trim();
  if (!rawTrimmed) return true;
  const clean = stripLeadingListMarker(rawTrimmed);
  if (!clean) return true;
  if (clean.length > 52) return true;
  if (RFP_WEIGHTED_RUBRIC_RE.test(clean)) return true;
  if (COMMITMENT_OR_PURPOSIVE_CLAUSE_RE.test(clean)) return true;
  if (clean.includes(',') && !/^(?:heating,\s*ventilation,?\s+and\s+air\s+conditioning|environment,\s*health,?\s+and\s+safety)$/i.test(clean)) return true;

  const openP = (clean.match(/\(/g) || []).length;
  const closeP = (clean.match(/\)/g) || []).length;
  const openB = (clean.match(/\[/g) || []).length;
  const closeB = (clean.match(/\]/g) || []).length;
  if (openP !== closeP || openB !== closeB) return true;
  if (UNBALANCED_OR_COLON_PREFIX_RE.test(clean)) return true;
  if (/^\d+\+?\s*(?:to\s*\d+\+?\s*)?(?:years?|yrs?|months?)\b/i.test(clean)) return true;
  if (TRUNCATED_FRAGMENT_RE.test(clean) && !PROTECTED_TWO_LETTER_PAIRS_RE.test(clean) && !PROTECTED_TRAILING_PLUS_RE.test(clean)) return true;
  if (UI_WIDGET_OR_QUESTION_RE.test(clean)) return true;
  if (DANGLING_EDGE_MODIFIER_RE.test(clean) && !/^(?:ci\/cd|go|c)$/i.test(clean)) return true;

  const words = clean.split(/\s+/);
  if (words.length > 5) return true;
  if (MODAL_OR_FILLER_CLAUSE_RE.test(clean)) return true;
  if (words.length >= 2 && (IMPERATIVE_OR_GERUND_CLAUSE_RE.test(clean) || SOFT_PROSE_MODIFIER_RE.test(clean))) return true;
  if (!CANONICAL_ALIASES[clean.toLowerCase()] && GENERIC_PEOPLE_NOUN_RE.test(clean)) return true;
  if (!CANONICAL_ALIASES[clean.toLowerCase()] && !/^(?:microservices[- ]based\s+)?(?:enterprise|cloud|event[- ]driven|software|system)\s+architecture$/i.test(clean) && GENERIC_OUTCOME_HEAD_RE.test(clean)) return true;
  if (/^(?:[a-z]+\s+delivery|delivery\s+[a-z]+)$/i.test(clean) && !/\b(?:ci\/cd|continuous)\b/i.test(clean)) return true;
  if (/^(?:creativity|patterns|errors|degree|outliers|health|drug|passionate|supporter|defining|use)$/i.test(clean)) return true;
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
  STANDALONE_GLOBAL_TOOLS,
  SKILL_REGISTRY_FAMILY_STATS,
  CASE_SENSITIVE_ALIASES,
  LEADING_UNICODE_LIST_MARKER_RE,
  stripLeadingListMarker,
  canonicalizeSkillAlias,
  isProseClauseNoise,
  hasExactToken,
  normalizeGlobalEnglishSpelling
};

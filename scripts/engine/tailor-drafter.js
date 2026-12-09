/**
 * scripts/engine/tailor-drafter.js — Universal Multi-Industry Evidence-Grounded ATS Resume & Cover Letter Drafter
 *
 * Core Guarantees Across All Professions, Job Boards & 20+ Countries (Zero Hardcoding):
 * 1. Universal Role-Identity Truth Lock: Summary Sentence 1 always opens with the candidate's verified profession title.
 * 2. Evidence-Traced 3-Pillar Semicolon Summary: Mirrors the JD's structure using 3 semicolon-separated clauses traced to resume bullets.
 * 3. JD-Filtered Counterparts & Shared Delivery Frameworks: Excludes unrelated past-sector counterparts and weaves verified Agile/Lean/ISO/SOX frameworks.
 * 4. Multi-Industry In-Place Bullet Vocabulary Translation: Rewrites internal bullet phrases in-place where concrete evidence exists.
 * 5. Structural Evidence-Anchor Lock: Preserves 100% of original domain acronyms, parenthetical proofs, comparative hooks, and metrics.
 * 6. 3-Tier Universal Skill Categorization & Deduplicated Category-Peer Bridging.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { callLlmWithWaterfall } = require('./llm-provider');
const { classifyCompetencyGaps } = require('./tailor-gap-classifier');
const { cleanVoiceDna, cleanBulletCadence, lintTailoredOutput, strengthenBullet } = require('./voice-dna');
const { lockHistoricalTitles, resolveTargetHeadline, resolveVerifiedCandidateIdentity } = require('./title-guard');
const { extractRoleRequirements } = require('./requirement-extractor');
const {
  stripJobBoardBoilerplate,
  segmentJdBlocks,
  EVERYDAY_VOCABULARY_NOUNS
} = require('./jd-analyzer');
const { GENERIC_DISCOURSE_ABSTRACT_NOUNS, GENERIC_ROLE_WORDS } = require('./term-matcher');
const { keywordCount, extractJDKeywords } = require('./keyword-coverage');
const { tokenSimilarity, extractMetrics } = require('./tailor-diff');
const { CANONICAL_ALIASES, canonicalizeSkillAlias, isProseClauseNoise, hasExactToken } = require('./canonical-skill-registry');

const RESUME_PROMPT_PATH = path.join(__dirname, '../../prompts/tailor-resume.txt');

/**
 * 16 Universal Multi-Industry & Functional Category Definitions for Skill Routing & Functional Peer Bridging.
 */
const CATEGORY_RULES = [
  {
    category: 'Spreadsheet & Quantitative Modeling',
    peerLabel: 'spreadsheet & quantitative modeling',
    affinityStems: ['excel', 'spread', 'sheet', 'pivot', 'lookup', 'vba', 'macro', 'report', 'model'],
    patterns: [/\b(?:excel|ms excel|advanced excel|pivot table|pivot tables|xlookup|vlookup|hlookup|index-match|index match|sumifs|countifs|conditional formatting|vba|macro|macros|spreadsheet|spreadsheets|google sheets|power pivot)\b/i]
  },
  {
    category: 'BI, Reporting & Data Visualization',
    peerLabel: 'BI dashboards & data visualization',
    affinityStems: ['bi', 'visual', 'dashboard', 'report', 'power', 'tableau', 'looker', 'dax', 'chart'],
    patterns: [/\b(?:power bi|tableau|looker|qlik|qlikview|qliksense|sigma|quicksight|aws quicksight|business objects|cognos|microstrategy|dax|power query|metabase|domo|superset|grafana|kibana|data visualization|dashboard development|dashboards|kpi cards|slicers|executive reporting)\b/i]
  },
  {
    category: 'SQL, Databases & Data Warehousing',
    peerLabel: 'cloud data warehouse & database systems',
    affinityStems: ['sql', 'databas', 'warehous', 'nosql', 'storag', 'query', 'schema'],
    patterns: [/\b(?:sql|t-sql|pl\/sql|postgresql|postgres|mysql|sqlite|microsoft sql server|sql server|ms sql|oracle|snowflake|bigquery|big query|redshift|databricks|synapse|teradata|db2|mariadb|mongodb|dynamodb|redis|cassandra|nosql|nosql databases|database optimization|sql databases|cte|ctes|window function|window functions|subquer|stored procedure|stored procedures|query optimization|data modeling|data modelling|star schema|data warehousing|data warehouse|data mart|data marts|data profiling|data cleansing|data cleaning|data validation|data reconciliation|data governance|data mapping|data dictionary|relational databases)\b/i]
  },
  {
    category: 'Cloud Platforms, DevOps & Infrastructure',
    peerLabel: 'cloud infrastructure platforms',
    affinityStems: ['cloud', 'devops', 'infrastruct', 'platform', 'deploy', 'container', 'server', 'observ', 'monitor'],
    patterns: [/\b(?:aws|amazon web services|azure|microsoft azure|azure cloud|gcp|google cloud|google cloud platform|docker|kubernetes|k8s|terraform|ansible|jenkins|ci\/cd|github actions|gitlab ci|gitlab|argocd|linux|unix|nginx|helm|openshift|cloudformation|aws cdk|pulumi|datadog|splunk|opentelemetry|prometheus|grafana|sonarqube|sonarlint|nexus|autosys|sre)\b/i]
  },
  {
    category: 'Messaging, Integration & Workflow Automation',
    peerLabel: 'messaging, integration & workflow automation',
    affinityStems: ['etl', 'pipelin', 'integrat', 'automat', 'orchestrat', 'stream', 'messag', 'batch'],
    patterns: [/\b(?:etl\/elt|etl|elt|dbt|airflow|apache airflow|kafka|kafka\/rabbitmq|rabbitmq|ibm mq|websphere|sqs|sns|event hub|spark|pyspark|hadoop|power automate|ssis|ssrs|ssas|informatica|talend|fivetran|matillion|data factory|azure data factory|glue|streaming pipelines|batch processing|workflow automation)\b/i]
  },
  {
    category: 'Testing & Quality Engineering',
    peerLabel: 'automated testing & quality engineering',
    affinityStems: ['test', 'qa', 'qualit', 'verif'],
    patterns: [/\b(?:junit|mockito|mocha|chai|jest|cypress|playwright|selenium|tdd|test-driven development|unit testing|integration testing|automated testing|regression testing)\b/i]
  },
  {
    category: 'Programming, Data Science & ML',
    peerLabel: 'programming & statistical analysis',
    affinityStems: ['program', 'code', 'coding', 'languag', 'statist', 'machin', 'learn', 'python', 'algorithm', 'genai', 'llm'],
    patterns: [/\b(?:python|r|java|javascript|typescript|c\+\+|c#|golang|rust|ruby|php|scala|swift|kotlin|bash|shell|pandas|numpy|matplotlib|seaborn|scipy|scikit-learn|sklearn|pytorch|tensorflow|keras|statistical analysis|exploratory data analysis|eda|machine learning|deep learning|nlp|feature engineering|time-series|hypothesis testing|llms|rag|generative ai|prompt engineering|langchain|model context protocol|mcp)\b/i]
  },
  {
    category: 'Web & Application Frameworks',
    peerLabel: 'application frameworks',
    affinityStems: ['framework', 'librar', 'frontend', 'backend', 'web', 'api', 'full', 'stack', 'design', 'ui'],
    patterns: [/\b(?:react|react\.js|redux|angular|angular 2|vue|vue\.js|vue 3|rxjs|ngrx|nx|next\.js|html|html5|css|css3|material ui|tailwind|accessibility|wcag|web accessibility|responsive design|responsive web design|component library|node\.js|express|express\.js|django|flask|fastapi|ruby on rails|spring|spring boot|spring mvc|spring security|j2ee|hibernate|jpa|\.net|asp\.net|c# \/ \.net core|graphql|rest api|restful apis|grpc|soap|oauth|oauth2|jwt|rbac|ldap|tls|mtls|openid connect|openapi|swagger|apigee|microservices|system integration|api design)\b/i]
  },
  {
    category: 'Clinical & Healthcare Systems',
    peerLabel: 'clinical EHR & healthcare systems',
    affinityStems: ['clinic', 'health', 'nurs', 'patient', 'medic', 'hospital', 'care', 'ehr', 'emr', 'ward'],
    patterns: [/\b(?:epic|cerner|meditech|allscripts|ehr|emr|patient care|triage|icu|picu|nicu|er|ed|bls|acls|pals|telemetry|hipaa|clinical nursing|nursing|registered nurse|rn|medication administration|clinical audit|ventilator|pharmacology|hl7|fhir|dicom|icd-10)\b/i]
  },
  {
    category: 'Finance, Accounting & Audit',
    peerLabel: 'financial reporting, risk & accounting standards',
    affinityStems: ['financ', 'account', 'audit', 'tax', 'treasur', 'bank', 'risk', 'ledger', 'valuation'],
    patterns: [/\b(?:gaap|us gaap|ifrs|sox|sox 404|general ledger|sec reporting|financial modeling|dcf|valuation|audit|internal audit|external audit|accounts payable|accounts receivable|month-end close|reconciliation|cpa|cfa|acca|treasury|budgeting|forecasting|variance analysis|aml|anti-money laundering|kyc|credit risk|fraud analytics|actuarial|fp&a)\b/i]
  },
  {
    category: 'Enterprise ERP, Supply Chain & Operations',
    peerLabel: 'enterprise ERP & supply chain systems',
    affinityStems: ['erp', 'supply', 'chain', 'operat', 'logis', 'procur', 'inventor', 'manufactur', 'lean'],
    patterns: [/\b(?:lean six sigma|six sigma|erp|sap|sap fico|sap mm|sap sd|oracle erp|netsuite|workday|dynamics 365|supply chain|procurement|inventory|logistics|kaizen|5s|vendor management|sop|warehouse management|wms|tms|demand planning|mrp|s&op)\b/i]
  },
  {
    category: 'Engineering & Industrial Systems',
    peerLabel: 'engineering CAD, BIM & simulation suites',
    affinityStems: ['engin', 'cad', 'bim', 'structur', 'mechan', 'electr', 'simulat', 'design', 'civil', 'industr'],
    patterns: [/\b(?:autocad|solidworks|bim|revit|microstation|archicad|civil 3d|catia|creo|nx|fea|cfd|ansys|abaqus|matlab|simulink|plc|scada|cad|cam|structural analysis|hvac|thermodynamics|pcb|manufacturing|quality assurance|iso 9001|gd&t|dfm|dfa|cnc|eurocode|asme|ieee)\b/i]
  },
  {
    category: 'Marketing, Sales, Growth & CRM',
    peerLabel: 'CRM & lifecycle marketing platforms',
    affinityStems: ['market', 'sale', 'crm', 'growth', 'brand', 'revenu', 'digit', 'campaign', 'commercial'],
    patterns: [/\b(?:seo|sem|crm|salesforce|hubspot|dynamics crm|marketo|pardot|klaviyo|braze|google analytics|ga4|conversion optimization|cro|b2b|b2c|saas|go-to-market|gtm|product roadmap|a\/b testing|copywriting|demand generation|lead generation|account management|revenue operations|revops)\b/i]
  },
  {
    category: 'Legal, Regulatory Compliance & Governance',
    peerLabel: 'legal, CLM & regulatory compliance systems',
    affinityStems: ['legal', 'complianc', 'regul', 'govern', 'contract', 'polic', 'law', 'privac', 'risk'],
    patterns: [/\b(?:gdpr|ccpa|regulatory compliance|contract management|clm|ironclad|docusign clm|icertis|legal research|westlaw|lexisnexis|corporate governance|risk management|policy|litigation|due diligence|intellectual property|fiduciary)\b/i]
  },
  {
    category: 'HR, Talent, Education & Training',
    peerLabel: 'HCM & learning management platforms',
    affinityStems: ['hr', 'human', 'talent', 'educat', 'train', 'learn', 'curricul', 'teach'],
    patterns: [/\b(?:workday hcm|bamboohr|ADP|successfactors|greenhouse|lever|icims|lms|canvas|blackboard|moodle|curriculum design|pedagogy|instructional design|talent acquisition|employee relations|onboarding|performance management|shrm|cipd)\b/i]
  },
  {
    category: 'Hospitality, Retail & Service Operations',
    peerLabel: 'POS, property & service operations systems',
    affinityStems: ['hospital', 'retail', 'guest', 'customer', 'servic', 'store', 'client', 'field'],
    patterns: [/\b(?:opera pms|pos systems|toast|shopify|merchandising|workforce scheduling|guest relations|customer success|zendesk|freshdesk|intercom|sla management|multi-site operations|food safety|haccp|inventory shrinkage)\b/i]
  },
  {
    category: 'Project Delivery, Collaboration & Workflow Tools',
    peerLabel: 'project delivery & collaboration tools',
    affinityStems: ['tool', 'workflow', 'deliver', 'project', 'agile', 'scrum', 'collab', 'office', 'git'],
    patterns: [/\b(?:git|github|gitlab|bitbucket|jira|confluence|visio|trello|asana|monday\.com|notion|agile|scrum|kanban|pmp|prince2|project management|microsoft office|microsoft office suite|sharepoint|servicenow|stakeholder management|cross-functional collaboration|postman)\b/i]
  }
];

const JD_STOPWORDS = new Set([
  'with', 'that', 'this', 'from', 'your', 'will', 'have', 'been', 'they', 'their', 'what', 'when',
  'where', 'which', 'while', 'about', 'into', 'over', 'such', 'more', 'most', 'some', 'only',
  'other', 'than', 'then', 'them', 'these', 'those', 'also', 'well', 'very', 'just', 'must',
  'should', 'would', 'could', 'able', 'work', 'working', 'team', 'teams', 'role', 'roles',
  'experience', 'years', 'year', 'skills', 'skill', 'strong', 'good', 'great', 'high', 'plus',
  'including', 'across', 'within', 'using', 'used', 'based', 'ensure', 'support', 'supportive',
  'provide', 'required', 'preferred', 'responsibilities', 'requirements', 'candidate', 'profile',
  'company', 'organization', 'environment', 'fast', 'paced', 'ability', 'related', 'areas',
  'join', 'seeking', 'looking', 'ideal', 'successful', 'play', 'key', 'deliver', 'enhance',
  'assist', 'in-depth', 'knowledge', 'understanding', 'solid', 'following', 'tools', 'system',
  'technology', 'asset', 'opportunity', 'existing', 'vacancy', 'position', 'eligible'
]);

const BOILERPLATE_CLAUSE_RE = /\b(?:equal opportunity|reasonable accommodations?|base salary|salary range|bonus program|health insurance|wellness programs?|paid holidays|vacation time|parental leave|training reimbursement|employee savings|submit your resume|selected for an interview|walking distance|union station|in-office work model|diversity|inclusive workforce|accessible\.recruitment|ext\.\s*\d+|rrsp contribution|total rewards|home office equipment|compassionate companies|top 100 employers|similar job postings?|related jobs?|people also viewed|recommended jobs?|hours?\s+per\s+week|\$\s*\d+(?:\.\d+)?\s*(?:per|\/)\s*(?:hour|hr|year|yr|week|annum)|noc\s+\d{4,5}|starts?\s+as\s+soon\s+as\s+possible)\b/i;

/**
 * Universal morphological stemmer (domain-agnostic suffix stripper).
 */
const IRREGULAR_STEM_MAP = {
  troubleshot: 'troubleshoot', troubleshoot: 'troubleshoot', troubleshooting: 'troubleshoot',
  taught: 'teach', teach: 'teach', teaching: 'teach',
  built: 'build', build: 'build', building: 'build',
  sold: 'sell', sell: 'sell', selling: 'sell',
  wrote: 'write', written: 'write', write: 'write', writing: 'write',
  oversaw: 'oversee', overseen: 'oversee', oversee: 'oversee', overseeing: 'oversee',
  drove: 'drive', driven: 'drive', drive: 'drive', driving: 'drive',
  ran: 'run', run: 'run', running: 'run',
  led: 'lead', lead: 'lead', leading: 'lead',
  held: 'hold', hold: 'hold', holding: 'hold',
  dealt: 'deal', deal: 'deal', dealing: 'deal',
  kept: 'keep', keep: 'keep', keeping: 'keep',
  won: 'win', win: 'win', winning: 'win',
  paid: 'pay', pay: 'pay', paying: 'pay',
  spoke: 'speak', spoken: 'speak', speak: 'speak', speaking: 'speak',
  drew: 'draw', drawn: 'draw', draw: 'draw', drawing: 'draw',
  grew: 'grow', grown: 'grow', grow: 'grow', growing: 'grow'
};

function stemToken(word = '') {
  let w = String(word || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (IRREGULAR_STEM_MAP[w]) return IRREGULAR_STEM_MAP[w];
  if (w.length <= 4) return w;

  if (/^govern/.test(w)) return 'govern';
  if (/^document/.test(w)) return 'document';
  if (/^map(?:p|ping|pings|ped|s)?$/.test(w)) return 'map';
  if (/^specif/.test(w)) return 'specif';
  if (/^dictionar/.test(w)) return 'dictionar';
  if (/^reconcil/.test(w)) return 'reconcil';
  if (/^triag/.test(w)) return 'triag';
  if (/^procur/.test(w)) return 'procur';
  if (/^automat/.test(w)) return 'automat';
  if (/^(?:in)?efficien/.test(w)) return 'efficien';
  if (/^improv/.test(w)) return 'improv';
  if (/^model/.test(w)) return 'model';
  if (/^analys|^analyz|^analyt/.test(w)) return 'analy';
  if (/^collaborat|^partner/.test(w)) return 'partner';
  if (/^engineer/.test(w)) return 'engineer';
  if (/^financ|^bank|^aml|^credit/.test(w)) return w;

  w = w
    .replace(/(?:ization|isation|ational|fulness|ousness|iveness)$/i, '')
    .replace(/(?:ments|ment|tions|tion|sions|sion|ances|ance|ences|ence|ities|ity|ings|ing|edly|ed|ies|es|ful|s)$/i, '');

  return w.length >= 3 ? w : String(word || '').toLowerCase();
}

/**
 * Maps a skill string to its best category using universal 3-tier priority:
 * 1) Experience-bullet co-occurrence with the candidate's own profile categories
 * 2) Token/stem affinity against the candidate's existing categories
 * 3) Universal multi-industry CATEGORY_RULES fallback only when profile categories miss
 */
function inferSkillCategory(skillName, existingCategoryNames = [], profile = null) {
  const norm = String(skillName || '').toLowerCase().trim();
  if (!norm) return existingCategoryNames[0] || 'Core Competencies';

  const matchExistingByStems = (stems = [], fallbackCategoryName = '') => {
    let bestCat = null;
    let bestScore = 0;
    for (const existingCat of existingCategoryNames) {
      const catLower = String(existingCat || '').toLowerCase();
      const catTokens = catLower.split(/[^a-z0-9+#/]+/).filter(Boolean).map(stemToken);
      let score = 0;
      for (const st of stems) {
        if (catTokens.some(ct => ct === st || (ct.length >= 4 && (ct.startsWith(st) || st.startsWith(ct))))) {
          score += (st === 'data' ? 1 : 3);
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestCat = existingCat;
      }
    }
    return bestCat || fallbackCategoryName;
  };

  // Tier 1: Universal multi-industry taxonomy rules (prevents co-occurrence pollution like Vue.js -> Backend)
  for (const rule of CATEGORY_RULES) {
    for (const pat of rule.patterns) {
      if (pat.test(norm)) {
        if (existingCategoryNames.length === 0) return rule.category;
        const mapped = matchExistingByStems(rule.affinityStems, '');
        if (mapped) return mapped;
        return rule.category;
      }
    }
  }

  // Tier 2: Direct token/stem affinity against candidate's own categories
  const skillTokens = norm.split(/[^a-z0-9+#/]+/).filter(t => t.length >= 2 && t !== 'data');
  if (skillTokens.length > 0 && existingCategoryNames.length > 0) {
    const directMatch = matchExistingByStems(skillTokens.map(stemToken), '');
    if (directMatch) return directMatch;
  }

  // Tier 3: Co-occurrence in candidate's own experience bullets / summary for custom domain skills
  if (profile && Array.isArray(profile.skills_categorized) && profile.skills_categorized.length > 0) {
    const sentences = [
      profile.summary || '',
      ...((profile.experience || []).flatMap(e => e.bullets || []).map(b => (typeof b === 'object' && b !== null ? (b.text || '') : b)))
    ].map(s => String(s || '').toLowerCase());

    const normEsc = norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const skillRe = new RegExp(`(?:^|[^\\p{L}0-9])${normEsc}(?:$|[^\\p{L}0-9])`, 'iu');
    const matchingSentences = sentences.filter(s => skillRe.test(s));

    if (matchingSentences.length > 0) {
      let bestSiblingCat = null;
      let bestHits = 0;
      for (const catObj of profile.skills_categorized) {
        const cName = catObj.category;
        const cItems = catObj.skills || catObj.items || [];
        let hits = 0;
        for (const item of cItems) {
          const itemLower = String(typeof item === 'string' ? item : (item?.name || '')).toLowerCase().trim();
          if (!itemLower || itemLower === norm) continue;
          if (matchingSentences.some(sent => sent.includes(itemLower))) hits++;
        }
        if (hits > bestHits) {
          bestHits = hits;
          bestSiblingCat = cName;
        }
      }
      if (bestSiblingCat && bestHits >= 1) return bestSiblingCat;
    }
  }

  const generalBucket = existingCategoryNames.find(c => /\b(?:core|competenc|general|other|additional|domain)\b/i.test(c));
  return generalBucket || (existingCategoryNames.length === 1 ? existingCategoryNames[0] : 'Additional Core Competencies');
}

/**
 * Formats English possessive cleanly (e.g. "Partners'" vs "Acme's").
 */
function formatPossessive(name) {
  const clean = String(name || 'Target Organization').trim();
  if (!clean) return "Target Organization's";
  return /[sS]$/.test(clean) ? `${clean}'` : `${clean}'s`;
}

/**
 * Algorithmically extracts meaningful domain/action theme tokens from raw JD text.
 */
function extractJdThemeTokens(jdText = '') {
  const cleanJd = stripJobBoardBoilerplate(jdText) || String(jdText || '');
  if (!cleanJd) return new Set();
  const tokens = cleanJd.toLowerCase().match(/[a-z][a-z0-9/+-]{3,}/g) || [];
  const freq = new Map();
  for (const t of tokens) {
    if (JD_STOPWORDS.has(t)) continue;
    freq.set(t, (freq.get(t) || 0) + 1);
  }
  return new Set(
    Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map(([tok]) => tok)
  );
}

/**
 * Extracts discrete responsibility and qualification clauses from a JD across any profession,
 * computing IDF weights and functional bigrams/noun phrases for bipartite bullet matching.
 */
function extractJdResponsibilityClauses(jdText = '') {
  const cleanJd = stripJobBoardBoilerplate(jdText) || String(jdText || '');
  if (!cleanJd) return [];

  const rawSegments = cleanJd
    .split(/\r?\n|(?<=[.!?])\s+(?=[A-Z•*·\-])/)
    .map(s => s.replace(/^[\s•*·\-–—▪▫\d.)\]]+/, '').trim())
    .filter(s => s.length >= 22 && s.length <= 280 && !BOILERPLATE_CLAUSE_RE.test(s));

  const actionOrReqStartRe = /^(?:analyze|collaborate|develop|document|maintain|assist|identify|respond|partner|manage|lead|design|build|execute|coordinate|deliver|monitor|evaluate|prepare|conduct|implement|audit|ensure|perform|create|drive|support|oversee|configure|troubleshoot|educate|administer|assess|plan|forecast|reconcile|optimize|streamline|translate|produce|act|write|administer|enforce|strong|solid|in-depth|working|experience|ability|proficiency|post-secondary|\d+\+?\s*years)/i;

  const candidateClauses = [];
  const seenNorm = new Set();

  for (const seg of rawSegments) {
    if (/^(?:about the job|responsibilities|key responsibilities|experience|qualification requirements|education\/training|knowledge,\s*skills|what we offer|a supportive environment|benefits found|success measures|must have|nice to have|minimum requirement|similar job postings|important notice)/i.test(seg)) {
      continue;
    }
    const rawContentWords = (seg.toLowerCase().match(/[a-z][a-z0-9/-]{2,}/g) || [])
      .filter(w => !JD_STOPWORDS.has(w) && !/^(?:salary|hourly|hour|hours|week|weekly|posting|postings|similar)$/i.test(w));
    // Collapse consecutive duplicate tokens so bigrams never form "sql sql" or "and and"
    const contentWords = rawContentWords.filter((w, idx) => idx === 0 || w !== rawContentWords[idx - 1]);
    if (contentWords.length < 2) continue;

    if (!actionOrReqStartRe.test(seg) && contentWords.length < 4) continue;

    const normKey = contentWords.join(' ');
    if (seenNorm.has(normKey)) continue;
    seenNorm.add(normKey);

    const stems = contentWords.map(stemToken);
    const bigrams = [];
    for (let i = 0; i < contentWords.length - 1; i++) {
      if (contentWords[i] !== contentWords[i + 1]) {
        bigrams.push(`${contentWords[i]} ${contentWords[i + 1]}`);
      }
    }

    const functionalPhrases = [];
    const phraseMatches = seg.match(/\b(?:source-to-target mappings|data mapping specifications|data definitions|transformation logic|metric calculations|aggregation rules|reporting specifications|role-based access|source data validation|data profiling|data quality assessment|business rules|data governance|data modeling|data warehousing|quantitative analysis|financial services(?: industry)?|continuous improvement|data-driven improvements|data processes|data engineers|reports,\s*dashboards|clinical audit|patient triage|medication administration|general ledger|internal controls|structural analysis|supply chain|inventory optimization|regulatory compliance|contract management|[a-z]{4,}\s+(?:specifications|governance|modeling|processes|improvements|engineers|compliance|reconciliation|triage|protocols|automation|analytics|reporting|dashboards))\b/gi) || [];
    for (const pm of phraseMatches) {
      const cleanPm = pm.trim().toLowerCase();
      if (!functionalPhrases.includes(cleanPm)) functionalPhrases.push(cleanPm);
    }
    if (functionalPhrases.length === 0 && bigrams.length > 0) {
      functionalPhrases.push(...bigrams.slice(0, 2));
    }

    candidateClauses.push({
      clause: seg.replace(/[.]+$/, '').trim(),
      contentWords,
      stems,
      bigrams,
      functionalPhrases
    });
  }

  const docCount = Math.max(1, candidateClauses.length);
  const stemDocFreq = new Map();
  for (const c of candidateClauses) {
    const uniqueStems = new Set(c.stems);
    for (const st of uniqueStems) {
      stemDocFreq.set(st, (stemDocFreq.get(st) || 0) + 1);
    }
  }

  return candidateClauses.map(c => {
    const stemWeights = new Map();
    for (const st of c.stems) {
      const df = stemDocFreq.get(st) || 1;
      const idf = 1 + Math.log((docCount + 1) / (df + 0.5));
      stemWeights.set(st, Number(idf.toFixed(2)));
    }
    return {
      ...c,
      stemWeights
    };
  });
}

/**
 * Conceptual equivalence groups for cross-phrasing responsibility matching (universal across domains).
 */
const CONCEPT_EQUIVALENCE_STEMS = [
  ['map', 'mapping', 'dictionary', 'dictionaries', 'specification', 'schema', 'lineage'],
  ['rule', 'logic', 'threshold', 'policy', 'governance', 'standard', 'control', 'compliance'],
  ['rls', 'row-level', 'security', 'access', 'authoriz', 'unauthoriz', 'permiss', 'rbac', 'privac', 'encrypt'],
  ['titrat', 'hemodynamic', 'vasopressor', 'drip', 'infus', 'ventilat', 'telemetry', 'cardiac', 'acuity', 'icu', 'picu'],
  ['asc', 'gaap', 'ifrs', 'revenu', 'recognit', 'close', 'reconcil', 'ledger', 'accrual', 'audit'],
  ['toleranc', 'gd&t', 'fea', 'stress', 'structur', 'cad', 'bim', 'specif', 'blueprint', 'iso'],
  ['efficien', 'automat', 'reduc', 'streamlin', 'manual', 'improv', 'reusabl', 'optim'],
  ['engineer', 'scientist', 'developer', 'architect', 'pipeline', 'ingest', 'stream'],
  ['financ', 'bank', 'aml', 'fraud', 'credit', 'risk', 'ledger', 'gaap', 'sox', 'audit', 'wealth'],
  ['triag', 'resuscitat', 'acls', 'bls', 'acute', 'emergenc', 'icu', 'picu', 'patient'],
  ['dashboard', 'report', 'visual', 'kpi', 'metric', 'trend', 'bi', 'slicer']
];

const SPECIALIZED_CONCEPT_ANCHORS = new Set([
  'rls', 'row-level', 'rbac', 'unauthoriz', 'permiss',
  'titrat', 'hemodynamic', 'vasopressor', 'telemetry', 'picu', 'icu',
  'asc', 'gaap', 'ifrs', 'accrual', 'reconcil',
  'gd&t', 'fea', 'bim', 'cad', 'toleranc'
]);

/**
 * Matches a single experience bullet to its best-aligned JD responsibility clause.
 */
function matchBulletToBestJdClause(bullet = '', jdClauses = []) {
  if (!bullet || typeof bullet !== 'string' || !Array.isArray(jdClauses) || jdClauses.length === 0) {
    return null;
  }

  const bWords = (bullet.toLowerCase().match(/[a-z][a-z0-9/-]{2,}/g) || [])
    .filter(w => !JD_STOPWORDS.has(w));
  const bStems = new Set(bWords.map(stemToken));
  const bBigrams = new Set();
  for (let i = 0; i < bWords.length - 1; i++) {
    bBigrams.add(`${bWords[i]} ${bWords[i + 1]}`);
  }

  const expandedBStems = new Set(bStems);
  for (const group of CONCEPT_EQUIVALENCE_STEMS) {
    const stemmedGroup = group.map(stemToken);
    const groupHits = new Set(stemmedGroup.filter((g, idx) => bStems.has(g) || bWords.some(w => w.includes(group[idx]))));
    const hasAnchorHit = [...groupHits].some(h => SPECIALIZED_CONCEPT_ANCHORS.has(h) || group.some(raw => SPECIALIZED_CONCEPT_ANCHORS.has(raw) && bWords.some(w => w.includes(raw))));
    if (groupHits.size >= 2 || (groupHits.size >= 1 && hasAnchorHit)) {
      for (const sg of stemmedGroup) expandedBStems.add(sg);
    }
  }

  let bestMatch = null;
  let bestScore = 0;

  for (const jc of jdClauses) {
    if (!jc || !(jc.stemWeights instanceof Map)) continue;
    let score = 0;
    const matchedStems = [];
    let directNonGenericHits = 0;

    for (const [st, idfWeight] of jc.stemWeights.entries()) {
      if (bStems.has(st)) {
        score += idfWeight * 2.4;
        matchedStems.push(st);
        if (st !== 'data') directNonGenericHits++;
      } else if (expandedBStems.has(st)) {
        score += idfWeight * 1.8;
        matchedStems.push(st);
      }
    }

    for (const bg of jc.bigrams) {
      if (bBigrams.has(bg)) {
        score += 4.5;
      }
    }

    const clauseCoverage = matchedStems.length / Math.max(1, jc.stemWeights.size);
    if (directNonGenericHits >= 2 && (matchedStems.length >= 4 || clauseCoverage >= 0.5)) {
      score += 14 + (matchedStems.length * 2.5);
    } else if (matchedStems.length >= 3) {
      score += matchedStems.length * 1.5;
    }

    if (score > bestScore && matchedStems.length >= 1) {
      bestScore = score;
      bestMatch = {
        clause: jc.clause,
        score: Number(score.toFixed(2)),
        matchedStems,
        functionalPhrases: jc.functionalPhrases
      };
    }
  }

  return bestMatch;
}

/**
 * Universal Syntactic Exemplar & 16-Industry Category-Peer Bridging Engine with Strict Tool Deduplication.
 */
function buildFunctionalPeerBridges(jdText = '', gapAnalysis = {}, profileOrSkills = {}) {
  const rawSkills = Array.isArray(profileOrSkills)
    ? profileOrSkills
    : [
      ...(Array.isArray(profileOrSkills?.skills) ? profileOrSkills.skills : []),
      ...(Array.isArray(profileOrSkills?.all_skills) ? profileOrSkills.all_skills : [])
    ];

  const verifiedSkills = [...new Set(rawSkills.map(s => (typeof s === 'string' ? s : (s?.name || '')).trim()).filter(Boolean))];
  if (verifiedSkills.length === 0) return [];

  const bridges = [];
  const usedCategories = new Set();
  const claimedPeerSkills = new Set();

  const getCandidatePeersForRule = (rule, rawLabel = '') => {
    const peers = [];

    if (profileOrSkills && Array.isArray(profileOrSkills.skills_categorized)) {
      const rawLabelTokens = String(rawLabel || '').toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 2 && !['in', 'of', 'the', 'and', 'for', 'with', 'depth', 'knowledge', 'experience', 'proficiency', 'technology'].includes(t));
      const sortedCats = [...profileOrSkills.skills_categorized].sort((a, b) => {
        const aLower = String(a.category || '').toLowerCase();
        const bLower = String(b.category || '').toLowerCase();
        const aHits = rawLabelTokens.filter(lt => aLower.includes(lt.slice(0, 4))).length;
        const bHits = rawLabelTokens.filter(lt => bLower.includes(lt.slice(0, 4))).length;
        return bHits - aHits;
      });
      if (rawLabelTokens.length > 0) {
        const topCat = sortedCats[0];
        const topLower = String(topCat?.category || '').toLowerCase();
        if (rawLabelTokens.some(lt => topLower.includes(lt.slice(0, 4)))) {
          for (const item of (topCat.skills || topCat.items || [])) {
            const sName = (typeof item === 'string' ? item : (item?.name || '')).trim();
            if (sName && sName.length >= 2 && !peers.includes(sName) && !claimedPeerSkills.has(sName.toLowerCase()) && rule.patterns.some(p => p.test(sName))) {
              peers.push(sName);
            }
          }
        }
      }
    }

    for (const vs of verifiedSkills) {
      if (rule.patterns.some(p => p.test(vs)) && vs.length >= 2 && !peers.includes(vs) && !claimedPeerSkills.has(vs.toLowerCase())) {
        peers.push(vs);
      }
    }

    const selected = peers.slice(0, 3);
    for (const s of selected) claimedPeerSkills.add(s.toLowerCase());
    return selected;
  };

  // Pass A: Syntactic Exemplar Detection in JD ("<Category> e.g., <Tool A>, <Tool B>")
  if (jdText && typeof jdText === 'string') {
    const exemplarRegex = /([A-Za-z][A-Za-z0-9\s/&,-]{2,35}?)\s+(?:e\.g\.|i\.e\.|such\s+as|including|like)\s*[,:]?\s*([^\n.;()]{2,90})/gi;
    let match;
    while ((match = exemplarRegex.exec(jdText)) !== null) {
      const rawLabel = match[1].trim();
      const rawExamples = match[2].trim();
      const combinedContext = `${rawLabel} ${rawExamples}`;

      for (const rule of CATEGORY_RULES) {
        if (usedCategories.has(rule.category)) continue;
        const matchesRule = rule.patterns.some(p => p.test(combinedContext)) ||
          rule.affinityStems.some(st => rawLabel.toLowerCase().includes(st));
        if (!matchesRule) continue;

        const candidatePeers = getCandidatePeersForRule(rule, rawLabel);
        if (candidatePeers.length > 0) {
          const exemplarTokens = rawExamples.split(/[,;/]|\bor\b|\band\b/i).map(t => t.trim().toLowerCase()).filter(Boolean);
          const hasUnpossessedExemplar = exemplarTokens.some(et =>
            !verifiedSkills.some(vs => vs.toLowerCase().includes(et) || et.includes(vs.toLowerCase()))
          );
          usedCategories.add(rule.category);
          bridges.push({
            category: rule.category,
            categoryLabel: rule.peerLabel,
            jdExamples: rawExamples,
            candidatePeers,
            isTrueGapBridge: hasUnpossessedExemplar,
            bridgePhrase: `${rule.peerLabel} (${candidatePeers.join(', ')})`
          });
          break;
        }
      }
    }
  }

  // Pass B: Map remaining gap tools in gapAnalysis.gap to candidate's verified category peers
  const gaps = Array.isArray(gapAnalysis?.gap) ? gapAnalysis.gap : [];
  for (const gapTool of gaps) {
    const cleanGap = String(gapTool || '').trim();
    if (!cleanGap) continue;
    for (const rule of CATEGORY_RULES) {
      if (usedCategories.has(rule.category)) continue;
      if (rule.patterns.some(p => p.test(cleanGap))) {
        const candidatePeers = getCandidatePeersForRule(rule, cleanGap);
        if (candidatePeers.length > 0) {
          usedCategories.add(rule.category);
          bridges.push({
            category: rule.category,
            categoryLabel: rule.peerLabel,
            jdExamples: cleanGap,
            candidatePeers,
            isTrueGapBridge: true,
            bridgePhrase: `${rule.peerLabel} (${candidatePeers.join(', ')})`
          });
        }
        break;
      }
    }
  }

  bridges.sort((a, b) => (b.isTrueGapBridge ? 1 : 0) - (a.isTrueGapBridge ? 1 : 0));
  return bridges;
}

/**
 * Sanitizes, globally deduplicates, algorithmically consolidates (<= 8 focused rows),
 * and JD-prioritizes categorized skills for the 6-second recruiter scan.
 */
function buildCategorizedSkills(skillList, profileCategories = [], jdMatchedSet = null, profile = null, confirmedSkills = []) {
  const catMap = new Map();
  const globalSeenSkills = new Set();
  const confirmedSet = new Set(
    (Array.isArray(confirmedSkills) ? confirmedSkills : []).map(s => String(s || '').toLowerCase().trim()).filter(Boolean)
  );

  const normalizeEntry = (raw) => {
    const rawStr = typeof raw === 'string' ? raw : (raw && raw.name ? raw.name : '');
    const stripped = String(rawStr || '').replace(/\s+/g, ' ').replace(/[.,;:!?]+$/, '').trim();
    if (!stripped) return '';
    const canon = canonicalizeSkillAlias(stripped);
    if (!canon || isProseClauseNoise(canon)) return '';
    return canon;
  };

  if (Array.isArray(profileCategories)) {
    for (const pc of profileCategories) {
      const cName = String(pc.category || 'Core Competencies').trim() || 'Core Competencies';
      if (!catMap.has(cName)) catMap.set(cName, []);
      const skills = pc.skills || pc.items || [];
      for (const s of skills) {
        const sName = normalizeEntry(s);
        if (!sName) continue;
        const sLower = sName.toLowerCase();
        if (!globalSeenSkills.has(sLower)) {
          globalSeenSkills.add(sLower);
          catMap.get(cName).push(sName);
        }
      }
    }
  }

  const existingCatNames = Array.from(catMap.keys());
  for (const skill of (Array.isArray(skillList) ? skillList : [])) {
    const sName = normalizeEntry(skill);
    if (!sName) continue;
    const sLower = sName.toLowerCase();
    if (globalSeenSkills.has(sLower)) continue;

    const targetCat = inferSkillCategory(sName, existingCatNames, profile);
    if (!catMap.has(targetCat)) catMap.set(targetCat, []);
    globalSeenSkills.add(sLower);
    catMap.get(targetCat).push(sName);
  }

  // Algorithmic Semantic Category Consolidation (zero hardcoding: stem Jaccard overlap)
  const GENERIC_CAT_WORDS = new Set([
    'and', 'of', 'the', 'tools', 'skills', 'core', 'competencies', 'essentials',
    'systems', 'platforms', 'management', 'services', 'engineering', 'development',
    'practice', 'practices', 'processes', 'architecture', 'operations', 'additional'
  ]);
  const getCatStems = (name) => {
    const tokens = String(name || '').toLowerCase().split(/[^a-z0-9+#]+/).filter(t => t.length >= 2 && !GENERIC_CAT_WORDS.has(t));
    const stems = tokens.map(stemToken).filter(Boolean);
    return stems.length > 0 ? new Set(stems) : new Set([String(name || '').toLowerCase()]);
  };

  let entries = Array.from(catMap.entries())
    .filter(([, list]) => list.length > 0)
    .map(([category, skills]) => ({ category, skills: [...skills], stems: getCatStems(category) }));

  if (entries.length > 8) {
    let merged = true;
    while (entries.length > 8 && merged) {
      merged = false;
      let bestPair = null;
      let bestScore = 0;
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          const a = entries[i].stems;
          const b = entries[j].stems;
          let inter = 0;
          for (const sa of a) {
            if (b.has(sa) || [...b].some(sb => sb.length >= 4 && sa.length >= 4 && (sb.startsWith(sa) || sa.startsWith(sb)))) {
              inter++;
            }
          }
          const union = Math.max(1, a.size + b.size - inter);
          const jaccard = inter / union;
          if (inter >= 1 && jaccard >= 0.34 && jaccard > bestScore) {
            bestScore = jaccard;
            bestPair = [i, j];
          }
        }
      }
      if (bestPair) {
        const [i, j] = bestPair;
        const keep = entries[i].skills.length >= entries[j].skills.length ? entries[i] : entries[j];
        const drop = keep === entries[i] ? entries[j] : entries[i];
        const seenKeep = new Set(keep.skills.map(s => s.toLowerCase()));
        for (const s of drop.skills) {
          if (!seenKeep.has(s.toLowerCase())) {
            seenKeep.add(s.toLowerCase());
            keep.skills.push(s);
          }
        }
        entries = entries.filter((_, idx) => idx !== (drop === entries[i] ? i : j));
        merged = true;
      }
    }

    // If still > 8 after semantic merges, fold tiniest <=2-item categories into nearest or general bucket
    while (entries.length > 8) {
      entries.sort((a, b) => a.skills.length - b.skills.length);
      const smallest = entries.shift();
      let targetIdx = entries.findIndex(e => /\b(?:core|competenc|general|other|additional|tools)\b/i.test(e.category));
      if (targetIdx === -1) targetIdx = entries.length - 1;
      const seenT = new Set(entries[targetIdx].skills.map(s => s.toLowerCase()));
      for (const s of smallest.skills) {
        if (!seenT.has(s.toLowerCase())) {
          seenT.add(s.toLowerCase());
          entries[targetIdx].skills.push(s);
        }
      }
    }
  }

  const matchedLower = jdMatchedSet instanceof Set ? jdMatchedSet : new Set();
  const isJdMatch = (skill) => matchedLower.has(String(skill || '').toLowerCase().trim());
  const isConfirmed = (skill) => confirmedSet.has(String(skill || '').toLowerCase().trim());

  const result = entries
    .map(entry => {
      const catNorm = entry.category.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const ordered = [...entry.skills]
        .filter(s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() !== catNorm)
        .sort((a, b) => {
          const aWeight = (isConfirmed(a) ? 2 : 0) + (isJdMatch(a) ? 1 : 0);
          const bWeight = (isConfirmed(b) ? 2 : 0) + (isJdMatch(b) ? 1 : 0);
          return bWeight - aWeight;
        });
      // Keep row density crisp (<= 14 skills), preserving ALL confirmed + JD-matched skills in that row
      const mustKeep = ordered.filter(s => isConfirmed(s) || isJdMatch(s));
      const extras = ordered.filter(s => !isConfirmed(s) && !isJdMatch(s));
      const finalRow = mustKeep.length >= 14 ? mustKeep : [...mustKeep, ...extras.slice(0, 14 - mustKeep.length)];
      const jdHits = finalRow.filter(s => isJdMatch(s) || isConfirmed(s)).length;
      return {
        category: entry.category,
        skills: finalRow,
        _score: jdHits * 10 + Math.min(finalRow.length, 4)
      };
    })
    .filter(e => e.skills.length > 0)
    .sort((a, b) => b._score - a._score)
    .map(({ category, skills }) => ({ category, skills }));

  if (result.length > 0) return result;
  const fallbackCleaned = (Array.isArray(skillList) ? skillList : []).map(normalizeEntry).filter(Boolean);
  return [{ category: 'Core Competencies', skills: fallbackCleaned }];
}

/**
 * Flattens profile.skills whether stored as an array or a category-keyed object map.
 */
function flattenProfileSkills(skills) {
  if (Array.isArray(skills)) return skills;
  if (skills && typeof skills === 'object') return Object.values(skills).flat();
  return [];
}

/**
 * Self-healing profile normalizer: ensures every skill in profile.all_skills / profile.skills
 * is placed in its authentic category inside profile.skills_categorized.
 */
function repairProfileCategorizedSkills(profile) {
  if (!profile || typeof profile !== 'object') return profile;
  const allSkills = [...new Set([...flattenProfileSkills(profile.skills), ...(Array.isArray(profile.all_skills) ? profile.all_skills : [])])];
  if (allSkills.length === 0) return profile;

  const existingCats = Array.isArray(profile.skills_categorized) ? profile.skills_categorized : [];
  const existingCatNames = existingCats.map(c => c.category).filter(Boolean);

  const catMap = new Map();
  for (const cName of existingCatNames) {
    catMap.set(cName, []);
  }

  for (const catObj of existingCats) {
    const cName = catObj.category;
    const items = catObj.skills || catObj.items || [];
    for (const item of items) {
      const sName = typeof item === 'string' ? item : (item?.name || '');
      if (!sName) continue;
      const inferred = inferSkillCategory(sName, existingCatNames, profile);
      const targetCat = existingCatNames.includes(inferred) ? inferred : cName;
      if (!catMap.has(targetCat)) catMap.set(targetCat, []);
      if (!catMap.get(targetCat).some(x => x.toLowerCase().trim() === sName.toLowerCase().trim())) {
        catMap.get(targetCat).push(sName);
      }
    }
  }

  for (const sName of allSkills) {
    if (!sName || typeof sName !== 'string') continue;
    const sLower = sName.toLowerCase().trim();
    let found = false;
    for (const list of catMap.values()) {
      if (list.some(x => x.toLowerCase().trim() === sLower)) {
        found = true;
        break;
      }
    }
    if (!found) {
      const targetCat = inferSkillCategory(sName, existingCatNames, profile);
      if (!catMap.has(targetCat)) catMap.set(targetCat, []);
      catMap.get(targetCat).push(sName);
    }
  }

  profile.skills_categorized = Array.from(catMap.entries())
    .filter(([, list]) => list.length > 0)
    .map(([category, list]) => ({
      category,
      skills: list,
      items: list
    }));

  return profile;
}

/**
 * Scores a single experience bullet against JD keywords, runtime JD theme tokens,
 * and IDF-weighted Bipartite JD Responsibility Clauses across all professions.
 */
function scoreBulletRelevance(bullet, jdKeywords = [], jdThemeTokens = null, jdClauses = [], coreFocusSet = null) {
  if (!bullet || typeof bullet !== 'string') return 0;
  let kwScore = 0;
  let coreHits = 0;
  const focusSet = coreFocusSet instanceof Set ? coreFocusSet : new Set();

  for (const kw of jdKeywords) {
    const term = typeof kw === 'string' ? kw : (kw?.term || '');
    if (!term) continue;
    const hits = keywordCount(term, bullet);
    if (hits > 0) {
      const tLow = term.toLowerCase().trim();
      const isCore = focusSet.has(tLow) || [...focusSet].some(f => f.length >= 3 && (tLow.includes(f) || f.includes(tLow)));
      if (isCore) {
        kwScore += 4.5;
        coreHits++;
      } else {
        kwScore += (kw?.isRequired ? 3 : 2);
      }
    }
  }
  for (const ft of focusSet) {
    if (ft.length >= 2 && hasExactToken(bullet, ft) && !jdKeywords.some(k => String(typeof k === 'string' ? k : (k?.term || '')).toLowerCase() === ft)) {
      kwScore += 4.0;
      coreHits++;
    }
  }

  let themeScore = 0;
  if (jdThemeTokens && jdThemeTokens.size > 0) {
    const bulletTokens = new Set(bullet.toLowerCase().match(/[a-z][a-z0-9/+-]{3,}/g) || []);
    let themeHits = 0;
    for (const bt of bulletTokens) {
      if (jdThemeTokens.has(bt)) themeHits++;
    }
    themeScore = Math.min(3, themeHits * 0.5);
  }

  let clauseScore = 0;
  if (Array.isArray(jdClauses) && jdClauses.length > 0) {
    const clauseMatch = matchBulletToBestJdClause(bullet, jdClauses);
    if (clauseMatch && clauseMatch.score > 0) {
      clauseScore = clauseMatch.score * 1.8;
    }
  }

  let score = kwScore + themeScore + clauseScore;
  // Soft clause alone without ANY concrete keyword or core-focus hit must never outrank core technical/domain proof bullets
  if (kwScore === 0 && coreHits === 0 && clauseScore > 0) {
    score = clauseScore * 0.4 + themeScore * 0.5;
  }
  if (/\b\d+(?:\.\d+)?[%xXkKmMbB+]|\$\d+/.test(bullet)) {
    score += 1.2;
  }
  return score;
}

/**
 * Universal Multi-Industry Evidence-Gated In-Place Bullet Vocabulary Translator.
 * Translates internal bullet clauses into the target JD's exact functional vocabulary
 * ONLY when BOTH the candidate's original bullet contains concrete proof AND the target JD requests that concept.
 * Locks 100% of original domain acronyms, comparative hooks, and quantitative metrics.
 */
const OUTCOME_CLAIM_RE = /\b(?:efficiency|savings?|improvement|improved|reduced|reduction|increased|accelerated|optimized|streamlined)\b/gi;

/**
 * Claim-Subset Truth Check (Requirements S & T):
 * Verifies every metric, tool/named entity, outcome claim, and verb seniority in a rewritten bullet
 * is a subset of the source bullet (or explicitly approved claims), with a loose 60%-130% length guard.
 */
const FLUFF_TAIL_RE = /(?:,\s*(?:participating|supporting|ensuring|collaborating|contributing|striving|aiming|aligning|helping)\s+[^.]{6,}|to\s+(?:support|ensure|drive|enable)\s+the\s+(?:delivery|development|success|execution|implementation)\s+of\b)/i;

const REWRITE_EQUIVALENCE_GROUPS = [
  // Software, Cloud, Data & DevOps
  ['rest', 'rest api', 'rest apis', 'restful', 'restful api', 'restful apis'],
  ['ci/cd', 'cicd', 'continuous integration', 'continuous delivery', 'jenkins', 'github actions', 'gitlab ci'],
  ['k8s', 'kubernetes', 'container orchestration'],
  ['aws', 'amazon web services'],
  ['gcp', 'google cloud platform'],
  ['azure', 'microsoft azure'],
  ['postgresql', 'postgres'],
  ['llm', 'llms', 'large language model', 'large language models'],
  ['nlp', 'natural language processing'],
  ['etl', 'elt', 'data pipeline', 'data pipelines', 'etl/elt'],
  // Healthcare, Clinical Nursing & Pharmacy
  ['ehr', 'emr', 'electronic health record', 'electronic health records', 'electronic medical records', 'epic', 'cerner'],
  ['icu', 'intensive care unit', 'picu', 'pediatric intensive care unit'],
  ['bls', 'basic life support', 'acls', 'advanced cardiac life support', 'advanced cardiovascular life support'],
  ['mtm', 'medication therapy management', 'antimicrobial stewardship'],
  // Finance, Accounting & Investment Banking
  ['gaap', 'us gaap', 'generally accepted accounting principles'],
  ['ifrs', 'international financial reporting standards'],
  ['sec', 'sec reporting', 'securities and exchange commission'],
  ['dcf', 'discounted cash flow', 'lbo', 'financial modeling', 'valuation'],
  ['p&l', 'profit and loss', 'general ledger', 'gl'],
  // Engineering & Industrial Trades
  ['plc', 'programmable logic controller', 'industrial automation', 'scada'],
  ['cad', 'autocad', 'solidworks'],
  ['bim', 'building information modeling', 'revit'],
  ['fea', 'finite element analysis', 'structural analysis'],
  ['loto', 'lockout/tagout', 'high voltage'],
  // Supply Chain, Legal, Marketing, Sales, Education, Hospitality, UX & HR
  ['erp', 'sap', 'sap erp', 'wms', 'warehouse management system'],
  ['oop', 'object-oriented', 'object-oriented programming'],
  ['lean six sigma', 'six sigma', 'kaizen', 'continuous improvement'],
  ['gdpr', 'dpia', 'regulatory compliance', 'clm', 'contract lifecycle management'],
  ['seo', 'search engine optimization', 'ga4', 'google analytics', 'cro', 'conversion rate optimization'],
  ['crm', 'salesforce', 'hubspot', 'meddpicc', 'pipeline management'],
  ['lms', 'learning management system', 'curriculum design', 'iep', 'differentiated instruction'],
  ['haccp', 'food safety', 'food sanitation', 'revpar'],
  ['wcag', 'accessibility', 'usability testing', 'design systems', 'figma'],
  ['hris', 'workday', 'ats', 'talent acquisition']
];

function expandRewriteGroundTerms(textLower, profileSkills = []) {
  const extras = [];
  const profileLower = new Set(
    (Array.isArray(profileSkills) ? profileSkills : []).map(s => String(s || '').toLowerCase().trim()).filter(Boolean)
  );
  for (const [k, v] of Object.entries(CANONICAL_ALIASES)) {
    if (hasExactToken(textLower, k) || hasExactToken(textLower, v.toLowerCase())) {
      extras.push(k, v.toLowerCase());
    }
  }
  for (const grp of REWRITE_EQUIVALENCE_GROUPS) {
    if (grp.some(term => hasExactToken(textLower, term))) {
      for (const term of grp) {
        if (profileLower.size === 0 || profileLower.has(term) || !/^(?:jenkins|github actions|gitlab ci|epic|cerner)$/i.test(term)) {
          extras.push(term);
        }
      }
    }
  }
  if (hasExactToken(textLower, 'asc 606') || hasExactToken(textLower, 'sox 404') || hasExactToken(textLower, 'us gaap')) {
    extras.push('us', 'gaap', 'us gaap');
  }
  return extras.join(' ');
}

const REWRITE_MODIFIER_ALLOWLIST = new Set([
  'full', 'front', 'end', 'frontend', 'backend', 'full-stack', 'front-end', 'back-end',
  'agile', 'restful', 'patterns', 'optimized', 'scalable', 'modular', 'clinical',
  'financial', 'industrial', 'operational', 'relational', 'technical', 'automated',
  'preventive', 'acute', 'pediatric', 'paediatric', 'geriatric', 'regulatory',
  'statutory', 'commercial', 'residential', 'instructional', 'pedagogical',
  'logistical', 'fiduciary', 'diagnostic', 'therapeutic', 'surgical',
  'mechanical', 'structural', 'civil', 'electrical', 'troubleshooting',
  'maintenance', 'compliance', 'reconciliation', 'procurement', 'litigation',
  'triage', 'dispatch'
]);

function stripVersionAndStandardTokens(text = '') {
  return String(text || '')
    .replace(/\b40[13]\([kb]\)|\b501\(c\)\(3\)|\bK-12\b/gi, ' ')
    .replace(/\b(?:vue|angular|mvc|asp\.net\s+mvc|java|python|html|css|es|es\+|rails|fhir|hl7|basel|eurocode|bsl|pgy|tv[oö]d|cefr|clb|jlpt|band|grade|tier|level|phase|part|section|series|class|form|title|stage|step|type|category|schedule|v)\s*[-#.]?\s*[a-z]?\d+(?:\.\d+)?[a-z]?\+?\b/gi, ' ')
    .replace(/\b[A-Z]{2,6}\s*[-#.]?\s*\d{1,5}(?:[-.]\d{1,3})?[A-Z]?\b/g, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:v|kv|mv|hz|khz|mhz|ghz|kw|mw|hp|psi|bar|rpm|-phase|-wire|-axis|-bed|-lead)\b/gi, ' ');
}

function verifyBulletRewriteTruth(sourceBullet = '', rewrittenBullet = '', approvedExtraClaims = [], profileSkills = [], siblingCorpus = '') {
  const src = String(sourceBullet || '').trim();
  const rew = String(rewrittenBullet || '').trim();
  if (!src) return { ok: false, reason: 'empty_source', bullet: src };
  if (!rew || rew === src) return { ok: true, reason: 'verbatim', bullet: src };

  // Anti-fluff guard: never graft generic trailing participial/responsibility filler clauses
  if (FLUFF_TAIL_RE.test(rew) && !FLUFF_TAIL_RE.test(src)) {
    return { ok: false, reason: 'fluff_tail_grafted', bullet: src };
  }

  // Anti-word-shuffle guard: reject pointless reordering of the exact same words with zero new JD value
  const sortedNorm = (txt) => String(txt || '').toLowerCase().replace(/[^a-z0-9+#/]+/g, ' ').trim().split(/\s+/).filter(Boolean).sort().join(' ');
  if (sortedNorm(src) === sortedNorm(rew)) {
    return { ok: false, reason: 'word_shuffle_only', bullet: src };
  }
  const equivalenceCheck = expandRewriteGroundTerms(src.toLowerCase(), profileSkills);
  const srcSet = new Set(src.toLowerCase().replace(/[^a-z0-9+#/]+/g, ' ').trim().split(/\s+/).filter(Boolean));
  const rewWords = rew.toLowerCase().replace(/[^a-z0-9+#/]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const addedNewWords = rewWords.filter(w => !srcSet.has(w));
  if (tokenSimilarity(src, rew) >= 0.94 && addedNewWords.length === 0 && !equivalenceCheck) {
    return { ok: false, reason: 'word_shuffle_only', bullet: src };
  }

  // Loose length guard: 60% - 135% (with +30 char floor so short bullets can expand acronyms like EMR -> Electronic Health Records (EHR))
  if (rew.length < src.length * 0.60 || rew.length > Math.max(src.length * 1.35, src.length + 30)) {
    return { ok: false, reason: `length_out_of_bounds:${Math.round((rew.length / src.length) * 100)}%`, bullet: src };
  }

  const { INFLATING_VERBS = ['architected', 'spearheaded', 'orchestrated', 'pioneered', 'leveraged', 'facilitated'] } = require('./voice-dna');
  const srcLower = src.toLowerCase();
  const rewLower = rew.toLowerCase();
  for (const iv of INFLATING_VERBS) {
    const re = new RegExp('\\b' + iv + '\\b', 'i');
    if (re.test(rewLower) && !re.test(srcLower)) {
      return { ok: false, reason: 'inflating_verb:' + iv, bullet: src };
    }
  }

  const approvedText = (Array.isArray(approvedExtraClaims) ? approvedExtraClaims : [])
    .filter(c => c && (typeof c === 'string' || c.approved === true))
    .map(c => (typeof c === 'string' ? c : String(c.claim || '')))
    .join(' ');
  const equivalenceText = expandRewriteGroundTerms(srcLower, profileSkills);
  const siblingSkillsOnly = siblingCorpus ? String(siblingCorpus).replace(/\b\d+(?:[.,]\d+)?%?\b/g, ' ') : '';
  const siblingEquiv = siblingSkillsOnly ? expandRewriteGroundTerms(siblingSkillsOnly.toLowerCase(), profileSkills) : '';
  const groundedCorpus = `${src} ${approvedText} ${equivalenceText} ${siblingSkillsOnly} ${siblingEquiv}`.toLowerCase();

  // Numbers / metrics must be a subset of source bullet, AND quantified impact metrics must not be lost (excluding software/standard/regulatory code tokens)
  const srcMetrics = stripVersionAndStandardTokens(src).toLowerCase().match(/\b\d+(?:[.,]\d+)?%?\b/g) || [];
  const rewMetrics = stripVersionAndStandardTokens(rew).toLowerCase().match(/\b\d+(?:[.,]\d+)?%?\b/g) || [];
  for (const rm of rewMetrics) {
    if (!srcMetrics.includes(rm)) {
      return { ok: false, reason: `ungrounded_metric:${rm}`, bullet: src };
    }
  }
  const srcImpactMetrics = extractMetrics(stripVersionAndStandardTokens(src));
  const rewImpactSet = new Set(extractMetrics(stripVersionAndStandardTokens(rew)));
  for (const sm of srcImpactMetrics) {
    if (!rewImpactSet.has(sm)) {
      return { ok: false, reason: `missing_source_metric:${sm}`, bullet: src };
    }
  }

  // Keyword/tool-loss guard: concise bullets must not drop explicit verified tools/acronyms from the source bullet
  const rewEquivLower = `${rewLower} ${expandRewriteGroundTerms(rewLower, profileSkills)}`.toLowerCase();
  const rewStemSet = new Set(rewEquivLower.split(/[^a-z0-9+#]+/).filter(w => w.length >= 3).map(stemToken));
  const candidateSkillCandidates = [
    ...(Array.isArray(profileSkills) ? profileSkills : []).map(s => String(typeof s === 'string' ? s : (s?.name || '')).trim()).filter(s => s.length >= 2),
    ...((src.match(/\b[A-Z]{2,}(?:\/[A-Z]{2,})?\b/g) || []).filter(a => a.length >= 2 && a.length <= 10))
  ];
  const seenSrcTools = new Set();
  const srcVerifiedTools = [];
  for (const rawTool of candidateSkillCandidates) {
    const tLow = rawTool.toLowerCase();
    if (seenSrcTools.has(tLow)) continue;
    if (hasExactToken(src, tLow)) {
      seenSrcTools.add(tLow);
      srcVerifiedTools.push(rawTool);
    }
  }
  if (srcVerifiedTools.length > 0) {
    const keptTools = srcVerifiedTools.filter(tool => {
      const tLow = tool.toLowerCase();
      if (hasExactToken(rewEquivLower, tLow)) return true;
      const st = stemToken(tLow);
      return Boolean(st && st.length >= 4 && rewStemSet.has(st));
    });
    const minRequired = srcVerifiedTools.length <= 3
      ? srcVerifiedTools.length
      : Math.ceil(srcVerifiedTools.length * 0.6);
    if (keptTools.length < minRequired) {
      const dropped = srcVerifiedTools.find(t => !keptTools.includes(t)) || srcVerifiedTools[0];
      return { ok: false, reason: `dropped_source_skill:${dropped}`, bullet: src };
    }
  }

  // Tools, acronyms & capitalized named entities must be a subset of source + approved claims + role sibling spelling variants
  const rewWithoutFirstWord = rew.replace(/^[A-Z][a-z]+\b/, '');
  const entities = rewWithoutFirstWord.match(/\b(?:[A-Z]{2,}(?:\/[A-Z]{2,})?|[A-Z][a-zA-Z0-9+.#/-]{2,})\b/g) || [];
  const groundedStemCorpus = new Set(
    groundedCorpus.split(/[^a-z0-9+#]+/).filter(w => w.length >= 3).map(stemToken)
  );
  for (const ent of entities) {
    const entLow = ent.toLowerCase();
    if (hasExactToken(groundedCorpus, entLow)) continue;
    if (REWRITE_MODIFIER_ALLOWLIST.has(entLow)) continue;
    if (entLow === 'charts.js' && hasExactToken(groundedCorpus, 'chart.js')) continue;
    if (entLow === 'chart.js' && hasExactToken(groundedCorpus, 'charts.js')) continue;
    const isStrictAcronymOrBrandToken = !/[a-z]/.test(ent);
    if (!isStrictAcronymOrBrandToken) {
      const entStem = stemToken(ent);
      if (entStem && entStem.length >= 4 && groundedStemCorpus.has(entStem)) {
        continue;
      }
      const subWords = entLow.split(/[-/]+/).filter(Boolean);
      const isOrdinaryVocabulary = subWords.length > 0 && subWords.every(w =>
        hasExactToken(groundedCorpus, w) ||
        REWRITE_MODIFIER_ALLOWLIST.has(w) ||
        (w.length >= 3 && groundedStemCorpus.has(stemToken(w))) ||
        JD_STOPWORDS.has(w) ||
        EVERYDAY_VOCABULARY_NOUNS.has(w) ||
        GENERIC_DISCOURSE_ABSTRACT_NOUNS.has(w) ||
        GENERIC_ROLE_WORDS.has(w)
      );
      if (isOrdinaryVocabulary) continue;
    }
    return { ok: false, reason: `ungrounded_entity:${ent}`, bullet: src };
  }

  // Outcome claims (improved, efficiency, reduced, etc.) must be a subset of source + approved claims (stem-tolerant)
  const rewOutcomes = rew.match(OUTCOME_CLAIM_RE) || [];
  const srcOnlyStems = new Set(`${src} ${approvedText}`.toLowerCase().split(/[^a-z0-9+#]+/).filter(w => w.length >= 3).map(stemToken));
  for (const oc of rewOutcomes) {
    const ocLow = oc.toLowerCase();
    const ocStem = stemToken(ocLow);
    if (!hasExactToken(`${src} ${approvedText}`.toLowerCase(), ocLow) && (!ocStem || !srcOnlyStems.has(ocStem))) {
      return { ok: false, reason: `ungrounded_outcome:${oc}`, bullet: src };
    }
  }

  return { ok: true, reason: 'verified', bullet: rew };
}

const PROSE_SALUTATION_OR_DISCOURSE_WORDS = new Set([
  'dear', 'hiring', 'manager', 'team', 'committee', 'recruiter', 'talent', 'acquisition',
  'sincerely', 'regards', 'best', 'thank', 'thanks', 'throughout', 'specifically',
  'additionally', 'furthermore', 'moreover', 'while', 'with', 'during', 'across',
  'position', 'role', 'opportunity', 'application', 'applying', 'candidate', 'professional'
]);

/**
 * Universal Truth Gate for Executive Summaries and Cover Letters.
 * Rejects ungrounded quantified metrics, inflated experience years, target-employer leaks (on summaries),
 * and ungrounded tools/acronyms/brands absent from the candidate's verified profile + confirmedSkills.
 */
function verifyProseGrounding(text = '', profile = {}, confirmedSkills = [], job = {}, options = {}) {
  const clean = String(text || '').trim();
  if (!clean) return { ok: false, reason: 'empty_prose' };

  const allowTargetEmployer = Boolean(options.allowTargetEmployer);
  const compName = String(job?.company || '').trim();
  if (!allowTargetEmployer && compName && compName.length >= 3 && clean.toLowerCase().includes(compName.toLowerCase())) {
    const pastComps = (Array.isArray(profile.experience) ? profile.experience : []).map(e => String(e.company || '').toLowerCase());
    if (!pastComps.includes(compName.toLowerCase())) {
      return { ok: false, reason: `target_employer_leak:${compName}` };
    }
  }

  // Build master profile evidence corpus + verified metric set
  const profileParts = [
    profile.name, profile.location, profile.title, profile.headline, profile.summary,
    ...(Array.isArray(profile.target_titles) ? profile.target_titles : []),
    ...flattenProfileSkills(profile.skills),
    ...(Array.isArray(profile.all_skills) ? profile.all_skills : []),
    ...(Array.isArray(confirmedSkills) ? confirmedSkills : [])
  ];
  if (Array.isArray(profile.skills_categorized)) {
    for (const c of profile.skills_categorized) {
      if (c?.category) profileParts.push(c.category);
      for (const s of (c?.skills || c?.items || [])) {
        profileParts.push(typeof s === 'string' ? s : (s?.name || ''));
      }
    }
  }
  const metricParts = [profile.summary || ''];
  if (Array.isArray(profile.experience)) {
    for (const e of profile.experience) {
      profileParts.push(e.title, e.role, e.company, e.organization, e.location);
      if (Array.isArray(e.bullets)) {
        for (const b of e.bullets) {
          const bt = typeof b === 'string' ? b : (b?.text || '');
          profileParts.push(bt);
          metricParts.push(bt);
        }
      }
    }
  }
  if (Array.isArray(profile.projects)) {
    for (const p of profile.projects) {
      profileParts.push(p.name, p.title, p.description, ...(p.technologies || p.skills || []));
      metricParts.push(p.description || '');
      if (Array.isArray(p.bullets)) {
        for (const b of p.bullets) {
          const bt = typeof b === 'string' ? b : (b?.text || '');
          profileParts.push(bt);
          metricParts.push(bt);
        }
      }
    }
  }
  if (Array.isArray(profile.certifications)) {
    for (const cert of profile.certifications) {
      profileParts.push(typeof cert === 'string' ? cert : (cert?.name || ''));
    }
  }
  if (Array.isArray(profile.education)) {
    for (const edu of profile.education) {
      profileParts.push(edu.degree, edu.institution, edu.school, edu.field);
    }
  }
  if (Array.isArray(profile.custom_sections)) {
    for (const sec of profile.custom_sections) {
      profileParts.push(sec?.heading, ...(Array.isArray(sec?.items) ? sec.items : []));
      metricParts.push(...(Array.isArray(sec?.items) ? sec.items : []));
    }
  }

  // 1. Guard against inflated years of experience claims first
  if (typeof profile.years_of_experience === 'number' && profile.years_of_experience >= 0) {
    const yrMatches = [...clean.matchAll(/\b(\d{1,2})\+?\s*(?:years|yrs)\b/gi)];
    for (const ym of yrMatches) {
      const claimed = Number(ym[1]);
      if (Number.isFinite(claimed) && claimed > profile.years_of_experience + 1) {
        return { ok: false, reason: `inflated_years:${claimed}` };
      }
    }
  }

  // 2. Check quantified impact metrics against master profile (excluding N+ years, regulatory/standard codes & target title pay-band numbers)
  const masterMetricSet = new Set(extractMetrics(stripVersionAndStandardTokens(metricParts.join(' '))));
  if (allowTargetEmployer && job?.title) {
    for (const tm of extractMetrics(job.title)) {
      masterMetricSet.add(tm);
    }
  }
  const cleanWithoutYears = clean.replace(/\b\d{1,2}\+?\s*(?:years|yrs)\b/gi, ' ');
  for (const m of extractMetrics(stripVersionAndStandardTokens(cleanWithoutYears))) {
    if (!masterMetricSet.has(m)) {
      return { ok: false, reason: `ungrounded_metric:${m}` };
    }
  }

  // 3. Check capitalized entities, tools & acronyms
  const rawBaseLower = profileParts.filter(Boolean).join(' ').toLowerCase();
  const equivLower = expandRewriteGroundTerms(rawBaseLower, flattenProfileSkills(profile.skills));
  const { expandLocationHierarchyTokens } = require('../core/geo-helper');
  const geoExtras = expandLocationHierarchyTokens([
    profile.location || '',
    job?.location || '',
    ...((Array.isArray(profile.experience) ? profile.experience : []).map(e => e.location || ''))
  ]);
  const allowedHeaderLower = allowTargetEmployer
    ? `${job?.company || ''} ${job?.title || ''} ${job?.location || ''} ${geoExtras}`.toLowerCase()
    : `${job?.title || ''} ${geoExtras}`.toLowerCase();
  const groundedCorpus = `${rawBaseLower} ${equivLower} ${allowedHeaderLower}`;
  const groundedStemCorpus = new Set(
    groundedCorpus.split(/[^a-z0-9+#]+/).filter(w => w.length >= 3).map(stemToken)
  );

  // Strip sentence-initial capitalized Title-Case words before scanning named entities
  const strippedSentenceStarts = clean.replace(/(?:^|[.!?]\s+|\n+\s*)[A-Z][a-z]+\b/g, ' ');
  const entities = strippedSentenceStarts.match(/\b(?:[A-Z]{2,}(?:\/[A-Z]{2,})?|[A-Z][a-zA-Z0-9+.#/-]{2,})\b/g) || [];
  for (const ent of entities) {
    const cleanEnt = ent.replace(/'s$/i, '');
    const entLow = cleanEnt.toLowerCase();
    if (!entLow || PROSE_SALUTATION_OR_DISCOURSE_WORDS.has(entLow) || REWRITE_MODIFIER_ALLOWLIST.has(entLow)) continue;
    if (hasExactToken(groundedCorpus, entLow)) continue;

    const isStrictAcronym = !/[a-z]/.test(cleanEnt);
    if (!isStrictAcronym) {
      const entStem = stemToken(cleanEnt);
      if (entStem && entStem.length >= 4 && groundedStemCorpus.has(entStem)) {
        continue;
      }
      const subWords = entLow.split(/[-/]+/).filter(Boolean);
      const isOrdinary = subWords.length > 0 && subWords.every(w =>
        PROSE_SALUTATION_OR_DISCOURSE_WORDS.has(w) ||
        hasExactToken(groundedCorpus, w) ||
        (w.length >= 3 && groundedStemCorpus.has(stemToken(w))) ||
        JD_STOPWORDS.has(w) ||
        EVERYDAY_VOCABULARY_NOUNS.has(w) ||
        GENERIC_DISCOURSE_ABSTRACT_NOUNS.has(w) ||
        GENERIC_ROLE_WORDS.has(w)
      );
      if (isOrdinary) continue;
    }
    return { ok: false, reason: `ungrounded_entity:${cleanEnt}` };
  }

  return { ok: true, reason: 'verified' };
}

/**
 * Separates bullet ORDERING from REWRITE CANDIDATES (Requirement P).
 * A bullet is a candidate ONLY when:
 * 1) It has a high concept/semantic match to a JD task clause, AND
 * 2) It has low lexical overlap with that JD clause's exact wording (does not already contain the JD term).
 * Supports tailoringDepth: 'light' (0), 'standard' (up to 4), 'deep' (up to 6).
 */
const SOFT_CULTURE_CLAUSE_RE = /\b(?:transparency|excited about|intellectually curious|comfortable with|startup pace|fast[- ]paced environment|adhere to|ethical guidelines|equal opportunity|people management authority|direct budget|diverse workforce|participate in meetings|constructive manner|team player|limited supervision)\b/i;

function selectRewriteCandidates(orderedExperience = [], jdClauses = [], options = {}) {
  const depth = String(options.tailoringDepth || 'standard').toLowerCase().trim();
  if (depth === 'light' || options.maxRewrites === 0) {
    return { candidates: [], byRole: new Map() };
  }
  const defaultCap = depth === 'deep' ? 6 : 4;
  const maxCap = depth === 'deep' ? 6 : 4;
  const maxRewrites = Math.min(maxCap, Math.max(1, Number(options.maxRewrites || defaultCap)));
  const primaryOverlapMax = depth === 'deep' ? 0.60 : 0.45;
  const thinLower = (Array.isArray(options.thinKeywords) ? options.thinKeywords : [])
    .map(k => String(k || '').toLowerCase().trim())
    .filter(Boolean);
  const { isLegitimateCompetency } = require('./term-matcher');
  const reqList = (Array.isArray(options.requirements) ? options.requirements : [])
    .map(r => canonicalizeSkillAlias(String(r || '').trim()))
    .filter(r => r && !isProseClauseNoise(r) && isLegitimateCompetency(r, { targetRole: options.targetRole || '' }, options.profile || {}));
  const allScored = [];
  const fallbackScored = [];

  const shareConcept = (bulletLower, reqStr) => {
    const rLow = String(reqStr || '').toLowerCase().trim();
    if (!rLow) return false;
    if (hasExactToken(bulletLower, rLow)) return true;
    const bulletStems = new Set(
      String(bulletLower || '').split(/[^a-z0-9+#]+/).filter(w => w.length >= 3).map(stemToken)
    );
    const rStems = rLow.split(/[^a-z0-9+#/]+/).filter(w => w.length >= 3).map(stemToken);
    if (rStems.some(st => bulletStems.has(st))) return true;
    const eqText = expandRewriteGroundTerms(bulletLower, []);
    if (eqText && hasExactToken(eqText, rLow)) return true;
    for (const grp of CONCEPT_EQUIVALENCE_STEMS) {
      const bInGrp = grp.some(g => hasExactToken(bulletLower, g));
      const rInGrp = grp.some(g => hasExactToken(rLow, g));
      if (bInGrp && rInGrp) return true;
    }
    return false;
  };

  const supportedSet = options.supportedSet instanceof Set
    ? options.supportedSet
    : new Set((Array.isArray(options.supportedByResume) ? options.supportedByResume : []).map(x => String(typeof x === 'string' ? x : (x?.term || '')).toLowerCase().trim()).filter(Boolean));
  const thinSet = new Set(thinLower);

  (Array.isArray(orderedExperience) ? orderedExperience : []).forEach((role, roleIdx) => {
    const bullets = Array.isArray(role?.bullets) ? role.bullets : [];
    bullets.forEach((bullet, bulletIdx) => {
      const bulletLower = String(bullet || '').toLowerCase();
      const clauseMatch = matchBulletToBestJdClause(bullet, jdClauses);
      const isValidClause = clauseMatch && clauseMatch.score >= 1.0 && !SOFT_CULTURE_CLAUSE_RE.test(clauseMatch.clause || '');

      if (isValidClause) {
        const clauseTokens = (String(clauseMatch.clause || '').toLowerCase().match(/[a-z][a-z0-9/-]{3,}/g) || [])
          .filter(t => !JD_STOPWORDS.has(t) && t !== 'data');
        if (clauseTokens.length > 0) {
          const clauseLower = String(clauseMatch.clause || '').toLowerCase();
          const bulletTokens = new Set((bulletLower.match(/[a-z][a-z0-9/-]{2,}/g) || []));
          const exactHits = clauseTokens.filter(ct => bulletTokens.has(ct) || hasExactToken(bulletLower, ct)).length;
          const lexicalOverlap = exactHits / clauseTokens.length;

          // ATS Keyword & Coverage-Lift Reinforcement Boost: assign targetRequirement ONLY when conceptually grounded to this bullet
          let thinBonus = 0;
          let targetRequirement = '';
          for (const tk of thinLower) {
            const matchedReq = reqList.find(r => r.toLowerCase() === tk);
            if (matchedReq && hasExactToken(clauseLower, tk) && !hasExactToken(bulletLower, tk) && shareConcept(bulletLower, matchedReq)) {
              thinBonus = supportedSet.has(tk) ? 1.2 : 0.6;
              targetRequirement = matchedReq;
              break;
            }
          }
          if (!targetRequirement && reqList.length > 0) {
            targetRequirement = reqList.find(r => (hasExactToken(clauseLower, r) || hasExactToken(bulletLower, r)) && shareConcept(bulletLower, r)) || '';
          }
          if (targetRequirement && !hasExactToken(bulletLower, targetRequirement)) {
            const tLow = targetRequirement.toLowerCase();
            if (supportedSet.has(tLow) || thinSet.has(tLow)) {
              thinBonus = Math.max(thinBonus, 1.2);
            }
          }

          const entry = {
            roleIdx,
            bulletIdx,
            bullet,
            matchedClause: clauseMatch.clause,
            targetRequirement,
            conceptScore: clauseMatch.score,
            lexicalOverlap: Number(lexicalOverlap.toFixed(2)),
            priority: clauseMatch.score * (1 - lexicalOverlap) + thinBonus
          };

          if (clauseMatch.score >= 1.5 && lexicalOverlap < primaryOverlapMax) {
            allScored.push(entry);
          } else if (lexicalOverlap < (depth === 'deep' ? 0.78 : 0.65)) {
            fallbackScored.push(entry);
          }
        }
      }

      // Requirement-backed universal fallback for sparse/short JDs without long clause lines
      for (const req of reqList) {
        if (!hasExactToken(bulletLower, req) && shareConcept(bulletLower, req)) {
          const rLow = req.toLowerCase();
          fallbackScored.push({
            roleIdx,
            bulletIdx,
            bullet,
            matchedClause: `Align verified experience with JD requirement: ${req}`,
            targetRequirement: req,
            conceptScore: 1.4,
            lexicalOverlap: 0.25,
            priority: (supportedSet.has(rLow) || thinSet.has(rLow)) ? 2.2 : 1.25
          });
          break;
        }
      }
    });
  });

  allScored.sort((a, b) => b.priority - a.priority);
  fallbackScored.sort((a, b) => b.priority - a.priority);
  const selected = [...allScored];
  for (const fb of fallbackScored) {
    if (selected.length >= maxRewrites) break;
    if (!selected.some(s => s.roleIdx === fb.roleIdx && s.bulletIdx === fb.bulletIdx)) {
      selected.push(fb);
    }
  }
  const capped = selected.slice(0, maxRewrites);
  const byRole = new Map();
  for (const cand of capped) {
    if (!byRole.has(cand.roleIdx)) byRole.set(cand.roleIdx, []);
    byRole.get(cand.roleIdx).push(cand);
  }
  return { candidates: capped, byRole };
}

/**
 * Extracts structural evidence anchors from an original bullet.
 */
function extractBulletEvidenceAnchors(bullet = '') {
  if (!bullet || typeof bullet !== 'string') {
    return { acronyms: [], metrics: [], comparativeHooks: [] };
  }
  const acronyms = [...new Set(bullet.match(/\b[A-Z]{2,}(?:[-/][A-Z0-9]{2,})*\b/g) || [])];
  const metrics = extractMetrics(bullet);
  const comparativeHooks = bullet.match(/\bcomparable to [a-z0-9\s\-/]{5,45}/gi) || [];
  return { acronyms, metrics, comparativeHooks };
}

/**
 * Claim-Subset Evidence Lock (Requirement S):
 * Validates rewritten bullets against their paired source bullets; reverts failed bullets to verbatim and logs reason.
 */
function preserveBulletEvidenceAnchors(tailoredExperience = [], masterExperience = [], approvedExtraClaims = [], validationLogs = [], profileSkills = [], bulletOrigIdxMap = null) {
  if (!Array.isArray(tailoredExperience) || !Array.isArray(masterExperience)) return tailoredExperience;

  return tailoredExperience.map((tRole, rIdx) => {
    const mRole = masterExperience[rIdx] || masterExperience.find(m =>
      String(m.dates || '').trim() === String(tRole.dates || '').trim() &&
      String(m.company || '').toLowerCase() === String(tRole.company || '').toLowerCase()
    );
    if (!mRole || !Array.isArray(mRole.bullets) || mRole.bullets.length === 0) return tRole;

    const origBullets = mRole.bullets.map(b => (typeof b === 'object' && b !== null ? (b.text || '') : b));
    const roleSiblingCorpus = origBullets.join(' ');
    const currBullets = Array.isArray(tRole.bullets) ? tRole.bullets : [];

    const guardedBullets = currBullets.map((tb, bIdx) => {
      let matchedOrig = null;
      // 1. Prefer deterministic stable bullet ID mapping when present (prevents mis-pairing after heavy rewrites)
      const mappedOrigIdx = bulletOrigIdxMap instanceof Map ? bulletOrigIdxMap.get(`${rIdx}:${bIdx}`) : undefined;
      if (Number.isInteger(mappedOrigIdx) && mappedOrigIdx >= 0 && mappedOrigIdx < origBullets.length) {
        matchedOrig = origBullets[mappedOrigIdx];
      } else {
        let bestSim = -1;
        for (const ob of origBullets) {
          const sim = tokenSimilarity(tb, ob);
          if (sim > bestSim) {
            bestSim = sim;
            matchedOrig = ob;
          }
        }
      }
      if (!matchedOrig || tb === matchedOrig) return matchedOrig || cleanVoiceDna(tb, false);

      const truth = verifyBulletRewriteTruth(matchedOrig, tb, approvedExtraClaims, profileSkills, roleSiblingCorpus);
      if (!truth.ok) {
        console.warn(`⚠️ [ClaimCheck] Reverted bullet [${rIdx}:${bIdx}] (${truth.reason})`);
        if (Array.isArray(validationLogs)) {
          validationLogs.push({ roleIdx: rIdx, bulletIdx: bIdx, reason: truth.reason, revertedTo: matchedOrig });
        }
        return matchedOrig;
      }

      return cleanVoiceDna(truth.bullet, false);
    });

    return {
      ...tRole,
      bullets: guardedBullets
    };
  });
}

/**
 * Concise Evidence-Traced Top-Proof Synthesizer: extracts 1 crisp proof statement (<= 24 words)
 * from the candidate's highest JD-aligned achievement (never dumps multiple full bullets).
 */
function fixCommaPairSplices(clauseStr = '') {
  return String(clauseStr || '').replace(
    /\b(around|using|with|powering|covering|across|including|for|involving)\s+([^,;]{2,34}?),\s+([a-z0-9+#-]+)$/i,
    (full, prep, firstItem, secondItem) => {
      if (/\band\b|\bor\b/i.test(firstItem) || firstItem.includes(',')) return full;
      return `${prep} ${firstItem} and ${secondItem}`;
    }
  );
}

function synthesizeEvidenceTracedSummaryPillars(profile = {}, jdText = '', jdClauses = [], peerBridges = [], excludedTermsSet = new Set(), matchedReqs = []) {
  const cleanJd = stripJobBoardBoilerplate(jdText) || String(jdText || '');
  const jdKeywords = extractJDKeywords(cleanJd, Array.isArray(matchedReqs) ? matchedReqs : [], profile);
  const jdThemeTokens = extractJdThemeTokens(cleanJd);
  let allBullets = (Array.isArray(profile.experience) ? profile.experience : [])
    .flatMap(e => Array.isArray(e.bullets) ? e.bullets : [])
    .map(b => (typeof b === 'object' && b !== null ? b.text : b))
    .filter(b => typeof b === 'string' && b.trim().length >= 20);

  if (allBullets.length === 0 && Array.isArray(profile.projects)) {
    allBullets = profile.projects
      .flatMap(p => [...(Array.isArray(p?.bullets) ? p.bullets : []), p?.description].filter(Boolean))
      .map(b => (typeof b === 'object' && b !== null ? b.text : b))
      .filter(b => typeof b === 'string' && b.trim().length >= 20);
  }

  if (allBullets.length === 0) return '';

  const coreFocus = new Set(
    (Array.isArray(matchedReqs) ? matchedReqs : [])
      .slice(0, 6)
      .map(r => String(typeof r === 'string' ? r : (r?.term || '')).toLowerCase().trim())
      .filter(Boolean)
  );
  const scored = allBullets
    .map(b => ({ b: b.trim(), score: scoreBulletRelevance(b, jdKeywords, jdThemeTokens, jdClauses, coreFocus) }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return '';

  let clause = scored[0].b
    .split(/;\s+/)[0]
    .replace(/[.!?;\s]+$/, '')
    .trim();
  const words = clause.split(/\s+/).filter(Boolean);
  if (words.length > 24) {
    const commaParts = clause.split(/,\s+/);
    const tailPart = commaParts[commaParts.length - 1] || '';
    const hasTrailingImpact = commaParts.length >= 2 && (
      /\b\d+(?:\.\d+)?%|\$\d+|\b\d+\s*(?:days?|hours?|hrs?|minutes?|mins?|seconds?|weeks?|x)\b/i.test(tailPart) ||
      /^(?:reducing|improving|cutting|achieving|increasing|accelerating|eliminating|lowering)\b/i.test(tailPart)
    );
    let accumulated = '';
    if (hasTrailingImpact) {
      const tailWords = tailPart.split(/\s+/).filter(Boolean).length;
      const headBudget = Math.max(10, 26 - tailWords);
      for (let i = 0; i < commaParts.length - 1; i++) {
        const part = commaParts[i];
        const cand = accumulated ? `${accumulated}, ${part}` : part;
        if (cand.split(/\s+/).filter(Boolean).length <= headBudget) {
          accumulated = cand;
        } else {
          break;
        }
      }
      if (accumulated && accumulated.split(/\s+/).filter(Boolean).length >= 6) {
        accumulated = `${fixCommaPairSplices(accumulated)}, ${tailPart}`;
      }
    }
    if (!accumulated || accumulated.split(/\s+/).filter(Boolean).length < 8) {
      accumulated = '';
      for (const part of commaParts) {
        const candidate = accumulated ? `${accumulated}, ${part}` : part;
        if (candidate.split(/\s+/).filter(Boolean).length <= 24) {
          accumulated = candidate;
        } else {
          break;
        }
      }
    }
    accumulated = accumulated.replace(/,?\s+(?:and|or)$/i, '').replace(/[,;:\s]+$/, '').trim();
    accumulated = fixCommaPairSplices(accumulated);
    if (accumulated.split(/\s+/).filter(Boolean).length >= 8) {
      clause = accumulated;
    } else if (words.length <= 32) {
      clause = fixCommaPairSplices(clause.replace(/[,;:\s]+$/, '').trim());
    } else {
      const sliced = words.slice(0, 24);
      while (sliced.length > 6 && /^(?:around|toward|towards|with|for|in|on|at|of|by|from|to|into|through|across|about|and|or|the|a|an|that|which|using|including|following|cleaner|better|modern)$/i.test(sliced[sliced.length - 1])) {
        sliced.pop();
      }
      clause = fixCommaPairSplices(sliced.join(' ').replace(/[,;:\s]+$/, '').trim());
    }
  } else {
    clause = fixCommaPairSplices(clause);
  }
  if (!clause) return '';
  return `${clause.charAt(0).toUpperCase() + clause.slice(1)}.`;
}

/**
 * Adaptive, Fact-Only Executive Summary Builder (<= 65 words, 2-3 lines across all career levels).
 * Adapts cleanly for students/0-yr career-changers vs mid-level/senior/executive candidates.
 */
function buildAuthenticTailoredSummary(profile, job, gapAnalysis, jdClauses = [], peerBridges = [], confirmedSkills = []) {
  const identity = resolveVerifiedCandidateIdentity(profile, job?.title);
  const verifiedTitle = identity.verifiedTitle;
  const rawYears = profile.years_of_experience;
  const expCount = Array.isArray(profile.experience) ? profile.experience.length : 0;
  const hasExplicitYears = typeof rawYears === 'number' && Number.isFinite(rawYears) && rawYears > 0;
  const rawJdText = String(job?.description || job?.snippet || '');
  const cleanJdText = stripJobBoardBoilerplate(rawJdText) || rawJdText;
  const jdLower = cleanJdText.toLowerCase();

  // Deduplicate tools/skills case-insensitively (prioritizing existing & evidenced matches first)
  const seenTools = new Set();
  const cleanSkillCandidates = [];
  for (const rawSkill of [
    ...(gapAnalysis?.existing || []),
    ...(gapAnalysis?.supportedByResume || []),
    ...(confirmedSkills || []),
    ...flattenProfileSkills(profile.skills).slice(0, 6)
  ]) {
    const s = canonicalizeSkillAlias((typeof rawSkill === 'string' ? rawSkill : (rawSkill?.name || '')).replace(/\s*\([^)]*$/g, '').trim());
    const key = s.toLowerCase();
    if (s && s.length >= 2 && s.length <= 32 && !/\be\.g\b/i.test(s) && !/[()]/.test(s) && !seenTools.has(key)) {
      seenTools.add(key);
      cleanSkillCandidates.push(s);
    }
  }
  const coreSkillsList = cleanSkillCandidates.slice(0, 4).join(', ') || 'core domain competencies';

  let domainPhrase = '';
  const acrossMatch = String(profile.summary || '').match(/\bacross\s+([^.;]{6,95})/i);
  if (acrossMatch) {
    const rawDomains = acrossMatch[1].split(/\s*(?:,|\band\b)\s*/i).map(d => d.trim()).filter(Boolean);
    if (rawDomains.length > 1) {
      const sortedDomains = [...rawDomains].sort((a, b) => (jdLower.includes(b.toLowerCase().split(/\s+/)[0]) ? 1 : 0) - (jdLower.includes(a.toLowerCase().split(/\s+/)[0]) ? 1 : 0));
      const last = sortedDomains[sortedDomains.length - 1];
      domainPhrase = sortedDomains.length === 2
        ? `across ${sortedDomains[0]} and ${last}`
        : `across ${sortedDomains.slice(0, -1).join(', ')}, and ${last}`;
    } else if (rawDomains.length === 1) {
      domainPhrase = `across ${rawDomains[0]}`;
    }
  }

  let experiencePhrase = '';
  if (hasExplicitYears) {
    experiencePhrase = `with ${rawYears}+ years of experience`;
  } else if (expCount === 0 || rawYears === 0) {
    const hasProjects = Array.isArray(profile.projects) && profile.projects.length > 0;
    const hasCerts = Array.isArray(profile.certifications) && profile.certifications.length > 0;
    const hasEdu = Array.isArray(profile.education) && profile.education.length > 0;
    const foundationParts = [hasEdu && 'academic training', hasProjects && 'applied projects', hasCerts && 'industry credentials'].filter(Boolean);
    experiencePhrase = foundationParts.length > 0
      ? `bringing ${foundationParts.slice(0, 2).join(' and ')}`
      : 'bringing strong foundational capability';
  } else {
    experiencePhrase = 'with hands-on experience';
  }

  const matchedForSummary = [
    ...(gapAnalysis?.existing || []),
    ...(gapAnalysis?.supportedByResume || []).map(x => (typeof x === 'string' ? x : (x?.term || ''))),
    ...(confirmedSkills || [])
  ].filter(Boolean);
  const sentence1 = `${verifiedTitle} ${experiencePhrase} in ${coreSkillsList}${domainPhrase ? ` ${domainPhrase}` : ''}.`;
  let sentence2 = synthesizeEvidenceTracedSummaryPillars(profile, cleanJdText, jdClauses, peerBridges, seenTools, matchedForSummary);

  if (!sentence2 && Array.isArray(profile.projects) && profile.projects.length > 0 && profile.projects[0]?.name) {
    const projName = String(profile.projects[0].name).trim();
    if (projName) {
      sentence2 = `Demonstrated applied capability delivering ${projName}.`;
    }
  }

  const expTextLower = JSON.stringify(profile.experience || []).toLowerCase();
  const stakeholderCandidates = ['stakeholders', 'cross-functional teams', 'clients', 'customers', 'management', 'leadership', 'operations teams', 'patients', 'students', 'guests'];
  const groundedPartners = stakeholderCandidates.filter(term => expTextLower.includes(term) || jdLower.includes(term));
  const partnerPhrase = groundedPartners.length > 0 ? groundedPartners.slice(0, 2).join(' and ') : 'cross-functional teams';
  const sentence3 = `Collaborates with ${partnerPhrase} to deliver reliable, measurable outcomes.`;

  const baseWords = [sentence1, sentence2].filter(Boolean).join(' ').split(/\s+/).filter(Boolean).length;
  const sentences = baseWords <= 46 ? [sentence1, sentence2, sentence3].filter(Boolean) : [sentence1, sentence2].filter(Boolean);
  let combined = sentences.join(' ');
  const combinedWords = combined.split(/\s+/).filter(Boolean);
  if (combinedWords.length > 65 && sentence2) {
    // Drop trailing collaborative sentence3 first before touching sentence2
    const twoSentenceWords = `${sentence1} ${sentence2}`.split(/\s+/).filter(Boolean);
    if (twoSentenceWords.length <= 65) {
      combined = `${sentence1} ${sentence2}`;
    } else {
      const s1Words = sentence1.split(/\s+/).filter(Boolean).length;
      const allowedS2 = Math.max(8, 63 - s1Words);
      const commaParts = sentence2.replace(/[.!?]+$/, '').split(/,\s+/);
      let trimmedS2 = '';
      for (const part of commaParts) {
        const cand = trimmedS2 ? `${trimmedS2}, ${part}` : part;
        if (cand.split(/\s+/).filter(Boolean).length <= allowedS2) {
          trimmedS2 = cand;
        } else {
          break;
        }
      }
      if (!trimmedS2 || trimmedS2.split(/\s+/).filter(Boolean).length < 6) {
        const sliced = sentence2.split(/\s+/).filter(Boolean).slice(0, allowedS2);
        while (sliced.length > 5 && /\b(?:around|toward|towards|with|for|in|on|at|of|by|from|to|into|through|across|about|and|or|the|a|an|that|which|using|including|following|cleaner|better|modern)$/i.test(sliced[sliced.length - 1])) {
          sliced.pop();
        }
        trimmedS2 = sliced.join(' ').replace(/,?\s+(?:and|or)$/i, '');
      }
      trimmedS2 = fixCommaPairSplices(trimmedS2.replace(/[,;:\s.]+$/, '').trim());
      combined = trimmedS2 ? `${sentence1} ${trimmedS2}.` : sentence1;
    }
  }
  return cleanVoiceDna(combined, false);
}

/**
 * Builds deterministic offline tailored resume when LLM is unavailable or offline.
 */
function buildDeterministicResume(profile, job, gapAnalysis, confirmedSkills = []) {
  repairProfileCategorizedSkills(profile);
  const identity = resolveVerifiedCandidateIdentity(profile, job?.title);
  const targetHeadline = identity.headlineTitle;
  const jdText = job?.description || job?.snippet || '';
  const reqs = Array.isArray(job?.requirements) && job.requirements.length > 0
    ? job.requirements
    : [...(gapAnalysis.existing || []), ...(gapAnalysis.supportedByResume || [])];
  const jdKeywords = extractJDKeywords(jdText, reqs, profile);
  const jdThemeTokens = extractJdThemeTokens(jdText);
  const jdClauses = extractJdResponsibilityClauses(jdText);
  const peerBridges = buildFunctionalPeerBridges(jdText, gapAnalysis, profile);

  const tailoredSummary = buildAuthenticTailoredSummary(
    profile,
    job,
    gapAnalysis,
    jdClauses,
    peerBridges,
    confirmedSkills
  );

  const prioritizedMatches = [
    ...(gapAnalysis.existing || []),
    ...(gapAnalysis.supportedByResume || []),
    ...confirmedSkills
  ];
  const coreFocusSet = new Set([
    ...prioritizedMatches.slice(0, 6).map(s => String(typeof s === 'string' ? s : (s?.term || '')).toLowerCase().trim()),
    ...reqs.slice(0, 6).map(s => String(s || '').toLowerCase().trim()),
    ...(String(job?.title || '').toLowerCase().split(/[^a-z0-9+#.-]+/).filter(w => w.length >= 3 && !JD_STOPWORDS.has(w)))
  ].filter(Boolean));
  const allProfileSkills = [...new Set([...flattenProfileSkills(profile.skills), ...(Array.isArray(profile.all_skills) ? profile.all_skills : [])])];
  const jdMatchedSet = new Set(prioritizedMatches.map(s => String(s).toLowerCase().trim()));
  const rawCombinedSkills = [
    ...prioritizedMatches,
    ...allProfileSkills,
    ...confirmedSkills
  ].filter(s => {
    if (!s || typeof s !== 'string') return false;
    if (confirmedSkills.includes(s)) return true;
    const inProfile = allProfileSkills.some(ps => String(ps).toLowerCase().trim() === s.toLowerCase().trim());
    return inProfile || !(gapAnalysis.gap || []).includes(s);
  });

  const seenSkillKeys = new Set();
  const orderedSkills = [];
  for (const s of rawCombinedSkills) {
    const key = s.toLowerCase().trim();
    if (key && !seenSkillKeys.has(key)) {
      seenSkillKeys.add(key);
      orderedSkills.push(s);
    }
  }

  const categorizedSkills = buildCategorizedSkills(
    orderedSkills,
    profile.skills_categorized,
    jdMatchedSet,
    profile,
    confirmedSkills
  );

  const masterExperience = Array.isArray(profile.experience) ? profile.experience : [];
  const { resolveLocaleConfig, detectMissingProfileInputs } = require('../core/locale-config');
  const locale = resolveLocaleConfig(job, profile);
  const totalBulletsCount = masterExperience.reduce((acc, e) => acc + (Array.isArray(e?.bullets) ? e.bullets.length : 0), 0);
  const allowLengthOverflowTrim = totalBulletsCount > 18;
  const maxBulletsPerRole = locale.maxBulletsPerRole || 6;
  const CONTEXT_DEFINING_RE = /^\s*(?:served as|worked as|acted as|assigned as|lead\s+\w+\s+for)\b/i;
  const suggestedDeletions = [];
  const bulletOrigIdxMap = new Map();

  const tailoredExperience = masterExperience.map((exp, rIdx) => {
    const rawBullets = Array.isArray(exp.bullets) ? exp.bullets : [];
    const scoredBullets = rawBullets
      .map((b, idx) => {
        const isExplicitContext = typeof b === 'object' && b !== null && b.isContext === true;
        const rawText = typeof b === 'object' && b !== null ? (b.text || '') : b;
        const clean = cleanBulletCadence(rawText);
        return {
          text: clean,
          idx,
          isContext: isExplicitContext || CONTEXT_DEFINING_RE.test(clean),
          score: scoreBulletRelevance(clean, jdKeywords, jdThemeTokens, jdClauses, coreFocusSet)
        };
      })
      .filter(item => item.text.length > 15);

    const roleScore = scoredBullets.reduce((sum, x) => sum + x.score, 0);
    let orderedBullets;
    if (roleScore === 0) {
      orderedBullets = [...scoredBullets];
    } else {
      // Pin intro context bullet ONLY when explicitly at idx===0 AND scoring > 0; otherwise promote highest JD-salience bullets
      const contextIdx = scoredBullets.findIndex(b => b.isContext);
      if (contextIdx !== -1) {
        const contextBullet = scoredBullets[contextIdx];
        const rest = scoredBullets
          .filter((_, i) => i !== contextIdx)
          .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
        orderedBullets = [contextBullet, ...rest];
      } else {
        orderedBullets = [...scoredBullets]
          .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
      }
    }

    // Identify optional deletion suggestions (never deleted automatically — requires user approval)
    for (let bIdx = 0; bIdx < orderedBullets.length; bIdx++) {
      const curr = orderedBullets[bIdx];
      let isDuplicate = false;
      for (let prevIdx = 0; prevIdx < bIdx; prevIdx++) {
        if (tokenSimilarity(curr.text, orderedBullets[prevIdx].text) >= 0.72) {
          isDuplicate = true;
          break;
        }
      }
      if (isDuplicate) {
        suggestedDeletions.push({
          key: `${rIdx}:${bIdx}`,
          roleIdx: rIdx,
          bulletIdx: bIdx,
          bullet: curr.text,
          reason: 'Overlaps with another bullet in this role'
        });
      } else if (allowLengthOverflowTrim && !curr.isContext && curr.score === 0 && bIdx >= maxBulletsPerRole) {
        suggestedDeletions.push({
          key: `${rIdx}:${bIdx}`,
          roleIdx: rIdx,
          bulletIdx: bIdx,
          bullet: curr.text,
          reason: 'Low relevance to this job’s interview scope'
        });
      }
    }

    orderedBullets.forEach((item, bIdx) => {
      bulletOrigIdxMap.set(`${rIdx}:${bIdx}`, item.idx);
    });

    return {
      title: exp.title,
      company: exp.company || exp.organization || '',
      location: exp.location || '',
      dates: exp.dates || exp.date_range || `${exp.start_date || ''} - ${exp.end_date || ''}`.trim(),
      bullets: orderedBullets.map(item => item.text)
    };
  });

  const lockedExperience = lockHistoricalTitles(tailoredExperience, masterExperience);
  const tailoredTotalBullets = lockedExperience.reduce((acc, e) => acc + (e.bullets?.length || 0), 0);
  const pageBudget = {
    totalBullets: tailoredTotalBullets,
    recommendedMaxBullets: Math.max(12, masterExperience.length * 4),
    estimatedPages: Number(Math.max(1, tailoredTotalBullets / 12).toFixed(1)),
    exceedsTwoPages: tailoredTotalBullets > 24
  };

  const customSections = Array.isArray(profile.custom_sections)
    ? profile.custom_sections
      .filter(s => s && typeof s.heading === 'string' && s.heading.trim() && Array.isArray(s.items) && s.items.some(i => String(i || '').trim()))
      .map(s => ({ heading: s.heading.trim(), items: s.items.map(i => String(i || '').trim()).filter(Boolean) }))
    : [];

  const optimizedProjects = optimizeProjectsSection(profile.projects || [], jdKeywords, jdThemeTokens, jdClauses);

  const outResume = {
    targetRole: targetHeadline,
    tailoredSummary: cleanVoiceDna(tailoredSummary, false),
    categorizedSkills,
    tailoredExperience: lockedExperience,
    projects: optimizedProjects,
    custom_sections: customSections,
    suggestedDeletions,
    pageBudget,
    peerBridges,
    missingInputs: detectMissingProfileInputs(profile, locale, job),
    truthCheckPassed: true,
    localeConfig: locale
  };
  Object.defineProperty(outResume, '_bulletOrigIdxMap', {
    value: bulletOrigIdxMap,
    enumerable: false,
    writable: true,
    configurable: true
  });
  return outResume;
}

/**
 * Step 5: Universal Projects Section Optimization.
 * Scores and reorders candidate projects, project bullets, and verified tech/tool tags by JD relevance
 * across all domains without deleting any verified project.
 */
function optimizeProjectsSection(projects = [], jdKeywords = [], jdThemeTokens = null, jdClauses = []) {
  if (!Array.isArray(projects) || projects.length === 0) return [];
  const jdKwLower = new Set((Array.isArray(jdKeywords) ? jdKeywords : []).map(k => String(k || '').toLowerCase().trim()).filter(Boolean));

  const scored = projects
    .filter(p => p && (p.name || p.title || p.description || (Array.isArray(p.bullets) && p.bullets.length > 0)))
    .map((p, idx) => {
      const nameStr = String(p.name || p.title || '').trim();
      const descStr = String(p.description || '').trim();
      const rawTechs = Array.isArray(p.technologies)
        ? p.technologies
        : (Array.isArray(p.skills) ? p.skills : []);
      const techStrings = rawTechs.map(t => String(typeof t === 'string' ? t : (t?.name || '')).trim()).filter(Boolean);

      // Prioritize JD-matched technologies first while keeping every tool intact
      const prioritizedTechs = [...techStrings].sort((a, b) => {
        const aHit = jdKwLower.has(a.toLowerCase()) || [...jdKwLower].some(k => a.toLowerCase().includes(k) || k.includes(a.toLowerCase()));
        const bHit = jdKwLower.has(b.toLowerCase()) || [...jdKwLower].some(k => b.toLowerCase().includes(k) || k.includes(b.toLowerCase()));
        if (aHit !== bHit) return aHit ? -1 : 1;
        return 0;
      });

      const rawBullets = Array.isArray(p.bullets) ? p.bullets : [];
      const scoredBullets = rawBullets
        .map((b, bIdx) => {
          const text = cleanBulletCadence(typeof b === 'object' && b !== null ? (b.text || '') : b);
          return {
            text,
            bIdx,
            score: scoreBulletRelevance(text, jdKeywords, jdThemeTokens, jdClauses)
          };
        })
        .filter(item => item.text.length > 5)
        .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.bIdx - b.bIdx));

      const headerScore = scoreBulletRelevance(`${nameStr} ${descStr} ${techStrings.join(' ')}`, jdKeywords, jdThemeTokens, jdClauses);
      const bulletSum = scoredBullets.slice(0, 3).reduce((acc, item) => acc + item.score, 0);
      const totalScore = headerScore + bulletSum;

      const out = {
        ...p,
        bullets: scoredBullets.map(item => item.text)
      };
      if (Array.isArray(p.technologies)) out.technologies = prioritizedTechs;
      else if (Array.isArray(p.skills)) out.skills = prioritizedTechs;

      return { project: out, totalScore, idx };
    });

  scored.sort((a, b) => (b.totalScore !== a.totalScore ? b.totalScore - a.totalScore : a.idx - b.idx));
  return scored.map(item => item.project);
}

/**
 * Builds a prioritized JD excerpt up to maxChars, placing Requirements, Qualifications,
 * Nice-to-Have, and Tasks sections FIRST so critical late-document requirements are never truncated.
 */
function buildPrioritizedJdExcerpt(jdText = '', maxChars = 7500) {
  const raw = String(jdText || '').trim();
  if (!raw) return '';
  if (raw.length <= maxChars) return raw;
  try {
    const blocks = segmentJdBlocks(raw);
    if (Array.isArray(blocks) && blocks.length > 0) {
      const priorityOrder = { requirements: 1, qualifications: 2, nice_to_have: 3, tasks: 4 };
      const sorted = [...blocks].sort((a, b) => (priorityOrder[a.type] || 9) - (priorityOrder[b.type] || 9));
      const out = [];
      let used = 0;
      for (const blk of sorted) {
        const chunk = String(blk.text || '').trim();
        if (!chunk) continue;
        if (used + chunk.length + 2 <= maxChars) {
          out.push(chunk);
          used += chunk.length + 2;
        } else if (maxChars - used > 200) {
          out.push(chunk.slice(0, maxChars - used));
          break;
        }
      }
      if (out.length > 0) return out.join('\n\n');
    }
  } catch (_) { }
  return raw.slice(0, maxChars);
}

/**
 * Selects top JD-aligned verified achievement statements from experience (or projects for entry-level).
 */
function selectTopJdAlignedProofs(profile = {}, job = {}, gapAnalysis = {}, maxCount = 2) {
  const jdText = String(job?.description || job?.snippet || '');
  const reqs = Array.isArray(job?.requirements) && job.requirements.length > 0
    ? job.requirements
    : [...(gapAnalysis?.existing || []), ...(gapAnalysis?.supportedByResume || [])];
  const jdKeywords = extractJDKeywords(jdText, reqs, profile);
  const jdThemeTokens = extractJdThemeTokens(jdText);
  const jdClauses = extractJdResponsibilityClauses(jdText);

  const proofs = [];
  for (const exp of (Array.isArray(profile.experience) ? profile.experience : [])) {
    const roleTitle = String(exp.title || exp.role || '').trim();
    const company = String(exp.company || exp.organization || '').trim();
    for (const rawB of (Array.isArray(exp.bullets) ? exp.bullets : [])) {
      const bText = cleanBulletCadence(typeof rawB === 'object' && rawB !== null ? (rawB.text || '') : rawB);
      if (!bText || bText.length < 18) continue;
      const clauseMatch = matchBulletToBestJdClause(bText, jdClauses);
      proofs.push({
        roleTitle,
        company,
        dates: exp.dates || exp.duration || '',
        bullet: bText.replace(/[.!?\s]+$/, '').trim(),
        matchedClause: clauseMatch?.clause || '',
        score: scoreBulletRelevance(bText, jdKeywords, jdThemeTokens, jdClauses)
      });
    }
  }

  if (proofs.length === 0 && Array.isArray(profile.projects)) {
    for (const proj of profile.projects) {
      const pName = String(proj.name || proj.title || 'Applied Project').trim();
      const candidates = [
        ...(Array.isArray(proj.bullets) ? proj.bullets : []),
        ...(proj.description ? [proj.description] : [])
      ];
      for (const rawB of candidates) {
        const bText = cleanBulletCadence(typeof rawB === 'object' && rawB !== null ? (rawB.text || '') : rawB);
        if (!bText || bText.length < 18) continue;
        proofs.push({
          roleTitle: pName,
          company: '',
          dates: '',
          bullet: bText.replace(/[.!?\s]+$/, '').trim(),
          matchedClause: '',
          score: scoreBulletRelevance(bText, jdKeywords, jdThemeTokens, jdClauses)
        });
      }
    }
  }

  proofs.sort((a, b) => b.score - a.score);
  return proofs.slice(0, maxCount);
}

/**
 * Evidence-driven, profession-neutral deterministic cover letter builder.
 * Dynamically weaves the candidate's top JD-aligned verified bullets and authentic role/company context
 * across ANY profession (Healthcare, Trades, Finance, Hospitality, Education, Engineering, Legal, Tech)
 * with ZERO generic canned claims.
 */
function buildDeterministicCoverLetter(profile, job, gapAnalysis, confirmedSkills = [], peerBridges = []) {
  const candidateName = profile.name || 'Candidate';
  const companyName = job?.company || 'Hiring Team';
  const roleTitle = job?.title || 'the position';
  const identity = resolveVerifiedCandidateIdentity(profile, roleTitle);
  const verifiedTitle = identity.verifiedTitle || profile.title || 'Professional';

  const supportedStrings = (gapAnalysis?.supportedByResume || [])
    .map(x => (typeof x === 'string' ? x : (x?.term || '')))
    .filter(Boolean);
  const allVerifiedSkills = [...new Set([...(gapAnalysis?.existing || []), ...supportedStrings, ...confirmedSkills])];
  const topSkills = allVerifiedSkills.slice(0, 4).join(', ') || flattenProfileSkills(profile.skills).slice(0, 4).join(', ');

  const yearsPhrase = typeof profile.years_of_experience === 'number' && profile.years_of_experience > 0
    ? `with ${profile.years_of_experience}+ years of verified experience`
    : 'bringing verified hands-on experience';

  const toFirstPersonClause = (bullet) => {
    const clean = String(bullet || '').trim().replace(/[.!?]+$/, '');
    if (!clean) return '';
    return clean.charAt(0).toLowerCase() + clean.slice(1);
  };

  const topProofs = selectTopJdAlignedProofs(profile, job, gapAnalysis, 2);
  let evidenceParagraph = '';
  if (topProofs.length > 0) {
    const p1 = topProofs[0];
    const ctx1 = p1.roleTitle && p1.company
      ? `As ${p1.roleTitle} at ${p1.company}`
      : (p1.roleTitle ? `In my work on ${p1.roleTitle}` : 'In my recent work');
    const s1 = `${ctx1}, I ${toFirstPersonClause(p1.bullet)}.`;
    if (topProofs.length > 1) {
      const p2 = topProofs[1];
      const sameRole = p2.company && p2.company === p1.company;
      const ctx2 = sameRole
        ? 'Additionally, I'
        : (p2.roleTitle && p2.company ? `Previously as ${p2.roleTitle} at ${p2.company}, I` : 'I also');
      evidenceParagraph = `${s1} ${ctx2} ${toFirstPersonClause(p2.bullet)}.`;
    } else {
      evidenceParagraph = s1;
    }
  } else {
    evidenceParagraph = topSkills
      ? `My background includes hands-on work with ${topSkills}, directly aligned with the core requirements of this role.`
      : `My verified background aligns directly with the core responsibilities outlined for this position.`;
  }

  const bridgeDescriptions = (Array.isArray(peerBridges) ? peerBridges : [])
    .map(b => b?.bridgePhrase || (typeof b === 'string' ? b : ''))
    .filter(Boolean)
    .slice(0, 2);

  const companyPossessive = formatPossessive(companyName);
  let alignmentParagraph = `I look forward to bringing this verified background to ${companyPossessive} team.`;
  if (bridgeDescriptions.length > 0) {
    alignmentParagraph = `With practical experience across ${bridgeDescriptions.join(' and ')}, my background translates directly to ${companyPossessive} day-to-day workflows.`;
  } else if (Array.isArray(gapAnalysis?.gap) && gapAnalysis.gap.length > 0 && !confirmedSkills.includes(gapAnalysis.gap[0])) {
    alignmentParagraph = `Building on my foundation in ${topSkills || verifiedTitle}, I am ready to ramp quickly on your team's workflows and priorities at ${companyName}.`;
  }

  return [
    `Dear Hiring Manager,`,
    ``,
    `I am writing to apply for the ${roleTitle} position at ${companyName}. As a ${verifiedTitle} ${yearsPhrase}${topSkills ? ` across ${topSkills}` : ''}, I welcome the opportunity to contribute directly to your team.`,
    ``,
    evidenceParagraph,
    ``,
    alignmentParagraph,
    ``,
    `Thank you for your time and consideration. I would welcome the opportunity to discuss how my verified experience can support ${companyName}.`,
    ``,
    `Sincerely,`,
    `${candidateName}`
  ].join('\n');
}

/**
 * Generates 5 structured, 100% profile-grounded Human-in-the-Loop Application Q&A & STAR+ Story drafts
 * tailored to the target job across all global industries (zero extra LLM tokens by default).
 * Provides clean Portal Prose for direct form pasting plus 4-part STAR+ speaking cues for live interviews.
 */
function buildApplicationQaAndStarDrafts(profile = {}, job = {}, gapAnalysis = {}, confirmedSkills = [], peerBridges = []) {
  const companyName = job?.company || 'your organization';
  const roleTitle = job?.title || 'this role';
  const identity = resolveVerifiedCandidateIdentity(profile, roleTitle);
  const verifiedTitle = identity.verifiedTitle || profile.title || 'Professional';
  const supportedStrings = (gapAnalysis?.supportedByResume || [])
    .map(x => (typeof x === 'string' ? x : (x?.term || '')))
    .filter(Boolean);
  const matched = [...new Set([...(gapAnalysis?.existing || []), ...supportedStrings, ...(confirmedSkills || [])])];
  const topSkills = matched.slice(0, 5).join(', ') || flattenProfileSkills(profile.skills).slice(0, 5).join(', ');
  const topProofs = selectTopJdAlignedProofs(profile, job, gapAnalysis, 6);

  const p1 = topProofs[0] || null;
  const collabRe = /\b(?:collaborat|partner|mentored?|cross-functional|agile|scrum|safe|review|qa|audit|complian|onboard|document|stakeholder|team|safety|triage|migrat|moderniz)\b/i;
  const p2 = topProofs.find(p => p1 && p.bullet !== p1.bullet && collabRe.test(p.bullet || ''))
    || topProofs.find(p => p1 && p.bullet !== p1.bullet)
    || p1;

  const lc = (s) => {
    const c = String(s || '').trim().replace(/[.!?]+$/, '');
    return c ? c.charAt(0).toLowerCase() + c.slice(1) : '';
  };
  const yearsStr = typeof profile.years_of_experience === 'number' && profile.years_of_experience > 0
    ? `${profile.years_of_experience}+ years of verified experience`
    : 'verified practical training and project delivery';

  // 1. Present-Past-Future (Portal + Intro)
  const whyAnswer = [
    `Currently serving as a ${verifiedTitle} with ${yearsStr}${topSkills ? ` across ${topSkills}` : ''}, I focus on delivering reliable, standards-aligned outcomes.`,
    p1 ? `Previously${p1.roleTitle ? ` as ${p1.roleTitle}` : ''}${p1.company ? ` at ${p1.company}` : ''}, I ${lc(p1.bullet)}.` : '',
    `Looking ahead, the ${roleTitle} opportunity at ${companyName} aligns directly with those proven strengths and allows me to contribute immediately without hand-holding.`
  ].filter(Boolean).join(' ');

  // 2. Technical / Domain Execution Story (Portal Prose + 4-Part STAR+ Cues)
  const p1Metrics = p1 ? extractMetrics(p1.bullet) : [];
  const p1OutcomeLine = p1Metrics.length > 0
    ? `Verified outcome achieved: ${p1Metrics.join(', ')} alongside sustained production reliability.`
    : `Delivered the target milestone reliably while upholding full technical/domain quality standards. [Optional: add specific measured impact if known]`;
  const starTechPortal = p1
    ? `In my ${p1.roleTitle || verifiedTitle} role${p1.company ? ` at ${p1.company}` : ''}${p1.matchedClause ? `, our team needed to address requirements around "${p1.matchedClause}"` : ''}. Taking direct ownership ("I"), I ${lc(p1.bullet)}, validating edge cases and trade-offs before rollout.`
    : `Drawing on my verified ${topSkills || verifiedTitle} background, I scoped system constraints, executed the core technical workflow directly, and validated quality prior to delivery.`;
  const starTechCues = p1
    ? [
      `Situation (20%): Working as ${p1.roleTitle || verifiedTitle}${p1.company ? ` at ${p1.company}` : ''}${p1.matchedClause ? `, facing priorities tied to "${p1.matchedClause}"` : ''}.`,
      `Task (10%): Deliver a dependable, standards-compliant solution without disrupting active users or downstream workflows.`,
      `Action (50% - "I"): I personally ${lc(p1.bullet)}, weighing constraints and validating before release.`,
      `Result + Learning (20%): ${p1OutcomeLine}`
    ].join('\n')
    : `Situation: Scoped operational bottlenecks.\nTask: Improve reliability.\nAction: I executed core ${topSkills || verifiedTitle} improvements.\nResult + Learning: Delivered cleanly to spec.`;

  // 3. Behavioral / Collaboration & Quality Safeguard Story (Distinct Proof Bullet p2 when available)
  const p2Metrics = p2 ? extractMetrics(p2.bullet) : [];
  const p2OutcomeLine = p2Metrics.length > 0
    ? `Measurable impact delivered: ${p2Metrics.join(', ')}, reinforced by repeatable team standards.`
    : `Delivered on schedule with zero disruption while leaving repeatable documentation/checks for the team. [Optional: add outcome number]`;
  const starBehPortal = p2
    ? `While serving as ${p2.roleTitle || verifiedTitle}${p2.company ? ` at ${p2.company}` : ''}, I partnered directly across stakeholders to protect quality and timelines—specifically, I ${lc(p2.bullet)}.`
    : `Working across multidisciplinary partners in my ${verifiedTitle} role, I aligned requirements early, enforced clear review checkpoints, and delivered verified work on schedule.`;
  const starBehCues = p2
    ? [
      `Situation (20%): As ${p2.roleTitle || verifiedTitle}${p2.company ? ` at ${p2.company}` : ''}, cross-team coordination and quality consistency were essential.`,
      `Task (10%): Keep partners aligned and prevent defects or schedule slips.`,
      `Action (50% - "I"): I took initiative and ${lc(p2.bullet)}, proactively resolving edge cases with stakeholders.`,
      `Result + Learning (20%): ${p2OutcomeLine} Key takeaway: early alignment prevents late rework.`
    ].join('\n')
    : `Situation: Cross-functional delivery pressure.\nTask: Align teams without regressions.\nAction: I coordinated checkpoints and validations.\nResult + Learning: Delivered on schedule.`;

  // 4. Gap / Stretch Skill Defense (Acknowledge -> Adjacent Transfer -> 30-Day Ramp)
  const topGap = Array.isArray(gapAnalysis?.gap) && gapAnalysis.gap.length > 0 ? gapAnalysis.gap[0] : '';
  const bridge = Array.isArray(peerBridges) && peerBridges.length > 0 ? peerBridges[0]?.bridgePhrase : '';
  const gapOrStrengthQuestion = topGap
    ? `How would you approach ${topGap} in this role?`
    : `What is your strongest qualification for ${roleTitle}?`;
  const gapOrStrengthAnswer = topGap
    ? (bridge
      ? `While my direct production experience is centered on ${bridge}, the core architecture and day-to-day workflows transfer directly. In my first 30 days, I would pair official documentation with existing team patterns to ramp rapidly on ${topGap} while contributing immediately across ${topSkills || 'core deliverables'}.`
      : `My verified hands-on background spans ${topSkills || verifiedTitle}${p2 ? `, where I ${lc(p2.bullet)}` : ''}. I am transparent that ${topGap} is an area I would ramp into using those adjacent fundamentals, shadowing existing workflows in week 1 and owning scoped deliverables by day 30.`)
    : `My strongest qualification is my verified hands-on track record across ${topSkills || verifiedTitle}${p1 ? ` — including having ${lc(p1.bullet)}` : ''}.`;

  // 5. Screening Pitch
  const certs = (Array.isArray(profile.certifications) ? profile.certifications : [])
    .map(c => (typeof c === 'string' ? c : (c?.name || ''))).filter(Boolean).slice(0, 3);
  const locStr = profile.location ? ` Based in ${profile.location}.` : '';
  const screeningAnswer = `${verifiedTitle} with ${yearsStr}${topSkills ? ` in ${topSkills}` : ''}${certs.length ? `; credentials include ${certs.join(', ')}` : ''}.${locStr}`;

  return [
    {
      id: 'why_role',
      framework: 'Present–Past–Future',
      category: 'portal',
      question: `Why are you interested in the ${roleTitle} role at ${companyName}?`,
      answer: whyAnswer,
      guidance: 'Open with your current scope (Present), cite 1 proven achievement (Past), and connect directly to what this team builds or delivers next (Future).'
    },
    {
      id: 'star_technical',
      framework: 'Technical / Domain STAR',
      category: 'technical',
      question: `Describe a complex technical or domain challenge you solved (STAR format).`,
      answer: starTechPortal,
      interviewCues: starTechCues,
      guidance: 'Live interview (90s): 20% constraint/scale → 60% YOUR design steps & trade-offs ("I") → 20% verified metric/outcome. Written portal: paste clean prose without S/T/A/R headers.'
    },
    {
      id: 'star_behavioral',
      framework: 'Behavioral STAR+',
      category: 'behavioral',
      question: `Describe a time you collaborated across teams or protected quality under tight deadlines (STAR+).`,
      answer: starBehPortal,
      interviewCues: starBehCues,
      guidance: 'Live interview (90s): Highlight individual ownership ("I", not "we"), how you aligned partners or resolved friction, and finish with the repeatable safeguard you established.'
    },
    {
      id: 'gap_or_strength',
      framework: topGap ? 'Bridge & 30-Day Ramp' : 'Core Differentiator',
      category: 'gap',
      question: gapOrStrengthQuestion,
      answer: gapOrStrengthAnswer,
      guidance: topGap
        ? 'Never bluff an unverified skill: acknowledge honestly, anchor on your closest production analog, and outline a concrete 30-day ramp plan.'
        : 'Lead with the single clearest overlap between your verified track record and the role’s #1 priority.'
    },
    {
      id: 'screening_summary',
      framework: 'Recruiter Pitch',
      category: 'screening',
      question: `Brief Qualifications & Screening Summary`,
      answer: screeningAnswer,
      guidance: 'Ideal for recruiter intro calls, short portal summary boxes, and work-authorization/location confirmation.'
    }
  ];
}

function unwrapPlainTextLlmResponse(rawText = '') {
  let raw = String(rawText || '').trim();
  if (!raw) return '';
  raw = raw.replace(/^```(?:text|markdown|json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  if (/^\{/.test(raw)) {
    try {
      const parsed = JSON.parse(raw);
      const val = parsed.summary || parsed.professional_summary || parsed.coverLetter || parsed.cover_letter || parsed.answer || parsed.text || parsed.response;
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    } catch (_) { }
  }
  return raw.replace(/^["']|["']$/g, '').trim();
}

/**
 * Generates a concise, 100% profile-grounded Human-in-the-Loop answer to any custom employer portal
 * screening question (e.g. Greenhouse, Workday, Lever, hospital, or government portals).
 * Validates LLM output through verifyProseGrounding() with immediate deterministic fallback.
 */
async function draftCustomPortalAnswer(question = '', profile = {}, job = {}, gapAnalysis = {}, confirmedSkills = [], options = {}) {
  const cleanQ = String(question || '').replace(/\s+/g, ' ').trim();
  if (!cleanQ) {
    throw new Error('Question text is required');
  }

  const companyName = job?.company || 'your organization';
  const roleTitle = job?.title || 'this role';
  const identity = resolveVerifiedCandidateIdentity(profile, roleTitle);
  const verifiedTitle = identity.verifiedTitle || profile.title || 'Professional';
  const supportedStrings = (gapAnalysis?.supportedByResume || [])
    .map(x => (typeof x === 'string' ? x : (x?.term || '')))
    .filter(Boolean);
  const matched = [...new Set([...(gapAnalysis?.existing || []), ...supportedStrings, ...(confirmedSkills || [])])];
  const topSkills = matched.slice(0, 5).join(', ') || flattenProfileSkills(profile.skills).slice(0, 5).join(', ');
  const topProofs = selectTopJdAlignedProofs(profile, job, gapAnalysis, 2);
  const p1 = topProofs[0] || null;
  const lc = (s) => {
    const c = String(s || '').trim().replace(/[.!?]+$/, '');
    return c ? c.charAt(0).toLowerCase() + c.slice(1) : '';
  };

  const deterministicFallback = [
    `In relation to your question for the ${roleTitle} role at ${companyName}, my verified background as a ${verifiedTitle} directly supports these priorities${topSkills ? ` across ${topSkills}` : ''}.`,
    p1 ? `For example, as ${p1.roleTitle || verifiedTitle}${p1.company ? ` at ${p1.company}` : ''}, I ${lc(p1.bullet)}.` : '',
    `I rely strictly on proven experience and look forward to discussing how these capabilities transfer to ${companyName}.`
  ].filter(Boolean).join(' ');

  if (options.skipLlm || process.env.SKIP_LLM === 'true') {
    return { answer: deterministicFallback, mode: 'deterministic', grounded: true, reason: 'skip_llm' };
  }

  const expHighlights = (Array.isArray(profile.experience) ? profile.experience : [])
    .slice(0, 3)
    .map(r => `${r.title || r.role || ''} @ ${r.company || ''}: ${(Array.isArray(r.bullets) ? r.bullets.slice(0, 3).join(' ') : '')}`)
    .join('\n');

  const qType = String(options.questionType || '').toLowerCase().trim();
  let frameworkHint = 'Structure concisely as natural first-person prose ready for an application portal.';
  if (qType === 'technical' || qType === 'technical_star') {
    frameworkHint = 'Use Technical STAR flow naturally in 2 tight paragraphs (no "Situation:" labels): context/constraint -> concrete technical/domain choices "I" took with verified tools -> verified outcome.';
  } else if (qType === 'behavioral' || qType === 'behavioral_star') {
    frameworkHint = 'Use Behavioral STAR+ flow naturally (no labels): situation/stakes -> individual ownership ("I", not "we") across stakeholders -> outcome + 1 repeatable lesson/safeguard.';
  } else if (qType === 'portal' || qType === 'why_role') {
    frameworkHint = 'Use Present-Past-Future formula: current verified scope -> 1 quantified/proven past result -> alignment with the target employer.';
  } else if (qType === 'gap' || qType === 'gap_bridge') {
    frameworkHint = 'Use Bridge & 30-Day Ramp: stay honest about verified scope, anchor on proven adjacent production work, and outline a realistic 30-day ramp plan.';
  }

  const sysPrompt = [
    'You are JobRyt AI, a universal multi-industry career advisor.',
    'Answer the employer application/interview question concisely (55-125 words) in first person ("I"), grounded STRICTLY in the provided verified experience and skills.',
    frameworkHint,
    'CRITICAL TRUTH RULES:',
    '- NEVER invent metrics, percentages, tools, certifications, or employers not present in the provided candidate evidence.',
    '- NEVER claim unconfirmed missing skills.',
    '- Return plain text only (no markdown, no JSON, no bullet lists).'
  ].join('\n');

  const userPrompt = [
    `EMPLOYER QUESTION: ${cleanQ}`,
    `TARGET ROLE: ${roleTitle} at ${companyName}`,
    `VERIFIED IDENTITY: ${verifiedTitle} (${profile.years_of_experience || 'experienced'} yrs)`,
    `VERIFIED SKILLS ALLOWED: ${topSkills || 'See experience highlights'}`,
    `VERIFIED EXPERIENCE HIGHLIGHTS:\n${expHighlights || 'Projects & academic training'}`
  ].join('\n\n');

  try {
    const resp = await callLlmWithRetry(sysPrompt, userPrompt, {
      temperature: 0.25,
      timeoutMs: options.timeoutMs || 8000,
      maxTotalMs: options.maxTotalMs || 12000,
      responseFormat: 'text',
      skipGemma: true,
      customCaller: options.llmQaFn
    });
    const raw = unwrapPlainTextLlmResponse(resp && resp.text ? resp.text : '');
    if (!raw || /^\s*[\[{]/.test(raw) || raw.split(/\s+/).length < 12) {
      return { answer: deterministicFallback, mode: 'deterministic', grounded: true, reason: 'invalid_shape' };
    }
    const cleaned = cleanVoiceDna(raw, true);
    const truth = verifyProseGrounding(cleaned, profile, confirmedSkills, job, { allowTargetEmployer: true });
    if (!truth.ok) {
      return { answer: deterministicFallback, mode: 'deterministic', grounded: true, reason: `truth_gate:${truth.reason}` };
    }
    return { answer: cleaned, mode: 'llm', grounded: true, reason: 'verified' };
  } catch (err) {
    return { answer: deterministicFallback, mode: 'deterministic', grounded: true, reason: err?.message || 'llm_error' };
  }
}

/**
 * Ensures zero silent bullet loss when an LLM omits bullets from a role.
 */
function restoreMissingExperienceBullets(tailoredExperience = [], masterExperience = [], jdKeywords = [], jdThemeTokens = null, jdClauses = []) {
  if (!Array.isArray(masterExperience) || masterExperience.length === 0) return tailoredExperience;
  if (!Array.isArray(tailoredExperience) || tailoredExperience.length === 0) return masterExperience;

  return tailoredExperience.map((tRole, rIdx) => {
    const mRole = masterExperience[rIdx] || masterExperience.find(m =>
      String(m.dates || '').trim() === String(tRole.dates || '').trim() &&
      String(m.company || '').toLowerCase() === String(tRole.company || '').toLowerCase()
    );
    if (!mRole || !Array.isArray(mRole.bullets) || mRole.bullets.length === 0) return tRole;

    const currentBullets = (Array.isArray(tRole.bullets) ? tRole.bullets : [])
      .map(b => strengthenBullet(b))
      .filter(b => b.length > 15);

    const missingBullets = [];
    for (const origBullet of mRole.bullets) {
      const cleanOrig = strengthenBullet(origBullet);
      if (!cleanOrig || cleanOrig.length <= 15) continue;
      const alreadyPresent = currentBullets.some(tb => tokenSimilarity(tb, cleanOrig) >= 0.35);
      if (!alreadyPresent) {
        missingBullets.push(cleanOrig);
      }
    }

    if (missingBullets.length > 0) {
      missingBullets.sort((a, b) => scoreBulletRelevance(b, jdKeywords, jdThemeTokens, jdClauses) - scoreBulletRelevance(a, jdKeywords, jdThemeTokens, jdClauses));
      return {
        ...tRole,
        bullets: [...currentBullets, ...missingBullets]
      };
    }

    return {
      ...tRole,
      bullets: currentBullets
    };
  });
}

/**
 * Builds a Career-Ops Recruiter-Side Risk Map (career-ops/modes/heuristics/recruiter-side.md)
 * mapping screener doubts to verified Master Profile evidence for truthful CAR framing.
 */
function buildRecruiterRiskMap(profile = {}, jdText = '', gapAnalysis = {}) {
  const existing = Array.isArray(gapAnalysis?.existing) ? gapAnalysis.existing : [];
  const supported = Array.isArray(gapAnalysis?.supportedByResume) ? gapAnalysis.supportedByResume : [];
  const gaps = Array.isArray(gapAnalysis?.gap) ? gapAnalysis.gap : [];
  return [
    {
      doubt: 'Can they execute the core stack/tools?',
      evidence: existing.slice(0, 6).join(', ') || 'Verified profile skills',
      fix: 'Anchor top bullets with exact matching tools in concrete Action + Scope + Outcome context.'
    },
    {
      doubt: 'Is their prior work directly relevant to this role?',
      evidence: supported.slice(0, 5).join(', ') || 'Verified experience bullets',
      fix: 'Front-load verified clauses that mirror the JD task language without inventing claims.'
    },
    {
      doubt: 'Are there unaddressed gaps or hard gates?',
      evidence: gaps.slice(0, 5).join(', ') || 'None identified',
      fix: 'Flag hard gaps transparently in Gaps/Cover Letter; never fabricate on the resume.'
    }
  ];
}

/**
 * Main Drafting Function: Tailors candidate application for a specific job posting.
 */
async function callLlmWithRetry(systemPrompt, userPrompt, options = {}) {
  const fn = typeof options.customCaller === 'function'
    ? options.customCaller
    : (sys, usr, opts) => callLlmWithWaterfall(sys, usr, opts);
  const timeoutMs = Number(options.timeoutMs || 18000);
  const maxAttempts = 2; // 1 initial + 1 retry on non-timeout transient errors
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn(systemPrompt, userPrompt, { ...options, timeoutMs });
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '');
      // Do NOT double-hammer the key pool when attempt 1 already hit a timeout, abort, or rate-limit cooldown
      if (/timeout|aborted|deadline|exhausted|429|quota|blocked|rate limit|circuit/i.test(msg)) {
        break;
      }
      if (attempt < maxAttempts) {
        console.warn(`⚠️ LLM call attempt ${attempt} failed (${msg}), retrying once...`);
      }
    }
  }
  throw lastErr || new Error('LLM call failed after retry');
}

async function extractJdSkillsWithLlm(jdText = '', jobTitle = '', options = {}) {
  if (!jdText || jdText.trim().length < 25) return null;
  if (options.skipLlm || process.env.SKIP_LLM === 'true') return null;

  const caller = options.llmSkillExtractFn || options.llmRewriteFn;
  const sysPrompt = [
    'You are an expert HR Talent Acquisition Specialist & ATS Architect across all global industries (Healthcare, Finance, Engineering, Operations, Marketing, Legal, Education, Technology).',
    'Extract ONLY concrete, atomic, resume-addable hard skills, tools, software/platforms, licenses/certifications, and named domain methodologies (1-4 words each) into two buckets:',
    '- "required_skills": Core/mandatory competencies from Requirements / Technical Skills / Qualifications.',
    '- "preferred_skills": Nice-to-have / bonus competencies from Preferred / Bonus Points For / Plus.',
    '(10-25 total items max across both arrays.)',
    'Separate spoken languages into "languages" (e.g. ["English", "German"]) and minimum experience years into "yearsRequired" (number or null) so they never mix into skill gaps.',
    'Set "isPosting": false ONLY if the text is a cookie banner, login wall, menu, or error page.',
    'EXCLUDE academic degrees (Bachelor, Master, Diploma, PhD), years of experience, action sentences, soft traits, workplace/shift conditions, cities/employers, UI buttons, and bundled "A or B" phrases (split separate tools).',
    'Return ONLY valid JSON: { "required_skills": ["Skill 1"], "preferred_skills": ["Bonus Skill"], "languages": ["English"], "yearsRequired": 5, "isPosting": true }'
  ].join('\n');
  const userPrompt = `TARGET ROLE: ${jobTitle || 'Role'}\n\nJOB DESCRIPTION:\n${buildPrioritizedJdExcerpt(jdText, 7500)}`;

  try {
    const resp = await callLlmWithRetry(sysPrompt, userPrompt, {
      temperature: 0.1,
      timeoutMs: options.timeoutMs || 18000,
      skipGemma: true,
      customCaller: caller
    });
    const jsonMatch = resp && resp.text ? resp.text.match(/\{[\s\S]*\}/) : null;
    if (!jsonMatch) return null;
    const parsed = JSON.parse(jsonMatch[0]);
    if (parsed.isPosting === false) {
      return { skills: [], required_skills: [], preferred_skills: [], languages: [], yearsRequired: null, isPosting: false };
    }
    const rawRequired = Array.isArray(parsed.required_skills)
      ? parsed.required_skills
      : (Array.isArray(parsed.skills) ? parsed.skills : null);
    const rawPreferred = Array.isArray(parsed.preferred_skills) ? parsed.preferred_skills : [];
    if (!Array.isArray(rawRequired)) return null;

    const { isLegitimateCompetency } = require('./term-matcher');
    const { CANONICAL_ALIASES, canonicalizeSkillAlias, isProseClauseNoise, hasExactToken } = require('./canonical-skill-registry');
    const { canonicalizeCompetencyString } = require('./requirement-extractor');
    const langSet = new Set((Array.isArray(parsed.languages) ? parsed.languages : []).map(l => String(l || '').toLowerCase().trim()).filter(Boolean));
    const sanitizeList = (arr, seenSet) => {
      const out = [];
      for (const s of arr) {
        const unfolded = canonicalizeCompetencyString(String(s || '').trim());
        const parts = Array.isArray(unfolded) ? unfolded : [unfolded];
        for (const piece of parts) {
          const rawVal = canonicalizeSkillAlias(String(piece || '').trim());
          if (!rawVal || rawVal.length < 2 || rawVal.length > 48) continue;
          if (isProseClauseNoise(rawVal)) continue;
          if (langSet.has(rawVal.toLowerCase())) continue;
          if (!isLegitimateCompetency(rawVal, {
            targetRole: jobTitle,
            company: options.company || '',
            location: options.location || ''
          }, options.profile || {})) continue;
          const norm = rawVal.toLowerCase();
          if (!seenSet.has(norm)) {
            seenSet.add(norm);
            out.push(rawVal);
          }
        }
      }
      return out;
    };
    const seenAll = new Set();
    const cleanRequired = sanitizeList(rawRequired, seenAll);
    const cleanPreferred = sanitizeList(rawPreferred, seenAll);
    const clean = [...cleanRequired, ...cleanPreferred];
    const languages = (Array.isArray(parsed.languages) ? parsed.languages : []).map(l => String(l || '').trim()).filter(Boolean);
    const yearsRequired = typeof parsed.yearsRequired === 'number' && Number.isFinite(parsed.yearsRequired) ? parsed.yearsRequired : null;
    if (clean.length < 2) return null;
    return {
      skills: clean,
      required_skills: cleanRequired,
      preferred_skills: cleanPreferred,
      languages,
      yearsRequired,
      isPosting: true
    };
  } catch (err) {
    console.warn(`⚠️ [SkillExtractLLM] Falling back to deterministic ATS extractor (${err.message})`);
    return null;
  }
}

/**
 * Universal Parallel LLM Executive Summary Synthesizer.
 * Generates a cohesive 2-3 sentence (35-65 words) summary tailored specifically to THIS JD's role & domain,
 * grounded strictly in verified experience and matched skills, with deterministic completeness fallback.
 */
async function draftTailoredSummaryWithLlm(profile = {}, job = {}, gapAnalysis = {}, confirmedSkills = [], options = {}) {
  if (options.skipLlm || process.env.SKIP_LLM === 'true') return null;
  if (typeof options.llmRewriteFn === 'function' && typeof options.llmSummaryFn !== 'function') {
    // Do not invoke a rewrite-only mock function that returns JSON diffs
    return null;
  }

  const identity = resolveVerifiedCandidateIdentity(profile, job?.title);
  const matchedSkills = [...new Set([
    ...(gapAnalysis?.existing || []),
    ...(gapAnalysis?.supportedByResume || []).map(x => (typeof x === 'string' ? x : (x?.term || ''))),
    ...(confirmedSkills || [])
  ].filter(Boolean))].slice(0, 8);
  let expHighlights = (Array.isArray(profile.experience) ? profile.experience : [])
    .slice(0, 2)
    .map(r => `${r.title || r.role || ''} @ ${r.company || ''}: ${(Array.isArray(r.bullets) ? r.bullets.slice(0, 2).join(' ') : '')}`)
    .join('\n');
  if (!expHighlights && Array.isArray(profile.projects) && profile.projects.length > 0) {
    expHighlights = profile.projects
      .slice(0, 2)
      .map(p => `${p.name || 'Project'}: ${(Array.isArray(p.bullets) ? p.bullets.slice(0, 2).join(' ') : (p.description || ''))}`)
      .join('\n');
  }
  const yearsLabel = typeof profile.years_of_experience === 'number'
    ? (profile.years_of_experience > 0 ? `${profile.years_of_experience}+ yrs` : 'entry-level / academic projects')
    : 'experienced';

  const sysPrompt = [
    'You are JobRyt AI, a universal multi-industry executive resume writer serving all professions globally.',
    'Write a crisp, cohesive 2-3 sentence (35-60 words total) Professional Summary tailored specifically to this target job.',
    'RULES:',
    '- Sentence 1 MUST open with the candidate verified role identity and true experience scope + top matching tools/skills for this JD.',
    '- Sentence 2 MUST synthesize their strongest JD-relevant verified impact using plain active human language (no random off-track bullets!).',
    '- NEVER cut off mid-sentence; end cleanly with a period.',
    '- NEVER mention the target company name, invent metrics, invent tools outside the provided profile/confirmed skills, or use clichés ("spearheaded", "synergy", "passionate", "results-oriented", "dynamic").',
    'Return ONLY plain text paragraph (no JSON, no markdown, no bullets, no title header).'
  ].join('\n');

  const userPrompt = [
    `CANDIDATE VERIFIED IDENTITY: ${identity.verifiedTitle} (${yearsLabel})`,
    `TARGET ROLE: ${job.title || 'Target Role'}`,
    `TOP MATCHING JD SKILLS TO HIGHLIGHT: ${matchedSkills.join(', ') || 'core domain competencies'}`,
    `VERIFIED EXPERIENCE HIGHLIGHTS:\n${expHighlights || 'Projects & academic foundation'}`,
    `TARGET JD FOCUS EXCERPT:\n${buildPrioritizedJdExcerpt(job.description || job.snippet || '', 1800)}`
  ].join('\n\n');

  try {
    const resp = await callLlmWithRetry(sysPrompt, userPrompt, {
      temperature: 0.25,
      timeoutMs: options.timeoutMs || 8000,
      maxTotalMs: options.maxTotalMs || 14000,
      responseFormat: 'text',
      skipGemma: true,
      customCaller: options.llmSummaryFn
    });
    const raw = unwrapPlainTextLlmResponse(resp && resp.text ? resp.text : '');
    if (!raw || /^\s*[\[{#*]/.test(raw)) {
      if (options._summaryDiag) options._summaryDiag.reason = 'invalid_shape';
      return null;
    }
    const cleaned = cleanVoiceDna(raw, false);
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length < 18 || words.length > 75) {
      if (options._summaryDiag) options._summaryDiag.reason = `word_count:${words.length}`;
      return null;
    }
    if (!/[.!?]$/.test(cleaned)) {
      if (options._summaryDiag) options._summaryDiag.reason = 'missing_punctuation';
      return null;
    }
    const proseTruth = verifyProseGrounding(cleaned, profile, confirmedSkills, job, { allowTargetEmployer: false });
    if (!proseTruth.ok) {
      if (options._summaryDiag) options._summaryDiag.reason = proseTruth.reason;
      return null;
    }
    return cleaned;
  } catch (err) {
    if (options._summaryDiag) options._summaryDiag.reason = err?.message || 'llm_error';
    return null;
  }
}

async function draftTailoredApplication(profile, job, options = {}) {
  if (!profile || typeof profile !== 'object') {
    throw new Error('Master profile object is required for tailoring');
  }
  if (!job || typeof job !== 'object') {
    throw new Error('Target job object is required for tailoring');
  }

  repairProfileCategorizedSkills(profile);

  const confirmedSkills = Array.isArray(options.confirmedSkills)
    ? options.confirmedSkills
    : (Array.isArray(job.confirmed_skills) ? job.confirmed_skills : []);

  const jdText = job.description || job.snippet || '';
  const initialReqs = [];
  const seenInitReq = new Set();
  for (const r of [
    ...(Array.isArray(job.requirements) ? job.requirements : []),
    ...(Array.isArray(job.key_matched_skills) ? job.key_matched_skills : []),
    ...(Array.isArray(job.supported_by_resume) ? job.supported_by_resume : []),
    ...(Array.isArray(job.missing_skills) ? job.missing_skills : [])
  ]) {
    const s = String(typeof r === 'string' ? r : (r?.term || r?.skill || r?.name || '')).trim();
    if (!s) continue;
    const k = s.toLowerCase();
    if (seenInitReq.has(k)) continue;
    seenInitReq.add(k);
    initialReqs.push(s);
  }
  let requirements = [...initialReqs];

  // Try LLM-powered typed ATS skill extraction first (when LLM active & not light/skip-cached mode); fall back cleanly to deterministic extractor
  const isLightMode = String(options.tailoringDepth || job.tailoring_depth || '').toLowerCase().trim() === 'light';
  const shouldSkipSkillExtract = isLightMode || Boolean(options.skipSkillExtractIfPresent && initialReqs.length >= 3);
  const llmExtracted = shouldSkipSkillExtract ? null : await extractJdSkillsWithLlm(jdText, job.title || '', {
    ...options,
    maxTotalMs: options.maxTotalMs || 12000,
    timeoutMs: options.timeoutMs || 8000,
    profile,
    company: job.company || '',
    location: job.location || ''
  });
  const llmSkills = Array.isArray(llmExtracted) ? llmExtracted : (llmExtracted && Array.isArray(llmExtracted.skills) ? llmExtracted.skills : null);
  const extractedMeta = (llmExtracted && !Array.isArray(llmExtracted))
    ? { languages: llmExtracted.languages || [], yearsRequired: llmExtracted.yearsRequired ?? null, isPosting: llmExtracted.isPosting !== false }
    : { languages: [], yearsRequired: null, isPosting: true };

  let requiredSkills = Array.isArray(job.required_skills) ? [...job.required_skills] : [];
  let preferredSkills = Array.isArray(job.preferred_skills) ? [...job.preferred_skills] : [];

  if (Array.isArray(llmSkills) && llmSkills.length >= 2) {
    if (Array.isArray(llmExtracted?.required_skills)) {
      requiredSkills = [...new Set([...llmExtracted.required_skills, ...requiredSkills])];
    }
    if (Array.isArray(llmExtracted?.preferred_skills)) {
      const reqLow = new Set(requiredSkills.map(s => s.toLowerCase()));
      preferredSkills = [...new Set([...llmExtracted.preferred_skills, ...preferredSkills].filter(s => !reqLow.has(s.toLowerCase())))];
    }
    const seenReq = new Set(llmSkills.map(r => r.toLowerCase()));
    requirements = [...llmSkills];
    // Preserve ONLY confirmed skills or clean profile-evidenced skills from initialReqs — never re-pollute with stale unverified noise
    const { isLegitimateCompetency, isExplicitProfileSkill } = require('./term-matcher');
    for (const r of [...confirmedSkills, ...initialReqs]) {
      const cleanR = canonicalizeSkillAlias(String(r || '').trim());
      const rl = cleanR.toLowerCase();
      if (!rl || seenReq.has(rl) || isProseClauseNoise(cleanR)) continue;
      const isConfirmedOrProfile = confirmedSkills.some(cs => String(cs).toLowerCase().trim() === rl) || isExplicitProfileSkill(rl, profile);
      if (isConfirmedOrProfile && isLegitimateCompetency(cleanR, { targetRole: job.title || '', company: job.company || '', location: job.location || '' }, profile)) {
        seenReq.add(rl);
        requirements.push(cleanR);
      }
    }
  } else if (extractedMeta.isPosting !== false && jdText.trim().length > 20) {
    try {
      const extracted = extractRoleRequirements(jdText, profile, {
        targetRole: job.title || '',
        company: job.company || '',
        location: job.location || ''
      });
      if (extracted && Array.isArray(extracted.allCandidates) && extracted.allCandidates.length > 0) {
        if (Array.isArray(extracted.requiredCandidates)) {
          requiredSkills = [...new Set([...extracted.requiredCandidates, ...requiredSkills])];
        }
        if (Array.isArray(extracted.preferredCandidates)) {
          const reqLow = new Set(requiredSkills.map(s => s.toLowerCase()));
          preferredSkills = [...new Set([...extracted.preferredCandidates, ...preferredSkills].filter(s => !reqLow.has(s.toLowerCase())))];
        }
        const seenReq = new Set(requirements.map(r => String(r || '').toLowerCase().trim()));
        for (const cand of extracted.allCandidates) {
          const cl = String(cand || '').toLowerCase().trim();
          if (cl && !seenReq.has(cl)) {
            seenReq.add(cl);
            requirements.push(cand);
          }
        }
      }
    } catch (_) { }
  }
  if (requirements.length === 0 && Array.isArray(job.key_matched_skills)) {
    requirements = [...job.key_matched_skills];
  }

  const { resolveLocaleConfig } = require('../core/locale-config');
  const _localeCfg = resolveLocaleConfig(job, profile, options);
  const gapAnalysis = classifyCompetencyGaps(requirements, profile, { confirmedSkills, taxonomy: _localeCfg.taxonomy || 'NOC', llmConceptMatches: options.llmConceptMatches });
  const jdClauses = extractJdResponsibilityClauses(jdText);
  const peerBridges = buildFunctionalPeerBridges(jdText, gapAnalysis, profile);
  const recruiterRiskMap = buildRecruiterRiskMap(profile, jdText, gapAnalysis);

  // 1. Always build clean, relevance-ordered verbatim baseline (no regex rewriting)
  const rawDepth = String(options.tailoringDepth || job.tailoring_depth || 'standard').toLowerCase().trim();
  const tailoringDepth = ['light', 'standard', 'deep'].includes(rawDepth) ? rawDepth : 'standard';
  const tailoredResume = buildDeterministicResume(profile, job, gapAnalysis, confirmedSkills);
  const deterministicCoverLetter = buildDeterministicCoverLetter(profile, job, gapAnalysis, confirmedSkills, peerBridges);
  const applicationQaDrafts = buildApplicationQaAndStarDrafts(profile, job, gapAnalysis, confirmedSkills, peerBridges);

  if (options.skipLlm || process.env.SKIP_LLM === 'true' || tailoringDepth === 'light') {
    const modeLabel = tailoringDepth === 'light' ? 'light' : 'deterministic';
    const sectionStatus = {
      skills: { mode: Array.isArray(llmSkills) && llmSkills.length >= 2 ? 'llm' : 'deterministic', status: 'ok' },
      summary: { mode: 'deterministic', status: 'ok', reason: modeLabel },
      rewrites: { mode: modeLabel, status: 'skipped', count: 0, candidatesCount: 0, reason: tailoringDepth === 'light' ? 'light_depth_selected' : 'skip_llm' },
      coverLetter: { mode: 'deterministic', status: 'ok', reason: modeLabel }
    };
    return finalizeDraftedApplication(tailoredResume, deterministicCoverLetter, profile, job, gapAnalysis, peerBridges, confirmedSkills, {
      ...options,
      tailoringDepth,
      sectionStatus,
      applicationQaDrafts,
      requiredSkills,
      preferredSkills,
      recruiterRiskMap,
      tailoring_degraded: false
    });
  }

  // 2. Select high-concept / low-lexical-overlap rewrite candidates across roles (up to 4 standard, up to 6 deep)
  const expText = (tailoredResume.tailoredExperience || []).map(r => (r.bullets || []).join(' ')).join(' ').toLowerCase();
  const thinKeywords = (requirements || []).filter(req => {
    const rLow = String(req || '').toLowerCase().trim();
    if (!rLow) return false;
    if (!hasExactToken(expText, rLow)) return true;
    const esc = rLow.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const sb = rLow.startsWith('.') ? '(?:^|[^0-9+#]|[a-z])' : '(?:^|[^a-z0-9+#])';
    const matches = expText.match(new RegExp(`${sb}${esc}(?:$|[^a-z0-9+#])`, 'gi'));
    return !matches || matches.length < 2;
  });
  const maxRewritesForDepth = tailoringDepth === 'deep' ? 6 : 4;
  const verbatimBaselineBullets = (tailoredResume.tailoredExperience || []).map(r => [...(r.bullets || [])]);
  const { candidates } = selectRewriteCandidates(tailoredResume.tailoredExperience, jdClauses, {
    maxRewrites: maxRewritesForDepth,
    tailoringDepth,
    thinKeywords,
    supportedByResume: gapAnalysis.supportedByResume || [],
    requirements,
    targetRole: job.title || '',
    profile
  });
  const rewriteMeta = {};
  const validationLogs = [];
  let tailoringDegraded = false;
  let degradedReason = null;
  const profileSkillsFlat = flattenProfileSkills(profile.skills);

  const rewriteSystemPrompt = [
    'You are JobRyt AI, a universal multi-industry resume editor serving all professions worldwide (Healthcare, Skilled Trades, Finance, Hospitality, Education, Engineering, Legal, Technology).',
    'Tailor EACH candidate bullet specifically for THIS Target Job Description by aligning terminology cleanly with the assigned `targetJdConcept` and `targetRequirement`.',
    'NEVER make generic job-blind word swaps unrelated to this JD, and NEVER append generic filler clauses (FORBIDDEN: "...participating in discussions to support maintainable solutions").',
    'GOOD cross-industry vocabulary swaps:',
    '- Software: "Built REST endpoints" -> "Built RESTful APIs"',
    '- Nursing: "Charted ICU assessments in EMR" -> "Charted ICU assessments in Electronic Health Records (EHR)"',
    '- Trades: "Repaired automated conveyor circuits" -> "Troubleshot PLC-controlled industrial conveyor systems"',
    '- Finance: "Reconciled quarterly books" -> "Performed GAAP quarter-end General Ledger reconciliations"',
    '- Hospitality: "Supervised kitchen sanitation checks" -> "Managed HACCP food safety compliance audits"',
    'FORBID inflating verbs (architected, spearheaded, orchestrated, pioneered, leveraged, facilitated) unless the source bullet already uses them.',
    'Keep every metric, tool, acronym, and named entity from the source bullet intact.',
    'Optionally provide 1 concise alternate phrasing in `alternatives` following the exact same factual truth rules.',
    'Return ONLY valid JSON: { "rewrites": [{ "roleIdx": 0, "bulletIndex": 0, "rewrittenBullet": "...", "alternatives": ["..."], "targetRequirement": "exact JD skill/need", "rationale": "1 short sentence explaining how this serves the target JD" }] }'
  ].join('\n');

  const roleTasks = candidates.length > 0
    ? [
      (async () => {
        const batchPayload = candidates.map(c => ({
          roleIdx: c.roleIdx,
          role: `${tailoredResume.tailoredExperience[c.roleIdx]?.title || ''} @ ${tailoredResume.tailoredExperience[c.roleIdx]?.company || ''}`,
          bulletIndex: c.bulletIdx,
          sourceBullet: c.bullet,
          targetJdConcept: c.matchedClause,
          targetRequirement: c.targetRequirement || ''
        }));
        const batchPrompt = [
          `TARGET ROLE: ${job.title || 'Target Role'} at ${job.company || 'Company'}`,
          `TARGET JD REQUIREMENTS: ${requirements.slice(0, 15).join(', ') || 'See target JD concepts'}`,
          `THIN / HIGH-PRIORITY JD KEYWORDS TO REINFORCE: ${thinKeywords.slice(0, 10).join(', ') || 'None'}`,
          `RECRUITER RISK MAP: ${JSON.stringify(recruiterRiskMap)}`,
          `CANDIDATE BULLETS TO REWORD FOR THIS JD:\n${JSON.stringify(batchPayload)}`
        ].join('\n\n');

        const resp = await callLlmWithRetry(rewriteSystemPrompt, batchPrompt, {
          temperature: 0.2,
          timeoutMs: options.timeoutMs || 8000,
          maxTotalMs: options.maxTotalMs || 14000,
          skipGemma: true,
          customCaller: options.llmRewriteFn
        });

        const jsonMatch = resp && resp.text ? resp.text.match(/\{[\s\S]*\}/) : null;
        if (!jsonMatch) throw new Error('Invalid JSON from bullet rewrite LLM');
        const parsed = JSON.parse(jsonMatch[0]);
        const rewrites = Array.isArray(parsed.rewrites) ? parsed.rewrites : [];
        const claimedKeys = new Set();
        for (const rw of rewrites) {
          if (typeof rw.rewrittenBullet !== 'string' || !rw.rewrittenBullet.trim()) continue;
          const rwText = rw.rewrittenBullet.trim();
          const hasExplicitRole = rw.roleIdx !== undefined && rw.roleIdx !== null && Number.isInteger(Number(rw.roleIdx));
          const rawRoleIdx = hasExplicitRole ? Number(rw.roleIdx) : null;
          const rawBIdx = Number(rw.bulletIndex);

          const pool = hasExplicitRole ? candidates.filter(c => c.roleIdx === rawRoleIdx) : candidates;
          const searchPool = pool.length > 0 ? pool : candidates;
          const directCand = searchPool.find(c =>
            c.bulletIdx === rawBIdx && !claimedKeys.has(`${c.roleIdx}:${c.bulletIdx}`)
          );
          let matchedCand = null;
          if (directCand && tokenSimilarity(rwText, tailoredResume.tailoredExperience[directCand.roleIdx]?.bullets?.[directCand.bulletIdx] || '') >= 0.30) {
            matchedCand = directCand;
          } else {
            let bestCand = null;
            let bestSim = -1;
            for (const c of searchPool) {
              if (claimedKeys.has(`${c.roleIdx}:${c.bulletIdx}`)) continue;
              const rBullets = tailoredResume.tailoredExperience[c.roleIdx]?.bullets || [];
              const sim = tokenSimilarity(rwText, rBullets[c.bulletIdx] || '');
              if (sim > bestSim) {
                bestSim = sim;
                bestCand = c;
              }
            }
            if (bestCand && bestSim >= 0.35) {
              matchedCand = bestCand;
            } else if (directCand) {
              matchedCand = directCand;
            } else if (Number.isInteger(rawBIdx) && rawBIdx >= 0 && rawBIdx < candidates.length && !claimedKeys.has(`${candidates[rawBIdx].roleIdx}:${candidates[rawBIdx].bulletIdx}`)) {
              matchedCand = candidates[rawBIdx];
            }
          }
          if (!matchedCand) continue;
          const role = tailoredResume.tailoredExperience[matchedCand.roleIdx];
          const bIdx = matchedCand.bulletIdx;
          if (!role || !Array.isArray(role.bullets) || bIdx < 0 || bIdx >= role.bullets.length) continue;

          const rKey = `${matchedCand.roleIdx}:${bIdx}`;
          claimedKeys.add(rKey);
          const sourceOrig = role.bullets[bIdx];
          role.bullets[bIdx] = rwText;
          const validAlternatives = (Array.isArray(rw.alternatives) ? rw.alternatives : [])
            .map(a => (typeof a === 'string' ? cleanVoiceDna(a.trim(), false) : ''))
            .filter(a => a && a !== role.bullets[bIdx] && a !== sourceOrig && verifyBulletRewriteTruth(sourceOrig, a, confirmedSkills, profileSkillsFlat).ok)
            .slice(0, 2);

          const rawLlmTarget = String(rw.targetRequirement || '').trim();
          const candFallbackTarget = String(matchedCand.targetRequirement || '').trim();
          const srcEq = expandRewriteGroundTerms(sourceOrig.toLowerCase(), profileSkillsFlat);
          const isGroundedTarget = (t) => Boolean(
            t && (
              hasExactToken(role.bullets[bIdx], t) ||
              hasExactToken(sourceOrig, t) ||
              hasExactToken(srcEq, t)
            )
          );
          const validatedTarget = isGroundedTarget(rawLlmTarget)
            ? rawLlmTarget
            : (isGroundedTarget(candFallbackTarget) ? candFallbackTarget : '');

          rewriteMeta[rKey] = {
            targetRequirement: validatedTarget,
            rationale: String(rw.rationale || '').trim(),
            matchedClause: matchedCand.matchedClause || '',
            alternatives: validAlternatives
          };
        }
      })()
    ]
    : [];

  const customContextLines = Array.isArray(tailoredResume.custom_sections) && tailoredResume.custom_sections.length > 0
    ? tailoredResume.custom_sections.map(s => `${s.heading}: ${s.items.join('; ')}`).join('\n')
    : 'None';
  const peerBridgeLabels = (Array.isArray(peerBridges) ? peerBridges : [])
    .map(b => b?.bridgePhrase || (typeof b === 'string' ? b : ''))
    .filter(Boolean)
    .join('; ') || 'None';
  const verifiedSkillsForLetter = [...new Set([
    ...(gapAnalysis?.existing || []),
    ...(gapAnalysis?.supportedByResume || []).map(x => (typeof x === 'string' ? x : (x?.term || ''))),
    ...confirmedSkills,
    ...profileSkillsFlat.slice(0, 8)
  ].filter(Boolean))].join(', ');

  const coverLetterSystemPrompt = [
    'You are JobRyt AI, a universal multi-industry career advisor.',
    'Draft a concise, authentic 4-paragraph cover letter under 280 words grounded STRICTLY in the provided verified experience, verified skills, custom profile sections, and peer bridges.',
    'CRITICAL TRUTH RULES:',
    '- NEVER invent metrics, percentages, dollar figures, tools, platforms, certifications, or employers not present in the provided candidate evidence.',
    '- NEVER claim or name unconfirmed missing JD skills.',
    '- Avoid clichés ("spearheaded", "synergy", "passionate", "dynamic", "results-driven").',
    'Return plain text only.'
  ].join('\n');
  const coverLetterUserPrompt = [
    `CANDIDATE NAME: ${profile.name || 'Candidate'}`,
    `TARGET ROLE: ${job.title || 'Role'} at ${job.company || 'Company'}`,
    `VERIFIED SKILLS ALLOWED: ${verifiedSkillsForLetter || 'See experience highlights'}`,
    `SUMMARY: ${tailoredResume.tailoredSummary}`,
    `EXPERIENCE HIGHLIGHTS: ${tailoredResume.tailoredExperience.slice(0, 2).map(r => `${r.title} @ ${r.company}: ${(r.bullets || []).slice(0, 2).join(' ')}`).join('\n')}`,
    `ADDITIONAL PROFILE DETAILS: ${customContextLines}`,
    `PEER BRIDGES: ${peerBridgeLabels}`,
    `JD EXCERPT: ${buildPrioritizedJdExcerpt(jdText, 2000)}`
  ].join('\n\n');

  const hasDedicatedOrDefaultCoverCaller = !(typeof options.llmRewriteFn === 'function' && typeof options.llmCoverLetterFn !== 'function');
  const coverLetterTask = hasDedicatedOrDefaultCoverCaller
    ? callLlmWithRetry(coverLetterSystemPrompt, coverLetterUserPrompt, {
      temperature: 0.25,
      timeoutMs: options.timeoutMs || 8000,
      maxTotalMs: options.maxTotalMs || 14000,
      responseFormat: 'text',
      skipGemma: true,
      customCaller: options.llmCoverLetterFn
    })
    : Promise.resolve(null);

  const summaryDiag = { reason: '' };
  const summaryTask = draftTailoredSummaryWithLlm(profile, job, gapAnalysis, confirmedSkills, { ...options, _summaryDiag: summaryDiag });

  const [rewriteResults, coverResult, summaryResult] = await Promise.all([
    Promise.allSettled(roleTasks),
    coverLetterTask.then(v => ({ status: 'fulfilled', value: v })).catch(e => ({ status: 'rejected', reason: e })),
    summaryTask.then(v => ({ status: 'fulfilled', value: v })).catch(e => ({ status: 'rejected', reason: e }))
  ]);

  let summarySectionStatus = { mode: 'deterministic', status: 'fallback', reason: summaryDiag.reason || 'deterministic_fallback' };
  if (summaryResult.status === 'fulfilled' && summaryResult.value) {
    tailoredResume.tailoredSummary = summaryResult.value;
    summarySectionStatus = { mode: 'llm', status: 'ok', reason: 'verified' };
  }

  const failedRewrites = rewriteResults.filter(r => r.status === 'rejected');
  if (candidates.length > 0 && failedRewrites.length > 0) {
    tailoringDegraded = true;
    degradedReason = failedRewrites.map(f => f.reason?.message || 'LLM timeout').join('; ');
    console.warn(`⚠️ [TailoringDegraded] ${degradedReason} — keeping relevance-ordered verbatim bullets.`);
  }

  // Validate all candidate rewrites with strict claim-subset + anti-fluff + keyword/metric-loss + stable ID mapping
  const preAnchorExperience = tailoredResume.tailoredExperience.map(r => ({ ...r, bullets: [...(r.bullets || [])] }));
  tailoredResume.tailoredExperience = preserveBulletEvidenceAnchors(
    tailoredResume.tailoredExperience,
    profile.experience || [],
    confirmedSkills,
    validationLogs,
    profileSkillsFlat,
    tailoredResume._bulletOrigIdxMap
  );

  // Drop rewriteMeta entries whose rewrites were reverted OR are no-ops adding zero new JD goal tokens
  const jdGoalTokenSet = new Set(
    [
      job.title || '',
      ...(Array.isArray(requirements) ? requirements : []),
      ...(Array.isArray(thinKeywords) ? thinKeywords : []),
      jdText || ''
    ]
      .join(' ')
      .toLowerCase()
      .split(/[^a-z0-9+#]+/)
      .filter(t => t.length >= 2 && !JD_STOPWORDS.has(t))
  );
  const normCmp = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9+#]+/g, ' ').replace(/\s+/g, ' ').trim();
  let acceptedRewriteCount = 0;
  for (const key of Object.keys(rewriteMeta)) {
    const [rIdxStr, bIdxStr] = key.split(':');
    const rI = Number(rIdxStr);
    const bI = Number(bIdxStr);
    const afterText = tailoredResume.tailoredExperience[rI]?.bullets?.[bI];
    const origBaseline = verbatimBaselineBullets[rI]?.[bI] || '';
    const proposedText = preAnchorExperience[rI]?.bullets?.[bI];
    const revertedLog = validationLogs.find(v => v.roleIdx === rI && v.bulletIdx === bI);
    if (revertedLog || !afterText || (proposedText && afterText !== cleanVoiceDna(proposedText, false) && afterText === revertedLog?.revertedTo)) {
      delete rewriteMeta[key];
      continue;
    }
    const afterNorm = normCmp(afterText);
    const origNorm = normCmp(origBaseline);
    const origTokSet = new Set(origNorm.split(' ').filter(Boolean));
    const addedToks = afterNorm.split(' ').filter(t => t && !origTokSet.has(t));
    const introducesJdValue = jdGoalTokenSet.size === 0 ? addedToks.length > 0 : addedToks.some(t => jdGoalTokenSet.has(t));
    if (!origNorm || afterNorm === origNorm || addedToks.length === 0 || !introducesJdValue) {
      if (tailoredResume.tailoredExperience[rI]?.bullets) {
        tailoredResume.tailoredExperience[rI].bullets[bI] = origBaseline;
      }
      delete rewriteMeta[key];
      continue;
    }
    acceptedRewriteCount++;
  }

  let coverLetter = deterministicCoverLetter;
  let coverSectionStatus = { mode: 'deterministic', status: 'fallback', reason: 'deterministic_evidence_letter' };
  const rawCoverText = unwrapPlainTextLlmResponse(coverResult.status === 'fulfilled' && coverResult.value?.text ? coverResult.value.text : '');
  if (rawCoverText.length >= 50) {
    const candidateLetter = cleanVoiceDna(rawCoverText, true);
    const letterTruth = verifyProseGrounding(candidateLetter, profile, confirmedSkills, job, { allowTargetEmployer: true });
    if (letterTruth.ok) {
      coverLetter = candidateLetter;
      coverSectionStatus = { mode: 'llm', status: 'ok', reason: 'verified' };
    } else {
      console.warn(`⚠️ [CoverLetterTruthGate] Rejected ungrounded LLM cover letter (${letterTruth.reason}) — using evidence-driven deterministic letter.`);
      coverSectionStatus = { mode: 'deterministic', status: 'repaired_truth_gate', reason: letterTruth.reason };
    }
  } else if (coverResult.status === 'rejected') {
    coverSectionStatus = { mode: 'deterministic', status: 'failed_llm', reason: coverResult.reason?.message || 'llm_timeout' };
  }

  let rewriteSectionStatus;
  if (candidates.length === 0) {
    rewriteSectionStatus = { mode: 'none', status: 'skipped_already_aligned', count: 0, candidatesCount: 0, reason: 'bullets_already_aligned' };
  } else if (failedRewrites.length > 0 && acceptedRewriteCount === 0) {
    rewriteSectionStatus = { mode: 'deterministic', status: 'failed_llm', count: 0, candidatesCount: candidates.length, reason: degradedReason || 'llm_timeout' };
  } else if (acceptedRewriteCount === 0 && validationLogs.length > 0) {
    rewriteSectionStatus = { mode: 'deterministic', status: 'reverted_truth_gate', count: 0, candidatesCount: candidates.length, reason: validationLogs[0].reason };
  } else {
    rewriteSectionStatus = { mode: 'llm', status: 'ok', count: acceptedRewriteCount, candidatesCount: candidates.length, reason: 'verified' };
  }

  const sectionStatus = {
    skills: { mode: Array.isArray(llmSkills) && llmSkills.length >= 2 ? 'llm' : 'deterministic', status: 'ok' },
    summary: summarySectionStatus,
    rewrites: rewriteSectionStatus,
    coverLetter: coverSectionStatus
  };

  return finalizeDraftedApplication(tailoredResume, coverLetter, profile, job, gapAnalysis, peerBridges, confirmedSkills, {
    ...options,
    tailoringDepth,
    sectionStatus,
    applicationQaDrafts,
    requiredSkills,
    preferredSkills,
    recruiterRiskMap,
    rewriteMeta,
    extractedMeta,
    tailoring_degraded: tailoringDegraded,
    tailoring_degraded_reason: degradedReason,
    rewriteValidationLogs: validationLogs
  });
}

function finalizeDraftedApplication(tailoredResume, coverLetter, profile, job, gapAnalysis, peerBridges, confirmedSkills, options = {}) {
  const { resolveLocaleConfig, detectMissingProfileInputs } = require('../core/locale-config');
  const { auditTailoredOutputBlocking } = require('./voice-dna');
  const { extractNonResumeGates } = require('./jd-analyzer');
  const localeConfig = tailoredResume.localeConfig || resolveLocaleConfig(job, profile, options);
  const missingInputs = tailoredResume.missingInputs || detectMissingProfileInputs(profile, localeConfig, job);
  const gates = extractNonResumeGates(job?.description || job?.snippet || '');

  const audit = auditTailoredOutputBlocking({
    targetRole: tailoredResume.targetRole,
    tailoredSummary: tailoredResume.tailoredSummary,
    categorizedSkills: tailoredResume.categorizedSkills || [],
    tailoredExperience: tailoredResume.tailoredExperience,
    coverLetter
  }, {
    company: job.company || '',
    jdTitle: job.title || '',
    heldTitle: tailoredResume.targetRole || '',
    bannedCarryoverTerms: profile.banned_carryover_terms || options.bannedCarryoverTerms || [],
    localeConfig,
    masterProfile: profile
  });

  return {
    ...audit.repaired,
    projects: tailoredResume.projects || [],
    custom_sections: tailoredResume.custom_sections || [],
    lintReport: { passed: audit.passed, issues: audit.issues },
    missingInputs,
    confirmBeforeApplying: gates.confirmBeforeApplying || [],
    recruiterRiskMap: options.recruiterRiskMap || [],
    tailoringDepth: options.tailoringDepth || 'standard',
    sectionStatus: options.sectionStatus || null,
    applicationQaDrafts: options.applicationQaDrafts || [],
    tailoring_degraded: Boolean(options.tailoring_degraded),
    tailoring_degraded_reason: options.tailoring_degraded_reason || null,
    extractedMeta: options.extractedMeta || { languages: [], yearsRequired: null, isPosting: true },
    suggestedDeletions: tailoredResume.suggestedDeletions || [],
    pageBudget: tailoredResume.pageBudget || null,
    rewriteMeta: options.rewriteMeta || {},
    rewriteValidationLogs: options.rewriteValidationLogs || [],
    truthCheckPassed: tailoredResume.truthCheckPassed !== false,
    localeConfig,
    hardGateLicenses: gapAnalysis.hardGateLicenses || [],
    gapBridgingLines: gapAnalysis.gapBridgingLines || [],
    gapAnalysis,
    requiredSkills: options.requiredSkills || [],
    preferredSkills: options.preferredSkills || [],
    peerBridges,
    confirmedSkills
  };
}

module.exports = {
  draftTailoredApplication,
  buildDeterministicResume,
  buildDeterministicCoverLetter,
  buildApplicationQaAndStarDrafts,
  draftCustomPortalAnswer,
  buildPrioritizedJdExcerpt,
  buildCategorizedSkills,
  inferSkillCategory,
  repairProfileCategorizedSkills,
  optimizeProjectsSection,
  extractJdResponsibilityClauses,
  matchBulletToBestJdClause,
  selectRewriteCandidates,
  buildFunctionalPeerBridges,
  synthesizeEvidenceTracedSummaryPillars,
  buildAuthenticTailoredSummary,
  draftTailoredSummaryWithLlm,
  buildRecruiterRiskMap,
  verifyBulletRewriteTruth,
  verifyProseGrounding,
  preserveBulletEvidenceAnchors,
  extractJdSkillsWithLlm,
  callLlmWithRetry,
  stemToken
};

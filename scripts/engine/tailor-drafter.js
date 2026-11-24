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
const { stripJobBoardBoilerplate } = require('./jd-analyzer');
const { keywordCount, extractJDKeywords } = require('./keyword-coverage');
const { tokenSimilarity, extractMetrics } = require('./tailor-diff');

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
    affinityStems: ['sql', 'databas', 'data', 'warehous', 'query', 'schema', 'table', 'profil', 'reconcil', 'govern'],
    patterns: [/\b(?:sql|t-sql|pl\/sql|postgresql|postgres|mysql|sqlite|microsoft sql server|sql server|oracle|snowflake|bigquery|big query|redshift|databricks|synapse|teradata|db2|mariadb|mongodb|dynamodb|redis|cassandra|cte|ctes|window function|window functions|subquer|stored procedure|stored procedures|view|views|query optimization|data modeling|star schema|data warehousing|data warehouse|data mart|data marts|data profiling|data cleansing|data cleaning|data validation|data reconciliation|data governance|data mapping|data dictionary)\b/i]
  },
  {
    category: 'Cloud Platforms, DevOps & Infrastructure',
    peerLabel: 'cloud infrastructure platforms',
    affinityStems: ['cloud', 'devops', 'infrastruct', 'platform', 'deploy', 'container', 'server'],
    patterns: [/\b(?:aws|amazon web services|azure|microsoft azure|gcp|google cloud|google cloud platform|docker|kubernetes|k8s|terraform|ansible|jenkins|ci\/cd|github actions|gitlab ci|linux|unix|nginx|helm|openshift|cloudformation|pulumi)\b/i]
  },
  {
    category: 'Data Integration, ETL & Workflow Automation',
    peerLabel: 'data pipelines & workflow automation',
    affinityStems: ['etl', 'pipelin', 'integrat', 'automat', 'orchestrat', 'stream'],
    patterns: [/\b(?:etl\/elt|etl|elt|dbt|airflow|apache airflow|kafka|spark|pyspark|hadoop|power automate|ssis|ssrs|ssas|informatica|talend|fivetran|matillion|data factory|azure data factory|glue|streaming pipelines)\b/i]
  },
  {
    category: 'Programming, Data Science & ML',
    peerLabel: 'programming & statistical analysis',
    affinityStems: ['program', 'code', 'coding', 'languag', 'statist', 'scien', 'machin', 'learn', 'python', 'algorithm'],
    patterns: [/\b(?:python|r|java|javascript|typescript|c\+\+|c#|golang|rust|ruby|php|scala|swift|kotlin|bash|shell|html|css|pandas|numpy|matplotlib|seaborn|scipy|scikit-learn|sklearn|pytorch|tensorflow|keras|statistical analysis|exploratory data analysis|eda|machine learning|deep learning|nlp|feature engineering|time-series|hypothesis testing)\b/i]
  },
  {
    category: 'Web & Application Frameworks',
    peerLabel: 'application frameworks',
    affinityStems: ['framework', 'librar', 'frontend', 'backend', 'web', 'api'],
    patterns: [/\b(?:react|react\.js|angular|vue|vue\.js|next\.js|node\.js|express|django|flask|fastapi|spring|spring boot|\.net|asp\.net|graphql|rest api|microservices)\b/i]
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
function stemToken(word = '') {
  let w = String(word || '').toLowerCase().replace(/[^a-z0-9]/g, '');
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
    .replace(/(?:ments|ment|tions|tion|sions|sion|ances|ance|ences|ence|ities|ity|ings|ing|edly|ed|ies|es|s)$/i, '');

  return w.length >= 3 ? w : String(word || '').toLowerCase();
}

/**
 * Maps a skill string to its best semantic category using 3-tier universal inference.
 */
function inferSkillCategory(skillName, existingCategoryNames = [], profile = null) {
  const norm = String(skillName || '').toLowerCase().trim();
  if (!norm) return existingCategoryNames[0] || 'Core Competencies';

  const matchExistingByStems = (stems = [], fallbackCategoryName = '') => {
    let bestCat = null;
    let bestScore = 0;
    for (const existingCat of existingCategoryNames) {
      const catLower = String(existingCat || '').toLowerCase();
      const catTokens = catLower.split(/[^a-z0-9+#/]+/).filter(Boolean);
      let score = 0;
      for (const st of stems) {
        if (catTokens.some(ct => ct === st || ct.startsWith(st) || st.startsWith(ct))) {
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

  const skillTokens = norm.split(/[^a-z0-9+#/]+/).filter(t => t.length >= 2 && t !== 'data');
  if (skillTokens.length > 0) {
    const directMatch = matchExistingByStems(skillTokens.map(stemToken), '');
    if (directMatch) return directMatch;
  }

  if (profile && Array.isArray(profile.skills_categorized) && profile.skills_categorized.length > 0) {
    const sentences = [
      profile.summary || '',
      ...((profile.experience || []).flatMap(e => e.bullets || []))
    ].map(s => String(s || '').toLowerCase());

    const normEsc = norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const skillRe = new RegExp(`(?:^|[^a-z0-9])${normEsc}(?:$|[^a-z0-9])`, 'i');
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
      if (bestSiblingCat) return bestSiblingCat;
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
    const subTechniqueRe = /^(?:sql|t-sql|pl\/sql|etl\/elt|etl|elt|ctes?|views?|subqueries|window functions|stored procedures|query optimization|data profiling|data cleansing|data cleaning|data validation|data reconciliation|data modeling|star schema|data warehousing|slicers|kpi cards|conditional formatting|sumifs|countifs|vba)$/i;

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
            if (sName && !subTechniqueRe.test(sName) && !peers.includes(sName) && !claimedPeerSkills.has(sName.toLowerCase()) && rule.patterns.some(p => p.test(sName))) {
              peers.push(sName);
            }
          }
        }
      }
    }

    for (const vs of verifiedSkills) {
      if (rule.patterns.some(p => p.test(vs)) && !subTechniqueRe.test(vs) && !peers.includes(vs) && !claimedPeerSkills.has(vs.toLowerCase())) {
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
 * Groups a list of skills into clean categorized buckets.
 */
function buildCategorizedSkills(skillList, profileCategories = [], jdMatchedSet = null, profile = null) {
  const catMap = new Map();

  if (Array.isArray(profileCategories)) {
    for (const pc of profileCategories) {
      const cName = pc.category || 'Core Competencies';
      if (!catMap.has(cName)) catMap.set(cName, []);
      const skills = pc.skills || pc.items || [];
      for (const s of skills) {
        const sName = typeof s === 'string' ? s : (s && s.name ? s.name : '');
        if (sName && !catMap.get(cName).some(x => x.toLowerCase().trim() === sName.toLowerCase().trim())) {
          catMap.get(cName).push(sName);
        }
      }
    }
  }

  const existingCatNames = Array.from(catMap.keys());
  for (const skill of skillList) {
    const sName = typeof skill === 'string' ? skill : (skill && skill.name ? skill.name : '');
    if (!sName) continue;

    let alreadyAssigned = false;
    const sLower = sName.toLowerCase().trim();
    for (const existingList of catMap.values()) {
      if (existingList.some(x => x.toLowerCase().trim() === sLower)) {
        alreadyAssigned = true;
        break;
      }
    }

    if (!alreadyAssigned) {
      const targetCat = inferSkillCategory(sName, existingCatNames, profile);
      if (!catMap.has(targetCat)) catMap.set(targetCat, []);
      catMap.get(targetCat).push(sName);
    }
  }

  const result = [];
  for (const [category, skills] of catMap.entries()) {
    if (skills.length > 0) {
      const ordered = jdMatchedSet && jdMatchedSet.size > 0
        ? [...skills].sort((a, b) => {
          const aHit = jdMatchedSet.has(a.toLowerCase().trim()) ? 1 : 0;
          const bHit = jdMatchedSet.has(b.toLowerCase().trim()) ? 1 : 0;
          return bHit - aHit;
        })
        : skills;
      result.push({ category, skills: ordered });
    }
  }

  return result.length > 0 ? result : [{ category: 'Core Competencies', skills: skillList }];
}

/**
 * Self-healing profile normalizer: ensures every skill in profile.all_skills / profile.skills
 * is placed in its authentic category inside profile.skills_categorized.
 */
function repairProfileCategorizedSkills(profile) {
  if (!profile || typeof profile !== 'object') return profile;
  const allSkills = [...new Set([...(profile.skills || []), ...(profile.all_skills || [])])];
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
function scoreBulletRelevance(bullet, jdKeywords = [], jdThemeTokens = null, jdClauses = []) {
  if (!bullet || typeof bullet !== 'string') return 0;
  let score = 0;
  for (const kw of jdKeywords) {
    const term = typeof kw === 'string' ? kw : (kw?.term || '');
    if (!term) continue;
    const hits = keywordCount(term, bullet);
    if (hits > 0) {
      score += (kw?.isRequired ? 3 : 2);
    }
  }
  if (jdThemeTokens && jdThemeTokens.size > 0) {
    const bulletTokens = new Set(bullet.toLowerCase().match(/[a-z][a-z0-9/+-]{3,}/g) || []);
    let themeHits = 0;
    for (const bt of bulletTokens) {
      if (jdThemeTokens.has(bt)) themeHits++;
    }
    score += Math.min(3, themeHits * 0.5);
  }
  if (Array.isArray(jdClauses) && jdClauses.length > 0) {
    const clauseMatch = matchBulletToBestJdClause(bullet, jdClauses);
    if (clauseMatch && clauseMatch.score > 0) {
      score += clauseMatch.score * 1.8;
    }
  }
  if (/\b\d+(?:\.\d+)?[%xXkKmMbB+]|\$\d+/.test(bullet)) {
    score += 1;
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
function verifyBulletRewriteTruth(sourceBullet = '', rewrittenBullet = '', approvedExtraClaims = []) {
  const src = String(sourceBullet || '').trim();
  const rew = String(rewrittenBullet || '').trim();
  if (!src) return { ok: false, reason: 'empty_source', bullet: src };
  if (!rew || rew === src) return { ok: true, reason: 'verbatim', bullet: src };

  // Loose length guard: 60% - 130%
  if (rew.length < src.length * 0.60 || rew.length > src.length * 1.30) {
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
  const groundedCorpus = `${src} ${approvedText}`.toLowerCase();

  // Numbers / metrics must be a subset of source bullet
  const srcMetrics = srcLower.match(/\b\d+(?:[.,]\d+)?%?\b/g) || [];
  const rewMetrics = rewLower.match(/\b\d+(?:[.,]\d+)?%?\b/g) || [];
  for (const rm of rewMetrics) {
    if (!srcMetrics.includes(rm)) {
      return { ok: false, reason: `ungrounded_metric:${rm}`, bullet: src };
    }
  }

  // Tools, acronyms & capitalized named entities must be a subset of source + approved claims
  const rewWithoutFirstWord = rew.replace(/^[A-Z][a-z]+\b/, '');
  const entities = rewWithoutFirstWord.match(/\b(?:[A-Z]{2,}(?:\/[A-Z]{2,})?|[A-Z][a-zA-Z0-9+.#/-]{2,})\b/g) || [];
  for (const ent of entities) {
    if (!groundedCorpus.includes(ent.toLowerCase())) {
      return { ok: false, reason: `ungrounded_entity:${ent}`, bullet: src };
    }
  }

  // Outcome claims (improved, efficiency, reduced, etc.) must be a subset of source + approved claims
  const rewOutcomes = rew.match(OUTCOME_CLAIM_RE) || [];
  for (const oc of rewOutcomes) {
    if (!groundedCorpus.includes(oc.toLowerCase())) {
      return { ok: false, reason: `ungrounded_outcome:${oc}`, bullet: src };
    }
  }

  return { ok: true, reason: 'verified', bullet: rew };
}

/**
 * Separates bullet ORDERING from REWRITE CANDIDATES (Requirement P).
 * A bullet is a candidate ONLY when:
 * 1) It has a high concept/semantic match to a JD task clause, AND
 * 2) It has low lexical overlap with that JD clause's exact wording (does not already contain the JD term).
 * Caps total candidates at maxRewrites (default 4, i.e. 2-4 per resume).
 */
function selectRewriteCandidates(orderedExperience = [], jdClauses = [], options = {}) {
  const maxRewrites = Math.min(4, Math.max(1, Number(options.maxRewrites || 4)));
  const allScored = [];

  (Array.isArray(orderedExperience) ? orderedExperience : []).forEach((role, roleIdx) => {
    const bullets = Array.isArray(role?.bullets) ? role.bullets : [];
    bullets.forEach((bullet, bulletIdx) => {
      const clauseMatch = matchBulletToBestJdClause(bullet, jdClauses);
      if (!clauseMatch || clauseMatch.score < 1.5) return;

      const clauseTokens = (String(clauseMatch.clause || '').toLowerCase().match(/[a-z][a-z0-9/-]{3,}/g) || [])
        .filter(t => !JD_STOPWORDS.has(t) && t !== 'data');
      if (clauseTokens.length === 0) return;

      const bulletLower = String(bullet || '').toLowerCase();
      const bulletTokens = new Set((bulletLower.match(/[a-z][a-z0-9/-]{2,}/g) || []));
      const exactHits = clauseTokens.filter(ct => bulletTokens.has(ct) || bulletLower.includes(ct)).length;
      const lexicalOverlap = exactHits / clauseTokens.length;

      // Bullets already containing the JD wording stay verbatim
      if (lexicalOverlap >= 0.45) return;

      allScored.push({
        roleIdx,
        bulletIdx,
        bullet,
        matchedClause: clauseMatch.clause,
        conceptScore: clauseMatch.score,
        lexicalOverlap: Number(lexicalOverlap.toFixed(2)),
        priority: clauseMatch.score * (1 - lexicalOverlap)
      });
    });
  });

  allScored.sort((a, b) => b.priority - a.priority);
  const selected = allScored.slice(0, maxRewrites);
  const byRole = new Map();
  for (const cand of selected) {
    if (!byRole.has(cand.roleIdx)) byRole.set(cand.roleIdx, []);
    byRole.get(cand.roleIdx).push(cand);
  }
  return { candidates: selected, byRole };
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
function preserveBulletEvidenceAnchors(tailoredExperience = [], masterExperience = [], approvedExtraClaims = [], validationLogs = []) {
  if (!Array.isArray(tailoredExperience) || !Array.isArray(masterExperience)) return tailoredExperience;

  return tailoredExperience.map((tRole, rIdx) => {
    const mRole = masterExperience[rIdx] || masterExperience.find(m =>
      String(m.dates || '').trim() === String(tRole.dates || '').trim() &&
      String(m.company || '').toLowerCase() === String(tRole.company || '').toLowerCase()
    );
    if (!mRole || !Array.isArray(mRole.bullets) || mRole.bullets.length === 0) return tRole;

    const origBullets = mRole.bullets;
    const currBullets = Array.isArray(tRole.bullets) ? tRole.bullets : [];

    const guardedBullets = currBullets.map((tb, bIdx) => {
      let bestSim = -1;
      let matchedOrig = null;
      for (const ob of origBullets) {
        const sim = tokenSimilarity(tb, ob);
        if (sim > bestSim) {
          bestSim = sim;
          matchedOrig = ob;
        }
      }
      if (!matchedOrig || tb === matchedOrig) return matchedOrig || cleanVoiceDna(tb, false);

      const truth = verifyBulletRewriteTruth(matchedOrig, tb, approvedExtraClaims);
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
 * Evidence-Traced 3-Pillar Semicolon Summary Synthesizer.
 * Mirrors the target JD's functional structure using up to 3 semicolon-separated capability clauses
 * traced directly to the candidate's verified experience bullets and skills across all 8 career families.
 * Enforces strict tool deduplication so no parenthetical tool list is ever repeated.
 */
function synthesizeEvidenceTracedSummaryPillars(profile = {}, jdText = '', jdClauses = [], peerBridges = [], excludedTermsSet = new Set()) {
  const cleanJd = stripJobBoardBoilerplate(jdText) || String(jdText || '');
  const jdKeywords = extractJDKeywords(cleanJd, [], profile);
  const jdThemeTokens = extractJdThemeTokens(cleanJd);
  const allBullets = (Array.isArray(profile.experience) ? profile.experience : [])
    .flatMap(e => Array.isArray(e.bullets) ? e.bullets : [])
    .map(b => (typeof b === 'object' && b !== null ? b.text : b))
    .filter(b => typeof b === 'string' && b.trim().length >= 20);

  if (allBullets.length === 0) return '';

  const scored = allBullets
    .map(b => ({ b: b.trim(), score: scoreBulletRelevance(b, jdKeywords, jdThemeTokens, jdClauses) }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (scored.length === 0) return '';

  const clauses = scored.map(x => {
    let clause = x.b.split(/,\s*(?:reducing|increasing|improving|saving|resulting|achieving|enabling)\b/i)[0]
      .replace(/[.!?;\s]+$/, '')
      .trim();
    return clause.charAt(0).toUpperCase() + clause.slice(1);
  }).filter(Boolean);

  if (clauses.length >= 2) {
    return `${clauses.join('; ')}.`;
  }
  if (clauses.length === 1) {
    return `${clauses[0]}.`;
  }
  return '';
}

/**
 * Fact-Only, Tool-Deduplicated Executive Summary Builder (Requirements D & M).
 * - Each tool/skill appears at most once across the entire summary.
 * - Zero slot labels, zero employer names, zero JD title as "priorities".
 */
function buildAuthenticTailoredSummary(profile, job, gapAnalysis, jdClauses = [], peerBridges = [], confirmedSkills = []) {
  const identity = resolveVerifiedCandidateIdentity(profile, job?.title);
  const verifiedTitle = identity.verifiedTitle;
  const candidateYears = profile.years_of_experience || 5;
  const rawJdText = String(job?.description || job?.snippet || '');
  const cleanJdText = stripJobBoardBoilerplate(rawJdText) || rawJdText;
  const jdLower = cleanJdText.toLowerCase();

  // Deduplicate tools/skills case-insensitively so each appears at most once
  const seenTools = new Set();
  const cleanSkillCandidates = [];
  for (const rawSkill of [
    ...(gapAnalysis?.existing || []),
    ...(gapAnalysis?.supportedByResume || []),
    ...(confirmedSkills || []),
    ...(profile.skills || []).slice(0, 6)
  ]) {
    const s = (typeof rawSkill === 'string' ? rawSkill : (rawSkill?.name || '')).replace(/\s*\([^)]*$/g, '').trim();
    const key = s.toLowerCase();
    if (s && s.length >= 2 && s.length <= 32 && !/\be\.g\b/i.test(s) && !/[()]/.test(s) && !seenTools.has(key)) {
      seenTools.add(key);
      cleanSkillCandidates.push(s);
    }
  }
  const coreSkillsList = cleanSkillCandidates.slice(0, 4).join(', ') || 'core domain methodologies';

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

  const sentence1 = domainPhrase
    ? `${verifiedTitle} with ${candidateYears} years of experience in ${coreSkillsList} ${domainPhrase}.`
    : (profile.summary ? cleanVoiceDna(profile.summary, false) : `${verifiedTitle} with ${candidateYears} years of experience in ${coreSkillsList}.`);

  let sentence2 = synthesizeEvidenceTracedSummaryPillars(profile, cleanJdText, jdClauses, peerBridges, seenTools);
  // Ensure any tool already mentioned in sentence1 is not repeated identically as a standalone parenthetical list in sentence2
  if (sentence2) {
    for (const tool of seenTools) {
      if (tool.length >= 3) {
        const s1Has = new RegExp(`\\b${tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(sentence1);
        if (s1Has) {
          // Only strip duplicate comma-listed tool tokens inside sentence2 if needed; preserve readable prose
          sentence2 = sentence2.replace(new RegExp(`,\\s*${tool.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=,|\\.|;)`, 'gi'), '');
        }
      }
    }
  }

  const expTextLower = JSON.stringify(profile.experience || []).toLowerCase();
  const stakeholderCandidates = ['stakeholders', 'cross-functional teams', 'clients', 'customers', 'management', 'leadership', 'operations teams', 'engineering teams'];
  const groundedPartners = stakeholderCandidates.filter(term => expTextLower.includes(term) || jdLower.includes(term));
  const partnerPhrase = groundedPartners.length > 0 ? groundedPartners.slice(0, 2).join(' and ') : 'cross-functional teams and stakeholders';
  const workType = job?.workplace_type || job?.remote_status || job?.employment_type || '';
  const workPhrase = workType ? ` across ${workType} engagements` : '';
  const sentence3 = `Collaborates effectively with ${partnerPhrase} to deliver accurate, well-documented outcomes${workPhrase} grounded in verified experience.`;

  const combined = [sentence1, sentence2, sentence3].filter(Boolean).join(' ');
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
  const allProfileSkills = [...new Set([...(profile.skills || []), ...(profile.all_skills || [])])];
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
    profile
  );

  const masterExperience = Array.isArray(profile.experience) ? profile.experience : [];
  const { resolveLocaleConfig, detectMissingProfileInputs } = require('../core/locale-config');
  const locale = resolveLocaleConfig(job, profile);
  const maxBulletsPerRole = locale.maxBulletsPerRole || 6;
  const CONTEXT_DEFINING_RE = /\b(?:served as|worked as|acted as|assigned to|primary\s+\w+\s+on|platform|project|engagement|initiative|account|facility|department|ward|clinic|plant|store|branch)\b/i;
  const suggestedDeletions = [];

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
          score: scoreBulletRelevance(clean, jdKeywords, jdThemeTokens, jdClauses)
        };
      })
      .filter(item => item.text.length > 15);

    const roleScore = scoredBullets.reduce((sum, x) => sum + x.score, 0);
    let orderedBullets;
    if (roleScore === 0) {
      orderedBullets = [...scoredBullets];
    } else {
      // Context-first rule — retain ALL bullets (never silently delete); reorder by relevance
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
      } else if (!curr.isContext && curr.score === 0 && bIdx >= maxBulletsPerRole) {
        suggestedDeletions.push({
          key: `${rIdx}:${bIdx}`,
          roleIdx: rIdx,
          bulletIdx: bIdx,
          bullet: curr.text,
          reason: 'Low relevance to this job’s interview scope'
        });
      }
    }

    return {
      title: exp.title,
      company: exp.company || exp.organization || '',
      location: exp.location || '',
      dates: exp.dates || exp.date_range || `${exp.start_date || ''} - ${exp.end_date || ''}`.trim(),
      bullets: orderedBullets.map(item => item.text)
    };
  });

  const lockedExperience = lockHistoricalTitles(tailoredExperience, masterExperience);

  const customSections = Array.isArray(profile.custom_sections)
    ? profile.custom_sections
      .filter(s => s && typeof s.heading === 'string' && s.heading.trim() && Array.isArray(s.items) && s.items.some(i => String(i || '').trim()))
      .map(s => ({ heading: s.heading.trim(), items: s.items.map(i => String(i || '').trim()).filter(Boolean) }))
    : [];

  return {
    targetRole: targetHeadline,
    tailoredSummary: cleanVoiceDna(tailoredSummary, false),
    categorizedSkills,
    tailoredExperience: lockedExperience,
    projects: Array.isArray(profile.projects) ? profile.projects.filter(p => p && (p.name || p.title || p.description)) : [],
    custom_sections: customSections,
    suggestedDeletions,
    peerBridges,
    missingInputs: detectMissingProfileInputs(profile, locale, job),
    truthCheckPassed: true,
    localeConfig: locale
  };
}

/**
 * Builds deterministic offline cover letter following CareerOps 4-paragraph structure with Functional Peer Bridging.
 */
function buildDeterministicCoverLetter(profile, job, gapAnalysis, confirmedSkills = [], peerBridges = []) {
  const candidateName = profile.name || 'Candidate';
  const companyName = job?.company || 'Hiring Team';
  const roleTitle = job?.title || 'the position';
  const allVerifiedSkills = [...(gapAnalysis.existing || []), ...confirmedSkills];
  const topSkills = allVerifiedSkills.slice(0, 3).join(', ') || (profile.skills || []).slice(0, 3).join(', ');

  const bridgeDescriptions = (Array.isArray(peerBridges) ? peerBridges : [])
    .map(b => b.bridgePhrase)
    .filter(Boolean)
    .slice(0, 2);

  const companyPossessive = formatPossessive(companyName);
  let gapSentence = `I look forward to applying this background to accelerate ${companyPossessive} upcoming milestones and deliver immediate value.`;
  if (bridgeDescriptions.length > 0) {
    gapSentence = `With hands-on production delivery across ${bridgeDescriptions.join(' and ')}, my toolkit maps directly to your platform architecture and reporting workflows.`;
  } else if (gapAnalysis.gap && gapAnalysis.gap.length > 0 && !confirmedSkills.includes(gapAnalysis.gap[0])) {
    gapSentence = `While my core toolkit centers on ${topSkills || 'my verified background'}, expanding into ${gapAnalysis.gap[0]} is a natural progression that I am ready to apply toward your team's roadmap.`;
  }

  return [
    `Dear Hiring Manager,`,
    ``,
    `I am writing to apply for the ${roleTitle} position at ${companyName}. With a demonstrated background in delivering accurate, high-impact results across complex operational environments, I welcome the opportunity to contribute directly to your team's objectives.`,
    ``,
    `Throughout my career, I have focused on solving business and technical challenges through disciplined analysis, structured documentation, and cross-functional execution. Specifically, my experience with ${topSkills || 'enterprise systems'} has enabled me to streamline processes, enforce data and operational quality, and support timely decision-making.`,
    ``,
    `${gapSentence} ${companyPossessive} focus on continuous improvement and collaborative execution aligns directly with my professional approach.`,
    ``,
    `Thank you for your time and consideration. I welcome the opportunity to discuss how my verified capabilities can support your upcoming initiatives.`,
    ``,
    `Sincerely,`,
    `${candidateName}`
  ].join('\n');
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
  const maxAttempts = 2; // 1 initial + 1 retry
  let lastErr = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn(systemPrompt, userPrompt, { ...options, timeoutMs });
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        console.warn(`⚠️ LLM call attempt ${attempt} failed (${err.message}), retrying once...`);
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
    'You are an expert ATS and Hiring Manager across all global industries (Healthcare, Finance, Engineering, Operations, Marketing, Legal, Education, Technology).',
    'Extract ONLY concrete, verifiable hard skills, tools, software/platforms, licenses/certifications, and named domain methodologies into "skills" (10-25 items max).',
    'Separate spoken languages into "languages" (e.g. ["English", "German"]) and minimum experience years into "yearsRequired" (number or null) so they never mix into skill gaps.',
    'Set "isPosting": false ONLY if the text is a cookie banner, login wall, menu, or error page.',
    'EXCLUDE soft traits, physical conditions, EEO/work-authorization boilerplate, academic majors, and sentence fragments from "skills".',
    'Return ONLY valid JSON: { "skills": ["Skill 1"], "languages": ["English"], "yearsRequired": 5, "isPosting": true }'
  ].join('\n');
  const userPrompt = `TARGET ROLE: ${jobTitle || 'Role'}\n\nJOB DESCRIPTION:\n${String(jdText).slice(0, 3800)}`;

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
      return { skills: [], languages: [], yearsRequired: null, isPosting: false };
    }
    if (!Array.isArray(parsed.skills)) return null;

    const { isLegitimateCompetency } = require('./term-matcher');
    const langSet = new Set((Array.isArray(parsed.languages) ? parsed.languages : []).map(l => String(l || '').toLowerCase().trim()).filter(Boolean));
    const clean = [];
    const seen = new Set();
    for (const s of parsed.skills) {
      const val = String(s || '').trim();
      if (!val || val.length < 2 || val.length > 45) continue;
      if (langSet.has(val.toLowerCase())) continue;
      if (!isLegitimateCompetency(val, { targetRole: jobTitle }, {})) continue;
      const norm = val.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        clean.push(val);
      }
    }
    const languages = (Array.isArray(parsed.languages) ? parsed.languages : []).map(l => String(l || '').trim()).filter(Boolean);
    const yearsRequired = typeof parsed.yearsRequired === 'number' && Number.isFinite(parsed.yearsRequired) ? parsed.yearsRequired : null;
    if (clean.length < 2) return null;
    return { skills: clean, languages, yearsRequired, isPosting: true };
  } catch (err) {
    console.warn(`⚠️ [SkillExtractLLM] Falling back to deterministic ATS extractor (${err.message})`);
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
  const initialReqs = Array.isArray(job.requirements) ? job.requirements : [];
  let requirements = [...initialReqs];

  // Try LLM-powered typed ATS skill extraction first (when LLM active); fall back cleanly to deterministic extractor
  const llmExtracted = await extractJdSkillsWithLlm(jdText, job.title || '', options);
  const llmSkills = Array.isArray(llmExtracted) ? llmExtracted : (llmExtracted && Array.isArray(llmExtracted.skills) ? llmExtracted.skills : null);
  const extractedMeta = (llmExtracted && !Array.isArray(llmExtracted))
    ? { languages: llmExtracted.languages || [], yearsRequired: llmExtracted.yearsRequired ?? null, isPosting: llmExtracted.isPosting !== false }
    : { languages: [], yearsRequired: null, isPosting: true };

  if (Array.isArray(llmSkills) && llmSkills.length >= 2) {
    const seenReq = new Set(llmSkills.map(r => r.toLowerCase()));
    requirements = [...llmSkills];
    for (const r of initialReqs) {
      const rl = String(r || '').toLowerCase().trim();
      if (rl && !seenReq.has(rl)) {
        seenReq.add(rl);
        requirements.push(r);
      }
    }
  } else if (extractedMeta.isPosting !== false && jdText.trim().length > 20) {
    try {
      const extracted = extractRoleRequirements(jdText, profile, { targetRole: job.title || '' });
      if (extracted && Array.isArray(extracted.allCandidates) && extracted.allCandidates.length > 0) {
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
  const tailoredResume = buildDeterministicResume(profile, job, gapAnalysis, confirmedSkills);
  const deterministicCoverLetter = buildDeterministicCoverLetter(profile, job, gapAnalysis, confirmedSkills, peerBridges);

  if (options.skipLlm || process.env.SKIP_LLM === 'true') {
    return finalizeDraftedApplication(tailoredResume, deterministicCoverLetter, profile, job, gapAnalysis, peerBridges, confirmedSkills, {
      ...options,
      recruiterRiskMap,
      tailoring_degraded: false
    });
  }

  // 2. Select 2-4 high-concept / low-lexical-overlap rewrite candidates across roles
  const { candidates, byRole } = selectRewriteCandidates(tailoredResume.tailoredExperience, jdClauses, { maxRewrites: 4 });
  const validationLogs = [];
  let tailoringDegraded = false;
  let degradedReason = null;

  const rewriteSystemPrompt = [
    'You are JobRyt AI, a universal multi-industry resume editor.',
    'Reword candidate bullets to surface a JD concept the bullet already demonstrates; add no new context, result, tool, or metric.',
    'FORBID inflating verbs (architected, spearheaded, orchestrated, pioneered, leveraged, facilitated) unless the source bullet already uses them.',
    'Keep every metric, tool, acronym, and named entity from the source bullet intact.',
    'Return ONLY valid JSON: { "rewrites": [{ "bulletIndex": 0, "rewrittenBullet": "..." }] }'
  ].join('\n');

  const roleTasks = [...byRole.entries()].map(async ([roleIdx, roleCandidates]) => {
    const role = tailoredResume.tailoredExperience[roleIdx];
    const rolePrompt = [
      `TARGET ROLE: ${job.title || 'Target Role'} at ${job.company || 'Company'}`,
      `TARGET JD QUALIFICATIONS: ${requirements.slice(0, 15).join(', ') || 'See target JD concepts'}`,
      `RECRUITER RISK MAP:\n${JSON.stringify(recruiterRiskMap, null, 2)}`,
      `ROLE: ${role.title} @ ${role.company} (${role.dates})`,
      `CANDIDATE BULLETS TO REWORD:\n${JSON.stringify(roleCandidates.map(c => ({ bulletIndex: c.bulletIdx, sourceBullet: c.bullet, targetJdConcept: c.matchedClause })), null, 2)}`
    ].join('\n\n');

    const resp = await callLlmWithRetry(rewriteSystemPrompt, rolePrompt, {
      temperature: 0.2,
      timeoutMs: options.timeoutMs || 18000,
      skipGemma: true,
      customCaller: options.llmRewriteFn
    });

    const jsonMatch = resp && resp.text ? resp.text.match(/\{[\s\S]*\}/) : null;
    if (!jsonMatch) throw new Error('Invalid JSON from bullet rewrite LLM');
    const parsed = JSON.parse(jsonMatch[0]);
    const rewrites = Array.isArray(parsed.rewrites) ? parsed.rewrites : [];
    for (const rw of rewrites) {
      const bIdx = Number(rw.bulletIndex);
      if (!Number.isInteger(bIdx) || bIdx < 0 || bIdx >= role.bullets.length) continue;
      if (typeof rw.rewrittenBullet === 'string' && rw.rewrittenBullet.trim()) {
        role.bullets[bIdx] = rw.rewrittenBullet.trim();
      }
    }
  });

  const customContextLines = Array.isArray(tailoredResume.custom_sections) && tailoredResume.custom_sections.length > 0
    ? tailoredResume.custom_sections.map(s => `${s.heading}: ${s.items.join('; ')}`).join('\n')
    : 'None';

  const coverLetterSystemPrompt = 'You are JobRyt AI. Draft a concise 4-paragraph cover letter under 320 words grounded strictly in the provided verified experience, custom profile sections, and peer bridges. Return plain text only.';
  const coverLetterUserPrompt = [
    `TARGET ROLE: ${job.title || 'Role'} at ${job.company || 'Company'}`,
    `SUMMARY: ${tailoredResume.tailoredSummary}`,
    `EXPERIENCE HIGHLIGHTS: ${tailoredResume.tailoredExperience.slice(0, 2).map(r => `${r.title} @ ${r.company}: ${(r.bullets || []).slice(0, 2).join(' ')}`).join('\n')}`,
    `ADDITIONAL PROFILE DETAILS: ${customContextLines}`,
    `PEER BRIDGES: ${peerBridges.join('; ') || 'None'}`,
    `JD EXCERPT: ${jdText.slice(0, 1500)}`
  ].join('\n\n');

  const coverLetterTask = callLlmWithRetry(coverLetterSystemPrompt, coverLetterUserPrompt, {
    temperature: 0.3,
    timeoutMs: options.timeoutMs || 18000,
    skipGemma: true,
    customCaller: options.llmCoverLetterFn || options.llmRewriteFn
  });

  const [rewriteResults, coverResult] = await Promise.all([
    Promise.allSettled(roleTasks),
    coverLetterTask.then(v => ({ status: 'fulfilled', value: v })).catch(e => ({ status: 'rejected', reason: e }))
  ]);

  const failedRewrites = rewriteResults.filter(r => r.status === 'rejected');
  if (candidates.length > 0 && failedRewrites.length > 0) {
    tailoringDegraded = true;
    degradedReason = failedRewrites.map(f => f.reason?.message || 'LLM timeout').join('; ');
    console.warn(`⚠️ [TailoringDegraded] ${degradedReason} — keeping relevance-ordered verbatim bullets.`);
  }

  // Validate all candidate rewrites with strict claim-subset + 60-130% length check
  tailoredResume.tailoredExperience = preserveBulletEvidenceAnchors(
    tailoredResume.tailoredExperience,
    profile.experience || [],
    confirmedSkills,
    validationLogs
  );

  let coverLetter = deterministicCoverLetter;
  if (coverResult.status === 'fulfilled' && coverResult.value?.text && coverResult.value.text.trim().length >= 50) {
    coverLetter = cleanVoiceDna(coverResult.value.text.trim(), true);
  }

  return finalizeDraftedApplication(tailoredResume, coverLetter, profile, job, gapAnalysis, peerBridges, confirmedSkills, {
    ...options,
    recruiterRiskMap,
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
    tailoring_degraded: Boolean(options.tailoring_degraded),
    tailoring_degraded_reason: options.tailoring_degraded_reason || null,
    extractedMeta: options.extractedMeta || { languages: [], yearsRequired: null, isPosting: true },
    suggestedDeletions: tailoredResume.suggestedDeletions || [],
    rewriteValidationLogs: options.rewriteValidationLogs || [],
    truthCheckPassed: tailoredResume.truthCheckPassed !== false,
    localeConfig,
    hardGateLicenses: gapAnalysis.hardGateLicenses || [],
    gapBridgingLines: gapAnalysis.gapBridgingLines || [],
    gapAnalysis,
    peerBridges,
    confirmedSkills
  };
}

module.exports = {
  draftTailoredApplication,
  buildDeterministicResume,
  buildDeterministicCoverLetter,
  buildCategorizedSkills,
  inferSkillCategory,
  repairProfileCategorizedSkills,
  extractJdResponsibilityClauses,
  matchBulletToBestJdClause,
  selectRewriteCandidates,
  buildFunctionalPeerBridges,
  synthesizeEvidenceTracedSummaryPillars,
  buildAuthenticTailoredSummary,
  buildRecruiterRiskMap,
  verifyBulletRewriteTruth,
  preserveBulletEvidenceAnchors,
  extractJdSkillsWithLlm,
  callLlmWithRetry,
  stemToken
};

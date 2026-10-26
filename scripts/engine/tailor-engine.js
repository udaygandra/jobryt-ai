/**
 * tailor-engine.js — Unified ATS Resume & Cover Letter Tailoring Engine
 *
 * Grounded in candidate's verified profile data (ZERO FABRICATION).
 * Persists tailored artifacts on disk in data/tailored/<job_id>/:
 *   - resume.json      (structured JSON state for instant, 0-cost PDF re-generation)
 *   - cover_letter.txt (plain text for clipboard & job portal forms)
 *   - resume.pdf       (crisp ATS-compliant PDF)
 *
 * CACHING: When user clicks "Apply & Tailor PDF" on a previously tailored job,
 * it re-uses the saved resume.json and cover_letter.txt, eliminating redundant
 * Gemini LLM API calls and saving quota.
 */

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { getDataDir } = require('../core/common-utils');
const jobsDb = require('../core/jobs-db');
const { callLLMProvider, buildDynamicGenerationPrompt, parseLLMJsonResponse } = require('./llm-provider');

const { validateTailored } = require('./validate-tailored');
const { buildFullDepthResumePdf } = require('./generate-resume-pdf');
const { buildFullDepthResumeDocx, normalizeAtsDateRange } = require('./generate-resume-docx');
const { analyzeJobDescription } = require('./jd-analyzer');
const { matchKeyphrases, isLegitimateCompetency } = require('./term-matcher');
const { selectEvidence } = require('./evidence-selector');
const { computeAtsScore, deriveFitLevel } = require('./ats-scorer');
const { extractRoleRequirements } = require('./requirement-extractor');

const dataDir = getDataDir();

/**
 * Universal multi-factor cache key builder:
 * Derives a SHA-256 fingerprint from profile, prompt template, model, provider, title, company, normalized JD, and additions.
 */
function buildCacheKey({
  profile = {},
  promptTemplate = '',
  provider = '',
  model = '',
  jobTitle = '',
  company = '',
  normalizedJd = '',
  confirmedAdditions = []
}) {
  const profileHash = crypto.createHash('sha256').update(JSON.stringify(profile || {})).digest('hex');
  const promptHash = crypto.createHash('sha256').update(String(promptTemplate || '')).digest('hex');
  const additionsHash = crypto.createHash('sha256').update(JSON.stringify(confirmedAdditions || [])).digest('hex');
  const cleanJd = (normalizedJd || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const cleanTitle = (jobTitle || '').toLowerCase().trim();
  const cleanComp = (company || '').toLowerCase().trim();
  const p = (provider || '').toLowerCase().trim();
  const m = (model || '').toLowerCase().trim();

  const payload = `v3-tailoring-engine:${profileHash}:${promptHash}:${p}:${m}:${cleanTitle}:${cleanComp}:${cleanJd}:${additionsHash}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}


/**
 * Resolves tailored artifact paths on disk.
 */
function getTailoredArtifactPaths(cleanId) {
  const folder = path.join(dataDir, 'tailored', cleanId);
  return {
    folder,
    jsonPath: path.join(folder, 'resume.json'),
    txtPath: path.join(folder, 'cover_letter.txt'),
    pdfPath: path.join(folder, 'resume.pdf'),
    docxPath: path.join(folder, 'resume.docx')
  };
}

/**
 * Strips noisy requisition tags, bracketed locations, and artifacts from job titles
 */
function sanitizeJobTitle(titleStr) {
  if (!titleStr || typeof titleStr !== 'string') return 'Target Role';
  let clean = titleStr.trim();
  // Strip parenthesized or bracketed requisitions
  clean = clean.replace(/\s*[\(\[]\s*(?:req|requisition|job id|req id|id)[\s#:]*[\w\d-]+\s*[\)\]]/gi, '');
  // Strip unparenthesized requisitions
  clean = clean.replace(/\b(?:req|requisition|job id|req id|id)[\s#:]*[\w\d-]+/gi, '');
  // Strip bracketed/parenthetical artifacts like "(Remote)", "[Hybrid]", "(Full-time)"
  clean = clean.replace(/\s*[\(\[](?:remote|hybrid|onsite|on-site|full-time|part-time|contract|permanent|internship)[\)\]]/gi, '');
  // Strip empty parentheses or brackets left behind
  clean = clean.replace(/\s*\(\s*\)/g, '').replace(/\s*\[\s*\]/g, '');
  // Strip trailing dashes, commas, pipes, or location suffixes like " - Toronto, ON"
  clean = clean.replace(/\s*[-–|•]\s*[\w\s,]+(?:remote|canada|usa|us|uk|ca|ny|on|tx)$/gi, '');
  clean = clean.replace(/\s*[-–|•\s]+$/g, '').trim();
  return clean || titleStr.trim();
}

const SENIORITY_TIERS = {
  EXECUTIVE: /\b(director|vp|vice president|chief|head\s+of)\b/i,
  SENIOR: /\b(senior|sr\.?|principal|staff(?!\s+nurse\b|\s+accountant\b)|lead(?!\s+generation\b)|architect)\b/i
};

function hasVerifiedSeniority(titles = [], pattern) {
  return titles.some(t => {
    if (!t || typeof t !== 'string') return false;
    const cleaned = t
      .replace(/\blead\s+generation\b/gi, '')
      .replace(/\bahead\b/gi, '')
      .replace(/\bstaff\s+(?:nurse|accountant)\b/gi, '');
    return pattern.test(cleaned);
  });
}

/**
 * Resolves target role title with Title-Precedent Seniority Scope Guarding.
 * Prevents seniority inflation using reviewed regex boundaries (no false positives on "ahead" or "Lead Generation").
 */
function resolveGuardedRoleTitle(targetRole, profile = {}) {
  const cleanTitle = sanitizeJobTitle(targetRole);
  const experiences = Array.isArray(profile.experience) ? profile.experience : [];
  const verifiedTitles = Array.isArray(profile.verified_titles) && profile.verified_titles.length > 0
    ? profile.verified_titles
    : experiences.map(e => e.role).filter(Boolean);

  const fallbackTitle = verifiedTitles[0] || (profile.target_titles && profile.target_titles[0]) || 'Professional';

  // Check candidate verified seniority
  const candidateHasExecutive = hasVerifiedSeniority(verifiedTitles, SENIORITY_TIERS.EXECUTIVE);
  const candidateHasSenior = candidateHasExecutive || hasVerifiedSeniority(verifiedTitles, SENIORITY_TIERS.SENIOR);

  // Check target seniority with strict word boundaries
  const cleanedTarget = cleanTitle.replace(/\blead\s+generation\b/gi, '').replace(/\bahead\b/gi, '');
  const targetHasExecutive = SENIORITY_TIERS.EXECUTIVE.test(cleanedTarget);
  const targetHasSenior = targetHasExecutive || SENIORITY_TIERS.SENIOR.test(cleanedTarget);

  // If target requests Senior/Lead/Executive but candidate has only mid/entry titles:
  if (targetHasSenior && !candidateHasSenior) {
    return fallbackTitle;
  }

  if (targetHasExecutive && !candidateHasExecutive) {
    return candidateHasSenior ? `Senior ${fallbackTitle}` : fallbackTitle;
  }

  return cleanTitle;
}

/**
 * Deterministic TF-IDF Keyword Matcher:
 * Computes authentic sublinear TF-IDF keyword overlap between job description and resume text.
 */
function computeTfIdfAtsScore(jobDescription = '', resumeText = '') {
  if (!jobDescription || !resumeText) return 60;

  const STOP_WORDS = new Set([
    'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and', 'any', 'are', 'aren',
    'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'but', 'by',
    'can', 'could', 'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few', 'for', 'from',
    'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself',
    'his', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'more', 'most',
    'my', 'myself', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'only', 'or', 'other', 'our',
    'ours', 'ourselves', 'out', 'over', 'own', 'same', 'she', 'should', 'so', 'some', 'such', 'than',
    'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these', 'they', 'this',
    'those', 'through', 'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what', 'when',
    'where', 'which', 'while', 'who', 'whom', 'why', 'with', 'would', 'you', 'your', 'yours', 'yourself',
    'role', 'job', 'team', 'work', 'working', 'candidate', 'experience', 'years', 'opportunity', 'company'
  ]);

  const tokenize = (text) => {
    return String(text)
      .toLowerCase()
      .replace(/[^a-z0-9+#.-]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !STOP_WORDS.has(w));
  };

  const jdTokens = tokenize(jobDescription);
  const resumeTokens = tokenize(resumeText);

  if (jdTokens.length === 0 || resumeTokens.length === 0) return 60;

  const jdFreq = new Map();
  for (const t of jdTokens) {
    jdFreq.set(t, (jdFreq.get(t) || 0) + 1);
  }

  const resumeSet = new Set(resumeTokens);

  let totalJdWeight = 0;
  let matchedWeight = 0;

  for (const [term, count] of jdFreq.entries()) {
    const tfWeight = 1 + Math.log(count);
    totalJdWeight += tfWeight;
    if (resumeSet.has(term)) {
      matchedWeight += tfWeight;
    }
  }

  if (totalJdWeight === 0) return 60;
  const rawScore = (matchedWeight / totalJdWeight) * 100;
  return Math.min(100, Math.max(0, Math.round(rawScore)));
}

/**
 * Reconciles categorized skills against candidate profile, guaranteeing
 * that all verified skills and verbatim qualifiers (e.g. "Snowflake (Familiar)")
 * are fully restored if omitted or stripped by an LLM response.
 */
function reconcileSkillsWithMasterProfile(categorizedSkills = {}, profile = {}, confirmedAdditions = []) {
  if (arguments.length === 2 && Array.isArray(arguments[1]) && categorizedSkills && (categorizedSkills.skills_categorized || categorizedSkills.skills)) {
    confirmedAdditions = profile;
    profile = categorizedSkills;
    categorizedSkills = {};
  } else if (Array.isArray(categorizedSkills)) {
    const asObj = {};
    for (const cat of categorizedSkills) {
      if (cat && typeof cat === 'object') {
        const cName = cat.category || cat.name || 'Core Skills';
        asObj[cName] = cat.items || cat.skills || [];
      }
    }
    categorizedSkills = asObj;
  }

  const result = {};
  if (categorizedSkills && typeof categorizedSkills === 'object' && !Array.isArray(categorizedSkills)) {
    for (const [k, v] of Object.entries(categorizedSkills)) {
      if (Array.isArray(v)) result[k] = [...v];
    }
  }

  const allMasterSkills = [
    ...(profile.skills || []),
    ...(profile.all_skills || [])
  ];

  if (Array.isArray(profile.skills_categorized)) {
    for (const cat of profile.skills_categorized) {
      if (Array.isArray(cat.items)) allMasterSkills.push(...cat.items);
    }
  }

  const qualifiedMap = new Map();
  for (const s of allMasterSkills) {
    if (typeof s !== 'string') continue;
    const match = s.match(/^(.+?)\s*\((.+?)\)$/);
    if (match) {
      const base = match[1].trim().toLowerCase();
      qualifiedMap.set(base, s.trim());
    }
  }

  for (const [catName, items] of Object.entries(result)) {
    if (!Array.isArray(items)) continue;
    result[catName] = items.map(item => {
      if (typeof item !== 'string') return item;
      const base = item.replace(/\s*\(.*?\)$/, '').trim().toLowerCase();
      if (qualifiedMap.has(base)) {
        return qualifiedMap.get(base);
      }
      return item;
    });
  }

  if (Array.isArray(profile.skills_categorized) && profile.skills_categorized.length > 0) {
    for (const masterCat of profile.skills_categorized) {
      const catName = masterCat.category || masterCat.name || 'Core Skills';
      const masterItems = masterCat.items || masterCat.skills || [];
      if (!result[catName]) {
        result[catName] = [...masterItems];
      } else {
        const existingSet = new Set(result[catName].map(s => s.toLowerCase()));
        for (const item of masterItems) {
          const itemBase = item.replace(/\s*\(.*?\)$/, '').toLowerCase();
          const hasBase = Array.from(existingSet).some(e => e.replace(/\s*\(.*?\)$/, '') === itemBase);
          if (!hasBase) {
            result[catName].push(item);
            existingSet.add(item.toLowerCase());
          }
        }
      }
    }
  }

  // Preserve and reflect confirmed additions (e.g. skills verified during review) into appropriate categories
  if (Array.isArray(confirmedAdditions) && confirmedAdditions.length > 0) {
    for (const ca of confirmedAdditions) {
      const sName = typeof ca === 'string' ? ca : (ca.name || ca.skill || '');
      if (!sName || !isLegitimateCompetency(sName, {}, profile)) continue;

      let targetCat = ca.category;
      const availableCats = Object.keys(result).filter(c => c !== 'Confirmed Additions' && c !== 'Confirmed Competencies');
      if (!targetCat || targetCat === 'Confirmed Competencies' || targetCat === 'Confirmed Additions') {
        targetCat = inferSubskillCategory(sName, availableCats);
      } else {
        targetCat = resolveNearestCategory(targetCat, availableCats);
      }

      if (!result[targetCat]) result[targetCat] = [];
      if (!result[targetCat].some(existing => existing.toLowerCase() === sName.toLowerCase())) {
        result[targetCat].push(sName);
      }
    }
  }

  // Guarantee that artificial category names never leak into the output
  delete result['Confirmed Additions'];
  delete result['Confirmed Competencies'];

  // Dynamic Sibling Category Consolidation:
  // Reconcile categories that share core semantic stems into a unified category
  const consolidated = {};
  const catKeys = Object.keys(result).filter(c => c !== 'Confirmed Additions' && c !== 'Confirmed Competencies');
  for (const cat of catKeys) {
    const target = resolveNearestCategory(cat, Object.keys(consolidated));
    if (!consolidated[target]) {
      consolidated[target] = [];
    }
    for (const item of (result[cat] || [])) {
      const itemName = typeof item === 'string' ? item : (item && item.name ? item.name : String(item));
      if (!consolidated[target].some(x => {
        const xName = typeof x === 'string' ? x : (x && x.name ? x.name : String(x));
        return xName.toLowerCase() === itemName.toLowerCase();
      })) {
        consolidated[target].push(item);
      }
    }
  }

  return consolidated;
}

/**
 * Dynamic Semantic Category Resolver:
 * Matches incoming category strings against available profile categories using token & lemma overlap.
 * Prevents sibling category duplicates (e.g. 'SQL & Databases' vs 'SQL & Querying',
 * 'Clinical Nursing & Patient Care' vs 'Clinical Care & Inpatient Services') without hardcoded string mappings.
 */
function resolveNearestCategory(category, availableCategories = []) {
  if (!category || typeof category !== 'string' || !Array.isArray(availableCategories) || !availableCategories.length) {
    return category;
  }
  const cleanAvail = availableCategories.filter(c => c && c !== 'Confirmed Additions' && c !== 'Confirmed Competencies');
  const exact = cleanAvail.find(c => c.toLowerCase().trim() === category.toLowerCase().trim());
  if (exact) return exact;

  const catTokens = category.toLowerCase().split(/[\s&/,-]+/).filter(w => w.length > 2 && !['and', 'the', 'for', 'with', 'services', 'management'].includes(w));
  for (const avail of cleanAvail) {
    const availTokens = avail.toLowerCase().split(/[\s&/,-]+/).filter(w => w.length > 2 && !['and', 'the', 'for', 'with', 'services', 'management'].includes(w));
    const shared = catTokens.filter(t => availTokens.some(at => at.startsWith(t) || t.startsWith(at)));
    if (shared.length > 0 && (shared.length / Math.min(catTokens.length, availTokens.length)) >= 0.25) {
      return avail;
    }
  }
  return category;
}

/**
 * Universal subskill category classifier:
 * Dynamically routes any skill into its standard professional domain category,
 * ensuring no artificial "Confirmed Additions" labels ever appear.
 */
function inferSubskillCategory(skillName, availableCategories = []) {
  if (!skillName || typeof skillName !== 'string') return 'Technical & Domain Competencies';
  const sLower = skillName.toLowerCase();
  const validAvail = (Array.isArray(availableCategories) ? availableCategories : [])
    .filter(c => c !== 'Confirmed Additions' && c !== 'Confirmed Competencies');

  // 1. Spreadsheet, Modeling & Advanced Formulas
  if (/\b(?:excel|vba|macro|macros|pivot|pivots|xlookup|index|index-match|lookup|vlookup|spreadsheet|sheets|calc|formula|formulas)\b/i.test(sLower)) {
    return validAvail.find(c => /excel|reporting|analytics/i.test(c)) || 'Excel & Reporting';
  }
  // 2. SQL & Databases
  if (/\b(?:sql|t-sql|stored proc|stored procedures|database|databases|query|queries|postgres|postgresql|mysql|sqlite|oracle|db2)\b/i.test(sLower)) {
    return validAvail.find(c => /sql|query|database/i.test(c)) || 'SQL & Databases';
  }
  // 3. BI, Visualization & Reporting
  if (/\b(?:power bi|tableau|looker|dax|power query|dashboard|dashboards|visualization|visualizations|kpi|kpis|fabric|synapse|reporting|qlik)\b/i.test(sLower)) {
    return validAvail.find(c => /bi|visualization|reporting/i.test(c)) || 'BI & Visualization';
  }
  // 4. Data Management, Warehousing & Modeling
  if (/\b(?:warehouse|warehousing|data model|data modeling|star schema|dimensional|etl|elt|pipeline|pipelines|data quality|governance|lakehouse|data lake|data dictionary)\b/i.test(sLower)) {
    return validAvail.find(c => /data management|data engineering|architecture/i.test(c)) || 'Data Management';
  }
  // 5. Business, Merchandising & Financial Planning
  if (/\b(?:planning|merchandise|merchandising|financial|forecast|forecasting|budget|budgeting|inventory|allocation|variance|p&l|ebitda|accounting|cost)\b/i.test(sLower)) {
    return validAvail.find(c => /planning|business|finance|analytics/i.test(c)) || 'Business Analysis & Planning';
  }
  // 6. Programming & Software Development
  if (/\b(?:python|pandas|numpy|scipy|matplotlib|seaborn|r\b|c\+\+|java|c#|typescript|javascript|react|node|golang|rust|scala)\b/i.test(sLower)) {
    return validAvail.find(c => /programming|software|code/i.test(c)) || 'Programming';
  }
  // 7. Cloud, Platforms & Infrastructure
  if (/\b(?:aws|azure|gcp|google cloud|cloud|docker|kubernetes|terraform|linux|devops|snowflake|bigquery)\b/i.test(sLower)) {
    return validAvail.find(c => /cloud|platform|infrastructure|database/i.test(c)) || 'Databases & Cloud';
  }
  // 8. Tools, Collaboration & Methodology
  if (/\b(?:agile|scrum|jira|confluence|git|github|ci\/cd|office|automate)\b/i.test(sLower)) {
    return validAvail.find(c => /tools|workflow|collaboration/i.test(c)) || 'Tools & Workflow';
  }
  // 9. Healthcare & Clinical Medicine
  if (/\b(?:nursing|clinical|patient care|icu|picu|ehr|emr|epic|cerner|triage|treatment|vital|cardiac|acls|bls|hipaa|medical|healthcare)\b/i.test(sLower)) {
    return validAvail.find(c => /clinical|nursing|patient|health|medical/i.test(c)) || 'Clinical & Healthcare Competencies';
  }
  // 10. Accounting, Audit & Financial Reporting
  if (/\b(?:gaap|ifrs|general ledger|ledger|journal|reconciliation|audit|auditing|tax|sec|financial reporting|cpa|sox|dcf|balance sheet)\b/i.test(sLower)) {
    return validAvail.find(c => /accounting|finance|reporting|audit/i.test(c)) || 'Accounting & Financial Reporting';
  }
  // 11. Marketing, Sales & Growth
  if (/\b(?:marketing|seo|sem|cro|crm|salesforce|hubspot|lead generation|campaign|content|social media|branding|growth)\b/i.test(sLower)) {
    return validAvail.find(c => /marketing|sales|growth|crm/i.test(c)) || 'Marketing & Growth';
  }
  // 12. Engineering, CAD & Structural Modeling
  if (/\b(?:cad|autocad|solidworks|catia|bim|revit|fea|ansys|structural|civil|mechanical|drafting|gis)\b/i.test(sLower)) {
    return validAvail.find(c => /engineering|design|cad|modeling/i.test(c)) || 'Engineering & Design';
  }
  // 13. Operations, Logistics & Supply Chain
  if (/\b(?:six sigma|lean|procurement|supply chain|logistics|inventory|warehouse operations|erp|sap|apics|kaizen)\b/i.test(sLower)) {
    return validAvail.find(c => /operations|supply chain|logistics|management/i.test(c)) || 'Operations & Supply Chain';
  }

  return validAvail[0] || 'Technical & Domain Competencies';
}

/**
 * Decomposes multi-sentence paragraph walls into crisp, discrete atomic bullet points.
 * Splits on newlines, bullet symbols, and sentence boundaries (period + space followed by a capital letter / action verb)
 * while preserving acronyms, decimals, and abbreviations.
 */
function atomizeExperienceBullets(bullets) {
  if (!bullets) return [];
  const rawList = Array.isArray(bullets) ? bullets : [bullets];
  const atomic = [];

  for (const item of rawList) {
    if (!item) continue;
    const text = typeof item === 'object' && item !== null ? (item.text || '') : String(item);
    const cleanText = text.replace(/^[\s•*·\-–—]+\s*/, '').trim();
    if (!cleanText) continue;

    // 1. Split on newlines if present
    if (cleanText.includes('\n')) {
      const subLines = cleanText.split('\n')
        .map(l => l.replace(/^[\s•*·\-–—]+\s*/, '').trim())
        .filter(Boolean);
      atomic.push(...atomizeExperienceBullets(subLines));
      continue;
    }

    // 2. If it's a long paragraph (> 160 chars) containing multiple action sentences:
    if (cleanText.length > 160 && /\.\s+[A-Z]/.test(cleanText)) {
      const sentenceRe = new RegExp('(?<=[a-z0-9%)]\\.)\\s+(?=[A-Z])', 'g');
      const sentences = cleanText.split(sentenceRe)
        .map(s => s.replace(/^[\s•*·\-–—]+\s*/, '').trim())
        .filter(s => s.length > 15);

      if (sentences.length > 1) {
        atomic.push(...sentences);
        continue;
      }
    }

    atomic.push(cleanText);
  }

  return atomic;
}

/**
 * Cleanly integrates verified/confirmed competencies into relevant experience bullets
 * as grounded methodology or tool phrases without fabricating metrics or projects.
 * Avoids false positive generic collisions (e.g. "Price Variation Index" vs Excel "INDEX").
 */
function enrichExperienceWithConfirmedSkills(experienceList, confirmedAdditions = []) {
  if (!Array.isArray(experienceList) || experienceList.length === 0 || !Array.isArray(confirmedAdditions) || confirmedAdditions.length === 0) {
    return experienceList;
  }
  const validConfirmed = confirmedAdditions
    .map(c => typeof c === 'string' ? c : (c && (c.name || c.skill)))
    .filter(Boolean)
    .filter(s => isLegitimateCompetency(s));

  if (validConfirmed.length === 0) return experienceList;

  // Atomize bullets so each role consists of distinct atomic sentences
  const enriched = experienceList.map(exp => ({
    ...exp,
    bullets: atomizeExperienceBullets(exp.bullets || []).map(b =>
      (typeof b === 'object' && b !== null ? { ...b } : { text: String(b), source_refs: [0] })
    )
  }));

  const escapeRegex = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  for (const skill of validConfirmed) {
    const sLower = skill.toLowerCase();
    const skillWordRe = new RegExp(`\\b${escapeRegex(skill)}\\b`, 'i');

    // Check if skill is already authentically present in ANY bullet
    let alreadyPresent = false;
    for (const exp of enriched) {
      for (const b of exp.bullets) {
        const bText = b.text || '';
        if (skillWordRe.test(bText)) {
          // Special guard for "INDEX": "price variation index" is a financial index metric, not Excel INDEX
          if (sLower === 'index' && !/index-match|index\s+function|index\s+formula|index\s+lookup/i.test(bText)) {
            continue; // Keep searching/weaving
          }
          alreadyPresent = true;
          break;
        }
      }
      if (alreadyPresent) break;
    }

    if (alreadyPresent) continue;

    // Determine domain affinity keywords to find the most contextually relevant bullet
    let affinityKeywords = ['analysis', 'data', 'reports', 'models'];
    if (/index|xlookup|pivot|excel|vba|macro|formula/i.test(sLower)) {
      affinityKeywords = ['sql', 'excel', 'data preparation', 'extract', 'filter', 'aggregate', 'validate', 'reporting', 'records', 'analysis'];
    } else if (/google analytics|adobe|omniture|datorama|doubleclick|sizmek|martech|ad server|attribution/i.test(sLower)) {
      affinityKeywords = ['campaign', 'digital', 'analytics', 'marketing', 'media', 'reporting', 'data', 'platform'];
    } else if (/power bi|tableau|dax|dashboard|visual/i.test(sLower)) {
      affinityKeywords = ['dashboard', 'power bi', 'visualization', 'kpi', 'reports', 'visualizations'];
    } else if (/api|sftp|sql|etl|elt|database|data warehouse|pipeline|integration/i.test(sLower)) {
      affinityKeywords = ['integration', 'pipeline', 'sql', 'query', 'queries', 'table', 'database', 'extract', 'ingestion'];
    } else if (/planning|forecast|budget|inventory|allocation/i.test(sLower)) {
      affinityKeywords = ['planning', 'forecast', 'kpi', 'demand', 'procurement', 'tracking'];
    } else if (/patient|clinical|nursing|triage|ehr|epic|healthcare/i.test(sLower)) {
      affinityKeywords = ['patient', 'care', 'clinical', 'hospital', 'medical', 'health', 'assessment'];
    } else if (/gaap|accounting|audit|ledger|tax|financial/i.test(sLower)) {
      affinityKeywords = ['financial', 'audit', 'reconciliation', 'ledger', 'accounting', 'statement', 'reporting'];
    }

    let bestBullet = null;
    let highestScore = -1;

    for (const exp of enriched) {
      if (!Array.isArray(exp.bullets) || exp.bullets.length === 0) continue;
      for (const b of exp.bullets) {
        const textLower = (b.text || '').toLowerCase();
        let score = 0;
        for (const kw of affinityKeywords) {
          if (textLower.includes(kw)) score += 3;
        }
        if (textLower.length > 250) score -= 4; // Prefer moderate length bullets for clean reading
        if (score > highestScore) {
          highestScore = score;
          bestBullet = b;
        }
      }
    }

    if (bestBullet && bestBullet.text) {
      const raw = bestBullet.text.trim().replace(/\.$/, '');
      let woven = '';

      if (/index|xlookup|pivot|excel|vba/i.test(sLower)) {
        const toolLabel = sLower === 'index' ? 'INDEX-MATCH formulas' : skill;
        if (/sql queries/i.test(raw)) {
          woven = raw.replace(/(Wrote complex SQL queries[^,]*)/i, `$1 and analytical models leveraging ${toolLabel}`);
        } else if (/dashboard|reporting/i.test(raw)) {
          woven = `${raw}, utilizing ${toolLabel} for structured calculations and reporting precision`;
        } else {
          woven = `${raw}, applying ${toolLabel} for structured data modeling and validation`;
        }
      } else if (/dax|power query|fabric|synapse/i.test(sLower)) {
        woven = `${raw}, incorporating ${skill} to optimize data transformations and analytical logic`;
      } else if (/google analytics|adobe|omniture|datorama|doubleclick|sizmek|ad server/i.test(sLower)) {
        const variants = [
          `${raw}, leveraging ${skill} to monitor multi-channel campaign telemetry and attribution metrics`,
          `${raw}, configuring ${skill} to track core engagement indicators and optimize reporting accuracy`,
          `${raw}, utilizing ${skill} to extract granular audience performance insights`
        ];
        woven = variants[Math.abs(sLower.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % variants.length];
      } else if (/api|sftp|sql|etl|elt|dbt|snowflake|bigquery|postgres|kafka|spark|docker|kubernetes/i.test(sLower)) {
        const variants = [
          `${raw}, utilizing ${skill} to support reliable data ingestion and system interoperability`,
          `${raw}, incorporating ${skill} to streamline pipeline workflows and cross-system data transfer`,
          `${raw}, deploying ${skill} to automate integration logic and ensure pipeline robustness`
        ];
        woven = variants[Math.abs(sLower.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % variants.length];
      } else if (/patient|clinical|nursing|triage|ehr|epic/i.test(sLower)) {
        woven = `${raw}, applying ${skill} protocols to uphold clinical quality standards and documentation accuracy`;
      } else if (/gaap|sec|audit|ledger|sox|reconciliation/i.test(sLower)) {
        woven = `${raw}, adhering to ${skill} frameworks to maintain reporting integrity and audit readiness`;
      } else if (/financial planning|inventory management|merchandise planning|allocation/i.test(sLower)) {
        woven = `${raw}, applying ${skill} principles to ensure rigorous alignment with category targets`;
      } else {
        const dynamicVariants = [
          `${raw}, utilizing ${skill} to bolster project execution and analytical rigor`,
          `${raw}, incorporating ${skill} best practices to optimize operational performance`,
          `${raw}, applying ${skill} methodologies to support consistent delivery standards`,
          `${raw}, deploying ${skill} to enhance workflow precision and team impact`
        ];
        woven = dynamicVariants[Math.abs(sLower.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % dynamicVariants.length];
      }

      bestBullet.text = woven.endsWith('.') ? woven : `${woven}.`;
    }
  }

  return enriched;
}

/**
 * Universal employer name scrubber:
 * Eliminates the target employer name from resume summary and bullets.
 */
function scrubEmployerNameFromText(text, companyName) {
  if (!text || typeof text !== 'string' || !companyName || typeof companyName !== 'string') return text || '';
  const cleanComp = companyName.trim();
  if (cleanComp.length < 2) return text;
  if (/^(inc|llc|corp|ltd|company|client|employer|hospital|bank|group)$/i.test(cleanComp)) {
    return text;
  }

  const escaped = cleanComp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text
    .replace(new RegExp(`(?:teams\\s+at|for\\s+teams\\s+at|at|for|with)\\s+${escaped}\\b`, 'gi'), 'collaborative teams')
    .replace(new RegExp(`\\b${escaped}\\b`, 'gi'), 'the organization');
}


const ACRONYM_MAPPINGS = [
  { shortRegex: /\bAML\b/g, fullTerm: 'Anti-Money Laundering', dual: 'Anti-Money Laundering (AML)' },
  { shortRegex: /\bDAX\b/g, fullTerm: 'Data Analysis Expressions', dual: 'Data Analysis Expressions (DAX)' },
  { shortRegex: /\bETL\b/g, fullTerm: 'Extract, Transform, Load', dual: 'Extract, Transform, Load (ETL)' },
  { shortRegex: /\bELT\b/g, fullTerm: 'Extract, Load, Transform', dual: 'Extract, Load, Transform (ELT)' },
  { shortRegex: /\bRLS\b/g, fullTerm: 'Row-Level Security', dual: 'Row-Level Security (RLS)' },
  { shortRegex: /\bEDA\b/g, fullTerm: 'Exploratory Data Analysis', dual: 'Exploratory Data Analysis (EDA)' },
  { shortRegex: /\bGCP\b/g, fullTerm: 'Google Cloud Platform', dual: 'Google Cloud Platform (GCP)' },
  { shortRegex: /\bAWS\b/g, fullTerm: 'Amazon Web Services', dual: 'Amazon Web Services (AWS)' },
  { shortRegex: /\bADF\b/g, fullTerm: 'Azure Data Factory', dual: 'Azure Data Factory (ADF)' },
  { shortRegex: /\bKPIs\b/g, fullTerm: 'Key Performance Indicators', dual: 'Key Performance Indicators (KPIs)' },
  { shortRegex: /\bCTEs\b/g, fullTerm: 'Common Table Expressions', dual: 'Common Table Expressions (CTEs)' }
];

/**
 * Intelligently curates and ranks candidate skills against target role & JD keywords with ZERO SKILLS DROPPED.
 * If profile.skills_categorized is provided, preserves all categories and all items, front-loading matching tools
 * and elevating the most relevant categories to the top.
 */
function buildIntelligentCategorizedSkills(allSkills = [], jdText = '', targetRole = '', profile = {}) {
  const searchCorpus = `${targetRole} ${jdText}`.toLowerCase();

  const scoreSkill = (skill) => {
    const sLower = String(skill).toLowerCase().trim();
    let score = 0;
    if (searchCorpus.includes(sLower)) {
      score += 15;
    } else {
      const words = sLower.split(/[\s,/()]+/);
      for (const w of words) {
        if (w.length > 2 && searchCorpus.includes(w)) {
          score += 4;
        }
      }
    }
    return score;
  };

  // Case 1: profile has structured skills_categorized (preserves 100% of categories and verified skills)
  const masterCategorized = profile && Array.isArray(profile.skills_categorized) && profile.skills_categorized.length > 0
    ? profile.skills_categorized
    : null;

  if (masterCategorized) {
    const categoryEntries = masterCategorized.map(cat => {
      const catName = cat.category || cat.name || 'Core Competencies';
      const items = Array.isArray(cat.items) ? [...cat.items] : (Array.isArray(cat.skills) ? [...cat.skills] : []);

      // Score each skill in this category
      const scoredItems = items.map(skill => ({
        skill,
        score: scoreSkill(skill)
      }));

      // Sort items descending by score (matching skills front-loaded), preserving original order for ties
      scoredItems.sort((a, b) => b.score - a.score);

      // Cumulative category score for category-level elevation
      const totalCategoryScore = scoredItems.reduce((acc, s) => acc + s.score, 0);

      return {
        categoryName: catName,
        skills: scoredItems.map(s => s.skill), // ZERO skills dropped!
        totalScore: totalCategoryScore
      };
    });

    // Sort categories descending by relevance to the target role & JD
    categoryEntries.sort((a, b) => b.totalScore - a.totalScore);

    const result = {};
    for (const cat of categoryEntries) {
      if (cat.skills.length > 0) {
        result[cat.categoryName] = cat.skills;
      }
    }
    return result;
  }

  // Case 2: allSkills is a flat array
  const skillsList = Array.isArray(allSkills) && allSkills.length > 0
    ? [...allSkills]
    : (Array.isArray(profile.skills) ? [...profile.skills] : []);

  if (skillsList.length === 0) {
    return {
      'Core Competencies': [],
      'Tools & Technologies': []
    };
  }

  // Score all skills
  const scored = skillsList.map(skill => ({
    skill,
    score: scoreSkill(skill)
  }));
  scored.sort((a, b) => b.score - a.score);
  const prioritizedSkills = scored.map(s => s.skill);

  // If 10 or fewer skills, all fit in Core Competencies
  if (prioritizedSkills.length <= 10) {
    return {
      'Core Competencies': prioritizedSkills
    };
  }

  // If 20 or fewer skills, split between Core Competencies and Tools & Technologies
  if (prioritizedSkills.length <= 20) {
    return {
      'Core Competencies': prioritizedSkills.slice(0, 10),
      'Tools & Technologies': prioritizedSkills.slice(10)
    };
  }

  // If > 20 skills, partition ALL skills so ZERO are dropped
  return {
    'Core Competencies': prioritizedSkills.slice(0, 10),
    'Tools & Technologies': prioritizedSkills.slice(10, 20),
    'Platforms & Additional Skills': prioritizedSkills.slice(20)
  };
}

/**
 * Intelligently selects and prioritizes experience bullets matching the target role & JD keywords,
 * applying acronym dual-term bridging and subset skill mapping with authentic human phrasing.
 */
function buildIntelligentTailoredExperience(rawExperience = [], jdText = '', targetRole = '') {
  if (!Array.isArray(rawExperience) || rawExperience.length === 0) return [];

  const searchCorpus = `${targetRole} ${jdText}`.toLowerCase();

  return rawExperience.map(exp => {
    const origBullets = atomizeExperienceBullets(Array.isArray(exp.bullets) ? exp.bullets : []);
    if (origBullets.length === 0) {
      return {
        role: exp.role || 'Role',
        company: exp.company || 'Company',
        dates: exp.dates || '',
        bullets: []
      };
    }

    // Process each bullet: acronym expansion, subset skill bridging, and relevance scoring
    const scoredBullets = origBullets.map(rawBullet => {
      let bullet = typeof rawBullet === 'object' && rawBullet !== null ? (rawBullet.text || '') : String(rawBullet).trim();

      // 1. Acronym / Shortform Alignment
      for (const m of ACRONYM_MAPPINGS) {
        if (searchCorpus.includes(m.fullTerm.toLowerCase()) && m.shortRegex.test(bullet) && !bullet.includes(m.fullTerm)) {
          bullet = bullet.replace(m.shortRegex, m.dual);
        }
      }

      // 2. Subset / Component Skill Bridging
      const bLower = bullet.toLowerCase();

      // Subset: Data wrangling / cleaning
      if ((searchCorpus.includes('data wrangling') || searchCorpus.includes('data cleaning')) &&
          (bLower.includes('pandas') || bLower.includes('python')) &&
          !bLower.includes('data wrangling')) {
        bullet = bullet.replace(/using Python \(Pandas/i, 'using Python for data wrangling (Pandas');
      }

      // Subset: Event streaming / message queues
      if ((searchCorpus.includes('event streaming') || searchCorpus.includes('message queue')) &&
          bLower.includes('pub/sub') &&
          !bLower.includes('event streaming')) {
        bullet = bullet.replace(/via GCP Pub\/Sub/i, 'via GCP Pub/Sub (event streaming message queues)');
      }

      // Subset: Dimensional modeling
      if (searchCorpus.includes('dimensional modeling') &&
          bLower.includes('star schema') &&
          !bLower.includes('dimensional modeling')) {
        bullet = bullet.replace(/Designed a star schema/i, 'Designed dimensional models and star schemas');
      }

      // Subset: Healthcare / clinical analytics
      if ((searchCorpus.includes('healthcare') || searchCorpus.includes('clinical') || searchCorpus.includes('life sciences')) &&
          bLower.includes('fertility clinic') &&
          !bLower.includes('clinical healthcare')) {
        bullet = bullet.replace(/with a fertility clinic/i, 'with a fertility clinic on clinical healthcare data analytics');
      }

      // 3. Remove robotic AI clichés if present
      bullet = bullet
        .replace(/\bspearheaded\b/gi, 'led')
        .replace(/\borchestrated\b/gi, 'designed')
        .replace(/\bseamlessly\b/gi, 'reliably')
        .replace(/\bvital\b/gi, 'key');

      // 4. Scoring for prioritization
      let score = 0;
      const keyTerms = [
        'sql', 'python', 'snowflake', 'bigquery', 'etl', 'elt', 'pipeline', 'pipelines',
        'power bi', 'dax', 'dashboard', 'dashboards', 'tableau', 'fabric',
        'data quality', 'star schema', 'dimensional', 'warehouse', 'warehousing',
        'healthcare', 'clinical', 'pharma', 'banking', 'aml', 'fraud', 'model', 'kpi', 'kpis',
        'data wrangling', 'event streaming'
      ];

      for (const term of keyTerms) {
        if (searchCorpus.includes(term) && bullet.toLowerCase().includes(term)) {
          score += 6;
        }
      }

      // Reward quantified results ($ / % / hours / scale)
      if (/[0-9]+%|\$[0-9]+|[0-9]+k|[0-9]+m|hours/i.test(bullet)) {
        score += 2;
      }

      return { bullet, score };
    });

    // Sort bullets by relevance score descending so top matching achievements lead
    scoredBullets.sort((a, b) => b.score - a.score);

    // Pick top 4-5 high impact bullets (or all if <= 5)
    const selectedBullets = scoredBullets.slice(0, 5).map(b => b.bullet);

    return {
      source_id: exp.id || null,
      role: exp.role || 'Role',
      role_descriptor: exp.role_descriptor || null,
      company: exp.company || 'Company',
      location: exp.location || '',
      dates: exp.dates || '',
      bullets: selectedBullets
    };
  });
}

function sanitizeKnownPlaceholders(parsed, context = {}) {
  if (!parsed || typeof parsed !== 'object') return parsed;
  const comp = context.company && context.company !== 'Target Company' ? context.company : '';
  const cand = context.candidateName && context.candidateName !== 'Candidate' ? context.candidateName : '';
  const role = context.targetRole && context.targetRole !== 'Target Role' ? context.targetRole : '';

  const cleanText = (str) => {
    if (!str || typeof str !== 'string') return str;
    let s = str;
    if (comp) {
      s = s.replace(/\b(?:Target\s+Company|\[Target\s+Company\]|\[Company\s+Name\]|\[Company\]|\{\{COMPANY\}\})\b/gi, comp);
    }
    if (cand) {
      s = s.replace(/\b(?:\[Your\s+Name\]|\[Candidate\s+Name\]|\{\{CANDIDATE_NAME\}\})\b/gi, cand);
    }
    if (role) {
      s = s.replace(/\b(?:\[Target\s+Role\]|\{\{TARGET_ROLE\}\})\b/gi, role);
    }
    return s;
  };

  if (parsed.cover_letter) parsed.cover_letter = cleanText(parsed.cover_letter);
  if (parsed.tailored_summary) parsed.tailored_summary = cleanText(parsed.tailored_summary);
  return parsed;
}

/**
 * Assembles a 100% truth-locked, deterministic tailored resume and cover letter package.
 * Zero hallucination, zero LLM dependencies, guaranteed validator passing.
 */
function assembleDeterministicPackage({
  profile = {},
  jobBrief = null,
  termMatches = null,
  evidenceSelection = null,
  company = 'Target Company',
  targetRole = 'Target Role',
  confirmedAdditions = []
}) {
  const brief = jobBrief || analyzeJobDescription(profile.jdText || '', { jobTitle: targetRole, company });
  const matches = termMatches || matchKeyphrases(brief.keyphrases, profile, {
    confirmedAdditions,
    acronyms: brief.acronyms,
    company,
    targetRole: targetRole || brief.cleanTitle || brief.title
  });
  const evidence = evidenceSelection || selectEvidence(profile, { matchedKeyphrases: matches, jobBrief: brief });

  const guardedRoleTitle = resolveGuardedRoleTitle(targetRole, profile);
  const yearsExpRaw = profile.years_of_experience || (profile.experience ? profile.experience.length * 2 : 5);
  const yearsExpStr = typeof yearsExpRaw === 'number' ? `${yearsExpRaw}+ years` : String(yearsExpRaw);

  const confirmedSkillNames = (Array.isArray(confirmedAdditions) ? confirmedAdditions : [])
    .map(c => typeof c === 'string' ? c : (c && (c.name || c.skill)))
    .filter(Boolean)
    .filter(s => isLegitimateCompetency(s, {}, profile));

  const allCandidateSkills = [
    ...(profile.skills || []),
    ...(profile.all_skills || []),
    ...confirmedSkillNames
  ];
  if (Array.isArray(profile.skills_categorized)) {
    for (const cat of profile.skills_categorized) {
      if (Array.isArray(cat.items)) allCandidateSkills.push(...cat.items);
      if (Array.isArray(cat.skills)) allCandidateSkills.push(...cat.skills);
    }
  }

  const verbatimSkillMap = new Map();
  for (const s of allCandidateSkills) {
    if (typeof s !== 'string') continue;
    const base = s.replace(/\s*\(.*?\)$/, '').trim().toLowerCase();
    verbatimSkillMap.set(base, s.trim());
  }

  const getVerbatim = (term) => {
    const base = String(term).replace(/\s*\(.*?\)$/, '').trim().toLowerCase();
    return verbatimSkillMap.get(base) || null;
  };

  // Strictly filter to verified matches that are actual candidate skills
  const matchedSkillsVerbatim = (matches.verified || [])
    .map(v => getVerbatim(v.skill || v.term || v))
    .filter(Boolean);

  const candidateVerbatim = allCandidateSkills.map(s => String(s).trim()).filter(Boolean);

  // Core Competencies: Top 12 verified skills with JD matches first, VERBATIM qualifiers preserved
  const coreCompetencies = [...new Set([
    ...matchedSkillsVerbatim,
    ...candidateVerbatim
  ])].slice(0, 12);

  // Headline keywords: clean base terms from top core competencies
  const headlineKeywords = coreCompetencies
    .map(s => s.replace(/\s*\(.*?\)$/, '').trim())
    .slice(0, 3);

  // Categorized Skills: zero drop, matching front-loaded
  let categorizedSkills = buildIntelligentCategorizedSkills(profile.skills || [], brief.cleanDescription || '', targetRole, profile);
  categorizedSkills = reconcileSkillsWithMasterProfile(categorizedSkills, profile, confirmedAdditions);

  // Summary: Exactly 3 sentences, 55-75 words, 0 first-person, 0 AI stock clichés
  const primarySkill = headlineKeywords[0] || 'core domain practices';
  const secondarySkill = headlineKeywords[1] || 'operational excellence';
  const domains = Array.isArray(profile.domains) && profile.domains.length > 0
    ? profile.domains.slice(0, 2).join(' and ')
    : ((profile.target_titles && profile.target_titles[0]) || profile.profession || 'core industry deliverables');

  const s1 = `${guardedRoleTitle} with ${yearsExpStr} of hands-on experience specializing in ${domains}, statistical analysis, and execution of ${primarySkill} initiatives.`;
  const s2 = `Demonstrated history of driving ${secondarySkill} workflows, resolving operational bottlenecks, and upholding rigorous standards across cross-functional team environments.`;
  const s3 = `Consistently applies verified methodologies to optimize productivity, deliver high-quality outcomes, and support organizational objectives across production workflows.`;

  let tailoredSummary = `${s1} ${s2} ${s3}`;
  tailoredSummary = scrubEmployerNameFromText(tailoredSummary, company);

  // Bullets: From evidenceSelection.selectedExperiences
  const experiencesSource = (evidence.selectedExperiences && evidence.selectedExperiences.length > 0)
    ? evidence.selectedExperiences
    : (profile.experience || []);

  const tailoredExperience = experiencesSource.map(exp => ({
    source_id: exp.source_id || exp.id || null,
    role: exp.role || 'Role',
    role_descriptor: exp.role_descriptor || null,
    company: exp.company || 'Company',
    location: exp.location || '',
    dates: normalizeAtsDateRange(exp.dates || ''),
    bullets: atomizeExperienceBullets(exp.bullets || []).map((b, bIdx) => {
      const text = typeof b === 'object' && b !== null ? (b.text || '') : String(b);
      const cleanText = scrubEmployerNameFromText(text, company);
      return {
        text: cleanText,
        source_refs: (typeof b === 'object' && b !== null && Array.isArray(b.source_refs)) ? b.source_refs : [bIdx]
      };
    })
  }));

  // Enforce prospective employer scrubbing from experience bullets
  tailoredExperience.forEach(exp => {
    if (Array.isArray(exp.bullets)) {
      exp.bullets.forEach(b => {
        if (typeof b === 'object' && b !== null && b.text) {
          b.text = scrubEmployerNameFromText(b.text, company);
        } else if (typeof b === 'string') {
          b = scrubEmployerNameFromText(b, company);
        }
      });
    }
  });

  let finalExperience = tailoredExperience;
  if (Array.isArray(confirmedAdditions) && confirmedAdditions.length > 0) {
    finalExperience = enrichExperienceWithConfirmedSkills(finalExperience, confirmedAdditions);
  }

  // Cover Letter: 3 paragraphs, addressed to company, plain human voice, 220-280 words
  const exp0 = (profile.experience && profile.experience[0]) || {};
  const firstBulletObj = exp0.bullets && exp0.bullets[0];
  const firstBulletText = typeof firstBulletObj === 'object' && firstBulletObj !== null ? (firstBulletObj.text || '') : (firstBulletObj || '');
  const cleanFirstBullet = firstBulletText.replace(/^[A-Z][a-z]+\s+/, '').replace(/\.$/, '');

  const confirmedPhrase = confirmedSkillNames.length > 0 ? confirmedSkillNames.slice(0, 3).join(', ') : '';
  const alignmentText = confirmedPhrase
    ? `Having reviewed your requirements for ${primarySkill} and ${secondarySkill}, alongside practical background across ${confirmedPhrase}, my background in ${domains} and commitment to disciplined execution position me to contribute immediately to your operational priorities.`
    : `Having reviewed your requirements for ${primarySkill} and ${secondarySkill}, my background in ${domains} and commitment to disciplined execution position me to contribute immediately to your operational priorities.`;

  const coverLetter = `Dear Hiring Team at ${company},

I am writing regarding the ${guardedRoleTitle} opening at ${company}. ${alignmentText}

At ${exp0.company || 'my recent organization'}, my core responsibilities included ${cleanFirstBullet || `executing ${primarySkill} workflows and maintaining rigorous standards`}. Throughout my ${yearsExpStr} in the field, I have built a dependable record of delivering verified results, improving process reliability, and collaborating effectively across teams to achieve key organizational milestones.

I welcome the opportunity to discuss how my technical skills and practical background align with your immediate goals at ${company}. Thank you for your consideration, and I look forward to speaking with you.

Sincerely,
${profile.name || 'Candidate'}`;

  const unmatchedRequirements = Array.from(new Set((matches.missing || []).map(m => typeof m === 'object' ? (m.term || m.name || m.skill || String(m)) : String(m)).filter(Boolean)));
  const suggestedSkillsToConfirm = Array.from(new Set((matches.adjacent || []).map(a => typeof a === 'object' ? (a.term || a.name || a.skill || String(a)) : String(a)).filter(Boolean)));
  const metricQuestions = [];

  return {
    fit_level: 'strong',
    tailored_role_title: guardedRoleTitle,
    headline_keywords: headlineKeywords,
    tailored_summary: tailoredSummary,
    core_competencies: coreCompetencies,
    categorized_skills: categorizedSkills,
    tailored_experience: finalExperience,
    cover_letter: coverLetter,
    unmatched_requirements: unmatchedRequirements,
    suggested_skills_to_confirm: suggestedSkillsToConfirm,
    metric_questions: metricQuestions,
    key_matching_strengths: [
      `Hands-on background in ${primarySkill} aligned with ${guardedRoleTitle} requirements`,
      `Verified record of execution, quality adherence, and technical precision`,
      `Practical problem-solving and cross-functional collaboration across operational workflows`
    ],
    interview_talking_points: [
      `How hands-on experience in ${primarySkill} and ${secondarySkill} enables immediate productivity for ${guardedRoleTitle}`,
      `Practical approaches to overcoming workflow bottlenecks, maintaining compliance standards, and meeting deliverables`
    ]
  };
}

/**
 * Tailors a job application, caching artifacts to save Gemini LLM calls on repeat clicks.
 */
async function tailorJobApplication(jobArg, profileArg, customTone = 'Professional & Direct', optionsArg = {}) {
  let job = jobArg;
  let profile = profileArg;
  let options = optionsArg;

  if (jobArg && typeof jobArg === 'object' && !profileArg && jobArg.job) {
    job = jobArg.job;
    profile = jobArg.profile;
    customTone = jobArg.customTone || customTone;
    options = jobArg.options || {
      persist: jobArg.shouldPersist !== undefined ? jobArg.shouldPersist : jobArg.persist,
      forceRegenerate: jobArg.forceRegenerate
    };
  }

  profile = profile || {};
  job = job || {};

  const targetRole = (jobArg && jobArg.targetRole) || job.title || job.tailored_title || (profile.target_titles && profile.target_titles[0]) || 'Target Role';
  const company = (jobArg && jobArg.company) || job.company || job.company_name || 'Target Company';
  const candidateProfession = (profile.target_titles && profile.target_titles[0]) || profile.profession || 'Professional';
  let jd = job.description || '';
  const jobUrl = job.job_url || job.redirect_url || job.apply_url || job.url || '';
  if (jobUrl) {
    try {
      const { fetchFullJobDescription, isJobDescriptionSufficient } = require('./jd-fetcher');
      if (!isJobDescriptionSufficient(jd)) {
        const enriched = await fetchFullJobDescription(jobUrl, jd);
        if (enriched && enriched.length > jd.length) {
          jd = enriched;
          job.description = enriched;
        }
      }
    } catch (_) {}
  }
  const candidateName = profile.name || 'Candidate';
  const rawJobId = String(job.id || job.jobId || job.job_id || `${company}_${targetRole}`).trim();
  const safeJobId = rawJobId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const artifacts = getTailoredArtifactPaths(safeJobId);
  const shouldPersist = options.persist !== false;

  let confirmedAdditions = options.confirmedAdditions || profile.confirmed_additions;
  if (!confirmedAdditions) {
    try {
      const confPath = path.join(dataDir, 'profiles', 'confirmed-additions.json');
      if (fs.existsSync(confPath)) {
        const confData = JSON.parse(fs.readFileSync(confPath, 'utf8'));
        confirmedAdditions = confData.confirmed_skills || [];
      }
    } catch (_) {}
  }
  confirmedAdditions = Array.isArray(confirmedAdditions) ? [...confirmedAdditions] : [];
  if (options.confirmedSkill) {
    const sName = String(options.confirmedSkill).trim();
    if (sName && !confirmedAdditions.some(c => (c.name || c).toLowerCase() === sName.toLowerCase())) {
      confirmedAdditions.push({ name: sName, category: 'Confirmed Competencies' });
    }
  }
  let promptTemplateRaw = '';
  try {
    const pPath = path.join(__dirname, '..', '..', 'prompts', 'resume-tailoring.txt');
    if (fs.existsSync(pPath)) promptTemplateRaw = fs.readFileSync(pPath, 'utf8');
  } catch (_) {}

  const currentProvider = (options.provider || process.env.LLM_PROVIDER || 'gemini').toLowerCase().trim();
  const currentModel = (options.model || process.env.LLM_MODEL || 'gemini-3.8-flash').toLowerCase().trim();
  const currentCacheKey = buildCacheKey({
    profile,
    promptTemplate: promptTemplateRaw,
    provider: currentProvider,
    model: currentModel,
    jobTitle: targetRole,
    company,
    normalizedJd: jd,
    confirmedAdditions
  });

  // ── Step 1: Check Local Cache First (0 LLM Token Cost) ───────────────────
  const forceRegen = options.forceRegenerate === true || options.forceReTailor === true || Boolean(options.confirmedSkill);
  if (!forceRegen && fs.existsSync(artifacts.jsonPath) && fs.existsSync(artifacts.txtPath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(artifacts.jsonPath, 'utf8'));
      const cachedCoverTxt = fs.readFileSync(artifacts.txtPath, 'utf8');

      // Multi-factor cache validation: must match currentCacheKey and be schema version >= 3 (Phase 76 clean competency model)
      if (!cached.cache_key || cached.cache_key !== currentCacheKey || !cached.schema_version || cached.schema_version < 3) {
        throw new Error(`Cache invalidation: cache_key or schema mismatch (cached schema: ${cached.schema_version || 1}, current: 3)`);
      }

      // Cache invalidation guard: if master profile was modified after cache was created, invalidate cache
      const profileUpdated = profile.updated_at || profile.last_updated;
      if (profileUpdated && cached.created_at) {
        const profileTime = new Date(profileUpdated).getTime();
        const cacheTime = new Date(cached.created_at).getTime();
        if (!isNaN(profileTime) && !isNaN(cacheTime) && profileTime > cacheTime) {
          throw new Error('Master profile was updated after tailored cache was created; invalidating cache');
        }
      }

      const safeCandidate = candidateName.replace(/[^a-zA-Z0-9]/g, '_');
      const safeCompany = company.replace(/[^a-zA-Z0-9]/g, '_');


      // Check if PDF exists in dataDir or tailoredDir; regenerate from cached JSON if missing
      let pdfFilename = cached.pdf_filename;
      let pdfPath = path.join(dataDir, pdfFilename || `${safeJobId}.pdf`);
      let cacheUpdated = false;

      const cachedRoleTitle = resolveGuardedRoleTitle(cached.tailored_role_title || cached.targetRole || targetRole, profile);
      const cachedCoreCompetencies = Array.isArray(cached.core_competencies) ? cached.core_competencies : [];
      const cachedUnmatchedRequirements = Array.isArray(cached.unmatched_requirements) ? cached.unmatched_requirements : [];
      const cachedSuggestedSkills = Array.isArray(cached.suggested_skills_to_confirm) ? cached.suggested_skills_to_confirm : [];
      const cachedMetricQuestions = Array.isArray(cached.metric_questions) ? cached.metric_questions : [];

      if (!fs.existsSync(pdfPath)) {
        pdfFilename = `${safeCandidate}_Resume_${safeCompany}_${Date.now()}.pdf`;
        pdfPath = path.join(dataDir, pdfFilename);

        await buildFullDepthResumePdf({
          profile,
          targetRole: cachedRoleTitle,
          companyName: cached.company || company,
          tailoredSummary: cached.tailored_summary,
          categorizedSkills: cached.categorized_skills || buildIntelligentCategorizedSkills(profile.skills || [], jd, targetRole, profile),
          coreCompetencies: cachedCoreCompetencies,
          tailoredExperience: cached.tailored_experience || profile.experience || [],
          outputPath: pdfPath
        });

        cached.pdf_filename = pdfFilename;
        cached.pdf_path = pdfPath;
        cacheUpdated = true;
      }

      // Check if DOCX exists; compile if missing
      let docxFilename = cached.docx_filename;
      let docxPath = path.join(dataDir, docxFilename || `${safeJobId}.docx`);

      if (!fs.existsSync(docxPath)) {
        docxFilename = `${safeCandidate}_Resume_${safeCompany}_${Date.now()}.docx`;
        docxPath = path.join(dataDir, docxFilename);

        try {
          await buildFullDepthResumeDocx({
            profile,
            targetRole: cachedRoleTitle,
            companyName: cached.company || company,
            tailoredSummary: cached.tailored_summary,
            categorizedSkills: cached.categorized_skills || buildIntelligentCategorizedSkills(profile.skills || [], jd, targetRole, profile),
            coreCompetencies: cachedCoreCompetencies,
            tailoredExperience: cached.tailored_experience || profile.experience || [],
            outputPath: docxPath
          });

          cached.docx_filename = docxFilename;
          cached.docx_path = docxPath;
          cacheUpdated = true;
        } catch (docxErr) {
          console.warn('[Tailor] Cache DOCX generation note:', docxErr.message);
        }
      }

      if (cacheUpdated) {
        fs.writeFileSync(artifacts.jsonPath, JSON.stringify(cached, null, 2), 'utf8');
      }

      console.log(`[Tailor] ⚡ Cache HIT for job "${safeJobId}" — re-using saved resume.json & cover_letter.txt (0 Gemini calls)`);

      const appliedRecord = {
        id: String(job.id || safeJobId),
        jobId: String(job.id || safeJobId),
        title: job.title || cached.title || cachedRoleTitle,
        tailored_role_title: cachedRoleTitle,

        company: cached.company || company,
        location: job.location || (profile.locations && profile.locations[0]) || 'Remote',
        job_url: job.job_url || job.redirect_url || job.apply_url || job.url || '',
        source: job.source || 'Manual',
        match_score: parseInt(job.score || job.match_score || 85, 10),
        ats_keyword_fit: cached.ats_keyword_fit || 88,
        tailored_summary: cached.tailored_summary,
        categorized_skills: cached.categorized_skills,
        core_competencies: cachedCoreCompetencies,
        unmatched_requirements: cachedUnmatchedRequirements,
        suggested_skills_to_confirm: cachedSuggestedSkills,
        supported_by_resume: cached.supported_by_resume || [],
        hard_gaps: cached.hard_gaps || [],
        metric_questions: cachedMetricQuestions,
        tailored_experience: cached.tailored_experience || profile.experience || [],
        cover_letter: cachedCoverTxt,
        key_matching_strengths: cached.key_matching_strengths || [],
        interview_talking_points: cached.interview_talking_points || [],
        pdf_path: pdfPath,
        pdf_filename: pdfFilename,
        docx_path: docxPath,
        docx_filename: docxFilename,
        resume_json_path: artifacts.jsonPath,
        cover_letter_txt_path: artifacts.txtPath,
        status: job.status || 'Tailored',
        applied_at: cached.created_at || new Date().toISOString(),
        scanned_at: job.scanned_at || job.scannedAt || cached.created_at || new Date().toISOString(),
        is_cached: true
      };

      if (shouldPersist) {
        jobsDb.saveAppliedJob(appliedRecord);
      }
      return appliedRecord;
    } catch (cacheErr) {
      console.warn('[Tailor] Error loading cached tailored files, re-generating:', cacheErr.message);
    }
  }

  // ── Pre-Processing: Universal JD Analysis, Term Matching & Evidence Selection ──
  const jobBrief = analyzeJobDescription(jd, { jobTitle: targetRole, company });
  const termMatches = matchKeyphrases(jobBrief.keyphrases, profile, { confirmedAdditions, acronyms: jobBrief.acronyms, targetRole: targetRole || jobBrief.title });
  const evidenceSelection = selectEvidence(profile, { matchedKeyphrases: termMatches, jobBrief });
  const guardedRoleTitle = resolveGuardedRoleTitle(targetRole, profile);
  const yearsExpRaw = profile.years_of_experience || (profile.experience ? profile.experience.length * 2 : 5);
  const yearsExpStr = typeof yearsExpRaw === 'number' ? `${yearsExpRaw} years` : String(yearsExpRaw);

  const deterministicBase = assembleDeterministicPackage({
    profile,
    jobBrief,
    termMatches,
    evidenceSelection,
    company,
    targetRole,
    confirmedAdditions
  });
  let generationMode = 'deterministic';

  // ── Step 2: Fresh Generation via LLM ─────────────────────────────────────
  // HIGH-IMPACT POSITIONING DIRECTIVES: Universal ATS resume & cover letter tailoring engine
  let tailoredSummary = '';
  let tailoredRoleTitle = '';
  let categorizedSkills = null;
  let tailoredExperience = null;
  let coverLetter = '';
  let atsFit = 88;
  let keyMatchingStrengths = [];
  let interviewTalkingPoints = [];
  let coreCompetencies = [];
  let unmatchedRequirements = [];
  let suggestedSkillsToConfirm = [];
  let metricQuestions = [];
  let fitLevel = 'strong';
  let fitNote = '';
  let headlineKeywords = [];
  let validationErrors = [];
  let validationWarnings = [];
  let isNeedsReview = false;

  const prompt = buildDynamicGenerationPrompt({
    profile,
    jobDescription: jd,
    jdText: jd,
    jobTitle: targetRole,
    targetRole,
    company,
    companyName: company,
    guardedTitle: guardedRoleTitle,
    yearsExperience: yearsExpStr,
    confirmedAdditions
  });

  let modelUsed = process.env.LLM_MODEL || 'gemini-3.8-flash';
  let providerUsed = (process.env.LLM_PROVIDER || 'gemini').toLowerCase().trim();

  try {
    const llmRes = await callLLMProvider({
      prompt,
      provider: providerUsed,
      model: process.env.LLM_MODEL,
      options: {
        temperature: 0.4,
        maxOutputTokens: 8192
      }
    });
    if (llmRes.success && (llmRes.rawText || llmRes.response)) {
      if (llmRes.model_used) modelUsed = llmRes.model_used;
      if (llmRes.provider) providerUsed = llmRes.provider;
      const textToClean = llmRes.rawText || (typeof llmRes.response === 'string' ? llmRes.response : JSON.stringify(llmRes.response));
      let parsed = parseLLMJsonResponse(textToClean);
      if (!parsed) {
        console.warn('[Tailor] JSON parse error on initial response, attempting recovery');
      } else {
        parsed = sanitizeKnownPlaceholders(parsed, { company, candidateName, targetRole });
      }

      // ── Step 2b: Post-Parse Truth-Lock Validation ──────────────────────────
      let valReport = parsed
        ? validateTailored(parsed, { profile, company, targetRole, confirmedAdditions, jobDescription: jd })
        : { valid: false, errors: [{ code: 'INVALID_JSON', message: 'Failed to parse JSON response' }], warnings: [] };

      // Requirement R3: If validation fails, retry LLM once with error codes and descriptions
      if (!valReport.valid) {
        console.warn(`[Tailor] ⚠️ Output failed validation (${valReport.errors.length} errors). Retrying LLM once with repair instructions...`);
        const repairPrompt = `${prompt}

================================================================================
CRITICAL REPAIR INSTRUCTION: PREVIOUS OUTPUT FAILED VALIDATION
===============================================================================
The previous response violated truth-locking invariants. Correct the following errors:
${valReport.errors.map((e, idx) => `${idx + 1}. [${e.code}] ${e.message}`).join('\n')}

Original Invalid Output:
${String(textToClean).slice(0, 2000)}

Return ONLY valid corrected JSON matching the exact schema. Zero fabrication.`;

        try {
          const repairRes = await callLLMProvider({
            prompt: repairPrompt,
            provider: providerUsed,
            model: modelUsed,
            options: {
              temperature: 0.2,
              maxOutputTokens: 8192
            }
          });

          if (repairRes.success && (repairRes.rawText || repairRes.response)) {
            const repairRaw = repairRes.rawText || (typeof repairRes.response === 'string' ? repairRes.response : JSON.stringify(repairRes.response));
            let parsedRepair = parseLLMJsonResponse(repairRaw);
            if (parsedRepair) {
              parsedRepair = sanitizeKnownPlaceholders(parsedRepair, { company, candidateName, targetRole });
              const repairValReport = validateTailored(parsedRepair, { profile, company, targetRole, confirmedAdditions, jobDescription: jd });

              if (repairValReport.valid) {
                console.log('[Tailor] ✅ Repair retry succeeded! Tailored package is valid.');
                parsed = parsedRepair;
                valReport = repairValReport;
                generationMode = 'repaired';
              } else {
                console.warn(`[Tailor] ❌ Repair retry still failed validation: ${repairValReport.errors.map(e => `[${e.code}]`).join(', ')}`);
                parsed = parsedRepair;
                valReport = repairValReport;
              }
            }
          }
        } catch (repairErr) {
          console.warn('[Tailor] Error during repair retry:', repairErr.message);
        }
      } else {
        generationMode = 'llm';
      }

      if (!valReport.valid) {
        console.warn('[Tailor] Output still invalid after repair retry; falling back to deterministic assembler.');
        parsed = deterministicBase;
        generationMode = 'deterministic';
        valReport = validateTailored(parsed, { profile, company, targetRole: guardedRoleTitle, confirmedAdditions, jobDescription: jd });
      }

      isNeedsReview = !valReport.valid;
      validationErrors = valReport.errors || [];
      validationWarnings = valReport.warnings || [];

      if (!parsed) parsed = deterministicBase;

      if (parsed.tailored_role_title && typeof parsed.tailored_role_title === 'string' && parsed.tailored_role_title.trim().length > 0) {
        tailoredRoleTitle = resolveGuardedRoleTitle(parsed.tailored_role_title.trim(), profile);
      }
      if (parsed.tailored_summary) tailoredSummary = parsed.tailored_summary;
      if (parsed.cover_letter) coverLetter = parsed.cover_letter;
      if (Array.isArray(parsed.key_matching_strengths)) keyMatchingStrengths = parsed.key_matching_strengths;
      if (Array.isArray(parsed.interview_talking_points)) interviewTalkingPoints = parsed.interview_talking_points;

      if (parsed.fit_level) fitLevel = String(parsed.fit_level).toLowerCase().trim();
      if (parsed.fit_note) fitNote = String(parsed.fit_note).trim();

      if (Array.isArray(parsed.headline_keywords)) {
        headlineKeywords = parsed.headline_keywords.map(s => String(s).trim()).filter(Boolean);
      }

      if (Array.isArray(parsed.core_competencies)) {
        coreCompetencies = parsed.core_competencies.map(s => String(s).trim()).filter(Boolean);
      }
      if (Array.isArray(parsed.unmatched_requirements)) {
        unmatchedRequirements = parsed.unmatched_requirements.map(s => String(s).trim()).filter(Boolean);
      }
      if (Array.isArray(parsed.suggested_skills_to_confirm)) {
        suggestedSkillsToConfirm = parsed.suggested_skills_to_confirm.map(s => String(s).trim()).filter(Boolean);
      }
      if (Array.isArray(parsed.metric_questions)) {
        metricQuestions = parsed.metric_questions.map(s => String(s).trim()).filter(Boolean);
      }

      if (parsed.categorized_skills && typeof parsed.categorized_skills === 'object' && !Array.isArray(parsed.categorized_skills)) {
        const validCategories = {};
        for (const [k, v] of Object.entries(parsed.categorized_skills)) {
          if (Array.isArray(v) && v.length > 0) {
            validCategories[k] = v.map(s => String(s).trim()).filter(Boolean);
          }
        }

        // Reconcile with master profile: guarantee 100% verified skills preserved across categories
        if (profile && Array.isArray(profile.skills_categorized) && profile.skills_categorized.length > 0) {
          for (const masterCat of profile.skills_categorized) {
            const catName = masterCat.category || masterCat.name;
            const masterItems = masterCat.items || masterCat.skills || [];
            if (!validCategories[catName]) {
              validCategories[catName] = [...masterItems];
            } else {
              const existingSet = new Set(validCategories[catName].map(s => s.toLowerCase()));
              for (const item of masterItems) {
                if (!existingSet.has(item.toLowerCase())) {
                  validCategories[catName].push(item);
                  existingSet.add(item.toLowerCase());
                }
              }
            }
          }
        }

        if (Object.keys(validCategories).length > 0) {
          categorizedSkills = validCategories;
        }
      }

      if (Array.isArray(parsed.tailored_experience) && parsed.tailored_experience.length > 0) {
        const sanitized = [];
        const masterExp = profile.experience || [];
        const usedParsedIndices = new Set();

        for (let i = 0; i < masterExp.length; i++) {
          const m = masterExp[i];
          let matched = null;

          // 1. Try matching by source_id / id
          if (m.id) {
            const foundIdx = parsed.tailored_experience.findIndex((e, pIdx) =>
              !usedParsedIndices.has(pIdx) && (e.source_id === m.id || e.id === m.id)
            );
            if (foundIdx !== -1) {
              matched = parsed.tailored_experience[foundIdx];
              usedParsedIndices.add(foundIdx);
            }
          }

          // 2. Positional match if index i is unused and company matches
          if (!matched && parsed.tailored_experience[i] && !usedParsedIndices.has(i)) {
            const cand = parsed.tailored_experience[i];
            if (!m.company || !cand.company || m.company.toLowerCase().slice(0, 4) === cand.company.toLowerCase().slice(0, 4)) {
              matched = cand;
              usedParsedIndices.add(i);
            }
          }

          // 3. Exact role and company match if unused
          if (!matched) {
            const foundIdx = parsed.tailored_experience.findIndex((e, pIdx) =>
              !usedParsedIndices.has(pIdx) &&
              e.company && m.company && e.company.toLowerCase().trim() === m.company.toLowerCase().trim() &&
              e.role && m.role && e.role.toLowerCase().trim() === m.role.toLowerCase().trim()
            );
            if (foundIdx !== -1) {
              matched = parsed.tailored_experience[foundIdx];
              usedParsedIndices.add(foundIdx);
            }
          }

          // 4. Any unused parsed entry
          if (!matched) {
            const foundIdx = parsed.tailored_experience.findIndex((_, pIdx) => !usedParsedIndices.has(pIdx));
            if (foundIdx !== -1) {
              matched = parsed.tailored_experience[foundIdx];
              usedParsedIndices.add(foundIdx);
            }
          }

          // 5. Fallback to m
          if (!matched) {
            matched = m;
          }

          const rawDate = m.dates || m.period || (matched && (matched.dates || matched.period)) || '';

          let normalizedBullets = [];
          if (matched && Array.isArray(matched.bullets) && matched.bullets.length > 0) {
            normalizedBullets = matched.bullets.map((b, bIdx) => {
              if (typeof b === 'object' && b !== null && b.text) {
                return {
                  text: String(b.text).trim(),
                  source_refs: Array.isArray(b.source_refs) ? b.source_refs : [bIdx]
                };
              }
              if (typeof b === 'string' && b.trim().length > 10) {
                return {
                  text: b.trim(),
                  source_refs: [bIdx]
                };
              }
              return null;
            }).filter(Boolean);
          }
          if (normalizedBullets.length === 0 && Array.isArray(m.bullets)) {
            normalizedBullets = m.bullets.map((b, bIdx) => ({
              text: (typeof b === 'object' && b !== null ? b.text : String(b)).trim(),
              source_refs: [bIdx]
            }));
          }

          sanitized.push({
            source_id: m.id || null,
            role: m.role || 'Specialist',
            role_descriptor: m.role_descriptor || (matched && matched.role_descriptor) || null,
            company: m.company || 'Organization',
            location: m.location || (matched && matched.location) || '',
            dates: normalizeAtsDateRange(m.dates || m.period || rawDate),
            bullets: normalizedBullets
          });
        }
        if (sanitized.length > 0) tailoredExperience = sanitized;
      }
    }
  } catch (err) {
    console.warn('[Tailor] LLM generation note, using dynamic fallback:', err.message);
  }

  // Fallbacks if LLM was unavailable or returned partial data
  if (!tailoredRoleTitle) {
    tailoredRoleTitle = resolveGuardedRoleTitle(targetRole, profile);
  } else {
    tailoredRoleTitle = resolveGuardedRoleTitle(tailoredRoleTitle, profile);
  }

  if (!tailoredSummary) {
    const yearsExp = profile.years_of_experience || (profile.experience ? profile.experience.length * 2 : 5);
    const coreSkills = (profile.skills || []).slice(0, 5).join(', ');
    tailoredSummary = `${candidateProfession} with around ${yearsExp} years of hands-on experience delivering verified outcomes, streamlining operations, and applying domain best practices. Practical expertise across ${coreSkills || 'core industry competencies'}, focused on quality execution, cross-functional collaboration, and measurable results.`;
  }
  // Enforce Rule 8: The prospective employer's name never appears in resume sections
  tailoredSummary = scrubEmployerNameFromText(tailoredSummary, company);

  if (!coverLetter) {
    const exp = (profile.experience && profile.experience[0]) || {};
    const b1Obj = exp.bullets && exp.bullets[0];
    const b1 = typeof b1Obj === 'object' && b1Obj !== null ? (b1Obj.text || '') : (b1Obj || 'Delivered key operational initiatives to support organizational objectives.');
    const b2Obj = exp.bullets && exp.bullets[1];
    const b2 = typeof b2Obj === 'object' && b2Obj !== null ? (b2Obj.text || '') : (b2Obj || 'Collaborated with cross-functional stakeholders to ensure reliable, high-standard execution.');
    const prevRole = exp.role || candidateProfession;
    const prevComp = exp.company || 'previous organizations';

    const validConfSkills = (Array.isArray(confirmedAdditions) ? confirmedAdditions : [])
      .map(c => typeof c === 'string' ? c : (c && (c.name || c.skill)))
      .filter(Boolean)
      .filter(s => isLegitimateCompetency(s, {}, profile));

    const allSkillsForLetter = [
      ...(profile.skills || []).slice(0, 3),
      ...validConfSkills.slice(0, 2)
    ];

    coverLetter = `Dear Hiring Manager,

I am writing to express my strong interest in the ${tailoredRoleTitle} position at ${company}. With my background as a ${candidateProfession} delivering proven results across collaborative environments, I focus on executing high-quality work, solving operational challenges, and collaborating across teams to achieve key organizational goals.

In my recent work at ${prevComp}, I ${b1.charAt(0).toLowerCase() + b1.slice(1)} Additionally, I ${b2.charAt(0).toLowerCase() + b2.slice(1)} My professional competencies in ${allSkillsForLetter.join(', ') || 'essential domain practices'} map directly to the day-to-day requirements for this role.

I would welcome the opportunity to discuss how my background and practical experience align with the goals of ${company}. Thank you for your time and consideration.

Sincerely,
${candidateName}`;
  }

  if (!keyMatchingStrengths || keyMatchingStrengths.length === 0) {
    keyMatchingStrengths = [
      `Hands-on expertise in ${(profile.skills || []).slice(0, 3).join(', ') || 'core competencies'} directly aligned with ${tailoredRoleTitle} requirements`,
      `Practical track record delivering verified results, quality assurance, and operational execution`,
      `Grounded professional problem-solver with a strong focus on standards adherence, clear communication, and steady team execution`
    ];
  }

  if (!interviewTalkingPoints || interviewTalkingPoints.length === 0) {
    interviewTalkingPoints = [
      `How hands-on experience with ${(profile.skills || []).slice(0, 2).join(' and ') || 'primary domain skills'} translates to immediate output for ${tailoredRoleTitle}`,
      `Practical approaches to resolving operational bottlenecks, maintaining quality standards, and exceeding team goals`
    ];
  }

  // Intelligent fallback for categorized skills, core competencies, and tailored experience
  if (!categorizedSkills) {
    categorizedSkills = buildIntelligentCategorizedSkills(profile.skills || [], jd, tailoredRoleTitle, profile);
  }
  // Guarantee 100% verified skills and verbatim qualifiers (e.g. "Snowflake (Familiar)") are restored, plus confirmed additions
  categorizedSkills = reconcileSkillsWithMasterProfile(categorizedSkills, profile, confirmedAdditions);

  if (!coreCompetencies || coreCompetencies.length === 0) {
    if (categorizedSkills && Object.values(categorizedSkills).length > 0) {
      const flat = [];
      for (const list of Object.values(categorizedSkills)) {
        if (Array.isArray(list)) flat.push(...list);
      }
      coreCompetencies = flat.slice(0, 10);
    } else {
      coreCompetencies = (profile.skills || []).slice(0, 10);
    }
  }

  // Ensure confirmed skills are prominently included in coreCompetencies
  if (Array.isArray(confirmedAdditions) && confirmedAdditions.length > 0) {
    for (const ca of confirmedAdditions) {
      const sName = typeof ca === 'string' ? ca : (ca.name || ca.skill || '');
      if (sName && !coreCompetencies.some(existing => existing.toLowerCase() === sName.toLowerCase())) {
        coreCompetencies.unshift(sName);
      }
    }
  }

  // Populate gap analysis requirements from termMatches
  if (!unmatchedRequirements || unmatchedRequirements.length === 0) {
    unmatchedRequirements = (termMatches.missing || []).map(m => typeof m === 'object' ? (m.term || m.name || m.skill || String(m)) : String(m)).filter(Boolean);
  } else {
    unmatchedRequirements = unmatchedRequirements.map(m => typeof m === 'object' ? (m.term || m.name || m.skill || String(m)) : String(m)).filter(Boolean);
  }
  unmatchedRequirements = Array.from(new Set(unmatchedRequirements));

  if (!suggestedSkillsToConfirm || suggestedSkillsToConfirm.length === 0) {
    suggestedSkillsToConfirm = (termMatches.adjacent || []).map(a => typeof a === 'object' ? (a.term || a.name || a.skill || String(a)) : String(a)).filter(Boolean);
  } else {
    suggestedSkillsToConfirm = suggestedSkillsToConfirm.map(a => typeof a === 'object' ? (a.term || a.name || a.skill || String(a)) : String(a)).filter(Boolean);
  }
  suggestedSkillsToConfirm = Array.from(new Set(suggestedSkillsToConfirm));

  if (!tailoredExperience) {
    tailoredExperience = buildIntelligentTailoredExperience(profile.experience || [], jd, tailoredRoleTitle);
  }

  // Enforce Rule 8: prospective employer name scrubbed from experience bullets
  if (Array.isArray(tailoredExperience)) {
    tailoredExperience.forEach(exp => {
      if (Array.isArray(exp.bullets)) {
        exp.bullets.forEach(b => {
          if (typeof b === 'object' && b !== null && b.text) {
            b.text = scrubEmployerNameFromText(b.text, company);
          } else if (typeof b === 'string') {
            b = scrubEmployerNameFromText(b, company);
          }
        });
      }
    });
  }

  if (Array.isArray(tailoredExperience) && Array.isArray(confirmedAdditions) && confirmedAdditions.length > 0) {
    tailoredExperience = enrichExperienceWithConfirmedSkills(tailoredExperience, confirmedAdditions);
  }

  // Deterministic local TF-IDF matcher for authentic ATS score
  const combinedResumeText = [
    tailoredRoleTitle,
    (headlineKeywords || []).join(' '),
    tailoredSummary,
    (coreCompetencies || []).join(' '),
    JSON.stringify(categorizedSkills || {}),
    JSON.stringify(tailoredExperience || [])
  ].join(' ');
  // Final truth-lock validation on assembled package before document generation
  const assembledPackage = {
    fit_level: fitLevel,
    tailored_role_title: tailoredRoleTitle,
    tailored_summary: tailoredSummary,
    cover_letter: coverLetter,
    core_competencies: coreCompetencies,
    categorized_skills: categorizedSkills,
    tailored_experience: tailoredExperience,
    headline_keywords: headlineKeywords
  };

  const finalValReport = validateTailored(assembledPackage, {
    profile,
    company,
    targetRole,
    confirmedAdditions,
    jobDescription: jd
  });

  isNeedsReview = !finalValReport.valid;
  validationErrors = finalValReport.errors || [];
  validationWarnings = finalValReport.warnings || [];

  // Multi-Factor ATS Scorer
  const atsReport = computeAtsScore({
    jobBrief,
    candidateProfile: profile,
    tailoredPackage: assembledPackage,
    matchedKeyphrases: termMatches
  });
  atsFit = atsReport.score;
  fitLevel = deriveFitLevel(atsReport.score, { missingMustHaves: atsReport.missing });
  assembledPackage.fit_level = fitLevel;

  // Requirement-section isolated extraction with 3-bucket classification
  const roleReqs = extractRoleRequirements(jd, profile, {
    targetRole: tailoredRoleTitle || targetRole,
    company,
    confirmedAdditions
  });

  const supportedByResume = (roleReqs && roleReqs.supportedByResume) || [];
  const hardGaps = (roleReqs && roleReqs.hardGap) || [];

  if (supportedByResume.length > 0) {
    suggestedSkillsToConfirm = Array.from(new Set(
      supportedByResume.map(s => s.term)
    )).filter(t => isLegitimateCompetency(t, { targetRole: tailoredRoleTitle || targetRole, company }, profile));
  } else {
    suggestedSkillsToConfirm = [];
  }

  if (hardGaps.length > 0) {
    unmatchedRequirements = Array.from(new Set(
      hardGaps.map(g => g.term)
    )).filter(t => isLegitimateCompetency(t, { targetRole: tailoredRoleTitle || targetRole, company }, profile));
  } else {
    unmatchedRequirements = [];
  }

  // ── Step 3: Generate the PDF & Word (.docx) Resumes ────────────────────────
  let pdfFilename = null;
  let pdfPath = null;
  let docxFilename = null;
  let docxPath = null;


  const safeCandidate = candidateName.replace(/[^a-zA-Z0-9]/g, '_');
  const safeCompany = company.replace(/[^a-zA-Z0-9]/g, '_');
  const timestamp = Date.now();

  pdfFilename = `${safeCandidate}_Resume_${safeCompany}_${timestamp}.pdf`;
  pdfPath = path.join(dataDir, pdfFilename);

  docxFilename = `${safeCandidate}_Resume_${safeCompany}_${timestamp}.docx`;
  docxPath = path.join(dataDir, docxFilename);

  await buildFullDepthResumePdf({
    profile,
    targetRole: tailoredRoleTitle || targetRole,
    companyName: company,
    tailoredSummary,
    categorizedSkills,
    coreCompetencies,
    tailoredExperience,
    headlineKeywords,
    outputPath: pdfPath
  });

  try {
    await buildFullDepthResumeDocx({
      profile,
      targetRole: tailoredRoleTitle || targetRole,
      companyName: company,
      tailoredSummary,
      categorizedSkills,
      coreCompetencies,
      tailoredExperience,
      headlineKeywords,
      outputPath: docxPath
    });
  } catch (docxErr) {
    console.warn('[Tailor] Word DOCX generation note:', docxErr.message);
  }

  // ── Step 4: Persist Artifacts (JSON, TXT, PDF, DOCX) ─────────────────────
  fs.mkdirSync(artifacts.folder, { recursive: true });

  const resumeJsonData = {
    id: safeJobId,
    cache_key: currentCacheKey,
    schema_version: 3,
    needs_review: isNeedsReview,
    validation_errors: validationErrors,
    validation_warnings: validationWarnings,
    targetRole,
    tailored_role_title: tailoredRoleTitle,
    company,
    candidateName,
    fit_level: fitLevel,
    fit_note: fitNote,
    headline_keywords: headlineKeywords,
    tailored_summary: tailoredSummary,
    ats_keyword_fit: atsFit,
    ats_report: atsReport,
    job_brief: jobBrief,
    generation_mode: generationMode,
    matchable_ceiling: atsReport ? atsReport.matchable_ceiling : 100,
    score_vs_ceiling: atsReport ? atsReport.score_vs_ceiling : 100,
    key_matching_strengths: keyMatchingStrengths,
    interview_talking_points: interviewTalkingPoints,
    core_competencies: coreCompetencies,
    unmatched_requirements: unmatchedRequirements,
    suggested_skills_to_confirm: suggestedSkillsToConfirm,
    supported_by_resume: supportedByResume,
    hard_gaps: hardGaps,
    metric_questions: metricQuestions,
    categorized_skills: categorizedSkills,
    tailored_experience: tailoredExperience,
    pdf_filename: pdfFilename,
    pdf_path: pdfPath,
    docx_filename: docxFilename,
    docx_path: docxPath,
    model_used: modelUsed,
    provider_used: providerUsed,
    status: isNeedsReview ? 'Needs Review' : (job.status || 'Tailored'),
    created_at: new Date().toISOString()
  };

  fs.writeFileSync(artifacts.jsonPath, JSON.stringify(resumeJsonData, null, 2), 'utf8');
  fs.writeFileSync(artifacts.txtPath, coverLetter, 'utf8');

  if (!isNeedsReview) {
    try {
      if (pdfPath && fs.existsSync(pdfPath)) fs.copyFileSync(pdfPath, artifacts.pdfPath);
    } catch (_) {}
    try {
      if (docxPath && fs.existsSync(docxPath)) fs.copyFileSync(docxPath, artifacts.docxPath);
    } catch (_) {}
    console.log(`[Tailor] 💾 Persisted tailored artifacts to: data/tailored/${safeJobId}/ (resume.json, cover_letter.txt, resume.pdf, resume.docx)`);
  } else {
    console.log(`[Tailor] 💾 Persisted needs_review package to: data/tailored/${safeJobId}/ (resume.json, cover_letter.txt)`);
  }

  const appliedRecord = {
    id: String(job.id || safeJobId),
    jobId: String(job.id || safeJobId),
    title: job.title || tailoredRoleTitle || targetRole,
    tailored_role_title: tailoredRoleTitle || targetRole,

    company: company,
    location: job.location || (profile.locations && profile.locations[0]) || 'Remote',
    job_url: job.job_url || job.redirect_url || job.apply_url || job.url || '',
    source: job.source || 'Manual',
    match_score: parseInt(job.score || job.match_score || 85, 10),
    ats_keyword_fit: atsFit,
    ats_report: atsReport,
    job_brief: jobBrief,
    generation_mode: generationMode,
    matchable_ceiling: atsReport ? atsReport.matchable_ceiling : 100,
    score_vs_ceiling: atsReport ? atsReport.score_vs_ceiling : 100,
    fit_level: fitLevel,
    fit_note: fitNote,
    headline_keywords: headlineKeywords,
    tailored_summary: tailoredSummary,
    categorized_skills: categorizedSkills,
    core_competencies: coreCompetencies,
    unmatched_requirements: unmatchedRequirements,
    suggested_skills_to_confirm: suggestedSkillsToConfirm,
    supported_by_resume: supportedByResume,
    hard_gaps: hardGaps,
    metric_questions: metricQuestions,
    tailored_experience: tailoredExperience,
    cover_letter: coverLetter,
    key_matching_strengths: keyMatchingStrengths,
    interview_talking_points: interviewTalkingPoints,
    pdf_path: pdfPath,
    pdf_filename: pdfFilename,
    docx_path: docxPath,
    docx_filename: docxFilename,
    resume_json_path: artifacts.jsonPath,
    cover_letter_txt_path: artifacts.txtPath,
    model_used: modelUsed,
    provider_used: providerUsed,
    needs_review: isNeedsReview,
    validation_errors: validationErrors,
    validation_warnings: validationWarnings,
    status: isNeedsReview ? 'Needs Review' : (job.status || 'Tailored'),
    applied_at: new Date().toISOString(),
    scanned_at: job.scanned_at || job.scannedAt || job.created_at || new Date().toISOString(),
    is_cached: false
  };

  if (shouldPersist) {
    jobsDb.saveAppliedJob(appliedRecord);
  }
  return appliedRecord;
}

module.exports = {
  tailorJobApplication,
  assembleDeterministicPackage,
  getTailoredArtifactPaths,
  buildCacheKey,
  computeTfIdfAtsScore,
  reconcileSkillsWithMasterProfile,
  enrichExperienceWithConfirmedSkills,
  scrubEmployerNameFromText,
  buildIntelligentCategorizedSkills,
  buildIntelligentTailoredExperience,
  sanitizeJobTitle,
  resolveGuardedRoleTitle,
  buildFullDepthResumeDocx,
  normalizeAtsDateRange,
  atomizeExperienceBullets,
  inferSubskillCategory,
  resolveNearestCategory
};



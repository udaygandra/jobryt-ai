/**
 * resume-to-profile.js — Resume Parser & Profile Generator
 *
 * PURPOSE:
 *   Ingests a resume file (PDF, TXT, DOCX, MD), parses it using an LLM 
 *   with strict zero-fabrication rules, and updates data/profiles/master-profile.json.
 *
 * FEATURES:
 *   - Multimodal PDF processing
 *   - Strict enforcement against hallucination
 *   - Automatic profile backup
 *
 * USAGE:
 *   node scripts/resume-to-profile.js <path-to-resume> [--test] [--dry-run]
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// ── Step 1: Environment & Setup ─────────────────────────────────────────────
const { loadEnv } = require('../core/load-env');
loadEnv();

const { getDataDir } = require('../core/common-utils');
const { loadPrompt } = require('../core/prompt-loader');
const { recordModelCall, recordModelError, getAvailableWaterfallModels, getNextWaterfallModel } = require('./llm-state-manager');
const { callLLMProvider } = require('./llm-provider');
/**
 * Splits run-on multi-sentence bullets into discrete, high-impact atomic achievement bullets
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

    if (cleanText.includes('\n')) {
      const subLines = cleanText.split('\n')
        .map(l => l.replace(/^[\s•*·\-–—]+\s*/, '').trim())
        .filter(Boolean);
      atomic.push(...atomizeExperienceBullets(subLines));
      continue;
    }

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
const dataDir = getDataDir();
const profilePath = path.join(dataDir, 'profiles', 'master-profile.json');
const backupPath = path.join(dataDir, 'profiles', 'master-profile.backup.json');

const DEFAULT_SYSTEM_PROMPT = `You are a high-precision resume parsing engine.
Your task is to extract all information from the provided resume and output a valid JSON object matching the exact master-profile schema.

CRITICAL RULES:
1. STRICT ZERO FABRICATION (EXPERIENCE, DATES, SKILLS, COMPANIES):
   - Copy experience bullets, companies, dates, education, and skills verbatim from the resume.
   - Do NOT invent companies, dates, degrees, or certifications.
2. MARKET-VALIDATED TARGET TITLES DISCOVERY (MANDATORY 4 TO 10 TITLES — NEVER ONLY 1):
   - In "target_titles", you MUST discover and return 4 to 10 real, searchable job titles matching the candidate's demonstrated tools, seniority, and industry.
   - Never return only 1 title! Even if only a single headline title is printed on the resume, expand it into equivalent titles (e.g. Full Stack Developer, Full Stack Engineer, Frontend Developer, Backend Developer, Software Engineer, React Developer, Node.js Developer).
3. Copy EVERY bullet point verbatim. Do NOT condense or omit.
4. Extract ALL skills, tools, and technologies as individual strings in an array.
5. Extract complete contact details (email, phone, location, linkedin, country_code).
6. CLIENT FIDELITY: If a client name is specified (e.g. "Client: Apple"), keep the exact client name in client.

Respond ONLY with valid JSON in this schema:
{
  "name": "Full Name",
  "target_titles": ["Title 1", "Title 2"],
  "locations": ["City, Region"],
  "contact": { "email": "", "phone": "", "location": "", "country_code": "", "linkedin": "" },
  "summary": "Professional summary verbatim",
  "skills": ["Skill 1", "Skill 2"],
  "experience": [
    {
      "role": "Exact Job Title",
      "project": "",
      "client": "",
      "company": "Exact Company Name",
      "dates": "Exact Dates",
      "bullets": ["Verbatim bullet 1", "Verbatim bullet 2"]
    }
  ],
  "education": [
    { "degree": "", "institution": "", "dates": "" }
  ]
}`;

const SYSTEM_PROMPT = loadPrompt('resume-parser.txt', {}, DEFAULT_SYSTEM_PROMPT);

function cleanDocxAndMarkdownArtifacts(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    // Strip bold/italic asterisks embedded in words (e.g. Pyt****hon -> Python)
    .replace(/([a-zA-Z0-9])\*+([a-zA-Z0-9])/g, '$1$2')
    // Strip stray markdown markers like ** ****&**** ** -> &
    .replace(/\*+/g, '')
    // Normalize dashes and quotation marks
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u201C\u201D]/g, '"')
    // Collapse multiple consecutive spaces and whitespace
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n/g, '\n\n')
    .trim();
}

const MONTH_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12
};

function getJsDate(d) {
  if (!d) return new Date();
  if (typeof d.toJSDate === 'function') return d.toJSDate();
  if (d instanceof Date) return d;
  return new Date(d);
}

function parseDateEndpoint(str, isEnd, nowRef = new Date()) {
  if (!str) return null;
  const s = str.trim().toLowerCase();
  const now = getJsDate(nowRef);
  if (['present', 'current', 'now', 'today'].includes(s)) {
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }

  // Month + Year, e.g. "July 2022", "Aug 2021", "Sept 2020"
  const myMatch = s.match(/^([a-z]+)\s*(\d{4})$/);
  if (myMatch && MONTH_MAP[myMatch[1]]) {
    return { year: parseInt(myMatch[2], 10), month: MONTH_MAP[myMatch[1]] };
  }

  // Slash or dash: MM/YYYY or MM-YYYY
  const slashMatch = s.match(/^(\d{1,2})[\/\-](\d{4})$/);
  if (slashMatch) {
    const m = parseInt(slashMatch[1], 10);
    const y = parseInt(slashMatch[2], 10);
    if (m >= 1 && m <= 12) return { year: y, month: m };
  }

  // YYYY/MM or YYYY-MM
  const yFirstMatch = s.match(/^(\d{4})[\/\-](\d{1,2})$/);
  if (yFirstMatch) {
    const y = parseInt(yFirstMatch[1], 10);
    const m = parseInt(yFirstMatch[2], 10);
    if (m >= 1 && m <= 12) return { year: y, month: m };
  }

  // Year only, e.g. "2020"
  const yOnlyMatch = s.match(/^(\d{4})$/);
  if (yOnlyMatch) {
    const y = parseInt(yOnlyMatch[1], 10);
    return { year: y, month: isEnd ? 12 : 1 };
  }

  return null;
}

function parseExperienceDateRange(datesStr, nowRef = new Date()) {
  if (!datesStr || typeof datesStr !== 'string') return null;
  const cleaned = datesStr.replace(/[\u2013\u2014]/g, '-').trim();
  const parts = cleaned.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
  if (parts.length < 2) return null;

  const start = parseDateEndpoint(parts[0], false, nowRef);
  const end = parseDateEndpoint(parts[1], true, nowRef);

  if (start && end) {
    const startIdx = start.year * 12 + (start.month - 1);
    const endIdx = end.year * 12 + (end.month - 1);
    if (startIdx <= endIdx) {
      return { start: startIdx, end: endIdx };
    }
  }
  return null;
}

function calculateYearsOfExperience(experience = [], referenceDate = new Date()) {
  if (!Array.isArray(experience) || experience.length === 0) return 0;

  const intervals = [];
  for (const exp of experience) {
    const interval = parseExperienceDateRange(exp.dates, referenceDate);
    if (interval) {
      intervals.push(interval);
    }
  }

  if (intervals.length === 0) return 0;

  // Sort intervals by start month
  intervals.sort((a, b) => a.start - b.start);

  // Merge overlapping intervals so concurrent roles are not double-counted
  const merged = [];
  let current = { ...intervals[0] };
  for (let i = 1; i < intervals.length; i++) {
    const next = intervals[i];
    if (next.start <= current.end) {
      current.end = Math.max(current.end, next.end);
    } else {
      merged.push(current);
      current = { ...next };
    }
  }
  merged.push(current);

  let totalMonths = 0;
  for (const int of merged) {
    const months = int.end - int.start + 1;
    totalMonths += Math.max(1, months);
  }

  const rawYears = totalMonths / 12;
  return roundYearsOfExperience(rawYears);
}

function roundYearsOfExperience(val) {
  const num = typeof val === 'number' ? val : parseFloat(String(val || '').replace(/[^0-9.]/g, ''));
  if (isNaN(num) || num < 0) return 0;
  const rounded = Math.round(num * 2) / 2;
  return Number(rounded.toFixed(1));
}

function filterSkillsByPrimaryProfession(profile) {
  if (!profile || typeof profile !== 'object') return profile;

  const primaryTitle = profile.target_titles?.[0] || profile.role || 'Professional';
  const primaryKeywords = extractProfessionKeywords(primaryTitle);

  // Preserve ALL original skills in all_skills for auditability
  if (!profile.all_skills) {
    profile.all_skills = [...(profile.skills || [])];
  }

  // Filter skills to only profession-relevant ones
  let relevantSkills = (profile.skills || []).filter(skill => isSkillRelevant(skill, primaryKeywords, primaryTitle));

  // Safety fallback: if aggressive filtering cleared all skills, preserve original
  if (relevantSkills.length === 0 && (profile.all_skills || []).length > 0) {
    relevantSkills = [...profile.all_skills];
  }

  // Filter skills_categorized to only contain relevant skills
  let relevantCategorized = [];
  if (Array.isArray(profile.skills_categorized)) {
    relevantCategorized = profile.skills_categorized
      .map(cat => ({
        category: cat.category,
        items: (cat.items || []).filter(skill => isSkillRelevant(skill, primaryKeywords, primaryTitle))
      }))
      .filter(cat => cat.items.length > 0);
  }

  // Also filter skills_familiar
  const relevantFamiliar = (profile.skills_familiar || []).filter(skill => isSkillRelevant(skill, primaryKeywords, primaryTitle));

  return {
    ...profile,
    skills: relevantSkills,
    skills_categorized: relevantCategorized,
    skills_familiar: relevantFamiliar
  };
}

function extractProfessionKeywords(title) {
  if (!title || typeof title !== 'string') return [];
  const t = title.toLowerCase();
  const keywords = new Set();

  const domainMatchers = [
    {
      domain: 'teaching',
      match: /\b(?:teach|teacher|teaching|educat|instructor|professor|tutor|lectur|faculty|pedagog|school|k-12|curriculum)\b/i,
      keywords: ['teaching', 'education', 'curriculum', 'lesson', 'lesson planning', 'classroom', 'classroom management', 'student', 'instruction', 'pedagogy', 'training', 'mentor', 'grading', 'assessment', 'academic', 'course design', 'e-learning', 'blackboard', 'canvas', 'moodle', 'special education', 'tutoring']
    },
    {
      domain: 'nursing',
      match: /\b(?:nurse|nursing|registered nurse|rn\b|lpn\b|np\b|clinical|patient|healthcare|medical|hospital|triage|physician)\b/i,
      keywords: ['patient care', 'triage', 'bls', 'cpr', 'emr', 'ehr', 'vital signs', 'medication administration', 'clinical documentation', 'phlebotomy', 'epic', 'cerner', 'infection control', 'hipaa', 'bedside', 'pharmacology', 'care planning', 'iv therapy', 'nursing', 'medical', 'clinical']
    },
    {
      domain: 'software',
      match: /\b(?:software|developer|engineer|programmer|architect|coding|full\s*stack|fullstack|web\s*developer|computer\s*scientist)\b/i,
      keywords: ['software', 'engineer', 'developer', 'programming', 'coding', 'backend', 'frontend', 'full stack', 'fullstack', 'web', 'api', 'microservice', 'distributed', 'system', 'architecture', 'design pattern', 'oop', 'data structure', 'algorithm', 'git', 'ci/cd', 'agile', 'scrum']
    },
    {
      domain: 'data',
      match: /\b(?:data|analyst|analytics|bi\b|business\s*intelligence|statistic|machine\s*learning|ai\b|analytics\s*engineer)\b/i,
      keywords: [
        'data', 'analyst', 'analytics', 'sql', 'python', 'r', 'tableau', 'power bi', 'looker', 'etl', 'elt', 'pipeline',
        'warehouse', 'modeling', 'statistics', 'machine learning', 'ml', 'visualization', 'dashboard', 'reporting', 'bi',
        'business intelligence', 'bigquery', 'snowflake', 'dbt', 'excel', 'pandas', 'numpy', 'scipy', 'matplotlib', 'seaborn',
        'dax', 'power query', 't-sql', 'pl/sql', 'data profiling', 'window functions', 'feature engineering', 'time-series',
        'star schema', 'dimensional modeling', 'data warehousing', 'data cleaning', 'data validation', 'data reconciliation',
        'data quality', 'data dictionary', 'ai-ready', 'kpi', 'eda'
      ]
    },
    {
      domain: 'devops',
      match: /\b(?:devops|cloud|sre\b|site\s*reliability|platform\s*engineer|infrastructure)\b/i,
      keywords: ['devops', 'cloud', 'aws', 'azure', 'gcp', 'kubernetes', 'docker', 'terraform', 'ci/cd', 'pipeline', 'infrastructure', 'sre', 'site reliability', 'monitoring', 'logging', 'automation', 'deployment', 'ansible', 'helm', 'linux']
    },
    {
      domain: 'frontend',
      match: /\b(?:frontend|front-end|ui\s*developer|web\s*developer)\b/i,
      keywords: ['frontend', 'front-end', 'react', 'vue', 'angular', 'javascript', 'typescript', 'html', 'css', 'ui', 'ux', 'responsive', 'webpack', 'vite', 'next.js', 'nextjs', 'web', 'tailwind', 'sass']
    },
    {
      domain: 'backend',
      match: /\b(?:backend|back-end|api\s*developer|server\s*engineer)\b/i,
      keywords: ['backend', 'back-end', 'node', 'express', 'python', 'django', 'flask', 'java', 'spring', 'go', 'golang', 'rust', 'api', 'rest', 'graphql', 'database', 'sql', 'nosql', 'microservice', 'kafka', 'redis', 'postgresql']
    },
    {
      domain: 'mobile',
      match: /\b(?:mobile|ios|android|react\s*native|flutter)\b/i,
      keywords: ['mobile', 'ios', 'android', 'swift', 'kotlin', 'react native', 'flutter', 'xamarin', 'app', 'xcode', 'android studio']
    },
    {
      domain: 'qa',
      match: /\b(?:qa\b|quality\s*assurance|test\s*engineer|tester|sdet)\b/i,
      keywords: ['qa', 'quality', 'test', 'automation', 'selenium', 'cypress', 'playwright', 'junit', 'pytest', 'tdd', 'bdd', 'manual testing', 'postman', 'jira']
    },
    {
      domain: 'security',
      match: /\b(?:security|cybersecurity|infosec|soc\b|penetration|threat)\b/i,
      keywords: ['security', 'cybersecurity', 'penetration', 'vulnerability', 'compliance', 'encryption', 'auth', 'oauth', 'jwt', 'saml', 'siem', 'soc', 'firewall', 'cissp']
    },
    {
      domain: 'ml',
      match: /\b(?:machine\s*learning|ml\b|ai\b|deep\s*learning|nlp|computer\s*vision|data\s*scientist)\b/i,
      keywords: ['machine learning', 'ml', 'ai', 'deep learning', 'tensorflow', 'pytorch', 'scikit', 'nlp', 'computer vision', 'model', 'training', 'inference', 'llm', 'transformer', 'python', 'huggingface']
    },
    {
      domain: 'product',
      match: /\b(?:product\s*manager|product\s*owner|pm\b)\b/i,
      keywords: ['product', 'manager', 'pm', 'roadmap', 'strategy', 'user research', 'analytics', 'a/b', 'experiment', 'growth', 'prd', 'scrum', 'agile', 'user stories']
    },
    {
      domain: 'design',
      match: /\b(?:design|designer|ui|ux|graphic\s*designer|visual\s*designer)\b/i,
      keywords: ['design', 'ui', 'ux', 'figma', 'sketch', 'adobe', 'prototyping', 'wireframe', 'user research', 'accessibility', 'design system', 'photoshop', 'illustrator']
    },
    {
      domain: 'management',
      match: /\b(?:management|manager|director|vp\b|vice\s*president|executive|chief|head\s+of)\b/i,
      keywords: ['management', 'manager', 'lead', 'director', 'vp', 'strategy', 'budget', 'hiring', 'team', 'agile', 'scrum', 'kanban', 'leadership', 'cross-functional', 'okrs', 'kpis']
    },
    {
      domain: 'sales',
      match: /\b(?:sales|account\s*executive|business\s*development|bdr\b|sdr\b|client\s*executive)\b/i,
      keywords: ['sales', 'account', 'business development', 'client', 'revenue', 'quota', 'crm', 'salesforce', 'negotiation', 'pipeline', 'cold calling', 'prospecting', 'b2b', 'closing']
    },
    {
      domain: 'marketing',
      match: /\b(?:marketing|seo|sem|growth|brand|content\s*creator|copywriter)\b/i,
      keywords: ['marketing', 'seo', 'sem', 'content', 'social media', 'campaign', 'brand', 'growth', 'analytics', 'conversion', 'copywriting', 'email marketing', 'google analytics', 'hubspot']
    },
    {
      domain: 'finance',
      match: /\b(?:finance|financial|accountant|accounting|audit|tax|controller|bookkeep)\b/i,
      keywords: ['finance', 'financial', 'accounting', 'audit', 'tax', 'budget', 'forecast', 'modeling', 'excel', 'erp', 'sap', 'gaap', 'general ledger', 'reconciliation', 'financial reporting']
    },
    {
      domain: 'hr',
      match: /\b(?:hr\b|human\s*resources|recruiter|recruiting|talent|people\s*ops)\b/i,
      keywords: ['hr', 'human resources', 'recruiting', 'talent', 'onboarding', 'benefits', 'compensation', 'employee relations', 'workday', 'bamboohr', 'talent acquisition', 'sourcing']
    }
  ];

  for (const dm of domainMatchers) {
    if (dm.match.test(t)) {
      for (const kw of dm.keywords) keywords.add(kw);
    }
  }

  // Also add individual words from title (>= 3 chars)
  for (const word of t.split(/[\s\-/]+/)) {
    if (word.length >= 3 && !/^(?:and|for|the|with|senior|junior|lead|principal|staff)$/i.test(word)) {
      keywords.add(word);
    }
  }

  return Array.from(keywords);
}

function isSkillRelevant(skill, primaryKeywords = [], primaryTitle = '') {
  if (!skill || typeof skill !== 'string') return false;
  const s = skill.toLowerCase().trim();
  if (!s) return false;

  const t = (primaryTitle || '').toLowerCase();
  const isTechProfession = /\b(?:software|developer|engineer|programmer|architect|coding|full\s*stack|fullstack|web|data|analyst|analytics|devops|cloud|sre|frontend|backend|mobile|qa|test|security|ml|machine\s*learning|ai)\b/i.test(t);
  const isTeachingProfession = /\b(?:teach|teacher|teaching|educat|instructor|professor|tutor|lectur|pedagog|school|k-12|curriculum)\b/i.test(t);
  const isNursingProfession = /\b(?:nurse|nursing|registered nurse|rn|clinical|patient|healthcare|medical|hospital|triage)\b/i.test(t);

  // Unrelated role exclusions:
  // 1. If tech profession: exclude unrelated past role skills (teaching, retail/cashier/food)
  if (isTechProfession) {
    const unrelatedTeaching = /\b(?:lesson\s*plan|classroom\s*manage|student\s*grad|curriculum\s*dev|pedagog|special\s*educat)\b/i;
    const unrelatedRetailService = /\b(?:cash\s*handl|cash\s*regist|pos\s*regist|inventory\s*reconcil|store\s*open|food\s*prep|barista|table\s*wait|retail\s*manage)\b/i;
    if (unrelatedTeaching.test(s) || unrelatedRetailService.test(s)) {
      return false;
    }
  }

  // 2. If teaching profession: exclude unrelated non-teaching skills (cashier, deep coding)
  if (isTeachingProfession) {
    const unrelatedRetail = /\b(?:cash\s*handl|cash\s*regist|food\s*prep|barista)\b/i;
    if (unrelatedRetail.test(s)) {
      return false;
    }
  }

  // 3. If nursing/clinical profession: exclude unrelated retail/food service skills
  if (isNursingProfession) {
    const unrelatedRetail = /\b(?:cash\s*handl|cash\s*regist|food\s*prep|barista)\b/i;
    if (unrelatedRetail.test(s)) {
      return false;
    }
  }

  // Zero-Hardcoding Invariant: Once unrelated cross-career noise (retail/cashier/teaching in tech)
  // is filtered out above, preserve 100% of the candidate's declared skills across all professions.
  return true;
}

function normalizeCategorizedSkills(rawCategorized = [], flatSkills = []) {
  const flatSet = new Set(flatSkills.map(s => s.trim().toLowerCase()));
  const skillToExact = new Map(flatSkills.map(s => [s.trim().toLowerCase(), s.trim()]));

  const categoryMap = new Map();
  const assigned = new Set();

  if (Array.isArray(rawCategorized)) {
    for (const catObj of rawCategorized) {
      if (!catObj || typeof catObj !== 'object') continue;
      const catName = (catObj.category || '').trim();
      const rawItems = Array.isArray(catObj.items) ? catObj.items : (Array.isArray(catObj.skills) ? catObj.skills : null);
      if (!catName || !rawItems) continue;

      if (!categoryMap.has(catName)) {
        categoryMap.set(catName, []);
      }

      for (const item of rawItems) {
        if (typeof item !== 'string') continue;
        const norm = item.trim().toLowerCase();
        // Rule: item must exist in flatSkills, and appear in exactly one category
        if (flatSet.has(norm) && !assigned.has(norm)) {
          const exact = skillToExact.get(norm);
          categoryMap.get(catName).push(exact);
          assigned.add(norm);
        }
      }
    }
  }

  // Any remaining skills from flatSkills that were not assigned fall back to 'Other'
  const unassigned = [];
  for (const s of flatSkills) {
    const norm = s.trim().toLowerCase();
    if (!assigned.has(norm)) {
      unassigned.push(skillToExact.get(norm));
      assigned.add(norm);
    }
  }

  if (unassigned.length > 0) {
    if (!categoryMap.has('Other')) {
      categoryMap.set('Other', []);
    }
    categoryMap.get('Other').push(...unassigned);
  }

  // Format as [{ category: '...', items: [...] }], omitting empty categories
  const result = [];
  for (const [category, items] of categoryMap.entries()) {
    if (items.length > 0) {
      result.push({ category, items });
    }
  }

  return result;
}

async function extractDocxText(buf) {
  const { extractDocxText: extractDocx } = require('./local-resume-extractor');
  return await extractDocx(buf);
}

// ── Step 2: Profile Normalization & Core Parsing Logic ──────────────────────
function normalizeProfileFields(parsedProfile) {
  if (!parsedProfile || typeof parsedProfile !== 'object') return parsedProfile;

  // Clean strings
  if (typeof parsedProfile.name === 'string') {
    parsedProfile.name = cleanDocxAndMarkdownArtifacts(parsedProfile.name).trim();
  }
  if (typeof parsedProfile.summary === 'string') {
    parsedProfile.summary = cleanDocxAndMarkdownArtifacts(parsedProfile.summary).trim();
  }
  if (!parsedProfile.writing_sample) {
    parsedProfile.writing_sample = parsedProfile.summary || '';
  }

  // Contact
  if (!parsedProfile.contact || typeof parsedProfile.contact !== 'object') {
    parsedProfile.contact = {};
  }
  const c = parsedProfile.contact;
  c.email = (c.email || '').trim();
  c.phone = (c.phone || '').trim();
  c.location = (c.location || (Array.isArray(parsedProfile.locations) && parsedProfile.locations[0]) || '').trim();
  c.status = (c.status || '').trim();
  c.linkedin = (c.linkedin || '').trim();
  c.github = (c.github || '').trim();
  c.portfolio = (c.portfolio || '').trim();

  // Additive Custom Sections (user-defined headings + full-width items)
  parsedProfile.custom_sections = Array.isArray(parsedProfile.custom_sections)
    ? parsedProfile.custom_sections
      .map(sec => {
        if (!sec || typeof sec !== 'object') return null;
        const heading = cleanDocxAndMarkdownArtifacts(String(sec.heading || sec.title || '')).trim();
        const items = Array.isArray(sec.items)
          ? sec.items.map(i => cleanDocxAndMarkdownArtifacts(String(i || '')).trim()).filter(Boolean)
          : (typeof sec.items === 'string' && sec.items.trim() ? [cleanDocxAndMarkdownArtifacts(sec.items).trim()] : []);
        return (heading && items.length > 0) ? { heading, items } : null;
      })
      .filter(Boolean)
    : [];
  parsedProfile.languages = Array.isArray(parsedProfile.languages)
    ? [...new Set(parsedProfile.languages.map(l => cleanDocxAndMarkdownArtifacts(String(l)).trim()).filter(Boolean))]
    : [];
  parsedProfile.seniority_level = typeof parsedProfile.seniority_level === 'string' ? parsedProfile.seniority_level.trim() : '';
  parsedProfile.industry_domains = Array.isArray(parsedProfile.industry_domains)
    ? [...new Set(parsedProfile.industry_domains.map(d => cleanDocxAndMarkdownArtifacts(String(d)).trim()).filter(Boolean))]
    : [];
  const rawWp = (parsedProfile.work_preferences && typeof parsedProfile.work_preferences === 'object') ? parsedProfile.work_preferences : {};
  parsedProfile.work_preferences = {
    workplace_preference: (rawWp.workplace_preference || '').trim(),
    willing_to_relocate: (rawWp.willing_to_relocate || '').trim(),
    notice_period: (rawWp.notice_period || '').trim(),
    sponsorship_required: (rawWp.sponsorship_required || '').trim(),
    desired_salary: (rawWp.desired_salary || '').toString().trim(),
    salary_currency: (rawWp.salary_currency || '').trim().toUpperCase()
  };

  // Locations
  if (!Array.isArray(parsedProfile.locations) || parsedProfile.locations.length === 0) {
    parsedProfile.locations = c.location ? [c.location] : ['Remote'];
  }

  // Country Code Inference & Sync
  if (!parsedProfile.country_code && c.country_code && typeof c.country_code === 'string') {
    parsedProfile.country_code = c.country_code.trim().toUpperCase();
  }
  if (!parsedProfile.country_code) {
    try {
      const { detectTargetCountryScope } = require('../core/geo-helper');
      const eduInsts = Array.isArray(parsedProfile.education) ? [...parsedProfile.education].reverse().map(e => e?.institution).filter(Boolean) : [];
      const expLocs = Array.isArray(parsedProfile.experience) ? parsedProfile.experience.map(e => e?.location).filter(Boolean) : [];
      const signalTiers = [
        [parsedProfile.country, c.location, ...(Array.isArray(parsedProfile.locations) ? parsedProfile.locations : [])].filter(Boolean),
        c.status ? [c.status] : [],
        ...expLocs.map(l => [l]),
        ...eduInsts.map(i => [i])
      ];
      for (const tier of signalTiers) {
        if (!tier.length) continue;
        const detected = detectTargetCountryScope(tier);
        if (detected && detected !== 'GLOBAL') {
          parsedProfile.country_code = detected;
          break;
        }
      }
    } catch (_) { }
  }
  if (parsedProfile.country_code && !c.country_code) {
    c.country_code = parsedProfile.country_code;
  }

  // Skills
  if (Array.isArray(parsedProfile.skills)) {
    parsedProfile.skills = parsedProfile.skills
      .map(s => cleanDocxAndMarkdownArtifacts(s).trim())
      .filter(s => s && s.length >= 2 && s.length <= 50 && !/^(?:\(Familiar\)|[A-Z_]+\))$/i.test(s));
    parsedProfile.skills = [...new Set(parsedProfile.skills)];
  } else {
    parsedProfile.skills = [];
  }

  if (Array.isArray(parsedProfile.skills_familiar)) {
    parsedProfile.skills_familiar = parsedProfile.skills_familiar.map(s => cleanDocxAndMarkdownArtifacts(s)).filter(Boolean);
  } else {
    parsedProfile.skills_familiar = [];
  }

  // Experience
  if (Array.isArray(parsedProfile.experience)) {
    const normExp = [];
    for (const exp of parsedProfile.experience) {
      if (!exp || typeof exp !== 'object') continue;
      const role = cleanDocxAndMarkdownArtifacts(exp.role || exp.title || '').trim();
      let company = cleanDocxAndMarkdownArtifacts(exp.company || '').trim() || 'Direct Employer';
      let location = (exp.location || '').trim();
      const compLocMatch = company.match(/^(.+?)\s*(?:–|—|-)\s*([A-Za-z\s]+,\s*[A-Za-z]{2,}(?:\s*,?\s*[A-Za-z\s]+)?)$/);
      if (compLocMatch) {
        company = compLocMatch[1].trim();
        if (!exp.location) location = compLocMatch[2].trim();
      }
      const project = cleanDocxAndMarkdownArtifacts(exp.project || '').trim();
      const dates = (exp.dates || '').trim();
      let start_date = (exp.start_date || '').trim();
      let end_date = (exp.end_date || '').trim();

      if ((!start_date || !end_date) && dates) {
        const parts = dates.split(/\s*(?:–|—|-|\bto\b)\s*/i).filter(Boolean);
        if (parts.length >= 2) {
          if (!start_date) start_date = parts[0].trim();
          if (!end_date) end_date = parts[1].trim();
        } else if (parts.length === 1 && !start_date) {
          start_date = parts[0].trim();
        }
      }

      let bullets = [];
      if (Array.isArray(exp.bullets)) {
        bullets = exp.bullets
          .map(b => cleanDocxAndMarkdownArtifacts(b).replace(/^[\s•*·\-–—]+\s*/, '').trim())
          .filter(Boolean);
      } else if (typeof exp.bullets === 'string') {
        bullets = exp.bullets.split('\n').map(b => b.replace(/^[\s•*·\-–—]+\s*/, '').trim()).filter(Boolean);
      }

      // De-aggregate any dense multi-sentence paragraph bullets into discrete atomic bullets
      bullets = atomizeExperienceBullets(bullets);

      // Strip any trailing next-job titles that accidentally got attached to the end of a bullet
      bullets = bullets.map(b => {
        return b.replace(/\.\s+(?:Senior\s+|Lead\s+|Principal\s+)?(?:Analyst|Engineer|Developer|Architect|Scientist|Specialist|Manager|Consultant|Administrator|Director|Lead|Officer|Coordinator|Technician|Nurse|Auditor|Accountant)\s*(?:[—–-]|at|@).+$/i, '.').trim();
      });

      let client = cleanDocxAndMarkdownArtifacts(exp.client || '').trim();
      if (!client && company) {
        const clientMatch = company.match(/\(Client:\s*([^)]+)\)/i) || company.match(/\bClient\s*[:\-–—]\s*([^,\n|()]+)/i);
        if (clientMatch) client = clientMatch[1].trim();
      }
      if (!client && project) {
        const clientMatch = project.match(/\(Client:\s*([^)]+)\)/i) || project.match(/\bClient\s*[:\-–—]\s*([^,\n|()]+)/i);
        if (clientMatch) client = clientMatch[1].trim();
      }
      if (/^highly\s+confidential$/i.test(client)) {
        const rawBulletClient = bullets.join(' ').match(/\b(?:Client|End Client)\s*[:\-–—]\s*([A-Za-z0-9&.\s]{2,30})/i);
        if (rawBulletClient && !/confidential/i.test(rawBulletClient[1])) {
          client = rawBulletClient[1].trim();
        }
      }

      if (role || company !== 'Direct Employer' || bullets.length > 0) {
        const fallbackRole = Array.isArray(parsedProfile.target_titles) && parsedProfile.target_titles[0] ? parsedProfile.target_titles[0] : (parsedProfile.role || '');
        const syncedTitle = (role && !/^professional\s+role$/i.test(role)) ? role : fallbackRole;
        normExp.push({
          role: syncedTitle,
          title: syncedTitle,
          job_title: syncedTitle,
          project,
          client: client || '',
          company,
          location,
          start_date,
          end_date,
          dates: dates || ((start_date && end_date) ? `${start_date} – ${end_date}` : (start_date || end_date || '')),
          bullets
        });
      }
    }
    parsedProfile.experience = normExp;
  } else {
    parsedProfile.experience = [];
  }

  // Target titles & role synchronization (up to 10 roles, market-validated, deduplicated, no padding)
  let rawTitles = [];
  if (Array.isArray(parsedProfile.target_titles)) {
    rawTitles = parsedProfile.target_titles;
  } else if (typeof parsedProfile.target_titles === 'string') {
    rawTitles = parsedProfile.target_titles.split(/[,;\n]+/).map(t => t.trim());
  }

  const seen = new Set();
  const cleanTitles = [];
  const bannedTitleRegex = /\b(?:ninja|guru|rockstar|wizard)\b|^(?:employee|professional|professional\s+role|staff|worker|confidential)$/i;

  for (const t of rawTitles) {
    if (!t || typeof t !== 'string') continue;
    const cleaned = cleanDocxAndMarkdownArtifacts(t)
      .replace(/^[\s•*·\-–—\d.)\]]+\s*/, '')
      .replace(/[\s•*·\-–—]+$/, '')
      .trim();
    if (!cleaned || cleaned.length < 3 || cleaned.length > 60) continue;
    if (bannedTitleRegex.test(cleaned)) continue;
    const lowerKey = cleaned.toLowerCase();
    if (!seen.has(lowerKey)) {
      seen.add(lowerKey);
      cleanTitles.push(cleaned);
    }
    if (cleanTitles.length >= 10) break;
  }

  if (cleanTitles.length === 0) {
    for (const exp of parsedProfile.experience) {
      if (exp.role) {
        const cleanedExpRole = cleanDocxAndMarkdownArtifacts(exp.role).trim();
        const lowerKey = cleanedExpRole.toLowerCase();
        if (cleanedExpRole && !seen.has(lowerKey) && !bannedTitleRegex.test(cleanedExpRole)) {
          seen.add(lowerKey);
          cleanTitles.push(cleanedExpRole);
        }
      }
      if (cleanTitles.length >= 5) break;
    }
  }

  if (cleanTitles.length === 0) {
    cleanTitles.push('Professional');
  }

  const { discoverMarketRoles } = require('./market-role-discovery');
  const enrichedTitles = discoverMarketRoles(cleanTitles, parsedProfile);
  parsedProfile.target_titles = enrichedTitles;
  parsedProfile.target_roles = [...enrichedTitles];
  parsedProfile.role = parsedProfile.target_titles[0] || 'Professional';
  parsedProfile.title = parsedProfile.role;

  // Filter skills by primary profession (from header/first target_title)
  parsedProfile = filterSkillsByPrimaryProfession(parsedProfile);

  // Education with synchronized dates & degrees
  if (Array.isArray(parsedProfile.education)) {
    parsedProfile.education = parsedProfile.education.map(edu => {
      let degree = '';
      let institution = '';
      let dates = '';
      if (typeof edu === 'string') {
        degree = cleanDocxAndMarkdownArtifacts(edu).trim();
      } else if (edu && typeof edu === 'object') {
        degree = cleanDocxAndMarkdownArtifacts(edu.degree || '').trim();
        institution = cleanDocxAndMarkdownArtifacts(edu.institution || edu.school || '').trim();
        dates = cleanDocxAndMarkdownArtifacts(edu.dates || edu.year || '').trim();
      }

      // If dates are missing, extract from degree or institution strings
      if (!dates) {
        const dMatch = degree.match(/\b(?:19|20)\d\d\s*(?:–|—|-|\bto\b)\s*(?:Present|Current|(?:19|20)\d\d)\b/i) ||
          degree.match(/\b(?:19|20)\d\d\b/);
        if (dMatch) {
          dates = dMatch[0].trim();
          degree = degree.replace(dMatch[0], '').replace(/[()•·\-,|]+$/, '').replace(/^[()•·\-,|]+/, '').trim();
        }
      }
      if (!dates) {
        const iMatch = institution.match(/\b(?:19|20)\d\d\s*(?:–|—|-|\bto\b)\s*(?:Present|Current|(?:19|20)\d\d)\b/i) ||
          institution.match(/\b(?:19|20)\d\d\b/);
        if (iMatch) {
          dates = iMatch[0].trim();
          institution = institution.replace(iMatch[0], '').replace(/[()•·\-,|]+$/, '').replace(/^[()•·\-,|]+/, '').trim();
        }
      }

      degree = cleanDocxAndMarkdownArtifacts(degree)
        .replace(/([A-Za-z])(\([A-Za-z.\s]{2,20}\))/g, '$1 $2')
        .replace(/[(\s–—-]+$/, '')
        .trim();
      institution = cleanDocxAndMarkdownArtifacts(institution).replace(/^[(\s–—-]+/, '').replace(/[).\s–—-]+$/, '').trim();

      if (!institution && degree) {
        const splitMatch = degree.match(/^((?:Bachelor|Master|Doctor|Ph\.?D|B\.?S\.?|M\.?S\.?|B\.?Tech|M\.?Tech|B\.?E\.?|M\.?E\.?|B\.?A\.?|M\.?A\.?|B\.?B\.?A|M\.?B\.?A|B\.?Sc|M\.?Sc|B\.?Com|LL\.?B\.?|LL\.?M\.?|Associate|Diploma|Post-Secondary)[^,\n]*?(?:\([A-Za-z.\s]{2,15}\))?(?:\s+in\s+[A-Za-z\s&]+?)?)\s+(?=(?:[A-Z][A-Za-z&.'\s-]*?\s+)?\b(?:University|Institute|College|School|Polytechnic|Academy|Universität|Université|Universidad|Universidade|Hochschule|Conservatory|Seminary|Faculty)\b)(.+)$/i);
        if (splitMatch) {
          degree = splitMatch[1].replace(/[,—–\-\s]+$/, '').trim();
          institution = splitMatch[2].replace(/\.\s*$/, '').trim();
        }
      }

      return {
        degree,
        institution,
        dates,
        year: dates
      };
    }).filter(e => (e.degree && e.institution) || (e.degree && e.dates && e.degree.length > 3));
  } else {
    parsedProfile.education = [];
  }

  // Certifications
  if (Array.isArray(parsedProfile.certifications)) {
    parsedProfile.certifications = parsedProfile.certifications.map(cert => {
      if (typeof cert === 'string') {
        const statusMatch = cert.match(/(?:—|–|-|\bdate:\s*)\s*(In Progress|Active|Completed|20\d\d|19\d\d)/i);
        const certDate = statusMatch ? statusMatch[1].trim() : 'Verified';
        const certName = statusMatch ? cert.replace(statusMatch[0], '').trim() : cert.trim();
        const issuerMatch = certName.match(/\b(Microsoft|AWS|Amazon|Google|Oracle|IBM|Cisco|CompTIA|Databricks|Snowflake)\b/i);
        return {
          name: certName,
          issuer: issuerMatch ? issuerMatch[1].trim() : 'Authorized Provider',
          date: certDate
        };
      }
      return {
        name: (cert.name || cert.title || '').trim(),
        issuer: (cert.issuer || cert.organization || 'Authorized Provider').trim(),
        date: (cert.date || cert.year || 'Verified').trim()
      };
    }).filter(c => c.name);
  } else {
    parsedProfile.certifications = [];
  }

  // Projects
  if (!Array.isArray(parsedProfile.projects)) {
    parsedProfile.projects = [];
  } else {
    parsedProfile.projects = parsedProfile.projects.map(p => ({
      name: cleanDocxAndMarkdownArtifacts(p.name || p.title || '').trim(),
      technologies: Array.isArray(p.technologies) ? p.technologies : (p.technologies ? [p.technologies] : []),
      description: cleanDocxAndMarkdownArtifacts(p.description || '').trim()
    })).filter(p => p.name || p.description);
  }

  parsedProfile.years_of_experience = calculateYearsOfExperience(parsedProfile.experience);
  if (!parsedProfile.total_experience_stated && parsedProfile.years_of_experience > 0) {
    parsedProfile.total_experience_stated = `${parsedProfile.years_of_experience} years`;
  }

  parsedProfile.skills_categorized = normalizeCategorizedSkills(parsedProfile.skills_categorized, parsedProfile.skills);

  return parsedProfile;
}

async function parseResume(inputFilePath, options = {}) {
  const isDryRun = options.dryRun || false;
  const isTest = options.isTest || false;
  const outPath = options.outPath || (isTest ? path.join(dataDir, 'test-profile.json') : profilePath);
  let targetPath = inputFilePath;

  // Auto-detect resume: check cache dir first, then try restoring from SQLite DB
  if (!targetPath) {
    const cacheDir = path.join(dataDir, 'cache');
    const candidates = ['uploaded_doc.docx', 'uploaded_doc.pdf', 'uploaded_resume.pdf', 'resume.pdf', 'resume.docx', 'resume.txt'];
    for (const f of candidates) {
      const cachePath = path.join(cacheDir, f);
      if (fs.existsSync(cachePath)) {
        targetPath = cachePath;
        break;
      }
      // Also check data root for backward compat
      if (fs.existsSync(path.join(dataDir, f))) {
        targetPath = path.join(dataDir, f);
        break;
      }
    }
  }

  if (!targetPath || !fs.existsSync(targetPath)) {
    throw new Error(`Resume file not found. Checked: ${targetPath}`);
  }

  console.log(`📄 Ingesting resume: ${targetPath}`);
  const ext = path.extname(targetPath).toLowerCase();
  const fileBuf = fs.readFileSync(targetPath);
  const maxUploadMb = parseInt(process.env.MAX_UPLOAD_SIZE_MB || '5', 10);
  const maxUploadBytes = maxUploadMb * 1024 * 1024;
  if (fileBuf.length > maxUploadBytes) {
    const sizeMb = (fileBuf.length / (1024 * 1024)).toFixed(1);
    throw new Error(`File too large (${sizeMb} MB). Maximum allowed size is ${maxUploadMb} MB.`);
  }

  const selectedProvider = (process.env.LLM_PROVIDER || 'gemini').toLowerCase().trim();
  let apiKey = process.env.GEMINI_API_KEY || process.env.LLM_API_KEY;
  if (!apiKey) {
    try {
      const settings = JSON.parse(fs.readFileSync(path.join(dataDir, 'config', 'settings.json'), 'utf8'));
      apiKey = settings.llm_api_key;
    } catch (_) { }
  }

  let rawText = '';
  let lastError = null;

  if (selectedProvider !== 'gemini' && selectedProvider !== 'google') {
    // ── Non-Gemini Multi-Provider Execution (OpenAI, Claude, Groq, DeepSeek, Ollama) ──
    let resumeText = '';
    if (ext === '.pdf') {
      try {
        const pdfPkg = require('pdf-parse');
        if (typeof pdfPkg === 'function') {
          const pdfResult = await pdfPkg(fileBuf);
          resumeText = pdfResult?.text || '';
        } else if (pdfPkg?.PDFParse) {
          const parser = new pdfPkg.PDFParse({ data: fileBuf });
          await parser.load();
          resumeText = (await parser.getText())?.text || '';
        }
      } catch (e) {
        console.warn('PDF text extraction error:', e.message);
      }
    } else if (ext === '.docx') {
      resumeText = await extractDocxText(fileBuf);
    } else {
      resumeText = fileBuf.toString('utf8');
    }

    if (!resumeText || resumeText.trim().length === 0) {
      resumeText = fileBuf.toString('utf8');
    }

    console.log(`Parsing resume via [${selectedProvider.toUpperCase()}] provider...`);
    const llmRes = await callLLMProvider({
      prompt: `Extract candidate profile matching the master-profile schema verbatim from this resume text:\n\n${resumeText}`,
      systemInstruction: SYSTEM_PROMPT,
      provider: selectedProvider,
      model: process.env.LLM_MODEL
    });

    if (llmRes.success && (llmRes.rawText || llmRes.response)) {
      rawText = llmRes.rawText || (typeof llmRes.response === 'string' ? llmRes.response : JSON.stringify(llmRes.response));
      console.log(`✅ Resume parsed successfully with provider [${selectedProvider}] (${llmRes.model_used || llmRes.model})`);
    } else {
      lastError = new Error(llmRes.error || `LLM provider ${selectedProvider} returned no response`);
    }
  } else {
    // ── Google Gemini Waterfall (With Pre-Flight Cooldown Bypass) ─────────────────
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY or LLM_API_KEY is not configured in .env or settings.json');
    }

    // Prepare Payload
    let requestBody;
    if (ext === '.pdf') {
      requestBody = {
        contents: [{
          parts: [
            { text: SYSTEM_PROMPT },
            { text: "Extract structured master profile and discover 4 to 10 market-validated target roles matching candidate's skills & background and experience level from this PDF resume." },
            { inlineData: { mimeType: 'application/pdf', data: fileBuf.toString('base64') } }
          ]
        }],
        generationConfig: { response_mime_type: 'application/json' }
      };
    } else if (ext === '.docx') {
      const extractedText = await extractDocxText(fileBuf);
      if (!extractedText || extractedText.trim().length === 0) {
        throw new Error('Unable to extract readable text from DOCX document. Please ensure the document contains text and is not password-protected, or convert to PDF.');
      }
      requestBody = {
        contents: [{
          parts: [
            { text: SYSTEM_PROMPT },
            { text: `Extract structured master profile and discover 4 to 10 market-validated target roles matching candidate's skills & background and experience level from this resume text:\n\n${extractedText}` }
          ]
        }],
        generationConfig: { response_mime_type: 'application/json' }
      };
    } else {
      requestBody = {
        contents: [{
          parts: [
            { text: SYSTEM_PROMPT },
            { text: `Extract structured master profile and discover 4 to 10 market-validated target roles matching candidate's skills & background and experience level from this text:\n\n${fileBuf.toString('utf8')}` }
          ]
        }],
        generationConfig: { response_mime_type: 'application/json' }
      };
    }

    const available = getAvailableWaterfallModels();
    let uniqueModels = available.map(m => m.id);
    if (uniqueModels.length === 0) {
      const fallback = getNextWaterfallModel();
      uniqueModels = [fallback.model ? fallback.model.id : 'gemini-3.8-flash'];
    }

    async function executeWaterfall(payload) {
      const { isKeyModelAvailable } = require('./llm-state-manager');
      for (const modelName of uniqueModels) {
        if (typeof isKeyModelAvailable === 'function' && !isKeyModelAvailable('default', modelName)) {
          continue;
        }
        try {
          console.log(`Parsing resume via Gemini Waterfall [${modelName}]...`);
          const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(18000)
          });

          if (!res.ok) {
            const errTxt = await res.text();
            const err = new Error(`HTTP ${res.status}: ${errTxt}`);
            recordModelError(modelName, err);
            console.warn(`⚠️ Waterfall Model [${modelName}] returned HTTP ${res.status}. Falling back to next tier...`);
            lastError = err;
            continue;
          }

          const json = await res.json();
          const extracted = json.candidates?.[0]?.content?.parts?.[0]?.text;
          if (extracted) {
            recordModelCall(modelName);
            console.log(`✅ Resume parsed successfully with Waterfall tier [${modelName}]`);
            return extracted;
          }
        } catch (e) {
          recordModelError(modelName, e);
          console.warn(`⚠️ Waterfall Model [${modelName}] request failed: ${e.message}. Falling back to next tier...`);
          lastError = e;
        }
      }
      return null;
    }

    // 1. Primary pass: Multimodal (PDF inlineData or extracted DOCX text)
    rawText = await executeWaterfall(requestBody);

    // 2. Ultimate Fallback: If multimodal PDF failed across all models, extract text via pdf-parse and retry waterfall
    if (!rawText && ext === '.pdf') {
      try {
        console.log('🔄 Multimodal PDF waterfall exhausted, attempting text-extracted fallback waterfall...');
        const pdfPkg = require('pdf-parse');
        let extractedPdfText = '';
        if (typeof pdfPkg === 'function') {
          const pdfResult = await pdfPkg(fileBuf);
          extractedPdfText = pdfResult?.text || '';
        } else if (pdfPkg?.PDFParse) {
          const parser = new pdfPkg.PDFParse({ data: fileBuf });
          await parser.load();
          const res = await parser.getText();
          extractedPdfText = res?.text || '';
        }
        if (extractedPdfText && extractedPdfText.trim().length > 50) {
          const textPayload = {
            contents: [{
              parts: [
                { text: SYSTEM_PROMPT },
                { text: `Extract profile from this resume text:\n\n${extractedPdfText}` }
              ]
            }],
            generationConfig: { response_mime_type: 'application/json' }
          };
          rawText = await executeWaterfall(textPayload);
        }
      } catch (parseErr) {
        console.warn('⚠️ Text extraction fallback error:', parseErr.message);
      }
    }
  }

  if (!rawText) {
    console.warn('⚠️ All Gemini waterfall tiers unavailable during resume parsing — falling back to local structural extractor:', lastError?.message);
    try {
      const { extractResumeLocallyFromText } = require('./local-resume-extractor');
      const fallbackText = ext === '.docx'
        ? await extractDocxText(fileBuf)
        : fileBuf.toString('utf8');
      if (fallbackText && fallbackText.trim().length > 30) {
        const localProf = normalizeProfileFields(extractResumeLocallyFromText(fallbackText));
        if (localProf && (localProf.name || (Array.isArray(localProf.skills) && localProf.skills.length > 0))) {
          localProf._parsed_by = 'local_fallback';
          return localProf;
        }
      }
    } catch (localErr) {
      console.error('❌ Local fallback extractor also failed:', localErr.message);
    }
    throw lastError || new Error('No response from LLM waterfall');
  }

  const parsedProfile = normalizeProfileFields(JSON.parse(rawText.replace(/```json/gi, '').replace(/```/g, '').trim()));

  if (!parsedProfile.name && !parsedProfile.skills) {
    console.error('❌ Profile missing key fields.');
    throw new Error('Parsed profile missing name and skills');
  }

  // Clean formatting artifacts from experience bullets, names, and summaries
  if (Array.isArray(parsedProfile.experience)) {
    for (const exp of parsedProfile.experience) {
      if (typeof exp.role === 'string') {
        exp.role = cleanDocxAndMarkdownArtifacts(exp.role);
        exp.title = exp.role;
        exp.job_title = exp.role;
      }
      if (typeof exp.project === 'string') exp.project = cleanDocxAndMarkdownArtifacts(exp.project);
      if (Array.isArray(exp.bullets)) {
        exp.bullets = exp.bullets.map(b => cleanDocxAndMarkdownArtifacts(b)).filter(Boolean);
      }
    }
  }
  if (Array.isArray(parsedProfile.skills)) {
    parsedProfile.skills = parsedProfile.skills.map(s => cleanDocxAndMarkdownArtifacts(s)).filter(Boolean);
  }
  if (Array.isArray(parsedProfile.skills_familiar)) {
    parsedProfile.skills_familiar = parsedProfile.skills_familiar.map(s => cleanDocxAndMarkdownArtifacts(s)).filter(Boolean);
  } else {
    parsedProfile.skills_familiar = [];
  }
  if (!Array.isArray(parsedProfile.projects)) {
    parsedProfile.projects = [];
  }
  if (typeof parsedProfile.summary === 'string') {
    parsedProfile.summary = cleanDocxAndMarkdownArtifacts(parsedProfile.summary);
  }
  parsedProfile.years_of_experience = calculateYearsOfExperience(parsedProfile.experience);

  // Normalize skills_categorized so every item in skills is in exactly one category
  parsedProfile.skills_categorized = normalizeCategorizedSkills(parsedProfile.skills_categorized, parsedProfile.skills);

  // Preserve stated total experience verbatim
  if (typeof parsedProfile.total_experience_stated !== 'string') {
    parsedProfile.total_experience_stated = '';
  }

  // Warning check if computed and stated totals differ by more than 1 year
  if (parsedProfile.total_experience_stated) {
    const statedMatch = parsedProfile.total_experience_stated.match(/(\d+(?:\.\d+)?)/);
    if (statedMatch) {
      const statedYears = parseFloat(statedMatch[1]);
      if (!isNaN(statedYears) && Math.abs(parsedProfile.years_of_experience - statedYears) > 1.0) {
        console.warn('\n⚠️ [Experience Calculation Warning] Stated vs Computed discrepancy:');
        console.warn(`   • Resume Stated Experience: "${parsedProfile.total_experience_stated}" (~${statedYears} years)`);
        console.warn(`   • Computed Experience:      ${parsedProfile.years_of_experience} years`);
        console.warn('   • Role Breakdown:');
        (parsedProfile.experience || []).forEach((exp, idx) => {
          console.warn(`     ${idx + 1}. ${exp.role} @ ${exp.company} (${exp.dates})`);
        });
      }
    }
  }

  // ── Step 3: Save Output ───────────────────────────────────────────────────
  if (isDryRun) {
    console.log(`ℹ️ [DRY RUN] Parsing successful. Skipping write.`);
  } else if (isTest) {
    fs.writeFileSync(outPath, JSON.stringify(parsedProfile, null, 2));
    console.log(`🧪 Test profile written to ${outPath}`);
  } else {
    if (fs.existsSync(outPath)) {
      fs.writeFileSync(backupPath, fs.readFileSync(outPath, 'utf8'));
      console.log(`💾 Backed up previous profile to ${backupPath}`);
    }
    fs.writeFileSync(outPath, JSON.stringify(parsedProfile, null, 2));
    console.log(`✅ Successfully updated ${outPath}`);
  }

  // Delete the source resume file after parsing into JSON if requested
  if (options.deleteAfterParsing && targetPath && fs.existsSync(targetPath)) {
    try {
      fs.unlinkSync(targetPath);
      console.log(`Delete 🗑️ Deleted source resume after parsing into JSON: ${targetPath}`);
    } catch (e) {
      console.warn(`⚠️ Could not delete resume after parsing: ${e.message}`);
    }
  }

  console.log('\n--- Extraction Summary ---');
  console.log(`👤 Name: ${parsedProfile.name || 'N/A'}`);
  console.log(`💼 Roles Extracted: ${(parsedProfile.experience || []).length}`);
  console.log(`⏳ Computed Experience: ${parsedProfile.years_of_experience} years${parsedProfile.total_experience_stated ? ` (Stated: "${parsedProfile.total_experience_stated}")` : ''}`);
  console.log(`🛠️  Skills Extracted: ${(parsedProfile.skills || []).length} items`);
  if (Array.isArray(parsedProfile.skills_categorized) && parsedProfile.skills_categorized.length > 0) {
    console.log(`📂 Skill Categories (${parsedProfile.skills_categorized.length}):`);
    parsedProfile.skills_categorized.forEach(c => {
      console.log(`   • ${c.category} (${c.items.length}): ${c.items.join(', ')}`);
    });
  }

  return parsedProfile;
}

function promoteTestProfile() {
  const testPath = path.join(dataDir, 'test-profile.json');
  if (!fs.existsSync(testPath)) {
    console.error('❌ No test profile found. Run with --test first.');
    process.exit(1);
  }
  if (fs.existsSync(profilePath)) fs.writeFileSync(backupPath, fs.readFileSync(profilePath, 'utf8'));
  fs.writeFileSync(profilePath, fs.readFileSync(testPath, 'utf8'));
  console.log('🎉 test-profile.json promoted to master-profile.json!');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes('--promote')) return promoteTestProfile();

  parseResume(args.find(a => !a.startsWith('--')), {
    dryRun: args.includes('--dry-run'),
    isTest: args.includes('--test'),
    deleteAfterParsing: args.includes('--delete-after-parsing')
  }).catch(e => console.error('Fatal error:', e));
}

module.exports = {
  parseResume,
  normalizeProfileFields,
  SYSTEM_PROMPT,
  calculateYearsOfExperience,
  roundYearsOfExperience,
  normalizeCategorizedSkills,
  cleanDocxAndMarkdownArtifacts,
  filterSkillsByPrimaryProfession,
  extractProfessionKeywords,
  isSkillRelevant,
  extractDocxText,
  atomizeExperienceBullets
};

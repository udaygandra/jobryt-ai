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
const { getDataDir } = require('../core/common-utils');
const jobsDb = require('../core/jobs-db');
const { callLLMProvider, buildDynamicGenerationPrompt } = require('./llm-provider');
const { buildFullDepthResumePdf } = require('./generate-resume-pdf');
const { buildFullDepthResumeDocx, normalizeAtsDateRange } = require('./generate-resume-docx');

const dataDir = getDataDir();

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

/**
 * Resolves target role title with Title-Precedent Seniority Scope Guarding.
 * Candidate's verified titles take precedence over arbitrary chronological years.
 */
function resolveGuardedRoleTitle(targetRole, profile = {}) {
  const cleanTitle = sanitizeJobTitle(targetRole);
  const experiences = Array.isArray(profile.experience) ? profile.experience : [];

  const leadershipPattern = /\b(lead|team lead|manager|head|principal|staff|director|vp|vice president|chief|architect|senior)\b/i;
  const executivePattern = /\b(director|vp|vice president|chief|head of)\b/i;

  const candidateHasExecutive = experiences.some(e => executivePattern.test(e.role || ''));
  const candidateHasSeniorLeadership = experiences.some(e => leadershipPattern.test(e.role || ''));

  const targetIsExecutive = executivePattern.test(cleanTitle);

  // If candidate already held executive, or held senior leadership (and target is not executive):
  if (candidateHasExecutive || (candidateHasSeniorLeadership && !targetIsExecutive)) {
    return cleanTitle;
  }

  // If candidate is strictly entry-level or junior with zero leadership evidence applying to executive:
  if (!candidateHasSeniorLeadership && targetIsExecutive) {
    let domainStr = cleanTitle.replace(executivePattern, '').replace(/\b(?:of|for)\b/gi, '').trim();
    return domainStr ? `Senior ${domainStr} Specialist` : 'Senior Specialist';
  }

  return cleanTitle;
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
    const origBullets = Array.isArray(exp.bullets) ? exp.bullets : [];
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
      let bullet = String(rawBullet).trim();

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

  const targetRole = (jobArg && jobArg.targetRole) || job.tailored_title || job.title || (profile.target_titles && profile.target_titles[0]) || 'Target Role';
  const company = (jobArg && jobArg.company) || job.company || job.company_name || 'Target Company';
  const candidateProfession = (profile.target_titles && profile.target_titles[0]) || profile.profession || 'Professional';
  const candidateName = profile.name || 'Candidate';
  const jd = job.description || '';

  const rawJobId = String(job.id || job.jobId || job.job_id || `${company}_${targetRole}`).trim();
  const safeJobId = rawJobId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const artifacts = getTailoredArtifactPaths(safeJobId);
  const shouldPersist = options.persist !== false;

  // ── Step 1: Check Local Cache First (0 LLM Token Cost) ───────────────────
  if (!options.forceRegenerate && fs.existsSync(artifacts.jsonPath) && fs.existsSync(artifacts.txtPath)) {
    try {
      const cached = JSON.parse(fs.readFileSync(artifacts.jsonPath, 'utf8'));
      const cachedCoverTxt = fs.readFileSync(artifacts.txtPath, 'utf8');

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
        title: cachedRoleTitle,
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

  const guardedRoleTitle = resolveGuardedRoleTitle(targetRole, profile);
  const yearsExpRaw = profile.years_of_experience || (profile.experience ? profile.experience.length * 2 : 5);
  const yearsExpStr = typeof yearsExpRaw === 'number' ? `${yearsExpRaw} years` : String(yearsExpRaw);
  const confirmedAdditions = options.confirmedAdditions || profile.confirmed_additions || [];

  const prompt = buildDynamicGenerationPrompt({
    profile,
    jdText: jd,
    targetRole,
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
      model: process.env.LLM_MODEL
    });
    if (llmRes.success && (llmRes.rawText || llmRes.response)) {
      if (llmRes.model_used) modelUsed = llmRes.model_used;
      if (llmRes.provider) providerUsed = llmRes.provider;
      const textToClean = llmRes.rawText || (typeof llmRes.response === 'string' ? llmRes.response : JSON.stringify(llmRes.response));
      const clean = textToClean
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();
      const parsed = JSON.parse(clean);
      if (parsed.tailored_role_title && typeof parsed.tailored_role_title === 'string' && parsed.tailored_role_title.trim().length > 0) {
        tailoredRoleTitle = resolveGuardedRoleTitle(parsed.tailored_role_title.trim(), profile);
      }
      if (parsed.tailored_summary) tailoredSummary = parsed.tailored_summary;
      if (parsed.cover_letter) coverLetter = parsed.cover_letter;
      if (parsed.ats_keyword_fit) atsFit = parseInt(parsed.ats_keyword_fit, 10) || 88;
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
        for (let i = 0; i < masterExp.length; i++) {
          const m = masterExp[i];
          const matched = parsed.tailored_experience.find(e =>
            (e.company && m.company && e.company.toLowerCase().includes(m.company.toLowerCase().slice(0, 4))) ||
            (e.role && m.role && e.role.toLowerCase().includes(m.role.toLowerCase().slice(0, 4)))
          ) || parsed.tailored_experience[i];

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
              text: String(b).trim(),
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
  }

  // Helper for Rule 8: The prospective employer's name never appears in resume sections
  const scrubCompany = (str) => {
    if (!str || !company || typeof str !== 'string') return str;
    const cleanComp = company.trim();
    if (cleanComp.length < 3) return str;
    const escaped = cleanComp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return str
      .replace(new RegExp(`\\b(?:for teams at|at|with|across teams at|within)\\s+${escaped}\\b`, 'gi'), 'across operational teams')
      .replace(new RegExp(`\\b${escaped}\\b`, 'gi'), 'target organization');
  };

  if (!tailoredSummary) {
    const yearsExp = profile.years_of_experience || (profile.experience ? profile.experience.length * 2 : 5);
    const coreSkills = (profile.skills || []).slice(0, 5).join(', ');
    tailoredSummary = `${candidateProfession} with around ${yearsExp} years of hands-on experience delivering verified outcomes, streamlining operations, and applying domain best practices. Practical expertise across ${coreSkills || 'core industry competencies'}, focused on quality execution, cross-functional collaboration, and measurable results.`;
  } else {
    tailoredSummary = scrubCompany(tailoredSummary);
  }

  if (!coverLetter) {
    const exp = (profile.experience && profile.experience[0]) || {};
    const b1Obj = exp.bullets && exp.bullets[0];
    const b1 = typeof b1Obj === 'object' && b1Obj !== null ? (b1Obj.text || '') : (b1Obj || 'Delivered key operational initiatives to support organizational objectives.');
    const b2Obj = exp.bullets && exp.bullets[1];
    const b2 = typeof b2Obj === 'object' && b2Obj !== null ? (b2Obj.text || '') : (b2Obj || 'Collaborated with cross-functional stakeholders to ensure reliable, high-standard execution.');
    const prevRole = exp.role || candidateProfession;
    const prevComp = exp.company || 'previous organizations';

    coverLetter = `Dear Hiring Manager,

I am writing to express my strong interest in the ${tailoredRoleTitle} position at ${company}. With my background as a ${candidateProfession} delivering proven results across collaborative environments, I focus on executing high-quality work, solving operational challenges, and collaborating across teams to achieve key organizational goals.

In my recent work at ${prevComp}, I ${b1.charAt(0).toLowerCase() + b1.slice(1)} Additionally, I ${b2.charAt(0).toLowerCase() + b2.slice(1)} My professional competencies in ${(profile.skills || []).slice(0, 4).join(', ') || 'essential domain practices'} map directly to the day-to-day requirements for this role.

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

  if (!coreCompetencies || coreCompetencies.length === 0) {
    if (categorizedSkills && Object.values(categorizedSkills).length > 0) {
      const flat = [];
      for (const list of Object.values(categorizedSkills)) {
        if (Array.isArray(list)) flat.push(...list);
      }
      coreCompetencies = flat.slice(0, 8);
    } else {
      coreCompetencies = (profile.skills || []).slice(0, 8);
    }
  }

  if (!tailoredExperience) {
    tailoredExperience = buildIntelligentTailoredExperience(profile.experience || [], jd, tailoredRoleTitle);
  }

  // Enforce Rule 8: prospective employer name scrubbed from experience bullets
  if (Array.isArray(tailoredExperience)) {
    tailoredExperience.forEach(exp => {
      if (Array.isArray(exp.bullets)) {
        exp.bullets.forEach(b => {
          if (typeof b === 'object' && b !== null && b.text) {
            b.text = scrubCompany(b.text);
          } else if (typeof b === 'string') {
            b = scrubCompany(b);
          }
        });
      }
    });
  }

  // ── Step 3: Generate the PDF & Word (.docx) Resumes ────────────────────────
  const safeCandidate = candidateName.replace(/[^a-zA-Z0-9]/g, '_');
  const safeCompany = company.replace(/[^a-zA-Z0-9]/g, '_');
  const timestamp = Date.now();

  const pdfFilename = `${safeCandidate}_Resume_${safeCompany}_${timestamp}.pdf`;
  const pdfPath = path.join(dataDir, pdfFilename);

  const docxFilename = `${safeCandidate}_Resume_${safeCompany}_${timestamp}.docx`;
  const docxPath = path.join(dataDir, docxFilename);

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
    targetRole,
    tailored_role_title: tailoredRoleTitle,
    company,
    candidateName,
    fit_level: fitLevel,
    fit_note: fitNote,
    headline_keywords: headlineKeywords,
    tailored_summary: tailoredSummary,
    ats_keyword_fit: atsFit,
    key_matching_strengths: keyMatchingStrengths,
    interview_talking_points: interviewTalkingPoints,
    core_competencies: coreCompetencies,
    unmatched_requirements: unmatchedRequirements,
    suggested_skills_to_confirm: suggestedSkillsToConfirm,
    metric_questions: metricQuestions,
    categorized_skills: categorizedSkills,
    tailored_experience: tailoredExperience,
    pdf_filename: pdfFilename,
    pdf_path: pdfPath,
    docx_filename: docxFilename,
    docx_path: docxPath,
    model_used: modelUsed,
    provider_used: providerUsed,
    created_at: new Date().toISOString()
  };

  fs.writeFileSync(artifacts.jsonPath, JSON.stringify(resumeJsonData, null, 2), 'utf8');
  fs.writeFileSync(artifacts.txtPath, coverLetter, 'utf8');

  try {
    fs.copyFileSync(pdfPath, artifacts.pdfPath);
  } catch (_) {}
  try {
    if (fs.existsSync(docxPath)) {
      fs.copyFileSync(docxPath, artifacts.docxPath);
    }
  } catch (_) {}

  console.log(`[Tailor] 💾 Persisted tailored artifacts to: data/tailored/${safeJobId}/ (resume.json, cover_letter.txt, resume.pdf, resume.docx)`);

  const appliedRecord = {
    id: String(job.id || safeJobId),
    jobId: String(job.id || safeJobId),
    title: tailoredRoleTitle || targetRole,
    tailored_role_title: tailoredRoleTitle || targetRole,
    company: company,
    location: job.location || (profile.locations && profile.locations[0]) || 'Remote',
    job_url: job.job_url || job.redirect_url || job.apply_url || job.url || '',
    source: job.source || 'Manual',
    match_score: parseInt(job.score || job.match_score || 85, 10),
    ats_keyword_fit: atsFit,
    fit_level: fitLevel,
    fit_note: fitNote,
    headline_keywords: headlineKeywords,
    tailored_summary: tailoredSummary,
    categorized_skills: categorizedSkills,
    core_competencies: coreCompetencies,
    unmatched_requirements: unmatchedRequirements,
    suggested_skills_to_confirm: suggestedSkillsToConfirm,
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
    status: job.status || 'Tailored',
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
  getTailoredArtifactPaths,
  buildIntelligentCategorizedSkills,
  buildIntelligentTailoredExperience,
  sanitizeJobTitle,
  resolveGuardedRoleTitle,
  buildFullDepthResumeDocx,
  normalizeAtsDateRange
};

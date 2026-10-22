const { test, describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const {
  tailorJobApplication,
  buildIntelligentCategorizedSkills,
  buildIntelligentTailoredExperience
} = require('../scripts/engine/tailor-engine');
const { buildDynamicGenerationPrompt } = require('../scripts/engine/llm-provider');
const { getDataDir } = require('../scripts/core/common-utils');

describe('Phase 63 - Zero-Drop Skill Curation, Acronym/Subset Bridging & Anti-AI Humanized Tailoring Engine', () => {
  const promptPath = path.join(process.cwd(), 'prompts', 'resume-tailoring.txt');

  const mockSahanaProfile = {
    name: 'SAHANA RAO D',
    profession: 'Data Analyst',
    target_titles: ['Data Analyst', 'Senior Data Analyst', 'BI Analyst'],
    skills: [
      'SQL', 'T-SQL', 'Complex Joins (INNER/LEFT/FULL)', 'Window Functions', 'Subqueries', 'Stored Procedures', 'Query Optimization', 'Data Profiling',
      'Power BI', 'DAX', 'Power Query', 'KPI Cards', 'Slicers', 'Drill-downs', 'Row-Level Security', 'Interactive Dashboards', 'Data Visualization', 'Power BI Service', 'Scheduled Refresh', 'Dashboard Sharing & Subscriptions', 'Performance Optimization (Performance Analyzer)',
      'Python', 'Pandas', 'NumPy', 'Matplotlib', 'Seaborn', 'EDA', 'Time-Series Analysis', 'Feature Engineering',
      'Advanced Excel', 'Conditional Formatting',
      'Data Modeling', 'Star Schema', 'Dimensional Modeling', 'ETL/ELT', 'Data Warehousing', 'Data Cleaning', 'Data Validation', 'Data Reconciliation', 'Data Quality', 'Data Dictionary', 'AI-Ready Dataset Preparation',
      'Microsoft SQL Server', 'PostgreSQL', 'Google BigQuery', 'Snowflake (Familiar)', 'Azure Data Factory (Familiar)', 'AWS (Familiar)', 'Git / GitHub', 'Jira', 'Agile / Scrum', 'Power Automate', 'Microsoft Office Suite'
    ],
    skills_categorized: [
      {
        category: 'SQL & Querying',
        items: ['SQL', 'T-SQL', 'Complex Joins (INNER/LEFT/FULL)', 'Subqueries', 'Stored Procedures', 'Query Optimization', 'Data Profiling']
      },
      {
        category: 'BI & Visualization',
        items: ['Power BI', 'DAX', 'Power Query', 'KPI Cards', 'Slicers', 'Drill-downs', 'Row-Level Security', 'Interactive Dashboards', 'Data Visualization', 'Power BI Service', 'Scheduled Refresh', 'Dashboard Sharing & Subscriptions', 'Performance Optimization (Performance Analyzer)']
      },
      {
        category: 'Programming',
        items: ['Python', 'Pandas', 'NumPy', 'Matplotlib', 'Seaborn', 'EDA', 'Time-Series Analysis', 'Feature Engineering']
      },
      {
        category: 'Excel & Reporting',
        items: ['Advanced Excel', 'Conditional Formatting']
      },
      {
        category: 'Data Management',
        items: ['Data Modeling', 'Star Schema', 'Dimensional Modeling', 'ETL/ELT', 'Data Warehousing', 'Data Cleaning', 'Data Validation', 'Data Reconciliation', 'Data Quality', 'Data Dictionary', 'AI-Ready Dataset Preparation']
      },
      {
        category: 'Databases & Cloud',
        items: ['Microsoft SQL Server', 'PostgreSQL', 'Google BigQuery', 'Snowflake (Familiar)', 'Azure Data Factory (Familiar)', 'AWS (Familiar)']
      },
      {
        category: 'Tools & Workflow',
        items: ['Git / GitHub', 'Jira', 'Agile / Scrum', 'Power Automate', 'Microsoft Office Suite']
      },
      {
        category: 'Other',
        items: ['Window Functions']
      }
    ],
    experience: [
      {
        role: 'Data Analyst II',
        company: 'Wipro',
        dates: 'Sep 2025 – Present',
        bullets: [
          'Created reusable DAX measures and performed data reconciliation between SQL outputs and Power BI reports.',
          'Designed a star schema separating market fact data from a location-based weather dimension table, improving model maintainability.',
          'Developed 3 interactive Power BI dashboards using Power Query, DAX measures, KPI cards, and comparative visualizations.',
          'Wrote complex SQL queries using CTEs, window functions (LAG, ROW_NUMBER), and multi-table joins reducing preparation time by 8 hours per week.',
          'Conducted exploratory data analysis using Python (Pandas, Matplotlib, Seaborn) identifying 20-30% midday price dips.'
        ]
      },
      {
        role: 'Data Analyst',
        company: 'Wipro',
        dates: 'Jan 2024 – Aug 2025',
        bullets: [
          'Built DAX measures for the AML-facing Power BI dashboard with row-level security scoping analysts to their assigned queue.',
          'Served as the Data Analyst on Fraud Analytics, validating data quality from event ingestion through AML-facing reporting.',
          'Profiled login and transaction event logs streamed via GCP Pub/Sub, documenting message structure and volume.',
          'Monitored Pub/Sub subscriber health including lag, schema drift, duplicate and dropped messages using SQL detection queries.',
          'Wrote BigQuery/SQL data-quality checks as part of a recurring curation review cycle.'
        ]
      },
      {
        role: 'Data Analyst',
        company: 'Wipro',
        dates: 'Oct 2021 – Dec 2023',
        bullets: [
          'Built Power BI visualizations presenting quality distributions and motility patterns for healthcare stakeholders.',
          'Performed exploratory data analysis using Python (Pandas, Matplotlib) to examine quality-score distributions and outliers.',
          'Partnered with a fertility clinic on a sperm-quality classification initiative analyzing structured data for clinical stakeholders.',
          'Quantified the cost of the existing manual microscope-based grading process and documented variation between observers.'
        ]
      }
    ]
  };

  it('1. Prompt Contract: Section II, IV & VI mandate Zero-Drop Skills, Acronym Alignment, and Anti-AI Style Guide', () => {
    assert(fs.existsSync(promptPath), 'prompts/resume-tailoring.txt must exist');
    const promptText = fs.readFileSync(promptPath, 'utf8');

    // Zero-drop 100% skill preservation
    assert(promptText.includes('keep every skill from <profile>'), 'Must preserve every skill from profile');
    assert(promptText.includes('core_competencies'), 'Must include core_competencies');

    // Acronym and subset skill bridging
    assert(promptText.includes('Dual-term acronyms on first use only'), 'Must declare dual-term acronyms rule');
    assert(promptText.includes('Subset bridging:'), 'Must declare subset bridging rule');
    assert(promptText.includes('Anti-Money Laundering (AML)'), 'Must include dual-term AML example');

    // Anti-AI Humanized Style Guide
    assert(promptText.includes('Avoid these stock phrases'), 'Must define Anti-AI Humanized Style Guide');
    assert(promptText.includes('spearhead'), 'Must ban spearhead');
    assert(promptText.includes('orchestrate'), 'Must ban orchestrate');
    assert(promptText.includes('testament'), 'Must ban testament');
    assert(promptText.includes('delve'), 'Must ban delve');
    assert(promptText.includes('Preferred verbs when accurate:'), 'Must mandate natural engineering verbs');

    // Retain Phase 51, 60, and 62 backwards compatibility
    assert(promptText.includes('Priority 1'));
    assert(promptText.includes('Extract, Transform, Load (ETL)'));
    assert(promptText.includes('strong verb + what you did + how or with what + result'));
    assert(promptText.includes('EMPLOYMENT FACTS ARE LOCKED'));
    assert(promptText.includes('"tailored_role_title"'));
    assert(promptText.includes('"categorized_skills"'));
    assert(promptText.includes('"tailored_experience"'));
    assert(promptText.includes('Do not reformat dates'));
  });

  it('2. Zero-Drop Skills: 100% of candidate verified skills preserved across all categories (53/53)', () => {
    const klickJD = `
      Senior Data Solutions Consultant - Klick Health / Klick Group.
      Expertise in Snowflake data warehousing, ETL pipelines, Python data processing, and healthcare analytics.
    `;

    const result = buildIntelligentCategorizedSkills(
      mockSahanaProfile.skills,
      klickJD,
      'Senior Data Solutions Consultant',
      mockSahanaProfile
    );

    assert(result && typeof result === 'object', 'Must return categorized skills object');

    // Count all skills across all returned categories
    let totalSkillsCount = 0;
    const allExtractedSkills = [];
    for (const [catName, skills] of Object.entries(result)) {
      assert(Array.isArray(skills), `Category ${catName} must contain skills array`);
      totalSkillsCount += skills.length;
      allExtractedSkills.push(...skills);
    }

    // Verify all 53 skills are preserved without a single skill dropped
    assert.strictEqual(totalSkillsCount, 53, `Expected all 53 skills preserved, got ${totalSkillsCount}`);
    
    // Verify specific skills that were previously dropped are intact
    assert(allExtractedSkills.includes('Google BigQuery'), 'BigQuery must be preserved');
    assert(allExtractedSkills.includes('PostgreSQL'), 'PostgreSQL must be preserved');
    assert(allExtractedSkills.includes('Snowflake (Familiar)'), 'Snowflake must be preserved');
    assert(allExtractedSkills.includes('AWS (Familiar)'), 'AWS must be preserved');
    assert(allExtractedSkills.includes('Azure Data Factory (Familiar)'), 'ADF must be preserved');
    assert(allExtractedSkills.includes('Pandas'), 'Pandas must be preserved');
    assert(allExtractedSkills.includes('NumPy'), 'NumPy must be preserved');
  });

  it('3. Category Elevation & In-Category Front-Loading: Ranks relevant categories & matching skills first', () => {
    const klickJD = `
      Senior Data Solutions Consultant - Klick Health.
      Requires Snowflake, Google BigQuery, ETL data warehousing, and Python analytics for healthcare solutions.
    `;

    const klickResult = buildIntelligentCategorizedSkills(
      mockSahanaProfile.skills,
      klickJD,
      'Senior Data Solutions Consultant',
      mockSahanaProfile
    );

    const klickCategories = Object.keys(klickResult);
    // Databases & Cloud or Data Management must be elevated above Excel & Reporting
    const dbIndex = klickCategories.indexOf('Databases & Cloud');
    const excelIndex = klickCategories.indexOf('Excel & Reporting');
    assert(dbIndex < excelIndex, 'Databases & Cloud must rank ahead of Excel & Reporting for Data Solutions role');

    // In Databases & Cloud, Snowflake and BigQuery must be front-loaded
    const dbSkills = klickResult['Databases & Cloud'];
    const topDb = dbSkills.slice(0, 3).map(s => s.toLowerCase());
    assert(
      topDb.some(s => s.includes('snowflake') || s.includes('bigquery')),
      `Snowflake or BigQuery should be front-loaded in Databases & Cloud. Got: ${dbSkills.slice(0, 3).join(', ')}`
    );

    // Now test Galent Power BI Scenario
    const galentJD = `
      Business Object Power BI Consultant - Galent.
      Requires deep Power BI dashboarding, DAX expressions, and interactive KPI visualizations.
    `;

    const galentResult = buildIntelligentCategorizedSkills(
      mockSahanaProfile.skills,
      galentJD,
      'Business Object Power BI Consultant',
      mockSahanaProfile
    );

    const galentCategories = Object.keys(galentResult);
    // BI & Visualization must be ranked #1
    assert.strictEqual(galentCategories[0], 'BI & Visualization', 'BI & Visualization must be elevated to first category');
    
    // Power BI and DAX must be front-loaded inside BI & Visualization
    const biSkills = galentResult['BI & Visualization'];
    assert(biSkills[0].toLowerCase().includes('power bi') || biSkills[1].toLowerCase().includes('power bi'));
  });

  it('4. Acronym Expansion & Subset Skill Bridging: Expands acronyms and surfaces component skills in bullets', () => {
    const jdWithFullTerms = `
      Senior Consultant:
      Must have background in Anti-Money Laundering regulatory reporting,
      Common Table Expressions in SQL, Extract, Transform, Load pipelines,
      event streaming architecture, and data wrangling in Python.
    `;

    const tailoredExp = buildIntelligentTailoredExperience(
      mockSahanaProfile.experience,
      jdWithFullTerms,
      'Senior Consultant'
    );

    assert(Array.isArray(tailoredExp) && tailoredExp.length > 0);
    const allBullets = tailoredExp.flatMap(e => e.bullets);

    // Verify AML expansion to Anti-Money Laundering (AML)
    const amlBullet = allBullets.find(b => b.includes('Anti-Money Laundering (AML)'));
    assert(amlBullet, 'Expected bullet with Anti-Money Laundering (AML)');

    // Verify data wrangling subset bridging
    const wranglingBullet = allBullets.find(b => b.toLowerCase().includes('data wrangling'));
    assert(wranglingBullet, 'Expected bullet to bridge subset skill "data wrangling"');

    // Verify event streaming subset bridging
    const streamingBullet = allBullets.find(b => b.toLowerCase().includes('event streaming'));
    assert(streamingBullet, 'Expected bullet to bridge subset skill "event streaming"');
  });

  it('5. Anti-AI Humanized Voice: Verifies zero robotic AI clichés in summary, cover letter & bullets', () => {
    const bannedAITropes = [
      /\bspearhead\b/i,
      /\bspearheaded\b/i,
      /\borchestrate\b/i,
      /\borchestrated\b/i,
      /\bleverage\b/i,
      /\btestament\b/i,
      /\bdelve\b/i,
      /\btapestry\b/i,
      /\bbeacon\b/i,
      /\bseamlessly\b/i,
      /\bvital\b/i,
      /\bin today's fast-paced/i,
      /\bdriving measurable value\b/i
    ];

    // Test fallback experience bullets
    const tailoredExp = buildIntelligentTailoredExperience(
      mockSahanaProfile.experience,
      'Senior Data Solutions Consultant',
      'Senior Data Solutions Consultant'
    );
    const bullets = tailoredExp.flatMap(e => e.bullets);

    for (const bullet of bullets) {
      for (const regex of bannedAITropes) {
        assert(!regex.test(bullet), `Bullet must not contain AI cliché ${regex}. Found in: "${bullet}"`);
      }
    }
  });

  it('6. Full Pipeline E2E Tailoring: Preserves 53 skills, authentic timeline, and generates valid PDF', async () => {
    const testJobId = `test_phase63_e2e_${Date.now()}`;
    const mockJob = {
      id: testJobId,
      title: 'Senior Data Solutions Consultant',
      company: 'Klick Health',
      location: 'Toronto, ON',
      description: 'Senior Data Solutions Consultant with Snowflake, BigQuery, and Healthcare analytics experience.'
    };

    const result = await tailorJobApplication({
      job: mockJob,
      profile: mockSahanaProfile,
      shouldPersist: false,
      forceRegenerate: true
    });

    assert(result, 'Result must be returned');
    assert.strictEqual(result.title, 'Senior Data Solutions Consultant', 'Role title must match');
    assert(result.categorized_skills, 'Result must include categorized skills');
    
    // Check that skills count in result matches full profile (53 skills)
    const totalSkills = Object.values(result.categorized_skills).reduce((acc, list) => acc + list.length, 0);
    assert.strictEqual(totalSkills, 53, `Full pipeline must preserve all 53 skills without dropping any. Got ${totalSkills}`);

    // Check that experience has authentic roles and employers
    assert.strictEqual(result.tailored_experience[0].company, 'Wipro');
    assert.strictEqual(result.tailored_experience[0].dates, 'Sep 2025 – Present');

    // Check that PDF was written to disk
    assert(result.pdf_path && fs.existsSync(result.pdf_path), 'PDF file must exist');

    // Clean up
    try { fs.unlinkSync(result.pdf_path); } catch (_) {}
    try { fs.rmSync(path.join(process.cwd(), 'data', 'tailored', testJobId), { recursive: true, force: true }); } catch (_) {}
  });
});

const { test, describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { buildDynamicGenerationPrompt } = require('../scripts/engine/llm-provider');
const {
  tailorJobApplication,
  buildIntelligentCategorizedSkills,
  buildIntelligentTailoredExperience
} = require('../scripts/engine/tailor-engine');
const { buildFullDepthResumePdf } = require('../scripts/engine/generate-resume-pdf');
const { getDataDir } = require('../scripts/core/common-utils');

describe('Phase 62 - Top-Tier Tailoring Engine & Dynamic Header Architecture', () => {
  const promptPath = path.join(process.cwd(), 'prompts', 'resume-tailoring.txt');

  it('1. Prompt Contract: Section VI requires tailored_role_title, categorized_skills, and tailored_experience', () => {
    assert(fs.existsSync(promptPath), 'prompts/resume-tailoring.txt must exist');
    const promptText = fs.readFileSync(promptPath, 'utf8');

    // Phase 62 Output Schema additions
    assert(promptText.includes('"tailored_role_title"'), 'Schema must specify tailored_role_title');
    assert(promptText.includes('"categorized_skills"'), 'Schema must specify categorized_skills');
    assert(promptText.includes('"tailored_experience"'), 'Schema must specify tailored_experience');
    assert(promptText.includes('EMPLOYMENT FACTS ARE LOCKED'), 'Must enforce authentic employment timeline preservation');
    assert(promptText.includes('Priority 1'), 'Must include Priority 1 critical requirements');
    assert(promptText.includes('Priority 2'), 'Must include Priority 2 important qualifications');
    assert(promptText.includes('Priority 3'), 'Must include Priority 3 nice-to-haves');
    assert(promptText.includes('Extract, Transform, Load (ETL)'), 'Must include dual-term ETL example');
    assert(promptText.includes('Anti-Money Laundering (AML)'), 'Must include dual-term AML example');
    assert(promptText.includes('strong verb + what you did + how or with what + result'), 'Must define action-verb formula');
  });

  it('2. Dynamic Resume Title Architecture: PDF generator prints targetRole instead of static master profile title', async () => {
    const pdfPath = path.join(getDataDir(), `test_dynamic_title_${Date.now()}.pdf`);
    const mockProfile = {
      name: 'Taylor Swift',
      email: 'taylor@example.com',
      phone: '555-0199',
      location: 'New York, NY',
      profession: 'Senior Analyst',
      target_titles: ['DATA ANALYST'], // Master default title
      skills: ['Python', 'SQL', 'Snowflake', 'Tableau'],
      experience: [
        {
          role: 'Lead Consultant',
          company: 'Acme Data Corp',
          dates: '2020 - Present',
          bullets: ['Architected Snowflake pipelines increasing processing throughput by 45%.']
        }
      ]
    };

    // Generate with specific targetRole: "Senior Data Solutions Consultant"
    const targetRole = 'Senior Data Solutions Consultant';
    await buildFullDepthResumePdf({
      profile: mockProfile,
      targetRole,
      companyName: 'Klick Group',
      tailoredSummary: 'Proven data solutions consultant specializing in enterprise data architecture and healthcare omnichannel analytics.',
      categorizedSkills: {
        'Technical Skills': ['Snowflake', 'Python', 'SQL'],
        'Tools & Platforms': ['Tableau']
      },
      tailoredExperience: mockProfile.experience,
      outputPath: pdfPath
    });

    assert(fs.existsSync(pdfPath), 'PDF file must be generated on disk');
    const stats = fs.statSync(pdfPath);
    assert(stats.size > 1000, 'PDF file must be non-trivial (>1KB)');

    // Verify in generate-resume-pdf.js source that header uses targetRole dynamically
    const genScript = fs.readFileSync(path.join(process.cwd(), 'scripts', 'engine', 'generate-resume-pdf.js'), 'utf8');
    assert(
      genScript.includes("targetRole !== 'Target Role'") && genScript.includes("? targetRole"),
      'generate-resume-pdf.js must dynamically prioritize targetRole over profile.target_titles[0]'
    );

    // Clean up
    try { fs.unlinkSync(pdfPath); } catch (_) {}
  });

  it('3. Intelligent Keyword Scoring: Klick Scenario prioritizes Snowflake, Python, and ETL over generic skills', () => {
    const rawSkills = [
      'Customer Support',
      'Excel',
      'Snowflake',
      'Retail Operations',
      'Python',
      'Power BI',
      'Tableau',
      'SQL',
      'Data Warehousing',
      'ETL Pipelines',
      'dbt'
    ];

    const klickJD = `
      Senior Data Solutions Consultant - Klick Health / Klick Group.
      Seeking an expert in Snowflake data warehousing, ETL pipelines, Python data processing,
      and omnichannel health solutions consulting. Will design enterprise data architectures
      and work with dbt and SQL models.
    `;

    const curated = buildIntelligentCategorizedSkills(rawSkills, klickJD, 'Senior Data Solutions Consultant');
    assert(curated && typeof curated === 'object', 'Must return categorized skills object');
    assert(Array.isArray(curated['Core Competencies']), 'Must contain Core Competencies');

    const topSkills = curated['Core Competencies'];
    // Top skills must feature JD keywords
    const lowerTop = topSkills.map(s => s.toLowerCase());
    assert(lowerTop.includes('snowflake'), 'Top skills must include Snowflake');
    assert(lowerTop.includes('python'), 'Top skills must include Python');
    assert(lowerTop.includes('sql') || lowerTop.includes('etl pipelines') || lowerTop.includes('data warehousing'), 'Top skills must include ETL/SQL/Warehousing');
    // Retail/Customer Support should NOT be in the top technical skills
    assert(!lowerTop.slice(0, 4).includes('retail operations'), 'Retail Operations should not be at the very top');
  });

  it('4. Intelligent Keyword Scoring: Galent Power BI Scenario prioritizes Power BI and DAX', () => {
    const rawSkills = [
      'Python',
      'Snowflake',
      'Power BI',
      'DAX',
      'SAP BusinessObjects',
      'SQL',
      'Excel',
      'Docker',
      'Kubernetes'
    ];

    const galentJD = `
      Business Object Power BI Consultant - Galent.
      We require a consultant with deep expertise in Power BI dashboard design, complex DAX calculations,
      SAP BusinessObjects migration, and enterprise SQL data models.
    `;

    const curated = buildIntelligentCategorizedSkills(rawSkills, galentJD, 'Business Object Power BI Consultant');
    const topSkills = curated['Core Competencies'].map(s => s.toLowerCase());

    assert(topSkills.includes('power bi'), 'Top skills must prioritize Power BI');
    assert(topSkills.includes('dax'), 'Top skills must prioritize DAX');
    assert(topSkills.includes('sap businessobjects'), 'Top skills must prioritize SAP BusinessObjects');
  });

  it('5. Intelligent Experience Tailoring: Prioritizes relevant impact bullets while preserving employment truth', () => {
    const masterExperience = [
      {
        role: 'Data Analyst',
        company: 'Vanguard Health',
        dates: '2021 - Present',
        bullets: [
          'Answered weekly ad-hoc reporting tickets for branch operations.',
          'Built end-to-end Snowflake & Python ETL pipelines reducing data latency by 60%.',
          'Documented internal Confluence wikis and updated team onboarding documents.',
          'Partnered with healthcare stakeholders to deploy predictive patient outreach models generating $1.2M in value.'
        ]
      }
    ];

    const klickJD = 'Senior Data Solutions Consultant: Snowflake, Python pipelines, healthcare analytics stakeholder management.';

    const tailoredExp = buildIntelligentTailoredExperience(masterExperience, klickJD, 'Senior Data Solutions Consultant');
    assert.strictEqual(tailoredExp.length, 1, 'Experience length must remain preserved');
    assert.strictEqual(tailoredExp[0].role, 'Data Analyst', 'Role must remain authentic');
    assert.strictEqual(tailoredExp[0].company, 'Vanguard Health', 'Company must remain authentic');
    assert.strictEqual(tailoredExp[0].dates, '2021 - Present', 'Dates must remain authentic');

    const bullets = tailoredExp[0].bullets;
    assert(bullets.length >= 3, 'Must retain high-impact bullets');
    // The Snowflake/Python bullet or Healthcare bullet should be sorted ahead of wiki documentation
    const firstBullet = bullets[0].toLowerCase();
    assert(
      firstBullet.includes('snowflake') || firstBullet.includes('healthcare') || firstBullet.includes('pipeline'),
      `Highest scoring bullet should be prioritized first. Got: "${bullets[0]}"`
    );
  });

  it('6. Full Pipeline Tailoring: tailorJobApplication returns differentiated role title, categorized skills, and experience', async () => {
    const mockJob = {
      id: 'test_phase62_klick_99',
      title: 'Senior Data Solutions Consultant',
      company: 'Klick Health',
      location: 'Toronto, ON',
      description: 'Senior Data Solutions Consultant with Snowflake, Python, and Healthcare analytics experience.'
    };

    const mockProfile = {
      name: 'Jordan Belfort',
      profession: 'Data Professional',
      target_titles: ['DATA ANALYST'], // Master default title
      skills: ['Python', 'SQL', 'Snowflake', 'Power BI', 'Excel'],
      experience: [
        {
          role: 'Data Specialist',
          company: 'OmniCorp',
          dates: '2022 - Present',
          bullets: ['Engineered scalable data architectures with Snowflake & Python.']
        }
      ]
    };

    const result = await tailorJobApplication({
      job: mockJob,
      profile: mockProfile,
      shouldPersist: false
    });

    assert(result, 'Result must be returned');
    assert.strictEqual(result.title, 'Senior Data Solutions Consultant', 'Result title must reflect applied target role');
    assert.strictEqual(result.tailored_role_title, 'Senior Data Solutions Consultant', 'Result tailored_role_title must match');
    assert(result.categorized_skills, 'Result must include categorized_skills');
    assert(result.tailored_experience && result.tailored_experience.length > 0, 'Result must include tailored_experience');
    assert(result.pdf_path && fs.existsSync(result.pdf_path), 'Result PDF must exist');

    // Clean up test PDF
    try { fs.unlinkSync(result.pdf_path); } catch (_) {}
  });
});

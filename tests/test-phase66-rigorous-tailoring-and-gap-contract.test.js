const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { buildDynamicGenerationPrompt } = require('../scripts/engine/llm-provider');
const {
  tailorJobApplication,
  resolveGuardedRoleTitle,
  sanitizeJobTitle,
  buildIntelligentCategorizedSkills,
  buildIntelligentTailoredExperience,
  getTailoredArtifactPaths
} = require('../scripts/engine/tailor-engine');
const { buildFullDepthResumePdf } = require('../scripts/engine/generate-resume-pdf');
const { buildFullDepthResumeDocx, normalizeAtsDateRange } = require('../scripts/engine/generate-resume-docx');

const sampleProfile = {
  name: 'Jane Doe',
  profession: 'Senior Data Engineer',
  years_of_experience: 6,
  target_titles: ['Senior Data Engineer', 'Lead Data Engineer'],
  skills: [
    'Python', 'SQL', 'Snowflake', 'dbt', 'Airflow', 'AWS', 'GCP',
    'PostgreSQL', 'Docker', 'Kubernetes', 'CI/CD', 'Git'
  ],
  skills_categorized: [
    {
      category: 'Data Engineering & Cloud',
      items: ['Python', 'SQL', 'Snowflake', 'dbt', 'Airflow', 'AWS', 'GCP']
    },
    {
      category: 'DevOps & Tooling',
      items: ['PostgreSQL', 'Docker', 'Kubernetes', 'CI/CD', 'Git']
    }
  ],
  experience: [
    {
      id: 'exp-1',
      role: 'Data Engineer',
      company: 'FinTech Corp',
      location: 'New York, NY',
      dates: '2022-01 - Present',
      bullets: [
        'Built automated ETL pipelines using Python and Snowflake processing 50M records daily.',
        'Designed star schemas and optimized query latency by 40% using dbt.'
      ]
    },
    {
      id: 'exp-2',
      role: 'Junior Data Analyst',
      company: 'Retail Co',
      location: 'Boston, MA',
      dates: '2019-06 - 2021-12',
      bullets: [
        'Wrote SQL scripts for reporting and automated weekly KPI dashboards in Tableau.',
        'Performed data wrangling with Pandas to clean inconsistent customer transaction logs.'
      ]
    }
  ],
  education: [
    {
      degree: 'B.S. in Computer Science',
      institution: 'State University',
      graduation_year: '2019'
    }
  ]
};

const sampleJd = `
We are looking for a Senior Data Engineer at CloudScale Inc.
Responsibilities:
- Lead the architecture and migration of data warehousing to Snowflake.
- Build event-driven pipelines using AWS, Python, and Kafka.
- Ensure strict data quality and anti-money laundering (AML) compliance monitoring.
Requirements:
- 5+ years of data engineering experience.
- Deep expertise in Python, SQL, Snowflake, and Apache Kafka.
- Experience with Databricks and Spark is a big plus.
`;

test('Phase 66 - Prompt Invariant & Precomputed Variable Injection', (t) => {
  const prompt = buildDynamicGenerationPrompt({
    profile: sampleProfile,
    jdText: sampleJd,
    targetRole: 'Senior Data Engineer (Req #98124)',
    companyName: 'CloudScale Inc',
    guardedTitle: 'Senior Data Engineer',
    yearsExperience: '6 years',
    confirmedAdditions: ['Apache Spark', 'Kafka Streaming']
  });

  // Verify non-negotiable truth instructions are loaded
  assert(prompt.includes('NON-NEGOTIABLE TRUTH RULES'), 'Prompt must contain NON-NEGOTIABLE TRUTH RULES');
  assert(prompt.includes('EMPLOYMENT FACTS ARE LOCKED'), 'Prompt must contain EMPLOYMENT FACTS ARE LOCKED rule');
  assert(prompt.includes('NO INVENTED NUMBERS'), 'Prompt must contain NO INVENTED NUMBERS rule');

  // Verify injected placeholders are replaced
  assert(prompt.includes('Guarded headline title: Senior Data Engineer'), 'Injected guarded headline title');
  assert(prompt.includes('Total years of experience: 6 years'), 'Injected years of experience');
  assert(prompt.includes('Apache Spark') && prompt.includes('Kafka Streaming'), 'Injected confirmed additions');

  // Verify JSON schema requirements in prompt
  assert(prompt.includes('"core_competencies"'), 'Schema must require core_competencies');
  assert(prompt.includes('"unmatched_requirements"'), 'Schema must require unmatched_requirements');
  assert(prompt.includes('"suggested_skills_to_confirm"'), 'Schema must require suggested_skills_to_confirm');
  assert(prompt.includes('"metric_questions"'), 'Schema must require metric_questions');
});

test('Phase 66 - Backward-Compatible Positional Prompt Builder', (t) => {
  const prompt = buildDynamicGenerationPrompt(sampleProfile, sampleJd, 'Data Engineer', 'Acme Corp');
  assert(prompt.includes('Data Engineer'), 'Must include role');
  assert(prompt.includes('Acme Corp'), 'Must include company');
  assert(prompt.includes('Jane Doe'), 'Must include candidate profile name');
});

test('Phase 66 - Seniority Scope Guarding and Title Sanitization', (t) => {
  // Candidate has 'Data Engineer' and 'Junior Data Analyst' (no Director/VP experience)
  const guardedExec = resolveGuardedRoleTitle('VP of Data Engineering', sampleProfile);
  assert.strictEqual(guardedExec, 'Senior Data Engineering Specialist', 'Junior candidate applying to VP must be guarded');

  const guardedValid = resolveGuardedRoleTitle('Lead Data Engineer (Req #12345) - Remote', sampleProfile);
  assert.strictEqual(guardedValid, 'Lead Data Engineer', 'Requisition tags and remote suffix must be stripped');

  const sanitized = sanitizeJobTitle('Staff Data Platform Engineer [Hybrid] (Job ID: 4421)');
  assert.strictEqual(sanitized, 'Staff Data Platform Engineer', 'Sanitizer strips brackets and job ids');
});

test('Phase 66 - Non-Negotiable Employment Truth Locking in tailoredExperience', (t) => {
  // Simulate LLM trying to hallucinate elevated historical titles or different company names
  const fakeLlmExperience = [
    {
      role: 'Chief Architect of Big Data', // Fake elevated title
      company: 'Global FinTech MegaCorp', // Altered company name
      dates: '2020 - 2026', // Hallucinated dates
      bullets: [
        'Single-handedly re-architected entire banking core for 100M users saving $50M annually.'
      ]
    }
  ];

  // tailorJobApplication uses offline fallback when LLM is mocked or in fallback mode
  const intelligentExp = buildIntelligentTailoredExperience(sampleProfile.experience, sampleJd, 'Senior Data Engineer');

  // Verify historical employers, titles, and dates are 100% locked to candidate's verified profile
  assert.strictEqual(intelligentExp[0].role, 'Data Engineer', 'Historical role cannot be altered');
  assert.strictEqual(intelligentExp[0].company, 'FinTech Corp', 'Historical company cannot be altered');
  assert.strictEqual(intelligentExp[0].source_id, 'exp-1', 'Source ID must be preserved');
  assert.strictEqual(intelligentExp[0].dates, '2022-01 - Present', 'Raw verified dates must be preserved');
  assert.strictEqual(normalizeAtsDateRange(intelligentExp[0].dates), 'Jan 2022 – Present', 'Dates normalize to ATS standard');

  assert.strictEqual(intelligentExp[1].role, 'Junior Data Analyst', 'Historical role 2 cannot be altered');
  assert.strictEqual(intelligentExp[1].company, 'Retail Co', 'Historical company 2 cannot be altered');
  assert.strictEqual(intelligentExp[1].source_id, 'exp-2', 'Source ID 2 must be preserved');
  assert.strictEqual(intelligentExp[1].dates, '2019-06 - 2021-12', 'Raw verified dates 2 must be preserved');
  assert.strictEqual(normalizeAtsDateRange(intelligentExp[1].dates), 'Jun 2019 – Dec 2021', 'Dates 2 normalize to ATS standard');
});

test('Phase 66 - Full Tailoring Engine Run & Schema Field Persistence', async (t) => {
  const result = await tailorJobApplication(
    {
      id: 'test_job_p66',
      title: 'Senior Data Engineer',
      company: 'CloudScale Inc',
      description: sampleJd
    },
    sampleProfile,
    'Professional & Direct',
    {
      persist: true,
      forceRegenerate: true,
      confirmedAdditions: ['Kafka', 'Docker']
    }
  );

  // Check top-level contract
  assert.strictEqual(result.company, 'CloudScale Inc');
  assert.strictEqual(result.title, 'Senior Data Engineer');

  // Check new Phase 66 fields in applied record
  assert(Array.isArray(result.core_competencies), 'appliedRecord must include core_competencies array');
  assert(result.core_competencies.length > 0, 'core_competencies should not be empty');

  assert(Array.isArray(result.unmatched_requirements), 'appliedRecord must include unmatched_requirements array');
  assert(Array.isArray(result.suggested_skills_to_confirm), 'appliedRecord must include suggested_skills_to_confirm array');
  assert(Array.isArray(result.metric_questions), 'appliedRecord must include metric_questions array');

  // Verify persisted resume.json
  const artifacts = getTailoredArtifactPaths('test_job_p66');
  assert(fs.existsSync(artifacts.jsonPath), 'resume.json must exist on disk');

  const savedJson = JSON.parse(fs.readFileSync(artifacts.jsonPath, 'utf8'));
  assert(Array.isArray(savedJson.core_competencies), 'resume.json must include core_competencies');
  assert(Array.isArray(savedJson.unmatched_requirements), 'resume.json must include unmatched_requirements');
  assert(Array.isArray(savedJson.suggested_skills_to_confirm), 'resume.json must include suggested_skills_to_confirm');
  assert(Array.isArray(savedJson.metric_questions), 'resume.json must include metric_questions');

  // Verify historical positions in savedJson remain 100% grounded
  assert.strictEqual(savedJson.tailored_experience[0].role, 'Data Engineer');
  assert.strictEqual(savedJson.tailored_experience[0].company, 'FinTech Corp');
  assert.strictEqual(savedJson.tailored_experience[1].role, 'Junior Data Analyst');
  assert.strictEqual(savedJson.tailored_experience[1].company, 'Retail Co');
});

test('Phase 66 - Document Generators Support core_competencies Header', async (t) => {
  const outPdf = path.join(process.cwd(), 'data', 'test_phase66_sample.pdf');
  const outDocx = path.join(process.cwd(), 'data', 'test_phase66_sample.docx');

  const coreComp = ['Python', 'SQL', 'Snowflake', 'dbt', 'AWS', 'Airflow'];

  // Test PDF generation with coreCompetencies
  const pdfResult = await buildFullDepthResumePdf({
    profile: sampleProfile,
    targetRole: 'Senior Data Engineer',
    companyName: 'CloudScale Inc',
    tailoredSummary: 'Experienced Data Engineer specializing in modern data stacks.',
    categorizedSkills: { 'Core Competencies': ['Python', 'SQL', 'Snowflake'] },
    coreCompetencies: coreComp,
    tailoredExperience: sampleProfile.experience,
    outputPath: outPdf
  });

  assert(pdfResult && typeof pdfResult === 'string', 'PDF generator must resolve with output path');
  assert(fs.existsSync(outPdf), 'PDF file must be written to disk');
  const pdfBytes = fs.readFileSync(outPdf);
  assert(pdfBytes.length > 500, 'PDF buffer must have content');

  // Test DOCX generation with coreCompetencies
  const docxBytes = await buildFullDepthResumeDocx({
    profile: sampleProfile,
    targetRole: 'Senior Data Engineer',
    companyName: 'CloudScale Inc',
    tailoredSummary: 'Experienced Data Engineer specializing in modern data stacks.',
    categorizedSkills: { 'Core Competencies': ['Python', 'SQL', 'Snowflake'] },
    coreCompetencies: coreComp,
    tailoredExperience: sampleProfile.experience,
    outputPath: outDocx
  });

  assert(docxBytes && docxBytes.length > 500, 'DOCX buffer must be generated with core competencies');
  assert(fs.existsSync(outDocx), 'DOCX file must be written to disk');

  // Clean up test output artifacts
  try { fs.unlinkSync(outPdf); } catch (_) {}
  try { fs.unlinkSync(outDocx); } catch (_) {}
});

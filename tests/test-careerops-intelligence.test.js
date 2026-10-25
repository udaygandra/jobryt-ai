'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  fetchFullJobDescription,
  decodeHtmlEntities,
  htmlToStructuredText,
  extractJsonLdJobPosting,
  resolveWorkdayCxs,
  resolveGreenhouseApi,
  resolveLeverApi,
  resolveAshbyApi
} = require('../scripts/engine/jd-fetcher');

const {
  extractRoleRequirements,
  isolateRequirementLines,
  REQUIREMENT_HEADER_RE,
  NON_REQUIREMENT_HEADER_RE
} = require('../scripts/engine/requirement-extractor');

const { isLegitimateCompetency } = require('../scripts/engine/term-matcher');

test('CareerOps Intelligence - ATS URL & Schema.org Extraction Resolvers', async (t) => {
  await t.test('resolves Workday CXS API from myworkdayjobs URLs', () => {
    const url = 'https://snappay.wd3.myworkdayjobs.com/en-US/Careers/job/Mississauga-ON/Data-Analyst_R1024';
    const cxs = resolveWorkdayCxs(url);
    assert.ok(cxs, 'Should resolve CXS API endpoint');
    assert.equal(cxs, 'https://snappay.wd3.myworkdayjobs.com/wday/cxs/snappay/Careers/job/Mississauga-ON/Data-Analyst_R1024');
  });

  await t.test('resolves Greenhouse API from board URLs', () => {
    const url = 'https://boards.greenhouse.io/airbnb/jobs/4019283';
    const gh = resolveGreenhouseApi(url);
    assert.equal(gh, 'https://boards-api.greenhouse.io/v1/boards/airbnb/jobs/4019283');
  });

  await t.test('resolves Lever API from posting URLs', () => {
    const url = 'https://jobs.lever.co/spotify/e5246a48-6a54-4a25-915c-02cf4ad8e2e2';
    const lever = resolveLeverApi(url);
    assert.equal(lever, 'https://api.lever.co/v0/postings/spotify/e5246a48-6a54-4a25-915c-02cf4ad8e2e2');
  });

  await t.test('resolves Ashby API from job board URLs', () => {
    const url = 'https://jobs.ashbyhq.com/linear/59f0f9c2-c135-4db2-9c42-2b6222b9b7e7';
    const ashby = resolveAshbyApi(url);
    assert.equal(ashby, 'https://api.ashbyhq.com/posting-api/job-board/linear/job/59f0f9c2-c135-4db2-9c42-2b6222b9b7e7');
  });

  await t.test('extracts JobPosting from Schema.org JSON-LD scripts', () => {
    const sampleHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@type": "JobPosting",
          "title": "Senior Data Analyst",
          "hiringOrganization": { "@type": "Organization", "name": "Syntrace" },
          "description": "<p>We are hiring a Senior Data Analyst.</p><h3>Requirements:</h3><ul><li>5+ years of experience with Python and SQL.</li><li>Hands-on with Snowflake and DBT.</li><li>Experience with Tableau or Power BI.</li></ul>"
        }
        </script>
      </head>
      <body><div>Career Page</div></body>
      </html>
    `;
    const posting = extractJsonLdJobPosting(sampleHtml);
    assert.ok(posting, 'Posting should be extracted');
    assert.equal(posting.title, 'Senior Data Analyst');
    assert.equal(posting.company, 'Syntrace');
    assert.ok(posting.description.includes('Snowflake and DBT'), 'Description should contain structured text');
    assert.ok(posting.description.includes('- 5+ years of experience'), 'List items converted to bullets');
  });

  await t.test('preserves existing snippet if already rich and structured', async () => {
    const richSnippet = 'Requirements:\n- 5+ years SQL and Python experience\n- AWS Redshift and Snowflake\n- Data modeling and pipeline orchestration\n- Excellent problem solving and analytical thinking\n- Bachelor degree in CS or equivalent experience';
    const result = await fetchFullJobDescription('https://example.com/job/123', richSnippet);
    assert.equal(result, richSnippet, 'Should reuse existing rich snippet without network call');
  });
});

test('CareerOps Intelligence - Target-Role-Aligned Requirement Extractor & 3-Bucket Classification', async (t) => {
  const sampleJd = `
About Us:
We are Snappay Inc., a leading fintech company in Canada. We value innovation and teamwork.
We offer generous benefits, 401k matching, and unlimited PTO.

Key Responsibilities:
- Provide advice to cross-functional product teams.
- Assist users with complex data queries and system issues.
- Deliver timely insights to leadership.

Qualifications & Requirements:
- 3+ years experience with SQL and Python.
- Proven experience with Docker and Kubernetes in production.
- Experience with Apache Kafka and Spark Streaming.
- Familiarity with Snowflake data warehouse.
- Must have experience with Tableau.

Benefits & Perks:
- Comprehensive dental and medical coverage.
- Annual learning budget of $2,000.
`;

  const sampleProfile = {
    name: 'Jane Doe',
    title: 'Data Analyst',
    target_titles: ['Data Analyst', 'Senior Data Analyst'],
    skills: ['SQL', 'Python', 'Tableau'],
    experience: [
      {
        title: 'Data Specialist',
        company: 'Fintech Corp',
        bullets: [
          'Engineered real-time telemetry pipelines using Apache Kafka and processed 5M events daily.',
          'Automated CI/CD deployments and containerization workflows with Docker.'
        ]
      }
    ],
    projects: [
      {
        name: 'Analytics Warehouse',
        description: 'Designed analytical reporting views in Snowflake.'
      }
    ]
  };

  await t.test('isolates requirement lines and stops at non-requirement headers (Benefits)', () => {
    const lines = isolateRequirementLines(sampleJd);
    assert.ok(lines.length > 0, 'Should find requirement lines');
    // None of the lines should come from Benefits
    assert.ok(!lines.some(l => l.includes('401k matching')), 'Should not include Benefits');
    assert.ok(!lines.some(l => l.includes('dental and medical')), 'Should not include Perks');
    assert.ok(lines.some(l => l.includes('Apache Kafka and Spark Streaming')), 'Must include Kafka and Spark');
  });

  await t.test('classifies requirements into 3 unambiguous buckets', () => {
    const result = extractRoleRequirements(sampleJd, sampleProfile, {
      targetRole: 'Data Analyst',
      company: 'Snappay Inc.'
    });

    const existingNames = result.existing.map(s => s.canonical);
    const supportedNames = result.supportedByResume.map(s => s.canonical);
    const hardGapNames = result.hardGap.map(s => s.canonical);

    // 1. Existing (declared in skills): SQL, Python, Tableau
    assert.ok(existingNames.includes('sql') || existingNames.includes('SQL'), 'SQL should be in existing');
    assert.ok(existingNames.includes('python') || existingNames.includes('Python'), 'Python should be in existing');
    assert.ok(existingNames.includes('tableau') || existingNames.includes('Tableau'), 'Tableau should be in existing');

    // 2. Supported By Resume (in experience/projects but not in declared skills): Docker, Kafka, Snowflake
    assert.ok(
      supportedNames.some(s => /docker/i.test(s)),
      `Docker should be in supportedByResume, found: ${JSON.stringify(supportedNames)}`
    );
    assert.ok(
      supportedNames.some(s => /kafka/i.test(s)),
      `Kafka should be in supportedByResume, found: ${JSON.stringify(supportedNames)}`
    );
    assert.ok(
      supportedNames.some(s => /snowflake/i.test(s)),
      `Snowflake should be in supportedByResume, found: ${JSON.stringify(supportedNames)}`
    );

    // Check evidence attachment for supportedByResume
    const dockerItem = result.supportedByResume.find(s => /docker/i.test(s.canonical));
    assert.ok(dockerItem.evidence, 'Supported skill must have evidence');
    assert.ok(dockerItem.evidence.bulletText.includes('Docker'), 'Evidence must cite the experience bullet');

    // 3. Hard Gap (truly missing from profile & experience): Kubernetes, Spark
    assert.ok(
      hardGapNames.some(s => /kubernetes/i.test(s)),
      `Kubernetes should be in hardGap, found: ${JSON.stringify(hardGapNames)}`
    );
    assert.ok(
      hardGapNames.some(s => /spark/i.test(s)),
      `Spark should be in hardGap, found: ${JSON.stringify(hardGapNames)}`
    );
  });

  await t.test('asserts 0 conversational filler (provide advice, assist users 100% eliminated)', () => {
    assert.equal(isLegitimateCompetency('provide advice'), false, '"provide advice" must be rejected');
    assert.equal(isLegitimateCompetency('assist users'), false, '"assist users" must be rejected');
    assert.equal(isLegitimateCompetency('touch things'), false, '"touch things" must be rejected');
    assert.equal(isLegitimateCompetency('data analyst', { targetRole: 'Data Analyst' }), false, 'Target role title must be rejected as skill');

    const result = extractRoleRequirements(sampleJd, sampleProfile, {
      targetRole: 'Data Analyst',
      company: 'Snappay Inc.'
    });

    const allExtracted = result.allCandidates.map(c => c.toLowerCase());
    assert.ok(!allExtracted.includes('provide advice'), '"provide advice" must not appear in extracted skills');
    assert.ok(!allExtracted.includes('assist users'), '"assist users" must not appear in extracted skills');
    assert.ok(!allExtracted.includes('data analyst'), '"data analyst" must not appear in extracted skills');
  });
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeJobDescription } = require('../scripts/engine/jd-analyzer');
const { matchKeyphrases } = require('../scripts/engine/term-matcher');

test('Phase 76 Universal Competency Cleanliness - Real-World Air Canada Posting', () => {
  const airCanadaJd = `About the job
Being part of Air Canada is to become part of an iconic Canadian symbol, recently ranked the best Airline in North America. Let your career take flight by joining our diverse and vibrant team at the leading edge of passenger aviation.

The Operations Excellence and Business Process Analyst supports the Flight Operations Operational Excellence group in delivering data analytics, business intelligence, process excellence, finance analytics, strategy development and continuous improvement initiatives. The role builds and maintains the data models, dashboards and automated reporting that Flight Operations relies on, using tools such as SQL, Snowflake, Power BI and Python, and ensures that operational and regulatory data is accurate, consistent and well governed. The role also aligns process standards, integrates lean enterprise principles, and helps ensure Flight Operations processes are efficient, effective and compliant with company expectations, external regulations, standards and industry benchmarks. The position partners with management and subject-matter experts to develop quality controls, performance measures and sustainable process improvements.

Responsibilities

Gather and document business and system requirements, current-state and future-state process maps, and confirm that developed solutions meet identified requirements.
Mine, reorganize and integrate data from primary and secondary sources into formats that are accessible to varied stakeholders.
Write, optimize and maintain SQL queries, views and transformations in Snowflake to produce reliable, reusable datasets for reporting and analysis.
Design, build and maintain Power BI reports, dashboards and semantic models (data modelling, DAX, Power Query, row-level security), and manage their publication, scheduled refreshes and access in the Power BI Service.
Prepare executive-level reports that clearly communicate trends, patterns, forecasts and relevant operational insights.
Use statistical and analytical tools (e.g., Python, R, Excel) to interpret data sets, with emphasis on trends and patterns supporting diagnostic and predictive analysis.
Develop and maintain automated data pipelines and reporting workflows using Python, Power Automate and related tools to improve data integration, reporting efficiency and analytical capabilities.
Establish data-quality checks, validation rules and reconciliation controls so that operational and regulatory data (including submissions to Transport Canada) is accurate, complete and auditable, in line with company data governance, security and privacy standards.
Define and document KPIs, metric definitions and data lineage to ensure consistent, trusted reporting across Flight Operations.
Support the development and adoption of Microsoft Fabric for Flight Operations analytics, including building lakehouses, Dataflows Gen2 and data pipelines, and integrating Snowflake data into Fabric (e.g., mirroring or OneLake shortcuts) to power Power BI reporting
Identify and support the responsible use of AI and advanced-analytics tools to enhance data analysis, forecasting, reporting and operational decision-making.
Contribute to project planning and change-management activities, including organizing and leading meetings, tracking issues and approvals, preparing status updates and minutes, and communicating key milestones.
Conduct process failure mode and effects analyses, SWOT analyses, gap analyses and process risk assessments, as appropriate.
Establish and maintain effective working relationships with management, subject-matter experts and cross-functional stakeholders.
Perform other duties as assigned.

Qualifications

University degree in engineering, computer science, statistics, mathematics or a related quantitative field.
Minimum of two years of experience in data analytics, business intelligence or business process improvement.
Advanced proficiency in SQL and Power BI (data modelling, DAX, Power Query); working knowledge of Snowflake or another cloud data platform; experience with or exposure to Microsoft Fabric (Lakehouse, Data Factory, notebooks); experience using Python (or R) for data analysis and automation.
Familiarity with Microsoft Power Platform (Power Automate, Power Apps), SharePoint, Azure, Excel and VBA.
Strong analytical, applied-logic and creative problem-solving skills, with a high level of attention to detail; experience with process-improvement or lean methods.
Ability to assess the financial implications of operational decisions and develop cost-benefit analyses.
Strong written and verbal communication, active listening, relationship-building and stakeholder-management skills, including the ability to explain technical findings to non-technical audiences.
Assets: understanding of airline operations or another regulated industry; knowledge of statistical or forecasting methods; Lean Six Sigma certification; Microsoft PL-300 (Power BI Data Analyst) or SnowPro Core certification.

Conditions Of Employment

Candidates must be eligible to work in the country of interest at the time any offer of employment is made and are responsible for obtaining any required work permits, visas, or other authorizations necessary for employment. Prior to their start date, candidates will also need to provide proof of their eligibility to work in the country of interest.

Linguistic Requirements

Based on equal qualifications, preference will be given to bilingual candidates.

Diversity and Inclusion

Air Canada is strongly committed to Diversity and Inclusion and aims to create a healthy, accessible and rewarding work environment which highlights employees' unique contributions to our company's success.`;

  const profile = {
    name: 'Candidate',
    skills: ['SQL', 'Power BI', 'DAX', 'Power Query', 'Python', 'Excel', 'Data Modeling']
  };

  const brief = analyzeJobDescription(airCanadaJd, { jobTitle: 'Operations Excellence and Business Process Analyst', company: 'Air Canada' });
  const matches = matchKeyphrases(brief.keyphrases, profile, { targetRole: 'Operations Excellence and Business Process Analyst', company: 'Air Canada' });

  const adjacentTerms = matches.adjacent.map(a => a.term);
  const missingTerms = matches.missing.map(m => m.term);
  const allSurfaced = [...adjacentTerms, ...missingTerms];

  console.log('Air Canada surfaced count:', allSurfaced.length);
  console.log('Air Canada surfaced:', allSurfaced);

  // 1. Marketing / promotional / boilerplate fragments must be completely eliminated
  const forbiddenFragments = [
    'become part', 'iconic Canadian symbol', 'best Airline', 'North America',
    'leading edge', 'passenger aviation', 'take flight', 'vibrant team',
    'Operations Operational Excellence group', 'Air Canada', 'recently ranked'
  ];
  for (const f of forbiddenFragments) {
    assert.ok(!allSurfaced.some(t => t.toLowerCase() === f.toLowerCase()), `Forbidden promotional fragment found: "${f}"`);
  }

  // 2. Real skills must be surfaced
  const expectedSkillsFound = allSurfaced.some(t => /fabric|snowflake|lean six sigma|power automate|power apps|pl-300|snowpro|vba|r/i.test(t));
  assert.ok(expectedSkillsFound, 'Legitimate technical competencies or credentials must be surfaced for confirmation');
});

test('Phase 76 Universal Competency Cleanliness - Real-World Syntrace Posting', () => {
  const syntraceJd = `About the job
Syntrace builds conversational knowledge for institutional investors. We capture, organize and synthesize private conversations into source-backed knowledge a firm can build on.
We are now hiring a Data Analyst, based in Toronto.
You will turn our data into decisions: analyzing how customers use the product, measuring the quality of what our AI delivers and answering the questions our team needs answered. You will work closely with our product and engineering teams.
Our users trust us with the most sensitive conversations they have. That makes security part of the product, not a feature on top of it.
What you bring:
- A few years in data analysis, ideally at a fast-growing company.
- Strong SQL, and experience with Python.
- Clear thinking.
What you get:
- A founding role with real ownership.
- A senior team that has scaled companies before.
- Exposure to every part of how a company is built.
To apply, send a short note to careers@syntrace.com about yourself.
If you know someone who should read this, send it to them.`;

  const profile = {
    name: 'Candidate',
    skills: ['SQL', 'Python', 'Data Analysis']
  };

  const brief = analyzeJobDescription(syntraceJd, { jobTitle: 'Data Analyst', company: 'Syntrace' });
  const matches = matchKeyphrases(brief.keyphrases, profile, { targetRole: 'Data Analyst', company: 'Syntrace' });

  const adjacentTerms = matches.adjacent.map(a => a.term);
  const missingTerms = matches.missing.map(m => m.term);
  const allSurfaced = [...adjacentTerms, ...missingTerms];

  console.log('Syntrace surfaced count:', allSurfaced.length);
  console.log('Syntrace surfaced:', allSurfaced);

  // Perks and conversational fragments must be 100% eliminated
  const forbiddenFragments = [
    'scaled companies', 'every part', 'users trust', 'security part',
    'real ownership', 'exposure', 'now hiring', 'Clear', 'Clear thinking',
    'decisions analyzing', 'customers use', 'AI delivers', 'short note',
    'careers syntrace.com', 'Syntrace builds conversational', 'synthesize private conversations'
  ];
  for (const f of forbiddenFragments) {
    assert.ok(!allSurfaced.some(t => t.toLowerCase() === f.toLowerCase()), `Forbidden perk/conversational fragment found: "${f}"`);
  }
});

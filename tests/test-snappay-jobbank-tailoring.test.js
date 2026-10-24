const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeJobDescription } = require('../scripts/engine/jd-analyzer');
const { matchKeyphrases } = require('../scripts/engine/term-matcher');
const { tailorJobApplication } = require('../scripts/engine/tailor-engine');
const { validateTailored } = require('../scripts/engine/validate-tailored');

const snappayJobBankPosting = `data analyst - informatics and systems
Posted on July 10, 2026 by Employer details Snappay Inc.
Location Mississauga, ONL4W 4X7
Work location On site
Salary 45.00 hourly / 37.5 hours per week
Terms of employment Permanent employment Full time
Starts as soon as possible
Benefits: Health benefits, Financial benefits, Other benefits
vacancies 1 vacancy
Source Job Bank #3619186
Overview
Languages
English
Education
Bachelor's degree or equivalent experience
Experience
1 year to less than 2 years
On site
Work must be completed at the physical location. There is no option to work remotely.
Work setting
Software company
Responsibilities
Tasks
Data Science
Liaise with staff on data requirements, collection and availability
Provide advice to other informatics professionals regarding database management tools
Design and develop database
Operate database management systems to analyze data
Develop and implement data administration policy, standards and models
Research and document data requirements, data collection and administration policy, and data access rules
Develop policies and procedures for network access and usage and for the backup and recovery of data
Write scripts related to stored procedures and triggers
Collect and document user's requirements
Experience and specialization
Computer and technology knowledge
Data Warehouse
Programming software
Database software
Spreadsheet
SASS
SQL
Additional information
Security and safety
Criminal record check
Work conditions and physical capabilities
Fast-paced environment
Work under pressure
Tight deadlines
Attention to detail
Benefits
Health benefits
Dental plan
Health care plan
Financial benefits
Bonus
Group insurance benefits
Other benefits
Free parking available
On-site amenities
Team building opportunities
Parking available`;

const sahanaProfile = {
  name: 'SAHANA RAO D',
  title: 'Data Analyst',
  years_of_experience: 5,
  skills: ['SQL', 'Power BI', 'DAX', 'Power Query', 'Python', 'Excel', 'Data Modeling'],
  skills_categorized: [
    {
      category: 'SQL & Querying',
      items: ['SQL', 'T-SQL', 'Window Functions', 'Subqueries', 'Query Optimization']
    },
    {
      category: 'Data Management',
      items: ['Data Modeling', 'Data Cleaning', 'Data Validation', 'Data Reconciliation', 'Data Quality']
    },
    {
      category: 'BI & Visualization',
      items: ['Power BI', 'DAX', 'Power Query', 'Interactive Dashboards']
    },
    {
      category: 'Programming',
      items: ['Python', 'Pandas', 'NumPy', 'Matplotlib']
    }
  ],
  experience: [
    {
      role: 'Data Analyst II',
      company: 'Wipro',
      dates: 'Sep 2025 - Present',
      bullets: [
        {
          text: 'Wrote complex SQL queries using CTEs, window functions (LAG, ROW_NUMBER, PARTITION BY), and multi-table joins to extract, filter, aggregate, and validate market data from multiple source tables, reducing manual data preparation time by approximately 8 hours per week.',
          source_refs: [0]
        },
        {
          text: 'Designed a star schema separating market fact data from a location-based weather dimension table, improving model maintainability and Power BI dashboard performance.',
          source_refs: [1]
        }
      ]
    }
  ]
};

test('Phase 77: Snappay Job Bank Ingestion - Zero Cross-Source Scraper Bleed & Zero Location Competencies', () => {
  const brief = analyzeJobDescription(snappayJobBankPosting, {
    jobTitle: 'data analyst - informatics and systems',
    company: 'Snappay Inc.',
    location: 'Location Mississauga (ON)'
  });

  const matches = matchKeyphrases(brief.keyphrases, sahanaProfile, {
    targetRole: 'data analyst - informatics and systems',
    company: 'Snappay Inc.',
    location: 'Location Mississauga (ON)'
  });

  const adjacentTerms = matches.adjacent.map(a => a.term);
  const missingTerms = matches.missing.map(m => m.term);
  const allSurfaced = [...adjacentTerms, ...missingTerms];

  console.log('Snappay Surfaced Competencies:', allSurfaced);

  // 1. Zero Australian law firm bleed
  const forbiddenScraperBleed = [
    'Corrs', 'Westgarth', 'Brisbane', 'BDA', 'Business Development Adviser',
    'tenders', 'awarded ALB Gold Employer', 'law firm', 'marketing',
    'Australia s competitiveness', 'client portfolio', 'ALB Gold'
  ];
  for (const f of forbiddenScraperBleed) {
    assert.ok(
      !allSurfaced.some(t => t.toLowerCase() === f.toLowerCase()),
      `Forbidden scraper bleed fragment found: "${f}"`
    );
  }

  // 2. Zero location, commute, employment logistics, or physical work-mode competencies
  const forbiddenLocationTerms = [
    'Location Mississauga', 'Mississauga', 'Location', 'Mississauga, ONL4W 4X7',
    'On site', 'Remote', 'Work location', 'Permanent employment', 'Full time',
    'Hourly', 'Salary', 'Software company', 'Criminal record check',
    'Tight deadlines', 'Free parking available', 'Parking available',
    'Team building opportunities', 'Dental plan', 'Health care plan',
    'Starts as soon as possible', 'vacancies', 'Source Job Bank'
  ];
  for (const loc of forbiddenLocationTerms) {
    assert.ok(
      !allSurfaced.some(t => t.toLowerCase() === loc.toLowerCase()),
      `Forbidden location/logistics term surfaced as skill: "${loc}"`
    );
  }

  // 3. Authentic Snappay technical competencies MUST be surfaced
  const authenticFound = allSurfaced.some(t =>
    /database|warehouse|data warehouse|stored procedures|sass|data administration/i.test(t)
  );
  assert.ok(authenticFound, 'Authentic technical competencies must be extracted from Snappay Job Bank posting');
});

test('Phase 77: Grounded Confirmed Competency Integration with Zero Fabrication', async () => {
  const job = {
    id: 'snappay_test_77',
    title: 'data analyst - informatics and systems',
    company: 'Snappay Inc.',
    location: 'Location Mississauga (ON)',
    description: snappayJobBankPosting
  };

  // Candidate confirms practical experience with missing requirements
  const confirmedAdditions = [
    { name: 'Data Warehouse', category: 'Data Management' },
    { name: 'Stored Procedures', category: 'SQL & Querying' }
  ];

  const result = await tailorJobApplication(job, sahanaProfile, 'Professional & Direct', {
    persist: false,
    confirmedAdditions,
    forceRegenerate: true
  });

  assert.ok(result, 'Tailoring result must be returned');

  // 1. Categorized skills must cleanly integrate confirmed competencies under existing categories
  const catSkills = result.categorized_skills || {};
  assert.ok(!catSkills['Confirmed Competencies'], 'Must not create awkward Confirmed Competencies heading');
  assert.ok(catSkills['SQL & Querying'] && catSkills['SQL & Querying'].some(s => /stored procedures/i.test(s)), 'Stored Procedures must be placed under SQL & Querying');
  assert.ok(catSkills['Data Management'] && catSkills['Data Management'].some(s => /data warehouse/i.test(s)), 'Data Warehouse must be placed under Data Management');

  // 2. Experience bullet must ground confirmed competencies without inventing fake metrics
  const bullets = result.tailored_experience[0].bullets;
  const enrichedBullet = bullets.find(b => /stored procedures|data warehouse/i.test(b.text));
  assert.ok(enrichedBullet, 'At least one experience bullet must ground the confirmed competency');
  console.log('Enriched Experience Bullet:', enrichedBullet.text);
  assert.ok(!/fabricated|\$999M|1000%/i.test(enrichedBullet.text), 'No fabricated metrics introduced');

  // 3. Cover letter must reference confirmed competency alignment naturally
  assert.ok(result.cover_letter && /stored procedures|data warehouse/i.test(result.cover_letter), 'Cover letter must reference confirmed competencies');

  // 4. Truth-lock validation must pass with 0 errors
  const val = validateTailored(result, {
    profile: sahanaProfile,
    company: 'Snappay Inc.',
    targetRole: 'data analyst - informatics and systems',
    confirmedAdditions
  });
  assert.equal(val.valid, true, `Validation must pass: ${JSON.stringify(val.errors)}`);
});

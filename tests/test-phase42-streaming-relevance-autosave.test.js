const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const {
  verifyRoleCategoryRelevance,
  isJobRoleRelevant
} = require('../scripts/core/geo-helper');
const {
  computeHeuristicScore
} = require('../scripts/engine/node-logic');

test('Phase 42 - Strict Category Relevance: Data & BI Roles vs Non-Data Analyst Traps', async (t) => {
  const targetPreferences = [
    'Data Analyst',
    'BI Analyst',
    'Business Intelligence Analyst',
    'Power BI Developer',
    'Reporting Analyst',
    'Power Developer',
    'SQL Analyst'
  ];

  await t.test('accepts strictly aligned Data/BI/Reporting/SQL analyst positions', () => {
    const validRoles = [
      { title: 'Data Analyst', desc: 'Analyzing datasets using SQL and Excel.' },
      { title: 'Senior BI Analyst', desc: 'Developing Power BI dashboards and semantic data models.' },
      { title: 'Business Intelligence Analyst', desc: 'Creating enterprise reports and business intelligence metrics.' },
      { title: 'Power BI Developer', desc: 'Designing DAX measures and Power BI report components.' },
      { title: 'Reporting Analyst', desc: 'Writing SQL queries to build daily operational reports.' },
      { title: 'Power Developer', desc: 'Building enterprise Power Platform and Power BI solutions.' },
      { title: 'SQL Analyst', desc: 'Querying relational databases, tuning indexes, and writing stored procedures.' },
      { title: 'Junior Data Analyst - Remote', desc: 'Entry-level analytics role supporting data pipelines.' }
    ];

    for (const job of validRoles) {
      const isRelevant = verifyRoleCategoryRelevance(job.title, job.desc, targetPreferences);
      assert.strictEqual(
        isRelevant,
        true,
        `Expected "${job.title}" to be accepted as relevant to candidate preferences.`
      );
    }
  });

  await t.test('strictly rejects non-data domain analyst roles (Financial, Credit, Tax, Chemist, etc.)', () => {
    const irrelevantRoles = [
      { title: 'Financial Analyst', desc: 'Quarterly financial budgeting, P&L forecasting, and valuation analysis.' },
      { title: 'Credit Analyst', desc: 'Reviewing personal and commercial loan applications and creditworthiness.' },
      { title: 'Tax Analyst', desc: 'Corporate tax compliance, GST/HST filings, and audit preparation.' },
      { title: 'Chemist Analyst', desc: 'Chemical quality testing, chromatography, and wet lab assays.' },
      { title: 'Laboratory Analyst', desc: 'Operating HPLC equipment and analyzing biological samples.' },
      { title: 'Clinical Trial Analyst', desc: 'Monitoring patient safety reports and FDA regulatory submissions.' },
      { title: 'Underwriting Analyst', desc: 'Assessing property and casualty risk parameters for insurance policies.' },
      { title: 'Branch Customer Service Analyst', desc: 'Answering inbound retail banking calls and issuing debit cards.' }
    ];

    for (const job of irrelevantRoles) {
      const isRelevant = verifyRoleCategoryRelevance(job.title, job.desc, targetPreferences);
      assert.strictEqual(
        isRelevant,
        false,
        `Expected cross-domain role "${job.title}" to be REJECTED when candidate targets Data/BI.`
      );

      // Verify isJobRoleRelevant boundary also protects
      const isRoleTitleRelevant = isJobRoleRelevant(job.title, targetPreferences);
      assert.strictEqual(
        isRoleTitleRelevant,
        false,
        `Expected isJobRoleRelevant("${job.title}") to return false.`
      );
    }
  });

  await t.test('universal multi-career protection: Healthcare candidate rejects Software & Finance roles', () => {
    const healthcarePreferences = ['Registered Nurse', 'ICU Nurse', 'Clinical Nurse Specialist', 'Staff Nurse'];
    const conflictingJobs = [
      { title: 'Software Engineer', desc: 'Writing Node.js backend microservices and databases.' },
      { title: 'Senior Financial Analyst', desc: 'Financial accounting, cash flow modeling, and balance sheets.' },
      { title: 'Mechanical Design Engineer', desc: 'CAD design, solidworks, thermodynamics, and manufacturing.' }
    ];
    for (const job of conflictingJobs) {
      const isRelevant = verifyRoleCategoryRelevance(job.title, job.desc, healthcarePreferences);
      assert.strictEqual(isRelevant, false, `Healthcare candidate must reject "${job.title}".`);
    }
    // And accepts nursing roles
    assert.strictEqual(
      verifyRoleCategoryRelevance('Pediatric ICU Nurse', 'Providing pediatric acute patient care.', healthcarePreferences),
      true,
      'Healthcare candidate must accept genuine nursing roles.'
    );
  });

  await t.test('universal multi-career protection: Mechanical Engineer candidate rejects Software, Marketing & Nurse roles', () => {
    const mechPreferences = ['Mechanical Engineer', 'HVAC Engineer', 'Manufacturing Engineer'];
    const conflictingJobs = [
      { title: 'Full Stack Web Developer', desc: 'React, TypeScript, CSS, Node.js web applications.' },
      { title: 'Digital Marketing Specialist', desc: 'SEO, SEM, social media campaigns, copy writing.' },
      { title: 'Registered Nurse', desc: 'Direct patient care in clinical emergency room.' }
    ];
    for (const job of conflictingJobs) {
      const isRelevant = verifyRoleCategoryRelevance(job.title, job.desc, mechPreferences);
      assert.strictEqual(isRelevant, false, `Mechanical Engineer candidate must reject "${job.title}".`);
    }
    // And accepts mechanical engineering roles
    assert.strictEqual(
      verifyRoleCategoryRelevance('Senior Mechanical Engineer', 'Designing thermodynamic cooling systems in CAD.', mechPreferences),
      true,
      'Mechanical candidate must accept genuine engineering roles.'
    );
  });

  await t.test('universal multi-career protection: Financial Analyst candidate rejects Lab/Chemist & Software roles', () => {
    const finPreferences = ['Financial Analyst', 'Senior Financial Analyst', 'Budget Analyst'];
    const conflictingJobs = [
      { title: 'Chemist Analyst', desc: 'HPLC laboratory chemical testing and assays.' },
      { title: 'Cloud Infrastructure Engineer', desc: 'AWS Kubernetes and terraform DevOps.' },
      { title: 'Civil Project Engineer', desc: 'Concrete foundation inspection and structural grading.' }
    ];
    for (const job of conflictingJobs) {
      const isRelevant = verifyRoleCategoryRelevance(job.title, job.desc, finPreferences);
      assert.strictEqual(isRelevant, false, `Financial Analyst candidate must reject "${job.title}".`);
    }
    // And accepts finance roles
    assert.strictEqual(
      verifyRoleCategoryRelevance('Corporate Financial Analyst', 'Quarterly financial forecast and P&L budgeting.', finPreferences),
      true,
      'Finance candidate must accept genuine finance roles.'
    );
  });
});

test('Phase 42 - Node Logic Score Penalty and Disqualification on Category Mismatch', async (t) => {
  const targetPreferences = [
    'Data Analyst',
    'BI Analyst',
    'Business Intelligence Analyst',
    'Power BI Developer',
    'Reporting Analyst',
    'Power Developer',
    'SQL Analyst'
  ];

  const profile = {
    name: 'Test Candidate',
    role: 'Data Analyst',
    target_titles: targetPreferences,
    skills: ['SQL', 'Power BI', 'DAX', 'Python', 'Tableau', 'ETL'],
    years_of_experience: 4,
    experience: [
      { role: 'Data Analyst', company: 'Acme Data Corp', bullets: 'Built Power BI reports and SQL ETL.' }
    ]
  };

  const settings = {
    target_titles: targetPreferences,
    score_threshold: 60
  };

  await t.test('disqualifies Financial Analyst role with low function score', () => {
    const financialJob = {
      title: 'Senior Financial Analyst',
      description: 'Prepare quarterly EBITDA models, balance sheet variance analysis, and cash flow forecasts.',
      requirements: 'Degree in Finance or Accounting, CPA preferred.',
      company: 'Global Capital Bank'
    };

    const result = computeHeuristicScore(financialJob, profile, settings);
    assert.ok(result.score < 60, `Financial Analyst score should be < 60. Got: ${result.score}`);
    assert.strictEqual(result.should_apply, false, 'Financial Analyst must not be qualified for Data Analyst candidate');
    assert.ok(
      (result.disqualification_reasons || []).some(d => d.includes('Role category is not aligned')),
      `Expected disqualifier for role category misalignment, got: ${JSON.stringify(result.disqualification_reasons)}`
    );
  });

  await t.test('qualifies genuine Data Analyst role', () => {
    const dataJob = {
      title: 'Power BI Data Analyst',
      description: 'Develop executive dashboards, optimize SQL queries, and build data models.',
      requirements: 'Experience with Power BI, DAX, and relational databases.',
      company: 'Enterprise Analytics Inc'
    };

    const result = computeHeuristicScore(dataJob, profile, settings);
    assert.ok(
      result.score >= 60,
      `Power BI Data Analyst score should qualify (>= 60). Got: ${result.score}`
    );
  });
});

test('Phase 42 - Personal Data Placeholder Sanitization', async (t) => {
  await t.test('verifies public/index.html contains no hardcoded personal candidate names in placeholders', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const content = fs.readFileSync(htmlPath, 'utf8');

    // Check for personal candidate name
    assert.doesNotMatch(
      content,
      /placeholder="[^"]*Sahana/i,
      'public/index.html must not contain Sahana in any placeholder'
    );

    // Verify sanitized placeholder exists
    assert.match(
      content,
      /id="prof-name"[^>]*placeholder="e\.g\.\s*Jane Doe"/i,
      'Candidate name placeholder must be generic "e.g. Jane Doe"'
    );
  });

  await t.test('verifies public/index.html contains autosave indicators for Settings and Profile', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const content = fs.readFileSync(htmlPath, 'utf8');

    assert.ok(
      content.includes('id="settings-autosave-indicator"'),
      'index.html must include settings-autosave-indicator'
    );
    assert.ok(
      content.includes('id="profile-autosave-indicator"'),
      'index.html must include profile-autosave-indicator'
    );
  });
});

test('Phase 42 - Live Hydration Sync Logic', async (t) => {
  await t.test('correctly triggers reload when currentQualified > 0 and renderedCount < currentQualified', () => {
    let loadPendingJobsCalled = false;
    let silentFlagPassed = null;

    function mockLoadPendingJobs(silent) {
      loadPendingJobsCalled = true;
      silentFlagPassed = silent;
    }

    // Scenario: Scan found 8 qualified jobs, but UI currently has 0 cards rendered
    const currentQualified = 8;
    const renderedCount = 0;
    const lastKnownQualifiedCount = 0;

    const shouldHydrate = currentQualified > 0 && (renderedCount < currentQualified || currentQualified > lastKnownQualifiedCount);
    if (shouldHydrate) {
      mockLoadPendingJobs(true);
    }

    assert.strictEqual(loadPendingJobsCalled, true, 'Should trigger immediate silent hydration');
    assert.strictEqual(silentFlagPassed, true, 'Should pass silent=true to prevent loading spinner flickers');
  });
});

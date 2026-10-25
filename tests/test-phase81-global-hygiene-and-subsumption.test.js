const test = require('node:test');
const assert = require('node:assert/strict');

const {
  extractSkillCandidatesFromLines,
  classifyRequirementsIntoBuckets
} = require('../scripts/engine/requirement-extractor');

const {
  isLegitimateCompetency
} = require('../scripts/engine/term-matcher');

const {
  cleanInstitutionAndDegree
} = require('../scripts/engine/resume-to-profile');

const {
  inferSubskillCategory,
  resolveNearestCategory,
  reconcileSkillsWithMasterProfile
} = require('../scripts/engine/tailor-engine');

test('Phase 81: Maximal Entity Span Suppression & Universal Noun/Verb Gating Across Multi-Domains', async (t) => {
  await t.test('1. Healthcare: Suppresses isolated "Care" and "Unit" when compound "Intensive Care Unit" is present', () => {
    const lines = [
      'Qualifications:',
      '• 3+ years experience in Intensive Care Unit (ICU) nursing',
      '• Experience with Electronic Health Records (EHR)'
    ];
    const extracted = extractSkillCandidatesFromLines(lines);
    assert.ok(extracted.some(s => /intensive care unit/i.test(s) || /icu/i.test(s)), 'Compound entity should be extracted');
    assert.ok(!extracted.includes('Care'), 'Isolated "Care" must be suppressed');
    assert.ok(!extracted.includes('Unit'), 'Isolated "Unit" must be suppressed');
  });

  await t.test('2. Finance: Suppresses isolated "Statement" and "Analysis" when compound "Financial Statement Analysis" is present', () => {
    const lines = [
      'Required Skills:',
      '• Expertise in Financial Statement Analysis and General Ledger reconciliation',
      '• Deep understanding of GAAP standards'
    ];
    const extracted = extractSkillCandidatesFromLines(lines);
    assert.ok(extracted.some(s => /financial statement analysis/i.test(s)), 'Compound financial entity should be extracted');
    assert.ok(!extracted.includes('Statement'), 'Isolated "Statement" must be suppressed');
    assert.ok(!extracted.includes('Analysis'), 'Isolated "Analysis" must be suppressed');
    assert.ok(!extracted.includes('Ledger'), 'Isolated "Ledger" must be suppressed');
  });

  await t.test('3. Cloud & Tech: Suppresses isolated "Boot", "Glue", and "Query" when compound tools are present', () => {
    const lines = [
      'Requirements:',
      '• Strong proficiency in Spring Boot microservices',
      '• Hands-on with AWS Glue and Amazon Redshift',
      '• Expertise in Power Query data transformation'
    ];
    const extracted = extractSkillCandidatesFromLines(lines);
    assert.ok(extracted.some(s => /spring boot/i.test(s)), 'Spring Boot should be extracted as unit');
    assert.ok(!extracted.includes('Boot'), 'Isolated "Boot" must be suppressed');
    assert.ok(!extracted.includes('Glue'), 'Isolated "Glue" must be suppressed');
    assert.ok(!extracted.includes('Query'), 'Isolated "Query" must be suppressed');
    assert.ok(!extracted.includes('Transformation'), 'Isolated "Transformation" must be suppressed');
  });

  await t.test('4. Supply Chain & Engineering: Suppresses isolated "Chain" and "Optimization"', () => {
    const lines = [
      'Requirements:',
      '• Experience in Supply Chain Optimization and Lean Six Sigma',
      '• Proficiency in AutoCAD Civil 3D design'
    ];
    const extracted = extractSkillCandidatesFromLines(lines);
    assert.ok(!extracted.includes('Chain'), 'Isolated "Chain" must be suppressed');
    assert.ok(!extracted.includes('Optimization'), 'Isolated "Optimization" must be suppressed');
    assert.ok(!extracted.includes('Design'), 'Isolated "Design" must be suppressed');
  });

  await t.test('5. isLegitimateCompetency universally gates standalone everyday nouns and action verbs', () => {
    assert.equal(isLegitimateCompetency('query'), false, 'Standalone "query" rejected');
    assert.equal(isLegitimateCompetency('database'), false, 'Standalone "database" rejected');
    assert.equal(isLegitimateCompetency('table'), false, 'Standalone "table" rejected');
    assert.equal(isLegitimateCompetency('transformation'), false, 'Standalone "transformation" rejected');
    assert.equal(isLegitimateCompetency('care'), false, 'Standalone "care" rejected');
    assert.equal(isLegitimateCompetency('statement'), false, 'Standalone "statement" rejected');
    assert.equal(isLegitimateCompetency('ledger'), false, 'Standalone "ledger" rejected');
    assert.equal(isLegitimateCompetency('development'), false, 'Standalone "development" rejected');

    // Multi-word legitimate domain competencies are preserved
    assert.equal(isLegitimateCompetency('Query Optimization'), true, '"Query Optimization" is legitimate');
    assert.equal(isLegitimateCompetency('Critical Care Nursing'), true, '"Critical Care Nursing" is legitimate');
    assert.equal(isLegitimateCompetency('Financial Statement Analysis'), true, '"Financial Statement Analysis" is legitimate');
    assert.equal(isLegitimateCompetency('Supply Chain Optimization'), true, '"Supply Chain Optimization" is legitimate');
  });
});

test('Phase 81: Universal Profile-Aware Competency Subsumption', async (t) => {
  await t.test('1. Healthcare Candidate: Broader PICU competency subsumes "Intensive Care" and "ICU"', () => {
    const profile = {
      skills: ['Pediatric Intensive Care Unit (PICU) Nursing', 'Patient Triage'],
      experience: []
    };
    const candidates = ['Intensive Care', 'ICU', 'Pediatric Care'];
    const buckets = classifyRequirementsIntoBuckets(candidates, profile);
    assert.ok(buckets.existing.some(e => e.term === 'Intensive Care'), 'Intensive Care should be subsumed as existing');
    assert.ok(buckets.existing.some(e => e.term === 'ICU'), 'ICU acronym should be subsumed as existing');
    assert.equal(buckets.hardGap.length, 0, 'No false gaps for subsumed healthcare competencies');
  });

  await t.test('2. Finance Candidate: Broader GAAP reporting competency subsumes "Financial Reporting" and "GAAP"', () => {
    const profile = {
      skills: ['GAAP Financial Reporting & SEC Filings', 'General Ledger Accounting'],
      experience: []
    };
    const candidates = ['Financial Reporting', 'GAAP', 'SEC Filings'];
    const buckets = classifyRequirementsIntoBuckets(candidates, profile);
    assert.ok(buckets.existing.some(e => e.term === 'Financial Reporting'), 'Financial Reporting should be subsumed as existing');
    assert.ok(buckets.existing.some(e => e.term === 'GAAP'), 'GAAP should be subsumed as existing');
    assert.equal(buckets.hardGap.length, 0, 'No false gaps for subsumed finance competencies');
  });

  await t.test('3. Cloud/DevOps Candidate: AWS Solutions competency subsumes "AWS" and acronym "Amazon Web Services"', () => {
    const profile = {
      skills: ['AWS Cloud Architecture & Solutions', 'Docker Containers'],
      experience: []
    };
    const candidates = ['AWS', 'Amazon Web Services'];
    const buckets = classifyRequirementsIntoBuckets(candidates, profile);
    assert.ok(buckets.existing.some(e => e.term === 'AWS'), 'AWS should be subsumed');
    assert.ok(buckets.existing.some(e => e.term === 'Amazon Web Services'), 'Amazon Web Services should be subsumed');
    assert.equal(buckets.hardGap.length, 0, 'No false gaps for AWS variants');
  });

  await t.test('4. Boundary Safety: Java is NOT subsumed by JavaScript; C is NOT subsumed by CSS', () => {
    const profile = {
      skills: ['JavaScript', 'CSS3', 'HTML5'],
      experience: []
    };
    const candidates = ['Java', 'C'];
    const buckets = classifyRequirementsIntoBuckets(candidates, profile);
    assert.ok(buckets.hardGap.some(g => g.term === 'Java'), 'Java must remain a hard gap when candidate only knows JavaScript');
    assert.ok(buckets.hardGap.some(g => g.term === 'C'), 'C must remain a hard gap when candidate only knows CSS');
  });
});

test('Phase 81: Dynamic Profile-First Category Clustering & Sibling Reconciler', async (t) => {
  await t.test('1. resolveNearestCategory dynamically matches sibling categories sharing core stems', () => {
    const availHealthcare = ['Clinical Nursing & Patient Care', 'Medical Devices'];
    assert.equal(
      resolveNearestCategory('Clinical Care & Inpatient Services', availHealthcare),
      'Clinical Nursing & Patient Care',
      'Should dynamically consolidate into candidate existing clinical category'
    );

    const availFinance = ['Financial Reporting & Compliance', 'Taxation'];
    assert.equal(
      resolveNearestCategory('Corporate Accounting & Financial Statements', availFinance),
      'Financial Reporting & Compliance',
      'Should dynamically consolidate into candidate existing financial category'
    );

    const availTech = ['SQL & Querying', 'Databases & Cloud'];
    assert.equal(
      resolveNearestCategory('SQL & Databases', availTech),
      'SQL & Querying',
      'Should dynamically consolidate SQL & Databases into SQL & Querying'
    );
  });

  await t.test('2. reconcileSkillsWithMasterProfile produces zero duplicate sibling categories', () => {
    const candidateProfile = {
      skills_categorized: [
        {
          category: 'SQL & Querying',
          items: ['SQL', 'Window Functions', 'T-SQL']
        },
        {
          category: 'BI & Visualization',
          items: ['Power BI', 'DAX']
        }
      ]
    };

    const confirmedAdditions = [
      {
        name: 'PostgreSQL',
        category: 'SQL & Databases' // Divergent sibling category
      },
      {
        name: 'Power Query',
        category: 'Analytics & Reporting' // Sibling to BI & Visualization
      }
    ];

    const reconciled = reconcileSkillsWithMasterProfile(candidateProfile, confirmedAdditions);
    assert.ok(reconciled['SQL & Querying'], 'SQL & Querying should exist');
    assert.equal(reconciled['SQL & Databases'], undefined, 'SQL & Databases must NOT spawn a duplicate sibling category');
    assert.ok(reconciled['SQL & Querying'].includes('PostgreSQL'), 'PostgreSQL must merge into SQL & Querying');
    assert.equal(reconciled['Confirmed Additions'], undefined, 'No Confirmed Additions label');
  });
});

test('Phase 81: Universal Global Education Normalizer (cleanInstitutionAndDegree)', async (t) => {
  await t.test('1. India: Cleans errant commas and parenthesis in state-affiliated collegiate institutions', () => {
    const raw = 'Kakatiya, Institute of Technology & Science (, Kakatiya, University), Warangal, India.';
    const cleaned = cleanInstitutionAndDegree(raw);
    assert.equal(cleaned, 'Kakatiya Institute of Technology & Science (Kakatiya University), Warangal, India');
  });

  await t.test('2. United States: Preserves city/state commas while fixing pre-keyword commas', () => {
    const raw = 'Georgia, Institute of Technology, Atlanta, GA.';
    const cleaned = cleanInstitutionAndDegree(raw);
    assert.equal(cleaned, 'Georgia Institute of Technology, Atlanta, GA');
  });

  await t.test('3. United Kingdom: Cleans collegiate university brackets and delimiters', () => {
    const raw = 'Trinity, College (, University of Cambridge), Cambridge, UK.';
    const cleaned = cleanInstitutionAndDegree(raw);
    assert.equal(cleaned, 'Trinity College (University of Cambridge), Cambridge, UK');
  });

  await t.test('4. Canada: Normalizes bilingual/provincial faculty brackets', () => {
    const raw = 'University of Toronto (Faculty of Applied Science & Engineering), Toronto, ON, Canada.';
    const cleaned = cleanInstitutionAndDegree(raw);
    assert.equal(cleaned, 'University of Toronto (Faculty of Applied Science & Engineering), Toronto, ON, Canada');
  });

  await t.test('5. Germany & Europe: Cleans technical university formats and trailing open parens', () => {
    const raw = 'Technical, University of Munich (TUM), Munich, Germany.';
    const cleaned = cleanInstitutionAndDegree(raw);
    assert.equal(cleaned, 'Technical University of Munich (TUM), Munich, Germany');

    const brokenParen = 'Bachelor of Technology (';
    assert.equal(cleanInstitutionAndDegree(brokenParen), 'Bachelor of Technology');
  });
});

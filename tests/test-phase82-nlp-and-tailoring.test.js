'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');

const { isLegitimateCompetency } = require('../scripts/engine/term-matcher');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { starcomJd } = require('./test-starcom-inspect');
const {
  enrichExperienceWithConfirmedSkills,
  tailorResume
} = require('../scripts/engine/tailor-engine');

test('Phase 82 - NLP Part-of-Speech & Linguistic Boundary Competency Gating', async (t) => {
  await t.test('1. Strictly rejects single-word adverbs', () => {
    const adverbs = ['Technically', 'technically', 'Directly', 'Effectively', 'Seamlessly', 'Quickly', 'Actively'];
    for (const adv of adverbs) {
      assert.equal(isLegitimateCompetency(adv), false, `Adverb "${adv}" must be rejected as a competency`);
    }
  });

  await t.test('2. Strictly rejects bare gerunds and imperative verbs', () => {
    const verbs = ['Planning', 'planning', 'Buying', 'buying', 'Create', 'Learn', 'Translate', 'Provide', 'Cope', 'Deliver'];
    for (const v of verbs) {
      assert.equal(isLegitimateCompetency(v), false, `Bare verb/gerund "${v}" must be rejected as a competency`);
    }
  });

  await t.test('3. Strictly rejects bare adjectives without substantive noun usage', () => {
    const adjs = ['Effective', 'Strong', 'Capable', 'Proficient', 'Excellent', 'Autonomous'];
    for (const adj of adjs) {
      assert.equal(isLegitimateCompetency(adj), false, `Bare adjective "${adj}" must be rejected as a competency`);
    }
  });

  await t.test('4. Strictly rejects dangling connectors, fragments, and numerical ranges', () => {
    const frags = ['Buying and', 'or 1 – 2 years', 'upon request', '3-4', '1-2', '3 – 4', 'and/or'];
    for (const f of frags) {
      assert.equal(isLegitimateCompetency(f), false, `Fragment/range "${f}" must be rejected as a competency`);
    }
  });

  await t.test('5. Rejects structural document headers and boilerplate phrases', () => {
    const headers = ['Additional Information', 'Accommodations', 'Equal Opportunity', 'Company Overview', 'Job Details', 'Notice'];
    for (const h of headers) {
      assert.equal(isLegitimateCompetency(h), false, `Header/boilerplate "${h}" must be rejected as a competency`);
    }
  });

  await t.test('6. Rejects organization entities with company/agency suffixes', () => {
    const orgs = ['Publicis Media', 'Omnicom Group', 'WPP Agency'];
    for (const org of orgs) {
      assert.equal(isLegitimateCompetency(org), false, `Organization entity "${org}" must be rejected as a competency`);
    }
  });

  await t.test('7. Preserves legitimate technical tools, acronyms, and domain skills across industries', () => {
    const legitimate = [
      'SQL', 'API', 'SFTP', 'Datorama', 'DoubleClick', 'Google Analytics', 'Adobe Omniture',
      'Adobe Media Optimizer', 'Sizmek', 'Power BI', 'Spring Boot', 'Python', 'Docker',
      'Kubernetes', 'DAX', 'Power Query', 'Data Science', 'Digital Media',
      // Healthcare
      'PICU', 'RN', 'Triage', 'Patient Care',
      // Finance
      'GAAP', 'SEC Reporting', 'General Ledger', 'Account Reconciliation'
    ];
    for (const item of legitimate) {
      assert.equal(isLegitimateCompetency(item), true, `Legitimate competency "${item}" must be preserved`);
    }
  });
});

test('Phase 82 - Starcom Canada MarTech & Data Intelligence Extraction Quality', () => {
  const options = {
    targetRole: 'Specialist, MarTech & Data Intelligence',
    company: 'Starcom Canada'
  };
  const profile = {
    skills: ['SQL', 'Power BI', 'Python', 'Excel'],
    experience: []
  };

  const res = extractRoleRequirements(starcomJd, profile, options);
  const allCandidatesLower = res.allCandidates.map(c => c.toLowerCase());

  // Prohibited noise words MUST NOT appear
  assert.equal(allCandidatesLower.includes('technically'), false, '"Technically" must NOT be extracted');
  assert.equal(allCandidatesLower.includes('planning'), false, '"Planning" must NOT be extracted');
  assert.equal(allCandidatesLower.includes('buying'), false, '"Buying" must NOT be extracted');
  assert.equal(allCandidatesLower.includes('accommodations'), false, '"Accommodations" must NOT be extracted');
  assert.equal(allCandidatesLower.includes('additional information'), false, '"Additional Information" must NOT be extracted');
  assert.equal(allCandidatesLower.includes('starcom'), false, '"Starcom" must NOT be extracted');
  assert.equal(allCandidatesLower.includes('publicis'), false, '"Publicis" must NOT be extracted');
  assert.equal(allCandidatesLower.includes('publicis media'), false, '"Publicis Media" must NOT be extracted');
  assert.equal(allCandidatesLower.includes('driven attribution'), false, '"Driven Attribution" must NOT be extracted');

  // Must-have technical platforms MUST be cleanly extracted
  assert.ok(allCandidatesLower.includes('doubleclick'), 'Must extract DoubleClick');
  assert.ok(allCandidatesLower.includes('adobe media optimizer'), 'Must extract Adobe Media Optimizer');
  assert.ok(allCandidatesLower.includes('sizmek'), 'Must extract Sizmek');
  assert.ok(allCandidatesLower.includes('google analytics'), 'Must extract Google Analytics');
  assert.ok(allCandidatesLower.includes('adobe omniture'), 'Must extract Adobe Omniture');
  assert.ok(allCandidatesLower.includes('datorama'), 'Must extract Datorama');
  assert.ok(allCandidatesLower.includes('sftp'), 'Must extract SFTP');
  assert.ok(allCandidatesLower.includes('api'), 'Must extract API');

  // Verify list splitting: Google Analytics and Adobe Omniture are separate
  assert.equal(allCandidatesLower.includes('google analytics or adobe omniture'), false, 'Lists with "or" must be split');
});

test('Phase 82 - Natural Multi-Domain Bullet Weaving (Zero Robotic Fallback)', () => {
  const sampleExperience = [
    {
      company: 'Data Insights Corp',
      role: 'Analytics Specialist',
      bullets: [
        { text: 'Built automated ingestion pipelines to ingest multi-source marketing data.', source_refs: [0] },
        { text: 'Designed interactive executive dashboards tracking key performance metrics.', source_refs: [0] }
      ]
    }
  ];

  const confirmed = [
    { name: 'Datorama', category: 'MarTech' },
    { name: 'SFTP', category: 'Data Integration' },
    { name: 'Technically', category: 'Invalid' } // Should be ignored
  ];

  const enriched = enrichExperienceWithConfirmedSkills(sampleExperience, confirmed);

  // Collect all text from enriched bullets
  const allText = enriched.flatMap(e => e.bullets.map(b => typeof b === 'object' ? b.text : b)).join(' ');

  // Robotic template must NEVER appear
  assert.equal(allText.includes(', leveraging Technically to enhance workflow efficiency and execution accuracy.'), false);
  assert.equal(allText.includes('to enhance workflow efficiency and execution accuracy.'), false, 'Robotic fallback template must be eradicated');

  // Technically must not be woven anywhere
  assert.equal(/\bTechnically\b/i.test(allText), false, 'Invalid non-competency "Technically" must never be woven');

  // Legitimate skills must be woven with domain-grounded phrasing
  assert.ok(allText.includes('Datorama'), 'Datorama must be woven');
  assert.ok(allText.includes('SFTP'), 'SFTP must be woven');
});

test('Phase 82 - Cross-Domain Universality (Clinical Nursing & Finance Requirements)', () => {
  const clinicalJd = `
Job Title: Registered Nurse - Pediatric Intensive Care Unit (PICU)
Hospital: Toronto General Hospital
Qualifications & Requirements:
• Current RN registration in good standing
• Minimum 2 years experience in PICU or critical care nursing
• Strong competency in Patient Care, Triage, and clinical documentation using EHR/Epic
• Experience with Pediatric Advanced Life Support (PALS)
  `;

  const nurseReqs = extractRoleRequirements(clinicalJd, {}, { targetRole: 'Registered Nurse', company: 'Toronto General Hospital' });
  const nurseSkills = nurseReqs.allCandidates.map(c => c.toLowerCase());

  assert.ok(nurseSkills.some(s => s.includes('picu') || s.includes('rn') || s.includes('triage') || s.includes('patient care')), 'Must extract clinical nursing competencies');
  assert.equal(nurseSkills.includes('hospital'), false, '"hospital" must not be extracted');

  const financeJd = `
Job Title: Senior Financial Analyst
Company: Scotiabank
Requirements:
• CPA designation or equivalent financial credential
• 4+ years in financial reporting adhering to GAAP standards
• Extensive experience in General Ledger reconciliation, Variance Analysis, and SEC Reporting
• Proficient in advanced financial modeling with Excel
  `;

  const finReqs = extractRoleRequirements(financeJd, {}, { targetRole: 'Senior Financial Analyst', company: 'Scotiabank' });
  const finSkills = finReqs.allCandidates.map(c => c.toLowerCase());

  assert.ok(finSkills.some(s => s.includes('gaap') || s.includes('general ledger') || s.includes('sec reporting')), 'Must extract finance competencies');
  assert.equal(finSkills.includes('scotiabank'), false, 'Company name must not be extracted');
});

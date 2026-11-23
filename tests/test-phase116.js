'use strict';

const assert = require('assert');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');

async function runTests() {
  console.log('\n🧪 Phase 116 Verification: 5-Persona Global E2E Tailoring Quality Audit');

  const personas = [
    {
      name: 'Healthcare / ICU Nurse (London, UK)',
      profile: {
        name: 'Elena Rostova',
        title: 'ICU Registered Nurse',
        summary: 'Critical care RN with 6 years in ICU and EHR documentation.',
        skills: ['RN', 'BLS', 'Epic (Inpatient, ICU)', 'Ventilator Management, Triage'],
        experience: [{
          title: 'ICU Registered Nurse',
          company: 'St Thomas Hospital',
          location: 'London, UK',
          dates: '2020 - 2025',
          bullets: [
            'Administered titrated vasoactive IV drips and continuous cardiac telemetry across 20-bed ICU.',
            'Documented patient assessments in Epic EHR and led shift handoffs.',
            'Administered titrated vasoactive IV drips and cardiac telemetry in 20-bed ICU.',
            'Trained 5 junior nurses on BLS and ventilator protocols.'
          ]
        }]
      },
      job: {
        title: 'Senior Critical Care Nurse',
        company: 'NHS Trust',
        location: 'London, UK',
        description: 'Qualifications:\n- Active RN, BLS, ACLS, Epic EHR, ICU, Ventilator Management, Hemodynamic Monitoring.\nResponsibilities:\n- Monitor critically ill patients and manage acute hemodynamic medications.'
      },
      expectedExisting: ['Active RN', 'BLS', 'Ventilator Management', 'Epic EHR'],
      forbiddenInGaps: ['Ventilator Management', 'Epic EHR', 'ICU', 'Monitor critically ill patients']
    },
    {
      name: 'Finance / Senior Accountant (Chicago, US)',
      profile: {
        name: 'Marcus Vance',
        title: 'Senior Accountant',
        summary: 'CPA with 5 years in US GAAP and month-end close.',
        skills: ['CPA', 'US GAAP (ASC 606, SOX)', 'General Ledger, SAP FICO'],
        experience: [{
          title: 'Senior Accountant',
          company: 'KPMG',
          location: 'Chicago, US',
          dates: '2020 - 2025',
          bullets: [
            'Prepared ASC 606 revenue schedules and month-end close reconciliations.',
            'Executed SOX 404 internal controls testing across ERP ledgers.'
          ]
        }]
      },
      job: {
        title: 'Accounting Manager',
        company: 'Stripe',
        location: 'San Francisco, US',
        description: 'Requirements:\n- CPA, US GAAP, ASC 606, SOX, SAP FICO, NetSuite, SEC Reporting.\nResponsibilities:\n- Lead GAAP-compliant financial close and revenue recognition.'
      },
      expectedExisting: ['CPA', 'US GAAP', 'ASC 606', 'SOX', 'SAP FICO'],
      forbiddenInGaps: ['ASC 606', 'SOX', 'SAP FICO', 'Lead GAAP-compliant financial close', 'Lead GAAP-compliant']
    },
    {
      name: 'Mechanical Engineering (Munich, Germany)',
      profile: {
        name: 'Lukas Weber',
        title: 'Mechanical Design Engineer',
        summary: 'Mechanical Engineer experienced in CAD and finite element simulation.',
        skills: ['AutoCAD', 'SolidWorks (FEA, GD&T)', 'ISO 9001'],
        experience: [{
          title: 'Mechanical Design Engineer',
          company: 'Siemens',
          location: 'Munich, Germany',
          dates: '2021 - 2025',
          bullets: ['Modeled precision assemblies in SolidWorks and validated thermal stress via FEA.']
        }]
      },
      job: {
        title: 'Senior Mechanical Engineer',
        company: 'Bosch',
        location: 'Stuttgart, Germany',
        description: 'Requirements:\n- SolidWorks, AutoCAD, FEA, GD&T, ANSYS, ISO 9001.\nResponsibilities:\n- Design mechanical subsystems and oversee DFM reviews.'
      },
      expectedExisting: ['SolidWorks', 'AutoCAD', 'FEA', 'GD&T', 'ISO 9001'],
      forbiddenInGaps: ['FEA', 'GD&T', 'Design mechanical subsystems']
    },
    {
      name: 'Operations / Supply Chain (Singapore)',
      profile: {
        name: 'Wei Chen',
        title: 'Supply Chain Manager',
        summary: 'Supply Chain Manager with SAP ERP and Lean Six Sigma background.',
        skills: ['SAP (WMS, Procurement)', 'Lean Six Sigma'],
        experience: [{
          title: 'Supply Chain Manager',
          company: 'DHL Global',
          location: 'Singapore',
          dates: '2020 - 2025',
          bullets: ['Directed SAP WMS inventory operations and vendor procurement SLAs.']
        }]
      },
      job: {
        title: 'Regional Supply Chain Lead',
        company: 'Maersk',
        location: 'Singapore',
        description: 'Requirements:\n- SAP, WMS, Procurement, Lean Six Sigma, Demand Forecasting.\nResponsibilities:\n- Coordinate regional logistics and streamline vendor workflows.'
      },
      expectedExisting: ['SAP', 'WMS', 'Procurement', 'Lean Six Sigma'],
      forbiddenInGaps: ['WMS', 'Procurement', 'Coordinate regional logistics']
    },
    {
      name: 'Marketing / Growth (Bengaluru, India)',
      profile: {
        name: 'Ananya Sharma',
        title: 'Growth Marketing Specialist',
        summary: 'Growth Marketer skilled in SEO and CRM lifecycle automation.',
        skills: ['SEO, Google Analytics', 'HubSpot (A/B Testing)'],
        experience: [{
          title: 'Growth Marketing Specialist',
          company: 'Razorpay',
          location: 'Bengaluru, India',
          dates: '2021 - 2025',
          bullets: ['Managed HubSpot lifecycle campaigns and Google Analytics conversion funnels.']
        }]
      },
      job: {
        title: 'Performance Marketing Lead',
        company: 'Freshworks',
        location: 'Chennai, India',
        description: 'Requirements:\n- SEO, Google Analytics, HubSpot, A/B Testing, Salesforce.\nResponsibilities:\n- Drive demand generation and evaluate campaign ROI.'
      },
      expectedExisting: ['SEO', 'Google Analytics', 'HubSpot', 'A/B Testing'],
      forbiddenInGaps: ['Google Analytics', 'A/B Testing', 'Drive demand generation']
    }
  ];

  for (const p of personas) {
    const drafted = await draftTailoredApplication(p.profile, p.job, { skipLlm: true });
    const existingLower = drafted.gapAnalysis.existing.map(s => s.toLowerCase());
    const supportedLower = drafted.gapAnalysis.supportedByResume.map(s => s.toLowerCase());
    const gapLower = drafted.gapAnalysis.gap.map(s => s.toLowerCase());

    for (const exp of p.expectedExisting) {
      assert.ok(existingLower.includes(exp.toLowerCase()), `[${p.name}] Expected "${exp}" in existing, got: ${drafted.gapAnalysis.existing.join(', ')}`);
      assert.ok(!supportedLower.includes(exp.toLowerCase()), `[${p.name}] "${exp}" must NOT be in supportedByResume`);
    }
    for (const forb of p.forbiddenInGaps) {
      assert.ok(!gapLower.includes(forb.toLowerCase()), `[${p.name}] Forbidden "${forb}" leaked into gap: ${drafted.gapAnalysis.gap.join(', ')}`);
    }

    assert.ok(
      !/demonstrated background in (?:administered|prepared|modeled|directed|managed)/i.test(drafted.tailoredSummary),
      `[${p.name}] Ungrammatical summary slop detected: ${drafted.tailoredSummary}`
    );

    const cov = computeKeywordCoverage({
      jdText: p.job.description,
      jdRequirements: [...drafted.gapAnalysis.existing, ...drafted.gapAnalysis.gap],
      tailoredResume: { summary: drafted.tailoredSummary, skills: drafted.categorizedSkills, experience: drafted.tailoredExperience },
      masterProfile: p.profile,
      gapAnalysis: drafted.gapAnalysis
    });
    assert.strictEqual(cov.missingCount, drafted.gapAnalysis.gap.length, `[${p.name}] Single-source gap count mismatch`);

    const diff = generateTailoringDiff({
      masterProfile: p.profile,
      tailoredResume: { summary: drafted.tailoredSummary, skills: drafted.categorizedSkills, experience: drafted.tailoredExperience },
      jobContext: { title: p.job.title, company: p.job.company, description: p.job.description }
    });
    assert.ok(diff.rolesDiff.length === p.profile.experience.length, `[${p.name}] All roles preserved`);
    console.log(`  ✅ ${p.name}: 0 false confirmations, clean summary, 0 task-verb gaps, matched=${cov.matchedCount} missing=${cov.missingCount}`);
  }

  console.log('\n🎉 Phase 116 Verification Complete (All 5 Global Personas Passed E2E)\n');
}

runTests().catch(err => {
  console.error('❌ Phase 116 test failed:', err);
  process.exit(1);
});

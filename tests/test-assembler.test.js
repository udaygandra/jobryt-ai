const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { assembleDeterministicPackage } = require('../scripts/engine/tailor-engine');
const { validateTailored } = require('../scripts/engine/validate-tailored');
const { analyzeJobDescription } = require('../scripts/engine/jd-analyzer');
const { matchKeyphrases } = require('../scripts/engine/term-matcher');

test('Wave 4 Assembler - Assembles valid package passing validation for Nurse', () => {
  const profile = {
    name: 'Sarah Jenkins, RN',
    profession: 'Registered Nurse',
    target_titles: ['ICU Registered Nurse', 'Staff Nurse'],
    domains: ['Critical Care', 'Intensive Care Unit (ICU)'],
    years_of_experience: 6,
    skills: ['Critical Care Nursing', 'BLS', 'ACLS', 'IV Therapy', 'Patient Assessment', 'Ventilator Management', 'Epic EHR (proficient)'],
    skills_categorized: [
      { category: 'Clinical Competencies', items: ['Critical Care Nursing', 'BLS', 'ACLS', 'IV Therapy', 'Patient Assessment'] },
      { category: 'Systems & Equipment', items: ['Ventilator Management', 'Epic EHR (proficient)'] }
    ],
    experience: [
      {
        id: 'exp-n1',
        role: 'Staff Nurse - ICU',
        company: 'Mercy Hospital',
        dates: '2020 - Present',
        bullets: [
          'Managed direct clinical care for 4-6 critical care patients per shift in a 24-bed intensive care unit.',
          'Administered IV medications and monitored hemodynamics utilizing Epic EHR.',
          'Maintained 100% compliance with clinical documentation standards and infection control protocols.'
        ]
      }
    ]
  };

  const jdPath = path.join(__dirname, 'fixtures', 'tailoring', 'jds', 'nurse.txt');
  const jdText = fs.existsSync(jdPath) ? fs.readFileSync(jdPath, 'utf8') : 'ICU Registered Nurse needed at City Hospital. Requires ACLS, BLS, Critical Care Nursing, and IV Therapy.';

  const pkg = assembleDeterministicPackage({
    profile,
    company: 'St. Jude Hospital',
    targetRole: 'Staff Nurse',
    confirmedAdditions: []
  });

  assert.ok(pkg, 'Must return assembled package');
  assert.equal(pkg.tailored_role_title, 'Staff Nurse');

  // Summary structure check
  const sentences = pkg.tailored_summary.split(/(?<=[.!?])\s+/).filter(s => s.trim().length > 0);
  assert.equal(sentences.length, 3, `Summary must have exactly 3 sentences, got ${sentences.length}`);

  const words = pkg.tailored_summary.trim().split(/\s+/);
  assert.ok(words.length >= 50 && words.length <= 80, `Summary word count should be 50-80 words, got ${words.length}`);

  // No first-person pronouns
  assert.ok(!/\b(i|me|my|we|our)\b/i.test(pkg.tailored_summary), 'Summary must not contain first person');

  // Core competencies & categorized skills
  assert.ok(Array.isArray(pkg.core_competencies), 'core_competencies must be array');
  assert.ok(pkg.core_competencies.length <= 12, 'core_competencies <= 12');
  assert.ok(pkg.categorized_skills['Clinical Competencies'].includes('Critical Care Nursing'));

  // Truth-lock validation
  const valReport = validateTailored(pkg, {
    profile,
    company: 'St. Jude Hospital',
    targetRole: 'Staff Nurse',
    confirmedAdditions: []
  });

  assert.equal(valReport.valid, true, `Validation failed with errors: ${JSON.stringify(valReport.errors)}`);
});

test('Wave 4 Assembler - Assembles valid package for Accountant with zero employer leak', () => {
  const profile = {
    name: 'Marcus Vance, CPA',
    profession: 'Senior Accountant',
    target_titles: ['Senior Accountant', 'Accounting Manager'],
    domains: ['Financial Reporting', 'Corporate Tax'],
    years_of_experience: 7,
    skills: ['US GAAP', 'Financial Modeling', 'Variance Analysis', 'General Ledger', 'QuickBooks Online', 'SAP ERP (Familiar)', 'Excel (Advanced)'],
    skills_categorized: [
      { category: 'Accounting Standards', items: ['US GAAP', 'General Ledger', 'Variance Analysis'] },
      { category: 'Software & Tools', items: ['SAP ERP (Familiar)', 'QuickBooks Online', 'Excel (Advanced)'] }
    ],
    experience: [
      {
        id: 'exp-a1',
        role: 'Senior Accountant',
        company: 'Apex Logistics',
        dates: '2019 - Present',
        bullets: [
          'Led month-end financial close cycle across 14 operating entities reducing close time from 10 days to 6 days.',
          'Performed quarterly balance sheet reconciliations and variance analysis in compliance with US GAAP.',
          'Automated financial statement schedules in Excel saving 15 hours per month.'
        ]
      }
    ]
  };

  const pkg = assembleDeterministicPackage({
    profile,
    company: 'Goldman Sachs',
    targetRole: 'Senior Accountant',
    confirmedAdditions: []
  });

  assert.ok(pkg);
  assert.equal(pkg.tailored_role_title, 'Senior Accountant');

  // Zero employer leak in resume
  assert.ok(!pkg.tailored_summary.includes('Goldman Sachs'), 'Employer name must not appear in summary');
  for (const exp of pkg.tailored_experience) {
    for (const b of exp.bullets) {
      assert.ok(!b.text.includes('Goldman Sachs'), 'Employer name must not appear in experience bullets');
    }
  }

  // Cover letter must include employer name
  assert.ok(pkg.cover_letter.includes('Goldman Sachs'), 'Cover letter must be addressed to employer');

  // Validation
  const valReport = validateTailored(pkg, {
    profile,
    company: 'Goldman Sachs',
    targetRole: 'Senior Accountant',
    confirmedAdditions: []
  });

  assert.equal(valReport.valid, true, `Validation errors: ${JSON.stringify(valReport.errors)}`);
});

test('Wave 4 Assembler - Preserves 100% of skills across categories without dropping any', () => {
  const profile = {
    name: 'David Chen',
    profession: 'Mechanical Engineer',
    target_titles: ['Mechanical Design Engineer'],
    domains: ['Automotive CAD', 'Thermal Simulation'],
    years_of_experience: 5,
    skills: ['SolidWorks', 'AutoCAD (intermediate)', 'FEA', 'GD&T', 'Ansys', 'DFM', 'CNC Machining', 'Python (basic)'],
    skills_categorized: [
      { category: 'CAD & Design', items: ['SolidWorks', 'AutoCAD (intermediate)', 'GD&T', 'DFM'] },
      { category: 'Analysis & Simulation', items: ['FEA', 'Ansys'] },
      { category: 'Manufacturing & Tools', items: ['CNC Machining', 'Python (basic)'] }
    ],
    experience: [
      {
        id: 'exp-m1',
        role: 'Mechanical Engineer',
        company: 'BorgWarner',
        dates: '2021 - Present',
        bullets: [
          'Designed precision aluminum housings using SolidWorks and applied GD&T standards.',
          'Performed thermal FEA simulations in Ansys identifying hotspot reductions of 12%.'
        ]
      }
    ]
  };

  const pkg = assembleDeterministicPackage({
    profile,
    company: 'Tesla',
    targetRole: 'Mechanical Design Engineer',
    confirmedAdditions: []
  });

  let totalCategorizedSkills = 0;
  for (const list of Object.values(pkg.categorized_skills)) {
    totalCategorizedSkills += list.length;
  }

  assert.equal(totalCategorizedSkills, 8, `Expected all 8 skills preserved, found ${totalCategorizedSkills}`);
  assert.ok(pkg.categorized_skills['CAD & Design'].includes('AutoCAD (intermediate)'), 'Verbatim qualifier preserved');
  assert.ok(pkg.categorized_skills['Manufacturing & Tools'].includes('Python (basic)'), 'Basic qualifier preserved');

  const valReport = validateTailored(pkg, {
    profile,
    company: 'Tesla',
    targetRole: 'Mechanical Design Engineer',
    confirmedAdditions: []
  });

  assert.equal(valReport.valid, true, `Validation errors: ${JSON.stringify(valReport.errors)}`);
});

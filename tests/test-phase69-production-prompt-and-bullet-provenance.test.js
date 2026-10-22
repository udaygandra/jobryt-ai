const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { buildDynamicGenerationPrompt } = require('../scripts/engine/llm-provider');
const {
  tailorJobApplication,
  resolveGuardedRoleTitle,
  sanitizeJobTitle,
  getTailoredArtifactPaths
} = require('../scripts/engine/tailor-engine');
const { buildFullDepthResumePdf } = require('../scripts/engine/generate-resume-pdf');
const { buildFullDepthResumeDocx } = require('../scripts/engine/generate-resume-docx');

// Multi-Domain Candidate Fixtures
const nurseCandidate = {
  name: 'Sarah Jenkins, RN',
  profession: 'Registered Nurse',
  years_of_experience: 5,
  target_titles: ['Registered Nurse', 'ICU Staff Nurse', 'Clinical Care Coordinator'],
  contact: { email: 'sarah.nurse@example.ca', phone: '+1-416-555-0199', status: 'Citizen' },
  locations: ['Toronto, ON, Canada'],
  skills: ['Patient Triage', 'ICU Care', 'Epic EHR', 'IV Therapy', 'BLS/ACLS Certified', 'Medication Administration'],
  skills_categorized: [
    { category: 'Clinical Competencies', items: ['Patient Triage', 'ICU Care', 'IV Therapy', 'Medication Administration'] },
    { category: 'Certifications & Systems', items: ['Epic EHR', 'BLS/ACLS Certified'] }
  ],
  experience: [
    {
      id: 'nurse-exp-1',
      role: 'Staff Nurse',
      role_descriptor: 'Intensive Care Unit (ICU)',
      company: 'Toronto General Hospital',
      location: 'Toronto, ON',
      dates: '2021-03 - Present',
      bullets: [
        'Managed critical care for 12+ ventilated patients daily across high-acuity surgical ICU.',
        'Documented clinical vital signs and administered IV infusions via Epic EHR with zero medication errors.'
      ]
    }
  ]
};

const mechEngCandidate = {
  name: 'Oliver Clarke',
  profession: 'Mechanical Engineer',
  years_of_experience: 7,
  target_titles: ['Mechanical Design Engineer', 'CAD Engineer'],
  contact: { email: 'o.clarke@example.co.uk', phone: '+44-20-7946-0912' },
  locations: ['London, UK'],
  skills: ['SolidWorks', 'AutoCAD (intermediate)', 'Finite Element Analysis (FEA)', 'Thermal Modeling', 'GD&T', 'ISO 9001'],
  skills_categorized: [
    { category: 'CAD & Simulation', items: ['SolidWorks', 'AutoCAD (intermediate)', 'Finite Element Analysis (FEA)', 'Thermal Modeling'] },
    { category: 'Standards & Quality', items: ['GD&T', 'ISO 9001'] }
  ],
  experience: [
    {
      id: 'mech-exp-1',
      role: 'Mechanical Engineer',
      role_descriptor: 'Commercial HVAC Systems',
      company: 'AeroThermal Ltd',
      location: 'London, UK',
      dates: '2019-05 - Present',
      bullets: [
        'Designed custom thermal heat exchangers using SolidWorks reducing prototype lead time by 30%.',
        'Conducted finite element analysis (FEA) simulations to ensure structural integrity under 500 PSI.'
      ]
    }
  ]
};

const accountantCandidate = {
  name: 'Marcus Vance',
  profession: 'Staff Accountant',
  years_of_experience: 4,
  target_titles: ['Staff Accountant', 'Senior Accountant'],
  contact: { email: 'marcus.vance@example.com', phone: '+1-212-555-8833' },
  locations: ['New York, NY, USA'],
  skills: ['US GAAP', 'Financial Modeling', 'QuickBooks', 'SAP ERP', 'Variance Analysis', 'Account Reconciliation'],
  skills_categorized: [
    { category: 'Accounting Standards', items: ['US GAAP', 'Account Reconciliation', 'Variance Analysis'] },
    { category: 'Financial Systems', items: ['QuickBooks', 'SAP ERP', 'Financial Modeling'] }
  ],
  experience: [
    {
      id: 'acc-exp-1',
      role: 'Staff Accountant',
      role_descriptor: 'Corporate Treasury',
      company: 'Beacon Financial Partners',
      location: 'New York, NY',
      dates: '2022-02 - Present',
      bullets: [
        'Reconciled monthly general ledger accounts for 15 legal entities adhering to US GAAP.',
        'Automated variance analysis reporting in SAP ERP cutting month-end close cycle by 2 business days.'
      ]
    }
  ]
};

test('Phase 69 - 1. Universal Multi-Career Prompt & Variable Injection', (t) => {
  const prompt = buildDynamicGenerationPrompt({
    profile: nurseCandidate,
    jdText: 'Looking for an ICU Registered Nurse with Epic EHR experience at Mount Sinai Health.',
    targetRole: 'Registered Nurse (Job #RN-402)',
    companyName: 'Mount Sinai Health',
    guardedTitle: 'Registered Nurse',
    yearsExperience: '5 years',
    confirmedAdditions: ['PALS Certification']
  });

  // Verify non-negotiable truth rules & provenance
  assert(prompt.includes('NON-NEGOTIABLE TRUTH RULES'), 'Prompt must contain NON-NEGOTIABLE TRUTH RULES');
  assert(prompt.includes('EMPLOYMENT FACTS ARE LOCKED'), 'Prompt must lock employment facts');
  assert(prompt.includes('role_descriptor'), 'Prompt must mandate role_descriptor copying');
  assert(prompt.includes('SKILLS ARE COPIED VERBATIM, QUALIFIERS INCLUDED'), 'Prompt must enforce verbatim skill qualifiers');
  assert(prompt.includes('THE EMPLOYER\'S NAME NEVER APPEARS'), 'Prompt must enforce Rule 8 employer name isolation');
  assert(prompt.includes('FIT ASSESSMENT (do this first)'), 'Prompt must contain Fit Assessment protocol');

  // Verify universal multi-domain guidance
  assert(prompt.includes('Electronic Health Records (EHR)'), 'Multi-domain: Healthcare EHR acronym');
  assert(prompt.includes('Computer-Aided Design (CAD)'), 'Multi-domain: Engineering CAD acronym');
  assert(prompt.includes('Generally Accepted Accounting Principles (GAAP)'), 'Multi-domain: Finance GAAP acronym');
  assert(prompt.includes('Enterprise Resource Planning (ERP)'), 'Multi-domain: Operations ERP acronym');

  // Verify provenance requirement in JSON schema
  assert(prompt.includes('"source_refs"'), 'Prompt must require source_refs on experience bullets');
  assert(prompt.includes('"fit_level"'), 'Prompt must require fit_level in JSON schema');
  assert(prompt.includes('"fit_note"'), 'Prompt must require fit_note in JSON schema');
  assert(prompt.includes('"headline_keywords"'), 'Prompt must require headline_keywords');

  // Verify injected candidate variables
  assert(prompt.includes('Guarded headline title: Registered Nurse'), 'Injected guarded headline title');
  assert(prompt.includes('Total years of experience: 5 years'), 'Injected years of experience');
  assert(prompt.includes('Sarah Jenkins, RN'), 'Injected candidate name in profile JSON');
  assert(prompt.includes('PALS Certification'), 'Injected confirmed additions');
});

test('Phase 69 - 2. Domain-Agnostic Fallback Invariant (Zero Hardcoded Data Analytics)', async (t) => {
  // Test that a Mechanical Engineer fallback does NOT output "data solutions" or "energy trading"
  const job = { id: 'test-job-mech-69', title: 'Mechanical Engineer', score: 90 };
  const tailored = await tailorJobApplication({
    job,
    profile: mechEngCandidate,
    targetRole: 'Mechanical Design Engineer',
    company: 'Dyson Technologies',
    forceRegenerate: true,
    shouldPersist: false
  });

  assert.strictEqual(tailored.tailored_role_title, 'Mechanical Design Engineer', 'Role title respected');
  
  // Verify summary and cover letter are professional and completely free of hardcoded data-analyst text
  assert(!tailored.tailored_summary.toLowerCase().includes('data solutions'), 'Must not contain hardcoded data solutions');
  assert(!tailored.tailored_summary.toLowerCase().includes('dimensional models'), 'Must not contain hardcoded dimensional models');
  assert(!tailored.cover_letter.toLowerCase().includes('energy trading'), 'Must not contain hardcoded energy trading');
  assert(!tailored.cover_letter.toLowerCase().includes('analytical models'), 'Must not contain hardcoded analytical models');

  // Verify candidate profession appears naturally
  assert(tailored.tailored_summary.includes('Mechanical'), 'Summary must reflect candidate profession');
  assert(tailored.cover_letter.includes('Mechanical'), 'Cover letter must reflect candidate profession');
});

test('Phase 69 - 3. Employer Name Isolation Guardrail (Rule 8)', async (t) => {
  const targetCompany = 'Acme Medical Systems';
  const job = { id: 'test-job-nurse-69', title: 'Registered Nurse', score: 94 };
  
  const tailored = await tailorJobApplication({
    job,
    profile: nurseCandidate,
    targetRole: 'Staff Nurse',
    company: targetCompany,
    forceRegenerate: true,
    shouldPersist: false
  });

  // Resume summary and bullets must NOT mention Acme Medical Systems
  assert(!tailored.tailored_summary.includes(targetCompany), 'Resume summary must never leak employer name');
  tailored.tailored_experience.forEach(exp => {
    exp.bullets.forEach(b => {
      const bText = typeof b === 'object' ? b.text : b;
      assert(!bText.includes(targetCompany), `Bullet must never leak employer name: ${bText}`);
    });
  });

  // Cover letter IS permitted to mention targetCompany
  assert(tailored.cover_letter.includes(targetCompany), 'Cover letter correctly addresses targetCompany');
});

test('Phase 69 - 4. Bullet Provenance & Structured Normalization', async (t) => {
  const job = { id: 'test-job-acc-69', title: 'Staff Accountant', score: 88 };
  
  const tailored = await tailorJobApplication({
    job,
    profile: accountantCandidate,
    targetRole: 'Staff Accountant',
    company: 'Ernst & Young',
    forceRegenerate: true,
    shouldPersist: false
  });

  assert(Array.isArray(tailored.tailored_experience), 'Experience is an array');
  const role1 = tailored.tailored_experience[0];
  assert.strictEqual(role1.company, 'Beacon Financial Partners', 'Master company locked');
  assert.strictEqual(role1.role_descriptor, 'Corporate Treasury', 'role_descriptor preserved');

  assert(Array.isArray(role1.bullets) && role1.bullets.length > 0, 'Bullets populated');
  role1.bullets.forEach((b, idx) => {
    if (typeof b === 'object') {
      assert(typeof b.text === 'string' && b.text.length > 5, 'Structured bullet text valid');
      assert(Array.isArray(b.source_refs), 'Structured bullet has source_refs');
    } else {
      assert(typeof b === 'string' && b.length > 5, 'Legacy string bullet valid');
    }
  });
});

test('Phase 69 - 5. PDF & Word Generators Render Structured Bullets and Role Descriptors', async (t) => {
  const outDir = path.join(__dirname, '..', 'data', 'test_p69');
  fs.mkdirSync(outDir, { recursive: true });

  const pdfPath = path.join(outDir, 'test_resume_p69.pdf');
  const docxPath = path.join(outDir, 'test_resume_p69.docx');

  const structuredExp = [
    {
      role: 'Staff Nurse',
      role_descriptor: 'Intensive Care Unit (ICU)',
      company: 'Toronto General Hospital',
      dates: 'Mar 2021 – Present',
      bullets: [
        { text: 'Managed critical care for 12+ ventilated patients daily across high-acuity surgical ICU.', source_refs: [0] },
        { text: 'Documented clinical vital signs via Epic EHR with zero medication errors.', source_refs: [1] }
      ]
    }
  ];

  // 1. Generate PDF with structured bullets, role_descriptor, and headline keywords
  await buildFullDepthResumePdf({
    profile: nurseCandidate,
    targetRole: 'Registered Nurse',
    companyName: 'Mount Sinai Hospital',
    tailoredSummary: 'Compassionate Registered Nurse with 5 years experience in ICU care.',
    coreCompetencies: ['Patient Triage', 'ICU Care', 'Epic EHR'],
    tailoredExperience: structuredExp,
    headlineKeywords: ['ICU Critical Care', 'Epic EHR', 'Patient Triage'],
    outputPath: pdfPath
  });

  assert(fs.existsSync(pdfPath), 'PDF file generated successfully');
  const pdfStat = fs.statSync(pdfPath);
  assert(pdfStat.size > 1000, 'PDF binary contains valid output stream');

  // 2. Generate DOCX with structured bullets, role_descriptor, and headline keywords
  await buildFullDepthResumeDocx({
    profile: nurseCandidate,
    targetRole: 'Registered Nurse',
    companyName: 'Mount Sinai Hospital',
    tailoredSummary: 'Compassionate Registered Nurse with 5 years experience in ICU care.',
    coreCompetencies: ['Patient Triage', 'ICU Care', 'Epic EHR'],
    tailoredExperience: structuredExp,
    headlineKeywords: ['ICU Critical Care', 'Epic EHR', 'Patient Triage'],
    outputPath: docxPath
  });

  assert(fs.existsSync(docxPath), 'Word DOCX file generated successfully');
  const docxStat = fs.statSync(docxPath);
  assert(docxStat.size > 2000, 'Word DOCX binary contains valid output stream');

  // Cleanup test artifacts
  try {
    fs.unlinkSync(pdfPath);
    fs.unlinkSync(docxPath);
    fs.rmdirSync(outDir);
  } catch (_) {}
});

/**
 * Phase 118 Validation Suite: Universal Resume-to-Master-Profile Loader
 * Tests 11+ downloaded real-world internet resumes (PDF, MD, TXT),
 * multi-layout/multi-subheading/multi-industry resumes, and additive global fields.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { extractTextFromFile, extractResumeLocallyFromText } = require('../scripts/engine/local-resume-extractor');
const { normalizeProfileFields } = require('../scripts/engine/resume-to-profile');

const INTERNET_RESUMES_DIR = path.join(__dirname, 'fixtures', 'internet-resumes');

const SECTION_HEADING_BLACKLIST = new Set([
  'professional summary', 'executive summary', 'career summary', 'summary',
  'work experience', 'professional experience', 'experience', 'employment history',
  'technical skills', 'core competencies', 'key competencies', 'skills',
  'education', 'certifications', 'projects', 'languages', 'status / work authorization'
]);

async function parseFileToMasterProfile(filePath) {
  const rawText = await extractTextFromFile(filePath);
  const localParsed = extractResumeLocallyFromText(rawText);
  return { rawText, profile: normalizeProfileFields(localParsed) };
}

function assertCleanMasterProfile(profile, label) {
  assert(profile && typeof profile === 'object', `${label}: profile must be an object`);

  // Name must never be a section heading
  const nameLower = (profile.name || '').trim().toLowerCase();
  assert(!SECTION_HEADING_BLACKLIST.has(nameLower), `${label}: name must not be a section heading (got "${profile.name}")`);

  // Target titles must never contain placeholder "Professional Role"
  assert(Array.isArray(profile.target_titles) && profile.target_titles.length > 0, `${label}: target_titles must be non-empty`);
  for (const t of profile.target_titles) {
    assert(!/^professional\s+role$/i.test(t), `${label}: target_titles must not contain "Professional Role"`);
  }
  assert(!/^professional\s+role$/i.test(profile.role || ''), `${label}: profile.role must not be "Professional Role"`);

  // Experience integrity: no prose sentences leaked into role/company/location
  assert(Array.isArray(profile.experience), `${label}: experience must be an array`);
  for (const exp of profile.experience) {
    assert(!/^professional\s+role$/i.test(exp.role || ''), `${label}: exp.role must not be "Professional Role"`);
    assert((exp.role || '').length <= 120, `${label}: exp.role looks like a leaked prose sentence: "${exp.role}"`);
    assert((exp.company || '').length <= 120, `${label}: exp.company looks like a leaked prose sentence: "${exp.company}"`);
    assert((exp.location || '').length <= 80, `${label}: exp.location looks like a leaked prose sentence: "${exp.location}"`);
  }

  // Education integrity: no Status / Work Authorization leakage
  assert(Array.isArray(profile.education), `${label}: education must be an array`);
  for (const edu of profile.education) {
    assert(!/work authorization|permanent resident|visa status/i.test(edu.institution || ''),
      `${label}: education.institution leaked work authorization: "${edu.institution}"`);
  }

  // Additive universal global fields exist with valid types
  assert(Array.isArray(profile.languages), `${label}: languages must be an array`);
  assert(Array.isArray(profile.industry_domains), `${label}: industry_domains must be an array`);
  assert(typeof profile.seniority_level === 'string', `${label}: seniority_level must be a string`);
  assert(profile.work_preferences && typeof profile.work_preferences === 'object', `${label}: work_preferences must be an object`);
  assert(typeof profile.contact.portfolio === 'string', `${label}: contact.portfolio must be a string`);
}

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 118: UNIVERSAL RESUME LOADER & 10+ INTERNET RESUMES TEST');
  console.log('======================================================================\n');

  // 1. Test all downloaded formatted internet resumes (PDF, MD, TXT)
  const formattedFiles = [
    'hackmyresume_modern.pdf',
    'hackmyresume_modern.md',
    'hackmyresume_modern.txt',
    'there4_modern.pdf',
    'there4_blockish.pdf',
    'there4_readable.pdf',
    'there4_swissen.pdf',
    'there4_sample.md',
    'there4_sample_long.md',
    'mikepqr_resume.pdf',
    'mikepqr_resume.md'
  ];

  let testedCount = 0;
  for (const fname of formattedFiles) {
    const fpath = path.join(INTERNET_RESUMES_DIR, fname);
    assert(fs.existsSync(fpath), `Missing downloaded fixture: ${fname}`);
    const { rawText, profile } = await parseFileToMasterProfile(fpath);
    assert(rawText.trim().length > 100, `${fname}: extracted text too short`);
    assertCleanMasterProfile(profile, fname);
    testedCount++;
    console.log(`  ✔ [${testedCount}] ${fname} -> name="${profile.name}" | role="${profile.role}" | exp=${profile.experience.length} | edu=${profile.education.length} | skills=${profile.skills.length}`);
  }

  // 2. Test additional downloaded industry resumes from HuggingFace dataset (Accountant, Business Analyst, Operations Manager, Java Developer)
  const industrySamples = [
    '1_Accountant.txt',
    '4_Business_Analyst.txt',
    '8_Java_Developer.txt',
    '9_Operations_Manager.txt'
  ];
  for (const fname of industrySamples) {
    const fpath = path.join(INTERNET_RESUMES_DIR, fname);
    if (fs.existsSync(fpath)) {
      const { profile } = await parseFileToMasterProfile(fpath);
      assertCleanMasterProfile(profile, fname);
      testedCount++;
      console.log(`  ✔ [${testedCount}] ${fname} -> role="${profile.role}" | skills=${profile.skills.length}`);
    }
  }

  // 3. Test Multi-Layout, Multi-Subheading, Multi-Industry & Multi-Country Resumes
  console.log('\nTesting Multi-Layout / Multi-Subheading / Multi-Country Scenarios...');

  // 3a. Blind / Summary-First Full Stack Resume (starts with "Professional Summary", Status / Work Authorization at bottom)
  const blindFullStackText = `Professional Summary
Uday is a results-driven Full Stack Developer with 7+ years of experience designing, developing, and optimizing scalable web applications across Insurance, Telecom, and EdTech domains.
Key Competencies
Full Stack Development: Java, Spring Boot, Node.js, Express.js, React, Redux, TypeScript, JavaScript
Cloud & Infrastructure: AWS, Docker, Kubernetes, Helm
Agile Delivery: Scrum, SAFe, sprint planning, cross-functional collaboration with BAs
Professional Experience
CGI Inc. – Medavie BlueCross Project – Insurance Domain (July 2022 – Present)
Responsibilities:
Developed and optimized a high-performance insurance claim processing web application using Java, Spring Boot, and MySQL.
Enhanced development workflows through strong Git branching practices, comprehensive documentation, and onboarding materials to support new team members.
CGI Inc – Lumen Technologies Project – Telecom Domain (Aug 2021 – July 2022)
Responsibilities:
Designed and developed a data reporting and visualization dashboard using Vue 3, TypeScript, Java, and Spring Boot.
Followed the Scaled Agile Framework (SAFe), contributing to PI planning and sprint ceremonies.
Top Hat – EdTech (May 2020 – Aug 2021)
Responsibilities:
Developed and maintained interactive teaching platform using React, TypeScript, Node.js, Express, Prisma, and PostgreSQL.
Education
Bachelor of Technology (B.Tech) in Computer Science and Engineering.Vardhaman College of Engineering, Hyderabad, India (Aug 2014 – May 2018)
Postgraduate Diploma in ICT for Small Business ( Honors)Confederation College, Thunder Bay, Canada (Jan 2019 – Dec 2020)
Status / Work Authorization
Permanent Resident (Canada)`;

  const pBlind = normalizeProfileFields(extractResumeLocallyFromText(blindFullStackText));
  assertCleanMasterProfile(pBlind, 'Blind Summary-First Full Stack');
  assert.strictEqual(pBlind.name, 'Uday', 'Should extract third-person name "Uday" instead of "Professional Summary"');
  assert(/Full Stack/i.test(pBlind.role), `Expected Full Stack role, got "${pBlind.role}"`);
  assert.strictEqual(pBlind.experience.length, 3, 'Should extract all 3 experience entries');
  assert.strictEqual(pBlind.experience[1].company, 'CGI Inc', 'Should not leak previous bullet into company');
  assert.strictEqual(pBlind.education.length, 2, 'Should extract 2 education entries');
  assert(!/Computer$/.test(pBlind.education[0].degree), 'Should not truncate B.Tech degree mid-phrase');
  assert.strictEqual(pBlind.country_code, 'CA', 'Should detect Canada (CA) from Permanent Resident (Canada) & Confederation College');
  assert(/Permanent Resident \(Canada\)/i.test(pBlind.contact.status), 'Should preserve Permanent Resident (Canada)');
  console.log(`  ✔ Blind Summary-First Full Stack -> name="${pBlind.name}", role="${pBlind.role}", country="${pBlind.country_code}", exp=${pBlind.experience.length}, edu=${pBlind.education.length}`);

  // 3b. Healthcare / Clinical Nursing CV (UK/CA, Licenses & Certifications + Spoken Languages)
  const nurseText = `Clara Oswald, RN, BSN
London, UK | clara.oswald@nhs-care.co.uk | +44 7700 900123 | https://claraoswald.org
Personal Statement
Compassionate Pediatric Intensive Care Registered Nurse with 6+ years of clinical experience in acute triage and EHR documentation.
Clinical Skills
Patient Care: Pediatric Triage, ICU Monitoring, IV Therapy, Epic EHR, BLS, ACLS
Clinical Experience
Senior Pediatric Nurse — Great Ormond Street Hospital
Mar 2021 – Present
• Managed high-acuity PICU patient care ratios and coordinated multidisciplinary rounds.
• Trained 12 junior nurses on Epic EHR safety protocols.
Staff Nurse | St Thomas' Hospital
Jun 2018 – Feb 2021
• Delivered post-operative cardiac care and patient family education.
Licenses & Certifications
Registered Nurse (RN) — Nursing and Midwifery Council - Active
Education
Bachelor of Science in Nursing (BSN), King's College London (2014 – 2018)
Languages
English (Native), Spanish (Intermediate)
Right to Work
UK Citizen`;

  const pNurse = normalizeProfileFields(extractResumeLocallyFromText(nurseText));
  assertCleanMasterProfile(pNurse, 'Clinical Nursing UK');
  assert.strictEqual(pNurse.country_code, 'GB', 'Should detect UK (GB)');
  assert.strictEqual(pNurse.contact.portfolio, 'https://claraoswald.org', 'Should extract portfolio URL');
  assert(pNurse.languages.length >= 2, 'Should extract spoken languages');
  assert.strictEqual(pNurse.experience.length, 2, 'Should extract 2 nursing roles');
  assert(/UK Citizen/i.test(pNurse.contact.status), 'Should extract Right to Work status');
  console.log(`  ✔ Clinical Nursing UK -> name="${pNurse.name}", role="${pNurse.role}", country="${pNurse.country_code}", langs=${pNurse.languages.length}`);

  // 3c. German Mechanical Engineer CV (Engineering, Languages, Awards trailing section)
  const mechEngText = `Lukas Weber
Munich, Germany | lukas.weber@tum-alumni.de
Career Objective
Mechanical Engineer with 5 years of experience in automotive CAD design and FEA structural validation.
Areas of Expertise
CAD & Simulation: SolidWorks, AutoCAD, ANSYS, FEA, GD&T, Lean Manufacturing
Employment History
Senior Mechanical Engineer | BMW Group | Munich, Germany
04/2021 – Present
• Led powertrain bracket topology optimization reducing part mass by 18%.
Mechanical Design Engineer — Siemens AG
09/2019 – 03/2021
• Designed precision sheet-metal assemblies using SolidWorks and GD&T standards.
Academic Qualifications
Master of Science in Mechanical Engineering — Technical University of Munich (2017 – 2019)
Spoken Languages
German (Native), English (C1)
Awards & Honors
Best Engineering Thesis Award 2019`;

  const pMech = normalizeProfileFields(extractResumeLocallyFromText(mechEngText));
  assertCleanMasterProfile(pMech, 'German Mechanical Engineer');
  assert.strictEqual(pMech.country_code, 'DE', 'Should detect Germany (DE)');
  assert.strictEqual(pMech.education.length, 1, 'Awards section must not leak into education');
  assert(!/Awards/i.test(pMech.education[0].institution), 'Awards must not bleed into institution');
  assert(pMech.languages.some(l => /German/i.test(l)), 'Should extract German language');
  console.log(`  ✔ German Mechanical Engineer -> name="${pMech.name}", role="${pMech.role}", country="${pMech.country_code}", edu=${pMech.education.length}`);

  console.log(`\n🎉 ALL ${testedCount + 3} RESUME LOADER TESTS PASSED!`);
}

runTests().catch(err => {
  console.error('\n❌ Phase 118 Resume Loader Test failed:', err);
  process.exit(1);
});

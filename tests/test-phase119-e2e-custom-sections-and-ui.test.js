/**
 * Phase 119 E2E Suite:
 * 1. Multi-resume upload -> custom_sections & core fields
 * 2. UI DOM & Delete CRUD verification (index.html & profile.js)
 * 3. AI Job Scoring, Gap Classifier, Cover Letter & DOCX/PDF Zero-Empty-Subheading Rendering
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');

const { extractResumeLocallyFromText, extractOpenXmlDocxText, extractTextFromFile } = require('../scripts/engine/local-resume-extractor');
const { normalizeProfileFields } = require('../scripts/engine/resume-to-profile');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');
const { classifyCompetencyGaps } = require('../scripts/engine/tailor-gap-classifier');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { computeHeuristicScore } = require('../scripts/engine/node-logic');
const { renderResumeDocx } = require('../scripts/engine/render-resume-docx');
const { renderResumePdf } = require('../scripts/engine/render-resume-pdf');

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 119 E2E: UI CRUD, CUSTOM SECTIONS, AI SCORING/TAILORING & DOCS');
  console.log('======================================================================\n');

  // ── Pillar 1: Multi-Resume Parsing -> Custom Sections Preservation ──────────
  const nurseResume = `Clara Oswald, RN, BSN
Toronto, ON, Canada | clara@care.ca | +1 (416) 555-0199
Professional Summary
Pediatric ICU Registered Nurse with 6+ years of acute care and triage experience.
Core Competencies
Clinical Care: Pediatric Triage, ICU Monitoring, Epic EHR, BLS, ACLS
Work Experience
Senior Pediatric Nurse — SickKids Hospital
Mar 2021 – Present
• Managed high-acuity PICU patient care ratios and coordinated multidisciplinary rounds.
Education
Bachelor of Science in Nursing (BSN), University of Toronto (2015 – 2019)
Languages
English (Native), French (Bilingual)
Awards & Honors
Pediatric Excellence Award 2023`;

  const parsedNurse = normalizeProfileFields(extractResumeLocallyFromText(nurseResume));
  assert(Array.isArray(parsedNurse.custom_sections) && parsedNurse.custom_sections.length >= 2,
    'Nurse resume should preserve Languages and Awards & Honors into custom_sections');
  assert(parsedNurse.custom_sections.some(s => /Languages/i.test(s.heading) && s.items.some(i => /French/i.test(i))),
    'Languages custom section should contain French');
  assert(parsedNurse.custom_sections.some(s => /Awards/i.test(s.heading) && s.items.some(i => /Pediatric Excellence/i.test(i))),
    'Awards custom section should contain award item');
  console.log('  ✔ Pillar 1: Multi-resume parsing preserves non-core sections into custom_sections');

  // ── Pillar 2: UI Declutter, Delete Controls & Custom Sections DOM Check ─────
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const profileJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'profile.js'), 'utf8');

  // Cluttered preference inputs must be removed from index.html
  for (const removedId of ['prof-country-code', 'prof-seniority', 'prof-workplace-pref', 'prof-relocate', 'prof-notice-period', 'prof-sponsorship', 'prof-desired-salary']) {
    assert(!indexHtml.includes(`id="${removedId}"`), `index.html should not contain cluttered input #${removedId}`);
  }
  // Universal core + Custom Sections UI & Delete controls must exist
  assert(indexHtml.includes('id="prof-custom-sections-container"'), 'index.html must contain #prof-custom-sections-container');
  assert(indexHtml.includes('onclick="addCustomSectionCard()"'), 'index.html must contain Add Section button');
  assert(indexHtml.includes('onclick="clearAllProfileSkills()"'), 'index.html must contain Clear All skills button');
  assert(profileJs.includes('function removeCustomSectionCard('), 'profile.js must define removeCustomSectionCard');
  assert(profileJs.includes('function removeCustomSectionItem('), 'profile.js must define removeCustomSectionItem');
  assert(profileJs.includes('function removeExperienceCard('), 'profile.js must define removeExperienceCard');
  assert(profileJs.includes('function removeProjectCard('), 'profile.js must define removeProjectCard');
  assert(profileJs.includes('function removeCertificationCard('), 'profile.js must define removeCertificationCard');
  assert(profileJs.includes('function removeEducationCard('), 'profile.js must define removeEducationCard');
  console.log('  ✔ Pillar 2: Master Profile UI decluttered with full Delete & Custom Sections CRUD');

  // ── Pillar 3: AI Evidence, Gap Classifier, Scoring & Cover Letter Integration ──
  const profileWithCustom = {
    ...parsedNurse,
    projects: [{
      name: 'PICU Rapid Triage Protocol',
      technologies: ['Epic EHR', 'HL7'],
      description: 'Reduced triage intake latency by 22% across 40-bed pediatric unit.'
    }],
    custom_sections: [
      {
        heading: 'Available Timings / Availability',
        items: [
          'Available Monday–Friday 7am–7pm EST and rotating weekend on-call shifts',
          'Immediate start — 0 weeks notice required'
        ]
      },
      {
        heading: 'Languages',
        items: ['English (Native), French (Bilingual)']
      }
    ]
  };

  const cov = computeKeywordCoverage({
    jdText: 'Seeking Registered Nurse with HL7 and French bilingual skills.',
    jdRequirements: ['HL7', 'French'],
    tailoredResume: { summary: profileWithCustom.summary, experience: profileWithCustom.experience, skills: profileWithCustom.skills },
    masterProfile: profileWithCustom
  });
  const covText = JSON.stringify(cov);
  assert(covText.includes('HL7'), 'computeKeywordCoverage must recognize project technologies (HL7)');
  assert(covText.includes('French'), 'computeKeywordCoverage must recognize custom_sections items (French)');

  const gapRes = classifyCompetencyGaps(['Epic EHR', 'French', 'HL7'], profileWithCustom);
  assert.strictEqual(gapRes.gap.length, 0, `Expected 0 gaps when covered by custom_sections/projects, got: ${JSON.stringify(gapRes.gap)}`);

  const scoreRes = computeHeuristicScore({
    title: 'Registered Nurse (PICU)',
    location: 'Toronto, ON',
    description: 'Seeking Registered Nurse with Epic EHR, HL7, and Pediatric Triage experience.'
  }, profileWithCustom);
  assert(scoreRes.score >= 60, `Job fit score should be healthy (>=60), got ${scoreRes.score}`);

  let capturedCoverPrompt = '';
  const drafted = await draftTailoredApplication(profileWithCustom, {
    title: 'Pediatric ICU Registered Nurse',
    company: 'Children Hospital',
    description: 'Looking for a Pediatric ICU Registered Nurse with Epic EHR and French bilingual skills.'
  }, {
    llmRewriteFn: async (_sys, user) => {
      if (user.includes('TARGET ROLE:')) capturedCoverPrompt = user;
      return 'Dear Hiring Manager, I am excited to apply for the Pediatric ICU Registered Nurse role.';
    }
  });
  assert(capturedCoverPrompt.includes('Available Timings / Availability'),
    'Cover letter LLM prompt must receive custom_sections context');
  assert(Array.isArray(drafted.custom_sections) && drafted.custom_sections.length === 2,
    'Tailored application output must carry custom_sections forward');
  console.log('  ✔ Pillar 3: AI scoring, gap classifier & cover letter use projects + custom_sections cleanly');

  // ── Pillar 4: DOCX & PDF Zero-Empty-Subheading Rendering ───────────────────
  const tmpDir = os.tmpdir();
  const emptyDocxPath = path.join(tmpDir, `phase119_empty_${Date.now()}.docx`);
  const emptyPdfPath = path.join(tmpDir, `phase119_empty_${Date.now()}.pdf`);

  const minimalProfile = {
    name: 'Alex Rivera',
    title: 'Operations Coordinator',
    contact: { email: 'alex@example.com', location: 'Austin, TX' },
    skills_categorized: [{ category: 'Empty Group', skills: [] }],
    experience: [{ title: 'Operations Coordinator', company: 'LogiCorp', dates: '2022 – Present', bullets: ['Coordinated daily warehouse dispatch schedules across 15 regional hubs.'] }],
    projects: [],
    education: [{ degree: '', institution: '' }],
    certifications: [{ name: '' }],
    custom_sections: [{ heading: 'Deleted Or Empty', items: ['   '] }]
  };

  await renderResumeDocx({
    profile: minimalProfile,
    targetRole: 'Operations Coordinator',
    tailoredSummary: '',
    categorizedSkills: minimalProfile.skills_categorized,
    tailoredExperience: minimalProfile.experience,
    outputPath: emptyDocxPath
  });
  await renderResumePdf({
    profile: minimalProfile,
    targetRole: 'Operations Coordinator',
    tailoredSummary: '',
    categorizedSkills: minimalProfile.skills_categorized,
    tailoredExperience: minimalProfile.experience,
    outputPath: emptyPdfPath
  });

  const emptyDocxText = extractOpenXmlDocxText(fs.readFileSync(emptyDocxPath));
  const emptyPdfText = await extractTextFromFile(emptyPdfPath);

  for (const forbiddenHeading of ['CORE COMPETENCIES', 'PROJECTS', 'EDUCATION', 'CERTIFICATIONS', 'DELETED OR EMPTY', 'PROFESSIONAL SUMMARY']) {
    assert(!emptyDocxText.toUpperCase().includes(forbiddenHeading), `DOCX must NOT render empty heading "${forbiddenHeading}"`);
    assert(!emptyPdfText.toUpperCase().includes(forbiddenHeading), `PDF must NOT render empty heading "${forbiddenHeading}"`);
  }

  // Now render populated profile with custom_sections & projects
  const fullDocxPath = path.join(tmpDir, `phase119_full_${Date.now()}.docx`);
  const fullPdfPath = path.join(tmpDir, `phase119_full_${Date.now()}.pdf`);
  await renderResumeDocx({
    profile: profileWithCustom,
    targetRole: 'Pediatric ICU Registered Nurse',
    tailoredSummary: 'Pediatric ICU Registered Nurse with 6+ years of acute care experience.',
    categorizedSkills: profileWithCustom.skills_categorized,
    tailoredExperience: profileWithCustom.experience,
    outputPath: fullDocxPath
  });
  await renderResumePdf({
    profile: profileWithCustom,
    targetRole: 'Pediatric ICU Registered Nurse',
    tailoredSummary: 'Pediatric ICU Registered Nurse with 6+ years of acute care experience.',
    categorizedSkills: profileWithCustom.skills_categorized,
    tailoredExperience: profileWithCustom.experience,
    outputPath: fullPdfPath
  });

  const fullDocxText = extractOpenXmlDocxText(fs.readFileSync(fullDocxPath));
  const fullPdfText = await extractTextFromFile(fullPdfPath);

  assert(fullDocxText.toUpperCase().includes('AVAILABLE TIMINGS / AVAILABILITY'), 'DOCX must render populated custom section heading');
  assert(fullDocxText.includes('Available Monday'), 'DOCX must render populated custom section item');
  assert(fullPdfText.toUpperCase().includes('AVAILABLE TIMINGS / AVAILABILITY'), 'PDF must render populated custom section heading');
  assert(fullPdfText.includes('PICU Rapid Triage Protocol'), 'PDF must render populated project');

  for (const p of [emptyDocxPath, emptyPdfPath, fullDocxPath, fullPdfPath]) {
    try { fs.unlinkSync(p); } catch (_) { }
  }
  console.log('  ✔ Pillar 4: DOCX & PDF strictly hide empty subheadings and render populated custom sections');
  console.log('\n🎉 ALL PHASE 119 E2E TESTS PASSED!');
}

runTests().catch(err => {
  console.error('\n❌ Phase 119 E2E Test failed:', err);
  process.exit(1);
});

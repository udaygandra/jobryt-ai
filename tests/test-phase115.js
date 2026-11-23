'use strict';

const assert = require('assert');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');

async function runTests() {
  console.log('\n🧪 Phase 115 Verification: Period-List Split, Boilerplate Closure, LLM Skill Extraction & Single-Source Match');

  const toLowerList = (arr) => (Array.isArray(arr) ? arr : []).map(s => String(typeof s === 'string' ? s : (s?.term || s?.skill || s?.name || '')).toLowerCase());

  // -----------------------------------------------------------------------
  // Test 1: Period-delimited scraped JD lists & physical/suitability boilerplate across 4 unrelated industries
  // -----------------------------------------------------------------------
  const scrapedMultiDomainJd = `
Experience and specialization
Computer and clinical knowledge
Epic. ACLS. BLS. Telemetry. Angular.js. Node.js. AutoCAD. SolidWorks. GAAP. IFRS
Work conditions and physical capabilities
Sitting. Fast-paced environment. Work under pressure
Personal suitability
Accurate. Judgement. Initiative. Flexibility
Who can apply
Canadian citizens, permanent residents, refugees: Supports newcomers
  `;
  const extracted = extractRoleRequirements(scrapedMultiDomainJd, { skills: ['BLS'], experience: [] }, { targetRole: 'Specialist' });
  const allTerms = [...toLowerList(extracted.existing), ...toLowerList(extracted.supportedByResume), ...toLowerList(extracted.hardGap)];

  assert.ok(allTerms.includes('acls') && allTerms.includes('bls') && allTerms.includes('node.js') && allTerms.includes('autocad') && allTerms.includes('gaap'), `Expected individual split skills, got: ${allTerms.join(', ')}`);
  assert.ok(!allTerms.some(t => t.includes('epic. acls') || t.includes('autocad. solidworks')), `Period-glued items must be split: ${allTerms.join(', ')}`);
  assert.ok(!allTerms.includes('js'), `Bare extension fragment "js" must be rejected: ${allTerms.join(', ')}`);
  assert.ok(!allTerms.some(t => ['sitting', 'accurate', 'judgement', 'initiative', 'flexibility', 'refugees'].some(b => t.includes(b))), `Physical/suitability/EEO boilerplate leaked: ${allTerms.join(', ')}`);
  console.log('  ✅ Test 1: Period-glued lists split cleanly, dotted names preserved, zero boilerplate/extension fragments');

  // -----------------------------------------------------------------------
  // Test 2: LLM Skill Extractor + Single-Source Keyword Coverage Consistency (Healthcare & Finance fixtures)
  // -----------------------------------------------------------------------
  const nurseProfile = {
    name: 'Samira Patel',
    title: 'Registered Nurse',
    summary: 'Registered Nurse experienced with BLS and patient triage.',
    skills: ['RN', 'BLS', 'Triage'],
    experience: [{
      title: 'Registered Nurse',
      company: 'Metro Hospital',
      dates: '2021 - 2025',
      bullets: ['Administered titrated vasoactive IV drips and continuous cardiac telemetry across 24-bed ICU shifts.']
    }]
  };
  const nurseJob = {
    title: 'ICU Registered Nurse',
    company: 'Royal Infirmary',
    location: 'London, UK',
    description: 'Responsibilities:\n- Monitor critically ill patients and manage acute hemodynamic medications.\nQualifications:\n- Active RN license, BLS, ACLS, Epic EHR, Ventilator Management.'
  };

  const draftedNurse = await draftTailoredApplication(nurseProfile, nurseJob, {
    llmSkillExtractFn: async () => ({
      text: JSON.stringify({ skills: ['RN', 'BLS', 'ACLS', 'Epic EHR', 'Ventilator Management'] })
    }),
    llmRewriteFn: async (sys, usr) => {
      if (usr.includes('CANDIDATE BULLETS TO REWORD')) {
        assert.ok(usr.includes('TARGET JD QUALIFICATIONS:'), 'Role prompt must include extracted JD qualifications');
        const cands = JSON.parse(usr.split('CANDIDATE BULLETS TO REWORD:\n')[1]);
        return {
          text: JSON.stringify({
            rewrites: cands.map(c => ({
              bulletIndex: c.bulletIndex,
              rewrittenBullet: 'Administered titrated vasoactive IV drips and cardiac telemetry to manage acute hemodynamic medications in 24-bed ICU shifts.'
            }))
          })
        };
      }
      return {
        text: 'Dear Hiring Team,\n\nI am applying for the ICU Registered Nurse role at Royal Infirmary.\n\nIn my ICU role, I managed titrated IV drips and cardiac telemetry.\n\nI welcome the opportunity to contribute to your clinical team.\n\nSincerely,\nSamira Patel'
      };
    }
  });

  assert.deepStrictEqual(draftedNurse.gapAnalysis.existing, ['RN', 'BLS']);
  assert.deepStrictEqual(draftedNurse.gapAnalysis.gap, ['ACLS', 'Epic EHR', 'Ventilator Management']);

  const coverage = computeKeywordCoverage({
    jdText: nurseJob.description,
    jdRequirements: [],
    tailoredResume: {
      summary: draftedNurse.tailoredSummary,
      skills: draftedNurse.categorizedSkills,
      experience: draftedNurse.tailoredExperience
    },
    masterProfile: nurseProfile,
    gapAnalysis: draftedNurse.gapAnalysis
  });

  assert.strictEqual(coverage.matchedCount, draftedNurse.gapAnalysis.existing.length, 'Skill Match matchedCount must equal gapAnalysis.existing.length');
  assert.strictEqual(coverage.missingCount, draftedNurse.gapAnalysis.gap.length, 'Skill Match missingCount must equal Missing Skills to Confirm gap.length');
  assert.deepStrictEqual(coverage.missing, draftedNurse.gapAnalysis.gap, 'Skill Match missing list and Missing Skills to Confirm list must be identical');
  console.log('  ✅ Test 2: LLM skill extractor + single-source Skill Match & Missing Skills reconciliation verified');

  console.log('\n🎉 Phase 115 Verification Complete (All Passed)\n');
}

runTests().catch(err => {
  console.error('❌ Phase 115 test failed:', err);
  process.exit(1);
});

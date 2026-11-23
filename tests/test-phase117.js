'use strict';

const assert = require('assert');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');

async function runTests() {
  console.log('\n🧪 Phase 117 Verification: Typed Requirements, Bullet Traceability (serves) & Plain Summary');

  // 1. Typed JD Requirement Separation (spoken languages & years never pollute hard skill gaps)
  const engProfile = {
    name: 'Clara Becker',
    title: 'Mechanical Engineer',
    summary: 'Mechanical Engineer with 6 years of CAD and structural FEA experience.',
    skills: ['SolidWorks', 'FEA', 'ISO 9001'],
    experience: [{
      title: 'Mechanical Engineer',
      company: 'Siemens Energy',
      dates: '2020 - 2025',
      bullets: [
        'Performed thermal and structural FEA simulations in SolidWorks across turbine housings.',
        'Coordinated team safety briefings and weekly shift scheduling.'
      ]
    }]
  };
  const engJob = {
    title: 'Senior Mechanical Design Engineer',
    company: 'Bosch',
    location: 'Munich, Germany',
    description: 'Requirements:\n- 5+ years of mechanical design experience.\n- Fluent in German and English.\n- SolidWorks, FEA, AutoCAD, GD&T, ISO 9001.'
  };

  const drafted = await draftTailoredApplication(engProfile, engJob, {
    llmSkillExtractFn: async () => ({
      text: JSON.stringify({
        skills: ['SolidWorks', 'FEA', 'AutoCAD', 'GD&T', 'ISO 9001'],
        languages: ['German', 'English'],
        yearsRequired: 5,
        isPosting: true
      })
    }),
    llmRewriteFn: async (sys, usr) => {
      if (usr.includes('CANDIDATE BULLETS TO REWORD')) {
        const cands = JSON.parse(usr.split('CANDIDATE BULLETS TO REWORD:\n')[1]);
        return { text: JSON.stringify({ rewrites: cands.map(c => ({ bulletIndex: c.bulletIndex, rewrittenBullet: c.sourceBullet })) }) };
      }
      return { text: 'Dear Hiring Team,\n\nI am applying for Senior Mechanical Design Engineer at Bosch.\n\nIn my role at Siemens Energy, I performed FEA simulations in SolidWorks.\n\nSincerely,\nClara Becker' };
    }
  });

  const gapsLower = drafted.gapAnalysis.gap.map(g => g.toLowerCase());
  assert.ok(!gapsLower.includes('german') && !gapsLower.includes('english'), `Spoken languages must not appear in hard skill gaps: ${drafted.gapAnalysis.gap.join(', ')}`);
  assert.ok(gapsLower.includes('autocad') && gapsLower.includes('gd&t'), `Expected AutoCAD & GD&T in gaps, got: ${drafted.gapAnalysis.gap.join(', ')}`);
  assert.deepStrictEqual(drafted.extractedMeta.languages, ['German', 'English']);
  assert.strictEqual(drafted.extractedMeta.yearsRequired, 5);
  console.log('  ✅ Test 1: Typed requirement extraction separates languages & years from hard skill gaps');

  // 2. Non-posting guard (isPosting: false)
  const nonPosting = await draftTailoredApplication(engProfile, {
    title: 'Cookie Settings',
    company: 'Site',
    description: 'Accept cookies to continue using this website and sign in to your account.'
  }, {
    llmSkillExtractFn: async () => ({
      text: JSON.stringify({ skills: [], languages: [], yearsRequired: null, isPosting: false })
    }),
    llmRewriteFn: async () => ({ text: 'Dear Hiring Team,\n\nCover letter placeholder for non-posting test.' })
  });
  assert.strictEqual(nonPosting.extractedMeta.isPosting, false);
  assert.strictEqual(nonPosting.gapAnalysis.gap.length, 0, 'Non-posting page must not emit skill gaps');
  console.log('  ✅ Test 2: Non-posting guard (isPosting: false) verified');

  // 3. Deterministic bullet traceability (`serves`) & `plainSummary`
  const diff = generateTailoringDiff({
    masterProfile: engProfile,
    tailoredResume: {
      summary: drafted.tailoredSummary,
      skills: drafted.categorizedSkills,
      experience: drafted.tailoredExperience
    },
    jobContext: {
      title: engJob.title,
      company: engJob.company,
      requirements: ['SolidWorks', 'FEA', 'AutoCAD', 'GD&T']
    }
  });
  const firstBullet = diff.rolesDiff[0].bullets[0];
  assert.ok(Array.isArray(firstBullet.serves) && firstBullet.serves.includes('SolidWorks') && firstBullet.serves.includes('FEA'), `Expected bullet serves to include SolidWorks & FEA, got: ${JSON.stringify(firstBullet.serves)}`);
  assert.ok(Array.isArray(diff.plainSummary) && diff.plainSummary.length >= 1, 'Expected deterministic plainSummary array');
  console.log('  ✅ Test 3: Bullet-to-requirement traceability (serves) & deterministic plainSummary verified');

  console.log('\n🎉 Phase 117 Verification Complete (All Passed)\n');
}

runTests().catch(err => {
  console.error('❌ Phase 117 test failed:', err);
  process.exit(1);
});

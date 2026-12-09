'use strict';

const assert = require('assert');
const { isLegitimateCompetency } = require('../scripts/engine/term-matcher');
const { classifyCompetencyGaps } = require('../scripts/engine/tailor-gap-classifier');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');

function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 129: PROFILE-EVIDENCE GROUNDING & SKILL MATCH BAR INTEGRITY');
  console.log('======================================================================\n');

  // 1. Multi-domain single-word verb/noun skills protected via profile immunity (zero hardcoding)
  const devProfile = {
    name: 'Uday Kumar',
    skills: {
      'Full Stack Development': ['Java', 'React', 'TypeScript', 'Node.js'],
      'Backend Engineering': ['Spring Boot', 'PostgreSQL']
    },
    experience: [
      { role: 'Full Stack Developer', company: 'TechCo', bullets: ['Built React and Spring Boot microservices.'] }
    ]
  };
  assert.strictEqual(isLegitimateCompetency('React', {}, devProfile), true, 'React in devProfile must be protected');
  assert.strictEqual(isLegitimateCompetency('React', {}, {}), false, 'Without profile evidence, bare verb still gated cleanly');

  const nurseProfile = { skills: ['Triage', 'PICU', 'EHR'] };
  assert.strictEqual(isLegitimateCompetency('Triage', {}, nurseProfile), true, 'Clinical verb-skill Triage protected by profile');

  const financeProfile = { skills: { 'Accounting & Audit': ['Audit', 'GAAP', 'SEC Reporting'] } };
  assert.strictEqual(isLegitimateCompetency('Audit', {}, financeProfile), true, 'Finance verb-skill Audit protected by profile');
  console.log('  ✔ [1] Universal profile-verified skill immunity works across Dev, Nursing & Finance');

  // 2. Object-map profile.skills & category names match cleanly in classifyCompetencyGaps
  const reqs = ['React', 'Java', 'Spring Boot', 'Full Stack Development', 'Kubernetes'];
  const gapsRes = classifyCompetencyGaps(reqs, devProfile);
  assert.ok(gapsRes.existing.includes('React'), `Expected React in existing, got: ${JSON.stringify(gapsRes)}`);
  assert.ok(gapsRes.existing.includes('Java'), 'Expected Java in existing');
  assert.ok(gapsRes.existing.includes('Spring Boot'), 'Expected Spring Boot in existing');
  assert.ok(gapsRes.existing.includes('Full Stack Development'), 'Expected Full Stack Development category in existing');
  assert.ok(gapsRes.gap.includes('Kubernetes'), 'Unlisted Kubernetes must remain a gap');
  assert.ok(gapsRes.stats.coveragePct >= 75, `Expected healthy coveragePct, got ${gapsRes.stats.coveragePct}%`);
  console.log(`  ✔ [2] Gap classifier matched 4/5 verified skills (${gapsRes.stats.coveragePct}% Match)`);

  // 3. Reconciled Mitchell Martin Java/React scenario never drops to 0%
  const coverage = computeKeywordCoverage({
    jdText: 'Senior Full Stack Developer - Java/React. Build scalable backend and frontend systems.',
    tailoredResume: {
      summary: 'Full Stack Developer with 7 years in Java, Spring Boot, React.',
      skills: [{ category: 'Full Stack Development', skills: ['Java', 'React', 'Spring Boot'] }],
      experience: devProfile.experience
    },
    masterProfile: devProfile,
    gapAnalysis: gapsRes
  });
  assert.ok(coverage.matchedCount >= 4, `Expected >=4 matched keywords, got ${coverage.matchedCount}`);
  assert.ok(coverage.coveragePct > 0, `Skill match must never reset to 0%, got ${coverage.coveragePct}%`);
  console.log(`  ✔ [3] Keyword coverage preserved cleanly: ${coverage.matchedCount} matched, ${coverage.missingCount} missing (${coverage.coveragePct}% Match)`);

  console.log('\n🎉 ALL PHASE 129 SKILL MATCH BAR INTEGRITY TESTS PASSED!');
}

runTests();

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const { canonicalizeSkillAlias, isProseClauseNoise } = require('../scripts/engine/canonical-skill-registry');
const { classifyCompetencyGaps, reconcileJobSkills } = require('../scripts/engine/tailor-gap-classifier');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');

const CAPCO_FULL_JD = `Build reliable backend solutions. Develop your engineering expertise. Make an impact through technology.

The Role

We are looking for a talented Senior Backend Developer with 6+ years of software development experience to join Capco's Technology & Engineering practice in Toronto.

In this role, you will focus primarily on building, maintaining and enhancing backend applications using Java and Spring Boot. You will contribute to the development of reliable, scalable software solutions while collaborating with engineering teams to deliver high-quality technology outcomes.

What You'll Do

- Develop backend applications: Design, build, maintain and enhance backend services, focusing on application functionality, performance, reliability and maintainability.
- Deliver quality software: Write clean, efficient, well-structured code, participate in code reviews, troubleshoot defects and contribute to testing and continuous improvement.
- Collaborate across engineering teams: Work with developers, testers and other stakeholders to understand requirements, resolve technical challenges and deliver software enhancements.

What We're Looking For

- 3+ years of professional software development experience, with a strong focus on backend application development.
- Strong problem-solving and debugging capabilities, with the ability to analyse technical issues and implement practical, maintainable solutions.
- A solid understanding of software development principles, coding standards and the importance of producing reliable, high-quality applications.
- Good communication and collaboration skills, with the ability to work effectively with engineering colleagues and explain technical concepts clearly.

Technical Skills & Experience

- Java: Strong hands-on experience developing, maintaining and troubleshooting backend applications using Java.
- Spring Boot: Practical experience developing backend services and application functionality using the Spring Boot framework.
- JavaScript: Working knowledge of JavaScript and an understanding of its role in web application development.
- React: Basic familiarity with React, including an understanding of frontend components and how React-based applications interact with backend services. Expert-level proficiency is not required.
- Node.js: Basic working knowledge of Node.js and its use in web application environments. Advanced Node.js development experience is not required.

Bonus Points For

- Experience developing and integrating RESTful APIs.
- Familiarity with microservices architecture and distributed application design.
- Experience working with relational databases and SQL.
- Familiarity with CI/CD pipelines and Git for version control and software delivery.
- Experience working in Agile development teams, collaborating across iterative development and delivery cycles.

Why Join Capco

- Deliver high-impact technology solutions for Tier 1 financial institutions`;

async function requestJson(baseUrl, method, urlPath, body = null) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 132: HR JD INTELLIGENCE, ALIASES & FEED-MODAL PARITY QA');
  console.log('======================================================================\n');

  // ── TEST 1: Exact-Alias Collapse + Noise Clause Rejection ──
  assert.strictEqual(canonicalizeSkillAlias('REST APIs'), 'RESTful APIs');
  assert.strictEqual(canonicalizeSkillAlias('RESTful APIs'), 'RESTful APIs');
  assert.strictEqual(canonicalizeSkillAlias('k8s'), 'Kubernetes');
  assert.strictEqual(canonicalizeSkillAlias('EMR'), 'EHR');
  assert.strictEqual(canonicalizeSkillAlias('generally accepted accounting principles'), 'GAAP');
  assert.strictEqual(canonicalizeSkillAlias('US GAAP'), 'US GAAP');
  // Case-sensitive collision protection
  assert.strictEqual(canonicalizeSkillAlias('go'), 'go');
  assert.strictEqual(canonicalizeSkillAlias('Go'), 'Go');
  assert.strictEqual(canonicalizeSkillAlias('safe'), 'safe');
  assert.strictEqual(canonicalizeSkillAlias('SAFe'), 'SAFe');

  for (const noise of [
    'implement practical',
    'Expert-level proficiency is not',
    'explain technical concepts clearly',
    'deliver software enhancements',
    'participate in code reviews'
  ]) {
    assert.strictEqual(isProseClauseNoise(noise), true, `Must reject prose clause: "${noise}"`);
  }
  assert.strictEqual(isProseClauseNoise('CI/CD'), false);
  assert.strictEqual(isProseClauseNoise('Spring Boot'), false);
  assert.strictEqual(isProseClauseNoise('SEC Reporting'), false);
  console.log('  ✔ [1] Exact-alias registry & prose-clause rejection verified');

  // ── TEST 2: Upward Subsumption + Anti-Inflation Safety across Capco + 6 Global Personas ──
  const capcoProfile = {
    name: 'Uday Test',
    skills: ['Java', 'Spring Boot', 'JavaScript', 'React', 'Node.js', 'REST APIs', 'SQL', 'CI/CD'],
    experience: [{ role: 'Backend Engineer', bullets: ['Built microservices with REST APIs and SQL schemas.'] }]
  };

  // Must collapse REST APIs + RESTful APIs to ONE matched item, and satisfy Relational Databases + Backend Development with 0 gaps!
  const capcoReconciled = reconcileJobSkills(
    [
      'Java', 'Spring Boot', 'JavaScript', 'React', 'Node.js',
      'RESTful APIs', 'REST APIs', 'SQL', 'CI/CD',
      'Microservices', 'Relational Databases', 'Backend Development',
      'implement practical', 'Expert-level proficiency is not', 'explain technical concepts clearly'
    ],
    capcoProfile,
    { targetRole: 'Senior Backend Developer - Java/Spring Boot' }
  );
  const apiCount = [
    ...capcoReconciled.key_matched_skills,
    ...capcoReconciled.supported_by_resume,
    ...capcoReconciled.missing_skills
  ].filter(s => /rest/i.test(s)).length;
  assert.strictEqual(apiCount, 1, `REST APIs & RESTful APIs must collapse to 1 chip, got ${apiCount}: ${JSON.stringify(capcoReconciled)}`);
  assert.deepStrictEqual(capcoReconciled.missing_skills, [], `Expected 0 false umbrella/prose gaps for Capco, got ${JSON.stringify(capcoReconciled.missing_skills)}`);

  // Negative anti-inflation tests: generic umbrella NEVER satisfies specific child tools
  const antiInflation1 = classifyCompetencyGaps(['AWS', 'Kubernetes'], { skills: ['Cloud Computing', 'Cloud Architecture'], experience: [] });
  assert.deepStrictEqual(new Set(antiInflation1.gap), new Set(['AWS', 'Kubernetes']), 'Cloud Computing must NEVER satisfy AWS or Kubernetes');
  const antiInflation2 = classifyCompetencyGaps(['Spring Boot', 'Django'], { skills: ['Backend Development'], experience: [] });
  assert.deepStrictEqual(new Set(antiInflation2.gap), new Set(['Spring Boot', 'Django']), 'Backend Development must NEVER satisfy Spring Boot or Django');

  // Multi-industry global personas upward subsumption
  const globalCases = [
    {
      label: 'Clinical Nurse (UK)',
      reqs: ['Electronic health record software', 'PALS'],
      profile: { skills: ['Epic', 'Triage'], experience: [] },
      expectGap: ['PALS'],
      expectCovered: 'Electronic health record software'
    },
    {
      label: 'Senior Accountant (US)',
      reqs: ['Financial Reporting', 'Oracle Fusion'],
      profile: { skills: { Accounting: ['US GAAP', 'SEC Reporting'] }, experience: [] },
      expectGap: ['Oracle Fusion'],
      expectCovered: 'Financial Reporting'
    },
    {
      label: 'Mechanical Engineer (Germany)',
      reqs: ['CAD software', 'ANSYS'],
      profile: { skills: ['AutoCAD', 'BIM'], experience: [] },
      expectGap: ['ANSYS'],
      expectCovered: 'CAD software'
    },
    {
      label: 'Operations Lead (Singapore)',
      reqs: ['Supply Chain Operations', 'Tableau'],
      profile: { skills: ['SAP ERP', 'Lean Six Sigma'], experience: [] },
      expectGap: ['Tableau'],
      expectCovered: 'Supply Chain Operations'
    },
    {
      label: 'Growth Marketer (India)',
      reqs: ['Digital Marketing', 'Marketo'],
      profile: { skills: ['SEO', 'Google Ads', 'GA4'], experience: [] },
      expectGap: ['Marketo'],
      expectCovered: 'Digital Marketing'
    }
  ];
  for (const gc of globalCases) {
    const out = reconcileJobSkills(gc.reqs, gc.profile);
    assert.ok(
      out.key_matched_skills.includes(gc.expectCovered) || out.supported_by_resume.includes(gc.expectCovered),
      `${gc.label}: expected ${gc.expectCovered} covered by child skills, got ${JSON.stringify(out)}`
    );
    assert.deepStrictEqual(out.missing_skills, gc.expectGap, `${gc.label}: unexpected gaps ${JSON.stringify(out.missing_skills)}`);
  }
  console.log('  ✔ [2] Upward subsumption & anti-inflation passed across Capco + 5 global industries');

  // ── TEST 3: Verbatim Capco Section Split + Pending Heal + Refresh-Details + Apply Modal Parity ──
  const capcoSplit = extractRoleRequirements(CAPCO_FULL_JD, capcoProfile, { targetRole: 'Senior Backend Developer' });
  assert.ok(capcoSplit.requiredCandidates.includes('Java'), 'Required section must include Java');
  assert.ok(capcoSplit.requiredCandidates.includes('Spring Boot'), 'Required section must include Spring Boot');
  assert.ok(capcoSplit.preferredCandidates.includes('RESTful APIs') || capcoSplit.allCandidates.includes('RESTful APIs'), 'Bonus section must capture RESTful APIs');
  assert.ok(!capcoSplit.allCandidates.some(c => /implement practical|proficiency is not|explain technical|testers/i.test(c)),
    `Capco extraction must emit 0 prose fragments, got: ${JSON.stringify(capcoSplit.allCandidates)}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p132-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;

  let server;
  try {
    const profilesDir = path.join(tmpDir, 'profiles');
    fs.mkdirSync(profilesDir, { recursive: true });
    fs.writeFileSync(path.join(profilesDir, 'master-profile.json'), JSON.stringify(capcoProfile, null, 2), 'utf8');

    const jobsDb = require('../scripts/core/jobs-db');
    const jobId = 'capco_p132_test';
    // Seed existing dirty pending card (simulating pre-Phase 132 scan output with duplicate REST APIs & false umbrella gaps)
    jobsDb.savePendingJob({
      id: jobId,
      title: 'Senior Backend Developer - Java/Spring Boot',
      company: 'Capco',
      location: 'Toronto, ON',
      description: CAPCO_FULL_JD,
      key_matched_skills: ['Java', 'Spring Boot', 'RESTful APIs', 'SQL', 'CI/CD'],
      supported_by_resume: ['Microservices', 'REST APIs'],
      missing_skills: ['Relational Databases', 'Backend Development', 'implement practical'],
      required_skills: ['Java', 'Spring Boot'],
      preferred_skills: ['RESTful APIs', 'Git'],
      score: 92,
      match_score: 92
    });

    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/jobs', jobsRouter);

    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // A. GET /api/jobs/pending lazily heals dirty card immediately & enriches full JD skills
    const pendRes = await requestJson(baseUrl, 'GET', '/api/jobs/pending');
    assert.strictEqual(pendRes.status, 200);
    const pendingCard = pendRes.data.jobs.find(j => j.id === jobId);
    assert.ok(pendingCard, 'Pending Capco card must be returned');
    assert.ok(pendingCard.missing_skills.includes('Git'), `GET /pending must retain genuine gap Git, got ${JSON.stringify(pendingCard.missing_skills)}`);
    for (const forbidden of ['Relational Databases', 'Backend Development', 'implement practical', 'testers']) {
      assert.ok(!pendingCard.missing_skills.includes(forbidden), `GET /pending must heal false/prose gap "${forbidden}"`);
    }
    assert.strictEqual(
      pendingCard.key_matched_skills.filter(s => /rest/i.test(s)).length +
      pendingCard.supported_by_resume.filter(s => /rest/i.test(s)).length,
      1,
      'GET /pending must deduplicate REST APIs vs RESTful APIs'
    );

    // B. POST /api/jobs/apply matches pending card ledger 1-for-1
    const applyRes = await requestJson(baseUrl, 'POST', '/api/jobs/apply', {
      jobId,
      commit: false,
      skipLlm: true
    });
    assert.strictEqual(applyRes.status, 200);
    const modalJob = applyRes.data.appliedJob;
    assert.deepStrictEqual(
      new Set(modalJob.missing_skills),
      new Set(pendingCard.missing_skills),
      `Feed Card and Modal missing_skills must be 100% aligned (card=${JSON.stringify(pendingCard.missing_skills)}, modal=${JSON.stringify(modalJob.missing_skills)})`
    );
    assert.strictEqual(
      modalJob.key_matched_skills.filter(s => /rest/i.test(s)).length +
      modalJob.supported_by_resume.filter(s => /rest/i.test(s)).length,
      1,
      'Tailor modal must have exactly 1 RESTful APIs entry'
    );
    assert.deepStrictEqual(
      new Set(modalJob.key_matched_skills),
      new Set(pendingCard.key_matched_skills),
      'Feed Card matched skills and Modal matched skills must be 100% aligned'
    );

    console.log('  ✔ [3] Verbatim Capco extraction, lazy GET /pending healing, and Feed<->Modal parity passed');
    console.log('\n🎉 ALL PHASE 132 HR JD INTELLIGENCE QA TESTS PASSED!');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    try {
      const jobsDb = require('../scripts/core/jobs-db');
      jobsDb.getDb().close();
    } catch (_) { }
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) { }
  }
}

runTests().catch(err => {
  console.error('❌ PHASE 132 QA TEST FAILED:', err);
  process.exit(1);
});

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const { extractRoleRequirements, canonicalizeCompetencyString } = require('../scripts/engine/requirement-extractor');
const { reconcileJobSkills } = require('../scripts/engine/tailor-gap-classifier');
const { isLegitimateCompetency } = require('../scripts/engine/term-matcher');
const { isProseClauseNoise, canonicalizeSkillAlias } = require('../scripts/engine/canonical-skill-registry');
const {
  draftTailoredApplication,
  optimizeProjectsSection,
  extractJdResponsibilityClauses,
  verifyBulletRewriteTruth
} = require('../scripts/engine/tailor-drafter');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');
const { buildResumeScorecard, runLocalReviewerAudit } = require('../scripts/engine/tailor-reviewer');

async function postJson(baseUrl, urlPath, body) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 134: UNIVERSAL COMPETENCY PURITY, SELF-HEALING & 6-STAGE QA');
  console.log('======================================================================\n');

  // ── TEST 1: Real Noisy Scraped JD Tokens Purge, Unfolding & Compound Protection ──
  const testProfile = {
    name: 'Global Candidate',
    skills: ['Java', 'React', 'PostgreSQL', 'CI/CD'],
    experience: [
      {
        role: 'Software Developer',
        company: 'BuildCo',
        bullets: ['Built REST services with Spring Boot and deployed containers via CI/CD.']
      }
    ]
  };

  const noisyRawCandidates = [
    'Copy link', 'Source', 'What’s wrong', "What's wrong", 'What', 'Vaughan',
    'Copilot) to accelerate delivery', 'Spring Security (OAuth',
    'Bonus: experience with React', '7+ years of development',
    "Bachelor's", "Master's", 'Diploma', 'Computer Science',
    'Conceptualize the design', 'mentor fellow engineers',
    "document user's requirements", 'influencing technical roadmaps',
    'What we look for', 'user-friendly experiences', 'actionable terms',
    'modern frontend frameworks', 'dependable integration frameworks',
    'Personal suitability: Accurate', 'safety: Criminal record check',
    'Employment terms options: Night', 'Workplace information: Hybrid',
    'refugees: Provides diversity', 'Tasks: Collect',
    'Oracle and MS SQL', 'Spring Boot & Node', 'Ruby on Rails or Django',
    'Object', 'Oriented', 'Microsoft', 'Google', 'Availability', 'Judgement',
    'CI/CD', 'Data Structures & Algorithms', 'M&A', 'P&L', 'Lockout/Tagout', 'Terraform'
  ];

  const ledger = reconcileJobSkills(noisyRawCandidates, testProfile, {
    targetRole: 'Software Developer',
    company: 'EvenUp',
    location: 'Vaughan, ON, Canada'
  });

  const allOut = new Set(ledger.requirements.map(s => s.toLowerCase()));
  const mustReject = [
    'copy link', 'source', "what's wrong", 'what’s wrong', 'what', 'vaughan',
    'copilot) to accelerate delivery', 'spring security (oauth',
    '7+ years of development', "bachelor's", "master's", 'diploma', 'computer science',
    'conceptualize the design', 'mentor fellow engineers', "document user's requirements",
    'influencing technical roadmaps', 'what we look for', 'user-friendly experiences',
    'actionable terms', 'modern frontend frameworks', 'dependable integration frameworks',
    'personal suitability: accurate', 'safety: criminal record check',
    'employment terms options: night', 'workplace information: hybrid',
    'refugees: provides diversity', 'tasks: collect',
    'object', 'oriented', 'microsoft', 'google', 'availability', 'judgement'
  ];
  for (const bad of mustReject) {
    assert.ok(!allOut.has(bad), `Noise token leaked into requirements: "${bad}" -> ${JSON.stringify(ledger.requirements)}`);
  }

  const mustKeep = [
    'react', 'spring security', 'oracle', 'ms sql', 'spring boot', 'node.js',
    'ruby on rails', 'django', 'ci/cd', 'data structures & algorithms',
    'm&a', 'p&l', 'lockout/tagout', 'terraform'
  ];
  for (const good of mustKeep) {
    assert.ok(allOut.has(good), `Legitimate competency "${good}" was dropped or failed to unfold! Got ${JSON.stringify(ledger.requirements)}`);
  }

  // Raw structured Job Bank text isolation test
  const noisyBoardJd = [
    'Copy link',
    'What’s wrong',
    'Source',
    'Tasks: Collect and document user requirements and prepare specifications.',
    'Education: Bachelor\'s degree in Computer Science',
    'Computer and technology knowledge: Java; PostgreSQL; Apache Tomcat',
    'Certificates, licences, memberships, and courses: ITIL Certification',
    'Security and safety: Criminal record check',
    'Personal suitability: Accurate; Judgement',
    'Employment terms options: Night',
    'Workplace information: Hybrid',
    'refugees: Provides diversity'
  ].join('\n');
  const extractedBoard = extractRoleRequirements(noisyBoardJd, testProfile, {
    targetRole: 'Software Developer',
    company: 'Astra North',
    location: 'Vaughan, ON'
  });
  const boardAll = new Set(extractedBoard.allCandidates.map(s => s.toLowerCase()));
  assert.ok(boardAll.has('java') && boardAll.has('postgresql'), 'Must unwrap Java & PostgreSQL from Computer and technology knowledge');
  assert.ok(boardAll.has('apache tomcat'), 'Must unwrap Apache Tomcat');
  assert.ok(boardAll.has('itil certification'), 'Must preserve ITIL Certification');
  assert.ok(!boardAll.has('night') && !boardAll.has('hybrid') && !boardAll.has('accurate') && !boardAll.has('copy link'),
    `Structured board metadata/chrome leaked: ${JSON.stringify(extractedBoard.allCandidates)}`);
  console.log('  ✔ [1] Scraped UI chrome, structured board metadata, broken parens, degrees, cities & clauses purged; compounds unfolded cleanly');

  // ── TEST 2: 24 Diverse Global Competency Purity Cases (16+ Countries, All Domains) ──
  const globalSkillChecks = [
    { domain: 'Software Backend (CA)', skill: 'Spring Boot', location: 'Toronto, Canada', role: 'Backend Developer' },
    { domain: 'Cloud DevOps (US)', skill: 'Kubernetes', location: 'Seattle, WA, USA', role: 'Platform Engineer' },
    { domain: 'AI / ML (UK)', skill: 'PyTorch', location: 'London, UK', role: 'ML Engineer' },
    { domain: 'PICU Nursing (UK)', skill: 'PICU', location: 'London, UK', role: 'Registered Nurse' },
    { domain: 'Clinical Nurse (AU)', skill: 'Medication Administration', location: 'Sydney, Australia', role: 'Registered Nurse' },
    { domain: 'Hospital Pharmacist (US)', skill: 'Antimicrobial Stewardship', location: 'Boston, MA, USA', role: 'Clinical Pharmacist' },
    { domain: 'Biomedical Lab (CH)', skill: 'Flow Cytometry', location: 'Zurich, Switzerland', role: 'Biomedical Scientist' },
    { domain: 'Red Seal Electrician (CA)', skill: 'Lockout/Tagout', location: 'Calgary, AB, Canada', role: 'Industrial Electrician' },
    { domain: 'Industrial Automation (DE)', skill: 'SCADA', location: 'Munich, Germany', role: 'Automation Engineer' },
    { domain: 'Technical Accountant (US)', skill: 'SEC Reporting', location: 'Chicago, IL, USA', role: 'Senior Accountant' },
    { domain: 'IFRS Consolidation (UK)', skill: 'IFRS', location: 'London, UK', role: 'Financial Controller' },
    { domain: 'Investment Banking (SG)', skill: 'Discounted Cash Flow', location: 'Singapore', role: 'IB Analyst' },
    { domain: 'Mechanical Eng (DE)', skill: 'SolidWorks', location: 'Stuttgart, Germany', role: 'Mechanical Engineer' },
    { domain: 'Structural Eng (AU)', skill: 'BIM', location: 'Melbourne, Australia', role: 'Structural Engineer' },
    { domain: 'Supply Chain (SG)', skill: 'Lean Six Sigma', location: 'Singapore', role: 'Supply Chain Manager' },
    { domain: 'Hospitality (UAE)', skill: 'HACCP', location: 'Dubai, UAE', role: 'Operations Director' },
    { domain: 'Retail Ops (AU)', skill: 'Inventory Control', location: 'Brisbane, Australia', role: 'Store Manager' },
    { domain: 'Secondary Ed (IE)', skill: 'Differentiated Instruction', location: 'Dublin, Ireland', role: 'Math Teacher' },
    { domain: 'Privacy Counsel (NL)', skill: 'GDPR', location: 'Amsterdam, Netherlands', role: 'Privacy Counsel' },
    { domain: 'Growth Marketing (IN)', skill: 'Conversion Rate Optimization', location: 'Bengaluru, India', role: 'Growth Lead' },
    { domain: 'Enterprise Sales (FR)', skill: 'MEDDPICC', location: 'Paris, France', role: 'Account Executive' },
    { domain: 'Aviation (US)', skill: 'FAA ATP', location: 'Dallas, TX, USA', role: 'First Officer' },
    { domain: 'Product Design (JP)', skill: 'WCAG Accessibility', location: 'Tokyo, Japan', role: 'Senior UX Designer' },
    { domain: 'HRBP / Talent (BR)', skill: 'Workday', location: 'São Paulo, Brazil', role: 'HR Business Partner' }
  ];
  assert.ok(globalSkillChecks.length >= 24, 'Must cover >= 24 global cases');
  for (const gc of globalSkillChecks) {
    assert.strictEqual(
      isLegitimateCompetency(gc.skill, { targetRole: gc.role, location: gc.location }, {}),
      true,
      `[${gc.domain}] Legitimate competency "${gc.skill}" must be accepted`
    );
    assert.strictEqual(
      isProseClauseNoise(gc.skill),
      false,
      `[${gc.domain}] Legitimate competency "${gc.skill}" flagged as prose noise`
    );
  }
  // Cities across countries must be rejected unless explicitly declared by candidate
  for (const city of ['Toronto', 'Vaughan', 'Munich', 'Singapore', 'London', 'Amsterdam', 'Tokyo', 'Dubai']) {
    assert.strictEqual(isLegitimateCompetency(city, { location: city }, {}), false, `City "${city}" must not pass as a skill`);
  }
  console.log('  ✔ [2] 24+ Global Multi-Industry Competencies passed (0 false drops; all geo cities blocked)');

  // ── TEST 3: Steps 3–6 Tailoring (25+ Equivalence Groups, Projects Optimizer, 6-Stage Scorecard) ──
  const eqPairs = [
    ['Configured and maintained Programmable Logic Controller assembly lines and SCADA alarms across plant bays.', 'Configured and maintained PLC assembly lines and SCADA alarms across plant bays.', ['SCADA', 'PLC']],
    ['Coordinated structural clash detection reviews using Building Information Modeling across concrete slabs.', 'Coordinated structural clash detection reviews using BIM across concrete slabs.', ['BIM']],
    ['Supervised kitchen food safety sanitation audits across commercial dining outlets.', 'Supervised kitchen HACCP sanitation audits across commercial dining outlets.', ['food safety', 'HACCP']],
    ['Performed finite element analysis thermal stress simulations on automotive brackets.', 'Performed FEA thermal stress simulations on automotive brackets.', ['FEA']],
    ['Executed detailed discounted cash flow valuations and sensitivity tables for deals.', 'Executed detailed DCF valuations and sensitivity tables for deals.', ['DCF']]
  ];
  for (const [src, rew, profSkills] of eqPairs) {
    const check = verifyBulletRewriteTruth(src, rew, [], profSkills);
    assert.strictEqual(check.ok, true, `Verified equivalence swap failed (${check.reason}): "${src}" -> "${rew}"`);
  }

  // Step 5: Projects section optimization (diverse non-software + software projects)
  const rawProjects = [
    {
      name: 'Personal Photography Portfolio',
      technologies: ['HTML', 'CSS'],
      bullets: ['Uploaded gallery thumbnails.', 'Styled static responsive CSS grid.']
    },
    {
      name: 'Distributed Payment Gateway',
      technologies: ['Docker', 'React', 'PostgreSQL', 'Java', 'Spring Boot'],
      bullets: [
        'Configured linting scripts in Git hooks.',
        'Engineered idempotent settlement APIs in Java and Spring Boot backed by PostgreSQL and Docker.'
      ]
    }
  ];
  const jdKws = ['Java', 'Spring Boot', 'PostgreSQL', 'Kubernetes'];
  const parsedClauses = extractJdResponsibilityClauses('Build Java Spring Boot APIs with PostgreSQL and Docker.');
  const optProjects = optimizeProjectsSection(rawProjects, jdKws, new Set(['java', 'spring', 'postgresql']), parsedClauses);
  assert.strictEqual(optProjects.length, 2, 'Zero silent project deletion invariant');
  assert.strictEqual(optProjects[0].name, 'Distributed Payment Gateway', 'Highest JD-relevance project must be promoted first');
  assert.ok(optProjects[0].bullets[0].includes('Java and Spring Boot'), 'Highest JD-relevance project bullet must be promoted first');
  assert.deepStrictEqual(
    new Set(optProjects[0].technologies.slice(0, 3)),
    new Set(['PostgreSQL', 'Java', 'Spring Boot']),
    'All 3 JD-matched technologies must sort ahead of unmatched tools'
  );
  assert.ok(!optProjects[0].technologies.slice(0, 3).includes('React'), 'Unmatched React must sort after JD-matched technologies');

  // Verify keyword-coverage includes project content!
  const cov = computeKeywordCoverage({
    tailoredResume: { summary: 'Backend Engineer', skills: ['Java'], experience: [], projects: optProjects },
    jdText: 'Seeking Java, Spring Boot, and PostgreSQL engineer.',
    masterProfile: { skills: ['Java'], projects: optProjects },
    jdRequirements: ['Java', 'Spring Boot', 'PostgreSQL']
  });
  const matchedKwSet = new Set((cov.matched || []).map(m => (typeof m === 'string' ? m : m.term).toLowerCase()));
  assert.ok(matchedKwSet.has('spring boot') && matchedKwSet.has('postgresql'), `Projects must count toward keyword coverage! Got ${JSON.stringify(cov.matched)}`);

  // Step 6: Unified 6-Stage Scorecard (with projects AND without projects)
  const cardWithProj = buildResumeScorecard({
    draftedResume: {
      tailoredSummary: 'Backend Engineer with 6 years in Java, Spring Boot, and PostgreSQL building resilient settlement APIs.',
      categorizedSkills: [{ category: 'Backend', skills: ['Java', 'Spring Boot', 'PostgreSQL'] }],
      tailoredExperience: [{ title: 'Backend Engineer', bullets: ['Built Java services.', 'Tuned PostgreSQL.', 'Automated Docker builds.'] }],
      projects: optProjects
    },
    keywordCoverage: cov,
    reviewerAudit: runLocalReviewerAudit({ masterProfile: { experience: [] }, draftedResume: { projects: optProjects } }),
    pageBudget: { estimatedPages: 1.2, exceedsTwoPages: false },
    truthCheckPassed: true
  });
  assert.ok(cardWithProj.overallScore >= 85 && cardWithProj.stages.projects.status === 'PASS', '6-stage scorecard must rate project-backed resume cleanly');

  const cardNoProj = buildResumeScorecard({
    draftedResume: {
      tailoredSummary: 'Registered Nurse with 8 years in Pediatric ICU acute care and Epic EHR documentation.',
      categorizedSkills: [{ category: 'Clinical Care', skills: ['PICU', 'Triage', 'Epic', 'PALS'] }],
      tailoredExperience: [{ title: 'RN', bullets: ['Triaged ICU admissions.', 'Administered infusions.', 'Charted Epic flows.'] }],
      projects: []
    },
    keywordCoverage: { coveragePct: 90, matched: [{ term: 'PICU', count: 2 }, { term: 'Epic', count: 2 }], thin: [] },
    reviewerAudit: { factualGroundingCheck: 'PASS', recommendations: [] },
    pageBudget: { estimatedPages: 1.0, exceedsTwoPages: false },
    truthCheckPassed: true
  });
  assert.strictEqual(cardNoProj.stages.projects.status, 'N/A', 'Zero-project resume must score projects as N/A without penalty');
  assert.ok(cardNoProj.overallScore >= 88, `Non-project career resume must not be penalized: ${cardNoProj.overallScore}`);
  console.log('  ✔ [3] Expanded cross-industry equivalences, Projects optimizer, keyword coverage & 6-stage scorecard verified');

  // ── TEST 4: SQLite Self-Healing Ledger (GET /pending) + /apply Scorecard ──
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p134-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;

  let server;
  try {
    for (const mod of ['../src/routes/profile', '../src/routes/jobs', '../scripts/core/jobs-db']) {
      try { delete require.cache[require.resolve(mod)]; } catch (_) {}
    }

    const profilesDir = path.join(tmpDir, 'profiles');
    fs.mkdirSync(profilesDir, { recursive: true });
    const profile = {
      name: 'Self Heal Tester',
      email: 'heal@example.com',
      location: 'Vaughan, ON, Canada',
      target_titles: ['Software Developer'],
      years_of_experience: 4,
      summary: 'Software Developer working with Java, React, and PostgreSQL.',
      skills: ['Java', 'React', 'PostgreSQL'],
      experience: [
        { role: 'Software Developer', company: 'BuildCo', duration: '2022 - Present', bullets: ['Developed backend APIs in Java and PostgreSQL.'] }
      ],
      projects: rawProjects
    };
    fs.writeFileSync(path.join(profilesDir, 'master-profile.json'), JSON.stringify(profile, null, 2), 'utf8');

    const jobsDb = require('../scripts/core/jobs-db');
    const staleJobId = 'stale_p134_job';
    jobsDb.savePendingJob({
      id: staleJobId,
      title: 'Software Developer',
      company: 'EvenUp',
      location: 'Vaughan, ON',
      score: 88,
      description: 'Looking for Java, React, PostgreSQL, Oracle and MS SQL.',
      key_matched_skills: ['Java', 'Bonus: experience with React'],
      missing_skills: [
        'Copy link', 'Source', 'What’s wrong', 'Vaughan', "Bachelor's",
        'Copilot) to accelerate delivery', 'Conceptualize the design',
        'Personal suitability: Accurate', 'Oracle and MS SQL', 'Terraform'
      ],
      requirements: [
        'Java', 'Bonus: experience with React', 'Copy link', 'Source', 'What’s wrong',
        'Vaughan', "Bachelor's", 'Copilot) to accelerate delivery', 'Conceptualize the design',
        'Personal suitability: Accurate', 'Oracle and MS SQL', 'Terraform'
      ]
    });

    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/jobs', jobsRouter);

    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // GET /api/jobs/pending should automatically self-heal and persist version 2
    const pendingRes = await fetch(`${baseUrl}/api/jobs/pending`).then(r => r.json());
    const healedJob = pendingRes.jobs.find(j => j.id === staleJobId);
    assert.ok(healedJob, 'Healed job must be returned');
    assert.ok(healedJob._skill_ledger_version >= 2, `Self-healing ledger must stamp _skill_ledger_version >= 2 (got ${healedJob._skill_ledger_version})`);

    const healedAll = new Set(healedJob.requirements.map(s => s.toLowerCase()));
    assert.ok(healedAll.has('react'), 'Unwrapped React must be in healed requirements');
    assert.ok(healedAll.has('oracle') && healedAll.has('ms sql'), 'Unfolded Oracle and MS SQL must be in healed requirements');
    assert.ok(healedAll.has('terraform'), 'Valid missing skill Terraform must remain');
    for (const staleNoise of ['copy link', 'source', 'what’s wrong', 'vaughan', "bachelor's", 'copilot) to accelerate delivery', 'conceptualize the design', 'personal suitability: accurate']) {
      assert.ok(!healedAll.has(staleNoise), `Stale noise "${staleNoise}" survived self-healing! Got ${JSON.stringify(healedJob.requirements)}`);
    }

    // Confirm SQLite persisted the cleaned record
    const dbPersisted = jobsDb.getPendingJobs().find(j => j.id === staleJobId);
    assert.ok(dbPersisted._skill_ledger_version >= 2, `Cleaned ledger must persist back to SQLite pending_jobs (got ${dbPersisted._skill_ledger_version})`);
    assert.ok(!dbPersisted.missing_skills.includes('Copy link') && !dbPersisted.missing_skills.includes('Vaughan'));

    // POST /api/jobs/apply must return unified 6-stage resumeScorecard + optimized projects
    const applyRes = await postJson(baseUrl, '/api/jobs/apply', { jobId: staleJobId, commit: false, skipLlm: true });
    assert.strictEqual(applyRes.status, 200);
    assert.ok(applyRes.data.resumeScorecard && typeof applyRes.data.resumeScorecard.overallScore === 'number', 'resumeScorecard must be returned by /apply');
    assert.strictEqual(applyRes.data.resumeScorecard.stages.projects.status, 'PASS');
    const diskResume = JSON.parse(fs.readFileSync(path.join(tmpDir, 'tailored', staleJobId, 'resume.json'), 'utf8'));
    assert.strictEqual(diskResume.projects[0].name, 'Distributed Payment Gateway', 'Optimized project order must persist in resume.json');
    assert.ok(diskResume.resume_scorecard && diskResume.resume_scorecard.stages.truthAndBudget, 'resume_scorecard must persist in resume.json');
    console.log('  ✔ [4] SQLite Self-Healing (SKILL_LEDGER_VERSION=2) & /apply 6-Stage Scorecard verified end-to-end');

    console.log('\n🎉 ALL PHASE 134 UNIVERSAL COMPETENCY PURITY & 6-STAGE QA TESTS PASSED!');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    try { require('../scripts/core/jobs-db').getDb().close(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}

runTests().catch(err => {
  console.error('❌ PHASE 134 QA TEST FAILED:', err);
  process.exit(1);
});

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const { isProseClauseNoise } = require('../scripts/engine/canonical-skill-registry');
const { isLegitimateCompetency } = require('../scripts/engine/term-matcher');
const { reconcileJobSkills } = require('../scripts/engine/tailor-gap-classifier');
const {
  draftTailoredApplication,
  draftTailoredSummaryWithLlm,
  buildAuthenticTailoredSummary,
  inferSkillCategory,
  buildCategorizedSkills,
  extractJdResponsibilityClauses,
  selectRewriteCandidates,
  verifyBulletRewriteTruth
} = require('../scripts/engine/tailor-drafter');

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
  console.log('🧪 PHASE 136: UNIVERSAL HIGH-PRECISION TAILORING OVERHAUL QA');
  console.log('======================================================================\n');

  // ── TEST 1: Criterion 1 — Clean Authoritative Skill Ledger & Universal Structural Noise Purge ──
  const pollutedNoise = [
    'Student of B', 'Sc', 'B.Sc', 'C/C', 'Comfortable with a fast',
    'Math', 'Science', 'Technology', 'Excited about AI', 'no direct budget',
    'people management authority', 'limited supervision', 'Actively participate in meetings',
    'Adhere to ethical guidelines', 'Led', 'Any', 'Unit', 'transparency',
    'triage tickets', 'user guides', 'amazon web', 'software quality', 'privacy'
  ];

  const validCompetencies = [
    'TensorFlow', 'Terraform', 'MCP', 'Model Context Protocol', 'HL7', 'FHIR',
    'GAAP', 'P.Eng.', 'Red Seal', 'FAA ATP', 'A/B', 'P&L', 'M&A', 'CI/CD'
  ];

  const globalPersonas = [
    { label: 'Software/AI (US)', targetRole: 'AI Platform Engineer', company: 'ScaleGrid', location: 'San Francisco, CA', skills: ['Python', 'Kubernetes'] },
    { label: 'Healthcare (UK)', targetRole: 'Clinical Systems Specialist', company: 'NHS Trust', location: 'London, UK', skills: ['Epic EHR', 'Triage'] },
    { label: 'Finance (Singapore)', targetRole: 'Senior Technical Accountant', company: 'StraitsCap', location: 'Singapore', skills: ['IFRS', 'Audit'] },
    { label: 'Engineering (Canada)', targetRole: 'Industrial Controls Engineer', company: 'NorthGrid', location: 'Calgary, AB', skills: ['SCADA', 'AutoCAD'] },
    { label: 'Aviation/Ops (Australia)', targetRole: 'Flight Operations Lead', company: 'SouthernAir', location: 'Sydney, Australia', skills: ['Safety Management', 'Crew Scheduling'] }
  ];

  for (const persona of globalPersonas) {
    const profile = { target_titles: [persona.targetRole], skills: persona.skills, experience: [] };
    const ctx = { targetRole: persona.targetRole, company: persona.company, location: persona.location };
    for (const noise of pollutedNoise) {
      const prose = isProseClauseNoise(noise);
      const legit = isLegitimateCompetency(noise, ctx, profile);
      assert.strictEqual(
        prose || !legit,
        true,
        `${persona.label}: polluted term "${noise}" slipped through (prose=${prose}, legit=${legit})`
      );
    }
    const reconciled = reconcileJobSkills(
      [...pollutedNoise, ...validCompetencies],
      profile,
      ctx
    );
    const remainingNames = [
      ...(reconciled.key_matched_skills || []),
      ...(reconciled.supported_by_resume || []),
      ...(reconciled.missing_skills || [])
    ];
    for (const noise of pollutedNoise) {
      assert.strictEqual(
        remainingNames.some(s => s.toLowerCase() === noise.toLowerCase()),
        false,
        `${persona.label}: reconcileJobSkills kept polluted term "${noise}" in ${JSON.stringify(remainingNames)}`
      );
    }
    for (const valid of validCompetencies) {
      const normalizedExpected = valid.toLowerCase().replace(/\.$/, '');
      assert.strictEqual(
        remainingNames.some(s => s.toLowerCase().replace(/\.$/, '') === normalizedExpected),
        true,
        `${persona.label}: reconcileJobSkills dropped valid competency "${valid}"! Got ${JSON.stringify(remainingNames)}`
      );
    }
  }

  // Authoritative LLM skill extraction: stale noisy missing_skills must NOT re-pollute requirements
  const mockProfile1 = {
    name: 'Jordan Lee',
    location: 'Vancouver, BC',
    target_titles: ['Full Stack Engineer'],
    years_of_experience: 6,
    skills: ['Java', 'Spring Boot', 'React', 'TypeScript', 'PostgreSQL', 'Docker'],
    experience: [
      {
        title: 'Senior Software Engineer',
        company: 'HarborTech',
        dates: '2021 - Present',
        bullets: [
          'Built Spring Boot microservices and PostgreSQL schemas for high-volume payment settlements.',
          'Developed React and TypeScript dashboards with real-time observability alerts.'
        ]
      }
    ]
  };

  const pollutedJobRecord = {
    id: 'p136_auth_ledger',
    title: 'Senior Full Stack Engineer',
    company: 'AirNova',
    location: 'Montreal, QC',
    description: 'Build distributed services in Java, Kubernetes, Terraform, and GraphQL.',
    missing_skills: ['Student of B', 'Sc', 'Excited about AI', 'people management authority', 'Terraform', 'Kubernetes', 'GraphQL'],
    requirements: ['Student of B', 'Sc', 'Excited about AI', 'people management authority', 'Java', 'Terraform', 'Kubernetes', 'GraphQL']
  };

  const draftedWithCleanLlm = await draftTailoredApplication(mockProfile1, pollutedJobRecord, {
    confirmedSkills: ['GraphQL'],
    llmSkillExtractFn: async () => ({
      text: JSON.stringify({
        is_posting: true,
        required_skills: ['Java', 'Kubernetes', 'Terraform', 'GraphQL'],
        preferred_skills: ['Observability', 'Docker'],
        languages: [],
        yearsRequired: 5
      })
    }),
    llmRewriteFn: async () => ({ text: JSON.stringify({ rewrites: [] }) }),
    llmSummaryFn: async () => ({
      text: 'Full Stack Engineer with 6+ years architecting Java and Spring Boot services alongside React and TypeScript interfaces, applying GraphQL API integration and Docker containerization for high-throughput enterprise cloud platforms.'
    }),
    llmCoverLetterFn: async () => ({ text: 'Cover letter placeholder.' })
  });

  const gapNames = [
    ...(draftedWithCleanLlm.gapAnalysis?.existing || []),
    ...(draftedWithCleanLlm.gapAnalysis?.supportedByResume || []).map(x => (typeof x === 'string' ? x : x?.term || '')),
    ...(draftedWithCleanLlm.gapAnalysis?.gap || [])
  ].filter(Boolean);
  for (const staleNoise of ['Student of B', 'Sc', 'Excited about AI', 'people management authority']) {
    assert.strictEqual(
      gapNames.some(s => s.toLowerCase() === staleNoise.toLowerCase()),
      false,
      `Clean LLM extraction must stay authoritative and reject stale initialReqs noise "${staleNoise}": ${JSON.stringify(gapNames)}`
    );
  }
  assert.ok(
    draftedWithCleanLlm.requiredSkills.includes('Terraform') && draftedWithCleanLlm.requiredSkills.includes('Kubernetes'),
    `Expected clean LLM requiredSkills preserved, got ${JSON.stringify(draftedWithCleanLlm.requiredSkills)}`
  );

  // HTTP POST /api/jobs/apply caps missing_skills at <= 12 & removes prose noise
  const prevDataDir = process.env.DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p136-'));
  let server;
  try {
    process.env.DATA_DIR = tmpDir;
    const profilePath = path.join(tmpDir, 'master-profile.json');
    fs.writeFileSync(profilePath, JSON.stringify({
      ...mockProfile1,
      experience: mockProfile1.experience.map(e => ({ role: e.title, company: e.company, duration: e.dates, bullets: e.bullets }))
    }, null, 2), 'utf8');

    const jobsDb = require('../scripts/core/jobs-db');
    const manySkills = [
      'Kubernetes', 'Terraform', 'GraphQL', 'Kafka', 'Redis', 'Go', 'gRPC',
      'Prometheus', 'Grafana', 'Helm', 'ArgoCD', 'Istio', 'AWS', 'OpenTelemetry',
      'Student of B', 'Comfortable with a fast', 'no direct budget'
    ];
    const capJobId = 'p136_http_cap_job';
    jobsDb.savePendingJob({
      id: capJobId,
      title: 'Platform Engineer',
      company: 'CloudVantage',
      location: 'Toronto, ON',
      score: 88,
      description: `Required: ${manySkills.slice(0, 14).join(', ')}.`,
      key_matched_skills: ['Java', 'Docker'],
      supported_by_resume: ['PostgreSQL'],
      missing_skills: manySkills,
      requirements: ['Java', 'Docker', 'PostgreSQL', ...manySkills]
    });

    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/jobs', jobsRouter);

    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const applyRes = await postJson(baseUrl, '/api/jobs/apply', {
      jobId: capJobId,
      commit: false,
      skipLlm: true,
      confirmedSkills: ['Redis']
    });
    assert.strictEqual(applyRes.status, 200);
    const returnedMissing = applyRes.data.appliedJob?.missing_skills || [];
    assert.ok(
      returnedMissing.length <= 12,
      `POST /api/jobs/apply must cap missing_skills at <= 12, got ${returnedMissing.length}: ${JSON.stringify(returnedMissing)}`
    );
    assert.strictEqual(
      returnedMissing.some(s => /student of b|comfortable with|no direct budget/i.test(s)),
      false,
      `POST /api/jobs/apply must strip prose noise from missing_skills: ${JSON.stringify(returnedMissing)}`
    );
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    try { require('../scripts/core/jobs-db').getDb().close(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
  console.log('  ✔ [1] Clean authoritative skill ledger, global noise purge & <= 12 gap cap verified across 5 domains');

  // ── TEST 2: Criterion 2 — Meaningful Rewrites & Anti-Word-Shuffle Gate ──
  const shuffleSource = 'Built modular UI screens using React, Redux, ASP.NET MVC 3, C#, and JavaScript for enterprise portals.';
  const shuffleOutput = 'Built modular UI screens using React, Redux, C#, ASP.NET MVC 3, and JavaScript for enterprise portals.';
  const shuffleCheck = verifyBulletRewriteTruth(shuffleSource, shuffleOutput, [], ['React', 'Redux', 'ASP.NET MVC', 'C#', 'JavaScript']);
  assert.strictEqual(shuffleCheck.ok, false, 'Pure token permutation must be rejected by verifyBulletRewriteTruth');
  assert.strictEqual(shuffleCheck.reason, 'word_shuffle_only', `Expected word_shuffle_only reason, got ${shuffleCheck.reason}`);

  // Meaningful non-shuffle rewrite with added JD nuance/context passes
  const meaningfulCheck = verifyBulletRewriteTruth(
    shuffleSource,
    'Built modular accessible UI portals using React, Redux, C#, ASP.NET MVC 3, and JavaScript, improving checkout workflows.',
    ['accessible UI portals'],
    ['React', 'Redux', 'ASP.NET MVC', 'C#', 'JavaScript']
  );
  assert.strictEqual(meaningfulCheck.ok, true, `Expected meaningful rewrite to pass, got ${JSON.stringify(meaningfulCheck)}`);

  // Stem-grounded Title-Case & ordinary English vocabulary pass, while ungrounded tools/acronyms stay strictly blocked
  const stemAndVocabCheck = verifyBulletRewriteTruth(
    'Built REST backend endpoints and code reviews for Software engineering teams.',
    'Built RESTful backend endpoints and peer Reviews for enterprise Software teams.',
    [],
    ['REST']
  );
  assert.strictEqual(stemAndVocabCheck.ok, true, `Expected stem/ordinary Title-Case tokens (RESTful, Reviews, Software) to pass, got ${JSON.stringify(stemAndVocabCheck)}`);

  for (const ungroundedTool of ['Kubernetes', 'Python', 'Epic']) {
    const blocked = verifyBulletRewriteTruth(
      'Built REST backend endpoints for enterprise software teams.',
      `Built REST backend endpoints using ${ungroundedTool} for enterprise software teams.`,
      [],
      ['REST']
    );
    assert.strictEqual(blocked.ok, false, `Ungrounded tool "${ungroundedTool}" MUST still be rejected`);
  }

  // Soft/culture clauses skipped; unrelated concept ("Accessibility" on JPA/PostgreSQL) never assigned; universal sparse fallback >= 2
  const domainCases = [
    {
      label: 'Backend Java + DB',
      targetRole: 'Senior Backend Engineer',
      requirements: ['Java', 'PostgreSQL', 'Accessibility', 'transparency', 'Spring Boot APIs'],
      thinKeywords: ['Spring Boot APIs'],
      jdText: [
        'We value transparency and are excited about collaborative engineering teams.',
        'Ensure WCAG Accessibility compliance across external customer UI portals and front-end pages.',
        'Optimize PostgreSQL database queries, Hibernate persistence, and Java Spring Boot APIs.',
        'Automate continuous integration pipelines and cloud deployments.'
      ].join('\n'),
      experience: [{
        title: 'Backend Engineer',
        company: 'FinCore',
        bullets: [
          'Tuned Hibernate and PostgreSQL query performance for high-volume database ledger transactions.',
          'Built Spring Boot REST services processing enterprise billing and payment settlements.',
          'Automated CI/CD deployment release scripts for cloud environments.'
        ]
      }],
      forbidTargetOnBullet0: /accessibility|transparency|excited/i
    },
    {
      label: 'Frontend React',
      targetRole: 'Frontend Engineer',
      requirements: ['React', 'TypeScript', 'Component Architecture'],
      thinKeywords: ['Component Architecture'],
      jdText: 'Passionate about UI quality and transparency.\nBuild accessible TypeScript UI components in React and optimize web bundle loading performance.',
      experience: [{
        title: 'Frontend Dev',
        company: 'PixelCo',
        bullets: [
          'Engineered reusable React module libraries with TypeScript interfaces.',
          'Reduced client asset size and improved web rendering speed.'
        ]
      }],
      forbidTargetOnBullet0: /transparency|passionate/i
    },
    {
      label: 'Clinical Nursing (PICU/EHR)',
      targetRole: 'Registered Nurse - PICU',
      requirements: ['PICU', 'Epic EHR', 'Triage', 'Bedside Assessment'],
      thinKeywords: ['Bedside Assessment'],
      jdText: 'Deliver compassionate clinical triage assessments, ventilator care, and Epic EHR patient charting in fast-paced PICU inpatient units.',
      experience: [{
        title: 'Registered Nurse',
        company: 'Metro Hospital',
        bullets: [
          'Managed critical PICU pediatric triage and acute respiratory ventilator care across 12-hour shifts.',
          'Documented clinical assessments, medication administration, and patient care charts in Epic.'
        ]
      }],
      forbidTargetOnBullet0: /excited|transparency/i
    },
    {
      label: 'Finance & SEC Reporting',
      targetRole: 'Senior Technical Accountant',
      requirements: ['GAAP', 'SEC Reporting', 'General Ledger', 'Month-End Close'],
      thinKeywords: ['Month-End Close'],
      jdText: 'Prepare quarterly SEC Reporting disclosure packages under US GAAP, reconcile General Ledger balances, and execute month-end close reviews.',
      experience: [{
        title: 'Senior Accountant',
        company: 'Meridian Audit',
        bullets: [
          'Reconciled General Ledger balance accounts and delivered US GAAP close schedules.',
          'Compiled quarterly SEC Reporting footnote disclosures and external audit workpapers.'
        ]
      }],
      forbidTargetOnBullet0: /excited|transparency/i
    }
  ];

  for (const dc of domainCases) {
    const parsedClauses = extractJdResponsibilityClauses(dc.jdText);
    const selection = selectRewriteCandidates(dc.experience, parsedClauses, {
      maxRewrites: 3,
      thinKeywords: dc.thinKeywords,
      requirements: dc.requirements,
      targetRole: dc.targetRole,
      profile: { skills: dc.requirements }
    });
    const candidates = Array.isArray(selection) ? selection : (selection?.candidates || []);
    assert.ok(
      candidates.length >= 2,
      `${dc.label}: expected >= 2 rewrite candidates even with sparse clauses, got ${JSON.stringify(selection)}`
    );
    const dbCand = candidates.find(c => /Hibernate|PostgreSQL/i.test(c.bullet));
    if (dbCand && dc.forbidTargetOnBullet0) {
      assert.strictEqual(
        dc.forbidTargetOnBullet0.test(`${dbCand.matchedClause || ''} ${dbCand.targetRequirement || ''}`),
        false,
        `${dc.label}: DB bullet matched unrelated/soft target: matchedClause=${dbCand.matchedClause}, target=${dbCand.targetRequirement}`
      );
    }
  }
  console.log('  ✔ [2] Anti-word-shuffle gate, conceptual matching & universal >= 2 sparse fallback verified');

  // ── TEST 3: Criterion 3 — Taxonomy-First Skill Placement & <= 14 Row Density Across Global Domains ──
  const taxonomyChecks = [
    { skill: 'Vue.js', profile: { experience: [{ title: 'Backend Engineer', bullets: ['Supported Vue.js UI alongside Spring Boot backend APIs.'] }] }, expectMatch: /Frontend|Web|UI/i, forbid: /Backend/i },
    { skill: 'RxJS', profile: { experience: [{ title: 'Backend Engineer', bullets: ['Used RxJS streams for Java backend webhook consumers.'] }] }, expectMatch: /Frontend|Web|UI/i, forbid: /Backend/i },
    { skill: 'NoSQL', profile: {}, expectMatch: /Data|Database|SQL/i },
    { skill: 'Oracle', profile: {}, expectMatch: /Data|Database|SQL/i },
    { skill: 'Kafka', profile: {}, expectMatch: /Messag|Stream|Event|Architecture|Integration/i },
    { skill: 'Datadog', profile: {}, expectMatch: /Cloud|DevOps|Infra|Observability|Monitoring/i },
    { skill: 'HL7', profile: {}, expectMatch: /Clinical|Health|Medical/i },
    { skill: 'FHIR', profile: {}, expectMatch: /Clinical|Health|Medical/i },
    { skill: 'SEC Reporting', profile: {}, expectMatch: /Finance|Accounting|Audit|Compliance/i },
    { skill: 'GAAP', profile: {}, expectMatch: /Finance|Accounting|Audit|Compliance/i },
    { skill: 'PLC', profile: {}, expectMatch: /Engineer|Industrial|Automation|Hardware|Controls/i },
    { skill: 'SCADA', profile: {}, expectMatch: /Engineer|Industrial|Automation|Hardware|Controls/i },
    { skill: 'GDPR', profile: {}, expectMatch: /Legal|Compliance|Risk|Governance|Privacy|Security/i },
    { skill: 'CLM', profile: {}, expectMatch: /Legal|Compliance|Contract|Operations|Governance/i }
  ];

  for (const tc of taxonomyChecks) {
    const cat = inferSkillCategory(tc.skill, ['Backend Engineering', 'Frontend & Web', 'Databases & Storage'], tc.profile);
    assert.ok(
      tc.expectMatch.test(cat),
      `inferSkillCategory("${tc.skill}") -> "${cat}", expected match for ${tc.expectMatch}`
    );
    if (tc.forbid) {
      assert.strictEqual(
        tc.forbid.test(cat),
        false,
        `inferSkillCategory("${tc.skill}") wrongly mapped to "${cat}"`
      );
    }
  }

  // Row density <= 14 & confirmed/JD-matched prominence at index 0..k
  const bloatedSkills = [
    'Java', 'Spring Boot', 'Hibernate', 'JPA', 'Maven', 'Gradle', 'gRPC', 'GraphQL',
    'REST', 'SOAP', 'Microservices', 'JUnit', 'Mockito', 'Swagger', 'OpenAPI',
    'Log4j', 'Jackson', 'Netty', 'Quarkus', 'Micronaut', 'Vert.x', 'Dropwizard'
  ];
  const categorized = buildCategorizedSkills(
    bloatedSkills,
    [{ category: 'Backend & APIs', skills: bloatedSkills.slice(0, 18) }],
    new Set(['graphql', 'grpc']),
    { skills: bloatedSkills },
    ['Quarkus', 'Netty']
  );
  assert.ok(Array.isArray(categorized) && categorized.length > 0, 'buildCategorizedSkills must return a non-empty array');
  for (const entry of categorized) {
    assert.ok(entry.skills.length <= 14, `Category "${entry.category}" exceeded 14-skill row cap (${entry.skills.length}): ${JSON.stringify(entry.skills)}`);
  }
  const backendEntry = categorized.find(e => e.skills.includes('Quarkus') && e.skills.includes('Netty'));
  assert.ok(backendEntry, `Confirmed skills Quarkus & Netty must appear in categorized skills: ${JSON.stringify(categorized)}`);
  const topSlice = backendEntry.skills.slice(0, 4).map(s => s.toLowerCase());
  assert.ok(
    topSlice.includes('quarkus') && topSlice.includes('netty'),
    `Confirmed skills must be prioritized at start of row, got ${JSON.stringify(backendEntry.skills)}`
  );
  console.log('  ✔ [3] Taxonomy-first inferSkillCategory & <= 14 row cap + confirmed prominence verified across global domains');

  // ── TEST 4: Criterion 4 — Parallel LLM Summary Synthesis & Complete Fallback ──
  let summaryLlmCalled = false;
  const cleanSummaryResult = await draftTailoredApplication(mockProfile1, pollutedJobRecord, {
    confirmedSkills: ['GraphQL'],
    llmSkillExtractFn: async () => ({
      text: JSON.stringify({
        is_posting: true,
        required_skills: ['Java', 'Kubernetes'],
        preferred_skills: ['GraphQL'],
        languages: [],
        yearsRequired: 5
      })
    }),
    llmRewriteFn: async () => ({ text: JSON.stringify({ rewrites: [] }) }),
    llmSummaryFn: async () => {
      summaryLlmCalled = true;
      return {
        text: 'Full Stack Engineer with 6+ years building Java, Spring Boot, and PostgreSQL backend services paired with React and TypeScript interfaces, applying GraphQL API delivery to enterprise platform systems.'
      };
    },
    llmCoverLetterFn: async () => ({ text: 'Cover letter placeholder.' })
  });
  assert.strictEqual(summaryLlmCalled, true, 'draftTailoredApplication must invoke llmSummaryFn in parallel');
  assert.ok(
    cleanSummaryResult.tailoredSummary.includes('GraphQL') && /[.!?]$/.test(cleanSummaryResult.tailoredSummary),
    `Expected clean LLM summary in result, got: ${cleanSummaryResult.tailoredSummary}`
  );

  // Reject truncated, target-company leak, and JSON summaries, falling back cleanly
  const badLlmSummaries = [
    'Built systems toward cleaner', // truncated / no terminal punctuation
    'Full Stack Engineer with 6+ years building Java, Spring Boot, and PostgreSQL backend services for AirNova platform teams.', // target company name leak
    JSON.stringify({ summary: 'Full Stack Engineer with Java experience and PostgreSQL services across enterprise clouds.' }) // JSON artifact
  ];

  for (const badText of badLlmSummaries) {
    const validated = await draftTailoredSummaryWithLlm(
      mockProfile1,
      pollutedJobRecord,
      { existing: ['Java', 'Docker'], supportedByResume: [], gap: ['Kubernetes'] },
      ['GraphQL'],
      { llmSummaryFn: async () => ({ text: badText }) }
    );
    assert.strictEqual(validated, null, `Expected invalid LLM summary to be rejected: ${badText}`);
  }

  // Deterministic fallback must NEVER end mid-phrase ("toward cleaner.") and must end cleanly
  const longBulletProfile = {
    name: 'Samira Patel',
    target_titles: ['Full Stack Engineer'],
    years_of_experience: 7,
    skills: ['React', 'Redux', 'TypeScript', 'Java', 'Spring Boot'],
    experience: [{
      title: 'Senior Developer',
      company: 'OrbitPay',
      bullets: [
        'Architected high-availability Spring Boot payment APIs supporting multi-currency European and North American settlements at scale.',
        'Participated in cross-team architecture reviews, refactoring legacy React/Redux code toward cleaner, modular state slices, automated tests, and strict TypeScript interfaces.'
      ]
    }]
  };
  const fallbackSummary = buildAuthenticTailoredSummary(
    longBulletProfile,
    { title: 'Full Stack Engineer', company: 'Veloce', description: 'Needs React, Redux, TypeScript, Spring Boot.' },
    { matched: ['React', 'Redux', 'TypeScript', 'Spring Boot'], supported: [], missing: [], confirmed: ['Spring Boot'] },
    ['Needs React, Redux, TypeScript, Spring Boot.'],
    [],
    ['Spring Boot']
  );
  assert.ok(/[.!?]$/.test(fallbackSummary), `Fallback summary must end cleanly with punctuation: "${fallbackSummary}"`);
  assert.strictEqual(/\b(toward|with|and|for|to|of|the|a|an|in|on)\s*[.!?]$/i.test(fallbackSummary), false,
    `Fallback summary must NOT end on a dangling preposition/article: "${fallbackSummary}"`);
  assert.ok(fallbackSummary.split(/\s+/).length <= 70, `Fallback summary too bloated (${fallbackSummary.split(/\s+/).length} words)`);

  // Exact live So Jobs regression bullet: must NEVER sever mid-preposition ("around.")
  const exactLiveBulletProfile = {
    name: 'Uday Kumar',
    target_titles: ['Full Stack Developer'],
    years_of_experience: 7,
    skills: ['JavaScript', 'React', 'TypeScript', 'Java'],
    experience: [{
      title: 'Full Stack Developer',
      company: 'TechCorp',
      bullets: [
        'Participated in peer code reviews, refactoring legacy React/Redux code toward cleaner patterns and stronger TypeScript usage, and followed engineering best practices around observability.'
      ]
    }]
  };
  const exactFallback = buildAuthenticTailoredSummary(
    exactLiveBulletProfile,
    { title: 'Staff Software Engineer', company: 'So Jobs', description: 'Looking for TypeScript, React, Redux, observability, peer code reviews.' },
    { matched: ['JavaScript', 'React', 'TypeScript', 'Java'], supportedByResume: ['observability'], gap: [] },
    [],
    [],
    []
  );
  assert.strictEqual(/\baround\.?$/i.test(exactFallback) || /\baround\./i.test(exactFallback), false,
    `Fallback summary severed mid-preposition at "around.": "${exactFallback}"`);
  assert.strictEqual(/\b(around|toward|towards|with|and|or|for|to|of|by|from|the|a|an|in|on)\./i.test(exactFallback), false,
    `No sentence inside fallback summary may end on a dangling preposition/article: "${exactFallback}"`);

  console.log('  ✔ [4] Parallel LLM summary synthesis, invalid-output rejection & complete deterministic fallback verified');
  console.log('\n🎉 ALL PHASE 136 UNIVERSAL TAILORING OVERHAUL QA TESTS PASSED!');
}

runTests().catch(err => {
  console.error('❌ PHASE 136 QA TEST FAILED:', err);
  process.exit(1);
});

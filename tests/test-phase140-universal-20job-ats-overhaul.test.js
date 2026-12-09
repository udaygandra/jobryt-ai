'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { matchConceptToProfileEvidence, resolveTermToConcept } = require('../scripts/core/taxonomy-resolver');
const { classifyCompetencyGaps, reconcileJobSkills } = require('../scripts/engine/tailor-gap-classifier');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { resolveVerifiedCandidateIdentity } = require('../scripts/engine/title-guard');
const { callLLMProvider } = require('../scripts/engine/llm-provider');
const {
  draftTailoredApplication,
  draftTailoredSummaryWithLlm,
  verifyBulletRewriteTruth,
  synthesizeEvidenceTracedSummaryPillars,
  buildCategorizedSkills
} = require('../scripts/engine/tailor-drafter');

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 140: UNIVERSAL 20+ JOB EMPIRICAL AUDIT & ATS OVERHAUL SUITE');
  console.log('======================================================================\n');

  // ── TEST 1: Strict Directional Subsumption & Taxonomy Partial Lock ──
  const fullStackProfile = {
    name: 'Uday Sai Gandra',
    location: 'Toronto, Canada',
    title: 'Full Stack Developer',
    target_titles: ['Full Stack Developer', 'Software Engineer', 'Backend Developer'],
    years_of_experience: 7,
    skills: ['Java', 'Spring Boot', 'Node.js', 'Express.js', 'React', 'Redux', 'TypeScript', 'JavaScript', 'Vue 3', 'HTML5/CSS3', 'AWS', 'Docker', 'Kubernetes', 'OAuth2', 'WCAG', 'AppDynamics', 'PostgreSQL', 'MVC', 'OOP', 'RESTful APIs', 'GraphQL'],
    experience: [
      {
        title: 'Full Stack Developer',
        company: 'CGI Inc.',
        dates: 'July 2022 - Present',
        bullets: [
          'Built microservices in Java and Spring Boot deployed via Docker and Kubernetes on AWS EKS.',
          'Secured RESTful APIs with OAuth2, JWT, and RBAC.'
        ]
      }
    ]
  };

  // Python, Linux, React Native, AWS Lambda/CDK MUST NOT be marked matched/evidenced from Java/Spring/AWS/React
  assert.strictEqual(matchConceptToProfileEvidence('Python', fullStackProfile).status, 'gap', 'Python must NOT match via Spring Boot partial_label');
  assert.strictEqual(matchConceptToProfileEvidence('Linux', fullStackProfile).status, 'gap', 'Linux must NOT match via AWS/Docker partial_label');
  assert.strictEqual(resolveTermToConcept('Automated Testing Equipment'), null, 'Automated Testing Equipment must NOT match software Automated Testing');

  const gapStrict = classifyCompetencyGaps([
    'React Native', 'AWS Lambda', 'AWS CDK', 'Python', 'Linux',
    'OAuth', 'HTML/CSS', 'Web Accessibility', 'Containers', 'Model-View-Controller',
    'Data Modelling', 'Application Monitoring', 'Data modeling', 'AI', 'Artificial Intelligence',
    'Equal Opportunity Employer', 'Members FDIC', 'CEGEP', 'Adhere', 'tool stipend'
  ], fullStackProfile);

  assert.ok(gapStrict.gap.includes('React Native'), 'React must NOT satisfy React Native');
  assert.ok(gapStrict.gap.includes('AWS Lambda'), 'AWS must NOT satisfy AWS Lambda');
  assert.ok(gapStrict.gap.includes('AWS CDK'), 'AWS must NOT satisfy AWS CDK');
  assert.ok(gapStrict.gap.includes('Python'), 'Python must remain a genuine gap when absent');
  assert.ok(gapStrict.existing.includes('OAuth'), 'OAuth2 must satisfy OAuth');
  assert.ok(gapStrict.existing.includes('HTML/CSS'), 'HTML5/CSS3 must satisfy HTML/CSS');
  assert.ok(gapStrict.existing.includes('Web Accessibility'), 'WCAG must satisfy Web Accessibility');
  assert.ok(gapStrict.existing.includes('Containers'), 'Docker/Kubernetes must satisfy Containers');
  assert.ok(gapStrict.existing.includes('Model-View-Controller'), 'MVC must satisfy Model-View-Controller');
  assert.ok(gapStrict.existing.includes('Application Monitoring'), 'AppDynamics must satisfy Application Monitoring');

  const combinedNonGap = [...gapStrict.existing, ...gapStrict.supportedByResume, ...gapStrict.gap];
  assert.strictEqual(gapStrict.gap.filter(g => /Data Model/i.test(g)).length, 1, 'Data Modelling & Data modeling must dedupe into 1 canonical entry');
  assert.strictEqual(gapStrict.gap.filter(g => /^(?:AI|Artificial Intelligence)$/i.test(g)).length, 1, 'AI & Artificial Intelligence must dedupe cleanly');
  for (const noise of ['Equal Opportunity Employer', 'Members FDIC', 'CEGEP', 'Adhere', 'tool stipend']) {
    assert.strictEqual(combinedNonGap.some(s => s.toLowerCase() === noise.toLowerCase()), false, `Noise term "${noise}" must be filtered out`);
  }
  console.log('  ✔ [1] Strict subsumption, taxonomy partial lock & synonym/noise purity verified');

  // ── TEST 2: Inline Paragraph JDs + Multi-Industry / Multi-Level Verification ──
  const nurseProfile = {
    name: 'Hannah Clarke',
    location: 'Manchester, UK',
    title: 'Registered Nurse (ICU)',
    years_of_experience: 5,
    skills: ['ICU Care', 'Ventilator Management', 'Triage', 'Epic EHR', 'BLS', 'ACLS', 'Arterial Line Monitoring'],
    experience: [{
      title: 'Staff Nurse — Intensive Care',
      company: 'Manchester Royal Infirmary',
      dates: '2020 - Present',
      bullets: [
        'Maintained ward supply logs and shift handover notes.',
        'Managed invasive mechanical ventilation, arterial line monitoring, and acute sepsis triage for 12-bed ICU using Epic EHR, reducing chart errors by 25%.'
      ]
    }]
  };
  const inlineNurseJob = {
    title: 'Senior Critical Care Nurse - Band 6',
    company: 'NHS Foundation Trust',
    description: 'Seeking Band 6 Registered Nurse for Adult Critical Care / ICU. Essential: Ventilator Management, Triage, Electronic Health Records (EHR), ACLS, CRRT (Continuous Renal Replacement Therapy), Arterial Line Monitoring. Annual leave 27 days + NHS pension.'
  };
  const nurseEx = extractRoleRequirements(inlineNurseJob.description, nurseProfile, { targetRole: inlineNurseJob.title });
  assert.ok(nurseEx.allCandidates.length >= 4, `Inline paragraph JD must extract >=4 skills, got: ${JSON.stringify(nurseEx.allCandidates)}`);
  assert.strictEqual(nurseEx.allCandidates.some(s => /annual leave|nhs pension/i.test(s)), false, 'Benefits/pension terms must not be extracted');

  const nurseDraft = await draftTailoredApplication(nurseProfile, inlineNurseJob, { skipLlm: true });
  assert.ok(nurseDraft.tailoredExperience[0].bullets[0].includes('25%'), `Core 25% Epic EHR ICU bullet must promote to #1! Got: ${nurseDraft.tailoredExperience[0].bullets[0]}`);
  assert.strictEqual((nurseDraft.gapAnalysis.gap || []).some(g => /pension|leave/i.test(g)), false);

  // Entry-Level New Grad (0 yrs, Projects-Only)
  const gradProfile = {
    name: 'Maya Lin',
    location: 'Austin, TX',
    title: 'Computer Science Graduate',
    years_of_experience: 0,
    skills: ['Python', 'SQL', 'React', 'Git', 'Pandas'],
    education: [{ degree: 'B.S. in Computer Science', institution: 'UT Austin', dates: '2021 - 2025' }],
    projects: [{
      name: 'Campus Transit Tracker',
      technologies: ['React', 'Python', 'SQL'],
      bullets: ['Built a real-time bus arrival web app using React and Python serving 400 students.']
    }],
    experience: []
  };
  const gradDraft = await draftTailoredApplication(gradProfile, {
    title: 'Junior Data & Software Analyst',
    company: 'CivicPulse',
    description: 'Entry-level role. Requirements: Python, SQL, Pandas, Tableau, Data Visualization, Git. 401(k) and paid parental leave provided.'
  }, { skipLlm: true });
  assert.ok(gradDraft.gapAnalysis.existing.includes('Python') && gradDraft.gapAnalysis.existing.includes('SQL'), 'Entry-level inline JD must match Python & SQL');
  assert.ok(gradDraft.gapAnalysis.gap.includes('Tableau'), 'Tableau should appear as genuine entry-level gap');
  assert.ok(gradDraft.tailoredSummary.includes('Campus Transit Tracker') || gradDraft.tailoredSummary.includes('400 students'), `0-yr summary must include project achievement, got: ${gradDraft.tailoredSummary}`);

  // Skilled Trades & Supply Chain cross-domain checks
  const tradesGap = classifyCompetencyGaps(['PLC Troubleshooting', 'Lockout/Tagout', 'VFD drives', 'Robotics'], {
    skills: ['PLC Programming', 'Lockout/Tagout (LOTO)', '3-Phase VFD Motor Drives'],
    experience: [{ title: 'Electrician', bullets: ['Troubleshot PLC logic, 480V 3-phase VFD motor drives, and SCADA alarms under strict LOTO, reducing unplanned line downtime by 18%.'] }]
  });
  assert.ok(tradesGap.existing.includes('PLC Troubleshooting'), 'PLC Programming must satisfy PLC Troubleshooting');
  assert.ok(tradesGap.existing.includes('Lockout/Tagout'), 'Lockout/Tagout compound must stay intact and match');
  assert.ok(tradesGap.existing.includes('VFD drives'), '3-Phase VFD Motor Drives must satisfy VFD drives');

  const scmReconciled = reconcileJobSkills(['SAP ERP', 'S&OP', 'Cold Chain Logistics'], {
    skills: ['SAP S/4HANA', 'S&OP', 'Inventory Optimization'],
    experience: []
  });
  assert.ok(scmReconciled.key_matched_skills.includes('SAP ERP'), 'SAP S/4HANA must satisfy SAP ERP');
  assert.ok(scmReconciled.key_matched_skills.includes('S&OP'), 'S&OP must stay intact');
  assert.strictEqual(scmReconciled.supported_by_resume.includes('OP'), false, 'Half-word OP must NOT be emitted from S&OP');
  console.log('  ✔ [2] Inline JDs, Entry-Level Grad, NHS ICU RN (#1 promotion), Trades & Supply Chain verified');

  // ── TEST 3: Plain-Text LLM Request Mode, JSON Unwrapping, Summary Grammar & Metric Preservation ──
  let capturedBody = null;
  await callLLMProvider({
    provider: 'gemini',
    prompt: 'Write summary',
    env: { GEMINI_API_KEY: 'fake-key' },
    httpRequestHelper: async (cfg) => {
      capturedBody = cfg.body;
      return { candidates: [{ content: { parts: [{ text: 'Plain text summary response.' }] } }] };
    },
    options: { responseFormat: 'text', model: 'gemini-3.5-flash' }
  });
  assert.strictEqual(capturedBody?.generationConfig?.responseMimeType, 'text/plain', 'responseFormat="text" must set text/plain MIME type');

  const unwrappedSum = await draftTailoredSummaryWithLlm(
    fullStackProfile,
    { title: 'Software Engineer', company: 'TestCo', description: 'Needs Java, Spring Boot, React, Docker.' },
    { existing: ['Java', 'Spring Boot', 'React'], supportedByResume: [], gap: [] },
    [],
    {
      llmSummaryFn: async () => ({
        text: JSON.stringify({ summary: 'Full Stack Developer with 7+ years of experience building Java, Spring Boot, and React platforms on Docker and Kubernetes.' })
      })
    }
  );
  assert.ok(unwrappedSum && unwrappedSum.includes('Full Stack Developer'), 'Defensive JSON unwrapper must rescue JSON-wrapped LLM summary');

  const tradesSummaryClause = synthesizeEvidenceTracedSummaryPillars(
    {
      skills: ['PLC Programming', 'SCADA', 'LOTO'],
      experience: [{
        title: 'Electrician',
        bullets: ['Troubleshot Siemens S7 PLC ladder logic, SCADA HMI alarms, and 480V 3-phase VFD motor drives under strict LOTO safety protocols, reducing unplanned line downtime by 18%.']
      }]
    },
    'Looking for Siemens S7 PLC, SCADA, VFD drives, LOTO safety.',
    [], [], new Set(), ['Siemens S7', 'SCADA', 'LOTO']
  );
  assert.ok(tradesSummaryClause.includes('18%'), `Deterministic summary must preserve trailing impact metric (18%), got: ${tradesSummaryClause}`);

  const edTechClause = synthesizeEvidenceTracedSummaryPillars(
    {
      experience: [{
        title: 'Full Stack Developer',
        bullets: ['Developed and maintained interactive teaching platform using React, TypeScript, Node.js, Express, Prisma, and PostgreSQL, powering live quizzes, assignments, and in-class polls.']
      }]
    },
    'Needs React, TypeScript, Node.js, PostgreSQL.',
    [], [], new Set(), ['React', 'TypeScript', 'Node.js', 'PostgreSQL']
  );
  assert.ok(!/quizzes,\s+assignments\.$/.test(edTechClause), `Two-item comma splice must be fixed cleanly, got: ${edTechClause}`);
  console.log('  ✔ [3] Plain-text LLM mode, JSON unwrapping & summary metric/grammar preservation verified');

  // ── TEST 4: No-Op Rewrite Gate, ClaimCheck Version/Modifier Fixes & Clean Headlines ──
  const mvc3Truth = verifyBulletRewriteTruth(
    'Developed and maintained billing pages with React, Redux, and ASP.NET MVC 3.',
    'Developed and maintained enterprise billing pages using Frontend React, Redux, and ASP.NET MVC 3.',
    [],
    ['React', 'Redux', 'ASP.NET MVC 3']
  );
  assert.strictEqual(mvc3Truth.ok, true, `ASP.NET MVC 3 + Frontend modifier should pass ClaimCheck, got: ${mvc3Truth.reason}`);

  // No-op rewrite returning identical text OR swapping only non-JD filler word must NOT count as reformulated
  const noopDraft = await draftTailoredApplication(fullStackProfile, {
    title: 'Java Developer',
    company: 'AlphaCorp',
    description: 'Needs Java, Spring Boot, Microservices, OAuth2.'
  }, {
    skipSkillExtractIfPresent: true,
    llmRewriteFn: async () => ({
      text: JSON.stringify({
        rewrites: [
          {
            roleIdx: 0,
            bulletIndex: 0,
            rewrittenBullet: 'Built microservices in Java and Spring Boot deployed via Docker and Kubernetes on AWS EKS.',
            targetRequirement: 'Spring Boot',
            rationale: 'Identical no-op'
          }
        ]
      })
    }),
    llmSummaryFn: async () => ({ text: 'Full Stack Developer with 7+ years of experience building Java, Spring Boot, and OAuth2 microservices.' }),
    llmCoverLetterFn: async () => ({ text: 'Dear Hiring Manager, I am applying for the Java Developer role at AlphaCorp in Ontario. At CGI Inc., I built Java and Spring Boot microservices with OAuth2. Sincerely, Uday Sai Gandra' })
  });
  assert.strictEqual(Object.keys(noopDraft.rewriteMeta || {}).length, 0, 'No-op rewrite must be pruned from rewriteMeta');
  assert.strictEqual(noopDraft.sectionStatus.coverLetter.mode, 'llm', 'Ontario for Toronto, Canada candidate must pass Cover Letter grounding');

  // Headlines strip unverified Python / Remote / Mac Expert / tautological suffixes
  const hRemotePython = resolveVerifiedCandidateIdentity(fullStackProfile, 'Senior Backend Engineer (TypeScript/Python/C#) - Remote');
  assert.strictEqual(/\b(?:Python|Remote)\b/i.test(hRemotePython.headlineTitle), false, `Headline must never leak unverified Python or Remote: ${hRemotePython.headlineTitle}`);
  const hMac = resolveVerifiedCandidateIdentity(fullStackProfile, 'AI Software Developer - Mac Expert');
  assert.strictEqual(/Mac Expert/i.test(hMac.headlineTitle), false, `Headline must strip Mac Expert fluff: ${hMac.headlineTitle}`);

  // BuildCategorizedSkills must never duplicate category name inside its own skills array
  const cats = buildCategorizedSkills(['Full Stack Development', 'Java', 'Spring Boot'], [], new Set(['java']), fullStackProfile, []);
  const fsRow = cats.find(c => c.category === 'Full Stack Development');
  if (fsRow) {
    assert.strictEqual(fsRow.skills.some(s => s.toLowerCase() === 'full stack development'), false, 'Category Full Stack Development must not contain skill "Full Stack Development"');
  }
  console.log('  ✔ [4] No-op rewrite gate, MVC 3 ClaimCheck, geographic cover pass, clean headlines & category dedupe verified');

  // ── TEST 5: Model-Wide 503 Cooldown Across Multi-Key Pool ──
  const tmpStateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p140-state-'));
  const prevStatePath = process.env.LLM_STATE_FILE;
  process.env.LLM_STATE_FILE = path.join(tmpStateDir, 'llm-state.json');
  try {
    delete require.cache[require.resolve('../scripts/engine/llm-state-manager')];
    const stateMgr = require('../scripts/engine/llm-state-manager');
    const initState = stateMgr.getLLMState();
    initState.keys = {
      k1: { id: 'k1', label: 'k1', is_active: true, models: {} },
      k2: { id: 'k2', label: 'k2', is_active: true, models: {} }
    };
    stateMgr.saveLLMState(initState);
    stateMgr.recordKeyModelError('k1', 'gemini-3.8-flash', new Error('HTTP 503: This model is currently experiencing high demand'));
    const st = stateMgr.getLLMState();
    assert.ok((st.keys.k1.models['gemini-3.8-flash'].blocked_until || 0) > Date.now() / 1000, 'k1 must enter cooldown');
    assert.ok((st.keys.k2.models['gemini-3.8-flash'].blocked_until || 0) > Date.now() / 1000, '503 high demand must propagate cooldown to k2 too');
  } finally {
    if (prevStatePath !== undefined) process.env.LLM_STATE_FILE = prevStatePath;
    else delete process.env.LLM_STATE_FILE;
    try { fs.rmSync(tmpStateDir, { recursive: true, force: true }); } catch (_) { }
  }
  console.log('  ✔ [5] Model-wide 503 cooldown propagation across all pool keys verified');

  console.log('\n✅ ALL 5 PHASE 140 TEST GROUPS PASSED ACROSS GLOBAL DOMAINS & LEVELS!\n');
}

runTests().catch(err => {
  console.error('❌ Test failure:', err);
  process.exit(1);
});

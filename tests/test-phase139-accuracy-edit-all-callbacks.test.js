'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const { hasExactToken } = require('../scripts/engine/canonical-skill-registry');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');
const { callLLMProvider } = require('../scripts/engine/llm-provider');
const {
  selectRewriteCandidates,
  verifyBulletRewriteTruth,
  draftTailoredApplication,
  buildApplicationQaAndStarDrafts,
  draftCustomPortalAnswer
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
  console.log('🧪 PHASE 139: TOKEN BOUNDARIES, 5X TAILORING, DUAL BADGES & STAR+ Q&A');
  console.log('======================================================================\n');

  // ── TEST 1: Universal Token-Boundary Matcher (Zero Hardcoding Across All Edge Cases) ──
  assert.strictEqual(hasExactToken('Built billing modules in C#, ASP.NET MVC 3, JavaScript, and React.', 'Java'), false, 'Java must NOT match JavaScript');
  assert.strictEqual(hasExactToken('Developed backend services in Java and Spring Boot.', 'Java'), true, 'Exact Java token must match');
  assert.strictEqual(hasExactToken('Developed backend services in Java.', 'Java'), true, 'Java followed by period must match');
  assert.strictEqual(hasExactToken('Built REST/GraphQL endpoints.', 'REST'), true, 'REST before slash must match');
  assert.strictEqual(hasExactToken('Built REST/GraphQL endpoints.', 'GraphQL'), true, 'GraphQL after slash must match');
  assert.strictEqual(hasExactToken('Maintained MongoDB NoSQL collections.', 'SQL'), false, 'SQL must NOT match NoSQL');
  assert.strictEqual(hasExactToken('Monitored plant telemetry on SCADA consoles.', 'CAD'), false, 'CAD must NOT match SCADA');
  assert.strictEqual(hasExactToken('Built web portals with Django on Google Cloud.', 'Go'), false, 'Go must NOT match Django/Google');
  assert.strictEqual(hasExactToken('Rendered React components and REST services.', 'R'), false, 'R must NOT match React/REST');
  assert.strictEqual(hasExactToken('Built systems in C# and C++.', 'C'), false, 'C must NOT match C#/C++');
  assert.strictEqual(hasExactToken('Maintained Ruby on Rails monolith.', 'AI'), false, 'AI must NOT match Rails');
  assert.strictEqual(hasExactToken('Deployed enterprise web apps using ASP.NET MVC 3.', '.NET'), true, '.NET must match ASP.NET');
  assert.strictEqual(hasExactToken('Built APIs with Node.js and Vue.js.', 'Node.js'), true, 'Node.js dotted skill must match');
  console.log('  ✔ [1] Universal hasExactToken passed all 13 boundary & superstring edge cases');

  // ── TEST 2: C#/React/JS Bullet NEVER Tagged `Targets JD: Java` + Hyphenated Stem Guard ──
  const billingBullet = 'Developed core in-store billing features using React, Redux, ASP.NET MVC 3, C#, HTML, JavaScript, jQuery, and IIS.';
  const { candidates: billingCands } = selectRewriteCandidates(
    [{ title: 'Full Stack Developer', company: 'Sunseaz', bullets: [billingBullet] }],
    ['Develop full-stack Java and React web applications integrating frontend and backend services'],
    {
      requirements: ['Java', 'React', 'ASP.NET', 'SQL'],
      targetRole: 'Full Stack Developer',
      tailoringDepth: 'standard',
      profile: { skills: ['C#', 'ASP.NET MVC 3', 'React', 'Redux', 'JavaScript', 'jQuery', 'IIS'] }
    }
  );
  for (const c of billingCands) {
    assert.notStrictEqual((c.targetRequirement || '').toLowerCase(), 'java', 'C#/React/JS bullet must NEVER receive targetRequirement="Java"');
  }

  // Stale/false LLM meta `targetRequirement: "Java"` on a C#/React/JS bullet must be stripped by tailor-diff
  const diffSanitized = generateTailoringDiff({
    masterProfile: {
      summary: 'Full Stack Developer.',
      experience: [{ title: 'Developer', company: 'Sunseaz', dates: '2018', bullets: [billingBullet] }]
    },
    tailoredResume: {
      summary: 'Full Stack Developer.',
      experience: [{
        title: 'Developer',
        company: 'Sunseaz',
        dates: '2018',
        bullets: ['Delivered full-stack frontend and backend billing features connecting React, Redux, JavaScript, and jQuery with ASP.NET MVC 3, C#, and IIS.']
      }]
    },
    jobContext: {
      title: 'Java / React Engineer',
      company: 'Acme',
      description: 'Java Spring Boot React full stack development',
      requirements: ['Java', 'React'],
      rewriteMeta: {
        '0:0': { targetRequirement: 'Java', rationale: 'Bad stale tag' }
      }
    }
  });
  const b00 = diffSanitized.rolesDiff[0].bullets[0];
  assert.notStrictEqual((b00.targetRequirement || '').toLowerCase(), 'java', 'tailor-diff must block false targetRequirement="Java" on C#/JS bullet');

  // Hyphenated compound `Object-Oriented` against `Object-Oriented Programming (OOP)` must NOT false-revert
  const oopTruth = verifyBulletRewriteTruth(
    'Implemented billing business logic using Object-Oriented Programming (OOP) principles in C#.',
    'Applied Object-Oriented design principles in C# to structure modular billing calculation modules.',
    [],
    ['C#', 'OOP']
  );
  assert.strictEqual(oopTruth.ok, true, `Object-Oriented compound should remain grounded (got ${oopTruth.reason})`);
  console.log('  ✔ [2] False Targets JD: Java blocked across drafter/diff + Object-Oriented stem check passed');

  // ── TEST 3: Dual `movedUp` Flag on Promoted + Rewritten Bullets ──
  const dualDiff = generateTailoringDiff({
    masterProfile: {
      summary: 'ICU RN',
      experience: [{
        title: 'Registered Nurse',
        company: 'General Hospital',
        dates: '2021 - Present',
        bullets: [
          'Coordinated discharge education checklists with families.',
          'Managed critical ventilator titration and EMR charting during acute ICU surges.'
        ]
      }]
    },
    tailoredResume: {
      summary: 'ICU RN',
      experience: [{
        title: 'Registered Nurse',
        company: 'General Hospital',
        dates: '2021 - Present',
        bullets: [
          'Managed critical ventilator titration and Electronic Health Records (EHR) charting during acute ICU surges.',
          'Coordinated discharge education checklists with families.'
        ]
      }]
    },
    jobContext: {
      title: 'ICU Registered Nurse',
      company: 'Metro Health',
      description: 'Looking for Electronic Health Records (EHR) and ventilator care.',
      requirements: ['Electronic Health Records (EHR)', 'Ventilator Care']
    }
  });
  const promotedRewritten = dualDiff.rolesDiff[0].bullets[0];
  assert.strictEqual(promotedRewritten.status, 'reformulated', 'Bullet introducing EHR from EMR should be reformulated');
  assert.strictEqual(promotedRewritten.movedUp, true, 'Promoted + reformulated bullet must emit movedUp: true');
  assert.strictEqual(promotedRewritten.originalIndex, 1);
  assert.strictEqual(promotedRewritten.tailoredIndex, 0);
  console.log('  ✔ [3] Promoted + rewritten bullet emits both status="reformulated" and movedUp=true');

  // ── TEST 4: Single-Batch Multi-Role Rewrite Call + Skip Re-Extraction + Waterfall Deadline ──
  const multiRoleProfile = {
    name: 'Elena Rostova',
    location: 'Frankfurt, Germany',
    title: 'Backend Engineer',
    years_of_experience: 6,
    skills: ['Spring Boot', 'REST APIs', 'PostgreSQL', 'Redis', 'Docker'],
    experience: [
      {
        title: 'Senior Software Engineer',
        company: 'FinCore GmbH',
        dates: '2022 - Present',
        bullets: [
          'Engineered REST endpoints with Spring Boot and PostgreSQL serving payment ledgers.',
          'Automated container orchestration pipelines for production microservices.'
        ]
      },
      {
        title: 'Software Engineer',
        company: 'CloudPay AG',
        dates: '2019 - 2022',
        bullets: [
          'Built REST services and caching layers with Redis for checkout APIs.',
          'Maintained automated integration tests across billing workflows.'
        ]
      }
    ]
  };
  const multiRoleJob = {
    id: 'p139_perf',
    title: 'Backend Platform Engineer',
    company: 'EuroBank',
    _skill_ledger_version: 3,
    requirements: ['RESTful APIs', 'Kubernetes', 'Spring Boot', 'PostgreSQL', 'Redis'],
    description: 'Need RESTful APIs, Kubernetes container orchestration, Spring Boot, PostgreSQL, and Redis.'
  };

  let skillExtractCalls = 0;
  let rewriteCalls = 0;
  let capturedBatchPrompt = '';
  await draftTailoredApplication(multiRoleProfile, multiRoleJob, {
    skipSkillExtractIfPresent: true,
    llmSkillExtractFn: async () => {
      skillExtractCalls++;
      return { text: '{"required_skills":["Spring Boot"],"preferred_skills":[]}' };
    },
    llmRewriteFn: async (_sys, usr) => {
      rewriteCalls++;
      capturedBatchPrompt = usr;
      return {
        text: JSON.stringify({
          rewrites: [
            {
              roleIdx: 0,
              bulletIndex: 0,
              rewrittenBullet: 'Engineered RESTful APIs with Spring Boot and PostgreSQL serving payment ledgers.',
              targetRequirement: 'RESTful APIs',
              rationale: 'Aligns REST terminology to RESTful APIs.'
            },
            {
              roleIdx: 1,
              bulletIndex: 0,
              rewrittenBullet: 'Built RESTful APIs and caching layers with Redis for checkout APIs.',
              targetRequirement: 'RESTful APIs',
              rationale: 'Aligns checkout service terminology.'
            }
          ]
        })
      };
    },
    llmSummaryFn: async () => ({ text: 'Backend Engineer with 6+ years building Spring Boot RESTful APIs, PostgreSQL, and Redis platforms.' }),
    llmCoverLetterFn: async () => ({ text: 'Dear Hiring Manager,\n\nI am writing to apply for Backend Platform Engineer at EuroBank with my 6+ years in Spring Boot, PostgreSQL, and Redis.\n\nAt FinCore GmbH, I engineered RESTful APIs serving payment ledgers.\n\nSincerely,\nElena Rostova' })
  });
  assert.strictEqual(skillExtractCalls, 0, 'skipSkillExtractIfPresent must skip redundant extractJdSkillsWithLlm when v3 requirements exist');
  assert.strictEqual(rewriteCalls, 1, 'Multi-role bullet rewriting must fire 1 batched LLM call instead of N per-role calls');
  assert.ok(capturedBatchPrompt.includes('"roleIdx":0') && capturedBatchPrompt.includes('"roleIdx":1'), 'Batch prompt must include compact roleIdx candidates from multiple roles');

  // Waterfall maxTotalMs deadline check (never hangs on repeated slow failures)
  let httpAttempts = 0;
  const wfRes = await callLLMProvider({
    provider: 'openai',
    prompt: 'hello',
    env: { OPENAI_API_KEY: 'sk-test-fake' },
    httpRequestHelper: async () => {
      httpAttempts++;
      await new Promise(r => setTimeout(r, 90));
      throw new Error('HTTP 503 overloaded');
    },
    options: { maxTotalMs: 70 }
  });
  assert.strictEqual(wfRes.success, false, 'Expired waterfall must return failure');
  assert.ok(httpAttempts <= 2, `maxTotalMs=70 should stop early (ran ${httpAttempts} attempts)`);
  assert.ok(/deadline exceeded/i.test(wfRes.error || ''), `Expected deadline error message, got: ${wfRes.error}`);
  console.log('  ✔ [4] Single-batch rewrite (1 call across roles), v3 skill skip & maxTotalMs waterfall deadline passed');

  // ── TEST 5: Multi-Industry 5-Card Q&A & STAR+ Engine (Portal Prose vs Interview Cues + Distinct p2) ──
  const qaSoftware = buildApplicationQaAndStarDrafts(
    multiRoleProfile,
    multiRoleJob,
    { existing: ['Spring Boot', 'PostgreSQL', 'Redis'], supportedByResume: [], gap: ['Kubernetes'] },
    [],
    []
  );
  assert.strictEqual(qaSoftware.length, 5, 'Should generate 5 structured Q&A/STAR+ cards');
  assert.strictEqual(qaSoftware[0].framework, 'Present–Past–Future');
  assert.strictEqual(qaSoftware[1].framework, 'Technical / Domain STAR');
  assert.strictEqual(qaSoftware[2].framework, 'Behavioral STAR+');
  assert.ok(qaSoftware[1].interviewCues && qaSoftware[1].interviewCues.includes('Situation (20%)') && qaSoftware[1].interviewCues.includes('Result + Learning'), 'Technical STAR must provide 4-part interviewCues');
  assert.ok(!/Situation\s*:/i.test(qaSoftware[1].answer), 'Technical STAR default portal answer must be clean prose without Situation: labels');
  assert.ok(qaSoftware[1].guidance && qaSoftware[2].guidance, 'STAR cards must include coaching guidance');
  assert.notStrictEqual(qaSoftware[1].answer, qaSoftware[2].answer, 'Technical STAR and Behavioral STAR+ must select distinct stories');

  const nurseProfile = {
    name: 'Amara Okafor',
    location: 'Toronto, Canada',
    title: 'Registered Nurse (PICU)',
    years_of_experience: 4,
    skills: ['PICU', 'Triage', 'Epic EHR', 'Medication Administration'],
    experience: [{
      title: 'Registered Nurse',
      company: 'SickKids',
      dates: '2021 - Present',
      bullets: [
        'Performed emergency pediatric triage and charted PICU acuity scores in Epic EHR.',
        'Partnered with physicians and safety teams on audit checklists achieving 99% compliance.'
      ]
    }]
  };
  const qaNurse = buildApplicationQaAndStarDrafts(
    nurseProfile,
    { title: 'ICU Registered Nurse', company: 'Mount Sinai', description: 'PICU, Triage, Epic EHR, BLS.' },
    { existing: ['PICU', 'Triage', 'Epic EHR'], supportedByResume: [], gap: ['BLS'] },
    [],
    []
  );
  assert.strictEqual(qaNurse.length, 5);
  assert.ok(qaNurse[3].answer.includes('BLS'), 'Gap bridge card should address BLS');
  assert.ok(!/\b(?:Java|React|Spring Boot)\b/i.test(JSON.stringify(qaNurse)), 'Healthcare Q&A must contain zero software leak terms');

  // Verify draftCustomPortalAnswer passes questionType without fabricating metrics
  const qaPolished = await draftCustomPortalAnswer(
    'Describe a complex technical challenge.',
    multiRoleProfile,
    multiRoleJob,
    { existing: ['Spring Boot'], supportedByResume: [], gap: [] },
    [],
    { skipLlm: true, questionType: 'technical' }
  );
  assert.strictEqual(qaPolished.grounded, true);
  console.log('  ✔ [5] 5-card Portal Prose vs STAR+ Q&A verified across Tech & Healthcare personas');

  // ── TEST 6: Express HTTP Integration (Edit-Every-Bullet Persistence + replaceQaId AI Polish) ──
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p139-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, 'tailored'), { recursive: true });
  fs.writeFileSync(path.join(tmpDir, 'profiles', 'master-profile.json'), JSON.stringify({
    name: 'Uday Sai Gandra',
    location: 'Toronto, Canada',
    title: 'Full Stack Developer',
    years_of_experience: 7,
    skills: ['C#', 'ASP.NET MVC 3', 'React', 'Redux', 'JavaScript', 'jQuery', 'IIS', 'MS SQL Server'],
    experience: [{
      title: 'Full Stack Developer',
      company: 'Sunseaz Technologies',
      dates: 'Nov 2017 – Dec 2018',
      bullets: [
        'Developed and maintained core billing features using React, Redux, ASP.NET MVC 3, C#, HTML, JavaScript, jQuery, and IIS.',
        'Deployed and managed the application on IIS ensuring system reliability and availability.'
      ]
    }]
  }));

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  delete require.cache[require.resolve('../scripts/core/jobs-db')];
  delete require.cache[require.resolve('../src/routes/jobs')];
  const { router: jobsRouter } = require('../src/routes/jobs');
  app.use('/api/jobs', jobsRouter);

  let server = null;
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 6a. Apply offline first (generate initial tailored record)
    const applyRes = await postJson(baseUrl, '/api/jobs/apply', {
      skipLlm: true,
      generateArtifacts: false,
      job: {
        id: 'p139_edit_job',
        title: 'Full Stack Developer',
        company: 'Mercantile Billing Co',
        description: 'Needs React, Redux, ASP.NET MVC 3, C#, JavaScript, IIS.'
      }
    });
    assert.strictEqual(applyRes.status, 200);
    assert.strictEqual(applyRes.data.appliedJob.application_qa_drafts.length, 5, 'Initial apply should store 5 Q&A/STAR+ cards');

    // 6b. Edit an UNCHANGED bullet (`0:1`) and run build-artifacts -> verify it persists into `.docx`/`.pdf` payload!
    const customEditedUnchanged = 'Deployed and operated web billing services on IIS with zero-downtime releases.';
    const buildRes = await postJson(baseUrl, '/api/jobs/build-artifacts', {
      jobId: 'p139_edit_job',
      approvedReformulations: { '0:1': true },
      customReformulations: { '0:1': customEditedUnchanged }
    });
    assert.strictEqual(buildRes.status, 200);
    assert.strictEqual(buildRes.data.artifactsGenerated, true);
    assert.strictEqual(buildRes.data.appliedJob.tailored_experience[0].bullets[1], customEditedUnchanged, 'Editing an unchanged bullet must persist into built resume artifacts');

    // 6c. Per-card Q&A polish using replaceQaId updates card in-place rather than duplicating
    const polishRes = await postJson(baseUrl, '/api/jobs/p139_edit_job/draft-answer', {
      question: 'Describe a complex technical or domain challenge you solved (STAR format).',
      questionType: 'technical',
      replaceQaId: 'star_technical',
      skipLlm: true
    });
    assert.strictEqual(polishRes.status, 200);
    assert.strictEqual(polishRes.data.application_qa_drafts.length, 5, 'replaceQaId must update card in-place without adding duplicate card');
    assert.strictEqual(polishRes.data.application_qa_drafts[1].id, 'star_technical');
  } finally {
    await new Promise(resolve => server.close(resolve));
    try { require('../scripts/core/jobs-db').getDb().close(); } catch (_) { }
    if (prevDataDir !== undefined) process.env.DATA_DIR = prevDataDir;
    else delete process.env.DATA_DIR;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) { }
  }
  console.log('  ✔ [6] Edit-every-bullet build-artifacts persistence & in-place replaceQaId Q&A polish passed');

  // ── TEST 7: Frontend UI Markers, XSS Escape & AbortController Verification ──
  const htmlSrc = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const oppJsSrc = fs.readFileSync(path.join(__dirname, '../public/js/opportunities.js'), 'utf8');

  assert.ok(htmlSrc.includes('id="opp-clean-only-btn"'), 'index.html must include #opp-clean-only-btn filter');
  assert.ok(htmlSrc.includes('id="pkg-modal-reviewer-card"'), 'index.html must include #pkg-modal-reviewer-card');
  assert.ok(htmlSrc.includes('id="pkg-modal-reviewer-tips-list"'), 'index.html must include #pkg-modal-reviewer-tips-list');
  assert.ok(oppJsSrc.includes('toggleCleanMatchesOnly'), 'opportunities.js must define toggleCleanMatchesOnly');
  assert.ok(oppJsSrc.includes('escapeHtml(tip)'), 'opportunities.js must HTML-escape reviewer tips (XSS fix)');
  assert.ok(oppJsSrc.includes('new AbortController()'), 'regenerateModalTailoring must use AbortController');
  assert.ok(oppJsSrc.includes('dualMovedBadge') && oppJsSrc.includes('Moved Up${movePosLabel}'), 'opportunities.js must render dual Moved Up badge');
  assert.ok(oppJsSrc.includes('toggleQaViewMode') && oppJsSrc.includes('polishQaDraftWithAi'), 'opportunities.js must support Portal/Interview STAR+ toggle and per-card AI polish');
  assert.ok(oppJsSrc.includes("onclick=\"toggleEditReformulation('${reformKey}')\""), 'opportunities.js must expose Edit button for every bullet');
  console.log('  ✔ [7] UI structural checks, AbortController, dual badges, edit-all & XSS escape verified');

  console.log('\n✅ ALL 7 PHASE 139 TESTS PASSED ACROSS GLOBAL DOMAINS!\n');
}

runTests().catch(err => {
  console.error('❌ Test failure:', err);
  process.exit(1);
});

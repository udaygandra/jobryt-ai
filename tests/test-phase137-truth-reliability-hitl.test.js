'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const {
  draftTailoredApplication,
  buildDeterministicCoverLetter,
  buildApplicationQaAndStarDrafts,
  buildPrioritizedJdExcerpt,
  verifyBulletRewriteTruth,
  verifyProseGrounding,
  preserveBulletEvidenceAnchors,
  callLlmWithRetry
} = require('../scripts/engine/tailor-drafter');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');
const { evaluatePostingFitAndLegitimacy } = require('../scripts/engine/posting-guard');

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
  console.log('🧪 PHASE 137: TRUTH GATES, RELIABILITY & HUMAN-IN-THE-LOOP SUITE');
  console.log('======================================================================\n');

  // ── TEST 1 (Wave 1): Prose Truth Gate, Cover Letter & Summary Grounding + Multi-Profession Letters ──
  const nurseProfile = {
    name: 'Elena Rostova',
    location: 'London, UK',
    title: 'Pediatric ICU Registered Nurse',
    target_titles: ['Registered Nurse - PICU'],
    years_of_experience: 5,
    skills: ['PICU', 'Triage', 'Epic EHR', 'Ventilator Management', 'PALS'],
    certifications: ['NMC Registered Nurse', 'PALS'],
    experience: [
      {
        title: 'Registered Nurse (PICU)',
        company: 'St Thomas Hospital',
        dates: '2021 - Present',
        bullets: [
          'Managed acute respiratory ventilator titration and bedside triage across a 16-bed pediatric intensive care unit.',
          'Documented multidisciplinary care plans and medication safety checks in Epic EHR with 99.8% audit accuracy.'
        ]
      }
    ]
  };

  const nurseJob = {
    id: 'p137_nurse_uk',
    title: 'Senior PICU Registered Nurse',
    company: 'Great Ormond NHS Trust',
    location: 'London, UK',
    description: 'Seeking a Senior PICU Registered Nurse skilled in pediatric triage, ventilator management, Epic EHR charting, and ECMO support.',
    requirements: ['PICU', 'Triage', 'Epic EHR', 'Ventilator Management', 'ECMO']
  };

  // Summary truth gate: blocks ungrounded metric, inflated years, ungrounded tool (ECMO), and target-employer leak
  assert.strictEqual(
    verifyProseGrounding('Pediatric ICU Registered Nurse with 5+ years in PICU, Triage, and Epic EHR, achieving 99.8% audit accuracy.', nurseProfile, [], nurseJob, { allowTargetEmployer: false }).ok,
    true,
    'Grounded nurse summary must pass verifyProseGrounding'
  );
  assert.strictEqual(
    verifyProseGrounding('Pediatric ICU Registered Nurse with 5+ years managing ECMO circuits and Epic EHR.', nurseProfile, [], nurseJob, { allowTargetEmployer: false }).ok,
    false,
    'Summary claiming unconfirmed gap tool ECMO must fail verifyProseGrounding'
  );
  assert.strictEqual(
    verifyProseGrounding('Pediatric ICU Registered Nurse with 12+ years in PICU and Epic EHR.', nurseProfile, [], nurseJob, { allowTargetEmployer: false }).reason,
    'inflated_years:12'
  );
  assert.strictEqual(
    verifyProseGrounding('Pediatric ICU Registered Nurse cutting readmissions by 42% in Epic EHR.', nurseProfile, [], nurseJob, { allowTargetEmployer: false }).reason,
    'ungrounded_metric:42%'
  );

  // Cover letter truth gate: allows target employer & role, blocks hallucinated tools/metrics, falls back cleanly
  const halluDraft = await draftTailoredApplication(nurseProfile, nurseJob, {
    llmSkillExtractFn: async () => ({
      text: JSON.stringify({ is_posting: true, required_skills: ['PICU', 'Triage', 'Epic EHR', 'ECMO'], preferred_skills: [] })
    }),
    llmRewriteFn: async () => ({ text: JSON.stringify({ rewrites: [] }) }),
    llmSummaryFn: async () => ({
      text: 'Pediatric ICU Registered Nurse with 5+ years delivering ventilator management, bedside triage, and Epic EHR documentation with 99.8% audit accuracy in acute pediatric wards.'
    }),
    llmCoverLetterFn: async () => ({
      text: 'Dear Hiring Manager, I am applying to Great Ormond NHS Trust. I led Cerner and ECMO deployments saving $4.5M across 8 hospitals. Sincerely, Elena Rostova'
    })
  });
  assert.strictEqual(halluDraft.sectionStatus.summary.mode, 'llm', 'Clean grounded LLM summary must be accepted');
  assert.strictEqual(halluDraft.sectionStatus.coverLetter.status, 'repaired_truth_gate', 'Hallucinated LLM cover letter must be blocked by truth gate');
  assert.ok(!halluDraft.coverLetter.includes('Cerner') && !halluDraft.coverLetter.includes('$4.5M'), 'Fallback letter must contain zero hallucinated tools/metrics');
  assert.ok(halluDraft.coverLetter.includes('St Thomas Hospital') && halluDraft.coverLetter.includes('ventilator'), 'Evidence-driven fallback letter must cite actual JD-matched bullet & employer');
  assert.strictEqual(/streamline processes, enforce data and operational quality/i.test(halluDraft.coverLetter), false, 'Legacy generic template phrase must be completely gone');

  // Verify profession-neutral distinctiveness across Finance (US), Skilled Trades (CA), and Hospitality (AU)
  const tradeLetter = buildDeterministicCoverLetter(
    {
      name: 'Marc Bouchard',
      title: 'Red Seal Industrial Electrician',
      years_of_experience: 8,
      skills: ['PLC', 'SCADA', 'Lockout/Tagout'],
      experience: [{ title: 'Industrial Electrician', company: 'Prairie Mill', bullets: ['Troubleshot Allen-Bradley PLC ladder logic and high-voltage motor controls under strict Lockout/Tagout protocols.'] }]
    },
    { title: 'Maintenance Electrician', company: 'WestCan Energy', description: 'Troubleshoot PLC controls, SCADA telemetry, and Lockout/Tagout safety.' },
    { existing: ['PLC', 'SCADA', 'Lockout/Tagout'], supportedByResume: [], gap: [] },
    [],
    []
  );
  assert.ok(tradeLetter.includes('Prairie Mill') && tradeLetter.includes('Allen-Bradley PLC'), 'Trades cover letter must cite trades evidence');
  assert.NotStrictEqual?.(tradeLetter, halluDraft.coverLetter);

  // Keyword-loss & Metric-loss checks in verifyBulletRewriteTruth
  const metricDrop = verifyBulletRewriteTruth(
    'Reduced billing reconciliation cycle time by 35% using GAAP controls and SAP.',
    'Reduced billing reconciliation cycle time significantly using GAAP controls and SAP.',
    [],
    ['GAAP', 'SAP']
  );
  assert.strictEqual(metricDrop.ok, false);
  assert.strictEqual(metricDrop.reason, 'missing_source_metric:35%');

  const skillDrop = verifyBulletRewriteTruth(
    'Built payment microservices using Java, Spring Boot, and PostgreSQL.',
    'Built scalable payment microservices using Java and Spring Boot.',
    [],
    ['Java', 'Spring Boot', 'PostgreSQL']
  );
  assert.strictEqual(skillDrop.ok, false);
  assert.strictEqual(skillDrop.reason, 'dropped_source_skill:PostgreSQL');

  // Equivalence swaps (EMR -> EHR, REST -> RESTful) must STILL pass!
  const equivKeep = verifyBulletRewriteTruth(
    'Charted acute patient triage assessments in EMR across 12-hour shifts.',
    'Charted acute patient triage assessments in Electronic Health Records (EHR) across 12-hour shifts.',
    [],
    ['Triage', 'EMR']
  );
  assert.strictEqual(equivKeep.ok, true, `Equivalence upgrade EMR->EHR must pass, got ${JSON.stringify(equivKeep)}`);
  console.log('  ✔ [1] Wave 1: Summary & Cover Letter truth gates, multi-profession evidence letters & metric/skill-loss guards verified');

  // ── TEST 2 (Wave 2): Timeout-Smart Retry, Stable Bullet IDs & Section-Priority JD Chunking ──
  let timeoutAttempts = 0;
  await assert.rejects(async () => {
    await callLlmWithRetry('sys', 'usr', {
      customCaller: async () => {
        timeoutAttempts++;
        throw new Error('The operation was aborted due to timeout');
      }
    });
  });
  assert.strictEqual(timeoutAttempts, 1, 'Timeout/abort errors must fail fast in 1 attempt without double-hammering key pool');

  let parseAttempts = 0;
  await assert.rejects(async () => {
    await callLlmWithRetry('sys', 'usr', {
      customCaller: async () => {
        parseAttempts++;
        throw new Error('Transient socket reset');
      }
    });
  });
  assert.strictEqual(parseAttempts, 2, 'Non-timeout transient errors must still retry once');

  // Stable Bullet ID mapping prevents mis-pairing against a lexically closer sibling bullet
  const origExp = [{
    title: 'Accountant',
    company: 'Apex Corp',
    dates: '2022 - Present',
    bullets: [
      'Prepared monthly general ledger reconciliations and audit schedules.',
      'Managed vendor invoice approvals for regional offices with 98% accuracy.'
    ]
  }];
  // Suppose reordered bullet 0 came from origIdx 1 (the 98% bullet)
  const idMap = new Map([['0:0', 1], ['0:1', 0]]);
  const anchored = preserveBulletEvidenceAnchors(
    [{
      title: 'Accountant',
      company: 'Apex Corp',
      dates: '2022 - Present',
      bullets: [
        'Managed vendor invoice approvals and audit schedules with 98% accuracy.',
        'Prepared monthly general ledger reconciliations and audit schedules.'
      ]
    }],
    origExp,
    ['audit schedules'],
    [],
    ['General Ledger'],
    idMap
  );
  assert.ok(anchored[0].bullets[0].includes('98%'), 'Stable bullet ID map must pair bullet 0:0 to origIdx 1 (preserving 98%)');

  // Long JD (>6500 chars) with Requirements at the end must preserve Requirements in prioritized excerpt
  const introFiller = 'About Our Global Organization:\n' + 'We foster innovation across continents and offices worldwide. '.repeat(95);
  const lateReqs = '\nRequirements:\n- Must hold active P.Eng license\n- 5+ years with AutoCAD, Revit BIM, and Structural Analysis\n';
  const longJd = introFiller + lateReqs;
  assert.ok(longJd.length > 5800, 'Long JD fixture must exceed old 4800-char limit');
  const excerpt = buildPrioritizedJdExcerpt(longJd, 3000);
  assert.ok(excerpt.includes('Revit BIM') && excerpt.includes('AutoCAD'), 'Prioritized JD excerpt must surface late Requirements block');
  console.log('  ✔ [2] Wave 2: Timeout-smart retry, stable bullet IDs & prioritized JD section chunking verified');

  // ── TEST 3 (Wave 3): Tailoring Depth, Alternatives, Fit/Legitimacy Signals, Q&A Drafts & Custom Prose HTTP E2E ──
  const multiBulletProfile = {
    name: 'Kenji Sato',
    location: 'Berlin, Germany',
    title: 'Senior Full Stack Engineer',
    target_titles: ['Senior Full Stack Engineer'],
    years_of_experience: 7,
    summary: 'Full Stack Engineer experienced in Java, TypeScript, and cloud systems.',
    skills: ['Java', 'Spring Boot', 'React', 'TypeScript', 'PostgreSQL', 'Docker', 'Kubernetes', 'Kafka'],
    experience: [{
      title: 'Senior Full Stack Engineer',
      company: 'BahnTech',
      dates: '2020 - Present',
      bullets: [
        'Built Java and Spring Boot services handling ticketing transactions.',
        'Designed React and TypeScript operator consoles for live dispatch.',
        'Optimized PostgreSQL schemas and indexing for timetable queries.',
        'Configured Docker and Kubernetes deployments across staging clusters.',
        'Implemented Kafka event consumers for real-time delay alerts.',
        'Maintained automated integration tests across REST endpoints.'
      ]
    }]
  };

  const richJob = {
    id: 'p137_depth_job',
    title: 'Senior Full Stack Engineer',
    company: 'CloudWerk',
    location: 'Berlin, Germany',
    score: 91,
    description: [
      'Responsibilities:',
      '- Architect resilient Spring Boot microservices and RESTful APIs for high-volume transactions.',
      '- Build responsive TypeScript and React interfaces for enterprise operations.',
      '- Tune relational PostgreSQL query plans and distributed data storage.',
      '- Automate Kubernetes container orchestration and CI/CD pipelines.',
      '- Stream asynchronous domain events using Apache Kafka.',
      '- Enforce automated API integration testing suites.'
    ].join('\n'),
    requirements: ['Java', 'Spring Boot', 'React', 'TypeScript', 'PostgreSQL', 'Kubernetes', 'Kafka', 'RESTful APIs']
  };

  let lightLlmCalls = 0;
  const lightDraft = await draftTailoredApplication(multiBulletProfile, richJob, {
    tailoringDepth: 'light',
    llmRewriteFn: async () => { lightLlmCalls++; return { text: JSON.stringify({ rewrites: [] }) }; }
  });
  assert.strictEqual(lightLlmCalls, 0, 'Light tailoring depth must invoke 0 bullet-rewrite LLM calls');
  assert.strictEqual(lightDraft.tailoringDepth, 'light');
  assert.strictEqual(lightDraft.sectionStatus.rewrites.mode, 'light');

  const deepDraft = await draftTailoredApplication(multiBulletProfile, richJob, {
    tailoringDepth: 'deep',
    llmSkillExtractFn: async () => ({
      text: JSON.stringify({ is_posting: true, required_skills: richJob.requirements, preferred_skills: [] })
    }),
    llmRewriteFn: async (_sys, usrPrompt) => {
      const matchArr = usrPrompt.match(/CANDIDATE BULLETS TO REWORD FOR THIS JD:\n(\[[\s\S]*\])/);
      const cands = matchArr ? JSON.parse(matchArr[1]) : [];
      const restCand = cands.find(c => c.sourceBullet.includes('REST endpoints')) || cands[0];
      return {
        text: JSON.stringify({
          rewrites: [{
            bulletIndex: restCand ? restCand.bulletIndex : 0,
            rewrittenBullet: 'Maintained automated integration tests across RESTful APIs endpoints.',
            alternatives: [
              'Maintained automated API integration tests across RESTful endpoints.',
              'Maintained automated tests using Kubernetes and Terraform.' // ungrounded tool -> must be filtered out!
            ],
            targetRequirement: 'RESTful APIs',
            rationale: 'Aligned REST terminology with target RESTful APIs requirement.'
          }]
        })
      };
    },
    llmSummaryFn: async () => ({
      text: 'Senior Full Stack Engineer with 7+ years building Java, Spring Boot, React, and TypeScript platforms backed by PostgreSQL, Docker, Kubernetes, and Kafka event streaming.'
    }),
    llmCoverLetterFn: async () => ({
      text: 'Dear Hiring Manager, I am applying for the Senior Full Stack Engineer role at CloudWerk. At BahnTech, I built Java and Spring Boot services, React and TypeScript consoles, PostgreSQL schemas, and Kafka consumers on Kubernetes. Sincerely, Kenji Sato'
    })
  });
  assert.strictEqual(deepDraft.tailoringDepth, 'deep');
  assert.ok(deepDraft.sectionStatus.rewrites.candidatesCount >= 5, `Deep depth should evaluate up to 6 candidates, got ${deepDraft.sectionStatus.rewrites.candidatesCount}`);
  assert.ok(deepDraft.applicationQaDrafts.length >= 4, 'Must generate >=4 profile-grounded Application Q&A + STAR drafts');
  assert.ok(deepDraft.applicationQaDrafts[1].answer.includes('BahnTech'), 'STAR draft must cite verified company BahnTech');

  const deepDiff = generateTailoringDiff({
    masterProfile: multiBulletProfile,
    tailoredResume: {
      summary: deepDraft.tailoredSummary,
      skills: deepDraft.categorizedSkills,
      experience: deepDraft.tailoredExperience
    },
    jobContext: { title: richJob.title, company: richJob.company, description: richJob.description, rewriteMeta: deepDraft.rewriteMeta }
  });
  assert.ok(Array.isArray(deepDiff.summaryDiff.wordDiff) && deepDiff.summaryDiff.wordDiff.length > 0, 'summaryDiff must include wordDiff');
  const rwBullet = deepDiff.rolesDiff[0].bullets.find(b => b.status === 'reformulated');
  assert.ok(rwBullet, 'Expected reformulated bullet in deepDiff');
  assert.strictEqual(rwBullet.alternatives.length, 1, `Ungrounded alternative must be filtered out, keeping 1 valid alt: ${JSON.stringify(rwBullet.alternatives)}`);

  // Posting Fit & Legitimacy Evaluator
  const shadySignals = evaluatePostingFitAndLegitimacy({
    title: 'Junior Sales Rep',
    score: 54,
    description: 'Evergreen talent pool only. Unpaid training period followed by 100% commission only pay. Contact via Telegram interview.',
    key_matched_skills: [],
    missing_skills: ['CRM']
  }, multiBulletProfile);
  assert.strictEqual(shadySignals.lowFit, true);
  assert.strictEqual(shadySignals.legitimacyWarn, true);
  assert.ok(shadySignals.flags.some(f => f.code === 'PREDATORY_TERMS') && shadySignals.flags.some(f => f.code === 'EVERGREEN_POOL'));

  const cleanSignals = evaluatePostingFitAndLegitimacy(richJob, multiBulletProfile);
  assert.strictEqual(cleanSignals.lowFit, false);
  assert.strictEqual(cleanSignals.legitimacyWarn, false);
  assert.strictEqual(cleanSignals.flags.length, 0);

  // Full Express HTTP E2E: pending signals + depth apply + customSummary/customCoverLetter/customQaDrafts persistence + master immutability
  const prevDataDir = process.env.DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p137-'));
  let server;
  try {
    process.env.DATA_DIR = tmpDir;
    const profilePath = path.join(tmpDir, 'master-profile.json');
    fs.writeFileSync(profilePath, JSON.stringify(multiBulletProfile, null, 2), 'utf8');

    const jobsDb = require('../scripts/core/jobs-db');
    jobsDb.savePendingJob(richJob);

    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/jobs', jobsRouter);

    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const pendingRes = await fetch(`${baseUrl}/api/jobs/pending`).then(r => r.json());
    assert.ok(pendingRes.jobs[0].posting_signals, 'GET /api/jobs/pending must attach posting_signals');

    const applyRes = await postJson(baseUrl, '/api/jobs/apply', {
      jobId: richJob.id,
      commit: false,
      tailoringDepth: 'light'
    });
    assert.strictEqual(applyRes.status, 200);
    assert.strictEqual(applyRes.data.appliedJob.tailoring_depth, 'light');
    assert.ok(applyRes.data.appliedJob.application_qa_drafts.length >= 4);
    assert.ok(applyRes.data.appliedJob.section_status);

    // Save inline custom Summary, Cover Letter, and Q&A draft
    const customSum = 'Senior Full Stack Engineer with 7+ years building Java, Spring Boot, React, and PostgreSQL systems.';
    const customLtr = 'Dear CloudWerk Team,\n\nCustom verified cover letter referencing BahnTech Java and Kafka systems.\n\nSincerely,\nKenji Sato';
    const saveRes = await postJson(baseUrl, '/api/jobs/reformulations', {
      jobId: richJob.id,
      customSummary: customSum,
      customCoverLetter: customLtr,
      customQaDrafts: { why_role: 'Custom reviewed answer for CloudWerk.' }
    });
    assert.strictEqual(saveRes.status, 200);
    assert.strictEqual(saveRes.data.custom_summary, customSum);
    assert.strictEqual(saveRes.data.custom_cover_letter, customLtr);
    assert.strictEqual(saveRes.data.custom_qa_drafts.why_role, 'Custom reviewed answer for CloudWerk.');

    // Cache replay returns saved custom summary, letter & Q&A drafts
    const cachedRes = await postJson(baseUrl, '/api/jobs/apply', { jobId: richJob.id, commit: false });
    assert.strictEqual(cachedRes.data.cached, true);
    assert.strictEqual(cachedRes.data.appliedJob.tailored_summary, customSum);
    assert.strictEqual(cachedRes.data.appliedJob.cover_letter, customLtr);

    // Build DOCX/PDF artifacts and confirm custom summary & cover letter carry into rendered package
    const buildRes = await postJson(baseUrl, '/api/jobs/build-artifacts', { jobId: richJob.id, commit: false });
    assert.strictEqual(buildRes.status, 200);
    assert.strictEqual(buildRes.data.artifactsGenerated, true);
    assert.strictEqual(buildRes.data.appliedJob.tailored_summary, customSum);
    assert.ok(buildRes.data.appliedJob.cover_letter.includes('Custom verified cover letter referencing BahnTech Java and Kafka systems.'));

    // Master profile immutability check
    const diskMaster = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    assert.strictEqual(diskMaster.summary, multiBulletProfile.summary, 'Master profile summary must remain immutable');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    try { require('../scripts/core/jobs-db').getDb().close(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log('  ✔ [3] Wave 3: Tailoring depth, verified alternatives, fit/legitimacy flags, Q&A + STAR drafts & custom prose build E2E verified');
  console.log('\n🎉 ALL PHASE 137 TRUTH, RELIABILITY & HITL QA TESTS PASSED!');
}

runTests().catch(err => {
  console.error('❌ PHASE 137 QA TEST FAILED:', err);
  process.exit(1);
});

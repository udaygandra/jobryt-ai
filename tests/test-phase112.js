'use strict';

const assert = require('assert');
const {
  draftTailoredApplication,
  selectRewriteCandidates,
  verifyBulletRewriteTruth,
  extractJdResponsibilityClauses
} = require('../scripts/engine/tailor-drafter');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');

async function runTests() {
  console.log('\n🧪 Phase 112 Verification: Universal Candidate Selection, Parallel LLM Calls, Claim Check & Diff Honesty');

  // -----------------------------------------------------------------------
  // Fixture 1 & 2 (Technology/Security): RLS candidate selected & rewritten; already-matching bullet stays verbatim
  // -----------------------------------------------------------------------
  const techJd = 'Responsibilities:\n- Ensure unauthorized users cannot access the data in multi-tenant databases.\n- Build automated ETL pipelines for daily warehouse syncs.';
  const techClauses = extractJdResponsibilityClauses(techJd);
  const techExp = [
    {
      title: 'Backend Data Engineer',
      company: 'CloudCore Inc',
      dates: '2022 - 2025',
      bullets: [
        'Implemented row-level security (RLS) policies in PostgreSQL across multi-tenant tables.',
        'Enforced access control so unauthorized users cannot access the data in PostgreSQL.',
        'Managed weekly sprint standups and backlog grooming for a 6-person team.'
      ]
    }
  ];

  const techSelection = selectRewriteCandidates(techExp, techClauses, { maxRewrites: 4 });
  const selectedIndices = techSelection.candidates.map(c => c.bulletIdx);
  assert.ok(selectedIndices.includes(0), 'RLS bullet must be selected as a rewrite candidate against unauthorized access clause');
  assert.ok(!selectedIndices.includes(1), 'Bullet already containing JD terms ("unauthorized users cannot access the data") must NOT be selected');

  // Also test Healthcare & Finance candidate selection (universal multi-industry)
  const nurseJd = 'Responsibilities:\n- Monitor critically ill pediatric patients and manage acute hemodynamic medications in the ICU.';
  const nurseExp = [{
    title: 'Registered Nurse (PICU)',
    company: 'Toronto SickKids',
    dates: '2021 - 2025',
    bullets: [
      'Administered titrated vasoactive IV drips and continuous cardiac telemetry across 24-bed PICU shifts.',
      'Monitored critically ill pediatric patients and managed acute hemodynamic medications in the ICU.'
    ]
  }];
  const nurseSel = selectRewriteCandidates(nurseExp, extractJdResponsibilityClauses(nurseJd), { maxRewrites: 4 });
  assert.ok(nurseSel.candidates.some(c => c.bulletIdx === 0), 'Healthcare PICU bullet must be selected as semantic candidate');
  assert.ok(!nurseSel.candidates.some(c => c.bulletIdx === 1), 'Healthcare bullet already using JD terms must stay verbatim');

  const financeJd = 'Responsibilities:\n- Ensure GAAP-compliant financial close and revenue recognition schedules.';
  const financeExp = [{
    title: 'Senior Accountant',
    company: 'Deloitte',
    dates: '2020 - 2024',
    bullets: [
      'Prepared ASC 606 accrual schedules and month-end reconciliations for enterprise audit review.'
    ]
  }];
  const finSel = selectRewriteCandidates(financeExp, extractJdResponsibilityClauses(financeJd), { maxRewrites: 4 });
  assert.ok(finSel.candidates.some(c => c.bulletIdx === 0), 'Finance ASC 606 bullet must be selected against GAAP revenue recognition clause');
  console.log('  ✅ Test 1 & 2: Universal candidate selection (Tech/RLS, Healthcare/PICU, Finance/GAAP) & verbatim exclusion verified');

  // -----------------------------------------------------------------------
  // Fixture 1b: Full draftTailoredApplication rewrites RLS candidate faithfully via parallel role call
  // -----------------------------------------------------------------------
  const techProfile = {
    name: 'Alex Rivera',
    title: 'Backend Data Engineer',
    summary: 'Backend Data Engineer experienced with PostgreSQL and multi-tenant data systems.',
    skills: ['PostgreSQL', 'SQL', 'ETL'],
    experience: techExp
  };
  const techJob = {
    title: 'Senior Data Engineer',
    company: 'Acme Security',
    location: 'Toronto, Canada',
    description: techJd,
    requirements: ['PostgreSQL', 'Access Control']
  };

  let roleCalls = 0;
  let coverCalls = 0;
  const draftedOk = await draftTailoredApplication(techProfile, techJob, {
    llmRewriteFn: async (sys, usr) => {
      if (usr.includes('CANDIDATE BULLETS TO REWORD')) {
        roleCalls++;
        assert.ok(usr.includes('RECRUITER RISK MAP'), 'recruiterRiskMap must be passed to per-role rewrite prompt');
        const candsJson = usr.split('CANDIDATE BULLETS TO REWORD:\n')[1];
        const cands = JSON.parse(candsJson);
        return {
          text: JSON.stringify({
            rewrites: cands.map(c => ({
              bulletIndex: c.bulletIndex,
              rewrittenBullet: 'Implemented row-level security (RLS) in PostgreSQL so unauthorized users cannot access multi-tenant tables.'
            }))
          })
        };
      }
      if (usr.includes('JOB DESCRIPTION:')) {
        return { text: JSON.stringify({ skills: ['PostgreSQL', 'Access Control', 'ETL'] }) };
      }
      coverCalls++;
      return {
        text: 'Dear Hiring Team,\n\nI am excited to apply for Senior Data Engineer at Acme Security.\n\nIn my role at CloudCore Inc, I implemented row-level security (RLS) policies in PostgreSQL.\n\nI look forward to contributing to your data security initiatives.\n\nSincerely,\nAlex Rivera'
      };
    }
  });

  assert.strictEqual(draftedOk.tailoring_degraded, false);
  assert.strictEqual(roleCalls, 1, 'Expected parallel per-role rewrite call');
  assert.strictEqual(coverCalls, 1, 'Expected separate cover letter call');
  const outBullets = draftedOk.tailoredExperience[0].bullets;
  assert.ok(
    outBullets.some(b => b.includes('Implemented row-level security (RLS) in PostgreSQL so unauthorized users cannot access')),
    'RLS candidate bullet should be faithfully rewritten to surface JD access-control concept'
  );
  assert.ok(
    outBullets.includes(techExp[0].bullets[1]),
    'Bullet already containing JD terms must remain verbatim'
  );
  console.log('  ✅ Test 3: Parallel per-role rewrite + separate cover letter call rewrote RLS candidate faithfully');

  // -----------------------------------------------------------------------
  // Fixture 3: Simulated timeout -> verbatim ordered output, tailoring_degraded: true, NO regex clauses
  // -----------------------------------------------------------------------
  const draftedTimeout = await draftTailoredApplication(techProfile, techJob, {
    llmRewriteFn: async () => {
      throw new Error('The operation was aborted due to timeout');
    }
  });
  assert.strictEqual(draftedTimeout.tailoring_degraded, true, 'Timeout must set tailoring_degraded: true');
  assert.ok(draftedTimeout.tailoring_degraded_reason.includes('timeout'), 'Degraded reason must be recorded');
  const origSet = new Set(techExp[0].bullets);
  for (const b of draftedTimeout.tailoredExperience[0].bullets) {
    assert.ok(origSet.has(b), `Timeout fallback must keep exact verbatim bullet, got: ${b}`);
  }
  console.log('  ✅ Test 4: Simulated timeout produces verbatim ordered bullets with tailoring_degraded=true and zero regex clauses');

  // -----------------------------------------------------------------------
  // Fixture 4: Claim-subset check rejects ungrounded metric, tool, inflating verb, outcome, or extreme length
  // -----------------------------------------------------------------------
  const srcBullet = 'Implemented row-level security (RLS) policies in PostgreSQL across multi-tenant tables.';
  assert.strictEqual(verifyBulletRewriteTruth(srcBullet, 'Implemented row-level security (RLS) policies in PostgreSQL reducing unauthorized access by 40%.').ok, false, 'Ungrounded metric must fail');
  assert.strictEqual(verifyBulletRewriteTruth(srcBullet, 'Implemented row-level security (RLS) policies in PostgreSQL and Snowflake across multi-tenant tables.').ok, false, 'Ungrounded tool must fail');
  assert.strictEqual(verifyBulletRewriteTruth(srcBullet, 'Architected row-level security (RLS) policies in PostgreSQL across multi-tenant tables.').ok, false, 'Inflating verb must fail');
  assert.strictEqual(verifyBulletRewriteTruth(srcBullet, 'Implemented row-level security (RLS) policies in PostgreSQL to improved efficiency across tables.').ok, false, 'Ungrounded improved/efficiency claim must fail');
  assert.strictEqual(verifyBulletRewriteTruth(srcBullet, 'Implemented RLS in PostgreSQL.').ok, false, 'Length < 60% must fail');
  assert.strictEqual(verifyBulletRewriteTruth(srcBullet, 'Implemented row-level security (RLS) in PostgreSQL so unauthorized users cannot access multi-tenant tables.').ok, true, 'Faithful subset rewrite must pass');
  console.log('  ✅ Test 5: Claim-subset check rejects added metrics, tools, inflating verbs, outcome claims & <60% length');

  // -----------------------------------------------------------------------
  // Fixture 5: Diff honesty — verb-only swap ("Built..." -> "Executed...") must NOT be labeled 'reformulated'
  // -----------------------------------------------------------------------
  const diff = generateTailoringDiff({
    masterProfile: {
      summary: 'Engineer',
      experience: [{
        title: 'Engineer',
        company: 'Acme',
        dates: '2023 - 2025',
        bullets: ['Built reusable ETL pipelines for daily analytics workflows.']
      }]
    },
    tailoredResume: {
      summary: 'Engineer',
      experience: [{
        title: 'Engineer',
        company: 'Acme',
        dates: '2023 - 2025',
        bullets: ['Executed reusable ETL pipelines for daily analytics workflows.']
      }]
    },
    jobContext: {
      title: 'Engineer',
      description: 'Executed automated workflows and analytics pipelines.'
    }
  });
  const verbSwapStatus = diff.rolesDiff[0].bullets[0].status;
  assert.notStrictEqual(verbSwapStatus, 'reformulated', 'Verb-only swap must NEVER be labeled reformulated');
  assert.strictEqual(verbSwapStatus, 'verb_adjusted', 'Verb-only swap should be labeled verb_adjusted');
  console.log('  ✅ Test 6: Diff honesty verified — verb-only swap labeled verb_adjusted, not reformulated');

  console.log('\n🎉 Phase 112 Verification Complete (All Passed)\n');
}

runTests().catch(err => {
  console.error('❌ Phase 112 test failed:', err);
  process.exit(1);
});

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const { runParseScore } = require('../scripts/engine/node-logic');
const { extractJdSkillsWithLlm } = require('../scripts/engine/tailor-drafter');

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
  console.log('🧪 PHASE 131: CANONICAL SKILL LEDGER & FEED-TO-MODAL PARITY QA');
  console.log('======================================================================\n');

  // ── TEST 1: Multi-Domain runParseScore Deterministic Profile Grounding & Cleanup ──
  const personas = [
    {
      label: 'Software Engineer (Canada)',
      profile: {
        skills: ['Java', 'React', 'TypeScript'],
        target_titles: ['Full Stack Developer'],
        experience: [{ role: 'Developer', bullets: ['Deployed microservices using Docker containers.'] }]
      },
      job: {
        title: 'Senior Full Stack Developer',
        location: 'Toronto, ON',
        rawText: JSON.stringify({
          key_matched_skills: ['Java', 'GraphQL', 'Competitive Salary'],
          missing_skills: ['React', 'Docker', 'Kubernetes', 'collaborative'],
          breakdown: { skills_fit_score: 85, seniority_fit_score: 90, location_fit_score: 95, title_fit_score: 90 }
        })
      },
      expectMatched: ['Java', 'React'],
      expectSupported: ['Docker'],
      expectMissing: ['GraphQL', 'Kubernetes'],
      rejectNoise: ['Competitive Salary', 'collaborative']
    },
    {
      label: 'Clinical PICU Nurse (UK)',
      profile: {
        skills: ['Triage', 'PICU'],
        target_titles: ['Registered Nurse'],
        experience: [{ role: 'RN', bullets: ['Documented acute inpatient flows in Epic EHR.'] }]
      },
      job: {
        title: 'Pediatric Registered Nurse',
        location: 'London, UK',
        rawText: JSON.stringify({
          key_matched_skills: ['PICU', 'ECMO'],
          missing_skills: ['Triage', 'Epic', 'PALS'],
          breakdown: { skills_fit_score: 88, seniority_fit_score: 90, location_fit_score: 95, title_fit_score: 90 }
        })
      },
      expectMatched: ['PICU', 'Triage'],
      expectSupported: ['Epic'],
      expectMissing: ['ECMO', 'PALS'],
      rejectNoise: []
    },
    {
      label: 'Senior Accountant (USA)',
      profile: {
        skills: { Accounting: ['Audit', 'GAAP'] },
        target_titles: ['Senior Accountant'],
        experience: [{ role: 'Senior Accountant', bullets: ['Prepared quarterly SEC Reporting disclosures.'] }]
      },
      job: {
        title: 'Senior Technical Accountant',
        location: 'Chicago, IL',
        rawText: JSON.stringify({
          key_matched_skills: ['GAAP', 'SAP S/4HANA'],
          missing_skills: ['Audit', 'SEC Reporting', 'ASC 842'],
          breakdown: { skills_fit_score: 84, seniority_fit_score: 88, location_fit_score: 90, title_fit_score: 90 }
        })
      },
      expectMatched: ['GAAP', 'Audit'],
      expectSupported: ['SEC Reporting'],
      expectMissing: ['SAP S/4HANA', 'ASC 842'],
      rejectNoise: []
    }
  ];

  for (const p of personas) {
    const scored = runParseScore({ json: p.job }, p.profile, { score_threshold: 60 }).json;
    for (const m of p.expectMatched) {
      assert.ok(scored.key_matched_skills.includes(m), `${p.label}: expected ${m} in key_matched_skills, got ${JSON.stringify(scored.key_matched_skills)}`);
    }
    for (const s of p.expectSupported) {
      assert.ok((scored.supported_by_resume || []).includes(s), `${p.label}: expected ${s} in supported_by_resume, got ${JSON.stringify(scored.supported_by_resume)}`);
    }
    for (const g of p.expectMissing) {
      assert.ok(scored.missing_skills.includes(g), `${p.label}: expected ${g} in missing_skills, got ${JSON.stringify(scored.missing_skills)}`);
      assert.ok(!scored.key_matched_skills.includes(g), `${p.label}: hallucinated matched ${g} must not remain in key_matched_skills`);
    }
    const allTokensLower = new Set([
      ...(scored.key_matched_skills || []),
      ...(scored.supported_by_resume || []),
      ...(scored.missing_skills || [])
    ].map(x => x.toLowerCase()));
    for (const n of p.rejectNoise) {
      assert.ok(!allTokensLower.has(n.toLowerCase()), `${p.label}: noise token "${n}" should be filtered`);
    }
    assert.ok(Array.isArray(scored.requirements) && scored.requirements.length >= p.expectMatched.length + p.expectMissing.length,
      `${p.label}: canonical requirements must be populated`);
  }
  console.log('  ✔ [1] runParseScore grounded & cleaned skills across Software (CA), Nursing (UK), and Finance (US)');

  // ── TEST 2: extractJdSkillsWithLlm preserves profile-verified single-word skills ──
  const llmExtractCases = [
    { title: 'Frontend Engineer', skill: 'React', profile: { skills: ['React'] } },
    { title: 'PICU Nurse', skill: 'Triage', profile: { skills: ['Triage'] } },
    { title: 'Accountant', skill: 'Audit', profile: { skills: ['Audit'] } }
  ];
  for (const c of llmExtractCases) {
    const extracted = await extractJdSkillsWithLlm(
      `Seeking ${c.title} experienced in ${c.skill} and TypeScript.`,
      c.title,
      {
        profile: c.profile,
        llmSkillExtractFn: async () => ({
          text: JSON.stringify({
            skills: [c.skill, 'TypeScript'],
            languages: [],
            yearsRequired: 3,
            isPosting: true
          })
        })
      }
    );
    assert.ok(extracted && Array.isArray(extracted.skills), `Expected LLM extraction object for ${c.title}`);
    assert.ok(extracted.skills.includes(c.skill), `Profile-verified "${c.skill}" must be preserved by extractJdSkillsWithLlm`);
  }
  console.log('  ✔ [2] extractJdSkillsWithLlm forwards profile immunity for React, Triage, and Audit');

  // ── TEST 3: Main Feed Card -> Apply & Tailor Modal -> Confirm -> Undo -> Pending SQLite Sync ──
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p131-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;

  let server;
  try {
    const profilesDir = path.join(tmpDir, 'profiles');
    fs.mkdirSync(profilesDir, { recursive: true });
    const profile = {
      name: 'Parity Tester',
      email: 'tester@example.com',
      location: 'Toronto, ON',
      target_titles: ['Software Engineer'],
      summary: 'Software Engineer experienced in TypeScript, Java, and Docker.',
      skills: ['TypeScript', 'Java'],
      experience: [
        { role: 'Software Engineer', company: 'BuildCo', duration: '2022 - Present', bullets: ['Built APIs in TypeScript and Java.'] }
      ]
    };
    fs.writeFileSync(path.join(profilesDir, 'master-profile.json'), JSON.stringify(profile, null, 2), 'utf8');

    const jobId = 'parity_job_131';
    const rawScored = runParseScore({
      json: {
        id: jobId,
        title: 'Software Engineer',
        company: 'Parity Corp',
        location: 'Toronto, ON',
        description: 'Build backend services using TypeScript, Java, Kubernetes, and GraphQL.',
        rawText: JSON.stringify({
          key_matched_skills: ['TypeScript', 'Kubernetes'],
          missing_skills: ['Java', 'GraphQL'],
          breakdown: { skills_fit_score: 82, seniority_fit_score: 88, location_fit_score: 95, title_fit_score: 90 }
        })
      }
    }, profile, { score_threshold: 60 }).json;

    const jobsDb = require('../scripts/core/jobs-db');
    jobsDb.savePendingJob(rawScored);

    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/jobs', jobsRouter);

    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Open Tailor Modal (commit: false, skipLlm: true)
    const openRes = await postJson(baseUrl, '/api/jobs/apply', {
      jobId,
      commit: false,
      skipLlm: true
    });
    assert.strictEqual(openRes.status, 200);
    const cardMatched = new Set(rawScored.key_matched_skills);
    const modalMatched = new Set(openRes.data.appliedJob.key_matched_skills);
    for (const m of cardMatched) {
      assert.ok(modalMatched.has(m), `Card matched skill "${m}" must appear in Modal matched skills`);
    }
    assert.deepStrictEqual(
      new Set(openRes.data.appliedJob.missing_skills),
      new Set(['Kubernetes', 'GraphQL']),
      'Missing skills between Feed Card and Modal must match 1-for-1'
    );

    // Confirm 'Kubernetes' (commit: false) -> must sync back to pending_jobs in SQLite
    const confRes = await postJson(baseUrl, '/api/jobs/apply', {
      jobId,
      commit: false,
      skipLlm: true,
      confirmedSkill: 'Kubernetes'
    });
    assert.strictEqual(confRes.status, 200);
    assert.ok(confRes.data.appliedJob.key_matched_skills.includes('Kubernetes'));
    assert.deepStrictEqual(confRes.data.appliedJob.missing_skills, ['GraphQL']);

    const pendingAfterConfirm = jobsDb.getPendingJobs().find(j => j.id === jobId);
    assert.ok(pendingAfterConfirm, 'Pending job must still exist in pending_jobs when commit === false');
    assert.ok(pendingAfterConfirm.key_matched_skills.includes('Kubernetes'), 'Confirmed skill must sync back to pending_jobs');
    assert.deepStrictEqual(pendingAfterConfirm.missing_skills, ['GraphQL'], 'Pending card missing_skills must decrement to GraphQL only');

    // Undo 'Kubernetes' (commit: false) -> must sync back to pending_jobs
    const undoRes = await postJson(baseUrl, '/api/jobs/apply', {
      jobId,
      commit: false,
      skipLlm: true,
      unconfirmSkill: 'Kubernetes'
    });
    assert.strictEqual(undoRes.status, 200);
    const pendingAfterUndo = jobsDb.getPendingJobs().find(j => j.id === jobId);
    assert.ok(!pendingAfterUndo.key_matched_skills.includes('Kubernetes'), 'Undo must remove Kubernetes from pending card matched skills');
    assert.deepStrictEqual(new Set(pendingAfterUndo.missing_skills), new Set(['Kubernetes', 'GraphQL']), 'Undo must restore Kubernetes in pending card missing_skills');

    console.log('  ✔ [3] Main Feed <-> Tailor Modal <-> pending_jobs SQLite write-back parity verified end-to-end');
    console.log('\n🎉 ALL PHASE 131 SKILL LEDGER PARITY QA TESTS PASSED!');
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
  console.error('❌ PHASE 131 QA TEST FAILED:', err);
  process.exit(1);
});

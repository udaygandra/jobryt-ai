'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const { cleanVoiceDna } = require('../scripts/engine/voice-dna');
const { runLocalReviewerAudit } = require('../scripts/engine/tailor-reviewer');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { computeWordDiff, generateTailoringDiff } = require('../scripts/engine/tailor-diff');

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
  console.log('🧪 PHASE 135: JD-SPECIFIC REWRITES, WORD-LEVEL DIFF & UX QA');
  console.log('======================================================================\n');

  // ── TEST 1: Zero Job-Blind Global Fake Rewrites ──
  const peerBullet = 'Participated in peer code reviews, refactoring legacy React/Redux code and following engineering best practices around observability.';
  assert.strictEqual(
    cleanVoiceDna(peerBullet, false),
    peerBullet,
    'Normal phrasing ("best practices", "Participated in") must NOT be globally rewritten'
  );
  const auditRes = runLocalReviewerAudit({
    masterProfile: { experience: [{ title: 'Dev', bullets: [peerBullet] }] },
    draftedResume: { experience: [{ title: 'Dev', bullets: [peerBullet] }] }
  });
  assert.strictEqual(
    auditRes.structuredEdits.length,
    0,
    `Reviewer must not emit fake global edits on clean bullets: ${JSON.stringify(auditRes.structuredEdits)}`
  );
  console.log('  ✔ [1] Zero job-blind global fake rewrites ("best practices" & "Participated in" preserved cleanly)');

  // ── TEST 2: Distinct JD-Specific Rewrites + Per-Bullet JD Rationale Across Jobs & Domains ──
  const candidate = {
    name: 'Alex Morgan',
    location: 'London, UK',
    target_titles: ['Full Stack Engineer'],
    years_of_experience: 6,
    skills: ['Java', 'Spring Boot', 'React', 'TypeScript', 'REST', 'PostgreSQL', 'Jenkins', 'CI/CD'],
    experience: [
      {
        title: 'Software Engineer',
        company: 'CoreBank',
        dates: '2021 - Present',
        bullets: [
          'Built REST services and automated Jenkins deployment pipelines for billing workflows.',
          'Developed React portals with TypeScript UI screens and accessible forms for account teams.'
        ]
      }
    ]
  };

  const backendJob = {
    id: 'p135_be',
    title: 'Senior Backend Engineer',
    company: 'CloudLedger',
    location: 'London, UK',
    description: 'Requirements: Design RESTful APIs in Java and automate CI/CD release pipelines for distributed ledgers.',
    key_matched_skills: ['Java', 'CI/CD', 'RESTful APIs']
  };

  const frontendJob = {
    id: 'p135_fe',
    title: 'Senior Frontend Developer',
    company: 'DesignGrid',
    location: 'London, UK',
    description: 'Requirements: Deliver modern frontend React components and accessible UI applications for customer portals.',
    key_matched_skills: ['React', 'TypeScript']
  };

  const jdSpecificMockLlm = async (_sys, usrPrompt) => {
    if (usrPrompt.includes('CloudLedger')) {
      return {
        text: JSON.stringify({
          rewrites: [{
            bulletIndex: 0,
            rewrittenBullet: 'Built RESTful APIs services and automated CI/CD Jenkins deployment pipelines for billing workflows.',
            targetRequirement: 'RESTful APIs',
            rationale: 'Aligned REST terminology and CI/CD vocabulary directly to CloudLedger backend requirements.'
          }]
        })
      };
    }
    return {
      text: JSON.stringify({
        rewrites: [{
          bulletIndex: 0,
          rewrittenBullet: 'Developed modern frontend React components and accessible UI portals in TypeScript for customer workflows.',
          targetRequirement: 'React',
          rationale: 'Framed verified React & TypeScript UI work using DesignGrid frontend terminology.'
        }]
      })
    };
  };

  const draftBe = await draftTailoredApplication(candidate, backendJob, {
    skipLlm: false,
    llmSkillExtractFn: async () => ({ text: JSON.stringify({ required_skills: ['Java', 'RESTful APIs', 'CI/CD'], isPosting: true }) }),
    llmRewriteFn: jdSpecificMockLlm
  });
  const draftFe = await draftTailoredApplication(candidate, frontendJob, {
    skipLlm: false,
    llmSkillExtractFn: async () => ({ text: JSON.stringify({ required_skills: ['React', 'TypeScript'], isPosting: true }) }),
    llmRewriteFn: jdSpecificMockLlm
  });

  const diffBe = generateTailoringDiff({
    masterProfile: candidate,
    tailoredResume: { summary: draftBe.tailoredSummary, skills: draftBe.categorizedSkills, experience: draftBe.tailoredExperience },
    jobContext: { title: backendJob.title, company: backendJob.company, description: backendJob.description, requirements: backendJob.key_matched_skills, rewriteMeta: draftBe.rewriteMeta }
  });
  const diffFe = generateTailoringDiff({
    masterProfile: candidate,
    tailoredResume: { summary: draftFe.tailoredSummary, skills: draftFe.categorizedSkills, experience: draftFe.tailoredExperience },
    jobContext: { title: frontendJob.title, company: frontendJob.company, description: frontendJob.description, requirements: frontendJob.key_matched_skills, rewriteMeta: draftFe.rewriteMeta }
  });

  const beReforms = diffBe.rolesDiff[0].bullets.filter(b => b.status === 'reformulated');
  const feReforms = diffFe.rolesDiff[0].bullets.filter(b => b.status === 'reformulated');
  assert.ok(beReforms.length >= 1, 'Backend job must produce at least 1 JD-specific reformulation');
  assert.ok(feReforms.length >= 1, 'Frontend job must produce at least 1 JD-specific reformulation');
  assert.notStrictEqual(beReforms[0].tailoredText, feReforms[0].tailoredText, 'Rewrites must differ per target JD');
  assert.strictEqual(beReforms[0].targetRequirement, 'RESTful APIs');
  assert.strictEqual(feReforms[0].targetRequirement, 'React');
  assert.ok(Array.isArray(beReforms[0].wordDiff) && beReforms[0].wordDiff.some(w => w.added), 'wordDiff must emit inline added tokens');
  assert.ok(beReforms[0].wordDiff.some(w => w.removed), 'wordDiff must emit inline removed tokens');
  assert.ok(beReforms[0].changeReason.includes('CloudLedger'), 'changeReason must carry JD-specific rationale');

  // Verify non-tech wordDiff (Healthcare EMR -> EHR)
  const nurseWordDiff = computeWordDiff('Charted vitals in EMR for ICU.', 'Charted vitals in Electronic Health Records for ICU.');
  assert.ok(nurseWordDiff.some(s => s.removed && s.value.includes('EMR')) && nurseWordDiff.some(s => s.added && s.value.includes('Electronic')));
  console.log('  ✔ [2] JD-specific rewrites, targetRequirement, rationale & LCS wordDiff verified across Backend, Frontend & Healthcare');

  // ── TEST 3: Batch + Add All Evidenced & Inline Custom Edit Persistence + Artifact Build ──
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p135-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;

  let server;
  try {
    for (const mod of ['../src/routes/profile', '../src/routes/jobs', '../scripts/core/jobs-db']) {
      try { delete require.cache[require.resolve(mod)]; } catch (_) {}
    }

    const profilesDir = path.join(tmpDir, 'profiles');
    fs.mkdirSync(profilesDir, { recursive: true });
    const profilePath = path.join(profilesDir, 'master-profile.json');
    const masterProfile = {
      name: 'Taylor QA',
      email: 'taylor@example.com',
      location: 'Berlin, Germany',
      target_titles: ['Backend Engineer'],
      years_of_experience: 5,
      summary: 'Backend Engineer with Java experience.',
      skills: ['Java'],
      experience: [
        {
          role: 'Backend Engineer',
          company: 'EuroPay',
          duration: '2022 - Present',
          bullets: ['Built distributed Microservices in Java deployed via Docker and PostgreSQL.']
        }
      ]
    };
    fs.writeFileSync(profilePath, JSON.stringify(masterProfile, null, 2), 'utf8');

    const jobsDb = require('../scripts/core/jobs-db');
    const jobId = 'p135_http_job';
    jobsDb.savePendingJob({
      id: jobId,
      title: 'Backend Engineer',
      company: 'FinStack',
      location: 'Berlin, Germany',
      score: 86,
      description: 'Requires Java, Microservices, Docker, PostgreSQL, Kubernetes.',
      key_matched_skills: ['Java'],
      supported_by_resume: ['Microservices', 'Docker', 'PostgreSQL'],
      missing_skills: ['Kubernetes'],
      requirements: ['Java', 'Microservices', 'Docker', 'PostgreSQL', 'Kubernetes']
    });

    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/jobs', jobsRouter);

    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // Batch "+ Add All Evidenced" in a single POST /apply call
    const batchRes = await postJson(baseUrl, '/api/jobs/apply', {
      jobId,
      commit: false,
      skipLlm: true,
      confirmedSkills: ['Microservices', 'Docker', 'PostgreSQL']
    });
    assert.strictEqual(batchRes.status, 200);
    const matchedLow = new Set((batchRes.data.appliedJob.key_matched_skills || []).map(s => s.toLowerCase()));
    assert.ok(matchedLow.has('microservices') && matchedLow.has('docker') && matchedLow.has('postgresql'),
      `Batch confirmedSkills must promote all 3 evidenced skills at once! Got ${JSON.stringify(batchRes.data.appliedJob.key_matched_skills)}`);
    assert.deepStrictEqual(batchRes.data.appliedJob.missing_skills, ['Kubernetes']);

    // Save inline custom bullet edit + approval via POST /api/jobs/reformulations
    const customBullet = 'Built high-throughput Java Microservices deployed via Docker containers and PostgreSQL.';
    const saveReform = await postJson(baseUrl, '/api/jobs/reformulations', {
      jobId,
      approvedReformulations: { '0:0': true },
      customReformulations: { '0:0': customBullet }
    });
    assert.strictEqual(saveReform.status, 200);
    assert.strictEqual(saveReform.data.custom_reformulations['0:0'], customBullet);

    // Master profile must remain untouched
    const diskMaster = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    assert.deepStrictEqual(diskMaster.skills, ['Java'], 'Master profile skills must remain immutable');
    console.log('  ✔ [3] Batch "+ Add All Evidenced", inline custom bullet edit persistence & master profile immutability verified');

    console.log('\n🎉 ALL PHASE 135 JD-SPECIFIC REWRITES & DIFF UX QA TESTS PASSED!');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    try { require('../scripts/core/jobs-db').getDb().close(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}

runTests().catch(err => {
  console.error('❌ PHASE 135 QA TEST FAILED:', err);
  process.exit(1);
});

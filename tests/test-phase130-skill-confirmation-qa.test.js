'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');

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
  console.log('🧪 PHASE 130: SKILL CONFIRMATION, UNDO & TELEMETRY RECONCILIATION QA');
  console.log('======================================================================\n');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p130-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;

  let server;
  try {
    // 1. Seed isolated Master Profile & pending job (mirroring Software Engineer @ Akraya, Inc. with 2 matched + 5 missing)
    const masterProfile = {
      name: 'Test Candidate',
      email: 'candidate@example.com',
      location: 'Remote',
      summary: 'Senior Software Engineer specializing in JavaScript and TypeScript.',
      skills: {
        'Languages': ['JavaScript', 'TypeScript']
      },
      experience: [
        {
          role: 'Software Engineer',
          company: 'Acme Tech',
          duration: '2022 - Present',
          bullets: [
            'Built web applications in JavaScript and TypeScript with clean modular architecture.'
          ]
        }
      ],
      education: [
        { degree: 'B.S. Computer Science', institution: 'State University', year: '2020' }
      ]
    };
    const profilesDir = path.join(tmpDir, 'profiles');
    fs.mkdirSync(profilesDir, { recursive: true });
    const masterProfilePath = path.join(profilesDir, 'master-profile.json');
    const initialProfileRaw = JSON.stringify(masterProfile, null, 2);
    fs.writeFileSync(masterProfilePath, initialProfileRaw, 'utf8');

    const jobId = 'adzuna_5980822675';
    const initialRequirements = [
      'JavaScript',
      'TypeScript',
      'API Design',
      'Scalability',
      'Kubernetes',
      'GraphQL',
      'Microservices'
    ];
    const pendingJob = {
      id: jobId,
      title: 'Software Engineer: 26-02990',
      company: 'Akraya, Inc.',
      location: 'Remote',
      description: 'Seeking a Software Engineer proficient in JavaScript and TypeScript.',
      requirements: [], // Deliberately blank in passed job to test legacy resume.json reconstruction
      key_matched_skills: ['JavaScript', 'TypeScript'],
      missing_skills: ['API Design', 'Scalability', 'Kubernetes', 'GraphQL', 'Microservices'],
      score: 92,
      match_score: 92
    };
    fs.writeFileSync(path.join(tmpDir, 'pending-jobs.json'), JSON.stringify([pendingJob], null, 2), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'applied-jobs.json'), JSON.stringify([], null, 2), 'utf8');
    fs.writeFileSync(path.join(tmpDir, 'rejected-jobs.json'), JSON.stringify([], null, 2), 'utf8');

    // Seed initial LLM-generated tailored resume.json with legacy `requirements: []`
    // and full LLM artifacts (cover_letter, tailoring_diff, suggested_deletions, recruiter_risk_map)
    const tailoredDir = path.join(tmpDir, 'tailored', jobId);
    fs.mkdirSync(tailoredDir, { recursive: true });
    const seedCoverLetter = 'LLM_CRAFTED_COVER_LETTER: Dear Hiring Manager at Akraya, Inc., my deep JavaScript and TypeScript background aligns well.';
    const seedTailoringDiff = {
      summary: { before: 'Old summary', after: 'LLM tailored summary' },
      bullets: [{ before: 'Old bullet', after: 'LLM reformulated bullet', status: 'reformulated' }],
      metricsSummary: { reorderedCount: 1, reformulatedCount: 1, unchangedCount: 2 }
    };
    const seedSuggestedDeletions = [{ text: 'Obsolete coursework item', reason: 'Low relevance' }];
    const seedRecruiterRiskMap = [{ risk: 'Cloud gap', mitigation: 'Highlight TypeScript architecture' }];
    const seedApprovedReformulations = { 'b-0': 'LLM_APPROVED_REFORMULATION_TEXT' };

    const seededResumeJson = {
      jobId,
      company: pendingJob.company,
      title: pendingJob.title,
      description: pendingJob.description,
      requirements: [], // Exact legacy Phase 130 bug trigger!
      key_matched_skills: ['JavaScript', 'TypeScript'],
      missing_skills: ['API Design', 'Scalability', 'Kubernetes', 'GraphQL', 'Microservices'],
      hard_gaps: ['API Design', 'Scalability', 'Kubernetes', 'GraphQL', 'Microservices'],
      supported_by_resume: [],
      tailored_role_title: 'Software Engineer',
      tailored_summary: 'Senior Software Engineer proficient in JavaScript and TypeScript.',
      categorized_skills: [{ category: 'Languages', skills: ['JavaScript', 'TypeScript'] }],
      tailored_experience: masterProfile.experience,
      confirmed_skills: [],
      baseline_score: 92,
      boosted_score: 92,
      boost_delta: 0,
      cover_letter: seedCoverLetter,
      approved_reformulations: seedApprovedReformulations,
      approved_deletions: {},
      suggested_deletions: seedSuggestedDeletions,
      recruiter_risk_map: seedRecruiterRiskMap,
      tailoring_diff: seedTailoringDiff,
      gap_analysis: {
        existing: ['JavaScript', 'TypeScript'],
        supportedByResume: [],
        gap: ['API Design', 'Scalability', 'Kubernetes', 'GraphQL', 'Microservices'],
        stats: { total: 7, existingCount: 2, supportedCount: 0, gapCount: 5, coveragePct: 29 }
      }
    };
    fs.writeFileSync(path.join(tailoredDir, 'resume.json'), JSON.stringify(seededResumeJson, null, 2), 'utf8');

    // Mount real jobs router
    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/jobs', jobsRouter);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // ── TEST 1: Confirm 1 of 5 missing skills ('API Design') ──
    const r1 = await postJson(baseUrl, '/api/jobs/apply', {
      jobId,
      job: pendingJob,
      skipLlm: true,
      commit: false,
      confirmedSkill: 'API Design'
    });
    assert.strictEqual(r1.status, 200, 'Test 1 HTTP status must be 200');
    assert.strictEqual(r1.data.success, true, 'Test 1 response.success must be true');

    const cov1 = r1.data.keywordCoverage;
    const gap1 = r1.data.gapAnalysis;
    assert.strictEqual(cov1.matchedCount, 3, `Expected 3 matched after confirming 1 of 5, got ${cov1.matchedCount}: ${JSON.stringify(cov1)}`);
    assert.strictEqual(cov1.missingCount, 4, `Expected 4 remaining gaps (NOT 0!), got ${cov1.missingCount}: ${JSON.stringify(cov1)}`);
    assert.strictEqual(cov1.coveragePct, Math.round((3 / 7) * 100), `Expected 43% Match, got ${cov1.coveragePct}%`);
    assert.ok(cov1.matched.includes('API Design'), `'API Design' must appear in keywordCoverage.matched: ${JSON.stringify(cov1.matched)}`);
    assert.ok(gap1.existing.includes('API Design'), `'API Design' must appear in gapAnalysis.existing`);
    assert.strictEqual(gap1.gap.length, 4, `Expected 4 remaining items in gapAnalysis.gap, got ${gap1.gap.length}`);
    for (const rem of ['Scalability', 'Kubernetes', 'GraphQL', 'Microservices']) {
      assert.ok(cov1.missing.includes(rem), `Unconfirmed skill '${rem}' must remain in missing`);
    }

    const savedJson1 = JSON.parse(fs.readFileSync(path.join(tailoredDir, 'resume.json'), 'utf8'));
    assert.ok(Array.isArray(savedJson1.requirements) && savedJson1.requirements.length >= 7,
      `resume.json must persist all ${initialRequirements.length} requirements, got ${savedJson1.requirements.length}`);
    console.log(`  ✔ [1] 1-of-5 confirm ('API Design'): ${cov1.matchedCount} matched, ${cov1.missingCount} missing (${cov1.coveragePct}% Match), requirements persisted`);

    // ── TEST 2: Sequential multi-confirm conservation law (3 -> 4 -> 5 matched, 4 -> 3 -> 2 missing) ──
    const r2 = await postJson(baseUrl, '/api/jobs/apply', {
      jobId,
      job: { ...pendingJob, confirmed_skills: r1.data.appliedJob.confirmed_skills },
      confirmedSkills: r1.data.appliedJob.confirmed_skills,
      skipLlm: true,
      commit: false,
      confirmedSkill: 'Scalability'
    });
    assert.strictEqual(r2.data.keywordCoverage.matchedCount, 4, 'After 2nd confirm: matchedCount === 4');
    assert.strictEqual(r2.data.keywordCoverage.missingCount, 3, 'After 2nd confirm: missingCount === 3');
    assert.strictEqual(r2.data.keywordCoverage.totalKeywords, 7, 'Conservation law totalKeywords === 7');

    const r3 = await postJson(baseUrl, '/api/jobs/apply', {
      jobId,
      job: { ...pendingJob, confirmed_skills: r2.data.appliedJob.confirmed_skills },
      confirmedSkills: r2.data.appliedJob.confirmed_skills,
      skipLlm: true,
      commit: false,
      confirmedSkill: 'Kubernetes'
    });
    const cov3 = r3.data.keywordCoverage;
    assert.strictEqual(cov3.matchedCount, 5, 'After 3rd confirm: matchedCount === 5');
    assert.strictEqual(cov3.missingCount, 2, 'After 3rd confirm: missingCount === 2');
    assert.strictEqual(cov3.totalKeywords, 7, 'Conservation law totalKeywords === 7');
    assert.deepStrictEqual(
      new Set(cov3.missing),
      new Set(['GraphQL', 'Microservices']),
      `Only GraphQL & Microservices should remain missing, got ${JSON.stringify(cov3.missing)}`
    );
    console.log(`  ✔ [2] Sequential confirms conserved total=7: matched 3→4→5, missing 4→3→2 (${cov3.coveragePct}% Match)`);

    // ── TEST 3: Undo ('API Design') + Master Profile Immortality ──
    const r4 = await postJson(baseUrl, '/api/jobs/apply', {
      jobId,
      job: { ...pendingJob, confirmed_skills: r3.data.appliedJob.confirmed_skills },
      confirmedSkills: r3.data.appliedJob.confirmed_skills,
      skipLlm: true,
      commit: false,
      unconfirmSkill: 'API Design'
    });
    const cov4 = r4.data.keywordCoverage;
    const gap4 = r4.data.gapAnalysis;
    assert.strictEqual(cov4.matchedCount, 4, `After undo: expected 4 matched, got ${cov4.matchedCount}`);
    assert.strictEqual(cov4.missingCount, 3, `After undo: expected 3 missing, got ${cov4.missingCount}`);
    assert.strictEqual(cov4.totalKeywords, 7, 'After undo: conservation law totalKeywords === 7');
    assert.ok(!r4.data.appliedJob.confirmed_skills.includes('API Design'), 'API Design removed from confirmed_skills');
    assert.ok(!cov4.matched.includes('API Design'), 'API Design removed from keywordCoverage.matched');
    assert.ok(cov4.missing.includes('API Design'), 'API Design restored to keywordCoverage.missing');
    assert.ok(gap4.gap.includes('API Design'), 'API Design restored to gapAnalysis.gap');

    const finalProfileRaw = fs.readFileSync(masterProfilePath, 'utf8');
    assert.strictEqual(finalProfileRaw, initialProfileRaw, 'Master Profile Immortality: master-profile.json must never be mutated');
    console.log(`  ✔ [3] Undo ('API Design') restored missing=3, matched=4 and preserved master-profile.json immutability`);

    // ── TEST 4: LLM Outputs Preservation across skipLlm confirm & undo ──
    const savedFinal = JSON.parse(fs.readFileSync(path.join(tailoredDir, 'resume.json'), 'utf8'));
    assert.strictEqual(savedFinal.cover_letter, seedCoverLetter, 'LLM cover_letter must not be overwritten by skipLlm template');
    assert.deepStrictEqual(savedFinal.tailoring_diff, seedTailoringDiff, 'LLM tailoring_diff must remain preserved');
    assert.deepStrictEqual(savedFinal.approved_reformulations, seedApprovedReformulations, 'approved_reformulations must remain preserved');
    assert.deepStrictEqual(savedFinal.suggested_deletions, seedSuggestedDeletions, 'LLM suggested_deletions must remain preserved');
    assert.deepStrictEqual(savedFinal.recruiter_risk_map, seedRecruiterRiskMap, 'LLM recruiter_risk_map must remain preserved');
    console.log('  ✔ [4] LLM cover_letter, tailoring_diff, approved_reformulations, suggested_deletions & recruiter_risk_map preserved');

    console.log('\n🎉 ALL PHASE 130 QA/SDET TESTS PASSED!');
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    try {
      const jobsDb = require('../scripts/core/jobs-db');
      jobsDb.getDb().close();
    } catch (_) { }
    if (prevDataDir === undefined) {
      delete process.env.DATA_DIR;
    } else {
      process.env.DATA_DIR = prevDataDir;
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) { }
  }
}

runTests().catch((err) => {
  console.error('❌ PHASE 130 QA TEST FAILED:', err);
  process.exit(1);
});

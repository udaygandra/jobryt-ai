'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const { verifyFactualGrounding } = require('../scripts/engine/tailor-fact-verifier');
const { draftCustomPortalAnswer } = require('../scripts/engine/tailor-drafter');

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
  console.log('🧪 PHASE 138: USER METRICS, CUSTOM PORTAL Q&A, CACHE BACKFILL & COVER DL');
  console.log('======================================================================\n');

  // ── TEST 1 (Task 1): User-Confirmed Metrics Preserved vs LLM-Hallucinated Metrics Scrubbed ──
  const financeProfile = {
    name: 'Priya Nair',
    location: 'Chicago, IL',
    title: 'Senior Technical Accountant',
    target_titles: ['Senior Technical Accountant'],
    years_of_experience: 6,
    skills: ['GAAP', 'SEC Reporting', 'General Ledger', 'SAP', 'Audit'],
    experience: [
      {
        title: 'Senior Accountant',
        company: 'Midwest Capital',
        dates: '2021 - Present',
        bullets: [
          'Managed quarterly GAAP close schedules and General Ledger reconciliations in SAP.',
          'Prepared SEC Reporting footnotes and internal audit workpapers.'
        ]
      }
    ]
  };

  // Non-custom hallucinated metric (e.g. 47%) MUST still be scrubbed
  const halluCheck = verifyFactualGrounding({
    targetRole: 'Senior Technical Accountant',
    tailoredSummary: 'Senior Technical Accountant with 6+ years in GAAP and SAP.',
    categorizedSkills: [{ category: 'Finance & Accounting', skills: ['GAAP', 'SAP'] }],
    tailoredExperience: [{
      title: 'Senior Accountant',
      company: 'Midwest Capital',
      dates: '2021 - Present',
      bullets: [
        'Managed quarterly GAAP close schedules reducing cycle time by 47% in SAP.',
        'Prepared SEC Reporting footnotes and internal audit workpapers.'
      ]
    }],
    coverLetter: 'Dear Hiring Manager, Sincerely, Priya Nair'
  }, financeProfile, { company: 'Apex Audit' });
  assert.strictEqual(halluCheck.isValid, false, 'Ungrounded 47% must fail verifyFactualGrounding');
  assert.strictEqual(halluCheck.repaired.tailoredExperience[0].bullets[0].includes('47%'), false, 'Ungrounded 47% must be scrubbed');

  // User-authored custom edit containing 25% & $1.2M MUST be preserved!
  const userCustomBullet = 'Managed quarterly GAAP close schedules reducing close time by 25% across $1.2M in reconciliations.';
  const userMetricCheck = verifyFactualGrounding({
    targetRole: 'Senior Technical Accountant',
    tailoredSummary: 'Senior Technical Accountant with 6+ years in GAAP and SAP.',
    categorizedSkills: [{ category: 'Finance & Accounting', skills: ['GAAP', 'SAP'] }],
    tailoredExperience: [{
      title: 'Senior Accountant',
      company: 'Midwest Capital',
      dates: '2021 - Present',
      bullets: [userCustomBullet, 'Prepared SEC Reporting footnotes and internal audit workpapers.']
    }],
    coverLetter: 'Dear Hiring Manager, Sincerely, Priya Nair'
  }, financeProfile, {
    company: 'Apex Audit',
    confirmed_metrics: ['$1.2M'],
    user_authored_texts: [userCustomBullet]
  });
  assert.strictEqual(userMetricCheck.isValid, true, 'User-confirmed metrics must pass verifyFactualGrounding');
  assert.ok(userMetricCheck.repaired.tailoredExperience[0].bullets[0].includes('25%'), 'User-typed 25% must survive');
  assert.ok(userMetricCheck.repaired.tailoredExperience[0].bullets[0].includes('$1.2M'), 'User-typed $1.2M must survive');
  console.log('  ✔ [1] User-confirmed metrics preserved intact while ungrounded AI metrics remain scrubbed');

  // ── TEST 2 (Task 2): Custom Employer Portal Q&A Drafter & Grounding Guard Across Global Domains ──
  const nurseProfile = {
    name: 'Liam OConnor',
    location: 'Dublin, Ireland',
    title: 'Registered Nurse (ICU)',
    years_of_experience: 5,
    skills: ['ICU', 'Triage', 'Epic EHR', 'Ventilator Management'],
    experience: [{
      title: 'Staff Nurse',
      company: 'Mater Hospital',
      dates: '2020 - Present',
      bullets: ['Delivered acute ICU ventilator care and emergency triage documented in Epic EHR.']
    }]
  };
  const nurseJob = { id: 'p138_nurse', title: 'Critical Care RN', company: 'Beaumont Health', description: 'Needs ICU, Triage, Epic EHR.' };

  // Hallucinated LLM answer (mentions Cerner + $3M) must be rejected cleanly and fall back to grounded Mater Hospital answer
  const guardedQa = await draftCustomPortalAnswer(
    'Describe your experience with electronic charting and critical care triage.',
    nurseProfile,
    nurseJob,
    { existing: ['ICU', 'Triage', 'Epic EHR'], supportedByResume: [], gap: [] },
    [],
    {
      llmQaFn: async () => ({
        text: 'I led Cerner rollouts saving $3M across 10 wards at Beaumont Health.'
      })
    }
  );
  assert.strictEqual(guardedQa.mode, 'deterministic', 'Hallucinated Q&A answer must fall back to deterministic grounded answer');
  assert.ok(!guardedQa.answer.includes('Cerner') && !guardedQa.answer.includes('$3M'), 'Fallback Q&A must contain zero hallucinated tools/metrics');
  assert.ok(guardedQa.answer.includes('Mater Hospital'), 'Deterministic Q&A must cite verified Mater Hospital evidence');

  // Clean grounded LLM Q&A answer passes cleanly
  const cleanQa = await draftCustomPortalAnswer(
    'Why do you want to join Beaumont Health?',
    nurseProfile,
    nurseJob,
    { existing: ['ICU', 'Triage', 'Epic EHR'], supportedByResume: [], gap: [] },
    [],
    {
      llmQaFn: async () => ({
        text: 'At Mater Hospital, I delivered acute ICU ventilator care and emergency triage documented in Epic EHR. I am eager to bring these proven clinical charting and critical care practices to Beaumont Health.'
      })
    }
  );
  assert.strictEqual(cleanQa.mode, 'llm');
  assert.ok(cleanQa.answer.includes('Epic EHR') && cleanQa.answer.includes('Beaumont Health'));
  console.log('  ✔ [2] Custom employer portal Q&A drafter + truth gate verified');

  // ── TEST 3 (Tasks 1, 2 & 3 HTTP E2E): Lazy Cache Backfill, Draft-Answer Endpoint, Metrics & Cover Letter DOCX/PDF ──
  const prevDataDir = process.env.DATA_DIR;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p138-'));
  let server;
  try {
    process.env.DATA_DIR = tmpDir;
    const profilesDir = path.join(tmpDir, 'profiles');
    fs.mkdirSync(profilesDir, { recursive: true });
    const profilePath = path.join(profilesDir, 'master-profile.json');
    fs.writeFileSync(profilePath, JSON.stringify(financeProfile, null, 2), 'utf8');

    const jobsDb = require('../scripts/core/jobs-db');
    const jobId = 'p138_http_job';
    const jobRecord = {
      id: jobId,
      title: 'Senior Technical Accountant',
      company: 'EuroFin Group',
      location: 'Frankfurt, Germany',
      score: 90,
      description: 'Prepare quarterly GAAP close, SEC Reporting, and SAP General Ledger reconciliations.',
      key_matched_skills: ['GAAP', 'SEC Reporting', 'SAP'],
      supported_by_resume: ['General Ledger'],
      missing_skills: ['IFRS']
    };
    jobsDb.savePendingJob(jobRecord);

    // Seed a pre-137 cached resume.json (lacking application_qa_drafts & section_status)
    const tailoredDir = path.join(tmpDir, 'tailored', jobId);
    fs.mkdirSync(tailoredDir, { recursive: true });
    fs.writeFileSync(path.join(tailoredDir, 'resume.json'), JSON.stringify({
      jobId,
      company: jobRecord.company,
      title: jobRecord.title,
      description: jobRecord.description,
      key_matched_skills: jobRecord.key_matched_skills,
      supported_by_resume: jobRecord.supported_by_resume,
      missing_skills: jobRecord.missing_skills,
      tailored_role_title: 'Senior Technical Accountant',
      tailored_summary: 'Senior Technical Accountant with 6+ years in GAAP, SAP, and SEC Reporting.',
      categorized_skills: [{ category: 'Finance & Accounting', skills: ['GAAP', 'SEC Reporting', 'SAP', 'General Ledger'] }],
      tailored_experience: financeProfile.experience,
      cover_letter: 'Dear Hiring Manager, Sincerely, Priya Nair',
      gap_analysis: { existing: ['GAAP', 'SEC Reporting', 'SAP'], supportedByResume: ['General Ledger'], gap: ['IFRS'] },
      artifacts_generated: false
    }, null, 2), 'utf8');

    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/jobs', jobsRouter);

    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    // A) Pre-137 cached job lazily backfills application_qa_drafts & section_status on /apply
    const cachedRes = await postJson(baseUrl, '/api/jobs/apply', { jobId, commit: false });
    assert.strictEqual(cachedRes.status, 200);
    assert.strictEqual(cachedRes.data.cached, true);
    const baseQaCount = cachedRes.data.appliedJob.application_qa_drafts.length;
    assert.ok(baseQaCount >= 4, 'Pre-137 cache must lazily backfill Q&A/STAR drafts');
    assert.ok(cachedRes.data.appliedJob.section_status, 'Pre-137 cache must lazily backfill section_status');

    // B) Custom employer portal screening question endpoint (POST /api/jobs/:id/draft-answer)
    const qaRes = await postJson(baseUrl, `/api/jobs/${jobId}/draft-answer`, {
      question: 'Tell us about your SAP General Ledger reconciliation experience.',
      skipLlm: true
    });
    assert.strictEqual(qaRes.status, 200);
    assert.strictEqual(qaRes.data.success, true);
    assert.strictEqual(qaRes.data.item.isCustomQuestion, true);
    assert.ok(qaRes.data.item.answer.includes('Midwest Capital'));
    assert.strictEqual(qaRes.data.application_qa_drafts.length, baseQaCount + 1, 'Custom question must prepend to persisted Q&A list');

    // C) Save user-typed bullet metric (25%) & custom metric prompt ($2.5M) -> build artifacts -> verify 25% NOT scrubbed + Cover Letter DOCX/PDF generated!
    const customBulletWithMetric = 'Managed quarterly GAAP close schedules reducing cycle time by 25% in SAP.';
    const saveRes = await postJson(baseUrl, '/api/jobs/reformulations', {
      jobId,
      approvedReformulations: { '0:0': true },
      customReformulations: { '0:0': customBulletWithMetric },
      customMetrics: { '0': { value: '$2.5M quarterly close' } }
    });
    assert.strictEqual(saveRes.status, 200);

    const buildRes = await postJson(baseUrl, '/api/jobs/build-artifacts', { jobId, commit: false });
    assert.strictEqual(buildRes.status, 200);
    assert.strictEqual(buildRes.data.artifactsGenerated, true);
    assert.ok(
      buildRes.data.appliedJob.tailored_experience[0].bullets[0].includes('25%'),
      `User-entered 25% must survive build-artifacts factual grounding! Got: ${buildRes.data.appliedJob.tailored_experience[0].bullets[0]}`
    );
    assert.ok(buildRes.data.cover_docx_filename && buildRes.data.cover_docx_filename.endsWith('.docx'), 'Must return cover_docx_filename');
    assert.ok(buildRes.data.cover_pdf_filename && buildRes.data.cover_pdf_filename.endsWith('.pdf'), 'Must return cover_pdf_filename');
    assert.ok(fs.existsSync(path.join(tmpDir, buildRes.data.cover_docx_filename)), 'Cover letter DOCX must be copied to dataDir');
    assert.ok(fs.existsSync(path.join(tmpDir, buildRes.data.cover_pdf_filename)), 'Cover letter PDF must be copied to dataDir');

    // Master profile immutability check
    const diskMaster = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    assert.strictEqual(diskMaster.experience[0].bullets[0].includes('25%'), false, 'Master profile must remain immutable');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    try { require('../scripts/core/jobs-db').getDb().close(); } catch (_) {}
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log('  ✔ [3] Lazy cache backfill, custom portal Q&A endpoint, user-metric survival & Cover Letter DOCX/PDF downloads verified');
  console.log('\n🎉 ALL PHASE 138 HITL METRICS, CUSTOM Q&A & COVER LETTER DOWNLOAD TESTS PASSED!');
}

runTests().catch(err => {
  console.error('❌ PHASE 138 QA TEST FAILED:', err);
  process.exit(1);
});

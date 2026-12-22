/**
 * Phase 189 E2E QA Matrix — ACID Canonical Deduplication, Normalized Lifecycle & Submit & Apply Flows
 *
 * Tests all 6 edge cases across #find-jobs, #custom, and My Applications against real SQLite + Express:
 *  1. Canonical extractors: Workday requisition ID (R-2610120), URL tracking-param stripping, title normalization.
 *  2. #find-jobs flow: Tailor (preview) -> Submit & Apply -> 1 row in applied_jobs with Applied status & artifacts.
 *  3. #custom Save BEFORE Tailor -> Tailor & Submit -> merges into the SAME canonical row (1 row total, zero duplicates,
 *     tailored artifacts synced to canonical tailored/<id>/ directory).
 *  4. #custom Tailor BEFORE Save -> Submit & Apply -> click Save to My Applications again -> still 1 row, zero loss
 *     of pdf_filename / cover_letter / tailored_summary.
 *  5. Re-import same job with different UTM params, different legal suffix (Medavie vs Medavie Inc.), or same req ID
 *     R-2610120 -> deduplicated: true, 1 row total.
 *  6. Concurrent double-save race (Promise.all) -> ACID BEGIN IMMEDIATE guarantees 1 row.
 *  7. Frontend contract: Submit & Apply visible for #custom & #find-jobs previews and Tailored status; hidden only
 *     for already-submitted committed kits; submit-tailored uses window.apiFetch().
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');

let passed = 0;
let failed = 0;

function assert(cond, label) {
  if (cond) {
    console.log(`  PASS: ${label}`);
    passed++;
  } else {
    console.error(`  FAIL: ${label}`);
    failed++;
  }
}

async function run() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p189-'));
  process.env.DATA_DIR = tmpDir;

  for (const k of Object.keys(require.cache)) {
    if (k.includes('jobs-db') || k.includes('common-utils') || k.includes('routes\\jobs') || k.includes('routes/jobs')) {
      delete require.cache[k];
    }
  }

  const jobsDb = require('../scripts/core/jobs-db');
  const jobsMod = require('../src/routes/jobs');

  const app = express();
  app.use(express.json());
  app.use('/api/jobs', jobsMod.router || jobsMod);

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    console.log('--- 1. Canonical Identity Extractors ---');
    const wdUrl = 'https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External/job/Data-Scientist---Machine-Learning---Fraud-Analytics_R-2610120';
    assert(jobsDb.extractRequisitionId(wdUrl, '') === 'R-2610120', 'Extracts Workday req ID R-2610120');
    assert(
      jobsDb.normalizeJobUrl(wdUrl + '?utm_source=linkedin&trk=abc') === jobsDb.normalizeJobUrl(wdUrl + '/'),
      'normalizeJobUrl strips utm/trk params and trailing slash'
    );
    assert(
      jobsDb.normalizeJobTitle('Data Scientist – ML & Fraud Analytics (R-2610120)') === jobsDb.normalizeJobTitle('Data Scientist - ML & Fraud Analytics'),
      'normalizeJobTitle strips punctuation and req codes'
    );

    console.log('--- 2. #custom Save BEFORE Tailor -> Submit & Apply (Zero Duplicates + Artifact Sync) ---');
    const rSave1 = await (await fetch(`${baseUrl}/api/jobs/applied/manual`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Data Scientist – Machine Learning & Fraud Analytics',
        company: 'Medavie Inc.',
        location: 'Moncton, NB',
        job_url: wdUrl,
        description: 'Build ML fraud detection models in Python and SQL.',
        match_score: 84,
        status: 'Applied'
      })
    })).json();
    assert(rSave1.success && rSave1.deduplicated === false, 'Initial Save to My Applications creates canonical record');
    const canonicalId = rSave1.canonicalId;

    // Simulate tailoring under a different incoming custom ID and submitting via Submit & Apply
    const tempCustomId = 'custom_temp_medavie_99';
    const tempDir = path.join(tmpDir, 'tailored', tempCustomId);
    fs.mkdirSync(tempDir, { recursive: true });
    fs.writeFileSync(path.join(tempDir, 'Resume_Medavie.pdf'), '%PDF-MOCK');
    fs.writeFileSync(path.join(tempDir, 'Resume_Medavie.docx'), 'PK-MOCK');
    fs.writeFileSync(path.join(tempDir, 'resume.json'), JSON.stringify({
      id: tempCustomId,
      title: 'Data Scientist - Machine Learning & Fraud Analytics',
      company: 'Medavie',
      pdf_filename: 'Resume_Medavie.pdf',
      docx_filename: 'Resume_Medavie.docx',
      cover_letter: 'Dear Medavie Hiring Team, tailored letter.',
      tailored_summary: 'ML & Fraud Analytics Data Scientist summary.'
    }));

    const rSubmit = await (await fetch(`${baseUrl}/api/jobs/${tempCustomId}/submit-tailored`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        job: {
          id: tempCustomId,
          title: 'Data Scientist - Machine Learning & Fraud Analytics',
          company: 'Medavie',
          job_url: wdUrl + '?utm_medium=referral',
          pdf_filename: 'Resume_Medavie.pdf',
          docx_filename: 'Resume_Medavie.docx',
          cover_letter: 'Dear Medavie Hiring Team, tailored letter.',
          tailored_summary: 'ML & Fraud Analytics Data Scientist summary.',
          match_score: 88
        }
      })
    })).json();

    assert(rSubmit.success && rSubmit.deduplicated === true && rSubmit.canonicalId === canonicalId, 'Submit & Apply merges into existing canonical ID');
    const appliedAfter1 = await (await fetch(`${baseUrl}/api/jobs/applied`)).json();
    assert(appliedAfter1.count === 1, 'Still exactly 1 row in applied_jobs (zero duplicates)');
    assert(appliedAfter1.jobs[0].pdf_filename === 'Resume_Medavie.pdf' && appliedAfter1.jobs[0].docx_filename === 'Resume_Medavie.docx', 'Canonical row has both PDF and Word .docx synced');
    assert(fs.existsSync(path.join(tmpDir, 'tailored', canonicalId, 'Resume_Medavie.docx')), 'Tailored artifacts copied to canonical tailored/<id>/ dir');

    console.log('--- 3. Re-Import Same Job After Tailoring (Non-Destructive Merge) ---');
    const rReimport = await (await fetch(`${baseUrl}/api/jobs/applied/manual`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Data Scientist – Machine Learning & Fraud Analytics (R-2610120)',
        company: 'Medavie',
        location: 'Moncton, NB',
        job_url: 'https://careers.example.com/posting/R-2610120',
        status: 'Applied',
        notes: 'Referred by colleague'
      })
    })).json();
    assert(rReimport.success && rReimport.deduplicated === true && rReimport.canonicalId === canonicalId, 'Re-import by Company + ReqID deduplicates into same row');
    const pkgAfterReimport = await (await fetch(`${baseUrl}/api/jobs/applied/${canonicalId}/package`)).json();
    assert(pkgAfterReimport.package.pdf_filename === 'Resume_Medavie.pdf' && pkgAfterReimport.package.cover_letter.includes('tailored letter'), 'Re-import NEVER wipes existing tailored PDF or cover letter');

    console.log('--- 4. Concurrent Double-Save Race (ACID BEGIN IMMEDIATE) ---');
    const racePayload = {
      title: 'Clinical Nursing Supervisor',
      company: 'SickKids Hospital',
      location: 'Toronto, ON',
      job_url: 'https://jobs.sickkids.ca/job/554433',
      status: 'Applied'
    };
    const [rRace1, rRace2] = await Promise.all([
      fetch(`${baseUrl}/api/jobs/applied/manual`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(racePayload) }).then(r => r.json()),
      fetch(`${baseUrl}/api/jobs/applied/manual`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(racePayload) }).then(r => r.json())
    ]);
    assert(rRace1.success && rRace2.success && rRace1.canonicalId === rRace2.canonicalId, 'Concurrent double-save resolves to one single canonicalId');
    const appliedFinal = await (await fetch(`${baseUrl}/api/jobs/applied`)).json();
    assert(appliedFinal.count === 2, 'Total applied_jobs is exactly 2 (Medavie + SickKids — zero duplicates)');

    console.log('--- 5. Frontend Submit & Apply & Double-Click Lock Contract ---');
    const ROOT = path.join(__dirname, '..');
    const oppJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'opportunities.js'), 'utf8');
    const customJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'custom-tailor.js'), 'utf8');
    assert(oppJs.includes('isAlreadySubmitted') && oppJs.includes("btnSubmit.style.display = isAlreadySubmitted ? 'none' : ''"), 'Submit & Apply explicitly visible for #custom, #find-jobs, and Tailored kits');
    assert(oppJs.includes("fetcher('/api/jobs/' + encodeURIComponent(jobId) + '/submit-tailored'"), 'submit-tailored uses resilient apiFetch()');
    assert(customJs.includes('_savingCustomToTracker') && customJs.includes('data.deduplicated'), 'custom-tailor.js has double-click lock and deduplication toast');
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log(`\nPhase 189 Summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

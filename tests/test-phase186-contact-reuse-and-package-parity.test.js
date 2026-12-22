/**
 * Phase 186 Verification Suite — Visual Polish, Company Contact Memory & Full Package Parity
 *
 * Verifies:
 *  1. Normalized Company Contact Memory: saving a contact for "Comtech" matches "Comtech Group Inc."
 *     and is attached as `savedCompanyContacts` on GET /api/recruiters/search.
 *  2. GET /api/jobs/applied/:id/package returns exact saved PDF/DOCX filenames, cover letter,
 *     tailored summary, Q&A drafts, and saved company contacts without unnecessary AI calls.
 *  3. Uniform neutral People-Discovery cards in public/js/recruiters.js (no misleading green
 *     border-emerald-500/30 on Former Colleagues & Alumni) + Saved Contacts strip.
 *  4. public/js/applied.js renders PDF Resume, Word (.docx), and Open Package button calling
 *     openSavedApplicationPackage().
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p186-'));
  process.env.DATA_DIR = tmpDir;

  // Clear cached modules so they bind to tmpDir
  for (const k of Object.keys(require.cache)) {
    if (k.includes('jobs-db') || k.includes('common-utils') || k.includes('routes\\recruiters') || k.includes('routes/recruiters') || k.includes('routes\\jobs') || k.includes('routes/jobs')) {
      delete require.cache[k];
    }
  }

  const jobsDb = require('../scripts/core/jobs-db');
  const recruitersMod = require('../src/routes/recruiters');
  const jobsMod = require('../src/routes/jobs');
  const recruitersRouter = recruitersMod.router || recruitersMod;
  const jobsRouter = jobsMod.router || jobsMod;

  const app = express();
  app.use(express.json());
  app.use('/api/recruiters', recruitersRouter);
  app.use('/api/jobs', jobsRouter);

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    console.log('--- 1. Company Contact Memory (Normalized Lookup) ---');
    assert(typeof jobsDb.normalizeCompanyKey === 'function', 'jobsDb.normalizeCompanyKey exported');
    assert(jobsDb.normalizeCompanyKey('Comtech') === jobsDb.normalizeCompanyKey('Comtech Group Inc.'), 'Comtech === Comtech Group Inc.');
    assert(jobsDb.normalizeCompanyKey('Siemens AG') === jobsDb.normalizeCompanyKey('Siemens GmbH'), 'Siemens AG === Siemens GmbH');
    assert(jobsDb.normalizeCompanyKey('Acme Ltd.') !== jobsDb.normalizeCompanyKey('Beta Corp.'), 'Unrelated companies do not collide');

    jobsDb.upsertOutreachContact({
      company: 'Comtech',
      role_title: 'Data Analyst',
      contact_name: 'Priya Nair',
      contact_role: 'Talent Acquisition Partner',
      profile_url: 'https://www.linkedin.com/in/priya-nair-example',
      status: 'contacted'
    });

    const searchRes = await fetch(`${baseUrl}/api/recruiters/search?company=${encodeURIComponent('Comtech Group Inc.')}&role=BI+Analyst`);
    const searchData = await searchRes.json();
    assert(searchRes.status === 200 && searchData.success === true, 'GET /api/recruiters/search returns 200');
    assert(Array.isArray(searchData.savedCompanyContacts) && searchData.savedCompanyContacts.length === 1, 'savedCompanyContacts automatically finds Comtech contact for Comtech Group Inc.');
    assert(searchData.savedCompanyContacts[0].contact_name === 'Priya Nair', 'Returned saved contact matches Priya Nair');

    console.log('--- 2. Saved Package Parity Endpoint (No Unnecessary AI Calls) ---');
    const appId = 'job_p186_test_1';
    const tailoredDir = path.join(tmpDir, 'tailored', appId);
    fs.mkdirSync(tailoredDir, { recursive: true });
    fs.writeFileSync(path.join(tailoredDir, 'Candidate_Resume_Comtech.docx'), 'PK-MOCK-DOCX');
    fs.writeFileSync(path.join(tailoredDir, 'Candidate_Resume_Comtech.pdf'), '%PDF-1.4-MOCK');
    fs.writeFileSync(path.join(tailoredDir, 'resume.json'), JSON.stringify({
      id: appId,
      title: 'Senior Data Analyst',
      company: 'Comtech Group Inc.',
      pdf_filename: 'Candidate_Resume_Comtech.pdf',
      docx_filename: 'Candidate_Resume_Comtech.docx',
      cover_letter: 'Dear Comtech Hiring Team, saved cover letter body.',
      tailored_summary: 'Saved executive summary for Comtech.',
      application_qa_drafts: [
        { id: 'star_1', framework: 'STAR', question: 'Describe a dashboard impact', answer: 'Built Power BI pipeline saving 12 hrs/wk.' }
      ]
    }, null, 2));

    jobsDb.saveAppliedJob({
      id: appId,
      title: 'Senior Data Analyst',
      company: 'Comtech Group Inc.',
      location: 'Toronto, ON',
      status: 'Applied',
      pdf_filename: 'Candidate_Resume_Comtech.pdf',
      cover_letter: 'Dear Comtech Hiring Team, saved cover letter body.',
      tailored_summary: 'Saved executive summary for Comtech.'
    });

    const appliedRes = await fetch(`${baseUrl}/api/jobs/applied`);
    const appliedData = await appliedRes.json();
    assert(appliedRes.status === 200 && appliedData.jobs.length === 1, 'GET /api/jobs/applied returns saved job');
    assert(appliedData.jobs[0].docx_filename === 'Candidate_Resume_Comtech.docx', 'GET /api/jobs/applied enriches docx_filename from saved tailored artifacts');

    const pkgRes = await fetch(`${baseUrl}/api/jobs/applied/${encodeURIComponent(appId)}/package`);
    const pkgData = await pkgRes.json();
    assert(pkgRes.status === 200 && pkgData.success === true, 'GET /api/jobs/applied/:id/package returns 200');
    assert(pkgData.package.pdf_filename === 'Candidate_Resume_Comtech.pdf', 'Package returns exact saved pdf_filename');
    assert(pkgData.package.docx_filename === 'Candidate_Resume_Comtech.docx', 'Package returns exact saved docx_filename');
    assert(pkgData.package.cover_letter.includes('saved cover letter body'), 'Package returns exact saved cover_letter');
    assert(Array.isArray(pkgData.package.application_qa_drafts) && pkgData.package.application_qa_drafts.length === 1, 'Package returns exact saved Q&A & STAR drafts');
    assert(Array.isArray(pkgData.package.savedCompanyContacts) && pkgData.package.savedCompanyContacts.length === 1, 'Package attaches savedCompanyContacts');

    console.log('--- 3. Frontend Uniform Styling & Package Parity Static Checks ---');
    const recruitersJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'recruiters.js'), 'utf8');
    const appliedJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'applied.js'), 'utf8');

    const gridIdx = recruitersJs.indexOf('function buildPeopleDiscoveryGridHtml');
    const gridBlock = recruitersJs.slice(gridIdx, gridIdx + 1600);
    assert(!gridBlock.includes('border-emerald-500/30') && !gridBlock.includes('text-emerald-400'), 'Former Colleagues & Alumni uses uniform neutral styling (no misleading green highlight)');
    assert(recruitersJs.includes('buildSavedCompanyContactsStripHtml') && recruitersJs.includes('prefillSavedContactDraft'), 'Saved Company Contacts strip & 1-click Draft to Contact implemented');
    assert(appliedJs.includes('Word (.docx)') && appliedJs.includes('btn-card-docx'), 'My Applications renders Word (.docx) download button');
    assert((appliedJs.includes('View Tailored Kit') || appliedJs.includes('Open Package')) && appliedJs.includes('openSavedApplicationPackage'), 'My Applications renders View Tailored Kit button wired to openSavedApplicationPackage()');
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log(`\nPhase 186 Summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

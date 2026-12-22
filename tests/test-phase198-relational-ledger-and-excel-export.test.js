/**
 * Phase 198: Unified Relational Application & Outreach Ledger + Wave 5 Adversarial QA
 *
 * Validates:
 *   1. Indexed company_key & applied_job_id schema, automatic backfill, and referential integrity on delete
 *   2. 2-sheet Excel (.xlsx: "Applied Jobs" + "Outreach & Referrals") & enriched CSV export
 *   3. Proactive Known Contact attachment on GET /api/jobs/pending and linked_contacts on GET /api/jobs/applied
 *   4. Adversarial QA: formula injection, XSS escaping, placeholder company collision guard,
 *      empty DB export, multi-contact direct-link priority & deduplication
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const XLSX = require('xlsx');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-phase198-'));
process.env.DATA_DIR = tmpDir;

const jobsDb = require('../scripts/core/jobs-db');
const jobsRouteMod = require('../src/routes/jobs');
const exportRouter = require('../src/routes/export');
const recruitersRouteMod = require('../src/routes/recruiters');

function startServer() {
  const app = express();
  app.use(express.json());
  app.use('/api/jobs', jobsRouteMod.router || jobsRouteMod);
  app.use('/api/export', exportRouter.router || exportRouter);
  app.use('/api/recruiters', recruitersRouteMod.router || recruitersRouteMod);
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function httpRequest(baseUrl, urlPath, { method = 'GET', body = null, binary = false } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlPath, baseUrl);
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname + u.search,
      method,
      headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({
          status: res.statusCode,
          headers: res.headers,
          buffer: buf,
          text: binary ? '' : buf.toString('utf8'),
          json: () => JSON.parse(buf.toString('utf8'))
        });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function run() {
  let passed = 0;
  const check = (name, fn) => Promise.resolve().then(fn).then(() => {
    passed++;
    console.log(`  PASS: ${name}`);
  });

  const { server, baseUrl } = await startServer();

  try {
    // -----------------------------------------------------------------------
    // 1. Adversarial: Empty DB exports valid 2-sheet .xlsx and .csv (HTTP 200)
    // -----------------------------------------------------------------------
    await check('Empty DB exports valid 2-sheet XLSX and CSV without crashing', async () => {
      const xlsxRes = await httpRequest(baseUrl, '/api/export/xlsx', { binary: true });
      assert.strictEqual(xlsxRes.status, 200);
      const wb = XLSX.read(xlsxRes.buffer, { type: 'buffer' });
      assert.deepStrictEqual(wb.SheetNames, ['Applied Jobs', 'Outreach & Referrals']);

      const csvRes = await httpRequest(baseUrl, '/api/export/csv');
      assert.strictEqual(csvRes.status, 200);
      assert.ok(csvRes.text.includes('Candidate / Profile'));
      assert.ok(csvRes.text.includes('Referral / Recruiter Contact'));
    });

    // -----------------------------------------------------------------------
    // 2. Schema indexes + company_key normalization across global industries
    // -----------------------------------------------------------------------
    let siemensAppId = '';
    let comtechAppId = '';
    let nurseAppId = '';
    await check('Schema has company_key & applied_job_id indexes and links global applications', () => {
      const db = jobsDb.getDb();
      const idxNames = db.prepare(`SELECT name FROM sqlite_master WHERE type='index'`).all().map(r => r.name);
      assert.ok(idxNames.includes('idx_applied_jobs_company_key'), 'Missing idx_applied_jobs_company_key');
      assert.ok(idxNames.includes('idx_outreach_contacts_company_key'), 'Missing idx_outreach_contacts_company_key');
      assert.ok(idxNames.includes('idx_outreach_contacts_applied_job_id'), 'Missing idx_outreach_contacts_applied_job_id');

      // Seed multi-country, multi-domain applied jobs
      const a1 = jobsDb.saveAppliedJob({
        id: 'app-comtech-1',
        job_id: 'app-comtech-1',
        title: 'Senior Financial Data Analyst',
        company: 'Comtech Group Inc.',
        location: 'Toronto, Canada',
        job_url: 'https://careers.comtech.example/jobs/101',
        source: 'linkedin_jobs',
        match_score: 89,
        ats_keyword_fit: 92,
        pdf_filename: 'Sahana_Comtech_Resume.pdf',
        cover_letter: 'Dear Comtech hiring team, excited to apply.',
        notes: 'Referred via alumni network',
        profile_owner_name: 'Sahana Rao',
        status: 'Interviewing'
      });
      comtechAppId = a1.id;

      const a2 = jobsDb.saveAppliedJob({
        id: 'app-siemens-2',
        job_id: 'app-siemens-2',
        title: 'Clinical Imaging Software Engineer',
        company: 'Siemens Healthineers AG',
        location: 'Munich, Germany',
        job_url: 'https://jobs.siemens-healthineers.example/de/402',
        source: 'ats_watchlist',
        match_score: 91,
        ats_keyword_fit: 94,
        pdf_filename: 'Lukas_Siemens_Resume.pdf',
        profile_owner_name: 'Lukas Weber',
        status: 'Applied'
      });
      siemensAppId = a2.id;

      const a3 = jobsDb.saveAppliedJob({
        id: 'app-nhs-3',
        job_id: 'app-nhs-3',
        title: 'Registered ICU Nurse',
        company: 'Royal London Hospital',
        location: 'London, UK',
        job_url: 'https://jobs.nhs.example/icu/88',
        source: 'direct',
        match_score: 88,
        profile_owner_name: 'Priya Nair',
        status: 'Applied'
      });
      nurseAppId = a3.id;

      // Save outreach contacts via API (one direct applied_job_id, one company-level)
      const c1 = jobsDb.upsertOutreachContact({
        company: 'Comtech',
        role_title: 'Senior Financial Data Analyst',
        contact_name: 'Nirmit Parikh',
        contact_role: 'Analytics Lead',
        channel: 'linkedin',
        status: 'replied',
        profile_url: 'https://linkedin.com/in/nirmit-parikh',
        last_contacted_at: '2026-12-18',
        next_followup_at: '2026-12-25',
        notes: 'Agreed to submit internal referral',
        applied_job_id: comtechAppId
      });
      assert.strictEqual(c1.company_key, 'comtech');
      assert.strictEqual(c1.applied_job_id, comtechAppId);

      // Add 2 more contacts at Comtech (company-level only) to test priority & deduplication
      jobsDb.upsertOutreachContact({
        company: 'Comtech Inc',
        contact_name: 'Elena Rostova',
        contact_role: 'Talent Partner',
        channel: 'email',
        email: 'elena@comtech.example',
        status: 'contacted'
      });
      jobsDb.upsertOutreachContact({
        company: 'Comtech Group',
        contact_name: 'Marcus Chen',
        contact_role: 'VP Finance',
        channel: 'linkedin',
        status: 'saved'
      });

      jobsDb.upsertOutreachContact({
        company: 'Siemens Healthineers',
        contact_name: 'Dr. Hannah Becker',
        contact_role: 'Engineering Manager',
        channel: 'linkedin',
        status: 'contacted',
        applied_job_id: siemensAppId
      });
    });

    // -----------------------------------------------------------------------
    // 3. Multi-contact priority & deduplication (direct applied_job_id first)
    // -----------------------------------------------------------------------
    await check('Multi-contact deduplication places direct applied_job_id contact first', () => {
      const enriched = jobsDb.getEnrichedAppliedJobsWithContacts();
      const comtech = enriched.find(a => a.id === comtechAppId);
      assert.ok(comtech, 'Comtech application must exist');
      assert.strictEqual(comtech.linked_contacts.length, 3, 'Should deduplicate 3 unique contacts');
      assert.strictEqual(comtech.linked_contacts[0].contact_name, 'Nirmit Parikh', 'Direct applied_job_id contact must rank first');
      assert.ok(comtech.included_artifacts.includes('PDF Resume'));
      assert.ok(comtech.included_artifacts.includes('Cover Letter'));
      assert.ok(comtech.included_artifacts.includes('Referral Contact'));
      assert.ok(comtech.included_artifacts.includes('Notes'));
    });

    // -----------------------------------------------------------------------
    // 4. Proactive Known Contact attachment on GET /api/jobs/pending & /applied
    // -----------------------------------------------------------------------
    await check('GET /api/jobs/pending and GET /api/jobs/applied attach known/linked contacts', async () => {
      jobsDb.savePendingJob({
        id: 'pend-comtech-99',
        title: 'BI Developer',
        company: 'Comtech Group Ltd',
        location: 'Toronto, ON',
        match_score: 85,
        description: 'SQL and Power BI development'
      });
      jobsDb.savePendingJob({
        id: 'pend-siemens-100',
        title: 'Medical Device QA Lead',
        company: 'Siemens Healthineers',
        location: 'Erlangen, Germany',
        match_score: 84,
        description: 'ISO 13485 medical device validation'
      });
      jobsDb.savePendingJob({
        id: 'pend-placeholder-101',
        title: 'Operations Coordinator',
        company: 'Employer',
        location: 'Remote',
        match_score: 72,
        description: 'Logistics coordination'
      });

      const pendRes = await httpRequest(baseUrl, '/api/jobs/pending');
      assert.strictEqual(pendRes.status, 200);
      const pendData = pendRes.json();
      const pComtech = pendData.jobs.find(j => j.id === 'pend-comtech-99');
      const pSiemens = pendData.jobs.find(j => j.id === 'pend-siemens-100');
      const pPlaceholder = pendData.jobs.find(j => j.id === 'pend-placeholder-101');
      assert.ok(pComtech && pComtech.known_contacts.length > 0, 'Pending Comtech job should show known contacts');
      assert.ok(pSiemens && pSiemens.known_contacts[0].contact_name === 'Dr. Hannah Becker');
      assert.strictEqual(pPlaceholder.known_contacts.length, 0, 'Placeholder company must never match contacts');

      const appRes = await httpRequest(baseUrl, '/api/jobs/applied');
      assert.strictEqual(appRes.status, 200);
      const appData = appRes.json();
      const aComtech = appData.jobs.find(j => j.id === comtechAppId);
      assert.ok(aComtech && aComtech.linked_contacts.length === 3);
      assert.strictEqual(aComtech.linked_contacts[0].contact_name, 'Nirmit Parikh');
    });

    // -----------------------------------------------------------------------
    // 5. Adversarial: Placeholder companies never collide in DB
    // -----------------------------------------------------------------------
    await check('Placeholder and empty companies get empty company_key and never cross-link', () => {
      jobsDb.upsertOutreachContact({
        company: 'Employer',
        contact_name: 'Ghost Recruiter',
        status: 'saved'
      });
      jobsDb.saveAppliedJob({
        id: 'app-placeholder-1',
        job_id: 'app-placeholder-1',
        title: 'Mechanical Engineer',
        company: 'Employer',
        location: 'Sydney, Australia',
        status: 'Applied'
      });
      const enriched = jobsDb.getEnrichedAppliedJobsWithContacts();
      const placeholderApp = enriched.find(a => a.id === 'app-placeholder-1');
      assert.strictEqual(placeholderApp.company_key, '');
      assert.strictEqual(placeholderApp.linked_contacts.length, 0, 'Placeholder company must not cross-link to placeholder contacts');
      assert.strictEqual(jobsDb.getOutreachContactsByCompany('Employer').length, 0);
      assert.strictEqual(jobsDb.getOutreachContactsByCompany('').length, 0);
    });

    // -----------------------------------------------------------------------
    // 6. Adversarial: Formula injection + XSS payloads in XLSX (Sheet 1 & 2) and CSV
    // -----------------------------------------------------------------------
    await check('Formula injection is neutralized in XLSX Sheet 1, Sheet 2, and CSV', async () => {
      const evilApp = jobsDb.saveAppliedJob({
        id: 'app-evil-1',
        job_id: 'app-evil-1',
        title: '=cmd|\' /C calc\'!A0',
        company: 'AT&T Inc.',
        location: 'Dallas, TX',
        notes: '+1+1-SUM(A1:A2)',
        status: 'Applied'
      });
      jobsDb.upsertOutreachContact({
        company: 'AT&T',
        contact_name: "O'Brien <script>alert(1)</script>",
        contact_role: '@SUM(A1:B2)',
        notes: '-2+3',
        channel: 'linkedin',
        status: 'contacted',
        applied_job_id: evilApp.id
      });

      const xlsxRes = await httpRequest(baseUrl, '/api/export/xlsx', { binary: true });
      assert.strictEqual(xlsxRes.status, 200);
      const wb = XLSX.read(xlsxRes.buffer, { type: 'buffer' });
      assert.deepStrictEqual(wb.SheetNames, ['Applied Jobs', 'Outreach & Referrals']);

      const sheet1 = XLSX.utils.sheet_to_json(wb.Sheets['Applied Jobs']);
      const sheet2 = XLSX.utils.sheet_to_json(wb.Sheets['Outreach & Referrals']);

      const comtechRow = sheet1.find(r => r.Company === 'Comtech Group Inc.');
      assert.ok(comtechRow, 'Comtech row present in Sheet 1');
      assert.strictEqual(comtechRow['Candidate / Profile'], 'Sahana Rao');
      assert.ok(comtechRow['Included Artifacts'].includes('PDF Resume'));
      assert.ok(comtechRow['Included Artifacts'].includes('Referral Contact'));
      assert.ok(comtechRow['Referral / Recruiter Contact'].includes('Nirmit Parikh'));
      assert.strictEqual(comtechRow['Outreach Channel'], 'linkedin');
      assert.strictEqual(comtechRow['Outreach Status'], 'replied');
      assert.strictEqual(comtechRow['Notes'], 'Referred via alumni network');

      const evilRow1 = sheet1.find(r => r.Company === 'AT&T Inc.');
      assert.ok(evilRow1, 'AT&T row present in Sheet 1');
      assert.ok(String(evilRow1['Job Title']).startsWith("'="), 'Sheet 1 Job Title formula must be neutralized');
      assert.ok(String(evilRow1['Notes']).startsWith("'+"), 'Sheet 1 Notes formula must be neutralized');

      const evilRow2 = sheet2.find(r => r.Company === 'AT&T');
      assert.ok(evilRow2, 'AT&T contact present in Sheet 2');
      assert.ok(String(evilRow2['Contact Role']).startsWith("'@"), 'Sheet 2 Contact Role formula must be neutralized');
      assert.ok(String(evilRow2['Notes']).startsWith("'-"), 'Sheet 2 Notes formula must be neutralized');
      assert.ok(String(evilRow2['Linked Application']).startsWith("'="), 'Sheet 2 Linked Application formula must be neutralized');

      const comtechContactRow = sheet2.find(r => r['Contact Name'] === 'Nirmit Parikh');
      assert.ok(comtechContactRow);
      assert.ok(String(comtechContactRow['Linked Application']).includes('Senior Financial Data Analyst'));

      const csvRes = await httpRequest(baseUrl, '/api/export/csv');
      assert.strictEqual(csvRes.status, 200);
      assert.ok(csvRes.text.includes("'=cmd|"), 'CSV must neutralize leading = formula');
      assert.ok(csvRes.text.includes("'+1+1"), 'CSV must neutralize leading + formula');
      assert.ok(csvRes.text.includes('Nirmit Parikh'), 'CSV must include referral contact');
    });

    // -----------------------------------------------------------------------
    // 7. Adversarial: Deleting an applied job clears applied_job_id (no orphan FK)
    // -----------------------------------------------------------------------
    await check('Deleting applied_jobs row clears outreach_contacts.applied_job_id while preserving contact', () => {
      const deleted = jobsDb.deleteAppliedJob(siemensAppId);
      assert.strictEqual(deleted, true);

      const contacts = jobsDb.getOutreachContactsByCompany('Siemens Healthineers');
      assert.strictEqual(contacts.length, 1, 'Contact must be preserved when application is deleted');
      assert.strictEqual(contacts[0].contact_name, 'Dr. Hannah Becker');
      assert.strictEqual(contacts[0].applied_job_id, '', 'Orphan applied_job_id must be cleared to empty string');
    });

    // -----------------------------------------------------------------------
    // 8. Static XSS & Cache Safety Audit across Frontend Wave 3 Templates
    // -----------------------------------------------------------------------
    await check('Frontend templates escape contact_name/status and preserve linked_contacts in cache', () => {
      const appliedJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'applied.js'), 'utf8');
      const oppJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'opportunities.js'), 'utf8');
      const customJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'custom-tailor.js'), 'utf8');
      const recJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'recruiters.js'), 'utf8');

      assert.ok(appliedJs.includes('linked_contacts: Array.isArray(j.linked_contacts)'), 'toSlimAppliedCacheRecord must preserve linked_contacts');
      assert.ok(appliedJs.includes('appliedJobId: String(appId'), 'applied.js must pass appliedJobId to outreach widget');
      assert.ok(oppJs.includes('_safeEscape(kc.contact_name'), 'opportunities.js must HTML-escape known_contacts name');
      assert.ok(oppJs.includes('appliedJobId: String(currentModalJob.id'), 'opportunities.js must pass appliedJobId to outreach widget');
      assert.ok(customJs.includes('esc(j.known_contacts[0].contact_name'), 'custom-tailor.js must HTML-escape known_contacts name');
      assert.ok(recJs.includes('applied_job_id: appliedJobId'), 'recruiters.js must send applied_job_id on save');
    });

    console.log(`\nALL PHASE 198 TESTS PASSED (${passed}/${passed})`);
  } finally {
    server.close();
    try { jobsDb.getDb().close(); } catch (_) {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}

run().catch((err) => {
  console.error('PHASE 198 TEST FAILED:', err);
  process.exit(1);
});

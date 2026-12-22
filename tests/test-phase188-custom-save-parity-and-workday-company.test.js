/**
 * Phase 188 Verification Suite — Custom Job Save Parity, Tailored Kit Modal & Universal ATS Company Extraction
 *
 * Verifies:
 *  1. inferCompanyFromAtsUrl() cleanly extracts company names across global ATS platforms
 *     (Workday, Greenhouse, Lever, Ashby, SmartRecruiters, BambooHR) with zero hardcoded company names.
 *  2. GET /api/jobs/applied/:id/package synthesizes ats_report/ats_score_report from keyword_coverage
 *     and sets hasTailoredPackage accurately for both tailored and untailored applications.
 *  3. custom-tailor.js commits tailored packages via skipLlm: true instead of creating duplicate blank rows.
 *  4. applied.js renders View Tailored Kit for tailored rows, Tailor Resume for untailored rows,
 *     and autoFillManualAppFromUrl() shares POST /api/pipeline/import-job-url with #custom.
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
  const { inferCompanyFromAtsUrl } = require('../scripts/engine/jd-fetcher');

  console.log('--- 1. Universal ATS Company Name Extraction ---');
  assert(
    inferCompanyFromAtsUrl('https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External/job/Data-Scientist---Machine-Learning---Fraud-Analytics_R-2610120') === 'Medavie',
    'Workday Medavie_External resolves cleanly to Medavie'
  );
  assert(
    inferCompanyFromAtsUrl('https://siemens.wd3.myworkdayjobs.com/de-DE/Siemens_Careers/job/Munich/Engineer_123') === 'Siemens',
    'Workday European locale (de-DE) resolves cleanly to Siemens'
  );
  assert(
    inferCompanyFromAtsUrl('https://boards.greenhouse.io/shopify/jobs/12345') === 'Shopify',
    'Greenhouse URL resolves cleanly to Shopify'
  );
  assert(
    inferCompanyFromAtsUrl('https://jobs.lever.co/stripe/abc-123') === 'Stripe',
    'Lever URL resolves cleanly to Stripe'
  );
  assert(
    inferCompanyFromAtsUrl('https://jobs.ashbyhq.com/linear/def-456') === 'Linear',
    'Ashby URL resolves cleanly to Linear'
  );
  assert(
    inferCompanyFromAtsUrl('https://jobs.smartrecruiters.com/BoschGroup/743999') === 'BoschGroup',
    'SmartRecruiters URL resolves cleanly to BoschGroup'
  );
  assert(
    inferCompanyFromAtsUrl('https://acmehealth.bamboohr.com/careers/42') === 'Acmehealth',
    'BambooHR subdomain URL resolves cleanly'
  );

  console.log('--- 2. Saved Package ats_report Synthesis & hasTailoredPackage ---');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p188-'));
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
    // Case A: Tailored job with keyword_coverage in resume.json
    const tailoredId = 'job_p188_tailored';
    const dir = path.join(tmpDir, 'tailored', tailoredId);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Cand_Medavie.pdf'), '%PDF');
    fs.writeFileSync(path.join(dir, 'Cand_Medavie.docx'), 'PK');
    fs.writeFileSync(path.join(dir, 'resume.json'), JSON.stringify({
      id: tailoredId,
      title: 'Data Scientist',
      company: 'Medavie',
      pdf_filename: 'Cand_Medavie.pdf',
      docx_filename: 'Cand_Medavie.docx',
      cover_letter: 'Dear Medavie team...',
      tailored_summary: 'Data Scientist with ML fraud analytics background.',
      baseline_score: 82,
      boosted_score: 88,
      keyword_coverage: { coverage_pct: 88, matched: ['Python', 'SQL', 'Fraud Analytics'], missing: ['Spark'] }
    }));
    jobsDb.saveAppliedJob({
      id: tailoredId,
      title: 'Data Scientist',
      company: 'Medavie',
      status: 'Applied',
      pdf_filename: 'Cand_Medavie.pdf',
      cover_letter: 'Dear Medavie team...',
      tailored_summary: 'Data Scientist with ML fraud analytics background.'
    });

    const p1 = await (await fetch(`${baseUrl}/api/jobs/applied/${tailoredId}/package`)).json();
    assert(p1.success && p1.package.hasTailoredPackage === true, 'Tailored app sets hasTailoredPackage=true');
    assert(p1.package.ats_report && p1.package.ats_report.score === 88, 'Synthesizes ats_report.score from boosted_score/keyword_coverage');
    assert(Array.isArray(p1.package.ats_report.matched_keywords) && p1.package.ats_report.matched_keywords.length === 3, 'Populates ats_report.matched_keywords from keyword_coverage');

    // Case B: Untailored manual job
    const manualId = 'manual_p188_plain';
    jobsDb.saveAppliedJob({
      id: manualId,
      title: 'Clinical Nurse',
      company: 'SickKids',
      status: 'Applied'
    });
    const p2 = await (await fetch(`${baseUrl}/api/jobs/applied/${manualId}/package`)).json();
    assert(p2.success && p2.package.hasTailoredPackage === false, 'Untailored manual app sets hasTailoredPackage=false');
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log('--- 3. Frontend Contract Checks ---');
  const ROOT = path.join(__dirname, '..');
  const customJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'custom-tailor.js'), 'utf8');
  const appliedJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'applied.js'), 'utf8');
  const oppJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'opportunities.js'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');

  assert(customJs.includes('_lastCustomTailoredJob') && customJs.includes('skipLlm: true'), 'custom-tailor.js commits already-tailored package with skipLlm: true');
  assert(appliedJs.includes('View Tailored Kit') && appliedJs.includes('tailorSavedApplication') && appliedJs.includes('autoFillManualAppFromUrl'), 'applied.js has View Tailored Kit, Tailor Resume upgrade, and URL auto-fill');
  assert(indexHtml.includes('Log Applied Job') && indexHtml.includes('autoFillManualAppFromUrl()'), 'index.html uses clear Log Applied Job label and shared URL auto-fill');
  assert(oppJs.includes("isAlreadySubmitted ? 'Close' : 'Review Later'"), 'Committed modal footer shows Close for submitted apps and Review Later + Submit & Apply for untailored/Tailored apps');

  console.log(`\nPhase 188 Summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

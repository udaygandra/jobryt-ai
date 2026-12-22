/**
 * Phase 190 Verification Suite — Placeholder "Employer" Company Upgrade on ACID Merge
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p190-'));
  process.env.DATA_DIR = tmpDir;

  for (const k of Object.keys(require.cache)) {
    if (k.includes('jobs-db') || k.includes('common-utils')) delete require.cache[k];
  }

  const jobsDb = require('../scripts/core/jobs-db');
  const wdUrl = 'https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External/job/Data-Scientist---Machine-Learning---Fraud-Analytics_R-2610120';

  try {
    assert(jobsDb.isPlaceholderCompany('Employer') === true, 'Detects "Employer" as placeholder');
    assert(jobsDb.isPlaceholderCompany('Medavie Inc.') === false, 'Recognizes "Medavie Inc." as real company');

    // 1. Existing old row saved with placeholder "Employer" + tailored PDF
    const oldSaved = jobsDb.saveAppliedJob({
      id: 'manual_old_employer',
      title: 'Data Scientist – Machine Learning & Fraud Analytics',
      company: 'Employer',
      company_name: 'Employer',
      job_url: wdUrl,
      pdf_filename: 'Resume_Employer.pdf',
      cover_letter: 'Saved tailored cover letter.'
    });
    assert(oldSaved.company === 'Employer', 'Seeded legacy placeholder row');

    // 2. Re-saving from #custom with real company "Medavie Inc." via createManualAppliedJob upgrades company
    const mergedManual = jobsDb.createManualAppliedJob({
      title: 'Data Scientist – Machine Learning & Fraud Analytics',
      company: 'Medavie Inc.',
      job_url: wdUrl,
      status: 'Applied'
    });
    assert(mergedManual.deduplicated === true && mergedManual.id === 'manual_old_employer', 'Merged into existing canonical row');
    assert(mergedManual.company === 'Medavie Inc.', 'createManualAppliedJob upgraded placeholder "Employer" -> "Medavie Inc."');
    assert(mergedManual.pdf_filename === 'Resume_Employer.pdf', 'Preserved existing tailored PDF');

    // 3. Attempting to save again with placeholder "Employer" NEVER downgrades "Medavie Inc."
    const afterPlaceholder = jobsDb.saveAppliedJob({
      id: 'manual_old_employer',
      title: 'Data Scientist – Machine Learning & Fraud Analytics',
      company: 'Employer',
      job_url: wdUrl
    });
    assert(afterPlaceholder.company === 'Medavie Inc.', 'saveAppliedJob NEVER downgrades real "Medavie Inc." back to "Employer"');

    // 4. Upgrading via saveAppliedJob directly from "Target Company" -> "Siemens AG"
    jobsDb.saveAppliedJob({
      id: 'job_siemens_1',
      title: 'Systems Engineer',
      company: 'Target Company',
      job_url: 'https://siemens.wd3.myworkdayjobs.com/de-DE/Siemens_Careers/job/Systems-Engineer_R-998877'
    });
    const upgraded = jobsDb.saveAppliedJob({
      id: 'job_siemens_2',
      title: 'Systems Engineer',
      company: 'Siemens AG',
      job_url: 'https://siemens.wd3.myworkdayjobs.com/de-DE/Siemens_Careers/job/Systems-Engineer_R-998877'
    });
    assert(upgraded.deduplicated === true && upgraded.company === 'Siemens AG', 'saveAppliedJob upgrades placeholder "Target Company" -> "Siemens AG"');
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log(`\nPhase 190 Summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

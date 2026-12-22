/**
 * Phase 195 E2E QA Matrix — Profile Identity Fingerprinting, Stale-Queue Hygiene & Cross-Profile Locking
 *
 * Verifies all 5 scenarios:
 *  1. Same person minor edit -> same_profile_minor_update (no queue wipe, no lock).
 *  2. Different person upload (Data Analyst -> ICU Nurse) -> clears pending_jobs, rejected_jobs, and
 *     non-applied seen_jobs; preserves applied_jobs & tags them is_profile_mismatch: true.
 *  3. Server 409 Conflict blocks POST /api/jobs/apply, /build-artifacts, /reformulations, /draft-answer
 *     on mismatched applications, while GET /api/jobs/applied/:id/package & PATCH /:id/status still work (200).
 *  4. Same person career pivot (same name, distinct role cluster) -> same_person_career_pivot.
 *  5. Switching back to Person A's resume -> Person A's applications automatically unlock (is_profile_mismatch: false).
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
  const { computeProfileIdentity, classifyProfileTransition } = require('../scripts/core/profile-identity');

  const profileA = {
    name: 'Sahana Rao Donthineni',
    email: 'sahana@example.com',
    target_titles: ['Data Analyst', 'Business Intelligence Analyst', 'Power BI Developer']
  };
  const profileAMinorEdit = {
    name: 'Sahana Donthineni',
    email: 'sahana@example.com',
    target_titles: ['Senior Data Analyst', 'Business Intelligence Analyst', 'SQL Analyst']
  };
  const profileAPivot = {
    name: 'Sahana Rao Donthineni',
    email: 'sahana@example.com',
    target_titles: ['ICU Registered Nurse', 'Clinical Nurse Specialist']
  };
  const profileB = {
    name: 'Hannah Miller, BSN, RN, CCRN',
    email: 'hannah.miller@example.com',
    target_titles: ['ICU Registered Nurse', 'Critical Care Nurse']
  };

  console.log('--- 1. Deterministic Profile Identity & Transition Classification ---');
  assert(classifyProfileTransition(profileA, profileAMinorEdit).type === 'same_profile_minor_update', 'Same person + similar role -> same_profile_minor_update');
  assert(classifyProfileTransition(profileA, profileAPivot).type === 'same_person_career_pivot', 'Same person + distinct career track -> same_person_career_pivot');
  assert(classifyProfileTransition(profileA, profileB).type === 'different_person', 'Different person -> different_person');
  const idA1 = computeProfileIdentity(profileA);
  const idA2 = computeProfileIdentity(profileA);
  assert(idA1.fingerprint && idA1.fingerprint === idA2.fingerprint, 'Fingerprint is deterministic for same profile');

  console.log('--- 2. Isolated Sandbox DB & Express 409 Cross-Profile Guard ---');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p195-'));
  const profilesDir = path.join(tmpDir, 'profiles');
  fs.mkdirSync(profilesDir, { recursive: true });
  process.env.DATA_DIR = tmpDir;

  // Write Profile A as initial active profile
  fs.writeFileSync(path.join(profilesDir, 'master-profile.json'), JSON.stringify({
    ...profileA,
    profile_fingerprint: idA1.fingerprint,
    profile_owner_name: idA1.ownerName
  }, null, 2));

  for (const k of Object.keys(require.cache)) {
    if (k.includes('jobs-db') || k.includes('common-utils') || k.includes('routes\\jobs') || k.includes('routes/jobs') || k.includes('routes\\profile') || k.includes('routes/profile')) {
      delete require.cache[k];
    }
  }

  const { invalidateJsonFileCache } = require('../scripts/core/common-utils');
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
    // Seed pending, rejected, seen (low_score + applied), and applied_jobs under Profile A
    jobsDb.savePendingJob({ id: 'pend_a1', title: 'BI Analyst', company: 'Acme', match_score: 88 });
    jobsDb.saveRejectedJob({ id: 'rej_a1', title: 'Junior Analyst', company: 'Beta' });
    jobsDb.markJobSeen('seen_low_1', 'low_score');
    jobsDb.markJobSeen('app_a1', 'applied');
    jobsDb.saveAppliedJob({
      id: 'app_a1',
      title: 'Data Analyst',
      company: 'Comtech',
      status: 'Applied',
      pdf_filename: 'Sahana_Comtech.pdf',
      cover_letter: 'Saved letter for Sahana'
    });

    // Simulate switching to Person B (Hannah Miller, ICU Nurse): backfill + reset stale scan state + write Profile B
    const idB = computeProfileIdentity(profileB);
    const backfilled = jobsDb.backfillAppliedJobsProfile(idA1.fingerprint, idA1.ownerName);
    assert(backfilled === 1, 'Backfilled legacy applied_jobs row with outgoing Profile A fingerprint');

    const reset = jobsDb.resetScanStateForProfileSwitch();
    assert(reset.clearedPending === 1 && reset.clearedRejected === 1 && reset.clearedSeen >= 1, 'Cleared pending, rejected, and non-applied seen jobs on profile switch');
    assert(reset.preservedApplied === 1, 'Preserved all applied_jobs during profile switch');
    assert(jobsDb.getPendingJobs().length === 0 && jobsDb.getRejectedJobs().length === 0, 'Pending & rejected queues are empty for new profile');

    // Switch active master-profile.json to Profile B
    const mpPath = path.join(profilesDir, 'master-profile.json');
    fs.writeFileSync(mpPath, JSON.stringify({
      ...profileB,
      profile_fingerprint: idB.fingerprint,
      profile_owner_name: idB.ownerName
    }, null, 2));
    invalidateJsonFileCache(mpPath);

    // Verify GET /api/jobs/applied tags app_a1 as is_profile_mismatch: true
    const appliedB = await (await fetch(`${baseUrl}/api/jobs/applied`)).json();
    assert(appliedB.count === 1 && appliedB.jobs[0].is_profile_mismatch === true, 'GET /api/jobs/applied tags previous-profile application as is_profile_mismatch=true');

    // Verify 409 Conflict blocks all AI-mutating endpoints on app_a1
    const rApply = await fetch(`${baseUrl}/api/jobs/apply`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: 'app_a1' })
    });
    assert(rApply.status === 409, 'POST /api/jobs/apply returns 409 Conflict on mismatched profile');

    const rBuild = await fetch(`${baseUrl}/api/jobs/build-artifacts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: 'app_a1' })
    });
    assert(rBuild.status === 409, 'POST /api/jobs/build-artifacts returns 409 Conflict on mismatched profile');

    const rRef = await fetch(`${baseUrl}/api/jobs/reformulations`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: 'app_a1', customSummary: 'hack' })
    });
    assert(rRef.status === 409, 'POST /api/jobs/reformulations returns 409 Conflict on mismatched profile');

    const rQa = await fetch(`${baseUrl}/api/jobs/app_a1/draft-answer`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Why this role?' })
    });
    assert(rQa.status === 409, 'POST /api/jobs/:id/draft-answer returns 409 Conflict on mismatched profile');

    // Verify read-only package & tracking status updates STILL WORK (200)
    const rPkg = await fetch(`${baseUrl}/api/jobs/applied/app_a1/package`);
    const pkgData = await rPkg.json();
    assert(rPkg.status === 200 && pkgData.package.is_profile_mismatch === true && pkgData.package.pdf_filename === 'Sahana_Comtech.pdf', 'GET /package still allows read-only view/download');

    const rStatus = await fetch(`${baseUrl}/api/jobs/app_a1/status`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Interviewing' })
    });
    assert(rStatus.status === 200, 'PATCH /:id/status still allows updating stage on previous-profile application');

    console.log('--- 3. Switching Back to Person A Automatically Unlocks Person A Applications ---');
    fs.writeFileSync(mpPath, JSON.stringify({
      ...profileA,
      profile_fingerprint: idA1.fingerprint,
      profile_owner_name: idA1.ownerName
    }, null, 2));
    invalidateJsonFileCache(mpPath);

    const appliedBack = await (await fetch(`${baseUrl}/api/jobs/applied`)).json();
    assert(appliedBack.jobs[0].is_profile_mismatch === false, 'Switching back to Person A automatically unlocks Person A applications');

    console.log('--- 4. Legacy Pre-Phase-195 Row Detection via PDF Filename ---');
    jobsDb.saveAppliedJob({
      id: 'legacy_untagged_1',
      title: 'Staff Data Analyst',
      company: 'Medavie Inc.',
      status: 'Applied',
      pdf_filename: 'HANNAH_MILLER_Resume_Medavie_1797815291526.pdf',
      profile_fingerprint: '',
      profile_owner_name: ''
    });
    const appliedWithLegacy = await (await fetch(`${baseUrl}/api/jobs/applied`)).json();
    const legacyRow = appliedWithLegacy.jobs.find(j => j.id === 'legacy_untagged_1');
    assert(legacyRow && legacyRow.is_profile_mismatch === true && legacyRow.profile_owner_name === 'Hannah Miller', 'Legacy untagged row detected as mismatch via PDF filename (Hannah Miller vs Sahana)');
    const rLegacyLock = await fetch(`${baseUrl}/api/jobs/apply`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: 'legacy_untagged_1' })
    });
    assert(rLegacyLock.status === 409, 'Legacy mismatched row is also blocked with 409 Conflict on POST /api/jobs/apply');
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log(`\nPhase 195 Summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

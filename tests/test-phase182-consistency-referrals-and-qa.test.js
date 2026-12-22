/**
 * Phase 182 — App-Wide Consistency, Referral Accelerator & QA Hardening Suite
 * Proves every before-vs-after fix empirically with zero tautological tests.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p182-'));
for (const sub of ['config', 'profiles', 'tracking', 'tailored', 'cache', 'uploads']) {
  fs.mkdirSync(path.join(tmpDataDir, sub), { recursive: true });
}
process.env.DATA_DIR = tmpDataDir;
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;

fs.writeFileSync(path.join(tmpDataDir, 'profiles', 'master-profile.json'), JSON.stringify({
  name: 'Dr. Amara Okafor',
  country_code: 'GB',
  timezone: 'Europe/London',
  target_titles: ['Clinical Nurse Specialist', 'ICU Registered Nurse'],
  locations: ['London, UK'],
  skills: ['ICU', 'Triage', 'EHR', 'Patient Care', 'ACLS'],
  experience: [
    { role: 'Senior ICU Nurse', company: 'Kings College Hospital', bullets: ['Managed 14-bed ICU triage and EHR handoffs'] },
    { role: 'Staff Nurse', company: 'Guy and St Thomas NHS', bullets: ['Coordinated acute clinical care pathways'] }
  ],
  education: [
    { degree: 'BSc Nursing', institution: 'University of Manchester' }
  ]
}, null, 2));

fs.writeFileSync(path.join(tmpDataDir, 'config', 'settings.json'), JSON.stringify({
  country_scope: 'GB',
  timezone: 'Europe/London',
  work_type: 'Open to All',
  score_threshold: 60,
  target_titles: ['Clinical Nurse Specialist'],
  locations: ['London, UK']
}, null, 2));

let serverInstance = null;
let baseUrl = '';

test.before(async () => {
  const { server } = require('../server');
  serverInstance = server;
  if (!server.listening) {
    await new Promise((resolve) => server.once('listening', resolve));
  }
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  try {
    const schedulerRoutes = require('../src/routes/scheduler');
    if (schedulerRoutes?.stopScheduler) schedulerRoutes.stopScheduler();
    if (Array.isArray(schedulerRoutes?.schedulerState?.tasks)) {
      for (const t of schedulerRoutes.schedulerState.tasks) {
        try { t.stop(); } catch (_) {}
      }
    }
  } catch (_) {}
  if (serverInstance) {
    try { serverInstance.closeAllConnections?.(); } catch (_) {}
    await new Promise((resolve) => serverInstance.close(() => resolve()));
  }
  try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
});

test('1. Fresh Start Data Consistency: clearAllTrackingData() wipes outreach_contacts to 0', () => {
  const jobsDb = require('../scripts/core/jobs-db');
  jobsDb.upsertOutreachContact({
    company: 'Bupa Health',
    contact_name: 'Claire Davies',
    contact_role: 'Talent Partner',
    profile_url: 'https://www.linkedin.com/in/claire-davies-example'
  });
  assert.ok(jobsDb.getOutreachContacts().length >= 1, 'Seeded contact must exist before wipe');

  jobsDb.clearAllTrackingData();
  assert.equal(jobsDb.getOutreachContacts().length, 0, 'Fresh Start must wipe outreach_contacts cleanly');
});

test('2. Former Colleagues & School Alumni X-Ray dynamically intersects target company with verified profile history', async () => {
  const res = await fetch(`${baseUrl}/api/recruiters/search?company=${encodeURIComponent('Bupa Health')}&role=${encodeURIComponent('ICU Registered Nurse')}&city=${encodeURIComponent('London')}`);
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.success, true);
  assert.ok(data.alumniColleaguesSearchUrl, 'Must return alumniColleaguesSearchUrl');
  const decoded = decodeURIComponent(data.alumniColleaguesSearchUrl);
  assert.ok(decoded.includes('"Bupa Health"'), 'Query must target Bupa Health');
  assert.ok(decoded.includes('Kings College Hospital'), 'Query must include candidate past employer');
  assert.ok(decoded.includes('University of Manchester'), 'Query must include candidate university');
});

test('3. Apply & Tailor: Preview-only JD triggers needs_jd_paste=true; pastedDescription rescue clears it & Zod guards output', async () => {
  const shortRes = await fetch(`${baseUrl}/api/jobs/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      commit: false,
      skipLlm: true,
      skipAutoHydrate: true,
      job: {
        id: 'p182_short_jd',
        title: 'ICU Registered Nurse',
        company: 'Bupa Health',
        location: 'London, UK',
        description: 'ICU nurse needed in London. Great benefits.'
      }
    })
  });
  const shortData = await shortRes.json();
  assert.equal(shortRes.status, 200);
  assert.equal(shortData.success, true);
  assert.equal(shortData.appliedJob.needs_jd_paste, true, 'Short teaser JD must flag needs_jd_paste=true');
  assert.equal(typeof shortData.appliedJob.tailored_summary, 'string');
  assert.ok(Array.isArray(shortData.appliedJob.key_matched_skills));

  // Now paste full JD rescue and verify needs_jd_paste becomes false
  const rescueRes = await fetch(`${baseUrl}/api/jobs/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      commit: false,
      skipLlm: true,
      forceReTailor: true,
      pastedDescription: 'Full Job Description: We are hiring an ICU Registered Nurse to lead acute patient care, triage, EHR clinical documentation, and ACLS emergency response across our London critical care ward. Requirements: 3+ years ICU experience, active RN registration, EHR proficiency, and strong multidisciplinary communication across nursing teams.',
      job: shortData.appliedJob
    })
  });
  const rescueData = await rescueRes.json();
  assert.equal(rescueRes.status, 200);
  assert.equal(rescueData.appliedJob.needs_jd_paste, false, 'Pasted full JD rescue must clear needs_jd_paste');
});

test('4. App-Wide Consistency & XSS Quote-Escaping Static Contract', () => {
  const settingsJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'settings.js'), 'utf8');
  const recruitersJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'recruiters.js'), 'utf8');
  const appliedJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'applied.js'), 'utf8');
  const customJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'custom-tailor.js'), 'utf8');
  const oppsJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'opportunities.js'), 'utf8');

  assert.ok(!/async function searchRecruiters\s*\(/.test(settingsJs), 'Dead legacy searchRecruiters must be removed from settings.js');
  assert.ok(!/onclick="[^"]*JSON\.stringify/.test(recruitersJs), 'recruiters.js must not inject raw JSON.stringify into double-quoted onclick');
  assert.ok(!/onclick="[^"]*JSON\.stringify/.test(appliedJs), 'applied.js must not inject raw JSON.stringify into double-quoted onclick');
  assert.ok(customJs.includes('commit: false'), 'custom-tailor.js must match #find-jobs preview-first commit: false flow');
  assert.ok(appliedJs.includes('window.renderUnifiedOutreachWidget'), 'applied.js must use shared renderUnifiedOutreachWidget');
  assert.ok(oppsJs.includes('window.renderUnifiedOutreachWidget'), 'Apply & Tailor popup must mount shared renderUnifiedOutreachWidget');
  assert.ok(oppsJs.includes('appliedJob.needs_jd_paste'), 'Apply & Tailor popup must surface inline Paste-JD rescue when needs_jd_paste is true');
});

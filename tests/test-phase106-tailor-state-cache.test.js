'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');

const { router: jobsRouter } = require('../src/routes/jobs');
const { getDataDir } = require('../scripts/core/common-utils');

function invokeApply(body) {
  return new Promise((resolve, reject) => {
    const app = express();
    app.use(express.json());
    app.use('/api/jobs', jobsRouter);

    const server = app.listen(0, '127.0.0.1', async () => {
      try {
        const port = server.address().port;
        const res = await fetch(`http://127.0.0.1:${port}/api/jobs/apply`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        });
        const data = await res.json();
        server.close(() => resolve({ status: res.status, data }));
      } catch (err) {
        server.close(() => reject(err));
      }
    });
  });
}

const createdTestIds = [];

after(() => {
  const dataDir = getDataDir();
  for (const id of createdTestIds) {
    const dir = path.join(dataDir, 'tailored', id);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { }
    try {
      const files = fs.readdirSync(dataDir);
      for (const f of files) {
        if (f.includes(id)) fs.unlinkSync(path.join(dataDir, f));
      }
    } catch (_) { }
  }
});

describe('Phase 106 — Universal Tailored-Package State Persistence & Instant Application-Scoped Confirmation', () => {
  it('1. Persists full tailored state on first apply and replays cached state with zero AI calls on repeat clicks across diverse jobs', async () => {
    const profilePath = path.join(getDataDir(), 'profiles', 'master-profile.json');
    const masterBefore = fs.existsSync(profilePath) ? fs.readFileSync(profilePath, 'utf8') : null;

    const testJobs = [
      {
        id: `phase106_rn_${Date.now()}`,
        title: 'Registered Nurse — ICU',
        company: 'St Thomas Trust',
        location: 'London, UK',
        description: 'Responsibilities\nDeliver ICU bedside care.\nRequirements\nEpic EHR, BLS, Patient Triage.'
      },
      {
        id: `phase106_trade_${Date.now()}`,
        title: 'Industrial Millwright',
        company: 'Great Lakes Manufacturing',
        location: 'Hamilton, ON',
        description: 'Responsibilities\nPerform preventive maintenance on CNC lines.\nRequirements\nHydraulics, Lockout/Tagout.'
      }
    ];

    for (const job of testJobs) {
      createdTestIds.push(job.id);

      // 1. First tailor (commit: false, skipLlm: true)
      const first = await invokeApply({ jobId: job.id, job, commit: false, skipLlm: true });
      assert.equal(first.status, 200);
      assert.equal(first.data.success, true);
      assert.equal(first.data.cached, false);

      // 2. Exit and click Apply & Tailor again -> must return cached: true with zero AI call
      const second = await invokeApply({ jobId: job.id, job, commit: false });
      assert.equal(second.status, 200);
      assert.equal(second.data.success, true);
      assert.equal(second.data.cached, true);
      assert.equal(second.data.appliedJob.tailored_summary, first.data.appliedJob.tailored_summary);
      assert.deepEqual(second.data.appliedJob.tailored_experience, first.data.appliedJob.tailored_experience);
    }

    // Master profile must remain completely untouched
    if (masterBefore !== null) {
      assert.equal(fs.readFileSync(profilePath, 'utf8'), masterBefore);
    }
  });

  it('2. Preserves multiple application-scoped skill confirmations across clicks without calling AI or leaking to other jobs', async () => {
    const jobA = {
      id: `phase106_scope_a_${Date.now()}`,
      title: 'Store Manager',
      company: 'Pacific Retail',
      location: 'Sydney, AU',
      description: 'Responsibilities\nManage POS Systems and Inventory Control.'
    };
    const jobB = {
      id: `phase106_scope_b_${Date.now()}`,
      title: 'Staff Accountant',
      company: 'Harbour Finance',
      location: 'New York, NY',
      description: 'Responsibilities\nManage GAAP General Ledger close.'
    };
    createdTestIds.push(jobA.id, jobB.id);

    await invokeApply({ jobId: jobA.id, job: jobA, commit: false, skipLlm: true });
    await invokeApply({ jobId: jobB.id, job: jobB, commit: false, skipLlm: true });

    // Confirm Skill 1 then Skill 2 on Job A (before Submit & Apply)
    const c1 = await invokeApply({ jobId: jobA.id, job: jobA, commit: false, skipLlm: true, confirmedSkill: 'POS Systems' });
    assert.equal(c1.data.appliedJob.confirmed_skills.includes('POS Systems'), true);

    const c2 = await invokeApply({ jobId: jobA.id, job: jobA, commit: false, skipLlm: true, confirmedSkill: 'Inventory Control' });
    assert.equal(c2.data.appliedJob.confirmed_skills.includes('POS Systems'), true);
    assert.equal(c2.data.appliedJob.confirmed_skills.includes('Inventory Control'), true);

    // Re-open Job A -> cached: true AND both confirmed skills preserved
    const replayA = await invokeApply({ jobId: jobA.id, job: jobA, commit: false });
    assert.equal(replayA.data.cached, true);
    assert.deepEqual(replayA.data.appliedJob.confirmed_skills, ['POS Systems', 'Inventory Control']);

    // Job B must have ZERO confirmed skills leaked from Job A
    const replayB = await invokeApply({ jobId: jobB.id, job: jobB, commit: false });
    assert.equal(replayB.data.cached, true);
    assert.deepEqual(replayB.data.appliedJob.confirmed_skills, []);
  });
});

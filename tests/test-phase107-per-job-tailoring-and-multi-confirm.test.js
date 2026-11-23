'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');

const { router: jobsRouter } = require('../src/routes/jobs');
const { getDataDir } = require('../scripts/core/common-utils');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');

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

const cleanupIds = [];

after(() => {
  const dataDir = getDataDir();
  for (const id of cleanupIds) {
    try { fs.rmSync(path.join(dataDir, 'tailored', id), { recursive: true, force: true }); } catch (_) { }
    try {
      for (const f of fs.readdirSync(dataDir)) {
        if (f.includes(id)) fs.unlinkSync(path.join(dataDir, f));
      }
    } catch (_) { }
  }
});

describe('Phase 107 — Per-Job Tailoring Differentiation & Multi-Skill/Gap Confirmation', () => {
  it('1. Produces distinct bullet orderings, JD-aligned clause reframings, and summaries across two distinct JDs for the same candidate', async () => {
    const profile = {
      name: 'Morgan Taylor',
      title: 'Registered Nurse',
      years_of_experience: 6,
      contact: { location: 'Toronto, ON', email: 'morgan@example.ca' },
      summary: 'Registered Nurse with 6 years of acute care and clinical informatics experience.',
      skills: ['ICU', 'Patient Triage', 'Epic EHR', 'Medication Administration', 'Clinical Audit'],
      skills_categorized: [
        { category: 'Clinical Care', skills: ['ICU', 'Patient Triage', 'Medication Administration'] },
        { category: 'Systems & Quality', skills: ['Epic EHR', 'Clinical Audit'] }
      ],
      experience: [{
        title: 'Senior Staff Nurse',
        company: 'General Hospital',
        dates: '2020 – Present',
        bullets: [
          'Managed acute bedside care for 14-bed unit, maintaining 99% Medication Administration compliance.',
          'Built Epic EHR documentation templates, improving clinical audit readiness across 4 wards.',
          'Created rapid Patient Triage escalation workflows for emergency admissions.'
        ]
      }],
      education: [{ degree: 'B.Sc.N.', discipline: 'Nursing', institution: 'McMaster University', dates: '2019' }]
    };

    const jdA = {
      title: 'Clinical Informatics Nurse',
      company: 'HealthTech Systems',
      location: 'Toronto, ON',
      requirements: ['Epic EHR', 'Clinical Audit'],
      description: 'Responsibilities\nDevelop and design Epic EHR documentation workflows and support clinical audit readiness.'
    };

    const jdB = {
      title: 'Emergency Triage Nurse',
      company: 'Metro Trauma Center',
      location: 'Toronto, ON',
      requirements: ['Patient Triage', 'Medication Administration'],
      description: 'Responsibilities\nCoordinate rapid Patient Triage escalation and maintain Medication Administration compliance.'
    };

    const appA = await draftTailoredApplication(profile, jdA, { skipLlm: true });
    const appB = await draftTailoredApplication(profile, jdB, { skipLlm: true });

    // Distinct summaries and distinct bullet orderings / reframings
    assert.notEqual(appA.tailoredSummary, appB.tailoredSummary);
    assert.notEqual(appA.tailoredExperience[0].bullets[0], appB.tailoredExperience[0].bullets[0]);
    assert.match(appA.tailoredExperience[0].bullets[0], /Epic EHR/i);
    assert.match(appB.tailoredExperience[0].bullets[0], /Patient Triage/i);
  });

  it('2. Sequential confirmation of 3+ skills/gaps (including special chars /, &, apostrophe) accumulates all 3 and removes them from gaps', async () => {
    const job = {
      id: `phase107_multi_${Date.now()}`,
      title: 'Operations & Analytics Specialist',
      company: 'Global Logistics Corp',
      location: 'Toronto, ON',
      requirements: ['Financial/Trading Domain', 'Supply & Demand Planning', "Stakeholder's Governance"],
      description: 'Responsibilities\nManage Financial/Trading Domain reporting, Supply & Demand Planning, and Stakeholder Governance.'
    };
    cleanupIds.push(job.id);

    const first = await invokeApply({ jobId: job.id, job, commit: false, skipLlm: true });
    assert.equal(first.data.success, true);

    const c1 = await invokeApply({ jobId: job.id, job, commit: false, skipLlm: true, confirmedSkill: 'Financial/Trading Domain' });
    assert.deepEqual(c1.data.appliedJob.confirmed_skills, ['Financial/Trading Domain']);
    assert.equal(c1.data.appliedJob.hard_gaps.includes('Financial/Trading Domain'), false);

    const c2 = await invokeApply({ jobId: job.id, job, commit: false, skipLlm: true, confirmedSkill: 'Supply & Demand Planning' });
    assert.deepEqual(c2.data.appliedJob.confirmed_skills, ['Financial/Trading Domain', 'Supply & Demand Planning']);
    assert.equal(c2.data.appliedJob.hard_gaps.includes('Supply & Demand Planning'), false);

    const c3 = await invokeApply({ jobId: job.id, job, commit: false, skipLlm: true, confirmedSkill: "Stakeholder's Governance" });
    assert.deepEqual(c3.data.appliedJob.confirmed_skills, ['Financial/Trading Domain', 'Supply & Demand Planning', "Stakeholder's Governance"]);

    // Subsequent Apply & Tailor click replays cached state with all 3 confirmed skills
    const replay = await invokeApply({ jobId: job.id, job, commit: false });
    assert.equal(replay.data.cached, true);
    assert.deepEqual(replay.data.appliedJob.confirmed_skills, ['Financial/Trading Domain', 'Supply & Demand Planning', "Stakeholder's Governance"]);
  });
});

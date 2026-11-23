'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const express = require('express');
const http = require('http');

const { getDataDir } = require('../scripts/core/common-utils');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { router: jobsRouter } = require('../src/routes/jobs');

async function runTests() {
  console.log('\n🧪 Phase 113 Verification: Opt-In Reformulations, Zero Silent Deletion & Universal Thorough Gap Extraction');

  // -----------------------------------------------------------------------
  // Test 1: Zero Silent Bullet Deletion (retains >6 master bullets, flags optional deletion suggestions)
  // -----------------------------------------------------------------------
  const eightBulletProfile = {
    name: 'Jordan Lee',
    title: 'Operations Manager',
    summary: 'Operations Manager specializing in Lean Six Sigma and warehouse logistics.',
    skills: ['Lean Six Sigma', 'SAP', 'Inventory Management'],
    experience: [{
      title: 'Operations Manager',
      company: 'Global Logistics Ltd',
      dates: '2020 - 2025',
      bullets: [
        'Directed Lean Six Sigma process improvements across 4 distribution centers.',
        'Managed SAP inventory reconciliation and vendor SLAs for 120+ SKUs.',
        'Directed Lean Six Sigma process improvements across four regional distribution centers.', // near-duplicate
        'Coordinated quarterly safety audits and OSHA compliance training.',
        'Supervised 25 warehouse associates across day and night shifts.',
        'Negotiated freight carrier contracts for regional LTL shipping.',
        'Maintained daily KPI scorecards for on-time dispatch metrics.',
        'Organized annual team offsites and community volunteer days.' // low relevance beyond 6
      ]
    }]
  };
  const opsJob = {
    title: 'Supply Chain Operations Manager',
    company: 'Pacific Freight',
    location: 'Vancouver, Canada',
    description: 'Requirements:\n- Lean Six Sigma, SAP, Supply Chain Planning, Demand Forecasting, Procurement\nResponsibilities:\n- Lead warehouse inventory and freight carrier operations.',
    key_matched_skills: ['SAP'] // partial feed skills must NOT skip full JD extraction!
  };

  const draftedOps = await draftTailoredApplication(eightBulletProfile, opsJob, { skipLlm: true });
  assert.strictEqual(
    draftedOps.tailoredExperience[0].bullets.length,
    8,
    'All 8 master resume bullets must be retained by default (no silent slicing)'
  );
  assert.ok(
    Array.isArray(draftedOps.suggestedDeletions) && draftedOps.suggestedDeletions.length >= 1,
    'Near-duplicate or low-relevance bullets should be surfaced as optional suggestedDeletions'
  );
  // Full JD extraction must run even though key_matched_skills had ['SAP']
  const opsGapsLower = draftedOps.gapAnalysis.gap.map(g => g.toLowerCase());
  assert.ok(
    opsGapsLower.some(g => g.includes('supply chain') || g.includes('demand forecasting') || g.includes('procurement')),
    `Expected missing JD skills (Supply Chain Planning / Demand Forecasting / Procurement) even when key_matched_skills was non-empty, got: ${draftedOps.gapAnalysis.gap.join(', ')}`
  );
  console.log('  ✅ Test 1: 100% master bullets retained (>6), deletion suggestions generated, and full JD gaps extracted');

  // -----------------------------------------------------------------------
  // Test 2: Compound Skill Preservation & Zero Half-Words Across 3 Diverse Industries
  // -----------------------------------------------------------------------
  // 2a. Data / Analytics
  const dataJd = 'Qualifications:\n- Strong expertise in Data Analysis, Financial Modeling, and SQL Server.\n- Experience with Tableau and A/B Testing.';
  const dataRes = extractRoleRequirements(dataJd, { skills: ['SQL Server'], experience: [] }, { targetRole: 'Data Analyst' });
  const toLowerList = (arr) => (Array.isArray(arr) ? arr : []).map(s => String(typeof s === 'string' ? s : (s?.term || s?.skill || s?.name || '')).toLowerCase());
  const dataAll = [...toLowerList(dataRes.existing), ...toLowerList(dataRes.supportedByResume), ...toLowerList(dataRes.hardGap)];
  assert.ok(dataAll.some(s => s.includes('data analysis')), `Expected intact "Data Analysis", got: ${dataAll.join(', ')}`);
  assert.ok(!dataAll.includes('data') && !dataAll.includes('analysis'), 'Must NOT split "Data Analysis" into "Data" and "Analysis"');
  assert.ok(dataAll.some(s => s.includes('financial modeling')), `Expected intact "Financial Modeling", got: ${dataAll.join(', ')}`);

  // 2b. Healthcare / Nursing
  const nurseJd = 'Requirements:\n- Active RN license, Patient Care, Clinical Audit, and Electronic Health Records (Epic).\n- BLS and ACLS certification required.';
  const nurseRes = extractRoleRequirements(nurseJd, { skills: ['RN', 'BLS'], experience: [] }, { targetRole: 'Registered Nurse' });
  const nurseGaps = toLowerList(nurseRes.hardGap);
  assert.ok(nurseGaps.some(s => s.includes('patient care') || s.includes('clinical audit') || s.includes('epic') || s.includes('acls')), `Expected clinical gaps, got: ${nurseGaps.join(', ')}`);
  assert.ok(!nurseGaps.includes('patient') && !nurseGaps.includes('care'), 'Must NOT split "Patient Care" into half-words');

  // 2c. Finance / Accounting
  const finJd = 'Requirements:\n- CPA designation, General Ledger, SEC Reporting, and Regulatory Compliance.';
  const finRes = extractRoleRequirements(finJd, { skills: ['General Ledger'], experience: [] }, { targetRole: 'Senior Accountant' });
  const finGaps = toLowerList(finRes.hardGap);
  assert.ok(finGaps.some(s => s.includes('sec reporting') || s.includes('regulatory compliance') || s.includes('cpa')), `Expected finance gaps, got: ${finGaps.join(', ')}`);
  assert.ok(!finGaps.includes('reporting') && !finGaps.includes('compliance'), 'Must NOT emit standalone half-words "reporting" or "compliance"');
  console.log('  ✅ Test 2: Compound skills preserved without half-words across Data, Healthcare & Finance');

  // -----------------------------------------------------------------------
  // Test 3: Opt-In Reformulation & Opt-In Deletion in POST /api/jobs/build-artifacts
  // -----------------------------------------------------------------------
  const testId = `phase113_test_${Date.now()}`;
  const tailoredDir = path.join(getDataDir(), 'tailored', testId);
  fs.mkdirSync(tailoredDir, { recursive: true });
  const jsonPath = path.join(tailoredDir, 'resume.json');
  const initialRecord = {
    jobId: testId,
    title: 'Clinical Nurse Specialist',
    company: 'Mercy Hospital',
    location: 'Toronto, Canada',
    tailored_role_title: 'Clinical Nurse Specialist',
    tailored_summary: 'Registered Nurse with ICU and EHR experience.',
    categorized_skills: [{ category: 'Clinical', skills: ['Epic', 'ACLS'] }],
    tailored_experience: [{
      title: 'Registered Nurse',
      company: 'City General',
      dates: '2021 - 2025',
      bullets: [
        'Rewritten bullet A with JD phrasing.',
        'Rewritten bullet B with JD phrasing.',
        'Optional low-relevance bullet C.'
      ]
    }],
    tailoring_diff: {
      rolesDiff: [{
        bullets: [
          { status: 'reformulated', originalText: 'Original bullet A.', tailoredText: 'Rewritten bullet A with JD phrasing.' },
          { status: 'reformulated', originalText: 'Original bullet B.', tailoredText: 'Rewritten bullet B with JD phrasing.' },
          { status: 'unchanged', originalText: 'Optional low-relevance bullet C.', tailoredText: 'Optional low-relevance bullet C.' }
        ]
      }]
    },
    cover_letter: 'Dear Hiring Team, I am applying for Clinical Nurse Specialist.'
  };
  fs.writeFileSync(jsonPath, JSON.stringify(initialRecord, null, 2), 'utf8');

  const app = express();
  app.use(express.json());
  app.use('/api/jobs', jobsRouter);
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;

  try {
    // 3a. No approvals yet (all pending) -> MUST use original bullets and keep bullet C!
    const pendingRes = await fetch(`http://127.0.0.1:${port}/api/jobs/build-artifacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: testId, approvedReformulations: {}, approvedDeletions: {} })
    });
    const pendingData = await pendingRes.json();
    assert.strictEqual(pendingData.success, true);
    assert.deepStrictEqual(
      pendingData.appliedJob.tailored_experience[0].bullets,
      ['Original bullet A.', 'Original bullet B.', 'Optional low-relevance bullet C.'],
      'Pending reformulations must NOT be applied and suggested deletions must NOT be removed unless explicitly approved'
    );

    // Restore initial tailored_experience and tailoring_diff before second build-artifacts call
    fs.writeFileSync(jsonPath, JSON.stringify(initialRecord, null, 2), 'utf8');

    // 3b. Explicitly approve reformulation 0:0 ONLY and deletion 0:2 ONLY
    const approvedRes = await fetch(`http://127.0.0.1:${port}/api/jobs/build-artifacts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId: testId,
        approvedReformulations: { '0:0': true },
        approvedDeletions: { '0:2': true }
      })
    });
    const approvedData = await approvedRes.json();
    assert.strictEqual(approvedData.success, true);
    assert.deepStrictEqual(
      approvedData.appliedJob.tailored_experience[0].bullets,
      ['Rewritten bullet A with JD phrasing.', 'Original bullet B.'],
      'Only explicitly approved reformulation (0:0) applies, unapproved (0:1) stays original, approved deletion (0:2) is omitted'
    );
    console.log('  ✅ Test 3: Strictly opt-in reformulations & deletions verified in build-artifacts');
  } finally {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(tailoredDir, { recursive: true, force: true });
  }

  console.log('\n🎉 Phase 113 Verification Complete (All Passed)\n');
}

runTests().catch(err => {
  console.error('❌ Phase 113 test failed:', err);
  process.exit(1);
});

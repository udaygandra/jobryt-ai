/**
 * Phase 144: Long-Term Performance Architecture & Scan Responsiveness Regression Suite
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { resolveTermToConcept } = require('../scripts/core/taxonomy-resolver');
const { reconcileJobSkills } = require('../scripts/engine/tailor-gap-classifier');

async function run() {
  console.log('=== Phase 144 Performance & Scan Responsiveness Suite ===');

  // [1] O(1) Taxonomy Resolver Parity & Speed across all professions
  {
    // Warm up taxonomy index once
    const c1 = resolveTermToConcept('Cloud Computing', 'NOC');
    assert(c1 && c1.matchKind === 'exact', 'Cloud Computing must resolve as exact concept');
    const c2 = resolveTermToConcept('Python', 'ONET');
    assert(c2 && c2.matchKind === 'partial_label', 'Python must remain partial_label (not umbrella)');
    const c3 = resolveTermToConcept('Electronic Health Records', 'ONET');
    assert(c3, 'Healthcare EHR concept must resolve');
    const c4 = resolveTermToConcept('Financial Reporting', 'ONET');
    assert(c4, 'Finance Financial Reporting concept must resolve');

    const sampleTerms = [
      'CI/CD', 'Python', 'Kubernetes', 'SQL', 'React', 'Epic EHR', 'Triage', 'ACLS',
      'GAAP', 'IFRS 16', 'SOX 404', 'AutoCAD', 'BIM', 'PLC', 'OSHA 30', 'Lean Six Sigma',
      'Salesforce', 'SEO', 'Contract Lifecycle Management', 'Curriculum Design'
    ];
    const t0 = Date.now();
    for (let i = 0; i < 25; i++) {
      for (const term of sampleTerms) resolveTermToConcept(term, 'NOC');
    }
    const elapsed = Date.now() - t0;
    assert(elapsed < 100, `500 taxonomy lookups must complete in < 100ms, took ${elapsed}ms`);
    console.log(`  [PASS] 1. O(1) taxonomy resolver: 500 lookups in ${elapsed}ms across tech/healthcare/finance/trades`);
  }

  // [2] Multi-domain reconcileJobSkills speed (< 50ms/job after index warmup)
  {
    const profiles = [
      {
        name: 'Nurse Persona',
        skills: ['RN', 'ICU', 'Epic EHR', 'Triage', 'BLS', 'Patient Care'],
        experience: [{ title: 'Critical Care Nurse', bullets: ['Managed ventilator patients in 24-bed ICU using Epic EHR.'] }]
      },
      {
        name: 'Finance Persona',
        skills: ['CPA', 'GAAP', 'IFRS', 'General Ledger', 'Excel', 'SOX 404'],
        experience: [{ title: 'Senior Auditor', bullets: ['Led SOX 404 internal control audits and monthly GAAP reconciliations.'] }]
      }
    ];
    const jds = [
      { title: 'ICU Registered Nurse', cands: ['RN', 'ICU', 'Epic EHR', 'ACLS', 'Triage', 'BLS', 'Telemetry', 'Patient Care'] },
      { title: 'Senior Financial Auditor', cands: ['CPA', 'GAAP', 'IFRS', 'SOX 404', 'General Ledger', 'SAP FICO', 'Excel'] }
    ];
    // Warmup
    reconcileJobSkills(jds[0].cands, profiles[0], { targetRole: jds[0].title });
    const t0 = Date.now();
    for (let i = 0; i < 2; i++) {
      const res = reconcileJobSkills(jds[i].cands, profiles[i], { targetRole: jds[i].title });
      assert(res.key_matched_skills.length >= 3, `Expected >= 3 matched skills for ${jds[i].title}`);
    }
    const elapsed = Date.now() - t0;
    assert(elapsed < 150, `Multi-domain reconcileJobSkills x2 should be < 150ms, took ${elapsed}ms`);
    console.log(`  [PASS] 2. Multi-domain reconcileJobSkills x2 completed in ${elapsed}ms`);
  }

  // [3] O(1) jobsDb.getJobCounts() accuracy on isolated temp DB
  {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p144-counts-'));
    const prevDataDir = process.env.DATA_DIR;
    try {
      process.env.DATA_DIR = tmpDataDir;
      delete require.cache[require.resolve('../scripts/core/jobs-db')];
      const jobsDb = require('../scripts/core/jobs-db');
      jobsDb.savePendingJob({ id: 'p1', title: 'HVAC Technician', company: 'BuildCo', match_score: 85 });
      jobsDb.savePendingJob({ id: 'p2', title: 'Clinical Pharmacist', company: 'MedCo', match_score: 90 });
      jobsDb.markJobsSeen(['p1', 'p2', 'p3']);
      const counts = jobsDb.getJobCounts();
      assert.strictEqual(counts.pending, 2);
      assert.strictEqual(counts.seen, 3);
      assert.strictEqual(counts.applied, 0);
      assert.strictEqual(counts.rejected, 0);
      jobsDb.getDb().close();
    } finally {
      delete require.cache[require.resolve('../scripts/core/jobs-db')];
      if (prevDataDir === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = prevDataDir;
      try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
    }
    console.log('  [PASS] 3. O(1) jobsDb.getJobCounts() matches SQLite counts');
  }

  // [4] Server /api/health, Dockerfile HEALTHCHECK & scan-first ordering checks
  {
    const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    assert(serverSrc.includes("app.get('/api/health'"), 'server.js must expose 0ms /api/health');
    assert(serverSrc.includes('jobsDb.getJobCounts()'), '/api/status must use O(1) jobsDb.getJobCounts()');
    const dockerfile = fs.readFileSync(path.join(__dirname, '..', 'Dockerfile'), 'utf8');
    assert(dockerfile.includes('/api/health'), 'Dockerfile HEALTHCHECK must probe /api/health');
    const jobsRouteSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'jobs.js'), 'utf8');
    assert(jobsRouteSrc.includes('computeProfileLedgerFingerprint') && jobsRouteSrc.includes('setImmediate'), '/api/jobs/pending must use profile-fingerprinted skip + setImmediate yielding');
    console.log('  [PASS] 4. Server /api/health, Dockerfile HEALTHCHECK & non-blocking feed architecture verified');
  }

  console.log('=== ALL PHASE 144 PERFORMANCE CHECKS PASSED ===');
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

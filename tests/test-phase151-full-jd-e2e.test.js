/**
 * tests/test-phase151-full-jd-e2e.test.js
 *
 * Wave 3 Comprehensive Multi-Industry & Multi-Country Full-JD E2E Verification Suite:
 *   1. UI confidence surface syntax & universal terminology check (Full JD / Preview only — provisional / Load full description).
 *   2. 6-Profession x 5-Country pipeline scan hydration, bottom-half skill recall, preview non-inflation & confidence tiers.
 *   3. Mandatory language veto verification (fires when profile declares languages lacking required language; silent when undeclared).
 *   4. Live HTTP Express E2E: POST /api/jobs/:id/refresh-details atomic rescore + SQLite match_score persistence.
 *   5. Live HTTP Stop Scan during hydration (< 2s) + immediate clean re-scan (0 HTTP 409/500).
 *   6. Strict 0-byte mutation to real user data/ & .env files (SHA-256 verified).
 */

'use strict';

const assert = require('assert');
const crypto = require('crypto');
const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.resolve(__dirname, '..');
const REAL_DATA_FILES = [
  path.join(ROOT_DIR, 'data', 'profiles', 'master-profile.json'),
  path.join(ROOT_DIR, 'data', 'config', 'settings.json'),
  path.join(ROOT_DIR, 'data', 'tracking', 'jobs.db'),
  path.join(ROOT_DIR, '.env')
];

function sha256IfExists(filePath) {
  if (!fs.existsSync(filePath)) return 'MISSING';
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

async function run() {
  console.log('=== Phase 151: Multi-Industry & Multi-Country Full-JD Scoring E2E Suite ===');

  const beforeHashes = Object.fromEntries(REAL_DATA_FILES.map(f => [f, sha256IfExists(f)]));

  // [1] UI Confidence Surface & Universal Terminology Verification
  {
    const oppPath = path.join(ROOT_DIR, 'public', 'js', 'opportunities.js');
    const oppCode = fs.readFileSync(oppPath, 'utf8');
    assert.doesNotThrow(() => new vm.Script(oppCode, { filename: 'opportunities.js' }), 'opportunities.js must have valid JS syntax');
    assert(oppCode.includes('Full JD'), 'Job card must render Full JD confidence badge');
    assert(oppCode.includes('Preview only — provisional'), 'Job card must render universal provisional preview badge');
    assert(oppCode.includes('Employer page could not be loaded; score is provisional'), 'Provisional badge must include clear tooltip');
    assert(oppCode.includes('Load full description') && oppCode.includes('loadFullDescriptionAndRescore'), 'Job card must expose 1-click Load full description action');
    console.log('  [PASS] 1. UI confidence badge, tooltip, and 1-click Load full description button verified');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p151-e2e-'));
  const prevDataDir = process.env.DATA_DIR;
  const prevEnvFile = process.env.ENV_FILE;

  try {
    process.env.DATA_DIR = tmpDir;
    process.env.ENV_FILE = path.join(tmpDir, '.env.e2e');
    fs.mkdirSync(path.join(tmpDir, 'profiles'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'config'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'tracking'), { recursive: true });

    const clearModCache = () => {
      for (const mod of [
        '../scripts/core/common-utils',
        '../scripts/core/settings-helper',
        '../scripts/core/jobs-db',
        '../scripts/engine/adaptive-concurrency',
        '../scripts/engine/jd-fetcher',
        '../scripts/engine/requirement-extractor',
        '../scripts/engine/node-logic',
        '../src/routes/profile',
        '../src/routes/pipeline',
        '../src/routes/jobs'
      ]) {
        try { delete require.cache[require.resolve(mod)]; } catch (_) {}
      }
    };

    clearModCache();
    const jobsDb = require('../scripts/core/jobs-db');
    const { computeHeuristicScore, runParseScore } = require('../scripts/engine/node-logic');
    const { executePipelineScan } = require('../src/routes/pipeline');
    const { router: jobsRouter } = require('../src/routes/jobs');
    const { router: pipelineRouter } = require('../src/routes/pipeline');

    // [2] 6 Professions x 5 Countries Full-JD Scan Hydration vs Unreachable Preview Matrix
    const personas = [
      {
        domain: 'Healthcare (UK)',
        countryScope: 'GB',
        location: 'London, United Kingdom',
        profile: {
          name: ' Amelia Clarke',
          role: 'ICU Registered Nurse',
          languages: ['English'],
          skills: ['RN', 'ICU', 'ACLS', 'BLS', 'Epic EHR', 'Triage', 'Patient Care'],
          experience: [{ title: 'ICU Registered Nurse', company: 'NHS Trust', bullets: ['Delivered critical care in 20-bed ICU using Epic EHR and ACLS protocols.'] }]
        },
        fullUrl: 'https://nhs-careers-sim.org.uk/jobs/icu-rn-101',
        blockedUrl: 'https://blocked-agency-sim.co.uk/jobs/icu-rn-102',
        previewSnippet: 'ICU Registered Nurse needed at leading London hospital trust for acute ward coverage and...',
        fullJd: `About Our Hospital Trust:\n${'We serve diverse communities across Greater London with compassionate acute medicine.\n'.repeat(12)}\nResponsibilities:\n- Manage ventilated patients and acute triage workflows across the Intensive Care Unit.\n- Document bedside assessments accurately in Epic EHR.\nQualifications & Required Skills:\n- Active RN registration, ACLS, BLS, ICU critical care experience, and Epic EHR proficiency.`
      },
      {
        domain: 'Finance & Audit (Canada)',
        countryScope: 'CA',
        location: 'Toronto, ON',
        profile: {
          name: 'Liam Tremblay',
          role: 'Senior Financial Auditor',
          languages: ['English'],
          skills: ['CPA', 'GAAP', 'IFRS', 'SOX 404', 'General Ledger', 'Excel', 'Financial Reporting'],
          experience: [{ title: 'Senior Auditor', company: 'Maple Assurance', bullets: ['Executed SOX 404 internal control audits and IFRS/GAAP financial statement reviews.'] }]
        },
        fullUrl: 'https://fin-careers-sim.ca/jobs/auditor-201',
        blockedUrl: 'https://blocked-board-sim.ca/jobs/auditor-202',
        previewSnippet: 'Senior Financial Auditor opportunity in downtown Toronto supporting quarterly statutory filings and...',
        fullJd: `Organization Overview:\n${'Leading Canadian financial institution committed to governance and transparency.\n'.repeat(12)}\nKey Accountabilities:\n- Lead annual SOX 404 audits and review quarterly General Ledger reconciliations.\nRequired Qualifications:\n- CPA designation, strong IFRS and GAAP expertise, SOX 404 testing, and advanced Excel modeling.`
      },
      {
        domain: 'Operations & Supply Chain (Singapore)',
        countryScope: 'SG',
        location: 'Singapore',
        profile: {
          name: 'Wei Lin Tan',
          role: 'Supply Chain Manager',
          languages: ['English', 'Mandarin'],
          skills: ['Supply Chain', 'Lean Six Sigma', 'SAP ERP', 'Procurement', 'Inventory Management'],
          experience: [{ title: 'Supply Chain Lead', company: 'APAC Logistics', bullets: ['Optimized regional inventory and SAP ERP procurement using Lean Six Sigma.'] }]
        },
        fullUrl: 'https://apac-ops-sim.sg/jobs/scm-301',
        blockedUrl: 'https://blocked-ops-sim.sg/jobs/scm-302',
        previewSnippet: 'Supply Chain Manager in Singapore overseeing regional distribution centers and cross-border...',
        fullJd: `Company Background:\n${'Regional distribution network connecting ASEAN manufacturing hubs.\n'.repeat(12)}\nResponsibilities:\n- Direct end-to-end procurement, warehouse inventory turns, and vendor SLAs.\nRequirements:\n- 5+ years experience with SAP ERP, Lean Six Sigma process improvement, Procurement, and Inventory Management.`
      },
      {
        domain: 'Civil Engineering (Germany)',
        countryScope: 'DE',
        location: 'Munich, Germany',
        profile: {
          name: 'Lukas Weber',
          role: 'Structural Civil Engineer',
          languages: ['English', 'German'],
          skills: ['AutoCAD', 'BIM', 'Revit', 'Structural Analysis', 'FEA'],
          experience: [{ title: 'Civil Engineer', company: 'BauPlan GmbH', bullets: ['Designed reinforced concrete bridges using AutoCAD, BIM Revit, and FEA structural analysis.'] }]
        },
        fullUrl: 'https://bau-careers-sim.de/jobs/civil-401',
        blockedUrl: 'https://blocked-bau-sim.de/jobs/civil-402',
        previewSnippet: 'Structural Civil Engineer in Munich for major transit infrastructure and bridge modernization...',
        fullJd: `Über Uns:\n${'Infrastructure engineering consultancy delivering sustainable transit bridges across Bavaria.\n'.repeat(12)}\nResponsibilities:\n- Perform finite element structural calculations and coordinate 3D BIM models.\nQualifications:\n- Proficient in AutoCAD, BIM, Revit, FEA, and Structural Analysis. Fluent German required.`
      },
      {
        domain: 'Software & Cloud (USA)',
        countryScope: 'US',
        location: 'Remote',
        profile: {
          name: 'Maya Patel',
          role: 'Cloud Software Engineer',
          languages: ['English'],
          skills: ['Python', 'AWS', 'Kubernetes', 'Terraform', 'Docker', 'SQL'],
          experience: [{ title: 'Cloud Engineer', company: 'Nimbus Systems', bullets: ['Built Python microservices on AWS EKS Kubernetes provisioned with Terraform.'] }]
        },
        fullUrl: 'https://cloud-careers-sim.com/jobs/swe-501',
        blockedUrl: 'https://blocked-cloud-sim.com/jobs/swe-502',
        previewSnippet: 'Cloud Software Engineer (Remote) joining our platform reliability organization to scale...',
        fullJd: `Company Mission:\n${'Cloud-native observability platform serving global enterprise engineering teams.\n'.repeat(12)}\nWhat You Will Do:\n- Architect resilient backend services and infrastructure-as-code pipelines.\nWhat You Bring:\n- Hands-on production expertise in Python, AWS, Kubernetes, Terraform, Docker, and SQL.`
      },
      {
        domain: 'Legal & Compliance (Australia)',
        countryScope: 'AU',
        location: 'Sydney, Australia',
        profile: {
          name: 'Oliver Bennett',
          role: 'Regulatory Compliance Specialist',
          languages: ['English'],
          skills: ['Regulatory Compliance', 'Contract Lifecycle Management', 'Risk Assessment', 'Audit'],
          experience: [{ title: 'Compliance Specialist', company: 'Harbour Financial', bullets: ['Managed Regulatory Compliance frameworks, Risk Assessment reviews, and Contract Lifecycle Management.'] }]
        },
        fullUrl: 'https://legal-careers-sim.com.au/jobs/comp-601',
        blockedUrl: 'https://blocked-legal-sim.com.au/jobs/comp-602',
        previewSnippet: 'Regulatory Compliance Specialist in Sydney supporting governance frameworks and enterprise...',
        fullJd: `About Harbour Group:\n${'Trusted Australasian financial and corporate advisory group.\n'.repeat(12)}\nKey Duties:\n- Oversee statutory compliance reviews, internal risk assessments, and contract governance.\nEssential Criteria:\n- Proven Regulatory Compliance, Contract Lifecycle Management, Risk Assessment, and Audit experience.`
      }
    ];

    for (const p of personas) {
      jobsDb.clearPipelineData();
      fs.writeFileSync(path.join(tmpDir, 'profiles', 'master-profile.json'), JSON.stringify(p.profile, null, 2));
      fs.writeFileSync(path.join(tmpDir, 'config', 'settings.json'), JSON.stringify({
        target_titles: [p.profile.role],
        locations: [p.location],
        country_scope: p.countryScope,
        work_type: 'Open to All',
        score_threshold: 50,
        freshness_hours: 72,
        boards_enabled: { adzuna: true, linkedin: true }
      }, null, 2));

      const rawJobs = [
        {
          id: `full_${p.countryScope}`,
          source: 'adzuna',
          title: p.profile.role,
          company: `HydratedEmployer_${p.countryScope}`,
          location: p.location,
          created: new Date().toISOString(),
          url: p.fullUrl,
          redirect_url: p.fullUrl,
          description: p.previewSnippet
        },
        {
          id: `prev_${p.countryScope}`,
          source: 'linkedin',
          title: p.profile.role,
          company: `BlockedEmployer_${p.countryScope}`,
          location: p.location,
          created: new Date().toISOString(),
          url: p.blockedUrl,
          redirect_url: p.blockedUrl,
          description: p.previewSnippet
        }
      ];

      const scanRes = await executePipelineScan({
        injectedRawJobs: rawJobs,
        skipLLM: true,
        skipValidation: true,
        hostSpacingMs: 5,
        targetTitles: [p.profile.role],
        targetLocations: [p.location],
        countryScope: p.countryScope,
        minScore: 50,
        hydrateFn: async (url, existing) => (url === p.fullUrl ? p.fullJd : existing)
      });

      assert.strictEqual(scanRes.success, true, `${p.domain}: scan must succeed`);
      assert.strictEqual(scanRes.stats.hydratedFullCount, 1, `${p.domain}: 1 job must hydrate to full JD`);
      assert.strictEqual(scanRes.stats.hydratedPreviewCount, 1, `${p.domain}: 1 unreachable job must remain preview`);

      const fullJob = jobsDb.findJobRecord(`adzuna_full_${p.countryScope}`);
      const prevJob = jobsDb.findJobRecord(`linkedin_prev_${p.countryScope}`);
      assert(fullJob && fullJob.jd_completeness === 'full', `${p.domain}: hydrated job must be jd_completeness=full`);
      assert.strictEqual(fullJob.score_confidence, 'high', `${p.domain}: hydrated job with >=3 skills must have high confidence`);
      assert(fullJob.key_matched_skills.length >= 3, `${p.domain}: hydrated job must recall bottom-half skills (got ${fullJob.key_matched_skills.length})`);

      assert(prevJob && prevJob.jd_completeness === 'preview', `${p.domain}: unreachable job must be jd_completeness=preview`);
      assert.strictEqual(prevJob.score_confidence, 'low', `${p.domain}: unreachable preview must have low confidence`);
      assert(fullJob.score > prevJob.score, `${p.domain}: full-JD strong match (${fullJob.score}) must outscore unverified 0-skill preview (${prevJob.score})`);
    }
    console.log('  [PASS] 2. 6-Profession x 5-Country Full-JD hydration, bottom-half recall & provisional confidence verified');

    // [3] Mandatory Language Veto (Enforced when profile declares languages; silent when profile omits languages)
    {
      const frenchJd = `Responsibilities:\n- Lead financial audits and SOX 404 reviews.\nQualifications:\n- CPA, GAAP, IFRS, General Ledger. Bilingual French is mandatory for client regulatory reporting.`;
      const englishOnlyAuditor = {
        name: 'Sarah Jenkins',
        target_titles: ['Senior Financial Auditor'],
        locations: ['Remote'],
        languages: ['English'],
        skills: ['CPA', 'GAAP', 'IFRS', 'SOX 404', 'General Ledger']
      };
      const undeclaredLangAuditor = {
        name: 'Sarah Jenkins',
        target_titles: ['Senior Financial Auditor'],
        locations: ['Remote'],
        skills: ['CPA', 'GAAP', 'IFRS', 'SOX 404', 'General Ledger']
      };

      const vetoedHeur = computeHeuristicScore({ title: 'Senior Financial Auditor', location: 'Remote', description: frenchJd, jd_completeness: 'full' }, englishOnlyAuditor, { score_threshold: 60 });
      assert(vetoedHeur.score <= 32 && vetoedHeur.should_apply === false, `Expected language veto <= 32, got ${vetoedHeur.score}`);
      assert(vetoedHeur.disqualification_reasons.some(r => /French/i.test(r)), 'Disqualification reason must cite missing French');

      const vetoedParse = runParseScore({
        json: {
          title: 'Senior Financial Auditor',
          location: 'Remote',
          description: frenchJd,
          jd_completeness: 'full',
          rawText: JSON.stringify({
            key_matched_skills: ['CPA', 'GAAP', 'IFRS', 'SOX 404'],
            missing_skills: [],
            breakdown: { skills_fit_score: 92, seniority_fit_score: 88, title_fit_score: 92 }
          })
        }
      }, englishOnlyAuditor, { score_threshold: 60 }).json;
      assert(vetoedParse.score <= 32 && vetoedParse.should_apply === false, `Expected runParseScore language veto <= 32, got ${vetoedParse.score}`);

      const noVetoWhenUndeclared = computeHeuristicScore({ title: 'Senior Financial Auditor', location: 'Remote', description: frenchJd, jd_completeness: 'full' }, undeclaredLangAuditor, { score_threshold: 60 });
      assert(noVetoWhenUndeclared.score >= 75, `Legacy profile with no declared languages must NOT be vetoed (got ${noVetoWhenUndeclared.score})`);
      console.log('  [PASS] 3. Mandatory language veto fires accurately & skips profiles without declared languages');
    }

    // [4] Live HTTP Express E2E: POST /api/jobs/:id/refresh-details Atomic Rescore + POST /api/pipeline/stop < 2s
    {
      jobsDb.clearPipelineData();
      const financeProfile = personas[1].profile;
      fs.writeFileSync(path.join(tmpDir, 'profiles', 'master-profile.json'), JSON.stringify(financeProfile, null, 2));
      fs.writeFileSync(path.join(tmpDir, 'config', 'settings.json'), JSON.stringify({
        target_titles: ['Senior Financial Auditor'],
        locations: ['Remote'],
        country_scope: 'GLOBAL',
        work_type: 'Remote',
        score_threshold: 60,
        freshness_hours: 72,
        boards_enabled: { adzuna: true }
      }, null, 2));

      const app = express();
      app.use(express.json());
      app.use('/api/jobs', jobsRouter);
      app.use('/api/pipeline', pipelineRouter);

      const server = await new Promise(resolve => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });
      const baseUrl = `http://127.0.0.1:${server.address().port}`;

      try {
        // Seed a provisional preview job into pending_jobs
        const provisionalJobId = 'adzuna_refresh_rescore_901';
        jobsDb.savePendingJob({
          id: provisionalJobId,
          job_id: provisionalJobId,
          source: 'adzuna',
          title: 'Senior Financial Auditor',
          company: 'Global Assurance Corp',
          location: 'Remote',
          job_url: 'https://assurance-sim.ca/jobs/901',
          description: 'Senior Financial Auditor opening supporting annual governance reviews and...',
          jd_completeness: 'preview',
          score_confidence: 'low',
          score: 68,
          match_score: 68
        });

        // Inject mock full-JD hydrator for refresh-details
        jobsRouter._setTestHydrateFn(async () => personas[1].fullJd);

        const refreshRes = await fetch(`${baseUrl}/api/jobs/${encodeURIComponent(provisionalJobId)}/refresh-details`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skipLLM: true })
        });
        assert.strictEqual(refreshRes.status, 200, 'refresh-details must return HTTP 200');
        const refreshData = await refreshRes.json();

        assert.strictEqual(refreshData.success, true);
        assert.strictEqual(refreshData.hydrated, true, 'refresh-details must report hydrated=true');
        assert.strictEqual(refreshData.rescored, true, 'refresh-details must report rescored=true');
        assert.strictEqual(refreshData.jd_completeness, 'full');
        assert.strictEqual(refreshData.score_confidence, 'high');
        assert(refreshData.score > 68, `Expected full-JD rescore > 68 provisional baseline, got ${refreshData.score}`);
        assert(refreshData.key_matched_skills.length >= 3, 'Rescored full JD must populate key_matched_skills');

        // Verify SQLite pending_jobs.match_score column AND payload_json updated atomically
        const dbRow = jobsDb.getDb().prepare('SELECT match_score, raw_jd_text, payload_json FROM pending_jobs WHERE id = ?').get(provisionalJobId);
        assert.strictEqual(dbRow.match_score, refreshData.score, 'SQLite pending_jobs.match_score column must match rescored value');
        assert(dbRow.raw_jd_text && dbRow.raw_jd_text.length > 900, 'SQLite raw_jd_text must persist full JD');
        const dbPayload = JSON.parse(dbRow.payload_json);
        assert.strictEqual(dbPayload.score_confidence, 'high');

        // Live HTTP Scan -> Stop Scan (< 2s) -> Clean Re-Scan (0 HTTP 409/500)
        const slowHttpJobs = Array.from({ length: 40 }, (_, i) => ({
          id: `http_stop_${i}`,
          source: 'adzuna',
          title: `Senior Financial Auditor #${i}`,
          company: `AuditFirm_${i}`,
          location: 'Remote',
          created: new Date().toISOString(),
          url: `https://firm${i % 3}.sim.ca/jobs/${i}`,
          redirect_url: `https://firm${i % 3}.sim.ca/jobs/${i}`,
          description: 'Short preview snippet...'
        }));

        const runHttpPromise = executePipelineScan({
          injectedRawJobs: slowHttpJobs,
          skipLLM: true,
          skipValidation: true,
          hydrationConcurrency: 4,
          hostSpacingMs: 10,
          targetTitles: ['Senior Financial Auditor'],
          targetLocations: ['Remote'],
          countryScope: 'GLOBAL',
          hydrateFn: async (_url, _snip, { signal }) => {
            await new Promise((resolve, reject) => {
              const t = setTimeout(resolve, 4000);
              if (signal) {
                signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error('Aborted')); }, { once: true });
              }
            });
            return personas[1].fullJd;
          }
        });

        await new Promise(r => setTimeout(r, 60));
        const tStop0 = Date.now();
        const stopHttpRes = await fetch(`${baseUrl}/api/pipeline/stop`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        assert.strictEqual(stopHttpRes.status, 200, 'POST /api/pipeline/stop must return 200');
        await runHttpPromise;
        const stopElapsed = Date.now() - tStop0;
        assert(stopElapsed < 2000, `Stop Scan via HTTP must complete in < 2000 ms, took ${stopElapsed} ms`);

        // Immediately trigger a fresh HTTP POST /api/pipeline/run -> must return 200 (never 409 stuck mutex!)
        const restartRes = await fetch(`${baseUrl}/api/pipeline/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            injectedRawJobs: [{
              id: 'http_restart_1',
              source: 'adzuna',
              title: 'Senior Financial Auditor',
              company: 'Restart Assurance',
              location: 'Remote',
              created: new Date().toISOString(),
              url: 'https://restart-sim.ca/jobs/1',
              description: personas[1].fullJd
            }],
            skipLLM: true,
            skipValidation: true,
            targetTitles: ['Senior Financial Auditor'],
            targetLocations: ['Remote'],
            countryScope: 'GLOBAL'
          })
        });
        assert.strictEqual(restartRes.status, 200, `Immediate re-scan after Stop Scan must return 200 (got ${restartRes.status})`);
        const restartJson = await restartRes.json();
        assert.strictEqual(restartJson.success, true);

        console.log(`  [PASS] 4. Live HTTP refresh-details rescore (${68} -> ${refreshData.score}), Stop Scan (${stopElapsed}ms < 2s), and immediate Re-Scan (HTTP 200) verified`);
      } finally {
        jobsRouter._setTestHydrateFn(null);
        await new Promise(resolve => server.close(resolve));
      }
    }

    jobsDb.getDb().close();
  } finally {
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    if (prevEnvFile === undefined) delete process.env.ENV_FILE;
    else process.env.ENV_FILE = prevEnvFile;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  for (const f of REAL_DATA_FILES) {
    assert.strictEqual(sha256IfExists(f), beforeHashes[f], `Real user file mutated during E2E test: ${f}`);
  }
  console.log('  [PASS] 5. Zero-byte mutation verified on real user data/ & .env files');
  console.log('=== ALL PHASE 151 MULTI-INDUSTRY & MULTI-COUNTRY E2E CHECKS PASSED ===');
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

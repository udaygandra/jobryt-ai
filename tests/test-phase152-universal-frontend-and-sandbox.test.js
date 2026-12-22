/**
 * tests/test-phase152-universal-frontend-and-sandbox.test.js
 *
 * Phase 152 Universal Fault-Tolerant Feed, Content-Hashed Asset/PWA Delivery,
 * Automatic Test-Process Data Firewall & Build-Time Frontend Gate Verification Suite.
 */

'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.resolve(__dirname, '..');
const REAL_USER_FILES = [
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
  console.log('=== Phase 152: Universal Fault-Tolerant Feed, Content-Hashed Cache & Test Firewall Suite ===');

  const beforeHashes = Object.fromEntries(REAL_USER_FILES.map(f => [f, sha256IfExists(f)]));

  // [1] Build-Time & CI VM Frontend Verifier + Negative Syntax/Fault Checks
  const { verifyFrontend } = require('../scripts/admin/verify-frontend');
  const vfResult = verifyFrontend({ quiet: true });
  assert(vfResult.scriptsChecked >= 11, 'verifyFrontend must check all client scripts + sw.js');
  assert.strictEqual(vfResult.renderedCount, 3, 'verifyFrontend must render 3 healthy cards while isolating 1 poisoned record');

  // Negative check: duplicate const must throw in vm.Script (preventing silent broken deploys)
  assert.throws(() => {
    new vm.Script('const isPartialJd = true;\nconst isPartialJd = false;', { filename: 'dup-check.js' });
  }, /already been declared/);

  const dockerfileSrc = fs.readFileSync(path.join(ROOT_DIR, 'Dockerfile'), 'utf8');
  assert(dockerfileSrc.includes('node scripts/admin/verify-frontend.js'), 'Dockerfile must enforce build-time verify-frontend.js gate');
  console.log('  [PASS] 1. Build-time & CI VM frontend verifier + per-card fault isolation + Dockerfile gate verified');

  // [2] Delegated Global-ID Event Dispatch (Quotes, Backslashes, Colons, Slashes, Unicode)
  {
    const { harness } = vfResult;
    const listEl = harness.elementsById.get('pending-jobs-list');
    const dispatched = [];
    harness.ctx.toggleJobDescription = (id) => dispatched.push(['toggle', id]);
    harness.ctx.loadFullDescriptionAndRescore = (id) => dispatched.push(['loadFull', id]);
    harness.ctx.deleteOpportunity = (id) => dispatched.push(['delete', id]);
    harness.ctx.applyToJob = (id) => dispatched.push(['apply', id]);

    const trickyIds = [
      `adzuna_o'reilly"42\\uk`,
      'job:münchen/civil_99',
      '東京_サプライチェーン_202'
    ];
    for (const rawId of trickyIds) {
      for (const [action, tag] of [
        ['toggle-jd', 'toggle'],
        ['load-full-jd', 'loadFull'],
        ['delete-job', 'delete'],
        ['apply-job', 'apply']
      ]) {
        const fakeBtn = {
          getAttribute(k) {
            if (k === 'data-opp-action') return action;
            if (k === 'data-job-id') return rawId;
            return null;
          },
          closest(sel) { return sel === '[data-opp-action]' ? this : null; }
        };
        listEl.dispatchEvent('click', { target: fakeBtn });
        const last = dispatched[dispatched.length - 1];
        assert.deepStrictEqual(last, [tag, rawId], `Delegated ${action} must preserve exact ID: ${rawId}`);
      }
    }
    console.log('  [PASS] 2. Delegated event dispatch preserved exact IDs across quotes, backslashes, slashes, colons & Unicode');
  }

  // [3] 300-Job x 25 KB localStorage Quota Resilience & Count-vs-DOM Self-Healing Watchdog
  {
    const { harness } = vfResult;
    const largeFullJd = 'Responsibilities & Qualifications:\n' + '- Execute GAAP/IFRS financial audits and Epic EHR clinical workflows.\n'.repeat(350); // ~24.8 KB
    const bigQueue = Array.from({ length: 300 }, (_, i) => ({
      id: `bulk_job_${i}`,
      title: `Global Specialist #${i}`,
      company: `Enterprise_${i}`,
      location: 'Remote',
      source: 'adzuna',
      score: 84,
      description: largeFullJd
    }));

    harness.ctx.persistPendingJobsToLocalCache(bigQueue);
    const cachedRaw = harness.storageMap.get('jobryt_cached_pending_jobs');
    assert(cachedRaw, 'Compact pending cache must be written');
    assert(cachedRaw.length < 300 * 1024, `Compact SWR cache must stay < 300 KB (got ${Math.round(cachedRaw.length / 1024)} KB vs ~7.4 MB raw)`);
    const cachedArr = JSON.parse(cachedRaw);
    assert.strictEqual(cachedArr.length, 150, 'Compact SWR cache must cap item count at 150');
    assert(cachedArr[0].description.length <= 600, 'Compact SWR cache must cap description preview at 600 chars');

    // Simulate QuotaExceededError -> must evict old stale snapshot instead of leaving ghost jobs
    const origSetItem = harness.ctx.localStorage.setItem;
    harness.ctx.localStorage.setItem = () => {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    };
    harness.ctx.persistPendingJobsToLocalCache(bigQueue);
    assert.strictEqual(harness.storageMap.has('jobryt_cached_pending_jobs'), false, 'QuotaExceededError must clear stale cached snapshot');
    harness.ctx.localStorage.setItem = origSetItem;

    // Count-vs-DOM watchdog: status reports 14 pending while #pending-jobs-list is empty -> triggers loadPendingJobs(true)
    const listEl = harness.elementsById.get('pending-jobs-list');
    listEl.innerHTML = '';
    let autoReloadTriggered = 0;
    harness.ctx._bootstrapComplete = true;
    harness.ctx.activeTab = 'feed';
    harness.ctx._lastPendingFeedReconcileAt = 0;
    harness.ctx.loadPendingJobs = (silent) => { autoReloadTriggered += (silent ? 1 : 0); };
    harness.ctx.applyStatusData({ counts: { pending: 14, applied: 2, seen: 50 } });
    assert.strictEqual(autoReloadTriggered, 1, 'Count-vs-DOM watchdog must auto-trigger loadPendingJobs(true) when feed DOM is blank');
    console.log('  [PASS] 3. 300-job x 25 KB localStorage quota compaction, ghost-cache eviction & count-vs-DOM watchdog verified');
  }

  // [4] Zero-Hardcoding SHA-256 Content-Hashed HTML & Network-First PWA Service Worker
  {
    const rawIndex = fs.readFileSync(path.join(ROOT_DIR, 'public', 'index.html'), 'utf8');
    assert(!/\?v=\d+\.\d+\.\d+/i.test(rawIndex), 'public/index.html must not contain hardcoded ?v=x.y.z version strings');

    const rawSw = fs.readFileSync(path.join(ROOT_DIR, 'public', 'sw.js'), 'utf8');
    assert(rawSw.includes('jobryt-pwa-__ASSET_BUILD_HASH__'), 'sw.js must use dynamic __ASSET_BUILD_HASH__ placeholder');
    assert(rawSw.includes('isCodeOrShell') && rawSw.includes('ignoreSearch: true'), 'sw.js must serve HTML/JS/CSS Network-First with offline fallback');

    const serverSrc = fs.readFileSync(path.join(ROOT_DIR, 'server.js'), 'utf8');
    assert(serverSrc.includes('buildPublicShellCache') && serverSrc.includes('no-cache, must-revalidate'), 'server.js must stamp SHA-256 build hash and enforce ETag no-cache revalidation');

    // Verify deterministic hash changes automatically when any asset byte changes
    const tmpPub = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p152-pub-'));
    try {
      fs.mkdirSync(path.join(tmpPub, 'js'), { recursive: true });
      fs.mkdirSync(path.join(tmpPub, 'css'), { recursive: true });
      fs.writeFileSync(path.join(tmpPub, 'index.html'), '<link rel="stylesheet" href="/css/theme.css"><script src="/js/opportunities.js"></script>');
      fs.writeFileSync(path.join(tmpPub, 'sw.js'), "const CACHE_NAME = 'jobryt-pwa-__ASSET_BUILD_HASH__';");
      fs.writeFileSync(path.join(tmpPub, 'css', 'theme.css'), 'body { color: #fff; }');
      fs.writeFileSync(path.join(tmpPub, 'js', 'opportunities.js'), 'window.ok = 1;');

      // Extract & evaluate buildPublicShellCache directly
      const fnMatch = serverSrc.match(/function buildPublicShellCache\(publicDir\)\s*\{[\s\S]*?\n\}/);
      assert(fnMatch, 'buildPublicShellCache function must exist in server.js');
      const buildFn = new Function('fs', 'path', 'crypto', `${fnMatch[0]}; return buildPublicShellCache;`)(fs, path, crypto);

      const pass1 = buildFn(tmpPub);
      assert(/^[0-9a-f]{12}$/.test(pass1.assetBuildHash), 'assetBuildHash must be 12-char SHA-256 hex');
      assert(pass1.stampedIndexHtml.includes(`/js/opportunities.js?h=${pass1.assetBuildHash}`), 'JS tag must be stamped with SHA-256 hash');
      assert(pass1.stampedIndexHtml.includes(`/css/theme.css?h=${pass1.assetBuildHash}`), 'CSS tag must be stamped with SHA-256 hash');
      assert(pass1.stampedSwJs.includes(`jobryt-pwa-${pass1.assetBuildHash}`), 'SW CACHE_NAME must be stamped with SHA-256 hash');

      fs.writeFileSync(path.join(tmpPub, 'js', 'opportunities.js'), 'window.ok = 2;');
      const pass2 = buildFn(tmpPub);
      assert.notStrictEqual(pass1.assetBuildHash, pass2.assetBuildHash, 'Changing 1 byte in JS must rotate SHA-256 build hash automatically');
    } finally {
      try { fs.rmSync(tmpPub, { recursive: true, force: true }); } catch (_) {}
    }
    console.log('  [PASS] 4. Dynamic SHA-256 content-hashed HTML/CSS/JS & Network-First PWA cache rotation verified');
  }

  // [5] Universal Test-Process Data Firewall (blocks DATA_DIR=./data in tests) & Structural Provenance DB Hygiene
  {
    const commonUtils = require('../scripts/core/common-utils');
    assert.strictEqual(commonUtils.isTestExecutionContext(), true, 'isTestExecutionContext() must detect tests/*.js execution');
    assert.strictEqual(commonUtils.isRealProductionDataPath('./data'), true, 'isRealProductionDataPath must flag ./data');
    assert.strictEqual(commonUtils.isRealProductionDataPath(path.join(ROOT_DIR, 'data')), true, 'isRealProductionDataPath must flag <repo>/data');

    const prevDataDir = process.env.DATA_DIR;
    try {
      // Simulate .env having set DATA_DIR=./data inside an un-isolated test
      process.env.DATA_DIR = './data';
      const resolvedDir = commonUtils.getDataDir();
      assert(!commonUtils.isRealProductionDataPath(resolvedDir), `Test firewall must redirect ./data to sandbox, got ${resolvedDir}`);
      assert(resolvedDir.includes('jobryt-test-sandbox-'), `Expected auto-sandbox dir, got ${resolvedDir}`);

      // Explicit isolated temp DATA_DIR override must still be honored
      const customTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p152-custom-'));
      try {
        process.env.DATA_DIR = customTmp;
        assert.strictEqual(commonUtils.getDataDir(), customTmp, 'Explicit isolated temp DATA_DIR must be honored');

        for (const m of ['../scripts/core/jobs-db']) {
          try { delete require.cache[require.resolve(m)]; } catch (_) {}
        }
        const jobsDb = require('../scripts/core/jobs-db');

        // Seed 6 authentic global multi-industry jobs + 3 synthetic test-harness artifacts + 1 user-applied job
        const authenticJobs = [
          { id: 'adzuna_uk_rn_1', source: 'adzuna', title: 'ICU Registered Nurse', company: 'NHS Foundation Trust', job_url: 'https://www.adzuna.co.uk/jobs/details/1001' },
          { id: 'linkedin_ca_fin_2', source: 'linkedin_jobs', title: 'Senior Financial Auditor', company: 'Royal Bank', job_url: 'https://www.linkedin.com/jobs/view/2002' },
          { id: 'arbeitnow_de_eng_3', source: 'arbeitnow', title: 'Structural Civil Engineer', company: 'BauPlan GmbH', job_url: 'https://www.arbeitnow.com/jobs/3003' },
          { id: 'adzuna_sg_ops_4', source: 'adzuna', title: 'Supply Chain Manager', company: 'Port Logistics SG', job_url: 'https://www.adzuna.sg/jobs/details/4004' },
          { id: 'canada_job_bank_5', source: 'canada_job_bank', title: 'Industrial Electrician', company: 'Ontario Power', job_url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/5005' },
          { id: 'jobicy_au_legal_6', source: 'jobicy', title: 'Regulatory Compliance Lead', company: 'Sydney Advisory', job_url: 'https://jobicy.com/jobs/6006' }
        ];
        for (const j of authenticJobs) jobsDb.savePendingJob({ ...j, match_score: 85 });

        // Synthetic records detected purely via structural provenance
        jobsDb.savePendingJob({ id: 'Injected_mock_1', source: 'Injected', title: 'Role A', company: 'AnyCo', job_url: 'https://careers.anyco.com/1', match_score: 80 });
        jobsDb.savePendingJob({ id: 'board_rfc2606_2', source: 'adzuna', title: 'Role B', company: 'AnyCo', job_url: 'https://example-test-run123.com/job/2', match_score: 80 });
        jobsDb.savePendingJob({ id: 'board_test_stream_1797141667171_abcd', source: 'custom', title: 'Role C', company: 'AnyCo', job_url: 'https://careers.anyco.com/3', match_score: 80 });

        const purgeRes = jobsDb.purgeSyntheticTestArtifacts({ dryRun: false });
        assert.strictEqual(purgeRes.purgedPending, 3, 'Must purge all 3 synthetic test-harness rows');
        const remaining = jobsDb.getPendingJobs();
        assert.strictEqual(remaining.length, 6, 'All 6 authentic global multi-industry jobs must remain untouched');
        jobsDb.getDb().close();
      } finally {
        delete require.cache[require.resolve('../scripts/core/jobs-db')];
        try { fs.rmSync(customTmp, { recursive: true, force: true }); } catch (_) {}
      }
    } finally {
      if (prevDataDir === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = prevDataDir;
    }
    console.log('  [PASS] 5. Universal DATA_DIR=./data test firewall & 0%-false-positive structural provenance purge verified');
  }

  for (const f of REAL_USER_FILES) {
    assert.strictEqual(sha256IfExists(f), beforeHashes[f], `Real user file mutated during Phase 152 test: ${f}`);
  }
  console.log('  [PASS] 6. Zero-byte mutation verified across real user data/ & .env files');
  console.log('=== ALL PHASE 152 UNIVERSAL FRONTEND, CACHE & SANDBOX CHECKS PASSED ===');
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

'use strict';

/**
 * Phase 157 Regression Suite — Universal N-Key Elastic Gemini Pool Architecture,
 * 1-Per-Key Parallel Fan-Out, Abort-Safe Scoring Budgets & 2-Key Pool-Wide Stall Fast-Fail.
 *
 * Strictly sandboxed to os.tmpdir() (0-byte mutation to real data/ or .env).
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');

const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p157-pool-'));
process.env.DATA_DIR = SANDBOX;
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;

const settingsHelper = require('../scripts/core/settings-helper');
const { computeKeyPoolExecutionPlan } = require('../scripts/engine/adaptive-concurrency');
const {
  getNextAvailableKeyAndModel,
  recordKeyModelError,
  resetInFlight
} = require('../scripts/engine/llm-state-manager');
const { callLLMProvider } = require('../scripts/engine/llm-provider');
const pipelineRoutes = require('../src/routes/pipeline');
const jobsDb = require('../scripts/core/jobs-db');

let passed = 0;
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  ✅ ${name}`);
    });
}

(async () => {
  console.log('\n🧪 Phase 157 — Universal N-Key Elastic Gemini Pool & Abort-Safe Scoring');

  try {
    await test('1. computeKeyPoolExecutionPlan scales elastically for N=1,2,3,5,10,20 keys within host RAM/CPU limits', () => {
      const host = { cpuCount: 8, freeMemMb: 4096, isHighMemoryPressure: false };
      const p1 = computeKeyPoolExecutionPlan(1, host);
      const p2 = computeKeyPoolExecutionPlan(2, host);
      const p3 = computeKeyPoolExecutionPlan(3, host);
      const p5 = computeKeyPoolExecutionPlan(5, host);
      const p10 = computeKeyPoolExecutionPlan(10, host);
      const p20 = computeKeyPoolExecutionPlan(20, host);

      assert.equal(p1.scoringConcurrency, 1);
      assert.equal(p1.slicePacingMs, 450);
      assert.equal(p2.scoringConcurrency, 2);
      assert.equal(p2.slicePacingMs, 250);
      assert.equal(p3.scoringConcurrency, 3);
      assert.equal(p3.slicePacingMs, 167);
      assert.equal(p5.scoringConcurrency, 5);
      assert.equal(p5.slicePacingMs, 100);
      assert.equal(p10.scoringConcurrency, 10);
      assert.equal(p10.slicePacingMs, 50);
      assert.equal(p20.scoringConcurrency, 12);
      assert.equal(p20.slicePacingMs, 40);

      // Tailoring concurrency scales with N up to 8
      assert.equal(p1.tailoringConcurrency, 1);
      assert.equal(p3.tailoringConcurrency, 3);
      assert.equal(p10.tailoringConcurrency, 8);

      // Low-RAM host safety cap throttles down automatically
      const lowMem = computeKeyPoolExecutionPlan(10, { cpuCount: 2, freeMemMb: 384, isHighMemoryPressure: true });
      assert.ok(lowMem.scoringConcurrency <= 3, `Expected low-RAM throttle <= 3, got ${lowMem.scoringConcurrency}`);
    });

    await test('2. getActiveGeminiKeys deduplicates keys, ignores paused/masked keys, and respects quarantined set', () => {
      const s = settingsHelper.getSettings();
      s.api_keys = {
        gemini_keys: [
          { id: 'k1', key: 'AIzaSyTestKeyOne111111111111111111', is_active: true },
          { id: 'k2', key: 'AIzaSyTestKeyTwo222222222222222222', is_active: true },
          { id: 'k3', key: 'AIzaSyTestKeyThree3333333333333333', is_active: true },
          { id: 'k4_paused', key: 'AIzaSyTestKeyFour44444444444444444', is_active: false },
          { id: 'k5_dup', key: 'AIzaSyTestKeyOne111111111111111111', is_active: true },
          { id: 'k6_masked', key: 'AIza...1111', is_active: true }
        ],
        gemini: 'AIzaSyTestKeyOne111111111111111111'
      };
      settingsHelper.updateSettings(s);

      const active = settingsHelper.getActiveGeminiKeys({ env: {} });
      assert.equal(active.length, 3, `Expected 3 unique active keys, got ${active.length}`);
      assert.equal(typeof settingsHelper.getGeminiKeysPool, 'function', 'Backward-compatible alias must exist');

      const withQuarantine = settingsHelper.getActiveGeminiKeys({
        env: {},
        quarantinedKeys: new Set(['AIzaSyTestKeyTwo222222222222222222'])
      });
      assert.equal(withQuarantine.length, 2, 'Quarantined key must be excluded');
    });

    await test('3. 5 concurrent reservations fan out 1-per-key across 5 distinct idle keys (zero bunching)', () => {
      resetInFlight();
      const fiveKeys = [1, 2, 3, 4, 5].map(i => ({
        id: `fan_k${i}`,
        key: `AIzaSyFanOutKey000000000000000000${i}`,
        is_active: true
      }));
      const picked = new Set();
      for (let i = 0; i < 5; i++) {
        const sel = getNextAvailableKeyAndModel({ keys: fiveKeys, taskType: 'score', reserve: true });
        assert.ok(sel && sel.keyId, `Reservation ${i} must return a key`);
        picked.add(sel.keyId);
      }
      resetInFlight();
      assert.equal(picked.size, 5, `Expected 5 distinct keys fanned out, got ${JSON.stringify([...picked])}`);
    });

    await test('4. 2-key pool-wide stall fast-fail cools down stalled model for keys #3..#5 immediately', () => {
      resetInFlight();
      const fiveKeys = [1, 2, 3, 4, 5].map(i => ({
        id: `stall_k${i}`,
        key: `AIzaSyStallKey0000000000000000000${i}`,
        is_active: true
      }));
      const firstSel = getNextAvailableKeyAndModel({ keys: fiveKeys, taskType: 'score', reserve: false });
      const stalledModel = firstSel.modelId;

      // 2 distinct keys time out on the same model -> triggers 60s pool-wide cooldown
      recordKeyModelError('stall_k1', stalledModel, new Error('The operation was aborted due to timeout'));
      recordKeyModelError('stall_k2', stalledModel, new Error('The operation was aborted due to timeout'));

      const nextSel = getNextAvailableKeyAndModel({ keys: fiveKeys, taskType: 'score', reserve: false });
      assert.notEqual(nextSel.modelId, stalledModel, `Key #3..#5 should immediately skip stalled model ${stalledModel}, got ${nextSel.modelId}`);
    });

    await test('5. callLLMProvider honors AbortSignal immediately without waiting for network timeout', async () => {
      const ctrl = new AbortController();
      ctrl.abort(new Error('Scan aborted by user'));
      const t0 = Date.now();
      let errMsg = '';
      try {
        const res = await callLLMProvider({
          prompt: 'Score this job.',
          options: { taskType: 'score', signal: ctrl.signal, maxTotalMs: 5000 }
        });
        assert.equal(res.success, false, 'Aborted call must not succeed');
        errMsg = res.error || '';
      } catch (err) {
        errMsg = err.message || '';
      }
      assert.ok(Date.now() - t0 < 500, 'Aborted call must return immediately');
      assert.ok(/abort/i.test(errMsg), `Expected abort error, got: ${errMsg}`);
    });

    await test('6. pipeline.js detects all 3 active keys and invokes fetchAllJobs with valid NETWORK_CONCURRENCY (0 ReferenceErrors)', async () => {
      const captured = [];
      let receivedFetchOpts = null;
      const origLog = console.log;
      console.log = (...args) => {
        captured.push(args.map(String).join(' '));
        origLog.apply(console, args);
      };
      try {
        await pipelineRoutes.executePipelineScan({
          skipLLM: true,
          skipValidation: true,
          targetTitles: ['Data Analyst'],
          targetLocations: ['Toronto, ON, Canada'],
          fetchAllJobsFn: async (opts) => {
            receivedFetchOpts = opts;
            return [];
          }
        });
      } finally {
        console.log = origLog;
      }
      const poolLine = captured.find(l => l.includes('Gemini Key Pool:'));
      assert.ok(poolLine, `Expected Gemini Key Pool log line, got: ${JSON.stringify(captured)}`);
      assert.ok(poolLine.includes('3 active key(s)'), `Expected 3 active key(s), got: ${poolLine}`);
      assert.ok(poolLine.includes('Scoring Concurrency: 3'), `Expected Scoring Concurrency: 3, got: ${poolLine}`);
      assert.ok(receivedFetchOpts && Number(receivedFetchOpts.concurrency) >= 4, `Expected valid NETWORK_CONCURRENCY passed to fetchAllJobs, got: ${JSON.stringify(receivedFetchOpts)}`);
      assert.equal(captured.some(l => /is not defined/i.test(l)), false, `Unexpected ReferenceError warning in logs: ${JSON.stringify(captured)}`);
    });

    console.log(`\n✅ Phase 157 QA Suite: ${passed}/6 passed.\n`);
  } finally {
    resetInFlight();
    try { if (typeof jobsDb.closeDb === 'function') jobsDb.closeDb(); } catch (_) { }
    try { fs.rmSync(SANDBOX, { recursive: true, force: true }); } catch (_) { }
  }
})().catch(err => {
  console.error('❌ Phase 157 QA Suite FAILED:', err);
  process.exit(1);
});

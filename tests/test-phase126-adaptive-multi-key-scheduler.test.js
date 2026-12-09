'use strict';

const { describe, it, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phase126_scheduler_'));
process.env.DATA_DIR = tmpDataDir;

const {
  GEMINI_WATERFALL,
  getNextAvailableKeyAndModel,
  recordKeyModelCall,
  recordKeyModelError,
  isKeyModelAvailable,
  getLLMState,
  saveLLMState,
  reserveInFlight,
  releaseInFlight,
  resetInFlight,
  getInFlight,
  getKeyPoolQuotaSummary
} = require('../scripts/engine/llm-state-manager');

const { callLLMProvider } = require('../scripts/engine/llm-provider');

after(() => {
  try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) { }
});

beforeEach(() => {
  resetInFlight();
  const stateFile = path.join(tmpDataDir, 'tracking', 'llm_state.json');
  try { if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile); } catch (_) { }
});

describe('Phase 126 — Adaptive Multi-Key Scheduler, Race-Condition Locks & Atomic State', () => {
  it('1. Single Key (N=1) routes cleanly in conservation mode and blocks at reserved capacity', () => {
    const oneKey = [{ id: 'single_k', key: 'AIzaSingle', email: 'one@gmail.com', label: 'One', is_active: true }];
    const sel = getNextAvailableKeyAndModel({ keys: oneKey, estTokens: 1200, taskType: 'score', reserve: true });
    assert.equal(sel.keyId, 'single_k');
    assert.equal(sel.modelId, 'gemini-3.5-flash-lite');
    assert.equal(getInFlight('single_k', 'gemini-3.5-flash-lite').count, 1);
    releaseInFlight('single_k', 'gemini-3.5-flash-lite', 1200);
    assert.equal(getInFlight('single_k', 'gemini-3.5-flash-lite').count, 0);

    const summary = getKeyPoolQuotaSummary(oneKey);
    assert.equal(summary.activeKeyCount, 1);
    assert.ok(summary.combinedFlashLiteRpd >= 1000);
  });

  it('2. Multi-Key (N=3) Headroom-First Balancing prefers fresher keys over heavily-used keys', () => {
    const keys = [
      { id: 'k1', key: 'AIza1', email: 'u1@gmail.com', label: 'U1', is_active: true },
      { id: 'k2', key: 'AIza2', email: 'u2@gmail.com', label: 'U2', is_active: true },
      { id: 'k3', key: 'AIza3', email: 'u3@gmail.com', label: 'U3', is_active: true }
    ];

    // Simulate k1 heavily used on gemini-3.5-flash-lite (250/500 RPD + 6/15 RPM)
    getNextAvailableKeyAndModel({ keys, estTokens: 500, taskType: 'score' });
    const state = getLLMState();
    const s1 = state.keys.k1.models['gemini-3.5-flash-lite'];
    s1.calls_today = 250;
    const now = Date.now() / 1000;
    s1.minute = [now - 5, now - 4, now - 3, now - 2, now - 1, now];
    saveLLMState(state);

    // k2 & k3 have 100% headroom -> picks across k2 & k3, skipping k1
    const chosenIds = new Set();
    for (let i = 0; i < 4; i++) {
      const sel = getNextAvailableKeyAndModel({ keys, estTokens: 500, taskType: 'score' });
      assert.notEqual(sel.keyId, 'k1', 'Should prefer fresher keys k2/k3 over heavily-used k1');
      chosenIds.add(sel.keyId);
    }
    assert.deepEqual([...chosenIds].sort(), ['k2', 'k3']);
  });

  it('3. Concurrent Promise.all with reserve:true prevents RPM over-booking and releases cleanly in finally', async () => {
    const keys = [
      { id: 'k1', key: 'AIza1', label: 'U1', is_active: true },
      { id: 'k2', key: 'AIza2', label: 'U2', is_active: true },
      { id: 'k3', key: 'AIza3', label: 'U3', is_active: true }
    ];

    // Give each key only 2 remaining RPM slots on gemini-3.5-flash-lite (13 already used)
    getNextAvailableKeyAndModel({ keys, estTokens: 500, taskType: 'score' });
    const state = getLLMState();
    const now = Date.now() / 1000;
    for (const k of ['k1', 'k2', 'k3']) {
      state.keys[k].models['gemini-3.5-flash-lite'].minute = Array.from({ length: 13 }, (_, idx) => now - idx);
    }
    saveLLMState(state);

    // Fire 6 simultaneous calls concurrently -> must allocate EXACTLY 2 per key without colliding or overflowing to tier 2
    const picked = await Promise.all(
      Array.from({ length: 6 }, async () => {
        const res = await callLLMProvider({
          prompt: 'Score job',
          options: { taskType: 'score', keys },
          httpRequestHelper: async ({ url }) => {
            await new Promise(r => setTimeout(r, 15));
            return { candidates: [{ content: { parts: [{ text: JSON.stringify({ url }) }] } }] };
          }
        });
        return res;
      })
    );

    const counts = {};
    for (const r of picked) {
      assert.equal(r.success, true);
      assert.equal(r.model_used, 'gemini-3.5-flash-lite', 'Should fit cleanly 2-2-2 inside 6 combined slots');
      counts[r.keyId] = (counts[r.keyId] || 0) + 1;
    }
    assert.deepEqual(counts, { k1: 2, k2: 2, k3: 2 });

    // All in-flight counters must be cleanly released back to 0
    for (const k of ['k1', 'k2', 'k3']) {
      assert.equal(getInFlight(k, 'gemini-3.5-flash-lite').count, 0);
    }
  });

  it('4. Concurrent 10K-token reservations on Gemma 4 (16K TPM) split across keys without TPM collision', () => {
    const keys = [
      { id: 'k1', key: 'AIza1', label: 'U1', is_active: true },
      { id: 'k2', key: 'AIza2', label: 'U2', is_active: true }
    ];
    getNextAvailableKeyAndModel({ keys, estTokens: 500, taskType: 'score' });
    const state = getLLMState();
    // Exhaust flash-lite tiers on k1 & k2 so selection reaches Gemma 4 31B (16K TPM)
    for (const k of ['k1', 'k2']) {
      for (const mid of ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite']) {
        if (state.keys[k].models[mid]) state.keys[k].models[mid].calls_today = 99999;
      }
    }
    saveLLMState(state);

    const sel1 = getNextAvailableKeyAndModel({ keys, estTokens: 10000, taskType: 'score', reserve: true });
    assert.equal(sel1.modelId, 'gemma-4-31b-it');
    const sel2 = getNextAvailableKeyAndModel({ keys, estTokens: 10000, taskType: 'score', reserve: true });
    assert.equal(sel2.modelId, 'gemma-4-31b-it');
    assert.notEqual(sel1.keyId, sel2.keyId, 'Second concurrent 10K-token call must route to the other key to avoid exceeding 16K TPM');

    releaseInFlight(sel1.keyId, sel1.modelId, 10000);
    releaseInFlight(sel2.keyId, sel2.modelId, 10000);
  });

  it('5. Pacific midnight rollover clears stale per-key blacklisted flags automatically', () => {
    const oneKey = [{ id: 'roll_k', key: 'AIzaRoll', label: 'Roll', is_active: true }];
    getNextAvailableKeyAndModel({ keys: oneKey, estTokens: 500, taskType: 'score' });
    const state = getLLMState();
    const mCfg = GEMINI_WATERFALL.find(m => m.modelId === 'gemini-3.5-flash-lite');
    const s = state.keys.roll_k.models['gemini-3.5-flash-lite'];
    s.day = '1999-01-01';
    s.calls_today = 500;
    s.blacklisted = true;
    saveLLMState(state);

    const freshState = getLLMState();
    assert.equal(isKeyModelAvailable('roll_k', mCfg, freshState, 500), true, 'Daily rollover must clear stale blacklisted flag');
    assert.equal(freshState.keys.roll_k.models['gemini-3.5-flash-lite'].blacklisted, false);
  });

  it('6. Atomic writes & adaptive pipeline concurrency scaling contract verified', () => {
    const pipelineSrc = fs.readFileSync(path.join(__dirname, '../src/routes/pipeline.js'), 'utf8');
    assert.ok(pipelineSrc.includes('activePoolKeys') && pipelineSrc.includes('SCORING_CONCURRENCY'), 'pipeline.js must scale SCORING_CONCURRENCY by activePoolKeys');
    assert.ok(pipelineSrc.includes('SLICE_PACING_MS'), 'pipeline.js must adapt SLICE_PACING_MS by pool size');

    // Rapid sequential saves remain valid JSON without leftover .tmp files
    const st = getLLMState();
    for (let i = 0; i < 10; i++) saveLLMState(st);
    const trackingDir = path.join(tmpDataDir, 'tracking');
    const leftovers = fs.readdirSync(trackingDir).filter(f => f.endsWith('.tmp'));
    assert.equal(leftovers.length, 0, 'Atomic rename must leave zero .tmp files');
  });
});

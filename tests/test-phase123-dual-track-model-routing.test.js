'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phase123_routing_'));
process.env.DATA_DIR = tmpDataDir;

const {
  GEMINI_WATERFALL,
  getWaterfallForTask
} = require('../scripts/engine/gemini-models');
const {
  rankTop10Models,
  readLiveModelsCache,
  ensureFreshLiveModels
} = require('../scripts/engine/model-discovery');
const {
  getNextAvailableKeyAndModel,
  recordKeyModelCall,
  recordKeyModelError,
  isKeyModelAvailable,
  getLLMState
} = require('../scripts/engine/llm-state-manager');

after(() => {
  try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) { }
});

describe('Phase 123 — Dual-Track Waterfall, TPM-Aware Multi-Key Scaling & Self-Healing Discovery', () => {
  it('1. Score track routes to high-RPD Flash-Lite first while Tailor track prioritizes Flagship & excludes Gemma', () => {
    const scoreOrder = getWaterfallForTask('score').map(m => m.modelId);
    const tailorOrder = getWaterfallForTask('tailor').map(m => m.modelId);

    // Score track starts with 500-RPD flash-lite workhorses
    assert.ok(scoreOrder[0].includes('flash-lite'), `Expected flash-lite first for score, got ${scoreOrder[0]}`);
    assert.ok(scoreOrder[1].includes('flash-lite'), `Expected flash-lite second for score, got ${scoreOrder[1]}`);
    assert.ok(scoreOrder.indexOf('gemini-3.5-flash-lite') < scoreOrder.indexOf('gemini-3.8-flash'));

    // Tailor track prioritizes flagship models and excludes 16K-TPM Gemma
    assert.equal(tailorOrder[0], 'gemini-4-hydrogen');
    assert.equal(tailorOrder[1], 'gemini-3.8-flash');
    assert.equal(tailorOrder.some(id => id.startsWith('gemma')), false, 'Tailor track must exclude 16K-TPM Gemma models');
    assert.equal(GEMINI_WATERFALL.some(m => m.modelId === 'gemini-2.5-pro'), false, '0-quota gemini-2.5-pro must not be in free seed waterfall');
  });

  it('2. Scales horizontally across multiple Gmail keys via round-robin and enforces Gemma 16K TPM ceiling', () => {
    const keys = [
      { id: 'gmail_1', key: 'AIzaTest1', email: 'user1@gmail.com', label: 'User 1', is_active: true },
      { id: 'gmail_2', key: 'AIzaTest2', email: 'user2@gmail.com', label: 'User 2', is_active: true },
      { id: 'gmail_3', key: 'AIzaTest3', email: 'user3@gmail.com', label: 'User 3', is_active: true }
    ];

    // Round-robin rotates across all 3 keys on Tier 1 for score ('gemini-3.5-flash-lite')
    const pickedKeys = new Set();
    for (let i = 0; i < 3; i++) {
      const sel = getNextAvailableKeyAndModel({ keys, estTokens: 2000, taskType: 'score' });
      assert.equal(sel.modelId, 'gemini-3.5-flash-lite');
      pickedKeys.add(sel.keyId);
    }
    assert.equal(pickedKeys.size, 3, 'Must rotate across all 3 Gmail keys');

    // Simulate all Flash-Lite tiers exhausted on gmail_1..3 so Gemma becomes candidate
    const state = getLLMState();
    const gemmaModel = GEMINI_WATERFALL.find(m => m.modelId === 'gemma-4-31b-it');
    assert.equal(gemmaModel.tpm, 16000);

    // Ensure key state exists then test TPM guard: 14,500 estTokens exceeds 85% of 16,000 TPM (13,600)
    recordKeyModelCall('gmail_1', 'gemma-4-31b-it', 12000);
    const updatedState = getLLMState();
    // Same minute: 12,000 used + 5,000 new = 17,000 > 16,000 TPM -> must skip gmail_1 on Gemma
    assert.equal(isKeyModelAvailable('gmail_1', gemmaModel, updatedState, 5000), false);
    // Single oversized prompt (14,500 > 85% of 16,000) -> blocked even on fresh key
    assert.equal(isKeyModelAvailable('gmail_2', gemmaModel, updatedState, 14500), false);
    // Small prompt (3,000) on fresh gmail_2 -> allowed
    assert.equal(isKeyModelAvailable('gmail_2', gemmaModel, updatedState, 3000), true);
  });

  it('3. RankTop10 excludes TTS/Image/Live/Lyria/Genie/NanoBanana/Embedding and ranks Gemini above Gemma', () => {
    const mockApiModels = [
      { name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-3.8-flash-tts', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 65536 },
      { name: 'models/nano-banana-2-lite', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/lyria-3-pro', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/genie-4', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/deep-research-pro-preview', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemma-4-31b-it', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 262144 },
      { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 }
    ];

    const { top10 } = rankTop10Models(mockApiModels);
    const ids = top10.map(m => m.modelId);
    assert.equal(ids[0], 'gemini-4-hydrogen');
    assert.ok(ids.indexOf('gemini-2.5-flash') < ids.indexOf('gemma-4-31b-it'), 'Gemini must rank above Gemma');
    assert.equal(ids.some(id => /tts|live|nano-banana|lyria|genie|deep-research/i.test(id)), false);
  });

  it('4. Auto-evicts models returning free_tier limit:0 (even before cache exists)', async () => {
    recordKeyModelError(
      'gmail_1',
      'gemini-2.5-flash-lite',
      new Error('HTTP 429: Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, model: gemini-2.5-flash-lite')
    );
    const cache = readLiveModelsCache();
    assert.ok(cache, 'Seed eviction must initialize live-models-cache.json if missing');
    assert.ok(cache.blacklisted.includes('gemini-2.5-flash-lite'), 'limit:0 model must be blacklisted');
    assert.equal(cache.models.some(m => m.modelId === 'gemini-2.5-flash-lite'), false, 'limit:0 model must be removed from active waterfall');

    // ensureFreshLiveModels with valid fresh cache should not refetch
    let called = false;
    process.env.GEMINI_API_KEY = 'AIzaMockKey';
    const res = await ensureFreshLiveModels({
      seedModels: GEMINI_WATERFALL,
      fetchFn: async () => { called = true; return { ok: true, json: async () => ({ models: [] }) }; }
    });
    assert.equal(called, false, 'Fresh cache must skip redundant API calls');
    assert.equal(res.source, 'cache');
  });
});

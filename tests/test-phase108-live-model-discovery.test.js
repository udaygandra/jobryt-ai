'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phase108_models_'));
process.env.DATA_DIR = tmpDataDir;

const {
  rankTop10Models,
  refreshDailyTop10,
  evictDeadModelAndReplace,
  getActiveWaterfall,
  readLiveModelsCache
} = require('../scripts/engine/model-discovery');
const { getAvailableWaterfallModels, recordKeyModelError } = require('../scripts/engine/llm-state-manager');

after(() => {
  try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) { }
});

describe('Phase 108 — Live Daily Top-10 Model Discovery & Self-Healing Waterfall', () => {
  it('1. Algorithmically ranks newest capable models into Top 10 + reserve without hardcoded model names', () => {
    const mockApiModels = [
      { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'], inputTokenLimit: 2048 },
      { name: 'models/imagen-3.0-generate-001', supportedGenerationMethods: ['predict'], inputTokenLimit: 2048 },
      { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-4.2-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 2097152 },
      { name: 'models/gemini-4.2-pro', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 2097152 },
      { name: 'models/gemini-4.1-flash-lite', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-3.9-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-3.9-pro', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemma-4-31b-it', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 262144 },
      { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
      { name: 'models/gemini-1.5-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 }
    ];

    const { top10, reserve } = rankTop10Models(mockApiModels);
    assert.equal(top10.length, 10);
    assert.ok(reserve.length >= 2);
    assert.equal(top10[0].modelId, 'gemini-4.2-flash');
    assert.equal(top10[1].modelId, 'gemini-4.2-pro');
    assert.equal(top10.some(m => m.modelId.includes('embedding') || m.modelId.includes('imagen')), false);
  });

  it('2. Refreshes daily 24h cache from live API, avoids redundant calls within 24h, and dynamically updates llm-state-manager', async () => {
    let fetchCount = 0;
    const mockFetch = async () => {
      fetchCount++;
      return {
        ok: true,
        json: async () => ({
          models: [
            { name: 'models/gemini-4.5-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 2097152 },
            { name: 'models/gemini-4.5-pro', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 2097152 },
            { name: 'models/gemini-4.0-flash-lite', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
            { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
            { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
            { name: 'models/gemini-3.5-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
            { name: 'models/gemini-3.5-pro', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
            { name: 'models/gemini-3.1-flash-lite', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
            { name: 'models/gemma-4-31b-it', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 262144 },
            { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 },
            { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'], inputTokenLimit: 1048576 }
          ]
        })
      };
    };

    const r1 = await refreshDailyTop10({ apiKey: 'test_key', fetchFn: mockFetch });
    assert.equal(r1.refreshed, true);
    assert.equal(fetchCount, 1);

    // Within 24h -> serves from cache without calling API again
    const r2 = await refreshDailyTop10({ apiKey: 'test_key', fetchFn: mockFetch });
    assert.equal(r2.refreshed, false);
    assert.equal(r2.source, 'cache');
    assert.equal(fetchCount, 1);

    // llm-state-manager picks up the new Top 10 dynamically without restart
    const avail = getAvailableWaterfallModels();
    assert.equal(avail[0].modelId, 'gemini-4.5-flash');
  });

  it('3. Self-heals on HTTP 404 by evicting dead model and promoting the #11 reserve model', () => {
    recordKeyModelError('key_test', 'gemini-4.5-pro', new Error('HTTP 404: models/gemini-4.5-pro is not found'));
    const active = getActiveWaterfall();
    assert.equal(active.some(m => m.modelId === 'gemini-4.5-pro'), false);
    assert.equal(active.some(m => m.modelId === 'gemini-2.0-flash'), true);
    const cache = readLiveModelsCache();
    assert.equal(cache.blacklisted.includes('gemini-4.5-pro'), true);
  });
});

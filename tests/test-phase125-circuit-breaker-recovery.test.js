'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phase125_breaker_'));
process.env.DATA_DIR = tmpDataDir;

const {
  parseRetryDelaySeconds,
  recordKeyModelCall,
  recordKeyModelError,
  getLLMState
} = require('../scripts/engine/llm-state-manager');
const { GEMINI_WATERFALL } = require('../scripts/engine/gemini-models');
const { refreshDailyTop10, readLiveModelsCache } = require('../scripts/engine/model-discovery');
const { formatConciseLLMReason } = require('../src/routes/pipeline');

after(() => {
  try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) { }
});

describe('Phase 125 — Self-Recovering RPM Pacing, Half-Open Circuit Breaker & Clean 1-Line Reasons', () => {
  it('1. parseRetryDelaySeconds parses Google retryDelay strings accurately', () => {
    assert.equal(parseRetryDelaySeconds('Please retry in 18.252s.'), 21);
    assert.equal(parseRetryDelaySeconds('"retryDelay": "48s"'), 50);
    assert.equal(parseRetryDelaySeconds('Generic 429 without delay'), 60);
  });

  it('2. Protects models with calls_today > 0 from global cache eviction on a single-key 404/limit:0 error', async () => {
    await refreshDailyTop10({
      apiKey: 'test_key',
      fetchFn: async () => ({
        ok: true,
        json: async () => ({
          models: GEMINI_WATERFALL.map(m => ({ name: `models/${m.modelId}`, supportedGenerationMethods: ['generateContent'] }))
        })
      })
    });

    // Key 1 succeeds on gemini-3.5-flash-lite
    recordKeyModelCall('gmail_1', 'gemini-3.5-flash-lite', 1500);
    // Key 2 receives a free_tier limit:0 error on gemini-3.5-flash-lite
    recordKeyModelError('gmail_2', 'gemini-3.5-flash-lite', new Error('HTTP 429: generate_content_free_tier_requests, limit: 0'));

    const state = getLLMState();
    assert.equal(state.keys.gmail_2.models['gemini-3.5-flash-lite'].blacklisted, true, 'Key 2 only should be blacklisted');
    const cache = readLiveModelsCache();
    assert.equal((cache.blacklisted || []).includes('gemini-3.5-flash-lite'), false, 'Working model must NOT be globally evicted');
  });

  it('3. formatConciseLLMReason summarizes verbose Google HTTP 429 JSON into a clean 1-line reason', () => {
    const raw429 = `HTTP 429: {\n  "error": {\n    "code": 429,\n    "message": "You exceeded your current quota... Please retry in 18.25s.",\n    "status": "RESOURCE_EXHAUSTED",\n    "details": [{ "quotaMetric": "generate_content_free_tier_requests", "quotaDimensions": { "model": "gemini-3.5-flash-lite" } }]\n  }\n}`;
    const concise = formatConciseLLMReason(raw429);
    assert.equal(concise.includes('\n'), false);
    assert.ok(concise.includes('HTTP 429'), `Expected HTTP 429 summary, got: ${concise}`);
    assert.ok(concise.includes('gemini-3.5-flash-lite'), `Expected model name in summary, got: ${concise}`);
    assert.ok(concise.includes('retry in 19s'), `Expected retry window in summary, got: ${concise}`);

    const rawTpm = `HTTP 429: { "quotaMetric": "generate_content_free_tier_input_token_count", "model": "gemma-4-26b", "retryDelay": "48s" }`;
    const conciseTpm = formatConciseLLMReason(rawTpm);
    assert.ok(conciseTpm.includes('TPM limit'), `Expected TPM limit summary, got: ${conciseTpm}`);
  });

  it('4. pipeline.js uses half-open circuitOpenUntil + 30s timeout and llm-provider.js honors selection.waitMs', () => {
    const pipelineSrc = fs.readFileSync(path.join(__dirname, '../src/routes/pipeline.js'), 'utf8');
    const providerSrc = fs.readFileSync(path.join(__dirname, '../scripts/engine/llm-provider.js'), 'utf8');

    assert.ok(pipelineSrc.includes('circuitOpenUntil'), 'pipeline.js must use half-open circuitOpenUntil timer');
    assert.ok(pipelineSrc.includes('30000'), 'pipeline.js must allow 30s scoring timeout');
    assert.ok(pipelineSrc.includes('resuming Gemini scoring'), 'pipeline.js must auto-resume after cooldown');
    assert.ok(providerSrc.includes('waitedForCooldown') && providerSrc.includes('selection.waitMs'), 'llm-provider.js must honor waitMs');
  });
});

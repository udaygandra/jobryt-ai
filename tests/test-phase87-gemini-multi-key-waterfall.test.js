/**
 * tests/test-phase87-gemini-multi-key-waterfall.test.js
 *
 * Empirical verification suite for Phase 87:
 * 1. Decoupled 10-Model Waterfall Configuration (gemini-3.8-flash down to gemini-2.5-flash-lite)
 * 2. Multi-Key Round-Robin Selection on Highest Available Model
 * 3. Key-Level 429 Isolation (cooldown on single key does not degrade model tier)
 * 4. All-Keys-Exhausted Model Waterfall Fallback
 * 5. Immediate Auto-Revisit to Tier 1 on Cooldown Expiry
 * 6. Timely State Persistence & Reboot Recovery
 * 7. Settings Backend Key Pool CRUD & Gmail Pairing
 * 8. LLM Provider Key-Level 429 Seamless Retry
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { GEMINI_WATERFALL, RAW_GEMINI_WATERFALL } = require('../scripts/engine/gemini-models');
const {
  getLLMState,
  saveLLMState,
  getNextAvailableKeyAndModel,
  recordKeyModelCall,
  recordKeyModelError,
  isKeyModelAvailable,
  getActiveModelInfo
} = require('../scripts/engine/llm-state-manager');
const {
  getGeminiKeyPool,
  addGeminiKeyToPool,
  removeGeminiKeyFromPool,
  toggleGeminiKeyStatus,
  updateGeminiKeyInPool
} = require('../scripts/core/settings-helper');
const { callLLMProvider } = require('../scripts/engine/llm-provider');

let passedTests = 0;
let totalTests = 0;

function it(name, fn) {
  totalTests++;
  try {
    fn();
    passedTests++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(err);
    throw err;
  }
}

async function itAsync(name, fn) {
  totalTests++;
  try {
    await fn();
    passedTests++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(err);
    throw err;
  }
}

async function runAllTests() {
  console.log('\n=== Running Phase 87 Gemini Multi-Key & Waterfall Test Suite ===\n');


// ── Test Suite 1: Decoupled Waterfall Configuration ──────────────────────────
console.log('Suite 1: Decoupled Top 10 Model Waterfall Configuration');

it('Waterfall contains exactly 10 authentic free-tier models in strict priority order', () => {
  assert.strictEqual(GEMINI_WATERFALL.length, 10, 'Must have exactly 10 models');
  
  const expectedOrder = [
    'gemini-3.8-flash',
    'gemini-3.6-flash',
    'gemini-3-flash-preview',
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemma-4-31b-it',
    'gemma-4-26b-a4b-it',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-2.5-flash-lite'
  ];

  for (let i = 0; i < expectedOrder.length; i++) {
    assert.strictEqual(GEMINI_WATERFALL[i].modelId, expectedOrder[i], `Tier ${i + 1} must be ${expectedOrder[i]}`);
    assert(GEMINI_WATERFALL[i].rpm > 0, `Tier ${i + 1} must specify RPM`);
    assert(GEMINI_WATERFALL[i].rpd > 0, `Tier ${i + 1} must specify RPD`);
    assert(GEMINI_WATERFALL[i].contextWindow >= 250000, `Tier ${i + 1} context window must be >= 250k`);
  }
});

it('Normalizes dual property access (modelId/id, contextWindow/max_tokens)', () => {
  const top = GEMINI_WATERFALL[0];
  assert.strictEqual(top.modelId, 'gemini-3.8-flash');
  assert.strictEqual(top.id, 'gemini-3.8-flash');
  assert.strictEqual(top.contextWindow, 1048576);
  assert.strictEqual(top.max_tokens, 1048576);
});

// ── Test Suite 2: Multi-Key Round-Robin on Tier 1 ─────────────────────────────
console.log('\nSuite 2: Multi-Key Round-Robin Selection');

it('Cycles through available keys on Tier 1 (gemini-3.8-flash) in round-robin fashion', () => {
  const mockKeys = [
    { id: 'key_1', key: 'AIzaSyKeyOne', email: 'account1@gmail.com', label: 'Account 1', is_active: true },
    { id: 'key_2', key: 'AIzaSyKeyTwo', email: 'account2@gmail.com', label: 'Account 2', is_active: true },
    { id: 'key_3', key: 'AIzaSyKeyThree', email: 'account3@gmail.com', label: 'Account 3', is_active: true }
  ];

  // Reset state for isolation
  const state = getLLMState();
  state.keys = {};
  state.round_robin_indexes = {};
  saveLLMState(state);

  const sel1 = getNextAvailableKeyAndModel({ keys: mockKeys });
  const sel2 = getNextAvailableKeyAndModel({ keys: mockKeys });
  const sel3 = getNextAvailableKeyAndModel({ keys: mockKeys });
  const sel4 = getNextAvailableKeyAndModel({ keys: mockKeys });

  assert.strictEqual(sel1.modelId, 'gemini-3.8-flash', 'Must use Tier 1 model');
  assert.strictEqual(sel2.modelId, 'gemini-3.8-flash', 'Must use Tier 1 model');
  assert.strictEqual(sel3.modelId, 'gemini-3.8-flash', 'Must use Tier 1 model');
  assert.strictEqual(sel4.modelId, 'gemini-3.8-flash', 'Must use Tier 1 model');

  assert.strictEqual(sel1.keyId, 'key_1');
  assert.strictEqual(sel2.keyId, 'key_2');
  assert.strictEqual(sel3.keyId, 'key_3');
  assert.strictEqual(sel4.keyId, 'key_1', 'Must cycle back to key_1');
});

// ── Test Suite 3: Key-Level 429 Isolation ────────────────────────────────────
console.log('\nSuite 3: Key-Level 429 Isolation (Zero Unnecessary Model Downgrades)');

it('Blocks only the rate-limited key on Tier 1, while other keys continue on Tier 1', () => {
  const mockKeys = [
    { id: 'key_alpha', key: 'AIzaSyAlpha', email: 'alpha@gmail.com', is_active: true },
    { id: 'key_beta', key: 'AIzaSyBeta', email: 'beta@gmail.com', is_active: true }
  ];

  const state = getLLMState();
  state.keys = {};
  state.round_robin_indexes = {};
  saveLLMState(state);

  // Initialize both keys in state
  getNextAvailableKeyAndModel({ keys: mockKeys });

  // Simulate 429 rate limit on key_alpha for Tier 1
  recordKeyModelError('key_alpha', 'gemini-3.8-flash', 'HTTP 429: Resource exhausted rate limit exceeded');

  // Next requests should still pick Tier 1 (gemini-3.8-flash) using key_beta
  const nextSel = getNextAvailableKeyAndModel({ keys: mockKeys });
  assert.strictEqual(nextSel.modelId, 'gemini-3.8-flash', 'Should NOT degrade model tier when key_beta is free');
  assert.strictEqual(nextSel.keyId, 'key_beta', 'Must select the free key_beta');

  // Consecutive request still routes to key_beta
  const nextSel2 = getNextAvailableKeyAndModel({ keys: mockKeys });
  assert.strictEqual(nextSel2.modelId, 'gemini-3.8-flash');
  assert.strictEqual(nextSel2.keyId, 'key_beta');
});

// ── Test Suite 4: All-Keys-Exhausted Model Waterfall Fallback ────────────────
console.log('\nSuite 4: All-Keys-Exhausted Waterfall Fallback');

it('Falls back to Tier 2 (gemini-3.6-flash) only when ALL keys are blocked on Tier 1', () => {
  const mockKeys = [
    { id: 'key_x', key: 'AIzaSyX', is_active: true },
    { id: 'key_y', key: 'AIzaSyY', is_active: true }
  ];

  const state = getLLMState();
  state.keys = {};
  state.round_robin_indexes = {};
  saveLLMState(state);

  // Rate limit BOTH keys on Tier 1
  recordKeyModelError('key_x', 'gemini-3.8-flash', '429 rate limit');
  recordKeyModelError('key_y', 'gemini-3.8-flash', '429 rate limit');

  // Now Tier 1 has zero available keys -> must cascade to Tier 2 (gemini-3.6-flash)
  const selTier2 = getNextAvailableKeyAndModel({ keys: mockKeys });
  assert.strictEqual(selTier2.modelId, 'gemini-3.6-flash', 'Must fall back to Tier 2');
  assert(['key_x', 'key_y'].includes(selTier2.keyId), 'Must use available key on Tier 2');

  // Next call should round-robin on Tier 2
  const selTier2Next = getNextAvailableKeyAndModel({ keys: mockKeys });
  assert.strictEqual(selTier2Next.modelId, 'gemini-3.6-flash');
  assert.notStrictEqual(selTier2Next.keyId, selTier2.keyId, 'Must round-robin on Tier 2');
});

// ── Test Suite 5: Immediate Auto-Revisit on Cooldown Expiry ──────────────────
console.log('\nSuite 5: Immediate Auto-Revisit Promotion');

it('Immediately promotes calls back to Tier 1 the second cooldown expires', () => {
  const mockKeys = [
    { id: 'key_timer', key: 'AIzaSyTimer', is_active: true }
  ];

  const state = getLLMState();
  state.keys = {};
  state.round_robin_indexes = {};
  saveLLMState(state);

  // Set blocked_until to 1 second in the past (expired cooldown)
  const pastSec = (Date.now() / 1000) - 2;
  recordKeyModelError('key_timer', 'gemini-3.8-flash', '429 limit');
  
  const freshState = getLLMState();
  freshState.keys.key_timer.models['gemini-3.8-flash'].blocked_until = pastSec;
  saveLLMState(freshState);

  // Next call MUST pick Tier 1 immediately!
  const promotedSel = getNextAvailableKeyAndModel({ keys: mockKeys });
  assert.strictEqual(promotedSel.modelId, 'gemini-3.8-flash', 'Must auto-revisit Tier 1 immediately');
  assert.strictEqual(promotedSel.keyId, 'key_timer');
});

// ── Test Suite 6: Timely State Persistence & Recovery ────────────────────────
console.log('\nSuite 6: Timely State Persistence & Reboot Recovery');

it('Saves to disk and accurately recovers keys, cooldowns, and daily call counts', () => {
  const state = getLLMState();
  const currentDay = state['gemini-3.8-flash']?.day || new Date().toISOString().split('T')[0];
  state.keys['reboot_test_key'] = {
    id: 'reboot_test_key',
    label: 'reboot.test@gmail.com',
    email: 'reboot.test@gmail.com',
    is_active: true,
    models: {
      'gemini-3.8-flash': {
        calls_today: 42,
        minute: [Date.now() / 1000],
        blocked_until: (Date.now() / 1000) + 120,
        day: currentDay,
        blacklisted: false
      }
    }
  };
  saveLLMState(state);

  // Simulate process reboot by re-reading state freshly from disk
  const recovered = getLLMState();
  assert(recovered.keys.reboot_test_key, 'Must recover key entry from disk');
  const modState = recovered.keys.reboot_test_key.models['gemini-3.8-flash'];
  assert.strictEqual(modState.calls_today, 42, 'Calls today must be preserved');
  assert(modState.blocked_until > Date.now() / 1000, 'Cooldown timestamp must be preserved');
});

// ── Test Suite 7: Settings Key Pool Storage & Gmail ID Pairing ────────────────
console.log('\nSuite 7: Settings Key Pool CRUD & Gmail Pairing');

it('Adds, lists, toggles, and removes Gemini keys with paired Gmail IDs', () => {
  const testKey = 'AIzaSyTestUniqueKey999';
  const testEmail = 'developer.jane@gmail.com';

  // 1. Add key
  const pool = addGeminiKeyToPool({ key: testKey, email: testEmail, label: 'Jane Work' });
  assert(pool.some(k => k.email === testEmail), 'Key with email must exist in pool');
  const added = pool.find(k => k.email === testEmail);
  assert.strictEqual(added.label, 'Jane Work');
  assert(added.masked.includes('...'), 'Must store masked key');

  // 2. Query pool
  const currentPool = getGeminiKeyPool();
  assert(currentPool.length >= 1, 'Pool must not be empty');

  // 3. Toggle key
  toggleGeminiKeyStatus(added.id, false);
  const toggledPool = getGeminiKeyPool();
  const toggled = toggledPool.find(k => k.id === added.id);
  assert.strictEqual(toggled.is_active, false, 'Key must be paused');

  // 4. In-Place Edit key details (email/label update)
  const editedItem = updateGeminiKeyInPool(added.id, { email: 'jane.personal@gmail.com', label: 'Jane Personal' });
  assert.strictEqual(editedItem.email, 'jane.personal@gmail.com');
  assert.strictEqual(editedItem.label, 'Jane Personal');
  assert.strictEqual(editedItem.key, testKey, 'Existing key secret must be preserved when not updated');

  // 5. In-Place Edit replacement key string
  const replacementKey = 'AIzaSyReplacementKey998877';
  const keyUpdatedItem = updateGeminiKeyInPool(added.id, { key: replacementKey });
  assert.strictEqual(keyUpdatedItem.key, replacementKey, 'Key secret must be updated');
  assert(keyUpdatedItem.masked.includes('...'), 'Masked representation must be refreshed');

  // 6. Non-existent key returns null
  assert.strictEqual(updateGeminiKeyInPool('non_existent_key_id', { email: 'test@gmail.com' }), null);

  // 7. Remove key
  removeGeminiKeyFromPool(added.id);
  const afterRemovePool = getGeminiKeyPool();
  assert(!afterRemovePool.some(k => k.id === added.id), 'Key must be deleted from pool');
});

  // ── Test Suite 8: LLM Provider Multi-Key Dispatch & 429 Retry ────────────────
  console.log('\nSuite 8: LLM Provider Multi-Key Seamless Execution');

  await itAsync('Transparently rotates to another key when first key encounters 429', async () => {
    const key1 = 'AIzaSyKeyFirst';
    const key2 = 'AIzaSyKeySecond';

    // Register both keys in settings pool
    addGeminiKeyToPool({ key: key1, email: 'acc1@gmail.com' });
    addGeminiKeyToPool({ key: key2, email: 'acc2@gmail.com' });

    // Reset LLM state
    const state = getLLMState();
    state.keys = {};
    state.round_robin_indexes = {};
    saveLLMState(state);

    let attemptedKeys = [];

    // Mock HTTP helper that simulates 429 on key1, but 200 OK on key2
    const mockHttp = async (config) => {
      const url = config.url || '';
      if (url.includes(key1)) {
        attemptedKeys.push('key1');
        throw new Error('HTTP 429: Resource exhausted per minute limit');
      }
      if (url.includes(key2)) {
        attemptedKeys.push('key2');
        return {
          candidates: [{
            content: { parts: [{ text: JSON.stringify({ score: 95, matched: ['leadership'] }) }] }
          }]
        };
      }
      throw new Error('Unexpected key in URL: ' + url);
    };

    const result = await callLLMProvider({
      prompt: 'Evaluate candidate',
      provider: 'gemini',
      httpRequestHelper: mockHttp
    });

    assert(result.success, 'Request must succeed transparently via key rotation');
    assert.strictEqual(result.provider, 'gemini');
    assert(attemptedKeys.includes('key1'), 'Should have attempted key1 first');
    assert(attemptedKeys.includes('key2'), 'Should have rotated to key2 seamlessly');

    removeGeminiKeyFromPool(key1);
    removeGeminiKeyFromPool(key2);
  });

  console.log(`\n🎉 All ${passedTests}/${totalTests} Phase 87 tests passed successfully!\n`);
}

runAllTests().catch((err) => {
  console.error(err);
  process.exit(1);
});



/**
 * tests/secrets-vault-and-hygiene.test.js
 * Verifies Phase 226 invariants:
 *   1. Zero-Key-Loss AES-256-GCM secrets vault lifecycle (add, edit, toggle, delete, preference saves)
 *   2. Rolling .bak crash recovery, fail-closed vault-key mismatch guard, & legacy settings.json migration
 *   3. Storage hygiene orphan GC (root .pdf/.docx, dead uploads/, orphan tailored/ dirs)
 *   4. Top-10 free-tier Gemini model discovery (Gemma size dedupe + x-goog-api-key + limit:0 filtering)
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

function makeSandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p226-'));
  for (const sub of ['config', 'profiles', 'tracking', 'tailored', 'cache']) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
  }
  return dir;
}

test('Phase 226: Zero-key-loss encrypted vault lifecycle & plaintext prevention', async () => {
  const tmpDir = makeSandbox();
  const prevDataDir = process.env.DATA_DIR;
  const prevVaultKey = process.env.JOBRYT_VAULT_KEY;
  delete process.env.JOBRYT_VAULT_KEY;
  process.env.DATA_DIR = tmpDir;

  try {
    const secretsVault = require('../scripts/core/secrets-vault');
    const settingsHelper = require('../scripts/core/settings-helper');

    const k1 = 'AIzaSyTestKeyOne11111111111111111111111';
    const k2 = 'AIzaSyTestKeyTwo22222222222222222222222';
    const k3 = 'AIzaSyTestKeyThr33333333333333333333333';
    const k2Replacement = 'AIzaSyTestKeyTwoReplaced999999999999999';

    // 1. Add 3 keys under serialized lock
    await Promise.all([
      settingsHelper.withSecretsLock(() => settingsHelper.addGeminiKeyToPool({ key: k1, label: 'Personal' })),
      settingsHelper.withSecretsLock(() => settingsHelper.addGeminiKeyToPool({ key: k2, label: 'Work' })),
      settingsHelper.withSecretsLock(() => settingsHelper.addGeminiKeyToPool({ key: k3, label: 'Backup' }))
    ]);

    let pool = settingsHelper.getGeminiKeyPool();
    assert.strictEqual(pool.length, 3, 'All 3 concurrent key additions must be preserved');

    // 2. Assert NO raw keys exist in secrets.json or settings.json on disk
    const secretsRaw = fs.readFileSync(path.join(tmpDir, 'config', 'secrets.json'), 'utf8');
    const settingsRaw = fs.readFileSync(path.join(tmpDir, 'config', 'settings.json'), 'utf8');
    for (const rawKey of [k1, k2, k3]) {
      assert.ok(!secretsRaw.includes(rawKey), 'secrets.json must encrypt raw API keys');
      assert.ok(!settingsRaw.includes(rawKey), 'settings.json must NEVER contain raw API keys');
    }
    assert.ok(secretsRaw.includes('enc:v1:'), 'secrets.json must use enc:v1 AES-256-GCM envelope');
    assert.ok(!JSON.parse(settingsRaw).api_keys, 'settings.json must not persist api_keys property');

    // 3. Edit nickname only -> raw key 100% preserved
    const key2Obj = pool.find(k => k.label === 'Work');
    settingsHelper.updateGeminiKeyInPool(key2Obj.id, { label: 'Work Renamed', email: 'work@example.com' });
    pool = settingsHelper.getGeminiKeyPool();
    assert.strictEqual(pool.find(k => k.id === key2Obj.id).key, k2, 'Nickname edit must not alter raw key');

    // 4. Pause & resume -> raw key 100% preserved
    settingsHelper.toggleGeminiKeyStatus(key2Obj.id, false);
    assert.strictEqual(settingsHelper.getActiveGeminiKeys({ env: {} }).length, 2);
    settingsHelper.toggleGeminiKeyStatus(key2Obj.id, true);
    assert.strictEqual(settingsHelper.getActiveGeminiKeys({ env: {} }).length, 3);

    // 5. General preference saves & board credentials save -> all 3 Gemini keys 100% preserved
    settingsHelper.updateSettings({ score_threshold: 75, country_scope: 'US', api_keys: { gemini_keys: [] } });
    settingsHelper.setBoardApiCredentials('adzuna', { ADZUNA_APP_ID: 'app123', ADZUNA_APP_KEY: 'secret_adzuna_key_12345' });
    pool = settingsHelper.getGeminiKeyPool();
    assert.strictEqual(pool.length, 3, 'General preference saves must never wipe or shrink Gemini keys');

    // 6. Replace key2 explicitly
    settingsHelper.updateGeminiKeyInPool(key2Obj.id, { key: k2Replacement });
    assert.strictEqual(settingsHelper.getGeminiKeyPool().find(k => k.id === key2Obj.id).key, k2Replacement);

    // 7. Corrupt primary secrets.json -> automatic recovery from secrets.json.bak
    fs.writeFileSync(path.join(tmpDir, 'config', 'secrets.json'), '{CORRUPT_TRUNCATED', 'utf8');
    const recovered = secretsVault.readSecrets(tmpDir);
    assert.ok(recovered && Array.isArray(recovered.gemini_keys) && recovered.gemini_keys.length === 3, 'Must recover all 3 keys from secrets.json.bak');

    // 8. Delete single key -> other 2 remain untouched
    settingsHelper.removeGeminiKeyFromPool(key2Obj.id);
    pool = settingsHelper.getGeminiKeyPool();
    assert.strictEqual(pool.length, 2);
    assert.ok(pool.some(k => k.key === k1));
    assert.ok(pool.some(k => k.key === k3));

    // 9. Fail-closed guard on wrong external JOBRYT_VAULT_KEY
    process.env.JOBRYT_VAULT_KEY = 'wrong-passphrase-for-test-only';
    assert.throws(() => secretsVault.readSecrets(tmpDir), /unreadable|Refusing to overwrite/i);
    delete process.env.JOBRYT_VAULT_KEY;
    assert.strictEqual(settingsHelper.getGeminiKeyPool().length, 2, 'Failed decrypt must not wipe vault');

    // 10. Secret redaction in error strings
    const sanitized = secretsVault.redactSecretsInText(`GET https://api.example.com?key=${k1} failed for ${k3}`);
    assert.ok(!sanitized.includes(k1) && !sanitized.includes(k3), 'redactSecretsInText must scrub raw keys');
  } finally {
    if (prevDataDir !== undefined) process.env.DATA_DIR = prevDataDir; else delete process.env.DATA_DIR;
    if (prevVaultKey !== undefined) process.env.JOBRYT_VAULT_KEY = prevVaultKey; else delete process.env.JOBRYT_VAULT_KEY;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 226: Verified one-time migration from legacy plaintext settings.json', () => {
  const tmpDir = makeSandbox();
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;

  try {
    const legacyKey = 'AIzaSyLegacyMigrationKey1234567890123456';
    const settingsPath = path.join(tmpDir, 'config', 'settings.json');
    const settingsBakPath = `${settingsPath}.bak`;
    const legacyPayload = {
      country_scope: 'CA',
      api_keys: {
        gemini: legacyKey,
        gemini_keys: [{ id: 'key_leg1', key: legacyKey, label: 'Legacy Key', is_active: true }]
      }
    };
    fs.writeFileSync(settingsPath, JSON.stringify(legacyPayload, null, 2), 'utf8');
    fs.writeFileSync(settingsBakPath, JSON.stringify(legacyPayload, null, 2), 'utf8');

    const settingsHelper = require('../scripts/core/settings-helper');
    const loaded = settingsHelper.getSettings();
    assert.strictEqual(loaded.api_keys.gemini_keys.length, 1);
    assert.strictEqual(loaded.api_keys.gemini_keys[0].key, legacyKey);

    // Verify plaintext was stripped from BOTH settings.json and settings.json.bak
    assert.ok(!fs.readFileSync(settingsPath, 'utf8').includes(legacyKey));
    assert.ok(!fs.readFileSync(settingsBakPath, 'utf8').includes(legacyKey));
    assert.ok(fs.existsSync(path.join(tmpDir, 'config', 'secrets.json')));
  } finally {
    if (prevDataDir !== undefined) process.env.DATA_DIR = prevDataDir; else delete process.env.DATA_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 226: Storage hygiene prunes root duplicates, dead uploads/, and orphan tailored/ dirs', () => {
  const tmpDir = makeSandbox();
  try {
    const storageHygiene = require('../scripts/core/storage-hygiene');

    // Create loose root PDF/DOCX duplicates + dead empty uploads/
    fs.writeFileSync(path.join(tmpDir, 'Old_Candidate_Resume.pdf'), '%PDF-1.4');
    fs.writeFileSync(path.join(tmpDir, 'Old_Candidate_Resume.docx'), 'PK');
    fs.mkdirSync(path.join(tmpDir, 'uploads'), { recursive: true });

    // Create 3 tailored dirs: 1 active applied, 1 orphan >2h old, 1 fresh orphan <5m old
    const activeDir = path.join(tmpDir, 'tailored', 'job_active_1');
    const oldOrphanDir = path.join(tmpDir, 'tailored', 'job_orphan_old');
    const recentOrphanDir = path.join(tmpDir, 'tailored', 'job_orphan_recent');
    for (const d of [activeDir, oldOrphanDir, recentOrphanDir]) {
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'resume.json'), '{}');
    }
    const threeHoursAgo = new Date(Date.now() - 3 * 3600 * 1000);
    fs.utimesSync(oldOrphanDir, threeHoursAgo, threeHoursAgo);

    const mockJobsDb = {
      getPendingJobs: () => [],
      getAppliedJobs: () => [{ id: 'job_active_1' }]
    };

    const res = storageHygiene.pruneOrphanedStorage({ dataDir: tmpDir, jobsDb: mockJobsDb });
    assert.strictEqual(res.removedRootArtifacts, 2);
    assert.strictEqual(res.removedDeadUploadsDir, true);
    assert.strictEqual(res.removedOrphanTailoredDirs, 1);

    assert.ok(fs.existsSync(activeDir), 'Active applied tailored dir must be preserved');
    assert.ok(fs.existsSync(recentOrphanDir), 'Recent (<1h) preview tailored dir must be preserved');
    assert.ok(!fs.existsSync(oldOrphanDir), 'Old orphaned tailored dir must be pruned');
    assert.ok(!fs.existsSync(path.join(tmpDir, 'uploads')), 'Dead empty uploads/ dir must be removed');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 226: Top-10 free Gemini discovery preserves Gemma sizes, uses x-goog-api-key, and filters limit:0', async () => {
  const tmpDir = makeSandbox();
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;

  try {
    const discovery = require('../scripts/engine/model-discovery');
    const fakeModels = [
      { name: 'models/gemini-4-argon', supportedGenerationMethods: ['generateContent'] },       // will return 429 limit: 0
      { name: 'models/gemini-4-helium', supportedGenerationMethods: ['generateContent'] },      // 200 OK
      { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },     // 200 OK
      { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },// 429 normal RPM -> keep
      { name: 'models/gemma-4-31b-it', supportedGenerationMethods: ['generateContent'] },       // 200 OK
      { name: 'models/gemma-4-26b-a4b-it', supportedGenerationMethods: ['generateContent'] }    // 200 OK (must not collide with 31b!)
    ];

    const seenHeaders = [];
    const seenUrls = [];
    const mockFetch = async (url, opts = {}) => {
      seenUrls.push(url);
      seenHeaders.push(opts.headers || {});
      if (url.includes('/models?pageSize=')) {
        return { ok: true, status: 200, json: async () => ({ models: fakeModels }) };
      }
      if (url.includes('gemini-4-argon:generateContent')) {
        return { ok: false, status: 429, text: async () => 'Quota exceeded for metric free_tier_requests, limit: 0' };
      }
      if (url.includes('gemini-3.5-flash-lite:generateContent')) {
        return { ok: false, status: 429, text: async () => 'Rate limit exceeded, retry after 12s' };
      }
      return { ok: true, status: 200, text: async () => '{}' };
    };

    const result = await discovery.refreshDailyTop10({
      apiKey: 'AIzaSyMockHeaderKey1234567890123456789',
      forceRefresh: true,
      verifyFreeTier: true,
      resetBlacklist: true,
      fetchFn: mockFetch
    });

    assert.strictEqual(result.refreshed, true);
    assert.strictEqual(result.verifiedFreeTier, true);
    const ids = result.models.map(m => m.modelId);
    assert.ok(!ids.includes('gemini-4-argon'), 'limit:0 billing-only model must be filtered out');
    assert.ok(ids.includes('gemini-4-helium'));
    assert.ok(ids.includes('gemini-3.5-flash-lite'), 'Normal RPM 429 model must be kept');
    assert.ok(ids.includes('gemma-4-31b-it') && ids.includes('gemma-4-26b-a4b-it'), 'Distinct Gemma parameter sizes must both be preserved');
    assert.ok(seenUrls.every(u => !u.includes('key=')), 'API key must NEVER be passed in URL query string');
    assert.ok(seenHeaders.every(h => h['x-goog-api-key'] === 'AIzaSyMockHeaderKey1234567890123456789'), 'API key must be passed via x-goog-api-key header');
  } finally {
    if (prevDataDir !== undefined) process.env.DATA_DIR = prevDataDir; else delete process.env.DATA_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Phase 229: Automatic daily model sync skips fresh cache, auto-probes when >24h expired, and deduplicates concurrent calls', async () => {
  const tmpDir = makeSandbox();
  const prevDataDir = process.env.DATA_DIR;
  const prevEnvKey = process.env.GEMINI_API_KEY;
  process.env.DATA_DIR = tmpDir;
  process.env.GEMINI_API_KEY = 'AIzaSyAutoDailySyncKey12345678901234567';

  try {
    const discovery = require('../scripts/engine/model-discovery');
    let listCalls = 0;
    const mockFetch = async (url) => {
      if (url.includes('/models?pageSize=')) {
        listCalls++;
        await new Promise(r => setTimeout(r, 25));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            models: [
              { name: 'models/gemini-4-helium', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }
            ]
          })
        };
      }
      return { ok: true, status: 200, text: async () => '{}' };
    };

    // 1. Concurrent calls when cache missing -> single-flight guard executes models.list only ONCE
    const [r1, r2] = await Promise.all([
      discovery.ensureFreshLiveModels({ fetchFn: mockFetch }),
      discovery.ensureFreshLiveModels({ fetchFn: mockFetch })
    ]);
    assert.strictEqual(listCalls, 1, 'Concurrent refreshes must share one single-flight request');
    assert.strictEqual(r1.refreshed, true);
    assert.strictEqual(r1.verifiedFreeTier, true);
    assert.strictEqual(r2.models.length, 2);

    // 2. Subsequent call within 24h -> returns immediately from cache (0 network calls)
    const cachedRes = await discovery.ensureFreshLiveModels({ fetchFn: mockFetch });
    assert.strictEqual(cachedRes.refreshed, false);
    assert.strictEqual(cachedRes.source, 'cache');
    assert.strictEqual(listCalls, 1, 'Fresh <24h cache must not call Google API');

    // 3. Expire cache (>24h ago) -> automatically runs full free-tier verification again
    const cachePath = discovery.getLiveModelsCachePath();
    const expired = JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    expired.expiresAt = Date.now() - 1000;
    fs.writeFileSync(cachePath, JSON.stringify(expired, null, 2), 'utf8');

    const dailyRes = await discovery.ensureFreshLiveModels({ fetchFn: mockFetch });
    assert.strictEqual(dailyRes.refreshed, true);
    assert.strictEqual(dailyRes.verifiedFreeTier, true);
    assert.strictEqual(listCalls, 2, 'Expired >24h cache must automatically refresh once');
  } finally {
    if (prevDataDir !== undefined) process.env.DATA_DIR = prevDataDir; else delete process.env.DATA_DIR;
    if (prevEnvKey !== undefined) process.env.GEMINI_API_KEY = prevEnvKey; else delete process.env.GEMINI_API_KEY;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

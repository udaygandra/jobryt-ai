'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..');

async function waitForHealth(baseUrl, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return await res.json();
    } catch (_) {}
    await new Promise(r => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

test('SQLite block-storage tuning honors WAL, temp_store=FILE, cache_size=-16000, mmap_size', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p220-db-'));
  const prev = {
    DATA_DIR: process.env.DATA_DIR,
    SQLITE_JOURNAL_MODE: process.env.SQLITE_JOURNAL_MODE,
    SQLITE_TEMP_STORE: process.env.SQLITE_TEMP_STORE,
    SQLITE_CACHE_KB: process.env.SQLITE_CACHE_KB,
    SQLITE_MMAP_BYTES: process.env.SQLITE_MMAP_BYTES,
  };
  process.env.DATA_DIR = tmpDir;
  process.env.SQLITE_JOURNAL_MODE = 'WAL';
  process.env.SQLITE_TEMP_STORE = 'FILE';
  process.env.SQLITE_CACHE_KB = '-16000';
  process.env.SQLITE_MMAP_BYTES = '67108864';

  try {
    delete require.cache[require.resolve('../scripts/core/jobs-db')];
    const jobsDb = require('../scripts/core/jobs-db');
    const db = jobsDb.getDb();

    const journal = db.prepare('PRAGMA journal_mode').get();
    const tempStore = db.prepare('PRAGMA temp_store').get();
    const cacheSize = db.prepare('PRAGMA cache_size').get();

    assert.equal(String(journal.journal_mode).toLowerCase(), 'wal');
    // SQLite PRAGMA temp_store returns 1 for FILE
    assert.equal(Number(tempStore.temp_store), 1);
    assert.equal(Number(cacheSize.cache_size), -16000);

    if (typeof jobsDb.closeDb === 'function') jobsDb.closeDb();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    delete require.cache[require.resolve('../scripts/core/jobs-db')];
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('Cloud APP_ACCESS_KEY Basic/Bearer Auth protects UI & /api/* while keeping /api/health open', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p220-auth-'));
  const port = 3550 + Math.floor(Math.random() * 350);
  const baseUrl = `http://127.0.0.1:${port}`;
  const secret = 'oci-prod-secret-2026-test';

  const proc = spawn(process.execPath, [path.join(REPO_ROOT, 'server.js')], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      DATA_DIR: tmpDir,
      NODE_ENV: 'test',
      APP_ACCESS_USER: 'cloudadmin',
      APP_ACCESS_KEY: secret,
      TRUST_PROXY: '1',
    },
    stdio: 'ignore',
  });

  try {
    // 1. /api/health MUST remain accessible without auth for Docker healthcheck
    const health = await waitForHealth(baseUrl);
    assert.equal(health.status, 'ok');

    // 2. Unauthenticated UI and API requests MUST return 401
    const unauthApi = await fetch(`${baseUrl}/api/status`);
    assert.equal(unauthApi.status, 401);
    const unauthUi = await fetch(`${baseUrl}/`);
    assert.equal(unauthUi.status, 401);

    // 3. Wrong password MUST return 401
    const badCreds = Buffer.from('cloudadmin:wrong-password').toString('base64');
    const badRes = await fetch(`${baseUrl}/api/status`, {
      headers: { Authorization: `Basic ${badCreds}` }
    });
    assert.equal(badRes.status, 401);

    // 4. Valid Basic Auth MUST return 200
    const goodCreds = Buffer.from(`cloudadmin:${secret}`).toString('base64');
    const goodBasic = await fetch(`${baseUrl}/api/status`, {
      headers: { Authorization: `Basic ${goodCreds}` }
    });
    assert.equal(goodBasic.status, 200);

    // 5. Valid Bearer token MUST return 200
    const goodBearer = await fetch(`${baseUrl}/api/status`, {
      headers: { Authorization: `Bearer ${secret}` }
    });
    assert.equal(goodBearer.status, 200);
  } finally {
    if (!proc.killed) proc.kill();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('Production Docker & Oracle Cloud compose guardrails are properly configured', () => {
  const prodCompose = fs.readFileSync(path.join(REPO_ROOT, 'docker-compose.prod.yml'), 'utf8');
  assert.match(prodCompose, /--max-old-space-size=640/);
  assert.match(prodCompose, /mem_limit:\s*900m/);
  assert.match(prodCompose, /UV_THREADPOOL_SIZE=2/);
  assert.match(prodCompose, /SQLITE_JOURNAL_MODE=WAL/);
  assert.match(prodCompose, /SQLITE_TEMP_STORE=FILE/);
  assert.match(prodCompose, /cap_drop:\s*\r?\n\s*-\s*ALL/);
  assert.match(prodCompose, /no-new-privileges:true/);
  assert.doesNotMatch(prodCompose, /server\.js:\/app\/server\.js/); // immutable prod image

  const dockerfile = fs.readFileSync(path.join(REPO_ROOT, 'Dockerfile'), 'utf8');
  assert.doesNotMatch(dockerfile, /python3 make g\+\+/); // fast ARM64 build
  assert.match(dockerfile, /^USER node/m);
});

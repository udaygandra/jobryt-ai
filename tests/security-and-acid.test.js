/**
 * Phase 142: Security (AppSec, Path Traversal, SSRF, ZIP Bomb, XSS, Secrets) & ACID Regression Suite
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const {
  safeJoin,
  sanitizeArtifactFilename,
  neutralizeSpreadsheetCell,
  writeFileAtomicSync,
  maskSecret
} = require('../scripts/core/common-utils');
const { redactSettingsForClient } = require('../scripts/core/settings-helper');
const { isPrivateOrReservedIp, validatePublicUrl, resolveWorkdayCxs, resolveGreenhouseApi } = require('../scripts/engine/jd-fetcher');
const { extractDocxText } = require('../scripts/engine/local-resume-extractor');

async function run() {
  console.log('=== Phase 142 Security & ACID Verification Suite ===');

  // [1] Path Traversal & SafeJoin sibling-prefix defense
  {
    const base = path.resolve('/app/data/tailored');
    assert.strictEqual(safeJoin(base, 'job1', 'resume.pdf'), path.resolve(base, 'job1', 'resume.pdf'));
    assert.throws(() => safeJoin(base, '..', '..', 'server.js'), /path traversal/i);
    assert.throws(() => safeJoin(base, '../tailored2/evil.pdf'), /path traversal/i);

    assert.strictEqual(sanitizeArtifactFilename('Jane_Doe_Resume_Acme_12345.pdf', '.pdf'), 'Jane_Doe_Resume_Acme_12345.pdf');
    assert.strictEqual(sanitizeArtifactFilename('../../../server.js'), null);
    assert.strictEqual(sanitizeArtifactFilename('resume.json'), null);
    assert.strictEqual(sanitizeArtifactFilename('evil.pdf\0.txt'), null);
    assert.strictEqual(sanitizeArtifactFilename('a/b.pdf'), null);
    console.log('  [PASS] 1. Path traversal & artifact filename allowlist');
  }

  // [2] Secret Redaction & Spreadsheet Formula Neutralization
  {
    const sampleSettings = {
      score_threshold: 60,
      api_keys: {
        llm: { provider: 'gemini', key: 'AIzaSyTESTSECRETKEY1234567890123456789' },
        gemini: 'AIzaSyTESTSECRETKEY1234567890123456789',
        gemini_keys: [{ id: 'k1', email: 'a@b.com', key: 'AIzaSyPOOLKEY1234567890123456789012345', masked: 'AIza...2345', is_active: true }],
        adzuna: { ADZUNA_APP_ID: '1234567890', ADZUNA_APP_KEY: 'abcdef1234567890abcdef1234567890' }
      }
    };
    const redacted = redactSettingsForClient(sampleSettings);
    const jsonOut = JSON.stringify(redacted);
    assert(!jsonOut.includes('AIzaSyTESTSECRETKEY'), 'Raw primary key must never leak');
    assert(!jsonOut.includes('AIzaSyPOOLKEY'), 'Raw pool key must never leak');
    assert(!jsonOut.includes('abcdef1234567890abcdef1234567890'), 'Raw Adzuna key must never leak');
    assert.strictEqual(redacted.api_keys.llm.hasKey, true);
    assert.strictEqual(redacted.api_keys.gemini_keys[0].hasKey, true);
    assert.strictEqual(redacted.api_keys.gemini_keys[0].key, undefined);
    assert.strictEqual(maskSecret('short'), '••••••••');

    assert.strictEqual(neutralizeSpreadsheetCell('=CMD("calc")'), "'=CMD(\"calc\")");
    assert.strictEqual(neutralizeSpreadsheetCell('+1+1'), "'+1+1");
    assert.strictEqual(neutralizeSpreadsheetCell('-2+3'), "'-2+3");
    assert.strictEqual(neutralizeSpreadsheetCell('@SUM(A1)'), "'@SUM(A1)");
    assert.strictEqual(neutralizeSpreadsheetCell('Senior Nurse'), 'Senior Nurse');
    console.log('  [PASS] 2. API key redaction & CSV/XLSX formula neutralization');
  }

  // [3] SSRF Private IP, Loopback, IMDS & ATS Domain Spoofing Guard
  {
    assert.strictEqual(isPrivateOrReservedIp('127.0.0.1'), true);
    assert.strictEqual(isPrivateOrReservedIp('169.254.169.254'), true);
    assert.strictEqual(isPrivateOrReservedIp('10.0.0.5'), true);
    assert.strictEqual(isPrivateOrReservedIp('172.16.0.1'), true);
    assert.strictEqual(isPrivateOrReservedIp('192.168.1.10'), true);
    assert.strictEqual(isPrivateOrReservedIp('100.64.0.1'), true);
    assert.strictEqual(isPrivateOrReservedIp('::1'), true);
    assert.strictEqual(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
    assert.strictEqual(isPrivateOrReservedIp('8.8.8.8'), false);

    await assert.rejects(() => validatePublicUrl('http://127.0.0.1:3000/api/status'), /SSRF guard/i);
    await assert.rejects(() => validatePublicUrl('http://169.254.169.254/latest/meta-data/'), /SSRF guard/i);
    await assert.rejects(() => validatePublicUrl('http://localhost/admin'), /SSRF guard/i);
    await assert.rejects(() => validatePublicUrl('file:///etc/passwd'), /SSRF guard/i);

    assert.strictEqual(resolveWorkdayCxs('https://evil-myworkdayjobs.com.attacker.tld/en/site/job/123'), null);
    assert.strictEqual(resolveGreenhouseApi('https://greenhouse.io.evil.tld/acme/jobs/123'), null);
    assert.ok(resolveGreenhouseApi('https://boards.greenhouse.io/acme/jobs/123456'));
    console.log('  [PASS] 3. SSRF IP/localhost/IMDS/scheme & ATS hostname spoofing guards');
  }

  // [4] DOCX ZIP Bomb Guard
  {
    // Craft a minimal ZIP buffer whose Central Directory declares 50 MB uncompressed size
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 10);  // 1 entry
    eocd.writeUInt32LE(0, 16);  // cdOffset = 0
    const cd = Buffer.alloc(46 + 17);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(8, 10);           // deflate
    cd.writeUInt32LE(10, 20);          // compSize
    cd.writeUInt32LE(50 * 1024 * 1024, 24); // uncompSize = 50MB (> 15MB limit)
    cd.writeUInt16LE(17, 28);          // filename len
    cd.write('word/document.xml', 46, 'utf8');
    const bombBuf = Buffer.concat([cd, eocd]);
    await assert.rejects(() => extractDocxText(bombBuf), /ZIP bomb|safety limit/i);
    console.log('  [PASS] 4. DOCX ZIP bomb Central Directory size guard');
  }

  // [5] Frontend XSS & URL Sanitizer Static + Runtime Verification
  {
    const utilsSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'utils.js'), 'utf8');
    const vm = require('vm');
    const ctx = { URL, window: { location: { origin: 'http://localhost:3000' } }, document: {}, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } };
    vm.runInNewContext(utilsSrc, ctx);
    assert.strictEqual(ctx.escapeHtml("x' onclick='alert(1)"), 'x&#39; onclick=&#39;alert(1)');
    assert.strictEqual(ctx.sanitizeExternalUrl('javascript:alert(1)'), '');
    assert.strictEqual(ctx.sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), '');
    assert.strictEqual(ctx.sanitizeExternalUrl('https://jobs.example.com/123'), 'https://jobs.example.com/123');

    const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    assert(!serverSrc.includes("app.use('/data', express.static"), '/data static mount must be removed');
    assert(!serverSrc.includes('express.urlencoded'), 'express.urlencoded must be removed to block simple-POST CSRF');
    const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
    assert(!indexHtml.includes('document.write(cachedHtml)'), 'document.write(cachedHtml) must be removed');
    console.log('  [PASS] 5. Frontend XSS escaping, URL sanitizer, and server surface checks');
  }

  // [6] Atomic File Write Durability
  {
    const tmpFile = path.join(os.tmpdir(), `jobryt-atomic-test-${process.pid}-${Date.now()}.json`);
    try {
      writeFileAtomicSync(tmpFile, JSON.stringify({ ok: true }));
      const parsed = JSON.parse(fs.readFileSync(tmpFile, 'utf8'));
      assert.strictEqual(parsed.ok, true);
    } finally {
      try { fs.unlinkSync(tmpFile); } catch (_) {}
    }
    console.log('  [PASS] 6. Crash-safe atomic file writer');
  }

  // [7] SQLite ACID Transactions, Rollback, Non-Resurrecting Update, LIKE Escaping & pdf_path Confinement
  {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p142-acid-'));
    const prevDataDir = process.env.DATA_DIR;
    try {
      process.env.DATA_DIR = tmpDataDir;
      delete require.cache[require.resolve('../scripts/core/jobs-db')];
      const jobsDb = require('../scripts/core/jobs-db');
      const db = jobsDb.getDb();

      // Verify PRAGMAs: foreign_keys ON & user_version >= 2
      const fk = db.prepare('PRAGMA foreign_keys;').get();
      assert.strictEqual(Number(fk.foreign_keys ?? Object.values(fk)[0]), 1, 'PRAGMA foreign_keys must be ON');
      const uv = db.prepare('PRAGMA user_version;').get();
      assert(Number(uv.user_version ?? Object.values(uv)[0]) >= 2, 'PRAGMA user_version must be >= 2');

      // Atomic rollback proof
      assert.throws(() => {
        jobsDb.withTransaction(db, (txDb) => {
          txDb.prepare('INSERT INTO seen_jobs (id, seen_at) VALUES (?, ?)').run('rollback_test_id', new Date().toISOString());
          throw new Error('simulated mid-tx failure');
        });
      }, /simulated mid-tx failure/);
      assert.strictEqual(jobsDb.isJobSeen('rollback_test_id'), false, 'Rolled-back row must not persist');

      // Non-resurrecting updatePendingJobIfPresent
      assert.strictEqual(jobsDb.updatePendingJobIfPresent({ id: 'ghost_123456', title: 'Ghost', company: 'None' }), false);
      assert.strictEqual(jobsDb.findJobRecord('ghost_123456'), null, 'Missing pending job must never be resurrected');

      // Atomic saveAppliedJob removes pending row + populates getAppliedJob + blocks arbitrary pdf_path read
      jobsDb.savePendingJob({ id: 'job_acid_001', title: 'Registered Nurse', company: 'General Hospital', match_score: 88 });
      jobsDb.saveAppliedJob({
        id: 'job_acid_001',
        title: 'Registered Nurse',
        company: 'General Hospital',
        pdf_path: path.join(__dirname, '..', 'server.js'), // attacker-supplied path outside tailored/
        status: 'Applied'
      });
      const appliedRow = jobsDb.getAppliedJob('job_acid_001');
      assert(appliedRow && appliedRow.title === 'Registered Nurse', 'getAppliedJob must return persisted row');
      assert.strictEqual(appliedRow.pdf_base64, '', 'Arbitrary local file outside tailored/ must NOT be read into pdf_base64');
      assert.strictEqual(jobsDb.getPendingJobs().length, 0, 'saveAppliedJob must atomically remove pending_jobs row');

      // Atomic rejectJob
      jobsDb.savePendingJob({ id: 'job_acid_002', title: 'Civil Engineer', company: 'InfraCo', match_score: 72 });
      jobsDb.rejectJob('job_acid_002');
      assert.strictEqual(jobsDb.getPendingJobs().length, 0);
      assert.strictEqual(jobsDb.getRejectedJobs().length, 1);
      assert.strictEqual(jobsDb.isJobSeen('job_acid_002'), true);

      // LIKE wildcard injection safety ('%' must not match unrelated jobs)
      assert.strictEqual(jobsDb.findJobRecord('%'), null, 'Wildcard "%" must not match arbitrary jobs');
      assert.strictEqual(jobsDb.findJobRecord('________'), null, 'Wildcard "________" must not match arbitrary jobs');

      db.close();
    } finally {
      delete require.cache[require.resolve('../scripts/core/jobs-db')];
      if (prevDataDir === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = prevDataDir;
      try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
    }
    console.log('  [PASS] 7. SQLite ACID transactions, rollback, PRAGMAs, getAppliedJob, pdf_path confinement & LIKE escaping');
  }

  console.log('=== ALL PHASE 142 SECURITY & ACID CHECKS PASSED ===');
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});

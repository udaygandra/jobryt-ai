/**
 * Phase 185 — Self-Healing Legacy SQLite Migration & Minimal UI Verification Suite
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

test('1. Self-healing SQLite migration upgrades legacy user_version=3 DB missing status_history_json & enables stage updates', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p185-'));
  const trackingDir = path.join(tmpDir, 'tracking');
  fs.mkdirSync(trackingDir, { recursive: true });
  const dbPath = path.join(trackingDir, 'jobs.db');

  // Seed a real legacy DB with PRAGMA user_version=3 and WITHOUT status_history_json/updated_at/follow_up_date/interview_date
  const legacyDb = new DatabaseSync(dbPath);
  legacyDb.exec(`
    CREATE TABLE applied_jobs (
      id TEXT PRIMARY KEY,
      job_id TEXT,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      location TEXT,
      job_url TEXT DEFAULT '',
      source TEXT DEFAULT 'adzuna',
      applied_at TEXT DEFAULT '2026-12-20T00:00:00Z',
      status TEXT DEFAULT 'Applied',
      notes TEXT DEFAULT ''
    );
    INSERT INTO applied_jobs (id, job_id, title, company, location, status)
    VALUES ('adzuna_6012197835', 'adzuna_6012197835', 'Data & Analytics Consultant', 'Comtech', 'Toronto', 'Applied');
    PRAGMA user_version = 3;
  `);
  legacyDb.close();

  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;
  delete require.cache[require.resolve('../scripts/core/jobs-db')];
  try {
    const jobsDb = require('../scripts/core/jobs-db');
    const ok1 = jobsDb.updateJobStatus('adzuna_6012197835', 'Interviewing');
    assert.equal(ok1, true, 'Stage transition Applied -> Interviewing must succeed on legacy upgraded DB');

    const ok2 = jobsDb.updateJobStatus('adzuna_6012197835', 'Offer');
    assert.equal(ok2, true, 'Stage transition Interviewing -> Offer must succeed');

    const row = jobsDb.getDb().prepare('SELECT status, status_history_json, updated_at FROM applied_jobs WHERE id = ?').get('adzuna_6012197835');
    assert.equal(row.status, 'Offer');
    assert.ok(row.updated_at && row.updated_at.length > 10, 'updated_at must be stamped');
    const hist = JSON.parse(row.status_history_json || '[]');
    assert.equal(hist.length, 2);
    assert.equal(hist[0].status, 'Interviewing');
    assert.equal(hist[1].status, 'Offer');
  } finally {
    delete require.cache[require.resolve('../scripts/core/jobs-db')];
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
});

test('2. Minimal UI Contract: zero duplicate Outreach Hub button or noisy marketing badge in applied.js', () => {
  const appliedJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'applied.js'), 'utf8');
  assert.ok(!appliedJs.includes('Outreach Hub →'), 'Duplicate Outreach Hub button must be removed from applied card');
  assert.ok(!appliedJs.includes('100% Free • Direct LinkedIn & Google X-Ray'), 'Noisy marketing badge must be removed');
});

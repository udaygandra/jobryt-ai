/**
 * jobs-db.js — Universal SQLite Database Manager for Jobryt AI Agent
 *
 * PURPOSE:
 *   Persists applied jobs, tailored summaries, cover letters, generated PDFs,
 *   seen jobs (deduplication), pending approval jobs, rejected jobs, and recruiter cache
 *   in a local SQLite database (data/tracking/jobs.db) with WAL mode.
 *
 * BENEFITS:
 *   - Minimal RAM footprint: queries rows on demand instead of loading giant JSON arrays
 *   - ACID compliant: zero risk of file corruption during concurrent workflow writes
 *   - Fast exports: instant SQL queries for /export and /applied commands
 *   - Fast deduplication: O(1) indexed lookups for seen jobs
 *   - Full compatibility: syncs lightweight indexes to JSON files for backward compatibility
 */

const fs = require('fs');
const path = require('path');
let DatabaseSync;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch (err) {
  throw new Error(
    `node:sqlite is unavailable in Node ${process.version}. ` +
    'Jobryt requires Node.js >= 22.13 (use the Node 22 runtime in Dockerfile).'
  );
}
const { getDataDir, readJsonFile, writeJsonFile, safeJoin } = require('./common-utils');

let dbInstance = null;
let txDepth = 0;

/**
 * Executes `fn(db)` inside an ACID `BEGIN IMMEDIATE ... COMMIT / ROLLBACK` transaction.
 * Supports safe re-entrant nesting via `txDepth` so composite helpers share the outer transaction.
 */
function withTransaction(db, fn) {
  const isOuter = txDepth === 0;
  if (isOuter) {
    db.exec('BEGIN IMMEDIATE');
  }
  txDepth++;
  try {
    const result = fn(db);
    if (isOuter) {
      db.exec('COMMIT');
    }
    return result;
  } catch (err) {
    if (isOuter) {
      try { db.exec('ROLLBACK'); } catch (_) {}
    }
    throw err;
  } finally {
    txDepth = Math.max(0, txDepth - 1);
  }
}

/**
 * Escapes SQL LIKE wildcards (%, _, \) for use with `ESCAPE '\'`.
 */
function escapeLike(val) {
  return String(val || '').replace(/[\\%_]/g, '\\$&');
}

/**
 * Confines PDF base64 reads strictly to real `.pdf` files under `<dataDir>/tailored/`.
 * Prevents arbitrary local file read via attacker-controlled `job.pdf_path`.
 */
function safeReadTailoredPdfBase64(pdfPath) {
  if (!pdfPath || typeof pdfPath !== 'string') return '';
  try {
    const tailoredRoot = path.resolve(getDataDir(), 'tailored');
    if (!fs.existsSync(tailoredRoot) || !fs.existsSync(pdfPath)) return '';
    const realRoot = fs.realpathSync(tailoredRoot);
    const realTarget = fs.realpathSync(pdfPath);
    if (!realTarget.startsWith(realRoot + path.sep)) return '';
    if (!realTarget.toLowerCase().endsWith('.pdf')) return '';
    const stat = fs.statSync(realTarget);
    if (!stat.isFile() || stat.size > 10 * 1024 * 1024) return '';
    return fs.readFileSync(realTarget).toString('base64');
  } catch (_) {
    return '';
  }
}

/**
 * Resolves the path to the jobs.db SQLite file.
 */
function getDbPath() {
  const dataDir = getDataDir();
  const trackingDir = path.join(dataDir, 'tracking');
  if (!fs.existsSync(trackingDir)) {
    fs.mkdirSync(trackingDir, { recursive: true });
  }
  return path.join(trackingDir, 'jobs.db');
}

/**
 * Opens or initializes the SQLite database and creates the required schema.
 */
function getDb() {
  if (dbInstance) return dbInstance;

  const dbPath = getDbPath();
  dbInstance = new DatabaseSync(dbPath);

  // Configure ACID durability & concurrency PRAGMAs:
  // Use DELETE + synchronous=FULL by default for 100% crash-safe ACID durability AND
  // cross-OS safety across Docker bind mounts (WAL -shm mmap can lock across Windows host <-> Linux container).
  // Single-OS Linux deployments may opt into WAL + NORMAL via SQLITE_JOURNAL_MODE=WAL.
  dbInstance.exec('PRAGMA busy_timeout = 10000;');
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  dbInstance.exec('PRAGMA temp_store = MEMORY;');
  const preferWal = String(process.env.SQLITE_JOURNAL_MODE || '').toUpperCase() === 'WAL';
  try {
    if (preferWal) {
      dbInstance.exec('PRAGMA journal_mode = WAL;');
      dbInstance.exec('PRAGMA synchronous = NORMAL;');
    } else {
      dbInstance.exec('PRAGMA journal_mode = DELETE;');
      dbInstance.exec('PRAGMA synchronous = FULL;');
    }
  } catch (_) {}

  // Create tables if they do not exist
  dbInstance.exec(`
    CREATE TABLE IF NOT EXISTS applied_jobs (
      id TEXT PRIMARY KEY,
      job_id TEXT,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      location TEXT,
      job_url TEXT,
      source TEXT,
      match_score INTEGER DEFAULT 80,
      ats_keyword_fit INTEGER DEFAULT 90,
      tailored_summary TEXT,
      tailored_experience TEXT,
      cover_letter TEXT,
      pdf_path TEXT,
      pdf_filename TEXT,
      recruiter_name TEXT,
      recruiter_email TEXT,
      recruiter_linkedin TEXT,
      applied_at TEXT NOT NULL,
      status TEXT DEFAULT 'Applied',
      scanned_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_applied_jobs_applied_at ON applied_jobs(applied_at DESC);
    CREATE INDEX IF NOT EXISTS idx_applied_jobs_job_id ON applied_jobs(job_id);

    CREATE TABLE IF NOT EXISTS pending_jobs (
      id TEXT PRIMARY KEY,
      job_id TEXT,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      location TEXT,
      job_url TEXT,
      match_score INTEGER,
      payload_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rejected_jobs (
      id TEXT PRIMARY KEY,
      job_id TEXT,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      location TEXT,
      match_score INTEGER,
      payload_json TEXT,
      rejected_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS seen_jobs (
      id TEXT PRIMARY KEY,
      seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recruiter_cache (
      cache_key TEXT PRIMARY KEY,
      domain TEXT,
      contacts_json TEXT,
      cached_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recruiter_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id TEXT,
      company TEXT NOT NULL,
      city TEXT,
      contacts_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tailored_resumes (
      id TEXT PRIMARY KEY,
      job_id TEXT,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      location TEXT,
      tailored_summary TEXT,
      categorized_skills_json TEXT,
      tailored_experience_json TEXT,
      cover_letter TEXT,
      resume_json TEXT,
      pdf_path TEXT,
      pdf_filename TEXT,
      pdf_base64 TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tailored_resumes_job_id ON tailored_resumes(job_id);
    CREATE INDEX IF NOT EXISTS idx_tailored_resumes_created_at ON tailored_resumes(created_at DESC);
  `);

  // Gate one-time schema migrations & backfills via PRAGMA user_version inside an ACID transaction
  const CURRENT_SCHEMA_VERSION = 2;
  let userVersion = 0;
  try {
    const vRow = dbInstance.prepare('PRAGMA user_version;').get();
    userVersion = Number(vRow && (vRow.user_version ?? Object.values(vRow)[0])) || 0;
  } catch (_) {}

  if (userVersion < CURRENT_SCHEMA_VERSION) {
    const alterStatements = [
      'ALTER TABLE pending_jobs ADD COLUMN job_id TEXT;',
      'ALTER TABLE rejected_jobs ADD COLUMN job_id TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN categorized_skills TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN tailored_resume_json TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN pdf_base64 TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN notes TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN raw_jd_text TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN segmented_sections_json TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN jd_vocabulary_json TEXT;',
      'ALTER TABLE pending_jobs ADD COLUMN raw_jd_text TEXT;',
      'ALTER TABLE pending_jobs ADD COLUMN segmented_sections_json TEXT;',
      'ALTER TABLE pending_jobs ADD COLUMN jd_vocabulary_json TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN scanned_at TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN payload_json TEXT;',
    ];
    for (const sql of alterStatements) {
      try { dbInstance.exec(sql); } catch (_) {}
    }

    withTransaction(dbInstance, (txDb) => {
      // Backfill any applied or pending jobs with missing or empty job_url using universal search fallback
      const missingApplied = txDb.prepare("SELECT id, title, company FROM applied_jobs WHERE job_url IS NULL OR trim(job_url) = ''").all();
      if (missingApplied && missingApplied.length > 0) {
        const updateStmt = txDb.prepare('UPDATE applied_jobs SET job_url = ? WHERE id = ?');
        for (const row of missingApplied) {
          const fallbackUrl = `https://www.google.com/search?q=${encodeURIComponent(row.title + ' ' + row.company + ' job')}`;
          updateStmt.run(fallbackUrl, row.id);
        }
      }

      const missingPending = txDb.prepare("SELECT id, title, company FROM pending_jobs WHERE job_url IS NULL OR trim(job_url) = ''").all();
      if (missingPending && missingPending.length > 0) {
        const updateStmt = txDb.prepare('UPDATE pending_jobs SET job_url = ? WHERE id = ?');
        for (const row of missingPending) {
          const fallbackUrl = `https://www.google.com/search?q=${encodeURIComponent(row.title + ' ' + row.company + ' job')}`;
          updateStmt.run(fallbackUrl, row.id);
        }
      }

      // Migrate legacy seen_jobs.json once if seen_jobs table is empty
      const rowCount = txDb.prepare('SELECT count(*) as count FROM seen_jobs').get();
      if (rowCount && rowCount.count === 0) {
        const dataDir = getDataDir();
        const seenJsonPath = path.join(dataDir, 'tracking', 'seen_jobs.json');
        if (fs.existsSync(seenJsonPath)) {
          const seenList = readJsonFile(seenJsonPath, []);
          if (Array.isArray(seenList) && seenList.length > 0) {
            const insertStmt = txDb.prepare('INSERT OR IGNORE INTO seen_jobs (id, seen_at) VALUES (?, ?)');
            const now = new Date().toISOString();
            for (const item of seenList) {
              if (item) insertStmt.run(String(item).toLowerCase(), now);
            }
          }
        }
      }

      txDb.exec(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
    });
  }

  // Reclaim dead freelist bloat automatically when dead pages exceed 8 MB (>2000 pages)
  compactDbIfBloated(dbInstance);

  return dbInstance;
}

/**
 * Reclaims dead SQLite freelist pages if >2000 pages (~8 MB) are wasted.
 * Switches DB to INCREMENTAL auto_vacuum so future deletes keep disk size lean automatically.
 */
function compactDbIfBloated(db) {
  try {
    const flRow = db.prepare('PRAGMA freelist_count;').get();
    const freelist = Number(flRow && (flRow.freelist_count ?? Object.values(flRow)[0])) || 0;
    if (freelist > 2000) {
      db.exec('PRAGMA auto_vacuum = INCREMENTAL;');
      db.exec('VACUUM;');
      console.log(`[jobs-db] Reclaimed ${freelist} dead SQLite freelist pages (~${Math.round(freelist * 4 / 1024)} MB).`);
    }
  } catch (err) {
    console.warn('[jobs-db] Compaction skipped:', err.message);
  }
}

/**
 * O(1) SQL row counts for /api/status (avoids deserializing megabytes of payload_json just to count).
 */
function getJobCounts() {
  try {
    const db = getDb();
    const seen = db.prepare('SELECT count(*) as c FROM seen_jobs').get()?.c || 0;
    const pending = db.prepare('SELECT count(*) as c FROM pending_jobs').get()?.c || 0;
    const applied = db.prepare('SELECT count(*) as c FROM applied_jobs').get()?.c || 0;
    const rejected = db.prepare('SELECT count(*) as c FROM rejected_jobs').get()?.c || 0;
    return { seen, pending, applied, rejected };
  } catch (_) {
    return { seen: 0, pending: 0, applied: 0, rejected: 0 };
  }
}

// ── Applied Jobs & Tailored Resumes ──────────────────────────────────────────

function saveTailoredResume(data) {
  if (!data) return null;
  const db = getDb();
  const id = String(data.id || data.jobId || data.job_id || `res_${Date.now()}`);
  const jobId = String(data.jobId || data.job_id || id);
  const title = String(data.title || data.tailored_title || 'Target Role');
  const company = String(data.company_name || data.company || 'Target Company');
  const location = String(data.location || '');
  const summary = String(data.tailored_summary || data.humanized_summary || data.summary || '');
  const skillsJson = typeof data.categorized_skills === 'object'
    ? JSON.stringify(data.categorized_skills)
    : String(data.categorized_skills || '');
  const expJson = typeof data.tailored_experience === 'object'
    ? JSON.stringify(data.tailored_experience)
    : (typeof data.experience === 'object' ? JSON.stringify(data.experience) : String(data.tailored_experience || ''));
  const coverLetter = String(data.cover_letter || data.humanized_cover_letter || '');
  const resumeJson = typeof data.tailored_resume_json === 'object'
    ? JSON.stringify(data.tailored_resume_json)
    : (typeof data.resume_json === 'object' ? JSON.stringify(data.resume_json) : String(data.tailored_resume_json || data.resume_json || ''));
  const pdfPath = String(data.pdf_path || '');
  const pdfFilename = String(data.pdf_filename || (pdfPath ? path.basename(pdfPath) : ''));
  let pdfBase64 = String(data.pdf_base64 || '');
  if (!pdfBase64 && pdfPath) {
    pdfBase64 = safeReadTailoredPdfBase64(pdfPath);
  }
  const now = new Date().toISOString();

  const stmt = db.prepare(`
    INSERT INTO tailored_resumes (
      id, job_id, title, company, location, tailored_summary, categorized_skills_json,
      tailored_experience_json, cover_letter, resume_json, pdf_path, pdf_filename, pdf_base64, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      company = excluded.company,
      location = excluded.location,
      tailored_summary = excluded.tailored_summary,
      categorized_skills_json = excluded.categorized_skills_json,
      tailored_experience_json = excluded.tailored_experience_json,
      cover_letter = excluded.cover_letter,
      resume_json = excluded.resume_json,
      pdf_path = excluded.pdf_path,
      pdf_filename = excluded.pdf_filename,
      pdf_base64 = excluded.pdf_base64,
      created_at = excluded.created_at
  `);

  stmt.run(id, jobId, title, company, location, summary, skillsJson, expJson, coverLetter, resumeJson, pdfPath, pdfFilename, pdfBase64, now);
  return { id, jobId, title, company, pdfFilename };
}

function getTailoredResume(jobId) {
  if (!jobId) return null;
  const cleanId = String(jobId).trim();
  try {
    const db = getDb();
    let row = db.prepare('SELECT * FROM tailored_resumes WHERE id = ? OR job_id = ?').get(cleanId, cleanId);
    if (!row && cleanId.length >= 6) {
      const escaped = escapeLike(cleanId);
      row = db.prepare("SELECT * FROM tailored_resumes WHERE id LIKE ? ESCAPE '\\' OR job_id LIKE ? ESCAPE '\\'").get(`%${escaped}%`, `%${escaped}%`);
    }
    if (row) {
      return {
        ...row,
        categorized_skills: row.categorized_skills_json ? JSON.parse(row.categorized_skills_json) : null,
        tailored_experience: row.tailored_experience_json ? JSON.parse(row.tailored_experience_json) : null,
        resume_data: row.resume_json ? JSON.parse(row.resume_json) : null
      };
    }
  } catch (e) {
    console.error('getTailoredResume error:', e.message);
  }
  return null;
}

function getTailoredResumes(limit = 100) {
  try {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM tailored_resumes ORDER BY created_at DESC LIMIT ?').all(limit);
    return rows.map(r => ({
      ...r,
      categorized_skills: r.categorized_skills_json ? JSON.parse(r.categorized_skills_json) : null,
      tailored_experience: r.tailored_experience_json ? JSON.parse(r.tailored_experience_json) : null,
      resume_data: r.resume_json ? JSON.parse(r.resume_json) : null
    }));
  } catch (_) {
    return [];
  }
}

function getAppliedJob(id) {
  if (!id) return null;
  try {
    const db = getDb();
    const cleanId = String(id).trim();
    const row = db.prepare('SELECT * FROM applied_jobs WHERE id = ? OR job_id = ? LIMIT 1').get(cleanId, cleanId);
    if (!row) return null;
    let parsed = {};
    if (row.payload_json) {
      try { parsed = JSON.parse(row.payload_json); } catch (_) {}
    }
    return {
      ...parsed,
      ...row,
      tailored_experience: row.tailored_experience ? (() => { try { return JSON.parse(row.tailored_experience); } catch (_) { return row.tailored_experience; } })() : [],
      categorized_skills: row.categorized_skills ? (() => { try { return JSON.parse(row.categorized_skills); } catch (_) { return row.categorized_skills; } })() : null
    };
  } catch (e) {
    console.error('getAppliedJob error:', e.message);
    return null;
  }
}

function saveAppliedJob(job) {
  if (!job) return null;
  const db = getDb();

  return withTransaction(db, () => {
    const id = String(job.id || job.jobId || job.job_id || `app_${Date.now()}`);
    const jobId = String(job.jobId || job.job_id || id);

    // Preserve original description, requirements, and matched skills from existing pending/applied record if omitted
    const existingRecord = findJobRecord(jobId) || {};
    const mergedJob = {
      ...existingRecord,
      ...job,
      description: job.description || existingRecord.description || job.snippet || existingRecord.snippet || '',
      requirements: Array.isArray(job.requirements) && job.requirements.length > 0 ? job.requirements : (existingRecord.requirements || []),
      key_matched_skills: Array.isArray(job.key_matched_skills) && job.key_matched_skills.length > 0 ? job.key_matched_skills : (existingRecord.key_matched_skills || []),
      missing_skills: Array.isArray(job.missing_skills) && job.missing_skills.length > 0 ? job.missing_skills : (existingRecord.missing_skills || [])
    };
    const payloadJson = JSON.stringify(mergedJob);

    const title = String(mergedJob.title || mergedJob.tailored_title || 'Target Role');
    const company = String(mergedJob.company_name || mergedJob.company || 'Target Company');
    const location = String(mergedJob.location || '');
    let jobUrl = String(mergedJob.job_url || mergedJob.redirect_url || mergedJob.apply_url || mergedJob.url || mergedJob.link || '').trim();
    if (!jobUrl) {
      jobUrl = `https://www.google.com/search?q=${encodeURIComponent(title + ' ' + company + ' job')}`;
    }
    const source = String(mergedJob.source || 'Direct');
    const matchScore = parseInt(mergedJob.match_score || mergedJob.score || mergedJob.overall_score || 85, 10);
    const atsKeywordFit = parseInt(mergedJob.ats_keyword_fit || mergedJob.ats_coverage_pct || 90, 10);
    const tailoredSummary = String(mergedJob.tailored_summary || mergedJob.humanized_summary || '');
    const categorizedSkills = typeof mergedJob.categorized_skills === 'object'
      ? JSON.stringify(mergedJob.categorized_skills)
      : String(mergedJob.categorized_skills || '');
    const tailoredExperience = typeof mergedJob.tailored_experience === 'string'
      ? mergedJob.tailored_experience
      : JSON.stringify(mergedJob.tailored_experience || []);
    const coverLetter = String(mergedJob.cover_letter || mergedJob.humanized_cover_letter || '');
    const tailoredResumeJson = typeof mergedJob.tailored_resume_json === 'object'
      ? JSON.stringify(mergedJob.tailored_resume_json)
      : String(mergedJob.tailored_resume_json || '');
    const pdfPath = String(mergedJob.pdf_path || '');
    const pdfFilename = String(mergedJob.pdf_filename || path.basename(pdfPath) || '');
    let pdfBase64 = String(mergedJob.pdf_base64 || '');
    if (!pdfBase64 && pdfPath) {
      pdfBase64 = safeReadTailoredPdfBase64(pdfPath);
    }
    const recruiterName = String(mergedJob.recruiter_name || '');
    const recruiterEmail = String(mergedJob.recruiter_email || '');
    const recruiterLinkedin = String(mergedJob.recruiter_linkedin || '');
    const appliedAt = mergedJob.appliedAt || mergedJob.applied_at || new Date().toISOString();
    const status = String(mergedJob.status || 'Applied');
    const scannedAt = String(mergedJob.scanned_at || mergedJob.scannedAt || mergedJob.created_at || appliedAt);

    const stmt = db.prepare(`
      INSERT INTO applied_jobs (
        id, job_id, title, company, location, job_url, source,
        match_score, ats_keyword_fit, tailored_summary, tailored_experience,
        cover_letter, pdf_path, pdf_filename, recruiter_name, recruiter_email,
        recruiter_linkedin, applied_at, status, categorized_skills, tailored_resume_json, pdf_base64, scanned_at, payload_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        company = excluded.company,
        location = excluded.location,
        job_url = excluded.job_url,
        source = excluded.source,
        match_score = excluded.match_score,
        ats_keyword_fit = excluded.ats_keyword_fit,
        tailored_summary = excluded.tailored_summary,
        tailored_experience = excluded.tailored_experience,
        cover_letter = excluded.cover_letter,
        pdf_path = excluded.pdf_path,
        pdf_filename = excluded.pdf_filename,
        recruiter_name = excluded.recruiter_name,
        recruiter_email = excluded.recruiter_email,
        recruiter_linkedin = excluded.recruiter_linkedin,
        applied_at = excluded.applied_at,
        status = excluded.status,
        categorized_skills = excluded.categorized_skills,
        tailored_resume_json = excluded.tailored_resume_json,
        pdf_base64 = excluded.pdf_base64,
        scanned_at = excluded.scanned_at,
        payload_json = excluded.payload_json
    `);

    stmt.run(
      id, jobId, title, company, location, jobUrl, source,
      matchScore, atsKeywordFit, tailoredSummary, tailoredExperience,
      coverLetter, pdfPath, pdfFilename, recruiterName, recruiterEmail,
      recruiterLinkedin, appliedAt, status, categorizedSkills, tailoredResumeJson, pdfBase64, scannedAt, payloadJson
    );

    // Also save to dedicated tailored_resumes table inside the same transaction
    saveTailoredResume({
      id, jobId, title, company, location,
      tailored_summary: tailoredSummary,
      categorized_skills: job.categorized_skills,
      tailored_experience: job.tailored_experience,
      cover_letter: coverLetter,
      tailored_resume_json: job.tailored_resume_json,
      pdf_path: pdfPath,
      pdf_filename: pdfFilename,
      pdf_base64: pdfBase64
    });

    // Atomically remove from pending_jobs table
    db.prepare('DELETE FROM pending_jobs WHERE id = ? OR job_id = ?').run(String(jobId), String(jobId));

    return { id, title, company, status, appliedAt, pdfPath };
  });
}

function getAppliedJobs(limit = null) {
  try {
    const db = getDb();
    let rows;
    if (limit && Number(limit) > 0) {
      rows = db.prepare(`
        SELECT * FROM applied_jobs
        ORDER BY applied_at DESC
        LIMIT ?
      `).all(Number(limit));
    } else {
      rows = db.prepare(`
        SELECT * FROM applied_jobs
        ORDER BY applied_at DESC
      `).all();
    }
    return rows.map(r => {
      let parsed = {};
      if (r.payload_json) {
        try { parsed = JSON.parse(r.payload_json); } catch (_) {}
      }
      return {
        ...parsed,
        ...r,
        description: r.description || parsed.description || parsed.snippet || '',
        requirements: parsed.requirements || [],
        key_matched_skills: parsed.key_matched_skills || [],
        missing_skills: parsed.missing_skills || [],
        scanned_at: r.scanned_at || parsed.scanned_at || r.applied_at
      };
    });
  } catch (err) {
    console.error('Error querying applied_jobs from SQLite:', err.message);
    return [];
  }
}

function updateJobStatus(id, status, notes = null) {
  if (!id) return false;
  try {
    const db = getDb();
    if (notes !== null && notes !== undefined) {
      db.prepare(`UPDATE applied_jobs SET status = ?, notes = ? WHERE id = ? OR job_id = ?`).run(status, String(notes), String(id), String(id));
    } else {
      db.prepare(`UPDATE applied_jobs SET status = ? WHERE id = ? OR job_id = ?`).run(status, String(id), String(id));
    }
    return true;
  } catch (err) {
    console.error('updateJobStatus error:', err.message);
    return false;
  }
}

function updateJobNotes(id, notes) {
  if (!id) return false;
  try {
    const db = getDb();
    db.prepare(`UPDATE applied_jobs SET notes = ? WHERE id = ? OR job_id = ?`).run(String(notes || ''), String(id), String(id));
    return true;
  } catch (err) {
    console.error('updateJobNotes error:', err.message);
    return false;
  }
}

function deleteAppliedJob(id) {
  if (!id) return false;
  try {
    const db = getDb();
    db.prepare(`DELETE FROM applied_jobs WHERE id = ? OR job_id = ?`).run(String(id), String(id));
    return true;
  } catch (err) {
    console.error('deleteAppliedJob error:', err.message);
    return false;
  }
}

// ── Seen Jobs (Deduplication) ────────────────────────────────────────────────

function markJobSeen(id) {
  if (!id) return;
  try {
    const db = getDb();
    db.prepare('INSERT OR IGNORE INTO seen_jobs (id, seen_at) VALUES (?, ?)').run(
      String(id).toLowerCase(),
      new Date().toISOString()
    );
  } catch (_) { }
}

function markJobsSeen(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return;
  const db = getDb();
  withTransaction(db, (txDb) => {
    const stmt = txDb.prepare('INSERT OR IGNORE INTO seen_jobs (id, seen_at) VALUES (?, ?)');
    const now = new Date().toISOString();
    for (const id of ids) {
      if (id) stmt.run(String(id).toLowerCase(), now);
    }
  });
}

function isJobSeen(id) {
  if (!id) return false;
  try {
    const db = getDb();
    const row = db.prepare('SELECT 1 FROM seen_jobs WHERE id = ?').get(String(id).toLowerCase());
    return Boolean(row);
  } catch (_) {
    return false;
  }
}

function getSeenJobsCount() {
  try {
    const db = getDb();
    const row = db.prepare('SELECT count(*) as count FROM seen_jobs').get();
    return row ? row.count : 0;
  } catch (_) {
    return 0;
  }
}

// ── Pending Approval Jobs ────────────────────────────────────────────────────

function savePendingJob(job) {
  if (!job) return;
  try {
    const db = getDb();
    const id = String(job.id || job.jobId || job.job_id || `pend_${Date.now()}`);
    const jobId = String(job.jobId || job.job_id || id);
    const title = String(job.title || '');
    const company = String(job.company || job.company_name || '');
    const location = String(job.location || '');
    let jobUrl = String(job.job_url || job.redirect_url || job.apply_url || job.url || job.link || '').trim();
    if (!jobUrl) {
      jobUrl = `https://www.google.com/search?q=${encodeURIComponent(title + ' ' + company + ' job')}`;
    }
    const score = parseInt(job.match_score || job.score || 0, 10);
    const now = new Date().toISOString();
    const jobWithScanned = {
      ...job,
      scanned_at: job.scanned_at || job.scannedAt || now
    };
    const payload = JSON.stringify(jobWithScanned);

    db.prepare(`
      INSERT INTO pending_jobs (id, job_id, title, company, location, job_url, match_score, payload_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        company = excluded.company,
        match_score = excluded.match_score,
        payload_json = excluded.payload_json
    `).run(id, jobId, title, company, location, jobUrl, score, payload, now);
    return true;
  } catch (err) {
    console.error('savePendingJob error:', err.message);
    return false;
  }
}

function updatePendingJobIfPresent(job) {
  if (!job) return false;
  const id = String(job.id || job.jobId || job.job_id || '').trim();
  if (!id) return false;
  try {
    const db = getDb();
    const title = String(job.title || '');
    const company = String(job.company || job.company_name || '');
    const score = parseInt(job.match_score || job.score || 0, 10);
    const now = new Date().toISOString();
    const payload = JSON.stringify({
      ...job,
      scanned_at: job.scanned_at || job.scannedAt || now
    });
    // Single atomic UPDATE — never INSERTs, so a concurrently applied/deleted job can never be resurrected
    const res = db.prepare(`
      UPDATE pending_jobs
      SET title = ?, company = ?, match_score = ?, payload_json = ?
      WHERE id = ?
    `).run(title, company, score, payload, id);
    return Boolean(res && res.changes > 0);
  } catch (err) {
    console.error('updatePendingJobIfPresent error:', err.message);
    return false;
  }
}

function getPendingJobs(limit = null) {
  try {
    const db = getDb();
    let rows;
    if (limit && Number(limit) > 0) {
      rows = db.prepare(`SELECT * FROM pending_jobs ORDER BY created_at DESC LIMIT ?`).all(Number(limit));
    } else {
      rows = db.prepare(`SELECT * FROM pending_jobs ORDER BY created_at DESC`).all();
    }
    return rows.map(r => {
      try {
        const parsed = JSON.parse(r.payload_json);
        return {
          ...parsed,
          scanned_at: parsed.scanned_at || parsed.scannedAt || r.created_at,
          created_at: r.created_at
        };
      } catch (_) {
        return { ...r, scanned_at: r.created_at };
      }
    });
  } catch (_) {
    return [];
  }
}

function removePendingJob(jobId) {
  if (!jobId) return;
  try {
    const db = getDb();
    db.prepare(`DELETE FROM pending_jobs WHERE id = ? OR job_id = ?`).run(String(jobId), String(jobId));
  } catch (_) { }
}

function purgeOpportunity(jobId) {
  if (!jobId) return { removed: 0, idsSeen: [] };
  const db = getDb();
  const cleanId = String(jobId).trim();
  const strippedId = cleanId.replace(/^(linkedin_jobs_|linkedin_|canada_job_bank_|adzuna_|indeed_|jobicy_|remotive_|usajobs_)/i, '');

  return withTransaction(db, (txDb) => {
    const idsToProcess = new Set([cleanId, strippedId]);

    const row = txDb.prepare('SELECT id, job_id, payload_json FROM pending_jobs WHERE id = ? OR job_id = ? OR id = ? OR job_id = ?').get(cleanId, cleanId, strippedId, strippedId);
    if (row) {
      if (row.id) idsToProcess.add(String(row.id));
      if (row.job_id) idsToProcess.add(String(row.job_id));
      if (row.payload_json) {
        try {
          const parsed = JSON.parse(row.payload_json);
          if (parsed.id) idsToProcess.add(String(parsed.id));
          if (parsed.jobId) idsToProcess.add(String(parsed.jobId));
          if (parsed.job_id) idsToProcess.add(String(parsed.job_id));
        } catch (_) {}
      }
    }

    const idsList = Array.from(idsToProcess).filter(Boolean);
    const now = new Date().toISOString();
    let removedPendingCount = 0;

    // 1. INSERT OR IGNORE INTO seen_jobs for each id, lower-cased
    const seenStmt = txDb.prepare('INSERT OR IGNORE INTO seen_jobs (id, seen_at) VALUES (?, ?)');
    for (const id of idsList) {
      seenStmt.run(id.toLowerCase(), now);
    }

    // 2. DELETE FROM pending_jobs
    const delPendingStmt = txDb.prepare('DELETE FROM pending_jobs WHERE id = ? OR job_id = ?');
    for (const id of idsList) {
      const res = delPendingStmt.run(id, id);
      if (res && res.changes) removedPendingCount += res.changes;
    }

    // 3. DELETE FROM rejected_jobs
    const delRejectedStmt = txDb.prepare('DELETE FROM rejected_jobs WHERE id = ? OR job_id = ?');
    for (const id of idsList) {
      delRejectedStmt.run(id, id);
    }

    // 4. DELETE FROM tailored_resumes WHERE id = ? OR job_id = ?, ONLY if no applied_jobs row exists
    const checkAppliedStmt = txDb.prepare('SELECT 1 FROM applied_jobs WHERE id = ? OR job_id = ? LIMIT 1');
    const delTailoredStmt = txDb.prepare('DELETE FROM tailored_resumes WHERE id = ? OR job_id = ?');
    for (const id of idsList) {
      const isApplied = checkAppliedStmt.get(id, id);
      if (!isApplied) {
        delTailoredStmt.run(id, id);
      }
    }

    return { removed: removedPendingCount, idsSeen: idsList.map(i => i.toLowerCase()) };
  });
}

function findJobRecord(jId) {
  if (!jId) return null;
  const cleanId = String(jId).trim();
  const strippedId = cleanId.replace(/^(linkedin_jobs_|linkedin_|canada_job_bank_|adzuna_|indeed_|jobicy_|remotive_|usajobs_)/i, '');
  const escapedClean = escapeLike(cleanId);
  const escapedStripped = escapeLike(strippedId);
  const allowFuzzy = strippedId.length >= 6;

  try {
    const db = getDb();

    // 1. Check pending_jobs (exact first, then escaped LIKE if sufficiently specific)
    let row = db.prepare('SELECT payload_json FROM pending_jobs WHERE id = ? OR job_id = ? OR id = ? OR job_id = ?').get(cleanId, cleanId, strippedId, strippedId);
    if (!row && allowFuzzy) {
      row = db.prepare("SELECT payload_json FROM pending_jobs WHERE id LIKE ? ESCAPE '\\' OR job_id LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\' OR job_id LIKE ? ESCAPE '\\'").get(`${escapedClean}%`, `${escapedClean}%`, `%${escapedStripped}%`, `%${escapedStripped}%`);
    }
    if (row && row.payload_json) {
      try { return JSON.parse(row.payload_json); } catch (_) {}
    }

    // 2. Check applied_jobs
    let aRow = db.prepare('SELECT * FROM applied_jobs WHERE id = ? OR job_id = ? OR id = ? OR job_id = ?').get(cleanId, cleanId, strippedId, strippedId);
    if (!aRow && allowFuzzy) {
      aRow = db.prepare("SELECT * FROM applied_jobs WHERE id LIKE ? ESCAPE '\\' OR job_id LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\' OR job_id LIKE ? ESCAPE '\\'").get(`${escapedClean}%`, `${escapedClean}%`, `%${escapedStripped}%`, `%${escapedStripped}%`);
    }
    if (aRow) {
      let parsed = {};
      if (aRow.payload_json) {
        try { parsed = JSON.parse(aRow.payload_json); } catch (_) {}
      }
      return {
        ...parsed,
        ...aRow,
        description: aRow.description || parsed.description || parsed.snippet || '',
        requirements: parsed.requirements || [],
        key_matched_skills: parsed.key_matched_skills || [],
        missing_skills: parsed.missing_skills || []
      };
    }

    // 3. Check rejected_jobs
    let rRow = db.prepare('SELECT payload_json FROM rejected_jobs WHERE id = ? OR job_id = ? OR id = ? OR job_id = ?').get(cleanId, cleanId, strippedId, strippedId);
    if (!rRow && allowFuzzy) {
      rRow = db.prepare("SELECT payload_json FROM rejected_jobs WHERE id LIKE ? ESCAPE '\\' OR job_id LIKE ? ESCAPE '\\' OR id LIKE ? ESCAPE '\\' OR job_id LIKE ? ESCAPE '\\'").get(`${escapedClean}%`, `${escapedClean}%`, `%${escapedStripped}%`, `%${escapedStripped}%`);
    }
    if (rRow && rRow.payload_json) {
      try { return JSON.parse(rRow.payload_json); } catch (_) {}
    }
  } catch (e) {
    console.error('findJobRecord error:', e.message);
  }
  return null;
}

/**
 * Atomically rejects an opportunity: inserts into rejected_jobs, deletes from pending_jobs, and marks seen.
 */
function rejectJob(jobId, passedJob = null) {
  const db = getDb();
  return withTransaction(db, (txDb) => {
    const job = passedJob || findJobRecord(jobId) || { id: jobId, title: 'Rejected Role', company: 'Unknown' };
    const id = String(job.id || job.jobId || job.job_id || jobId || `rej_${Date.now()}`);
    const jId = String(job.jobId || job.job_id || id);
    const title = String(job.title || '');
    const company = String(job.company || job.company_name || '');
    const location = String(job.location || '');
    const score = parseInt(job.match_score || job.score || 0, 10);
    const payload = JSON.stringify(job);
    const now = new Date().toISOString();

    txDb.prepare(`
      INSERT INTO rejected_jobs (id, job_id, title, company, location, match_score, payload_json, rejected_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        match_score = excluded.match_score,
        payload_json = excluded.payload_json
    `).run(id, jId, title, company, location, score, payload, now);

    txDb.prepare('DELETE FROM pending_jobs WHERE id = ? OR job_id = ?').run(id, jId);
    txDb.prepare('INSERT OR IGNORE INTO seen_jobs (id, seen_at) VALUES (?, ?)').run(id.toLowerCase(), now);
    if (jId && jId !== id) {
      txDb.prepare('INSERT OR IGNORE INTO seen_jobs (id, seen_at) VALUES (?, ?)').run(jId.toLowerCase(), now);
    }
    return { id, jobId: jId };
  });
}

/**
 * Atomically persists a scored pipeline batch (qualified pending jobs, rejected jobs, and seen IDs).
 */
function persistScoredSlice({ qualified = [], rejected = [], seenIds = [] } = {}) {
  const db = getDb();
  return withTransaction(db, () => {
    for (const q of qualified) savePendingJob(q);
    for (const r of rejected) saveRejectedJob(r);
    if (seenIds.length > 0) markJobsSeen(seenIds);
    return { qualified: qualified.length, rejected: rejected.length, seen: seenIds.length };
  });
}

// ── Rejected Jobs ────────────────────────────────────────────────────────────

function saveRejectedJob(job) {
  if (!job) return;
  try {
    const db = getDb();
    const id = String(job.id || job.jobId || job.job_id || `rej_${Date.now()}`);
    const jobId = String(job.jobId || job.job_id || id);
    const title = String(job.title || '');
    const company = String(job.company || job.company_name || '');
    const location = String(job.location || '');
    const score = parseInt(job.match_score || job.score || 0, 10);
    const payload = JSON.stringify(job);
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO rejected_jobs (id, job_id, title, company, location, match_score, payload_json, rejected_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        match_score = excluded.match_score,
        payload_json = excluded.payload_json
    `).run(id, jobId, title, company, location, score, payload, now);
  } catch (_) { }
}

function getRejectedJobs(limit = null) {
  try {
    const db = getDb();
    if (limit && Number(limit) > 0) {
      const rows = db.prepare(`SELECT * FROM rejected_jobs ORDER BY rejected_at DESC LIMIT ?`).all(Number(limit));
      return rows.map(r => {
        try { return JSON.parse(r.payload_json); } catch (_) { return r; }
      });
    }
    const rows = db.prepare(`SELECT * FROM rejected_jobs ORDER BY rejected_at DESC`).all();
    return rows.map(r => {
      try { return JSON.parse(r.payload_json); } catch (_) { return r; }
    });
  } catch (_) {
    return [];
  }
}

// ── Recruiter Cache & Logs ───────────────────────────────────────────────────

function getCachedRecruiters(cacheKey, ttlMs = 14 * 24 * 3600 * 1000) {
  if (!cacheKey) return null;
  try {
    const db = getDb();
    const row = db.prepare('SELECT domain, contacts_json, cached_at FROM recruiter_cache WHERE cache_key = ?').get(String(cacheKey));
    if (!row) return null;
    if (Date.now() - row.cached_at > ttlMs) {
      db.prepare('DELETE FROM recruiter_cache WHERE cache_key = ?').run(String(cacheKey));
      return null;
    }
    return {
      domain: row.domain || '',
      contacts: JSON.parse(row.contacts_json || '[]')
    };
  } catch (_) {
    return null;
  }
}

function setCachedRecruiters(cacheKey, contacts, domain = '') {
  if (!cacheKey) return;
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO recruiter_cache (cache_key, domain, contacts_json, cached_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(cache_key) DO UPDATE SET
        domain = excluded.domain,
        contacts_json = excluded.contacts_json,
        cached_at = excluded.cached_at
    `).run(String(cacheKey), String(domain || ''), JSON.stringify(contacts || []), Date.now());
  } catch (_) { }
}

function saveRecruiterLog(jobId, company, city, contacts) {
  if (!company) return;
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO recruiter_logs (job_id, company, city, contacts_json, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      String(jobId || ''),
      String(company),
      String(city || ''),
      JSON.stringify(contacts || []),
      new Date().toISOString()
    );
  } catch (_) { }
}

function getRecruiterLogs(limit = 100) {
  try {
    const db = getDb();
    const rows = db.prepare(`SELECT * FROM recruiter_logs ORDER BY created_at DESC LIMIT ?`).all(limit);
    return rows.map(r => ({
      id: r.id,
      jobId: r.job_id,
      company: r.company,
      city: r.city,
      contacts: JSON.parse(r.contacts_json || '[]'),
      at: r.created_at
    }));
  } catch (_) {
    return [];
  }
}

function clearPendingJobs() {
  try {
    const db = getDb();
    db.prepare('DELETE FROM pending_jobs').run();
    return true;
  } catch (err) {
    console.error('Error clearing pending jobs in SQLite:', err.message);
    return false;
  }
}

function clearSeenJobs() {
  try {
    const db = getDb();
    db.prepare('DELETE FROM seen_jobs').run();
    return true;
  } catch (err) {
    console.error('Error clearing seen jobs in SQLite:', err.message);
    return false;
  }
}

function clearRejectedJobs() {
  try {
    const db = getDb();
    db.prepare('DELETE FROM rejected_jobs').run();
    return true;
  } catch (err) {
    console.error('Error clearing rejected jobs in SQLite:', err.message);
    return false;
  }
}

function clearPipelineData() {
  try {
    const db = getDb();
    withTransaction(db, (txDb) => {
      txDb.prepare('DELETE FROM seen_jobs').run();
      txDb.prepare('DELETE FROM pending_jobs').run();
      txDb.prepare('DELETE FROM rejected_jobs').run();
    });
    try { db.exec('PRAGMA incremental_vacuum(500);'); } catch (_) {}
    return true;
  } catch (err) {
    console.error('Error clearing pipeline data in SQLite:', err.message);
    return false;
  }
}

function clearAllTrackingData() {
  try {
    const db = getDb();
    withTransaction(db, (txDb) => {
      txDb.prepare('DELETE FROM seen_jobs').run();
      txDb.prepare('DELETE FROM pending_jobs').run();
      txDb.prepare('DELETE FROM rejected_jobs').run();
      txDb.prepare('DELETE FROM applied_jobs').run();
      txDb.prepare('DELETE FROM tailored_resumes').run();
      txDb.prepare('DELETE FROM recruiter_logs').run();
      txDb.prepare('DELETE FROM recruiter_cache').run();
    });
    try { db.exec('PRAGMA incremental_vacuum(500);'); } catch (_) {}
    return true;
  } catch (err) {
    console.error('Error clearing all tracking data in SQLite:', err.message);
    return false;
  }
}

function saveJdReplaySnapshot(jobId, rawText = null, segmentedSections = [], vocabulary = []) {
  if (!jobId) return false;
  try {
    const db = getDb();
    const secJson = JSON.stringify(Array.isArray(segmentedSections) ? segmentedSections : []);
    const vocJson = JSON.stringify(Array.isArray(vocabulary) ? vocabulary : []);
    withTransaction(db, (txDb) => {
      txDb.prepare('UPDATE pending_jobs SET raw_jd_text = COALESCE(?, raw_jd_text), segmented_sections_json = ?, jd_vocabulary_json = ? WHERE job_id = ? OR id = ?')
        .run(rawText, secJson, vocJson, String(jobId), String(jobId));
      txDb.prepare('UPDATE applied_jobs SET raw_jd_text = COALESCE(?, raw_jd_text), segmented_sections_json = ?, jd_vocabulary_json = ? WHERE job_id = ? OR id = ?')
        .run(rawText, secJson, vocJson, String(jobId), String(jobId));
    });
    return true;
  } catch (err) {
    console.error('saveJdReplaySnapshot error:', err.message);
    return false;
  }
}

function getJdReplaySnapshot(jobId) {
  if (!jobId) return null;
  try {
    const db = getDb();
    const row = db.prepare('SELECT raw_jd_text, segmented_sections_json, jd_vocabulary_json FROM applied_jobs WHERE job_id = ? OR id = ? LIMIT 1').get(String(jobId), String(jobId))
      || db.prepare('SELECT raw_jd_text, segmented_sections_json, jd_vocabulary_json FROM pending_jobs WHERE job_id = ? OR id = ? LIMIT 1').get(String(jobId), String(jobId));
    if (!row) return null;
    return {
      raw_jd_text: row.raw_jd_text || null,
      segmented_sections: row.segmented_sections_json ? JSON.parse(row.segmented_sections_json) : [],
      jd_vocabulary: row.jd_vocabulary_json ? JSON.parse(row.jd_vocabulary_json) : []
    };
  } catch (_) {
    return null;
  }
}

module.exports = {
  getDb,
  getDbPath,
  withTransaction,
  compactDbIfBloated,
  getJobCounts,
  saveAppliedJob,
  getAppliedJob,
  getAppliedJobs,
  updateJobStatus,
  updateJobNotes,
  deleteAppliedJob,
  markJobSeen,
  markJobsSeen,
  isJobSeen,
  getSeenJobsCount,
  savePendingJob,
  updatePendingJobIfPresent,
  getPendingJobs,
  removePendingJob,
  purgeOpportunity,
  findJobRecord,
  saveRejectedJob,
  rejectJob,
  persistScoredSlice,
  getRejectedJobs,
  getCachedRecruiters,
  setCachedRecruiters,
  saveRecruiterLog,
  getRecruiterLogs,
  saveTailoredResume,
  getTailoredResume,
  getTailoredResumes,
  clearPendingJobs,
  clearSeenJobs,
  clearRejectedJobs,
  clearPipelineData,
  clearAllTrackingData,
  saveJdReplaySnapshot,
  getJdReplaySnapshot
};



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

let _readCache = { dbPath: '', counts: null, pending: null, applied: null, contacts: null };
let _writeVersion = 0;

function invalidateReadCache() {
  _writeVersion++;
  _readCache.counts = null;
  _readCache.pending = null;
  _readCache.applied = null;
  _readCache.contacts = null;
}

function getWriteVersion() {
  return _writeVersion;
}

function ensureReadCacheDbPath(dbPath) {
  if (_readCache.dbPath !== dbPath) {
    _readCache = { dbPath, counts: null, pending: null, applied: null, contacts: null };
  }
}

/**
 * Opens or initializes the SQLite database and creates the required schema.
 */
function getDb() {
  const dbPath = getDbPath();
  ensureReadCacheDbPath(dbPath);
  if (dbInstance) return dbInstance;

  dbInstance = new DatabaseSync(dbPath);

  // Automatic read-cache invalidation on EVERY SQL write (INSERT/UPDATE/DELETE/REPLACE)
  // guaranteeing 100% strong consistency with 0.2ms in-RAM reads across Docker 9p mounts.
  const rawPrepare = dbInstance.prepare.bind(dbInstance);
  dbInstance.prepare = function trackedPrepare(sql) {
    const stmt = rawPrepare(sql);
    if (/^\s*(?:INSERT|UPDATE|DELETE|REPLACE)\b/i.test(String(sql || ''))) {
      const rawRun = stmt.run.bind(stmt);
      stmt.run = function trackedRun(...args) {
        const res = rawRun(...args);
        invalidateReadCache();
        return res;
      };
    }
    return stmt;
  };

  // Configure ACID durability & concurrency PRAGMAs:
  // Use DELETE + synchronous=FULL by default for 100% crash-safe ACID durability AND
  // cross-OS safety across Docker bind mounts (WAL -shm mmap can lock across Windows host <-> Linux container).
  // Single-OS Linux deployments may opt into WAL + NORMAL via SQLITE_JOURNAL_MODE=WAL.
  dbInstance.exec('PRAGMA busy_timeout = 10000;');
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  const tempStoreMode = String(process.env.SQLITE_TEMP_STORE || 'MEMORY').toUpperCase() === 'FILE' ? 'FILE' : 'MEMORY';
  dbInstance.exec(`PRAGMA temp_store = ${tempStoreMode};`);

  // Bounded RAM page cache (e.g. SQLITE_CACHE_KB=-16000 -> 16 MB cap for 2 GB RAM cloud VMs)
  const cacheKb = parseInt(process.env.SQLITE_CACHE_KB || '', 10);
  if (Number.isFinite(cacheKb) && cacheKb < 0) {
    try { dbInstance.exec(`PRAGMA cache_size = ${cacheKb};`); } catch (_) {}
  }

  // Optional memory-mapped I/O for fast reads on Linux block storage (e.g. 64 MB)
  const mmapBytes = parseInt(process.env.SQLITE_MMAP_BYTES || '', 10);
  if (Number.isFinite(mmapBytes) && mmapBytes > 0) {
    try { dbInstance.exec(`PRAGMA mmap_size = ${mmapBytes};`); } catch (_) {}
  }

  const preferWal = String(process.env.SQLITE_JOURNAL_MODE || '').toUpperCase() === 'WAL';
  try {
    if (preferWal) {
      dbInstance.exec('PRAGMA journal_mode = WAL;');
      dbInstance.exec('PRAGMA synchronous = NORMAL;');
      dbInstance.exec('PRAGMA wal_autocheckpoint = 1000;');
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

    CREATE TABLE IF NOT EXISTS skill_equivalence_cache (
      jd_norm TEXT NOT NULL,
      profile_norm TEXT NOT NULL,
      match_type TEXT NOT NULL DEFAULT 'semantic',
      updated_at TEXT NOT NULL,
      PRIMARY KEY (jd_norm, profile_norm)
    );
    CREATE INDEX IF NOT EXISTS idx_skill_equiv_jd ON skill_equivalence_cache(jd_norm);
    CREATE INDEX IF NOT EXISTS idx_tailored_resumes_created_at ON tailored_resumes(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_pending_jobs_job_id ON pending_jobs(job_id);
    CREATE INDEX IF NOT EXISTS idx_rejected_jobs_job_id ON rejected_jobs(job_id);

    CREATE TABLE IF NOT EXISTS outreach_contacts (
      id TEXT PRIMARY KEY,
      company TEXT NOT NULL,
      role_title TEXT DEFAULT '',
      contact_name TEXT NOT NULL,
      contact_role TEXT DEFAULT '',
      channel TEXT DEFAULT 'linkedin',
      profile_url TEXT DEFAULT '',
      email TEXT DEFAULT '',
      status TEXT DEFAULT 'to_contact',
      followup_count INTEGER DEFAULT 0,
      last_contacted_at TEXT DEFAULT '',
      next_followup_at TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_outreach_contacts_company ON outreach_contacts(company);
    CREATE INDEX IF NOT EXISTS idx_outreach_contacts_next_followup ON outreach_contacts(next_followup_at);

    CREATE TABLE IF NOT EXISTS application_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      applied_job_id TEXT NOT NULL,
      type TEXT NOT NULL,
      payload_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_application_events_app_created
      ON application_events(applied_job_id, created_at DESC);
  `);

  // Gate one-time schema migrations & backfills via PRAGMA user_version inside an ACID transaction
  const CURRENT_SCHEMA_VERSION = 5;
  let userVersion = 0;
  try {
    const vRow = dbInstance.prepare('PRAGMA user_version;').get();
    userVersion = Number(vRow && (vRow.user_version ?? Object.values(vRow)[0])) || 0;
  } catch (_) {}

  // Self-healing idempotent column guard on applied_jobs (protects upgraded DBs even if user_version matched an earlier schema)
  try {
    const existingCols = new Set(dbInstance.prepare('PRAGMA table_info(applied_jobs)').all().map(c => c.name));
    const requiredAppliedCols = [
      ['status_history_json', "TEXT DEFAULT '[]'"],
      ['updated_at', "TEXT DEFAULT ''"],
      ['stage_updated_at', "TEXT DEFAULT ''"],
      ['deleted_at', "TEXT DEFAULT ''"],
      ['follow_up_date', "TEXT DEFAULT ''"],
      ['interview_date', "TEXT DEFAULT ''"],
      ['profile_fingerprint', "TEXT DEFAULT ''"],
      ['profile_owner_name', "TEXT DEFAULT ''"],
      ['company_key', "TEXT DEFAULT ''"]
    ];
    for (const [col, def] of requiredAppliedCols) {
      if (!existingCols.has(col)) {
        try { dbInstance.exec(`ALTER TABLE applied_jobs ADD COLUMN ${col} ${def};`); } catch (_) {}
      }
    }
    try {
      dbInstance.exec(`
        UPDATE applied_jobs
        SET stage_updated_at = COALESCE(NULLIF(updated_at, ''), applied_at)
        WHERE stage_updated_at IS NULL OR stage_updated_at = '';
      `);
    } catch (_) {}
    const existingContactCols = new Set(dbInstance.prepare('PRAGMA table_info(outreach_contacts)').all().map(c => c.name));
    const requiredContactCols = [
      ['company_key', "TEXT DEFAULT ''"],
      ['applied_job_id', "TEXT DEFAULT ''"]
    ];
    for (const [col, def] of requiredContactCols) {
      if (!existingContactCols.has(col)) {
        try { dbInstance.exec(`ALTER TABLE outreach_contacts ADD COLUMN ${col} ${def};`); } catch (_) {}
      }
    }
    try {
      dbInstance.exec(`
        CREATE INDEX IF NOT EXISTS idx_applied_jobs_company_key ON applied_jobs(company_key);
        CREATE INDEX IF NOT EXISTS idx_outreach_contacts_company_key ON outreach_contacts(company_key);
        CREATE INDEX IF NOT EXISTS idx_outreach_contacts_applied_job_id ON outreach_contacts(applied_job_id);
      `);
      // Backfill company_key for existing rows (idempotent)
      const unkeyedApps = dbInstance.prepare(`SELECT id, company FROM applied_jobs WHERE company_key IS NULL OR company_key = ''`).all();
      const updAppKey = dbInstance.prepare(`UPDATE applied_jobs SET company_key = ? WHERE id = ?`);
      for (const r of unkeyedApps) {
        const k = isPlaceholderCompany(r.company) ? '' : normalizeCompanyKey(r.company);
        if (k) updAppKey.run(k, r.id);
      }
      const unkeyedContacts = dbInstance.prepare(`SELECT id, company FROM outreach_contacts WHERE company_key IS NULL OR company_key = ''`).all();
      const updContactKey = dbInstance.prepare(`UPDATE outreach_contacts SET company_key = ? WHERE id = ?`);
      for (const c of unkeyedContacts) {
        const k = isPlaceholderCompany(c.company) ? '' : normalizeCompanyKey(c.company);
        if (k) updContactKey.run(k, c.id);
      }
    } catch (_) {}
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
      "ALTER TABLE applied_jobs ADD COLUMN status_history_json TEXT DEFAULT '[]';",
      "ALTER TABLE applied_jobs ADD COLUMN updated_at TEXT DEFAULT '';",
      "ALTER TABLE applied_jobs ADD COLUMN follow_up_date TEXT DEFAULT '';",
      "ALTER TABLE applied_jobs ADD COLUMN interview_date TEXT DEFAULT '';",
      'ALTER TABLE pending_jobs ADD COLUMN raw_jd_text TEXT;',
      'ALTER TABLE pending_jobs ADD COLUMN segmented_sections_json TEXT;',
      'ALTER TABLE pending_jobs ADD COLUMN jd_vocabulary_json TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN scanned_at TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN payload_json TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN updated_at TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN follow_up_date TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN interview_date TEXT;',
      'ALTER TABLE applied_jobs ADD COLUMN status_history_json TEXT;',
      'ALTER TABLE seen_jobs ADD COLUMN pref_hash TEXT;',
      'ALTER TABLE seen_jobs ADD COLUMN reason TEXT;',
      'ALTER TABLE rejected_jobs ADD COLUMN pref_hash TEXT;',
      'ALTER TABLE rejected_jobs ADD COLUMN rejection_origin TEXT;',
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
    if (_readCache.counts) {
      return { ..._readCache.counts };
    }
    const row = db.prepare(`
      SELECT
        (SELECT count(*) FROM seen_jobs) AS seen,
        (SELECT count(*) FROM pending_jobs) AS pending,
        (SELECT count(*) FROM applied_jobs) AS applied,
        (SELECT count(*) FROM rejected_jobs) AS rejected
    `).get();
    const result = {
      seen: row?.seen || 0,
      pending: row?.pending || 0,
      applied: row?.applied || 0,
      rejected: row?.rejected || 0
    };
    _readCache.counts = result;
    return { ...result };
  } catch (_) {
    return { seen: 0, pending: 0, applied: 0, rejected: 0 };
  }
}

/**
 * Computes a deterministic 16-hex SHA-256 fingerprint of active scan preferences + candidate skills.
 * Changing work_type, country_scope, locations, commute_radius_km, target_titles, score_threshold,
 * or Master Profile skills produces a new fingerprint so previously auto-rejected jobs can be re-evaluated.
 */
function computeScanPreferenceFingerprint({ settings = {}, profile = {} } = {}) {
  const crypto = require('crypto');
  const normArr = (arr) => (Array.isArray(arr) ? arr : [])
    .map(v => String(v || '').toLowerCase().trim())
    .filter(Boolean)
    .sort();

  const rawSkills = profile?.skills || [];
  const flatSkills = Array.isArray(rawSkills)
    ? rawSkills.flatMap(s => typeof s === 'string' ? [s] : (Array.isArray(s?.skills) ? s.skills : [s?.name || '']))
    : Object.values(rawSkills).flatMap(v => Array.isArray(v) ? v : [v]);

  const locs = (Array.isArray(settings.locations) && settings.locations.length > 0)
    ? settings.locations
    : (Array.isArray(settings.target_locations) ? settings.target_locations : []);
  const roles = (Array.isArray(settings.target_titles) && settings.target_titles.length > 0)
    ? settings.target_titles
    : (Array.isArray(settings.target_roles) ? settings.target_roles : []);
  const radius = (settings.commute_radius_km !== undefined && settings.commute_radius_km !== null)
    ? Number(settings.commute_radius_km)
    : 50;

  const canonical = {
    country_scope: String(settings.country_scope || 'AUTO').toUpperCase().trim(),
    locations: normArr(locs),
    commute_radius_km: Number.isFinite(radius) ? radius : 50,
    work_type: String(settings.work_type || 'Open to All').toLowerCase().trim(),
    target_titles: normArr(roles),
    score_threshold: Number(settings.score_threshold ?? 60) || 60,
    profile_role: String(profile?.role || profile?.headline || '').toLowerCase().trim(),
    profile_skills: normArr(flatSkills)
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 16);
}

/**
 * Index-only known-ID lookup for pipeline scan startup.
 * Avoids deserializing full payload_json rows across pending/applied/rejected tables (~98% lower startup heap).
 * When currentPrefHash is provided, only manually dismissed rejections or auto-rejections under the
 * SAME preference fingerprint are included in rejectedIds.
 */
function getAllKnownJobIds(currentPrefHash = null) {
  const pendingIds = new Set();
  const appliedIds = new Set();
  const rejectedIds = new Set();
  try {
    const db = getDb();
    for (const r of db.prepare('SELECT id, job_id FROM pending_jobs').all()) {
      if (r.id) pendingIds.add(String(r.id));
      if (r.job_id) pendingIds.add(String(r.job_id));
    }
    for (const r of db.prepare('SELECT id, job_id FROM applied_jobs').all()) {
      if (r.id) appliedIds.add(String(r.id));
      if (r.job_id) appliedIds.add(String(r.job_id));
    }
    const rejRows = currentPrefHash
      ? db.prepare("SELECT id, job_id, pref_hash, rejection_origin FROM rejected_jobs WHERE rejection_origin = 'user_dismissed' OR pref_hash = ?").all(String(currentPrefHash))
      : db.prepare('SELECT id, job_id FROM rejected_jobs').all();
    for (const r of rejRows) {
      if (r.id) rejectedIds.add(String(r.id));
      if (r.job_id) rejectedIds.add(String(r.job_id));
    }
  } catch (_) {}
  return { pendingIds, appliedIds, rejectedIds };
}

// ── Bounded LRU Hydration Cache (Positive + 6h Negative TTL) ─────────────────
const MAX_HYDRATED_JD_CACHE = 500;
const POSITIVE_JD_CACHE_TTL_MS = 12 * 3600 * 1000;
const NEGATIVE_JD_CACHE_TTL_MS = 6 * 3600 * 1000;
const hydratedJdCache = new Map();

function normalizeHydrationCacheKey(jobUrl) {
  if (!jobUrl || typeof jobUrl !== 'string') return '';
  const trimmed = jobUrl.trim();
  if (!trimmed || trimmed.includes('google.com/search')) return '';
  try {
    const parsed = new URL(trimmed);
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (/^(utm_|fbclid|gclid|trk|refId|trackingId)/i.test(key)) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.hash = '';
    return parsed.href.replace(/\/+$/, '').toLowerCase();
  } catch (_) {
    return trimmed.split('#')[0].replace(/\/+$/, '').toLowerCase();
  }
}

function getCachedHydratedJd(jobUrl) {
  const key = normalizeHydrationCacheKey(jobUrl);
  if (!key) return null;
  const entry = hydratedJdCache.get(key);
  if (entry) {
    const ttl = entry.status === 'hit' ? POSITIVE_JD_CACHE_TTL_MS : NEGATIVE_JD_CACHE_TTL_MS;
    if (Date.now() - entry.at <= ttl) {
      // Refresh LRU insertion order
      hydratedJdCache.delete(key);
      hydratedJdCache.set(key, entry);
      return entry;
    }
    hydratedJdCache.delete(key);
  }
  // Fallback check against persisted raw_jd_text in pending_jobs / applied_jobs
  try {
    const db = getDb();
    const rawTrimmed = String(jobUrl).trim();
    const row = db.prepare(
      'SELECT raw_jd_text FROM pending_jobs WHERE job_url = ? AND raw_jd_text IS NOT NULL AND length(raw_jd_text) >= 800 LIMIT 1'
    ).get(rawTrimmed) || db.prepare(
      'SELECT raw_jd_text FROM applied_jobs WHERE job_url = ? AND raw_jd_text IS NOT NULL AND length(raw_jd_text) >= 800 LIMIT 1'
    ).get(rawTrimmed);
    if (row && row.raw_jd_text) {
      const hit = { status: 'hit', text: String(row.raw_jd_text), at: Date.now() };
      setCachedHydratedJd(jobUrl, hit.text);
      return hit;
    }
  } catch (_) {}
  return null;
}

function setCachedHydratedJd(jobUrl, hydratedTextOrNull) {
  const key = normalizeHydrationCacheKey(jobUrl);
  if (!key) return;
  if (hydratedJdCache.has(key)) {
    hydratedJdCache.delete(key);
  } else if (hydratedJdCache.size >= MAX_HYDRATED_JD_CACHE) {
    const oldestKey = hydratedJdCache.keys().next().value;
    if (oldestKey !== undefined) hydratedJdCache.delete(oldestKey);
  }
  if (typeof hydratedTextOrNull === 'string' && hydratedTextOrNull.trim().length >= 600) {
    hydratedJdCache.set(key, {
      status: 'hit',
      text: hydratedTextOrNull.trim().slice(0, 25000),
      at: Date.now()
    });
  } else {
    hydratedJdCache.set(key, {
      status: 'negative',
      text: '',
      at: Date.now()
    });
  }
}

function clearHydratedJdCache() {
  hydratedJdCache.clear();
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

function normalizeJobUrl(rawUrl) {
  if (!rawUrl) return '';
  const str = String(rawUrl).trim();
  if (!/^https?:\/\//i.test(str)) return '';
  try {
    const u = new URL(str);
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();
    // Ignore synthetic fallback Google search URLs
    if (host === 'google.com' && u.pathname.startsWith('/search')) return '';
    const dropParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'trk', 'ref', 'refid', 'source', 'fbclid', 'gclid', 'gh_src', 'currentjobid', 'trackingid'];
    for (const key of [...u.searchParams.keys()]) {
      if (dropParams.includes(key.toLowerCase()) || key.toLowerCase().startsWith('utm_')) {
        u.searchParams.delete(key);
      }
    }
    const cleanPath = u.pathname.replace(/\/+$/, '');
    const qs = u.searchParams.toString();
    return `${host}${cleanPath}${qs ? '?' + qs : ''}`.toLowerCase();
  } catch (_) {
    return '';
  }
}

function extractRequisitionId(url = '', title = '') {
  const srcUrl = String(url || '');
  const srcTitle = String(title || '');

  // 1. Explicit Workday / enterprise requisition patterns in URL or title (e.g. _R-2610120, _JR12345, REQ-9988)
  const reqPatterns = [
    /(?:^|[_\-/(\s])((?:R|JR|REQ|JOB)[-_]?\d{4,12})(?:$|[)\s/?#&])/i,
    /\/job\/[^/?#]+_([A-Z]{1,4}[-_]?\d{4,12})(?:[/?#]|$)/i,
    /\/jobs\/view\/[^/?#]*-(\d{7,12})(?:[/?#]|$)/i,
    /\/jobs\/(\d{5,12})(?:[/?#]|$)/i,
    /[?&]jk=([a-f0-9]{10,20})/i
  ];
  for (const re of reqPatterns) {
    const mUrl = srcUrl.match(re);
    if (mUrl && mUrl[1]) return mUrl[1].toUpperCase().replace(/_/g, '-');
    const mTitle = srcTitle.match(re);
    if (mTitle && mTitle[1]) return mTitle[1].toUpperCase().replace(/_/g, '-');
  }
  return '';
}

function isPlaceholderCompany(name) {
  const s = String(name || '').trim();
  if (!s) return true;
  return /^(?:employer|target company|unknown|unspecified|n\/a|none|company|confidential|hiring company)$/i.test(s);
}

function resolveBestCompanyName(incoming, existing) {
  const inc = String(incoming || '').trim();
  const ext = String(existing || '').trim();
  if (inc && !isPlaceholderCompany(inc)) return inc;
  if (ext && !isPlaceholderCompany(ext)) return ext;
  return inc || ext || '';
}

function normalizeJobTitle(title) {
  if (!title) return '';
  return String(title)
    .toLowerCase()
    .replace(/\b(?:r|jr|req|job)[-_]?\d{4,12}\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findDuplicateAppliedJob(txDb, candidate = {}) {
  const id = candidate.id ? String(candidate.id).trim() : '';
  const jobId = candidate.job_id || candidate.jobId ? String(candidate.job_id || candidate.jobId).trim() : '';

  // 1. Exact ID / job_id match
  if (id || jobId) {
    const exact = txDb.prepare(`SELECT * FROM applied_jobs WHERE id = ? OR job_id = ? LIMIT 1`).get(id || jobId, jobId || id);
    if (exact) return exact;
  }

  const targetUrl = normalizeJobUrl(candidate.job_url || candidate.redirect_url || candidate.apply_url || candidate.url || '');
  const targetCompany = normalizeCompanyKey(candidate.company || candidate.company_name || '');
  const targetTitle = normalizeJobTitle(candidate.title || candidate.tailored_title || '');
  const targetReq = extractRequisitionId(candidate.job_url || candidate.url || '', candidate.title || '');

  const rows = txDb.prepare(`SELECT * FROM applied_jobs ORDER BY applied_at DESC`).all();

  // 2. Normalized URL match
  if (targetUrl) {
    for (const r of rows) {
      const rUrl = normalizeJobUrl(r.job_url);
      if (rUrl && rUrl === targetUrl) return r;
    }
  }

  // 3. Same normalized company + same requisition ID
  if (targetCompany && targetReq) {
    for (const r of rows) {
      const rComp = normalizeCompanyKey(r.company);
      const rReq = extractRequisitionId(r.job_url, r.title);
      if (rComp && rComp === targetCompany && rReq && rReq === targetReq) return r;
    }
  }

  // 4. Same normalized company + same normalized title
  if (targetCompany && targetTitle && targetTitle.length >= 4) {
    for (const r of rows) {
      const rComp = normalizeCompanyKey(r.company);
      const rTitle = normalizeJobTitle(r.title);
      if (rComp && rComp === targetCompany && rTitle && rTitle === targetTitle) return r;
    }
  }

  return null;
}

function saveAppliedJob(job) {
  if (!job) return null;
  const db = getDb();

  return withTransaction(db, (txDb) => {
    const incomingId = String(job.id || job.jobId || job.job_id || `app_${Date.now()}`);
    const incomingJobId = String(job.jobId || job.job_id || incomingId);

    // ACID Canonical Deduplication: match existing applied_jobs row by ID, normalized URL, Company+ReqID, or Company+Title
    const dupRow = findDuplicateAppliedJob(txDb, {
      id: incomingId,
      job_id: incomingJobId,
      title: job.title || job.tailored_title || '',
      company: job.company_name || job.company || '',
      job_url: job.job_url || job.redirect_url || job.apply_url || job.url || job.link || ''
    });

    const id = dupRow ? String(dupRow.id) : incomingId;
    const jobId = dupRow ? String(dupRow.job_id || dupRow.id) : incomingJobId;
    const deduplicated = Boolean(dupRow && String(dupRow.id) !== incomingId);

    let dupParsed = {};
    if (dupRow && dupRow.payload_json) {
      try { dupParsed = JSON.parse(dupRow.payload_json); } catch (_) {}
    }

    // Preserve original description, requirements, and matched skills from existing pending/applied record if omitted
    const existingRecord = dupRow ? { ...dupParsed, ...dupRow } : (findJobRecord(incomingJobId) || {});
    const resolvedCompany = resolveBestCompanyName(job.company || job.company_name, existingRecord.company || existingRecord.company_name) || 'Target Company';
    const mergedJob = {
      ...existingRecord,
      ...job,
      id,
      job_id: jobId,
      company: resolvedCompany,
      company_name: resolvedCompany,
      description: job.description || existingRecord.description || job.snippet || existingRecord.snippet || '',
      requirements: Array.isArray(job.requirements) && job.requirements.length > 0 ? job.requirements : (existingRecord.requirements || []),
      key_matched_skills: Array.isArray(job.key_matched_skills) && job.key_matched_skills.length > 0 ? job.key_matched_skills : (existingRecord.key_matched_skills || []),
      missing_skills: Array.isArray(job.missing_skills) && job.missing_skills.length > 0 ? job.missing_skills : (existingRecord.missing_skills || []),
      pdf_filename: job.pdf_filename || existingRecord.pdf_filename || '',
      docx_filename: job.docx_filename || existingRecord.docx_filename || '',
      cover_letter: job.cover_letter || job.humanized_cover_letter || existingRecord.cover_letter || '',
      tailored_summary: job.tailored_summary || job.humanized_summary || existingRecord.tailored_summary || ''
    };
    const payloadJson = JSON.stringify(mergedJob);

    const title = String(mergedJob.title || mergedJob.tailored_title || 'Target Role');
    const company = resolvedCompany;
    const location = String(mergedJob.location || '');
    let jobUrl = String(mergedJob.job_url || mergedJob.redirect_url || mergedJob.apply_url || mergedJob.url || mergedJob.link || '').trim();
    if (!jobUrl) {
      jobUrl = `https://www.google.com/search?q=${encodeURIComponent(title + ' ' + company + ' job')}`;
    }
    const source = String(mergedJob.source || 'Direct');
    const incomingMatch = Number(job.match_score || job.score || job.overall_score || 0) || 0;
    const existingMatch = Number(existingRecord.match_score || 0) || 0;
    const matchScore = Math.max(incomingMatch, existingMatch) || 85;
    const incomingAts = Number(job.ats_keyword_fit || job.ats_coverage_pct || 0) || 0;
    const existingAts = Number(existingRecord.ats_keyword_fit || 0) || 0;
    const atsKeywordFit = Math.max(incomingAts, existingAts) || 90;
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
    const appliedAt = dupRow?.applied_at || mergedJob.appliedAt || mergedJob.applied_at || new Date().toISOString();
    const status = String(job.status || existingRecord.status || 'Applied');
    const scannedAt = String(mergedJob.scanned_at || mergedJob.scannedAt || mergedJob.created_at || appliedAt);
    const profileFingerprint = String(dupRow?.profile_fingerprint || job.profile_fingerprint || existingRecord.profile_fingerprint || '').trim();
    const profileOwnerName = String(dupRow?.profile_owner_name || job.profile_owner_name || existingRecord.profile_owner_name || '').trim();
    const companyKey = isPlaceholderCompany(company) ? '' : normalizeCompanyKey(company);
    const notes = String(job.notes ?? existingRecord.notes ?? dupRow?.notes ?? '');

    const stmt = txDb.prepare(`
      INSERT INTO applied_jobs (
        id, job_id, title, company, location, job_url, source,
        match_score, ats_keyword_fit, tailored_summary, tailored_experience,
        cover_letter, pdf_path, pdf_filename, recruiter_name, recruiter_email,
        recruiter_linkedin, applied_at, status, categorized_skills, tailored_resume_json, pdf_base64, scanned_at, payload_json,
        profile_fingerprint, profile_owner_name, company_key, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        payload_json = excluded.payload_json,
        profile_fingerprint = CASE WHEN applied_jobs.profile_fingerprint IS NOT NULL AND applied_jobs.profile_fingerprint != '' THEN applied_jobs.profile_fingerprint ELSE excluded.profile_fingerprint END,
        profile_owner_name = CASE WHEN applied_jobs.profile_owner_name IS NOT NULL AND applied_jobs.profile_owner_name != '' THEN applied_jobs.profile_owner_name ELSE excluded.profile_owner_name END,
        company_key = excluded.company_key,
        notes = CASE WHEN excluded.notes IS NOT NULL AND excluded.notes != '' THEN excluded.notes ELSE applied_jobs.notes END
    `);

    stmt.run(
      id, jobId, title, company, location, jobUrl, source,
      matchScore, atsKeywordFit, tailoredSummary, tailoredExperience,
      coverLetter, pdfPath, pdfFilename, recruiterName, recruiterEmail,
      recruiterLinkedin, appliedAt, status, categorizedSkills, tailoredResumeJson, pdfBase64, scannedAt, payloadJson,
      profileFingerprint, profileOwnerName, companyKey, notes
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
    txDb.prepare('DELETE FROM pending_jobs WHERE id = ? OR job_id = ? OR id = ? OR job_id = ?').run(String(jobId), String(jobId), String(incomingJobId), String(incomingJobId));

    return { id, canonicalId: id, deduplicated, previousId: incomingId, title, company, status, appliedAt, pdfPath };
  });
}

function getAppliedJobs(limit = null, { includeDeleted = false } = {}) {
  try {
    const db = getDb();
    if (!_readCache.applied || includeDeleted) {
      const sql = includeDeleted
        ? `SELECT * FROM applied_jobs ORDER BY applied_at DESC`
        : `SELECT * FROM applied_jobs WHERE deleted_at IS NULL OR deleted_at = '' ORDER BY applied_at DESC`;
      const rows = db.prepare(sql).all();
      const mapped = rows.map(r => {
        let parsed = {};
        if (r.payload_json) {
          try { parsed = JSON.parse(r.payload_json); } catch (_) {}
        }
        return {
          ...parsed,
          ...r,
          notes: (r.notes && String(r.notes).trim()) ? r.notes : (parsed.notes || ''),
          description: r.description || parsed.description || parsed.snippet || '',
          requirements: parsed.requirements || [],
          key_matched_skills: parsed.key_matched_skills || [],
          missing_skills: parsed.missing_skills || [],
          stage_updated_at: r.stage_updated_at || r.updated_at || r.applied_at,
          scanned_at: r.scanned_at || parsed.scanned_at || r.applied_at
        };
      });
      if (includeDeleted) {
        const slice = (limit && Number(limit) > 0) ? mapped.slice(0, Number(limit)) : mapped;
        return slice.map(item => ({ ...item }));
      }
      _readCache.applied = mapped;
    }
    const slice = (limit && Number(limit) > 0) ? _readCache.applied.slice(0, Number(limit)) : _readCache.applied;
    return slice.map(item => ({ ...item }));
  } catch (err) {
    console.error('Error querying applied_jobs from SQLite:', err.message);
    return [];
  }
}

const VALID_APPLICATION_STATUSES = Object.freeze([
  'Saved',
  'Tailored',
  'Applied',
  'Interviewing',
  'Offer',
  'Ghosted',
  'Rejected',
  'Archived'
]);

function normalizeApplicationStatus(raw = '') {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return null;
  const found = VALID_APPLICATION_STATUSES.find(v => v.toLowerCase() === s);
  return found || null;
}

function recordApplicationEvent(appliedJobId, type, payload = {}, txDb = null) {
  const appId = String(appliedJobId || '').trim();
  const evType = String(type || '').trim();
  if (!appId || !evType) return null;
  try {
    const db = txDb || getDb();
    const nowIso = new Date().toISOString();
    const payloadJson = JSON.stringify(payload && typeof payload === 'object' ? payload : {});
    const info = db.prepare(`
      INSERT INTO application_events (applied_job_id, type, payload_json, created_at)
      VALUES (?, ?, ?, ?)
    `).run(appId, evType, payloadJson, nowIso);
    return { id: Number(info?.lastInsertRowid || 0), applied_job_id: appId, type: evType, payload, created_at: nowIso };
  } catch (err) {
    console.error('recordApplicationEvent error:', err.message);
    return null;
  }
}

function getApplicationEvents(appliedJobId, { limit = 50, offset = 0 } = {}) {
  const appId = String(appliedJobId || '').trim();
  if (!appId) return [];
  try {
    const db = getDb();
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const rows = db.prepare(`
      SELECT id, applied_job_id, type, payload_json, created_at
      FROM application_events
      WHERE applied_job_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT ? OFFSET ?
    `).all(appId, safeLimit, safeOffset);
    return rows.map(r => {
      let payload = {};
      try { payload = JSON.parse(r.payload_json || '{}'); } catch (_) {}
      return { id: r.id, applied_job_id: r.applied_job_id, type: r.type, payload, created_at: r.created_at };
    });
  } catch (err) {
    console.error('getApplicationEvents error:', err.message);
    return [];
  }
}

function getAllApplicationEvents(limit = 500) {
  try {
    const db = getDb();
    const safeLimit = Math.max(1, Math.min(2000, Number(limit) || 500));
    const rows = db.prepare(`
      SELECT e.id, e.applied_job_id, e.type, e.payload_json, e.created_at,
             a.title AS job_title, a.company AS company
      FROM application_events e
      LEFT JOIN applied_jobs a ON a.id = e.applied_job_id
      ORDER BY e.created_at DESC, e.id DESC
      LIMIT ?
    `).all(safeLimit);
    return rows.map(r => {
      let payload = {};
      try { payload = JSON.parse(r.payload_json || '{}'); } catch (_) {}
      return {
        id: r.id,
        applied_job_id: r.applied_job_id,
        job_title: r.job_title || '',
        company: r.company || '',
        type: r.type,
        payload,
        created_at: r.created_at
      };
    });
  } catch (err) {
    console.error('getAllApplicationEvents error:', err.message);
    return [];
  }
}

function updateJobStatus(id, status, notes = null) {
  if (!id) return false;
  const canonical = normalizeApplicationStatus(status);
  if (!canonical) return false;
  try {
    const db = getDb();
    return withTransaction(db, (txDb) => {
      const nowIso = new Date().toISOString();
      const existing = txDb.prepare(`SELECT id, status, status_history_json FROM applied_jobs WHERE id = ? OR job_id = ? LIMIT 1`).get(String(id), String(id));
      if (!existing) return false;

      let history = [];
      try {
        const parsed = JSON.parse(existing.status_history_json || '[]');
        if (Array.isArray(parsed)) history = parsed;
      } catch (_) {}
      history.push({ status: canonical, at: nowIso, note: notes ? String(notes).slice(0, 300) : '' });
      if (history.length > 40) history = history.slice(-40);
      const historyJson = JSON.stringify(history);

      let res;
      if (notes !== null && notes !== undefined) {
        res = txDb.prepare(`UPDATE applied_jobs SET status = ?, notes = ?, updated_at = ?, stage_updated_at = ?, status_history_json = ? WHERE id = ?`)
          .run(canonical, String(notes), nowIso, nowIso, historyJson, existing.id);
      } else {
        res = txDb.prepare(`UPDATE applied_jobs SET status = ?, updated_at = ?, stage_updated_at = ?, status_history_json = ? WHERE id = ?`)
          .run(canonical, nowIso, nowIso, historyJson, existing.id);
      }
      if (res && res.changes > 0) {
        recordApplicationEvent(existing.id, 'stage_changed', {
          from: existing.status || '',
          to: canonical,
          note: notes ? String(notes).slice(0, 200) : ''
        }, txDb);
        return true;
      }
      return false;
    });
  } catch (err) {
    console.error('updateJobStatus error:', err.message);
    return false;
  }
}

function updateJobNotes(id, notes) {
  if (!id) return false;
  try {
    const db = getDb();
    const nowIso = new Date().toISOString();
    const res = db.prepare(`UPDATE applied_jobs SET notes = ?, updated_at = ? WHERE id = ? OR job_id = ?`)
      .run(String(notes || ''), nowIso, String(id), String(id));
    return Boolean(res && res.changes > 0);
  } catch (err) {
    console.error('updateJobNotes error:', err.message);
    return false;
  }
}

function updateJobTracking(id, { follow_up_date, interview_date, notes } = {}) {
  if (!id) return false;
  try {
    const db = getDb();
    return withTransaction(db, (txDb) => {
      const existing = txDb.prepare(`SELECT id, follow_up_date, interview_date, notes FROM applied_jobs WHERE id = ? OR job_id = ? LIMIT 1`).get(String(id), String(id));
      if (!existing) return false;
      const nowIso = new Date().toISOString();
      const nextFollowUp = follow_up_date !== undefined ? (follow_up_date ? String(follow_up_date).slice(0, 10) : null) : existing.follow_up_date;
      const nextInterview = interview_date !== undefined ? (interview_date ? String(interview_date).slice(0, 10) : null) : existing.interview_date;
      const nextNotes = notes !== undefined ? String(notes || '') : existing.notes;
      const res = txDb.prepare(`UPDATE applied_jobs SET follow_up_date = ?, interview_date = ?, notes = ?, updated_at = ? WHERE id = ?`)
        .run(nextFollowUp, nextInterview, nextNotes, nowIso, existing.id);
      if (res && res.changes > 0) {
        recordApplicationEvent(existing.id, 'tracking_updated', {
          follow_up_date: nextFollowUp || '',
          interview_date: nextInterview || '',
          notes_changed: notes !== undefined && String(notes || '') !== String(existing.notes || '')
        }, txDb);
        return true;
      }
      return false;
    });
  } catch (err) {
    console.error('updateJobTracking error:', err.message);
    return false;
  }
}

function createManualAppliedJob({
  title,
  company,
  location = 'Unspecified',
  job_url = '',
  source = 'Manual',
  status = 'Applied',
  follow_up_date = null,
  interview_date = null,
  notes = '',
  description = '',
  match_score = 0,
  profile_fingerprint = '',
  profile_owner_name = ''
} = {}) {
  const cleanTitle = String(title || '').trim().slice(0, 180);
  const cleanCompany = String(company || '').trim().slice(0, 140);
  if (!cleanTitle || !cleanCompany) return null;
  const canonicalStatus = normalizeApplicationStatus(status) || 'Applied';
  const cleanLocation = String(location || 'Unspecified').trim().slice(0, 140);
  const cleanUrl = String(job_url || '').trim().slice(0, 500);
  const cleanSource = String(source || 'Manual').trim().slice(0, 60);
  const cleanNotes = String(notes || '').trim().slice(0, 4000);
  const cleanDesc = String(description || '').trim();
  const cleanScore = Math.max(0, Math.min(100, Number(match_score) || 0));
  const cleanFollowUp = follow_up_date ? String(follow_up_date).slice(0, 10) : null;
  const cleanInterview = interview_date ? String(interview_date).slice(0, 10) : null;
  const nowIso = new Date().toISOString();

  const db = getDb();
  return withTransaction(db, (txDb) => {
    const dup = findDuplicateAppliedJob(txDb, { title: cleanTitle, company: cleanCompany, job_url: cleanUrl });
    if (dup) {
      let existingPayload = {};
      if (dup.payload_json) {
        try { existingPayload = JSON.parse(dup.payload_json); } catch (_) {}
      }
      const nextCompany = resolveBestCompanyName(cleanCompany, dup.company) || dup.company || cleanCompany;
      const nextCompanyKey = isPlaceholderCompany(nextCompany) ? '' : normalizeCompanyKey(nextCompany);
      const nextPayload = JSON.stringify({
        ...existingPayload,
        company: nextCompany,
        company_name: nextCompany,
        description: existingPayload.description || cleanDesc || '',
        job_url: dup.job_url || cleanUrl || ''
      });
      const nextLocation = (dup.location && dup.location !== 'Unspecified') ? dup.location : cleanLocation;
      const nextUrl = dup.job_url || cleanUrl;
      const nextScore = Math.max(Number(dup.match_score || 0) || 0, cleanScore);
      const nextNotes = cleanNotes && (!dup.notes || !dup.notes.includes(cleanNotes))
        ? (dup.notes ? `${dup.notes}\n${cleanNotes}`.slice(0, 4000) : cleanNotes)
        : (dup.notes || '');
      const nextFollowUp = cleanFollowUp || dup.follow_up_date || null;
      const nextInterview = cleanInterview || dup.interview_date || null;

      txDb.prepare(`
        UPDATE applied_jobs
        SET company = ?, company_key = ?, location = ?, job_url = ?, match_score = ?, notes = ?, updated_at = ?,
            follow_up_date = ?, interview_date = ?, payload_json = ?
        WHERE id = ?
      `).run(nextCompany, nextCompanyKey, nextLocation, nextUrl, nextScore, nextNotes, nowIso, nextFollowUp, nextInterview, nextPayload, dup.id);

      const updated = getAppliedJob(dup.id);
      return updated ? { ...updated, deduplicated: true, canonicalId: dup.id } : null;
    }

    const id = `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const historyJson = JSON.stringify([{ status: canonicalStatus, at: nowIso, note: 'Logged manually' }]);
    const payloadJson = JSON.stringify({
      id,
      title: cleanTitle,
      company: cleanCompany,
      location: cleanLocation,
      job_url: cleanUrl,
      source: cleanSource,
      description: cleanDesc,
      match_score: cleanScore
    });

    const manualCompanyKey = isPlaceholderCompany(cleanCompany) ? '' : normalizeCompanyKey(cleanCompany);
    txDb.prepare(`
      INSERT INTO applied_jobs (
        id, job_id, title, company, company_key, location, job_url, source, match_score, ats_keyword_fit,
        applied_at, status, notes, updated_at, follow_up_date, interview_date, status_history_json, payload_json,
        profile_fingerprint, profile_owner_name
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      id,
      cleanTitle,
      cleanCompany,
      manualCompanyKey,
      cleanLocation,
      cleanUrl,
      cleanSource,
      cleanScore,
      0,
      nowIso,
      canonicalStatus,
      cleanNotes,
      nowIso,
      cleanFollowUp,
      cleanInterview,
      historyJson,
      payloadJson,
      String(profile_fingerprint || '').trim(),
      String(profile_owner_name || '').trim()
    );

    const created = getAppliedJob(id);
    return created ? { ...created, deduplicated: false, canonicalId: id } : null;
  });
}

function backfillAppliedJobsProfile(fingerprint, ownerName = '') {
  const fp = String(fingerprint || '').trim();
  if (!fp) return 0;
  const db = getDb();
  return withTransaction(db, (txDb) => {
    const info = txDb.prepare(`
      UPDATE applied_jobs
      SET profile_fingerprint = ?, profile_owner_name = ?
      WHERE profile_fingerprint IS NULL OR profile_fingerprint = ''
    `).run(fp, String(ownerName || '').trim());
    return info?.changes || 0;
  });
}

function resetScanStateForProfileSwitch() {
  const db = getDb();
  return withTransaction(db, (txDb) => {
    const pInfo = txDb.prepare(`DELETE FROM pending_jobs`).run();
    const rInfo = txDb.prepare(`DELETE FROM rejected_jobs`).run();
    const sInfo = txDb.prepare(`DELETE FROM seen_jobs WHERE COALESCE(reason, '') != 'applied'`).run();
    const appliedRow = txDb.prepare(`SELECT COUNT(*) AS cnt FROM applied_jobs`).get();
    return {
      clearedPending: pInfo?.changes || 0,
      clearedRejected: rInfo?.changes || 0,
      clearedSeen: sInfo?.changes || 0,
      preservedApplied: Number(appliedRow?.cnt || 0)
    };
  });
}

function softDeleteAppliedJob(id) {
  if (!id) return false;
  try {
    const db = getDb();
    return withTransaction(db, (txDb) => {
      const existing = txDb.prepare(`SELECT id FROM applied_jobs WHERE id = ? OR job_id = ? LIMIT 1`).get(String(id), String(id));
      if (!existing) return false;
      const nowIso = new Date().toISOString();
      const res = txDb.prepare(`UPDATE applied_jobs SET deleted_at = ?, updated_at = ? WHERE id = ?`).run(nowIso, nowIso, existing.id);
      if (res && res.changes > 0) {
        recordApplicationEvent(existing.id, 'soft_deleted', {}, txDb);
        return true;
      }
      return false;
    });
  } catch (err) {
    console.error('softDeleteAppliedJob error:', err.message);
    return false;
  }
}

function restoreAppliedJob(id) {
  if (!id) return false;
  try {
    const db = getDb();
    return withTransaction(db, (txDb) => {
      const existing = txDb.prepare(`SELECT id FROM applied_jobs WHERE id = ? OR job_id = ? LIMIT 1`).get(String(id), String(id));
      if (!existing) return false;
      const nowIso = new Date().toISOString();
      const res = txDb.prepare(`UPDATE applied_jobs SET deleted_at = '', updated_at = ? WHERE id = ?`).run(nowIso, existing.id);
      if (res && res.changes > 0) {
        recordApplicationEvent(existing.id, 'restored', {}, txDb);
        return true;
      }
      return false;
    });
  } catch (err) {
    console.error('restoreAppliedJob error:', err.message);
    return false;
  }
}

function deleteAppliedJob(id) {
  if (!id) return false;
  try {
    const db = getDb();
    return withTransaction(db, (txDb) => {
      const existing = txDb.prepare(`SELECT id FROM applied_jobs WHERE id = ? OR job_id = ? LIMIT 1`).get(String(id), String(id));
      const targetId = existing ? existing.id : String(id);
      // Referential integrity: clear applied_job_id on linked contacts without deleting the contact itself
      txDb.prepare(`UPDATE outreach_contacts SET applied_job_id = '' WHERE applied_job_id = ?`).run(targetId);
      txDb.prepare(`DELETE FROM application_events WHERE applied_job_id = ?`).run(targetId);
      txDb.prepare(`DELETE FROM applied_jobs WHERE id = ? OR job_id = ?`).run(targetId, String(id));
      return true;
    });
  } catch (err) {
    console.error('deleteAppliedJob error:', err.message);
    return false;
  }
}

// ── Seen Jobs (Deduplication) ────────────────────────────────────────────────

const PERMANENT_SEEN_REASONS = new Set(['applied', 'pending', 'user_dismissed']);
const DEFAULT_AUTO_REJECT_TTL_DAYS = 14;

function markJobSeen(id, { prefHash = null, reason = null } = {}) {
  if (!id) return;
  try {
    const db = getDb();
    db.prepare(`
      INSERT INTO seen_jobs (id, seen_at, pref_hash, reason) VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        seen_at = excluded.seen_at,
        pref_hash = COALESCE(excluded.pref_hash, seen_jobs.pref_hash),
        reason = CASE
          WHEN seen_jobs.reason IN ('applied', 'user_dismissed') AND excluded.reason NOT IN ('applied', 'user_dismissed') THEN seen_jobs.reason
          ELSE COALESCE(excluded.reason, seen_jobs.reason)
        END
    `).run(
      String(id).toLowerCase(),
      new Date().toISOString(),
      prefHash ? String(prefHash) : null,
      reason ? String(reason) : null
    );
  } catch (_) { }
}

function markJobsSeen(ids, { prefHash = null, reason = null } = {}) {
  if (!Array.isArray(ids) || ids.length === 0) return;
  const db = getDb();
  withTransaction(db, (txDb) => {
    const stmt = txDb.prepare(`
      INSERT INTO seen_jobs (id, seen_at, pref_hash, reason) VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        seen_at = excluded.seen_at,
        pref_hash = COALESCE(excluded.pref_hash, seen_jobs.pref_hash),
        reason = CASE
          WHEN seen_jobs.reason IN ('applied', 'user_dismissed') AND excluded.reason NOT IN ('applied', 'user_dismissed') THEN seen_jobs.reason
          ELSE COALESCE(excluded.reason, seen_jobs.reason)
        END
    `);
    const now = new Date().toISOString();
    const ph = prefHash ? String(prefHash) : null;
    const rs = reason ? String(reason) : null;
    for (const id of ids) {
      if (id) stmt.run(String(id).toLowerCase(), now, ph, rs);
    }
  });
}

function isJobSeen(id, currentPrefHash = null, opts = {}) {
  if (!id) return false;
  try {
    const db = getDb();
    const row = db.prepare('SELECT seen_at, pref_hash, reason FROM seen_jobs WHERE id = ?').get(String(id).toLowerCase());
    if (!row) return false;
    // Backward compatibility when caller does not supply a preference fingerprint
    if (!currentPrefHash) return true;
    // Permanent states (applied, already in pending queue, or manually dismissed by user) are ALWAYS deduped
    if (row.reason && PERMANENT_SEEN_REASONS.has(row.reason)) return true;
    // Preference-scoped auto-rejections / post-hydration drops only dedupe when preference fingerprint matches
    if (row.pref_hash !== String(currentPrefHash)) return false;
    // Auto-expire stale auto-rejections after 14 days so reposted roles can be re-evaluated
    const ttlDays = Number(opts.ttlDays ?? DEFAULT_AUTO_REJECT_TTL_DAYS);
    if (row.seen_at && Number.isFinite(ttlDays) && ttlDays > 0) {
      const seenMs = new Date(row.seen_at).getTime();
      const nowMs = Number(opts.nowMs) || Date.now();
      if (!Number.isNaN(seenMs) && (nowMs - seenMs) > (ttlDays * 24 * 3600 * 1000)) {
        return false;
      }
    }
    return true;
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

    const rawJdText = (typeof job.description === 'string' && job.description.trim().length >= 600)
      ? job.description.trim().slice(0, 25000)
      : null;

    db.prepare(`
      INSERT INTO pending_jobs (id, job_id, title, company, location, job_url, match_score, payload_json, raw_jd_text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        company = excluded.company,
        match_score = excluded.match_score,
        payload_json = excluded.payload_json,
        raw_jd_text = COALESCE(excluded.raw_jd_text, pending_jobs.raw_jd_text)
    `).run(id, jobId, title, company, location, jobUrl, score, payload, rawJdText, now);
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
    if (!_readCache.pending) {
      const rows = db.prepare(`SELECT payload_json, created_at FROM pending_jobs ORDER BY created_at DESC`).all();
      _readCache.pending = rows.map(r => {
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
    }
    const slice = (limit && Number(limit) > 0) ? _readCache.pending.slice(0, Number(limit)) : _readCache.pending;
    return slice.map(item => ({ ...item }));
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
      INSERT INTO rejected_jobs (id, job_id, title, company, location, match_score, payload_json, rejected_at, pref_hash, rejection_origin)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'user_dismissed')
      ON CONFLICT(id) DO UPDATE SET
        match_score = excluded.match_score,
        payload_json = excluded.payload_json,
        rejection_origin = 'user_dismissed'
    `).run(id, jId, title, company, location, score, payload, now);

    txDb.prepare('DELETE FROM pending_jobs WHERE id = ? OR job_id = ?').run(id, jId);
    const dismissSeenStmt = txDb.prepare(`
      INSERT INTO seen_jobs (id, seen_at, pref_hash, reason) VALUES (?, ?, NULL, 'user_dismissed')
      ON CONFLICT(id) DO UPDATE SET seen_at = excluded.seen_at, reason = 'user_dismissed'
    `);
    dismissSeenStmt.run(id.toLowerCase(), now);
    if (jId && jId !== id) {
      dismissSeenStmt.run(jId.toLowerCase(), now);
    }
    return { id, jobId: jId };
  });
}

/**
 * Atomically persists a scored pipeline batch (qualified pending jobs, rejected jobs, and preference-scoped seen IDs).
 */
function persistScoredSlice({ qualified = [], rejected = [], seenIds = [], prefHash = null, seenReason = null } = {}) {
  const db = getDb();
  return withTransaction(db, (txDb) => {
    for (const q of qualified) {
      savePendingJob(q);
      // Clean up any stale auto-rejected row if this job now qualifies under updated preferences
      const qId = String(q.id || q.jobId || q.job_id || '');
      const qJobId = String(q.jobId || q.job_id || qId);
      if (qId) {
        txDb.prepare("DELETE FROM rejected_jobs WHERE (id = ? OR job_id = ?) AND COALESCE(rejection_origin, 'auto_rejected') != 'user_dismissed'").run(qId, qJobId);
      }
    }
    for (const r of rejected) {
      saveRejectedJob(r, { prefHash, rejectionOrigin: 'auto_rejected' });
    }
    if (seenIds.length > 0) {
      const effectiveReason = seenReason || (qualified.length > 0 && rejected.length === 0 ? 'pending' : 'auto_rejected');
      markJobsSeen(seenIds, { prefHash, reason: effectiveReason });
    }
    return { qualified: qualified.length, rejected: rejected.length, seen: seenIds.length };
  });
}

// ── Rejected Jobs ────────────────────────────────────────────────────────────

function saveRejectedJob(job, { prefHash = null, rejectionOrigin = 'auto_rejected' } = {}) {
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
      INSERT INTO rejected_jobs (id, job_id, title, company, location, match_score, payload_json, rejected_at, pref_hash, rejection_origin)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        match_score = excluded.match_score,
        payload_json = excluded.payload_json,
        pref_hash = COALESCE(excluded.pref_hash, rejected_jobs.pref_hash),
        rejection_origin = CASE
          WHEN rejected_jobs.rejection_origin = 'user_dismissed' THEN 'user_dismissed'
          ELSE excluded.rejection_origin
        END
    `).run(id, jobId, title, company, location, score, payload, now, prefHash ? String(prefHash) : null, String(rejectionOrigin || 'auto_rejected'));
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
    clearHydratedJdCache();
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
    clearHydratedJdCache();
    const db = getDb();
    withTransaction(db, (txDb) => {
      txDb.prepare('DELETE FROM seen_jobs').run();
      txDb.prepare('DELETE FROM pending_jobs').run();
      txDb.prepare('DELETE FROM rejected_jobs').run();
      txDb.prepare('DELETE FROM applied_jobs').run();
      txDb.prepare('DELETE FROM tailored_resumes').run();
      txDb.prepare('DELETE FROM recruiter_logs').run();
      txDb.prepare('DELETE FROM recruiter_cache').run();
      txDb.prepare('DELETE FROM outreach_contacts').run();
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

/**
 * Universal structural provenance classifier for synthetic test-harness records.
 * Uses strictly structural signals (zero hardcoded company, city, or job-title strings):
 *   1. Explicit `_synthetic_injection: true` marker or internal `source === 'injected'` harness tag.
 *   2. Non-routable RFC-2606 / synthetic test hostnames (`.test`, `.invalid`, `.example`, `example-test-*.*`).
 *   3. Automated stream-test harness ID pattern (`*_test_stream_<13-digit-epoch>_<nonce>`).
 */
function isSyntheticTestJobRecord(record = {}) {
  if (!record || typeof record !== 'object') return false;
  if (record._synthetic_injection === true) return true;

  const src = String(record.source || '').trim().toLowerCase();
  if (src === 'injected') return true;

  const idStr = String(record.id || record.job_id || '').trim();
  if (/(?:^|_)test_stream_\d{13}_[a-z0-9]{3,10}$/i.test(idStr)) return true;

  const rawUrl = String(record.job_url || record.redirect_url || record.url || '').trim();
  if (rawUrl) {
    try {
      const host = new URL(rawUrl).hostname.toLowerCase();
      if (
        host === 'example.com' ||
        host === 'example.org' ||
        host === 'example.net' ||
        /\.(?:test|invalid|example)$/i.test(host) ||
        /^example-test-[a-z0-9_-]+\./i.test(host)
      ) {
        return true;
      }
    } catch (_) {}
  }

  return false;
}

/**
 * Purges synthetic test-harness artifacts from pending_jobs, rejected_jobs, and seen_jobs
 * inside a single ACID BEGIN IMMEDIATE transaction while never touching any user-applied job
 * or authentic board opportunity.
 */
function purgeSyntheticTestArtifacts({ dryRun = false } = {}) {
  const db = getDb();
  return withTransaction(db, (txDb) => {
    const appliedIds = new Set();
    for (const r of txDb.prepare('SELECT id, job_id FROM applied_jobs').all()) {
      if (r.id) appliedIds.add(String(r.id));
      if (r.job_id) appliedIds.add(String(r.job_id));
    }

    const pendingToPurge = [];
    for (const row of txDb.prepare('SELECT id, job_id, job_url, payload_json FROM pending_jobs').all()) {
      if (appliedIds.has(String(row.id)) || (row.job_id && appliedIds.has(String(row.job_id)))) continue;
      let parsed = {};
      if (row.payload_json) {
        try { parsed = JSON.parse(row.payload_json); } catch (_) {}
      }
      const candidate = { ...parsed, id: row.id || parsed.id, job_id: row.job_id || parsed.job_id, job_url: row.job_url || parsed.job_url };
      if (isSyntheticTestJobRecord(candidate)) {
        pendingToPurge.push({ id: row.id, jobId: row.job_id, url: row.job_url || parsed.redirect_url || '' });
      }
    }

    const rejectedToPurge = [];
    for (const row of txDb.prepare('SELECT id, job_id, payload_json FROM rejected_jobs').all()) {
      if (appliedIds.has(String(row.id)) || (row.job_id && appliedIds.has(String(row.job_id)))) continue;
      let parsed = {};
      if (row.payload_json) {
        try { parsed = JSON.parse(row.payload_json); } catch (_) {}
      }
      const candidate = { ...parsed, id: row.id || parsed.id, job_id: row.job_id || parsed.job_id };
      if (isSyntheticTestJobRecord(candidate)) {
        rejectedToPurge.push({ id: row.id, jobId: row.job_id, url: parsed.job_url || parsed.redirect_url || '' });
      }
    }

    if (!dryRun) {
      const delPending = txDb.prepare('DELETE FROM pending_jobs WHERE id = ?');
      const delRejected = txDb.prepare('DELETE FROM rejected_jobs WHERE id = ?');
      const delSeen = txDb.prepare('DELETE FROM seen_jobs WHERE id = ?');

      for (const item of pendingToPurge) {
        delPending.run(String(item.id));
        delSeen.run(String(item.id).toLowerCase());
        if (item.jobId) delSeen.run(String(item.jobId).toLowerCase());
        if (item.url) {
          const cleanUrl = String(item.url).split('?')[0].replace(/\/+$/, '').trim().toLowerCase();
          if (cleanUrl) delSeen.run(cleanUrl);
        }
      }
      for (const item of rejectedToPurge) {
        delRejected.run(String(item.id));
        delSeen.run(String(item.id).toLowerCase());
        if (item.jobId) delSeen.run(String(item.jobId).toLowerCase());
        if (item.url) {
          const cleanUrl = String(item.url).split('?')[0].replace(/\/+$/, '').trim().toLowerCase();
          if (cleanUrl) delSeen.run(cleanUrl);
        }
      }
    }

    return {
      dryRun,
      purgedPending: pendingToPurge.length,
      purgedRejected: rejectedToPurge.length,
      sampleIds: pendingToPurge.slice(0, 5).map(x => x.id)
    };
  });
}

/**
 * Self-learning SQLite semantic skill equivalence cache (Phase 155).
 * Stores verified AI-discovered equivalences per user workspace across any profession.
 */
function upsertSkillEquivalences(pairs = []) {
  if (!Array.isArray(pairs) || pairs.length === 0) return 0;
  try {
    const db = getDb();
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      INSERT INTO skill_equivalence_cache (jd_norm, profile_norm, match_type, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(jd_norm, profile_norm) DO UPDATE SET match_type = excluded.match_type, updated_at = excluded.updated_at
    `);
    let count = 0;
    withTransaction(db, () => {
      for (const p of pairs) {
        const jd = String(p?.jd_skill || p?.jd_norm || '').toLowerCase().replace(/[^a-z0-9+#./\s-]/g, '').replace(/\s+/g, ' ').trim();
        const prof = String(p?.profile_evidence || p?.profile_norm || '').toLowerCase().replace(/[^a-z0-9+#./\s-]/g, '').replace(/\s+/g, ' ').trim();
        if (!jd || !prof || jd.length < 2 || prof.length < 2 || jd.length > 60 || prof.length > 60) continue;
        stmt.run(jd, prof, String(p?.match_type || 'semantic').slice(0, 24), now);
        count++;
      }
    });
    return count;
  } catch (_) {
    return 0;
  }
}

function getCachedSkillEquivalences(jdTerms = []) {
  if (!Array.isArray(jdTerms) || jdTerms.length === 0) return [];
  try {
    const db = getDb();
    const normTerms = [...new Set(
      jdTerms.map(t => String(t || '').toLowerCase().replace(/[^a-z0-9+#./\s-]/g, '').replace(/\s+/g, ' ').trim()).filter(t => t.length >= 2)
    )].slice(0, 50);
    if (normTerms.length === 0) return [];
    const placeholders = normTerms.map(() => '?').join(',');
    const rows = db.prepare(`SELECT jd_norm, profile_norm, match_type FROM skill_equivalence_cache WHERE jd_norm IN (${placeholders})`).all(...normTerms);
    return rows.map(r => ({ jd_skill: r.jd_norm, profile_evidence: r.profile_norm, match_type: r.match_type }));
  } catch (_) {
    return [];
  }
}

// ── Outreach Contacts CRM (ACID SQLite) ─────────────────────────────────────
function getOutreachContacts(limit = 200) {
  try {
    const db = getDb();
    if (!_readCache.contacts) {
      _readCache.contacts = db.prepare(`SELECT * FROM outreach_contacts ORDER BY updated_at DESC`).all();
    }
    const lim = Number(limit) || 200;
    return _readCache.contacts.slice(0, lim).map(c => ({ ...c }));
  } catch (_) {
    return [];
  }
}

function getOutreachContactById(id) {
  if (!id) return null;
  try {
    const db = getDb();
    return db.prepare(`SELECT * FROM outreach_contacts WHERE id = ?`).get(String(id)) || null;
  } catch (_) {
    return null;
  }
}

function upsertOutreachContact(contact = {}) {
  const db = getDb();
  const now = new Date().toISOString();
  const id = String(contact.id || `contact_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  return withTransaction(db, (txDb) => {
    const existing = txDb.prepare(`SELECT * FROM outreach_contacts WHERE id = ?`).get(id);
    const mergedCompany = String(contact.company ?? existing?.company ?? '').trim();
    const mergedCompanyKey = isPlaceholderCompany(mergedCompany) ? '' : normalizeCompanyKey(mergedCompany);
    const merged = {
      id,
      company: mergedCompany,
      company_key: mergedCompanyKey,
      applied_job_id: String(contact.applied_job_id ?? existing?.applied_job_id ?? '').trim(),
      role_title: String(contact.role_title ?? existing?.role_title ?? '').trim(),
      contact_name: String(contact.contact_name ?? existing?.contact_name ?? '').trim(),
      contact_role: String(contact.contact_role ?? existing?.contact_role ?? '').trim(),
      channel: String(contact.channel ?? existing?.channel ?? 'linkedin').trim(),
      profile_url: String(contact.profile_url ?? existing?.profile_url ?? '').trim(),
      email: String(contact.email ?? existing?.email ?? '').trim(),
      status: String(contact.status ?? existing?.status ?? 'to_contact').trim(),
      followup_count: Number(contact.followup_count ?? existing?.followup_count ?? 0) || 0,
      last_contacted_at: String(contact.last_contacted_at ?? existing?.last_contacted_at ?? '').trim(),
      next_followup_at: String(contact.next_followup_at ?? existing?.next_followup_at ?? '').trim(),
      notes: String(contact.notes ?? existing?.notes ?? '').trim(),
      created_at: existing?.created_at || now,
      updated_at: now
    };
    txDb.prepare(`
      INSERT INTO outreach_contacts (
        id, company, company_key, applied_job_id, role_title, contact_name, contact_role, channel, profile_url, email,
        status, followup_count, last_contacted_at, next_followup_at, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        company = excluded.company,
        company_key = excluded.company_key,
        applied_job_id = CASE WHEN excluded.applied_job_id != '' THEN excluded.applied_job_id ELSE outreach_contacts.applied_job_id END,
        role_title = excluded.role_title,
        contact_name = excluded.contact_name,
        contact_role = excluded.contact_role,
        channel = excluded.channel,
        profile_url = excluded.profile_url,
        email = excluded.email,
        status = excluded.status,
        followup_count = excluded.followup_count,
        last_contacted_at = excluded.last_contacted_at,
        next_followup_at = excluded.next_followup_at,
        notes = excluded.notes,
        updated_at = excluded.updated_at
    `).run(
      merged.id, merged.company, merged.company_key, merged.applied_job_id, merged.role_title, merged.contact_name, merged.contact_role,
      merged.channel, merged.profile_url, merged.email, merged.status, merged.followup_count,
      merged.last_contacted_at, merged.next_followup_at, merged.notes, merged.created_at, merged.updated_at
    );
    return merged;
  });
}

function normalizeCompanyKey(company) {
  if (!company) return '';
  let s = String(company)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const suffixRe = /\b(?:inc|incorporated|ltd|limited|llc|l\s*l\s*c|corp|corporation|co|company|gmbh|ag|plc|pvt|pty|sa|s\s*a|bv|b\s*v|lp|llp|group|holdings)\b$/i;
  let prev;
  do {
    prev = s;
    s = s.replace(suffixRe, '').trim();
  } while (s && s !== prev);
  return s;
}

function getOutreachContactsByCompany(company) {
  if (isPlaceholderCompany(company)) return [];
  const targetKey = normalizeCompanyKey(company);
  if (!targetKey) return [];
  try {
    const db = getDb();
    return db.prepare(`SELECT * FROM outreach_contacts WHERE company_key = ? ORDER BY updated_at DESC`).all(targetKey);
  } catch (_) {
    const all = getOutreachContacts();
    return all.filter((c) => {
      const k = normalizeCompanyKey(c.company);
      return k && k === targetKey;
    });
  }
}

/**
 * Single-query batch lookup returning Map<company_key, Contact[]> for fast O(1) enrichment
 * across #find-jobs pending cards, #custom imports, My Applications, and Excel exports.
 */
function getContactsMapByCompanyKeys(companyNamesOrKeys = []) {
  const map = new Map();
  const keySet = new Set(
    (Array.isArray(companyNamesOrKeys) ? companyNamesOrKeys : [])
      .filter(c => c && !isPlaceholderCompany(c))
      .map(c => normalizeCompanyKey(c))
      .filter(Boolean)
  );
  if (keySet.size === 0) return map;
  try {
    const allContacts = getOutreachContacts(500);
    for (const r of allContacts) {
      const ck = r.company_key || (isPlaceholderCompany(r.company) ? '' : normalizeCompanyKey(r.company));
      if (!ck || !keySet.has(ck)) continue;
      if (!map.has(ck)) map.set(ck, []);
      map.get(ck).push(r);
    }
  } catch (_) {}
  return map;
}

/**
 * Joins applied_jobs with outreach_contacts (exact applied_job_id first, then company_key fallback)
 * and computes included_artifacts checklist for each application.
 */
function getEnrichedAppliedJobsWithContacts(limit = null) {
  const applied = getAppliedJobs(limit);
  const allContacts = getOutreachContacts(500);
  const byJobId = new Map();
  const byCompanyKey = new Map();

  for (const c of allContacts) {
    if (c.applied_job_id) {
      if (!byJobId.has(c.applied_job_id)) byJobId.set(c.applied_job_id, []);
      byJobId.get(c.applied_job_id).push(c);
    }
    const ck = c.company_key || (isPlaceholderCompany(c.company) ? '' : normalizeCompanyKey(c.company));
    if (ck) {
      if (!byCompanyKey.has(ck)) byCompanyKey.set(ck, []);
      byCompanyKey.get(ck).push(c);
    }
  }

  return applied.map((app) => {
    const ck = app.company_key || (isPlaceholderCompany(app.company) ? '' : normalizeCompanyKey(app.company));
    const direct = byJobId.get(app.id) || [];
    const byComp = ck ? (byCompanyKey.get(ck) || []) : [];
    const seen = new Set();
    const linked_contacts = [];
    for (const c of [...direct, ...byComp]) {
      if (!seen.has(c.id)) {
        seen.add(c.id);
        linked_contacts.push(c);
      }
    }

    const included_artifacts = [];
    if (app.pdf_filename) included_artifacts.push('PDF Resume');
    if (app.docx_filename || (app.pdf_filename && /\.pdf$/i.test(app.pdf_filename))) included_artifacts.push('Word (.docx)');
    if (app.cover_letter) included_artifacts.push('Cover Letter');
    if (Array.isArray(app.application_qa_drafts) && app.application_qa_drafts.length > 0) included_artifacts.push('Q&A & STAR');
    if (linked_contacts.length > 0) included_artifacts.push('Referral Contact');
    if (app.notes && String(app.notes).trim()) included_artifacts.push('Notes');

    return {
      ...app,
      company_key: ck,
      linked_contacts,
      included_artifacts
    };
  });
}

function deleteOutreachContact(id) {
  if (!id) return false;
  const db = getDb();
  return withTransaction(db, (txDb) => {
    const info = txDb.prepare(`DELETE FROM outreach_contacts WHERE id = ?`).run(String(id));
    return (info?.changes || 0) > 0;
  });
}

module.exports = {
  getDb,
  getDbPath,
  getWriteVersion,
  withTransaction,
  compactDbIfBloated,
  getJobCounts,
  computeScanPreferenceFingerprint,
  getAllKnownJobIds,
  getCachedHydratedJd,
  setCachedHydratedJd,
  clearHydratedJdCache,
  upsertSkillEquivalences,
  getCachedSkillEquivalences,
  isSyntheticTestJobRecord,
  purgeSyntheticTestArtifacts,
  VALID_APPLICATION_STATUSES,
  normalizeApplicationStatus,
  recordApplicationEvent,
  getApplicationEvents,
  getAllApplicationEvents,
  saveAppliedJob,
  createManualAppliedJob,
  backfillAppliedJobsProfile,
  resetScanStateForProfileSwitch,
  getAppliedJob,
  getAppliedJobs,
  updateJobStatus,
  updateJobNotes,
  updateJobTracking,
  softDeleteAppliedJob,
  restoreAppliedJob,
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
  getOutreachContacts,
  getOutreachContactById,
  normalizeCompanyKey,
  isPlaceholderCompany,
  resolveBestCompanyName,
  normalizeJobUrl,
  extractRequisitionId,
  normalizeJobTitle,
  findDuplicateAppliedJob,
  getOutreachContactsByCompany,
  getContactsMapByCompanyKeys,
  getEnrichedAppliedJobsWithContacts,
  upsertOutreachContact,
  deleteOutreachContact,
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



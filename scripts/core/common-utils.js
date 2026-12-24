/**
 * common-utils.js — Shared Utility Functions
 *
 * PURPOSE:
 *   Central library of helper functions used by every script in the project.
 *   Handles data directory lookup, file I/O, HTML escaping, and security.
 *
 * USAGE:
 *   const { getDataDir, readJsonFile, writeJsonFile } = require('./common-utils');
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const PROJECT_ROOT_DIR = path.resolve(__dirname, '..', '..');
const PROJECT_TESTS_DIR = path.join(PROJECT_ROOT_DIR, 'tests');
let _autoTestSandboxDir = null;

/**
 * Universal runtime detection of test-runner execution contexts (`node --test`, `NODE_ENV=test`, or `tests/*.js`).
 * Ensures un-isolated test scripts never accidentally mutate real user `data/` or `.env`.
 */
function isTestExecutionContext() {
  try {
    if (!process || !process.env) return false;
    if (process.env.NODE_ENV === 'test') return true;
    if (process.env.NODE_TEST_CONTEXT !== undefined) return true;
    if (Array.isArray(process.execArgv) && process.execArgv.some(a => a === '--test' || String(a).startsWith('--test-'))) {
      return true;
    }
    const entryArg = Array.isArray(process.argv) && process.argv[1] ? path.resolve(process.argv[1]) : '';
    if (entryArg) {
      const normEntry = entryArg.toLowerCase();
      const normTestsDir = (PROJECT_TESTS_DIR + path.sep).toLowerCase();
      if (normEntry.startsWith(normTestsDir)) return true;
    }
  } catch (_) {}
  return false;
}

function getAutoTestSandboxDir() {
  if (_autoTestSandboxDir && fs.existsSync(_autoTestSandboxDir)) {
    return _autoTestSandboxDir;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-test-sandbox-'));
  for (const sub of ['tracking', 'profiles', 'config', 'tailored', 'cache']) {
    try { fs.mkdirSync(path.join(dir, sub), { recursive: true }); } catch (_) {}
  }
  _autoTestSandboxDir = dir;
  process.once('exit', () => {
    try {
      if (_autoTestSandboxDir && fs.existsSync(_autoTestSandboxDir)) {
        fs.rmSync(_autoTestSandboxDir, { recursive: true, force: true });
      }
    } catch (_) {}
  });
  return _autoTestSandboxDir;
}

/**
 * Resolves the writable `.env` target path, automatically redirecting test contexts away from real `.env`
 * whenever `process.env.ENV_FILE` was not explicitly provided.
 */
function getRuntimeEnvFilePath(defaultRootDir = PROJECT_ROOT_DIR) {
  if (process.env && process.env.ENV_FILE) {
    return path.isAbsolute(process.env.ENV_FILE)
      ? process.env.ENV_FILE
      : path.resolve(process.cwd(), process.env.ENV_FILE);
  }
  if (isTestExecutionContext() && process.env.JOBRYT_ALLOW_REAL_DATA_IN_TEST !== '1') {
    return path.join(getAutoTestSandboxDir(), '.env.test');
  }
  return path.join(defaultRootDir, '.env');
}

function isRealProductionDataPath(candidatePath) {
  if (!candidatePath || typeof candidatePath !== 'string') return false;
  try {
    const resolved = path.resolve(candidatePath).replace(/[\\/]+$/, '').toLowerCase();
    const prodData = path.resolve(PROJECT_ROOT_DIR, 'data').replace(/[\\/]+$/, '').toLowerCase();
    const dockerData = path.resolve('/data').replace(/[\\/]+$/, '').toLowerCase();
    const dockerAppData = path.resolve('/app/data').replace(/[\\/]+$/, '').toLowerCase();
    return resolved === prodData || resolved === dockerData || resolved === dockerAppData;
  } catch (_) {
    return false;
  }
}

// ── Data Directory Resolution ───────────────────────────────────────────────
// Finds where the project's data files live (seen-jobs.json, settings.json, etc).
// Works in local dev, Docker containers, and automatically sandboxes test runs
// (even when `.env` defines `DATA_DIR=./data`!).
function getDataDir() {
  const inProtectedTestMode = isTestExecutionContext() &&
    (!process.env || process.env.JOBRYT_ALLOW_REAL_DATA_IN_TEST !== '1');

  // Check 1: n8n runtime environment
  if (typeof $env !== 'undefined' && $env && $env.DATA_DIR) {
    if (inProtectedTestMode && isRealProductionDataPath($env.DATA_DIR)) {
      return getAutoTestSandboxDir();
    }
    return $env.DATA_DIR;
  }

  // Check 2: Explicit non-production DATA_DIR override (honors isolated temp test dirs, blocks ./data in tests)
  if (process.env && process.env.DATA_DIR) {
    if (inProtectedTestMode && isRealProductionDataPath(process.env.DATA_DIR)) {
      return getAutoTestSandboxDir();
    }
    return process.env.DATA_DIR;
  }

  // Check 3: Automatic Test-Process Sandbox Firewall (protects real user data/ across all tests)
  if (inProtectedTestMode) {
    return getAutoTestSandboxDir();
  }

  // Check 4: Docker container default
  if (fs.existsSync('/data')) {
    return '/data';
  }

  // Check 5: Local project "data/" folder (one level up from scripts/)
  const projectDataDir = path.join(PROJECT_ROOT_DIR, 'data');
  if (fs.existsSync(projectDataDir)) {
    return projectDataDir;
  }

  // Check 6: Relative "data/" folder from current directory
  if (fs.existsSync('data')) {
    return 'data';
  }

  // Fallback: current directory
  return '.';
}

// ── Environment Variable Accessor ───────────────────────────────────────────
// Gets an env var from either n8n's $env context or process.env.
// Auto-loads .env if it hasn't been loaded yet.
function getEnv(key, defaultVal = '') {
  // Try n8n's runtime context first
  if (typeof $env !== 'undefined' && $env && $env[key] !== undefined) {
    return $env[key];
  }

  // Try process.env (auto-load .env if needed)
  if (process.env) {
    if (process.env[key] !== undefined) return process.env[key];

    // Lazy-load the .env file on first access
    try {
      const { loadEnv } = require('./load-env');
      loadEnv();
      if (process.env[key] !== undefined) return process.env[key];
    } catch (_) {
      // Silently fail if load-env is unavailable (e.g. inside n8n sandbox)
    }
  }

  return defaultVal;
}

// ── HTML Escaping ───────────────────────────────────────────────────────────
// Converts special characters to HTML entities for safe Telegram/web display.
// Example: escapeHtml('<b>test</b>') => '&lt;b&gt;test&lt;/b&gt;'
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  const unescaped = String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'");
  return unescaped
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── Safe JSON Parser ────────────────────────────────────────────────────────
// Parses a JSON string without crashing. Returns the fallback if parsing fails.
// Example: safeJsonParse('bad json', []) => []
function safeJsonParse(raw, fallback = null) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

// ── Mtime-Validated, Mutation-Safe JSON Read Cache ──────────────────────────
// Avoids redundant synchronous disk reads across Docker bind-mounts while
// guaranteeing zero stale reads via (mtimeMs, size, ctimeMs) validation and
// immediate write invalidation. Always returns structuredClone() for isolation.
const _jsonFileCache = new Map();
const JSON_FILE_CACHE_MAX = 64;

function invalidateJsonFileCache(filePath) {
  if (!filePath) {
    _jsonFileCache.clear();
    return;
  }
  try {
    _jsonFileCache.delete(path.resolve(filePath));
  } catch (_) {
    _jsonFileCache.delete(filePath);
  }
}

// ── Read JSON File ──────────────────────────────────────────────────────────
// Reads a JSON file from disk and returns the parsed object.
// Returns the fallback value if the file doesn't exist or can't be parsed.
function readJsonFile(filePath, fallback = null) {
  const cacheKey = (() => {
    try { return path.resolve(filePath); } catch (_) { return String(filePath || ''); }
  })();
  try {
    let stat = null;
    try {
      stat = fs.statSync(filePath);
    } catch (_) {
      _jsonFileCache.delete(cacheKey);
      stat = null;
    }
    if (stat && stat.isFile()) {
      const cached = _jsonFileCache.get(cacheKey);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size && cached.ctimeMs === stat.ctimeMs) {
        return structuredClone(cached.data);
      }
      const content = fs.readFileSync(filePath, 'utf8');
      const parsed = safeJsonParse(content, '__PARSE_FAILED__');
      if (parsed !== '__PARSE_FAILED__') {
        if (_jsonFileCache.size >= JSON_FILE_CACHE_MAX) {
          _jsonFileCache.clear();
        }
        _jsonFileCache.set(cacheKey, {
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          ctimeMs: stat.ctimeMs,
          data: parsed
        });
        return structuredClone(parsed);
      }
      _jsonFileCache.delete(cacheKey);
      console.warn(`[common-utils] Corrupt JSON detected in ${filePath} — attempting .bak recovery...`);
    }
  } catch (err) {
    _jsonFileCache.delete(cacheKey);
    console.warn(`[common-utils] Could not read ${filePath}: ${err.message}`);
  }
  // Automatic rolling .bak self-recovery so a crash or bad edit never silently loses user data
  const bakPath = `${filePath}.bak`;
  try {
    if (fs.existsSync(bakPath)) {
      const bakContent = fs.readFileSync(bakPath, 'utf8');
      const recovered = safeJsonParse(bakContent, '__PARSE_FAILED__');
      if (recovered !== '__PARSE_FAILED__') {
        console.warn(`[common-utils] Recovered valid JSON for ${path.basename(filePath)} from ${path.basename(bakPath)}`);
        try { writeFileAtomicSync(filePath, bakContent, 'utf8'); } catch (_) {}
        return recovered;
      }
    }
  } catch (_) {}
  return fallback;
}

const crypto = require('crypto');

// ── Atomic File Writer ──────────────────────────────────────────────────────
// Crash-safe temp-file + fsync + rename with Windows EPERM/EBUSY retry.
function writeFileAtomicSync(filePath, content, encoding = 'utf8', options = {}) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const fileMode = (options && typeof options.mode === 'number') ? options.mode : 0o660;
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  let fd = null;
  try {
    fd = fs.openSync(tmpPath, 'w', fileMode);
    if (Buffer.isBuffer(content)) {
      fs.writeSync(fd, content, 0, content.length);
    } else {
      fs.writeSync(fd, String(content), undefined, encoding);
    }
    try { fs.fsyncSync(fd); } catch (_) {}
    fs.closeSync(fd);
    fd = null;

    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        fs.renameSync(tmpPath, filePath);
        try { fs.chmodSync(filePath, fileMode); } catch (_) {}
        invalidateJsonFileCache(filePath);
        return true;
      } catch (err) {
        lastErr = err;
        if (err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES') && attempt < 3) {
          const waitUntil = Date.now() + 25 * (attempt + 1);
          while (Date.now() < waitUntil) { /* brief sync backoff for Windows file lock */ }
          continue;
        }
        throw err;
      }
    }
    if (lastErr) throw lastErr;
    return true;
  } catch (err) {
    if (fd !== null) {
      try { fs.closeSync(fd); } catch (_) {}
    }
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (_) {}
    throw err;
  }
}

// ── Write JSON File ─────────────────────────────────────────────────────────
// Writes a JavaScript object to a JSON file atomically (pretty-printed).
// Creates parent directories if they don't exist.
function writeJsonFile(filePath, data) {
  try {
    const jsonStr = JSON.stringify(data, null, 2);
    // Keep a rolling .bak copy of the previous valid JSON before atomic replacement
    try {
      if (fs.existsSync(filePath)) {
        const prev = fs.readFileSync(filePath, 'utf8');
        if (prev && prev.trim().length > 2 && safeJsonParse(prev, null) !== null) {
          fs.copyFileSync(filePath, `${filePath}.bak`);
        }
      }
    } catch (_) {}
    writeFileAtomicSync(filePath, jsonStr, 'utf8');
    invalidateJsonFileCache(filePath);
    return true;
  } catch (err) {
    console.error(`[common-utils] Failed to write ${filePath}: ${err.message}`);
    return false;
  }
}

// ── Filename Sanitizer ──────────────────────────────────────────────────────
// Removes dangerous characters from filenames to prevent path traversal.
// Example: sanitizeFilename('../../etc/passwd') => '__.._etc_passwd'
function sanitizeFilename(name, fallback = 'document') {
  if (!name || typeof name !== 'string') return fallback;
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')  // Replace illegal filesystem chars
    .replace(/\.{2,}/g, '.')                    // Collapse ".." to "."
    .replace(/\s+/g, '_')                       // Replace whitespace with underscores
    .trim();
  return cleaned || fallback;
}

// ── Strict Tailored Artifact Filename Validator ─────────────────────────────
// Validates a resume/cover-letter filename (basename only, safe chars, .docx/.pdf).
function sanitizeArtifactFilename(name, expectedExt = null) {
  if (!name || typeof name !== 'string') return null;
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..') || trimmed.includes('\0')) {
    return null;
  }
  const base = path.basename(trimmed);
  if (base !== trimmed) return null;
  if (!/^[A-Za-z0-9._-]+\.(docx|pdf)$/i.test(base)) return null;
  if (expectedExt) {
    const extNorm = expectedExt.startsWith('.') ? expectedExt.toLowerCase() : `.${expectedExt.toLowerCase()}`;
    if (!base.toLowerCase().endsWith(extNorm)) return null;
  }
  return base;
}

// ── Safe Path Join ──────────────────────────────────────────────────────────
// Joins path segments and VERIFIES the result stays within the base directory.
// Throws an error if someone tries to escape (e.g. using "../../" or sibling prefix).
function safeJoin(baseDir, ...parts) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...parts);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Security violation: path traversal detected outside base directory');
  }
  return resolvedTarget;
}

// ── Spreadsheet Formula Injection Guard ─────────────────────────────────────
function neutralizeSpreadsheetCell(val) {
  if (val == null) return '';
  const str = String(val);
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

// ── Secret Masking Helper ───────────────────────────────────────────────────
function maskSecret(val) {
  if (!val || typeof val !== 'string') return '';
  const trimmed = val.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

module.exports = {
  getDataDir,
  isTestExecutionContext,
  isRealProductionDataPath,
  getAutoTestSandboxDir,
  getRuntimeEnvFilePath,
  getEnv,
  escapeHtml,
  safeJsonParse,
  readJsonFile,
  writeJsonFile,
  invalidateJsonFileCache,
  writeFileAtomicSync,
  sanitizeFilename,
  sanitizeArtifactFilename,
  safeJoin,
  neutralizeSpreadsheetCell,
  maskSecret,
};

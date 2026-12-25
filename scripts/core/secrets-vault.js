/**
 * scripts/core/secrets-vault.js — Zero-Loss AES-256-GCM Encrypted Secrets Vault
 *
 * Guarantees:
 *   1. Decoupled master key (data/config/.vault.key, mode 0o600, or JOBRYT_VAULT_KEY env var).
 *      Rotating APP_ACCESS_KEY or rebuilding Docker containers NEVER breaks decryption.
 *   2. AES-256-GCM authenticated encryption with fresh 12-byte IV per secret string.
 *   3. Read-back self-verification BEFORE atomic disk commit (fsync + rename) + rolling .bak (0o600).
 *   4. Fail-closed anti-wipe guard: if secrets.json & secrets.json.bak are both unreadable with the
 *      active key, throws rather than silently overwriting the vault with {}.
 *   5. Serialized mutation helper + verified one-time migration from legacy plaintext settings.json.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getDataDir, writeFileAtomicSync, invalidateJsonFileCache } = require('./common-utils');

const ENC_PREFIX = 'enc:v1:';
const SENSITIVE_FIELD_RE = /^(?:key|api_key|app_key|secret|token|password|gemini|google|openai|claude|anthropic|groq|deepseek|openrouter|ADZUNA_APP_KEY|USAJOBS_API_KEY|REED_API_KEY|THEIRSTACK_API_KEY|JSEARCH_API_KEY|RAPIDAPI_KEY)$/i;

let _mutationChain = Promise.resolve();

function getConfigDir(customDataDir = null) {
  const dir = path.join(customDataDir || getDataDir(), 'config');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getSecretsPath(customDataDir = null) {
  return path.join(getConfigDir(customDataDir), 'secrets.json');
}

function getVaultKeyPath(customDataDir = null) {
  return path.join(getConfigDir(customDataDir), '.vault.key');
}

function computeKeyFingerprint(key) {
  const clean = String(key || '').trim();
  if (!clean) return '';
  return crypto.createHash('sha256').update(clean).digest('hex').slice(0, 12);
}

/**
 * Resolves (or generates once) the 32-byte AES-256-GCM vault key.
 * Priority:
 *   1. Explicit JOBRYT_VAULT_KEY env var (64-char hex or passphrase derived via scrypt)
 *   2. Persistent data/config/.vault.key (mode 0o600, auto-generated once on first use)
 */
function getOrCreateVaultKey(customDataDir = null) {
  const envKey = String(process.env.JOBRYT_VAULT_KEY || '').trim();
  if (envKey) {
    if (/^[0-9a-f]{64}$/i.test(envKey)) {
      return Buffer.from(envKey, 'hex');
    }
    return crypto.scryptSync(envKey, 'jobryt-vault-v1-salt', 32);
  }

  const keyPath = getVaultKeyPath(customDataDir);
  if (fs.existsSync(keyPath)) {
    const raw = fs.readFileSync(keyPath, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
    if (raw.length >= 16) {
      return crypto.scryptSync(raw, 'jobryt-vault-v1-salt', 32);
    }
    throw new Error(`Vault key file ${keyPath} is corrupted; refusing to overwrite existing secrets.`);
  }

  const generated = crypto.randomBytes(32);
  writeFileAtomicSync(keyPath, generated.toString('hex') + '\n', 'utf8', { mode: 0o600 });
  return generated;
}

function encryptString(plaintext, keyBuf) {
  const str = String(plaintext);
  if (!str) return '';
  if (str.startsWith(ENC_PREFIX)) return str;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBuf, iv);
  const enc = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`;
}

function decryptString(value, keyBuf) {
  if (typeof value !== 'string' || !value.startsWith(ENC_PREFIX)) return value;
  const parts = value.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted secret payload');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const data = Buffer.from(dataB64, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyBuf, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

function transformSecretsObject(node, mode, keyBuf, parentKey = '') {
  if (Array.isArray(node)) {
    return node.map(item => transformSecretsObject(item, mode, keyBuf, parentKey));
  }
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === 'string' && v.trim()) {
        if (mode === 'encrypt' && SENSITIVE_FIELD_RE.test(k)) {
          out[k] = encryptString(v, keyBuf);
        } else if (mode === 'decrypt' && v.startsWith(ENC_PREFIX)) {
          out[k] = decryptString(v, keyBuf);
        } else {
          out[k] = v;
        }
      } else {
        out[k] = transformSecretsObject(v, mode, keyBuf, k);
      }
    }
    return out;
  }
  return node;
}

function collectKeyFingerprints(apiKeys) {
  const fps = new Set();
  if (!apiKeys || typeof apiKeys !== 'object') return fps;
  if (Array.isArray(apiKeys.gemini_keys)) {
    for (const item of apiKeys.gemini_keys) {
      if (item && typeof item.key === 'string' && item.key.trim()) {
        fps.add(`pool:${item.id || ''}:${computeKeyFingerprint(item.key)}`);
      }
    }
  }
  for (const [k, v] of Object.entries(apiKeys)) {
    if (k === 'gemini_keys') continue;
    if (typeof v === 'string' && v.trim()) {
      fps.add(`str:${k}:${computeKeyFingerprint(v)}`);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [nk, nv] of Object.entries(v)) {
        if (typeof nv === 'string' && nv.trim() && SENSITIVE_FIELD_RE.test(nk)) {
          fps.add(`obj:${k}.${nk}:${computeKeyFingerprint(nv)}`);
        }
      }
    }
  }
  return fps;
}

function parseAndDecryptVaultFile(filePath, keyBuf) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Vault JSON root is not an object');
  }
  const encryptedKeys = parsed.api_keys && typeof parsed.api_keys === 'object' ? parsed.api_keys : {};
  return transformSecretsObject(encryptedKeys, 'decrypt', keyBuf);
}

/**
 * Reads and decrypts api_keys from data/config/secrets.json.
 * Auto-recovers from secrets.json.bak if secrets.json is truncated/corrupt.
 * Throws (fail-closed) if both files exist and cannot be decrypted, preventing accidental overwrites.
 */
function readSecrets(customDataDir = null) {
  const secretsPath = getSecretsPath(customDataDir);
  const bakPath = `${secretsPath}.bak`;
  const hasPrimary = fs.existsSync(secretsPath);
  const hasBak = fs.existsSync(bakPath);
  if (!hasPrimary && !hasBak) {
    return null;
  }

  const keyBuf = getOrCreateVaultKey(customDataDir);
  let primaryErr = null;
  if (hasPrimary) {
    try {
      return parseAndDecryptVaultFile(secretsPath, keyBuf);
    } catch (err) {
      primaryErr = err;
      console.warn(`[secrets-vault] Primary secrets.json unreadable (${err.message}); attempting .bak recovery...`);
    }
  }

  if (hasBak) {
    try {
      const recovered = parseAndDecryptVaultFile(bakPath, keyBuf);
      // Restore primary from valid backup
      const bakRaw = fs.readFileSync(bakPath, 'utf8');
      writeFileAtomicSync(secretsPath, bakRaw, 'utf8', { mode: 0o600 });
      console.warn('[secrets-vault] Recovered secrets.json cleanly from secrets.json.bak');
      return recovered;
    } catch (bakErr) {
      throw new Error(
        `Secrets vault unreadable (primary: ${primaryErr?.message || 'missing'}; backup: ${bakErr.message}). Refusing to overwrite.`
      );
    }
  }

  throw new Error(`Secrets vault unreadable (${primaryErr?.message || 'unknown error'}). Refusing to overwrite.`);
}

/**
 * Encrypts and atomically writes api_keys to data/config/secrets.json (mode 0o600)
 * with in-memory decrypt read-back verification and rolling secrets.json.bak.
 */
function writeSecrets(apiKeys, customDataDir = null) {
  const cleanApiKeys = (apiKeys && typeof apiKeys === 'object') ? apiKeys : {};
  const secretsPath = getSecretsPath(customDataDir);
  const bakPath = `${secretsPath}.bak`;
  const keyBuf = getOrCreateVaultKey(customDataDir);

  const encryptedApiKeys = transformSecretsObject(cleanApiKeys, 'encrypt', keyBuf);
  const envelope = {
    version: 1,
    algorithm: 'aes-256-gcm',
    updated_at: new Date().toISOString(),
    api_keys: encryptedApiKeys
  };
  const serialized = JSON.stringify(envelope, null, 2) + '\n';

  // Fail-closed read-back verification in memory BEFORE touching disk
  const roundTripParsed = JSON.parse(serialized);
  const roundTripDecrypted = transformSecretsObject(roundTripParsed.api_keys, 'decrypt', keyBuf);
  const expectedFps = collectKeyFingerprints(cleanApiKeys);
  const actualFps = collectKeyFingerprints(roundTripDecrypted);
  if (expectedFps.size !== actualFps.size) {
    throw new Error('Secrets vault self-verification failed (key fingerprint count mismatch). Aborting write.');
  }
  for (const fp of expectedFps) {
    if (!actualFps.has(fp)) {
      throw new Error('Secrets vault self-verification failed (key fingerprint mismatch). Aborting write.');
    }
  }

  // Rolling backup of previous valid encrypted vault before atomic replacement
  try {
    if (fs.existsSync(secretsPath)) {
      const prevRaw = fs.readFileSync(secretsPath, 'utf8');
      if (prevRaw && prevRaw.trim().length > 2) {
        JSON.parse(prevRaw); // ensure valid JSON before backing up
        writeFileAtomicSync(bakPath, prevRaw, 'utf8', { mode: 0o600 });
      }
    }
  } catch (_) {}

  writeFileAtomicSync(secretsPath, serialized, 'utf8', { mode: 0o600 });
  invalidateJsonFileCache(secretsPath);
  return true;
}

/**
 * Serialized mutex wrapper for async or sync secrets mutations so concurrent requests
 * can never clobber each other's additions, edits, or deletions.
 */
function withSecretsLock(fn) {
  const next = _mutationChain.then(() => fn(), () => fn());
  _mutationChain = next.catch(() => {});
  return next;
}

/**
 * Explicitly clears secrets.json and secrets.json.bak (called ONLY by explicit user fresh_start).
 */
function clearSecrets(customDataDir = null) {
  const secretsPath = getSecretsPath(customDataDir);
  const bakPath = `${secretsPath}.bak`;
  for (const p of [secretsPath, bakPath]) {
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
      invalidateJsonFileCache(p);
    } catch (_) {}
  }
  return true;
}

/**
 * Verified one-time migration of legacy plaintext `api_keys` from data/config/settings.json
 * into AES-256-GCM encrypted data/config/secrets.json.
 * Only strips `api_keys` from settings.json & settings.json.bak AFTER proving every migrated
 * key fingerprint decrypts cleanly from secrets.json.
 */
function migrateLegacyPlaintextKeys(settingsPath, customDataDir = null) {
  if (!settingsPath || !fs.existsSync(settingsPath)) return { migrated: false };
  let rawSettings = null;
  try {
    rawSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  } catch (_) {
    return { migrated: false };
  }
  if (!rawSettings || typeof rawSettings !== 'object' || !rawSettings.api_keys || typeof rawSettings.api_keys !== 'object') {
    return { migrated: false };
  }

  const legacyKeys = rawSettings.api_keys;
  const legacyFps = collectKeyFingerprints(legacyKeys);

  // Merge non-destructively with any existing vault keys (existing vault keys take precedence on conflict)
  const existingVault = readSecrets(customDataDir) || {};
  const merged = { ...legacyKeys, ...existingVault };
  const existingPool = Array.isArray(existingVault.gemini_keys) ? existingVault.gemini_keys : [];
  const legacyPool = Array.isArray(legacyKeys.gemini_keys) ? legacyKeys.gemini_keys : [];
  if (existingPool.length > 0 || legacyPool.length > 0) {
    const seen = new Set();
    const combinedPool = [];
    for (const item of [...existingPool, ...legacyPool]) {
      if (!item || typeof item !== 'object') continue;
      const fp = item.key ? computeKeyFingerprint(item.key) : (item.key_fingerprint || item.id);
      if (fp && seen.has(fp)) continue;
      if (fp) seen.add(fp);
      combinedPool.push(item);
    }
    merged.gemini_keys = combinedPool;
  }

  if (legacyFps.size > 0) {
    writeSecrets(merged, customDataDir);
    // Cryptographic read-back proof from disk before touching legacy settings.json
    const verifiedFromDisk = readSecrets(customDataDir) || {};
    const verifiedFps = collectKeyFingerprints(verifiedFromDisk);
    for (const fp of legacyFps) {
      const fpHash = fp.split(':').pop();
      const found = [...verifiedFps].some(v => v.endsWith(`:${fpHash}`));
      if (!found) {
        throw new Error('Legacy API key migration verification failed; preserving settings.json untouched.');
      }
    }
  }

  // Strip api_keys from settings.json and settings.json.bak now that encrypted vault is verified on disk
  const { api_keys, ...cleanPrefs } = rawSettings;
  writeFileAtomicSync(settingsPath, JSON.stringify(cleanPrefs, null, 2), 'utf8', { mode: 0o660 });
  invalidateJsonFileCache(settingsPath);

  const settingsBak = `${settingsPath}.bak`;
  if (fs.existsSync(settingsBak)) {
    try {
      const bakParsed = JSON.parse(fs.readFileSync(settingsBak, 'utf8'));
      if (bakParsed && typeof bakParsed === 'object' && 'api_keys' in bakParsed) {
        delete bakParsed.api_keys;
        writeFileAtomicSync(settingsBak, JSON.stringify(bakParsed, null, 2), 'utf8', { mode: 0o660 });
      }
    } catch (_) {}
  }

  return { migrated: true, migratedCount: legacyFps.size };
}

/**
 * Redacts API keys from error messages, URLs, and log strings so raw keys never leak to console/UI.
 */
function redactSecretsInText(input) {
  if (input == null) return '';
  return String(input)
    .replace(/([?&](?:key|api_key|app_key|token|Authorization-Key)=)[^&\s"'<>]+/gi, '$1[REDACTED]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, 'AIza...[REDACTED]')
    .replace(/\bAQ\.[0-9A-Za-z._-]{20,}\b/g, 'AQ...[REDACTED]')
    .replace(/\bsk-(?:ant-|proj-|or-)?[0-9A-Za-z_-]{20,}\b/g, 'sk-...[REDACTED]');
}

module.exports = {
  ENC_PREFIX,
  getSecretsPath,
  getVaultKeyPath,
  getOrCreateVaultKey,
  computeKeyFingerprint,
  encryptString,
  decryptString,
  readSecrets,
  writeSecrets,
  withSecretsLock,
  clearSecrets,
  migrateLegacyPlaintextKeys,
  redactSecretsInText
};

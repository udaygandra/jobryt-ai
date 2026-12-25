/**
 * scripts/core/storage-hygiene.js — Storage Lifecycle GC & Docker Static Catalog Sync
 *
 * Keeps persistent DATA_DIR (local disk or OCI 50 GB Block Volume) lean and PII-safe:
 *   1. syncStaticSeedData(dataDir): Copies immutable reference catalogs (locales, geo-hierarchy,
 *      board-query-protocols, taxonomies) from Docker /app/seed-data into DATA_DIR when missing
 *      or outdated, preventing host volume mounts from shadowing updated image catalogs.
 *   2. pruneOrphanedStorage({ dataDir, jobsDb }):
 *      - Removes legacy duplicate .pdf/.docx files sitting loose at data/ root.
 *      - Removes dead empty data/uploads/ directory.
 *      - Garbage-collects data/tailored/<jobId>/ dirs not referenced by applied_jobs (including
 *        soft-deleted rows awaiting undo) or pending_jobs (preserving dirs < 1h old for active
 *        Tailor URL sessions).
 *      - Prunes removed key IDs and stale non-waterfall model IDs from data/tracking/llm_state.json.
 *   3. wipeAllTailoredAndProfileArtifacts(dataDir): Complete PII-clean wipe for explicit fresh_start.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { getDataDir, readJsonFile, writeFileAtomicSync, invalidateJsonFileCache } = require('./common-utils');

const STATIC_CONFIG_FILES = [
  'board-query-protocols.json',
  'geo-hierarchy.json',
  'locales.json'
];

function sanitizeDirId(jobId) {
  return String(jobId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Ensures static reference catalogs exist in DATA_DIR even when an external empty
 * volume is mounted at /app/data in Docker.
 */
function syncStaticSeedData(customDataDir = null, customSeedDir = null) {
  const dataDir = customDataDir || getDataDir();
  const seedDir = customSeedDir || path.resolve(__dirname, '..', '..', 'seed-data');
  if (!fs.existsSync(seedDir)) return { synced: 0 };

  let synced = 0;

  // 1. Static config JSONs
  const seedConfigDir = path.join(seedDir, 'config');
  const destConfigDir = path.join(dataDir, 'config');
  if (fs.existsSync(seedConfigDir)) {
    fs.mkdirSync(destConfigDir, { recursive: true });
    for (const filename of STATIC_CONFIG_FILES) {
      const src = path.join(seedConfigDir, filename);
      const dst = path.join(destConfigDir, filename);
      if (!fs.existsSync(src)) continue;
      const shouldCopy = !fs.existsSync(dst) || fs.statSync(src).mtimeMs > fs.statSync(dst).mtimeMs;
      if (shouldCopy) {
        try {
          fs.copyFileSync(src, dst);
          invalidateJsonFileCache(dst);
          synced++;
        } catch (_) { }
      }
    }
  }

  // 2. Static taxonomy JSONs
  const seedTaxDir = path.join(seedDir, 'taxonomies');
  const destTaxDir = path.join(dataDir, 'taxonomies');
  if (fs.existsSync(seedTaxDir)) {
    fs.mkdirSync(destTaxDir, { recursive: true });
    for (const entry of fs.readdirSync(seedTaxDir)) {
      if (!entry.endsWith('.json')) continue;
      const src = path.join(seedTaxDir, entry);
      const dst = path.join(destTaxDir, entry);
      const shouldCopy = !fs.existsSync(dst) || fs.statSync(src).mtimeMs > fs.statSync(dst).mtimeMs;
      if (shouldCopy) {
        try {
          fs.copyFileSync(src, dst);
          invalidateJsonFileCache(dst);
          synced++;
        } catch (_) { }
      }
    }
  }

  return { synced };
}

/**
 * Collects the set of sanitized job directory IDs still referenced by applied_jobs
 * (including soft-deleted rows awaiting undo) or pending_jobs.
 */
function getActiveTailoredJobIds(jobsDb) {
  const activeIds = new Set();
  if (!jobsDb) return activeIds;
  try {
    const db = typeof jobsDb.getDb === 'function' ? jobsDb.getDb() : null;
    if (db) {
      for (const table of ['applied_jobs', 'pending_jobs']) {
        try {
          const rows = db.prepare(`SELECT id FROM ${table}`).all();
          for (const r of rows) {
            if (r && r.id) activeIds.add(sanitizeDirId(r.id));
          }
        } catch (_) { }
      }
      return activeIds;
    }
  } catch (_) { }

  try {
    const pending = typeof jobsDb.getPendingJobs === 'function' ? jobsDb.getPendingJobs() : [];
    for (const j of pending) if (j?.id) activeIds.add(sanitizeDirId(j.id));
  } catch (_) { }
  try {
    const applied = typeof jobsDb.getAppliedJobs === 'function' ? jobsDb.getAppliedJobs() : [];
    for (const j of applied) if (j?.id) activeIds.add(sanitizeDirId(j.id));
  } catch (_) { }
  return activeIds;
}

/**
 * Prunes loose root .pdf/.docx duplicates, dead empty data/uploads/, orphaned
 * data/tailored/<jobId>/ folders, and stale entries in data/tracking/llm_state.json.
 */
function pruneOrphanedStorage({ dataDir = null, jobsDb = null, maxTempAgeMs = 60 * 60 * 1000, activeKeyIds = null, activeModelIds = null } = {}) {
  const targetDir = dataDir || getDataDir();
  const summary = {
    removedRootArtifacts: 0,
    removedOrphanTailoredDirs: 0,
    removedDeadUploadsDir: false,
    prunedLlmStateKeys: 0
  };
  if (!targetDir || !fs.existsSync(targetDir)) return summary;

  // 1. Remove loose legacy .pdf / .docx files accidentally duplicated into data/ root
  try {
    for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(pdf|docx)$/i.test(entry.name)) {
        try {
          fs.unlinkSync(path.join(targetDir, entry.name));
          summary.removedRootArtifacts++;
        } catch (_) { }
      }
    }
  } catch (_) { }

  // 2. Remove legacy dead data/uploads/ directory if empty
  try {
    const uploadsDir = path.join(targetDir, 'uploads');
    if (fs.existsSync(uploadsDir) && fs.statSync(uploadsDir).isDirectory()) {
      const contents = fs.readdirSync(uploadsDir);
      if (contents.length === 0) {
        fs.rmdirSync(uploadsDir);
        summary.removedDeadUploadsDir = true;
      }
    }
  } catch (_) { }

  // 3. Garbage-collect orphaned data/tailored/<jobId>/ directories
  try {
    const tailoredDir = path.join(targetDir, 'tailored');
    if (fs.existsSync(tailoredDir)) {
      const dbRef = jobsDb || require('./jobs-db');
      const activeIds = getActiveTailoredJobIds(dbRef);
      const now = Date.now();
      for (const entry of fs.readdirSync(tailoredDir, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        if (activeIds.has(entry.name)) continue;
        const fullDir = path.join(tailoredDir, entry.name);
        try {
          const stat = fs.statSync(fullDir);
          if (maxTempAgeMs > 0 && (now - stat.mtimeMs) < maxTempAgeMs) {
            continue; // Grace period for active in-progress Tailor URL previews
          }
          fs.rmSync(fullDir, { recursive: true, force: true });
          summary.removedOrphanTailoredDirs++;
        } catch (_) { }
      }
    }
  } catch (_) { }

  // 4. Prune stale removed key IDs & dead model keys from data/tracking/llm_state.json
  try {
    const llmStatePath = path.join(targetDir, 'tracking', 'llm_state.json');
    if (fs.existsSync(llmStatePath)) {
      const state = readJsonFile(llmStatePath, null);
      if (state && typeof state === 'object') {
        let changed = false;
        const allowedKeys = activeKeyIds instanceof Set ? activeKeyIds : null;
        const allowedModels = activeModelIds instanceof Set ? activeModelIds : null;

        if (state.keys && typeof state.keys === 'object') {
          for (const kId of Object.keys(state.keys)) {
            if (allowedKeys && allowedKeys.size > 0 && !allowedKeys.has(kId)) {
              delete state.keys[kId];
              summary.prunedLlmStateKeys++;
              changed = true;
              continue;
            }
            const kModels = state.keys[kId]?.models;
            if (allowedModels && allowedModels.size > 0 && kModels && typeof kModels === 'object') {
              for (const mid of Object.keys(kModels)) {
                if (!allowedModels.has(mid)) {
                  delete kModels[mid];
                  summary.prunedLlmStateKeys++;
                  changed = true;
                }
              }
            }
          }
        }
        if (allowedModels && allowedModels.size > 0) {
          for (const topKey of Object.keys(state)) {
            if (topKey === 'keys' || topKey === 'round_robin_indexes') continue;
            if (!allowedModels.has(topKey)) {
              delete state[topKey];
              summary.prunedLlmStateKeys++;
              changed = true;
            }
          }
        }
        if (changed) {
          writeFileAtomicSync(llmStatePath, JSON.stringify(state, null, 2), 'utf8');
        }
      }
    }
  } catch (_) { }

  return summary;
}

/**
 * Complete PII-clean wipe of tailored artifacts, loose root docs, confirmed additions,
 * profile backups, and LLM quota state during an explicit user `fresh_start`.
 */
function wipeAllTailoredAndProfileArtifacts(customDataDir = null) {
  const targetDir = customDataDir || getDataDir();
  if (!targetDir || !fs.existsSync(targetDir)) return;

  // 1. Wipe data/tailored/*
  const tailoredDir = path.join(targetDir, 'tailored');
  if (fs.existsSync(tailoredDir)) {
    for (const entry of fs.readdirSync(tailoredDir)) {
      try { fs.rmSync(path.join(tailoredDir, entry), { recursive: true, force: true }); } catch (_) { }
    }
  }

  // 2. Wipe loose root .pdf / .docx
  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    if (entry.isFile() && /\.(pdf|docx)$/i.test(entry.name)) {
      try { fs.unlinkSync(path.join(targetDir, entry.name)); } catch (_) { }
    }
  }

  // 3. Wipe profile backups & confirmed additions
  const profilesDir = path.join(targetDir, 'profiles');
  for (const f of ['confirmed-additions.json', 'confirmed-additions.json.bak', 'master-profile.backup.json', 'master-profile.json.bak']) {
    const p = path.join(profilesDir, f);
    try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch (_) { }
  }

  // 4. Wipe tracking/llm_state.json
  const llmStatePath = path.join(targetDir, 'tracking', 'llm_state.json');
  try { if (fs.existsSync(llmStatePath)) fs.unlinkSync(llmStatePath); } catch (_) { }
}

module.exports = {
  syncStaticSeedData,
  pruneOrphanedStorage,
  wipeAllTailoredAndProfileArtifacts,
  getActiveTailoredJobIds
};

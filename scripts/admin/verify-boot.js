'use strict';

/**
 * scripts/admin/verify-boot.js — Fast Universal Backend + Frontend Boot Preflight Gate
 *
 * Runs in <1s at Docker build time and in CI (`npm run verify:boot`) to guarantee:
 *   1. Zero JS SyntaxErrors across server.js, src/, scripts/, and public/
 *   2. All critical runtime prompt templates & taxonomy JSON files exist and parse cleanly
 *   3. Every Express router & core engine module loads cleanly in an isolated temp DATA_DIR
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const Module = require('node:module');

const ROOT = path.resolve(__dirname, '..', '..');
const t0 = Date.now();
const errors = [];

function walkJs(targetRel, out) {
  const full = path.join(ROOT, targetRel);
  if (!fs.existsSync(full)) return;
  const stat = fs.statSync(full);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walkJs(path.join(targetRel, entry.name), out);
    }
    return;
  }
  if (full.endsWith('.js')) out.push(full);
}

// 1. Syntax-check every backend (CJS) and frontend (browser) JS file
const backendFiles = [];
for (const target of ['server.js', 'src', 'scripts']) walkJs(target, backendFiles);
for (const file of backendFiles) {
  try {
    const src = fs.readFileSync(file, 'utf8').replace(/^#!.*\r?\n/, '');
    new vm.Script(Module.wrap(src), { filename: file });
  } catch (err) {
    errors.push(`[Syntax/Backend] ${path.relative(ROOT, file)}: ${err.message}`);
  }
}

const frontendFiles = [];
walkJs('public', frontendFiles);
for (const file of frontendFiles) {
  try {
    const src = fs.readFileSync(file, 'utf8');
    new vm.Script(src, { filename: file });
  } catch (err) {
    errors.push(`[Syntax/Frontend] ${path.relative(ROOT, file)}: ${err.message}`);
  }
}

// 2. Verify critical runtime prompt templates & taxonomy JSON assets
const requiredFiles = [
  'prompts/job-scoring.txt',
  'prompts/tailor-resume.txt',
  'public/index.html',
  'data/taxonomies/skill-aliases.json',
  'data/taxonomies/structural-stopwords.json',
  'data/config/geo-hierarchy.json'
];
for (const rel of requiredFiles) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) {
    errors.push(`[Missing Asset] ${rel}`);
    continue;
  }
  if (rel.endsWith('.json')) {
    try {
      JSON.parse(fs.readFileSync(full, 'utf8'));
    } catch (err) {
      errors.push(`[Invalid JSON] ${rel}: ${err.message}`);
    }
  }
}

if (errors.length > 0) {
  console.error('❌ [verify-boot] Preflight failed:');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

// 3. Sandboxed dry-load of all Express routers & core modules (zero mutation to real data/)
const sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-boot-check-'));
const prevDataDir = process.env.DATA_DIR;
process.env.DATA_DIR = sandboxDir;
let jobsDb = null;

try {
  jobsDb = require(path.join(ROOT, 'scripts', 'core', 'jobs-db'));
  jobsDb.getDb();
  const dryLoadTargets = [
    'scripts/core/settings-helper',
    'scripts/engine/posting-guard',
    'src/routes/profile',
    'src/routes/jobs',
    'src/routes/pipeline',
    'src/routes/scheduler',
    'src/routes/settings',
    'src/routes/recruiters',
    'src/routes/export'
  ];
  for (const mod of dryLoadTargets) {
    require(path.join(ROOT, mod));
  }
} catch (err) {
  console.error(`❌ [verify-boot] Module dry-load failed: ${err.stack || err.message}`);
  process.exitCode = 1;
} finally {
  try { if (jobsDb && typeof jobsDb.closeDb === 'function') jobsDb.closeDb(); } catch (_) { }
  if (prevDataDir === undefined) delete process.env.DATA_DIR;
  else process.env.DATA_DIR = prevDataDir;
  try { fs.rmSync(sandboxDir, { recursive: true, force: true }); } catch (_) { }
}

if (!process.exitCode) {
  const elapsed = Date.now() - t0;
  console.log(`✅ [verify-boot] ${backendFiles.length} backend + ${frontendFiles.length} frontend JS files, ${requiredFiles.length} assets, and 7 Express routers verified in ${elapsed}ms.`);
}

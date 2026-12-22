/**
 * Phase 205: Fast Reload With Data Verification Suite
 *
 * Verifies:
 *   1. Local pre-compiled Tailwind CSS (zero cdn.tailwindcss.com script in index.html & CSP)
 *   2. Slim DTO projectors strip heavy payload_json, tailoring_diff, rawText blobs while preserving Phase 195/198 fields
 *   3. #jobryt-boot-data is injected at end of <body> (not blocking </head>)
 *   4. Service Worker controllerchange only reloads when hadController === true (zero double-reload)
 *   5. restoreActiveTab / switchTab respect skipFetch during boot (zero redundant refetches)
 *   6. checkScanStatus never re-fetches /api/jobs/pending on idle initial load
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const serverJs = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'public', 'js', 'app.js'), 'utf8');
const navJs = fs.readFileSync(path.join(root, 'public', 'js', 'navigation.js'), 'utf8');
const oppJs = fs.readFileSync(path.join(root, 'public', 'js', 'opportunities.js'), 'utf8');
const jobsRoute = require('../src/routes/jobs');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

check('Pre-compiled local Tailwind CSS replaces render-blocking cdn.tailwindcss.com', () => {
  assert.ok(fs.existsSync(path.join(root, 'public', 'css', 'tailwind.generated.css')), 'tailwind.generated.css must exist');
  assert.ok(indexHtml.includes('/css/tailwind.generated.css'), 'index.html must link local tailwind.generated.css');
  assert.ok(!indexHtml.includes('cdn.tailwindcss.com'), 'index.html must NOT load cdn.tailwindcss.com');
  assert.ok(!serverJs.includes('cdn.tailwindcss.com'), 'CSP in server.js must not allow cdn.tailwindcss.com');
});

check('Slim DTO projectors strip heavy blobs (payload_json, tailoring_diff, rawText, pdf_base64)', () => {
  const slimPending = jobsRoute.toPendingListDto({
    id: 'p1', title: 'Analyst', company: 'Acme', rawText: 'x'.repeat(5000), raw_jd_text: 'y'.repeat(5000), payload_json: '{}'
  });
  assert.strictEqual(slimPending.rawText, undefined);
  assert.strictEqual(slimPending.raw_jd_text, undefined);
  assert.strictEqual(slimPending.payload_json, undefined);
  assert.strictEqual(slimPending.title, 'Analyst');

  const slimApplied = jobsRoute.toAppliedListDto({
    id: 'a1', title: 'Engineer', company: 'Beta', payload_json: 'z'.repeat(70000), tailoring_diff: 'd'.repeat(28000), pdf_base64: 'b'.repeat(50000), notes: 'Great call'
  });
  assert.strictEqual(slimApplied.payload_json, undefined);
  assert.strictEqual(slimApplied.tailoring_diff, undefined);
  assert.strictEqual(slimApplied.pdf_base64, undefined);
  assert.strictEqual(slimApplied.notes, 'Great call');
});

check('#jobryt-boot-data is injected before /js/utils.js (not blocking </head>)', () => {
  assert.ok(serverJs.includes('html.includes(\'<script src="/js/utils.js\')'), 'Boot data must be injected before utils.js');
  assert.ok(!serverJs.includes("html.replace('</head>', `  ${bootTag}"), 'Boot data must not block </head>');
});

check('Service Worker controllerchange checks hadController (prevents double-reload)', () => {
  assert.ok(appJs.includes('const hadController = Boolean(navigator.serviceWorker.controller);'), 'Must capture hadController before SW register');
  assert.ok(appJs.includes('if (!hadController || swReloading) return;'), 'Must guard reload with hadController');
  assert.ok(!appJs.includes('loadTelegramStatus'), 'Dead 404 loadTelegramStatus call must be removed');
});

check('restoreActiveTab passes skipFetch during boot and checkScanStatus ignores idle past scans', () => {
  assert.ok(appJs.includes('restoreActiveTab({ skipFetch: Boolean(window._bootHydrated) })'), 'app.js must pass skipFetch during boot');
  assert.ok(navJs.includes('const skipFetch = Boolean(opts.skipFetch);'), 'navigation.js switchTab must honor skipFetch');
  assert.ok(oppJs.includes('const hasNewScanYield = isRunning && currentQualified > activeScanQualifiedBaseline;'), 'checkScanStatus must only re-fetch when isRunning');
});

console.log(`\nALL PHASE 205 STATIC TESTS PASSED (${passed}/${passed})`);

/**
 * Phase 200: Full Dark & Light Theme Audit + Calm Hover-Fill Listing Buttons + Expanded Draft Textareas
 *
 * Verifies:
 *   1. ZERO unmapped dark bg-[#0..2...] tokens across public/index.html & public/js/*.js missing [data-theme="light"] rules
 *   2. Light Mode frosted-white overrides for .uow-loader-overlay and #rec-draft-loader-overlay
 *   3. Unified calm-neutral-at-rest -> warm gold/orange fill-on-hover (.btn-listing-action) across Applied Jobs & Find Jobs cards
 *   4. Expanded draft message textareas (rows="6", min-h-[140px]) across Apply & Tailor popup, Applied Jobs popup, and #recruiters
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const themeCss = fs.readFileSync(path.join(root, 'public', 'css', 'theme.css'), 'utf8');
const appliedJs = fs.readFileSync(path.join(root, 'public', 'js', 'applied.js'), 'utf8');
const oppJs = fs.readFileSync(path.join(root, 'public', 'js', 'opportunities.js'), 'utf8');
const recJs = fs.readFileSync(path.join(root, 'public', 'js', 'recruiters.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

// 1. Exhaustive scan: zero unmapped dark bg-[#0..2...] classes missing Light Mode override
check('Zero unmapped dark bg-[#0..2...] classes across public/index.html and all public/js/*.js', () => {
  const jsFiles = fs.readdirSync(path.join(root, 'public', 'js'))
    .filter(f => f.endsWith('.js'))
    .map(f => path.join(root, 'public', 'js', f));
  const files = [path.join(root, 'public', 'index.html'), ...jsFiles];
  const darkBgClasses = new Set();
  for (const f of files) {
    const txt = fs.readFileSync(f, 'utf8');
    const matches = txt.match(/bg-\[\#[0-2][0-9A-Fa-f]{5}\](?:\/\d+)?/g) || [];
    for (const m of matches) darkBgClasses.add(m);
  }
  const missing = [];
  for (const cls of [...darkBgClasses].sort()) {
    const escaped = cls.replace(/[#\[\]\/]/g, '\\$&');
    if (!themeCss.includes(escaped)) missing.push(cls);
  }
  assert.strictEqual(missing.length, 0, `Unmapped dark bg classes missing [data-theme="light"] rule: ${missing.join(', ')}`);
});

// 2. Light Mode frosted-white loader overlay rules
check('Light Mode frosted-white overrides exist for .uow-loader-overlay and #rec-draft-loader-overlay', () => {
  assert.ok(themeCss.includes('[data-theme="light"] .uow-loader-overlay'), 'Missing light override for .uow-loader-overlay');
  assert.ok(themeCss.includes('[data-theme="light"] #rec-draft-loader-overlay'), 'Missing light override for #rec-draft-loader-overlay');
  assert.ok(themeCss.includes('rgba(255, 255, 255, 0.90)'), 'Light loader overlay must use frosted white surface');
});

// 3. Unified "Run Scan" burnt-orange outlined at rest -> solid fill on hover
check('All Applied Jobs and Find Jobs card action buttons use .btn-listing-action matching Run Scan orange (#B45309)', () => {
  assert.ok(themeCss.includes('border: 1px solid rgba(217, 164, 65, 0.55)'), 'Dark mode orange outline border required');
  assert.ok(themeCss.includes('border: 1px solid rgba(180, 83, 9, 0.55)'), 'Light mode Run Scan orange outline border required');
  assert.ok(themeCss.includes('background-color: #B45309 !important;'), 'Light mode Run Scan orange hover fill required');
  assert.ok(!themeCss.includes('[data-theme="light"] .btn-find-recruiters svg'), 'Legacy blue .btn-find-recruiters SVG override must be removed');
  assert.ok(themeCss.includes('.btn-listing-action:hover:not(:disabled)'), 'Dark mode hover fill rule required');
  assert.ok(themeCss.includes('[data-theme="light"] .btn-listing-action:hover:not(:disabled)'), 'Light mode hover fill rule required');

  // PDF Resume and Tailor Resume must use .btn-listing-action and NOT permanent bg-[#D9A441]
  const pdfBtnLine = appliedJs.split(/\r?\n/).find(l => l.includes('btn-card-pdf')) || '';
  assert.ok(pdfBtnLine.includes('btn-listing-action'), 'PDF Resume button must use .btn-listing-action');
  assert.ok(!pdfBtnLine.includes('bg-[#D9A441]'), 'PDF Resume button must NOT have permanent orange fill at rest');

  const tailorBtnLine = appliedJs.split(/\r?\n/).find(l => l.includes('btn-card-tailor-saved')) || '';
  assert.ok(tailorBtnLine.includes('btn-listing-action'), 'Tailor Resume button must use .btn-listing-action');
  assert.ok(!tailorBtnLine.includes('bg-[#D9A441]'), 'Tailor Resume button must NOT have permanent orange fill at rest');

  // Apply & Tailor PDF on #find-jobs listings must use .btn-listing-action and NOT permanent bg-[#D9A441]
  const applyBtnLine = oppJs.split(/\r?\n/).find(l => l.includes('id="btn-apply-${safeId}" class="')) || '';
  assert.ok(applyBtnLine.includes('btn-listing-action'), 'Apply & Tailor PDF button must use .btn-listing-action');
  assert.ok(!applyBtnLine.includes('bg-[#D9A441]'), 'Apply & Tailor PDF button must NOT have permanent orange fill at rest');
});

// 4. Expanded draft message textareas across all 3 surfaces
check('Draft message textareas are expanded (rows="6", min-h-[140px]) in Apply & Tailor, Applied Jobs popup, and #recruiters', () => {
  assert.ok(recJs.includes('class="uow-textarea') && recJs.includes('min-h-[140px] resize-y" rows="6"'), 'uow-textarea must be rows="6" with min-h-[140px]');
  assert.ok(indexHtml.includes('id="rec-draft-output" rows="6"') && indexHtml.includes('min-h-[140px] resize-y'), '#rec-draft-output must be rows="6" with min-h-[140px]');
});

console.log(`\nALL PHASE 200 TESTS PASSED (${passed}/${passed})`);

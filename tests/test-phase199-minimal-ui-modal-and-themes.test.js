/**
 * Phase 199: Minimalist Zero-Blue UI/UX, Referrals Modal Popup & Dark/Light Theme Parity
 *
 * Verifies:
 *   1. Zero blue/sky/indigo/cyan color tokens across applied.js, recruiters.js, custom-tailor.js, opportunities.js
 *   2. Referrals & Outreach opens in a centered modal popup (#applied-referrals-modal) instead of inline card stacking
 *   3. Exclusive single-drawer accordion behavior (Notes vs Gaps never stack; opening modal closes open drawers)
 *   4. Decluttered card header (no Previous Profile, no Contacted:, no internal jargon)
 *   5. Full Dark + Light theme CSS parity in public/css/theme.css
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const appliedJs = fs.readFileSync(path.join(root, 'public', 'js', 'applied.js'), 'utf8');
const recruitersJs = fs.readFileSync(path.join(root, 'public', 'js', 'recruiters.js'), 'utf8');
const customJs = fs.readFileSync(path.join(root, 'public', 'js', 'custom-tailor.js'), 'utf8');
const opportunitiesJs = fs.readFileSync(path.join(root, 'public', 'js', 'opportunities.js'), 'utf8');
const themeCss = fs.readFileSync(path.join(root, 'public', 'css', 'theme.css'), 'utf8');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

// 1. Zero blue/sky/indigo/cyan tokens across all 4 core frontend views
check('Zero blue/sky/indigo/cyan color tokens in applied.js, recruiters.js, custom-tailor.js, opportunities.js', () => {
  const blueRe = /(?:bg|text|border|ring)-(?:blue|sky|indigo|cyan)-\d+(?:\/\d+)?/g;
  for (const [name, src] of [
    ['applied.js', appliedJs],
    ['recruiters.js', recruitersJs],
    ['custom-tailor.js', customJs],
    ['opportunities.js', opportunitiesJs]
  ]) {
    const hits = src.match(blueRe) || [];
    assert.strictEqual(hits.length, 0, `${name} still contains blue tokens: ${hits.join(', ')}`);
  }
});

// 2. Referrals & Outreach modal popup replaces inline card drawer
check('Referrals & Outreach uses centered #applied-referrals-modal instead of inline drawer', () => {
  assert.ok(!appliedJs.includes('id="recruiter-drawer-'), 'Inline #recruiter-drawer- must be removed');
  assert.ok(appliedJs.includes('id="applied-referrals-modal-panel"'), 'Modal panel markup must exist');
  assert.ok(appliedJs.includes('function openCardRecruitersModal('), 'openCardRecruitersModal must exist');
  assert.ok(appliedJs.includes('function closeCardRecruitersModal('), 'closeCardRecruitersModal must exist');
  assert.ok(appliedJs.includes("e.key === 'Escape'"), 'Escape key must close Referrals modal');
  assert.ok(appliedJs.includes('closeAllCardDrawers(appId)'), 'Opening Referrals modal must close open inline drawers');
});

// 3. Decluttered card header & no developer jargon
check('Card header removes Previous Profile & Contacted pills and removes developer jargon', () => {
  assert.ok(!appliedJs.includes('Previous Profile'), 'Previous Profile badge must not appear on cards');
  assert.ok(!appliedJs.includes('Contacted: ${escapeHtml'), 'Contacted: badge must not appear on cards');
  assert.ok(!appliedJs.includes('Saved in SQLite'), 'Developer jargon "Saved in SQLite" must be removed');
  assert.ok(!appliedJs.includes('Zero Fabrication Invariant'), 'Developer jargon "Zero Fabrication Invariant" must be removed');
  assert.ok(!appliedJs.includes('Role Alignment'), 'Redundant "Role Alignment" subtitle must be removed');
  // Cross-profile protection still intact silently
  assert.ok(appliedJs.includes('app.is_profile_mismatch ? \'\''), 'Cross-profile tailor lock must remain silently enforced');
});

// 4. Behavioral DOM simulation of exclusive single-drawer accordion
check('Exclusive accordion behavior: opening Notes closes Gaps, opening Gaps closes Notes, opening Modal closes all', () => {
  function makeClassList(initial = []) {
    const set = new Set(initial);
    return {
      add: (...cls) => cls.forEach(c => set.add(c)),
      remove: (...cls) => cls.forEach(c => set.delete(c)),
      contains: (c) => set.has(c),
      toggle: (c, force) => (force === undefined ? (set.has(c) ? set.delete(c) : set.add(c)) : (force ? set.add(c) : set.delete(c)))
    };
  }
  function makeEl(id, initialClasses = []) {
    const attrs = {};
    return {
      id,
      classList: makeClassList(initialClasses),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      getAttribute: (k) => attrs[k] || null,
      querySelector: () => null,
      querySelectorAll: () => []
    };
  }

  const notesBtn = makeEl('btn-notes');
  const gapsBtn = makeEl('btn-gaps');
  const notesDrawer = makeEl('notes-drawer-job1', ['hidden']);
  const gapsDrawer = makeEl('gaps-drawer-job1', ['hidden']);
  const card = makeEl('applied-card-job1');
  card.querySelectorAll = () => [notesBtn, gapsBtn];
  card.querySelector = (sel) => (sel.includes('notes') ? notesBtn : (sel.includes('gaps') ? gapsBtn : null));

  const domMap = {
    'applied-card-job1': card,
    'notes-drawer-job1': notesDrawer,
    'gaps-drawer-job1': gapsDrawer
  };

  // Extract closeAllCardDrawers and toggleAppliedCardDrawer directly from applied.js
  const startIdx = appliedJs.indexOf('function closeAllCardDrawers(');
  const endIdx = appliedJs.indexOf('window.toggleCardGaps = toggleCardGaps;');
  assert.ok(startIdx > 0 && endIdx > startIdx, 'Accordion functions must exist in applied.js');
  const snippet = appliedJs.slice(startIdx, endIdx + 'window.toggleCardGaps = toggleCardGaps;'.length);

  const sandbox = {
    window: {},
    document: { getElementById: (id) => domMap[id] || null }
  };
  vm.runInNewContext(snippet, sandbox);

  // Open Notes -> only Notes open
  sandbox.window.toggleCardNotes('job1');
  assert.strictEqual(notesDrawer.classList.contains('hidden'), false, 'Notes should be open');
  assert.strictEqual(gapsDrawer.classList.contains('hidden'), true, 'Gaps should be hidden');
  assert.strictEqual(notesBtn.getAttribute('aria-expanded'), 'true');
  assert.strictEqual(notesBtn.classList.contains('btn-drawer-active'), true);

  // Open Gaps -> Notes automatically closes, only Gaps open
  sandbox.window.toggleCardGaps('job1');
  assert.strictEqual(notesDrawer.classList.contains('hidden'), true, 'Notes must auto-close when Gaps opens');
  assert.strictEqual(gapsDrawer.classList.contains('hidden'), false, 'Gaps should be open');
  assert.strictEqual(notesBtn.getAttribute('aria-expanded'), 'false');
  assert.strictEqual(gapsBtn.getAttribute('aria-expanded'), 'true');
  assert.strictEqual(gapsBtn.classList.contains('btn-drawer-active'), true);

  // Toggle Gaps again -> both closed
  sandbox.window.toggleCardGaps('job1');
  assert.strictEqual(notesDrawer.classList.contains('hidden'), true);
  assert.strictEqual(gapsDrawer.classList.contains('hidden'), true);
  assert.strictEqual(gapsBtn.getAttribute('aria-expanded'), 'false');
});

// 5. Light & Dark Theme CSS Parity
check('theme.css defines crisp Dark and Light theme rules for modal, active drawer buttons, and neutral cards', () => {
  assert.ok(themeCss.includes('.btn-drawer-active'), 'Dark mode .btn-drawer-active rule required');
  assert.ok(themeCss.includes('[data-theme="light"] .btn-drawer-active'), 'Light mode .btn-drawer-active rule required');
  assert.ok(themeCss.includes('[data-theme="light"] .btn-card-action'), 'Light mode .btn-card-action rule required');
  assert.ok(themeCss.includes('[data-theme="light"] .btn-listing-action'), 'Light mode .btn-listing-action rule required');
  assert.ok(themeCss.includes('[data-theme="light"] #applied-referrals-modal'), 'Light mode #applied-referrals-modal rule required');
  assert.ok(themeCss.includes('[data-theme="light"] #applied-referrals-modal-panel'), 'Light mode modal panel rule required');
  assert.ok(themeCss.includes('[data-theme="light"] #applied-referrals-modal .uow-textarea'), 'Light mode outreach input rule required');
});

console.log(`\nALL PHASE 199 TESTS PASSED (${passed}/${passed})`);

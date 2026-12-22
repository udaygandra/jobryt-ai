/**
 * Phase 183 — UI/UX Declutter & Tabbed Workspace Verification Suite
 * Verifies clean progressive-disclosure tab architectures across:
 *   1. Apply & Tailor Popup (4th Referrals tab, zero bottom bloat on other tabs)
 *   2. #recruiters Outreach Hub (3-tab switcher, non-clipped recipient input, stale-subject clear, spinner, collapsible Add Contact drawer)
 *   3. #custom Instant Job Studio (3-tab Result Card: Match & Skills, Q&A & STAR, Referrals)
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const oppsJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'opportunities.js'), 'utf8');
const recJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'recruiters.js'), 'utf8');
const customJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'custom-tailor.js'), 'utf8');

test('1. Apply & Tailor Popup has dedicated 4th Referrals tab with lazy-mount and zero bottom bloat', () => {
  assert.ok(html.includes('id="pkg-tab-btn-outreach"'), 'Modal must include Referrals tab button');
  assert.ok(html.includes('id="pkg-tab-panel-outreach"'), 'Modal must include Referrals tab panel');
  assert.ok(oppsJs.includes("['overview', 'letter', 'qa', 'outreach']"), 'switchPackageTab must manage all 4 tabs');
  assert.ok(!oppsJs.includes('pkg-modal-outreach-section'), 'Legacy bottom-appended outreach block must be removed');
});

test('2. #recruiters Outreach Hub uses 3-tab switcher, non-clipped recipient input, loading spinner & collapsible Add Contact drawer', () => {
  assert.ok(html.includes('id="rec-subtab-find"') && html.includes('id="rec-subtab-radar"') && html.includes('id="rec-subtab-crm"'));
  assert.ok(html.includes('id="rec-draft-loading"'), 'Drafter must show spinner loading indicator');
  assert.ok(html.includes('id="rec-add-contact-drawer"'), 'Add Contact form must live in a collapsible drawer');
  assert.ok(!html.includes('w-44'), 'Clipped w-44 recipient input must be removed');
  assert.ok(recJs.includes('function switchRecruiterSubTab('), 'recruiters.js must export switchRecruiterSubTab');
  assert.ok(recJs.includes('function toggleAddContactDrawer('), 'recruiters.js must export toggleAddContactDrawer');
  assert.ok(recJs.includes("subjEl.value = '';"), 'Switching outreach mode must immediately clear stale subject');
});

test('3. #custom Instant Job Studio uses clean 3-tab Result Card (Match & Skills, Q&A & STAR, Referrals)', () => {
  assert.ok(customJs.includes('id="cust-res-tab-match"') && customJs.includes('id="cust-res-tab-prep"') && customJs.includes('id="cust-res-tab-referrals"'));
  assert.ok(customJs.includes('function switchCustomResultTab('), 'custom-tailor.js must export switchCustomResultTab');
  assert.ok(customJs.includes('window.renderUnifiedOutreachWidget'), 'Referrals tab in #custom must mount shared unified outreach widget');
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const themeCss = fs.readFileSync(path.join(root, 'public', 'css', 'theme.css'), 'utf8');

test('1. File-Folder Settings tabs have high-contrast separation, 3px top accent, and zero clipped seam on desktop', () => {
  assert.ok(themeCss.includes('overflow: visible;'), 'Desktop tab rail must use overflow: visible so seam bridge is never clipped');
  assert.ok(themeCss.includes('border-top: 3px solid #D9A441 !important;'), 'Dark active tab must stand out with 3px gold top bar');
  assert.ok(themeCss.includes('border-top: 3px solid #D97706 !important;'), 'Light active tab must stand out with 3px amber top bar');
  assert.ok(themeCss.includes('.settings-subtab.active::after'), 'Active tab must have ::after seam bridge');
  assert.ok(themeCss.includes('background-color: #E8ECF2 !important;'), 'Light inactive tabs must have clear recessed contrast');
});

test('2. #view-guide is minimal (4 steps) with zero internal technical jargon', () => {
  const guideStart = html.indexOf('id="view-guide"');
  const mainEnd = html.indexOf('</main>', guideStart);
  assert.ok(guideStart > -1 && mainEnd > guideStart, '#view-guide must exist inside <main>');
  const guideHtml = html.slice(guideStart, mainEnd);

  assert.ok(guideHtml.includes('How Jobryt Works'), '#view-guide must have clean minimal heading');
  assert.ok(guideHtml.includes('Start Quick Tour'), '#view-guide must offer Start Quick Tour');
  assert.ok(guideHtml.includes('Setup Wizard'), '#view-guide must offer Setup Wizard');
  assert.ok(guideHtml.includes('Add Your Resume'));
  assert.ok(guideHtml.includes('Set Preferences & AI Key'));
  assert.ok(guideHtml.includes('Find & Tailor Jobs'));
  assert.ok(guideHtml.includes('Track Applications'));

  // Zero internal implementation secrets or verbose technical explanations
  for (const forbidden of [
    'SQLite',
    'webhook',
    'Node.js cron',
    'regex and LLM parser',
    'multi-board aggregators'
  ]) {
    assert.equal(guideHtml.includes(forbidden), false, `#view-guide must not expose "${forbidden}"`);
  }
});

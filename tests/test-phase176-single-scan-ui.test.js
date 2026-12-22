'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const oppJs = fs.readFileSync(path.join(root, 'public', 'js', 'opportunities.js'), 'utf8');

test('1. Single Live Scan UI: redundant #opp-live-scan-banner removed and #btn-scan-insights auto-hides during active scans', () => {
  assert.equal(html.includes('id="opp-live-scan-banner"'), false, 'Redundant #opp-live-scan-banner must be removed from index.html');
  assert.ok(html.includes('id="global-nav-scan-pill"'), 'Single global live scan strip must remain');
  assert.ok(html.includes('id="btn-scan-insights"'), 'Idle Scan Logs button must remain for viewing past scans');
  assert.ok(oppJs.includes("scanInsightsBtn.classList.toggle('hidden', Boolean(isRunning))"), 'Toolbar Scan Logs button must auto-hide while global scan strip is active');
});

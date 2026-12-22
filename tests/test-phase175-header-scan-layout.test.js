'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const themeCss = fs.readFileSync(path.join(root, 'public', 'css', 'theme.css'), 'utf8');

test('1. #global-nav-scan-pill lives in a dedicated full-width strip below the 1-row nav bar (zero menu overlap)', () => {
  const headerStart = html.indexOf('<header ');
  const headerEnd = html.indexOf('</header>', headerStart);
  assert.ok(headerStart > -1 && headerEnd > headerStart, '<header> must exist');
  const headerHtml = html.slice(headerStart, headerEnd);

  const scanBtnIdx = headerHtml.indexOf('id="btn-scan"');
  const pillIdx = headerHtml.indexOf('id="global-nav-scan-pill"');
  assert.ok(scanBtnIdx > -1 && pillIdx > -1, 'Both #btn-scan and #global-nav-scan-pill must exist in header');
  assert.ok(pillIdx > scanBtnIdx, '#global-nav-scan-pill must render AFTER Zone 3 (#btn-scan) in its own full-width row');

  // Verify all scan-control IDs remain intact
  assert.ok(headerHtml.includes('id="global-nav-scan-text"'));
  assert.ok(headerHtml.includes('id="btn-nav-stop-scan"'));
  assert.ok(headerHtml.includes('w-full border-t'), '#global-nav-scan-pill must be a full-width strip');

  // Light Mode parity
  assert.ok(themeCss.includes('[data-theme="light"] #global-nav-scan-pill'), 'Light mode scan strip must be styled');
});

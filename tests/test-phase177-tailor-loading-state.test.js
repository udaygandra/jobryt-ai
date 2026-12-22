'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const themeCss = fs.readFileSync(path.join(root, 'public', 'css', 'theme.css'), 'utf8');
const oppJs = fs.readFileSync(path.join(root, 'public', 'js', 'opportunities.js'), 'utf8');

test('1. Apply & Tailor persists in-flight loading state across feed re-renders and opens cancellable progress modal', () => {
  // Durable in-flight set checked during card rendering
  assert.ok(oppJs.includes('window._tailoringJobIds.has(String(job.id))'), 'buildJobCardHtml must preserve Tailoring... state across feed re-renders');
  assert.ok(oppJs.includes('window._tailoringJobIds.add(jobKey)'), 'applyToJob must register in-flight jobId');
  assert.ok(oppJs.includes('window._tailoringJobIds.delete(jobKey)'), 'applyToJob finally must clean up in-flight jobId');

  // Re-queries LIVE DOM button instead of detached reference
  assert.ok(oppJs.includes('const liveBtn = document.getElementById(`btn-apply-${jobId}`)'), 'finally must re-query live DOM button');

  // Cancellable AbortController + immediate progress modal
  assert.ok(oppJs.includes('new AbortController()'), 'applyToJob must use AbortController for clean cancellation');
  assert.ok(oppJs.includes('window.cancelActiveTailoring'), 'must expose cancelActiveTailoring handler');
  assert.ok(oppJs.includes("e.name === 'AbortError'"), 'must ignore AbortError cleanly without toast or popup');

  // Modal markup & Light Mode parity
  assert.ok(html.includes('id="tailoring-progress-modal"'), 'index.html must include #tailoring-progress-modal');
  assert.ok(html.includes('id="btn-cancel-tailoring"'), 'Progress modal must include Cancel button');
  assert.ok(themeCss.includes('[data-theme="light"] #tailoring-progress-card'), 'Progress modal must support Light Mode');
});

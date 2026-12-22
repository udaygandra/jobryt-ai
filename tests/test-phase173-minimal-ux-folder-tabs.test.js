'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const themeCss = fs.readFileSync(path.join(root, 'public', 'css', 'theme.css'), 'utf8');
const settingsJs = fs.readFileSync(path.join(root, 'public', 'js', 'settings.js'), 'utf8');
const statusJs = fs.readFileSync(path.join(root, 'public', 'js', 'status.js'), 'utf8');
const tourJs = fs.readFileSync(path.join(root, 'public', 'js', 'tour.js'), 'utf8');

test('1. Settings File-Folder Organizer wraps all 5 panels and preserves every tab ID & handler', () => {
  const folderStart = html.indexOf('id="settings-folder-body"');
  const folderEnd = html.indexOf('<!-- /#settings-folder-body -->');
  assert.ok(folderStart > -1 && folderEnd > folderStart, '#settings-folder-body container must exist');

  const folderSlice = html.slice(folderStart, folderEnd);
  for (const secId of [
    'settings-sec-targeting',
    'settings-sec-boards',
    'settings-sec-automation',
    'settings-sec-ai',
    'settings-sec-hygiene'
  ]) {
    assert.ok(folderSlice.includes(`id="${secId}"`), `${secId} must live inside #settings-folder-body`);
  }

  for (const btnId of [
    'tab-btn-targeting',
    'tab-btn-boards',
    'tab-btn-automation',
    'tab-btn-ai',
    'tab-btn-hygiene'
  ]) {
    assert.ok(html.includes(`id="${btnId}"`), `${btnId} must remain intact for navigation & keyboard support`);
  }

  // Verify seamless active-tab border fusion CSS in both Dark & Light modes
  assert.ok(themeCss.includes('.settings-folder-body'), 'theme.css must style .settings-folder-body');
  assert.ok(themeCss.includes('[data-theme="light"] .settings-folder-body'), 'Light mode folder body must be styled');
  assert.ok(themeCss.includes('.settings-subtab.active::after'), 'Active tab must bridge seam cleanly into folder body');
  assert.ok(themeCss.includes('[data-theme="light"] .settings-subtab.active::after'), 'Light active tab must bridge seam into folder body');
});

test('2. Single top workspace greeting (#main-user-greeting) is XSS-safe and falls back to Job Search Workspace', () => {
  const occurrences = (html.match(/id="main-user-greeting"/g) || []).length;
  assert.equal(occurrences, 1, '#main-user-greeting must appear exactly once in the entire app');

  // Execute updateMainUserGreeting in an isolated VM sandbox to verify behavior & XSS safety
  const fakeEl = { textContent: 'Job Search Workspace' };
  const sandbox = {
    window: {},
    document: { getElementById: (id) => (id === 'main-user-greeting' ? fakeEl : null) },
    console
  };
  vm.runInNewContext(statusJs, sandbox);

  sandbox.window.updateMainUserGreeting('Your Name');
  assert.equal(fakeEl.textContent, 'Job Search Workspace', 'Placeholder "Your Name" must fall back to Job Search Workspace');

  sandbox.window.updateMainUserGreeting('Not Configured');
  assert.equal(fakeEl.textContent, 'Job Search Workspace', 'Placeholder "Not Configured" must fall back to Job Search Workspace');

  sandbox.window.updateMainUserGreeting('John <script>alert(1)</script> Doe');
  assert.equal(fakeEl.textContent, 'Hi, John <script>alert(1)</script> Doe', 'Must use textContent (XSS-safe)');
});

test('3. Internal engineering jargon is hidden from user-facing UI', () => {
  assert.equal(html.includes('RPM Pool Capacity'), false, 'index.html must not expose RPM Pool Capacity');
  assert.equal(html.includes('Google Gemini Multi-Key Pool'), false, 'index.html must not expose Multi-Key Pool jargon');
  assert.equal(html.includes('Fast Daemon'), false, 'index.html must not expose Fast Daemon jargon');
  assert.equal(html.includes('Career Engine'), false, 'index.html must not expose Career Engine subtitle');
  assert.equal(settingsJs.includes('RPM Flagship'), false, 'settings.js must not expose RPM Flagship jargon');
  assert.equal(settingsJs.includes('RPM Lite Capacity'), false, 'settings.js must not expose RPM Lite Capacity jargon');
});

test('4. On-demand ⓘ info popovers and 4-step Spotlight Walkthrough are wired and XSS-safe', () => {
  assert.ok(html.includes('id="btn-start-tour"'), 'Header must include quick tour trigger button');
  assert.ok(html.includes('data-info-tip='), 'Settings must include on-demand ⓘ info popovers');
  assert.ok(html.includes('/js/tour.js'), 'index.html must load /js/tour.js');

  // Verify tour.js never uses innerHTML (strictly XSS-safe DOM textContent)
  assert.equal(/\.innerHTML\s*=/.test(tourJs), false, 'tour.js must never use innerHTML');
  assert.ok(tourJs.includes('isAnyBlockingModalOpen'), 'tour.js must guard against colliding with open modals');
  assert.ok(tourJs.includes("e.key === 'Escape'"), 'tour.js must support Escape dismissal');
  assert.ok(tourJs.includes('window.startAppTour = startAppTour'), 'tour.js must export startAppTour');
});

/**
 * Phase 46 Test Suite: Segmented Pill Rail Navigation, Clean Slate Sub-Menu & Zero-Friction Autosave UX
 */

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

describe('Phase 46: Segmented Pill Rail Navigation, Clean Slate Sub-Menu & Zero-Friction Autosave UX', () => {
  const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  const cssPath = path.join(__dirname, '..', 'public', 'css', 'theme.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  const jsPath = path.join(__dirname, '..', 'public', 'js', 'settings.js');
  const js = fs.readFileSync(jsPath, 'utf8');

  const routesPath = path.join(__dirname, '..', 'src', 'routes', 'settings.js');
  const routes = fs.readFileSync(routesPath, 'utf8');

  describe('1. Score Filter Ascending Ladder', () => {
    test('Opportunities score filter has ALL -> 75%+ Strong -> 85%+ Top in exact ascending ladder', () => {
      const match = html.match(/id="opp-score-filter"[\s\S]*?<\/div>/);
      assert.ok(match, 'Missing #opp-score-filter container');
      const content = match[0];
      assert.match(content, /data-score="all"/, 'Must contain ALL filter');
      assert.match(content, /data-score="75"/, 'Must contain 75%+ Strong filter');
      assert.match(content, /data-score="85"/, 'Must contain 85%+ Top filter');
      assert.doesNotMatch(content, /data-score="60"/, 'Redundant 60% pill must be removed since ALL is already 60%+');

      // Verify order
      const idxAll = content.indexOf('data-score="all"');
      const idx75 = content.indexOf('data-score="75"');
      const idx85 = content.indexOf('data-score="85"');
      assert.ok(idxAll < idx75 && idx75 < idx85, 'Pills must appear in order: ALL -> 75% -> 85%');
    });

    test('Applied score filter has ALL -> 75%+ Strong -> 85%+ Top in exact ascending ladder', () => {
      const match = html.match(/id="applied-score-filter"[\s\S]*?<\/div>/);
      assert.ok(match, 'Missing #applied-score-filter container');
      const content = match[0];
      assert.match(content, /data-applied-score="all"/, 'Must contain ALL filter');
      assert.match(content, /data-applied-score="75"/, 'Must contain 75%+ Strong filter');
      assert.match(content, /data-applied-score="85"/, 'Must contain 85%+ Top filter');
      assert.doesNotMatch(content, /data-applied-score="60"/, 'Redundant 60% pill must be removed');

      // Verify order
      const idxAll = content.indexOf('data-applied-score="all"');
      const idx75 = content.indexOf('data-applied-score="75"');
      const idx85 = content.indexOf('data-applied-score="85"');
      assert.ok(idxAll < idx75 && idx75 < idx85, 'Applied pills must appear in order: ALL -> 75% -> 85%');
    });
  });

  describe('2. Segmented Pill Rail Navigation with 5 Tabs', () => {
    test('Segmented pill rail contains all 5 tabs including Reset', () => {
      const navTagMatch = html.match(/<div[^>]*id="settings-subtabs-nav"[^>]*>|<div[^>]*class="[^"]*bg-\[#111317\][^"]*"[^>]*id="settings-subtabs-nav"[^>]*>/);
      assert.ok(navTagMatch, 'Must find settings-subtabs-nav element');
      assert.match(navTagMatch[0], /role="tablist"/, 'Navigation bar must have role="tablist"');

      // 5 tabs
      const tabs = [
        { id: 'tab-btn-targeting', label: 'What & Where' },
        { id: 'tab-btn-boards', label: 'Job Boards' },
        { id: 'tab-btn-automation', label: 'Schedule' },
        { id: 'tab-btn-ai', label: 'AI Connection' },
        { id: 'tab-btn-hygiene', label: 'Reset' }
      ];

      for (const t of tabs) {
        const btnRegex = new RegExp(`<button[^>]*id="${t.id}"[^>]*>[\\s\\S]*?${t.label}[\\s\\S]*?<\\/button>`);
        assert.match(html, btnRegex, `Missing or misconfigured button for ${t.label}`);
        const tagMatch = html.match(new RegExp(`<button[^>]*id="${t.id}"[^>]*>`));
        assert.ok(tagMatch, `Missing tag for ${t.id}`);
        assert.match(tagMatch[0], /role="tab"/, `${t.id} must have role="tab"`);
      }
    });

    test('All 5 sub-menu sections are tabpanels with matching ARIA bindings', () => {
      assert.match(html, /id="settings-sec-targeting"[^>]*role="tabpanel"[^>]*aria-labelledby="tab-btn-targeting"/, 'Targeting tabpanel');
      assert.match(html, /id="settings-sec-boards"[^>]*role="tabpanel"[^>]*aria-labelledby="tab-btn-boards"/, 'Boards tabpanel');
      assert.match(html, /id="settings-sec-automation"[^>]*role="tabpanel"[^>]*aria-labelledby="tab-btn-automation"/, 'Automation tabpanel');
      assert.match(html, /id="settings-sec-ai"[^>]*role="tabpanel"[^>]*aria-labelledby="tab-btn-ai"/, 'AI tabpanel');
      assert.match(html, /id="settings-sec-hygiene"[^>]*role="tabpanel"[^>]*aria-labelledby="tab-btn-hygiene"/, 'Hygiene Reset tabpanel');
    });
  });

  describe('3. In-Page Reset Sub-Menu with 3 Clear Options', () => {
    test('Reset panel contains all 3 blast-radius reset cards', () => {
      const resetPanel = html.match(/id="settings-sec-hygiene"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<!-- ── TAB 3/);
      assert.ok(resetPanel, 'Missing settings-sec-hygiene container');
      const content = resetPanel[0];

      // Option 1: Clear Opportunities
      assert.match(content, /id="btn-reset-queue"/, 'Missing btn-reset-queue');
      assert.match(content, /Clear Opportunities/, 'Missing Clear Opportunities label');

      // Option 2: Reset Resume & Search
      assert.match(content, /id="btn-reset-resume-opps"/, 'Missing btn-reset-resume-opps');
      assert.match(content, /Reset Resume & Search/, 'Missing Reset Resume & Search label');
      assert.match(content, /Keeps all tracked job applications/, 'Option 2 must clearly state it keeps job applications');

      // Option 3: Wipe All & Start Fresh
      assert.match(content, /id="btn-reset-fresh"/, 'Missing btn-reset-fresh');
      assert.match(content, /Wipe All & Start Fresh/, 'Missing Wipe All & Start Fresh label');
      assert.match(content, /Full factory wipe/, 'Option 3 must state it performs full factory wipe');
    });
  });

  describe('4. Zero-Friction Autosave UX (Removal of Redundant Manual Buttons)', () => {
    test('Settings header has autosave indicator and no manual Save or Scan buttons', () => {
      const settingsHeader = html.match(/id="view-config"[\s\S]*?id="settings-subtabs-nav"/);
      assert.ok(settingsHeader, 'Missing settings header region');
      const headerHtml = settingsHeader[0];

      assert.doesNotMatch(headerHtml, /id="btn-save-settings"/, 'Manual Save Settings button must be removed from header');
      assert.doesNotMatch(headerHtml, /id="btn-run-manual-scan"/, 'Manual Run Manual Scan button must be removed from header');
      assert.match(headerHtml, /id="settings-autosave-indicator"/, 'Autosave indicator must exist');
      assert.match(headerHtml, /id="btn-setup-wizard"/, 'Ghost setup guide link must exist');
    });

    test('Profile header relies on autosave indicator without visible manual Save button', () => {
      const profileHeader = html.match(/id="view-profile"[\s\S]*?id="prof-validation-banner"/);
      assert.ok(profileHeader, 'Missing profile header region');
      const headerHtml = profileHeader[0];

      assert.match(headerHtml, /id="profile-autosave-indicator"/, 'Profile autosave indicator must exist');
      assert.match(headerHtml, /id="btn-upload-resume"/, 'Upload resume button must exist');
      assert.match(headerHtml, /id="btn-view-profile-json"/, 'View/Edit JSON button must exist');
      // If btn-save-profile exists in DOM for script compat, it must be hidden
      if (headerHtml.includes('btn-save-profile')) {
        assert.match(headerHtml, /id="btn-save-profile"[^>]*class="[^"]*hidden[^"]*"/, 'Manual Save Profile button must be hidden');
      }
    });
  });

  describe('5. Backend Reset Route Implementation', () => {
    test('POST /api/settings/reset handles reset_resume_and_opportunities without wiping applications', () => {
      assert.match(routes, /action === 'reset_resume_and_opportunities'/, 'Route must handle reset_resume_and_opportunities');
      assert.match(routes, /jobsDb\.clearPendingJobs/, 'Must clear pending jobs');
      assert.match(routes, /master-profile\.json/, 'Must reset master profile');
      assert.match(routes, /Tracked job applications and API keys were preserved/, 'Response message must confirm preserved applications');
    });

    test('POST /api/settings/reset handles fresh_start with full tracking wipe and API key purge', () => {
      assert.match(routes, /action === 'fresh_start'/, 'Route must handle fresh_start');
      assert.match(routes, /jobsDb\.clearAllTrackingData/, 'Must clear all tracking data');
      assert.match(routes, /apiKeysToWipe/, 'Must wipe API keys from env');
      assert.match(routes, /factoryResetSettings/, 'Must reset settings to factory defaults');
    });
  });

  describe('6. Frontend JavaScript Integration', () => {
    test('settings.js defines 5 subtabs including hygiene in SETTINGS_SECTION_SLUGS', () => {
      assert.match(js, /hygiene:\s*'reset'/, 'SETTINGS_SECTION_SLUGS must include hygiene: reset');
      assert.match(js, /window\.switchSettingsSection\s*=\s*switchSettingsSection/, 'Must export switchSettingsSection');
    });

    test('settings.js executeSettingsReset handles reset_resume_and_opportunities', () => {
      assert.match(js, /action === 'reset_resume_and_opportunities'/, 'Must have confirmation for reset_resume_and_opportunities');
      assert.match(js, /btn-reset-resume-opps/, 'Must map button for reset_resume_and_opportunities');
    });
  });
});

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const settingsHelper = require('../scripts/core/settings-helper');
const { isJobRoleRelevant } = require('../scripts/core/geo-helper');

test('Phase 43 - Score Threshold Locking to 60 Floor', async (t) => {
  await t.test('verifies settings UI contains locked 60+ badge and hidden input', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const content = fs.readFileSync(htmlPath, 'utf8');

    assert.ok(
      content.includes('60+ Qualified'),
      'index.html should display locked 60+ Qualified badge'
    );
    assert.ok(
      content.includes('id="cfg-score" value="60"'),
      'index.html should have locked cfg-score input with value 60'
    );
    assert.ok(
      !content.includes('type="range" id="cfg-score"'),
      'index.html must not contain range slider for cfg-score'
    );
  });

  await t.test('verifies backend settings helper clamps default score to 60', () => {
    const settings = settingsHelper.getSettings();
    assert.strictEqual(
      settings.score_threshold >= 60,
      true,
      'Default score threshold must be >= 60'
    );
  });
});

test('Phase 43 - Opportunities & Applied Filter Tabs Synchronization', async (t) => {
  await t.test('verifies Opportunities has ALL, 85%+ Top, 75%+ Strong, 60%+ Qualified', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const content = fs.readFileSync(htmlPath, 'utf8');

    assert.ok(content.includes('onclick="setScoreFilter(\'all\')" data-score="all"'));
    assert.ok(content.includes('onclick="setScoreFilter(85)" data-score="85"'));
    assert.ok(content.includes('onclick="setScoreFilter(75)" data-score="75"'));
    assert.ok(content.includes('onclick="setScoreFilter(60)" data-score="60"'));
    assert.ok(content.includes('60%+ Qualified'));
  });

  await t.test('verifies Applied has ALL, 85%+ Top, 75%+ Strong, 60%+ Qualified', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const content = fs.readFileSync(htmlPath, 'utf8');

    assert.ok(content.includes('onclick="setAppliedScoreFilter(\'all\')" data-applied-score="all"'));
    assert.ok(content.includes('onclick="setAppliedScoreFilter(85)" data-applied-score="85"'));
    assert.ok(content.includes('onclick="setAppliedScoreFilter(75)" data-applied-score="75"'));
    assert.ok(content.includes('onclick="setAppliedScoreFilter(60)" data-applied-score="60"'));
  });
});

test('Phase 43 - Human-Centric Scheduler & Colored Toggle', async (t) => {
  await t.test('verifies scheduler presets include Daily Morning Sweep, Twice Daily, 3X, and 4H', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const content = fs.readFileSync(htmlPath, 'utf8');

    assert.ok(content.includes('id="sched-card-DAILY"'));
    assert.ok(content.includes('id="sched-card-TWICE"'));
    assert.ok(content.includes('id="sched-card-3X"'));
    assert.ok(content.includes('id="sched-card-4H"'));
    assert.ok(content.includes('Daily Morning Sweep'));
    assert.ok(content.includes('Morning & Evening'));
    assert.ok(content.includes('Workday Pulse (3x)'));
  });

  await t.test('verifies timezone dropdown and conditional config panel exist', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const content = fs.readFileSync(htmlPath, 'utf8');

    assert.ok(content.includes('id="sched-timezone"'));
    assert.ok(content.includes('id="scheduler-config-panel"'));
    assert.ok(content.includes('id="scheduler-disabled-notice"'));
  });
});

test('Phase 43 - In-App LLM Provider API Key Management', async (t) => {
  await t.test('verifies AI Provider key management card and input in index.html', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const content = fs.readFileSync(htmlPath, 'utf8');

    assert.ok(content.includes('id="llm-key-card"'));
    assert.ok(content.includes('id="llm-provider-select"'));
    assert.ok(content.includes('id="llm-api-key-input"'));
    assert.ok(content.includes('id="btn-save-llm-key"'));
  });
});

/**
 * Phase 45 Test Suite: Minimalist Responsive Settings Redesign, Plain Language Simplification & 60% Score Floor Alignment
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');

describe('Phase 45: Minimalist Settings, Plain Language & 60% Score Floor', () => {

  describe('1. 60% Score Floor Bug Elimination & Opportunities Filter', () => {
    const oppJsPath = path.join(__dirname, '..', 'public', 'js', 'opportunities.js');
    const oppJsContent = fs.readFileSync(oppJsPath, 'utf8');

    const nodeLogicPath = path.join(__dirname, '..', 'scripts', 'engine', 'node-logic.js');
    const nodeLogicContent = fs.readFileSync(nodeLogicPath, 'utf8');

    test('opportunities.js should NOT contain hardcoded 65 fallback for score threshold', () => {
      assert.doesNotMatch(oppJsContent, /sData\?\.settings\?\.score_threshold\)\s*\|\|\s*65/, 'Found old buggy 65 fallback');
      assert.doesNotMatch(oppJsContent, /window\.activeScoreThreshold\s*\|\|\s*65/, 'Found activeScoreThreshold || 65');
    });

    test('opportunities.js should extract root score_threshold and default to 60', () => {
      assert.match(oppJsContent, /sData\?\.score_threshold/, 'Must read root sData.score_threshold');
      assert.match(oppJsContent, /window\.activeScoreThreshold\s*=\s*60/, 'Default activeScoreThreshold must be 60');
    });

    test('node-logic.js should align priority level and safety tier to 60 floor', () => {
      assert.match(nodeLogicContent, /overall >= 60 \? 'Medium' : 'Low'/, 'priorityLevel must qualify at >= 60');
      assert.match(nodeLogicContent, /overall >= 60 \? 'Safe Opportunity' : 'Stretch Opportunity'/, 'safetyTier must be Safe at >= 60');
      assert.doesNotMatch(nodeLogicContent, /overall >= 65 \? 'Medium'/, 'No 65 cutoff should remain');
    });
  });

  describe('2. Minimum Match Threshold Card Removal', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const htmlContent = fs.readFileSync(htmlPath, 'utf8');

    test('index.html should NOT contain the redundant Minimum Match Threshold card', () => {
      assert.doesNotMatch(htmlContent, /Minimum Match Threshold/, 'Card title Minimum Match Threshold must be removed');
      assert.doesNotMatch(htmlContent, /Fixed floor for verified opportunities/, 'Card subtitle must be removed');
    });

    test('index.html must still retain hidden input #cfg-score for payload integrity', () => {
      assert.match(htmlContent, /id="cfg-score"\s+value="60"/, 'Hidden input #cfg-score must be retained with value 60');
    });
  });

  describe('3. Minimalist Subtabs Navigation & Responsive CSS', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const htmlContent = fs.readFileSync(htmlPath, 'utf8');

    const cssPath = path.join(__dirname, '..', 'public', 'css', 'theme.css');
    const cssContent = fs.readFileSync(cssPath, 'utf8');

    test('index.html should have clean, minimal subtab labels', () => {
      assert.match(htmlContent, /id="tab-btn-targeting"[\s\S]*?(Roles & Cities|What &amp; Where|What & Where)/, 'Targeting tab label');
      assert.match(htmlContent, /id="tab-btn-boards"[\s\S]*?(Job Sites|Job Boards)/, 'Boards tab label');
      assert.match(htmlContent, /id="tab-btn-automation"[\s\S]*?(Auto Scan|Schedule)/, 'Automation tab label');
      assert.match(htmlContent, /id="tab-btn-ai"[\s\S]*?(AI Key|AI Connection)/, 'AI tab label');
      assert.match(htmlContent, /id="(tab-btn-hygiene|btn-open-reset-modal)"[\s\S]*?Reset/, 'Reset label');
    });

    test('theme.css should provide responsive media queries for .settings-subtab', () => {
      assert.match(cssContent, /@media \(max-width:\s*639px\)/, 'Missing mobile breakpoint in theme.css');
      assert.match(cssContent, /@media \(min-width:\s*640px\) and \(max-width:\s*1023px\)/, 'Missing tablet breakpoint in theme.css');
      assert.match(cssContent, /@media \(min-width:\s*1024px\)/, 'Missing desktop breakpoint in theme.css');
    });
  });

  describe('4. Plain Language Overhaul (Purge Developer Jargon)', () => {
    const htmlPath = path.join(__dirname, '..', 'public', 'index.html');
    const htmlContent = fs.readFileSync(htmlPath, 'utf8');

    test('index.html should not have developer jargon in settings sections', () => {
      assert.doesNotMatch(htmlContent, /Active Job Boards Ingestion/, 'Purge "Active Job Boards Ingestion"');
      assert.doesNotMatch(htmlContent, /Autonomous Background Scanner/, 'Purge "Autonomous Background Scanner"');
      assert.doesNotMatch(htmlContent, /Radial gradient scoring/, 'Purge "Radial gradient scoring"');
      assert.doesNotMatch(htmlContent, /Pipeline Hygiene & Reset Options/, 'Purge "Pipeline Hygiene"');
    });

    test('index.html should have conversational friendly labels', () => {
      assert.match(htmlContent, /Where & What to Search/, 'Must contain Where & What to Search');
      assert.match(htmlContent, /Automatic Search/, 'Must contain Automatic Search');
      assert.match(htmlContent, /AI Connection/, 'Must contain AI Connection');
      assert.match(htmlContent, /Clear & Reset/, 'Must contain Clear & Reset');
    });
  });

  describe('5. Settings API Integration & Score Threshold Persistence', () => {
    let server;
    let baseUrl;
    const settingsHelper = require('../scripts/core/settings-helper');

    before(async () => {
      const app = express();
      app.use(express.json());

      const { router: settingsRouter } = require('../src/routes/settings');
      app.use('/api/settings', settingsRouter);

      server = http.createServer(app);
      await new Promise(resolve => server.listen(0, resolve));
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
      if (server) {
        await new Promise(resolve => server.close(resolve));
      }
    });

    test('GET /api/settings returns score_threshold at root level as 60', async () => {
      const res = await fetch(`${baseUrl}/api/settings`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(typeof data.score_threshold, 'number');
      assert.ok(data.score_threshold >= 60, 'Threshold must be >= 60');
    });

    test('POST /api/settings correctly preserves 60 floor', async () => {
      const res = await fetch(`${baseUrl}/api/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score_threshold: 60 })
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.score_threshold, 60);
    });
  });

});

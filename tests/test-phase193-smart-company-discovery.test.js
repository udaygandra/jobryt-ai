/**
 * Phase 193 Verification Suite — Smart Target Company Discovery (Name, Careers HTML, 1-Click Follow)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');

let passed = 0;
let failed = 0;

function assert(cond, label) {
  if (cond) {
    console.log(`  PASS: ${label}`);
    passed++;
  } else {
    console.error(`  FAIL: ${label}`);
    failed++;
  }
}

async function run() {
  const { extractEmbeddedAtsUrlFromHtml, discoverAtsBoard } = require('../scripts/engine/ats-watchlist-fetcher');

  console.log('--- 1. Embedded ATS Link Extraction from General Careers HTML ---');
  const htmlWorkday = '<a href="https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External">View Open Roles</a>';
  assert(
    extractEmbeddedAtsUrlFromHtml(htmlWorkday) === 'https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External',
    'Extracts embedded Workday board URL from careers HTML'
  );
  const htmlGh = '<iframe src="https://boards.greenhouse.io/shopify"></iframe>';
  assert(
    extractEmbeddedAtsUrlFromHtml(htmlGh) === 'https://boards.greenhouse.io/shopify',
    'Extracts embedded Greenhouse board URL from careers HTML'
  );
  assert(extractEmbeddedAtsUrlFromHtml('<html><body>No ATS links</body></html>') === null, 'Returns null when HTML has no ATS link');

  console.log('--- 2. Live Plain-Name Auto-Discovery (0 LLM Tokens) ---');
  const stripeRes = await discoverAtsBoard('Stripe', { timeoutMs: 8000 });
  assert(stripeRes.found === true && stripeRes.ats === 'greenhouse' && stripeRes.openRolesCount > 10, `Plain name "Stripe" -> Greenhouse (${stripeRes.openRolesCount} roles)`);

  const linearRes = await discoverAtsBoard('Linear', { timeoutMs: 8000 });
  assert(linearRes.found === true && linearRes.ats === 'ashby' && linearRes.openRolesCount > 0, `Plain name "Linear" -> Ashby (${linearRes.openRolesCount} roles)`);

  const unknownRes = await discoverAtsBoard('Medavie Health Services', { timeoutMs: 5000 });
  assert(unknownRes.found === false && typeof unknownRes.findCareersSearchUrl === 'string' && unknownRes.findCareersSearchUrl.includes('myworkdayjobs.com'), 'Workday-only enterprise name returns 1-click findCareersSearchUrl helper');

  console.log('--- 3. Live Express Route & SSRF Protection ---');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p193-'));
  process.env.DATA_DIR = tmpDir;
  for (const k of Object.keys(require.cache)) {
    if (k.includes('settings-helper') || k.includes('common-utils') || k.includes('routes\\settings') || k.includes('routes/settings')) {
      delete require.cache[k];
    }
  }
  const settingsMod = require('../src/routes/settings');
  const app = express();
  app.use(express.json());
  app.use('/api/settings', settingsMod.router || settingsMod);

  const server = await new Promise((resolve) => {
    const s = http.createServer(app);
    s.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const rSsrf = await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'http://127.0.0.1:3000/api/settings' })
    });
    assert(rSsrf.status === 400, 'SSRF localhost query blocked with HTTP 400');

    const rName = await (await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'Stripe' })
    })).json();
    assert(rName.success === true && rName.ats === 'greenhouse', 'POST /api/settings/target-companies/detect resolves plain name "Stripe"');
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log('--- 4. Frontend Contract Checks ---');
  const ROOT = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const customJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'custom-tailor.js'), 'utf8');
  assert(html.includes('id="target-company-url-input" type="text"') && html.includes('id="target-company-helper"'), 'Settings input accepts company name or URL with Workday finder helper');
  assert(customJs.includes('function followCompanyFromCustom'), '#custom exposes 1-click + Follow Company button');

  console.log(`\nPhase 193 Summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

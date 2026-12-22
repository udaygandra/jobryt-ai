/**
 * Phase 194 Verification Suite — Live ATS Board Reachability & Input/Duplicate Validation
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
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p194-'));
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
    console.log('--- 1. Input & Scheme Validation ---');
    const rEmpty = await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: '' })
    });
    assert(rEmpty.status === 400, 'Rejects empty query (400)');

    const rShort = await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'a' })
    });
    assert(rShort.status === 400, 'Rejects 1-char query (400)');

    const rXss = await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'javascript:alert(1)' })
    });
    assert(rXss.status === 400, 'Blocks javascript: scheme (400)');

    const rSsrf = await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'http://127.0.0.1:3000' })
    });
    assert(rSsrf.status === 400, 'Blocks SSRF localhost URL (400)');

    console.log('--- 2. Live Board Reachability (Valid vs. Dead/Typo Boards) ---');
    const rMedavie = await (await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External' })
    })).json();
    assert(rMedavie.success === true && rMedavie.verified === true && rMedavie.openRolesCount > 0, `Live Medavie Workday verified (${rMedavie.openRolesCount} open roles)`);

    const rDeadGh = await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'https://boards.greenhouse.io/nonexistent_qa_board_99999' })
    });
    assert(rDeadGh.status === 400, 'Rejects dead/typo Greenhouse URL with HTTP 400');

    const rDeadWd = await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'https://medaviehs.wd10.myworkdayjobs.com/en-US/Wrong_Portal_999' })
    });
    assert(rDeadWd.status === 400, 'Rejects dead/typo Workday portal with HTTP 400');

    console.log('--- 3. Duplicate Detection (alreadyFollowed) ---');
    await fetch(`${baseUrl}/api/settings`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_companies: [{ company: 'Medavie', url: 'https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External', ats: 'workday' }] })
    });
    const rDup = await (await fetch(`${baseUrl}/api/settings/target-companies/detect`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: 'https://medaviehs.wd10.myworkdayjobs.com/en-US/Medavie_External/job/Some-Role_R-123' })
    })).json();
    assert(rDup.success === true && rDup.alreadyFollowed === true, 'Flags alreadyFollowed=true when same ATS portal is added again');
  } finally {
    server.close();
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }

  console.log(`\nPhase 194 Summary: ${passed} passed, ${failed} failed`);
  process.exit(failed > 0 ? 1 : 0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

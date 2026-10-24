import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Plan 73.3: Single-step modal UX and interactive confirmation validation', async (t) => {
  await t.test('index.html contains unified authority badge, 4-tab switch, and sticky action footer', () => {
    const indexPath = path.join(process.cwd(), 'public', 'index.html');
    const html = fs.readFileSync(indexPath, 'utf-8');

    // 1. Unified Authority Header Badge
    assert.ok(html.includes('id="pkg-modal-unified-badge"'), 'Must have unified badge container');
    assert.ok(html.includes('id="pkg-modal-unified-score"'), 'Must have unified score display');
    assert.ok(html.includes('id="pkg-modal-unified-ceiling"'), 'Must have unified ceiling display');

    // 2. Clean 4-Tab Switch
    assert.ok(html.includes('id="pkg-tab-btn-overview"'), 'Must have Overview & Resume tab button');
    assert.ok(html.includes('id="pkg-tab-btn-boost"'), 'Must have Boost Your Match tab button');
    assert.ok(html.includes('id="pkg-tab-btn-letter"'), 'Must have Cover Letter tab button');
    assert.ok(html.includes('id="pkg-tab-btn-ats"'), 'Must have ATS Breakdown tab button');

    // 3. 4 Corresponding Panels
    assert.ok(html.includes('id="pkg-tab-panel-overview"'), 'Must have Overview panel');
    assert.ok(html.includes('id="pkg-tab-panel-boost"'), 'Must have Boost panel');
    assert.ok(html.includes('id="pkg-tab-panel-letter"'), 'Must have Cover Letter panel');
    assert.ok(html.includes('id="pkg-tab-panel-ats"'), 'Must have ATS Breakdown panel');

    // 4. Sticky Action Footer
    assert.ok(html.includes('id="btn-modal-dl-docx"'), 'Must have sticky docx download button');
    assert.ok(html.includes('id="btn-modal-dl-pdf"'), 'Must have sticky pdf download button');
    assert.ok(html.includes('id="btn-pkg-not-ready"'), 'Must have Review Later button');
    assert.ok(html.includes('id="btn-pkg-submit"'), 'Must have Submit & Apply button');
  });

  await t.test('opportunities.js defines clean unpacking, tab switching, and live re-tailoring confirmation', () => {
    const oppsPath = path.join(process.cwd(), 'public', 'js', 'opportunities.js');
    const js = fs.readFileSync(oppsPath, 'utf-8');

    // extractCleanSkillString helper exists
    assert.ok(js.includes('function extractCleanSkillString'), 'Must define extractCleanSkillString');

    // Tab switching handles 4 tabs and aliases 'fit' to 'overview'
    assert.ok(js.includes("window.switchPackageTab = function(tabName)"), 'Must define switchPackageTab');
    assert.ok(js.includes("if (tabName === 'fit') tabName = 'overview'"), 'Must alias fit to overview');

    // Direct download helpers
    assert.ok(js.includes("window.downloadModalDocx = function()"), 'Must define downloadModalDocx');
    assert.ok(js.includes("window.downloadModalPdf = function()"), 'Must define downloadModalPdf');

    // Interactive re-tailoring confirmation
    assert.ok(js.includes("window.confirmModalSkill = async function"), 'Must define async confirmModalSkill');
    assert.ok(js.includes("forceReTailor: true"), 'confirmModalSkill must call apply with forceReTailor');
    assert.ok(js.includes("confirmedSkill: skillName"), 'confirmModalSkill must pass confirmedSkill');
  });
});

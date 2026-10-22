const { test, describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

describe('Phase 61 - Apply & Tailor PDF Modal Popup & Client Pipeline Resiliency', () => {

  it('1. Client Scripts Syntax Integrity: public/js/applied.js and all client scripts pass syntax check', () => {
    const jsFiles = ['applied.js', 'opportunities.js', 'settings.js', 'app.js', 'custom-tailor.js'];
    for (const file of jsFiles) {
      const filePath = path.join(process.cwd(), 'public', 'js', file);
      assert(fs.existsSync(filePath), `${file} must exist`);
      
      // Execute node --check
      assert.doesNotThrow(() => {
        execSync(`node --check "${filePath}"`, { stdio: 'pipe' });
      }, `${file} must pass node --check syntax verification with 0 errors`);
    }
  });

  it('2. Opportunity Actions Resiliency: applyToJob restores button HTML in finally block', () => {
    const oppPath = path.join(process.cwd(), 'public', 'js', 'opportunities.js');
    const content = fs.readFileSync(oppPath, 'utf8');

    // Button restoration in finally block
    assert(content.includes('if (originalHtml) btn.innerHTML = originalHtml;'), 'applyToJob must restore originalHtml in finally block');
    
    // Modal explicit flex toggling
    assert(content.includes("modal.classList.add('flex');"), 'showApplicationPrompt must add flex class when unhiding');
    assert(content.includes("modal.classList.remove('flex');"), 'closePackageModal must remove flex class when hiding');

    // Safe guarded calls
    assert(content.includes("typeof loadAppliedJobs === 'function'"), 'Must guard loadAppliedJobs with typeof check');
    assert(content.includes("typeof loadStatus === 'function'"), 'Must guard loadStatus with typeof check');
  });

  it('3. Modal Markup Specificity: applied-confirm-modal initial class does not collide hidden with flex', () => {
    const indexPath = path.join(process.cwd(), 'public', 'index.html');
    const html = fs.readFileSync(indexPath, 'utf8');

    assert(html.includes('id="applied-confirm-modal"'), 'applied-confirm-modal must exist in index.html');
    
    // Extract the element tag
    const match = html.match(/<div[^>]*id="applied-confirm-modal"[^>]*>/);
    assert(match, 'applied-confirm-modal tag must match');
    const tag = match[0];
    
    assert(tag.includes('hidden'), 'applied-confirm-modal must be initially hidden');
    // Ensure flex is not statically declared alongside hidden to avoid CSS precedence ambiguity
    const classAttr = (tag.match(/class="([^"]+)"/) || [])[1] || '';
    const classes = classAttr.split(/\s+/);
    assert(classes.includes('hidden'), 'Classes must contain hidden');
    assert(!classes.includes('flex'), 'Classes must NOT statically include flex while hidden');
  });

  it('4. Settings Telegram Status Guard: avoids JSON parse crashes on 404 HTML responses', () => {
    const settingsPath = path.join(process.cwd(), 'public', 'js', 'settings.js');
    const content = fs.readFileSync(settingsPath, 'utf8');

    assert(content.includes("const res = await fetch('/api/telegram/status');"), 'Must fetch telegram status');
    assert(content.includes('if (!res.ok) return;'), 'Must check res.ok before parsing JSON in loadTelegramStatus');
  });

  it('5. Backend /api/jobs/apply Integration: produces full package required for modal popup', async () => {
    const jobsDb = require('../scripts/core/jobs-db');
    const { getMasterProfile } = require('../src/routes/profile');
    const { tailorJobApplication } = require('../scripts/engine/tailor-engine');

    const pendingJobs = jobsDb.getPendingJobs();
    assert(pendingJobs.length > 0, 'Must have pending jobs to test tailoring');

    const testJob = pendingJobs[0];
    const profile = getMasterProfile();

    const result = await tailorJobApplication(testJob, profile, 'Professional & Direct', { persist: false });

    assert(result, 'tailorJobApplication must return appliedRecord');
    assert(result.pdf_filename, 'Result must contain pdf_filename for resume attachment chip');
    assert(result.cover_letter, 'Result must contain cover_letter');
    assert(result.tailored_summary, 'Result must contain tailored_summary');
    assert(Array.isArray(result.key_matching_strengths), 'Result must contain key_matching_strengths');
    assert(Array.isArray(result.interview_talking_points), 'Result must contain interview_talking_points');
  });
});

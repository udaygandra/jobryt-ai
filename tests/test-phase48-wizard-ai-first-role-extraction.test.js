const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

describe('Phase 48: Setup Wizard AI-First Flow Reordering & Dynamic Resume Role Extraction', () => {
  const indexPath = path.join(__dirname, '..', 'public', 'index.html');
  const guideJsPath = path.join(__dirname, '..', 'public', 'js', 'guide.js');
  const marketRolePath = path.join(__dirname, '..', 'scripts', 'engine', 'market-role-discovery.js');

  const html = fs.readFileSync(indexPath, 'utf8');
  const guideJs = fs.readFileSync(guideJsPath, 'utf8');
  const { discoverMarketRoles } = require(marketRolePath);

  test('Item 1: Wizard panels in index.html are reordered into 5-step AI-First architecture', () => {
    // Check panel ordering in HTML
    const step1Idx = html.indexOf('id="wizard-step-1"');
    const step2Idx = html.indexOf('id="wizard-step-2"');
    const step3Idx = html.indexOf('id="wizard-step-3"');
    const step4Idx = html.indexOf('id="wizard-step-4"');
    const step5Idx = html.indexOf('id="wizard-step-5"');

    assert.ok(step1Idx !== -1, 'wizard-step-1 must exist');
    assert.ok(step2Idx !== -1, 'wizard-step-2 must exist');
    assert.ok(step3Idx !== -1, 'wizard-step-3 must exist');
    assert.ok(step4Idx !== -1, 'wizard-step-4 must exist');
    assert.ok(step5Idx !== -1, 'wizard-step-5 must exist');

    assert.ok(step1Idx < step2Idx, 'wizard-step-1 must precede wizard-step-2');
    assert.ok(step2Idx < step3Idx, 'wizard-step-2 must precede wizard-step-3');
    assert.ok(step3Idx < step4Idx, 'wizard-step-3 must precede wizard-step-4');
    assert.ok(step4Idx < step5Idx, 'wizard-step-4 must precede wizard-step-5');

    // Step 1 must be AI Engine Connection
    const step1Chunk = html.slice(step1Idx, step2Idx);
    assert.match(step1Chunk, /Connect Your AI Scoring Engine/, 'Step 1 must be Connect Your AI Scoring Engine');
    assert.match(step1Chunk, /id="wizard-llm-provider"/, 'Step 1 must contain AI provider select');
    assert.match(step1Chunk, /id="wizard-llm-key-input"/, 'Step 1 must contain API key input');
    assert.match(step1Chunk, /id="wizard-btn-verify-key"/, 'Step 1 must contain Test & Connect Key button');
    assert.match(step1Chunk, /Skip for now/, 'Step 1 must have 1-click Skip for now button');

    // Step 2 must be Resume Baseline Upload
    const step2Chunk = html.slice(step2Idx, step3Idx);
    assert.match(step2Chunk, /Provide Your Resume Baseline/, 'Step 2 must be Provide Your Resume Baseline');
    assert.match(step2Chunk, /id="wizard-btn-upload"/, 'Step 2 must contain resume upload button');
    assert.match(step2Chunk, /id="wizard-resume-status"/, 'Step 2 must contain resume status text');

    // Step 3 must be Target Roles & Locations
    const step3Chunk = html.slice(step3Idx, step4Idx);
    assert.match(step3Chunk, /Target Roles & Locations/, 'Step 3 must be Target Roles & Locations');
    assert.match(step3Chunk, /id="wizard-roles-container"/, 'Step 3 must contain wizard-roles-container');
    assert.match(step3Chunk, /id="wizard-country-select"/, 'Step 3 must contain wizard-country-select');
    assert.match(step3Chunk, /id="wizard-locations-container"/, 'Step 3 must contain wizard-locations-container');

    // Step 4 must be Scan Schedule
    const step4Chunk = html.slice(step4Idx, step5Idx);
    assert.match(step4Chunk, /Choose How Often to Search for Jobs/, 'Step 4 must be Scan Schedule');
    assert.match(step4Chunk, /id="wizard-preset-DAILY"/, 'Step 4 must contain DAILY preset');
    assert.match(step4Chunk, /id="wizard-preset-TWICE"/, 'Step 4 must contain TWICE preset');
    assert.match(step4Chunk, /id="wizard-preset-3X"/, 'Step 4 must contain 3X preset');
    assert.match(step4Chunk, /id="wizard-preset-5X"/, 'Step 4 must contain 5X preset');
    assert.match(step4Chunk, /id="wizard-preset-4H"/, 'Step 4 must contain 4H preset');

    // Step 5 must be Review & Finish
    const step5Chunk = html.slice(step5Idx, step5Idx + 2000);
    assert.match(step5Chunk, /Step 5: You're All Set!/, 'Step 5 must be summary & finish');
    assert.match(step5Chunk, /id="wizard-summary-roles"/, 'Step 5 must contain summary roles');
    assert.match(step5Chunk, /id="wizard-summary-locations"/, 'Step 5 must contain summary locations');
    assert.match(step5Chunk, /id="wizard-summary-ai"/, 'Step 5 must contain summary AI');
    assert.match(step5Chunk, /id="wizard-summary-schedule"/, 'Step 5 must contain summary schedule');
  });

  test('Item 2: Wizard client logic in public/js/guide.js aligns with AI-First sequence', () => {
    // stepTitles order
    assert.match(guideJs, /stepTitles\s*=\s*\[\s*['"]Connect Your AI Scoring Engine['"],\s*['"]Provide Your Resume Baseline['"],\s*['"]Target Roles & Locations['"],\s*['"]Automated Scan Schedule['"],\s*['"]Review & Start Finding Jobs['"]\s*\]/, 'guide.js stepTitles must follow exact 5-step AI-First order');

    // isWizardParsingResume guard checks stepNum > 2
    assert.match(guideJs, /if\s*\(isWizardParsingResume\s*&&\s*stepNum\s*>\s*2\)/, 'isWizardParsingResume guard must allow Step 2 while blocking Step 3+ during parse');

    // On resume-parse-complete, hydrations update wizardRolesList
    assert.match(guideJs, /wizardRolesList\s*=\s*\[\.\.\.roles\]/, 'guide.js must hydrate wizardRolesList upon parse complete');
  });

  test('Item 3: Genuine candidate experience titles are preserved without synthetic filler injection', () => {
    const candidateProfile = {
      role: 'Staff Data Analyst',
      experience: [
        { role: 'Data Analyst II', company: 'Telus' },
        { role: 'Business Intelligence Developer', company: 'Scotiabank' },
        { role: 'Analytics Specialist', company: 'BMO' }
      ],
      skills: ['SQL', 'Power BI', 'Tableau', 'Python', 'ETL']
    };

    const discovered = discoverMarketRoles([], candidateProfile);
    assert.ok(Array.isArray(discovered));
    assert.ok(discovered.includes('Data Analyst II') || discovered.includes('Data Analyst'));
    assert.ok(discovered.includes('Business Intelligence Developer'));
    assert.ok(discovered.includes('Analytics Specialist'));
    // Must respect candidate's authentic roles without exceeding 10
    assert.ok(discovered.length <= 10);
  });
});

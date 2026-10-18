const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('Phase 47 - Settings Nav UX, Segmented Pill Isolation, Responsive Layout & Setup Wizard AI Key', async (t) => {
  const htmlPath = path.resolve(__dirname, '../public/index.html');
  const cssPath = path.resolve(__dirname, '../public/css/theme.css');
  const settingsJsPath = path.resolve(__dirname, '../public/js/settings.js');
  const guideJsPath = path.resolve(__dirname, '../public/js/guide.js');

  const html = fs.readFileSync(htmlPath, 'utf8');
  const css = fs.readFileSync(cssPath, 'utf8');
  const settingsJs = fs.readFileSync(settingsJsPath, 'utf8');
  const guideJs = fs.readFileSync(guideJsPath, 'utf8');

  await t.test('Item 1: Pill Active State Fix & Rebranding (Job & Location)', () => {
    // 1. Tab renamed to Job & Location
    assert.match(html, /id="tab-btn-targeting"[^>]*>[\s\S]*?Job & Location/, 'Tab button should display "Job & Location"');
    
    // 2. No hardcoded inline active border or ring classes on #tab-btn-targeting
    const targetingMatch = html.match(/id="tab-btn-targeting"[^>]*class="([^"]+)"/);
    assert.ok(targetingMatch, 'tab-btn-targeting class must exist');
    const classes = targetingMatch[1];
    assert.ok(!classes.includes('ring-1'), 'Inline active ring class ring-1 must not be hardcoded');
    assert.ok(!classes.includes('border-[#D9A441]'), 'Inline active border-[#D9A441] must not be hardcoded');

    // 3. CSS isolation for non-active subtabs
    assert.match(css, /\.settings-subtab:not\(\.active\)\s*\{[\s\S]*?border-color:\s*transparent\s*!important/, 'theme.css must enforce transparent border on non-active subtabs');
    assert.match(css, /\[data-theme="light"\]\s*\.settings-subtab:not\(\.active\)\s*\{[\s\S]*?border-color:\s*transparent\s*!important/, 'light mode must enforce transparent border on non-active subtabs');

    // 4. settings.js supports job-location slug and backwards compatibility
    assert.match(settingsJs, /targeting:\s*'job-location'/, 'SETTINGS_SECTION_SLUGS must map targeting to job-location');
    assert.match(settingsJs, /what-where/, 'getSettingsSectionFromHash must provide backwards compatibility for what-where');
  });

  await t.test('Item 2: Top Nav Dropdown & Mobile Drawer Settings Sub-Menus Expansion', () => {
    // 1. Desktop dropdown contains all 5 submenus
    const dropdownMatch = html.match(/id="dropdown-menu-settings"[\s\S]*?<\/div>\s*<\/div>/);
    assert.ok(dropdownMatch, 'dropdown-menu-settings must exist in HTML');
    const dropdownHtml = dropdownMatch[0];
    assert.match(dropdownHtml, /navigateToSettingsSubmenu\('targeting'\)/, 'Desktop dropdown must have Job & Location');
    assert.match(dropdownHtml, /navigateToSettingsSubmenu\('boards'\)/, 'Desktop dropdown must have Job Boards');
    assert.match(dropdownHtml, /navigateToSettingsSubmenu\('automation'\)/, 'Desktop dropdown must have Schedule');
    assert.match(dropdownHtml, /navigateToSettingsSubmenu\('ai'\)/, 'Desktop dropdown must have AI Connection');
    assert.match(dropdownHtml, /navigateToSettingsSubmenu\('hygiene'\)/, 'Desktop dropdown must have Reset & Clean Slate');

    // 2. Mobile drawer contains all 5 submenus
    assert.match(html, /id="side-tab-targeting"/, 'Mobile drawer must have side-tab-targeting');
    assert.match(html, /id="side-tab-boards"/, 'Mobile drawer must have side-tab-boards');
    assert.match(html, /id="side-tab-automation"/, 'Mobile drawer must have side-tab-automation');
    assert.match(html, /id="side-tab-ai"/, 'Mobile drawer must have side-tab-ai');
    assert.match(html, /id="side-tab-hygiene"/, 'Mobile drawer must have side-tab-hygiene');
    assert.match(html, /onclick="navigateToSettingsSubmenu\('targeting'\)"/, 'Mobile drawer must link targeting');
    assert.match(html, /onclick="navigateToSettingsSubmenu\('boards'\)"/, 'Mobile drawer must link boards');
    assert.match(html, /onclick="navigateToSettingsSubmenu\('automation'\)"/, 'Mobile drawer must link schedule');
    assert.match(html, /onclick="navigateToSettingsSubmenu\('ai'\)"/, 'Mobile drawer must link ai');
    assert.match(html, /onclick="navigateToSettingsSubmenu\('hygiene'\)"/, 'Mobile drawer must link hygiene');

    // 3. navigateToSettingsSubmenu helper exported on window
    assert.match(settingsJs, /function navigateToSettingsSubmenu\(sectionId\)/, 'navigateToSettingsSubmenu must be defined');
    assert.match(settingsJs, /window\.navigateToSettingsSubmenu\s*=\s*navigateToSettingsSubmenu/, 'navigateToSettingsSubmenu must be exported');
  });

  await t.test('Item 3: Mobile & Tablet Settings UX Polish', () => {
    // Segmented pill rail has responsive scroll and touch handling
    assert.match(css, /#settings-subtabs-nav\s*\{[\s\S]*?overflow-x:\s*auto/, 'Subtabs nav must have horizontal overflow scrolling');
    assert.match(css, /@media\s*\(max-width:\s*639px\)\s*\{[\s\S]*?\.settings-subtab\s*\{[\s\S]*?min-height:\s*38px/, 'Mobile touch target must have min-height 38px');
  });

  await t.test('Item 4: Setup Wizard Viewport Height Containment & Sticky Footer', () => {
    // 1. Modal card has flex flex-col and max-h-[90vh] with overflow-hidden
    assert.match(html, /id="welcome-wizard-modal"[\s\S]*?max-w-2xl[^>]*flex flex-col[^>]*max-h-\[90vh\][^>]*overflow-hidden/, 'Wizard modal card must be max-h-[90vh] with flex flex-col and overflow-hidden');

    // 2. Modal body has overflow-y-auto flex-1
    assert.match(html, /class="overflow-y-auto flex-1[^"]*space-y-4"/, 'Wizard step body must be scrollable with overflow-y-auto flex-1');

    // 3. Modal footer is pinned with sticky bottom-0 shrink-0
    assert.match(html, /class="[^"]*border-t[^"]*sticky bottom-0[^"]*z-10"/, 'Wizard bottom navigation footer must be pinned with sticky bottom-0');

    // 4. Action buttons exist
    assert.match(html, /id="wizard-btn-prev"/, 'Previous button must exist');
    assert.match(html, /id="wizard-btn-next"/, 'Next button must exist');
    assert.match(html, /id="wizard-btn-finish"/, 'Finish button must exist');
    assert.match(html, /skipWelcomeWizard\(\)/, 'Skip button must call skipWelcomeWizard');
  });

  await t.test('Item 5: AI Key Connection in Setup Wizard', () => {
    // 1. HTML has wizard-step-3 for AI connection
    assert.match(html, /id="wizard-step-3"/, 'wizard-step-3 must exist');
    assert.match(html, /id="wizard-llm-provider"/, 'wizard-llm-provider selector must exist');
    assert.match(html, /id="wizard-llm-key-input"/, 'wizard-llm-key-input must exist');
    assert.match(html, /id="wizard-btn-verify-key"/, 'wizard-btn-verify-key button must exist');
    assert.match(html, /id="wizard-ai-status-badge"/, 'wizard-ai-status-badge must exist');
    assert.match(html, /id="wizard-ai-feedback"/, 'wizard-ai-feedback container must exist');

    // 2. guide.js handles 5 total wizard steps (20% step increments)
    assert.match(guideJs, /const pct = Math\.round\(\(stepNum \/ 5\) \* 100\);/, 'Wizard progress must calculate based on 5 steps');
    assert.match(guideJs, /Step \${stepNum} of 5:/, 'Indicator text must show Step X of 5');
    assert.match(guideJs, /for \(let i = 1; i <= 5; i\+\+\)/, 'Must iterate 5 steps');

    // 3. AI handlers defined and exported in guide.js
    assert.match(guideJs, /function verifyWizardAiKey\(\)/, 'verifyWizardAiKey function must be defined');
    assert.match(guideJs, /function onWizardLlmProviderChange\(\)/, 'onWizardLlmProviderChange function must be defined');
    assert.match(guideJs, /function toggleWizardLlmKeyVisibility\(\)/, 'toggleWizardLlmKeyVisibility function must be defined');
    assert.match(guideJs, /window\.verifyWizardAiKey\s*=\s*verifyWizardAiKey/, 'verifyWizardAiKey must be exported');
    assert.match(guideJs, /window\.onWizardLlmProviderChange\s*=\s*onWizardLlmProviderChange/, 'onWizardLlmProviderChange must be exported');
  });

  await t.test('Item 6: Scheduler Parity Across Wizard & Settings', () => {
    // 1. Wizard presets match Settings presets
    assert.match(html, /id="wizard-preset-DAILY"/, 'wizard-preset-DAILY button must exist');
    assert.match(html, /id="wizard-preset-TWICE"/, 'wizard-preset-TWICE button must exist');
    assert.match(html, /id="wizard-preset-3X"/, 'wizard-preset-3X button must exist');
    assert.match(html, /id="wizard-preset-5X"/, 'wizard-preset-5X button must exist');
    assert.match(html, /id="wizard-preset-4H"/, 'wizard-preset-4H button must exist');

    // 2. guide.js selectWizardSchedulePreset uses standard presets
    assert.match(guideJs, /const presets = \['DAILY', 'TWICE', '3X', '5X', '4H'\];/, 'guide.js must use DAILY, TWICE, 3X, 5X, 4H');

    // 3. finishWelcomeWizard calls selectSchedulerPreset with wizardSchedulePreset
    assert.match(guideJs, /selectSchedulerPreset\(wizardSchedulePreset\)/, 'finishWelcomeWizard must invoke selectSchedulerPreset with standard preset');
  });
});

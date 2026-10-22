const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

console.log('--- RUNNING PHASE 57 VERIFICATION SUITE ---');

// Test 1: DOM Deduplication in public/index.html
const html = fs.readFileSync('public/index.html', 'utf8');
assert(html.includes('id="global-setup-banner"'), 'global-setup-banner must exist in index.html');
assert(html.includes('id="global-setup-missing-text"'), 'global-setup-missing-text must exist in index.html');
assert(!html.includes('id="settings-setup-banner"'), 'settings-setup-banner must be removed to prevent duplicate banners');
console.log('PASS: Test 1 - Single setup banner in public/index.html (no duplicate settings-setup-banner)');

// Test 2: Dynamic Missing Requirements Itemization
const settingsJs = fs.readFileSync('public/js/settings.js', 'utf8');
assert(settingsJs.includes('getMissingSetupRequirements'), 'settings.js must define getMissingSetupRequirements');

function createTestSandbox(initialState = {}) {
  const globalBannerClasses = new Set(['hidden']);
  const freshBannerClasses = new Set(['hidden']);
  const missingTextObj = { textContent: '' };

  const globalBannerMock = {
    classes: globalBannerClasses,
    classList: {
      add(c) { globalBannerClasses.add(c); },
      remove(c) { globalBannerClasses.delete(c); },
      toggle(c, b) { if (b) globalBannerClasses.add(c); else globalBannerClasses.delete(c); },
      contains(c) { return globalBannerClasses.has(c); }
    }
  };

  const freshBannerMock = {
    classes: freshBannerClasses,
    classList: {
      add(c) { freshBannerClasses.add(c); },
      remove(c) { freshBannerClasses.delete(c); },
      toggle(c, b) { if (b) freshBannerClasses.add(c); else freshBannerClasses.delete(c); },
      contains(c) { return freshBannerClasses.has(c); }
    },
    scrollIntoView: () => {}
  };

  const sandbox = {
    console,
    document: {
      getElementById: (id) => {
        if (id === 'global-setup-banner') return globalBannerMock;
        if (id === 'global-setup-missing-text') return missingTextObj;
        if (id === 'fresh-start-banner') return freshBannerMock;
        if (id === 'cfg-scope') return { value: initialState.country_scope !== undefined ? initialState.country_scope : 'CA' };
        if (id === 'metric-model') return { innerText: initialState.metricModel || '' };
        return null;
      },
      querySelectorAll: () => [],
      addEventListener: () => {}
    },
    window: {
      addEventListener: () => {},
      targetRolesList: initialState.targetRolesList || [],
      targetLocationsList: initialState.targetLocationsList || [],
      currentSettings: initialState.currentSettings || {
        target_roles: initialState.targetRolesList || [],
        target_locations: initialState.targetLocationsList || [],
        country_scope: initialState.country_scope !== undefined ? initialState.country_scope : 'CA'
      },
      currentStatus: initialState.currentStatus || {
        llm: { hasKey: false }
      },
      currentEnv: initialState.currentEnv || {}
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(settingsJs, sandbox);
  return { sandbox, globalBannerMock, freshBannerMock, missingTextObj };
}

// Case 2A: All fields missing
{
  const { sandbox, globalBannerMock, missingTextObj } = createTestSandbox({
    targetRolesList: [],
    targetLocationsList: [],
    country_scope: '',
    currentStatus: { llm: { hasKey: false } }
  });

  sandbox.window.updateSettingsTabBadges();
  const missing = Array.from(sandbox.window.getMissingSetupRequirements());
  assert.deepStrictEqual(missing, ['job titles', 'target locations', 'country scope', 'AI API key']);
  assert.strictEqual(sandbox.window.isSetupIncomplete(), true);
  assert.strictEqual(globalBannerMock.classList.contains('hidden'), false, 'Banner must be visible');
  assert.strictEqual(
    missingTextObj.textContent,
    'Finish setup to start getting matches. Missing: job titles, target locations, country scope, AI API key.'
  );
  console.log('PASS: Test 2A - Itemizes all missing fields when nothing is configured');
}

// Case 2B: Only AI API key missing
{
  const { sandbox, globalBannerMock, missingTextObj } = createTestSandbox({
    targetRolesList: ['Software Engineer'],
    targetLocationsList: ['Toronto, ON, Canada'],
    country_scope: 'CA',
    currentStatus: { llm: { hasKey: false } }
  });

  sandbox.window.updateSettingsTabBadges();
  const missing = Array.from(sandbox.window.getMissingSetupRequirements());
  assert.deepStrictEqual(missing, ['AI API key']);
  assert.strictEqual(sandbox.window.isSetupIncomplete(), true);
  assert.strictEqual(globalBannerMock.classList.contains('hidden'), false);
  assert.strictEqual(
    missingTextObj.textContent,
    'Finish setup to start getting matches. Missing: AI API key.'
  );
  console.log('PASS: Test 2B - Itemizes only AI API key when roles and locations are configured');
}

// Case 2C: Only job titles missing
{
  const { sandbox, globalBannerMock, missingTextObj } = createTestSandbox({
    targetRolesList: [],
    targetLocationsList: ['Toronto, ON, Canada'],
    country_scope: 'CA',
    currentStatus: { llm: { hasKey: true, model: 'gemini-3.8-flash' } }
  });

  sandbox.window.updateSettingsTabBadges();
  const missing = Array.from(sandbox.window.getMissingSetupRequirements());
  assert.deepStrictEqual(missing, ['job titles']);
  assert.strictEqual(sandbox.window.isSetupIncomplete(), true);
  assert.strictEqual(globalBannerMock.classList.contains('hidden'), false);
  assert.strictEqual(
    missingTextObj.textContent,
    'Finish setup to start getting matches. Missing: job titles.'
  );
  console.log('PASS: Test 2C - Itemizes only job titles when locations and AI key are provided');
}

// Case 2D: All requirements satisfied
{
  const { sandbox, globalBannerMock } = createTestSandbox({
    targetRolesList: ['Data Analyst'],
    targetLocationsList: ['Toronto, ON, Canada'],
    country_scope: 'CA',
    currentStatus: { llm: { hasKey: true, model: 'gemini-3.8-flash' } }
  });

  sandbox.window.updateSettingsTabBadges();
  const missing = Array.from(sandbox.window.getMissingSetupRequirements());
  assert.deepStrictEqual(missing, []);
  assert.strictEqual(sandbox.window.isSetupIncomplete(), false);
  assert.strictEqual(globalBannerMock.classList.contains('hidden'), true, 'Banner must be hidden when complete');
  console.log('PASS: Test 2D - Global banner is completely hidden when all requirements are satisfied');
}

// Test 3: Fresh start banner de-duplication
{
  const { sandbox, freshBannerMock } = createTestSandbox({
    targetRolesList: [],
    targetLocationsList: [],
    country_scope: 'CA',
    currentStatus: { llm: { hasKey: false } }
  });

  sandbox.window.updateSettingsTabBadges();
  assert.strictEqual(freshBannerMock.classList.contains('hidden'), true, 'Fresh banner must be hidden when setup is incomplete');

  // Attempting to show fresh start banner while incomplete should be blocked
  sandbox.window.showFreshStartBanner();
  assert.strictEqual(freshBannerMock.classList.contains('hidden'), true, 'showFreshStartBanner must not show when setup is incomplete');
  console.log('PASS: Test 3 - Fresh start banner is suppressed to prevent double-banner stacking on Opportunities');
}

console.log('ALL PHASE 57 TESTS PASSED SUCCESSFULLY!');

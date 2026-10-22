const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

console.log('--- RUNNING PHASEE 55 VERIFICATION SUITE ---');

const html = fs.readFileSync('public/index.html', 'utf8');
assert(html.includes('id="global-setup-banner"'), 'global-setup-banner missing');
assert(html.includes('Finish setup to start getting matches'), 'Banner text missing');
assert(html.includes('openWelcomeWizard()'), 'openWelcomeWizard missing');
console.log('PASS: Test 1 - Global setup banner exists in public/index.html');

const settingsJs = fs.readFileSync('public/js/settings.js', 'utf8');
assert(settingsJs.includes('isSetupIncomplete'), 'settings.js must define isSetupIncomplete');
assert(settingsJs.includes('globalBanner.classList.toggle'), 'must toggle globalBanner');

const bannerMock = { classes: new Set(['hidden']), classList: { toggle(c, b) { if (b) bannerMock.classes.add(c); else bannerMock.classes.delete(c); }, contains(c) { return bannerMock.classes.has(c); } } };
const globalBannerMock = { classes: new Set(['hidden']), classList: { toggle(c, b) { if (b) globalBannerMock.classes.add(c); else globalBannerMock.classes.delete(c); }, contains(c) { return globalBannerMock.classes.has(c); } } };

const sandbox = { console, document: { getElementById: (id) => { if (id === 'global-setup-banner') return globalBannerMock; if (id === 'settings-setup-banner') return bannerMock; if (id === 'cfg-scope') return { value: 'CA' }; return null; }, querySelectorAll: () => [], addEventListener: () => {} }, window: { addEventListener: () => {}, targetRolesList: [], targetLocationsList: [], currentEnv: { GEMINI_API_KEY: 'key' } } };
vm.createContext(sandbox);
vm.runInContext(settingsJs, sandbox);

sandbox.updateSettingsTabBadges();
assert.strictEqual(sandbox.window.isSetupIncomplete(), true);
assert.strictEqual(globalBannerMock.classes.has('hidden'), false, 'Banner must be visible when incomplete');
console.log('PASS: Test 2A - Banner is visible when requirements are missing');

sandbox.window.targetRolesList = ['Data Analyst'];
sandbox.window.targetLocationsList = ['Toronto, ON, Canada'];
sandbox.updateSettingsTabBadges();
assert.strictEqual(sandbox.window.isSetupIncomplete(), false);
assert.strictEqual(globalBannerMock.classes.has('hidden'), true, 'Banner must be hidden when requirements complete');
console.log('PASS: Test 2B - Banner is completely hidden when all requirements are satisfied');

const geoHelperJs = fs.readFileSync('scripts/core/geo-helper.js', 'utf8');
assert(!geoHelperJs.includes('isBlankOrCountryLevel'), 'geo-helper.js must not reference undefined isBlankOrCountryLevel');
const { resolveHierarchicalGeo } = require('../scripts/core/geo-helper');
const geoRes = resolveHierarchicalGeo('Location Mississauga (ON)', ['Toronto, ON, Canada'], 'CA', '', 'canada_job_bank', false, 50);
assert.strictEqual(geoRes.pass, true, 'Mississauga must pass for Toronto candidate');
assert.strictEqual(geoRes.level, 1, 'Mississauga must pass at Level 1 municipal GPS');
console.log('PASS: Test 3 - geo-helper.js ReferenceError is resolved and Level 1 GPS passes correctly');

const oppJs = fs.readFileSync('public/js/opportunities.js', 'utf8');
assert(oppJs.includes('opp-scan-banner-qualified-count'), 'checkScanStatus must update live qualified banner count');
assert(oppJs.includes('loadPendingJobs(true)'), 'checkScanStatus must call loadPendingJobs(true) during stream');
console.log('PASS: Test 4 - opportunities.js live hydration logic verified');

console.log('ALL PHASE 55 TESTS PASSED SUCCESSFULLY!');

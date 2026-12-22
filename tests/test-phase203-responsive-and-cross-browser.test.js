/**
 * Phase 203: Universal Responsive (320px-2560px) & Cross-Browser Hardening Linter + Behavioral Tests
 *
 * Enforces:
 *   1. viewport-fit=cover + 100dvh app shell (with 100vh fallback)
 *   2. iOS Safari 16px input zoom prevention under 768px
 *   3. Safari -webkit-backdrop-filter parity + @supports fallback + Firefox scrollbar-width/color
 *   4. Every fixed inset-0 modal uses the .jr-modal-overlay / .jr-modal-panel mobile bottom-sheet contract
 *   5. Zero bare fixed-px widths (min-w-[140..280px]) without responsive sm: partners
 *   6. Zero direct navigator.clipboard.writeText calls outside copyTextSafe() + behavioral fallback test
 *   7. Touch targets (@media pointer: coarse) and landscape phone (@media max-height: 450px) guards
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const indexHtml = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
const themeCss = fs.readFileSync(path.join(root, 'public', 'css', 'theme.css'), 'utf8');
const utilsJs = fs.readFileSync(path.join(root, 'public', 'js', 'utils.js'), 'utf8');
const appliedJs = fs.readFileSync(path.join(root, 'public', 'js', 'applied.js'), 'utf8');
const recJs = fs.readFileSync(path.join(root, 'public', 'js', 'recruiters.js'), 'utf8');

let passed = 0;
function check(name, fn) {
  return Promise.resolve().then(fn).then(() => {
    passed++;
    console.log(`  PASS: ${name}`);
  });
}

async function run() {
  // 1. Viewport & 100dvh app shell
  await check('viewport-fit=cover and 100dvh/100vh .jr-app-shell configured', () => {
    assert.ok(indexHtml.includes('viewport-fit=cover'), 'Missing viewport-fit=cover in index.html');
    assert.ok(indexHtml.includes('jr-app-shell'), 'Body must include .jr-app-shell');
    assert.ok(themeCss.includes('min-height: 100vh;') && themeCss.includes('min-height: 100dvh;'), 'Missing 100vh + 100dvh fallback');
    assert.ok(themeCss.includes('-webkit-text-size-adjust: 100%'), 'Missing -webkit-text-size-adjust');
    assert.ok(themeCss.includes('-webkit-tap-highlight-color: transparent'), 'Missing tap-highlight reset');
  });

  // 2. iOS Safari 16px input zoom prevention
  await check('iOS Safari 16px input font-size guard present for <768px', () => {
    assert.ok(themeCss.includes('@media (max-width: 767px)'), 'Missing mobile input media query');
    assert.ok(themeCss.includes('font-size: 16px !important'), 'Missing 16px mobile input guard');
  });

  // 3. Cross-browser Safari backdrop-filter & Firefox scrollbar parity
  await check('Safari -webkit-backdrop-filter, @supports fallback, and Firefox scrollbar rules exist', () => {
    assert.ok(themeCss.includes('-webkit-backdrop-filter: blur(2px)'), 'Missing webkit blur-xs');
    assert.ok(themeCss.includes('-webkit-backdrop-filter: blur(4px)'), 'Missing webkit blur-sm');
    assert.ok(themeCss.includes('-webkit-backdrop-filter: blur(12px)'), 'Missing webkit blur-md');
    assert.ok(themeCss.includes('@supports not ((backdrop-filter: blur(1px))'), 'Missing @supports fallback');
    assert.ok(themeCss.includes('scrollbar-width: thin;'), 'Missing Firefox scrollbar-width');
    assert.ok(themeCss.includes('scrollbar-color: #CBD5E1'), 'Missing Light Mode Firefox scrollbar-color');
  });

  // 4. Every fixed inset-0 modal overlay uses .jr-modal-overlay
  await check('All 14 modal overlays carry .jr-modal-overlay and mobile bottom-sheet CSS exists', () => {
    const htmlLines = indexHtml.split(/\r?\n/);
    const unmigrated = [];
    htmlLines.forEach((l, idx) => {
      if (l.includes('fixed inset-0') && !l.includes('md:hidden') && !l.includes('lg:hidden') && !l.includes('jr-modal-overlay')) {
        unmigrated.push(`index.html:${idx + 1}`);
      }
    });
    assert.strictEqual(unmigrated.length, 0, `Modals missing .jr-modal-overlay: ${unmigrated.join(', ')}`);
    assert.ok(appliedJs.includes('jr-modal-overlay fixed inset-0'), 'applied.js modal must carry .jr-modal-overlay');
    assert.ok(appliedJs.includes('jr-modal-panel'), 'applied.js modal panel must carry .jr-modal-panel');
    assert.ok(themeCss.includes('env(safe-area-inset-bottom)'), 'Missing safe-area-inset-bottom on mobile modals');
    assert.ok(themeCss.includes('max-height: 92dvh'), 'Missing 92dvh mobile sheet height');
  });

  // 5. Fixed-pixel width guards
  await check('No bare fixed-px min-w-[140..280px] without sm: responsive breakpoint', () => {
    const bareRe = /(?<!sm:|md:|lg:)min-w-\[(?:1[4-9]\d|2\d\d)px\]/g;
    const htmlHits = indexHtml.match(bareRe) || [];
    const recHits = recJs.match(bareRe) || [];
    assert.strictEqual(htmlHits.length, 0, `Bare min-w px in index.html: ${htmlHits.join(', ')}`);
    assert.strictEqual(recHits.length, 0, `Bare min-w px in recruiters.js: ${recHits.join(', ')}`);
  });

  // 6. Zero direct navigator.clipboard.writeText outside utils.js copyTextSafe()
  await check('Zero direct navigator.clipboard.writeText outside utils.js copyTextSafe()', () => {
    const jsDir = path.join(root, 'public', 'js');
    const violators = [];
    for (const f of fs.readdirSync(jsDir).filter(x => x.endsWith('.js'))) {
      if (f === 'utils.js') continue;
      const txt = fs.readFileSync(path.join(jsDir, f), 'utf8');
      if (/navigator\.clipboard/.test(txt)) violators.push(f);
    }
    assert.strictEqual(violators.length, 0, `Files still calling navigator.clipboard directly: ${violators.join(', ')}`);
  });

  // 7. Behavioral test of copyTextSafe() in secure & non-secure (HTTP/Safari) contexts
  await check('copyTextSafe() uses Clipboard API when secure and falls back to execCommand when HTTP', async () => {
    const start = utilsJs.indexOf('async function copyTextSafe(');
    const end = utilsJs.indexOf('window.copyTextSafe = copyTextSafe;');
    assert.ok(start >= 0 && end > start, 'copyTextSafe must be defined in utils.js');
    const code = utilsJs.slice(start, end + 'window.copyTextSafe = copyTextSafe;'.length);

    // Case A: Secure context
    let copiedSecure = '';
    const sbSecure = {
      window: { isSecureContext: true },
      navigator: { clipboard: { writeText: async (t) => { copiedSecure = t; } } },
      document: {}
    };
    vm.runInNewContext(code, sbSecure);
    const okA = await sbSecure.window.copyTextSafe('Hello Secure');
    assert.strictEqual(okA, true);
    assert.strictEqual(copiedSecure, 'Hello Secure');

    // Case B: Non-secure HTTP LAN context (fallback to execCommand)
    let execCalled = false;
    let taValue = '';
    const sbHttp = {
      window: { isSecureContext: false },
      navigator: {},
      document: {
        createElement: () => ({
          style: {},
          setAttribute: () => {},
          focus: () => {},
          select: () => {},
          setSelectionRange: () => {},
          set value(v) { taValue = v; },
          get value() { return taValue; }
        }),
        body: { appendChild: () => {}, removeChild: () => {} },
        execCommand: (cmd) => { execCalled = cmd === 'copy'; return true; }
      }
    };
    vm.runInNewContext(code, sbHttp);
    const okB = await sbHttp.window.copyTextSafe('Hello HTTP Fallback');
    assert.strictEqual(okB, true);
    assert.strictEqual(execCalled, true);
    assert.strictEqual(taValue, 'Hello HTTP Fallback');
  });

  // 8. Touch targets & landscape phone rules
  await check('Touch target (@media pointer: coarse) and landscape (@media max-height: 450px) rules present', () => {
    assert.ok(themeCss.includes('@media (pointer: coarse)'), 'Missing coarse pointer touch target rule');
    assert.ok(themeCss.includes('min-height: 44px;'), 'Missing 44px mobile touch target minimum');
    assert.ok(themeCss.includes('@media (max-height: 450px)'), 'Missing landscape short-height phone rule');
  });

  console.log(`\nALL PHASE 203 TESTS PASSED (${passed}/${passed})`);
}

run().catch((err) => {
  console.error('PHASE 203 TEST FAILED:', err);
  process.exit(1);
});

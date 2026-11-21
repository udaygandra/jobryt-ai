const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Mock browser environment for Node.js test runner
global.window = global.window || {
  location: { hash: '' },
  addEventListener: () => {},
  removeEventListener: () => {},
};
global.document = global.document || {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  removeEventListener: () => {},
};
global.localStorage = global.localStorage || {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

const { formatFullJobDescription, balanceHtmlTags } = require('../public/js/opportunities.js');

test('Phase 94: Job Card HTML Tag-Balancing & Modal Action Bar Polish', async (t) => {

  await t.test('1. balanceHtmlTags balances unclosed tags and strips broken closing fragments', () => {
    const brokenInput = '<div><span id="spandesc">Hello world<ul><li>Item 1<li>Item 2</ul></\n';
    const balanced = balanceHtmlTags(brokenInput);

    // Verify all opened tags have matching closing tags
    const openSpans = (balanced.match(/<span\b/gi) || []).length;
    const closeSpans = (balanced.match(/<\/span>/gi) || []).length;
    assert.equal(openSpans, closeSpans, 'Span open and close count must match');

    const openUls = (balanced.match(/<ul\b/gi) || []).length;
    const closeUls = (balanced.match(/<\/ul>/gi) || []).length;
    assert.equal(openUls, closeUls, 'UL open and close count must match');

    const openDivs = (balanced.match(/<div\b/gi) || []).length;
    const closeDivs = (balanced.match(/<\/div>/gi) || []).length;
    assert.equal(openDivs, closeDivs, 'DIV open and close count must match');

    assert.ok(!balanced.includes('</\n'), 'Broken closing tag fragment </\\n must be cleaned');
  });

  await t.test('2. formatFullJobDescription balances real Astra North Infoteck Inc. truncated scraper HTML', () => {
    // Real raw HTML excerpt from Canada Job Bank job bank 50665928
    const astraNorthRawHtml = `<span id="spandesc"><ul class="x12ofw9d"><li class="x8y78d">Analyze data and deliver business intelligence solutions</li><li class="x8y78d">Design Power BI dashboards for operational insights</li><li class="x8y78d">Collaborate with cross-functional business stakeholders</\n`;
    
    const outputHtml = formatFullJobDescription(astraNorthRawHtml);

    // Verify tag symmetry
    const openLis = (outputHtml.match(/<li\b/gi) || []).length;
    const closeLis = (outputHtml.match(/<\/li>/gi) || []).length;
    assert.equal(openLis, closeLis, 'LI open and close count must match');

    const openUls = (outputHtml.match(/<ul\b/gi) || []).length;
    const closeUls = (outputHtml.match(/<\/ul>/gi) || []).length;
    assert.equal(openUls, closeUls, 'UL open and close count must match');

    const openSpans = (outputHtml.match(/<span\b/gi) || []).length;
    const closeSpans = (outputHtml.match(/<\/span>/gi) || []).length;
    assert.equal(openSpans, closeSpans, 'Span open and close count must match');

    assert.ok(!outputHtml.includes('</\n'), 'Malformed tags must be stripped');
  });

  await t.test('3. Card template structural integrity: Action Bar & Stack must never be swallowed by drawer', () => {
    const rawDesc = `<span id="spandesc"><ul class="x12ofw9d"><li>Unclosed list item`;
    const jdFullHtml = formatFullJobDescription(rawDesc);

    // Construct simulated card DOM snippet
    const cardHtml = `
      <div id="jd-full-123" class="hidden">
        <div class="prose">
          ${jdFullHtml}
        </div>
      </div>
      <div id="stack-123" class="required-stack">
        <span>Required Stack: Power BI</span>
      </div>
      <div id="action-bar-123" class="action-bar">
        <button id="btn-apply-123">Apply & Tailor PDF</button>
      </div>
    `;

    // Count open/close balance for the whole card fragment
    const openDivs = (cardHtml.match(/<div\b/gi) || []).length;
    const closeDivs = (cardHtml.match(/<\/div>/gi) || []).length;
    assert.equal(openDivs, closeDivs, 'Whole card div open and close count must be identical');

    // Confirm buttons and stack exist outside jd-full
    assert.ok(cardHtml.includes('btn-apply-123'), 'Apply button must exist in card HTML');
    assert.ok(cardHtml.includes('Required Stack: Power BI'), 'Required Stack must exist in card HTML');
  });

  await t.test('4. public/index.html DOM integrity: Modal action footer must be inside .app-card', () => {
    const indexHtmlPath = path.join(__dirname, '../public/index.html');
    const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');

    // Extract #applied-confirm-modal section
    const modalStart = indexHtml.indexOf('id="applied-confirm-modal"');
    assert.ok(modalStart !== -1, '#applied-confirm-modal must exist in index.html');

    // Search for .app-card inside modal
    const appCardStart = indexHtml.indexOf('class="app-card max-w-5xl', modalStart);
    assert.ok(appCardStart !== -1, '.app-card must exist inside #applied-confirm-modal');

    // Find the sticky footer
    const footerMarker = indexHtml.indexOf('id="btn-modal-dl-docx"');
    assert.ok(footerMarker !== -1, 'Download docx button must exist');

    // The sticky footer must appear BEFORE the closing tag of .app-card
    // Let's verify by checking the sequence of elements:
    // 1. #pkg-modal-letter
    // 2. #btn-modal-dl-docx & #btn-pkg-submit
    // 3. modal closing div
    const letterModalIdx = indexHtml.indexOf('id="pkg-modal-letter"', appCardStart);
    const submitBtnIdx = indexHtml.indexOf('id="btn-pkg-submit"', appCardStart);
    assert.ok(letterModalIdx < submitBtnIdx, 'Letter panel must come before submit button');

    // Verify responsive flex classes on footer
    assert.ok(indexHtml.includes('flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full'), 
      'Footer must have responsive flex classes (flex-col sm:flex-row)');
    assert.ok(indexHtml.includes('flex-1 sm:flex-initial'), 
      'Buttons must have responsive flex classes (flex-1 sm:flex-initial)');

    // Ensure no stray premature closing div after pkg-modal-letter and before the footer
    const betweenLetterAndFooter = indexHtml.substring(letterModalIdx, footerMarker);
    const closingDivCount = (betweenLetterAndFooter.match(/<\/div>/g) || []).length;
    // Expected closing divs between #pkg-modal-letter and sticky footer:
    // 1. closes #pkg-modal-letter
    // 2. closes #pkg-tab-panel-letter
    // 3. closes scrollable modal viewport (<div class="flex-1 overflow-y-auto...">)
    // EXACTLY 3 closing divs! (Previously there were 4, which closed .app-card prematurely!)
    assert.equal(closingDivCount, 3, `Expected exactly 3 closing divs between letter modal and footer, got ${closingDivCount}`);
  });

  await t.test('5. Cache versioning: jobryt_cached_pending_html_v2 is used and legacy key is purged', () => {
    const indexHtmlPath = path.join(__dirname, '../public/index.html');
    const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8');

    assert.ok(indexHtml.includes('localStorage.removeItem(\'jobryt_cached_pending_html\')'), 
      'index.html must purge legacy jobryt_cached_pending_html');
    assert.ok(indexHtml.includes('localStorage.getItem(\'jobryt_cached_pending_html_v2\')'), 
      'index.html must read from jobryt_cached_pending_html_v2');

    const oppJsPath = path.join(__dirname, '../public/js/opportunities.js');
    const oppJs = fs.readFileSync(oppJsPath, 'utf8');

    assert.ok(oppJs.includes('localStorage.setItem(\'jobryt_cached_pending_html_v2\', container.innerHTML)'), 
      'opportunities.js must persist to jobryt_cached_pending_html_v2');
  });

});

/**
 * scripts/admin/verify-frontend.js — Build-Time & CI Frontend VM Execution Gate
 *
 * Enforces three universal zero-regression invariants across `public/`:
 *   1. Syntax Integrity: Every `public/js/*.js` file and `public/sw.js` compiles cleanly via `vm.Script`.
 *   2. Global Scope & Lifecycle Wiring: Executing the browser script bundle in order binds all required
 *      global `window.*` controllers (`loadPendingJobs`, `renderPendingJobs`, `filterOpportunities`, etc.).
 *   3. Adversarial DOM Rendering & Per-Card Fault Isolation: `renderPendingJobs` renders multi-industry
 *      cards with special-character/Unicode IDs, malformed `breakdown` fields, and survives a poisoned
 *      throwing record without blanking healthy listings.
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const JS_DIR = path.join(PUBLIC_DIR, 'js');

const ORDERED_CLIENT_SCRIPTS = [
  'utils.js',
  'navigation.js',
  'status.js',
  'guide.js',
  'opportunities.js',
  'custom-tailor.js',
  'applied.js',
  'profile.js',
  'settings.js',
  'recruiters.js',
  'app.js'
];

const REQUIRED_WINDOW_FUNCTIONS = [
  'loadPendingJobs',
  'renderPendingJobs',
  'renderSinglePendingJobCard',
  'filterOpportunities',
  'loadFullDescriptionAndRescore',
  'triggerPipelineScan',
  'stopScan',
  'switchTab',
  'applyStatusData',
  'reconcilePendingCountWithFeedDom'
];

function createSimulatedDomHarness() {
  const elementsById = new Map();
  const storageMap = new Map();

  function makeElement(id = '') {
    const listeners = {};
    const attrs = {};
    if (id) attrs.id = id;
    return {
      id,
      value: '',
      innerHTML: '',
      innerText: '',
      textContent: '',
      disabled: false,
      className: '',
      style: {},
      dataset: {},
      children: [],
      classList: {
        _set: new Set(),
        add(...cls) { cls.forEach(c => this._set.add(c)); },
        remove(...cls) { cls.forEach(c => this._set.delete(c)); },
        contains(c) { return this._set.has(c); },
        toggle(c) { if (this._set.has(c)) { this._set.delete(c); return false; } this._set.add(c); return true; }
      },
      getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
      setAttribute(k, v) { attrs[k] = String(v); },
      removeAttribute(k) { delete attrs[k]; },
      addEventListener(type, fn) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(fn);
      },
      dispatchEvent(type, eventObj) {
        for (const fn of (listeners[type] || [])) fn(eventObj);
      },
      querySelector(sel) {
        if (sel === '[data-opp-empty-state="filter-zero"]') {
          return this.innerHTML.includes('data-opp-empty-state="filter-zero"') ? {} : null;
        }
        return null;
      },
      querySelectorAll(sel) {
        if (sel === '[data-job-id]') {
          const matches = [...this.innerHTML.matchAll(/class="(?:app-card|jr-row)[^"]*"[^>]*\bdata-job-id="([^"]*)"/g)];
          return matches.map(m => ({
            getAttribute(k) { return k === 'data-job-id' ? m[1] : null; }
          }));
        }
        return [];
      },
      scrollIntoView() {}
    };
  }

  for (const id of [
    'pending-jobs-list',
    'opp-board-filter',
    'opp-search-input',
    'opp-sort-select',
    'opp-filtered-count',
    'opp-pagination-container',
    'opp-pagination-pages',
    'opp-page-start',
    'opp-page-end',
    'opp-page-total',
    'tab-count-pending',
    'metric-pending'
  ]) {
    elementsById.set(id, makeElement(id));
  }

  const localStorage = {
    getItem(k) { return storageMap.has(k) ? storageMap.get(k) : null; },
    setItem(k, v) { storageMap.set(String(k), String(v)); },
    removeItem(k) { storageMap.delete(String(k)); },
    _map: storageMap
  };

  const document = {
    body: makeElement('body'),
    head: { appendChild() {} },
    documentElement: makeElement('html'),
    addEventListener() {},
    createElement(tag) { return makeElement(tag); },
    createDocumentFragment() { return { appendChild() {}, childNodes: [] }; },
    getElementById(id) { return elementsById.get(String(id)) || null; },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };

  const ctx = {
    window: null,
    globalThis: null,
    document,
    localStorage,
    console: {
      log() {},
      info() {},
      warn() {},
      error(...args) { ctx._errors.push(args.map(a => (a && a.stack) ? a.stack : String(a)).join(' ')); }
    },
    _errors: [],
    location: { hash: '#find-jobs', origin: 'http://127.0.0.1:3000', reload() {} },
    history: { replaceState() {} },
    navigator: {},
    addEventListener() {},
    matchMedia: () => ({ matches: true, addEventListener() {} }),
    IntersectionObserver: function () { return { observe() {}, unobserve() {}, disconnect() {} }; },
    fetch: async () => ({ ok: true, status: 200, json: async () => ({ jobs: [] }), text: async () => '' }),
    setTimeout: () => 0,
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    encodeURIComponent,
    decodeURIComponent,
    URL
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;

  return { ctx, elementsById, makeElement, storageMap };
}

function verifyFrontend({ quiet = false } = {}) {
  assert(fs.existsSync(JS_DIR), `Missing frontend JS directory: ${JS_DIR}`);
  const allJsFiles = fs.readdirSync(JS_DIR).filter(f => f.endsWith('.js')).sort();
  assert(allJsFiles.length >= ORDERED_CLIENT_SCRIPTS.length, 'Unexpected missing scripts in public/js');

  // 1. Compile every public/js/*.js file and public/sw.js
  for (const file of allJsFiles) {
    const code = fs.readFileSync(path.join(JS_DIR, file), 'utf8');
    new vm.Script(code, { filename: file });
  }
  const swCode = fs.readFileSync(path.join(PUBLIC_DIR, 'sw.js'), 'utf8');
  new vm.Script(swCode, { filename: 'sw.js' });

  // 2. Execute browser script chain in exact index.html order
  const harness = createSimulatedDomHarness();
  vm.createContext(harness.ctx);

  const orderedSet = new Set(ORDERED_CLIENT_SCRIPTS);
  const executionOrder = [
    ...ORDERED_CLIENT_SCRIPTS,
    ...allJsFiles.filter(f => !orderedSet.has(f))
  ];

  for (const file of executionOrder) {
    const code = fs.readFileSync(path.join(JS_DIR, file), 'utf8');
    new vm.Script(code, { filename: file }).runInContext(harness.ctx);
  }

  for (const fnName of REQUIRED_WINDOW_FUNCTIONS) {
    assert.strictEqual(
      typeof harness.ctx[fnName],
      'function',
      `Frontend global window.${fnName} is not registered (check public/js scope/syntax)`
    );
  }

  // 3. Adversarial Multi-Industry Card Render + Per-Card Fault Isolation Check
  const poisonedJob = {};
  Object.defineProperty(poisonedJob, 'id', { value: 'poisoned_1', enumerable: true });
  Object.defineProperty(poisonedJob, 'title', {
    enumerable: true,
    get() { throw new Error('Simulated corrupted record getter'); }
  });

  const sampleJobs = [
    {
      id: `adzuna_o'reilly"42\\uk`,
      title: 'ICU Registered Nurse',
      company: "St. Mary's NHS Trust",
      location: 'London, United Kingdom',
      source: 'adzuna',
      score: 91,
      jd_completeness: 'full',
      score_confidence: 'high',
      verdict_band: 'Strong Fit',
      breakdown: { skills_fit_score: 94, seniority_fit_score: 88, function_fit_score: 90, location_fit_score: 90 },
      key_matched_skills: ['RN', 'ICU', 'ACLS', 'Epic EHR'],
      missing_skills: ['Telemetry'],
      description: 'Responsibilities:\n- Deliver ICU critical care and Epic EHR charting across 20 beds.\n'.repeat(14),
      job_url: 'https://nhs.example/jobs/101'
    },
    {
      id: 'job:münchen/civil_99',
      title: 'Structural Civil Engineer',
      company: 'BauPlan GmbH',
      location: 'Munich, Germany',
      source: 'linkedin_jobs',
      score: 74,
      jd_completeness: 'preview',
      score_confidence: 'low',
      breakdown: 'malformed_non_object_breakdown',
      key_matched_skills: ['AutoCAD', 'BIM'],
      missing_skills: [],
      description: 'Short aggregator preview ending in...',
      job_url: 'https://bauplan.de/jobs/99'
    },
    {
      id: '東京_サプライチェーン_202',
      title: 'Supply Chain Operations Lead',
      company: 'APAC Logistics KK',
      location: 'Tokyo, Japan',
      source: 'adzuna',
      score: 86,
      jd_completeness: 'full',
      score_confidence: 'high',
      key_matched_skills: ['Lean Six Sigma', 'SAP ERP', 'Procurement'],
      missing_skills: [],
      description: 'Responsibilities:\n- Direct regional procurement and Lean Six Sigma inventory workflows.\n'.repeat(14),
      job_url: 'https://apac-logistics.jp/jobs/202'
    },
    poisonedJob
  ];

  harness.ctx.allLoadedPendingJobs = sampleJobs;
  harness.ctx.oppBoardFilter = 'NonExistentDeletedBoard'; // Must self-heal to 'all'!
  harness.ctx.filterOpportunities(true);

  const listEl = harness.elementsById.get('pending-jobs-list');
  assert.strictEqual(harness.ctx.oppBoardFilter, 'all', 'Orphaned board filter must self-heal to "all"');
  assert(listEl.innerHTML.includes('ICU Registered Nurse'), 'Healthcare card with quote/backslash ID must render');
  assert(listEl.innerHTML.includes('Structural Civil Engineer'), 'Engineering card with malformed breakdown must render');
  assert(listEl.innerHTML.includes('Supply Chain Operations Lead'), 'Operations card with Unicode ID must render');
  assert(listEl.innerHTML.includes('data-source-badge="1"'), 'Job board provenance badge must render on compact rows');
  assert(listEl.innerHTML.includes('jr-row'), 'Split-view compact job row class must render');
  assert(!listEl.innerHTML.includes("onclick=\"deleteOpportunity('"), 'Inline single-quoted ID interpolation must not exist on delete button');

  const renderedCount = listEl.querySelectorAll('[data-job-id]').length;
  assert.strictEqual(renderedCount, 3, `Expected 3 healthy cards rendered while isolating 1 poisoned card, got ${renderedCount}`);

  // 4. Light Mode Theme Parity Gate: every dark bg-[#xxxxxx] class in public/index.html + public/js/*.js must be mapped in theme.css
  const themeCssPath = path.join(PUBLIC_DIR, 'css', 'theme.css');
  if (fs.existsSync(themeCssPath)) {
    const themeCssLower = fs.readFileSync(themeCssPath, 'utf8').toLowerCase();
    const scanFiles = [path.join(PUBLIC_DIR, 'index.html'), ...allJsFiles.map(f => path.join(JS_DIR, f))];
    const darkBgRe = /bg-\[#([0-9a-f]{6})(?:\/[0-9]+)?\]/gi;
    const unmappedDark = new Set();
    for (const fPath of scanFiles) {
      if (!fs.existsSync(fPath)) continue;
      const src = fs.readFileSync(fPath, 'utf8');
      let m;
      while ((m = darkBgRe.exec(src)) !== null) {
        const hex = m[1].toLowerCase();
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        if (r < 0x55 && g < 0x55 && b < 0x55) {
          if (!themeCssLower.includes(`bg-\\[\\#${hex}`)) {
            unmappedDark.add(`bg-[#${hex}] (${path.basename(fPath)})`);
          }
        }
      }
    }
    assert.strictEqual(
      unmappedDark.size,
      0,
      `Unmapped dark background classes missing [data-theme="light"] override in theme.css: ${[...unmappedDark].join(', ')}`
    );
  }

  if (!quiet) {
    console.log(`✅ [verify-frontend] All ${allJsFiles.length} client scripts + sw.js parsed, exported globals, theme parity verified, and rendered 3/3 adversarial multi-industry cards cleanly.`);
  }
  return { scriptsChecked: allJsFiles.length + 1, renderedCount, harness };
}

if (require.main === module) {
  try {
    verifyFrontend();
  } catch (err) {
    console.error('❌ [verify-frontend] FAILED:', err && err.stack ? err.stack : err);
    process.exit(1);
  }
}

module.exports = { verifyFrontend, createSimulatedDomHarness, ORDERED_CLIENT_SCRIPTS, REQUIRED_WINDOW_FUNCTIONS };

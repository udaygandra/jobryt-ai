'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

global.window = global.window || {};
global.document = global.document || {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {}
};
global.localStorage = global.localStorage || {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {}
};

const _origSetTimeout = global.setTimeout;
global.setTimeout = () => 0;
const {
  hydrateJobDescription,
  initJdViewportPrefetch,
  formatFullJobDescription
} = require('../public/js/opportunities');
global.setTimeout = _origSetTimeout;

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 127: ZERO-FLASH JD PREFETCH & INSTALLABLE PWA VERIFICATION');
  console.log('======================================================================\n');

  const oppSrc = fs.readFileSync(path.join(__dirname, '../public/js/opportunities.js'), 'utf8');

  // 1. Zero premature flash: partial-jd-notice-slot must start empty in template
  assert.ok(oppSrc.includes('<div class="partial-jd-notice-slot"></div>'), 'partial-jd-notice-slot must render empty until hydration confirms isPartial');
  assert.ok(!oppSrc.includes('${partialNoticeHtml}'), 'Template must never pre-populate partialNoticeHtml');
  assert.ok(oppSrc.includes('IntersectionObserver') && oppSrc.includes('MAX_PREFETCH_CONCURRENCY = 2'), 'Viewport prefetch with concurrency cap must be active');
  assert.ok(oppSrc.includes('onmouseenter="hydrateJobDescription'), 'Hover prefetch must be wired');
  console.log('  ✔ [1] Zero-flash template & IntersectionObserver/hover prefetch contracts verified');

  // 2. Functional test of hydrateJobDescription deduplication & conditional notice
  const elements = {};
  const makeEl = (attrs = {}) => ({
    attrs: { ...attrs },
    dataset: {},
    classList: {
      classes: new Set(),
      add(c) { this.classes.add(c); },
      remove(c) { this.classes.delete(c); },
      contains(c) { return this.classes.has(c); }
    },
    innerHTML: '',
    innerText: '',
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    querySelector(sel) {
      if (sel === '.jd-full-content') return this._content;
      if (sel === '.partial-jd-notice-slot') return this._notice;
      if (sel === 'p') return this._p;
      return null;
    }
  });

  const panel1 = makeEl({ 'data-partial': '1' });
  panel1._content = { innerHTML: '', innerText: 'Short stub' };
  panel1._notice = { innerHTML: 'skeleton' };
  const preview1 = makeEl();
  preview1._p = { innerText: '' };
  const badge1 = makeEl();
  const box1 = makeEl({ 'data-title': 'Backend Engineer', 'data-company': 'Acme', 'data-location': 'Toronto', 'data-source': 'adzuna', 'data-url': 'https://example.com/job/1' });

  elements['jd-full-job1'] = panel1;
  elements['jd-preview-job1'] = preview1;
  elements['jd-partial-badge-job1'] = badge1;
  elements['jd-box-job1'] = box1;

  global.document.getElementById = (id) => elements[id] || null;

  let fetchCalls = 0;
  const origFetch = global.fetch;
  global.fetch = async () => {
    fetchCalls++;
    await new Promise(r => _origSetTimeout(r, 20));
    return {
      ok: true,
      json: async () => ({
        success: true,
        hydrated: true,
        isPartial: false,
        description: 'Full Role Description:\n* Build distributed Node.js APIs\n* Scale PostgreSQL clusters across AWS regions.'
      })
    };
  };

  // Trigger two concurrent hydrations for same jobId -> must deduplicate to 1 fetch call & clear notice slot!
  const [r1, r2] = await Promise.all([
    hydrateJobDescription('job1', { priority: true }),
    hydrateJobDescription('job1', { priority: false })
  ]);
  assert.strictEqual(fetchCalls, 1, 'Concurrent hydration for same jobId must deduplicate to 1 fetch');
  assert.strictEqual(r1.hydrated, true);
  assert.strictEqual(r2.hydrated, true);
  assert.strictEqual(panel1._notice.innerHTML, '', 'Full JD must clear notice slot (never show Partial Description warning)');
  assert.ok(panel1._content.innerHTML.includes('distributed Node.js APIs'), 'Full JD content must be populated');
  assert.ok(badge1.classList.contains('hidden'), 'Partial badge must hide once full JD arrives');

  // Job 2 returns isPartial: true -> NOW partial notice must appear
  const panel2 = makeEl({ 'data-partial': '1' });
  panel2._content = { innerHTML: 'Adzuna snippet...', innerText: 'Adzuna snippet...' };
  panel2._notice = { innerHTML: '' };
  elements['jd-full-job2'] = panel2;
  elements['jd-box-job2'] = makeEl({ 'data-title': 'Full Stack Dev', 'data-company': 'Beta', 'data-source': 'adzuna', 'data-url': 'https://adzuna.ca/1' });

  global.fetch = async () => ({
    ok: true,
    json: async () => ({ success: true, hydrated: false, isPartial: true, description: 'Adzuna snippet...', reason: 'Adzuna only provides 500 chars' })
  });
  await hydrateJobDescription('job2', { priority: true });
  assert.ok(panel2._notice.innerHTML.includes('Partial Description:'), 'Notice MUST appear only when backend confirms isPartial=true');
  assert.ok(panel2._notice.innerHTML.includes('google.com/search'), 'Notice must include Google search link');
  global.fetch = origFetch;
  console.log('  ✔ [2] Deduplicated hydration, full-JD zero-notice, and conditional partial-notice verified');

  // 3. PWA Manifest, PNG Icons, Service Worker, index.html, app.js & server.js checks
  const manifestPath = path.join(__dirname, '../public/manifest.webmanifest');
  assert.ok(fs.existsSync(manifestPath), 'manifest.webmanifest must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.strictEqual(manifest.name, 'JobRyt AI Agent');
  assert.strictEqual(manifest.display, 'standalone');
  assert.strictEqual(manifest.start_url, '/');
  assert.ok(manifest.icons.some(i => i.sizes === '192x192' && i.src === '/icons/icon-192.png'));
  assert.ok(manifest.icons.some(i => i.sizes === '512x512' && i.src === '/icons/icon-512.png'));

  for (const iconFile of ['icon-192.png', 'icon-512.png']) {
    const iconBuf = fs.readFileSync(path.join(__dirname, '../public/icons', iconFile));
    assert.strictEqual(iconBuf.slice(0, 4).toString('hex'), '89504e47', `${iconFile} must be a valid PNG`);
  }

  const swSrc = fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8');
  assert.ok(swSrc.includes("addEventListener('install'") && swSrc.includes("addEventListener('activate'") && swSrc.includes("addEventListener('fetch'"));
  assert.ok(swSrc.includes("url.pathname.startsWith('/api/pipeline')"), 'sw.js must never cache pipeline scans');

  const htmlSrc = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  assert.ok(htmlSrc.includes('href="/manifest.webmanifest"'), 'index.html must link manifest.webmanifest');
  assert.ok(htmlSrc.includes('btn-pwa-install'), 'index.html must contain install button');

  const appSrc = fs.readFileSync(path.join(__dirname, '../public/js/app.js'), 'utf8');
  assert.ok(appSrc.includes("serviceWorker.register('/sw.js')") && appSrc.includes('beforeinstallprompt'));

  const serverSrc = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.ok(serverSrc.includes("app.get('/sw.js'") && serverSrc.includes("app.get('/manifest.webmanifest'"));
  console.log('  ✔ [3] PWA manifest, valid PNG icons, Service Worker & server wiring verified');

  console.log('\n🎉 ALL PHASE 127 ZERO-FLASH JD & PWA TESTS PASSED!');
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});

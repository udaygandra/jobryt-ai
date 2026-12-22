# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: responsive-matrix.spec.js >> Responsive visual matrix @ mobile-landscape (667x375)
- Location: tests\e2e\responsive-matrix.spec.js:208:3

# Error details

```
Error: mobile-landscape: Uncaught pageerror(s): tailwind is not defined

expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "tailwind is not defined",
+ ]
```

# Test source

```ts
  237 | 
  238 |     // 1. Check #find-jobs in Dark Mode
  239 |     await assertNoOverflowAndCleanHeader(page, `${vp.name}/dark/#find-jobs`);
  240 | 
  241 |     // Assert zero bounding-box overlap between job card title and breakdown pills
  242 |     const overlapCheck = await page.evaluate(() => {
  243 |       const card = document.querySelector('[id^="job-card-"]');
  244 |       if (!card) return { ok: false, reason: 'card missing' };
  245 |       const title = card.querySelector('h3');
  246 |       const scoreBadge = card.querySelector('[id^="job-score-text-"]')?.parentElement;
  247 |       if (!title || !scoreBadge) return { ok: true };
  248 |       const t = title.getBoundingClientRect();
  249 |       const s = scoreBadge.getBoundingClientRect();
  250 |       const overlaps = !(t.right <= s.left + 1 || s.right <= t.left + 1 || t.bottom <= s.top + 1 || s.bottom <= t.top + 1);
  251 |       return { ok: !overlaps, t: { l: Math.round(t.left), r: Math.round(t.right), t: Math.round(t.top), b: Math.round(t.bottom) }, s: { l: Math.round(s.left), r: Math.round(s.right), t: Math.round(s.top), b: Math.round(s.bottom) } };
  252 |     });
  253 |     expect(overlapCheck.ok, `${vp.name}: Job card title overlaps match badge: ${JSON.stringify(overlapCheck)}`).toBe(true);
  254 | 
  255 |     // Check mobile 16px input font-size guard on <768px
  256 |     if (vp.width < 768) {
  257 |       const inputFontPx = await page.evaluate(() => {
  258 |         const inp = document.querySelector('#section-feed input[type="text"], #section-feed input[type="search"], input[type="text"]');
  259 |         return inp ? parseFloat(getComputedStyle(inp).fontSize) : 16;
  260 |       });
  261 |       expect(inputFontPx, `${vp.name}: Mobile input font-size must be >= 16px to prevent iOS zoom`).toBeGreaterThanOrEqual(16);
  262 |     }
  263 | 
  264 |     // Wide-monitor fluid container & multi-column grid assertions (>=1920px)
  265 |     if (vp.width >= 1920) {
  266 |       const wideMetrics = await page.evaluate(() => {
  267 |         const main = document.getElementById('main-content');
  268 |         const list = document.getElementById('pending-jobs-list');
  269 |         const mainW = main ? Math.round(main.getBoundingClientRect().width) : 0;
  270 |         const gridCols = list ? getComputedStyle(list).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
  271 |         return { mainW, gridCols };
  272 |       });
  273 |       const minExpectedW = vp.width >= 3440 ? 2400 : (vp.width >= 2500 ? 2100 : 1650);
  274 |       const expectedCols = vp.width >= 3000 ? 3 : 2;
  275 |       expect(wideMetrics.mainW, `${vp.name}: .jr-container must expand on wide monitors (${wideMetrics.mainW}px < ${minExpectedW}px)`).toBeGreaterThanOrEqual(minExpectedW);
  276 |       expect(wideMetrics.gridCols, `${vp.name}: #pending-jobs-list must render ${expectedCols} columns`).toBe(expectedCols);
  277 |     }
  278 | 
  279 |     if (SCREEN_DIR && testInfo.project.name === 'chromium' && ['mobile-375', 'mobile-320', 'tablet-768', 'monitor-2560'].includes(vp.name)) {
  280 |       await page.screenshot({ path: path.join(SCREEN_DIR, `${vp.name}-dark-find-jobs.png`), fullPage: false });
  281 |     }
  282 | 
  283 |     // Also capture Light Mode wide-monitor #find-jobs screenshots for visual inspection
  284 |     if (SCREEN_DIR && testInfo.project.name === 'chromium' && ['monitor-1920', 'monitor-3840'].includes(vp.name)) {
  285 |       await page.evaluate(() => { if (typeof window.applyTheme === 'function') window.applyTheme('light'); });
  286 |       await page.waitForTimeout(200);
  287 |       await page.screenshot({ path: path.join(SCREEN_DIR, `${vp.name}-light-find-jobs.png`), fullPage: false });
  288 |       await page.evaluate(() => { if (typeof window.applyTheme === 'function') window.applyTheme('dark'); });
  289 |       await page.waitForTimeout(150);
  290 |     }
  291 | 
  292 |     // 2. Navigate to #applications and test Referrals Modal + Notes Drawer + Light Theme
  293 |     await page.evaluate(() => { window.location.hash = '#applications'; if (typeof window.selectNavTab === 'function') window.selectNavTab('applied'); });
  294 |     await page.waitForSelector('#applied-card-pw-app-1', { timeout: 15000 });
  295 |     await page.waitForTimeout(300);
  296 |     await assertNoOverflowAndCleanHeader(page, `${vp.name}/dark/#applications`);
  297 | 
  298 |     // Switch to Light Theme and verify
  299 |     await page.evaluate(() => { if (typeof window.applyTheme === 'function') window.applyTheme('light'); });
  300 |     await page.waitForTimeout(200);
  301 |     await assertNoOverflowAndCleanHeader(page, `${vp.name}/light/#applications`);
  302 | 
  303 |     if (SCREEN_DIR && testInfo.project.name === 'chromium' && ['mobile-375', 'desktop-1440', 'monitor-1920'].includes(vp.name)) {
  304 |       await page.screenshot({ path: path.join(SCREEN_DIR, `${vp.name}-light-applications.png`), fullPage: false });
  305 |     }
  306 | 
  307 |     // Open Referrals & Outreach Modal Popup and assert it fits inside viewport
  308 |     await page.click('#applied-card-pw-app-1 .btn-find-recruiters');
  309 |     await page.waitForSelector('#applied-referrals-modal-panel', { state: 'visible', timeout: 10000 });
  310 |     await page.waitForTimeout(300);
  311 |     const modalRect = await page.evaluate(() => {
  312 |       const p = document.getElementById('applied-referrals-modal-panel');
  313 |       const r = p.getBoundingClientRect();
  314 |       return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), innerW: window.innerWidth, innerH: window.innerHeight };
  315 |     });
  316 |     expect(modalRect.left, `${vp.name}: Referrals modal clipped left`).toBeGreaterThanOrEqual(-1);
  317 |     expect(modalRect.right, `${vp.name}: Referrals modal clipped right`).toBeLessThanOrEqual(modalRect.innerW + 2);
  318 |     expect(modalRect.bottom, `${vp.name}: Referrals modal clipped bottom`).toBeLessThanOrEqual(modalRect.innerH + 2);
  319 | 
  320 |     if (SCREEN_DIR && testInfo.project.name === 'chromium' && vp.name === 'mobile-375') {
  321 |       await page.screenshot({ path: path.join(SCREEN_DIR, `${vp.name}-light-referrals-modal.png`), fullPage: false });
  322 |     }
  323 | 
  324 |     // Close modal via Escape key
  325 |     await page.keyboard.press('Escape');
  326 |     await page.waitForTimeout(150);
  327 |     const isModalHidden = await page.evaluate(() => document.getElementById('applied-referrals-modal')?.classList.contains('hidden'));
  328 |     expect(isModalHidden, `${vp.name}: Escape must close Referrals modal`).toBe(true);
  329 | 
  330 |     // 3. Check #custom, #recruiters, #profile, #settings, and #guide views
  331 |     for (const [hash, tab] of [['#custom', 'custom'], ['#recruiters', 'recruiters'], ['#profile', 'profile'], ['#settings', 'config'], ['#guide', 'guide']]) {
  332 |       await page.evaluate(([h, t]) => { window.location.hash = h; if (typeof window.selectNavTab === 'function') window.selectNavTab(t); }, [hash, tab]);
  333 |       await page.waitForTimeout(250);
  334 |       await assertNoOverflowAndCleanHeader(page, `${vp.name}/light/${hash}`);
  335 |     }
  336 | 
> 337 |     expect(pageErrors, `${vp.name}: Uncaught pageerror(s): ${pageErrors.join(' | ')}`).toEqual([]);
      |                                                                                        ^ Error: mobile-landscape: Uncaught pageerror(s): tailwind is not defined
  338 |   });
  339 | }
  340 | 
```
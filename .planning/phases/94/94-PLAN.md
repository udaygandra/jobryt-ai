# Phase 94: Job Card HTML Tag-Balancing & Modal Action Bar Responsive Flex Architecture

## 1. Executive Summary & Dual Defect Diagnosis

This phase resolves two critical UI defects on the Job Opportunities workflow:

1. **Defect 1: Scraped Job Cards Missing Action Bar & Required Stack**
   - **Symptom**: On the Opportunities feed (`#find-jobs`), the first job card (`business data analyst` at `Astra North Infoteck Inc.` from Canada Job Bank / Talent.com) displays the title, metadata, match pills, and truncated summary with "Read full description", but completely cuts off without rendering the **Required Stack** chips or the **Action Bar** (`[✕]` Delete, `[↗ View Posting]`, `[⚡ Apply & Tailor PDF]`).
   - **Root Cause**: `formatFullJobDescription(rawDesc)` in `public/js/opportunities.js:21` uses a simple regex passthrough that fails to balance unclosed HTML tags. External job feeds frequently deliver truncated HTML. In this posting, an unclosed `<span id="spandesc">`, unclosed `<ul class="x12ofw9d">` (5 opens vs 4 closes), unclosed `<li>` (24 opens vs 23 closes), and a broken tag `</\n` cause the browser parser to interpret the template's closing `</div></div>` as closing inner tags. Consequently, the Required Stack and Action Bar elements are swallowed into `<div id="jd-full-${job.id}" class="hidden ...">`, making them invisible.

2. **Defect 2: Tailored Package Modal Download & Action Bar Overflowing Outside Popup**
   - **Symptom**: When opening the Tailored Package modal (`#applied-confirm-modal` / "Tailored Package Ready!"), the download and application controls (`[Word (.docx)]`, `[PDF (.pdf)]`, `[Review Later]`, `[Submit & Apply]`) appear outside the modal card, detached and floating off to the right side of the screen.
   - **Root Cause**: In `public/index.html` at line 3458, a stray closing `</div>` prematurely closed `.app-card` before the sticky action footer. As a result, `<div class="pt-3 border-t...">` was placed directly inside `#applied-confirm-modal` as a sibling of `.app-card`. Because `#applied-confirm-modal` has `display: flex; flex-direction: row; items-center; justify-center;`, the browser places `.app-card` and the footer side-by-side horizontally. In addition, `[data-theme="light"] #applied-confirm-modal > div` treated the footer as an independent white dialog card, causing it to render as a detached floating box outside the modal.
   - **User Mandate**: "The download option is out of popup.. please make whatever you design make it flex with all the devices like web, tab and mobile."

---

## 2. Proposed Architectural Solution

### A. Browser-Native HTML Tag Balancer & Sanitizer (`opportunities.js` & `custom-tailor.js`)
- Replace the regex passthrough in `formatFullJobDescription(rawDesc)` with native `DOMParser`:
  ```javascript
  const parser = new DOMParser();
  const doc = parser.parseFromString(cleanedHtml, 'text/html');
  return doc.body.innerHTML.trim();
  ```
- The native parser automatically balances and safely closes any unclosed `<span>`, `<ul>`, `<li>`, `<p>`, or `<div>` tags into a well-formed DOM tree.
- Strip dangerous tags (`script`, `style`, `iframe`, `object`, `form`) and malformed tags (`</\s*`, `<(?!\w)`).
- Provide a robust regex/stack-based tag balancing fallback (`balanceHtmlTags`) for environments without `DOMParser`.
- Isolate the drawer DOM so that inner description markup can never break outer card containers or swallow sibling action bars.
- Invalidate stale `localStorage.getItem('jobryt_cached_pending_html')` to ensure corrupted DOM caches are immediately cleared.

### B. Responsive Modal Action Footer Flex Architecture (`public/index.html` & `theme.css`)
- Remove the stray premature `</div>` (line 3458), placing the sticky action footer strictly inside `<div class="app-card ...">` as the final child of the flex-column container:
  - Header: `shrink-0`
  - Segmented Tabs: `shrink-0`
  - Scrollable Viewport: `flex-1 overflow-y-auto min-h-0`
  - Sticky Action Footer: `shrink-0 pt-3 border-t border-[#2B3036] bg-[#14161A] mt-auto`
- Implement responsive multi-device flexbox layout across:
  - **Mobile (< 640px)**:
    - Stacked vertical flow (`flex flex-col gap-2.5 w-full`).
    - Download buttons row: full width with `flex items-center gap-2 w-full`; each button (`[Word (.docx)]`, `[PDF (.pdf)]`) has `flex-1 justify-center py-2.5` for comfortable touch targets.
    - Action buttons row: `flex items-center gap-2.5 w-full`; each button (`[Review Later]`, `[Submit & Apply]`) has `flex-1 justify-center py-2.5`.
    - Helper text: centered `text-[10px] text-[#9AA0A6] leading-tight text-center`.
    - Zero horizontal overflow; fits cleanly within 320px–480px viewports.
  - **Tablet (640px – 1024px)**:
    - Balanced responsive row (`flex flex-wrap sm:flex-row items-center justify-between gap-3`).
    - Download group on the left, action group on the right.
    - Seamless reflow without clipping or button crowding.
  - **Web / Desktop (> 1024px)**:
    - Contained within `max-w-5xl w-full` dialog card.
    - Distinct grouping: Download options on left, primary application actions on right, right-aligned helper text.
- Ensure light theme rules in `public/css/theme.css` seamlessly blend the footer with `.app-card` without treating it as an orphan dialog card.

---

## 3. Plan Decomposition & Work Packages

### **Plan 94.1: Native DOMParser Tag-Balancing in `opportunities.js` & `custom-tailor.js`**
- Implement `sanitizeAndBalanceJobHtml(rawHtml)`:
  - Uses `DOMParser` in browser and stack balancer fallback in Node.
  - Fixes unclosed `<span>`, `<ul>`, `<li>` tags and malformed `</\n`.
  - Ensures 100% syntactically closed, self-contained output.
- Structural isolation in `renderPendingJobs()`:
  - Guard `#jd-full-${job.id}` container so action bar buttons (`Apply & Tailor PDF`, `View Posting`, `Delete`) and `REQUIRED STACK:` cannot be swallowed.
- Add cache versioning / purge stale `jobryt_cached_pending_html` in `localStorage`.

### **Plan 94.2: Modal Action Footer Flexbox Containment & Multi-Device Responsiveness**
- In `public/index.html`:
  - Eliminate stray `</div>` before the footer at line 3458.
  - Move footer inside `.app-card` container.
  - Refactor footer markup to support universal responsive flex layout:
    - Mobile: Full-width equal-share touch buttons with centered caption.
    - Tablet: Responsive wrapped flex row with smooth reflow.
    - Desktop: High-efficiency two-sided action bar inside `max-w-5xl` card.
- In `public/css/theme.css`:
  - Verify light theme colors for `#applied-confirm-modal` footer, download buttons, and action buttons.
  - Remove any unwanted orphan card styles.

### **Plan 94.3: Automated Test Suite & Multi-Device Browser Verification**
- Create automated test suite `tests/test-phase94-ui-card-and-modal-polish.test.js`:
  - **Test 1**: Verify `sanitizeAndBalanceJobHtml` properly closes truncated HTML (`<span id="spandesc">`, unclosed `<ul>`, unclosed `<li>`, `</\n`).
  - **Test 2**: Verify Astra North Infoteck Inc. job card HTML renders with Required Stack and Action Bar present outside drawer.
  - **Test 3**: Verify `#applied-confirm-modal` DOM structure in `public/index.html` has footer strictly nested inside `.app-card`.
  - **Test 4**: Verify responsive flex classes on modal footer (`w-full`, `flex-col sm:flex-row`, etc.).
- Multi-device browser verification using `browser_subagent`:
  - Desktop Viewport (1280x800): Verify Astra North Infoteck card has `[⚡ Apply & Tailor PDF]` visible, and Tailored Package modal footer is strictly inside popup.
  - Tablet Viewport (768x1024): Verify modal footer reflows cleanly without horizontal overflow.
  - Mobile Viewport (375x667): Verify modal footer buttons stack/flex cleanly with accessible touch targets.

---

## 4. Verification & Acceptance Criteria

1. **Card Action Bar Restoration**:
   - The Astra North Infoteck Inc. card on `#find-jobs` displays:
     - `REQUIRED STACK:` tags
     - `ATS-Tailored PDF & Cover Letter Pipeline`
     - Action buttons: `[✕]` (Delete), `[↗ View Posting]`, and `[⚡ Apply & Tailor PDF]`.
   - Expanding "Read full description" toggles only the description drawer, without altering action buttons.

2. **Modal Footer Containment & Responsiveness**:
   - In `#applied-confirm-modal`, the download buttons (`Word (.docx)`, `PDF (.pdf)`), `Review Later`, and `Submit & Apply` are 100% inside the popup card.
   - No elements overflow, detach, or render to the right of the dialog on any screen width.
   - Responsive across Web (Desktop), Tablet, and Mobile.
   - Consistent light and dark theme aesthetics.

3. **Zero Invariant Violations**:
   - Zero master profile mutations.
   - No hardcoded company names or one-off blacklist strings.

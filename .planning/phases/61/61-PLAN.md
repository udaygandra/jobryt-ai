# Phase 61 Plan: Apply & Tailor PDF Modal Popup Fix & Client-Side Pipeline Resiliency

## Objectives
1. **Fix `public/js/applied.js` Syntax Error**:
   - Ensure `renderAppliedCards` contains a clean, properly closed `try...catch` block.
   - Verify `node --check public/js/applied.js` passes with code 0.
2. **Harden `applyToJob` in `public/js/opportunities.js`**:
   - Restore `btn.innerHTML = originalHtml` in the `finally` block so the button is guaranteed to exit the spinning state on any network or execution outcome.
   - Provide explicit, reliable modal toggling for `#applied-confirm-modal` (`hidden` and `flex` classes).
   - Guard `loadAppliedJobs()` and `loadStatus()` calls in the submit callback with `typeof === 'function'` checks.
3. **Clean Up `public/index.html` Modal Classes & `settings.js` Telegram Fetch**:
   - Remove conflicting `flex` class on initial hidden state of `#applied-confirm-modal`.
   - Guard `fetch('/api/telegram/status')` to check `res.ok` before calling `res.json()`.
4. **Automated Test Suite & Verification**:
   - Create `tests/test-phase61-apply-and-tailor-modal.test.js` validating client JS syntax, button state restoration, and modal markup integrity.
   - Verify all 61+ regression tests continue to pass.

## Plans
- [ ] **Plan 61.1: Syntax & Modal State Resiliency in `applied.js`, `opportunities.js` and `index.html`**
- [ ] **Plan 61.2: Guarded Telegram Status and Exception Resilience**
- [ ] **Plan 61.3: Automated Test Suite & Empirical Browser Verification**

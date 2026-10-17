# Phase 41 Plan: Resilient Resume Parsing Engine, LLM Circuit Breaker & Non-Blocking Upload UX

## Objective
Fix the indefinite hang during resume upload. Implement strict request-level timeouts, instant quota-exhaustion short-circuiting, an 8-second server-side circuit breaker with seamless fallback to the local extractor (`extractResumeLocallyFromText`), and client-side progress animation with an escape hatch.

---

## Plan 41.1: LLM Waterfall Short-Circuiting & Request Timeout Hardening (Engine & Routes)
**Goal:** Prevent LLM resume parsing from hanging indefinitely on stalled requests or rate-limited quotas.

### Tasks:
1. **Harden `scripts/engine/resume-to-profile.js`:**
   - Add `signal: AbortSignal.timeout(6000)` to all fetch requests to Google Gemini / external providers.
   - In `executeWaterfall()`, detect `HTTP 429` / `RESOURCE_EXHAUSTED` and immediately short-circuit instead of iterating through remaining models.
   - Cap waterfall iterations to at most 2 model attempts before falling back.
   - If the first multimodal pass fails due to quota exhaustion, bypass the second text-extracted waterfall pass completely.
2. **Implement Server-Side Circuit Breaker in `src/routes/profile.js`:**
   - Wrap `parseResume()` in a 8-second `Promise.race` circuit breaker.
   - If `parseResume()` rejects, times out, or fails to return a profile within 8 seconds, seamlessly catch the timeout and execute `extractResumeLocallyFromText(rawText || '')`.
   - Log clear, non-fatal fallback notice: `[Resume Parser] LLM exceeded timeout or quota. Instant local extractor activated.`

---

## Plan 41.2: Client-Side Progress Animation, Safety Timeout & Modal Escape Hatch (UI/UX)
**Goal:** Ensure the user is never stuck in a frozen blocking loader.

### Tasks:
1. **Dynamic Progress Bar Animation in `public/js/profile.js`:**
   - In `showResumeUploadLoader()`, progressively update the progress bar width (`.resume-parse-progress-bar`) across stages (e.g., 25% -> 50% -> 75% -> 95% -> 100%).
2. **Safety AbortController & Timeout in `handleResumeFileSelected()`:**
   - Implement a 15-second client-side `AbortController` timeout on `fetch('/api/profile/upload-resume')`.
   - In `catch`, provide actionable error feedback via `showResumeValidationPrompt()` and ensure `hideResumeUploadLoader()` is always cleanly called in `finally`.
3. **Cancel / Escape Hatch in `public/index.html`:**
   - Add a subtle "Cancel & Edit Profile Manually" button to `#resume-upload-blocking-overlay`.
   - Show the button after 6 seconds of upload time so users are never trapped if connection issues occur.

---

## Plan 41.3: Automated Regression & Resilient Fallback Verification (Testing)
**Goal:** Verify parser speed, timeout fallback, and zero-hang guarantees.

### Tasks:
1. **Create `tests/test-resume-parser-resilience.test.js`:**
   - Verify that simulated LLM timeouts (or rate limits) immediately trigger local extraction without hanging.
   - Verify that `extractResumeLocallyFromText()` successfully populates the master profile, contact info, work experience, and target roles in under 50ms.
   - Verify `AbortSignal.timeout` presence and short-circuit logic in `resume-to-profile.js` and `src/routes/profile.js`.
2. **Run full workspace regression test suite:**
   - Verify all existing tests pass with 0 regressions.

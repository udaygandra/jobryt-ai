# Phase 41 Research: Resume Parser Hanging & Rate-Limit Fallback Architecture

## Problem Statement
When a user uploads a resume (`.pdf`, `.docx`, `.txt`), the full-screen blocking loader displays:
> "Jobryt ENGINE - Career Acceleration & Resume Parsing"
> "Analyzing document structure & credentials..."
> "Please wait, calibrating market target roles across live job boards"

The progress bar remains frozen around 20%, and the interface loads indefinitely.

---

## Root Cause Analysis

### 1. Sequential Waterfall Quota Loop in `scripts/engine/resume-to-profile.js`
In `parseResume()`, when Google Gemini is the configured provider, the code retrieves available models:
```javascript
const available = getAvailableWaterfallModels();
let uniqueModels = available.map(m => m.id);
// Returns up to 10 models: gemini-3.8-flash, gemini-3.7-flash, ..., gemma-4-26b
```
In `executeWaterfall(payload)`, it iterates over all 10 models sequentially.
For each model:
```javascript
const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload)
});
```
- **No Request Timeout:** Native `fetch()` has no `AbortSignal.timeout(...)`. If an upstream connection stalls, the promise never resolves.
- **Project-Level Quota Exhaustion:** When Google Gemini returns `HTTP 429 RESOURCE_EXHAUSTED` (`quotaId: GenerateRequestsPerMinutePerProjectPerModel-FreeTier`, limit 5 RPM), it affects all requests under that API key/project.
- **Redundant Retries Across 10 Models:** Even after receiving a definitive project quota exhaustion error, the code sequentially tries all 10 models.
- **Double-Waterfall Penalty:** If multimodal PDF parsing fails across all 10 models, the code extracts text and invokes `executeWaterfall()` a *second time* on the same 10 models. This results in up to 20 failed network roundtrips, each taking seconds.

### 2. Lack of Circuit Breaker in `src/routes/profile.js`
In `POST /api/profile/upload-resume`:
```javascript
// 1. Waterfall LLM Parser if configured
try {
  const { parseResume } = require('../../scripts/engine/resume-to-profile');
  parsed = await parseResume(tempPath, { dryRun: true, deleteAfterParsing: false });
} catch (llmErr) { ... }

// 2. Fallback to Local Text & PDF parser
if (!parsed) {
  const { extractResumeLocallyFromText } = require('../../scripts/engine/local-resume-extractor');
  parsed = extractResumeLocallyFromText(rawText || '');
}
```
The server awaits `parseResume` with no circuit-breaker timeout.
Jobryt already has an industrial-grade, zero-loss local parser (`extractResumeLocallyFromText()`) that runs in **under 10 milliseconds**. However, because the server is trapped in the LLM loop, it never drops into the local parser in a timely manner.

### 3. Missing Client-Side Timeout & Escape Hatch in `public/js/profile.js` & `public/index.html`
- `fetch('/api/profile/upload-resume')` does not use an `AbortController`.
- The progress bar `<div class="resume-parse-progress-bar">` is static (no CSS/JS width animation).
- The modal overlay lacks an escape hatch (close/cancel button) if processing stalls, trapping the user in the blocking UI.

---

## Architecture Fix

1. **Per-Call & Waterfall Short-Circuiting (`scripts/engine/resume-to-profile.js`):**
   - Attach `signal: AbortSignal.timeout(6000)` to all Gemini/provider HTTP requests.
   - If an `HTTP 429` with `RESOURCE_EXHAUSTED` is encountered, immediately terminate the waterfall loop instead of trying the remaining models.
   - Limit waterfall attempts to max 2 models before cleanly failing.
   - Skip the second text-only waterfall pass if quota was already detected as exhausted.

2. **Server-Side Circuit Breaker (`src/routes/profile.js`):**
   - Wrap `parseResume()` in a `Promise.race` with an 8-second circuit breaker.
   - If the LLM does not return a valid profile within 8 seconds, immediately fall back to `extractResumeLocallyFromText(rawText || '')`.
   - Guaranteed response time: < 8 seconds under all network and API conditions.

3. **Client-Side Progress & Safety Hatch (`public/js/profile.js` & `public/index.html`):**
   - Add a 15-second client-side `AbortController` timeout on `/api/profile/upload-resume`.
   - Smoothly animate the progress bar width (20% -> 50% -> 80% -> 100%) during stages.
   - Add a fallback "Dismiss & Fill Manually" cancel button if upload takes > 8s.

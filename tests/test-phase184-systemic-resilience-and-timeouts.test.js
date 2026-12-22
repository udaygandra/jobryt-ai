/**
 * Phase 184 — Systemic Anti-Hang & Resilience Architecture QA Suite
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

test('1. callLLMWithResilience() enforces hard deadline, retries once on hang, and returns friendly timeout message', async () => {
  const { callLLMWithResilience, clearInteractiveLlmCache } = require('../scripts/engine/llm-provider');
  clearInteractiveLlmCache();

  let calls = 0;
  const hangingInvoker = () => new Promise(() => { calls++; }); // never resolves

  const t0 = performance.now();
  const res = await callLLMWithResilience({
    prompt: 'test hang prompt',
    timeoutMs: 80,
    retries: 1,
    backoffMs: 20,
    invoker: hangingInvoker
  });
  const elapsed = performance.now() - t0;

  assert.equal(res.success, false);
  assert.equal(res.timedOut, true);
  assert.equal(res.attempts, 2, 'Must retry once (2 total attempts)');
  assert.equal(calls, 2);
  assert.ok(elapsed < 600, `Hard timeout must fire promptly (elapsed=${elapsed.toFixed(0)}ms)`);
  assert.match(res.error, /try again/i);
});

test('2. callLLMWithResilience() succeeds on retry #2 after transient failure and caches repeat prompts in LRU', async () => {
  const { callLLMWithResilience, clearInteractiveLlmCache } = require('../scripts/engine/llm-provider');
  clearInteractiveLlmCache();

  let calls = 0;
  const flakyInvoker = async () => {
    calls++;
    if (calls === 1) throw new Error('Transient 503');
    return { success: true, rawText: '{"subject":"Hello","body":"Grounded outreach message"}' };
  };

  const first = await callLLMWithResilience({
    prompt: 'cacheable outreach prompt',
    timeoutMs: 500,
    retries: 1,
    backoffMs: 10,
    cacheable: true,
    taskType: 'outreach_linkedin_connect',
    invoker: flakyInvoker
  });
  assert.equal(first.success, true);
  assert.equal(first.attempts, 2);
  assert.equal(calls, 2);

  // Second identical call must hit LRU cache with 0 additional invoker calls
  const t0 = performance.now();
  const second = await callLLMWithResilience({
    prompt: 'cacheable outreach prompt',
    timeoutMs: 500,
    retries: 1,
    cacheable: true,
    taskType: 'outreach_linkedin_connect',
    invoker: flakyInvoker
  });
  const elapsed = performance.now() - t0;
  assert.equal(second.success, true);
  assert.equal(second.cached, true);
  assert.equal(calls, 2, 'Cached call must NOT invoke LLM again');
  assert.ok(elapsed < 20, `LRU cache hit should be instant (${elapsed.toFixed(1)}ms)`);
});

test('3. Find Recruiters hang fix, Map Quick-Pick fix, global Express deadline & frontend apiFetch contract', () => {
  const serverJs = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const utilsJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'utils.js'), 'utf8');
  const appliedJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'applied.js'), 'utf8');
  const recJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'recruiters.js'), 'utf8');

  assert.ok(serverJs.includes('req.abortSignal = ac.signal') && serverJs.includes('res.status(504)'), 'server.js must enforce global /api deadline middleware');
  assert.ok(serverJs.includes('[Slow API]'), 'server.js must log slow API calls');
  assert.ok(utilsJs.includes('window.apiFetch = apiFetch') && utilsJs.includes('cancelKey'), 'utils.js must export apiFetch with cancelKey');
  assert.ok(!appliedJs.includes('location: loc'), 'Undefined loc ReferenceError in toggleCardRecruiters must be fixed');
  assert.ok(recJs.includes('appliedJobsCache instanceof Map'), 'renderAppliedQuickPicks must support Map appliedJobsCache');
});

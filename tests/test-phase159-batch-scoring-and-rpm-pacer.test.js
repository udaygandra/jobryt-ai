'use strict';

/**
 * Phase 159 Regression Suite — Precision Micro-Batch AI Scoring (K=2 Multi-Key / K=3 Single-Key),
 * Deterministic Anti-Bleed JD Grounding, Token-Bucket RPM Pacing & 30s Single-Key Stall Recovery.
 *
 * Strictly sandboxed to os.tmpdir() (0-byte mutation to real data/ or .env).
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');

const SANDBOX = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p159-batch-'));
process.env.DATA_DIR = SANDBOX;
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;

const settingsHelper = require('../scripts/core/settings-helper');
const { computeKeyPoolExecutionPlan } = require('../scripts/engine/adaptive-concurrency');
const { buildBatchScoringPrompt, parseBatchScoringResponse } = require('../scripts/engine/llm-provider');
const { recordKeyModelError, getLLMState, resetInFlight } = require('../scripts/engine/llm-state-manager');
const pipelineRoutes = require('../src/routes/pipeline');
const jobsDb = require('../scripts/core/jobs-db');

let passed = 0;
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed++;
      console.log(`  ✅ ${name}`);
    });
}

(async () => {
  console.log('\n🧪 Phase 159 — Precision Micro-Batch Scoring (K=2/K=3), Anti-Bleed & Token-Bucket Pacing');

  try {
    await test('1. buildBatchScoringPrompt & parseBatchScoringResponse isolate XML jobs & strip cross-JD hallucinated skills', () => {
      const jobs = [
        { title: 'Power BI Analyst', company: 'RBC', location: 'Toronto', description: 'Requirements: Power BI, DAX, SQL Server reporting.' },
        { title: 'Snowflake Engineer', company: 'Shopify', location: 'Remote', description: 'Requirements: Snowflake, dbt Core, Airflow pipelines.' }
      ];
      const prompt = buildBatchScoringPrompt({ name: 'Alex', skills: ['Power BI', 'SQL', 'DAX'] }, jobs);
      assert.ok(prompt.includes('<job batch_id="J0">') && prompt.includes('<job batch_id="J1">'));
      assert.ok(prompt.includes('STRICT ANTI-BLEED ISOLATION RULE'));

      // Simulate an LLM accidentally bleeding Snowflake into J0 and Power BI into J1
      const fakeResp = '```json\n' + JSON.stringify({
        results: [
          { batch_id: 'J0', required_skills: ['Power BI', 'DAX', 'Snowflake'], breakdown: { skills_fit_score: 90, seniority_fit_score: 85, location_fit_score: 100, title_fit_score: 90 } },
          { batch_id: 'J1', required_skills: ['Snowflake', 'dbt Core', 'Power BI'], breakdown: { skills_fit_score: 20, seniority_fit_score: 70, location_fit_score: 100, title_fit_score: 50 } }
        ]
      }) + '\n```';

      const parsed = parseBatchScoringResponse(fakeResp, jobs);
      assert.equal(parsed.size, 2);
      assert.deepEqual(parsed.get('J0').required_skills, ['Power BI', 'DAX'], 'Snowflake must be stripped from J0');
      assert.deepEqual(parsed.get('J1').required_skills, ['Snowflake', 'dbt Core'], 'Power BI must be stripped from J1');
    });

    await test('2. computeKeyPoolExecutionPlan selects K=3 for 1 key, K=2 for >=2 keys & mathematically sustainable batchPacingMs', () => {
      const host = { cpuCount: 8, freeMemMb: 4096, isHighMemoryPressure: false };
      const p1 = computeKeyPoolExecutionPlan(1, host);
      const p3 = computeKeyPoolExecutionPlan(3, host);
      const p10 = computeKeyPoolExecutionPlan(10, host);

      assert.equal(p1.scoreBatchSize, 3);
      assert.equal(p3.scoreBatchSize, 2);
      assert.equal(p10.scoreBatchSize, 2);

      // Sustainable pacing: never exceeds 85% of N * 15 RPM
      assert.ok(p1.batchPacingMs >= 4500, `Expected 1-key batchPacingMs >= 4500ms, got ${p1.batchPacingMs}`);
      assert.ok(p3.batchPacingMs >= 1500 && p3.batchPacingMs <= 1800, `Expected 3-key batchPacingMs ~1569ms, got ${p3.batchPacingMs}`);
      assert.ok(p10.batchPacingMs >= 400 && p10.batchPacingMs <= 550, `Expected 10-key batchPacingMs ~471ms, got ${p10.batchPacingMs}`);

      assert.equal(p3.batchAttemptTimeoutMs, 18000);
      assert.equal(p3.scoringMaxTotalMs, 45000);
    });

    await test('3. Single-key timeout cools down for ~30s (not 300s self-ban)', () => {
      const nowSec = Date.now() / 1000;
      recordKeyModelError('p159_key_single', 'gemini-3.5-flash-lite', new Error('The operation was aborted due to timeout'));
      const state = getLLMState();
      const blockedUntil = state.keys?.p159_key_single?.models?.['gemini-3.5-flash-lite']?.blocked_until || 0;
      const delta = blockedUntil - nowSec;
      assert.ok(delta >= 20 && delta <= 40, `Expected ~30s single-key timeout cooldown, got ${delta.toFixed(1)}s`);
    });

    await test('4. executePipelineScan with 5 jobs & 3 active keys runs only 3 Gemini calls (K=2: 2+2+1) & scores 5/5 as Gemini', async () => {
      const s = settingsHelper.getSettings();
      s.api_keys = {
        gemini_keys: [
          { id: 'b1', key: 'AIzaSyBatchKeyOne111111111111111111', is_active: true },
          { id: 'b2', key: 'AIzaSyBatchKeyTwo222222222222222222', is_active: true },
          { id: 'b3', key: 'AIzaSyBatchKeyThree3333333333333333', is_active: true }
        ]
      };
      settingsHelper.updateSettings(s);

      const titles = ['Data Analyst', 'Business Intelligence Analyst', 'Power BI Developer', 'SQL Data Analyst', 'Reporting Analyst'];
      const injectedJobs = titles.map((t, idx) => ({
        id: `batch_job_${idx + 1}`,
        job_id: `batch_job_${idx + 1}`,
        title: t,
        company: `Employer_${idx + 1} Inc`,
        location: 'Remote',
        source: 'LinkedIn',
        job_url: `https://example.com/jobs/batch_${idx + 1}`,
        posted_at: new Date().toISOString(),
        description: `Full JD for ${t} at Employer_${idx + 1}. Requirements: SQL, Power BI, Python, stakeholder reporting, dashboard analytics, and ETL automation across enterprise datasets. `.repeat(6)
      }));

      let llmCallCount = 0;
      const fakeCallLlm = async ({ prompt }) => {
        llmCallCount++;
        const matches = prompt.match(/<job batch_id="J\d+">/g) || [];
        if (matches.length > 1) {
          const results = matches.map((_, idx) => ({
            batch_id: `J${idx}`,
            required_skills: ['SQL', 'Power BI', 'Python'],
            preferred_skills: ['ETL'],
            key_matched_skills: ['SQL', 'Power BI'],
            missing_skills: ['Python'],
            why_this_fits: 'Strong SQL and Power BI alignment.',
            breakdown: { skills_fit_score: 85, seniority_fit_score: 85, location_fit_score: 100, title_fit_score: 90 }
          }));
          return { success: true, model: 'gemini-3.5-flash-lite', rawText: JSON.stringify({ results }) };
        }
        return {
          success: true,
          model: 'gemini-3.5-flash-lite',
          rawText: JSON.stringify({
            required_skills: ['SQL', 'Power BI'],
            key_matched_skills: ['SQL', 'Power BI'],
            missing_skills: [],
            why_this_fits: 'Strong SQL alignment.',
            breakdown: { skills_fit_score: 88, seniority_fit_score: 85, location_fit_score: 100, title_fit_score: 90 }
          })
        };
      };

      const res = await pipelineRoutes.executePipelineScan({
        injectedRawJobs: injectedJobs,
        skipValidation: true,
        skipHydration: true,
        slicePacingMs: 0,
        targetTitles: titles,
        targetLocations: ['Remote'],
        callLlmFn: fakeCallLlm
      });

      assert.ok(llmCallCount <= 3, `Expected <= 3 micro-batch LLM calls (2+2+1) for 5 jobs, got ${llmCallCount}`);
      assert.equal(res.stats.scoredByGemini, 5, `Expected 5/5 Gemini scored, got ${res.stats.scoredByGemini}`);
      assert.equal(res.stats.scoredByHeuristic, 0, `Expected 0 heuristic fallbacks, got ${res.stats.scoredByHeuristic}`);
    });

    console.log(`\n✅ Phase 159 QA Suite: ${passed}/4 passed.\n`);
  } finally {
    resetInFlight();
    try { if (typeof jobsDb.closeDb === 'function') jobsDb.closeDb(); } catch (_) { }
    try { fs.rmSync(SANDBOX, { recursive: true, force: true }); } catch (_) { }
  }
})().catch(err => {
  console.error('❌ Phase 159 QA Suite FAILED:', err);
  process.exit(1);
});

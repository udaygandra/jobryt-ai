---
phase: 159
plan: 1
wave: 1
depends_on: []
---

# Plan 159.1: Precision Micro-Batch AI Scoring (`K = 2` for Multi-Key / `K = 3` for Single-Key) + Deterministic Anti-Bleed Grounding

## Objective
Cut Gemini API calls by **2×–3×** with **0.0 score drift** (empirically verified identical to single-job `K = 1` scoring on both multi-industry and same-profession Data Analyst benchmarks) and **0% cross-JD skill hallucinations** via XML `<job batch_id="J0">` isolation plus a deterministic per-job JD grounding filter.

## Empirical Benchmark Findings (Live Gemini Flash-Lite)
- `K = 5`: 0 bleed, 100% recall, **but +15 to +20 score drift** (`85→100`, `0→20`) — rejected as too noisy.
- `K = 3`: 0 bleed, 100% recall, minor `+5.4` avg drift — ideal fallback for `N = 1` single-key users to stay under 15 RPM.
- `K = 2`: **0 bleed, 100% recall, 0.0 score drift (bit-for-bit identical to `K = 1` across all 10 test JDs)** — default for `N >= 2` keys (`60 jobs = 30 calls`, comfortably inside 3-key 45 RPM = 76 jobs/min).

## Context
- `scripts/engine/llm-provider.js` (`buildDynamicScoringPrompt` + new `buildBatchScoringPrompt` & `parseBatchScoringResponse` with per-job JD grounding filter)
- `src/routes/pipeline.js` (hydrated job micro-batch accumulator + per-item `runParseScore` & fallback)

## Tasks

<task type="auto">
  <name>Implement buildBatchScoringPrompt & anti-bleed parseBatchScoringResponse in scripts/engine/llm-provider.js</name>
  <files>scripts/engine/llm-provider.js</files>
  <action>
    - Add `buildBatchScoringPrompt(candidateProfile, jobsBatch, meta = {})` that includes the candidate Master Profile ONCE, the universal scoring/skill-extraction rubric ONCE (`required_skills`, `preferred_skills`, `semantic_matches`, `score`, `skill_match`, `seniority_match`, `role_match`, `location_match`, `summary_reason`), and wraps each job in strict `<job batch_id="J0">...</job>` XML delimiters with explicit anti-bleed instructions and up to `3800` chars per JD.
    - Add `parseBatchScoringResponse(rawText, jobsBatch)` that repairs markdown fences/trailing commas, parses `results` into a `Map<batch_id, itemObj>`, and runs a **deterministic per-job JD grounding check** on `required_skills` and `preferred_skills`: any extracted skill whose tokens do not appear in that specific job's own JD/title (and isn't a recognized alias of text in that JD) is stripped immediately, guaranteeing 0% cross-JD skill bleed.
    - Export `buildBatchScoringPrompt` and `parseBatchScoringResponse`.
  </action>
  <verify>node -e "const lp=require('./scripts/engine/llm-provider'); const jobs=[{title:'Power BI Analyst',company:'RBC',description:'Power BI and DAX'},{title:'Snowflake Engineer',company:'Shop',description:'Snowflake and dbt'}]; const m=lp.parseBatchScoringResponse(JSON.stringify({results:[{batch_id:'J0',score:85,required_skills:['Power BI','DAX','Snowflake']},{batch_id:'J1',score:20,required_skills:['Snowflake','dbt']}]}),jobs); if(m.get('J0').required_skills.includes('Snowflake')) process.exit(1); console.log('ANTI-BLEED OK');"</verify>
  <done>Micro-batches isolate each job in XML tags and deterministically strip any cross-JD hallucinated skill not present in that job's own JD/title.</done>
</task>

<task type="auto">
  <name>Wire adaptive micro-batch scoring (`K = 2` multi-key / `K = 3` single-key) into src/routes/pipeline.js</name>
  <files>src/routes/pipeline.js</files>
  <action>
    - In `src/routes/pipeline.js`: accumulate hydrated jobs into micro-batches of size `poolPlan.scoreBatchSize` (`2` when `activeKeyCount >= 2`, `3` when `activeKeyCount === 1`, overridable via `overrides.scoreBatchSize`), flushing whenever the batch fills OR when hydration finishes (so trailing 1–2 jobs always flush cleanly).
    - Score each micro-batch with a single `callLLMProvider({ prompt: batchPrompt, options: { taskType: 'score', maxTotalMs: poolPlan.scoringMaxTotalMs, timeoutMs: poolPlan.batchAttemptTimeoutMs, signal: batchAbortCtrl.signal } })` call.
    - Feed each matched `J{i}` JSON entry through `runParseScore` identically to single-job scoring (`scored_by: 'Gemini'`, `scoring_model`). If any individual item is omitted/malformed, fall back cleanly for that item only without losing the rest of the batch.
    - Preserve 100% deterministic behavior when `skipLLM === true`.
  </action>
  <verify>node --check src/routes/pipeline.js</verify>
  <done>60 jobs run in 30 calls (`K = 2`) on 3 keys with 0.0 score drift and 0% cross-JD bleed, or 20 calls (`K = 3`) on 1 key.</done>
</task>

## Success Criteria
- [ ] `K = 2` default for multi-key pools (`0.0` score drift vs `K = 1`) and `K = 3` for single-key pools.
- [ ] Deterministic per-job JD grounding filter strips any skill not present in that job's own JD/title (`0%` cross-JD bleed).
- [ ] Trailing `< K` jobs flush cleanly at scan end; missing single item never drops sibling jobs.

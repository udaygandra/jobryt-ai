---
phase: 122
plan: 1
wave: 1
---

# Phase 122: Transparent AI vs Heuristic Scoring Logs, Reason Telemetry & UI Badges

## Objective
Eliminate silent heuristic fallbacks and misleading `[AI Scoring]` log labels so every job scan clearly reports:
1. Which jobs were scored by **Gemini** (`scored_by: 'Gemini'`, `scoring_model`),
2. Which jobs fell back to **Local Heuristic** (`scored_by: 'Heuristic'`) and **why** (`heuristic_reason`: timeout, rate limit / HTTP 429, malformed JSON, circuit breaker, or `skipLLM`), and
3. A clear **Gemini** vs **Heuristic** badge on each job card and scan summary in the UI.

## Context
- [src/routes/pipeline.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/pipeline.js)
- [scripts/engine/node-logic.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/node-logic.js)
- [public/js/opportunities.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js)
- [data/tracking/last_scan_result.json](file:///c:/Users/udays/Documents/jobryt-ai/data/tracking/last_scan_result.json)

## Tasks

<task type="auto">
  <name>Track exact scored_by, scoring_model & heuristic_reason in pipeline and node-logic</name>
  <files>src/routes/pipeline.js, scripts/engine/node-logic.js</files>
  <action>
    1. In `scripts/engine/node-logic.js` (`runParseScore`):
       - When LLM JSON parses cleanly, set `scored_by: 'Gemini'` on the returned object.
       - When `runParseScore` falls back to `computeHeuristicScore`, preserve `scored_by: 'Heuristic'` and set `heuristic_reason: item.json?.llm_failed ? 'LLM call failed' : 'Malformed/unparseable LLM JSON response'`.
    2. In `src/routes/pipeline.js`:
       - Track `fallbackReason` per job (`'LLM scoring timeout (15s)'`, `llmRes.error || 'LLM provider returned failure'`, `'Circuit breaker active (8+ consecutive LLM failures)'`, `'Skip LLM mode enabled'`, or `runParseScore` JSON fallback).
       - Log `[Gemini Scoring] Scored "${job.title}" at ${job.company}: ${scoredItem.score}/100 (${modelUsed})` ONLY when `scoredItem.scored_by !== 'Heuristic'`.
       - Log `[Heuristic Scoring] "${job.title}" at ${job.company}: ${scoredItem.score}/100 — Reason: ${fallbackReason}` whenever `computeHeuristicScore` is used.
       - Persist `scored_by`, `scoring_model`, and `heuristic_reason` onto the saved job payload in `pending_jobs` / `rejected_jobs`.
       - Add `scoredByGemini`, `scoredByHeuristic`, and `heuristicReasons` (counts by reason) to `currentScan.stats`, and raise `currentScan.logs` retention cap from `120` to `300`.
  </action>
  <verify>node --check src/routes/pipeline.js && node --check scripts/engine/node-logic.js</verify>
  <done>Scan logs and `last_scan_result.json` accurately distinguish `[Gemini Scoring]` vs `[Heuristic Scoring]` with explicit failure reasons and per-scan counts.</done>
</task>

<task type="auto">
  <name>Display Gemini vs Heuristic scoring badge on Opportunity Cards and scan summary</name>
  <files>public/js/opportunities.js</files>
  <action>
    1. In `public/js/opportunities.js` (opportunity card template), derive `scoredBy` from `job.scored_by` (with backward-compatible detection for existing DB rows whose `reasoning` matches the heuristic template).
    2. Render a compact pill badge near the match score:
       - **Gemini** badge (`Gemini` / `AI`) when scored by Gemini (with `scoring_model` tooltip if present).
       - **Heuristic** badge (`Heuristic`) when scored by local heuristic fallback (with `heuristic_reason` tooltip).
  </action>
  <verify>node --check public/js/opportunities.js</verify>
  <done>Every job card in the Approval Queue visibly indicates whether it was scored by Gemini or Heuristic, including legacy rows.</done>
</task>

<task type="auto">
  <name>Add Phase 122 scoring transparency verification test</name>
  <files>tests/test-phase122-scoring-transparency.test.js</files>
  <action>
    Create `tests/test-phase122-scoring-transparency.test.js` testing:
    - Valid Gemini response -> `scored_by === 'Gemini'`, `[Gemini Scoring]` log.
    - Malformed LLM JSON -> `scored_by === 'Heuristic'`, `heuristic_reason` populated, no `[Gemini Scoring]` log.
    - Timeout / error / circuit breaker -> `scored_by === 'Heuristic'`, `[Heuristic Scoring]` log with reason, `stats.scoredByGemini` and `stats.scoredByHeuristic` accurate.
  </action>
  <verify>node tests/test-phase122-scoring-transparency.test.js</verify>
  <done>All Phase 122 assertions pass with zero failures.</done>
</task>

## Success Criteria
- [ ] Zero heuristic-scored jobs are ever labeled `[AI Scoring]` or `[Gemini Scoring]` in scan logs.
- [ ] Every heuristic fallback logs and persists the exact `heuristic_reason`.
- [ ] Job cards clearly show `Gemini` vs `Heuristic` scoring badges.
- [ ] `tests/test-phase122-scoring-transparency.test.js` passes 100%.

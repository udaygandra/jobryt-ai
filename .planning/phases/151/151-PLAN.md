---
phase: 151
plan: 1
wave: 1
depends_on: []
---

# Plan 151.1: Baseline Benchmark — Prove Which Scoring Logic Is Better Before Changing Anything

## Objective
Build a repeatable, multi-industry A/B benchmark that compares **(A) our current scorer**, **(B) career-ops-style** (per-dimension evidence status + confidence tier) and **(C) ai-job-search-style** (weighted dimensions + location/language vetoes + verdict bands), each run on **full JD vs. 500-char preview of the same posting**. Only logic that measurably wins is adopted in Waves 2–3.

## Evidence already gathered (hypotheses to validate, not conclusions)
- Stored JD length in `pending_jobs` (98 rows): `adzuna` 70/71 under 600 chars (avg 591), `linkedin_jobs` 8/16 under 600 (avg 2,920), `canada_job_bank` / `arbeitnow` / `jobicy` all full (7–11k). So ~85% of scored jobs were scored from previews.
- `job-scoring.txt` rules 1–2 award 75–95 for "wishlist realism" and a flat 75–80 "sparse data grace"; `runParseScore` forces `skillsFit = 75` when the text is short. Preview-only jobs therefore cluster at a high baseline regardless of real fit.
- Full-JD fetch exists (`jd-fetcher.js` → `fetchFullJobDescription`, SSRF-safe, ATS APIs for Workday/Greenhouse/Lever/Ashby/SmartRecruiters/Workable, Adzuna unfurl) but is only used on-demand from `POST /api/jobs/:id/refresh-details`, never during the scan.
- career-ops: Global score is holistic (no formula); each dimension carries `supported|partial|unknown` evidence status and confidence is **Low when the JD is incomplete**; missing evidence is never silently neutral.
- ai-job-search `/rank`: fetches the full posting first, gates it with `posting_guard`, scores Technical 30 / Experience 25 / Behavioral 15 / Career 30, adds location + language vetoes, maps to bands (75+ Strong, 60–74 Good, 45–59 Moderate, 30–44 Weak).

## Context
- `scripts/engine/llm-provider.js` (`buildDynamicScoringPrompt`), `prompts/job-scoring.txt`
- `scripts/engine/node-logic.js` (`runParseScore`, `computeHeuristicScore`, `toLightweightJobDTO`)
- `scripts/engine/requirement-extractor.js` (`extractRoleRequirements`), `scripts/engine/jd-fetcher.js`
- `tools/career-ops/modes/_shared.md`, `tools/ai-job-search/.claude/commands/rank.md`, `.claude/agents/posting-scorer.md`

## Tasks

<task type="auto">
  <name>Create multi-industry gold fixture set (full JD + labeled truth)</name>
  <files>
    tests/fixtures/scoring-benchmark/*.json
  </files>
  <action>
    Create ≥ 24 fixtures spanning ≥ 10 professions and ≥ 6 countries (nursing, accounting, electrician/skilled trade, teaching, logistics, civil engineering, marketing, legal, hospitality, software, data, sales). Each fixture = `{ candidate profile, job (title, company, location, full JD text), gold: { required_skills[], preferred_skills[], min_years, education, certifications[], work_mode, fit_label: strong|good|moderate|weak|poor } }`. Include per candidate 1 strong, 1 adjacent, 1 clearly wrong-profession job, plus 3 JDs where the required list is only in the second half of the text (so truncation hurts). Derive from real JD shapes (no company/city hardcoding in scorer code; fixtures only).
  </action>
  <verify>`node tests/fixtures/scoring-benchmark/validate.js` asserts schema, ≥ 10 professions, ≥ 6 countries, ≥ 3 "requirements-in-second-half" JDs.</verify>
  <done>Fixture set is valid and balanced across industries; no fixture is software-only.</done>
</task>

<task type="auto">
  <name>Build A/B/C scorer harness and publish baseline report</name>
  <files>
    tests/benchmark-scoring-logic.js
    .planning/phases/151/151-BENCHMARK-REPORT.md
  </files>
  <action>
    Implement `tests/benchmark-scoring-logic.js` running each fixture through: (A) current `buildDynamicScoringPrompt` + `runParseScore`; (B) career-ops-style prompt variant (5 dimensions with evidence status + confidence tier); (C) ai-job-search-style variant (weighted dimensions + vetoes + bands). Run each on FULL JD and on `description.slice(0, 500)`. Metrics: (1) fit-label agreement / Spearman rank vs gold; (2) separation = mean(strong) − mean(poor); (3) required-skill extraction precision/recall vs gold; (4) truncation sensitivity = |score_full − score_preview| and whether confidence drops on previews; (5) cost (LLM calls, tokens, latency); (6) determinism (3 repeat runs, score stdev). Use live Gemini when a valid key exists, otherwise run the deterministic parts (extraction, vetoes, bands) offline and mark LLM metrics `skipped`. Write the table to `151-BENCHMARK-REPORT.md` with a per-component "adopt / reject" verdict.
  </action>
  <verify>`node tests/benchmark-scoring-logic.js --offline` exits 0 and writes the report; with a valid key, `--live` also fills LLM metrics.</verify>
  <done>Report states, with numbers, which components of A/B/C win; Waves 2–3 implement only components marked "adopt".</done>
</task>

## Success Criteria
- [ ] ≥ 24 multi-industry fixtures across ≥ 10 professions and ≥ 6 countries, none software-only.
- [ ] Baseline numbers for current scorer vs career-ops-style vs ai-job-search-style on full vs preview text recorded, including latency and peak heap (`process.memoryUsage().heapUsed`) delta.
- [ ] Written adopt/reject decision per component (confidence tier, evidence status, weighted dimensions, vetoes, bands).
- [ ] **Zero-Regression Gate (Wave 1):** `npm test` (`18/18` QA suites) passes untouched (`0` production behavior broken).

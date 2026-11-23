# Phase 112 Summary: Universal Responsibility Reformulation Engine, Parallel Role/Cover-Letter LLM Calls, Claim-Subset Validation & Diff Honesty

**Phase:** 112
**Status:** ✅ Complete
**Date:** 2026-11-22

---

## Changes Delivered
1. **Universal Candidate Selection (`selectRewriteCandidates` in [tailor-drafter.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-drafter.js))**
   - Separated relevance ordering (`scoreBulletRelevance` + context-first rule) from rewrite candidate selection.
   - Selects up to **2–4** candidates per resume where a bullet has **high concept/semantic match** to a JD responsibility clause (across Technology/Security, Healthcare/Clinical, Finance/Accounting, Engineering/CAD, Operations, Legal, Marketing) AND **low lexical overlap** (`< 0.45`). Bullets already containing the JD wording stay verbatim.
2. **Parallel Per-Role Rewrite Calls + Separate Cover Letter Call (`18s` Timeout, 1 Retry)**
   - Replaced the single 4.5s combined JSON call with parallel per-role bullet rewording calls (candidate bullets only, passing `recruiterRiskMap` + matched JD clause) and a separate cover letter call (`18000ms` timeout, 1 retry via `callLlmWithRetry`).
3. **Honest Fallback & `tailoring_degraded` Flag**
   - Deleted `translateBulletVocabularyInPlace`, `weaveJdClauseIntoBullet`, and `reformulateTopBulletsForJd` regex rewriting.
   - On timeout or failure, returns relevance-ordered **verbatim** bullets with `tailoring_degraded: true` and `tailoring_degraded_reason` surfaced in logs, `resume.json`, [jobs.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/jobs.js), and the modal banner (`#pkg-modal-degraded-banner` in [index.html](file:///c:/Users/udays/Documents/jobryt-ai/public/index.html) / [opportunities.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js)).
4. **Claim-Subset Validation & Prompt Alignment**
   - Updated `verifyBulletRewriteTruth` and `preserveBulletEvidenceAnchors` to enforce a strict **claim-subset check** (metrics, tools/acronyms, named entities, outcome claims in output must be a subset of source bullet + approved claims) with a loose `60%–130%` length guard; failed bullets revert to verbatim with logged reason.
   - Updated [tailor-resume.txt](file:///c:/Users/udays/Documents/jobryt-ai/prompts/tailor-resume.txt) line 27 to reword candidate bullets to surface an already-demonstrated JD concept without adding new context, result, tool, metric, or inflating verbs.
5. **Diff Honesty ([tailor-diff.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-diff.js))**
   - Verb-only swaps (opening verb adjusted while body remains `>= 90%` identical) are labeled `verb_adjusted` (or `reordered` if promoted), never `reformulated`.

## Verification
- `node tests/test-phase112.js` ([test-phase112.js](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase112.js)): All 6 assertions passed across Tech/RLS, Healthcare/PICU, and Finance/GAAP fixtures, parallel LLM calls, simulated timeout (`tailoring_degraded: true`), claim-subset rejections, and verb-only diff honesty.
- `node tests/test-phase111.js` & `node tests/test-phase110.js`: All passed.
- `docker compose restart web`: `jobryt-ai-web-1` restarted cleanly.

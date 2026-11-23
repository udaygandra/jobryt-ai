# Phase 107: Job-Specific Universal Tailoring Differentiation, Fast LLM Routing & Multi-Skill Confirmation Fix

**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization
**Goal:** Make every job receive genuinely distinct, well-reformulated, JD-specific tailoring across all professions globally while keeping repeat **Apply & Tailor** clicks instant via persisted state, and fix the multi-skill / role-gap confirmation bug so 2nd, 3rd, and Nth confirmations work reliably in `<300ms`.

---

## Plan 107.1: Universal Job-Specific Bullet Reframing & Per-Job Summary Differentiation (`scripts/engine/tailor-drafter.js`)
**Wave:** 1
**Files:**
- `scripts/engine/tailor-drafter.js`

**Tasks:**
1. Upgrade `translateBulletVocabularyInPlace()` with **universal, zero-hardcoding clause reordering & same-seniority JD verb alignment**:
   - Match each bullet to its best JD responsibility clause (`matchBulletToBestJdClause`) from `tasks`/`requirements`.
   - When a bullet has a verified trailing/participial clause (e.g., `, enforcing ...`, `, reducing ...`, `to ...`) that directly overlaps the JD's top task vocabulary, reorder/front-load that verified clause cleanly within the same sentence, OR align the opening verb to a matching same-seniority JD task verb (never inflating seniority).
   - Gate every rewrite through `verifyBulletRewriteTruth()` (fail -> verbatim).
2. Upgrade `buildDeterministicResume()` & `buildAuthenticTailoredSummary()` so distinct JDs (even in the same broad field, e.g., BI/Reporting vs Database Admin vs Fraud/ML, or ICU RN vs Clinic RN, or CNC Millwright vs Welder) select and highlight **different** top skills, **different** evidence-traced summary pillars, and **different** bullet rankings tailored to that exact JD's tasks.

---

## Plan 107.2: Multi-Skill / Role-Gap Confirmation Bug Fix & Frontend State Sync (`public/js/opportunities.js`, `src/routes/jobs.js`)
**Wave:** 1
**Files:**
- `public/js/opportunities.js`
- `src/routes/jobs.js`

**Tasks:**
1. Fix `confirmModalSkill` in `public/js/opportunities.js`:
   - Replace fragile inline `onclick="confirmModalSkill(this, '${escapeHtml(itemLabel)}', ...)"` string interpolation with safe `data-skill` / `data-job-id` attributes so quotes, slashes, and ampersands never break the 2nd click.
   - Preserve `committed: Boolean(currentModalOpts?.committed)` when re-rendering `showApplicationPrompt()`, and pass `job: currentModalJob` fallback if needed.
   - Sync the updated `appliedJob` back into in-memory `pendingJobs` / `appliedJobs` caches so closing and re-opening reflects all confirmed skills.
2. Harden `POST /api/jobs/apply` in `src/routes/jobs.js`:
   - Deduplicate `confirmed_skills` case-insensitively across `job.confirmed_skills`, `prevJson.confirmed_skills`, and `confirmedSkill`/`passedConfirmedSkills`.
   - Ensure `reconciledGaps` and `reconciledSupported` exclude all `confirmed_skills` (case-insensitively) so each confirmed skill moves cleanly to `Matched` and the remaining gaps stay interactive for the 2nd, 3rd, and Nth click.

---

## Plan 107.3: Healthy Gemini Model Waterfall & Multi-Job Differentiation Verification
**Wave:** 2
**Files:**
- `scripts/engine/gemini-models.js` (audit & remove 404/deprecated model IDs if present)
- `tests/test-phase107-per-job-tailoring-and-multi-confirm.test.js` (new)

**Tasks:**
1. Audit `scripts/engine/gemini-models.js` to ensure deprecated 404 models are not prioritized ahead of working fast-tier models.
2. Create `tests/test-phase107-per-job-tailoring-and-multi-confirm.test.js` verifying:
   - Two distinct JDs for the same candidate (and across multiple domains: Healthcare, Skilled Trades, Tech/Data) produce **distinct** bullet orderings, **distinct** JD-aligned bullet reformulations (`reformulatedCount > 0`), and **distinct** summaries — while repeat clicks on the same job return `cached: true` identically.
   - Sequential confirmation of 3+ skills/gaps (including items with `/`, `&`, `'`) accumulates all 3 in `confirmed_skills` (`length === 3`), removes them from `hard_gaps`, and leaves `master-profile.json` untouched.
3. Run Phase 107 + all regression suites and verify `0` failures.

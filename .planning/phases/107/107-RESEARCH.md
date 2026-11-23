# Phase 107 Research: Job-Specific Universal Tailoring Differentiation, Fast LLM Routing & Multi-Skill Confirmation Fix

## 1. Root Causes Identified
1. **Why Different Jobs Look Similar & Responsibilities Lack JD-Specific Reformulation:**
   - **Thin Deterministic Rewriter:** After removing hardcoded `Family 1–8` regexes in Phase 104/105, `translateBulletVocabularyInPlace()` only performed 4 verb swaps (`Built` <-> `Developed`, `Created` <-> `Designed`, `Assisted` -> `Supported`) and zero universal clause reordering or JD-task alignment.
   - **LLM Model Waterfall Stalls / 404s:** In `scripts/engine/gemini-models.js`, deprecated models (`gemini-2.5-pro`, `gemini-2.5-flash` returning HTTP 404) and stalled preview endpoints (`gemini-3-flash-preview` timing out) caused live `draftTailoredApplication()` calls to fall back to `buildDeterministicResume()`, making distinct jobs produce nearly identical output.
2. **Why Adding a 2nd Skill / Role Gap Fails:**
   - In `public/js/opportunities.js` (`confirmModalSkill`):
     - Re-calling `showApplicationPrompt(applyData.appliedJob, { jobId: targetJobId })` drops `committed: currentModalOpts?.committed`, breaks in-memory `pendingJobs`/`appliedJobs` sync, and can fail when `itemLabel` contains special characters or when `job` isn't found in `jobsDb` if it was an in-memory/unsaved card.
     - In `src/routes/jobs.js`, `confirmed_skills` must be merged from `passedJob`, `jobsDb`, AND `prevJson.confirmed_skills`, and `reconciledGaps` must exclude all `confirmed_skills` (case-insensitively) so the 2nd skill/gap updates cleanly and immediately.
3. **State Persistence & Fast Replay:**
   - Already implemented in Phase 106 (`resume.json` cache-first replay); Phase 107 ensures the frontend also syncs the cached/updated `appliedJob` in memory and shows a clear `"Cached"` / `"Re-tailor with AI"` control.

## 2. Senior-Engineer Universal Solution
- **Universal JD-Specific Bullet & Summary Tailoring (Zero Hardcoding):**
  - **IDF-Weighted Bipartite Task-to-Bullet Alignment + Safe Clause Reordering:** Match each bullet to its highest-scoring JD `tasks`/`requirements` clause; if a bullet contains a verified trailing/embedded clause (after `,` / `;` / `—`) that matches the JD's top task, front-load or align that verified clause within the same sentence, and align same-seniority verbs to the JD's exact task verb — gated by `verifyBulletRewriteTruth()` (zero fabrication, zero inflating verbs).
  - **Distinct Per-Job Summary:** Build Sentence 1 & Sentence 2 from THIS job's top matched JD tasks/requirements and the candidate's highest-scoring bullets for THIS job, guaranteeing distinct summaries and bullet orders for distinct JDs across all industries.
- **Fast Healthy LLM Routing:** Audit and update `gemini-models.js` / `llm-provider.js` to prioritize healthy low-latency models and skip 404/deprecated tiers immediately.
- **Bulletproof Multi-Skill Confirmation:** Fix `confirmModalSkill` state continuity (`committed`, in-memory list sync, safe `data-skill` attribute instead of inline JS string escaping, `job` fallback payload) and `jobs.js` case-insensitive deduplication.

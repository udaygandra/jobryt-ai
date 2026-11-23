# Phase 109: Career-Ops Risk-Map Reformulation, Per-Bullet Approve/Deny (✓/✕) & Deferred DOCX/PDF Rendering

**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization
**Goal:** Replace cosmetic 1-word verb swaps with `tools/career-ops` & `tools/ai-job-search` Recruiter-Side Risk-Map + CAR reformulation, give users per-reformulation **Approve (`✓`) / Deny (`✕`)** controls alongside skill/gap confirmations, and render Word (`.docx`) / PDF (`.pdf`) **only** when the user clicks Apply or Download (falling back to a **reordered + unchanged** ATS-boosted resume when reformulations are denied).

---

## Plan 109.1: Career-Ops Recruiter-Side Risk Map & CAR Reformulation (`prompts/tailor-resume.txt`, `scripts/engine/tailor-drafter.js`)
**Wave:** 1
**Files:**
- `prompts/tailor-resume.txt`
- `scripts/engine/tailor-drafter.js`

**Tasks:**
1. Remove the cosmetic 1-word verb-swap table (`Built -> Developed`, `Created -> Designed`, etc.) from `translateBulletVocabularyInPlace()` so deterministic mode never emits 1-verb swaps; keep genuine clause reordering (`tail` -> `head` when matching the JD's top task) and cadence normalization.
2. Implement `buildRecruiterRiskMap(profile, jdText, gapAnalysis)` in `tailor-drafter.js` (mapping the 5 universal screener doubts from `career-ops/modes/heuristics/recruiter-side.md` to verified profile evidence) and inject it into the LLM tailoring prompt (`prompts/tailor-resume.txt`) using CAR (`Action + scope + tool + outcome + proof`), gated by `verifyBulletRewriteTruth()`.

---

## Plan 109.2: Per-Reformulation Approve (✓) / Deny (✕) Controls & Deferred DOCX/PDF Rendering (`src/routes/jobs.js`, `public/js/opportunities.js`)
**Wave:** 1
**Files:**
- `src/routes/jobs.js`
- `public/js/opportunities.js`

**Tasks:**
1. Update `POST /api/jobs/apply` (`src/routes/jobs.js`) so initial preview (`commit === false && generateArtifacts !== true`) saves `resume.json` (tailored draft, risk map, proposed reformulations, diff, telemetry) **without** generating `.docx`/`.pdf` files (`artifactsGenerated: false`).
2. Add `POST /api/jobs/:id/build-artifacts` (and support `approvedReformulations` in `POST /api/jobs/apply` when `commit === true` or `generateArtifacts === true`):
   - Apply ONLY user-approved (`✓`) reformulations; revert denied (`✕`) or unapproved reformulations to the **reordered + unchanged** original bullet (preserving ATS ordering & skills boost).
   - Run `verifyFactualGrounding()`, recompute telemetry, and render `.docx` + `.pdf` on demand.
3. Update `public/js/opportunities.js` (`Structured Before / After Transformation Diff`):
   - Render **✓ Approve** and **✕ Deny** toggle buttons on every `'reformulated'` bullet card (plus `"Approve All ✓"` and `"Use Reordered Only"`), persist selections per job, and trigger `/api/jobs/:id/build-artifacts` when clicking **Word (.docx)**, **PDF (.pdf)**, or **Submit & Apply**.

---

## Plan 109.3: End-to-End Approval Gate & Deferred Rendering Verification
**Wave:** 2
**Files:**
- `tests/test-phase109-reformulation-approval-and-deferred-render.test.js` (new)

**Tasks:**
1. Write `tests/test-phase109-reformulation-approval-and-deferred-render.test.js` verifying:
   - Preview (`commit: false`) returns tailored draft, risk map, diff & telemetry with `artifactsGenerated: false` (zero `.docx`/`.pdf` files written yet).
   - Calling `/api/jobs/:id/build-artifacts` with partial approvals (`✓` on bullet A, `✕` on bullet B) applies bullet A's reformulation, reverts bullet B to its **reordered + unchanged** original text, and writes `.docx` + `.pdf`.
   - Denying all reformulations produces a **reordered + unchanged** `.docx` + `.pdf` with positive ATS keyword/ordering alignment.
2. Run Phase 109 + core regression suites and verify `0` failures.

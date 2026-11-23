# Phase 109 Summary: Career-Ops Risk-Map Reformulation, Per-Bullet Approve/Deny (✓/✕) & Deferred DOCX/PDF Rendering

**Status:** ✅ Complete
**Completed:** 2026-11-22

## What Was Implemented
1. **Career-Ops Recruiter-Side Risk Map & CAR Reformulation ([`prompts/tailor-resume.txt`](file:///c:/Users/udays/Documents/jobryt-ai/prompts/tailor-resume.txt), [`scripts/engine/tailor-drafter.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-drafter.js)):**
   - Removed the cosmetic 1-word verb-swap list (`Built -> Developed`, `Created -> Designed`, etc.) from `translateBulletVocabularyInPlace()`, retaining genuine clause-reordering and cadence normalization.
   - Added `buildRecruiterRiskMap()` (from `tools/career-ops/modes/heuristics/recruiter-side.md`) and updated `prompts/tailor-resume.txt` to enforce CAR (`Action + scope + tool + outcome + proof`) framing without lazy 1-word swaps or inflating verbs.
2. **Per-Reformulation Approve (`✓`) / Deny (`✕`) Controls & Deferred DOCX/PDF Rendering ([`src/routes/jobs.js`](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/jobs.js), [`public/js/opportunities.js`](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js)):**
   - Initial **Apply & Tailor** preview (`commit: false`) drafts & caches `resume.json` without generating `.docx` or `.pdf` files (`artifactsGenerated: false`).
   - Added `POST /api/jobs/:id/build-artifacts` which applies only user-approved (`✓`) reformulations, reverts denied (`✕`) ones to their **reordered + unchanged** original bullets (preserving ATS ordering & skills boost), re-runs `verifyFactualGrounding()`, and renders `.docx` + `.pdf` on demand.
   - Added **✓ Approve** / **✕ Deny** toggle buttons on every reformulated bullet in the diff panel and wired **Word (.docx)**, **PDF (.pdf)**, and **Submit & Apply** to build artifacts on demand.

## Verification
- [`test-phase109-reformulation-approval-and-deferred-render.test.js`](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-phase109-reformulation-approval-and-deferred-render.test.js): `2/2` passed
- Phases 103–109 combined run: **23/23 passed** (`0` failures).

# Phase 106: Universal Tailored-Package State Persistence & Instant Application-Scoped Skill Confirmation

**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization
**Goal:** Persist all tailored resume/cover-letter/telemetry state on the first AI run for any job globally, return saved state immediately on repeat **Apply & Tailor** clicks without re-calling AI, and make **Confirm & Add** / **+ Add to Skills** instantaneous (`< 200ms`, zero AI calls) while preserving all application-scoped confirmations strictly within that job.

---

## Plan 106.1: Cache-First Tailored-Package State Persistence (`src/routes/jobs.js`)
**Wave:** 1
**Files:**
- `src/routes/jobs.js`

**Tasks:**
1. On `POST /api/jobs/apply`, check `data/tailored/<cleanId>/resume.json` (and verify `.docx`/`.pdf` exist on disk). When `!forceReTailor && !confirmedSkill && !(passedConfirmedSkills?.length)` and valid cached `resume.json` exists, reconstruct `job` + telemetry from `resume.json` and return immediately (`cached: true`, zero AI calls).
2. Always persist `confirm_before_applying`, `missing_inputs`, `hard_gate_licenses`, `gap_bridging_lines`, and `truth_check_passed` in `resume.json` so cached replays match first-run output identically.

---

## Plan 106.2: Instant Application-Scoped Skill Confirmation (`src/routes/jobs.js`, `public/js/opportunities.js`)
**Wave:** 1
**Files:**
- `src/routes/jobs.js`
- `public/js/opportunities.js`

**Tasks:**
1. Recover `prevJson.confirmed_skills` from `resume.json` at the start of `POST /api/jobs/apply` so multiple confirmations before `Submit & Apply` (`commit: false`) accumulate cleanly within that job's application scope only (Master Profile remains strictly read-only).
2. When `confirmedSkill` or `passedConfirmedSkills` is supplied (and `forceReTailor !== 'full_llm'`), force deterministic update (`skipLlm: true`) so adding a skill/gap completes in `< 200ms` without re-calling Gemini AI, while updating `categorized_skills`, `confirmed_skills`, `boosted_score`, `boost_delta`, `gap_analysis`, `keyword_coverage`, and `.docx`/`.pdf`.
3. Update `confirmModalSkill()` in `public/js/opportunities.js` to pass `skipLlm: true`, and show a subtle `"Cached"` indicator / `"Re-tailor with AI"` action when replaying saved state.

---

## Plan 106.3: Universal Multi-Domain Cache & Application-Scoped Isolation Tests
**Wave:** 2
**Files:**
- `tests/test-phase106-tailor-state-cache.test.js` (new)

**Tasks:**
1. Write `tests/test-phase106-tailor-state-cache.test.js` verifying across diverse global job types (Healthcare RN, Skilled Trade, Retail, Tech/Data):
   - First apply writes `resume.json` + `.docx` + `.pdf` (`cached: false`).
   - Second apply on the same `jobId` returns saved state (`cached: true`, zero AI calls) with identical summary, skills, bullets, and telemetry.
   - Confirming Skill A then Skill B preserves both in `confirmed_skills` for that job only, without calling AI and without mutating `master-profile.json` or any other job.
2. Run Phase 106 + core regression suites and verify `0` failures.

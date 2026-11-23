# Phase 106 Research: Universal Tailored-Package State Persistence & Instant Application-Scoped Skill Confirmation

## 1. Root Cause Analysis
1. **Repeat AI Calls on Re-Opening (`POST /api/jobs/apply` in `src/routes/jobs.js`):**
   - `POST /api/jobs/apply` persists `data/tailored/<cleanId>/resume.json`, `.docx`, and `.pdf` on every tailoring run (even when `commit: false`).
   - However, it never checks if `resume.json` already exists when `!forceReTailor && !confirmedSkill`, so closing the modal and clicking **Apply & Tailor** again re-runs `draftTailoredApplication()` and calls Gemini AI every time.
2. **Slow Skill/Gap Confirmation & Lost Pre-Submit Confirmations (`confirmModalSkill` in `public/js/opportunities.js` + `src/routes/jobs.js`):**
   - `confirmModalSkill()` sends `{ forceReTailor: true, confirmedSkill }` without `skipLlm: true`, triggering a full Gemini LLM call + review + re-render just to add one confirmed skill.
   - `src/routes/jobs.js` recovers `description`, `requirements`, and `key_matched_skills` from `resume.json`, but omits `prevJson.confirmed_skills`. Before `Submit & Apply` (`commit: false`), confirming a second skill overwrites/loses the first one.

## 2. Universal Architecture
- **Cache-First Replay:** In `POST /api/jobs/apply`, if `resume.json` + `.docx` + `.pdf` exist and `!forceReTailor && !confirmedSkill && !(passedConfirmedSkills?.length)`, return the saved package immediately (`cached: true`) with all preserved `confirmed_skills`, `gap_analysis`, `keyword_coverage`, `tailoring_diff`, `confirm_before_applying`, and `missing_inputs`.
- **Fast Application-Scoped Confirmation (`< 200ms`, zero AI calls):**
  - Recover `prevJson.confirmed_skills` from `resume.json` before merging any new `confirmedSkill`.
  - When confirming a skill/gap on an already-tailored job, run deterministic update (`skipLlm: true`) + re-render `.docx`/`.pdf` + persist to `resume.json` (and `jobs.db` if `commit !== false`), leaving `master-profile.json` and all other jobs untouched.

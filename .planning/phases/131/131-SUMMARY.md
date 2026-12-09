# Phase 131 Summary: Single Canonical Skill Ledger (Main Feed Card ↔ Apply & Tailor Modal Parity)

**Status:** ✅ Complete

## Why Feed Cards & Modal Previously Diverged
- **Main Feed Cards (`runParseScore`)** rendered raw unvalidated `key_matched_skills` / `missing_skills` emitted by the scan-time scoring LLM over truncated snippets alongside raw board `job.skills`.
- **Apply & Tailor Modal (`draftTailoredApplication`)** re-extracted requirements from the enriched full JD with an empty `{}` profile in `extractJdSkillsWithLlm` and never wrote confirmed/reconciled skills back to `pending_jobs` when `commit === false`.

## Changes Delivered
1. **Single Canonical Skill Ledger (`reconcileJobSkills`)** — [scripts/engine/tailor-gap-classifier.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-gap-classifier.js): canonicalizes, noise-filters, and classifies competency candidates against `profile` into aligned `requirements`, `key_matched_skills`, `supported_by_resume`, `missing_skills`, and `hard_gaps`.
2. **Scan-Time Deterministic Grounding** — [scripts/engine/node-logic.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/node-logic.js): `runParseScore` reconciles LLM + board skills through `reconcileJobSkills` before persisting cards.
3. **Profile Forwarding, Card Seeding & Universal Skills Schema** — [scripts/engine/tailor-drafter.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-drafter.js): forwarded `profile` into `extractJdSkillsWithLlm`, seeded `initialReqs` from the deduplicated card/job skill union, and added `flattenProfileSkills(skills)`.
4. **Experience Evidence Protection** — [scripts/engine/term-matcher.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/term-matcher.js): added `isCapitalizedExperienceEvidence` so capitalized tools evidenced in experience/projects/certifications (e.g., `Epic`) survive POS filtering.
5. **SQLite & Live Card DOM Write-Back Sync** — [scripts/core/jobs-db.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/core/jobs-db.js), [src/routes/jobs.js](file:///c:/Users/udays/Documents/jobryt-ai/src/routes/jobs.js), [public/js/opportunities.js](file:///c:/Users/udays/Documents/jobryt-ai/public/js/opportunities.js): added `updatePendingJobIfPresent` on `commit: false` calls and live-updated `#job-card-<id> .js-card-required-stack` on open, confirm, and undo.

## Verification Results (`task-1528`, Exit Code `0`)
- `node --check` passed on all 7 modified files (`term-matcher.js`, `tailor-gap-classifier.js`, `node-logic.js`, `tailor-drafter.js`, `jobs-db.js`, `jobs.js`, `opportunities.js`).
- `tests/test-phase131-skill-ledger-parity.test.js` — 3/3 passed (Software CA, PICU Nursing UK, Finance US; `extractJdSkillsWithLlm` profile immunity; Feed ↔ Modal ↔ `pending_jobs` SQLite parity).
- `tests/test-phase130-skill-confirmation-qa.test.js` — 4/4 passed.
- `tests/test-phase129-skill-match-bar-integrity.test.js` — passed.
- `tests/test-phase115.js` & `tests/test-phase116.js` — all passed.

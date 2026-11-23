# Phase 112 Plan: Universal Multi-Industry Responsibility Reformulation, Parallel Role/Cover-Letter LLM Calls, Claim-Subset Validation & Diff Honesty

**Phase:** 112
**Status:** 📋 Planned
**Research:** [112-RESEARCH.md](.planning/phases/112/112-RESEARCH.md)

> **Universal Design Mandate (`GEMINI.md`):**
> JobRyt AI serves job seekers worldwide across **20+ countries** and **all industries & professions** (Healthcare, Finance, Engineering, Operations, Legal, Marketing, Education, Technology). Never hardcode examples, wordlists, or heuristics tailored to any single candidate profile or single target role. All candidate selection, concept matching, claim validation, prompts, and tests must be universal and validated across diverse professions.

---

## Plan 112.1: Universal Rewrite Candidate Selection, Claim-Subset Validation & Prompt Alignment (P, S, T)
**Goal:** Separate bullet ordering from rewrite candidate selection across all professions, replace the 78% length lock with a strict claim-subset + 60–130% length check, and align `prompts/tailor-resume.txt` + `recruiterRiskMap`.

### Tasks
1. **`scripts/engine/tailor-drafter.js` (`selectRewriteCandidates`)**:
   - Keep `scoreBulletRelevance` + context-first ordering strictly for ordering bullets.
   - Add `selectRewriteCandidates(orderedExperience, jdClauses, options = { maxRewrites: 4 })`:
     - A bullet is selected as a rewrite candidate ONLY when:
       a) It has a **high concept/semantic match** to a JD task clause (`matchBulletToBestJdClause` using universal morphological stemming + balanced multi-industry concept equivalence across Healthcare, Finance, Engineering, Operations, Security/IT, Legal, Marketing), AND
       b) It has **low lexical overlap** with that JD clause's exact wording (`lexicalOverlap < 0.45`) and does NOT already contain the JD clause's key target terms (bullets that already contain the JD term stay **verbatim**).
     - Cap total rewrite candidates at `2–4` per resume (`MAX_REWRITES_PER_RESUME = 4`), distributed across roles by highest semantic-gap priority.
2. **`scripts/engine/tailor-drafter.js` (`verifyBulletRewriteTruth` / `preserveBulletEvidenceAnchors`)**:
   - Replace the 78% truncation lock with a universal **claim-subset check**:
     - Every number/metric (`extractMetrics`), tool/acronym, capitalized named entity, and outcome claim (`improved`, `efficiency`, `reduced`, `increased`, `savings`, `optimized`, `streamlined`, `accelerated`) in the rewritten output MUST be a subset of the source bullet (or explicitly approved `confirmedSkills` / `approvedExtraClaims`).
     - Loose length guard: `60%–130%` of source bullet length (`rew.length >= src.length * 0.60 && rew.length <= src.length * 1.30`).
     - Failed check -> revert that individual bullet to verbatim and log the exact rejection reason.
3. **`prompts/tailor-resume.txt` & `scripts/engine/tailor-drafter.js`**:
   - Line 27: Replace `"CAR-reformulate"` instructions with:
     `"Reword candidate bullets to surface a JD concept the bullet already demonstrates; add no new context, result, tool, or metric."`
   - Forbid inflating verbs (`architected`, `spearheaded`, `orchestrated`, `pioneered`, `leveraged`, `facilitated`) unless present in the source bullet.
   - Pass `recruiterRiskMap` into the per-role rewrite prompt so the prompt's Risk Map guidance is grounded and active.

---

## Plan 112.2: Split Parallel LLM Calls, Honest Timeout Fallback & `tailoring_degraded` Flag (Q, R)
**Goal:** Remove the single 4500ms combined call; split into parallel per-role rewrite calls + a separate cover letter call (`18s` timeout, 1 retry), and delete all regex bullet rewriting on fallback.

### Tasks
1. **`scripts/engine/tailor-drafter.js`**:
   - Delete `translateBulletVocabularyInPlace`, `weaveJdClauseIntoBullet`, and `reformulateTopBulletsForJd` regex rewriting.
   - In `draftTailoredApplication`:
     - Build `orderedExperience` via relevance scoring + context-first ordering.
     - Select `rewriteCandidates` (`2–4` bullets max across roles).
     - Execute **parallel per-role LLM calls** (only for roles with candidates, short JSON `{ rewrites: [{ index, rewrittenBullet }] }`, `timeoutMs: 18000`, 1 retry, passing `recruiterRiskMap` + matched JD clause) AND **one separate Cover Letter LLM call** (`timeoutMs: 18000`, 1 retry).
     - Validate every returned rewrite through the claim-subset + `60–130%` length check; revert failed bullets to verbatim with logged reason.
     - On timeout or failure: return **verbatim bullets + relevance ordering only** (zero regex-appended clauses, zero `strengthenBullet` verb swaps), log a warning, and set `tailoring_degraded: true` + `tailoring_degraded_reason`.
2. **`src/routes/jobs.js`, `public/js/opportunities.js`, `public/index.html`**:
   - Persist and return `tailoring_degraded` / `tailoring_degraded_reason` on `appliedJob` and `resume.json`.
   - Surface a clear `"Tailoring degraded — showing relevance-ordered original bullets"` notice in the modal UI when `tailoring_degraded` is true.

---

## Plan 112.3: Diff Honesty (`tailor-diff.js`) & Multi-Industry Regression Fixtures (U, V)
**Goal:** Ensure `tailor-diff.js` never mislabels verb-only swaps as `'reformulated'`, and verify universal multi-industry behavior in `tests/test-phase112.js`.

### Tasks
1. **`scripts/engine/tailor-diff.js`**:
   - Detect verb-only swaps (where only the opening verb changed and the remaining bullet body is `>= 90%` identical) and label them `'verb_adjusted'` (or `'reordered'` if promoted upward) — NEVER `'reformulated'`.
   - Label `'reformulated'` ONLY when a substantive JD-derived concept/term replaced source wording in the bullet body.
2. **`tests/test-phase112.js`** (Balanced Multi-Industry & Universal Fixtures):
   - **Fixture 1 (Cross-Domain Concept Selection & Faithful Rewrite)**: Verify candidate selection + faithful rewording across diverse industries:
     - *Technology/Security*: RLS bullet vs `"Ensure unauthorized users cannot access the data"`.
     - *Healthcare/Nursing*: `"Administered Titrated IV drips and continuous cardiac telemetry in a 24-bed PICU"` vs JD task `"Monitor critically ill pediatric patients and manage acute hemodynamic medications"`.
     - *Finance/Accounting*: `"Prepared ASC 606 revenue schedules and month-end close reconciliations"` vs JD task `"Ensure GAAP-compliant financial close and revenue recognition"`.
   - **Fixture 2 (Already Contains JD Term)**: Bullets already containing the JD's target phrasing are NOT selected as candidates and remain verbatim.
   - **Fixture 3 (Simulated Timeout Fallback)**: Produces verbatim relevance-ordered bullets, sets `tailoring_degraded: true`, and adds zero regex-appended clauses.
   - **Fixture 4 (Claim-Subset Check)**: Rewrites adding an ungrounded metric, ungrounded tool/system (across tech, clinical, or finance domains), inflating verb, or ungrounded outcome (`improved` / `efficiency`) fail the claim check and revert to verbatim with a logged reason.
   - **Fixture 5 (Diff Honesty)**: Verb-only swaps (`"Built..."` -> `"Executed..."`, `"Helped..."` -> `"Delivered..."`) are never labeled `'reformulated'`.

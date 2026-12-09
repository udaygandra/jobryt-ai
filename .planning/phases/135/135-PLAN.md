# Phase 135 Plan: True JD-Specific Bullet Rewriting, Word-Level Inline Diff Approval & Clearer Skill UX

> **Milestone**: v1.2-Polish-and-Optimization  
> **Phase**: 135

## Objectives
1. **Eliminate Job-Blind Global Fake Rewrites** (`scripts/engine/voice-dna.js`, `scripts/engine/tailor-reviewer.js`)
   - Remove global replacements like `"best practices" -> "industry standards"` and `"Participated in" -> "Engineered"` that caused identical fake rewrites across unrelated jobs, and restrict `runLocalReviewerAudit()` `structuredEdits` strictly to genuine Tier-1 clichés.
2. **True JD-Specific Bullet Rewriting & Per-Bullet Word Diff** (`scripts/engine/tailor-drafter.js`, `scripts/engine/tailor-diff.js`, `src/routes/jobs.js`)
   - Feed each target job's unmatched/thin JD requirements and matched clauses directly into `selectRewriteCandidates()` and the LLM rewrite prompt, persisting per-bullet `rewriteMeta` (`targetRequirement`, `rationale`, `matchedClause`).
   - Implement zero-dependency token-level LCS `computeWordDiff(originalText, tailoredText)` in `scripts/engine/tailor-diff.js` and expose `wordDiff`, `targetRequirement`, and JD-specific `changeReason`.
   - Support batch `confirmedSkills` (atomic `+ Add All`) and `customReformulations` (inline bullet edits) across `/api/jobs/apply`, `/api/jobs/reformulations`, and `/api/jobs/build-artifacts`.
3. **Interactive Tailor Modal UX** (`public/index.html`, `public/js/opportunities.js`)
   - Clarify **Skills Found in Your Experience** (already proven in bullets — safe 1-click add + **`+ Add All`** batch button) vs. **Missing Skills to Confirm** (not found on resume — confirm only if genuinely known).
   - Render GitHub-style inline word diffs (`renderInlineWordDiff`), **"Targets JD:"** badge, **`✓ Approve` / `✕ Deny`**, **`✓ Approve All`**, and **`✎ Edit`** inline editor per rewritten bullet.

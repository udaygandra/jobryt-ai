# Phase 136 Plan: Universal High-Precision Tailoring Overhaul

> **Milestone**: v1.2-Polish-and-Optimization  
> **Scope**: Global 20+ Country, All Industries & Career Levels (Zero Hardcoding)  
> **Trigger**: Live 20-job E2E audit exposed 4 structural tailoring defects (polluted missing/confirm skill chips, 0-rewrite / word-shuffle rewrites, co-occurrence-polluted skill categories & bloated rows, and mid-sentence summary truncations).

## Root Causes Diagnosed
1. **Skill Ledger Polluted & Uncapped**: `draftTailoredApplication()` glued stale unverified `initialReqs` back onto clean `llmSkills`, while truncated fragments (`"Student of B"`, `"Sc"`, `"C/C"`), attitude openers (`"Excited about AI"`), authority/budget disclaimers (`"no direct budget"`, `"people management authority"`), and isolated bare nouns (`"Led"`, `"Any"`, `"Unit"`, `"transparency"`) slipped past filters.
2. **Meaningless Rewrites & False ClaimCheck Reverts**: Prompts allowed word-order shuffles (`C#, ASP.NET MVC` -> `ASP.NET MVC, C#`) and soft-culture targets (`transparency`, unrelated `Accessibility`), while `verifyBulletRewriteTruth()` falsely reverted ordinary Title-Case/stem-grounded tokens (`RESTful`, `Reviews`, `Software`).
3. **Co-Occurrence Category Pollution**: `inferSkillCategory()` evaluated noisy bullet co-occurrence before universal domain rules, causing `Vue.js` mentioned inside a backend bullet to be placed in `Backend Engineering`, while category rows lacked `<= 14` density caps and confirmed-skill prominence.
4. **Mid-Sentence Summary Severing & Fallback Sparsity**: Both `synthesizeEvidenceTracedSummaryPillars()` and `buildAuthenticTailoredSummary()` sliced `sentence2` on bare word counts (`words.slice(0, 22)`), producing mid-preposition cutoffs (`"...toward cleaner."`, `"...best practices around."`), without a parallel LLM summary synthesizer.

## Execution Plan
1. **Authoritative Clean Skill Ledger & Universal Noise Purge** (`canonical-skill-registry.js`, `term-matcher.js`, `tailor-drafter.js`, `src/routes/jobs.js`):
   - Reject truncated paren/slash fragments, attitude/authority/budget clauses, bare structural verbs/nouns (`led`, `any`, `unit`), and school subjects while preserving `isExplicitProfileSkill` immunity and all valid short/punctuation credentials (`A/B`, `P&L`, `M&A`, `CI/CD`, `HL7`, `FHIR`, `GAAP`, `P.Eng`, `Red Seal`, `FAA ATP`).
   - Treat clean LLM extraction (`>= 2` skills) as authoritative (only merging explicitly confirmed or profile-evidenced `initialReqs`).
   - Bump `SKILL_LEDGER_VERSION = 3` and cap surfaced `missing_skills` / `hard_gaps` / `unmatched_requirements` at `<= 12` (required before preferred).
2. **Meaningful JD Rewrites, Anti-Word-Shuffle Gate & Smart ClaimCheck** (`tailor-drafter.js`, `term-matcher.js`):
   - Add `word_shuffle_only` rejection in `verifyBulletRewriteTruth()`.
   - Relax Title-Case check in `verifyBulletRewriteTruth()` ONLY for morphological stems present in `groundedCorpus` (`RESTful` -> `rest`) and verified everyday/discourse/role vocabulary while strictly blocking ungrounded acronyms/tools (`Python`, `Vue`, `React`, `Kubernetes`, `Epic`, `SAP`).
   - Filter `SOFT_CULTURE_CLAUSE_RE`, enforce `shareConcept()` before assigning `targetRequirement`, and provide a requirement-backed sparse JD fallback in `selectRewriteCandidates()`.
3. **Taxonomy-First Skill Placement & `<= 14` Row Density** (`tailor-drafter.js`):
   - Invert `inferSkillCategory()` to Tier 1 universal `CATEGORY_RULES` (with dedicated NoSQL, Cloud/Observability, Messaging, Frontend, Backend, Security, Clinical, Finance, Engineering, Legal rules) -> Tier 2 stem affinity -> Tier 3 co-occurrence.
   - Sort confirmed + JD-matched skills to index `0..k` of each category row and enforce a crisp `<= 14` skill density cap per category row.
4. **Parallel LLM Summary Synthesis & Comma-Safe Complete Fallback** (`tailor-drafter.js`):
   - Add `draftTailoredSummaryWithLlm(profile, job, gapAnalysis, confirmedSkills, options)` wired in parallel into `draftTailoredApplication()` (rejecting truncated, cliché, JSON, and target-employer-leaking outputs).
   - Fix `synthesizeEvidenceTracedSummaryPillars()` and `buildAuthenticTailoredSummary()` to accumulate complete comma-delimited clauses up to 24 words, strip trailing conjunctions/prepositions (`around`, `toward`, `with`, etc.), and drop `sentence3` before ever cutting `sentence2`.
5. **Verification & Documentation**:
   - Create `tests/test-phase136-live-quality-overhaul.test.js` and verify all 10 QA suites (`136`, `135`, `134`, `133`, `132`, `131`, `130`, `129`, `115`, `116`) pass cleanly.
   - Restart `jobryt-ai-web-1` and run a live 15-job E2E verification against `http://127.0.0.1:3000`.

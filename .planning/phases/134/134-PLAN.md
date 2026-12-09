# Phase 134 Plan: Universal Resume-Addable Competency Purity, Self-Healing Skill Ledger & Full 6-Stage Tailoring

> **Milestone**: v1.2-Polish-and-Optimization  
> **Phase**: 134

## Objectives
1. **Universal Scraped-JD Hygiene & Structured Metadata Isolation** (`scripts/engine/requirement-extractor.js`)
   - Strip universal job-board UI chrome (`Copy link`, `What’s wrong`, `Report job`, `Save job`, `Apply now`, `Share`, `Source`) before parsing.
   - Skip structured non-skill metadata headers/prefixes (`Education`, `Tasks`, `Security and safety`, `Personal suitability`, `Employment terms`, `Workplace information`, `Employment groups`, `Refugees`) while unwrapping skill/credential fields (`Computer and technology knowledge`, `Certificates, licences...`, `Bonus`).
2. **Atomic Deconstruction, Balanced Syntax & Compound Splitting** (`scripts/engine/requirement-extractor.js`, `scripts/engine/tailor-gap-classifier.js`)
   - Handle unbalanced parentheses, strip colon prefixes (`Bonus:`, `Required:`) and duration prefixes (`7+ years of ...`), unfold boolean compounds (`A and B`, `A or B`, `A & B`, `A / B`) while protecting atomic compound terms (`CI/CD`, `M&A`, `P&L`, `Data Structures & Algorithms`, `Lockout/Tagout`), and stop splitting hyphenated terms (`Object-Oriented`) into half-words.
   - Fix `reconcileJobSkills` to unfold all items returned by `canonicalizeCompetencyString`.
3. **Universal Multi-Word POS, Geo, Degree & Resume-Addability Gates** (`scripts/engine/canonical-skill-registry.js`, `scripts/engine/term-matcher.js`, `scripts/engine/node-logic.js`, `src/routes/jobs.js`)
   - Filter unbalanced parens/colons, question fragments, dangling prepositions, academic degrees/majors (`Bachelor's`, `Master's`, `Diploma`), workplace logistics/traits (`Hybrid`, `Night`, `Availability`, `Accurate`, `Judgement`), multi-word imperative verb clauses (while protecting canonical skills and capitalized proper nouns), bare mega-vendor names, and cities/countries dynamically via `scripts/core/geo-helper.js`.
4. **LLM Prompt Alignment & Self-Healing SQLite Ledger** (`prompts/job-scoring.txt`, `scripts/engine/llm-provider.js`, `scripts/engine/tailor-drafter.js`, `src/routes/jobs.js`)
   - Enforce atomic resume-addable hard-skill output rules in scoring & extraction prompts and stamp `SKILL_LEDGER_VERSION = 2` on `GET /api/jobs/pending` so stored `pending_jobs` automatically re-reconcile and persist cleaned skills.
5. **Completing All 6 Tailoring Stages** (`scripts/engine/tailor-drafter.js`, `scripts/engine/keyword-coverage.js`, `scripts/engine/tailor-reviewer.js`, `src/routes/jobs.js`)
   - **Steps 3 & 4 (ATS Keywords & Experience):** Expand `REWRITE_EQUIVALENCE_GROUPS` & `SYNONYMS` to 25+ global cross-industry groups and prioritize `thin` JD keyword reinforcement in `selectRewriteCandidates`.
   - **Step 5 (Projects):** Add `optimizeProjectsSection()` for JD-relevance project sorting, bullet ordering, and tool-tag prioritization, and include `projects` in `computeKeywordCoverage` and `runLocalReviewerAudit`.
   - **Step 6 (Complete Review & Score):** Add deterministic `buildResumeScorecard()` across all 6 stages (`summary`, `skills`, `atsKeywords`, `experience`, `projects`, `truthAndBudget`) exposed on `/api/jobs/apply` and saved in `resume.json`.

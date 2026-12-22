---
phase: 154
plan: 1
wave: 1
---

# Plan 154.1: AI-First Authoritative Skill Extraction & Universal Semantic Matching (Eliminating Regex-First Overwrite)

## Objective
Invert JobRyt AI's skill extraction architecture from **Regex-First (with 38 hardcoded JS wordlists)** to **AI-First + Lightweight Structural Guard**, so **every profession on Earth** (Healthcare, Skilled Trades, Hospitality/Culinary, Finance, Law, Aviation, Education, Engineering, Retail, Manufacturing, Science, Creative Arts, Software) gets 100% native semantic skill extraction and matching from Gemini without adding tech-biased hardcoded wordlists to JS code.

## Architectural Diagnosis
1. **Current Inverted Pipeline:**
   - Even when Gemini already reads the full JD during scan scoring or tailoring, `node-logic.js` and `GET /api/jobs/pending` blindly run the 1,347-line regex extractor (`extractRoleRequirements`) over raw English prose and merge regex guesses back into the job's skill ledger.
   - Because regex cannot understand domain semantics, every missed skill or leaked English word forced another hardcoded `new Set([...])` or `CANONICAL_ALIASES` entry across 5 JS files (~4,600 lines, 38 hardcoded Sets, ~65% tech-skewed).
2. **World-Class Universal Architecture (3-Layer Separation):**
   - **Layer 1 (Online Primary — AI-First):** Gemini extracts `required_skills`, `preferred_skills`, and semantic `matched_skills` / `missing_skills` directly from `<job_posting>` + `<candidate>` across all 50,000+ global skills in every industry and language, stamping `_skill_source: 'llm_v1'`.
   - **Layer 1 Guard (Domain-Agnostic Structural Purity Only):** AI-extracted skills pass a slim, profession-neutral structural guard (`isStructurallyValidAiSkill`: 2–48 chars, `<= 5` words, no unbalanced parens, no salaries/`%`/dates, no employer name or job city, no full verb-clauses/sentences) — **NEVER** a tech-biased allowlist or English word-blacklist that could strip a Nurse's, Chef's, Welder's, or Paralegal's real skill!
   - **Layer 2 (Offline / Heuristic Fallback):** Only when `_skill_source !== 'llm_v1'` (offline, heuristic fallback, or pre-Phase-154 cached jobs before AI backfill) does the deterministic structural parser + external JSON taxonomy run.

## Context
- `prompts/job-scoring.txt`
- `scripts/engine/node-logic.js`
- `scripts/engine/tailor-drafter.js`
- `scripts/engine/tailor-gap-classifier.js`
- `scripts/engine/term-matcher.js`
- `src/routes/jobs.js`

## Tasks

<task type="auto">
  <name>Implement AI-First Authoritative Skill Ledger (`_skill_source: 'llm_v1'`) & Domain-Agnostic Structural AI Skill Guard</name>
  <files>
    prompts/job-scoring.txt
    scripts/engine/term-matcher.js
    scripts/engine/tailor-gap-classifier.js
    scripts/engine/node-logic.js
    src/routes/jobs.js
    scripts/engine/tailor-drafter.js
  </files>
  <action>
    1. **Create `isStructurallyValidAiSkill(term, options, profile)` (`scripts/engine/term-matcher.js`):**
       - Build a lean, 100% profession-neutral structural validator specifically for LLM-extracted competencies:
         - Enforces length `2..48` chars, `<= 5` words, balanced brackets, no leading bullet glyphs, no pure numbers/salaries/percentages (`$100k`, `30%`), no employer company name (`options.company`), no job location (`options.location` / `global-cities.json`), no academic degree phrases (`Bachelor's`, `University degree`), and no full imperative/conversational sentences.
         - **NEVER** rejects unfamiliar domain terminology (e.g., `Phacoemulsification`, `Mise en Place`, `EPA 608`, `Sterile Compounding`, `HACCP`, `Bluebeam Revu`, `TIG Welding`, `Montessori Method`) just because it isn't in a JS allowlist!
    2. **Honor `_skill_source: 'llm_v1'` as Authoritative Across Scoring, Feed & Tailoring (`node-logic.js`, `jobs.js`, `tailor-gap-classifier.js`, `tailor-drafter.js`):**
       - When `runParseScore` receives a complete LLM JSON response containing `required_skills` (or `key_matched_skills` + `missing_skills` with `>= 4` clean items on a full JD), mark `_skill_source = 'llm_v1'` and reconcile using `reconcileJobSkills(..., { trustAiSkills: true })` (applying `isStructurallyValidAiSkill` instead of aggressive regex allowlists).
       - In `GET /api/jobs/pending` (`src/routes/jobs.js`), if a job already has `_skill_source === 'llm_v1'` and `_skill_ledger_version >= 5`, **do NOT re-run regex `extractRoleRequirements` over raw prose** — only re-reconcile its clean AI-extracted `required_skills` + `preferred_skills` against the current candidate profile fingerprint (`O(1)` ms, zero regex noise re-injection!).
       - Only invoke deterministic `extractRoleRequirements` when `_skill_source !== 'llm_v1'` (offline/heuristic jobs or legacy un-extracted JDs) OR when LLM output was sparse (`< 3` skills on a long full JD).
    3. **Universal Multi-Industry Prompt Calibration (`prompts/job-scoring.txt` & `extractJdSkillsWithLlm`):**
       - Add explicit cross-industry extraction examples (Healthcare/Nursing, Finance/Accounting, Skilled Trades/HVAC, Culinary/Hospitality, Legal/Compliance, Civil Engineering, Education, Software) and optional semantic `matched_equivalents` mapping so Gemini matches domain equivalents natively (e.g. `Paediatric ICU` ↔ `PICU`, `Counterbalance Forklift` ↔ `Forklift Operation`, `US GAAP` ↔ `GAAP`) without hardcoded synonym tables.
  </action>
  <verify>
    Test AI-first extraction & reconciliation on 10 non-tech and tech JDs (Dental Hygienist, HVAC Technician, Sous Chef, ICU Nurse, Paralegal, Structural Engineer, Supply Chain Planner, K-12 Teacher, Financial Auditor, Software Developer) verifying 100% preservation of unfamiliar domain skills via `isStructurallyValidAiSkill` and zero regex noise re-injection when `_skill_source === 'llm_v1'`.
  </verify>
  <done>
    AI-extracted skills are the authoritative, profession-agnostic primary source across all global industries, protected by a slim structural guard with zero tech bias, while regex extraction is demoted cleanly to offline/fallback duty.
  </done>
</task>

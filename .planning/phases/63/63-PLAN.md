# Phase 63 Plan: Zero-Drop Skill Curation, Acronym/Subset Bridging & Anti-AI Humanized Tailoring Engine

## Executive Overview
Phase 63 implements the next evolution of Jobryt AI's resume tailoring engine, fulfilling user requirements for:
1. **Zero-Drop Categorized Skills**: Preserving 100% of candidate's verified skills across all categories (zero skills dropped or truncated). Front-loading matching skills within each category, and elevating the most relevant categories to the top.
2. **Acronym / Shortform & Subset Skill Bridging**:
   - Aligning candidate acronyms with JD full forms (e.g., `AML` ↔ `Anti-Money Laundering (AML)`, `ETL` ↔ `Extract, Transform, Load (ETL)`, `EDA` ↔ `Exploratory Data Analysis (EDA)`).
   - Bridging subset / component skills mentioned in JDs (e.g., "data wrangling", "event streaming", "dimensional modeling", "clinical analytics") to highlight how the candidate's verified responsibilities directly answer them.
3. **Anti-AI Humanization**: Eliminating all generic AI buzzwords ("spearheaded", "orchestrated", "testament", "delve", "seamlessly", "tapestry", "in today's fast-paced environment") and speaking in a natural, grounded senior practitioner voice.
4. **Universal Fact-Grounded Best-in-Class Matrix**: Delivering tailored resumes across any role, seniority level, industry domain, work arrangement, and location while strictly preserving 100% authentic background facts (dates, employers, titles).

---

## Plan 63.1: Upgrade `prompts/resume-tailoring.txt` with Zero-Drop, Acronym Alignment, Subset Bridging & Anti-AI Directives
- **Tasks**:
  1. **Zero-Drop Categorized Skills Directive**:
     - Instruct LLM that ALL candidate skills from `<profile>` must be preserved across their categories.
     - Never drop, truncate, or omit verified skills.
     - Within each category, sort the skills most relevant to {{JOB_TITLE}} and Priority 1 requirements to the front of the list.
     - Present the category with the highest relevance to {{JOB_TITLE}} at the very top of the skills block.
  2. **Acronym / Shortform & Subset Skill Bridging Directives**:
     - Instruct LLM to detect if the JD mentions full-form terminology for tools/responsibilities that the candidate wrote as acronyms (e.g., `Anti-Money Laundering`, `Extract, Transform, Load`, `Data Analysis Expressions`, `Common Table Expressions`, `Row-Level Security`, `Google Cloud Platform`). In such cases, use the dual-term pattern: `Anti-Money Laundering (AML)` or adapt to the JD phrasing.
     - Instruct LLM to bridge subset skills: if the JD emphasizes a specific technique (e.g., "data wrangling", "message queue monitoring", "dimensional schema maintenance") that is part of the candidate's responsibilities or skill list, explicitly name and highlight that sub-skill in the tailored bullets.
  3. **Strict Anti-AI Stylistic Guide (Zero AI Trace)**:
     - BAN all classic AI tropes: `spearhead`, `orchestrate`, `leverage`, `testament`, `delve`, `tapestry`, `beacon`, `seamlessly`, `vital`, `foster`, `pivotal`, `in today's fast-paced environment`, `dynamic professional`, `proven track record of delivering measurable value`.
     - MANDATE natural, active senior practitioner verbs: `built`, `designed`, `wrote`, `profiled`, `analyzed`, `automated`, `cut`, `tuned`, `monitored`, `partnered`.
     - Keep sentences grounded, technical, and conversational—sounding like an experienced human data engineer/analyst explaining their work to a hiring manager.
  4. Ensure backwards compatibility with all Phase 51, 60, and 62 prompt contract assertions.

---

## Plan 63.2: Upgrade `scripts/engine/tailor-engine.js` with Multi-Category Zero-Drop Architecture, Acronym Bridging & Humanized Fallbacks
- **Tasks**:
  1. **Multi-Category Zero-Drop Skill Curation in `buildIntelligentCategorizedSkills`**:
     - Check if `profile.skills_categorized` exists (array of `{ category, items }`).
     - If so, process every category:
       - Score every item in the category against `${targetRole} ${jdText}`.
       - Sort items within the category descending by score, maintaining order for ties.
       - **Keep 100% of items** in every category (no slicing, zero skills dropped).
       - Calculate cumulative score for each category.
       - Sort the categories descending by total score so the most relevant category appears first.
       - Return `{ [cat.category]: sortedItems, ... }`.
     - If only flat `skills` exists, partition all items into balanced categories without truncating.
  2. **Acronym & Subset Skill Bridging Engine in `buildIntelligentTailoredExperience`**:
     - Build an acronym dictionary (`AML` -> `Anti-Money Laundering`, `ETL` -> `Extract, Transform, Load`, `DAX` -> `Data Analysis Expressions`, `RLS` -> `Row-Level Security`, `EDA` -> `Exploratory Data Analysis`, `GCP` -> `Google Cloud Platform`, `CTEs` -> `Common Table Expressions`).
     - When JD contains the full form, automatically bridge the bullet text to include `Full Form (ACRONYM)`.
     - When JD contains subset terms (e.g. `data wrangling`, `message queue`, `event streaming`, `clinical data`), surface and connect them in the relevant bullet points.
  3. **Anti-AI Humanized Fallback Generators**:
     - Rewrite summary and cover letter fallbacks to eliminate robotic AI clichés.
     - Tone: grounded, confident, clear, and direct.

---

## Plan 63.3: Automated Test Suite & Multi-Role Verification
- **Tasks**:
  1. Create `tests/test-phase63-zero-drop-skills-humanized.test.js`:
     - Test 1: Full 53-skill master profile preservation test (all 53 skills accounted for, zero dropped).
     - Test 2: Category elevation test (e.g. for Klick Data Solutions, `Databases & Cloud` / `Data Management` rank higher; for Galent Power BI, `BI & Visualization` ranks at the top).
     - Test 3: Within-category skill front-loading test (e.g. `Snowflake` at front of Databases for Klick; `Power BI`/`DAX` at front of BI for Galent).
     - Test 4: Acronym & subset skill bridging test (e.g. `AML` expanded to `Anti-Money Laundering (AML)` when JD mentions it; subset terms like `data wrangling` bridged).
     - Test 5: Anti-AI tone test: assert zero occurrences of banned AI buzzwords (`spearhead`, `orchestrate`, `testament`, `delve`, `seamlessly`, `tapestry`, `in today's fast-paced`).
     - Test 6: Full pipeline tailoring test with master profile.
  2. Run full regression suite across Phases 50–63 (75+ tests).
  3. Restart Docker container `jobryt-ai-web-1` and verify live environment.

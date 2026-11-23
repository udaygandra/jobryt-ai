# Phase 113 Research: Opt-In Reformulations, Zero Silent Bullet Deletion & Thorough Universal JD Gap Extraction

## Root Causes Found
1. **Reformulations Were Approved by Default (Opt-Out instead of Opt-In)**:
   - `public/js/opportunities.js:2520`: `const isApproved = window.currentApprovedReformulations[reformKey] !== false;` and `if (... === undefined) window.currentApprovedReformulations[reformKey] = true;`
   - `src/routes/jobs.js:681`: `const isApproved = approvedReformulations[key] !== false;`
   - Result: Every proposed rewrite appeared pre-approved and was baked into DOCX/PDF even if the user never clicked `✓ Approve`.
2. **Master Resume Bullets Were Silently Deleted**:
   - `scripts/engine/tailor-drafter.js:1100-1137`: `buildDeterministicResume` sliced bullets with `.slice(0, maxBulletsPerRole)` (`6`) and `.slice(0, unrelatedMax)` (`2`), silently dropping master bullets without asking.
3. **Incomplete JD Skill / Gap List & Half-Word Splitting**:
   - `scripts/engine/tailor-drafter.js:1303`: If `job.requirements` or `job.key_matched_skills` had even 1 item from the feed card, `draftTailoredApplication` skipped `extractRoleRequirements(jdText)` on the full JD, leaving the gap list incomplete.
   - `scripts/engine/requirement-extractor.js:306-358`:
     - Did not split `"Skill A and Skill B"` clauses cleanly, causing `>4`-word chunks to be dropped on line 315 while `SKILL_TOKEN_RE` (line 325) then extracted isolated capitalized words (`"Data"`, `"Analysis"` separately instead of `"Data Analysis"`).
     - Lacked compound-phrase-first extraction and a strict Hiring-Manager standalone generic-noun gate, allowing half-words and random generic words to leak into gaps.

## Universal Multi-Industry Design
All fixes must generalize across all professions and 20+ countries (Healthcare/Nursing, Finance/Accounting, Software/Cloud, Civil/Mechanical Engineering, Operations/Supply Chain, Legal/Compliance, Marketing/Sales) with zero single-profile or single-role hardcoding.

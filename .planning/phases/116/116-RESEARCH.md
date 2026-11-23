# Phase 116 Research: E2E Audit Findings Across Multi-Industry Global Personas

## E2E Diagnostic Findings (Healthcare/UK & Finance/US Personas)
Running `draftTailoredApplication` + `generateTailoringDiff` + `computeKeywordCoverage` end-to-end across diverse global profiles revealed 4 systemic root-cause bugs:

1. **Master Profile Skills With Parentheses or Commas Falsely Sent to `Skills to Confirm` (`tailor-gap-classifier.js` & `opportunities.js`)**:
   - `normalizeSkillToken` only normalized `[._/\\-]+` and left `( ) , ;` intact.
   - When a candidate's `profile.skills` contained grouped entries like `"US GAAP (ASC 606, SOX)"` or `"Ventilator Management, Triage"`, `satisfiesSkillSubsumption` failed to match `"ASC 606"`, `"SOX"`, or `"Ventilator Management"`, pushing the candidate's **own declared master skills** into `supportedByResume` (`Skills Found in Your Experience`) or `gap`!

2. **Broken Grammar & AI Slop in Summary Synthesis (`tailor-drafter.js`)**:
   - `buildAuthenticTailoredSummary` concatenated `"Demonstrated background in "` directly before raw past-tense experience bullets (e.g., `"Demonstrated background in administered..."`, `"Demonstrated background in prepared..."`), producing ungrammatical AI slop.

3. **Responsibility Verb Clauses Leaking Into `gap` (`requirement-extractor.js` & `term-matcher.js`)**:
   - `extractRoleRequirements` ran `extractSkillCandidatesFromLines` over `Responsibilities:` lines too, and `term-matcher.js` did not reject imperative/task verb openers like `lead`, `monitor`, `oversee`, `coordinate`, `execute`, `perform`, `conduct`, `design`, `drive`, `prepare`, `streamline`, `collaborate`.
   - Result: task clauses like `"Monitor critically ill patients"` and `"Lead GAAP-compliant financial close"` leaked into `gap` alongside truncated fragments (`"Lead GAAP-compliant"`).

4. **Frontend `declaredSkillsIndex` Missing Unfolded Parenthetical/Comma Skills (`public/js/opportunities.js`)**:
   - Client-side `declaredSkillsIndex` only indexed raw skill strings without unfolding `"Group (Skill A, Skill B)"` or comma-separated skills, allowing already-declared skills to appear in confirmation lists.

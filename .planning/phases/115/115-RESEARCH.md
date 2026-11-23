# Phase 115 Research: LLM-Powered Exact Skill Extraction, Single-Source Gap Reconciliation & Responsibility Alignment

## Root Causes Found
1. **Period-Concatenated List Items & Job-Board Boilerplate (`requirement-extractor.js`)**:
   - Scraped job postings (e.g. government job boards, ATS HTML tables) frequently concatenate list items with periods (e.g., `"Tool A. Tool B. Platform C"` or `"Trait A. Trait B"`).
   - `COMPOUND_SKILL_RE` allowed `.` inside words and `extractSkillCandidatesFromLines` did not split on `\. `, gluing 2–3 unrelated items into one broken string while also leaking `"js"` from `"Angular.js"` or `"Node.js"`.
   - Non-skill sections like `"Work conditions and physical capabilities"`, `"Personal suitability"`, and `"Who can apply"` / EEO newcomer notices were not closed by `NON_REQUIREMENT_HEADER_RE`.
2. **Two Disconnected Skill/Gap Pipelines (`keyword-coverage.js` vs `tailor-gap-classifier.js`)**:
   - `Skill Match` (`computeKeywordCoverage`) ran `extractJDKeywords(...)` independently from `Missing Skills to Confirm` (`classifyCompetencyGaps`), producing mismatched counts and different lists.
3. **Deterministic Regex Extraction Without LLM Semantic Filtering**:
   - Deterministic heuristics alone cannot always distinguish a true job qualification from scraped UI/boilerplate prose across 20+ countries and all industries. Adding a fast LLM-powered skill extractor (`extractJdSkillsWithLlm`, with clean deterministic fallback) ensures the skill & gap list reflects what an actual ATS / Hiring Manager evaluates, and feeds those exact qualifications directly into the responsibility rewording prompt.

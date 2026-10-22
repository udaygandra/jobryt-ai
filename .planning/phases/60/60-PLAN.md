# Phase 60 Plan: Unified High-Impact ATS Resume & Cover Letter Tailoring Engine

## Objective
Synthesize the best elements of the external "Tailored Resume Generator" skill with Jobryt AI's universal multi-discipline tailoring engine.
Upgrade `prompts/resume-tailoring.txt` and `scripts/engine/tailor-engine.js` with 3-tier requirement prioritization, formulaic professional summaries, action-verb impact architecture, dual-term ATS optimization, and strategic interview talking points—all while preserving strict JSON schema guarantees, zero fabrication, and universal career coverage.

---

## Plans

### Plan 60.1: Upgrade `prompts/resume-tailoring.txt` with Union Specification
- **File:** `prompts/resume-tailoring.txt`
- **Actions:**
  - Infuse 3-Tier Requirement Mapping: Priority 1 (deal-breakers) -> Priority 2 (important qualifications) -> Priority 3 (nice-to-haves).
  - Implement Formulaic Executive Summary: [Years of Exp + Target Role] -> [Top Required Skills] -> [Quantified Value Prop & Business Outcomes].
  - Add Action-Verb Impact Formula: `[Action Verb] + [What/Tool] + [How/Why] + [Measurable Result/Impact (% / $ / time / scale)]`.
  - Add Dual-Term ATS Optimization: Include both acronyms and expanded names where appropriate (`SQL (Structured Query Language)`, `KPIs`, `A/B testing`, `EHR`).
  - Strengthen 3-Paragraph Cover Letter instructions to directly address the employer's Priority 1 operational challenges.
  - Add `key_matching_strengths` and `interview_talking_points` to output JSON schema for downstream UI consumption.
  - Preserve all domain bridges required by existing regression tests (`Healthcare & Clinical:`, `Finance & Accounting:`, `Marketing & Commercial:`, `Operations & Supply Chain:`).

### Plan 60.2: Synchronize `scripts/engine/tailor-engine.js` with the Unified Engine
- **File:** `scripts/engine/tailor-engine.js`
- **Actions:**
  - Update LLM prompt inside `tailorJobApplication` to incorporate the 3-tier requirement prioritization, formulaic summary, and dual-term ATS rules.
  - Parse `key_matching_strengths` and `interview_talking_points` from the LLM JSON response and persist them into `resume.json` and the applied job record.
  - Upgrade the dynamic fallback generator to output formulaic summaries when LLM is unavailable.

### Plan 60.3: Automated Test Suite & Regression Verification
- **File:** `tests/test-phase60-unified-tailoring-engine.test.js`
- **Actions:**
  - Test A: Verify `prompts/resume-tailoring.txt` contains 3-tier requirement prioritization and dual-term ATS directives.
  - Test B: Verify `prompts/resume-tailoring.txt` preserves all universal career bridges required by `test-phase51`.
  - Test C: Verify `tailor-engine.js` parses and persists `key_matching_strengths` and `interview_talking_points`.
  - Test D: Verify dynamic fallback produces formulaic 3-step executive summary.
  - Test E: Run full regression suite across Phases 50–60.

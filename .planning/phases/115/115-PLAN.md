# Phase 115 Plan: LLM-Powered Exact Skill Extraction, Single-Source Gap Reconciliation & Qualification-Aligned Reformulation

**Phase:** 115
**Status:** 📋 Planned
**Research:** [115-RESEARCH.md](.planning/phases/115/115-RESEARCH.md)

> **Universal Design Mandate (`GEMINI.md`):**
> JobRyt AI serves job seekers across **20+ countries** and **all industries & professions** (Healthcare, Finance, Engineering, Operations/Logistics, Marketing/Sales, Legal/Compliance, Education/HR, Software/Cloud). Never hardcode single-profile or single-role examples. All LLM prompts, deterministic fallbacks, and tests must generalize universally across diverse global professions.

---

## Plan 115.1: Period-Delimiter Fix, Job-Board Boilerplate Closure & LLM Skill Extractor
**Goal:** Eliminate glued period-delimited strings (`"A. B. C"`), stray fragments (`"js"`), and physical/personal-suitability boilerplate, and add an LLM-powered exact JD skill extractor (`extractJdSkillsWithLlm`) with deterministic fallback.

### Tasks
1. **`scripts/engine/requirement-extractor.js`**:
   - Close non-skill suitability/physical/EEO sections (`work conditions`, `physical capabilities`, `personal suitability`, `who can apply`, `employment groups`, `work setting`, `benefits`) in `NON_REQUIREMENT_HEADER_RE`.
   - Split lines on sentence/period list boundaries (`(?<!\.[a-zA-Z0-9])\.\s+`) while protecting dotted technical names (e.g. `ASP.NET`, `Node.js`, `P.Eng`), and remove stray `.` gluing inside `COMPOUND_SKILL_RE`.
   - Reject bare 2-letter file-extension fragments (e.g. `js`, `py`, `ts`) when standalone.
2. **`scripts/engine/tailor-drafter.js` (`extractJdSkillsWithLlm`)**:
   - Add `extractJdSkillsWithLlm(jdText, jobTitle, options)` using `callLlmWithRetry` (`18s` timeout, 1 retry) to extract a concise JSON array (`10–25` items) of **authentic hard skills, tools, software/platforms, certifications/licenses, and named domain methodologies** from the JD (zero soft traits, zero physical conditions, zero EEO boilerplate, zero sentence fragments).
   - Run `extractJdSkillsWithLlm` in `draftTailoredApplication` (when `!skipLlm`), filter through `isLegitimateCompetency`, and fall back cleanly to the improved deterministic `extractRoleRequirements` if offline/timed out.
   - Pass the extracted JD qualifications into the per-role bullet rewording prompt so responsibilities are reformulated directly around the JD's true qualifications.

---

## Plan 115.2: Single Source of Truth for Skill Match & Missing Skills to Confirm
**Goal:** Guarantee that `Skill Match` (`Matched` / `In Your Experience` / `Missing`) and `Missing Skills to Confirm` always show the exact same clean skill list and matching counts.

### Tasks
1. **`scripts/engine/keyword-coverage.js` & `src/routes/jobs.js`**:
   - When `gapAnalysis` is provided to `computeKeywordCoverage`, derive `matchedCount`, `supportedCount`, `missingCount`, and `itemized` directly from `gapAnalysis.existing`, `gapAnalysis.supportedByResume`, and `gapAnalysis.gap` (preserving 1x thin-frequency check against the resume text) so `Skill Match` and `Missing Skills to Confirm` are **100% synchronized**.
2. **`tests/test-phase115.js`** (Global Multi-Industry & Multi-Country Verification):
   - Test period-delimited scraped JD lists across **4 unrelated professions** (Healthcare/ICU Nursing, Finance/Audit, Mechanical/Civil Engineering, Software/Cloud) produce clean individual skills with zero `"A. B. C"` gluing, zero bare extension fragments, and zero physical/personal-suitability boilerplate.
   - Test `extractJdSkillsWithLlm` integration in `draftTailoredApplication` feeds exact JD skills into `gapAnalysis` AND per-role responsibility rewording across Healthcare, Finance, and Engineering fixtures.
   - Test `computeKeywordCoverage` with `gapAnalysis` produces identical `missingCount` and `gap.length` across all tested professions.

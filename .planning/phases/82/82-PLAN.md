---
phase: 82
plan: 1
wave: 1
---

# Phase 82: Production-Grade Linguistic NLP Skill Extraction, Boilerplate Shielding, Contextual Competency Weaving & Autonomous Tailoring Validation

## Objective
Completely eradicate random English vocabulary words, adverbs (e.g. `Technically`), adjectives (e.g. `Effective`), conjunction fragments (e.g. `Buying and`, `or 1 - 2 years`), bare gerunds (e.g. `Planning`), and HR/EEO/AI boilerplate phrases from ATS scoring and tailoring confirmation modals. Replace rigid hardcoded blacklists with production-grade linguistic Part-of-Speech (POS) analysis via the lightweight, high-performance, zero-network `compromise` NLP library. Eliminate robotic bullet weaving templates (e.g. `, leveraging [Skill] to enhance workflow efficiency and execution accuracy.`), replace with context-grounded natural integration, and empirically validate end-to-end in the browser by clicking "Apply & Tailor PDF" across diverse jobs (including Starcom Canada MarTech Specialist).

## Context
- `scripts/engine/requirement-extractor.js` — Core requirement isolation, candidate extraction, and 3-bucket classification.
- `scripts/engine/term-matcher.js` — Competency legitimacy validator (`isLegitimateCompetency`), POS filtering, n-gram gating.
- `scripts/engine/jd-analyzer.js` — Boilerplate section boundaries, must-have extraction, keyword weighting.
- `scripts/engine/tailor-engine.js` — Competency weaving (`enrichExperienceWithConfirmedSkills`), ATS scoring, and resume assembly.
- `src/routes/jobs.js` — Job application & tailoring API routes (`POST /api/jobs/apply`).
- `data/profiles/master-profile.json` & `data/profiles/confirmed-additions.json` — Profile stores.
- `public/js/opportunities.js` — Tailoring modal UI and interactive gap confirmation.

---

## Tasks

### Plan 82.1: Production-Grade Linguistic NLP Skill Gating via `compromise` (`scripts/engine/term-matcher.js`, `scripts/engine/requirement-extractor.js`)
- [x] Linguistic Part-of-Speech Skill Validator

### Plan 82.2: Modern Boilerplate, HR, EEO & AI-Disclosure Section Shielding (`scripts/engine/jd-analyzer.js`, `scripts/engine/requirement-extractor.js`)
- [x] Comprehensive Section Boundary & Noise Filtration Engine

### Plan 82.3: Context-Aware Competency Weaving & Clean Profile Routing (`scripts/engine/tailor-engine.js`, `src/routes/profile.js`)
- [x] Natural Bullet Weaving & Profile Sanitization

### Plan 82.4: End-to-End Autonomous Browser Validation Across Jobs
- [x] Autonomous Browser Validation & Cross-Job Verification
  <files>tests/test-phase82-nlp-and-tailoring.test.js</files>
  <action>
    - Create comprehensive test suite `tests/test-phase82-nlp-and-tailoring.test.js`:
      1. Tests Starcom Canada MarTech Specialist JD:
         - Asserts zero boilerplate leaks (`never replace human decision-making`, `accommodations`, `upon request`).
         - Asserts zero adverb/conjunction leaks (`Technically`, `Planning`, `Buying and`, `Effective`).
         - Asserts presence of genuine technical skills (`Datorama`, `API`, `SFTP`, `SQL`, `DoubleClick`, `Google Analytics`, `Adobe Omniture`).
         - Verifies ATS match score is realistic and not artificially penalized.
      2. Tests multi-domain jobs (Healthcare ICU RN, Senior Corporate Accountant, Cloud DevOps, Supply Chain Manager).
    - Launch local server at `http://localhost:3000`.
    - Use `browser_subagent` to autonomously navigate to `http://localhost:3000`:
      - Locate Starcom Canada job card (and other pending jobs).
      - Click "Apply & Tailor PDF".
      - Inspect the Tailored Package modal: verify clean gaps, zero noise words, and accurate ATS badge.
      - Click "+ Add to Skills" on a genuine skill (e.g. `Datorama`).
      - Verify the tailored resume re-renders cleanly with updated score and natural bullet integration.
    - Run full regression suite: `npm run test:tailor` to guarantee 100% pass rate.
  </action>
  <verify>npm run test:tailor && node --test tests/test-phase82-nlp-and-tailoring.test.js</verify>
  <done>Browser session confirms pristine modal UI; 100% test pass rate with zero regressions.</done>
</task>

## Success Criteria
- [x] Zero adverbs, bare adjectives, conjunction fragments, or bare verbs extracted as skills.
- [x] Zero HR, EEO, or AI boilerplate clauses present in ATS gap lists.
- [x] Confirmed skills are woven naturally into experience bullets with zero robotic template suffixes.
- [x] Starcom Canada JD yields clean technical tools (`Datorama`, `API`, `SFTP`, `SQL`, `DoubleClick`, `Google Analytics`, `Adobe Omniture`) and healthy ATS score.
- [x] Browser testing confirms flawless "Apply & Tailor PDF" flow without noise words.
- [x] All 76+ tailor tests + new Phase 82 test suite pass with 100% Truth-Lock compliance.

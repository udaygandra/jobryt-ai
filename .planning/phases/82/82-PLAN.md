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
<task type="auto">
  <name>Linguistic Part-of-Speech Skill Validator</name>
  <files>scripts/engine/term-matcher.js, scripts/engine/requirement-extractor.js</files>
  <action>
    - Import and initialize the local zero-dependency NLP library `compromise` in `scripts/engine/term-matcher.js`.
    - Enhance `isLegitimateCompetency(term, options, profile)` with comprehensive linguistic POS tagging:
      1. Single-word adverbs (tagged `#Adverb`, e.g. `Technically`, `Effectively`, `Efficiently`, `Directly`, `Seamlessly`, `Autonomously`) must return `false`.
      2. Standalone adjectives (tagged `#Adjective`, e.g. `Effective`, `Strong`, `Capable`, `Numerical`, `Verbal`, `Successful`, `Proven`) without an attached domain noun must return `false`.
      3. Standalone bare gerunds / verbs (tagged `#Gerund` or `#Verb`, e.g. `Planning`, `Buying`, `Create`, `Learn`, `Translate`, `Provide`, `Assist`, `Cope`) must return `false` unless part of a compound noun phrase (e.g. `Financial Planning`, `Demand Planning`, `Deep Learning`).
      4. Conjunction fragments (phrases starting with, ending with, or containing bare `#Conjunction` / `#Preposition`, e.g. `Buying and`, `or 1 - 2 years`, `hiring process upon`, `process upon request`) must return `false`.
      5. Pure numbers, cardinal values, or date ranges (tagged `#Value`, `#NumberRange`, e.g. `3-4`, `1 - 2 years`) must return `false`.
      6. Legitimate technical tools, frameworks, languages, acronyms, and proper nouns (tagged `#Acronym`, `#ProperNoun`, `#Noun` such as `SQL`, `API`, `SFTP`, `Datorama`, `DoubleClick`, `Google Analytics`, `Adobe Omniture`, `ETL`, `DAX`, `Power BI`) must be identified and returned as `true`.
    - In `requirement-extractor.js`:
      - Discard naive uppercase regex matching for the first word of sentences; use POS-aware candidate filtering.
      - Clean slash-separated tokens cleanly without generating trailing conjunctions (`Planning/Buying` -> identify as separate words and gate `Planning` and `Buying` as bare verbs).
  </action>
  <verify>node -e "const { isLegitimateCompetency } = require('./scripts/engine/term-matcher'); const bad = ['Technically', 'Planning', 'Effective', 'Buying and', 'or 1 – 2 years', 'Create', 'Learn', '3-4', 'upon request']; const good = ['SQL', 'API', 'SFTP', 'Datorama', 'Google Analytics', 'DoubleClick', 'Adobe Omniture', 'Power BI']; bad.forEach(t => console.assert(!isLegitimateCompetency(t), 'Bad allowed: ' + t)); good.forEach(t => console.assert(isLegitimateCompetency(t), 'Good rejected: ' + t)); console.log('✅ Linguistic POS Gate Verified');"</verify>
  <done>Zero adverbs, adjectives, conjunction fragments, or bare verbs pass through as skills; all legitimate tools pass.</done>
</task>

### Plan 82.2: Modern Boilerplate, HR, EEO & AI-Disclosure Section Shielding (`scripts/engine/jd-analyzer.js`, `scripts/engine/requirement-extractor.js`)
<task type="auto">
  <name>Comprehensive Section Boundary & Noise Filtration Engine</name>
  <files>scripts/engine/jd-analyzer.js, scripts/engine/requirement-extractor.js</files>
  <action>
    - Expand section boundary classification in `jd-analyzer.js` and `requirement-extractor.js` to recognize modern job description sections:
      1. AI Disclosure Sections: `AI Use`, `Artificial Intelligence`, `Automated Decision-Making`, `Use of AI tools`.
      2. Accommodations & Accessibility: `Accommodations`, `Accessibility Needs`, `Disability Accommodations`, `Accommodations are available`.
      3. Salary Transparency & Compensation: `Salary Transparency`, `Pay Range`, `Compensation`, `Actual compensation`.
      4. Company Accolades & Culture: `Great Places to Work`, `Media Agency of the Year`, `Awards & Recognition`, `About Us`, `Company Description`.
      5. Equal Opportunity & Inclusion: `Equal Opportunity Employer`, `Commitment to Diversity`, `Diversity and Inclusion`.
    - Ensure all lines falling under these non-requirement sections are 100% excluded from requirement extraction, must-have keyphrase extraction, and ATS missing keyword calculation.
    - Prevent phrases like `"never replace human decision-making"`, `"hiring process"`, `"upon request"`, `"attracts world-class talent"`, `"accommodations"`, and `"salary range"` from ever entering `atsReport.missing` or modal gap lists.
    - Enable extraction of genuine technical tools from `Responsibilities` (e.g. `Datorama`, `API`, `SFTP`, `SQL`, `DoubleClick`) while excluding conversational responsibility prose.
  </action>
  <verify>node -e "const { extractRoleRequirements } = require('./scripts/engine/requirement-extractor'); const { analyzeJobDescription } = require('./scripts/engine/jd-analyzer'); const starcomJd = require('fs').readFileSync('tests/fixtures/starcom-martech-jd.txt', 'utf8'); const brief = analyzeJobDescription(starcomJd, 'Specialist, MarTech'); const missing = brief.keyphrases.map(k => k.term.toLowerCase()); const badTerms = ['never replace human decision-making', 'accommodations', 'hiring process', 'upon request', 'technically', 'planning']; badTerms.forEach(b => console.assert(!missing.includes(b), 'Boilerplate leaked: ' + b)); console.log('✅ Boilerplate Shield Verified');"</verify>
  <done>No HR/EEO/AI boilerplate phrases contaminate the ATS report or gap list.</done>
</task>

### Plan 82.3: Context-Aware Competency Weaving & Clean Profile Routing (`scripts/engine/tailor-engine.js`, `src/routes/profile.js`)
<task type="auto">
  <name>Natural Bullet Weaving & Profile Sanitization</name>
  <files>scripts/engine/tailor-engine.js, src/routes/profile.js, data/profiles/master-profile.json, data/profiles/confirmed-additions.json</files>
  <action>
    - Remove the robotic boilerplate suffix `, leveraging ${skill} to enhance workflow efficiency and execution accuracy.` from `enrichExperienceWithConfirmedSkills` in `tailor-engine.js`.
    - Implement natural, grammatically sound bullet integration:
      1. Pre-weaving linguistic check: If `!isLegitimateCompetency(skill)`, reject it immediately from being woven into experience bullets or added to skills.
      2. If LLM is active, prompt LLM to naturally integrate the confirmed competency into the selected bullet while preserving Truth-Lock invariant facts.
      3. In deterministic mode, dynamically generate varied, grammatically natural contextual phrasing (e.g., `utilizing ${skill} for data pipelines`, `configuring ${skill} for automated ingestion`, `analyzing metrics with ${skill}`, `integrating ${skill} to optimize workflows`) matching the bullet's semantic domain.
      4. Strictly enforce that no conjunction/prepositional framing is repeated across bullets on the same resume.
    - Sanitize active and cached profile state:
      - Purge any rogue non-skills (`Technically`, `Planning`, `Query`) from `master-profile.json` and `confirmed-additions.json`.
      - In `POST /api/profile/confirmed-additions` (`src/routes/profile.js`), apply `isLegitimateCompetency` to prevent any invalid words from ever being saved.
  </action>
  <verify>node -e "const { enrichExperienceWithConfirmedSkills } = require('./scripts/engine/tailor-engine'); const mockExp = [{ bullets: [{ text: 'Wrote complex SQL queries to extract data.' }] }]; const res = enrichExperienceWithConfirmedSkills(mockExp, ['Datorama']); console.assert(!res[0].bullets[0].text.includes('enhance workflow efficiency and execution accuracy'), 'Robotic template found!'); console.log('Updated bullet:', res[0].bullets[0].text); console.log('✅ Natural Weaving Verified');"</verify>
  <done>Resume bullets read naturally; zero robotic template repetitions; profile state is clean.</done>
</task>

### Plan 82.4: End-to-End Autonomous Browser Validation Across Jobs
<task type="auto">
  <name>Autonomous Browser Validation & Cross-Job Verification</name>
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

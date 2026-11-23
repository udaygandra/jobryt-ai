# Phase 114 Plan: ATS-Grade Universal Skill & Gap Extraction Across All Industries & Countries

**Phase:** 114
**Status:** 📋 Planned
**Research:** [114-RESEARCH.md](.planning/phases/114/114-RESEARCH.md)

> **Universal Design Mandate (`GEMINI.md`):**
> JobRyt AI serves job seekers across **20+ countries** and **all industries & professions** (Healthcare, Finance, Engineering, Operations/Supply Chain, Marketing/Sales, Legal/Compliance, Education/HR, Software/Cloud). Never hardcode examples, wordlists, or heuristics for any single candidate profile or target role. All filtering, normalization, and validation must generalize universally.

---

## Plan 114.1: Strict ATS Prose-Fragment & Academic-Major Gate (`term-matcher.js`)
**Goal:** Reject prose fragments, article/quantifier phrases, verb/action clauses, vague wrapper endings, and standalone academic majors universally inside `isLegitimateCompetency`.

### Tasks
1. **`scripts/engine/term-matcher.js` (`isLegitimateCompetency`)**:
   - Reject phrases starting with articles/determiners/quantifiers (`^(?:a|an|the|any|all|some|other|similar|related|various|multiple|diverse|relevant)\b`).
   - Reject phrases starting with evaluative adjectives (`^(?:strong|advanced|excellent|proven|solid|good|great|deep|working|practical|effective|basic)\b` unless part of a recognized proper credential).
   - Reject phrases starting with experience/verb/gerund wrappers (`^(?:experience|ability|knowledge|understanding|familiarity|implementing|developing|supporting|building|creating|managing|leading|identifying|identify|analyzing|analyze|delivering|monitoring|evaluating|maintaining|ensuring|performing|conducting|collaborating|partnering|working|using)\b`).
   - Reject phrases ending in vague prose/environment nouns (`\b(?:field|discipline|environment|concepts?|initiatives?|programs?|projects?|opportunities|solutions?|techniques?|methodologies|processes|workflows?|activities|outcomes?|priorities|teams?)$`).
   - Reject standalone academic degree majors (`mathematics`, `statistics`, `economics`, `computer science`, `physics`, `chemistry`, `biology`, `sociology`, `psychology`, `business administration`, `liberal arts`) when extracted as skills.

---

## Plan 114.2: ATS Wrapper Normalization, Degree-Line Guard & Multi-Industry Verification (`requirement-extractor.js` & `tailor-gap-classifier.js`)
**Goal:** Unwrap `"Experience using X"` / `"X for <domain>"` / `"X processes"` into canonical skills `X`, skip pure education-major lists, and verify across 6+ unrelated professions and countries.

### Tasks
1. **`scripts/engine/requirement-extractor.js`**:
   - Skip pure academic degree-major enumeration lines (`post-secondary education in ...`, `bachelor's/master's degree in ...`) while preserving any explicit license/certification on that line.
   - Normalize `"X for <domain>"` -> `X`, `"Experience (?:using|with|in) X"` -> `X`, and strip trailing wrapper words (`processes`, `concepts`, `tools`, `technologies`, `techniques`, `systems`, `platforms`) when preceded by a concrete skill/acronym.
2. **`scripts/engine/tailor-gap-classifier.js`**:
   - Filter every candidate through `isLegitimateCompetency` before bucketing into `existing`, `supportedByResume`, or `gap`, and deduplicate case-insensitively.
   - Apply maximal-span suppression so no half-word leaks alongside a compound competency.
3. **`tests/test-phase114.js` (Global Multi-Industry, Multi-Country ATS Benchmark)**:
   - Validate across **6 diverse professions & countries**:
     1. *Healthcare / ICU Nursing (UK/Canada)*: `RN`, `ACLS`, `BLS`, `Epic`, `Triage`, `Ventilator Management` — rejects `"a related clinical field"`, `"Strong bedside"`, `"patient care environment"`.
     2. *Finance / Accounting (US/Switzerland)*: `CPA`, `GAAP`, `IFRS`, `SEC Reporting`, `General Ledger`, `SOX`, `Financial Modeling` — rejects `"Economics"`, `"a related discipline"`, `"supporting audit projects"`.
     3. *Civil / Mechanical Engineering (Germany/UAE)*: `AutoCAD`, `SolidWorks`, `FEA`, `BIM`, `GD&T`, `ISO 9001` — rejects `"engineering concepts"`, `"similar CAD tools"`, `"developing design solutions"`.
     4. *Operations / Supply Chain (Singapore/Australia)*: `SAP`, `Lean Six Sigma`, `Supply Chain Planning`, `Demand Forecasting`, `WMS`, `Procurement` — rejects `"Transportation environment"`, `"operational workflows"`, `"enhancement projects"`.
     5. *Marketing / Growth (India/Brazil)*: `SEO`, `Google Analytics`, `HubSpot`, `Salesforce`, `A/B Testing`, `Conversion Optimization` — rejects `"similar marketing tools"`, `"Strong presentation"`, `"identify trends"`.
     6. *Legal / Compliance (US/EU)*: `GDPR`, `CCPA`, `Regulatory Compliance`, `Contract Management`, `Due Diligence` — rejects `"a related legal field"`, `"compliance initiatives"`, `"working with stakeholders"`.

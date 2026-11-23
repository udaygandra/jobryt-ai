# Phase 105: Concept-Level Taxonomy Matching, Verb Policy, Bullet-Only Coverage, Context-First Ordering & Non-Resume Gates

**Status:** 📋 Planned
**Milestone:** v1.2-Polish-and-Optimization
**Goal:** Eliminate false taxonomy gaps, inflating/ungrounded verb swaps, summary repetition/stuffing, context-stripping bullet order, and screening-gate leakage across all job types, countries, and national taxonomies (NOC, O*NET, ESCO + LLM fallback).

---

## Plan 105.1: Pluggable Taxonomy & Concept-Level Matching Layer (Requirement K, Defect 10)
**Wave:** 1
**Files:**
- `data/taxonomies/noc.json` (new)
- `data/taxonomies/onet.json` (new)
- `data/taxonomies/esco.json` (new)
- `data/config/locales.json` (add `taxonomy` field per locale)
- `scripts/core/taxonomy-resolver.js` (new)
- `scripts/engine/tailor-gap-classifier.js`
- `scripts/engine/keyword-coverage.js`

**Tasks:**
1. Create declarative taxonomy files (`data/taxonomies/noc.json`, `onet.json`, `esco.json`) covering **all major global job families universally** (Healthcare/Clinical EHR & triage, Skilled Trades & Equipment/CNC/Forklift, Retail/Hospitality/POS/Inventory, Finance/Accounting/GAAP/ERP, Engineering/CAD/FEA/BIM, Logistics/Supply Chain, Education/LMS, Legal/Compliance, and Office/Software/Data) — mapping canonical `conceptId` entries to generic taxonomy labels and concrete tools/skills.
2. Add `taxonomy` (`"NOC"`, `"ONET"`, `"ESCO"`) to `data/config/locales.json` so country adapters supply the taxonomy without country-specific code.
3. Build `scripts/core/taxonomy-resolver.js` (`resolveTermToConcept`, `matchConceptToProfileEvidence`, with algorithmic token/lemma affinity + optional LLM fallback for any unseen term) returning `{ conceptId, status: 'matched' | 'partial' | 'gap', evidencedBy }` — flagging partial matches as `'partial'`, never `'gap'`.
4. Unify `tailor-gap-classifier.js` and `keyword-coverage.js` on `taxonomy-resolver.js` so a term never appears as both matched and gap, and `"Confirm & Add"` is never offered for `'matched'` or `'partial'` concepts.

---

## Plan 105.2: Strict Verb Policy & Honest Reformulation Labeling (Requirement L, Defect 11)
**Wave:** 1
**Files:**
- `scripts/engine/voice-dna.js`
- `scripts/engine/tailor-drafter.js`
- `scripts/engine/tailor-diff.js`

**Tasks:**
1. Define `INFLATING_VERBS` (`architected`, `spearheaded`, `orchestrated`, `pioneered`) in `voice-dna.js`; forbid introducing any inflating verb unless the source bullet already uses it.
2. Restrict verb swaps in `translateBulletVocabularyInPlace()` to same-seniority swaps backed by an explicit JD verb.
3. Update `tailor-diff.js` (`generateTailoringDiff`) so a bullet is counted/labeled as `'reformulated'` ONLY when the text changed to incorporate a verified JD term (not for cadence cleanup or ungrounded swaps).

---

## Plan 105.3: Tool-Deduplicated Summary, Bullet-Only Coverage & Context-First Ordering (Requirements M & N, Defects 12 & 13)
**Wave:** 2
**Files:**
- `scripts/engine/tailor-drafter.js`
- `scripts/engine/keyword-coverage.js`
- `scripts/engine/voice-dna.js`

**Tasks:**
1. Enforce strict single-mention tool/skill deduplication across the entire summary in `buildAuthenticTailoredSummary()` and `auditTailoredOutputBlocking()`, stripping any slot labels or trailing JD title phrases.
2. Update `computeKeywordCoverage()` in `keyword-coverage.js` so `coveragePct` and `baselineCoveragePct` are computed from **evidence in experience bullets** (and certifications), never from `summary` stuffing.
3. Enforce the **Context-First Rule** in `buildDeterministicResume()`: detect the bullet that defines a role's project/platform/domain (or index `0` when it sets context) and lock it at index `0`; rank remaining bullets below it.

---

## Plan 105.4: Non-Resume Screening Gates (`"confirm before applying"`) & UI Reconciliation (Requirement O)
**Wave:** 2
**Files:**
- `scripts/engine/jd-analyzer.js`
- `src/routes/jobs.js`
- `public/js/opportunities.js`

**Tasks:**
1. Update `jd-analyzer.js` (`segmentJdBlocks` + `extractNonResumeGates`) to classify screening/gate sections (`Security and safety`, `Work conditions and physical capabilities`, `Personal suitability`, `Screening questions`, `Who can apply`, `Languages`) into `non_resume_gates` (background checks, criminal record check, work authorization, licenses, language, physical requirements like `Sitting`), excluding them completely from keywords and resume gaps.
2. Surface `non_resume_gates` (`confirmBeforeApplying`) in `src/routes/jobs.js` and `public/js/opportunities.js` as a `"Confirm Before Applying"` section, display `'partial'` matches distinctly from `'gap'`, and never render `"Confirm & Add"` for already-evidenced terms.

---

## Plan 105.5: CDC Durham & Multi-Taxonomy Acceptance Suite
**Wave:** 3
**Files:**
- `tests/test-phase105-concept-matching-and-gates.test.js` (new)

**Tasks:**
1. Build `tests/test-phase105-concept-matching-and-gates.test.js` testing **universally across diverse professions, countries, and taxonomies**:
   - **Multi-Domain & Multi-Taxonomy Fixtures:** Healthcare/Nursing (RN ICU with O*NET/ESCO), Skilled Trades (Millwright/Electrician with physical/safety gates), Retail/Hospitality (Store Manager with POS/Inventory), Finance (Staff Accountant with GAAP/ERP), Engineering (Mechanical Engineer with CAD/FEA), Non-English (French/German ESCO), and CDC Durham Job Bank (NOC 21223 regression fixture).
   - **Assertions:** Zero false gaps when profile has concrete tools/skills for generic taxonomy labels, zero split matched/gap contradictions, zero `"Confirm & Add"` on evidenced or partial matches, zero inflating verbs (`architected`/`spearheaded`/`orchestrated`/`pioneered`), tool-deduplicated summary, bullet-only coverage lift, context-first role bullet order, and screening/physical/language/authorization gates routed to `confirmBeforeApplying` (never keywords).
2. Run Phase 105 + full regression suites and verify `0` failures.

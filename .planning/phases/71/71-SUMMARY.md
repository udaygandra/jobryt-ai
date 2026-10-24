# Phase 71 Summary: Tailoring Engine v3 — Job Brief, Evidence Selection, Honest ATS Scoring & Prompt Rewrite

**Executed & Verified:** 2026-10-24  
**Milestone:** v1.2-Polish-and-Optimization  
**Status:** ✅ Completed & Validated  

---

## 1. Executive Summary
Phase 71 fundamentally overhauls Jobryt AI's resume tailoring engine, eliminating clone/profile-copy outputs and replacing legacy keyword counts with a deterministic, local-first tailoring pipeline. 

Prior to Phase 71, tailoring suffered from five systemic failures:
1. **R1 (Argument-Key Mismatch):** `buildDynamicGenerationPrompt` received `{ targetRole, companyName, jdText }` but expected `{ jobTitle, company, jobDescription }`. The posting description and target role were silently dropped, sending an empty JD string to the LLM.
2. **R2 (Profile-Copy Resumes):** Small LLMs without explicit evidence guidance simply regurgitated the profile verbatim without tailoring to the posting.
3. **R3 (Meaningless TF-IDF ATS Scoring):** Unigram TF-IDF inflated match scores to ~85-92% regardless of true qualification.
4. **R4 (Untrusted `fit_level`):** Hallucinated fit classifications with no mathematical anchoring.
5. **R5 (Single Fragile Mega-Call):** Asking small free-tier LLMs to perform analysis, selection, synthesis, and scoring in one prompt caused frequent schema collapses and rate-limit burn.

Phase 71 implements a local-first architectural pipeline:
```mermaid
graph TD
  A[Raw Job Description] --> B[Universal JD Analyzer]
  B --> C[Term Matcher]
  C --> D[Evidence Selector]
  D --> E[Single Slim LLM Call]
  E --> F[Deterministic Assembler Fallback]
  F --> G[Hardened Truth-Lock Validator]
  G --> H[Multi-Factor ATS Scorer v3]
  H --> I[Tailored Package & ATS Report]
```

---

## 2. Implemented Waves & Key Deliverables

### Wave 0: Hotfix JD Injection & LLM Provider Plumbing ([`scripts/engine/llm-provider.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/llm-provider.js))
- Unified parameter normalization in `buildDynamicGenerationPrompt`:
  - `jdText`: handles `opts.jdText || opts.jobDescription || opts.description || opts.jd || ''`
  - `targetRole`: handles `opts.targetRole || opts.jobTitle || opts.title || opts.role || ''`
  - `companyName`: handles `opts.companyName || opts.company || ''`
- Plumbed temperature (`0.4`) and `maxOutputTokens` (`8192`) through provider calls (`callGeminiWithSystemInstruction`, `callOpenAiCompatible`, `callClaudeDirect`, `callGroqDirect`, `callOllamaLocal`).
- Validated with [`tests/test-prompt-injection-contract.test.js`](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-prompt-injection-contract.test.js) (4/4 pass).

### Wave 1: Universal Zero-Dependency JD Analyzer ([`scripts/engine/jd-analyzer.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/jd-analyzer.js))
- Zero hardcoded domain dictionaries.
- Extracts clean job title, seniority tier (`entry`, `mid`, `senior`, `lead`, `executive`), years required, work mode (`remote`, `hybrid`, `onsite`), and learned acronym expansions (e.g. `GAAP` <-> `Generally Accepted Accounting Principles`, `IR` <-> `Incident Response`).
- Weighted n-gram extraction (1-4 grams) with section weights (Title: 4.0, Required: 3.0, Responsibilities: 2.0, Preferred: 1.0).
- Automatic boilerplate removal (EEO, benefits, perks) and language detection (`lang_supported: false` on non-English JDs).
- Tested across 24 diverse industry JD fixtures in [`tests/test-jd-analyzer.test.js`](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-jd-analyzer.test.js) (5/5 pass).

### Wave 2: Term Matcher & Evidence Selector ([`term-matcher.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/term-matcher.js) & [`evidence-selector.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/evidence-selector.js))
- **Term Matcher:** Classifies brief keyphrases into:
  - `verified`: direct match, learned acronym match, or confirmed addition with provenance pointers.
  - `adjacent`: partial token overlap (>= 50%) with candidate skills. Never promoted to verified without confirmation.
  - `missing`: unevidenced terms.
- **Evidence Selector:**
  - Dynamic bullet selection scoring: recency weighting (`expIdx === 0` bonus), quantified metric bonus, verified keyword hit bonus.
  - Coverage guarantee ensures all verified must-haves are represented across selected bullets.
  - Generates role-differentiated bullet ordering and keyword priorities.
- Tested in [`tests/test-term-matcher.test.js`](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-term-matcher.test.js) and [`tests/test-evidence-selector.test.js`](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-evidence-selector.test.js) (6/6 pass).

### Wave 3: Honest Multi-Factor ATS Scorer v3 ([`scripts/engine/ats-scorer.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/ats-scorer.js))
- Replaces naive TF-IDF unigram counting with structured 100-point scoring:
  - **45 pts:** Verified Must-Have coverage
  - **15 pts:** Verified Nice-To-Have coverage
  - **15 pts:** Title Alignment (candidate-endorsed titles only)
  - **10 pts:** Multi-section Keyword Placement (skills + bullets)
  - **05 pts:** Seniority & Years Alignment
  - **10 pts:** Resume Parseability
- Computes `matchable_ceiling` and `score_vs_ceiling` so candidates see their honest achievable ceiling.
- Deterministic `deriveFitLevel(brief, matchReport, profile)`: returns `'strong' | 'moderate' | 'low'`.
- Tested in [`tests/test-ats-scorer.test.js`](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-ats-scorer.test.js) (3/3 pass).

### Wave 4: Prompt v3, Assembler, Engine Refactor & Validator Hardening
- **Prompt v3 ([`prompts/resume-tailoring.txt`](file:///c:/Users/udays/Documents/jobryt-ai/prompts/resume-tailoring.txt)):** Strict XYZ bullet formula (`accomplished X as measured by Y by doing Z`), 55-75 word 3-sentence summary formula, style bans, no first-person pronouns in resume body, and universal career guidance.
- **Deterministic Assembler ([`scripts/engine/tailor-engine.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-engine.js)):** Fallback assembler (`assembleDeterministicPackage`) that stitches evidence, JD-matched skills, verbatim qualifiers, and verified bullets into a schema-compliant package with 0 LLM calls if needed.
- **Validator Hardening ([`scripts/engine/validate-tailored.js`](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/validate-tailored.js)):**
  - Dual signature support: `(tailoredPackage, ctx)` and legacy `(profile, tailoredPackage, opts)`.
  - `STYLE_BANNED`: flags banned buzzwords (`spearhead`, `leverage`, `orchestrate`, etc.).
  - `FIRST_PERSON`: flags `I`, `me`, `my`, `we` in resume summary/bullets with Roman numeral immunity (`Algebra I`, `Tier I`).
  - `INTENSIFIER_NOT_IN_SOURCE`: prevents fabricated ownership (`solely`, `single-handedly`).
  - `TEXT_HYGIENE`: catches markdown leaks and leaked placeholders.
  - Tested in [`tests/test-validator-hardening.test.js`](file:///c:/Users/udays/Documents/jobryt-ai/tests/test-validator-hardening.test.js) (5/5 pass).

---

## 3. Verification & Metrics
- All Phase 71 unit and integration suites pass 100%:
  - Prompt Injection Contract: 4/4 pass
  - JD Analyzer Suite: 5/5 pass
  - Term Matcher Suite: 3/3 pass
  - Evidence Selector Suite: 3/3 pass
  - ATS Scorer Suite: 3/3 pass
  - Validator Hardening Suite: 5/5 pass
  - Assembler Suite: 3/3 pass
  - Pipeline Suite: 1/1 pass
- Full tailoring test suite (`npm run test:tailor`): 76/76 tests passing.

# Phase 71 Research: Why Tailored Resumes Look Identical & How To Fix It

**Date:** 2026-10-24
**Scope:** Read all tailoring logic (`tailor-engine.js`, `llm-provider.js`, `prompts/resume-tailoring.txt`, `validate-tailored.js`, PDF/DOCX generators), inspect real outputs in `data/tailored/*`, and research industry practice.

---

## 1. Root-Cause Diagnosis (evidence from this repo)

| # | Finding | Evidence | Impact |
|---|---------|----------|--------|
| **R1** | **The job description, job title and company never reach the LLM.** `tailorJobApplication` calls `buildDynamicGenerationPrompt({ jdText, targetRole, companyName, ... })` but the builder reads `jobDescription`, `jobTitle`, `company`. | Rendered a prompt with `jdText:'UNIQUE_JD_MARKER...'`, `companyName:'AcmeCorp'`: marker and company are **absent**; prompt contains `Target Role` / `Target Company` defaults. | Explains everything below: same summary for every job, empty `headline_keywords`, `Target Role` leaking into output (`title:"Target Role"` in Mosaic job), cover letters saying "Target Company". |
| **R2** | **Output is a copy of the profile.** Across 4 different jobs (BI analyst, Business Systems Analyst, Client Business Analyst) summaries are the same sentence about "energy trading, banking, healthcare"; bullet 0 and 1 are identical. | `data/tailored/*/resume.json` comparison. | Tailoring is effectively absent. |
| **R3** | **ATS score is meaningless.** `computeTfIdfAtsScore` tokenizes the *whole raw JD* (benefits, EEO, company blurb) into unigrams and divides matched by total. | Recorded `ats_keyword_fit` = 11, 15, 11 for strong matches. | User sees a low/random number; no actionable gap list. |
| **R4** | **`fit_level` is not a contract.** LLM returned `96`, `"high match"`, `"high"`, `"strong"` for the same field. | resume.json files. | Low-fit gate (`fit_level==='low'`) cannot be trusted. |
| **R5** | **One mega-call does everything** (headline, summary, 53 skills, all roles' metadata, bullets, cover letter, fit, gaps) at default temperature, on small/lite models. Claude path caps `max_tokens: 4096`. | `llm-provider.js` request bodies: no `temperature`, system text sent as a *user* turn for Gemini. | Shallow, inconsistent, truncation-prone output; wasted tokens on facts the engine already owns. |
| **R6** | **Zero-drop skills dump** renders all 53 skills in 8 categories for every job; "Key Focus" is just the first N skills of the first category. | PDF text extraction. | Looks identical for every job; the JD-relevant skills are not visibly prioritized. |
| **R7** | **PDF headline is letter-spaced** (`characterSpacing: 1.05`). Text extraction returns `D a t a A n a ly s t`. | `pdf-parse` output of latest resume. | Greenhouse/Workday parsers read the headline as single letters: the exact-title ATS boost is lost. |
| **R8** | Validator accepts banned boilerplate (`Proven track record`, `Expert`) and counts numbers like `112,000` incorrectly (fixed in Phase 70) but has no outcome/intensifier/level-inflation rules. | resume.json outputs contain "Proven track record", "Expert in". | Hallucination surface remains. |
| **R9** | Free-tier quota (20 requests/day/model) means a multi-call LLM pipeline is not affordable. | `docker logs`: HTTP 429 RESOURCE_EXHAUSTED. | Design must do heavy lifting **locally (0 tokens)** and use **1 LLM call** (2 on repair). |

---

## 2. Industry Research Findings (searched 2026-10-24)

1. **ATS matching = parse -> tokenize (n-grams) -> compare to JD requirement terms.** Exact string match is the safe baseline; tense/plural variants and acronym vs expansion are tracked separately (write `Search Engine Optimization (SEO)`). *(Jobscan methodology.)*
2. **Hard skills carry the heaviest weight; soft skills are best shown inside bullets.** Job-title exact match is one of the most emphasized signals. Jobscan recommends a **75-80%+** match; chasing 100% invites keyword stuffing.
3. **Safe LLM tailoring is a pipeline, not a single rewrite:** (1) extract requirements and map each to evidence or `MISSING`, (2) anti-hallucination constraint check, (3) rewrite bullets with the **XYZ formula** (*Accomplished X, measured by Y, by doing Z*), preserving real metrics and never inventing numbers. Show original vs rewritten for verification.
4. **PDF parsing pitfalls:** letter-spacing/tracking breaks word boundaries (Greenhouse explicitly flags spaces between letters), multi-column/tables/header-footer contact info, non-standard glyphs. Verify with a copy-paste/plain-text extraction test.
5. **Human skim (about 6 seconds):** summary of 1-3 sentences (who you are + signature proof + value for *this* role); bullets 1-2 lines, action verb first, metric-forward, no fluff.

> Note: sources recommend verbs such as "Spearheaded/Orchestrated". We intentionally keep our existing ban list (Phase 63) because those words read as AI boilerplate.

---

## 3. Design Decision: Hybrid Local-First Pipeline

```
JD + Profile
  -> [local] JD Analyzer      -> job_brief (weighted keyphrases, must/nice, seniority, years, certs, domain)
  -> [local] Term Matcher     -> each keyphrase = verified | adjacent | missing (+ evidence refs)
  -> [local] Evidence Selector-> top-N source bullets per role, ranked by JD relevance, coverage-guaranteed
  -> [LLM x1] Rewrite         -> summary, bullet rewrites (XYZ), cover letter, gaps  (small JSON)
  -> [local] Assembler        -> locked facts + JD-ordered skills + deterministic headline keywords
  -> [local] Validator + ATS Scorer v3 (+ fit_level derivation)
  -> [LLM x1 only if needed]  -> targeted repair (missing-but-verified keywords, validation errors)
  -> PDF/DOCX + parse round-trip check
```

Why: different JDs now produce different **selection, ordering, headline keywords, skills order, summary, cover letter** even when the LLM is rate-limited (deterministic fallback is JD-specific, not profile-generic). Facts remain engine-owned (truth-locked); the LLM only writes prose from a curated evidence packet.

## 4. Universality Guardrails (user directive)
- No hardcoded roles, skills, employers, industries, tools, or countries in production code.
- Keyphrase extraction uses structural heuristics (section cues, n-grams, capitalization, acronyms, context phrases like "experience with") plus the **candidate's own vocabulary**; acronym pairs are learned from `Expansion (ABC)` patterns in the JD/profile.
- Language-generic stoplists only (function words, generic business filler). Non-English JDs degrade gracefully (`brief.lang_supported=false` -> LLM-only brief, no local keyword score claim).
- Test fixtures cover many unrelated professions and seniorities to prove it.

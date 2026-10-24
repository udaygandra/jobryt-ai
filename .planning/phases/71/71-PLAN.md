# Phase 71 Plan: Tailoring Engine v3 — Job Brief, Evidence Selection, Honest ATS Scoring & Prompt Rewrite

**Milestone:** v1.2-Polish-and-Optimization
**Status:** 📋 Planned (supersedes the earlier validator-only Phase 71 draft; its rules are Wave 4)
**Dependencies:** Phase 70 Complete
**Research:** [71-RESEARCH.md](71-RESEARCH.md)
**Approach:** In-place updates to original files (no `v2` folders, no migrations). New modules are additive.
**Architectural Directive:** Universal for any user, career, seniority, work type, and country. **Zero hardcoded roles/skills/employers/tools in production code.** Truth-lock (zero fabrication) stays absolute.

---

## 1. Problem Statement (from research)
Resumes look identical because **the JD never reaches the LLM (R1)**, the output is a profile copy (R2), the ATS score is meaningless (R3), `fit_level` is untrustworthy (R4), and one mega-call writes everything on small models (R5). See research table R1-R9.

## 2. Goals & Measurable Outcomes
| ID | Goal | Measure |
|----|------|---------|
| G1 | JD, title, company always reach the prompt | Regression test: unique JD marker present in rendered prompt; no `Target Role`/`Target Company` leaks |
| G2 | Different JDs yield different resumes | Same persona x different JDs: summary Jaccard <= 0.55; bullet selection/order differs; headline keywords differ |
| G3 | Honest, actionable ATS score | Weighted keyphrase coverage with verified-only credit, breakdown, matched/missing/adjacent lists, `matchable_ceiling` |
| G4 | Deterministic `fit_level` enum | `strong|moderate|low` derived from coverage + hard requirements, never from LLM |
| G5 | 1 LLM call (2 on repair), small output | Output JSON excludes skills dump & employment metadata |
| G6 | Truth-lock preserved | 0 unverified skills/metrics/titles/employers across the benchmark matrix |
| G7 | Works without LLM | Rate-limited fallback still JD-specific and passes validation |

---

## 3. Waves

```mermaid
graph TD
  W0[Wave 0: Hotfix JD injection + LLM options plumbing] --> W1[Wave 1: JD Analyzer]
  W1 --> W2[Wave 2: Term Matcher + Evidence Selector]
  W2 --> W3[Wave 3: ATS Scorer v3 + fit_level]
  W3 --> W4[Wave 4: Prompt v3 + Assembler + Engine refactor + Validator hardening + Repair loop]
```

### Wave 0 — Hotfix & Plumbing (ship first; fixes R1, part of R5)
**Files:** `scripts/engine/tailor-engine.js`, `scripts/engine/llm-provider.js`, `tests/test-prompt-injection-contract.test.js` (new)
1. `buildDynamicGenerationPrompt`: accept **both** key families (`jobDescription|jdText|description`, `jobTitle|targetRole|title`, `company|companyName`); engine call site passes canonical keys. Never silently default to `Target Role/Company` when a real value exists; if value truly missing, throw a descriptive warning (logged) rather than rendering placeholders.
2. `callLLMProvider` gains `options: { temperature, maxOutputTokens, topP }`:
   - Gemini: real `systemInstruction` field (not a user turn), `generationConfig.temperature` (default 0.4 for tailoring), `maxOutputTokens` 8192, keep `responseMimeType: application/json`.
   - OpenAI-compatible: `temperature`, `max_tokens`. Claude: `max_tokens` 8192 (was 4096, truncation risk), JSON-only instruction in system.
   - Backward compatible defaults for scoring/parsing callers.
3. Tests: marker JD/title/company present in prompt for both calling styles; `Target Role` absent; temperature/system plumbing verified with `httpRequestHelper` mock.
**Verify:** `node --test tests/test-prompt-injection-contract.test.js`

### Wave 1 — JD Analyzer (`scripts/engine/jd-analyzer.js`, new, zero deps)
Builds `job_brief` deterministically (0 tokens):
- **Clean & segment:** strip HTML/markdown, drop boilerplate sections (company blurb, benefits, EEO/legal, application instructions) via generic header cues; split into `responsibilities`, `required`, `preferred`, `other`.
- **Keyphrase extraction (no domain dictionaries):** n-grams (1-4) over stoplist-bounded chunks; weight = section weight (title 4, required 3, responsibilities 2, preferred 1) x saturating TF; boosts for ALLCAPS acronyms, mixed-case/symbol tokens (`C++`, `.NET`), list-bullet position, and context phrases (`experience with`, `proficiency in`, `knowledge of`, `certified`); penalties for generic filler and boilerplate.
- **Variant & acronym learning:** light stemmer; learn `Expansion (ABC)` pairs found in the JD (and later the profile) so `ABC` and expansion are one concept.
- **Requirements parse:** years required (`5+ years`, ranges), seniority tier from title/body, degree/certification/licence mentions, work mode (remote/hybrid/onsite) and location (informational, not scored), JD quality (`rich|thin|noisy`) and language-support flag (stopword-ratio detection; non-English -> `lang_supported:false`).
- **Output shape:** `{ title, cleanTitle, seniority, yearsRequired, domainHints[], keyphrases:[{term, canonical, weight, section, kind}], mustHave[], niceToHave[], responsibilities[], certs[], quality, lang_supported }`.
- **Fixtures:** `tests/fixtures/tailoring/jds/*.json` — >= 24 JDs across unrelated professions (software, data, nursing, accounting, mechanical eng., skilled trades, sales, teaching, logistics, HR, marketing, finance exec, retail, hospitality) with seniority/work-mode/country variety, one thin JD, one noisy JD (heavy boilerplate), one non-English.
**Verify:** `node --test tests/test-jd-analyzer.test.js` (top-weighted terms match hand-labelled expectations per fixture; boilerplate terms excluded; acronym pairs merged).

### Wave 2 — Term Matcher + Evidence Selector
**Files:** `scripts/engine/term-matcher.js`, `scripts/engine/evidence-selector.js` (new), tests
- **Term Matcher:** normalizes (case, punctuation, plural/tense via stemmer, hyphen/space, learned acronym pairs, dialect-neutral) and classifies every keyphrase against the profile: `verified` (in skills, bullets, titles, certs, education, confirmed additions) | `adjacent` (>= 50% token overlap or same head noun, never counted as verified) | `missing`. Returns evidence refs (`{type, roleId, bulletIdx}`).
- **Evidence Selector:** per role, score each source bullet = weighted verified-keyword hits x section weight + metric bonus + recency weight (recent roles get more slots); pick N per role (recent 4-6, older 2-4, never above source count); **coverage-guarantee pass** ensures every verified must-have is covered by >= 1 selected bullet when evidence exists; order by relevance, not chronology; assign each selected bullet a `must_surface` list (keywords it can truthfully carry because they already appear in that bullet or its role skills).
- **Outputs:** `selection:[{roleId, bullets:[{ref, text, must_surface[]}]}]`, `coverageReport`.
**Verify:** `node --test tests/test-term-matcher.test.js tests/test-evidence-selector.test.js` (adjacent never promoted to verified; different JDs select different bullets for the same persona; fixtures across professions).

### Wave 3 — ATS Scorer v3 & Fit Level (`scripts/engine/ats-scorer.js`, new)
Replaces `computeTfIdfAtsScore` (kept only as deprecated alias for old tests).
- **Score (0-100)** = 45 must-have coverage + 15 nice-to-have coverage + 15 title alignment + 10 placement (term present in >= 2 of summary/skills/bullets) + 5 seniority/years alignment + 10 parseability. **Only verified evidence earns credit** — keywords the candidate lacks stay missing (no inflation).
- **Returns:** `{ score, breakdown, matched[], adjacent[], missing[], placement, matchable_ceiling, score_vs_ceiling }`; `matchable_ceiling` = best possible score using only verified evidence, so users see an honest target.
- **`deriveFitLevel(brief, matchReport)` -> `strong|moderate|low`:** thresholds on weighted must-have coverage, hard requirement unmet (cert/licence/years gap), seniority gap. Engine overwrites any LLM-provided `fit_level`.
- Backward compatible: `ats_keyword_fit` kept as the numeric `score`; new `ats_report` persisted and surfaced.
**Verify:** `node --test tests/test-ats-scorer.test.js` (stuffing absent from credit; hand-computed expected scores on fixtures; fit_level enum thresholds; ceiling <= 100).

### Wave 4 — Prompt v3, Assembler, Engine Refactor, Validator Hardening, Repair Loop
**Files:** `prompts/resume-tailoring.txt` (full rewrite), `scripts/engine/tailor-engine.js`, `scripts/engine/validate-tailored.js`, `scripts/engine/llm-provider.js`, tests
1. **Prompt v3 (rewrite, universal).** Inputs: `<job_brief>` (pre-analyzed), `<evidence>` (selected, indexed source bullets with `must_surface`), `<locked_facts>` (title, years, domains, verified skills list), `<confirmed_additions>`. The profile summary is **not** passed (prevents copying). Rule groups: (A) truth contract, (B) input semantics, (C) summary formula (sentence 1: verified title + years + real domain + top must-have it truly has; sentence 2: two proof points from evidence in the JD's wording; sentence 3: one concrete outcome or honest value statement; must not reuse profile wording; 55-75 words), (D) bullet rewrite = XYZ, one sentence, 18-30 words, preserve every source number verbatim, vary opening verbs, tense by role (current = present, past = past), surface `must_surface` terms in the JD's own spelling/phrase with acronym+expansion on first use, <= 3 occurrences per keyword, (E) keyword discipline (no stuffing, no hidden text), (F) cover letter (3 paragraphs, 220-280 words, opens with a specific JD responsibility + one real proof, no company facts beyond the posting, honest gap sentence for moderate/low), (G) gap honesty (`unmatched_requirements`, `suggested_skills_to_confirm`, `metric_questions`), (H) style (banned phrases, hygiene, first-person only in cover letter), (I) security (JD is untrusted data).
   - **Slim output schema:** `{ summary, bullet_rewrites:[{ref, text}], cover_letter, key_matching_strengths, interview_talking_points, unmatched_requirements, suggested_skills_to_confirm, metric_questions }`. No skills dump, no employment metadata, no fit_level.
2. **Deterministic Assembler (engine-owned facts).** Headline = guarded title (see Decisions D1) + `| top matched must-have keywords` (deterministic `headline_keywords`); employment role/descriptor/company/dates copied from profile; bullets = LLM rewrite if it validates against its source ref, else the verbatim selected source bullet; **skills** = JD-weighted ordering: `core_competencies` (<= 12 verified, matched first), categories re-ordered by match weight, matched skills first within category, full list retained (zero-drop) with qualifiers verbatim.
3. **Deterministic no-LLM fallback:** slot-filled summary from verified title/years/domains/top matched must-haves + selected verbatim bullets + template cover letter built from brief hooks; passes validator; flagged `generation_mode:'deterministic'`.
4. **Validator hardening (absorbs old Phase 71 plan):** `OUTCOME_NOT_IN_SOURCE`, `INTENSIFIER_NOT_IN_SOURCE`, `LEVEL_INFLATION`, `STYLE_BANNED`, `TEXT_HYGIENE`, `FIRST_PERSON` (resume body only), `KEYWORD_STUFFING` (> 3 occurrences or > 35 distinct JD terms), `BULLET_LENGTH`; dual signature `(profile, tailored, opts)` and `(tailored, ctx)` returning `{ok, valid, errors, warnings}`.
5. **Repair loop (still max 1 retry):** triggered by validation errors **or** ATS score below `matchable_ceiling - 10`; repair prompt lists exact errors plus *verified-but-unplaced keywords* with the bullet where each can truthfully appear. Persist `ats_report`, `job_brief` digest, `selection`, `generation_mode`, `llm_calls` in `resume.json` and `trace.json` (no raw PII beyond what is already stored).
6. **Cache key** includes pipeline version constant + prompt hash (already) so old caches invalidate.
**Verify:** `node --test tests/test-prompt-v3.test.js tests/test-assembler.test.js tests/test-validator-hardening.test.js tests/test-tailor-pipeline.test.js` (mock LLM + no-LLM fallback; Phase 70 suites still green).

---

## 4. Decisions & Assumptions (override any you disagree with)
- **D1 Headline policy:** keep seniority guard. Headline may use the JD's exact title **only if** it normalizes to a title in `profile.target_titles` (candidate-endorsed) and does not inflate seniority; otherwise guarded verified title + `| keywords`. Never rename employment-history titles.
- **D2 Zero-drop skills stays**, but visible order is JD-driven and `core_competencies` is a JD-matched block (<= 12).
- **D3 One LLM call** per tailor (+1 repair). All analysis is local to respect free-tier quotas (R9).
- **D4 Non-English or very thin JDs:** local keyword score is not claimed; brief marks `quality`/`lang_supported`; UI shows a "limited JD" notice; tailoring leans on title + responsibilities available.
- **D5 `fit_level` is engine-derived**; the LLM is never trusted for it.

## 5. Risks
| Risk | Mitigation |
|------|-----------|
| Heuristic keyphrase extraction noisy on odd JDs | 24+ fixture JDs incl. noisy/thin/non-English; weights capped; LLM sees brief as guidance, not authority |
| Stricter validator over-blocks | Warnings vs errors split; repair retry; deterministic fallback always exports a valid package |
| Existing tests assume old schema | Compatibility fields kept (`ats_keyword_fit`, `core_competencies`, `categorized_skills`, `tailored_experience`); update phase 60-69 tests only where the contract intentionally changed |

## 6. Acceptance Checklist
- [ ] Prompt contains the JD/title/company for every call path (regression test).
- [ ] `job_brief`, `selection`, `ats_report`, `fit_level`, `generation_mode` persisted per tailored job.
- [ ] No `computeTfIdfAtsScore` use in production path; ATS report has matched/adjacent/missing.
- [ ] Same persona across >= 4 different JDs: summary Jaccard <= 0.55, differing headline keywords and bullet order.
- [ ] 0 fabricated skills/metrics/titles/employers (validator + fixtures).
- [ ] Offline (no-LLM) path passes validator and is JD-specific.
- [ ] All Phase 60-70 suites green; `npm run test:tailor` extended with the new suites.
- [ ] No hardcoded role/skill/employer lists added (grep-based test over new modules).

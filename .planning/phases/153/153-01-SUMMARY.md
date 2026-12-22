# Phase 153 — Wave 1 Summary (`153-01-SUMMARY.md`)

**Status:** ✅ Complete & Verified
**Plan:** [.planning/phases/153/153-PLAN.md](.planning/phases/153/153-PLAN.md)

## Implemented Changes
1. **Paragraph-Safe & Inline-Structure JD Section Isolator** ([requirement-extractor.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/requirement-extractor.js))
   - Removed the blank-line `isolated` termination switch in `isolateRequirementLinesSplit` so `<p>`-formatted requirement blocks remain open across `\n\n` breaks until an explicit non-requirement header or structural boilerplate boundary.
   - Added universal inline markdown header (`**Header**`) and inline Unicode bullet (`·`, `•`, `‣`, `▪`, `◦`) newline normalization so flattened single-line scraped JDs (e.g. Cognizant/Adzuna) parse cleanly across all industries.
   - Added un-bulleted qualification-sentence fallback and inline asset/bonus routing (`preferredCandidates`).
2. **Pre-Comma Parenthetical & Syntactic Exemplar Unfolding + Sibling-Safe Span Suppression** ([requirement-extractor.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/requirement-extractor.js), [tailor-gap-classifier.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/tailor-gap-classifier.js))
   - Repaired malformed adjacent parentheses (`"SOAP)DB (Oracle"`), unfolded `Category (Item 1, Item 2, ...)` and `"specifically / such as / including / e.g."` clauses **before** comma splitting, unpacked slash-paired versions (`HTML/HTML5`, `CSS/CSS3`), and preserved atomic slash-acronyms (`CI/CD`, `PL/SQL`, `UI/UX`, `AML/KYC`).
   - Upgraded `suppressHalfWords` to preserve independently enumerated canonical/taxonomy sibling skills (`Spring` + `Spring Boot`, `SQL` + `PL/SQL`) while suppressing non-standalone bound fragments (`Pipelines`, bare `Adobe`, `AA`, `Kit`).
3. **Universal Linguistic POS & Structural Competency Purity Gate** ([canonical-skill-registry.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/canonical-skill-registry.js), [term-matcher.js](file:///c:/Users/udays/Documents/jobryt-ai/scripts/engine/term-matcher.js))
   - Normalized all global Unicode list markers at line ingestion and `canonicalizeSkillAlias`, added canonical aliases (`AWS cloud services` → `AWS`, `.NET Core`/`.NET 8`, `Adobe Experience Manager`, `Google Tag Manager`, `AngularJS`, `CMS`, `DevOps`), gated capitalized fallback harvesting to acronyms/symbols/verified concepts, and rejected `Adverb + Verb`, commitment/purposive clauses, plural stakeholder nouns (with canonical-product immunity), degree labels, `"Prior <Sector>"` prefixes, and `%`-weighted RFP rubrics.

## Verification Evidence
- `node --check` passed on all 4 modified engine modules.
- Live 5-JD empirical probe (read-only on `data/tracking/jobs.db`):
  - **Fidelity Canada**: `REQ` = 15/15 exact skills (`Java`, `AngularJS`, `React`, `JavaScript`, `HTML5`, `XHTML`, `CSS`, `CSS3`, `jQuery`, `Spring`, `Spring Boot`, `Oracle`, `SQL`, `AWS`, `CI/CD`), `PREF` includes `Adobe Experience Manager` & `CMS`, `0` noise tokens.
  - **Cognizant**: recovered from `0` to `25` clean skills with `0` Unicode-bullet/contraction/month leaks.
  - **Talenzaa**: `13` clean skills with `0` malformed paren leaks (`SOAP)DB (Oracle` eliminated).

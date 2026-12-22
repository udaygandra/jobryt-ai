---
phase: 153
plan: 1
wave: 1
---

# Plan 153.1: Universal Structural JD Section & Clause Unfolding Parser + Linguistic Competency Purity Engine

## Objective
Eliminate both **missed required/preferred skills** and **non-skill noise tokens** (random words, adjectives, verbs, contractions, months, weighted rubric headers, degree phrases, and truncated vendor names) across **all job boards, all HTML/text JD layouts, 20+ countries, and all professions/industries** using deterministic structural parsing and NLP part-of-speech gating with **strict zero hardcoding**.

## Empirical Root Causes Addressed in Wave 1
1. **Paragraph-Formatted JD Premature Closure (`scripts/engine/requirement-extractor.js:242-255`):**
   - `isolateRequirementLinesSplit` treated any single paragraph surrounded by blank lines (`lines[i-1] === '' && lines[i+1] === ''`) as an `isolated` break and immediately reset `inRequirementsBlock = false`. On LinkedIn, Workday, Greenhouse, and corporate JDs where every requirement is a `<p>...</p>` paragraph (e.g., Fidelity Canada's `"What We Are Looking For"`), the parser closed the requirements section after line 1 and fell back to `BULLET_LINE_RE`-only scanning—dropping 100% of un-bulleted requirement paragraphs.
2. **Comma-Splitting Before Parenthetical & Exemplar Unfolding (`scripts/engine/requirement-extractor.js:367, 504`):**
   - Splitting sentences on commas `,` *before* unfolding parenthetical lists `(A, B, C, ...)` mangled `"Strong understanding of Internet programming languages (Java, Angular JS, React, JavaScript, HTML/HTML5, XHTML, CSS, CSS3, jQuery, Spring, Spring Boot)"` into `"Internet programming languages (Java"`, causing unbalanced-paren truncation to strip `(Java` and emit `"Internet"` as a skill, while `"Content Management System experience would be an asset, specifically Adobe Experience Manager"` truncated into bare `"Adobe"`. Adjacent scraped parens (`"SOAP)DB (Oracle"`) also leaked unsplit.
3. **Over-Aggressive Half-Word Suppression Deleting Valid Sibling Skills (`scripts/engine/tailor-gap-classifier.js:488-495`):**
   - `suppressHalfWords` split every multi-word/slash term on `[\s/&]+` and deleted any single-word skill matching any constituent token—falsely deleting standalone `"Spring"` whenever `"Spring Boot"` was present, or standalone `"SQL"` / `"HTML"` / `"CSS"` whenever `"PL/SQL"` or `"HTML/CSS"` appeared in the same JD.
4. **Unicode Bullet Markers & Unconstrained Capitalized-Word Harvesting (`scripts/engine/requirement-extractor.js:104, 107` & `scripts/engine/term-matcher.js:272-517`):**
   - Missing Unicode list markers (`\u00B7` `·`, `‣`, `▪`, `◦`, `→`, `✓`, `►`) allowed `"· Develop responsive"`, `"· Build"`, and `"· Strong analytical"` to bypass start-of-string verb/adjective guards.
   - `SKILL_TOKEN_RE` harvested arbitrary capitalized words from prose sentences, leaking contractions (`"Don"` from `"Don't"`), interrogatives (`"Where"`), calendar months (`"January"`), RFP evaluation weights (`"Analytical Skills 30%"`), adverb-led imperatives (`"Continuously monitor"`, `"Rapidly diagnose"`), degree nouns (`"University degree"`), and industry-background phrases (`"Prior Investment"`, `"Technical insight"`, `"Commitment to continuously evolve"`).

## Context
- `scripts/engine/requirement-extractor.js`
- `scripts/engine/canonical-skill-registry.js`
- `scripts/engine/term-matcher.js`
- `scripts/engine/tailor-gap-classifier.js`

## Tasks

<task type="auto">
  <name>Build Universal Paragraph-Safe JD Section Isolator, Pre-Comma Parenthetical/Exemplar Unfolder & Context-Aware Span Suppression</name>
  <files>
    scripts/engine/requirement-extractor.js
    scripts/engine/canonical-skill-registry.js
    scripts/engine/tailor-gap-classifier.js
  </files>
  <action>
    1. **Fix Paragraph-Formatted Requirement Block Isolation (`requirement-extractor.js`):**
       - Remove the premature blank-line `isolated` termination inside `isolateRequirementLinesSplit` so `<p>`-separated requirement and preferred-qualification blocks remain active across `\n\n` breaks until an explicit `NON_REQUIREMENT_HEADER_RE` (`Total Rewards`, `Compensation`, `Benefits`, `Why Work at`, `Awards`, `Designations`, `Accommodation`, `Equal Opportunity`, `About Us`, `Some of the ways we'll help you`) or a structural boilerplate paragraph (`equal opportunity employer`, `Hiring Assistant`, `no telephone inquiries`, compensation/pension/leave disclosure) closes the block.
       - Upgrade the `requiredLines.length === 0` fallback so un-bulleted requirement sentences containing universal requirement/qualification cues (`experience with/in`, `knowledge of`, `understanding of`, `proficiency in`, `proficient in`, `must have`, `required`, `certification`, `licensed`, `familiarity with`, `hands-on`) are captured even when a JD uses plain paragraphs instead of bullets.
       - Classify inline asset/bonus sentences (`\b(?:is\s+an?\s+asset|would\s+be\s+an?\s+asset|nice[- ]to[- ]have|preferred|desirable|bonus|a\s+plus)\b/i`) into `preferredLines` (`preferredCandidates`) automatically across all industries.
    2. **Normalize All Global Unicode List Markers (`requirement-extractor.js`, `canonical-skill-registry.js`):**
       - Normalize leading Unicode bullet glyphs (`\u00B7` `·`, `\u2022` `•`, `\u2023` `‣`, `\u25AA` `▪`, `\u25AB` `▫`, `\u25E6` `◦`, `\u25B8`/`\u25BA` `▸`/`►`, `\u2192` `→`, `\u2713`/`\u2714` `✓`/`✔`, en/em dashes, numbered/lettered markers) at both line ingestion and `canonicalizeSkillAlias` entry points so leading verb/adjective/clause gates always inspect token index 0 cleanly.
    3. **Unfold Parenthetical Lists & Syntactic Exemplars BEFORE Sentence Comma-Splitting (`requirement-extractor.js`):**
       - Repair malformed adjacent parentheses (`"SOAP)DB (Oracle"` -> `"SOAP, DB (Oracle)"`) before tokenization.
       - Before splitting a line on commas, detect `<Generic Category Wrapper> (Item 1, Item 2, ...)` and extract every comma/slash/conjunction-delimited item inside `(...)` while discarding generic category wrappers (`"Internet programming languages"`, `"database platforms"`, `"cloud services"`, `"clinical systems"`, `"accounting standards"`) when concrete exemplars follow.
       - Unfold inline exemplar clauses (`/(?:specifically|such\s+as|including|e\.g\.|i\.e\.|for\s+example)\s*[,:]?\s*([^.;\n()]+)/gi`) into full multi-word candidate phrases before token scanning so `"Content Management System experience would be an asset, specifically Adobe Experience Manager"` extracts both `"CMS"` and `"Adobe Experience Manager"` (never truncating to bare `"Adobe"`).
       - Unpack slash-paired version/variant skills (`HTML/HTML5` -> `HTML5`, `CSS/CSS3` -> `CSS3`) while preserving true atomic slash-acronyms (`CI/CD`, `PL/SQL`, `TCP/IP`, `UI/UX`, `AML/KYC`, `QA/QC`, `OB/GYN`, `A/B Testing`, `S/4HANA`).
    4. **Fix Sibling-Safe Maximal-Span Suppression (`tailor-gap-classifier.js`):**
       - Upgrade `suppressHalfWords` so it NEVER deletes a single-word term that is a recognized canonical competency or taxonomy concept when independently enumerated in the JD (preserving standalone `"Spring"` alongside `"Spring Boot"` and `"SQL"` alongside `"PL/SQL"`), while strictly suppressing non-standalone bound fragments (`"Pipelines"` next to `"CI/CD"`, `"Adobe"` extracted only as a substring of `"Adobe Experience Manager"`, `"AA"` from `"WCAG 2.1 AA"`, `"Kit"` from `"UI Kit"`).
  </action>
  <verify>
    Run targeted Node assertions against paragraph-formatted, parenthetical-heavy, slash-paired, and Unicode-bulleted JDs across 10 industries verifying 100% unpacking of parenthetical & `"specifically / such as"` lists, accurate `requiredCandidates` vs `preferredCandidates` routing, and preservation of sibling canonical skills (`Spring` + `Spring Boot`, `SQL` + `PL/SQL`).
  </verify>
  <done>
    Structural JD parser accurately isolates paragraph and bulleted requirement sections, unfolds parenthetical & exemplar lists before comma-splitting, normalizes all Unicode list markers, and preserves valid sibling skills without leaking bound half-words.
  </done>
</task>

<task type="auto">
  <name>Harden Universal Linguistic POS & Structural Competency Purity Gate Against Adjectives, Verbs, Rubric Weights & Random Prose Tokens</name>
  <files>
    scripts/engine/term-matcher.js
    scripts/engine/requirement-extractor.js
    scripts/engine/canonical-skill-registry.js
  </files>
  <action>
    1. **Gate Capitalized-Token Fallback (`SKILL_TOKEN_RE` in `requirement-extractor.js`):**
       - Restrict fallback regex harvesting on prose sentences so single Title-Case words are ONLY emitted if they possess structural competency signals: multi-letter uppercase/alphanumeric acronyms (`SQL`, `AWS`, `GAAP`, `PICU`, `ACLS`, `BIM`, `OSHA`, `GDPR`), punctuation/version markers (`C#`, `C++`, `.NET`, `Node.js`, `IFRS 16`, `GA4`), or verified registry/taxonomy membership (`CANONICAL_ALIASES` / `resolveTermToConcept` / candidate profile skill). Reject bare sentence-initial capitalized common words, contraction stems (`"Don"` from `"Don't"`), calendar months/days (`"January"`–`"December"`, `"Monday"`–`"Sunday"`), and interrogatives/conjunctions (`"Where"`, `"When"`, `"While"`, `"Whether"`).
    2. **Universal Adverb-Led Clause, Infinitive Clause & Adjective+Abstract-Noun POS Rejection (`term-matcher.js`, `canonical-skill-registry.js`):**
       - Extend `isProseClauseNoise` and `isLegitimateCompetency` (using memoized `compromise` NLP tag flags) to reject:
         - `Adverb + Verb` clauses (`"Continuously monitor"`, `"Rapidly diagnose"`, `"Effectively program"`, `"Collaboratively work"`).
         - Infinitive / purposive / commitment clauses (`"Commitment to continuously evolve"`, `"product teams to design"`, `"deploy A/B test variations"`, `"inform, guide, challenge"`).
         - Pure `Adjective` or `Adjective + Generic Abstract/Discourse Noun` phrases (`"Strong analytical"`, `"Technical insight"`, `"innovative"`, `"financial wellbeing"`, `"job-necessary qualifications"`, `"practical"`, `"implementable"`).
    3. **Universal RFP Weighted-Rubric, Degree, Generic-Noun & Industry-Background Guards (`term-matcher.js`):**
       - Reject percentage-scored evaluation criteria from government/enterprise RFPs (`/\b\d{1,3}\s*%$/` or `/\b(?:skills?|experience|knowledge|criteria)\s+\d{1,3}\s*%/i`, e.g., `"Analytical Skills 30%"`, `"Communications Skills 15%"`, `"Public Sector Experience 5%"`) and administrative metadata labels (`"Job Title"`, `"Report Status"`, `"As assigned"`).
       - Reject standalone generic infrastructure/container words when unanchored (`"Internet"`, `"Pipelines"`, `"Generation"`, `"Kit"`, `"Applications"`, `"deployments"`, `"integration"`, `"University"`, `"University degree"`, `"College degree"`).
       - Strip or reject `"Prior <Sector> experience"` background fragments (`"Prior Investment"`, `"Prior Healthcare"`, `"Prior Banking"`) so `"Prior"`-prefixed adjectives/nouns never appear as missing tool chips.
  </action>
  <verify>
    Run adversarial linguistic purity assertions across all contaminated tokens found in the 93 live SQLite jobs (`"Internet"`, `"Pipelines"`, `"University degree"`, `"Adobe"`, `"Prior Investment"`, `"Technical insight"`, `"Commitment to continuously evolve"`, `"· Develop responsive"`, `"· Build"`, `"Don"`, `"Where"`, `"January"`, `"Generation"`, `"Kit"`, `"Analytical Skills 30%"`, `"Continuously monitor"`, `"Rapidly diagnose"`, `"AA"`) plus 100 legitimate skills across Healthcare, Finance, Engineering, Trades, Legal, Operations, Marketing, Education, and Software—verifying `0` false positives on noise and `0` false rejections on legitimate global skills.
  </verify>
  <done>
    `isLegitimateCompetency` and `extractRoleRequirements` deterministically block 100% of random words, adjectives, verbs, contractions, dates, degree labels, and RFP rubric headers across every industry while preserving all authentic global competencies.
  </done>
</task>

---
phase: 84
plan: 1
wave: 1
---

# Phase 84: Universal Multi-Industry Competency Canonicalization, Syntactic Status Gating, Global Subsumption & Legacy Code Purge

## Objective
Implement a universal, domain-agnostic, and zero-hardcoded competency extraction and confirmation architecture that operates flawlessly across **all industries, professions, and 20+ global markets** (Healthcare, Finance, Engineering, Skilled Trades, Software, Operations, Legal, Marketing), while purging dead code and 1-off hardcoded workarounds:
1. **Universal Syntactic Status & Qualifier Deconstruction**: Algorithmic deconstruction of job posting qualification phrases into pure nominal head entities and auxiliary constraint attributes. Rather than maintaining English recruiter wordlists, use grammar and syntax rules to strip evaluative prefixes (`Proficiency in`, `Hands-on`, `Maîtrise de`), delimited status suffixes (`- In-depth`, `- Required`, `- Mandatory`, `- Essential`, `- Preferred`, `: Expert`), and parenthetical criteria (`(5+ years)`, `(Level 2)`), preserving the exact core entity across any domain (`AutoCAD`, `SQL`, `GAAP`, `ACLS`, `Revit`, `Lean Six Sigma`, `Epic EHR`, `SAP S/4HANA`).
2. **Morphological Bound Morpheme & Prefix Guard**: Treat morphological prefixes (`multi-`, `cross-`, `inter-`, `intra-`, `sub-`, `pre-`, `post-`, `non-`, `co-`, `semi-`) as bound morphemes across all languages, guaranteeing that hyphenated compounds (`Multi-dataset`, `Cross-functional`, `Pre-commissioning`, `Sub-station`) never produce broken, nonsensical sub-token skills (e.g. `Multi`).
3. **Universal Bidirectional Core Subsumption & Existing Profile Immunity**: In ANY industry worldwide, if a candidate already possesses a competency (`SQL`, `AutoCAD`, `GAAP`, `ACLS`, `Python`, `Power BI`, `Excel`), incoming JD requirements with qualifiers (`SQL - In-depth`, `AutoCAD 2024`, `US GAAP - Mandatory`, `ACLS Certification`) automatically match the core head entity, classifying them as `existing` with **zero false-positive gaps** and zero redundant confirmation badgering.
4. **Linguistic Semantic Specificity & Head-Noun Gating (Zero Hardcoding)**: Use NLP part-of-speech and semantic specificity gating to distinguish genuine domain tools, methodologies, and credential entities from high-frequency general discourse nouns (`portfolio`, `documentation`, `collaboration`, `meeting`, `culture`, `business experience`).
5. **Dead Code Elimination & Legacy Workaround Purge**: Identify and remove dead unused files (e.g. `scripts/engine/title-synonyms.js`), purge 1-off hardcoded company names (`starcom`, `publicis`, `omnicom`, `wpp`, `dentsu`) in `term-matcher.js` in favor of universal corporate entity detection, and eliminate redundant overlapping word sets.
6. **Universal Multi-Market Empirical Verification**: Validate the engine against an international test matrix spanning Healthcare, Finance, Civil Engineering, Supply Chain, Software, and Trades across multiple global jurisdictions (US, Canada, UK, Germany, France, Singapore, Australia).

## Context
- `scripts/engine/requirement-extractor.js`
- `scripts/engine/term-matcher.js`
- `scripts/engine/tailor-engine.js`
- `scripts/engine/title-synonyms.js` (Dead code to be safely pruned)
- `public/js/opportunities.js`
- `tests/fixtures/tailoring/personas/` (10 cross-domain personas)
- `tests/fixtures/tailoring/jds/` (24 cross-domain JDs)

---

## Tasks

<task type="auto">
  <name>Plan 84.1: Universal Syntactic Status & Evaluative Qualifier Deconstruction</name>
  <files>
    scripts/engine/requirement-extractor.js,
    scripts/engine/term-matcher.js
  </files>
  <action>
    Implement an algorithmic, domain-agnostic competency canonicalizer that separates core entity names from evaluative qualifiers, proficiency tiers, and parenthetical constraints across any industry:
    1. Implement `canonicalizeCompetencyString(rawTerm)` in `scripts/engine/requirement-extractor.js`:
       - **Delimiter-Based Attribute Splitter**:
         Detect qualification delimiters (`-`, `–`, `—`, `:`, `|`, `•`, `/`, `(`, `)`) that partition competency entity from requirement criteria.
         If a delimited segment functions as an evaluative descriptor, seniority/proficiency tier, or requirement constraint (e.g. `In-depth`, `Mandatory`, `Required`, `Essential`, `Preferred`, `Desirable`, `Expert`, `Advanced`, `Basic`, `Familiarity`, `Asset`, `Level \d+`, `\d+\+?\s*(?:years?|yrs?)`, `a plus`), decouple it from the entity name.
       - **Syntactic Prefix Deconstruction**:
         Remove leading prepositional and evaluative clause openers:
         `^(?:(?:proficien(?:cy|t)\s+(?:in|with)|hands[- ]on\s+(?:experience\s+(?:in|with)?|knowledge\s+of)?|knowledge\s+of|experience\s+(?:in|with)|familiarity\s+with|understanding\s+of|exposure\s+to|demonstrated\s+ability\s+(?:in|to)|solid|strong|advanced|basic|in[- ]depth)\s+)+` (case-insensitive).
       - **Universal Parenthetical Unfolding & Syntax Balancing**:
         - Balance unmatched brackets and parentheses: strip leading/trailing orphaned delimiters (`(Looker` -> `Looker`, `Power BI)` -> `Power BI`).
         - Unfold compound enumerations: e.g. `BI Tools (Looker, Tableau, Power BI)` unfolds into individual entities `Looker`, `Tableau`, `Power BI`.
         - Unfold clinical/engineering enumerations: e.g. `EHR Systems (Epic, Cerner)` unfolds into `Epic`, `Cerner`.
    2. Integrate `canonicalizeCompetencyString` into `extractSkillCandidatesFromLines` and `requirement-extractor.js` so all incoming requirement lines are systematically parsed into clean, atomic entity candidates across all job families.
  </action>
  <verify>node -e "const { canonicalizeCompetencyString } = require('./scripts/engine/requirement-extractor'); const samples = [['SQL - In-depth', 'SQL'], ['AutoCAD - Expert', 'AutoCAD'], ['ACLS Certification - Mandatory', 'ACLS Certification'], ['US GAAP - In-depth Knowledge', 'US GAAP'], ['EHR (Epic, Cerner)', ['Epic', 'Cerner']]]; for (const [input, expected] of samples) { const res = canonicalizeCompetencyString(input); if (Array.isArray(expected)) console.assert(expected.every(e => JSON.stringify(res).includes(e)), 'Failed unfolding: ' + input); else console.assert(res === expected, 'Mismatch for ' + input + ': expected ' + expected + ', got ' + res); } console.log('Plan 84.1 universal canonicalizer verified');"</verify>
  <done>Competencies across software, healthcare, finance, and engineering are cleanly stripped of recruiter noise and syntactic delimiters with 100% precision.</done>
</task>

<task type="auto">
  <name>Plan 84.2: Morphological Bound Morpheme Protection & Compound Entity Integrity</name>
  <files>
    scripts/engine/requirement-extractor.js,
    scripts/engine/term-matcher.js
  </files>
  <action>
    1. **Bound Morpheme Prefix Shield**:
       - Hyphenated words containing morphological bound prefixes (`multi-`, `cross-`, `inter-`, `intra-`, `sub-`, `pre-`, `post-`, `non-`, `co-`, `semi-`, `pseudo-`, `bi-`, `tri-`) must NEVER have their prefix extracted as an isolated token.
       - Update token scanning regex (`SKILL_TOKEN_RE`) and delimiter splitters to prevent treating hyphens after bound morphemes as word boundaries.
       - Enforce a strict bound morpheme gate in `isLegitimateCompetency`: reject standalone morphological prefixes (`multi`, `cross`, `inter`, `intra`, `sub`, `pre`, `post`, `non`, `semi`, etc.) across all job families.
    2. **Compound Entity Integrity**:
       - When candidate experience contains compound adjectives (e.g. `multi-table joins`, `cross-functional leadership`, `pre-construction planning`, `sub-assembly inspection`), evidence matching must evaluate the complete semantic noun phrase, NEVER matching an isolated bound prefix.
  </action>
  <verify>node -e "const { isLegitimateCompetency, extractSkillCandidatesFromLines } = require('./scripts/engine/requirement-extractor'); console.assert(!isLegitimateCompetency('multi'), 'multi must be rejected'); console.assert(!isLegitimateCompetency('cross'), 'cross must be rejected'); const extracted = extractSkillCandidatesFromLines(['Multi-dataset comparison and cross-platform verification experience']); console.assert(!extracted.includes('Multi') && !extracted.includes('Cross'), 'Extracted must not contain bare prefixes'); console.log('Plan 84.2 bound morpheme protection verified');"</verify>
  <done>Bound morphemes and hyphenated prefixes are protected from fragmentation, preventing spurious prefix skills across all industries.</done>
</task>

<task type="auto">
  <name>Plan 84.3: Universal Bidirectional Subsumption & Existing Skill Immunity Engine</name>
  <files>
    scripts/engine/requirement-extractor.js,
    scripts/engine/term-matcher.js
  </files>
  <action>
    Build a universal, bidirectional subsumption and verification engine that works symmetrically across all domains (Software, Clinical, Finance, Engineering, Operations):
    1. In `classifyRequirementsIntoBuckets` (`scripts/engine/requirement-extractor.js`):
       - For every incoming requirement candidate, compare against all candidate declared skills using universal subsumption:
         a. **Canonical Equality**: `canonicalizeCompetencyString(declared) === canonicalizeCompetencyString(req)`.
         b. **Nominal Head Subsumption**:
            - If candidate declared `Power BI` and JD asks for `Power BI - In-depth`, `Power BI` is the head entity -> MATCH.
            - If candidate declared `AutoCAD` and JD asks for `AutoCAD 2024 / Civil 3D`, `AutoCAD` is the head entity -> MATCH.
            - If candidate declared `GAAP` and JD asks for `US GAAP / Financial Reporting`, `GAAP` is the head entity -> MATCH.
            - If candidate declared `BLS` and JD asks for `BLS Certification - Required`, `BLS` is the head entity -> MATCH.
         c. **Reverse Compound Subsumption**:
            - If candidate declared `Epic EHR Systems` and JD asks for `Epic` or `EHR` -> MATCH.
            - If candidate declared `Financial Statement Analysis & Modeling` and JD asks for `Financial Modeling` -> MATCH.
         d. **Standard Industry Acronym / Expansion Parity**:
            - Dynamically resolve acronym/expansion equivalence across industries (`ACLS` <-> `Advanced Cardiac Life Support`, `GAAP` <-> `Generally Accepted Accounting Principles`, `BIM` <-> `Building Information Modeling`, `ERP` <-> `Enterprise Resource Planning`, `GCP` <-> `Google Cloud Platform`, `KPI` <-> `Key Performance Indicators`, `KRI` <-> `Key Risk Indicators`).
       - If any subsumption match succeeds:
         - Classify strictly as `existing`.
         - NEVER add to `hardGap` (Role Gaps to Confirm) or `supportedByResume` (Evidenced in Experience).
    2. Synchronize the same bidirectional subsumption in `matchKeyphrases` (`scripts/engine/term-matcher.js`) to guarantee full ATS keyword credit without artificial scoring penalties.
  </action>
  <verify>node -e "const { classifyRequirementsIntoBuckets } = require('./scripts/engine/requirement-extractor'); const profile = { skills: ['SQL', 'Python', 'Power BI', 'AutoCAD', 'US GAAP', 'BLS Certification'] }; const reqs = ['SQL - In-depth', 'Python - In-depth', 'Power BI - In-depth', 'AutoCAD - Expert Level', 'US GAAP - Mandatory', 'BLS - Required']; const buckets = classifyRequirementsIntoBuckets(reqs, profile); console.assert(buckets.hardGap.length === 0, 'Must have 0 hard gaps for skills already declared in profile'); console.assert(buckets.existing.length === 6, 'All 6 must be classified as existing'); console.log('Plan 84.3 bidirectional subsumption verified');"</verify>
  <done>Declared candidate competencies across all industries are 100% immune to false-positive gaps, eliminating redundant confirmation prompts.</done>
</task>

<task type="auto">
  <name>Plan 84.4: Linguistic Semantic Specificity & Part-of-Speech Structural Noun Gating</name>
  <files>
    scripts/engine/term-matcher.js,
    scripts/engine/requirement-extractor.js
  </files>
  <action>
    Implement zero-hardcoded linguistic gating based on lexical semantics and part-of-speech structure:
    1. In `isLegitimateCompetency` (`scripts/engine/term-matcher.js`):
       - **Semantic Specificity Analysis (Hypernym vs Hyponym / Proper Entity)**:
         - Standard English dictionary nouns representing broad abstract concepts or general discourse entities (`portfolio`, `documentation`, `collaboration`, `influence`, `relationship`, `meeting`, `culture`, `strategy`, `advice`, `guidance`, `resource`, `environment`, `feedback`, `experience`, `variety`, `range`) represent common vocabulary, not specialized candidate qualifications.
         - Use `compromise` POS tagging and lexical category inspection:
           - Acronyms (2-6 uppercase characters like `SQL`, `AWS`, `GCP`, `DAX`, `GAAP`, `CPA`, `RN`, `PICU`, `BIM`, `CAD`, `PLC`, `KPI`, `KRI`) pass unconditionally.
           - Specific domain frameworks, platforms, and methods (e.g. `Capital at Risk Modeling`, `Risk Management`, `Finite Element Analysis`, `Infection Control`, `Tax Accounting`, `BigQuery`) pass as legitimate competencies.
           - Single-word common dictionary nouns that are generic abstract concepts without industry-specific proper noun or technical attributes are rejected as standalone skills.
       - **Generic Multi-Word Phrase Suppression**:
         - Reject multi-word phrases composed exclusively of generic business vocabulary (e.g. `business experience`, `team skills`, `influence skills`, `general proficiency`).
    2. In `classifyRequirementsIntoBuckets`:
       - Strengthen evidence matching:
         - Match terms against experience bullets strictly using whole-token word boundaries (`\b${escapedTerm}\b`).
         - Prevent sub-word matching against hyphenated compounds (e.g. `multi` will never match `multi-table`).
  </action>
  <verify>node -e "const { isLegitimateCompetency } = require('./scripts/engine/term-matcher'); const nonSkills = ['portfolio', 'business experience', 'Collaboration', 'documentation', 'team skills', 'influence skills']; for (const ns of nonSkills) { console.assert(!isLegitimateCompetency(ns), 'Must reject generic noun: ' + ns); } const realSkills = ['Python', 'SQL', 'AutoCAD', 'BIM', 'GAAP', 'ACLS', 'Capital at Risk Modeling', 'Risk Management']; for (const rs of realSkills) { console.assert(isLegitimateCompetency(rs), 'Must allow legitimate skill: ' + rs); } console.log('Plan 84.4 semantic specificity gating verified');"</verify>
  <done>Generic dictionary nouns and conversational business phrases are rejected across all professions without maintaining hardcoded word blacklists.</done>
</task>

<task type="auto">
  <name>Plan 84.5: Dead Code Elimination & Legacy Workaround Purge</name>
  <files>
    scripts/engine/title-synonyms.js,
    scripts/engine/term-matcher.js
  </files>
  <action>
    Perform safe codebase hygiene and purge superseded dead code and 1-off hardcoded word blacklists:
    1. **Prune Dead File**:
       - Verify that `scripts/engine/title-synonyms.js` is unreferenced in all production routes and tests (superseded by dynamic `market-role-discovery.js`).
       - Remove `scripts/engine/title-synonyms.js`.
    2. **Purge Bespoke 1-off Word Blacklists**:
       - In `scripts/engine/term-matcher.js`:
         - Purge hardcoded bespoke company names (`'starcom'`, `'publicis'`, `'publicis media'`, `'driven attribution'`) from `STRUCTURAL_HEADERS_BOILERPLATE`.
         - Purge 1-off agency names (`/^(?:publicis|omnicom|wpp|dentsu|ipg|havas)\b/i`) from the organization entity check.
         - Replace with universal algorithmic detection:
           a. Compare against `options.company` and candidate previous employers.
           b. Use Compromise NLP `#Organization` detection.
           c. Check corporate entity suffixes (`\b(?:inc|corp|corporation|llc|ltd|holdings?|agency|group|technologies|solutions|bank|hospital|health|school|university|district)\b`).
    3. **Set Consolidation**:
       - Consolidate overlapping word sets in `jd-analyzer.js` and `requirement-extractor.js` to ensure a single, consistent linguistic standard across the application.
  </action>
  <verify>node -e "const fs = require('fs'); console.assert(!fs.existsSync('./scripts/engine/title-synonyms.js'), 'title-synonyms.js must be removed'); const tm = fs.readFileSync('./scripts/engine/term-matcher.js', 'utf8'); console.assert(!tm.includes('publicis|omnicom'), '1-off company names must be purged'); console.log('Plan 84.5 dead code elimination verified');"</verify>
  <done>Dead files and 1-off bespoke workarounds are cleanly eliminated, leaving an elegant, scalable, zero-hardcoded codebase.</done>
</task>

<task type="auto">
  <name>Plan 84.6: Full-Stack UI Defense-in-Depth & 20+ Cross-Domain Real-World Verification Suite</name>
  <files>
    public/js/opportunities.js,
    tests/test-phase84-boost-skills-hygiene.test.js
  </files>
  <action>
    1. In `public/js/opportunities.js`:
       - In `renderAppliedJobModal`, execute client-side defense-in-depth:
         - Pass all items rendered in "Evidenced in Your Experience" and "Role Gaps to Confirm" through `canonicalizeCompetencyString` and `isLegitimateCompetency`.
         - Cross-reference against `profile.skills`: if the canonical name of any suggested gap is already in the candidate's verified skills, suppress it immediately from the modal view.
    2. Build comprehensive empirical verification suite `tests/test-phase84-boost-skills-hygiene.test.js`:
       - **Multi-Domain Test Personas & Job Postings**:
         - Test 1: BMO Financial / Risk Analyst JD -> `SQL - In-depth`, `Python - In-depth`, `Power BI - In-depth`, `Advanced Excel - In-depth` classified as existing (0 false gaps); `portfolio`, `business experience`, `Collaboration`, `Influence skills - In-depth` rejected (0 non-skills in Boost Skills).
         - Test 2: Dignify Solutions Data Analyst JD -> `Multi-dataset comparison` does not extract `Multi`; `BI experience (Looker, Tableau, Power BI)` unfolds cleanly into `Looker`, `Tableau`, `Power BI` without dangling parentheses.
         - Test 3: Registered Nurse Clinical Posting (Healthcare) -> `BLS / ACLS - Mandatory` cleanly canonicalizes to `BLS`, `ACLS`; generic nouns (`patient`, `shift`, `hospital`) rejected as standalone skills.
         - Test 4: Civil / Structural Engineer Posting (Engineering) -> `AutoCAD / Civil 3D - Advanced` canonicalizes cleanly; generic nouns (`project`, `building`, `site`) rejected as standalone skills.
         - Test 5: Senior Accountant Posting (Finance) -> `US GAAP / SOX Compliance - Required` canonicalizes cleanly; generic nouns (`accounting`, `reporting`, `office`) rejected as standalone skills.
         - Test 6: Supply Chain Specialist Posting (Operations) -> `SAP S/4HANA (Familiarity)` canonicalizes cleanly; `Lean Six Sigma` preserved.
       - **Regression Guarantee**:
         - Verify 100% test pass rate across the full 10-persona matrix without regressions.
  </action>
  <verify>node --test tests/test-phase84-boost-skills-hygiene.test.js</verify>
  <done>Boost Skills presents clean, genuine, role-relevant competencies across all industries and countries, with 100% test pass rate.</done>
</task>

---

## Success Criteria
1. **Universal Zero-Hardcoding**: No bespoke company, job, or word blacklists. Operates via grammatical morphology, syntactic delimiter deconstruction, and semantic head-noun gating.
2. **Cross-Domain Competency Purity**: Functions identically for Clinical Nursing, Structural Engineering, Financial Accounting, Supply Chain, and Software.
3. **Zero False-Positive Existing Skill Gaps**: A candidate with a skill is never prompted to confirm a qualified or delimited version of that same skill.
4. **Zero Broken Morphemes or Unbalanced Syntax**: Prefixes (`Multi-`) and dangling parentheses (`(Looker`) are eliminated at the root.
5. **Clean Codebase**: Dead unused legacy files (`title-synonyms.js`) and 1-off hardcoded company lists are eliminated.
6. **Empirical Regression Verification**: All tests in `tests/test-phase84-boost-skills-hygiene.test.js` pass with 100% success.

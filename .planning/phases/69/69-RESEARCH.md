# Phase 69 Research: Universal Multi-Career Prompt Calibration, Bullet Source-Ref Engine & Strict Truth Invariants

**Date:** 2026-10-21  
**Milestone:** v1.2-Polish-and-Optimization  
**Scope:** `prompts/resume-tailoring.txt`, `scripts/engine/tailor-engine.js`, `scripts/engine/generate-resume-pdf.js`, `scripts/engine/generate-resume-docx.js`, `public/js/opportunities.js`, `public/index.html`

---

## 1. Problem Statement & User Mandate
The user mandates that Jobryt AI must be completely universal for **every user regardless of skill, role, country, or work type preferences**.
- No narrow tech-only or data-analyst bias.
- Prompt examples and guidelines must feature either **generic placeholders** (`{{role}}`, `{{seniority}}`, `{{country}}`, `{{specialty}}`, `{{work_type}}`) or **diverse multi-industry examples** spanning Healthcare, Engineering, Finance, Operations, Sales, Trades, and Technology.
- The engine must eliminate all hardcoded domain fallbacks (e.g., "building data solutions, dimensional models", "energy trading environments") from fallback summaries and cover letters.
- Combine this universality with the production-grade prompt specification:
  1. **Fit Assessment Protocol**: Explicit classification of `fit_level` (`"strong" | "moderate" | "low"`) and `fit_note`.
  2. **Provenance & Source References**: Bullets with provenance tracking (`bullets: [ { text: "...", source_refs: [0] } ]`).
  3. **Locked Employment Facts & Role Descriptors**: Copying `role`, `role_descriptor` (e.g. `"Healthcare Analytics"`, `"Commercial HVAC"`, `"Corporate Treasury"`, `"B2B SaaS"`), `company`, and `dates` exactly as verified.
  4. **Verbatim Skills with Qualifiers**: Preserving qualifiers like `"Snowflake (Familiar)"`, `"Epic EHR (proficient)"`, `"AutoCAD (intermediate)"`, `"VBA (basic)"`.
  5. **Headline Keywords**: 2-3 truthful posting terms rendered with pipe separators alongside the guarded title.
  6. **Zero Employer Leakage in Resume**: Guarding against employer name appearing in headline, summary, skills, or bullets.
  7. **Text Hygiene & Anti-Boilerplate Standards**: Avoiding stock buzzwords across all industries.

---

## 2. Technical Findings & Architectural Touchpoints

### A. Universal Multi-Domain Prompt Design (`prompts/resume-tailoring.txt`)
In the prompt text:
- **Headline / Title Guidance**:
  `A candidate whose verified title is '{{role}}' is not a 'Senior {{role}}' or 'Director-level' unless verified. Domain keywords may follow the title (e.g., '{{role}} | {{specialty}}' such as 'Mechanical Engineer | SolidWorks', 'Staff Accountant | US GAAP', 'Registered Nurse | ICU Critical Care', 'Data Analyst | Tableau') but never replace it.`
- **Acronym & Acronym Bridging Examples**:
  - Healthcare: `Electronic Health Records (EHR)`
  - Engineering: `Computer-Aided Design (CAD)`
  - Finance / Accounting: `Generally Accepted Accounting Principles (GAAP)`, `Anti-Money Laundering (AML)`
  - Supply Chain: `Enterprise Resource Planning (ERP)`
  - Tech / Analytics: `Extract, Transform, Load (ETL)`
- **Subset Bridging Examples**:
  `patient triage` (healthcare), `tolerance analysis` (engineering), `variance analysis` (finance), `lead qualification` (sales), `data wrangling` (analytics).
- **Scale / Metrics Examples**:
  `patient count, territory revenue, team size, budget, square footage, transaction volume, uptime percentage, time saved`.
- **Verbs**:
  `built, designed, wrote, analyzed, automated, reduced, tuned, monitored, deployed, reconciled, documented, partnered, defined, managed, treated, inspected, closed, negotiated, led`.

### B. Bullet Provenance & Data Contract (`tailor-engine.js`)
Currently, `tailor-engine.js` line 600 filters bullets with `typeof b === 'string'`.
Structured bullet objects `{ text: "...", source_refs: [0] }` must be safely normalized:
```javascript
bullets: (matched && Array.isArray(matched.bullets) && matched.bullets.length > 0)
  ? matched.bullets.map(b => {
      if (typeof b === 'object' && b !== null && b.text) {
        return {
          text: b.text.trim(),
          source_refs: Array.isArray(b.source_refs) ? b.source_refs : [0]
        };
      }
      if (typeof b === 'string' && b.trim().length > 10) {
        return { text: b.trim(), source_refs: [0] };
      }
      return null;
    }).filter(Boolean)
  : (m.bullets || []).map((b, idx) => ({ text: String(b).trim(), source_refs: [idx] }))
```

### C. Universal Domain-Agnostic Fallbacks (`tailor-engine.js`)
Lines 616-639 in `tailor-engine.js` contained hardcoded data analyst text (`"building and maintaining data solutions, dimensional models, and analytics reporting"` and `"delivering data solutions across banking, healthcare, and energy trading environments"`).
**Universal Replacement:**
- Dynamically use `${candidateProfession}`, `${yearsExp}`, `${coreSkills}`, and industry-agnostic action wording:
```javascript
tailoredSummary = `${candidateProfession} with around ${yearsExp} years of hands-on experience delivering high-impact results, optimizing operational workflows, and applying industry best practices. Direct background in ${coreSkills || 'core functional competencies'}, focused on quality execution, stakeholder collaboration, and reliable outcomes.`;
```
- Cover letter fallback:
```javascript
coverLetter = `Dear Hiring Manager,

I am writing to express my strong interest in the ${tailoredRoleTitle} position at ${company}. With my background as a ${candidateProfession} delivering proven results across fast-paced environments, I focus on executing high-quality work, solving operational challenges, and collaborating across teams to drive meaningful outcomes.

In my recent work at ${prevComp}, I ${b1.charAt(0).toLowerCase() + b1.slice(1)} Additionally, I ${b2.charAt(0).toLowerCase() + b2.slice(1)} My competencies in ${(profile.skills || []).slice(0, 4).join(', ') || 'key domain functions'} map directly to the day-to-day requirements for this role.

I would welcome the opportunity to discuss how my background and practical experience fit the goals of ${company}. Thank you for your time and consideration.

Sincerely,
${candidateName}`;
```

### D. PDF & Word Document Generator Upgrades
- `generate-resume-pdf.js` and `generate-resume-docx.js`:
  - Handle both object `{ text, source_refs }` and string bullets safely without throwing `TypeError`.
  - Display `role_descriptor` if present (e.g., `Data Analyst — Healthcare Data Analytics — Wipro`).
  - Display `headline_keywords` if present (e.g., `MECHANICAL ENGINEER | SOLIDWORKS | CAD DESIGN`).

### E. Zero Employer Leakage Guardrail
Ensure prospective employer's name (`{{COMPANY}}`) is strictly prevented from appearing inside the resume summary or bullet claims (permitted only in the cover letter).

---

## 3. Plan Structure
- **Plan 69.1**: Multi-Domain Prompt Specification in `prompts/resume-tailoring.txt`.
- **Plan 69.2**: Universal Domain-Agnostic Engine Calibration & Bullet Normalization in `tailor-engine.js`.
- **Plan 69.3**: Document Generators (PDF & DOCX) Object Bullet & Role Descriptor Rendering.
- **Plan 69.4**: UI Fit Assessment Badges & Telemetry Hydration.
- **Plan 69.5**: Multi-Domain Automated Test Suite & Multi-Country Verification.

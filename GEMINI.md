# Antigravity Agent Guidelines & Core Memory: JobRyt AI

## Permanent Core Mandate: Global Multi-Market & Multi-Domain Architecture

> **CRITICAL ARCHITECTURAL INVARIANT (NEVER FORGET / DO NOT REQUIRE USER REMINDERS):**
> JobRyt AI is being built to cater to job seekers worldwide across **20+ countries** and **all industries/professions**. Every component, parser, extractor, algorithm, prompt, and test must be universally designed and scalable.

### 1. Global Multi-Country Scope (20+ Countries)
- The application natively supports candidates across at least 20 countries spanning the Americas, Europe, Asia-Pacific, Middle East, and Oceania (e.g., US, Canada, UK, Germany, France, Netherlands, Switzerland, India, Australia, Singapore, UAE, Japan, Brazil, etc.).
- **Zero Local Hardcoding:** Never default or hardcode any single city, timezone, currency, or country scope (e.g., no default to Toronto, New York, or Bangalore). Location, timezone, and country detection must be dynamically inferred from candidate inputs, settings, or system environment.
- **International Education Hygiene:** Support diverse global educational systems and credential layouts (e.g. state-affiliated collegiate universities in India/UK, provincial faculties in Canada, multi-campus university systems in the US, technical institutes in Germany/Europe, autonomous colleges) without OCR delimiter or comma artifacts.

### 2. Universal Multi-Industry & Multi-Role Breadth
- JobRyt AI caters to ALL job families, not just software or data:
  - **Healthcare & Clinical Nursing** (e.g., RN, PICU, ICU, EHR/Epic, Triage, Patient Care)
  - **Finance, Banking & Accounting** (e.g., GAAP, SEC Reporting, General Ledger, Audit, DCF, CPA)
  - **Software, Cloud & DevOps** (e.g., AWS, Spring Boot, CI/CD, Kubernetes, React, Python)
  - **Operations, Logistics & Supply Chain** (e.g., Lean Six Sigma, ERP/SAP, Inventory, Procurement)
  - **Civil, Mechanical & Electrical Engineering** (e.g., AutoCAD, BIM, FEA, Structural Analysis)
  - **Marketing, Sales & Product Management** (e.g., SEO, CRM, Conversion Optimization, Campaigns)
  - **Legal, Compliance & Education** (e.g., Regulatory Compliance, CLM, LMS, Curriculum Design)
- When generating plans, tests, or examples, ALWAYS provide balanced multi-domain representation rather than overfitting to one tool or single job family.

### 3. Strict Zero-Hardcoding Invariant
- **No Bespoke Word Blacklists or 1-Off Mappings:** Never hardcode specific individual company names, school names, student names, or 1-off string comparisons (e.g., no `if (category === 'SQL & Databases') return 'SQL & Querying'`, no hardcoding specific university names).
- **Algorithmic Solutions:** Implement root-cause algorithms:
  - *Maximal Entity Span Suppression:* Multi-word compound phrases suppress constituent sub-tokens automatically.
  - *Part-of-Speech & Structural Noun Gating:* Reject isolated English dictionary verbs and generic structural nouns from being extracted as standalone competencies.
  - *Dynamic Semantic Category Clustering:* Resolve and merge categories via token/lemma Jaccard similarity and semantic affinity against candidate profile categories.
  - *Hierarchical & Compound Subsumption:* Recognize when candidate profile skills encompass or satisfy requirements across acronyms, compounds, and canonical forms.
  - *Deterministic Universal Normalizers:* Format education and institutions via robust bracket, comma, and delimiter rules.

### 4. Empirical Validation Across Global Personas
- All regression and verification suites must validate against multi-country, cross-domain test personas to guarantee zero regression and worldwide generalization.

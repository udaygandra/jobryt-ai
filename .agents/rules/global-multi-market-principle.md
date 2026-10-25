# Rule: Global Multi-Market & Universal Multi-Domain Architecture

> **Rule ID:** `global-multi-market-principle`
> **Applies to:** All Antigravity agent interactions, planning, code generation, refactoring, and testing.

## Invariant Directives

1. **20+ Countries Support:**
   - The application is built for candidates across 20+ countries worldwide (Americas, Europe, Asia-Pacific, Middle East, Oceania).
   - Never write code, prompts, or tests assuming a single country or city (e.g. no hardcoded defaults to Toronto, New York, London, or Bangalore).

2. **Universal Multi-Industry Coverage:**
   - System logic (resume parsing, requirement extraction, tailoring, ATS scoring, gap detection, categorization) must operate seamlessly across all career sectors:
     - Healthcare & Clinical Medicine
     - Finance, Banking & Accounting
     - Cloud & Software Engineering
     - Supply Chain, Logistics & Operations
     - Civil, Mechanical & Structural Engineering
     - Sales, Marketing & Product
     - Education & Legal
   - Avoid planning or testing solely with one domain or toolset.

3. **Strict Zero-Hardcoding:**
   - Solve problems through generalized algorithms, part-of-speech context, maximal span suppression, and semantic clustering.
   - Do NOT introduce narrow regexes matching single school names, candidate names, or hardcoded category pairs.

4. **Multi-Domain Persona Verification:**
   - Benchmark and verify changes against cross-industry and international candidate personas.

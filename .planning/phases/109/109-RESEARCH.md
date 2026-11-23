# Phase 109 Research: Career-Ops Risk-Map Reformulation, Human-in-the-Loop Approve/Deny (✓/✕) & Deferred DOCX/PDF Rendering

## 1. Reverse-Engineered Findings from `tools/career-ops`, `tools/ai-job-search` & Industry Research
1. **`tools/career-ops` (`modes/heuristics/recruiter-side.md`, `modes/pdf.md`, `modes/pdf/hm-audit.md`):**
   - **Recruiter-Side Risk Map:** Before drafting, map 5 universal screener doubts (*stack/tool proof*, *ownership/seniority*, *domain/workflow translation*, *hard-gate/logistics*, *vague vs concrete*) to verified Master Profile evidence.
   - **Six-Second Clarity Gate & Business-Value Formula:** Top third must surface target fit + strongest matching proof; bullets follow `Action + system/scope + tool/approach + outcome + proof`.
   - **Adversarial Review + Human Decision Gate:** *"The audit recommends; the user decides."* Proposed rewrites are presented to the user before final rendering.
2. **`tools/ai-job-search` (`CLAUDE.md`):**
   - **Fit-First & Language/Dealbreaker Gates:** Evaluate fit and surface hard constraints before generating final documents, then run a strict verification checklist (`verify-cv-facts`).
3. **Industry Research (ATS + Human-in-the-Loop Best Practices):**
   - **Translate, Don't Fabricate (CAR Formula):** Reframe *actual* work into the JD's nomenclature (Context-Action-Result) while keeping every tool/metric anchored in source evidence.
   - **Human-in-the-Loop Ground-Truth Audit:** Give the candidate explicit Approve (`✓`) / Deny (`✕`) control over every AI-proposed reformulation and skill/gap confirmation, and defer final `.docx`/`.pdf` generation until the user approves and clicks Apply/Download.

## 2. Answer to "Is `developed` / `architected` hardcoded anywhere?"
- **Yes (partially):** `scripts/engine/tailor-drafter.js` (`translateBulletVocabularyInPlace`) had a hardcoded same-seniority 1-word verb-swap list (`Built -> Developed`, `Created -> Designed`, `Managed -> Coordinated`, etc.) that fired in deterministic fallback mode. Phase 109 removes this cosmetic 1-word verb-swap list and replaces it with Risk-Map + CAR framing.

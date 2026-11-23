# Phase 117 Research: Head-to-Head Verification (`JobRyt AI` vs `AienTech/dossier`)

## 1. Side-by-Side Comparison (Keep Stronger, Adopt Only What Improves JobRyt AI)

| Component | JobRyt AI (Current) | AienTech/dossier (`tools/dossier`) | Verdict |
|---|---|---|---|
| **Bullet Rewriting & Opt-In Control** | Separates ordering from 2–4 rewrite candidates (`selectRewriteCandidates`), strict **opt-in** `✓ Approve` / `✕ Deny` (`=== true`), zero silent bullet deletion (`suggestedDeletions`). | Rewrites all roles to 2–5 bullets (can drop bullets) and auto-applies rewrites unless undone via chat. | **Keep JobRyt AI** (far safer & user-controlled). |
| **Factual Grounding / Claim Guard** | `verifyBulletRewriteTruth` enforces metrics, tools, entities, and outcome claims (`improved`/`efficiency`) are a strict subset of the **source bullet** (plus approved additions). | `fact-guard.ts` checks against `profile + posting` (which allows JD numbers into candidate claims). | **Keep JobRyt AI** (stricter zero-fabrication guarantee). |
| **LLM Resilience** | Live daily Top-10 model discovery + multi-key pool + `18s` parallel per-role calls + `tailoring_degraded` fallback. | Single configured provider without multi-key round-robin or degraded fallback. | **Keep JobRyt AI**. |
| **Gap Classification Speed & Determinism** | Deterministic `tailor-gap-classifier.js` + `taxonomy-resolver.js` + parenthetical/comma unfolding (`<5ms`). | Extra LLM call for matching. | **Keep JobRyt AI** (instant & deterministic). |
| **Typed JD Requirement Extraction** | `extractJdSkillsWithLlm` returns a flat `skills[]` list. | `extract-posting.ts` returns typed `{ skills, languages, yearsRequired, isPosting }`. | **Adopt from Dossier** (cleanly separates languages & years from skill gaps). |
| **Bullet-to-Requirement Traceability (`serves`)** | Shows `Moved Up` / `Suggested Rewrite` without showing which JD requirement the bullet addresses. | Tags bullets with `serves` (which JD requirements each bullet covers). | **Adopt from Dossier** (compute deterministically in `tailor-diff.js`). |
| **Plain-English Tailoring Summary** | Numeric counts only (`9 reordered • 1 reformulated • 16 verbatim`). | `tailoring-summary.ts` builds a deterministic plain-English summary from actual diff state. | **Adopt from Dossier** (add concise `plainSummary` in `tailor-diff.js`). |

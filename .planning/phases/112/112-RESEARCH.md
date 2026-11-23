---
phase: 112
level: 2
researched_at: 2026-11-22
---

# Phase 112 Research: Why Bullet Reformulation Is Barely Happening & How Bullets Are Currently Selected

## Questions Investigated
1. How does the app/AI currently select which experience bullet points to reformulate?
2. Why is little or no actual reformulation appearing in the tailored output?

## Findings (Verified in Code)

### 1. Current Bullet Selection Logic
- **`scoreBulletRelevance` (`scripts/engine/tailor-drafter.js:696-726`)**: Every bullet in `profile.experience` is scored against:
  - Extracted JD keywords (`jdKeywords`)
  - Runtime JD theme tokens (`jdThemeTokens`)
  - Best matching IDF-weighted JD responsibility clause via `matchBulletToBestJdClause(bullet, jdClauses)` (`lines 385-415`)
  - Quantified metric presence bonus (`line 721`)
- **Ordering (`lines 1188-1205` & `1403-1424`)**: Context-defining bullets (`CONTEXT_DEFINING_RE`) stay pinned first per role; remaining bullets are sorted descending by `scoreBulletRelevance`.
- **LLM Input (`lines 1421, 1462-1463`)**: `preAlignedExperience` sends all pre-ordered bullets and up to 3 `topMatchedResponsibilities` per role to the LLM with `prompts/tailor-resume.txt` (`line 27`), asking it to rewrite top matching bullets using CAR framing (`Context-Action-Result`).

### 2. Why Almost No Actual Reformulation Happens (4 Compounding Blockers)

1. **4.5-Second LLM Timeout Falls Back to Deterministic Mode (`tailor-drafter.js:1475, 1488-1489`)**
   - `callLlmWithWaterfall(..., { timeoutMs: 4500, lowLatency: true, skipGemma: true })` only allows **4.5 seconds** to generate the entire JSON (summary + all roles/bullets + 320-word cover letter).
   - Live container logs show frequent timeout stalls (`The operation was aborted due to timeout`), causing line 1489 to fall back to `buildDeterministicResume(...)`.

2. **Deterministic Rewriter Only Has 2 Narrow Regexes (`translateBulletVocabularyInPlace`, `lines 800-836`)**
   - When fallback runs (or in `reformulateTopBulletsForJd`, `lines 949-978`), `translateBulletVocabularyInPlace` only fires if:
     - A bullet has a comma followed by `, enforcing|validating|supporting|maintaining|...` (front-loads that trailing clause), **OR**
     - It can swap `client` ↔ `customer`.
   - Otherwise it returns `null`, and `reformulateTopBulletsForJd` leaves the bullet **100% verbatim** (despite the docstring on `line 917` claiming it reformulates the top 2 bullets per role).

3. **Recruiter-Side Risk Map Is Computed but Never Sent to the LLM (`line 1384` vs `1435-1466`)**
   - `prompts/tailor-resume.txt:27` instructs the LLM to *"directly answer the Recruiter-Side Risk Map using the JD's exact terminology"*, but `recruiterRiskMap` is **not** included in `resumeUserPrompt` (`lines 1435-1466`).

4. **Strict Anchor Lock Reverts Valid LLM Rewrites (`preserveBulletEvidenceAnchors`, `lines 892-902`)**
   - Even when the LLM responds in time and rewrites a bullet, if the rewrite is `< 78%` of the original character length (`excessiveTruncation`) or alters any comparative hook/acronym casing, `preserveBulletEvidenceAnchors` discards the LLM rewrite and reverts via `weaveJdClauseIntoBullet` (which falls back to the original text).

## Recommended Fix Direction (For Phase 112 Planning)
1. **Dedicated Fast Bullet-Reformulation Pass (Top 2–3 JD-Matched Bullets per Role)**: Instead of cramming the entire resume + cover letter into a 4.5s single shot, give the unified call a realistic timeout (e.g. `12–15s`) OR run a focused, parallel/fast LLM call specifically for the top 2–3 highest-scoring JD-matched bullets per role, passing:
   - The bullet's matched JD responsibility clause (`matchBulletToBestJdClause`)
   - The `recruiterRiskMap` concerns
   - Strict ground-truth anchors (exact metrics & tools that must stay locked)
2. **Smarter Deterministic Fallback**: When offline/timed-out, actively reframe top 2 JD-matched bullets using CAR / action-outcome fronting + verified JD-aligned terminology from `gapAnalysis` rather than only `client/customer` swaps.
3. **Calibrate `preserveBulletEvidenceAnchors`**: Allow concise, punchy CAR rewrites (e.g. `>= 60%` length instead of `78%`) as long as all metrics and core acronyms are preserved.

# Phase 98: Multi-Role Same-Employer Diff Pairing Fix, Zero Bullet Loss & Authentic JD Vocabulary Reformulation

## 1. Root-Cause Diagnosis of the "Original vs. Tailored Completely Different" Bug

Inspecting the **Structured Before / After Transformation Diff** output revealed **three concrete bugs**:

### Bug 1: `tailor-diff.js` Matches Every Role at the Same Company (`Wipro`) to Role #1 (`origRoles[0]`)
- **Code:** `scripts/engine/tailor-diff.js:123`:
  ```javascript
  const oRole = origRoles.find(r =>
    normalizeDiffText(r.company) === normalizeDiffText(tRole.company)
  ) || origRoles[rIdx] || ...
  ```
- **What Happened:** Because all 3 of Sahana's roles are at **`Wipro`** (`Power Trading & Market Analytics @ Wipro`, `Fraud Analytics & Risk Scoring @ Wipro`, `Healthcare Data Analytics @ Wipro`), `origRoles.find(r => r.company === 'wipro')` **always returned `origRoles[0]` (Role #1: Power Trading)** when diffing Role #2 (`Fraud Analytics`) and Role #3 (`Healthcare Data Analytics`)!
- **Why Original vs. Tailored Looked Completely Unrelated:**
  - When `tailor-diff.js` diffed Role #2 (`Fraud Analytics`), it compared each Fraud Analytics bullet against **Role #1's Power Trading bullets**!
  - Whichever Role #1 bullet shared 1–2 words (like `"SQL"` or `"Power BI"` or `"data"`) won `bestSim` (e.g., `0.12`), and `tailor-diff.js` fell into the `else` branch (`status = 'reformulated'`), displaying Role #1's Power Trading bullet as the **"Original"** and Role #2's untouched Fraud Analytics bullet as the **"Tailored"** rewrite!
  - This affects **any candidate anywhere in the world who held multiple roles, promotions, or client projects at the same employer**.

### Bug 2: False `"Reordered"` Detection When Earlier Bullets Are Omitted + Unclaimed Bullet Matching
- **What Happened in Role #1:** The LLM omitted bullet #6 (`"Performed end-to-end data profiling..."`) from Role #1. Because bullet #6 was deleted, original bullet #7 (`"Designed a star schema..."`) shifted from index 6 to index 5 (`#7 to #6`), and original bullet #8 shifted from index 7 to index 6 (`#8 to #7`). `tailor-diff.js` checked `bestOrigIdx !== tBIdx` and falsely reported both as `"🔄 REORDERED: Promoted from bullet #7 to #6 for 6-second recruiter clarity"`, even though their relative order never changed!
- Additionally, `tailor-diff.js` allowed the same `bestOrigBullet` to be matched multiple times against different tailored bullets even when similarity was near zero (`< 0.35`).

### Bug 3: Silent Bullet Deletion by LLM & Lack of Genuine Controlled Bullet Reformulation
- **What Happened:** The LLM returned only 7 of 9 bullets for Role #1, 5 of 9 bullets for Role #2, and 4 of 8 bullets for Role #3—silently deleting 10 achievements from the resume—and copied the remaining 16 bullets **100% verbatim** without adapting a single bullet to the target JD's vocabulary. Meanwhile, its summary introduced clichés (`"Proven expertise"`, `"Strong track record"`).

---

## 2. Plan Decomposition & Work Packages

### **Plan 98.1: Fix Multi-Role Same-Employer Pairing & Relative Reorder Detection in `tailor-diff.js`**
- **File:** `scripts/engine/tailor-diff.js`
- **Implementation:**
  1. **Unique Role Pairing (`matchOriginalRole`):** Track `usedOrigRoleIndices = new Set()`. Match `tRole` to `origRoles` by:
     - Exact `(company + dates)` or `(company + title)` among unused roles
     - Positional match `origRoles[rIdx]` if `company` matches and `rIdx` is unused
     - Fallback to `origRoles[rIdx]`
  2. **1-to-1 Bullet Pairing & Minimum Similarity Threshold:**
     - Match high-similarity (`>= 0.92`) verbatim/reordered bullets first so each original bullet index is claimed at most once.
     - Match remaining tailored bullets to unclaimed original bullets within the **same role** only when `bestSim >= 0.30`; otherwise pair with the same-index unclaimed original bullet from that role.
  3. **True Relative Promotion Detection:**
     - Only classify a verbatim bullet (`bestSim >= 0.92`) as `'reordered'` if it actually moved **ahead** of another surviving bullet that originally preceded it (or moved into the top 2 positions from position >= 3), rather than merely shifting index because an earlier bullet was removed.

### **Plan 98.2: Prevent Silent Bullet Loss & Enforce Genuine JD-Aligned Top-Bullet Reformulation**
- **Files:** `scripts/engine/tailor-drafter.js`, `prompts/tailor-resume.txt`, `scripts/engine/voice-dna.js`
- **Implementation:**
  1. **Zero Bullet Loss Guard (`tailor-drafter.js`):**
     - After LLM drafting, for each role in `tailoredExperience`, check against the corresponding role in `profile.experience`. If the LLM omitted any original bullets (identified via `tokenSimilarity >= 0.35`), automatically restore the missing bullets at the end of that role so **zero candidate achievements are silently deleted**.
  2. **Controlled Top-Bullet JD Vocabulary Reformulation (`prompts/tailor-resume.txt` & `tailor-drafter.js`):**
     - Update `prompts/tailor-resume.txt` to require:
       - Keep **all** bullets for each role (never drop bullets).
       - **Reorder** bullets within each role so the 2–3 achievements most relevant to the target JD come first.
       - **Reformulate** the top 1–2 bullets per role to naturally incorporate the JD's exact terminology where truthfully supported by that bullet's existing action/scope (preserving 100% of original metrics and facts).
     - In `buildDeterministicResume()` (`tailor-drafter.js`), also apply lightweight, truthful JD-term alignment on the top-ranked bullet when a synonym from `SYNONYMS` (`keyword-coverage.js`) appears in the JD while its variant appears in the bullet (e.g., aligning acronym/full-form surface terms without inventing facts).
  3. **Voice DNA Cliché Expansion (`scripts/engine/voice-dna.js`):**
     - Add `"proven expertise in"` -> `"expertise in"` and `"strong track record of"` -> `"demonstrated background in"` to `BANNED_PATTERNS` so LLM summaries never slip those clichés through.

### **Plan 98.3: Empirical Verification & Live Job Re-Tailoring**
- **Files:** `tests/test-phase98-diff-pairing-and-bullet-integrity.test.js`
- **Verification:**
  - Test a multi-role same-employer profile (3 roles at `Wipro`, 2 roles at `NHS`, 2 roles at `Siemens`) through `generateTailoringDiff()` and `draftTailoredApplication()`:
    - Assert Role #2 and Role #3 diff against their **own** original bullets (0 cross-role bullet mix-ups!).
    - Assert 100% of original bullets are retained across all roles (0 dropped bullets).
    - Assert shifting caused by deletion is never falsely reported, and genuine promotions/reformulations are accurately paired 1-to-1.
  - Re-tailor the active jobs in `data/tailored/` so the live UI reflects the fixed diff and full bullet set immediately.

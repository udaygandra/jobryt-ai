# Phase 90: Gemini Key Pool In-Place Edit & Key Lifecycle Management

## 1. Executive Summary & Design Rationale

### Current State Assessment
- **Delete Option**: **Already implemented and fully operational**. In the Active Key Pool table, every key row features a red `Delete` button calling `DELETE /api/settings/ai-keys/:id` and removing the key from `settings.json` and `llm_state.json`. There is also a `Pause / Enable` toggle.
- **Edit Option**: **Currently missing**. Users cannot edit the Gmail ID / Account Label (for typos or re-labeling) or update an existing key's secret without deleting and re-creating the entry from scratch.

### Objectives for Phase 90
1. **Backend In-Place Edit Engine**: Implement `updateGeminiKeyInPool(id, { email, label, key })` in `scripts/core/settings-helper.js` and expose `PUT /api/settings/ai-keys/:id` in `src/routes/settings.js`.
2. **Inline Edit UX in Settings Table**: Add a clean `Edit` action button next to `Pause` and `Delete` in the table. Clicking `Edit` reveals an inline editor or modal pre-filled with the current Gmail ID and masked key, allowing seamless editing and saving.
3. **Secret Verification on Key Rotation**: If a user updates the key string, the backend re-validates the new key against Google Gemini API before committing changes. If only the email/label changed, it updates metadata instantaneously with zero latency.
4. **Empirical Verification Suite**: Extend `test-phase87-gemini-multi-key-waterfall.test.js` with key editing test cases, and verify all 9 regression suites pass 100%.

---

## 2. Plan Breakdown

### Plan 90.1: Backend In-Place Key Update Engine & Route
- **Target Files**: `scripts/core/settings-helper.js`, `src/routes/settings.js`
- **Tasks**:
  1. In `scripts/core/settings-helper.js`:
     - Implement `updateGeminiKeyInPool(id, { email, label, key })`:
       - Finds entry by `id`.
       - Updates `email` and `label` if provided.
       - If a new `key` string is provided (not empty and not masked), computes new `masked` format and updates `key`.
       - Updates `updated_at` timestamp.
       - Saves to `settings.json` and returns updated pool.
  2. In `src/routes/settings.js`:
     - Add `PUT /api/settings/ai-keys/:id`:
       - Validates input.
       - If new API key is supplied, calls `validateGeminiKey(newKey)` to ensure the new key is functional.
       - Calls `updateGeminiKeyInPool` and returns updated keys list.

### Plan 90.2: Frontend Edit Modal & Table Action Integration
- **Target Files**: `public/index.html`, `public/js/settings.js`
- **Tasks**:
  1. In `public/index.html`:
     - Add lightweight Edit Key modal (`#edit-gemini-key-modal`):
       - Input for Gmail ID / Account Label.
       - Optional input for replacement Gemini API Key (leaves current key intact if blank).
       - Action buttons: "Save Changes" and "Cancel".
  2. In `public/js/settings.js`:
     - Add `Edit` button to each row in `loadGeminiKeyPool`:
       `<button type="button" onclick="openEditGeminiKeyModal('${k.id}', '${escapeHtml(k.email)}', '${escapeHtml(k.label)}', '${escapeHtml(k.masked)}')" class="px-2 py-1 text-[11px] rounded border border-[#2B3036] hover:bg-[#1C2024] text-[#D9A441] hover:text-[#F3C363] cursor-pointer">Edit</button>`
     - Implement `openEditGeminiKeyModal`, `closeEditGeminiKeyModal`, and `saveEditedGeminiKey()`.
     - Refresh key pool upon save and show friendly toast notification.

### Plan 90.3: Empirical Verification & Regression Testing
- **Target Files**: `tests/test-phase87-gemini-multi-key-waterfall.test.js`
- **Tasks**:
  1. Add tests verifying:
     - Editing email / label preserves existing key secret.
     - Editing key secret properly validates and updates masked representation.
     - Updating non-existent key returns clean 404 error.
  2. Run `npm test` across all 9 test suites to guarantee 100% pass rate.

---

## 3. Definition of Done
1. Users can delete any Gemini key via the existing `Delete` button (confirmed working).
2. Users can edit the Gmail ID, account label, or replace the API key string via a new `Edit` button.
3. Editing without changing the key preserves the existing secret safely.
4. Editing with a new key validates the key before saving.
5. All 9 test suites in `npm test` pass with 0 failures.

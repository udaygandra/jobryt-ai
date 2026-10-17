# Phase 39 Research: Authentic Contract Type Detection, Holistic Workplace Filtering & High-Performance Streaming Scan UX (Global Multi-Country Scope)

## Executive Summary
This document synthesizes the engineering, product, and UI/UX design architecture for Phase 39, addressing three critical core platform needs across **all supported global countries and 16+ job boards**:
- **Supported Global Country Scopes:**
  - North America: United States (US), Canada (CA).
  - Europe: United Kingdom (GB/UK), Germany (DE), France (FR), Netherlands (NL), Italy (IT), Spain (ES), Poland (PL), Austria (AT), Sweden (SE), Switzerland (CH), Ireland (IE).
  - Asia-Pacific: India (IN), Singapore (SG), Australia (AU), New Zealand (NZ), Japan (JP).
  - Middle East: UAE & Gulf (AE / GCC).
  - Latin America: Brazil (BR), Mexico (MX).
  - Global / Worldwide Remote: Global feeds (Jobicy, Remotive, ArbeitNow, Himalayas).

---

## 1. Requirement 1: Authentic Job Contract Type Extraction (All Job Types & Countries)

### The Problem:
`node-logic.js` previously contained a hardcoded fallback:
```javascript
contract_type: rawJob.contractType || rawJob.contract_time || 'Full-time'
```
Because most API feeds (or scraped snippets) do not populate `contractType`, every single opportunity (whether an internship, contract, part-time, or unstated) was forced to display `'Full-time'`, making Jobryt AI look inaccurate.

### The Solution: Multi-Tier Universal Classifier (`detectContractType`)
1. **Tier 1: Upstream Raw Board Metadata:**
   - Adzuna: `rawJob.contract_time` (`'full_time'`, `'part_time'`), `rawJob.contract_type` (`'permanent'`, `'contract'`).
   - Reed.co.uk: `item.contractType` (`'Contract'`, `'Permanent'`, `'Temporary'`).
   - Bundesagentur für Arbeit: `rawJob.arbeitszeit` (`'Vollzeit'`, `'Teilzeit'`), `rawJob.vertragsart`.
   - WTTJ (France): `item.contract_type` (`'FULL_TIME'`, `'PART_TIME'`, `'INTERNSHIP'`, `'FREELANCE'`, `'APPRENTICESHIP'`, `'VIE'`).
   - USAJOBS: `item.UserArea?.Details?.WorkType`, `item.UserArea?.Details?.JobSummary`.
   - Vagas (Brazil): `item.tipo_contrato` (`'CLT'`, `'PJ'`, `'Estágio'`, `'Temporário'`).
   - Jobicy / Remotive / ArbeitNow: `item.jobType`, `item.employment_type`.
2. **Tier 2: Global Multilingual Regex Analysis on Title & Excerpt:**
   - **Contract / Temporary:**
     `/\b(contract|contractor|fixed[- ]term|temp|temporary|freelance|c2c|w2 contract|befristet|contrat pro|cdd|prestador|pj|autônomo)\b/i`
   - **Internship / Co-op / Graduate:**
     `/\b(intern|internship|co-?op|student|trainee|praktikum|werkstudent|stage|alternance|estágio|estagiário|graduate program)\b/i`
   - **Part-time:**
     `/\b(part[- ]time|parttime|casual|teilzeit|temps partiel|meio período)\b/i`
   - **Full-time / Permanent:**
     `/\b(full[- ]time|fulltime|permanent|indefinido|vollzeit|festanstellung|cdi|clt)\b/i`
3. **Tier 3: Graceful Unstated Handling:**
   - If no explicit contract type is stated or detectable, return `null` / `""`.
   - The UI will omit the badge entirely rather than making false claims.

---

## 2. Requirement 2: Holistic Remote & Hybrid Workplace Filter (All Countries & Boards)

### The Problem:
In `public/js/opportunities.js`:
```javascript
const mode = (job.workplace_type || job.remote_status || '').toLowerCase();
if (worktype === 'remote') {
  if (!mode.includes('remote') && !job.is_remote) return false;
}
```
When jobs are fetched from ArbeitNow, Jobicy, Himalayas, LinkedIn, or Adzuna, the remote information is often in `job.location` (`"Remote"`, `"Worldwide (Remote)"`, `"Toronto, ON (Remote)"`, `"Telework/Remote"`) or in `job.title` (`"Account Executive - Remote"`). The current code ignored `location` and `title`, resulting in **0 remote jobs displayed** when clicking the Remote filter pill.

### The Solution:
Combine all signals:
```javascript
const loc = (job.location || '').toLowerCase();
const title = (job.title || '').toLowerCase();
const mode = (job.workplace_type || job.remote_status || '').toLowerCase();

const isRemote = job.is_remote === true || 
                 loc.includes('remote') || 
                 loc.includes('telecommute') || 
                 loc.includes('anywhere') || 
                 loc.includes('virtual') || 
                 loc.includes('work from home') || 
                 loc.includes('wfh') || 
                 loc.includes('télétravail') || 
                 loc.includes('homeoffice') || 
                 loc.includes('remoto') ||
                 title.includes('remote') || 
                 mode.includes('remote');

const isHybrid = mode.includes('hybrid') || 
                 loc.includes('hybrid') || 
                 loc.includes('hybride') || 
                 loc.includes('híbrido') || 
                 title.includes('hybrid');
```
- Remote filter matches all `isRemote` postings.
- Hybrid filter matches all `isHybrid` postings.
- "Any" / "All" retains all postings without data loss.

---

## 3. Requirement 3: Optimistic Streaming Scan UX (No Popup Modal, Instant 1st Page)

### The Problem:
Clicking "Run Scan" opened `#scan-modal`, popping up a dark modal dialog over the whole screen. This broke the user's focus, felt slow, and prevented them from seeing early results.

### The Solution:
1. **Decouple "Run Scan" from Modal:**
   - Clicking "Run Scan" never opens `#scan-modal`.
   - Header button turns into an active state: `Scanning...` with a subtle spinner.
2. **Inline Live Progress Banner (`#opp-live-scan-banner`):**
   - Renders right above `#opp-filter-bar`.
   - Displays real-time progress: *"Scanning 16 job boards (Adzuna, LinkedIn, Job Bank...)"* and a live counter *"Found X qualified jobs"*.
3. **Progressive Instant Hydration:**
   - As micro-batches arrive in SQLite and are reported by `/api/pipeline/status`, newly qualified jobs are immediately pushed into `window.allLoadedPendingJobs`.
   - Page 1 of Opportunities renders immediately with the first qualified jobs within 2–3 seconds while the rest of the boards finish in the background.
4. **On-Demand Diagnostics:**
   - Clicking the existing **"Scan Insights & Logs"** button opens the detailed diagnostics modal whenever the user wants to inspect detailed crawler logs.

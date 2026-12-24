/**
 * src/routes/jobs.js — Job Management & Real-World Application Tracking Routes
 * Handles pending, applied, rejected jobs, tailoring, status lifecycles, and user notes.
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const { z } = require('zod');
const router = express.Router();
const jobsDb = require('../../scripts/core/jobs-db');
const settingsHelper = require('../../scripts/core/settings-helper');
const { getDataDir, sanitizeArtifactFilename, safeJoin, writeFileAtomicSync } = require('../../scripts/core/common-utils');
const { fetchLinkedInJobDetails, fetchJobBankDetails } = require('../../scripts/engine/fetch-all-boards');
const { fetchFullJobDescription, classifyJdCompleteness } = require('../../scripts/engine/jd-fetcher');
const {
  computeHeuristicScore,
  runParseScore,
  computeVerdictBand,
  computeScoreEvidenceAndConfidence
} = require('../../scripts/engine/node-logic');
const { callLLMProvider, callLLMWithResilience, buildDynamicScoringPrompt } = require('../../scripts/engine/llm-provider');
const { cleanJobPosting, evaluatePostingFitAndLegitimacy } = require('../../scripts/engine/posting-guard');
const { getMasterProfile } = require('./profile');
const { computeProfileIdentity, resolveAppliedRowOwnerName, isProfileMismatch } = require('../../scripts/core/profile-identity');

function checkAppliedJobProfileLock(jobId) {
  if (!jobId) return null;
  const appRow = jobsDb.getAppliedJob(jobId);
  if (!appRow) return null;
  const activeProfile = getMasterProfile();
  if (!isProfileMismatch(appRow, activeProfile)) return null;
  const owner = resolveAppliedRowOwnerName(appRow) || 'a previous resume profile';
  return {
    locked: true,
    ownerName: owner,
    error: `This application belongs to a different resume profile (${owner}). Tailoring, cover letter editing, and AI drafting are locked to prevent mixing profiles — you can still download saved files, update stages, or add notes.`
  };
}
const { draftTailoredApplication, buildApplicationQaAndStarDrafts, draftCustomPortalAnswer } = require('../../scripts/engine/tailor-drafter');
const { verifyFactualGrounding } = require('../../scripts/engine/tailor-fact-verifier');
// Lazy-loaded heavy document renderers (docx / pdfkit) for sub-second server cold boot
let _renderResumeDocxMod = null;
let _renderResumePdfMod = null;
let _renderCoverLetterMod = null;
function renderResumeDocx(...args) {
  if (!_renderResumeDocxMod) _renderResumeDocxMod = require('../../scripts/engine/render-resume-docx');
  return _renderResumeDocxMod.renderResumeDocx(...args);
}
function renderResumePdf(...args) {
  if (!_renderResumePdfMod) _renderResumePdfMod = require('../../scripts/engine/render-resume-pdf');
  return _renderResumePdfMod.renderResumePdf(...args);
}
function resolvePageFormat(...args) {
  if (!_renderResumePdfMod) _renderResumePdfMod = require('../../scripts/engine/render-resume-pdf');
  return _renderResumePdfMod.resolvePageFormat(...args);
}
function renderCoverLetterTxt(...args) {
  if (!_renderCoverLetterMod) _renderCoverLetterMod = require('../../scripts/engine/render-cover-letter');
  return _renderCoverLetterMod.renderCoverLetterTxt(...args);
}
function renderCoverLetterDocx(...args) {
  if (!_renderCoverLetterMod) _renderCoverLetterMod = require('../../scripts/engine/render-cover-letter');
  return _renderCoverLetterMod.renderCoverLetterDocx(...args);
}
function renderCoverLetterPdf(...args) {
  if (!_renderCoverLetterMod) _renderCoverLetterMod = require('../../scripts/engine/render-cover-letter');
  return _renderCoverLetterMod.renderCoverLetterPdf(...args);
}
const { computeKeywordCoverage } = require('../../scripts/engine/keyword-coverage');
const { generateTailoringDiff } = require('../../scripts/engine/tailor-diff');
const { reviewTailoredApplication, applyReviewerStructuredEdits, buildResumeScorecard } = require('../../scripts/engine/tailor-reviewer');
const { reconcileJobSkills, buildCanonicalSkillLedger } = require('../../scripts/engine/tailor-gap-classifier');
const { extractRoleRequirements } = require('../../scripts/engine/requirement-extractor');
const { canonicalizeSkillAlias, isProseClauseNoise } = require('../../scripts/engine/canonical-skill-registry');

const _jobLocks = new Map();
function withJobLock(lockKey, fn) {
  const key = String(lockKey || 'default');
  const prev = _jobLocks.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  const cleanup = next.catch(() => { }).then(() => {
    if (_jobLocks.get(key) === cleanup) {
      _jobLocks.delete(key);
    }
  });
  _jobLocks.set(key, cleanup);
  return next;
}

// Elastic N-Key LLM Tailoring Semaphore (scales automatically with active Gemini key pool & host RAM/CPU)
const { computeKeyPoolExecutionPlan } = require('../../scripts/engine/adaptive-concurrency');
function getMaxConcurrentLlmTailors() {
  try {
    const activeCount = typeof settingsHelper.getActiveGeminiKeys === 'function'
      ? settingsHelper.getActiveGeminiKeys().length
      : 1;
    return computeKeyPoolExecutionPlan(Math.max(1, activeCount)).tailoringConcurrency;
  } catch (_) {
    return 2;
  }
}
let _activeLlmTailors = 0;
const _llmTailorQueue = [];
async function withLlmTailorSlot(fn) {
  while (_activeLlmTailors >= getMaxConcurrentLlmTailors()) {
    await new Promise(resolve => _llmTailorQueue.push(resolve));
  }
  _activeLlmTailors++;
  try {
    return await fn();
  } finally {
    _activeLlmTailors--;
    if (_llmTailorQueue.length > 0) {
      const next = _llmTailorQueue.shift();
      next();
    }
  }
}

function writeJsonAtomic(filePath, data) {
  writeFileAtomicSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

const SKILL_LEDGER_VERSION = 5;

function reconcileJobRecordWithProfile(job, profile, options = {}) {
  if (!job || typeof job !== 'object') return job;
  const purgeStale = Boolean(options.purgeStaleRequirements);
  const rawCandidates = purgeStale
    ? [
      ...(Array.isArray(options.extraCandidates) ? options.extraCandidates : []),
      ...(Array.isArray(job.required_skills) ? job.required_skills : []),
      ...(Array.isArray(job.preferred_skills) ? job.preferred_skills : []),
      ...(Array.isArray(job.key_matched_skills) ? job.key_matched_skills : []),
      ...(Array.isArray(job.missing_skills) ? job.missing_skills : []),
      ...(Array.isArray(job.confirmed_skills) ? job.confirmed_skills : [])
    ]
    : [
      ...(Array.isArray(options.extraCandidates) ? options.extraCandidates : []),
      ...(Array.isArray(job.requirements) ? job.requirements : []),
      ...(Array.isArray(job.required_skills) ? job.required_skills : []),
      ...(Array.isArray(job.preferred_skills) ? job.preferred_skills : []),
      ...(Array.isArray(job.key_matched_skills) ? job.key_matched_skills : []),
      ...(Array.isArray(job.supported_by_resume) ? job.supported_by_resume : []),
      ...(Array.isArray(job.missing_skills) ? job.missing_skills : []),
      ...(Array.isArray(job.skills) ? job.skills : [])
    ];
  if (rawCandidates.length === 0) return job;

  let cachedSemanticMatches = [];
  if (typeof jobsDb.getCachedSkillEquivalences === 'function') {
    try {
      cachedSemanticMatches = jobsDb.getCachedSkillEquivalences(rawCandidates);
    } catch (_) { cachedSemanticMatches = []; }
  }
  const mergedSemanticMatches = [
    ...(Array.isArray(options.semanticMatches) ? options.semanticMatches : []),
    ...(Array.isArray(job.semantic_matches) ? job.semantic_matches : []),
    ...cachedSemanticMatches
  ];

  const reqSrcPre = Array.isArray(options.requiredCandidates) && options.requiredCandidates.length > 0
    ? options.requiredCandidates
    : (Array.isArray(job.required_skills) ? job.required_skills : []);
  const prefSrcPre = Array.isArray(options.preferredCandidates) && options.preferredCandidates.length > 0
    ? options.preferredCandidates
    : (Array.isArray(job.preferred_skills) ? job.preferred_skills : []);

  if (reqSrcPre.length > 0) {
    const v5 = buildCanonicalSkillLedger(job, profile || {}, {
      requiredSkills: reqSrcPre,
      preferredSkills: prefSrcPre,
      alternativeSkillGroups: Array.isArray(job.alternative_skill_groups) ? job.alternative_skill_groups : [],
      targetRole: job.title || '',
      company: job.company || '',
      location: job.location || '',
      confirmedSkills: Array.isArray(job.confirmed_skills) ? job.confirmed_skills : [],
      trustAiSkills: Boolean(options.trustAiSkills || job._skill_source === 'llm_v1'),
      semanticMatches: mergedSemanticMatches
    });
    job._skill_ledger_version = SKILL_LEDGER_VERSION;
    job.requirements = v5.requirements;
    job.required_skills = v5.required_skills;
    job.preferred_skills = v5.preferred_skills;
    job.alternative_skill_groups = v5.alternative_skill_groups;
    job.key_matched_skills = v5.key_matched_skills;
    job.supported_by_resume = v5.supported_by_resume;
    job.suggested_skills_to_confirm = v5.supported_by_resume;
    job.missing_skills = v5.missing_skills;
    job.hard_gaps = v5.hard_gaps;
    job.unmatched_requirements = v5.hard_gaps;
    return job;
  }

  const ledger = reconcileJobSkills(rawCandidates, profile || {}, {
    targetRole: job.title || '',
    company: job.company || '',
    location: job.location || '',
    confirmedSkills: Array.isArray(job.confirmed_skills) ? job.confirmed_skills : [],
    trustAiSkills: Boolean(options.trustAiSkills || job._skill_source === 'llm_v1'),
    semanticMatches: mergedSemanticMatches
  });

  job.requirements = ledger.requirements;
  job.key_matched_skills = ledger.key_matched_skills;
  job.supported_by_resume = ledger.supported_by_resume;
  job.suggested_skills_to_confirm = ledger.supported_by_resume;
  job.missing_skills = ledger.missing_skills;
  job.hard_gaps = ledger.hard_gaps;
  job.unmatched_requirements = ledger.hard_gaps;

  const reqSrc = Array.isArray(options.requiredCandidates) && options.requiredCandidates.length > 0
    ? options.requiredCandidates
    : (Array.isArray(job.required_skills) ? job.required_skills : []);
  const prefSrc = Array.isArray(options.preferredCandidates) && options.preferredCandidates.length > 0
    ? options.preferredCandidates
    : (Array.isArray(job.preferred_skills) ? job.preferred_skills : []);

  if (reqSrc.length > 0 || prefSrc.length > 0) {
    const allowedSet = new Set(ledger.requirements.map(s => s.toLowerCase()));
    const normUnique = (arr, excl = new Set()) => {
      const out = [];
      const seen = new Set();
      for (const s of arr) {
        const c = canonicalizeSkillAlias(String(s || '').trim());
        if (!c || isProseClauseNoise(c)) continue;
        const k = c.toLowerCase();
        if (!allowedSet.has(k) || excl.has(k) || seen.has(k)) continue;
        seen.add(k);
        out.push(c);
      }
      return out;
    };
    job.required_skills = normUnique(reqSrc);
    const reqLow = new Set(job.required_skills.map(s => s.toLowerCase()));
    job.preferred_skills = normUnique(prefSrc, reqLow);
  }

  // Keep Missing Skills to Confirm crisp & complete (<= 20 highest-signal hard gaps, mandatory required before preferred)
  const reqLowPriority = new Set((Array.isArray(job.required_skills) ? job.required_skills : []).map(s => s.toLowerCase()));
  const orderedGaps = [...ledger.missing_skills].sort((a, b) => {
    const aReq = reqLowPriority.has(a.toLowerCase()) ? 1 : 0;
    const bReq = reqLowPriority.has(b.toLowerCase()) ? 1 : 0;
    return bReq - aReq;
  }).slice(0, 20);
  job.missing_skills = orderedGaps;
  job.hard_gaps = orderedGaps;
  job.unmatched_requirements = orderedGaps;
  return job;
}

const crypto = require('crypto');

function computeProfileLedgerFingerprint(profile = {}) {
  try {
    const sig = {
      skills: profile.skills || [],
      skills_categorized: profile.skills_categorized || [],
      all_skills: profile.all_skills || [],
      target_titles: profile.target_titles || [],
      certifications: profile.certifications || [],
      experience: (Array.isArray(profile.experience) ? profile.experience : []).map(e => ({
        title: e?.title || '',
        bullets: e?.bullets || []
      }))
    };
    return crypto.createHash('sha256').update(JSON.stringify(sig)).digest('hex').slice(0, 16);
  } catch (_) {
    return 'default';
  }
}

function toPendingListDto(job) {
  if (!job || typeof job !== 'object') return job;
  const { raw_jd_text, rawText, payload_json, segmented_sections_json, jd_vocabulary_json, ...slim } = job;
  return slim;
}

function toAppliedListDto(j) {
  if (!j || typeof j !== 'object') return j;
  const {
    payload_json,
    pdf_base64,
    tailored_resume_json,
    tailoring_diff,
    posting_guard,
    tailored_experience,
    raw_jd_text,
    rawText,
    ...slim
  } = j;
  return slim;
}

function getEnrichedSlimPendingJobs(limit = null) {
  const jobs = (jobsDb.getPendingJobs(limit) || []).map(toPendingListDto);
  if (jobs.length > 0 && typeof jobsDb.getContactsMapByCompanyKeys === 'function') {
    const contactsMap = jobsDb.getContactsMapByCompanyKeys(jobs.map(j => j.company));
    for (const job of jobs) {
      const ck = jobsDb.isPlaceholderCompany(job.company) ? '' : jobsDb.normalizeCompanyKey(job.company);
      const matched = ck ? (contactsMap.get(ck) || []) : [];
      job.known_contacts = matched.slice(0, 3).map(c => ({
        id: c.id,
        contact_name: c.contact_name || '',
        contact_role: c.contact_role || '',
        status: c.status || 'saved'
      }));
    }
  }
  return jobs;
}

function getEnrichedSlimAppliedJobs(activeProfile = null, limit = null) {
  const prof = activeProfile || getMasterProfile();
  const rawApplied = typeof jobsDb.getEnrichedAppliedJobsWithContacts === 'function'
    ? jobsDb.getEnrichedAppliedJobsWithContacts(limit)
    : jobsDb.getAppliedJobs(limit);
  return rawApplied.map((j) => {
    const mismatch = isProfileMismatch(j, prof);
    const ownerName = resolveAppliedRowOwnerName(j);
    const linkedContacts = Array.isArray(j.linked_contacts)
      ? j.linked_contacts.map(c => ({
          id: c.id,
          contact_name: c.contact_name || '',
          contact_role: c.contact_role || '',
          status: c.status || 'saved',
          channel: c.channel || 'linkedin',
          profile_url: c.profile_url || '',
          email: c.email || '',
          next_followup_at: c.next_followup_at || '',
          applied_job_id: c.applied_job_id || ''
        }))
      : [];
    const base = {
      ...toAppliedListDto(j),
      is_profile_mismatch: mismatch,
      profile_owner_name: ownerName,
      linked_contacts: linkedContacts,
      included_artifacts: Array.isArray(j.included_artifacts) ? j.included_artifacts : []
    };
    if (base.docx_filename) return base;
    const { docxFilename } = resolveSavedTailoredArtifacts(j.id, j);
    return docxFilename ? { ...base, docx_filename: docxFilename } : base;
  });
}

// GET /api/jobs/pending (non-blocking, profile-fingerprinted ledger cache with event-loop yielding)
router.get('/pending', async (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : null;
    const rawJobs = jobsDb.getPendingJobs(limit);
    const profile = getMasterProfile();
    const profileFp = computeProfileLedgerFingerprint(profile);
    const pendingSyncBatch = [];
    const jobs = [];
    let reconciledCount = 0;

    for (let idx = 0; idx < rawJobs.length; idx++) {
      const copy = { ...rawJobs[idx] };
      const desc = String(copy.description || '').trim();
      const versionMatch = Number(copy._skill_ledger_version || 0) >= SKILL_LEDGER_VERSION;
      const fpMatch = copy._profile_fp === profileFp;
      const isAiAuthoritative = copy._skill_source === 'llm_v1' &&
        ((Array.isArray(copy.required_skills) && copy.required_skills.length >= 2) ||
          (Array.isArray(copy.requirements) && copy.requirements.length >= 3));
      const needsFullJdExtract = !isAiAuthoritative && desc.length > 400 && (!copy._full_jd_ledger || !versionMatch);

      if (versionMatch && fpMatch && !needsFullJdExtract && copy.posting_signals) {
        jobs.push(toPendingListDto(copy));
        continue;
      }

      let opts = isAiAuthoritative ? { trustAiSkills: true } : {};
      if (needsFullJdExtract) {
        try {
          const extracted = extractRoleRequirements(desc, profile, {
            targetRole: copy.title || '',
            company: copy.company || '',
            location: copy.location || ''
          });
          opts = {
            extraCandidates: Array.isArray(extracted?.allCandidates) ? extracted.allCandidates : [],
            requiredCandidates: Array.isArray(extracted?.requiredCandidates) ? extracted.requiredCandidates : [],
            preferredCandidates: Array.isArray(extracted?.preferredCandidates) ? extracted.preferredCandidates : [],
            purgeStaleRequirements: !versionMatch
          };
          copy._full_jd_ledger = true;
        } catch (_) { }
      }
      reconcileJobRecordWithProfile(copy, profile, opts);
      copy.posting_signals = evaluatePostingFitAndLegitimacy(copy, profile);
      copy._skill_ledger_version = SKILL_LEDGER_VERSION;
      copy._profile_fp = profileFp;
      pendingSyncBatch.push(copy);
      jobs.push(toPendingListDto(copy));

      reconciledCount++;
      // Yield to the event loop every 5 reconciled jobs so /api/pipeline/run & /api/health never block
      if (reconciledCount % 5 === 0) {
        await new Promise(resolve => setImmediate(resolve));
      }
    }

    if (pendingSyncBatch.length > 0 && typeof jobsDb.updatePendingJobIfPresent === 'function') {
      jobsDb.withTransaction(jobsDb.getDb(), () => {
        for (const item of pendingSyncBatch) {
          jobsDb.updatePendingJobIfPresent(item);
        }
      });
    }

    // Batch-attach Known Contacts from Outreach CRM (single indexed SQL query)
    if (jobs.length > 0 && typeof jobsDb.getContactsMapByCompanyKeys === 'function') {
      const contactsMap = jobsDb.getContactsMapByCompanyKeys(jobs.map(j => j.company));
      for (const job of jobs) {
        const ck = jobsDb.isPlaceholderCompany(job.company) ? '' : jobsDb.normalizeCompanyKey(job.company);
        const matched = ck ? (contactsMap.get(ck) || []) : [];
        job.known_contacts = matched.slice(0, 3).map(c => ({
          id: c.id,
          contact_name: c.contact_name || '',
          contact_role: c.contact_role || '',
          status: c.status || 'saved'
        }));
      }
    }

    res.json({ count: jobs.length, jobs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function resolveSavedTailoredArtifacts(jobId, appliedRow = null) {
  const cleanId = String(jobId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!cleanId) return { record: null, docxFilename: appliedRow?.docx_filename || null };
  let record = null;
  let docxFilename = appliedRow?.docx_filename || null;
  try {
    const tailoredBase = path.join(getDataDir(), 'tailored');
    const dir = safeJoin(tailoredBase, cleanId);
    const jsonPath = safeJoin(dir, 'resume.json');
    if (fs.existsSync(jsonPath)) {
      record = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    }
    if (!docxFilename && record?.docx_filename) {
      const candidate = sanitizeArtifactFilename(record.docx_filename, '.docx');
      if (candidate && fs.existsSync(safeJoin(dir, candidate))) {
        docxFilename = candidate;
      }
    }
    if (!docxFilename && appliedRow?.pdf_filename && /\.pdf$/i.test(appliedRow.pdf_filename)) {
      const sibling = sanitizeArtifactFilename(appliedRow.pdf_filename.replace(/\.pdf$/i, '.docx'), '.docx');
      if (sibling && fs.existsSync(safeJoin(dir, sibling))) {
        docxFilename = sibling;
      }
    }
  } catch (_) {}
  return { record, docxFilename };
}

// GET /api/jobs/applied
router.get('/applied', (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : null;
    const activeProfile = getMasterProfile();
    let jobs = getEnrichedSlimAppliedJobs(activeProfile, limit);
    if (req.query.status) {
      const filterStatus = req.query.status.toLowerCase();
      jobs = jobs.filter(j => (j.status || 'applied').toLowerCase() === filterStatus);
    }
    res.json({ count: jobs.length, jobs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/jobs/applied/:id/events — Paginated activity timeline for an application
router.get('/applied/:id/events', (req, res) => {
  try {
    const jobId = String(req.params.id || '').trim();
    if (!jobId) return res.status(400).json({ error: 'Application ID is required.' });
    const limit = Math.max(1, Math.min(200, parseInt(req.query.limit, 10) || 50));
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
    const events = typeof jobsDb.getApplicationEvents === 'function'
      ? jobsDb.getApplicationEvents(jobId, { limit, offset })
      : [];
    return res.json({ success: true, count: events.length, events });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/applied/:id/soft-delete — Soft-delete with 5s Undo support
router.post('/applied/:id/soft-delete', (req, res) => {
  try {
    const jobId = String(req.params.id || '').trim();
    if (!jobId) return res.status(400).json({ error: 'Application ID is required.' });
    const lockCheck = checkAppliedJobProfileLock(jobId);
    if (lockCheck) {
      return res.status(409).json({ success: false, profileMismatch: true, error: lockCheck.error });
    }
    const ok = typeof jobsDb.softDeleteAppliedJob === 'function'
      ? jobsDb.softDeleteAppliedJob(jobId)
      : jobsDb.deleteAppliedJob(jobId);
    if (!ok) return res.status(404).json({ error: `Application not found: ${jobId}` });
    return res.json({ success: true, id: jobId, softDeleted: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/applied/:id/restore — Undo a soft-deleted application
router.post('/applied/:id/restore', (req, res) => {
  try {
    const jobId = String(req.params.id || '').trim();
    if (!jobId) return res.status(400).json({ error: 'Application ID is required.' });
    const ok = typeof jobsDb.restoreAppliedJob === 'function'
      ? jobsDb.restoreAppliedJob(jobId)
      : false;
    if (!ok) return res.status(404).json({ error: `Application not found: ${jobId}` });
    return res.json({ success: true, id: jobId, restored: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

const BulkAppliedActionSchema = z.object({
  ids: z.array(z.string().min(1).max(200)).min(1).max(200),
  action: z.enum(['stage', 'soft_delete', 'restore']),
  status: z.string().max(40).optional()
});

// POST /api/jobs/applied/bulk — Bulk stage change, soft-delete, or restore (Table view)
router.post('/applied/bulk', (req, res) => {
  try {
    const parsed = BulkAppliedActionSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues?.[0]?.message || 'Invalid bulk request' });
    }
    const { ids, action, status } = parsed.data;
    let canonicalStatus = null;
    if (action === 'stage') {
      canonicalStatus = jobsDb.normalizeApplicationStatus(status || '');
      if (!canonicalStatus) {
        return res.status(400).json({ error: `Invalid status. Allowed: ${jobsDb.VALID_APPLICATION_STATUSES.join(', ')}` });
      }
    }
    const updated = [];
    const skipped = [];
    for (const id of ids) {
      if (action !== 'restore') {
        const lockCheck = checkAppliedJobProfileLock(id);
        if (lockCheck) {
          skipped.push({ id, reason: 'profile_locked' });
          continue;
        }
      }
      let ok = false;
      if (action === 'stage') ok = jobsDb.updateJobStatus(id, canonicalStatus);
      else if (action === 'soft_delete') ok = jobsDb.softDeleteAppliedJob(id);
      else if (action === 'restore') ok = jobsDb.restoreAppliedJob(id);
      if (ok) updated.push(id);
      else skipped.push({ id, reason: 'not_found' });
    }
    return res.json({ success: true, action, updated, skipped });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/jobs/applied/:id/package — Exact saved package replay (no unnecessary AI calls)
router.get('/applied/:id/package', (req, res) => {
  try {
    const jobId = String(req.params.id || '').trim();
    if (!jobId) {
      return res.status(400).json({ success: false, error: 'Application ID is required.' });
    }
    const appRow = jobsDb.getAppliedJob(jobId);
    if (!appRow) {
      return res.status(404).json({ success: false, error: `Applied job not found: ${jobId}` });
    }
    const { record, docxFilename } = resolveSavedTailoredArtifacts(jobId, appRow);
    const savedCompanyContacts = typeof jobsDb.getOutreachContactsByCompany === 'function'
      ? jobsDb.getOutreachContactsByCompany(appRow.company || record?.company || '')
      : [];

    const kwCov = record?.keyword_coverage || appRow.keyword_coverage || null;
    const baselineScore = Number(record?.baseline_score ?? appRow.match_score ?? 0) || 0;
    const boostedScore = Number(record?.boosted_score ?? appRow.ats_keyword_fit ?? baselineScore) || 0;
    const synthAtsReport = record?.ats_report || record?.ats_score_report || appRow.ats_score_report || (kwCov ? {
      score: boostedScore || Number(kwCov.coverage_pct ?? 0) || 0,
      matchable_ceiling: 100,
      score_vs_ceiling: (boostedScore || Number(kwCov.coverage_pct ?? 0) || 0) / 100,
      matched_keywords: Array.isArray(kwCov.matched) ? kwCov.matched : (Array.isArray(record?.key_matched_skills) ? record.key_matched_skills : []),
      missing_keywords: Array.isArray(kwCov.missing) ? kwCov.missing : (Array.isArray(record?.missing_skills) ? record.missing_skills : [])
    } : null);

    const hasTailoredPackage = Boolean(
      appRow.pdf_filename || record?.pdf_filename ||
      docxFilename || appRow.docx_filename || record?.docx_filename ||
      appRow.cover_letter || record?.cover_letter ||
      appRow.tailored_summary || record?.tailored_summary
    );

    const merged = {
      ...(record || {}),
      ...appRow,
      id: appRow.id,
      title: appRow.title || record?.title || '',
      company: appRow.company || record?.company || '',
      location: appRow.location || record?.location || '',
      pdf_filename: appRow.pdf_filename || record?.pdf_filename || null,
      docx_filename: docxFilename || appRow.docx_filename || record?.docx_filename || null,
      cover_pdf_filename: appRow.cover_pdf_filename || record?.cover_pdf_filename || null,
      cover_docx_filename: appRow.cover_docx_filename || record?.cover_docx_filename || null,
      cover_letter: appRow.cover_letter || record?.cover_letter || '',
      tailored_summary: appRow.tailored_summary || record?.tailored_summary || '',
      tailored_resume: record?.tailored_resume || appRow.tailored_resume || null,
      application_qa_drafts: (Array.isArray(record?.application_qa_drafts) && record.application_qa_drafts.length > 0)
        ? record.application_qa_drafts
        : (Array.isArray(appRow.application_qa_drafts) ? appRow.application_qa_drafts : []),
      custom_qa_drafts: record?.custom_qa_drafts || appRow.custom_qa_drafts || {},
      keyword_coverage: kwCov,
      ats_report: synthAtsReport,
      ats_score_report: synthAtsReport,
      gap_analysis: record?.gap_analysis || appRow.gap_analysis || null,
      unmatched_requirements: (Array.isArray(record?.unmatched_requirements) && record.unmatched_requirements.length > 0)
        ? record.unmatched_requirements
        : (Array.isArray(appRow.unmatched_requirements) ? appRow.unmatched_requirements : []),
      gap_questions: (Array.isArray(record?.gap_questions) && record.gap_questions.length > 0)
        ? record.gap_questions
        : (Array.isArray(appRow.gap_questions) ? appRow.gap_questions : []),
      savedCompanyContacts,
      hasTailoredPackage,
      is_profile_mismatch: isProfileMismatch(appRow, getMasterProfile()),
      profile_owner_name: resolveAppliedRowOwnerName(appRow),
      savedPackageLoaded: true
    };

    return res.json({ success: true, package: merged });
  } catch (err) {
    console.error('GET /api/jobs/applied/:id/package error:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/jobs/rejected
router.get('/rejected', (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : null;
    const jobs = jobsDb.getRejectedJobs(limit);
    res.json({ count: jobs.length, jobs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

const ApplyBodyGuardSchema = z.object({
  jobId: z.union([z.string().max(200), z.number()]).optional(),
  job: z.object({
    title: z.string().max(250).optional(),
    company: z.string().max(200).optional(),
    job_url: z.string().max(2000).refine(u => !u || /^https?:\/\//i.test(u), 'Unsafe job_url protocol').optional(),
    redirect_url: z.string().max(2000).refine(u => !u || /^https?:\/\//i.test(u), 'Unsafe redirect_url protocol').optional(),
    apply_url: z.string().max(2000).refine(u => !u || /^https?:\/\//i.test(u), 'Unsafe apply_url protocol').optional()
  }).passthrough().optional()
}).passthrough().refine(
  (data) => {
    const hasJobId = data.jobId !== undefined && data.jobId !== null && String(data.jobId).trim().length > 0;
    const hasJobObj = Boolean(data.job && typeof data.job === 'object');
    return hasJobId || hasJobObj;
  },
  { message: 'Either jobId or a job object is required.' }
);

// POST /api/jobs/apply — Universal ATS Tailoring & In-Place Application Engine
router.post('/apply', async (req, res) => {
  try {
    const bodyCheck = ApplyBodyGuardSchema.safeParse(req.body || {});
    if (!bodyCheck.success) {
      return res.status(400).json({
        success: false,
        error: bodyCheck.error.issues?.[0]?.message || 'Invalid application payload.'
      });
    }
    const {
      jobId,
      job: passedJob,
      initialStatus,
      tone,
      skipLlm,
      commit = true,
      confirmedSkill,
      confirmedSkills: passedConfirmedSkills,
      unconfirmSkill,
      forceReTailor,
      tailoringDepth: requestedDepth
    } = req.body;

    const preResolveId = jobId || passedJob?.id || passedJob?.jobId;
    const lockCheck = checkAppliedJobProfileLock(preResolveId);
    if (lockCheck) {
      return res.status(409).json({ success: false, profileMismatch: true, error: lockCheck.error });
    }
    const cleanId = String(preResolveId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');

    return await withJobLock(cleanId, async () => {
      let job = passedJob ? { ...passedJob } : null;
      if (job) {
        // Never accept arbitrary server filesystem paths from untrusted request bodies
        delete job.pdf_path;
        delete job.docx_path;
      }
      if (!job && jobId) {
        job = jobsDb.findJobRecord(jobId);
      }
      if (!job) {
        return res.status(404).json({ error: `Job record not found for ID: ${jobId}` });
      }

      // Anti-Hallucination Precondition Gate: require verified candidate profile before tailoring
      if (req.body?.skipReadinessCheck !== true) {
        const { computeAppReadiness } = require('../../scripts/core/readiness');
        const currentProfile = getMasterProfile();
        const readiness = computeAppReadiness(currentProfile, settingsHelper.getSettings());
        if (!readiness.canTailor) {
          return res.status(422).json({
            success: false,
            status: 'profile_incomplete',
            error: 'Complete your resume profile before tailoring so AI never fabricates experience or skills.',
            missingForTailor: readiness.missingForTailor,
            actionTab: 'profile'
          });
        }
      }

      // Accept user-pasted full JD rescue when employer blocked automated hydration
      if (typeof req.body?.pastedDescription === 'string' && req.body.pastedDescription.trim().length >= 150) {
        job.description = req.body.pastedDescription.trim();
        job.jd_completeness = classifyJdCompleteness(job.description, true);
        job.needs_jd_paste = false;
        if (typeof jobsDb.updatePendingJobIfPresent === 'function') {
          try { jobsDb.updatePendingJobIfPresent(job); } catch (_) {}
        }
      } else {
        // Just-in-Time Hydration Gate: if job only has a preview snippet, try shared node-html-parser fetcher before tailoring
        const currentDesc = String(job.description || job.snippet || '').trim();
        const currentCompleteness = classifyJdCompleteness(currentDesc, false);
        const hydrateUrl = job.apply_url || job.redirect_url || job.job_url || '';
        if (currentCompleteness !== 'full' && hydrateUrl && /^https?:\/\//i.test(hydrateUrl) && req.body?.skipAutoHydrate !== true && req.body?.skipLlm !== true) {
          try {
            const hydratedDesc = await fetchFullJobDescription(hydrateUrl, currentDesc, { timeoutMs: 6000 });
            if (hydratedDesc && hydratedDesc.length > currentDesc.length + 40) {
              job.description = hydratedDesc;
              if (typeof jobsDb.updatePendingJobIfPresent === 'function') {
                try { jobsDb.updatePendingJobIfPresent(job); } catch (_) {}
              }
            }
          } catch (_) {}
        }
        const effectiveDesc = String(job.description || job.snippet || '').trim();
        job.jd_completeness = classifyJdCompleteness(effectiveDesc, true);
        job.needs_jd_paste = effectiveDesc.length < 400;
      }

      // Recover persisted state & confirmed_skills from tailored/resume.json
      const dataDir = getDataDir();
      const existingTailoredDir = path.join(dataDir, 'tailored', cleanId);
      const existingTailoredJsonPath = path.join(existingTailoredDir, 'resume.json');
      let prevJson = null;
      if (fs.existsSync(existingTailoredJsonPath)) {
        try {
          prevJson = JSON.parse(fs.readFileSync(existingTailoredJsonPath, 'utf8'));
          if (!job.description && prevJson.description) job.description = prevJson.description;
          const reconstructedPrevReqs = [];
          const seenPrevReq = new Set();
          const pushPrevReq = (val) => {
            const s = String(typeof val === 'string' ? val : (val?.term || val?.skill || '')).trim();
            if (!s) return;
            const k = s.toLowerCase();
            if (seenPrevReq.has(k)) return;
            seenPrevReq.add(k);
            reconstructedPrevReqs.push(s);
          };
          if (Array.isArray(job.requirements)) job.requirements.forEach(pushPrevReq);
          if (Array.isArray(prevJson.requirements)) prevJson.requirements.forEach(pushPrevReq);
          if (prevJson.gap_analysis) {
            (prevJson.gap_analysis.existing || []).forEach(pushPrevReq);
            (prevJson.gap_analysis.supportedByResume || []).forEach(pushPrevReq);
            (prevJson.gap_analysis.gap || []).forEach(pushPrevReq);
          }
          if (Array.isArray(prevJson.missing_skills)) prevJson.missing_skills.forEach(pushPrevReq);
          if (Array.isArray(prevJson.hard_gaps)) prevJson.hard_gaps.forEach(pushPrevReq);
          if (reconstructedPrevReqs.length > 0) {
            job.requirements = reconstructedPrevReqs;
          }
          if ((!Array.isArray(job.key_matched_skills) || job.key_matched_skills.length === 0) && Array.isArray(prevJson.key_matched_skills)) {
            job.key_matched_skills = prevJson.key_matched_skills;
          }
          if ((!Array.isArray(job.key_matched_skills) || job.key_matched_skills.length === 0) && prevJson.gap_analysis) {
            job.key_matched_skills = [
              ...(prevJson.gap_analysis.existing || []),
              ...(prevJson.gap_analysis.supportedByResume || [])
            ];
            job.missing_skills = prevJson.gap_analysis.gap || [];
          }
          if (Array.isArray(prevJson.confirmed_skills) && prevJson.confirmed_skills.length > 0) {
            const existingConf = Array.isArray(job.confirmed_skills) ? job.confirmed_skills : [];
            job.confirmed_skills = [...new Set([...existingConf, ...prevJson.confirmed_skills])];
          }
        } catch (_) { prevJson = null; }
      }

      const unconfirmClean = (unconfirmSkill && typeof unconfirmSkill === 'string') ? unconfirmSkill.trim() : '';
      const hasUnconfirm = Boolean(unconfirmClean);
      const hasNewConfirmation = Boolean(
        (confirmedSkill && typeof confirmedSkill === 'string' && confirmedSkill.trim()) ||
        (Array.isArray(passedConfirmedSkills) && passedConfirmedSkills.length > 0)
      );
      const hasConfirmationChange = hasNewConfirmation || hasUnconfirm;

      const normalizedReqDepth = requestedDepth && ['light', 'standard', 'deep'].includes(String(requestedDepth).toLowerCase().trim())
        ? String(requestedDepth).toLowerCase().trim()
        : null;
      const hasDepthChange = Boolean(normalizedReqDepth && prevJson && normalizedReqDepth !== (prevJson.tailoring_depth || 'standard'));

      // Cache-First Replay (Phase 106/109): Return saved tailored package immediately with ZERO repeat AI calls
      const wantsArtifactsNow = Boolean(req.body.generateArtifacts ?? (commit !== false));
      if (!forceReTailor && !hasConfirmationChange && !hasDepthChange && prevJson && prevJson.tailored_summary && Array.isArray(prevJson.tailored_experience)) {
        const hasArtifacts = Boolean(prevJson.artifacts_generated && prevJson.docx_filename && prevJson.pdf_filename &&
          fs.existsSync(path.join(existingTailoredDir, prevJson.docx_filename)) &&
          fs.existsSync(path.join(existingTailoredDir, prevJson.pdf_filename)));
        if (!wantsArtifactsNow || hasArtifacts) {
          const targetStatus = initialStatus || job.status || 'Applied';
          const profileForSignals = getMasterProfile();
          const lazyQaDrafts = Array.isArray(prevJson.application_qa_drafts) && prevJson.application_qa_drafts.length > 0
            ? prevJson.application_qa_drafts
            : buildApplicationQaAndStarDrafts(profileForSignals, job, prevJson.gap_analysis || {}, prevJson.confirmed_skills || job.confirmed_skills || [], []);
          const lazySectionStatus = prevJson.section_status || {
            skills: { mode: 'cached', status: 'ok' },
            summary: { mode: 'cached', status: 'ok' },
            rewrites: { mode: 'cached', status: 'ok' },
            coverLetter: { mode: 'cached', status: 'ok' }
          };
          Object.assign(job, {
            status: targetStatus,
            docx_filename: hasArtifacts ? prevJson.docx_filename : null,
            pdf_filename: hasArtifacts ? prevJson.pdf_filename : null,
            cover_docx_filename: hasArtifacts ? (prevJson.cover_docx_filename || null) : null,
            cover_pdf_filename: hasArtifacts ? (prevJson.cover_pdf_filename || null) : null,
            artifactsGenerated: hasArtifacts,
            approved_reformulations: prevJson.approved_reformulations || {},
            custom_reformulations: prevJson.custom_reformulations || {},
            custom_metrics: prevJson.custom_metrics || {},
            custom_summary: prevJson.custom_summary || '',
            custom_cover_letter: prevJson.custom_cover_letter || '',
            custom_qa_drafts: prevJson.custom_qa_drafts || {},
            tailoring_depth: prevJson.tailoring_depth || 'standard',
            section_status: lazySectionStatus,
            application_qa_drafts: lazyQaDrafts,
            recruiterRiskMap: prevJson.recruiter_risk_map || [],
            cover_letter: prevJson.custom_cover_letter || prevJson.cover_letter || '',
            tailored_summary: prevJson.custom_summary || prevJson.tailored_summary,
            tailored_role_title: prevJson.tailored_role_title,
            categorized_skills: prevJson.categorized_skills || [],
            tailored_experience: prevJson.tailored_experience,
            confirmed_skills: prevJson.confirmed_skills || job.confirmed_skills || [],
            key_matched_skills: prevJson.key_matched_skills || [],
            missing_skills: prevJson.missing_skills || [],
            hard_gaps: prevJson.hard_gaps || prevJson.missing_skills || [],
            unmatched_requirements: prevJson.unmatched_requirements || prevJson.missing_skills || [],
            supported_by_resume: prevJson.supported_by_resume || [],
            suggested_skills_to_confirm: prevJson.supported_by_resume || [],
            baseline_score: prevJson.baseline_score ?? job.baseline_score ?? job.score ?? 82,
            boosted_score: prevJson.boosted_score ?? job.boosted_score ?? job.score ?? 82,
            boost_delta: prevJson.boost_delta ?? 0,
            gap_analysis: prevJson.gap_analysis || null,
            keyword_coverage: prevJson.keyword_coverage || null,
            tailoring_diff: prevJson.tailoring_diff || null,
            reviewer_audit: prevJson.reviewer_audit || null,
            confirmBeforeApplying: prevJson.confirm_before_applying || [],
            missingInputs: prevJson.missing_inputs || [],
            hardGateLicenses: prevJson.hard_gate_licenses || [],
            gapBridgingLines: prevJson.gap_bridging_lines || [],
            truthCheckPassed: prevJson.truth_check_passed !== false,
            score: prevJson.boosted_score ?? job.score ?? 82,
            match_score: prevJson.boosted_score ?? job.match_score ?? 82
          });
          job.posting_signals = evaluatePostingFitAndLegitimacy(job, profileForSignals);

          if (commit !== false) {
            jobsDb.saveAppliedJob(job);
            jobsDb.updateJobStatus(job.id, targetStatus);
          } else if (typeof jobsDb.updatePendingJobIfPresent === 'function') {
            jobsDb.updatePendingJobIfPresent(job);
          }

          return res.json({
            success: true,
            cached: true,
            artifactsGenerated: hasArtifacts,
            committed: commit !== false,
            appliedJob: job,
            baselineScore: job.baseline_score,
            boostedScore: job.boosted_score,
            boostDelta: job.boost_delta,
            gapAnalysis: job.gap_analysis,
            hardGateLicenses: job.hardGateLicenses,
            gapBridgingLines: job.gapBridgingLines,
            confirmBeforeApplying: job.confirmBeforeApplying,
            missingInputs: job.missingInputs,
            truthCheckPassed: job.truthCheckPassed,
            keywordCoverage: job.keyword_coverage,
            tailoringDiff: job.tailoring_diff,
            reviewerAudit: job.reviewer_audit
          });
        }
      }

      // 1. Auto-enrich job description if truncated/stubbed with strict source-fencing
      await enrichJobRecord(job);

      // 2. Strict Master Profile Immortality Invariant:
      // Master Profile is strictly READ-ONLY. Never mutate master_profile.json!
      const profile = getMasterProfile();

      // 3. Application-Scoped Confirmed Skills Management (case-insensitive dedupe)
      const confirmedMap = new Map();
      const addConfirmed = (s) => {
        if (!s || typeof s !== 'string') return;
        const clean = s.trim();
        if (!clean) return;
        const key = clean.toLowerCase();
        if (!confirmedMap.has(key)) confirmedMap.set(key, clean);
      };
      if (Array.isArray(job.confirmed_skills)) job.confirmed_skills.forEach(addConfirmed);
      if (confirmedSkill) addConfirmed(confirmedSkill);
      if (Array.isArray(passedConfirmedSkills)) passedConfirmedSkills.forEach(addConfirmed);
      if (hasUnconfirm) confirmedMap.delete(unconfirmClean.toLowerCase());
      job.confirmed_skills = [...confirmedMap.values()];

      // Calculate baseline and boosted match scores
      if (!job.baseline_score) {
        job.baseline_score = job.score || job.match_score || 82;
      }
      const confirmedCount = job.confirmed_skills.length;
      const boostPoints = Math.round(confirmedCount * 4.5);
      job.boosted_score = Math.min(98, Math.max(job.baseline_score, job.baseline_score + boostPoints));
      job.boost_delta = Math.max(0, job.boosted_score - job.baseline_score);

      // 4. Draft Tailored Application (skip LLM on skill confirmation/undo for <200ms instant update; queue live LLM bursts <= 2)
      const effectiveDepth = normalizedReqDepth || prevJson?.tailoring_depth || 'standard';
      const effectiveSkipLlm = Boolean(skipLlm || (hasConfirmationChange && forceReTailor !== 'full_llm'));
      const existingReqCount = Array.isArray(job.requirements) ? job.requirements.length : 0;
      const existingMatchCount = Array.isArray(job.key_matched_skills) ? job.key_matched_skills.length : 0;
      const skipSkillExtractIfPresent = Boolean(
        forceReTailor &&
        Number(job._skill_ledger_version || prevJson?._skill_ledger_version || 0) >= SKILL_LEDGER_VERSION &&
        (existingReqCount >= 3 || existingMatchCount >= 3)
      );
      const runDraft = () => draftTailoredApplication(profile, job, {
        tone,
        tailoringDepth: effectiveDepth,
        skipLlm: effectiveSkipLlm,
        skipSkillExtractIfPresent,
        maxTotalMs: 14000,
        timeoutMs: 8000,
        confirmedSkills: job.confirmed_skills
      });
      const drafted = (effectiveSkipLlm || effectiveDepth === 'light')
        ? await runDraft()
        : await withLlmTailorSlot(runDraft);

      // 5. High-Speed Adversarial Hiring Manager Audit (Deterministic <5ms by default; opt-in LLM via req.body.deepLlmReview)
      const reviewerAudit = await reviewTailoredApplication({
        masterProfile: profile,
        draftedResume: {
          targetRole: drafted.targetRole,
          summary: drafted.tailoredSummary,
          skills: drafted.categorizedSkills,
          experience: drafted.tailoredExperience
        },
        draftedCoverLetter: drafted.coverLetter,
        jobDescription: job.description || job.snippet || '',
        targetTitle: job.title,
        targetCompany: job.company,
        skipLLM: Boolean(skipLlm || !req.body.deepLlmReview)
      });

      // Apply Part A structuredEdits from the reviewer before factual verification & rendering
      const { updatedApp: reviewedApp, appliedEdits } = applyReviewerStructuredEdits(
        drafted,
        reviewerAudit.structuredEdits
      );
      if (appliedEdits.length > 0) {
        reviewerAudit.appliedEditsCount = appliedEdits.length;
      }

      // 6. Verify Factual Grounding (Hard Zero-Fabrication Gate + Post-Generation Lint after reviewer edits)
      const prevCustomMetricsList = Object.values(prevJson?.custom_metrics || {}).map(v => (typeof v === 'string' ? v : (v?.value || ''))).filter(Boolean);
      const prevUserTexts = [
        ...Object.values(prevJson?.custom_reformulations || {}),
        prevJson?.custom_summary || '',
        prevJson?.custom_cover_letter || ''
      ].filter(Boolean);
      const verified = verifyFactualGrounding(reviewedApp, profile, {
        confirmed_skills: job.confirmed_skills,
        confirmed_metrics: prevCustomMetricsList,
        user_authored_texts: !forceReTailor ? prevUserTexts : [],
        company: job.company
      });
      const finalApp = verified.repaired;
      if (!Array.isArray(finalApp.projects) || finalApp.projects.length === 0) {
        finalApp.projects = Array.isArray(drafted.projects) ? drafted.projects : [];
      }
      if (hasConfirmationChange && effectiveSkipLlm && prevJson) {
        if (prevJson.cover_letter) {
          finalApp.coverLetter = prevJson.cover_letter;
        }
        if (prevJson.tailored_summary && prevJson?.section_status?.summary?.mode === 'llm') {
          finalApp.tailoredSummary = prevJson.tailored_summary;
        }
        if (Array.isArray(prevJson.tailored_experience) && prevJson.tailored_experience.length > 0) {
          finalApp.tailoredExperience = prevJson.tailored_experience;
        }
      }

      // 7. Single-Source-of-Truth Telemetry Reconciliation (Computed on exact finalApp rendered to Word/PDF)
      // Merge verified scored key_matched_skills back if JD body only contained generic phrasing
      const { classifyCompetencyGaps } = require('../../scripts/engine/tailor-gap-classifier');
      const reconciledGap = {
        ...(drafted.gapAnalysis || {}),
        existing: Array.isArray(drafted.gapAnalysis?.existing) ? [...drafted.gapAnalysis.existing] : [],
        supportedByResume: Array.isArray(drafted.gapAnalysis?.supportedByResume) ? [...drafted.gapAnalysis.supportedByResume] : [],
        gap: Array.isArray(drafted.gapAnalysis?.gap) ? [...drafted.gapAnalysis.gap] : []
      };
      const isUnconfirmProfileSupported = hasUnconfirm
        ? (() => {
          const res = classifyCompetencyGaps([unconfirmClean], profile, { confirmedSkills: job.confirmed_skills });
          return (res.existing?.length || 0) > 0 || (res.supportedByResume?.length || 0) > 0;
        })()
        : false;
      if (hasUnconfirm && !isUnconfirmProfileSupported && Array.isArray(job.key_matched_skills)) {
        job.key_matched_skills = job.key_matched_skills.filter(s => String(s || '').trim().toLowerCase() !== unconfirmClean.toLowerCase());
      }
      if (Array.isArray(job.key_matched_skills) && job.key_matched_skills.length > 0) {
        const scoredVerified = classifyCompetencyGaps(job.key_matched_skills, profile, { confirmedSkills: job.confirmed_skills });
        const seenGapTerms = new Set([
          ...reconciledGap.existing.map(x => String(typeof x === 'string' ? x : x?.term || '').toLowerCase().trim()),
          ...reconciledGap.supportedByResume.map(x => String(typeof x === 'string' ? x : x?.term || '').toLowerCase().trim()),
          ...reconciledGap.gap.map(x => String(typeof x === 'string' ? x : x?.term || '').toLowerCase().trim())
        ].filter(Boolean));
        for (const s of (scoredVerified.existing || [])) {
          if (!seenGapTerms.has(s.toLowerCase().trim())) {
            seenGapTerms.add(s.toLowerCase().trim());
            reconciledGap.existing.push(s);
          }
        }
        for (const s of (scoredVerified.supportedByResume || [])) {
          const sTerm = typeof s === 'string' ? s : (s?.term || '');
          if (sTerm && !seenGapTerms.has(sTerm.toLowerCase().trim())) {
            seenGapTerms.add(sTerm.toLowerCase().trim());
            reconciledGap.supportedByResume.push(s);
          }
        }
      }

      // Apply confirmed skills & undo into reconciledGap BEFORE computeKeywordCoverage so telemetry matches 1-for-1
      if (Array.isArray(job.confirmed_skills) && job.confirmed_skills.length > 0) {
        const confLower = new Set(job.confirmed_skills.map(s => s.toLowerCase()));
        const existingLower = new Set(reconciledGap.existing.map(s => String(typeof s === 'string' ? s : s?.term || '').toLowerCase()));
        reconciledGap.gap = reconciledGap.gap.filter(s => !confLower.has(String(s || '').toLowerCase()));
        reconciledGap.supportedByResume = reconciledGap.supportedByResume.filter(s => !confLower.has(String(typeof s === 'string' ? s : s?.term || '').toLowerCase()));
        for (const cs of job.confirmed_skills) {
          if (!existingLower.has(cs.toLowerCase())) {
            existingLower.add(cs.toLowerCase());
            reconciledGap.existing.push(cs);
          }
        }
      }
      if (hasUnconfirm && !isUnconfirmProfileSupported) {
        const ucLower = unconfirmClean.toLowerCase();
        reconciledGap.existing = reconciledGap.existing.filter(s => String(typeof s === 'string' ? s : s?.term || '').toLowerCase() !== ucLower);
        reconciledGap.supportedByResume = reconciledGap.supportedByResume.filter(s => String(typeof s === 'string' ? s : s?.term || '').toLowerCase() !== ucLower);
        if (Array.isArray(reconciledGap.partial)) {
          reconciledGap.partial = reconciledGap.partial.filter(p => String(typeof p === 'string' ? p : p?.term || '').toLowerCase() !== ucLower);
        }
        if (!reconciledGap.gap.some(s => String(s || '').toLowerCase() === ucLower)) {
          reconciledGap.gap.push(unconfirmClean);
        }
      }

      const combinedJdRequirements = [...new Set([
        ...reconciledGap.existing,
        ...reconciledGap.supportedByResume.map(x => typeof x === 'string' ? x : (x?.term || '')),
        ...reconciledGap.gap,
        ...(Array.isArray(job.requirements) ? job.requirements : []),
        ...(Array.isArray(job.key_matched_skills) ? job.key_matched_skills : []),
        ...(Array.isArray(job.missing_skills) ? job.missing_skills : [])
      ].filter(Boolean))];
      job.requirements = combinedJdRequirements;

      const keywordCoverage = computeKeywordCoverage({
        jdText: job.description || job.snippet || '',
        jdRequirements: combinedJdRequirements,
        tailoredResume: {
          summary: finalApp.tailoredSummary,
          skills: finalApp.categorizedSkills,
          experience: finalApp.tailoredExperience,
          projects: finalApp.projects || []
        },
        masterProfile: profile,
        gapAnalysis: reconciledGap
      });

      const tailoringDiff = (hasConfirmationChange && effectiveSkipLlm && prevJson?.tailoring_diff)
        ? (() => {
          const clonedDiff = JSON.parse(JSON.stringify(prevJson.tailoring_diff));
          const freshSkillsList = Array.isArray(finalApp.categorizedSkills)
            ? finalApp.categorizedSkills.flatMap(s => (typeof s === 'object' ? (s.skills || s.items || []).map(x => (typeof x === 'string' ? x : (x?.name || ''))) : [String(s)])).filter(Boolean)
            : [];
          const origSkillSet = new Set(
            (Array.isArray(profile.skills) ? profile.skills : (profile.skills && typeof profile.skills === 'object' ? Object.values(profile.skills).flat() : []))
              .map(x => String(typeof x === 'string' ? x : (x?.name || '')).toLowerCase().trim())
              .filter(Boolean)
          );
          if (clonedDiff.skillsDiff) {
            clonedDiff.skillsDiff.promotedSkills = freshSkillsList
              .slice(0, 8)
              .filter(ts => origSkillSet.has(ts.toLowerCase().trim()) || (job.confirmed_skills || []).some(c => c.toLowerCase().trim() === ts.toLowerCase().trim()));
          }
          return clonedDiff;
        })()
        : generateTailoringDiff({
          masterProfile: profile,
          tailoredResume: {
            summary: finalApp.tailoredSummary,
            skills: finalApp.categorizedSkills,
            experience: finalApp.tailoredExperience
          },
          jobContext: {
            title: job.title,
            company: job.company,
            description: job.description || job.snippet || '',
            requirements: combinedJdRequirements,
            jdTerms: combinedJdRequirements,
            rewriteMeta: drafted.rewriteMeta || {}
          }
        });

      // 8. Generate & Persist Tailored Artifacts (Synchronized with finalApp & global A4/Letter format)
      const tailoredDir = path.join(dataDir, 'tailored', cleanId);
      if (!fs.existsSync(tailoredDir)) {
        fs.mkdirSync(tailoredDir, { recursive: true });
      }

      const safeCandidate = (profile.name || 'Candidate').replace(/[^a-zA-Z0-9]/g, '_');
      const safeCompany = (job.company || 'Company').replace(/[^a-zA-Z0-9]/g, '_');
      const timestamp = Date.now();

      // Generate fresh filenames when re-tailoring (forceReTailor) so browser/OS never serves stale files;
      // strictly validate any reused filename against path traversal.
      const safeReuseDocx = (!forceReTailor && job.docx_filename) ? sanitizeArtifactFilename(job.docx_filename, '.docx') : null;
      const safeReusePdf = (!forceReTailor && job.pdf_filename) ? sanitizeArtifactFilename(job.pdf_filename, '.pdf') : null;
      const safeReuseCoverDocx = (!forceReTailor && job.cover_docx_filename) ? sanitizeArtifactFilename(job.cover_docx_filename, '.docx') : null;
      const safeReuseCoverPdf = (!forceReTailor && job.cover_pdf_filename) ? sanitizeArtifactFilename(job.cover_pdf_filename, '.pdf') : null;

      const docxFilename = safeReuseDocx || `${safeCandidate}_Resume_${safeCompany}_${timestamp}.docx`;
      const pdfFilename = safeReusePdf || `${safeCandidate}_Resume_${safeCompany}_${timestamp}.pdf`;
      const coverDocxFilename = safeReuseCoverDocx || `${safeCandidate}_CoverLetter_${safeCompany}_${timestamp}.docx`;
      const coverPdfFilename = safeReuseCoverPdf || `${safeCandidate}_CoverLetter_${safeCompany}_${timestamp}.pdf`;
      const pageFormat = resolvePageFormat(job, profile);

      const docxPath = safeJoin(tailoredDir, docxFilename);
      const pdfPath = safeJoin(tailoredDir, pdfFilename);
      const txtCoverPath = safeJoin(tailoredDir, 'cover_letter.txt');
      const docxCoverPath = safeJoin(tailoredDir, coverDocxFilename);
      const pdfCoverPath = safeJoin(tailoredDir, coverPdfFilename);
      const jsonPath = safeJoin(tailoredDir, 'resume.json');
      const shouldRenderArtifacts = Boolean(req.body.generateArtifacts ?? (commit !== false));

      // Render Cover Letter TXT synchronously; defer Word/PDF rendering until explicit Apply or Download (Phase 109)
      renderCoverLetterTxt({
        coverLetterText: finalApp.coverLetter,
        outputPath: txtCoverPath
      });

      if (shouldRenderArtifacts) {
        await Promise.all([
          renderResumeDocx({
            profile,
            targetRole: finalApp.targetRole,
            tailoredSummary: finalApp.tailoredSummary,
            categorizedSkills: finalApp.categorizedSkills,
            tailoredExperience: finalApp.tailoredExperience,
            outputPath: docxPath,
            pageFormat
          }),
          renderResumePdf({
            profile,
            targetRole: finalApp.targetRole,
            tailoredSummary: finalApp.tailoredSummary,
            categorizedSkills: finalApp.categorizedSkills,
            tailoredExperience: finalApp.tailoredExperience,
            outputPath: pdfPath,
            pageFormat
          }),
          renderCoverLetterDocx({
            profile,
            coverLetterText: finalApp.coverLetter,
            companyName: job.company,
            roleTitle: job.title,
            outputPath: docxCoverPath
          }),
          renderCoverLetterPdf({
            profile,
            coverLetterText: finalApp.coverLetter,
            companyName: job.company,
            roleTitle: job.title,
            outputPath: pdfCoverPath
          })
        ]);

        try {
          fs.copyFileSync(docxPath, safeJoin(dataDir, docxFilename));
          fs.copyFileSync(pdfPath, safeJoin(dataDir, pdfFilename));
          fs.copyFileSync(docxCoverPath, safeJoin(dataDir, coverDocxFilename));
          fs.copyFileSync(pdfCoverPath, safeJoin(dataDir, coverPdfFilename));
        } catch (_) { }
      }

      // Reconcile gap lists across gapAnalysis, keywordCoverage, and appliedJob UI fields (mutually exclusive)
      const unconfirmLower = (hasUnconfirm && !isUnconfirmProfileSupported) ? unconfirmClean.toLowerCase() : null;
      const reconciledExisting = [...new Set([
        ...(Array.isArray(reconciledGap.existing) ? reconciledGap.existing : []),
        ...(Array.isArray(keywordCoverage?.matched) ? keywordCoverage.matched : []),
        ...(Array.isArray(job.confirmed_skills) ? job.confirmed_skills : [])
      ].filter(s => s && (!unconfirmLower || String(s).toLowerCase() !== unconfirmLower)))];
      const existingLowerSet = new Set(reconciledExisting.map(s => s.toLowerCase()));

      const reconciledSupported = [...new Set([
        ...(Array.isArray(reconciledGap.supportedByResume) ? reconciledGap.supportedByResume : []),
        ...(Array.isArray(keywordCoverage?.supported) ? keywordCoverage.supported : [])
      ].filter(s => s && !existingLowerSet.has(s.toLowerCase()) && (!unconfirmLower || String(s).toLowerCase() !== unconfirmLower)))];
      const supportedLowerSet = new Set(reconciledSupported.map(s => s.toLowerCase()));

      const partialLowerSet = new Set(
        (Array.isArray(reconciledGap.partial) ? reconciledGap.partial : [])
          .map(p => String(p?.term || p || '').toLowerCase())
          .filter(s => s && (!unconfirmLower || s !== unconfirmLower))
      );

      const rawMergedGaps = [...new Set([
        ...(Array.isArray(reconciledGap.gap) ? reconciledGap.gap : []),
        ...(Array.isArray(keywordCoverage?.missing) ? keywordCoverage.missing : []),
        ...(unconfirmLower ? [unconfirmClean] : [])
      ].filter(s => {
        if (!s || isProseClauseNoise(s)) return false;
        const sl = s.toLowerCase();
        return !existingLowerSet.has(sl) && !supportedLowerSet.has(sl) && !partialLowerSet.has(sl);
      }))];
      const reqPriorityLow = new Set((Array.isArray(drafted.requiredSkills) ? drafted.requiredSkills : (job.required_skills || [])).map(s => String(s).toLowerCase()));
      const reconciledGaps = rawMergedGaps.sort((a, b) => (reqPriorityLow.has(b.toLowerCase()) ? 1 : 0) - (reqPriorityLow.has(a.toLowerCase()) ? 1 : 0)).slice(0, 12);

      if (drafted.gapAnalysis) {
        drafted.gapAnalysis.existing = reconciledExisting;
        drafted.gapAnalysis.supportedByResume = reconciledSupported;
        drafted.gapAnalysis.gap = reconciledGaps;
        const gTotal = reconciledExisting.length + reconciledSupported.length + reconciledGaps.length;
        drafted.gapAnalysis.stats = {
          total: gTotal,
          existingCount: reconciledExisting.length,
          supportedCount: reconciledSupported.length,
          gapCount: reconciledGaps.length,
          coveragePct: gTotal > 0 ? Math.round(((reconciledExisting.length + reconciledSupported.length) / gTotal) * 100) : 100
        };
      }

      const effectiveSuggestedDeletions = (hasConfirmationChange && effectiveSkipLlm && Array.isArray(prevJson?.suggested_deletions))
        ? prevJson.suggested_deletions
        : (drafted.suggestedDeletions || []);
      const effectiveRecruiterRiskMap = (hasConfirmationChange && effectiveSkipLlm && Array.isArray(prevJson?.recruiter_risk_map))
        ? prevJson.recruiter_risk_map
        : (drafted.recruiterRiskMap || []);

      job.hard_gaps = reconciledGaps;
      job.unmatched_requirements = reconciledGaps;
      job.missing_skills = reconciledGaps;
      job.supported_by_resume = reconciledSupported;
      job.suggested_skills_to_confirm = reconciledSupported;
      job.key_matched_skills = reconciledExisting;
      job.required_skills = Array.isArray(drafted.requiredSkills) ? drafted.requiredSkills : (job.required_skills || []);
      job.preferred_skills = Array.isArray(drafted.preferredSkills) ? drafted.preferredSkills : (job.preferred_skills || []);
      if (job.ats_report && typeof job.ats_report === 'object') {
        job.ats_report.matched = reconciledExisting;
        job.ats_report.adjacent = reconciledSupported;
        job.ats_report.missing = reconciledGaps;
      }

      const resumeScorecard = buildResumeScorecard({
        masterProfile: profile,
        draftedResume: finalApp,
        keywordCoverage,
        reviewerAudit,
        pageBudget: drafted.pageBudget || null,
        truthCheckPassed: Boolean(drafted.truthCheckPassed)
      });

      // Save structured application-scoped resume.json
      const structuredRecord = {
        jobId: job.id,
        company: job.company,
        title: job.title,
        description: job.description || job.snippet || '',
        requirements: job.requirements || [],
        required_skills: job.required_skills || [],
        preferred_skills: job.preferred_skills || [],
        key_matched_skills: reconciledExisting,
        missing_skills: reconciledGaps,
        hard_gaps: reconciledGaps,
        unmatched_requirements: reconciledGaps,
        supported_by_resume: reconciledSupported,
        tailored_role_title: finalApp.targetRole,
        tailored_summary: finalApp.tailoredSummary,
        categorized_skills: finalApp.categorizedSkills,
        tailored_experience: finalApp.tailoredExperience,
        projects: finalApp.projects || [],
        confirmed_skills: job.confirmed_skills,
        baseline_score: job.baseline_score,
        boosted_score: job.boosted_score,
        boost_delta: job.boost_delta,
        cover_letter: finalApp.coverLetter,
        docx_filename: shouldRenderArtifacts ? docxFilename : null,
        pdf_filename: shouldRenderArtifacts ? pdfFilename : null,
        cover_docx_filename: shouldRenderArtifacts ? coverDocxFilename : null,
        cover_pdf_filename: shouldRenderArtifacts ? coverPdfFilename : null,
        artifacts_generated: shouldRenderArtifacts,
        approved_reformulations: prevJson?.approved_reformulations || {},
        custom_reformulations: prevJson?.custom_reformulations || {},
        custom_metrics: prevJson?.custom_metrics || {},
        custom_summary: !forceReTailor ? (prevJson?.custom_summary || '') : '',
        custom_cover_letter: !forceReTailor ? (prevJson?.custom_cover_letter || '') : '',
        custom_qa_drafts: prevJson?.custom_qa_drafts || {},
        tailoring_depth: drafted.tailoringDepth || effectiveDepth,
        section_status: (hasConfirmationChange && effectiveSkipLlm && prevJson?.section_status) ? prevJson.section_status : (drafted.sectionStatus || null),
        application_qa_drafts: drafted.applicationQaDrafts || [],
        approved_deletions: prevJson?.approved_deletions || {},
        suggested_deletions: effectiveSuggestedDeletions,
        recruiter_risk_map: effectiveRecruiterRiskMap,
        gap_analysis: drafted.gapAnalysis,
        keyword_coverage: keywordCoverage,
        tailoring_diff: tailoringDiff,
        reviewer_audit: reviewerAudit,
        resume_scorecard: resumeScorecard,
        confirm_before_applying: drafted.confirmBeforeApplying || [],
        missing_inputs: drafted.missingInputs || [],
        hard_gate_licenses: drafted.hardGateLicenses || [],
        gap_bridging_lines: drafted.gapBridgingLines || [],
        truth_check_passed: Boolean(drafted.truthCheckPassed),
        page_budget: drafted.pageBudget || null,
        tailoring_degraded: Boolean(drafted.tailoring_degraded),
        tailoring_degraded_reason: drafted.tailoring_degraded_reason || null,
        updated_at: new Date().toISOString()
      };
      writeJsonAtomic(jsonPath, structuredRecord);

      // 8. Update Application Lifecycle Status
      const targetStatus = initialStatus || 'Applied';
      job.status = targetStatus;
      job.docx_filename = shouldRenderArtifacts ? docxFilename : null;
      job.pdf_filename = shouldRenderArtifacts ? pdfFilename : null;
      job.cover_docx_filename = shouldRenderArtifacts ? coverDocxFilename : null;
      job.cover_pdf_filename = shouldRenderArtifacts ? coverPdfFilename : null;
      job.artifactsGenerated = shouldRenderArtifacts;
      job.recruiterRiskMap = effectiveRecruiterRiskMap;
      job.approved_reformulations = prevJson?.approved_reformulations || {};
      job.custom_reformulations = prevJson?.custom_reformulations || {};
      job.custom_metrics = structuredRecord.custom_metrics;
      job.custom_summary = structuredRecord.custom_summary;
      job.custom_cover_letter = structuredRecord.custom_cover_letter;
      job.custom_qa_drafts = structuredRecord.custom_qa_drafts;
      job.tailoring_depth = structuredRecord.tailoring_depth;
      job.section_status = structuredRecord.section_status;
      job.application_qa_drafts = structuredRecord.application_qa_drafts;
      job.approved_deletions = prevJson?.approved_deletions || {};
      job.suggested_deletions = effectiveSuggestedDeletions;
      job.cover_letter = structuredRecord.custom_cover_letter || finalApp.coverLetter;
      job.tailored_summary = structuredRecord.custom_summary || finalApp.tailoredSummary;
      job.posting_signals = evaluatePostingFitAndLegitimacy(job, profile);
      job.tailored_role_title = finalApp.targetRole;
      job.categorized_skills = finalApp.categorizedSkills;
      job.tailored_experience = finalApp.tailoredExperience;
      job.gap_analysis = drafted.gapAnalysis;
      job.keyword_coverage = keywordCoverage;
      job.tailoring_diff = tailoringDiff;
      job.reviewer_audit = reviewerAudit;
      job.confirmBeforeApplying = drafted.confirmBeforeApplying || [];
      job.missingInputs = drafted.missingInputs || [];
      job.hardGateLicenses = drafted.hardGateLicenses || [];
      job.gapBridgingLines = drafted.gapBridgingLines || [];
      job.truthCheckPassed = Boolean(drafted.truthCheckPassed);
      job.tailoring_degraded = Boolean(drafted.tailoring_degraded);
      job.tailoring_degraded_reason = drafted.tailoring_degraded_reason || null;
      // Zod Output Integrity Guard: guarantee structurally valid strings/arrays before persisting & returning
      const TailoredOutputGuardSchema = z.object({
        tailored_summary: z.string().catch(''),
        cover_letter: z.string().catch(''),
        key_matched_skills: z.array(z.string()).catch([]),
        missing_skills: z.array(z.string()).catch([])
      });
      const guardedOut = TailoredOutputGuardSchema.parse({
        tailored_summary: typeof job.tailored_summary === 'string' ? job.tailored_summary : '',
        cover_letter: typeof job.cover_letter === 'string' ? job.cover_letter : '',
        key_matched_skills: Array.isArray(job.key_matched_skills) ? job.key_matched_skills.map(String) : [],
        missing_skills: Array.isArray(job.missing_skills) ? job.missing_skills.map(String) : []
      });
      job.tailored_summary = guardedOut.tailored_summary;
      job.cover_letter = guardedOut.cover_letter;
      job.key_matched_skills = guardedOut.key_matched_skills;
      job.missing_skills = guardedOut.missing_skills;

      job.score = job.boosted_score;
      job.match_score = job.boosted_score;

      if (commit !== false) {
        jobsDb.saveAppliedJob(job);
        jobsDb.updateJobStatus(job.id, targetStatus);
      } else if (typeof jobsDb.updatePendingJobIfPresent === 'function') {
        jobsDb.updatePendingJobIfPresent(job);
      }

      res.json({
        success: true,
        cached: false,
        artifactsGenerated: shouldRenderArtifacts,
        committed: commit !== false,
        appliedJob: job,
        baselineScore: job.baseline_score,
        boostedScore: job.boosted_score,
        boostDelta: job.boost_delta,
        gapAnalysis: drafted.gapAnalysis,
        hardGateLicenses: drafted.hardGateLicenses || [],
        gapBridgingLines: drafted.gapBridgingLines || [],
        confirmBeforeApplying: drafted.confirmBeforeApplying || [],
        missingInputs: drafted.missingInputs || [],
        truthCheckPassed: Boolean(drafted.truthCheckPassed),
        pageBudget: drafted.pageBudget || null,
        tailoringDegraded: Boolean(drafted.tailoring_degraded),
        tailoringDegradedReason: drafted.tailoring_degraded_reason || null,
        lintReport: drafted.lintReport || { passed: true, issues: [] },
        findings: verified.findings,
        keywordCoverage,
        tailoringDiff,
        reviewerAudit,
        resumeScorecard
      });
    });
  } catch (err) {
    console.error('Apply error:', err);
    res.status(500).json({ error: err.message });
  }
});

let _customHydrateFn = null;
router._setTestHydrateFn = (fn) => { _customHydrateFn = typeof fn === 'function' ? fn : null; };

/**
 * Enriches truncated or stubbed job descriptions using the universal full-depth JD fetcher
 * (ATS APIs for Workday/Greenhouse/Lever/Ashby/JobBank/LinkedIn, Schema.org JSON-LD, clean DOM).
 */
async function enrichJobRecord(job, forceFetch = false) {
  if (!job) return;
  const curDesc = job.description || job.snippet || '';
  // Fast-path: if we already have a full description (>= 650 chars and not an ellipsis-truncated 500-char Adzuna snippet) and forceFetch is not set, clean locally in <1ms
  if (!forceFetch && curDesc.trim().length >= 650 && !/(?:\.\.\.|…)$/.test(curDesc.trim())) {
    if (!job.posting_guard) {
      const guard = cleanJobPosting(curDesc);
      job.description = guard.cleaned_text;
      job.posting_guard = guard;
    }
    return;
  }
  const url = job.job_url || job.redirect_url || job.url || '';
  if (!url) return;

  try {
    const fetcher = _customHydrateFn || fetchFullJobDescription;
    const fullDesc = await fetcher(url, curDesc);
    if (fullDesc && fullDesc.length > curDesc.length) {
      const guard = cleanJobPosting(fullDesc);
      job.description = guard.cleaned_text;
      job.posting_guard = guard;
      jobsDb.setCachedHydratedJd(url, job.description);
    } else if (job.description) {
      const guard = cleanJobPosting(job.description);
      job.description = guard.cleaned_text;
      job.posting_guard = guard;
    }
  } catch (err) {
    console.error(`[enrichJobRecord] Error fetching full JD for ${url}:`, err.message);
  }
}

// POST /api/jobs/:id/refresh-details (Fetch full JD, re-score with high confidence, & persist atomically)
router.post('/:id/refresh-details', async (req, res) => {
  try {
    const { id } = req.params;
    const cleanId = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    return await withJobLock(cleanId, async () => {
      const job = jobsDb.findJobRecord(id);
      if (!job) return res.status(404).json({ success: false, error: 'Job not found' });

      const prevDesc = String(job.description || '').trim();
      const prevLen = prevDesc.length;
      await enrichJobRecord(job, true);

      const newDesc = String(job.description || '').trim();
      const isTruncated = /\.\.\.\s*$|…\s*$/.test(newDesc) && newDesc.length <= 560;
      const isPartial = !newDesc || newDesc.length < 350 || isTruncated;
      const hydrated = newDesc.length > prevLen && !isPartial;
      let rescored = false;

      if (newDesc && newDesc.length > prevLen) {
        const profile = getMasterProfile() || {};
        const settings = settingsHelper.getSettings() || {};
        const jdCompleteness = classifyJdCompleteness(newDesc, true);
        job.jd_completeness = jdCompleteness;

        const targetTitles = (settings.target_titles && settings.target_titles.length > 0)
          ? settings.target_titles
          : ((settings.target_roles && settings.target_roles.length > 0)
            ? settings.target_roles
            : (profile.role ? [profile.role] : []));
        const targetLocations = (settings.locations && settings.locations.length > 0)
          ? settings.locations
          : ((settings.target_locations && settings.target_locations.length > 0)
            ? settings.target_locations
            : (profile.contact?.location ? [profile.contact.location] : []));
        const activeScope = settings.country_scope || 'AUTO';
        const activeWorkType = settings.work_type || profile.work_type || 'Open to All';
        const profileCtx = {
          ...profile,
          locations: targetLocations,
          target_titles: targetTitles,
          country_scope: activeScope,
          work_type: activeWorkType,
          commute_radius_km: settings.commute_radius_km
        };

        // Re-score against newly hydrated full JD (LLM if configured & allowed, deterministic heuristic otherwise)
        let scoredUpdate = null;
        const poolKeys = settingsHelper.getGeminiKeysPool
          ? settingsHelper.getGeminiKeysPool().filter(k => k && k.is_active !== false && k.key)
          : [];
        const hasLlmKey = poolKeys.length > 0 || Boolean(process.env.GEMINI_API_KEY);
        const skipLLM = Boolean(req.body && req.body.skipLLM === true);

        if (hasLlmKey && !skipLLM) {
          try {
            const prompt = buildDynamicScoringPrompt(profileCtx, job.title || '', newDesc, {
              company: job.company || 'Direct Employer',
              jd_completeness: jdCompleteness,
              location: job.location || '',
              work_type: activeWorkType
            });
            const llmRes = await callLLMWithResilience({
              prompt,
              timeoutMs: 12000,
              retries: 1,
              cacheable: false,
              taskType: 'score',
              signal: req.abortSignal || null,
              options: { taskType: 'score', lowLatency: true, maxTotalMs: 12000 }
            });
            if (llmRes && llmRes.success && llmRes.rawText) {
              const parsedScore = runParseScore(
                { json: { ...job, description: newDesc, jd_completeness: jdCompleteness, rawText: llmRes.rawText, scoring_model: llmRes.model_used || llmRes.model || '' } },
                profileCtx,
                settings
              ).json;
              if (parsedScore && typeof parsedScore.score === 'number') {
                scoredUpdate = { ...parsedScore, scored_by: parsedScore.scored_by || 'Gemini' };
              }
            }
          } catch (_) { }
        }

        if (!scoredUpdate) {
          const heur = computeHeuristicScore(
            { ...job, description: newDesc, jd_completeness: jdCompleteness },
            profileCtx,
            settings
          );
          scoredUpdate = { ...heur, scored_by: 'Heuristic' };
        }

        if (scoredUpdate && typeof scoredUpdate.score === 'number') {
          job.score = scoredUpdate.score;
          job.match_score = scoredUpdate.score;
          job.overall_score = scoredUpdate.score;
          job.breakdown = scoredUpdate.breakdown || job.breakdown;
          job.scoring_pillars = scoredUpdate.scoring_pillars || job.scoring_pillars;
          job.disqualification_reasons = scoredUpdate.disqualification_reasons || [];
          job.should_apply = scoredUpdate.should_apply;
          job.verdict_band = scoredUpdate.verdict_band || computeVerdictBand(scoredUpdate.score);
          job.why_this_fits = scoredUpdate.why_this_fits || job.why_this_fits;
          job.notes_concerns = scoredUpdate.notes_concerns || '';
          job.reasoning = scoredUpdate.reasoning || job.reasoning;
          job.scored_by = scoredUpdate.scored_by || job.scored_by;
          rescored = true;
        }

        try {
          const extracted = extractRoleRequirements(newDesc, profile, { targetRole: job.title || '' });
          reconcileJobRecordWithProfile(job, profile, {
            extraCandidates: Array.isArray(extracted?.allCandidates) ? extracted.allCandidates : [],
            requiredCandidates: Array.isArray(extracted?.requiredCandidates) ? extracted.requiredCandidates : [],
            preferredCandidates: Array.isArray(extracted?.preferredCandidates) ? extracted.preferredCandidates : []
          });
        } catch (_) { }

        const totalObsSkills = (Array.isArray(job.key_matched_skills) ? job.key_matched_skills.length : 0) +
          (Array.isArray(job.missing_skills) ? job.missing_skills.length : 0);
        const conf = computeScoreEvidenceAndConfidence({
          jdCompleteness: job.jd_completeness,
          totalObservedSkills: totalObsSkills,
          hasTitle: Boolean(job.title),
          hasLocation: Boolean(job.location)
        });
        job.score_confidence = conf.score_confidence;
        job.score_evidence = conf.score_evidence;
        job.verdict_band = computeVerdictBand(job.score || job.match_score || 0);

        // Single ACID BEGIN IMMEDIATE transaction updating pending_jobs.match_score, raw_jd_text, and payload_json
        jobsDb.withTransaction(jobsDb.getDb(), () => {
          jobsDb.savePendingJob(job);
        });
      }

      let reason = '';
      if (isPartial) {
        const src = String(job.source || '').toLowerCase();
        if (src.includes('adzuna')) {
          reason = 'Adzuna only provides a 500-character preview in its feed and the destination employer site restricted automated loading.';
        } else if (src.includes('linkedin')) {
          reason = 'LinkedIn rate-limited full job description loading for this listing during scan/refresh.';
        } else {
          reason = 'The external job board only returned a partial preview and blocked automated full-page loading.';
        }
      }

      return res.json({
        success: true,
        hydrated,
        rescored,
        isPartial,
        description: newDesc,
        score: job.score ?? job.match_score,
        match_score: job.match_score ?? job.score,
        jd_completeness: job.jd_completeness || (isPartial ? 'preview' : 'full'),
        score_confidence: job.score_confidence || (isPartial ? 'low' : 'high'),
        score_evidence: job.score_evidence || null,
        verdict_band: job.verdict_band || computeVerdictBand(job.score ?? job.match_score ?? 0),
        breakdown: job.breakdown || null,
        why_this_fits: job.why_this_fits || '',
        notes_concerns: job.notes_concerns || '',
        disqualification_reasons: job.disqualification_reasons || [],
        requirements: job.requirements || [],
        required_skills: job.required_skills || [],
        preferred_skills: job.preferred_skills || [],
        key_matched_skills: job.key_matched_skills || [],
        supported_by_resume: job.supported_by_resume || [],
        missing_skills: job.missing_skills || [],
        hard_gaps: job.hard_gaps || [],
        source: job.source || '',
        reason
      });
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/jobs/reject
router.post('/reject', (req, res) => {
  try {
    const { jobId, job: passedJob } = req.body || {};
    if (jobId || passedJob) {
      jobsDb.rejectJob(jobId || passedJob?.id, passedJob || null);
    }
    res.json({ success: true, message: 'Job marked as rejected' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/jobs/:id/status — Application Lifecycle Tracker (with server-side profile-lock & Zod guard)
const StatusPatchSchema = z.object({
  status: z.string().min(1).max(40),
  notes: z.string().max(4000).nullable().optional()
});

router.patch('/:id/status', (req, res) => {
  try {
    const jobId = req.params.id;
    const parsed = StatusPatchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: `Status is required (${jobsDb.VALID_APPLICATION_STATUSES.join(', ')})` });
    }
    const { status, notes } = parsed.data;
    const canonicalStatus = jobsDb.normalizeApplicationStatus(status);
    if (!canonicalStatus) {
      return res.status(400).json({ error: `Invalid status "${String(status).slice(0, 40)}". Allowed: ${jobsDb.VALID_APPLICATION_STATUSES.join(', ')}` });
    }

    const success = jobsDb.updateJobStatus(jobId, canonicalStatus, notes);
    if (!success) {
      return res.status(404).json({ error: `Could not update status for job ${jobId}` });
    }

    res.json({ success: true, id: jobId, status: canonicalStatus, notes, message: `Application status updated to ${canonicalStatus}` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/jobs/:id/tracking — Update follow-up date, interview date, and notes
const TrackingPatchSchema = z.object({
  follow_up_date: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'follow_up_date must be YYYY-MM-DD'), z.literal(''), z.null()]).optional(),
  interview_date: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'interview_date must be YYYY-MM-DD'), z.literal(''), z.null()]).optional(),
  notes: z.string().max(4000).optional()
});

router.patch('/:id/tracking', (req, res) => {
  try {
    const jobId = req.params.id;
    const parsed = TrackingPatchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues?.[0]?.message || 'Invalid tracking payload' });
    }
    const { follow_up_date, interview_date, notes } = parsed.data;
    const success = jobsDb.updateJobTracking(jobId, {
      follow_up_date: follow_up_date === '' ? null : follow_up_date,
      interview_date: interview_date === '' ? null : interview_date,
      notes
    });
    if (!success) {
      return res.status(404).json({ error: `Application record not found for ${jobId}` });
    }
    res.json({ success: true, id: jobId, follow_up_date: follow_up_date || null, interview_date: interview_date || null, message: 'Tracking details saved' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function syncTailoredArtifactsOnMerge(incomingId, canonicalId) {
  const fromClean = String(incomingId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  const toClean = String(canonicalId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!fromClean || !toClean || fromClean === toClean) return;
  try {
    const base = path.join(getDataDir(), 'tailored');
    const fromDir = safeJoin(base, fromClean);
    const toDir = safeJoin(base, toClean);
    if (!fs.existsSync(fromDir)) return;
    fs.mkdirSync(toDir, { recursive: true });
    for (const file of fs.readdirSync(fromDir)) {
      const src = safeJoin(fromDir, file);
      const dst = safeJoin(toDir, file);
      if (fs.statSync(src).isFile()) {
        fs.copyFileSync(src, dst);
      }
    }
  } catch (err) {
    console.warn('syncTailoredArtifactsOnMerge warning:', err.message);
  }
}

// POST /api/jobs/applied/manual — Log an external job application (company portal, referral, etc.)
router.post('/applied/manual', (req, res) => {
  try {
    const { title, company, location, job_url, source, status, follow_up_date, interview_date, notes, description, match_score } = req.body || {};
    if (!title || !String(title).trim() || !company || !String(company).trim()) {
      return res.status(400).json({ error: 'Job title and company name are required.' });
    }
    let safeUrl = '';
    if (job_url && String(job_url).trim()) {
      const rawUrl = String(job_url).trim();
      if (!/^https?:\/\//i.test(rawUrl)) {
        return res.status(400).json({ error: 'Job URL must start with http:// or https://' });
      }
      safeUrl = rawUrl;
    }
    const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
    if (follow_up_date && !isoDateRe.test(String(follow_up_date).trim())) {
      return res.status(400).json({ error: 'follow_up_date must be YYYY-MM-DD' });
    }
    if (interview_date && !isoDateRe.test(String(interview_date).trim())) {
      return res.status(400).json({ error: 'interview_date must be YYYY-MM-DD' });
    }
    const canonicalStatus = status ? jobsDb.normalizeApplicationStatus(status) : 'Applied';
    if (!canonicalStatus) {
      return res.status(400).json({ error: `Invalid status. Allowed: ${jobsDb.VALID_APPLICATION_STATUSES.join(', ')}` });
    }

    const activeIdentity = computeProfileIdentity(getMasterProfile());
    const created = jobsDb.createManualAppliedJob({
      title,
      company,
      location: location || 'Unspecified',
      job_url: safeUrl,
      source: source || 'Manual',
      status: canonicalStatus,
      follow_up_date: follow_up_date || null,
      interview_date: interview_date || null,
      notes: notes || '',
      description: description || '',
      match_score: Number(match_score) || 0,
      profile_fingerprint: activeIdentity.fingerprint || '',
      profile_owner_name: activeIdentity.ownerName || ''
    });
    if (!created) {
      return res.status(500).json({ error: 'Failed to record manual application.' });
    }
    res.status(created.deduplicated ? 200 : 201).json({
      success: true,
      deduplicated: Boolean(created.deduplicated),
      canonicalId: created.canonicalId || created.id,
      job: created,
      message: created.deduplicated
        ? `Already tracked — updated ${created.title} at ${created.company} (no duplicate created)`
        : `Logged application for ${created.title} at ${created.company}`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/:id/notes — Add or update recruiter/interview notes
router.post('/:id/notes', (req, res) => {
  try {
    const jobId = req.params.id;
    const { notes } = req.body || {};
    const success = jobsDb.updateJobNotes(jobId, notes);
    if (!success) {
      return res.status(404).json({ error: `Could not update notes for job ${jobId}` });
    }
    res.json({ success: true, id: jobId, notes, message: 'Application notes saved' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/:id/submit-tailored
router.post('/:id/submit-tailored', async (req, res) => {
  try {
    const { id } = req.params;
    const { job: passedJob, status: requestedStatus } = req.body || {};
    let job = passedJob ? { ...passedJob } : jobsDb.findJobRecord(id);
    if (!job) {
      return res.status(404).json({ error: `Job record not found for ID: ${id}` });
    }

    const finalStatus = requestedStatus || 'Applied';
    const activeIdentity = computeProfileIdentity(getMasterProfile());
    job.status = finalStatus;
    if (!job.profile_fingerprint && activeIdentity.fingerprint) {
      job.profile_fingerprint = activeIdentity.fingerprint;
      job.profile_owner_name = activeIdentity.ownerName;
    }
    const saved = jobsDb.saveAppliedJob(job);
    const canonicalId = saved?.canonicalId || saved?.id || job.id || id;
    if (saved?.deduplicated && saved.previousId && saved.previousId !== canonicalId) {
      syncTailoredArtifactsOnMerge(saved.previousId, canonicalId);
    }
    job.id = canonicalId;
    jobsDb.updateJobStatus(canonicalId, finalStatus);

    res.json({
      success: true,
      deduplicated: Boolean(saved?.deduplicated),
      canonicalId,
      appliedJob: job
    });
  } catch (err) {
    console.error('submit-tailored error:', err);
    res.status(500).json({ error: err.message });
  }
});

// Shared handler for POST /api/jobs/build-artifacts and POST /api/jobs/:id/build-artifacts
async function handleBuildArtifacts(id, body, res) {
  try {
    const {
      approvedReformulations: bodyApproved,
      approvedDeletions: bodyDeletions,
      customReformulations: bodyCustom,
      customSummary: bodyCustomSummary,
      customCoverLetter: bodyCustomCoverLetter,
      commit = false,
      job: passedJob = null
    } = body || {};
    const targetId = id || passedJob?.id || passedJob?.jobId;
    const lockCheck = checkAppliedJobProfileLock(targetId);
    if (lockCheck) {
      return res.status(409).json({ success: false, profileMismatch: true, error: lockCheck.error });
    }
    const dataDir = getDataDir();
    const cleanId = String(targetId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const tailoredDir = path.join(dataDir, 'tailored', cleanId);
    const jsonPath = path.join(tailoredDir, 'resume.json');

    return await withJobLock(cleanId || targetId, async () => {
      let record = null;
      if (cleanId && fs.existsSync(jsonPath)) {
        record = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      } else if (targetId && typeof jobsDb.findJobRecord === 'function') {
        record = jobsDb.findJobRecord(targetId) || passedJob;
      } else {
        record = passedJob;
      }

      if (!record) {
        return res.status(404).json({ success: false, error: `No tailored draft found for ID: ${targetId}` });
      }
      if (!fs.existsSync(tailoredDir)) {
        fs.mkdirSync(tailoredDir, { recursive: true });
      }
      const approvedReformulations = bodyApproved !== undefined ? bodyApproved : (record.approved_reformulations || {});
      const approvedDeletions = bodyDeletions !== undefined ? bodyDeletions : (record.approved_deletions || {});
      const customReformulations = {
        ...(record.custom_reformulations || {}),
        ...(bodyCustom && typeof bodyCustom === 'object' ? bodyCustom : {})
      };
      const profile = getMasterProfile();
      const diffRoles = Array.isArray(record.tailoring_diff?.rolesDiff) ? record.tailoring_diff.rolesDiff : [];
      const baseExp = Array.isArray(record.tailored_experience) ? record.tailored_experience : [];

      // Strictly opt-in: apply reformulation (or user's inline edit) ONLY when approvedReformulations[key] === true;
      // omit a bullet ONLY when approvedDeletions[key] === true.
      const finalExperience = baseExp.map((role, rIdx) => {
        const rDiff = diffRoles[rIdx];
        const bullets = (Array.isArray(role.bullets) ? role.bullets : [])
          .map((bText, bIdx) => {
            const key = `${rIdx}:${bIdx}`;
            if (approvedDeletions[key] === true) return null;
            const customText = typeof customReformulations[key] === 'string' && customReformulations[key].trim()
              ? customReformulations[key].trim()
              : null;
            const bDiff = rDiff && Array.isArray(rDiff.bullets) ? rDiff.bullets[bIdx] : null;
            if (!bDiff || bDiff.status !== 'reformulated') {
              return (approvedReformulations[key] !== false && customText) ? customText : bText;
            }
            const isApproved = approvedReformulations[key] === true;
            return isApproved ? (customText || bDiff.tailoredText || bText) : (bDiff.originalText || bText);
          })
          .filter(Boolean);
        return { ...role, bullets };
      });

      const effectiveCustomSummary = typeof bodyCustomSummary === 'string' && bodyCustomSummary.trim()
        ? bodyCustomSummary.trim()
        : (typeof record.custom_summary === 'string' && record.custom_summary.trim() ? record.custom_summary.trim() : '');
      const effectiveCustomCoverLetter = typeof bodyCustomCoverLetter === 'string' && bodyCustomCoverLetter.trim()
        ? bodyCustomCoverLetter.trim()
        : (typeof record.custom_cover_letter === 'string' && record.custom_cover_letter.trim() ? record.custom_cover_letter.trim() : '');

      const buildCustomMetricsList = Object.values(record.custom_metrics || {}).map(v => (typeof v === 'string' ? v : (v?.value || ''))).filter(Boolean);
      const buildUserTexts = [
        ...Object.values(customReformulations || {}),
        effectiveCustomSummary,
        effectiveCustomCoverLetter
      ].filter(Boolean);
      const verified = verifyFactualGrounding({
        targetRole: record.tailored_role_title,
        tailoredSummary: effectiveCustomSummary || record.tailored_summary,
        categorizedSkills: record.categorized_skills,
        tailoredExperience: finalExperience,
        coverLetter: effectiveCustomCoverLetter || record.cover_letter
      }, profile, {
        confirmed_skills: record.confirmed_skills || [],
        confirmed_metrics: buildCustomMetricsList,
        user_authored_texts: buildUserTexts,
        company: record.company
      });
      const finalApp = verified.repaired;

      const buildReqs = [...new Set([
        ...(Array.isArray(record.requirements) ? record.requirements : []),
        ...(Array.isArray(record.key_matched_skills) ? record.key_matched_skills : []),
        ...(Array.isArray(record.missing_skills) ? record.missing_skills : [])
      ].filter(Boolean))];

      const keywordCoverage = computeKeywordCoverage({
        jdText: record.description || '',
        jdRequirements: buildReqs,
        tailoredResume: {
          summary: finalApp.tailoredSummary,
          skills: finalApp.categorizedSkills,
          experience: finalApp.tailoredExperience,
          projects: finalApp.projects || []
        },
        masterProfile: profile,
        gapAnalysis: record.gap_analysis || null
      });

      const tailoringDiff = generateTailoringDiff({
        masterProfile: profile,
        tailoredResume: {
          summary: finalApp.tailoredSummary,
          skills: finalApp.categorizedSkills,
          experience: finalApp.tailoredExperience,
          projects: finalApp.projects || []
        },
        jobContext: {
          title: record.title,
          company: record.company,
          description: record.description,
          requirements: buildReqs,
          jdTerms: buildReqs
        }
      });

      const safeCandidate = (profile.name || 'Candidate').replace(/[^a-zA-Z0-9]/g, '_');
      const safeCompany = (record.company || 'Company').replace(/[^a-zA-Z0-9]/g, '_');
      const ts = Date.now();
      const docxFilename = `${safeCandidate}_Resume_${safeCompany}_${ts}.docx`;
      const pdfFilename = `${safeCandidate}_Resume_${safeCompany}_${ts}.pdf`;
      const coverDocxFilename = `${safeCandidate}_CoverLetter_${safeCompany}_${ts}.docx`;
      const coverPdfFilename = `${safeCandidate}_CoverLetter_${safeCompany}_${ts}.pdf`;
      const pageFormat = resolvePageFormat({ location: record.location }, profile);
      const docxPath = path.join(tailoredDir, docxFilename);
      const pdfPath = path.join(tailoredDir, pdfFilename);
      const docxCoverPath = path.join(tailoredDir, coverDocxFilename);
      const pdfCoverPath = path.join(tailoredDir, coverPdfFilename);

      await Promise.all([
        renderResumeDocx({
          profile,
          targetRole: finalApp.targetRole,
          tailoredSummary: finalApp.tailoredSummary,
          categorizedSkills: finalApp.categorizedSkills,
          tailoredExperience: finalApp.tailoredExperience,
          outputPath: docxPath,
          pageFormat
        }),
        renderResumePdf({
          profile,
          targetRole: finalApp.targetRole,
          tailoredSummary: finalApp.tailoredSummary,
          categorizedSkills: finalApp.categorizedSkills,
          tailoredExperience: finalApp.tailoredExperience,
          outputPath: pdfPath,
          pageFormat
        }),
        renderCoverLetterDocx({
          profile,
          coverLetterText: finalApp.coverLetter,
          companyName: record.company,
          roleTitle: record.title,
          outputPath: docxCoverPath
        }),
        renderCoverLetterPdf({
          profile,
          coverLetterText: finalApp.coverLetter,
          companyName: record.company,
          roleTitle: record.title,
          outputPath: pdfCoverPath
        })
      ]);

      try {
        fs.copyFileSync(docxPath, path.join(dataDir, docxFilename));
        fs.copyFileSync(pdfPath, path.join(dataDir, pdfFilename));
        fs.copyFileSync(docxCoverPath, path.join(dataDir, coverDocxFilename));
        fs.copyFileSync(pdfCoverPath, path.join(dataDir, coverPdfFilename));
      } catch (_) { }

      record.tailored_experience = finalApp.tailoredExperience;
      record.tailored_summary = finalApp.tailoredSummary;
      record.cover_letter = finalApp.coverLetter;
      if (effectiveCustomSummary) record.custom_summary = effectiveCustomSummary;
      if (effectiveCustomCoverLetter) record.custom_cover_letter = effectiveCustomCoverLetter;
      record.custom_reformulations = customReformulations;
      record.docx_filename = docxFilename;
      record.pdf_filename = pdfFilename;
      record.cover_docx_filename = coverDocxFilename;
      record.cover_pdf_filename = coverPdfFilename;
      record.artifacts_generated = true;
      record.approved_reformulations = approvedReformulations;
      record.approved_deletions = approvedDeletions;
      record.keyword_coverage = keywordCoverage;
      record.tailoring_diff = tailoringDiff;
      record.updated_at = new Date().toISOString();
      writeJsonAtomic(jsonPath, record);

      const updatedJob = {
        ...(jobsDb.findJobRecord(targetId) || {}),
        ...record,
        id: record.jobId || targetId,
        artifactsGenerated: true,
        approved_reformulations: approvedReformulations,
        approved_deletions: approvedDeletions
      };
      if (commit) {
        jobsDb.saveAppliedJob(updatedJob);
      }

      res.json({
        success: true,
        artifactsGenerated: true,
        docx_filename: docxFilename,
        pdf_filename: pdfFilename,
        cover_docx_filename: coverDocxFilename,
        cover_pdf_filename: coverPdfFilename,
        keywordCoverage,
        tailoringDiff,
        appliedJob: updatedJob
      });
    });
  } catch (err) {
    console.error('build-artifacts error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

router.post('/build-artifacts', (req, res) => handleBuildArtifacts(req.body?.jobId, req.body, res));
router.post('/:id/build-artifacts', (req, res) => handleBuildArtifacts(req.params.id, req.body, res));

// Shared handler for POST /api/jobs/reformulations and POST /api/jobs/:id/reformulations
async function handleSaveReformulations(id, body, res) {
  try {
    const lockCheck = checkAppliedJobProfileLock(id || body?.jobId);
    if (lockCheck) {
      return res.status(409).json({ success: false, profileMismatch: true, error: lockCheck.error });
    }
    const {
      approvedReformulations,
      approvedDeletions,
      customReformulations,
      customMetrics,
      customSummary,
      customCoverLetter,
      customQaDrafts,
      jobId: bodyJobId
    } = body || {};
    const targetId = id || bodyJobId;
    const dataDir = getDataDir();
    const cleanId = String(targetId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const jsonPath = path.join(dataDir, 'tailored', cleanId, 'resume.json');

    return await withJobLock(cleanId || targetId, async () => {
      let updated = {
        approved_reformulations: approvedReformulations || {},
        approved_deletions: approvedDeletions || {},
        custom_reformulations: customReformulations || {},
        custom_metrics: customMetrics || {},
        custom_summary: typeof customSummary === 'string' ? customSummary.trim() : '',
        custom_cover_letter: typeof customCoverLetter === 'string' ? customCoverLetter.trim() : '',
        custom_qa_drafts: customQaDrafts || {}
      };
      if (cleanId && fs.existsSync(jsonPath)) {
        const record = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        if (approvedReformulations !== undefined) record.approved_reformulations = approvedReformulations;
        if (approvedDeletions !== undefined) record.approved_deletions = approvedDeletions;
        if (customReformulations !== undefined) {
          record.custom_reformulations = { ...(record.custom_reformulations || {}), ...customReformulations };
        }
        if (customMetrics && typeof customMetrics === 'object') {
          record.custom_metrics = { ...(record.custom_metrics || {}), ...customMetrics };
        }
        if (typeof customSummary === 'string') {
          record.custom_summary = customSummary.trim();
          if (record.custom_summary) record.tailored_summary = record.custom_summary;
        }
        if (typeof customCoverLetter === 'string') {
          record.custom_cover_letter = customCoverLetter.trim();
          if (record.custom_cover_letter) record.cover_letter = record.custom_cover_letter;
        }
        if (customQaDrafts && typeof customQaDrafts === 'object') {
          record.custom_qa_drafts = { ...(record.custom_qa_drafts || {}), ...customQaDrafts };
        }
        writeJsonAtomic(jsonPath, record);
        updated = record;
      }

      if (targetId && typeof jobsDb.getAppliedJob === 'function') {
        const existing = jobsDb.getAppliedJob(targetId);
        if (existing && typeof jobsDb.saveAppliedJob === 'function') {
          jobsDb.saveAppliedJob({
            ...existing,
            ...(approvedReformulations !== undefined ? { approved_reformulations: approvedReformulations } : {}),
            ...(approvedDeletions !== undefined ? { approved_deletions: approvedDeletions } : {}),
            ...(customReformulations !== undefined ? { custom_reformulations: updated.custom_reformulations } : {}),
            ...(customMetrics !== undefined ? { custom_metrics: updated.custom_metrics } : {}),
            ...(typeof customSummary === 'string' ? { custom_summary: updated.custom_summary, tailored_summary: updated.tailored_summary } : {}),
            ...(typeof customCoverLetter === 'string' ? { custom_cover_letter: updated.custom_cover_letter, cover_letter: updated.cover_letter } : {}),
            ...(customQaDrafts !== undefined ? { custom_qa_drafts: updated.custom_qa_drafts } : {})
          });
        }
      }

      res.json({
        success: true,
        id: targetId,
        approved_reformulations: updated.approved_reformulations || {},
        approved_deletions: updated.approved_deletions || {},
        custom_reformulations: updated.custom_reformulations || {},
        custom_metrics: updated.custom_metrics || {},
        custom_summary: updated.custom_summary || '',
        custom_cover_letter: updated.custom_cover_letter || '',
        custom_qa_drafts: updated.custom_qa_drafts || {}
      });
    });
  } catch (err) {
    console.error('POST /api/jobs/reformulations error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

router.post('/reformulations', (req, res) => handleSaveReformulations(req.body?.jobId, req.body, res));
router.post('/:id/reformulations', (req, res) => handleSaveReformulations(req.params.id, req.body, res));

// Shared handler for POST /api/jobs/draft-answer and POST /api/jobs/:id/draft-answer
async function handleDraftCustomAnswer(id, body, res) {
  try {
    const { question, questionType = '', replaceQaId = '', skipLlm = false, jobId: bodyJobId, job: passedJob = null } = body || {};
    const cleanQ = String(question || '').trim();
    if (!cleanQ) {
      return res.status(400).json({ success: false, error: 'Question is required' });
    }
    const targetId = id || bodyJobId || passedJob?.id || passedJob?.jobId;
    if (!targetId) {
      return res.status(400).json({ success: false, error: 'Job ID is required' });
    }
    const lockCheck = checkAppliedJobProfileLock(targetId);
    if (lockCheck) {
      return res.status(409).json({ success: false, profileMismatch: true, error: lockCheck.error });
    }

    const dataDir = getDataDir();
    const cleanId = String(targetId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const jsonPath = path.join(dataDir, 'tailored', cleanId, 'resume.json');

    return await withJobLock(cleanId, async () => {
      let record = null;
      if (fs.existsSync(jsonPath)) {
        try { record = JSON.parse(fs.readFileSync(jsonPath, 'utf8')); } catch (_) { record = null; }
      }
      const job = record || jobsDb.findJobRecord(targetId) || passedJob;
      if (!job) {
        return res.status(404).json({ success: false, error: `Job not found for ID: ${targetId}` });
      }
      const profile = getMasterProfile();
      const gapAnalysis = (record && record.gap_analysis) || job.gap_analysis || {
        existing: job.key_matched_skills || [],
        supportedByResume: job.supported_by_resume || [],
        gap: job.missing_skills || []
      };
      const confirmedSkills = (record && record.confirmed_skills) || job.confirmed_skills || [];

      const runDraftQa = () => draftCustomPortalAnswer(cleanQ, profile, job, gapAnalysis, confirmedSkills, { skipLlm, questionType });
      const drafted = skipLlm ? await runDraftQa() : await withLlmTailorSlot(runDraftQa);

      const cleanReplaceId = String(replaceQaId || '').trim();
      const baseList = (record && Array.isArray(record.application_qa_drafts) && record.application_qa_drafts.length > 0)
        ? [...record.application_qa_drafts]
        : (Array.isArray(job.application_qa_drafts) && job.application_qa_drafts.length > 0
          ? [...job.application_qa_drafts]
          : buildApplicationQaAndStarDrafts(profile, job, gapAnalysis, confirmedSkills, []));

      let item = null;
      let qaList = baseList;
      const replaceIdx = cleanReplaceId ? qaList.findIndex(q => String(q.id || '') === cleanReplaceId) : -1;
      if (replaceIdx !== -1) {
        item = { ...qaList[replaceIdx], answer: drafted.answer, mode: drafted.mode };
        qaList[replaceIdx] = item;
      } else {
        const qId = `custom_${Date.now().toString(36)}`;
        item = {
          id: qId,
          framework: 'Custom Question',
          category: questionType || 'custom',
          question: cleanQ,
          answer: drafted.answer,
          mode: drafted.mode,
          isCustomQuestion: true
        };
        qaList = [item, ...qaList];
      }

      const customQa = { ...(record?.custom_qa_drafts || job.custom_qa_drafts || {}), [item.id]: item.answer };
      if (record) {
        record.application_qa_drafts = qaList;
        record.custom_qa_drafts = customQa;
        record.updated_at = new Date().toISOString();
        writeJsonAtomic(jsonPath, record);
      }

      if (typeof jobsDb.getAppliedJob === 'function') {
        const existingApp = jobsDb.getAppliedJob(targetId);
        if (existingApp && typeof jobsDb.saveAppliedJob === 'function') {
          jobsDb.saveAppliedJob({
            ...existingApp,
            application_qa_drafts: qaList,
            custom_qa_drafts: customQa
          });
        }
      }

      res.json({
        success: true,
        item,
        application_qa_drafts: qaList,
        custom_qa_drafts: customQa
      });
    });
  } catch (err) {
    console.error('POST /api/jobs/draft-answer error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

router.post('/draft-answer', (req, res) => handleDraftCustomAnswer(req.body?.jobId, req.body, res));
router.post('/:id/draft-answer', (req, res) => handleDraftCustomAnswer(req.params.id, req.body, res));

// DELETE /api/jobs/pending/:id — Permanently delete opportunity (Purge from DB, keep seen_jobs dedup)
router.delete('/pending/:id', (req, res) => {
  try {
    const { id } = req.params;
    const result = jobsDb.purgeOpportunity(id);
    res.json({ success: true, id, removed: result.removed });
  } catch (err) {
    console.error('DELETE /pending/:id error:', err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/jobs/:id — Remove from applied tracking
router.delete('/:id', (req, res) => {
  try {
    const jobId = req.params.id;
    const success = jobsDb.deleteAppliedJob(jobId);
    res.json({ success, id: jobId, message: 'Application removed from tracking' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = { router, getEnrichedSlimPendingJobs, getEnrichedSlimAppliedJobs, toPendingListDto, toAppliedListDto };

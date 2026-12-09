/**
 * src/routes/jobs.js — Job Management & Real-World Application Tracking Routes
 * Handles pending, applied, rejected jobs, tailoring, status lifecycles, and user notes.
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();
const jobsDb = require('../../scripts/core/jobs-db');
const { getDataDir, sanitizeArtifactFilename, safeJoin, writeFileAtomicSync } = require('../../scripts/core/common-utils');
const { fetchLinkedInJobDetails, fetchJobBankDetails } = require('../../scripts/engine/fetch-all-boards');
const { fetchFullJobDescription } = require('../../scripts/engine/jd-fetcher');
const { cleanJobPosting, evaluatePostingFitAndLegitimacy } = require('../../scripts/engine/posting-guard');
const { getMasterProfile } = require('./profile');
const { draftTailoredApplication, buildApplicationQaAndStarDrafts, draftCustomPortalAnswer } = require('../../scripts/engine/tailor-drafter');
const { verifyFactualGrounding } = require('../../scripts/engine/tailor-fact-verifier');
const { renderResumeDocx } = require('../../scripts/engine/render-resume-docx');
const { renderResumePdf, resolvePageFormat } = require('../../scripts/engine/render-resume-pdf');
const { renderCoverLetterTxt, renderCoverLetterDocx, renderCoverLetterPdf } = require('../../scripts/engine/render-cover-letter');
const { computeKeywordCoverage } = require('../../scripts/engine/keyword-coverage');
const { generateTailoringDiff } = require('../../scripts/engine/tailor-diff');
const { reviewTailoredApplication, applyReviewerStructuredEdits, buildResumeScorecard } = require('../../scripts/engine/tailor-reviewer');
const { reconcileJobSkills } = require('../../scripts/engine/tailor-gap-classifier');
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

// Bounded LLM Tailoring Semaphore (prevents parallel /apply bursts from triggering 300s Gemini key-pool cooldowns)
const MAX_CONCURRENT_LLM_TAILORS = 2;
let _activeLlmTailors = 0;
const _llmTailorQueue = [];
async function withLlmTailorSlot(fn) {
  if (_activeLlmTailors >= MAX_CONCURRENT_LLM_TAILORS) {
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

const SKILL_LEDGER_VERSION = 3;

function reconcileJobRecordWithProfile(job, profile, options = {}) {
  if (!job || typeof job !== 'object') return job;
  const rawCandidates = [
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

  const ledger = reconcileJobSkills(rawCandidates, profile || {}, {
    targetRole: job.title || '',
    company: job.company || '',
    location: job.location || '',
    confirmedSkills: Array.isArray(job.confirmed_skills) ? job.confirmed_skills : []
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

  // Keep Missing Skills to Confirm crisp & actionable (<= 12 highest-signal hard gaps, required before preferred)
  const reqLowPriority = new Set((Array.isArray(job.required_skills) ? job.required_skills : []).map(s => s.toLowerCase()));
  const orderedGaps = [...ledger.missing_skills].sort((a, b) => {
    const aReq = reqLowPriority.has(a.toLowerCase()) ? 1 : 0;
    const bReq = reqLowPriority.has(b.toLowerCase()) ? 1 : 0;
    return bReq - aReq;
  }).slice(0, 12);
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
          const needsFullJdExtract = desc.length > 600 && (!copy._full_jd_ledger || !versionMatch);

          if (versionMatch && fpMatch && !needsFullJdExtract && copy.posting_signals) {
            jobs.push(copy);
            continue;
          }

          let opts = {};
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
            preferredCandidates: Array.isArray(extracted?.preferredCandidates) ? extracted.preferredCandidates : []
          };
          copy._full_jd_ledger = true;
        } catch (_) { }
      }
      reconcileJobRecordWithProfile(copy, profile, opts);
      copy.posting_signals = evaluatePostingFitAndLegitimacy(copy, profile);
      copy._skill_ledger_version = SKILL_LEDGER_VERSION;
      copy._profile_fp = profileFp;
      pendingSyncBatch.push(copy);
      jobs.push(copy);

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
    res.json({ count: jobs.length, jobs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/jobs/applied
router.get('/applied', (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : null;
    let jobs = jobsDb.getAppliedJobs(limit);
    if (req.query.status) {
      const filterStatus = req.query.status.toLowerCase();
      jobs = jobs.filter(j => (j.status || 'applied').toLowerCase() === filterStatus);
    }
    res.json({ count: jobs.length, jobs });
  } catch (err) {
    res.status(500).json({ error: err.message });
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

// POST /api/jobs/apply — Next-Gen Universal Tailoring Pipeline
// POST /api/jobs/apply — CareerOps-Grade ATS Tailoring & In-Place Application Engine
router.post('/apply', async (req, res) => {
  try {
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
        Number(job._skill_ledger_version || prevJson?._skill_ledger_version || 0) >= 3 &&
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

      // 5. High-Speed Adversarial Hiring Manager Audit (Deterministic <5ms by default per CareerOps modes/pdf.md; opt-in LLM via req.body.deepLlmReview)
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
    const fullDesc = await fetchFullJobDescription(url, curDesc);
    if (fullDesc && fullDesc.length > curDesc.length) {
      const guard = cleanJobPosting(fullDesc);
      job.description = guard.cleaned_text;
      job.posting_guard = guard;
      try {
        if (job.id) {
          jobsDb.savePendingJob(job);
        }
      } catch (_) { }
    } else if (job.description) {
      const guard = cleanJobPosting(job.description);
      job.description = guard.cleaned_text;
      job.posting_guard = guard;
    }
  } catch (err) {
    console.error(`[enrichJobRecord] Error fetching full JD for ${url}:`, err.message);
  }
}

// POST /api/jobs/:id/refresh-details (Fetch & save full JD if previously truncated)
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

      if (newDesc && newDesc.length > prevLen) {
        try {
          const profile = getMasterProfile();
          const extracted = extractRoleRequirements(newDesc, profile, { targetRole: job.title || '' });
          reconcileJobRecordWithProfile(job, profile, {
            extraCandidates: Array.isArray(extracted?.allCandidates) ? extracted.allCandidates : [],
            requiredCandidates: Array.isArray(extracted?.requiredCandidates) ? extracted.requiredCandidates : [],
            preferredCandidates: Array.isArray(extracted?.preferredCandidates) ? extracted.preferredCandidates : []
          });
        } catch (_) { }
        jobsDb.savePendingJob(job);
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
        hydrated: newDesc.length > prevLen && !isPartial,
        isPartial,
        description: newDesc,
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

// PATCH /api/jobs/:id/status — LinkedIn/Indeed Style Application Lifecycle Tracker
// Statuses: 'Tailored', 'Applied', 'Interviewing', 'Offer', 'Rejected', 'Archived'
router.patch('/:id/status', (req, res) => {
  try {
    const jobId = req.params.id;
    const { status, notes } = req.body || {};
    if (!status) {
      return res.status(400).json({ error: 'Status is required (e.g. Applied, Interviewing, Offer, Rejected)' });
    }

    const success = jobsDb.updateJobStatus(jobId, status, notes);
    if (!success) {
      return res.status(404).json({ error: `Could not update status for job ${jobId}` });
    }

    res.json({ success: true, id: jobId, status, notes, message: `Application status updated to ${status}` });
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
    let job = passedJob || jobsDb.findJobRecord(id);
    if (!job) {
      return res.status(404).json({ error: `Job record not found for ID: ${id}` });
    }

    const finalStatus = requestedStatus || 'Applied';
    job.status = finalStatus;
    jobsDb.saveAppliedJob(job);
    jobsDb.updateJobStatus(job.id || id, finalStatus);

    res.json({ success: true, appliedJob: job });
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

module.exports = { router };

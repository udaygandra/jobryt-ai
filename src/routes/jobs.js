/**
 * src/routes/jobs.js — Job Management & Real-World Application Tracking Routes
 * Handles pending, applied, rejected jobs, tailoring, status lifecycles, and user notes.
 */

const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();
const jobsDb = require('../../scripts/core/jobs-db');
const { getDataDir } = require('../../scripts/core/common-utils');
const { fetchLinkedInJobDetails, fetchJobBankDetails } = require('../../scripts/engine/fetch-all-boards');
const { fetchFullJobDescription } = require('../../scripts/engine/jd-fetcher');
const { cleanJobPosting } = require('../../scripts/engine/posting-guard');
const { getMasterProfile } = require('./profile');
const { draftTailoredApplication } = require('../../scripts/engine/tailor-drafter');
const { verifyFactualGrounding } = require('../../scripts/engine/tailor-fact-verifier');
const { renderResumeDocx } = require('../../scripts/engine/render-resume-docx');
const { renderResumePdf, resolvePageFormat } = require('../../scripts/engine/render-resume-pdf');
const { renderCoverLetterTxt, renderCoverLetterDocx, renderCoverLetterPdf } = require('../../scripts/engine/render-cover-letter');
const { computeKeywordCoverage } = require('../../scripts/engine/keyword-coverage');
const { generateTailoringDiff } = require('../../scripts/engine/tailor-diff');
const { reviewTailoredApplication, applyReviewerStructuredEdits } = require('../../scripts/engine/tailor-reviewer');

// GET /api/jobs/pending
router.get('/pending', (req, res) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : null;
    const jobs = jobsDb.getPendingJobs(limit);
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
      forceReTailor
    } = req.body;

    let job = passedJob;
    if (!job && jobId) {
      job = jobsDb.findJobRecord(jobId);
    }
    if (!job) {
      return res.status(404).json({ error: `Job record not found for ID: ${jobId}` });
    }

    // Recover persisted state & confirmed_skills from tailored/resume.json
    const dataDir = getDataDir();
    const cleanId = String(job.id || jobId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
    const existingTailoredDir = path.join(dataDir, 'tailored', cleanId);
    const existingTailoredJsonPath = path.join(existingTailoredDir, 'resume.json');
    let prevJson = null;
    if (fs.existsSync(existingTailoredJsonPath)) {
      try {
        prevJson = JSON.parse(fs.readFileSync(existingTailoredJsonPath, 'utf8'));
        if (!job.description && prevJson.description) job.description = prevJson.description;
        if ((!Array.isArray(job.requirements) || job.requirements.length === 0) && Array.isArray(prevJson.requirements)) {
          job.requirements = prevJson.requirements;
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

    const hasNewConfirmation = Boolean(
      (confirmedSkill && typeof confirmedSkill === 'string' && confirmedSkill.trim()) ||
      (Array.isArray(passedConfirmedSkills) && passedConfirmedSkills.length > 0)
    );

    // Cache-First Replay (Phase 106/109): Return saved tailored package immediately with ZERO repeat AI calls
    const wantsArtifactsNow = Boolean(req.body.generateArtifacts ?? (commit !== false));
    if (!forceReTailor && !hasNewConfirmation && prevJson && prevJson.tailored_summary && Array.isArray(prevJson.tailored_experience)) {
      const hasArtifacts = Boolean(prevJson.artifacts_generated && prevJson.docx_filename && prevJson.pdf_filename &&
        fs.existsSync(path.join(existingTailoredDir, prevJson.docx_filename)) &&
        fs.existsSync(path.join(existingTailoredDir, prevJson.pdf_filename)));
      if (!wantsArtifactsNow || hasArtifacts) {
        const targetStatus = initialStatus || job.status || 'Applied';
        Object.assign(job, {
          status: targetStatus,
          docx_filename: hasArtifacts ? prevJson.docx_filename : null,
          pdf_filename: hasArtifacts ? prevJson.pdf_filename : null,
          artifactsGenerated: hasArtifacts,
          approved_reformulations: prevJson.approved_reformulations || {},
          recruiterRiskMap: prevJson.recruiter_risk_map || [],
          cover_letter: prevJson.cover_letter || '',
          tailored_summary: prevJson.tailored_summary,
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

        if (commit !== false) {
          jobsDb.saveAppliedJob(job);
          jobsDb.updateJobStatus(job.id, targetStatus);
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
    job.confirmed_skills = [...confirmedMap.values()];

    // Calculate baseline and boosted match scores
    if (!job.baseline_score) {
      job.baseline_score = job.score || job.match_score || 82;
    }
    const confirmedCount = job.confirmed_skills.length;
    const boostPoints = Math.round(confirmedCount * 4.5);
    job.boosted_score = Math.min(98, Math.max(job.baseline_score, job.baseline_score + boostPoints));
    job.boost_delta = Math.max(0, job.boosted_score - job.baseline_score);

    // 4. Draft Tailored Application (skip LLM on skill confirmation for <200ms instant update)
    const effectiveSkipLlm = Boolean(skipLlm || (hasNewConfirmation && forceReTailor !== 'full_llm'));
    const drafted = await draftTailoredApplication(profile, job, {
      tone,
      skipLlm: effectiveSkipLlm,
      confirmedSkills: job.confirmed_skills
    });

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
    const verified = verifyFactualGrounding(reviewedApp, profile, {
      confirmed_skills: job.confirmed_skills,
      company: job.company
    });
    const finalApp = verified.repaired;

    // 7. Single-Source-of-Truth Telemetry Reconciliation (Computed on exact finalApp rendered to Word/PDF)
    const canonicalGapReqs = [...new Set([
      ...(Array.isArray(drafted.gapAnalysis?.existing) ? drafted.gapAnalysis.existing : []),
      ...(Array.isArray(drafted.gapAnalysis?.supportedByResume) ? drafted.gapAnalysis.supportedByResume : []),
      ...(Array.isArray(drafted.gapAnalysis?.gap) ? drafted.gapAnalysis.gap : [])
    ].filter(Boolean))];

    const combinedJdRequirements = canonicalGapReqs.length > 0
      ? canonicalGapReqs
      : [...new Set([
        ...(Array.isArray(job.requirements) ? job.requirements : []),
        ...(Array.isArray(job.key_matched_skills) ? job.key_matched_skills : []),
        ...(Array.isArray(job.missing_skills) ? job.missing_skills : [])
      ].filter(Boolean))];

    const keywordCoverage = computeKeywordCoverage({
      jdText: job.description || job.snippet || '',
      jdRequirements: combinedJdRequirements,
      tailoredResume: {
        summary: finalApp.tailoredSummary,
        skills: finalApp.categorizedSkills,
        experience: finalApp.tailoredExperience
      },
      masterProfile: profile,
      gapAnalysis: drafted.gapAnalysis
    });

    const tailoringDiff = generateTailoringDiff({
      masterProfile: profile,
      tailoredResume: {
        summary: finalApp.tailoredSummary,
        skills: finalApp.categorizedSkills,
        experience: finalApp.tailoredExperience
      },
      jobContext: {
        title: job.title,
        company: job.company,
        requirements: combinedJdRequirements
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

    // Generate fresh filenames when re-tailoring (forceReTailor) so browser/OS never serves stale files
    const docxFilename = (!forceReTailor && job.docx_filename) ? job.docx_filename : `${safeCandidate}_Resume_${safeCompany}_${timestamp}.docx`;
    const pdfFilename = (!forceReTailor && job.pdf_filename) ? job.pdf_filename : `${safeCandidate}_Resume_${safeCompany}_${timestamp}.pdf`;
    const pageFormat = resolvePageFormat(job, profile);

    const docxPath = path.join(tailoredDir, docxFilename);
    const pdfPath = path.join(tailoredDir, pdfFilename);
    const txtCoverPath = path.join(tailoredDir, 'cover_letter.txt');
    const docxCoverPath = path.join(tailoredDir, `${safeCandidate}_CoverLetter_${safeCompany}_${timestamp}.docx`);
    const pdfCoverPath = path.join(tailoredDir, `${safeCandidate}_CoverLetter_${safeCompany}_${timestamp}.pdf`);
    const jsonPath = path.join(tailoredDir, 'resume.json');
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
        fs.copyFileSync(docxPath, path.join(dataDir, docxFilename));
        fs.copyFileSync(pdfPath, path.join(dataDir, pdfFilename));
      } catch (_) { }
    }

    // Reconcile gap lists across gapAnalysis, keywordCoverage, and appliedJob UI fields (mutually exclusive)
    const reconciledExisting = [...new Set([
      ...(Array.isArray(drafted.gapAnalysis?.existing) ? drafted.gapAnalysis.existing : []),
      ...(Array.isArray(keywordCoverage?.matched) ? keywordCoverage.matched : []),
      ...(Array.isArray(job.confirmed_skills) ? job.confirmed_skills : [])
    ].filter(Boolean))];
    const existingLowerSet = new Set(reconciledExisting.map(s => s.toLowerCase()));

    const reconciledSupported = [...new Set([
      ...(Array.isArray(drafted.gapAnalysis?.supportedByResume) ? drafted.gapAnalysis.supportedByResume : []),
      ...(Array.isArray(keywordCoverage?.supported) ? keywordCoverage.supported : [])
    ].filter(s => s && !existingLowerSet.has(s.toLowerCase())))];
    const supportedLowerSet = new Set(reconciledSupported.map(s => s.toLowerCase()));

    const partialLowerSet = new Set(
      (Array.isArray(drafted.gapAnalysis?.partial) ? drafted.gapAnalysis.partial : [])
        .map(p => String(p?.term || p || '').toLowerCase())
        .filter(Boolean)
    );

    const reconciledGaps = [...new Set([
      ...(Array.isArray(drafted.gapAnalysis?.gap) ? drafted.gapAnalysis.gap : []),
      ...(Array.isArray(keywordCoverage?.missing) ? keywordCoverage.missing : [])
    ].filter(s => {
      if (!s) return false;
      const sl = s.toLowerCase();
      return !existingLowerSet.has(sl) && !supportedLowerSet.has(sl) && !partialLowerSet.has(sl);
    }))];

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

    job.hard_gaps = reconciledGaps;
    job.unmatched_requirements = reconciledGaps;
    job.missing_skills = reconciledGaps;
    job.supported_by_resume = reconciledSupported;
    job.suggested_skills_to_confirm = reconciledSupported;
    job.key_matched_skills = reconciledExisting;
    if (job.ats_report && typeof job.ats_report === 'object') {
      job.ats_report.matched = reconciledExisting;
      job.ats_report.adjacent = reconciledSupported;
      job.ats_report.missing = reconciledGaps;
    }

    // Save structured application-scoped resume.json
    const structuredRecord = {
      jobId: job.id,
      company: job.company,
      title: job.title,
      description: job.description || job.snippet || '',
      requirements: job.requirements || [],
      key_matched_skills: reconciledExisting,
      missing_skills: reconciledGaps,
      hard_gaps: reconciledGaps,
      unmatched_requirements: reconciledGaps,
      supported_by_resume: reconciledSupported,
      tailored_role_title: finalApp.targetRole,
      tailored_summary: finalApp.tailoredSummary,
      categorized_skills: finalApp.categorizedSkills,
      tailored_experience: finalApp.tailoredExperience,
      confirmed_skills: job.confirmed_skills,
      baseline_score: job.baseline_score,
      boosted_score: job.boosted_score,
      boost_delta: job.boost_delta,
      cover_letter: finalApp.coverLetter,
      docx_filename: shouldRenderArtifacts ? docxFilename : null,
      pdf_filename: shouldRenderArtifacts ? pdfFilename : null,
      artifacts_generated: shouldRenderArtifacts,
      approved_reformulations: prevJson?.approved_reformulations || {},
      approved_deletions: prevJson?.approved_deletions || {},
      suggested_deletions: drafted.suggestedDeletions || [],
      recruiter_risk_map: drafted.recruiterRiskMap || [],
      gap_analysis: drafted.gapAnalysis,
      keyword_coverage: keywordCoverage,
      tailoring_diff: tailoringDiff,
      reviewer_audit: reviewerAudit,
      confirm_before_applying: drafted.confirmBeforeApplying || [],
      missing_inputs: drafted.missingInputs || [],
      hard_gate_licenses: drafted.hardGateLicenses || [],
      gap_bridging_lines: drafted.gapBridgingLines || [],
      truth_check_passed: Boolean(drafted.truthCheckPassed),
      tailoring_degraded: Boolean(drafted.tailoring_degraded),
      tailoring_degraded_reason: drafted.tailoring_degraded_reason || null,
      updated_at: new Date().toISOString()
    };
    fs.writeFileSync(jsonPath, JSON.stringify(structuredRecord, null, 2), 'utf8');

    // 8. Update Application Lifecycle Status
    const targetStatus = initialStatus || 'Applied';
    job.status = targetStatus;
    job.docx_filename = shouldRenderArtifacts ? docxFilename : null;
    job.pdf_filename = shouldRenderArtifacts ? pdfFilename : null;
    job.artifactsGenerated = shouldRenderArtifacts;
    job.recruiterRiskMap = drafted.recruiterRiskMap || [];
    job.approved_reformulations = prevJson?.approved_reformulations || {};
    job.approved_deletions = prevJson?.approved_deletions || {};
    job.suggested_deletions = drafted.suggestedDeletions || [];
    job.cover_letter = finalApp.coverLetter;
    job.tailored_summary = finalApp.tailoredSummary;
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
      tailoringDegraded: Boolean(drafted.tailoring_degraded),
      tailoringDegradedReason: drafted.tailoring_degraded_reason || null,
      lintReport: drafted.lintReport || { passed: true, issues: [] },
      findings: verified.findings,
      keywordCoverage,
      tailoringDiff,
      reviewerAudit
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
    const job = jobsDb.findJobRecord(id);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    await enrichJobRecord(job, true);
    if (job.description && job.description.length > 100) {
      jobsDb.savePendingJob(job);
      return res.json({ success: true, description: job.description });
    }
    res.json({ success: false, message: 'Could not retrieve full description' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/jobs/reject
router.post('/reject', (req, res) => {
  try {
    const { jobId, job: passedJob } = req.body;
    let job = passedJob;
    if (!job && jobId) {
      job = jobsDb.findJobRecord(jobId) || { id: jobId, title: 'Unknown', company: 'Unknown' };
    }
    if (job) {
      jobsDb.saveRejectedJob(job);
      jobsDb.removePendingJob(job.id || jobId);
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
    const { approvedReformulations = {}, approvedDeletions = {}, commit = false, job: passedJob = null } = body || {};
    const targetId = id || passedJob?.id || passedJob?.jobId;
    const dataDir = getDataDir();
    const cleanId = String(targetId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const tailoredDir = path.join(dataDir, 'tailored', cleanId);
    const jsonPath = path.join(tailoredDir, 'resume.json');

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
    const profile = getMasterProfile();
    const diffRoles = Array.isArray(record.tailoring_diff?.rolesDiff) ? record.tailoring_diff.rolesDiff : [];
    const baseExp = Array.isArray(record.tailored_experience) ? record.tailored_experience : [];

    // Strictly opt-in: apply reformulation ONLY when approvedReformulations[key] === true;
    // omit a bullet ONLY when approvedDeletions[key] === true.
    const finalExperience = baseExp.map((role, rIdx) => {
      const rDiff = diffRoles[rIdx];
      const bullets = (Array.isArray(role.bullets) ? role.bullets : [])
        .map((bText, bIdx) => {
          const key = `${rIdx}:${bIdx}`;
          if (approvedDeletions[key] === true) return null;
          const bDiff = rDiff && Array.isArray(rDiff.bullets) ? rDiff.bullets[bIdx] : null;
          if (!bDiff || bDiff.status !== 'reformulated') return bText;
          const isApproved = approvedReformulations[key] === true;
          return isApproved ? bText : (bDiff.originalText || bText);
        })
        .filter(Boolean);
      return { ...role, bullets };
    });

    const verified = verifyFactualGrounding({
      targetRole: record.tailored_role_title,
      tailoredSummary: record.tailored_summary,
      categorizedSkills: record.categorized_skills,
      tailoredExperience: finalExperience,
      coverLetter: record.cover_letter
    }, profile, { confirmed_skills: record.confirmed_skills || [], company: record.company });
    const finalApp = verified.repaired;

    const keywordCoverage = computeKeywordCoverage({
      jdText: record.description || '',
      jdRequirements: record.requirements || [],
      tailoredResume: {
        summary: finalApp.tailoredSummary,
        skills: finalApp.categorizedSkills,
        experience: finalApp.tailoredExperience
      },
      masterProfile: profile,
      gapAnalysis: record.gap_analysis || null
    });

    const tailoringDiff = generateTailoringDiff({
      masterProfile: profile,
      tailoredResume: {
        summary: finalApp.tailoredSummary,
        skills: finalApp.categorizedSkills,
        experience: finalApp.tailoredExperience
      },
      jobContext: { title: record.title, company: record.company, description: record.description }
    });

    const safeCandidate = (profile.name || 'Candidate').replace(/[^a-zA-Z0-9]/g, '_');
    const safeCompany = (record.company || 'Company').replace(/[^a-zA-Z0-9]/g, '_');
    const ts = Date.now();
    const docxFilename = `${safeCandidate}_Resume_${safeCompany}_${ts}.docx`;
    const pdfFilename = `${safeCandidate}_Resume_${safeCompany}_${ts}.pdf`;
    const pageFormat = resolvePageFormat({ location: record.location }, profile);
    const docxPath = path.join(tailoredDir, docxFilename);
    const pdfPath = path.join(tailoredDir, pdfFilename);
    const docxCoverPath = path.join(tailoredDir, `${safeCandidate}_CoverLetter_${safeCompany}_${ts}.docx`);
    const pdfCoverPath = path.join(tailoredDir, `${safeCandidate}_CoverLetter_${safeCompany}_${ts}.pdf`);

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
    } catch (_) { }

    record.tailored_experience = finalApp.tailoredExperience;
    record.docx_filename = docxFilename;
    record.pdf_filename = pdfFilename;
    record.artifacts_generated = true;
    record.approved_reformulations = approvedReformulations;
    record.approved_deletions = approvedDeletions;
    record.keyword_coverage = keywordCoverage;
    record.tailoring_diff = tailoringDiff;
    record.updated_at = new Date().toISOString();
    fs.writeFileSync(jsonPath, JSON.stringify(record, null, 2), 'utf8');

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
      keywordCoverage,
      tailoringDiff,
      appliedJob: updatedJob
    });
  } catch (err) {
    console.error('build-artifacts error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

router.post('/build-artifacts', (req, res) => handleBuildArtifacts(req.body?.jobId, req.body, res));
router.post('/:id/build-artifacts', (req, res) => handleBuildArtifacts(req.params.id, req.body, res));

// Shared handler for POST /api/jobs/reformulations and POST /api/jobs/:id/reformulations
function handleSaveReformulations(id, body, res) {
  try {
    const { approvedReformulations, approvedDeletions, jobId: bodyJobId } = body || {};
    const targetId = id || bodyJobId;
    const dataDir = getDataDir();
    const cleanId = String(targetId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const jsonPath = path.join(dataDir, 'tailored', cleanId, 'resume.json');

    let updated = {
      approved_reformulations: approvedReformulations || {},
      approved_deletions: approvedDeletions || {}
    };
    if (cleanId && fs.existsSync(jsonPath)) {
      const record = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      if (approvedReformulations !== undefined) record.approved_reformulations = approvedReformulations;
      if (approvedDeletions !== undefined) record.approved_deletions = approvedDeletions;
      fs.writeFileSync(jsonPath, JSON.stringify(record, null, 2), 'utf8');
      updated = record;
    }

    if (targetId && typeof jobsDb.getAppliedJob === 'function') {
      const existing = jobsDb.getAppliedJob(targetId);
      if (existing && typeof jobsDb.saveAppliedJob === 'function') {
        jobsDb.saveAppliedJob({
          ...existing,
          ...(approvedReformulations !== undefined ? { approved_reformulations: approvedReformulations } : {}),
          ...(approvedDeletions !== undefined ? { approved_deletions: approvedDeletions } : {})
        });
      }
    }

    res.json({
      success: true,
      id: targetId,
      approved_reformulations: updated.approved_reformulations || {},
      approved_deletions: updated.approved_deletions || {}
    });
  } catch (err) {
    console.error('POST /api/jobs/reformulations error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
}

router.post('/reformulations', (req, res) => handleSaveReformulations(req.body?.jobId, req.body, res));
router.post('/:id/reformulations', (req, res) => handleSaveReformulations(req.params.id, req.body, res));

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

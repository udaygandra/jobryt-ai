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

    // Recover persisted description/requirements from tailored/resume.json if re-tailoring an older applied_jobs record
    const dataDir = getDataDir();
    const cleanId = String(job.id || jobId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
    const existingTailoredJsonPath = path.join(dataDir, 'tailored', cleanId, 'resume.json');
    if (fs.existsSync(existingTailoredJsonPath)) {
      try {
        const prevJson = JSON.parse(fs.readFileSync(existingTailoredJsonPath, 'utf8'));
        if (!job.description && prevJson.description) job.description = prevJson.description;
        if ((!Array.isArray(job.requirements) || job.requirements.length === 0) && Array.isArray(prevJson.requirements)) {
          job.requirements = prevJson.requirements;
        }
        if ((!Array.isArray(job.key_matched_skills) || job.key_matched_skills.length === 0) && Array.isArray(prevJson.key_matched_skills)) {
          job.key_matched_skills = prevJson.key_matched_skills;
        }
        if ((!Array.isArray(job. key_matched_skills) || job.key_matched_skills.length === 0) && prevJson.gap_analysis) {
          job.key_matched_skills = [
            ...(prevJson.gap_analysis.existing || []),
            ...(prevJson.gap_analysis.supportedByResume || [])
          ];
          job.missing_skills = prevJson.gap_analysis.gap || [];
        }
      } catch (_) {}
    }

    // 1. Auto-enrich job description if truncated/stubbed with strict source-fencing
    await enrichJobRecord(job);

    // 2. Strict Master Profile Immortality Invariant:
    // Master Profile is strictly READ-ONLY. Never mutate master_profile.json!
    const profile = getMasterProfile();

    // 3. Application-Scoped Confirmed Skills Management
    if (!Array.isArray(job.confirmed_skills)) {
      job.confirmed_skills = [];
    }
    if (confirmedSkill && typeof confirmedSkill === 'string') {
      const cleanSkill = confirmedSkill.trim();
      if (cleanSkill && !job.confirmed_skills.includes(cleanSkill)) {
        job.confirmed_skills.push(cleanSkill);
      }
    }
    if (Array.isArray(passedConfirmedSkills)) {
      for (const cs of passedConfirmedSkills) {
        if (cs && typeof cs === 'string') {
          const cleanCs = cs.trim();
          if (cleanCs && !job.confirmed_skills.includes(cleanCs)) {
            job.confirmed_skills.push(cleanCs);
          }
        }
      }
    }

    // Calculate baseline and boosted match scores
    if (!job.baseline_score) {
      job.baseline_score = job.score || job.match_score || 82;
    }
    const confirmedCount = job.confirmed_skills.length;
    const boostPoints = Math.round(confirmedCount * 4.5);
    job.boosted_score = Math.min(98, Math.max(job.baseline_score, job.baseline_score + boostPoints));
    job.boost_delta = Math.max(0, job.boosted_score - job.baseline_score);

    // 4. Draft Tailored Application (Grounded in Master Profile + Confirmed Additions)
    const drafted = await draftTailoredApplication(profile, job, {
      tone,
      skipLlm,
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

    // 6. Verify Factual Grounding (Hard Zero-Fabrication Gate after reviewer edits)
    const verified = verifyFactualGrounding(reviewedApp, profile, {
      confirmed_skills: job.confirmed_skills
    });
    const finalApp = verified.repaired;

    // 7. Tailoring Transparency & Quality Telemetry (Computed on exact finalApp rendered to Word/PDF)
    const combinedJdRequirements = [...new Set([
      ...(Array.isArray(job.requirements) ? job.requirements : []),
      ...(Array.isArray(job.key_matched_skills) ? job.key_matched_skills : []),
      ...(Array.isArray(job.missing_skills) ? job.missing_skills : []),
      ...(Array.isArray(drafted.gapAnalysis?.existing) ? drafted.gapAnalysis.existing : []),
      ...(Array.isArray(drafted.gapAnalysis?.supportedByResume) ? drafted.gapAnalysis.supportedByResume : []),
      ...(Array.isArray(drafted.gapAnalysis?.gap) ? drafted.gapAnalysis.gap : [])
    ].filter(Boolean))];

    const keywordCoverage = computeKeywordCoverage({
      jdText: job.description || job.snippet || '',
      jdRequirements: combinedJdRequirements,
      tailoredResume: {
        summary: finalApp.tailoredSummary,
        skills: finalApp.categorizedSkills,
        experience: finalApp.tailoredExperience
      },
      masterProfile: profile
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
        company: job.company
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

    // Render Cover Letter TXT synchronously and all 4 DOCX/PDF artifacts concurrently in parallel
    renderCoverLetterTxt({
      coverLetterText: finalApp.coverLetter,
      outputPath: txtCoverPath
    });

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

    // Place flat copies in dataDir for direct root access
    try {
      fs.copyFileSync(docxPath, path.join(dataDir, docxFilename));
      fs.copyFileSync(pdfPath, path.join(dataDir, pdfFilename));
    } catch (_) {}

    // Save structured application-scoped resume.json
    const structuredRecord = {
      jobId: job.id,
      company: job.company,
      title: job.title,
      description: job.description || job.snippet || '',
      requirements: job.requirements || [],
      key_matched_skills: job.key_matched_skills || [],
      missing_skills: job.missing_skills || [],
      tailored_role_title: finalApp.targetRole,
      tailored_summary: finalApp.tailoredSummary,
      categorized_skills: finalApp.categorizedSkills,
      tailored_experience: finalApp.tailoredExperience,
      confirmed_skills: job.confirmed_skills,
      baseline_score: job.baseline_score,
      boosted_score: job.boosted_score,
      boost_delta: job.boost_delta,
      cover_letter: finalApp.coverLetter,
      docx_filename: docxFilename,
      pdf_filename: pdfFilename,
      gap_analysis: drafted.gapAnalysis,
      keyword_coverage: keywordCoverage,
      tailoring_diff: tailoringDiff,
      reviewer_audit: reviewerAudit,
      updated_at: new Date().toISOString()
    };
    fs.writeFileSync(jsonPath, JSON.stringify(structuredRecord, null, 2), 'utf8');

    // 8. Update Application Lifecycle Status
    const targetStatus = initialStatus || 'Applied';
    job.status = targetStatus;
    job.docx_filename = docxFilename;
    job.pdf_filename = pdfFilename;
    job.cover_letter = finalApp.coverLetter;
    job.tailored_summary = finalApp.tailoredSummary;
    job.tailored_role_title = finalApp.targetRole;
    job.categorized_skills = finalApp.categorizedSkills;
    job.gap_analysis = drafted.gapAnalysis;
    job.keyword_coverage = keywordCoverage;
    job.tailoring_diff = tailoringDiff;
    job.reviewer_audit = reviewerAudit;
    job.score = job.boosted_score;
    job.match_score = job.boosted_score;

    if (commit !== false) {
      jobsDb.saveAppliedJob(job);
      jobsDb.updateJobStatus(job.id, targetStatus);
    }

    res.json({
      success: true,
      committed: commit !== false,
      appliedJob: job,
      baselineScore: job.baseline_score,
      boostedScore: job.boosted_score,
      boostDelta: job.boost_delta,
      gapAnalysis: drafted.gapAnalysis,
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
      } catch (_) {}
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

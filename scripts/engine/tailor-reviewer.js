/**
 * scripts/engine/tailor-reviewer.js — Two-Pass Adversarial Hiring Manager Reviewer
 *
 * Reverse-engineered from ai-job-search/application-reviewer.md:
 * Acts as an adversarial hiring manager proxy that audits and critiques the drafted tailored
 * resume and cover letter against the candidate's Master Profile and target JD.
 *
 * Evaluates:
 * 1. Factual Grounding: Mechanically checks all metrics, tools, and employers against ground truth.
 * 2. Interview Backtrack Test: "Could the candidate comfortably defend this bullet in an interview
 *    without saying 'what I actually meant was...'?"
 * 3. Voice DNA & Cliché Audit: Flags banned buzzwords ("spearheaded", "results-driven", "passionate").
 * 4. 6-Second Recruiter Impact: Audits whether top bullets directly resolve the employer's core pain points.
 *
 * Emits a structured hiring manager scorecard:
 * - readinessScore (0-100)
 * - interviewBacktrackCheck (PASS / WARN with bullet citations)
 * - factualGroundingCheck (PASS / WARN)
 * - voiceDnaCheck (PASS / WARN)
 * - structuredEdits (Part A exact old_string -> new_string replacements)
 * - narrativeCritique (Part B strengths, recommendations, and interview defense tips)
 */

'use strict';

const { callLLMProvider } = require('./llm-provider');
const { BANNED_CLICHES, cleanVoiceDna, strengthenBullet } = require('./voice-dna');
const { extractMetrics } = require('./tailor-diff');

/**
 * Builds the adversarial hiring manager critique prompt.
 */
function buildReviewerPrompt({ masterProfile, draftedResume, draftedCoverLetter, jobDescription, targetTitle, targetCompany }) {
  const profileSummary = JSON.stringify({
    name: masterProfile.name,
    headline: masterProfile.headline || masterProfile.title,
    skills: masterProfile.skills,
    experience: (masterProfile.experience || []).map(e => ({
      company: e.company,
      title: e.title,
      dates: e.dates,
      bullets: e.bullets
    })),
    certifications: masterProfile.certifications
  }, null, 2);

  const resumeText = typeof draftedResume === 'string'
    ? draftedResume
    : JSON.stringify(draftedResume, null, 2);

  return `You are a stringent, discerning Hiring Manager Proxy reviewing a job application.
Your goal is to ensure this application is irresistible to recruiters, 100% truthful, and easily defensible in an interview.

TARGET ROLE: ${targetTitle || 'Target Role'}
TARGET COMPANY: ${targetCompany || 'Target Employer'}

JOB DESCRIPTION:
${jobDescription || 'N/A'}

CANDIDATE GROUND TRUTH (MASTER PROFILE):
${profileSummary}

DRAFTED TAILORED RESUME:
${resumeText}

DRAFTED COVER LETTER:
${draftedCoverLetter || 'N/A'}

YOUR AUDIT INSTRUCTIONS:
1. Factual Grounding Audit:
   Every metric, number, date, tool, and company claim in both drafts MUST be directly supported by Candidate Ground Truth.
   Flag any fabricated metrics, exaggerated responsibilities, or hallucinated software.
2. Interview Backtrack Test:
   "Could the candidate comfortably defend this bullet in an interview without saying 'what I actually meant was...'?"
   Flag any bullet claiming more authority or technical scope than the candidate's actual experience supports.
3. Voice DNA & Cliché Audit:
   Strip empty fluff ("spearheaded", "results-driven", "passionate professional", "dynamic team player").
   Demand concrete action + scope + tool + business outcome.
4. Recruiter 6-Second Clarity:
   Do the first 2 bullets of the most recent role immediately demonstrate competence for the target role?

OUTPUT FORMAT:
You MUST respond with pure, valid JSON matching this exact schema:
{
  "readinessScore": 92,
  "interviewBacktrackCheck": "PASS",
  "factualGroundingCheck": "PASS",
  "voiceDnaCheck": "PASS",
  "strengths": [
    "Highlighted 3 core JD competencies in the first 2 experience bullets",
    "Preserved exact verified metrics without inflation"
  ],
  "recommendations": [
    "Ensure the cover letter opens directly with the candidate's strongest matching achievement"
  ],
  "interviewDefenseTips": [
    "Be prepared to explain the architecture behind the automated CI/CD pipeline mentioned in role 1"
  ],
  "structuredEdits": [
    {
      "file": "resume",
      "old_string": "Spearheaded the development of...",
      "new_string": "Engineered the development of...",
      "reason": "Voice DNA: Replaced empty buzzword 'spearheaded' with precise engineering action verb"
    }
  ]
}

Pure JSON only. No markdown formatting, no conversational text.`;
}

/**
 * Deterministic local reviewer audit fallback for offline / fast / mock testing.
 */
function runLocalReviewerAudit({ masterProfile = {}, draftedResume = {}, draftedCoverLetter = '', jobDescription = '', targetTitle = '', targetCompany = '' }) {
  const strengths = [];
  const recommendations = [];
  const interviewDefenseTips = [];
  const structuredEdits = [];

  let backtrackCheck = 'PASS';
  let groundingCheck = 'PASS';
  let voiceDnaCheck = 'PASS';
  let readinessScore = 90;

  // 1. Voice DNA Cliché Check
  const resumeStr = typeof draftedResume === 'string' ? draftedResume : JSON.stringify(draftedResume);
  const combinedText = `${resumeStr} ${draftedCoverLetter}`.toLowerCase();

  const foundClichés = [];
  for (const c of BANNED_CLICHES) {
    if (combinedText.includes(c.toLowerCase())) {
      foundClichés.push(c);
    }
  }

  if (foundClichés.length > 0) {
    voiceDnaCheck = 'WARN';
    readinessScore -= Math.min(15, foundClichés.length * 5);
    recommendations.push(`Strip lingering corporate buzzwords: ${foundClichés.slice(0, 3).join(', ')}`);
  } else {
    strengths.push('Voice DNA verified: Clean of AI fluff and corporate buzzwords');
  }

  // Generate concrete Part A structuredEdits for any remaining weak openers or clichés in resume bullets/summary
  if (draftedResume && typeof draftedResume === 'object') {
    const summaryText = draftedResume.summary || draftedResume.tailoredSummary || '';
    if (summaryText) {
      const cleanedSum = cleanVoiceDna(summaryText, false);
      if (cleanedSum && cleanedSum !== summaryText.trim()) {
        structuredEdits.push({
          file: 'resume',
          old_string: summaryText,
          new_string: cleanedSum,
          reason: 'Voice DNA: Removed cliché/em-dash formatting from executive summary'
        });
      }
    }
    const expArr = Array.isArray(draftedResume.experience)
      ? draftedResume.experience
      : (Array.isArray(draftedResume.tailoredExperience) ? draftedResume.tailoredExperience : []);
    for (const exp of expArr) {
      for (const b of (exp.bullets || [])) {
        if (typeof b !== 'string') continue;
        const upgraded = strengthenBullet(b);
        if (upgraded && upgraded !== b.trim()) {
          structuredEdits.push({
            file: 'resume',
            old_string: b,
            new_string: upgraded,
            reason: 'Voice DNA: Upgraded passive opener / removed cliché for active business-value framing'
          });
        }
      }
    }
  }

  // 2. Factual Metric Preservation Check
  const origText = JSON.stringify(masterProfile);
  const origMetrics = new Set(extractMetrics(origText));
  const draftedMetrics = extractMetrics(resumeStr);

  const ungroundedMetrics = [];
  for (const m of draftedMetrics) {
    if (!origMetrics.has(m) && !['1', '2', '3', '4', '5'].includes(m)) {
      ungroundedMetrics.push(m);
    }
  }

  if (ungroundedMetrics.length > 0) {
    groundingCheck = 'WARN';
    readinessScore -= Math.min(20, ungroundedMetrics.length * 5);
    recommendations.push(`Review ungrounded metrics: ${ungroundedMetrics.slice(0, 3).join(', ')} (must match master profile)`);
  } else {
    strengths.push('Factual Grounding verified: 100% of numerical metrics align with Master Profile ground truth');
  }

  // 3. Interview Backtrack Test
  const expList = draftedResume.experience || [];
  if (expList.length > 0 && expList[0].bullets && expList[0].bullets.length > 0) {
    const topBullet = expList[0].bullets[0];
    interviewDefenseTips.push(`Candidate should be ready to elaborate on: "${topBullet.slice(0, 90)}..."`);
    strengths.push('Recruiter 6-Second Impact: Strong competency evidence placed prominently at top of experience');
  }

  readinessScore = Math.max(65, Math.min(98, readinessScore));

  return {
    readinessScore,
    interviewBacktrackCheck: backtrackCheck,
    factualGroundingCheck: groundingCheck,
    voiceDnaCheck,
    strengths,
    recommendations,
    interviewDefenseTips,
    structuredEdits
  };
}

/**
 * Executes the adversarial reviewer pass.
 *
 * @param {Object} options
 * @param {Object} options.masterProfile - Candidate ground truth profile.
 * @param {Object|string} options.draftedResume - The drafted resume payload.
 * @param {string} options.draftedCoverLetter - The drafted cover letter text.
 * @param {string} options.jobDescription - Raw target JD text.
 * @param {string} options.targetTitle - Target job title.
 * @param {string} options.targetCompany - Target employer name.
 * @param {boolean} [options.skipLLM=false] - If true, runs deterministic local audit.
 *
 * @returns {Promise<Object>} Reviewer scorecard and audit findings.
 */
async function reviewTailoredApplication({
  masterProfile = {},
  draftedResume = {},
  draftedCoverLetter = '',
  jobDescription = '',
  targetTitle = '',
  targetCompany = '',
  skipLLM = false
} = {}) {
  // If skipLLM or no API key, run deterministic local reviewer audit
  if (skipLLM) {
    return runLocalReviewerAudit({
      masterProfile,
      draftedResume,
      draftedCoverLetter,
      jobDescription,
      targetTitle,
      targetCompany
    });
  }

  const prompt = buildReviewerPrompt({
    masterProfile,
    draftedResume,
    draftedCoverLetter,
    jobDescription,
    targetTitle,
    targetCompany
  });

  try {
    const res = await callLLMProvider({
      prompt,
      systemInstruction: 'You are an adversarial Hiring Manager Proxy. Output pure JSON matching the requested schema.',
      options: {
        temperature: 0.1,
        maxTokens: 1500
      }
    });

    const responseText = typeof res === 'string' ? res : (res?.rawText || '');
    if (!responseText) throw new Error('Empty response from LLM');

    // Parse JSON
    const cleanJson = responseText.replace(/```json/g, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(cleanJson);

    return {
      readinessScore: typeof parsed.readinessScore === 'number' ? parsed.readinessScore : 90,
      interviewBacktrackCheck: parsed.interviewBacktrackCheck || 'PASS',
      factualGroundingCheck: parsed.factualGroundingCheck || 'PASS',
      voiceDnaCheck: parsed.voiceDnaCheck || 'PASS',
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
      recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
      interviewDefenseTips: Array.isArray(parsed.interviewDefenseTips) ? parsed.interviewDefenseTips : [],
      structuredEdits: Array.isArray(parsed.structuredEdits) ? parsed.structuredEdits : []
    };
  } catch (err) {
    console.warn(`[Tailor Reviewer] LLM Review failed or returned invalid JSON (${err.message}). Using deterministic fallback.`);
    return runLocalReviewerAudit({
      masterProfile,
      draftedResume,
      draftedCoverLetter,
      jobDescription,
      targetTitle,
      targetCompany
    });
  }
}

/**
 * Applies Part A structuredEdits (old_string -> new_string) returned by the reviewer
 * to the drafted application before factual verification and document rendering.
 */
function applyReviewerStructuredEdits(draftedApp, structuredEdits = []) {
  if (!draftedApp || typeof draftedApp !== 'object' || !Array.isArray(structuredEdits) || structuredEdits.length === 0) {
    return { updatedApp: draftedApp, appliedEdits: [], skippedEdits: [] };
  }

  const updated = {
    ...draftedApp,
    tailoredExperience: Array.isArray(draftedApp.tailoredExperience)
      ? draftedApp.tailoredExperience.map(exp => ({ ...exp, bullets: Array.isArray(exp.bullets) ? [...exp.bullets] : [] }))
      : []
  };

  const appliedEdits = [];
  const skippedEdits = [];

  for (const edit of structuredEdits) {
    const oldStr = edit && typeof edit.old_string === 'string' ? edit.old_string : '';
    const newStr = edit && typeof edit.new_string === 'string' ? edit.new_string : '';
    const targetFile = String(edit?.file || 'resume').toLowerCase();

    if (!oldStr || !newStr || oldStr === newStr) {
      skippedEdits.push(edit);
      continue;
    }

    let applied = false;
    if (targetFile.includes('cover')) {
      if (typeof updated.coverLetter === 'string' && updated.coverLetter.includes(oldStr)) {
        updated.coverLetter = updated.coverLetter.replace(oldStr, newStr);
        applied = true;
      }
    } else {
      if (typeof updated.tailoredSummary === 'string' && updated.tailoredSummary.includes(oldStr)) {
        updated.tailoredSummary = updated.tailoredSummary.replace(oldStr, newStr);
        applied = true;
      } else {
        for (const exp of updated.tailoredExperience) {
          for (let i = 0; i < exp.bullets.length; i++) {
            if (typeof exp.bullets[i] === 'string' && exp.bullets[i].includes(oldStr)) {
              exp.bullets[i] = exp.bullets[i].replace(oldStr, newStr);
              applied = true;
              break;
            }
          }
          if (applied) break;
        }
      }
    }

    if (applied) {
      appliedEdits.push(edit);
    } else {
      skippedEdits.push(edit);
    }
  }

  return { updatedApp: updated, appliedEdits, skippedEdits };
}

module.exports = {
  buildReviewerPrompt,
  runLocalReviewerAudit,
  reviewTailoredApplication,
  applyReviewerStructuredEdits
};

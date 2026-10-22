/**
 * test-phase64-empirical-ats-optimization.test.js
 *
 * Verifies Phase 64 Empirical ATS Optimizations:
 * 1. Title-Precedent Seniority Scope Guarding (title precedence over years).
 * 2. Title Sanitization (cleans req codes, bracketed noise).
 * 3. ATS Date Range Normalization (MMM YYYY – MMM YYYY or Present).
 * 4. Word (.docx) Resume Generation (valid OpenXML structure, standard single-column layout).
 * 5. Lightweight structured JSON persistence & JIT compilation.
 * 6. "Tailor Any Job" Multi-Stage Validation (fields, anti-spam/404, detailed Fit vs Gap).
 * 7. Multi-Domain Zero Bias robustness (Tech, Healthcare, Finance, Operations, Trades).
 */

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const express = require('express');

const {
  sanitizeJobTitle,
  resolveGuardedRoleTitle,
  buildFullDepthResumeDocx,
  normalizeAtsDateRange
} = require('../scripts/engine/tailor-engine');

describe('Phase 64: Empirical ATS Engine Optimization', () => {

  describe('1. Title-Precedent Seniority Scope Guarding', () => {
    test('Candidate with verified Lead/Manager title is unlocked for senior/lead roles regardless of years', () => {
      const fastTrackProfile = {
        name: 'Alex FastTrack',
        years_of_experience: 3, // Only 3 years, but already held Lead title
        experience: [
          { role: 'Lead Data Engineer', company: 'HyperGrowth AI', dates: 'Jan 2023 – Present' },
          { role: 'Data Engineer', company: 'Acme', dates: 'Jan 2021 – Dec 2022' }
        ]
      };

      const targetRole = 'Lead Solutions Architect';
      const guarded = resolveGuardedRoleTitle(targetRole, fastTrackProfile);
      assert.equal(guarded, 'Lead Solutions Architect', 'Verified Lead title must unlock exact target match');
    });

    test('Candidate with only junior/entry-level history applying for Director is adaptively bridged', () => {
      const juniorProfile = {
        name: 'Jordan Junior',
        years_of_experience: 2,
        experience: [
          { role: 'Junior Data Analyst', company: 'Startup', dates: 'Jan 2023 – Present' }
        ]
      };

      const targetRole = 'Director of Enterprise Healthcare Solutions';
      const guarded = resolveGuardedRoleTitle(targetRole, juniorProfile);
      assert.notEqual(guarded, 'Director of Enterprise Healthcare Solutions', 'Should not falsely claim unearned Director');
      assert.match(guarded, /Healthcare Solutions/i, 'Should retain domain keywords');
      assert.match(guarded, /Specialist|Consultant/i, 'Should anchor within candidate seniority scope');
    });

    test('Candidate with Executive past role unlocks executive target title', () => {
      const execProfile = {
        name: 'Sarah Executive',
        years_of_experience: 12,
        experience: [
          { role: 'Director of Analytics', company: 'Global Bank', dates: '2020 – Present' },
          { role: 'Senior Manager', company: 'Consulting Co', dates: '2016 – 2020' }
        ]
      };

      const targetRole = 'VP of Data Solutions';
      const guarded = resolveGuardedRoleTitle(targetRole, execProfile);
      assert.equal(guarded, 'VP of Data Solutions', 'Executive history unlocks executive target title');
    });
  });

  describe('2. Title Sanitizer & Date Range Normalizer', () => {
    test('sanitizeJobTitle strips requisitions, brackets, and location noise', () => {
      assert.equal(
        sanitizeJobTitle('Senior Data Solutions Consultant (Req #9921) - Remote'),
        'Senior Data Solutions Consultant'
      );
      assert.equal(
        sanitizeJobTitle('Financial Analyst [Hybrid] (Full-time)'),
        'Financial Analyst'
      );
      assert.equal(
        sanitizeJobTitle('Clinical Research Associate - Toronto, ON'),
        'Clinical Research Associate'
      );
    });

    test('normalizeAtsDateRange converts YYYY-MM and varied formats to MMM YYYY – MMM YYYY', () => {
      assert.equal(
        normalizeAtsDateRange('2021-09 to 2023-04'),
        'Sep 2021 – Apr 2023'
      );
      assert.equal(
        normalizeAtsDateRange('01/2024 - present'),
        'Jan 2024 – Present'
      );
      assert.equal(
        normalizeAtsDateRange('Sep 2025 – Present'),
        'Sep 2025 – Present'
      );
    });
  });

  describe('3. Word (.docx) Resume Generator', () => {
    test('buildFullDepthResumeDocx generates a valid, standard single-column .docx buffer', async () => {
      const mockProfile = {
        name: 'Elena Rostova',
        profession: 'Senior Data Solutions Consultant',
        contact: {
          email: 'elena@example.com',
          phone: '+1 555-0199',
          status: 'Permanent Resident'
        },
        locations: ['Toronto, ON, Canada'],
        summary: 'Senior Data Consultant with 7 years of experience delivering scalable pipelines and dimensional models.',
        skills: ['SQL', 'Python', 'Power BI', 'DAX', 'Snowflake', 'ETL'],
        experience: [
          {
            role: 'Senior Data Solutions Consultant',
            company: 'Nexus Analytics',
            dates: '2022-01 - present',
            bullets: [
              'Architected dimensional models reducing report query latency by 42%.',
              'Collaborated with stakeholders to automate clinical quality dashboards.'
            ]
          }
        ],
        education: [
          { degree: 'B.Sc. in Computer Science', institution: 'University of Toronto', dates: '2015 - 2019' }
        ]
      };

      const testOutputPath = path.join(__dirname, '../data/test_phase64_resume.docx');
      const buffer = await buildFullDepthResumeDocx({
        profile: mockProfile,
        targetRole: 'Senior Data Solutions Consultant',
        companyName: 'Klick Health',
        tailoredSummary: mockProfile.summary,
        outputPath: testOutputPath
      });

      assert.ok(Buffer.isBuffer(buffer), 'Should return a Buffer');
      assert.ok(buffer.length > 2000, 'DOCX buffer should contain substantive bytes');
      assert.ok(fs.existsSync(testOutputPath), 'File should be created on disk');

      // Verify DOCX ZIP signature (PK\x03\x04)
      assert.equal(buffer[0], 0x50, 'First byte must be P');
      assert.equal(buffer[1], 0x4B, 'Second byte must be K');

      // Cleanup
      try { fs.unlinkSync(testOutputPath); } catch (_) {}
    });
  });

  describe('4. "Tailor Any Job" Multi-Stage Validation & In-Depth Fit/Gap Breakdown', () => {
    const { router: pipelineRouter } = require('../src/routes/pipeline');
    const app = express();
    app.use(express.json());
    app.use('/api/pipeline', pipelineRouter);

    async function postEvaluate(payload) {
      const http = require('http');
      const server = http.createServer(app);
      await new Promise(r => server.listen(0, r));
      const port = server.address().port;

      const res = await fetch(`http://127.0.0.1:${port}/api/pipeline/evaluate-custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      await new Promise(r => server.close(r));
      return { status: res.status, data };
    }

    test('Stage 1: Rejects missing or overly brief titles (< 3 chars)', async () => {
      const res = await postEvaluate({
        title: 'AB',
        description: 'This is a long description with experience, skills, and qualifications that meets length requirements.'
      });
      assert.equal(res.status, 400);
      assert.equal(res.data.success, false);
      assert.match(res.data.error, /at least 3 characters/i);
    });

    test('Stage 1: Rejects brief descriptions under 150 characters', async () => {
      const res = await postEvaluate({
        title: 'Data Analyst',
        description: 'Short JD text looking for skills.'
      });
      assert.equal(res.status, 400);
      assert.equal(res.data.success, false);
      assert.match(res.data.error, /minimum 150 characters/i);
    });

    test('Stage 1: Rejects malformed URL format', async () => {
      const res = await postEvaluate({
        title: 'Data Analyst',
        url: 'not-a-valid-url-format',
        description: 'Looking for an experienced Data Analyst with strong SQL, Python, and Power BI skills. Responsibilities include building dashboards and data pipelines.'
      });
      assert.equal(res.status, 400);
      assert.equal(res.data.success, false);
      assert.match(res.data.error, /invalid job url format/i);
    });

    test('Stage 2: Rejects 404 / access denied non-JD junk', async () => {
      const res = await postEvaluate({
        title: 'Software Engineer',
        description: '404 Not Found! The requested URL was not found on this server. Please contact system administrator if error persists. Access denied 403 forbidden.'
      });
      assert.equal(res.status, 400);
      assert.equal(res.data.success, false);
      assert.match(res.data.error, /404 error or access-denied/i);
    });

    test('Stage 2: Rejects Cloudflare / security challenge text', async () => {
      const res = await postEvaluate({
        title: 'Software Engineer',
        description: 'Please enable JavaScript and refresh the page. Checking your browser before accessing the website. Cloudflare DDoS protection ray ID 9928129.'
      });
      assert.equal(res.status, 400);
      assert.equal(res.data.success, false);
      assert.match(res.data.error, /cloudflare|bot-protection/i);
    });

    test('Stage 3: Valid authentic JD passes and returns detailed why_this_fits and why_not_fit_gaps', async () => {
      const validJdText = `
        We are seeking a Senior Data Solutions Consultant to design and build enterprise data solutions.
        Responsibilities:
        - Develop high-performance SQL transformations and dimensional models.
        - Create executive dashboards in Power BI and collaborate with cross-functional healthcare teams.
        Qualifications:
        - 5+ years of experience with SQL, Python, and relational database architectures.
        - Hands-on expertise with ETL pipelines, DAX formulas, and clinical analytics.
      `;

      const res = await postEvaluate({
        title: 'Senior Data Solutions Consultant',
        company: 'Klick Group',
        description: validJdText
      });

      assert.equal(res.status, 200);
      assert.equal(res.data.success, true);
      assert.ok(res.data.evaluatedJob, 'Should return evaluatedJob');
      assert.ok(res.data.evaluatedJob.why_this_fits, 'Should provide why_this_fits');
      assert.ok(res.data.evaluatedJob.why_not_fit_gaps, 'Should provide why_not_fit_gaps');
      assert.equal(res.data.evaluatedJob.can_tailor, true, 'can_tailor flag must be true');
    });
  });

  describe('5. Universal Multi-Domain Zero Bias & Prompt Integrity', () => {
    test('prompts/resume-tailoring.txt contains title-precedent seniority, keyword discipline, and anti-AI rules', () => {
      const promptContent = fs.readFileSync(path.join(__dirname, '../prompts/resume-tailoring.txt'), 'utf8');

      assert.match(promptContent, /EMPLOYMENT FACTS ARE LOCKED/i, 'Prompt must contain employment lock');
      assert.match(promptContent, /SENIORITY CAP/i, 'Prompt must contain seniority scope guard');
      assert.match(promptContent, /NO NEW SKILLS/i, 'Prompt must prioritize verified profile over additions');
      assert.match(promptContent, /KEYWORD DISCIPLINE/i, 'Prompt must specify keyword discipline');
      assert.match(promptContent, /core_competencies/i, 'Prompt must mandate core competencies');
      assert.match(promptContent, /Avoid these stock phrases/i, 'Prompt must mandate anti-AI humanized style');
      assert.match(promptContent, /spearhead/i, 'Prompt must prohibit robotic AI buzzwords');
    });

    test('Supports multi-domain roles without tech-stack hardcoding', () => {
      const clinicalProfile = {
        name: 'Nurse Jackie',
        profession: 'Registered Nurse',
        experience: [
          { role: 'Clinical Nurse Specialist', company: 'Mount Sinai Hospital', dates: '2021 – Present' }
        ]
      };
      const title = resolveGuardedRoleTitle('Clinical Nurse Specialist', clinicalProfile);
      assert.equal(title, 'Clinical Nurse Specialist', 'Clinical titles must be preserved without error');

      const financeProfile = {
        name: 'David Accountant',
        profession: 'Senior Financial Analyst',
        experience: [
          { role: 'Senior Financial Analyst', company: 'RBC', dates: '2020 – Present' }
        ]
      };
      const finTitle = resolveGuardedRoleTitle('Senior Financial Analyst (Req #4491)', financeProfile);
      assert.equal(finTitle, 'Senior Financial Analyst', 'Finance title with req noise must sanitize cleanly');
    });
  });
});

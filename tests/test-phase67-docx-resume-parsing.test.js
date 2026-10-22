/**
 * test-phase67-docx-resume-parsing.test.js
 * Comprehensive integration tests for Word (.docx) document resume parsing,
 * multi-layer raw text extraction, Master Profile ingestion, and strict validation.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { Document, Packer, Paragraph, TextRun } = require('docx');

const {
  extractDocxText,
  extractOpenXmlDocxText,
  extractTextFromFile,
  extractResumeLocallyFromText
} = require('../scripts/engine/local-resume-extractor');
const { parseResume } = require('../scripts/engine/resume-to-profile');
const { validateResumeDocument } = require('../scripts/engine/resume-validator');
const { router: profileRouter } = require('../src/routes/profile');

// Helper to generate a binary DOCX buffer from an array of text paragraphs
async function createDocxBuffer(paragraphs) {
  const doc = new Document({
    sections: [
      {
        children: paragraphs.map(text =>
          new Paragraph({
            children: [new TextRun(text)]
          })
        )
      }
    ]
  });
  return await Packer.toBuffer(doc);
}

test('Phase 67: Word (.docx) Resume Ingestion & Parsing Engine', async (t) => {
  const testDir = path.join(__dirname, 'fixtures', 'phase67_docx_test');
  if (!fs.existsSync(testDir)) {
    fs.mkdirSync(testDir, { recursive: true });
  }

  // ── Prepare Fixtures ────────────────────────────────────────────────────────
  const engineerResumeLines = [
    'DAVID MILLER',
    'Senior Software Engineer',
    'Email: david.miller@example.com | Phone: (555) 234-5678 | Location: Chicago, IL, USA | LinkedIn: https://linkedin.com/in/david-miller',
    '',
    'PROFESSIONAL SUMMARY',
    'Senior Software Engineer with around 7 years of experience building scalable backend microservices, distributed systems, and cloud APIs. Proven track record delivering robust Go, TypeScript, and Python services with high availability.',
    '',
    'CORE COMPETENCIES & SKILLS',
    'Programming & Backend: Go, TypeScript, Node.js, Python, Java, REST APIs, gRPC',
    'Cloud & Infrastructure: AWS, Docker, Kubernetes, Terraform, Redis, PostgreSQL, Kafka',
    'Practices & Tooling: CI/CD, Git, Microservices, Agile, System Design',
    '',
    'PROFESSIONAL EXPERIENCE',
    'Senior Software Engineer - FinTech Innovations | Jan 2021 - Present',
    '• Architected high-throughput transaction processing microservices in Go and PostgreSQL, reducing query latency by 35%.',
    '• Designed distributed event-driven pub/sub pipelines using Kafka and AWS handling over 100M events per day.',
    '• Mentored 4 junior software engineers and led sprint planning and code quality reviews across the engineering team.',
    '',
    'Software Engineer - DataStack LLC | Mar 2017 - Dec 2020',
    '• Developed customer-facing RESTful APIs with Node.js and TypeScript serving 2M monthly active users.',
    '• Implemented Dockerized container workflows and automated CI/CD testing pipelines reducing deployment downtime.',
    '• Optimized database indexing and cached hot data in Redis to handle holiday traffic spikes with zero downtime.',
    '',
    'EDUCATION & CERTIFICATIONS',
    'B.S. in Computer Science - University of Illinois | 2017',
    'AWS Certified Solutions Architect - Amazon | 2022'
  ];

  const coverLetterLines = [
    'David Miller',
    'Chicago, IL | david.miller@example.com',
    'October 2026',
    '',
    'Dear Hiring Manager,',
    'I am writing to express my enthusiastic interest in the Software Engineer role at your company. Please accept this letter as my application for the position.',
    'Throughout my career, I have demonstrated strong dedication and technical leadership.',
    'Thank you for your time and consideration. I look forward to hearing from you.',
    '',
    'Sincerely,',
    'David Miller'
  ];

  const jobDescriptionLines = [
    'Staff Backend Engineer - Distributed Systems',
    'FinTech Innovations - Chicago, IL',
    '',
    'About the role:',
    'We are seeking an experienced Staff Backend Engineer to design mission-critical infrastructure.',
    '',
    'What you will do:',
    '• Architect high-throughput distributed systems in Go and AWS.',
    '• Lead core infrastructure projects across multiple teams.',
    '',
    'What we offer:',
    '• Competitive salary and comprehensive benefits.',
    '• Equal Opportunity Employer.',
    '',
    'Apply now by submitting your application to jobs@fintechinnovations.com or job requisition #99214.'
  ];

  const invoiceLines = [
    'INVOICE #INV-2026-8812',
    'Issued: Oct 2026',
    'Billed To: Acquisitive Corp',
    'Services Rendered: Cloud Infrastructure Migration Consulting',
    'Total Amount Due: $14,500.00',
    'Payment Terms: Net 30'
  ];

  const engineerDocxBuf = await createDocxBuffer(engineerResumeLines);
  const coverLetterDocxBuf = await createDocxBuffer(coverLetterLines);
  const jobDescriptionDocxBuf = await createDocxBuffer(jobDescriptionLines);
  const invoiceDocxBuf = await createDocxBuffer(invoiceLines);

  const engineerDocxPath = path.join(testDir, 'David_Miller_Resume.docx');
  const coverLetterDocxPath = path.join(testDir, 'cover_letter.docx');
  const jobDescriptionDocxPath = path.join(testDir, 'job_description.docx');
  const invoiceDocxPath = path.join(testDir, 'invoice_8812.docx');

  fs.writeFileSync(engineerDocxPath, engineerDocxBuf);
  fs.writeFileSync(coverLetterDocxPath, coverLetterDocxBuf);
  fs.writeFileSync(jobDescriptionDocxPath, jobDescriptionDocxBuf);
  fs.writeFileSync(invoiceDocxPath, invoiceDocxBuf);

  // ── Setup Ephemeral Express Server for Route Testing ────────────────────────
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/profile', profileRouter);

  let server;
  let serverUrl;
  await new Promise((resolve) => {
    server = http.createServer(app).listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      serverUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });

  t.after(() => {
    if (server) server.close();
    try {
      if (fs.existsSync(engineerDocxPath)) fs.unlinkSync(engineerDocxPath);
      if (fs.existsSync(coverLetterDocxPath)) fs.unlinkSync(coverLetterDocxPath);
      if (fs.existsSync(jobDescriptionDocxPath)) fs.unlinkSync(jobDescriptionDocxPath);
      if (fs.existsSync(invoiceDocxPath)) fs.unlinkSync(invoiceDocxPath);
      if (fs.existsSync(testDir)) fs.rmdirSync(testDir);
    } catch (_) {}
  });

  // ── Subtest 1: Unified Document Text Extraction (`extractDocxText` & `extractTextFromFile`)
  await t.test('1. extractDocxText and extractTextFromFile correctly extract text from .docx', async () => {
    const rawText = await extractDocxText(engineerDocxPath);
    assert.ok(rawText && rawText.length > 300, `Expected extracted text length > 300, got ${rawText?.length}`);
    assert.ok(rawText.includes('DAVID MILLER'), 'Extracted text must contain candidate name');
    assert.ok(rawText.includes('Senior Software Engineer'), 'Extracted text must contain title');
    assert.ok(rawText.includes('david.miller@example.com'), 'Extracted text must contain email');
    assert.ok(rawText.includes('FinTech Innovations'), 'Extracted text must contain employer');
    assert.ok(rawText.includes('Kafka'), 'Extracted text must contain skills');

    // Verify extractTextFromFile transparently handles .docx path
    const fileExtracted = await extractTextFromFile(engineerDocxPath);
    assert.equal(fileExtracted.trim(), rawText.trim(), 'extractTextFromFile must match extractDocxText');

    // Verify OpenXML fallback extractor directly
    const openXmlText = extractOpenXmlDocxText(engineerDocxBuf);
    assert.ok(openXmlText && openXmlText.length > 200, 'extractOpenXmlDocxText must extract text from buffer');
    assert.ok(openXmlText.includes('DAVID MILLER'), 'OpenXML text must contain candidate name');
  });

  // ── Subtest 2: High-Fidelity Local Resume Extraction (`extractResumeLocallyFromText`)
  await t.test('2. extractResumeLocallyFromText parses complete Master Profile from docx text', async () => {
    const rawText = await extractTextFromFile(engineerDocxPath);
    const profile = extractResumeLocallyFromText(rawText);

    assert.ok(profile, 'Extracted profile should not be null');
    assert.equal(profile.name, 'DAVID MILLER');
    assert.equal(profile.contact.email, 'david.miller@example.com');
    assert.ok(profile.contact.location.includes('Chicago, IL'), `Location should include Chicago, got ${profile.contact.location}`);
    assert.equal(profile.years_of_experience, 7);

    // Roles and Experience
    assert.ok(Array.isArray(profile.experience) && profile.experience.length === 2, `Expected 2 experience roles, got ${profile.experience?.length}`);
    const job1 = profile.experience[0];
    assert.equal(job1.role, 'Senior Software Engineer');
    assert.equal(job1.company, 'FinTech Innovations');
    assert.equal(job1.dates, 'Jan 2021 - Present');
    assert.ok(job1.bullets.length >= 2, `Expected >= 2 bullets for job 1, got ${job1.bullets.length}`);

    const job2 = profile.experience[1];
    assert.equal(job2.role, 'Software Engineer');
    assert.equal(job2.company, 'DataStack LLC');
    assert.equal(job2.dates, 'Mar 2017 - Dec 2020');
    assert.ok(job2.bullets.length >= 2, `Expected >= 2 bullets for job 2, got ${job2.bullets.length}`);

    // Skills
    assert.ok(Array.isArray(profile.skills) && profile.skills.length >= 8, `Expected >= 8 skills, got ${profile.skills?.length}`);
    assert.ok(profile.skills.includes('Go'));
    assert.ok(profile.skills.includes('TypeScript'));
    assert.ok(profile.skills.includes('AWS'));
    assert.ok(profile.skills.includes('Docker'));
    assert.ok(profile.skills.includes('Kubernetes'));

    // Education & Certifications
    assert.ok(Array.isArray(profile.education) && profile.education.length >= 1, 'Expected education entry');
    assert.ok(profile.education[0].degree.includes('Computer Science'));
    assert.ok(profile.education[0].institution.includes('University of Illinois'));
  });

  // ── Subtest 3: Resume Validation on DOCX Documents (`validateResumeDocument`)
  await t.test('3. validateResumeDocument validates valid DOCX resume and rejects non-resumes', async () => {
    const resumeText = await extractTextFromFile(engineerDocxPath);
    const parsedResume = extractResumeLocallyFromText(resumeText);
    const validResult = validateResumeDocument(parsedResume, resumeText, 'David_Miller_Resume.docx');
    assert.equal(validResult.isValid, true, 'Valid docx resume must pass validation');

    // Cover letter rejection
    const clText = await extractTextFromFile(coverLetterDocxPath);
    const clResult = validateResumeDocument(null, clText, 'cover_letter.docx');
    assert.equal(clResult.isValid, false);
    assert.equal(clResult.reason, 'cover_letter');

    // Job description rejection
    const jdText = await extractTextFromFile(jobDescriptionDocxPath);
    const jdResult = validateResumeDocument(null, jdText, 'job_description.docx');
    assert.equal(jdResult.isValid, false);
    assert.equal(jdResult.reason, 'job_description');

    // Invoice rejection
    const invText = await extractTextFromFile(invoiceDocxPath);
    const invResult = validateResumeDocument(null, invText, 'invoice_8812.docx');
    assert.equal(invResult.isValid, false);
    assert.equal(invResult.reason, 'non_resume');
  });

  // ── Subtest 4: POST /api/profile/upload-resume with DOCX Upload
  await t.test('4. POST /api/profile/upload-resume handles base64 DOCX successfully', async () => {
    const response = await fetch(`${serverUrl}/api/profile/upload-resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'David_Miller_Resume.docx',
        fileBase64: engineerDocxBuf.toString('base64')
      })
    });

    assert.equal(response.status, 200, `Expected HTTP 200, got ${response.status}`);
    const data = await response.json();
    assert.equal(data.success, true);
    assert.ok(data.profile, 'Response must return updated profile');
    assert.equal(data.profile.name, 'DAVID MILLER');
    assert.ok(data.profile.experience && data.profile.experience.length >= 2);
    assert.ok(Array.isArray(data.profile.target_titles) && data.profile.target_titles.length >= 4);
    assert.equal(data.profile.country_code, 'US');
  });

  // ── Subtest 5: POST /api/profile/upload-resume Rejects Non-Resume DOCX with HTTP 422
  await t.test('5. POST /api/profile/upload-resume rejects Cover Letter and Job Description DOCX with 422', async () => {
    // Cover Letter DOCX
    const clRes = await fetch(`${serverUrl}/api/profile/upload-resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'cover_letter.docx',
        fileBase64: coverLetterDocxBuf.toString('base64')
      })
    });
    assert.equal(clRes.status, 422, 'Cover letter docx must be rejected with HTTP 422');
    const clData = await clRes.json();
    assert.equal(clData.success, false);
    assert.equal(clData.reason, 'cover_letter');

    // Job Posting DOCX
    const jdRes = await fetch(`${serverUrl}/api/profile/upload-resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: 'job_description.docx',
        fileBase64: jobDescriptionDocxBuf.toString('base64')
      })
    });
    assert.equal(jdRes.status, 422, 'Job description docx must be rejected with HTTP 422');
    const jdData = await jdRes.json();
    assert.equal(jdData.success, false);
    assert.equal(jdData.reason, 'job_description');
  });

  // ── Subtest 6: Downstream Tailoring Compatibility
  await t.test('6. Ingested DOCX profile integrates seamlessly with tailoring engine', async () => {
    const rawText = await extractTextFromFile(engineerDocxPath);
    const profile = extractResumeLocallyFromText(rawText);

    const { tailorJobApplication } = require('../scripts/engine/tailor-engine');
    const targetJob = {
      id: 'job-p67-docx-test',
      title: 'Senior Software Engineer',
      company: 'FinTech Cloud Inc',
      location: 'Chicago, IL',
      description: 'Looking for a Senior Software Engineer with Go, AWS, Docker, Kubernetes, and Kafka experience to build microservices.'
    };

    const tailored = await tailorJobApplication(targetJob, profile, { dryRun: true });
    assert.ok(tailored, 'Tailoring result should exist');
    assert.ok(tailored.tailored_summary, 'Tailored summary should exist');
    assert.ok(Array.isArray(tailored.tailored_experience), 'Tailored experience should exist');
    assert.equal(tailored.tailored_experience[0].role, 'Senior Software Engineer');
    assert.equal(tailored.tailored_experience[0].company, 'FinTech Innovations');
    assert.ok(tailored.cover_letter, 'Cover letter should exist');
    assert.ok(Array.isArray(tailored.core_competencies), 'Core competencies should exist');
    assert.ok(tailored.docx_path && fs.existsSync(tailored.docx_path), 'Tailored docx artifact should exist');
    assert.ok(tailored.pdf_path && fs.existsSync(tailored.pdf_path), 'Tailored pdf artifact should exist');
  });
});

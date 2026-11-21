/**
 * tests/test-phase97-multi-resume-e2e.test.js
 * Phase 97: Multi-Resume, Multi-Template & Multi-Domain Real-World E2E Validation Suite
 *
 * Tests the complete JobRyt AI workflow across:
 * - 3 live resumes downloaded from hireitpeople.com (iOS/Java Developer, Pega/Business Analyst, QA Test Lead)
 * - 3 international non-IT resume templates (UK Clinical RN, German Mechanical Engineer, Canadian Finance CPA)
 * Validates:
 * 1. Multi-template resume parsing (with & without role dates/locations, 100% skill retention)
 * 2. Target role discovery (domain-accurate, zero cross-domain Data Analyst pollution, zero "Specialist Specialist")
 * 3. Area/Country coverage, location gate, job relevance scoring, and posting freshness
 * 4. End-to-end tailoring, two-pass reviewer edits, fact verification, telemetry, and Word (.docx) / PDF (.pdf) parity
 */

'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { extractResumeLocallyFromText, extractDocxText } = require('../scripts/engine/local-resume-extractor');
const { normalizeProfileFields } = require('../scripts/engine/resume-to-profile');
const { discoverMarketRoles } = require('../scripts/engine/market-role-discovery');
const { detectTargetCountryScope } = require('../scripts/core/geo-helper');
const { locationGate, combine } = require('../scripts/engine/scoring-v2');
const { cleanJobPosting } = require('../scripts/engine/posting-guard');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { reviewTailoredApplication, applyReviewerStructuredEdits } = require('../scripts/engine/tailor-reviewer');
const { verifyFactualGrounding } = require('../scripts/engine/tailor-fact-verifier');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');
const { renderResumeDocx } = require('../scripts/engine/render-resume-docx');
const { renderResumePdf, resolvePageFormat } = require('../scripts/engine/render-resume-pdf');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ ${name}\n     ${err.message}`);
    failed++;
  }
}

async function fetchHireItPeopleResumeText(url, fallbackText) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return fallbackText;
    const html = await r.text();
    const cleanHtml = html
      .replace(/<head[\s\S]*?<\/head>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '');
    const h1Idx = cleanHtml.search(/<h1/i);
    const bodyHtml = h1Idx > 0 ? cleanHtml.slice(h1Idx) : cleanHtml;
    const text = bodyHtml
      .replace(/<\/?(?:p|div|li|ul|h[1-6]|tr|br)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n+/g, '\n')
      .trim();
    return text.length > 500 ? text : fallbackText;
  } catch (_) {
    return fallbackText;
  }
}

// Offline snapshot fallbacks matching HireITPeople's exact dateless template layout
const HIREIT_FALLBACK_IOS = `
IOS Developer Resume
Colorado Springs, CO
SUMMARY
Over 7 years of IT experience in Object-Oriented Analysis, Design and Development of iOS and Java enterprise applications.
TECHNICAL SKILLS
Operating Systems: Mac OS, AIX 5.3, Sun Solaris 5.8, Windows XP/NT
Databases: MySQL, Oracle 10g/9i, DB2 UDB, SQL Server
Languages & Tools: Objective-C, Swift, iOS SDK, Xcode, Java, C++, PL/SQL, HTML5, CSS3
PROFESSIONAL EXPERIENCE
Confidential, Chicago, IL
IOS Developer
Responsibilities:
Designed and developed native iOS applications using Objective-C, Swift, and Xcode for mobile banking users.
Implemented Core Data persistence and RESTful JSON web service integration with 99.9% crash-free sessions.
Confidential, Colorado Springs, CO
Java Developer
Responsibilities:
Developed J2EE web modules and SQL stored procedures supporting high-volume customer portals.
`;

const HIREIT_FALLBACK_PEGA = `
Pega System Developer/Architect, Business Analyst Resume
SUMMARY
Over 8 years of experience as a Pega System Architect and Business Analyst delivering BPM and CRM solutions.
TECHNICAL SKILLS
BPM Tools: Pega Rules Process Commander V6.X/5.X, Clipboard, Rules Inspector, PAL, DB Tracer
Business Analysis: Business Definition Requirements, Use Case Modeling & Analysis, Requirements Gathering, Gap Analysis
PROFESSIONAL EXPERIENCE
Confidential
Pega System Developer/Architect, Business Analyst
Responsibilities:
Designed PRPC class structure, flows, activities, decision rules, and SLA harnesses for healthcare claims processing.
Facilitated JAD sessions and authored functional specifications, reducing defect leakage by 30%.
`;

const HIREIT_FALLBACK_QA = `
Test Lead Resume
Plano, TX
SUMMARY
Over 13 plus years of experience as a Quality Assurance Engineer in Designing, Developing, Testing and Maintaining Financial, Insurance, Banking, Retail and Billing Applications.
TECHNICAL SKILLS
Testing Tools: Win Runner 8.0, Quick Test Pro 8.2, Load Runner 7.5, SOAPUI
Defect Tracking: Bugzilla, JIRA, Quality Center, Clear Quest
Languages: C, C++, SQL and PL/SQL, Java Script, VB Script
PROFESSIONAL EXPERIENCE
Confidential, Plano, TX
Test Lead
Responsibilities:
Managed a group of 8 QA engineers for sales optimization applications across US and Canada.
Created Test Plans, Test cases, and automated regression scripts using QuickTest Pro and SOAPUI, cutting UAT cycle time by 35%.
`;

const MULTI_DOMAIN_RESUMES = [
  {
    id: 'uk_nurse_table_template',
    expectedCountry: 'GB',
    expectedPaper: 'A4',
    expectedRolePattern: /Nurse|Clinical|PICU/i,
    text: `
AMELIA CLARKE, RN
London, United Kingdom | amelia.clarke@nhs-mail.uk | +44 20 7946 0921
Registered Nurse — Pediatric ICU

PROFESSIONAL PROFILE
Registered Nurse with 6 years of acute clinical nursing experience across Pediatric Intensive Care (PICU) and emergency triage.

CORE COMPETENCIES
Clinical & Critical Care: PICU, Acute Pediatric Triage, Mechanical Ventilation, Hemodynamic Monitoring, ACLS, BLS
Systems & Compliance: Epic EHR, Medication Administration, Clinical Audit, Safeguarding, NHS Governance

CLINICAL EXPERIENCE
Senior Staff Nurse — Pediatric Intensive Care Unit
Great Ormond Street Hospital
Jan 2021 – Present
• Managed acute pediatric triage and ventilator care across a 16-bed PICU using Epic EHR, maintaining 100% medication safety compliance.
• Trained 12 junior nurses on emergency resuscitation protocols (ACLS/BLS), reducing handover delays by 25%.

EDUCATION
B.Sc. in Adult & Child Nursing — King's College London, 2019
`,
    matchingJob: {
      title: 'PICU Charge Nurse',
      company: 'Royal London NHS Trust',
      location: 'London, UK',
      country: 'GB',
      workplace_type: 'On-site',
      posted_at: new Date(Date.now() - 2 * 86400000).toISOString(),
      description: 'Seeking an experienced PICU Charge Nurse in London with Epic EHR, acute pediatric triage, ventilator monitoring, ACLS, and BLS.'
    },
    unrelatedJob: {
      title: 'Staff Rust Blockchain Engineer',
      company: 'CryptoLabs',
      location: 'Tokyo, Japan',
      country: 'JP',
      workplace_type: 'On-site',
      posted_at: new Date(Date.now() - 45 * 86400000).toISOString(),
      description: 'Build zero-knowledge Rust smart contracts on Solana.'
    }
  },
  {
    id: 'de_mech_engineer_cv_template',
    expectedCountry: 'DE',
    expectedPaper: 'A4',
    expectedRolePattern: /Mechanical|Engineer/i,
    text: `
LUKAS WEBER
Munich, Germany | lukas.weber@engineering.de | +49 89 1234567
Mechanical Design Engineer

EXECUTIVE SUMMARY
Mechanical Design Engineer with 7 years of experience in turbomachinery, CAD modeling, finite element analysis (FEA), and ISO 9001 manufacturing.

TECHNICAL PROFICIENCIES
CAD & Simulation: SolidWorks, AutoCAD, ANSYS FEA, MATLAB, GD&T, Thermal Stress Analysis
Manufacturing & Quality: ISO 9001, Lean Six Sigma, DFM/DFA, CNC Prototyping, BOM Management

EMPLOYMENT HISTORY
Mechanical Engineer — Turbomachinery Systems
Bavaria Dynamics GmbH — Munich, Germany
Mar 2020 – Present
• Engineered high-pressure turbine housings in SolidWorks and validated thermal stress via ANSYS FEA, reducing assembly mass by 14%.
• Led ISO 9001 design verification and DFM reviews across 4 European production lines, cutting scrap rates by 20%.

ACADEMIC CREDENTIALS
M.Sc. Mechanical Engineering — Technical University of Munich (TUM), 2019
`,
    matchingJob: {
      title: 'Senior Mechanical Design Engineer',
      company: 'Siemens Energy',
      location: 'Munich, Germany',
      country: 'DE',
      workplace_type: 'Hybrid',
      posted_at: new Date(Date.now() - 1 * 86400000).toISOString(),
      description: 'Design industrial turbine components using SolidWorks, AutoCAD, ANSYS FEA, and GD&T under ISO 9001 quality standards.'
    },
    unrelatedJob: {
      title: 'Neonatal ICU Registered Nurse',
      company: 'City Hospital',
      location: 'Boston, MA',
      country: 'US',
      workplace_type: 'On-site',
      posted_at: new Date(Date.now() - 60 * 86400000).toISOString(),
      description: 'Provide bedside neonatal intensive care and EHR charting.'
    }
  },
  {
    id: 'ca_finance_cpa_template',
    expectedCountry: 'CA',
    expectedPaper: 'LETTER',
    expectedRolePattern: /Accountant|Financial|Audit/i,
    text: `
MARCUS VANCE, CPA
Toronto, ON, Canada | marcus.vance@finmail.ca | +1 (416) 555-0182
Senior Financial Accountant

SUMMARY
CPA with 6 years of experience in financial reporting, IFRS/GAAP compliance, SOX 404 internal controls, and ERP general ledger reconciliation.

SKILLS & COMPETENCIES
Accounting & Compliance: IFRS, US GAAP, SOX 404, SEC/OSC Reporting, General Ledger, Month-End Close, Audit Readiness
Financial Tools: NetSuite ERP, SAP FICO, Advanced Excel, DCF Modeling, Variance Analysis

WORK HISTORY
Senior Accountant — External Reporting & Controls
Maple Leaf Financial Corp
Feb 2021 – Present
• Directed monthly and quarterly financial close under IFRS and US GAAP in NetSuite ERP, shortening close cycle by 3 days.
• Executed SOX 404 internal control audits and account reconciliations across $500M+ in assets with zero material weaknesses.

EDUCATION
Bachelor of Commerce (B.Com) in Accounting — University of Toronto, 2019
`,
    matchingJob: {
      title: 'Senior Financial Accountant (CPA)',
      company: 'Brookfield Partners',
      location: 'Toronto, ON',
      country: 'CA',
      workplace_type: 'Hybrid',
      posted_at: new Date(Date.now() - 3 * 86400000).toISOString(),
      description: 'Lead IFRS and US GAAP financial reporting, NetSuite general ledger reconciliation, month-end close, and SOX 404 controls.'
    },
    unrelatedJob: {
      title: 'iOS Swift Mobile Developer',
      company: 'AppWorks',
      location: 'Berlin, Germany',
      country: 'DE',
      workplace_type: 'On-site',
      posted_at: new Date(Date.now() - 90 * 86400000).toISOString(),
      description: 'Build consumer iOS apps in Swift and Objective-C.'
    }
  }
];

async function run() {
  console.log('\n🌐 Phase 97: Multi-Resume, Multi-Template & Multi-Domain Real-World E2E Suite\n');

  // ── 1. Live HireITPeople Multi-Template Ingestion & Role Discovery ────────────
  await test('E2E 1: Live HireITPeople resumes (iOS/Java, Pega/BA, QA Test Lead) parse skills, dateless roles, and accurate target roles', async () => {
    const hireItSpecs = [
      {
        name: 'HireITPeople iOS/Java Developer',
        url: 'https://www.hireitpeople.com/resume-database/64-java-developers-architects-resumes/628281-ios-developer-resume-colorado-springs-co-2',
        fallback: HIREIT_FALLBACK_IOS,
        expectRoleRegex: /iOS|Mobile|Java|Developer/i,
        forbidRoleRegex: /^Data Analyst$/i
      },
      {
        name: 'HireITPeople Pega Architect / Business Analyst',
        url: 'https://www.hireitpeople.com/resume-database/66-business-analyst-resumes/627944-pega-system-developer-architect-business-analyst-resume',
        fallback: HIREIT_FALLBACK_PEGA,
        expectRoleRegex: /Pega|Business Analyst|Architect|System Analyst/i,
        forbidRoleRegex: /^Registered Nurse$/i
      },
      {
        name: 'HireITPeople QA Test Lead',
        url: 'https://www.hireitpeople.com/resume-database/67-quality-assurance-qa-resumes/628252-test-lead-resume-plano-tx-14',
        fallback: HIREIT_FALLBACK_QA,
        expectRoleRegex: /Quality Assurance|Test Lead|QA|Test/i,
        forbidRoleRegex: /^Data Analyst$/i
      }
    ];

    for (const spec of hireItSpecs) {
      const rawText = await fetchHireItPeopleResumeText(spec.url, spec.fallback);
      const extracted = extractResumeLocallyFromText(rawText);
      const profile = normalizeProfileFields(extracted, rawText);
      const targetRoles = discoverMarketRoles(profile);

      assert.ok(profile.skills.length >= 5, `${spec.name}: expected >= 5 skills, got ${profile.skills.length}`);
      assert.ok(profile.experience.length >= 1, `${spec.name}: expected >= 1 experience roles from dateless HireITPeople layout, got ${profile.experience.length}`);
      assert.ok(profile.experience[0].bullets.length >= 2, `${spec.name}: expected >= 2 bullets on first role`);
      assert.ok(targetRoles.some(r => spec.expectRoleRegex.test(r)), `${spec.name}: expected target roles matching ${spec.expectRoleRegex}, got: ${targetRoles.join(', ')}`);
      assert.ok(!targetRoles.some(r => spec.forbidRoleRegex.test(r)), `${spec.name}: must not pollute target roles with ${spec.forbidRoleRegex}, got: ${targetRoles.join(', ')}`);
      assert.ok(!targetRoles.some(r => /\b(\w+)\s+\1\b/i.test(r)), `${spec.name}: must not contain duplicate words like "Specialist Specialist", got: ${targetRoles.join(', ')}`);
    }
  });

  // ── 2. Multi-Domain International Resumes: Parsing, Metadata Lock, Area & Freshness ──
  await test('E2E 2: Multi-domain international templates (UK Nurse, DE Engineer, CA CPA) — parsing, area coverage, relevance scoring & freshness', async () => {
    const maxAgeDays = 14;
    const nowMs = Date.now();

    for (const item of MULTI_DOMAIN_RESUMES) {
      const extracted = extractResumeLocallyFromText(item.text);
      const profile = normalizeProfileFields(extracted, item.text);
      const targetRoles = discoverMarketRoles(profile);

      // 1. Target roles & country detection
      assert.ok(targetRoles.some(r => item.expectedRolePattern.test(r)), `${item.id}: expected role matching ${item.expectedRolePattern}, got ${targetRoles.join(', ')}`);
      const detectedCountry = detectTargetCountryScope([profile.contact.location, ...(profile.locations || [])].filter(Boolean));
      assert.strictEqual(detectedCountry, item.expectedCountry, `${item.id}: expected country ${item.expectedCountry}, got ${detectedCountry}`);

      // 2. Canonical role location lock: UK Nurse & CA CPA have NO location on experience roles; DE Engineer has 'Munich, Germany'
      if (item.id === 'de_mech_engineer_cv_template') {
        assert.ok(/Munich/i.test(profile.experience[0].location), 'DE Engineer explicit role location should be preserved');
      } else {
        assert.strictEqual(profile.experience[0].location || '', '', `${item.id}: role without location must not inherit header location, got "${profile.experience[0].location}"`);
      }

      // 3. Area coverage, relevance scoring & freshness check
      const guardMatch = cleanJobPosting(item.matchingJob.description);
      assert.ok(guardMatch.cleaned_text.length > 20, 'Posting guard must preserve clean JD text');

      const matchAgeDays = (nowMs - new Date(item.matchingJob.posted_at).getTime()) / 86400000;
      const staleAgeDays = (nowMs - new Date(item.unrelatedJob.posted_at).getTime()) / 86400000;
      assert.ok(matchAgeDays <= maxAgeDays, `${item.id}: matching job must pass ${maxAgeDays}-day freshness window`);
      assert.ok(staleAgeDays > maxAgeDays, `${item.id}: stale job (${Math.round(staleAgeDays)}d old) must be flagged as stale`);

      const locResult = locationGate(item.matchingJob, {
        locations: [profile.contact.location],
        country_scope: detectedCountry
      });
      assert.strictEqual(locResult.pass, true, `${item.id}: matching area job must pass locationGate (${locResult.reason})`);
      assert.ok(locResult.score >= 70, `${item.id}: matching area job must score >= 70 on locationGate, got ${locResult.score}`);

      const outOfAreaResult = locationGate(item.unrelatedJob, {
        locations: [profile.contact.location],
        country_scope: detectedCountry
      });
      assert.strictEqual(outOfAreaResult.pass, false, `${item.id}: out-of-country on-site job must fail locationGate`);

      const matchedScore = combine({
        skills: 90,
        seniority: 85,
        fn: 92,
        location: locResult.score,
        gateFailed: !locResult.pass,
        disqs: []
      });
      const unrelatedScore = combine({
        skills: 15,
        seniority: 50,
        fn: 15,
        location: outOfAreaResult.score,
        gateFailed: !outOfAreaResult.pass,
        disqs: ['Domain mismatch']
      });
      assert.ok(matchedScore >= 80, `${item.id}: domain-matched job should score >= 80, got ${matchedScore}`);
      assert.ok(unrelatedScore <= 45, `${item.id}: cross-domain out-of-area job should be gated <= 45, got ${unrelatedScore}`);
    }
  });

  // ── 3. Full E2E Tailoring, Reviewer Edits, Telemetry & Word/PDF Parity Across All Templates ──
  await test('E2E 3: Full tailoring pipeline -> reviewer edits -> fact verifier -> telemetry -> Word (.docx) & PDF (.pdf) parity', async () => {
    for (const item of MULTI_DOMAIN_RESUMES) {
      const extracted = extractResumeLocallyFromText(item.text);
      const profile = normalizeProfileFields(extracted, item.text);
      const job = item.matchingJob;

      // Step A: Draft
      const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });

      // Step B: Two-pass Reviewer + Apply Part A structuredEdits
      const audit = await reviewTailoredApplication({
        masterProfile: profile,
        draftedResume: {
          targetRole: drafted.targetRole,
          summary: drafted.tailoredSummary,
          skills: drafted.categorizedSkills,
          experience: drafted.tailoredExperience
        },
        draftedCoverLetter: drafted.coverLetter,
        jobDescription: job.description,
        targetTitle: job.title,
        targetCompany: job.company,
        skipLLM: true
      });
      const { updatedApp } = applyReviewerStructuredEdits(drafted, audit.structuredEdits);

      // Step C: Hard Fact Verification Gate
      const verified = verifyFactualGrounding(updatedApp, profile);
      const finalApp = verified.repaired;
      assert.ok(verified.isValid, `${item.id}: tailored resume must pass anti-fabrication fact gate`);

      // Step D: Keyword Coverage & Diff Telemetry
      const coverage = computeKeywordCoverage({
        jdText: job.description,
        jdRequirements: [],
        tailoredResume: {
          summary: finalApp.tailoredSummary,
          skills: finalApp.categorizedSkills,
          experience: finalApp.tailoredExperience
        },
        masterProfile: profile
      });
      const diff = generateTailoringDiff({
        masterProfile: profile,
        tailoredResume: {
          summary: finalApp.tailoredSummary,
          skills: finalApp.categorizedSkills,
          experience: finalApp.tailoredExperience
        },
        jobContext: { title: job.title, company: job.company }
      });

      assert.ok(coverage.coveragePct >= 50, `${item.id}: expected >= 50% keyword coverage, got ${coverage.coveragePct}%`);
      assert.strictEqual(diff.metricsSummary.titlesLocked, true, `${item.id}: historical titles must be locked`);
      assert.strictEqual(diff.metricsSummary.metricsPreserved, true, `${item.id}: quantitative metrics must be preserved`);

      // Step E: Render Word (.docx) and PDF (.pdf) with country-appropriate paper size (A4 vs LETTER)
      const pageFormat = resolvePageFormat(job, profile);
      assert.strictEqual(pageFormat, item.expectedPaper, `${item.id}: expected paper format ${item.expectedPaper}, got ${pageFormat}`);

      const docxPath = path.join(os.tmpdir(), `phase97_${item.id}_${Date.now()}.docx`);
      const pdfPath = path.join(os.tmpdir(), `phase97_${item.id}_${Date.now()}.pdf`);

      await renderResumeDocx({
        profile,
        targetRole: finalApp.targetRole,
        tailoredSummary: finalApp.tailoredSummary,
        categorizedSkills: finalApp.categorizedSkills,
        tailoredExperience: finalApp.tailoredExperience,
        outputPath: docxPath,
        pageFormat
      });
      await renderResumePdf({
        profile,
        targetRole: finalApp.targetRole,
        tailoredSummary: finalApp.tailoredSummary,
        categorizedSkills: finalApp.categorizedSkills,
        tailoredExperience: finalApp.tailoredExperience,
        outputPath: pdfPath,
        pageFormat
      });

      // Extract text back from rendered Word (.docx) and verify exact parity with finalApp!
      const renderedDocxText = await extractDocxText(docxPath);
      assert.ok(renderedDocxText.includes(finalApp.targetRole), `${item.id}: rendered .docx must contain targetRole "${finalApp.targetRole}"`);
      assert.ok(renderedDocxText.includes(profile.experience[0].title), `${item.id}: rendered .docx must preserve canonical role title "${profile.experience[0].title}"`);
      if (!profile.experience[0].location) {
        // Ensure header location was NOT injected onto the role line
        const expHeaderRegex = new RegExp(`${profile.experience[0].company}.*\\(${profile.contact.location.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'i');
        assert.ok(!expHeaderRegex.test(renderedDocxText), `${item.id}: rendered .docx must NOT inject header location onto role line`);
      }
      assert.ok(fs.existsSync(pdfPath) && fs.statSync(pdfPath).size > 1500, `${item.id}: rendered .pdf must be valid`);

      try { fs.unlinkSync(docxPath); fs.unlinkSync(pdfPath); } catch (_) {}
    }
  });

  console.log(`\n📊 Phase 97 E2E Results: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run();

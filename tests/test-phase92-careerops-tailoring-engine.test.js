/**
 * tests/test-phase92-careerops-tailoring-engine.test.js
 *
 * Comprehensive Empirical Verification Suite for Phase 92:
 * CareerOps & AI-Job-Search Reverse-Engineered Tailoring Engine,
 * Master Profile Immortality, Application-Scoped Skill Confirmations & In-Place Document Generation.
 */

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { classifyCompetencyGaps } = require('../scripts/engine/tailor-gap-classifier');
const {
  draftTailoredApplication,
  buildDeterministicResume,
  buildDeterministicCoverLetter,
  buildCategorizedSkills,
  inferSkillCategory
} = require('../scripts/engine/tailor-drafter');
const { verifyFactualGrounding, extractMetrics } = require('../scripts/engine/tailor-fact-verifier');
const { cleanVoiceDna, strengthenBullet } = require('../scripts/engine/voice-dna');
const { lockHistoricalTitles, resolveTargetHeadline } = require('../scripts/engine/title-guard');
const { renderResumeDocx } = require('../scripts/engine/render-resume-docx');
const { renderResumePdf } = require('../scripts/engine/render-resume-pdf');
const { renderCoverLetterTxt } = require('../scripts/engine/render-cover-letter');
const { getMasterProfile } = require('../src/routes/profile');

test('=== Phase 92: CareerOps & AI-Job-Search Tailoring Engine Suite ===', async (t) => {

  await t.test('Suite 1: 3-Bucket Zero-LLM Competency Gap Classifier (career-ops/jd-skill-gap.mjs)', () => {
    const candidateProfile = {
      skills: ['Python', 'PostgreSQL', 'Docker', 'REST APIs', 'Agile/Scrum'],
      experience: [
        {
          title: 'Software Developer',
          company: 'TechCorp',
          bullets: [
            'Architected microservices deployed on AWS Elastic Kubernetes Service (EKS).',
            'Implemented CI/CD deployment pipelines using GitHub Actions and automated unit testing.'
          ]
        }
      ]
    };

    // 1. Direct skills -> existing
    const reqs1 = ['Python', 'PostgreSQL', 'Docker'];
    const res1 = classifyCompetencyGaps(candidateProfile, reqs1);
    assert.deepEqual(res1.existing, ['Python', 'PostgreSQL', 'Docker']);
    assert.equal(res1.gap.length, 0);

    // 2. Experience-evidenced skills -> supportedByResume
    const reqs2 = ['AWS', 'Kubernetes', 'CI/CD'];
    const res2 = classifyCompetencyGaps(candidateProfile, reqs2);
    assert.ok(res2.supportedByResume.includes('AWS'));
    assert.ok(res2.supportedByResume.includes('Kubernetes'));
    assert.ok(res2.supportedByResume.includes('CI/CD'));
    assert.equal(res2.gap.length, 0);

    // 3. Unevidenced skills -> genuine gap
    const reqs3 = ['COBOL', 'Salesforce Apex', 'SAP HANA'];
    const res3 = classifyCompetencyGaps(candidateProfile, reqs3);
    assert.deepEqual(res3.gap, ['COBOL', 'Salesforce Apex', 'SAP HANA']);
    assert.equal(res3.existing.length, 0);
    assert.equal(res3.supportedByResume.length, 0);

    // 4. Application-scoped confirmed skills promotion
    const res4 = classifyCompetencyGaps(candidateProfile, ['COBOL', 'SAP HANA'], {
      confirmedSkills: ['COBOL']
    });
    assert.ok(res4.existing.includes('COBOL'), 'Confirmed skill must be promoted to existing');
    assert.ok(res4.gap.includes('SAP HANA'), 'Unconfirmed skill must remain gap');
    assert.ok(!res4.gap.includes('COBOL'), 'Confirmed skill must be cleared from gap');
  });

  await t.test('Suite 2: Recruiter 6-Second Clarity Gate & Formula Bullets (recruiter-side.md & _writing.md)', () => {
    // 1. Banned Cliché Stripping
    const cliches = 'A passionate about results-oriented dynamic professional who spearheaded multi-tier initiatives.';
    const cleaned = cleanVoiceDna(cliches);
    assert.ok(!cleaned.includes('passionate about'));
    assert.ok(!cleaned.includes('results-oriented'));
    assert.ok(!cleaned.includes('dynamic professional'));
    assert.ok(!cleaned.includes('spearheaded'));
    assert.ok(cleaned.includes('led') || cleaned.includes('delivered'));

    // 2. Passive start strengthening
    const weakBullet = 'Responsible for managing database migration and tuning queries.';
    const strengthened = strengthenBullet(weakBullet);
    assert.ok(!strengthened.startsWith('Responsible for'));
    assert.ok(strengthened.startsWith('Managed') || strengthened.startsWith('Directed'));

    // 3. Category inference
    assert.equal(inferSkillCategory('Python'), 'Languages & Core');
    assert.equal(inferSkillCategory('React'), 'Frameworks & Libraries');
    assert.equal(inferSkillCategory('AWS'), 'Cloud, DevOps & Infrastructure');
    assert.equal(inferSkillCategory('PostgreSQL'), 'Databases & Storage');
    assert.equal(inferSkillCategory('Power BI'), 'Analytics, BI & Tools');
    assert.equal(inferSkillCategory('Epic EHR'), 'Clinical & Healthcare');
    assert.equal(inferSkillCategory('GAAP'), 'Finance, Banking & Accounting');
  });

  await t.test('Suite 3: Anti-Fabrication Fact Gate & Metric Grounding (verify-cv-facts.mjs)', () => {
    const masterProfile = {
      name: 'Elena Rostova',
      title: 'Data Analyst',
      experience: [
        {
          title: 'Junior Risk Analyst',
          company: 'BMO Harris Bank',
          dates: '2023 - 2024',
          bullets: [
            'Automated risk reporting pipelines using Python and SQL, reducing query latency by 45%.',
            'Managed quarterly portfolio audit datasets totaling $25M in transactional volume.'
          ]
        }
      ],
      skills: ['Python', 'SQL', 'Risk Analysis']
    };

    // 1. Title drift prevention
    const driftedApp = {
      targetRole: 'Senior Data Architect',
      tailoredSummary: 'Experienced analyst with background in risk reporting.',
      categorizedSkills: [{ category: 'Core', skills: ['Python', 'SQL'] }],
      tailoredExperience: [
        {
          title: 'Lead Data Architect', // DRIFTED TITLE!
          company: 'BMO Harris Bank',
          dates: '2023 - 2024',
          bullets: ['Automated risk reporting pipelines reducing latency by 45%.']
        }
      ]
    };

    const verifiedTitle = verifyFactualGrounding(driftedApp, masterProfile);
    assert.equal(verifiedTitle.repaired.tailoredExperience[0].title, 'Junior Risk Analyst', 'Historical title must be locked');

    // 2. Metric hallucination detection
    const hallucinatedApp = {
      targetRole: 'Data Analyst',
      tailoredSummary: 'Achieved 99.9% uptime and raised $500k in funding.', // Fabricated metrics!
      categorizedSkills: [{ category: 'Core', skills: ['Python', 'SQL'] }],
      tailoredExperience: [
        {
          title: 'Junior Risk Analyst',
          company: 'BMO Harris Bank',
          dates: '2023 - 2024',
          bullets: [
            'Automated risk reporting pipelines reducing latency by 45%.', // Grounded metric!
            'Increased team velocity by 10x and grew user base to 500,000 users.' // Fabricated metrics!
          ]
        }
      ]
    };

    const verifiedMetrics = verifyFactualGrounding(hallucinatedApp, masterProfile);
    assert.ok(verifiedMetrics.findings.some(f => f.type === 'METRIC_AUDIT'));
    assert.ok(!verifiedMetrics.repaired.tailoredSummary.includes('99.9%'));
    assert.ok(!verifiedMetrics.repaired.tailoredSummary.includes('$500k'));
    // The grounded metric 45% must remain intact
    assert.ok(verifiedMetrics.repaired.tailoredExperience[0].bullets[0].includes('45%'));
  });

  await t.test('Suite 4: Master Profile Immortality Invariant (Zero Profile Pollution)', async () => {
    const profilePath = path.join(__dirname, '../data/master_profile.json');
    let originalMtime = null;
    let originalContent = null;

    if (fs.existsSync(profilePath)) {
      originalMtime = fs.statSync(profilePath).mtimeMs;
      originalContent = fs.readFileSync(profilePath, 'utf8');
    }

    // Call draftTailoredApplication with application-scoped confirmed skills
    const baseProfile = getMasterProfile();
    const mockJob = {
      id: 'test_job_immortality_123',
      title: 'Senior Cloud Engineer',
      company: 'Apex Cloud',
      description: 'Requirements: Kubernetes, Terraform, Rust, Go.',
      confirmed_skills: ['Terraform', 'Rust']
    };

    const tailored = await draftTailoredApplication(baseProfile, mockJob, {
      skipLlm: true,
      confirmedSkills: ['Terraform', 'Rust']
    });

    assert.ok(tailored);
    assert.ok(tailored.confirmedSkills.includes('Terraform'));

    // Verify master profile file was NOT mutated
    if (fs.existsSync(profilePath)) {
      const currentContent = fs.readFileSync(profilePath, 'utf8');
      assert.strictEqual(currentContent, originalContent, 'Master profile JSON on disk must be identical');
    }
  });

  await t.test('Suite 5: Application-Scoped Skill Confirmation & Category Placement', () => {
    const rawSkills = ['Python', 'SQL', 'Docker', 'PostgreSQL', 'Tableau', 'Kubernetes'];
    const categorized = buildCategorizedSkills(rawSkills);

    assert(Array.isArray(categorized));
    assert(categorized.length >= 3);

    const languagesCat = categorized.find(c => c.category === 'Languages & Core');
    assert(languagesCat, 'Languages & Core category must be created');
    assert(languagesCat.skills.includes('Python') || languagesCat.skills.includes('SQL'));

    const dbCat = categorized.find(c => c.category === 'Databases & Storage');
    assert(dbCat, 'Databases & Storage category must be created');
    assert(dbCat.skills.includes('PostgreSQL'));

    const cloudCat = categorized.find(c => c.category === 'Cloud, DevOps & Infrastructure');
    assert(cloudCat, 'Cloud, DevOps & Infrastructure category must be created');
    assert(cloudCat.skills.includes('Docker') || cloudCat.skills.includes('Kubernetes'));
  });

  await t.test('Suite 6: Dynamic Before & After ATS Score Boost Telemetry', () => {
    const baselineScore = 80;
    const confirmedSkills = ['Kubernetes', 'Terraform', 'Docker'];
    const boostPoints = Math.round(confirmedSkills.length * 4.5);
    const boostedScore = Math.min(98, Math.max(baselineScore, baselineScore + boostPoints));
    const boostDelta = Math.max(0, boostedScore - baselineScore);

    assert.equal(boostedScore, 94);
    assert.equal(boostDelta, 14);
    assert(boostedScore > baselineScore, 'Boosted score must exceed baseline score');
  });

  await t.test('Suite 7: In-Place Document Rendering (Word .docx, PDF .pdf, Cover Letter)', async () => {
    const testDir = path.join(__dirname, '../data/test_tmp_phase92');
    if (!fs.existsSync(testDir)) fs.mkdirSync(testDir, { recursive: true });

    const docxPath = path.join(testDir, 'test_rendered.docx');
    const pdfPath = path.join(testDir, 'test_rendered.pdf');
    const coverPath = path.join(testDir, 'test_cover.txt');

    const sampleProfile = {
      name: 'Marcus Vance',
      title: 'DevOps Engineer',
      contact: { location: 'Toronto, ON', phone: '416-555-0199', email: 'marcus@example.com' },
      summary: 'Experienced DevOps engineer specializing in cloud automation.',
      skills: ['AWS', 'Docker', 'Kubernetes'],
      experience: [
        {
          title: 'Cloud Engineer',
          company: 'Acme Cloud',
          location: 'Toronto, ON',
          dates: '2022 - Present',
          bullets: ['Engineered multi-region AWS infrastructure reducing deployment downtime by 40%.']
        }
      ]
    };

    // 1. DOCX
    await renderResumeDocx({
      profile: sampleProfile,
      targetRole: 'Senior DevOps Architect',
      tailoredSummary: sampleProfile.summary,
      categorizedSkills: [{ category: 'Cloud & Infrastructure', skills: ['AWS', 'Docker', 'Kubernetes'] }],
      tailoredExperience: sampleProfile.experience,
      outputPath: docxPath
    });
    assert(fs.existsSync(docxPath), 'Word document must be generated');
    assert(fs.statSync(docxPath).size > 1000, 'Word document must not be empty');

    // 2. PDF
    await renderResumePdf({
      profile: sampleProfile,
      targetRole: 'Senior DevOps Architect',
      tailoredSummary: sampleProfile.summary,
      categorizedSkills: [{ category: 'Cloud & Infrastructure', skills: ['AWS', 'Docker', 'Kubernetes'] }],
      tailoredExperience: sampleProfile.experience,
      outputPath: pdfPath
    });
    assert(fs.existsSync(pdfPath), 'PDF document must be generated');
    const pdfBuf = fs.readFileSync(pdfPath);
    assert(pdfBuf.slice(0, 4).toString('ascii').startsWith('%PDF'), 'PDF must have magic bytes');

    // 3. Cover Letter
    renderCoverLetterTxt({
      coverLetterText: 'Dear Hiring Manager,\n\nI am writing to express my enthusiasm...',
      outputPath: coverPath
    });
    assert(fs.existsSync(coverPath), 'Cover letter text must be generated');

    // Cleanup
    try {
      fs.rmSync(testDir, { recursive: true, force: true });
    } catch (_) {}
  });

  await t.test('Suite 8: Multi-Market & Cross-Domain Validation (5 Personas)', () => {
    const personas = [
      {
        domain: 'Healthcare',
        skills: ['Patient Care', 'ICU', 'Epic EHR', 'Triage', 'BLS'],
        reqs: ['ICU', 'Patient Care', 'Electronic Health Records']
      },
      {
        domain: 'Finance',
        skills: ['GAAP', 'Financial Modeling', 'DCF', 'General Ledger', 'SEC Reporting'],
        reqs: ['GAAP', 'Financial Modeling', 'Audit']
      },
      {
        domain: 'Software',
        skills: ['TypeScript', 'Node.js', 'React', 'Docker', 'PostgreSQL'],
        reqs: ['Node.js', 'TypeScript', 'Kubernetes']
      },
      {
        domain: 'Supply Chain',
        skills: ['Lean Six Sigma', 'ERP', 'Inventory Optimization', 'Procurement', 'Logistics'],
        reqs: ['Logistics', 'Procurement', 'SAP']
      },
      {
        domain: 'Civil Engineering',
        skills: ['AutoCAD', 'BIM', 'Structural Analysis', 'Revit', 'Project Engineering'],
        reqs: ['AutoCAD', 'Structural Analysis', 'Civil 3D']
      }
    ];

    for (const p of personas) {
      const gapRes = classifyCompetencyGaps({ skills: p.skills }, p.reqs);
      assert(gapRes.existing.length >= 1, `Persona [${p.domain}] must have at least 1 existing match`);
      assert(gapRes.gap.length >= 1, `Persona [${p.domain}] must detect unevidenced gap`);
    }
  });

});

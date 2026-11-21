/**
 * tests/test-phase100-universal-tailoring-and-clean-architecture.test.js
 *
 * Phase 100 Verification Suite:
 * 1. Global Multi-Country & Multi-Industry Tailoring (Healthcare/UK, Finance/US, Engineering/DE, SupplyChain/SG, Software&Data/CA, Compliance/AU)
 * 2. Universal Non-Zero Keyword Coverage Telemetry (even when job.requirements is empty/undefined and JD is a 500-char snippet)
 * 3. Active Bullet Reformulation (reformulatedCount > 0 with 100% metric preservation and zero fabrication)
 * 4. Strict Upward-Only Promotion Labeling in generateTailoringDiff (never "Promoted from #5 to #5" or "#2 to #7")
 * 5. Zero-Hardcoding & Clean Architecture Audit (all stale/unused files removed, knowledge graph generated)
 */

'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { draftTailoredApplication, inferSkillCategory } = require('../scripts/engine/tailor-drafter');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');
const { verifyFactualGrounding } = require('../scripts/engine/tailor-fact-verifier');
const { resolvePageFormat } = require('../scripts/engine/render-resume-pdf');
const { BANNED_PATTERNS } = require('../scripts/engine/voice-dna');

function countBannedLiterals(text = '') {
  return BANNED_PATTERNS.filter(p => {
    p.regex.lastIndex = 0;
    return p.regex.test(text);
  }).length;
}

const GLOBAL_PERSONAS = [
  {
    country: 'GB',
    expectedFormat: 'A4',
    profile: {
      name: 'Amelia Clarke',
      title: 'Senior Registered Nurse (PICU)',
      years_of_experience: 7,
      contact: { location: 'London, United Kingdom', email: 'amelia.clarke@example.co.uk' },
      summary: 'Registered Nurse with 7 years of acute paediatric intensive care experience across high-acuity hospital wards.',
      skills: ['PICU', 'ICU', 'Epic', 'EHR', 'Triage', 'Patient Care', 'BLS', 'ACLS', 'Medication Administration', 'Clinical Audit'],
      skills_categorized: [
        { category: 'Clinical & Critical Care', skills: ['PICU', 'ICU', 'Triage', 'Patient Care', 'BLS', 'ACLS'] },
        { category: 'Healthcare Systems & Quality', skills: ['Epic', 'EHR', 'Medication Administration', 'Clinical Audit'] }
      ],
      experience: [
        {
          title: 'Senior Staff Nurse — Paediatric Intensive Care',
          company: 'St Thomas Hospital NHS Foundation Trust',
          location: 'London, UK',
          dates: 'Mar 2021 – Present',
          bullets: [
            'Coordinated acute bedside care for 14-bed Paediatric Intensive Care Unit, maintaining 99.4% medication administration compliance across 1,200+ admissions.',
            'Led rapid clinical triage and emergency resuscitation protocols using BLS and ACLS guidelines, reducing escalation response times by 22%.',
            'Documented real-time patient vitals, ventilator parameters, and multidisciplinary care plans inside Epic EHR across 12-hour shifts.'
          ]
        }
      ]
    },
    job: {
      id: 'uk_nhs_picu_01',
      title: 'Lead Clinical Nurse — Critical Care',
      company: 'Great Ormond Street Healthcare Trust',
      location: 'London, United Kingdom',
      workplace_type: 'Hybrid',
      description: 'Seeking an experienced Critical Care Registered Nurse (RN) with strong background in PICU, ICU, rapid patient triage, Epic EHR documentation, BLS, ACLS, and clinical audit governance across acute hospital wards.'
    }
  },
  {
    country: 'US',
    expectedFormat: 'LETTER',
    profile: {
      name: 'Marcus Vance',
      title: 'Senior Financial Analyst',
      years_of_experience: 6,
      contact: { location: 'New York, NY, USA', email: 'marcus.vance@example.com' },
      summary: 'Financial Analyst with 6 years of corporate finance, GAAP accounting, and valuation experience across capital markets.',
      skills: ['GAAP', 'SEC Reporting', 'General Ledger', 'DCF', 'Financial Modeling', 'Audit', 'Budgeting', 'Forecasting', 'Variance Analysis'],
      skills_categorized: [
        { category: 'Financial Reporting & Compliance', skills: ['GAAP', 'SEC Reporting', 'General Ledger', 'Audit'] },
        { category: 'Valuation & FP&A', skills: ['DCF', 'Financial Modeling', 'Budgeting', 'Forecasting', 'Variance Analysis'] }
      ],
      experience: [
        {
          title: 'Senior Financial Analyst — Corporate FP&A',
          company: 'Meridian Capital Holdings LLC',
          location: 'New York, NY',
          dates: 'Jan 2022 – Present',
          bullets: [
            'Managed quarterly GAAP reconciliation and General Ledger close across $450M revenue portfolio, cutting close cycle by 3 days.',
            'Built multi-scenario DCF and financial modeling forecasts for executive leadership, improving quarterly variance accuracy by 18%.',
            'Prepared 10-K and 10-Q SEC Reporting schedules and coordinated external audit readiness with zero material findings.'
          ]
        }
      ]
    },
    job: {
      id: 'us_fin_ny_02',
      title: 'Senior Financial Analyst',
      company: 'Apex Global Advisors Inc',
      location: 'New York, NY',
      workplace_type: 'On-site',
      description: 'We are hiring a Senior Financial Analyst to lead GAAP accounting reviews, SEC Reporting, DCF valuation models, General Ledger reconciliation, annual budgeting, and audit readiness.'
    }
  },
  {
    country: 'DE',
    expectedFormat: 'A4',
    profile: {
      name: 'Lukas Weber',
      title: 'Structural & BIM Engineer',
      years_of_experience: 8,
      contact: { location: 'Munich, Germany', email: 'lukas.weber@example.de' },
      summary: 'Civil and Structural Engineer with 8 years of experience in BIM coordination, finite element analysis, and infrastructure design.',
      skills: ['AutoCAD', 'BIM', 'Revit', 'FEA', 'ANSYS', 'Structural Analysis', 'Quality Assurance', 'ISO 9001'],
      skills_categorized: [
        { category: 'Engineering & CAD Systems', skills: ['AutoCAD', 'BIM', 'Revit', 'FEA', 'ANSYS', 'Structural Analysis'] },
        { category: 'Standards & Delivery', skills: ['Quality Assurance', 'ISO 9001'] }
      ],
      experience: [
        {
          title: 'Senior Structural Engineer',
          company: 'Bavaria Infrastructure GmbH',
          location: 'Munich, Germany',
          dates: 'Apr 2020 – Present',
          bullets: [
            'Executed non-linear FEA and structural analysis in ANSYS for 12 commercial bridge spans, reducing steel tonnage by 14% while exceeding Eurocode safety margins.',
            'Delivered 3D BIM models and structural drawings using Revit and AutoCAD across €180M transit infrastructure projects.',
            'Enforced ISO 9001 quality assurance inspections across 35 contractor work packages with 99.1% first-pass structural approval.'
          ]
        }
      ]
    },
    job: {
      id: 'de_eng_munich_03',
      title: 'Principal Structural & BIM Engineer',
      company: 'EuroBau Engineering AG',
      location: 'Munich, Germany',
      workplace_type: 'Hybrid',
      description: 'Looking for a Structural & BIM Engineer skilled in AutoCAD, Revit, BIM coordination, FEA simulation in ANSYS, Structural Analysis, and ISO 9001 Quality Assurance.'
    }
  },
  {
    country: 'SG',
    expectedFormat: 'A4',
    profile: {
      name: 'Wei Lin Tan',
      title: 'Regional Supply Chain Manager',
      years_of_experience: 9,
      contact: { location: 'Singapore', email: 'weilin.tan@example.sg' },
      summary: 'Supply Chain and Operations leader with 9 years of experience optimizing APAC logistics, ERP workflows, and lean manufacturing.',
      skills: ['Lean Six Sigma', 'SAP', 'ERP', 'Supply Chain', 'Procurement', 'Inventory', 'Logistics', 'Kaizen', 'Vendor Management'],
      skills_categorized: [
        { category: 'Operations & Supply Chain', skills: ['Lean Six Sigma', 'Supply Chain', 'Procurement', 'Inventory', 'Logistics', 'Kaizen'] },
        { category: 'Enterprise Systems', skills: ['SAP', 'ERP', 'Vendor Management'] }
      ],
      experience: [
        {
          title: 'Regional Supply Chain Manager',
          company: 'Pacific Logistics Solutions Pte Ltd',
          location: 'Singapore',
          dates: 'Jun 2019 – Present',
          bullets: [
            'Directed regional procurement and inventory planning across 8 APAC distribution hubs using SAP ERP, reducing carrying costs by $2.4M annually.',
            'Led Lean Six Sigma and Kaizen continuous improvement sprints across warehouse logistics, improving on-time order fulfillment from 91% to 98.6%.'
          ]
        }
      ]
    },
    job: {
      id: 'sg_ops_apac_04',
      title: 'Supply Chain & Procurement Lead',
      company: 'Straits Global Manufacturing Pte Ltd',
      location: 'Singapore',
      workplace_type: 'On-site',
      description: 'Hiring a Supply Chain & Procurement Lead in Singapore with deep expertise in SAP ERP, Lean Six Sigma, regional procurement, inventory optimization, logistics, and vendor management.'
    }
  },
  {
    country: 'CA',
    expectedFormat: 'LETTER',
    profile: {
      name: 'Elena Rostova',
      title: 'Data Analyst',
      years_of_experience: 5,
      contact: { location: 'Vancouver, BC, Canada', email: 'elena.rostova@example.ca' },
      summary: 'Data Analyst with 5 years of experience delivering analytics, SQL pipelines, Power BI dashboards, and Python automation.',
      skills: ['SQL', 'Power BI', 'Python', 'Snowflake', 'ETL / ELT', 'Data Analysis', 'Stakeholder Management', 'DAX'],
      skills_categorized: [
        { category: 'Data & Analytics', skills: ['SQL', 'Power BI', 'Python', 'Snowflake', 'ETL / ELT', 'Data Analysis', 'DAX'] },
        { category: 'Delivery', skills: ['Stakeholder Management'] }
      ],
      experience: [
        {
          title: 'Data Analyst — Commercial Analytics',
          company: 'Cascade Digital Corp',
          location: 'Vancouver, Canada',
          dates: 'Feb 2023 – Present',
          bullets: [
            'Automated stakeholder notifications for scheduled dataset refreshes across 15 business teams.',
            'Developed interactive Power BI dashboards using DAX measures to track daily commercial KPIs across 40+ product lines.',
            'Built complex SQL and Python ETL / ELT pipelines into Snowflake, reducing data preparation latency by 8 hours per week.'
          ]
        }
      ]
    },
    job: {
      id: 'ca_data_remote_05',
      title: 'Senior Data Analyst',
      company: 'Northern Cloud Partners',
      location: 'Remote, Canada',
      workplace_type: 'Remote',
      // Simulates Adzuna 500-char snippet with undefined requirements
      description: 'We are looking for a Senior Data Analyst to build SQL queries, ETL / ELT data pipelines in Snowflake, interactive Power BI dashboards with DAX, and partner with business teams via strong Stakeholder Management and Data Analysis...'
    }
  },
  {
    country: 'AU',
    expectedFormat: 'A4',
    profile: {
      name: 'Liam OConnor',
      title: 'Regulatory Compliance & Operations Specialist',
      years_of_experience: 6,
      contact: { location: 'Sydney, NSW, Australia', email: 'liam.oconnor@example.com.au' },
      summary: 'Compliance and Legal Operations Specialist with 6 years of experience in regulatory compliance, contract lifecycle management, and governance.',
      skills: ['Regulatory Compliance', 'GDPR', 'Contract Management', 'CLM', 'Risk Management', 'Corporate Governance', 'CRM', 'Stakeholder Management'],
      skills_categorized: [
        { category: 'Legal, Risk & Compliance', skills: ['Regulatory Compliance', 'GDPR', 'Contract Management', 'CLM', 'Risk Management', 'Corporate Governance'] },
        { category: 'Commercial Operations', skills: ['CRM', 'Stakeholder Management'] }
      ],
      experience: [
        {
          title: 'Regulatory Compliance Lead',
          company: 'Southern Cross Enterprise Pty Ltd',
          location: 'Sydney, Australia',
          dates: 'May 2021 – Present',
          bullets: [
            'Managed enterprise Contract Management (CLM) and GDPR privacy compliance audits across 650+ vendor agreements, reducing legal review turnaround by 35%.',
            'Implemented automated Risk Management and Corporate Governance reporting inside CRM workflows for 120+ regional stakeholders.'
          ]
        }
      ]
    },
    job: {
      id: 'au_comp_sydney_06',
      title: 'Regulatory Compliance & CLM Manager',
      company: 'Harbour Financial Group Pty Ltd',
      location: 'Sydney, Australia',
      workplace_type: 'Hybrid',
      description: 'Join Harbour Financial Group in Sydney as a Regulatory Compliance & CLM Manager overseeing Regulatory Compliance, GDPR data governance, Contract Management (CLM), Risk Management, and Corporate Governance.'
    }
  }
];

describe('Phase 100 — Universal Global Tailoring, Non-Zero Telemetry, Upward-Only Diff & Clean Architecture', () => {
  it('1. Tailors across 6 global countries and diverse professions with reformulatedCount > 0, 100% metric preservation, and non-zero keyword coverage', async () => {
    for (const persona of GLOBAL_PERSONAS) {
      const { profile, job, expectedFormat } = persona;

      // Verify international page format detection (A4 vs LETTER)
      assert.equal(resolvePageFormat(job, profile), expectedFormat, `Expected page format ${expectedFormat} for ${persona.country}`);

      // Draft tailored application in deterministic low-latency mode
      const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });
      assert.ok(drafted.tailoredSummary.length > 40, 'Tailored summary must be non-empty');
      assert.equal(countBannedLiterals(drafted.tailoredSummary), 0, 'Summary must have zero banned AI clichés');
      assert.equal(countBannedLiterals(drafted.coverLetter), 0, 'Cover letter must have zero banned AI clichés');

      // Verify Factual Grounding (Zero-Fabrication Gate)
      const verified = verifyFactualGrounding(drafted, profile);
      assert.ok(verified.repaired, 'Factual grounding verification must succeed');

      // Verify Keyword Coverage Telemetry even when job.requirements is undefined
      const coverage = computeKeywordCoverage({
        jdText: job.description,
        jdRequirements: [],
        tailoredResume: {
          summary: verified.repaired.tailoredSummary,
          skills: verified.repaired.categorizedSkills,
          experience: verified.repaired.tailoredExperience
        },
        masterProfile: profile
      });

      assert.ok(coverage.totalKeywords >= 3, `Expected >= 3 extracted JD keywords for ${persona.country} (${job.title}), got ${coverage.totalKeywords}`);
      assert.ok(coverage.matchedCount >= 2, `Expected >= 2 matched keywords in tailored resume for ${persona.country} (${job.title}), got ${coverage.matchedCount}`);
      assert.ok(coverage.coveragePct > 0, `Expected > 0% coverage for ${persona.country}`);

      // Verify Before/After Diff: reformulatedCount > 0 and strict upward-only promotion labels
      const diff = generateTailoringDiff({
        masterProfile: profile,
        tailoredResume: {
          summary: verified.repaired.tailoredSummary,
          skills: verified.repaired.categorizedSkills,
          experience: verified.repaired.tailoredExperience
        },
        jobContext: { title: job.title, company: job.company }
      });

      assert.ok(diff.metricsSummary.reformulatedCount > 0, `Expected reformulatedCount > 0 for ${persona.country} (${job.title}), got ${diff.metricsSummary.reformulatedCount}`);
      assert.equal(diff.metricsSummary.metricsPreserved, true, `Expected 100% metric preservation for ${persona.country}`);
      assert.equal(diff.metricsSummary.titlesLocked, true, `Expected historical titles locked for ${persona.country}`);

      for (const role of diff.rolesDiff) {
        for (const b of role.bullets) {
          if (b.status === 'reordered') {
            assert.ok(
              b.tailoredIndex < b.originalIndex,
              `Bullet labeled 'reordered' must move strictly upward (tailoredIndex ${b.tailoredIndex} < originalIndex ${b.originalIndex}), got: ${b.changeReason}`
            );
          }
          // Ensure no changeReason ever says "Promoted from bullet #X to #Y" when X <= Y
          const promoMatch = b.changeReason.match(/#(\d+)\s+to\s+#(\d+)/);
          if (promoMatch) {
            const fromNum = Number(promoMatch[1]);
            const toNum = Number(promoMatch[2]);
            assert.ok(toNum < fromNum, `Invalid promotion label "${b.changeReason}": destination #${toNum} must be < origin #${fromNum}`);
          }
        }
      }
    }
  });

  it('2. Never labels unmoved (#5 to #5) or downward-shifted (#2 to #7) bullets as Promoted when bullet #1 moves to the bottom', () => {
    const masterProfile = {
      name: 'Test Candidate',
      summary: 'Experienced specialist delivering measurable operational outcomes.',
      skills: ['Operations', 'Compliance', 'Reporting'],
      experience: [
        {
          title: 'Operations Specialist',
          company: 'Global Enterprise Ltd',
          dates: '2021 – Present',
          bullets: [
            'Bullet one with low relevance score moved to bottom of role.',
            'Bullet two shifted down by one slot when bullet four was promoted.',
            'Bullet three shifted down by one slot when bullet four was promoted.',
            'Bullet four promoted to top position #1 for 6-second recruiter clarity.',
            'Bullet five stayed at exact index #5 without moving.'
          ]
        }
      ]
    };

    // Simulate bullet #4 moving to #1, bullet #1 moving to #4, and bullet #5 staying at #5
    const tailoredResume = {
      summary: 'Experienced specialist delivering measurable operational outcomes.',
      skills: [{ category: 'Core', skills: ['Operations', 'Compliance', 'Reporting'] }],
      experience: [
        {
          title: 'Operations Specialist',
          company: 'Global Enterprise Ltd',
          dates: '2021 – Present',
          bullets: [
            'Bullet four promoted to top position #1 for 6-second recruiter clarity.',
            'Bullet two shifted down by one slot when bullet four was promoted.',
            'Bullet three shifted down by one slot when bullet four was promoted.',
            'Bullet one with low relevance score moved to bottom of role.',
            'Bullet five stayed at exact index #5 without moving.'
          ]
        }
      ]
    };

    const diff = generateTailoringDiff({ masterProfile, tailoredResume });
    const bullets = diff.rolesDiff[0].bullets;

    // Bullet at tailored index 0 (was original index 3 -> #4 to #1) MUST be 'reordered'
    assert.equal(bullets[0].status, 'reordered');
    assert.match(bullets[0].changeReason, /Promoted from bullet #4 to #1/);

    // Bullets at indices 1, 2, 3, 4 either stayed at same index or shifted downward — NONE may be labeled 'reordered'
    for (let i = 1; i < bullets.length; i++) {
      assert.equal(bullets[i].status, 'unchanged', `Bullet at index ${i} (orig ${bullets[i].originalIndex}) should be 'unchanged', got '${bullets[i].status}' (${bullets[i].changeReason})`);
    }
  });

  it('3. Universal inferSkillCategory maps skills via token affinity and multi-domain rules with zero hardcoded 1-off SQL/Excel hacks', () => {
    assert.equal(inferSkillCategory('Triage', ['Clinical & Nursing Care', 'Healthcare IT']), 'Clinical & Nursing Care');
    assert.equal(inferSkillCategory('GAAP', ['Financial Reporting & Audit', 'Corporate Operations']), 'Financial Reporting & Audit');
    assert.equal(inferSkillCategory('AutoCAD', ['Engineering & CAD Systems', 'Project Delivery']), 'Engineering & CAD Systems');
    assert.equal(inferSkillCategory('PostgreSQL', ['SQL & Databases', 'Analytics & Visualization']), 'SQL & Databases');
  });

  it('4. Enforces zero hardcoded company/university/city tokens in production engines and verifies dead code purge + knowledge graph', () => {
    const rootDir = path.resolve(__dirname, '..');

    const filesToAudit = [
      'scripts/engine/local-resume-extractor.js',
      'scripts/engine/resume-to-profile.js',
      'scripts/engine/tailor-drafter.js',
      'scripts/engine/tailor-diff.js',
      'scripts/core/geo-helper.js',
      'scripts/admin/setup-wizard.js'
    ];
    const forbiddenRegex = /\b(?:Kakatiya|KITSW|Wipro|Barclays|Inizio|Paralucent|Snappay|Warangal|DENSE_RANK|Performance Analyzer|Tableau Server)\b/i;

    for (const rel of filesToAudit) {
      const content = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      const match = content.match(forbiddenRegex);
      assert.equal(match, null, `Found forbidden hardcoded token "${match ? match[0] : ''}" in ${rel}`);
    }

    const purgedPaths = [
      'scratch',
      'scripts/scripts_sahana',
      'scripts/core/profile-validator.js',
      'scripts/engine/ats-scorer.js',
      'tests/test-ats-scorer.test.js',
      'scripts/admin/export-applied-jobs.js',
      'scripts/build-global-cities.js',
      'prompts/tailor-cover-letter.txt',
      'prompts/cold-email.txt',
      'tracking',
      '.gsd'
    ];
    for (const rel of purgedPaths) {
      assert.equal(fs.existsSync(path.join(rootDir, rel)), false, `Expected stale path ${rel} to be permanently deleted`);
    }

    // Verify knowledge graph artifacts exist and are valid
    const graphPath = path.join(rootDir, '.planning/graphs/graph.json');
    const reportPath = path.join(rootDir, '.planning/graphs/GRAPH_REPORT.md');
    assert.equal(fs.existsSync(graphPath), true, 'Expected .planning/graphs/graph.json to exist');
    assert.equal(fs.existsSync(reportPath), true, 'Expected .planning/graphs/GRAPH_REPORT.md to exist');

    const graph = JSON.parse(fs.readFileSync(graphPath, 'utf8'));
    assert.ok(Array.isArray(graph.nodes) && graph.nodes.length >= 40, 'Knowledge graph must contain >= 40 active module nodes');
    assert.ok(Array.isArray(graph.edges) && graph.edges.length >= 60, 'Knowledge graph must contain >= 60 dependency edges');
  });
});

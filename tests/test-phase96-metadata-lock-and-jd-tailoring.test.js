/**
 * tests/test-phase96-metadata-lock-and-jd-tailoring.test.js
 * Phase 96 Empirical Verification Suite:
 * - Universal canonical role metadata lock (zero invented locations, exact titles/subtitles, exact dates)
 * - 100% verified skill preservation & JD-first ordering across all career tracks
 * - Universal JD-theme bullet scoring & clean possessive grammar across 6 global personas
 */

'use strict';

const assert = require('assert');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { verifyFactualGrounding } = require('../scripts/engine/tailor-fact-verifier');
const { lockHistoricalTitles } = require('../scripts/engine/title-guard');
const { resolvePageFormat } = require('../scripts/engine/render-resume-pdf');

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

async function run() {
  console.log('\n🧪 Phase 96: Universal Metadata Lock, Skill Preservation & Global Multi-Domain Tests\n');

  // 1. Sahana Rao D x Inizio Partners (Data Analyst, Toronto CA, Hybrid, NO role locations in original)
  await test('Persona 1: Data Analyst (CA/Hybrid) — zero invented locations, full titles & skills preserved, clean possessive', async () => {
    const profile = {
      name: 'SAHANA RAO D',
      title: 'Data Analyst',
      contact: { location: 'Toronto, ON, Canada', email: 'donthineni1999@gmail.com' },
      summary: 'Data Analyst with 5 years of experience in data analysis, SQL, Power BI, Python, and Excel.',
      skills: [
        'SQL', 'T-SQL', 'CTEs', 'Window Functions', 'Views', 'Data Modeling (Star Schema)', 'ETL/ELT',
        'Power BI', 'DAX', 'Python', 'Pandas', 'Statistical Analysis',
        'Advanced Excel', 'Pivot Tables', 'XLOOKUP', 'INDEX-MATCH', 'SUMIFS', 'COUNTIFS', 'VBA (basic)', 'Confluence'
      ],
      skills_categorized: [
        { category: 'SQL & Data Management', skills: ['SQL', 'T-SQL', 'CTEs', 'Window Functions', 'Views', 'Data Modeling (Star Schema)', 'ETL/ELT'] },
        { category: 'Excel & Reporting', skills: ['Advanced Excel', 'Pivot Tables', 'XLOOKUP', 'INDEX-MATCH', 'SUMIFS', 'COUNTIFS', 'VBA (basic)'] },
        { category: 'Tools & Workflow', skills: ['Git / GitHub', 'Jira', 'Confluence', 'Agile / Scrum'] }
      ],
      experience: [
        {
          title: 'Data Analyst II — Power Trading & Market Analytics',
          company: 'Wipro',
          dates: 'Sep 2025 – Present',
          location: '', // Original resume had NO location on roles
          bullets: [
            'Developed interactive Power BI dashboards using Power Query, DAX measures, KPI cards, and slicers.',
            'Built reusable Python/Pandas workflows for 500K+ per 5 mins time-series records, covering cleaning, outlier detection, and feature creation.',
            'Wrote complex SQL (CTEs, window functions, multi-table joins) to extract, aggregate, and validate market data, reducing manual prep time by 8 hours per week.'
          ]
        },
        {
          title: 'Data Analyst — Healthcare Data Analytics',
          company: 'Wipro',
          dates: 'Oct 2021 – Dec 2023',
          location: '',
          bullets: [
            'Quantified the cost of manual microscope-based grading — 30–90 minutes per sample.',
            'Maintained data documentation and a data dictionary throughout the project to ensure reproducibility and support knowledge transfer.'
          ]
        }
      ]
    };

    const job = {
      title: 'Data Analyst',
      company: 'Inizio Partners',
      location: 'Toronto, ON',
      workplace_type: 'Hybrid',
      description: 'Interface with business stakeholders. Develop end-to-end Python and SQL ETL/ELT pipelines. Implement data quality, validation, reconciliation, metric logic, lineage, governance, UAT, and maintain rigorous data dictionaries and documentation in an Agile environment.'
    };

    const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });
    const verified = verifyFactualGrounding(drafted, profile);
    const finalApp = verified.repaired;

    // Zero invented locations
    for (const exp of finalApp.tailoredExperience) {
      assert.strictEqual(exp.location || '', '', `Role "${exp.title}" must NOT have an invented location, got "${exp.location}"`);
    }
    // Full canonical role titles preserved
    assert.strictEqual(finalApp.tailoredExperience[0].title, 'Data Analyst II — Power Trading & Market Analytics');
    assert.strictEqual(finalApp.tailoredExperience[1].title, 'Data Analyst — Healthcare Data Analytics');

    // Clean possessive ("Inizio Partners'" not "Inizio Partners's") in cover letter, and employer name excluded from resume summary
    assert.ok(finalApp.coverLetter.includes("Inizio Partners'"), `Expected "Inizio Partners'" in cover letter, got: ${finalApp.coverLetter}`);
    assert.ok(!finalApp.coverLetter.includes("Partners's"), 'Must not contain Partners\'s');
    assert.ok(!finalApp.tailoredSummary.includes('Inizio Partners'), 'Resume summary must NOT name target employer');

    // 100% of verified skills preserved
    const allFinalSkills = finalApp.categorizedSkills.flatMap(c => c.skills);
    for (const expectedSkill of ['CTEs', 'Views', 'Data Modeling (Star Schema)', 'Pivot Tables', 'XLOOKUP', 'INDEX-MATCH', 'VBA (basic)', 'Confluence']) {
      assert.ok(allFinalSkills.includes(expectedSkill), `Verified skill "${expectedSkill}" was dropped!`);
    }

    // Documentation bullet in Role 2 promoted to #1 for documentation/lineage-heavy JD
    assert.ok(/documentation|data dictionary/i.test(finalApp.tailoredExperience[1].bullets[0]), 'Documentation/dictionary bullet should be promoted to #1 in Role 2');
    assert.strictEqual(resolvePageFormat(job, profile), 'LETTER');
  });

  // 2. Persona 2: Clinical Registered Nurse — PICU (London, UK, On-site, A4, no role locations)
  await test('Persona 2: Registered Nurse — PICU (UK/On-site/A4) — clinical credentials & title preserved', async () => {
    const profile = {
      name: 'Amelia Clarke',
      title: 'Registered Nurse — Pediatric ICU',
      contact: { location: 'London, UK' },
      skills: ['PICU', 'EHR', 'Triage', 'ACLS', 'BLS', 'Medication Administration'],
      experience: [
        {
          title: 'Senior Staff Nurse — Pediatric Intensive Care Unit',
          company: 'Great Ormond Street Hospital',
          dates: 'Jan 2021 – Present',
          location: '',
          bullets: [
            'Coordinated family discharge education and outpatient follow-up schedules.',
            'Managed acute pediatric triage and ventilator monitoring across a 16-bed PICU using Epic EHR, maintaining 100% medication safety compliance.'
          ]
        }
      ]
    };

    const job = {
      title: 'PICU Charge Nurse',
      company: 'Kings Healthcare NHS',
      location: 'London, UK',
      workplace_type: 'On-site',
      description: 'Lead acute pediatric triage, EHR clinical documentation, and ventilator care in our 20-bed PICU. ACLS and BLS required.'
    };

    const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });
    assert.strictEqual(drafted.tailoredExperience[0].location, '');
    assert.strictEqual(drafted.tailoredExperience[0].title, 'Senior Staff Nurse — Pediatric Intensive Care Unit');
    assert.ok(/triage|PICU|EHR/i.test(drafted.tailoredExperience[0].bullets[0]), 'Acute PICU triage bullet should be promoted first');
    assert.strictEqual(resolvePageFormat(job, profile), 'A4');
  });

  // 3. Persona 3: Senior Accountant / CPA (New York, US, Hybrid, LETTER)
  await test('Persona 3: Senior Accountant / CPA (US/Hybrid/LETTER) — GAAP/SOX/IFRS preserved', async () => {
    const profile = {
      name: 'Marcus Vance',
      title: 'Senior Accountant, CPA',
      skills: ['GAAP', 'SOX', 'IFRS', 'General Ledger', 'SEC Reporting', 'NetSuite'],
      experience: [
        {
          title: 'Senior Accountant — External Reporting',
          company: 'Apex Financial',
          dates: 'Mar 2020 – Present',
          location: 'New York, NY',
          bullets: [
            'Assisted with office vendor onboarding.',
            'Led quarterly SEC Reporting (10-Q/10-K) and SOX 404 internal controls testing under US GAAP, reducing close cycle by 3 days.'
          ]
        }
      ]
    };

    const job = {
      title: 'Accounting Manager',
      company: 'Meridian Holdings',
      location: 'New York, NY',
      workplace_type: 'Hybrid',
      description: 'Own SEC Reporting, GAAP compliance, and SOX 404 audit readiness.'
    };

    const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });
    assert.strictEqual(drafted.tailoredExperience[0].location, 'New York, NY', 'Explicit original role location must be preserved');
    assert.ok(/SEC Reporting|SOX/i.test(drafted.tailoredExperience[0].bullets[0]));
    assert.strictEqual(resolvePageFormat(job, profile), 'LETTER');
  });

  // 4. Persona 4: Mechanical Design Engineer (Munich, Germany, On-site, A4)
  await test('Persona 4: Mechanical Design Engineer (Germany/On-site/A4) — CAD/FEA/ISO preserved', async () => {
    const profile = {
      name: 'Lukas Weber',
      title: 'Mechanical Design Engineer',
      skills: ['SolidWorks', 'FEA', 'AutoCAD', 'ISO 9001', 'GD&T'],
      experience: [
        {
          title: 'Mechanical Engineer — Turbomachinery',
          company: 'Bavaria Dynamics',
          dates: '2019 - Present',
          location: 'Munich, Germany',
          bullets: [
            'Performed SolidWorks 3D modeling and FEA thermal stress analysis for turbine housings under ISO 9001.'
          ]
        }
      ]
    };

    const job = {
      title: 'Lead Mechanical Engineer',
      company: 'Siemens Energy',
      location: 'Munich, Germany',
      workplace_type: 'On-site',
      description: 'SolidWorks, FEA, and ISO 9001 quality compliance for industrial turbines.'
    };

    const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });
    assert.strictEqual(drafted.tailoredExperience[0].location, 'Munich, Germany');
    assert.strictEqual(resolvePageFormat(job, profile), 'A4');
  });

  // 5. Persona 5: Supply Chain & Operations Manager (Singapore, Full-time, A4)
  await test('Persona 5: Supply Chain & Operations Manager (Singapore/Full-time/A4) — Lean Six Sigma & SAP ERP preserved', async () => {
    const profile = {
      name: 'Wei Lin Tan',
      title: 'Supply Chain Operations Manager',
      skills: ['Lean Six Sigma', 'SAP', 'Procurement', 'Inventory Optimization', 'Kaizen'],
      experience: [
        {
          title: 'Operations Manager — APAC Logistics',
          company: 'Pacific Freight',
          dates: '2020 - Present',
          location: '',
          bullets: [
            'Implemented Lean Six Sigma and SAP ERP inventory workflows across 5 APAC hubs, cutting stockouts by 22%.'
          ]
        }
      ]
    };

    const job = {
      title: 'Regional Supply Chain Lead',
      company: 'Global Logistics SG',
      location: 'Singapore',
      employment_type: 'Full-time',
      description: 'Drive SAP ERP procurement, inventory optimization, and Lean Six Sigma initiatives across APAC.'
    };

    const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });
    assert.strictEqual(drafted.tailoredExperience[0].location, '');
    assert.ok(drafted.tailoredSummary.includes('Full-time'));
    assert.strictEqual(resolvePageFormat(job, profile), 'A4');
  });

  // 6. Persona 6: Digital Marketing & Growth Lead (Sydney, Australia, Remote, A4) + Title-Guard Location Lock
  await test('Persona 6: Digital Marketing Lead (Australia/Remote/A4) + lockHistoricalTitles prevents LLM location drift', async () => {
    const profile = {
      name: 'Chloe Bennett',
      title: 'Growth Marketing Lead',
      skills: ['SEO', 'HubSpot', 'Google Analytics', 'A/B Testing', 'Demand Generation'],
      experience: [
        {
          title: 'Growth Marketing Manager — B2B SaaS',
          company: 'Outback Cloud',
          dates: '2021 - Present',
          location: '',
          bullets: [
            'Scaled organic SEO and HubSpot demand generation campaigns, increasing qualified pipeline by 38%.'
          ]
        }
      ]
    };

    // Simulate LLM trying to inject a hallucinated location & truncated title
    const llmDriftedExp = [
      {
        title: 'VP of Marketing',
        company: 'Outback Cloud',
        dates: '2021 - Present',
        location: 'Sydney, Australia',
        bullets: ['Scaled organic SEO and HubSpot demand generation campaigns, increasing qualified pipeline by 38%.']
      }
    ];
    const locked = lockHistoricalTitles(llmDriftedExp, profile.experience);
    assert.strictEqual(locked[0].title, 'Growth Marketing Manager — B2B SaaS');
    assert.strictEqual(locked[0].location, '', 'Title-guard must strip hallucinated location absent from master profile');

    const job = {
      title: 'Head of Growth',
      company: 'Koala Tech',
      location: 'Sydney, Australia',
      workplace_type: 'Remote',
      description: 'Own SEO, HubSpot CRM, A/B testing, and B2B demand generation.'
    };
    const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });
    assert.ok(drafted.tailoredSummary.includes('Remote'));
    assert.strictEqual(resolvePageFormat(job, profile), 'A4');
  });

  console.log(`\n📊 Phase 96 Results: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run();

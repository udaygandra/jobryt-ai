'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { stripJobBoardBoilerplate } = require('../scripts/engine/jd-analyzer');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { draftTailoredApplication } = require('../scripts/engine/tailor-drafter');
const { verifyFactualGrounding } = require('../scripts/engine/tailor-fact-verifier');
const { lintTailoredOutput, cleanBulletCadence } = require('../scripts/engine/voice-dna');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');
const { parseRoleStructure } = require('../scripts/engine/title-guard');

describe('Phase 103 — Universal Scraped-JD Hygiene, Zero-Suffix Bullet Integrity, Lint Gate & Telemetry', () => {
  it('1. Strips salary, benefits, EEO, and Similar Job Postings boilerplate across scraped postings (zero garbled suffixes, zero clinical leak, zero employer leak)', async () => {
    const profile = {
      name: 'Alex Morgan',
      title: 'Data Analyst',
      years_of_experience: 4,
      summary: 'Data Analyst with 4 years of experience in SQL, Python, and data modeling across banking, energy, and healthcare.',
      skills: ['SQL', 'SQL Server', 'BigQuery', 'Python', 'Data Modeling', 'Data Quality', 'Row-Level Security', 'Jira', 'Confluence', 'Agile'],
      experience: [
        {
          title: 'Data Analyst',
          company: 'NorthStar Analytics',
          dates: 'Jan 2023 – Present',
          bullets: [
            'Built reusable Python/Pandas workflows for 500K+ per 5 mins time-series records, covering cleaning and outlier detection.',
            'Built role-based dashboards with row-level security scoping analysts to their assigned queue.',
            'Documented data definitions, mappings, and data dictionaries across engineering and business teams.'
          ]
        },
        {
          title: 'Junior Data Analyst',
          company: 'MedTech Systems',
          dates: 'Jun 2021 – Dec 2022',
          bullets: [
            'Analyzed lab turnaround metrics for clinical stakeholders and maintained a data dictionary.'
          ]
        }
      ]
    };

    const scrapedJob = {
      title: 'Data Analyst, IT)',
      company: 'IT Minds Inc.',
      location: 'Ottawa, ON',
      workplace_type: 'Hybrid',
      description: `
Overview
NOC 21223 — Database Analysts and Data Administrators
Salary: $42.00 per hour, 30 to 40 hours per week

Responsibilities
- Write complex SQL queries, stored procedures, and triggers in MySQL and SQL Server.
- Document data requirements, data definitions, and data access rules so unauthorized users cannot access sensitive data.
- Perform data modeling and automated data quality checks.

Requirements
- Bachelor's degree in IT or Computer Science
- Experience with SQL Server, MySQL, Python, and data modeling
- Familiarity with backup and recovery and network security policy

Benefits
- Comprehensive health insurance and dental plan
- Equal opportunity employer with reasonable accommodations

Similar job postings
- Analyst Informatics — Ottawa
- Senior Data Scientist — Toronto
`
    };

    const cleanJd = stripJobBoardBoilerplate(scrapedJob.description);
    assert.equal(/\bsalary\b|\$42\.00|similar job postings|analyst informatics|health insurance/i.test(cleanJd), false, 'Boilerplate & similar postings must be stripped');

    const extracted = extractRoleRequirements(scrapedJob.description, profile, { company: scrapedJob.company, jobTitle: scrapedJob.title });
    const candJoined = extracted.allCandidates.join(' | ').toLowerCase();
    assert.equal(/salary|hourly|informatics|health insurance/.test(candJoined), false, 'Extracted requirements must exclude salary & similar postings');

    const drafted = await draftTailoredApplication(profile, scrapedJob, { skipLlm: true });
    const verified = verifyFactualGrounding(drafted, profile, { company: scrapedJob.company });
    const finalApp = verified.repaired;

    // 1. Zero garbled "supporting ... objectives" suffixes anywhere
    for (const role of finalApp.tailoredExperience) {
      for (const b of role.bullets) {
        assert.equal(/supporting\s+.+?\s+objectives/i.test(b), false, `Garbled suffix found in bullet: ${b}`);
        assert.equal(/\b([a-z]{2,})\s+\1\b/i.test(b), false, `Repeated consecutive word found in bullet: ${b}`);
      }
    }

    // 2. Clean temporal cadence normalization
    const allBullets = finalApp.tailoredExperience.flatMap(r => r.bullets).join(' ');
    assert.match(allBullets, /500K\+ time-series records at 5-minute intervals/, 'Temporal cadence should normalize cleanly');

    // 3. Zero employer name, zero stray parenthesis, zero "clinical teams" in Resume Summary
    assert.equal(finalApp.tailoredSummary.includes('IT Minds'), false, 'Resume summary must NOT name target employer');
    assert.equal(/\bIT\)/.test(finalApp.tailoredSummary), false, 'Resume summary must NOT have unbalanced IT)');
    assert.equal(/clinical teams/i.test(finalApp.tailoredSummary), false, 'Benefits "health insurance" must NOT trigger "clinical teams"');
    assert.match(finalApp.tailoredSummary, /^[A-Z]/, 'Summary must start with uppercase letter');
  });

  it('2. Generalizes cleanly across 5 unseen global professions & job boards with zero profile-specific coupling', async () => {
    const scenarios = [
      {
        name: 'UK Clinical Nurse (NHS Jobs)',
        profile: {
          name: 'Claire Bennett',
          title: 'Registered Nurse',
          years_of_experience: 6,
          summary: 'Registered Nurse with 6 years of experience in acute care and triage across NHS hospital wards.',
          skills: ['Triage', 'BLS', 'ACLS', 'Epic EHR', 'Medication Administration', 'Clinical Audit'],
          experience: [{
            title: 'Registered Nurse',
            company: 'Royal Free Hospital',
            dates: '2020 – Present',
            bullets: ['Led rapid clinical triage and emergency resuscitation protocols using BLS and ACLS guidelines, cutting escalation time by 18%.']
          }]
        },
        job: {
          title: 'Clinical Quality Specialist',
          company: 'NHS Trust',
          location: 'London, UK',
          description: 'Responsibilities:\n- Lead acute clinical triage protocols and clinical quality audit governance.\n- Maintain Epic EHR documentation.\nSalary: £45,000 per annum\nSimilar job postings:\n- Ward Matron'
        }
      },
      {
        name: 'US Senior Financial Auditor / CPA (Indeed US)',
        profile: {
          name: 'Marcus Vance',
          title: 'Senior Financial Auditor',
          years_of_experience: 7,
          summary: 'Senior Financial Auditor with 7 years of experience in GAAP, SOX 404, and General Ledger across banking and manufacturing.',
          skills: ['GAAP', 'SOX 404', 'General Ledger', 'Internal Audit', 'SEC Reporting', 'SAP FICO'],
          experience: [{
            title: 'Senior Financial Auditor',
            company: 'Grant Thornton',
            dates: '2019 – Present',
            bullets: ['Executed GAAP reconciliation and General Ledger close across 14 subsidiaries, cutting close cycle by 3 days.']
          }]
        },
        job: {
          title: 'Internal Controls Manager',
          company: 'Apex Capital',
          location: 'Chicago, IL',
          description: 'Requirements:\n- GAAP general ledger close, account reconciliation, and SOX 404 internal control verification.\nBenefits:\n- 401k match, health insurance, equal opportunity employer.'
        }
      },
      {
        name: 'German Mechanical Engineer (Bundesagentur für Arbeit)',
        profile: {
          name: 'Lukas Weber',
          title: 'Mechanical Design Engineer',
          years_of_experience: 5,
          summary: 'Mechanical Design Engineer with 5 years of experience in SolidWorks, FEA, and ISO 9001 across automotive and energy.',
          skills: ['SolidWorks', 'ANSYS', 'FEA', 'ISO 9001', 'GD&T', 'DFM'],
          experience: [{
            title: 'Mechanical Design Engineer',
            company: 'Bosch GmbH',
            dates: '2021 – Present',
            bullets: ['Performed non-linear FEA and structural analysis in ANSYS, reducing prototype mass by 14%.']
          }]
        },
        job: {
          title: 'Structural Verification Engineer',
          company: 'Siemens Energy',
          location: 'Munich, Germany',
          description: 'Tasks:\n- Execute non-linear FEA structural design verification and ISO 9001 quality assurance auditing.'
        }
      },
      {
        name: 'Singapore Supply Chain Manager (MyCareersFuture)',
        profile: {
          name: 'Wei Lin Tan',
          title: 'Supply Chain Manager',
          years_of_experience: 8,
          summary: 'Supply Chain Manager with 8 years of experience in SAP ERP, Lean Six Sigma, and procurement across APAC logistics.',
          skills: ['SAP ERP', 'Lean Six Sigma', 'Procurement', 'Inventory Optimization', 'Demand Planning'],
          experience: [{
            title: 'Supply Chain Manager',
            company: 'PSA International',
            dates: '2018 – Present',
            bullets: ['Directed regional procurement and inventory planning across 12 hubs, lowering carrying costs by 16%.']
          }]
        },
        job: {
          title: 'Regional Procurement Lead',
          company: 'DBS Logistics',
          location: 'Singapore',
          description: 'Responsibilities:\n- Lead regional strategic procurement, demand planning, and Lean Six Sigma continuous improvement.\nSalary: SGD 9,500 / month'
        }
      },
      {
        name: 'Australian Legal & Privacy Counsel (SEEK AU)',
        profile: {
          name: 'Hannah Reid',
          title: 'Corporate Legal Counsel',
          years_of_experience: 6,
          summary: 'Corporate Legal Counsel with 6 years of experience in CLM, GDPR, and regulatory compliance across SaaS and fintech.',
          skills: ['Contract Management', 'CLM', 'GDPR', 'Regulatory Compliance', 'Due Diligence'],
          experience: [{
            title: 'Legal Counsel',
            company: 'Atlassian',
            dates: '2020 – Present',
            bullets: ['Led enterprise Contract Management (CLM) and GDPR privacy compliance audits across 40+ vendor agreements.']
          }]
        },
        job: {
          title: 'Privacy & Governance Officer',
          company: 'Macquarie Group',
          location: 'Sydney, Australia',
          description: 'Requirements:\n- Enterprise CLM contract governance and GDPR privacy compliance audits.'
        }
      }
    ];

    for (const sc of scenarios) {
      const drafted = await draftTailoredApplication(sc.profile, sc.job, { skipLlm: true });
      const verified = verifyFactualGrounding(drafted, sc.profile, { company: sc.job.company });
      const finalApp = verified.repaired;

      assert.equal(finalApp.tailoredSummary.includes(sc.job.company), false, `${sc.name}: Summary must not name target employer`);
      assert.ok(finalApp.tailoredSummary.startsWith(sc.profile.title), `${sc.name}: Summary must lead with verified title`);
      for (const role of finalApp.tailoredExperience) {
        for (const b of role.bullets) {
          assert.equal(/supporting\s+.+?\s+objectives/i.test(b), false, `${sc.name}: No garbled suffix allowed`);
        }
      }
    }
  });

  it('3. lintTailoredOutput repairs repeated words, unbalanced parens, employer leaks, and lowercase sentence starts', () => {
    const dirty = {
      targetRole: 'Data Analyst, IT)',
      tailoredSummary: 'data analyst with SQL and and Python experience. built models to support Acme Corp.\'s Data Analyst priorities.',
      tailoredExperience: [{
        title: 'Data Analyst',
        company: 'PastCo',
        bullets: [
          'wrote SQL queries and and validated data (including CTEs, supporting salary hour and hour hourly objectives.',
          'Processed 250k per 10 mins records cleanly.'
        ]
      }],
      coverLetter: 'dear Hiring Manager, i am applying to Acme Corp.'
    };

    const cleaned = lintTailoredOutput(dirty, { company: 'Acme Corp.' });
    assert.equal(cleaned.targetRole, 'Data Analyst, IT');
    assert.equal(/\band and\b/i.test(cleaned.tailoredSummary), false);
    assert.equal(/Acme Corp/i.test(cleaned.tailoredSummary), false);
    assert.match(cleaned.tailoredSummary, /^Data analyst/);
    assert.equal(/supporting .* objectives/i.test(cleaned.tailoredExperience[0].bullets[0]), false);
    assert.equal(/\band and\b/i.test(cleaned.tailoredExperience[0].bullets[0]), false);
    assert.match(cleaned.tailoredExperience[0].bullets[0], /^Wrote SQL/);
    assert.match(cleaned.tailoredExperience[0].bullets[1], /250k records at 10-minute intervals/);
  });

  it('4. parseRoleStructure strips stray closing parens and deduplicates repeated title fragments', () => {
    const parsed = parseRoleStructure('Data Analyst, IT) - Data Analyst');
    assert.equal(parsed.baseSegment, 'Data Analyst, IT');
    assert.equal(parsed.specialtyFocus, '');
  });

  it('5. computeKeywordCoverage reports baselineCoveragePct and tailoringLiftPct accurately', () => {
    const profile = {
      summary: 'Analyst experienced in SQL.',
      skills: ['SQL'],
      experience: [{ title: 'Analyst', company: 'Co', bullets: ['Wrote SQL queries.'] }]
    };
    const tailoredResume = {
      summary: 'Analyst experienced in SQL and Python data validation.',
      skills: [{ category: 'Core', skills: ['SQL', 'Python'] }],
      experience: [{ title: 'Analyst', company: 'Co', bullets: ['Wrote SQL and Python data validation checks.'] }]
    };
    const cov = computeKeywordCoverage({
      jdText: 'Requirements: SQL, Python, MySQL',
      jdRequirements: ['SQL', 'Python', 'MySQL'],
      tailoredResume,
      masterProfile: profile
    });
    assert.equal(cov.matchedCount, 2);
    assert.equal(cov.missingCount, 1);
    assert.equal(cov.baselineCoveragePct, 33);
    assert.equal(cov.coveragePct, 67);
    assert.equal(cov.tailoringLiftPct, 34);
  });
});

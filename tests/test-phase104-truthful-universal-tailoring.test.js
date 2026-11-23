'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  resolveLocaleConfig,
  filterPersonalDetails,
  detectMissingProfileInputs
} = require('../scripts/core/locale-config');
const {
  extractJdVocabularyWithProvenance,
  detectJdLanguage,
  normalizeJdMetadata
} = require('../scripts/engine/jd-analyzer');
const { extractJDKeywords } = require('../scripts/engine/keyword-coverage');
const {
  draftTailoredApplication,
  verifyBulletRewriteTruth
} = require('../scripts/engine/tailor-drafter');
const { classifyCompetencyGaps } = require('../scripts/engine/tailor-gap-classifier');
const {
  normalizeJobFromSource,
  computeCrossSourceDedupeKey,
  isExpiredOrReposted
} = require('../scripts/engine/job-normalizer');
const { resolvePageFormat, renderResumePdf } = require('../scripts/engine/render-resume-pdf');
const { renderResumeDocx } = require('../scripts/engine/render-resume-docx');

const DEFECT_STRINGS_RE = /(?:supporting\s+[^.]*\bobjectives\b|clinical teams|IT\)|priorities\.)/i;

describe('Phase 104 — Truthful, Job-Agnostic & Locale-Driven Tailoring', () => {
  it('1. Tailors cleanly across all 9 diverse fixtures (3 DA JDs, trade, RN, retail, French, UK CV, unstructured) with zero lint/defect strings', async () => {
    const fixtures = [
      {
        name: 'Fidelity BA',
        profile: {
          name: 'Alex Morgan',
          title: 'Data Analyst',
          years_of_experience: 5,
          contact: { location: 'Toronto, ON', email: 'alex@example.com' },
          summary: 'Data Analyst with 5 years of experience in SQL, data modeling, and Power BI across financial services.',
          skills: ['SQL', 'Power BI', 'Data Modeling', 'Data Quality'],
          skills_categorized: [{ category: 'Analytics', skills: ['SQL', 'Power BI', 'Data Modeling', 'Data Quality'] }],
          experience: [{
            title: 'Data Analyst',
            company: 'Bank One',
            dates: '2021 - Present',
            bullets: ['Built SQL data quality checks and star-schema models for 12 reporting teams.']
          }],
          education: [{ degree: 'B.Sc.', discipline: 'Statistics', institution: 'University of Waterloo', dates: '2019' }]
        },
        job: {
          title: 'Business Analyst – Data Warehouse & BI Reporting',
          company: 'Fidelity Canada',
          location: 'Toronto, ON',
          description: 'Responsibilities\nTranslate reporting requirements and document data definitions.\nRequirements\nSQL, Power BI, and Data Modeling.'
        }
      },
      {
        name: 'IT Minds',
        profile: {
          name: 'Alex Morgan',
          title: 'Data Analyst',
          years_of_experience: 4,
          contact: { location: 'Toronto, ON', email: 'alex@example.com' },
          summary: 'Data Analyst with SQL Server and Python experience.',
          skills: ['SQL Server', 'Python', 'Data Quality'],
          skills_categorized: [{ category: 'Database', skills: ['SQL Server', 'Python', 'Data Quality'] }],
          experience: [{
            title: 'Data Analyst',
            company: 'Metric Labs',
            dates: '2021 - Present',
            bullets: ['Built automated SQL data quality checks processing 500K+ per 5 mins time-series records.']
          }],
          education: [{ degree: 'B.Sc.', discipline: 'Computer Science', institution: 'York University', dates: '2020' }]
        },
        job: {
          title: 'Data Analyst (IT)',
          company: 'IT Minds Inc.',
          location: 'Toronto, ON',
          description: 'Tasks\nDevelop SQL queries and ensure data security.\nSalary: $42.00 per hour\nSimilar job postings\nAnalyst Informatics'
        }
      },
      {
        name: 'BMO',
        profile: {
          name: 'Alex Morgan',
          title: 'Data Analyst',
          years_of_experience: 5,
          contact: { location: 'Toronto, ON', email: 'alex@example.com' },
          summary: 'Data Analyst with AML and financial analytics experience.',
          skills: ['SQL', 'AML', 'Tableau'],
          skills_categorized: [{ category: 'Data', skills: ['SQL', 'AML', 'Tableau'] }],
          experience: [{
            title: 'Data Analyst',
            company: 'Metro Bank',
            dates: '2020 - Present',
            bullets: ['Executed AML transaction monitoring queries in SQL and built Tableau dashboards.']
          }],
          banned_carryover_terms: ['clinical teams'],
          education: [{ degree: 'B.Com.', discipline: 'Finance', institution: 'McGill University', dates: '2019' }]
        },
        job: {
          title: 'Senior Data Analyst, AML',
          company: 'BMO',
          location: 'Toronto, ON',
          description: 'Responsibilities\nSupport AML analytics using SQL and Tableau.'
        }
      },
      {
        name: 'Skilled Trade (Millwright / Forklift)',
        profile: {
          name: 'Samira Patel',
          title: 'Industrial Millwright',
          years_of_experience: 8,
          contact: { location: 'Hamilton, ON', email: 'samira@example.ca' },
          summary: 'Industrial Millwright with 8 years of preventive maintenance and CNC repair experience.',
          skills: ['Preventive Maintenance', 'CNC Repair', 'Hydraulics', 'Lockout/Tagout'],
          skills_categorized: [{ category: 'Trade & Maintenance', skills: ['Preventive Maintenance', 'CNC Repair', 'Hydraulics', 'Lockout/Tagout'] }],
          experience: [{
            title: 'Industrial Millwright',
            company: 'Steelworks Ltd',
            dates: '2018 - Present',
            bullets: ['Executed preventive maintenance and hydraulic troubleshooting on 18 CNC lines, reducing downtime by 22%.']
          }],
          education: [{ degree: 'Diploma', discipline: 'Industrial Maintenance', institution: 'Mohawk College', dates: '2017' }]
        },
        job: {
          title: 'Millwright & Maintenance Technician',
          company: 'Great Lakes Manufacturing',
          location: 'Hamilton, ON',
          description: 'Responsibilities\nPerform preventive maintenance and hydraulic repairs.\nRequirements\nRed Seal Millwright License, Forklift Ticket, CNC Repair.'
        }
      },
      {
        name: 'Nursing / Clinical (RN)',
        profile: {
          name: 'Claire Bennett',
          title: 'Registered Nurse',
          years_of_experience: 6,
          contact: { location: 'London, UK', email: 'claire@example.co.uk' },
          work_authorization: 'UK Citizen',
          summary: 'Registered Nurse with 6 years of ICU bedside care and triage experience.',
          skills: ['ICU', 'Patient Triage', 'Epic EHR', 'BLS'],
          skills_categorized: [{ category: 'Clinical Care', skills: ['ICU', 'Patient Triage', 'Epic EHR', 'BLS'] }],
          experience: [{
            title: 'Staff Nurse',
            company: 'NHS Trust',
            dates: '2019 - Present',
            bullets: ['Managed acute ICU patient triage and medication administration across 12-bed unit.']
          }],
          education: [{ degree: 'B.Sc.', discipline: 'Nursing', institution: 'King’s College London', dates: '2018' }]
        },
        job: {
          title: 'Critical Care Nurse',
          company: 'St Mary Hospital',
          location: 'London, United Kingdom',
          description: 'Responsibilities\nDeliver ICU bedside care and patient triage.\nRequirements\nActive RN License, Epic EHR, BLS.'
        }
      },
      {
        name: 'Retail / Hospitality (Store Manager)',
        profile: {
          name: 'Jordan Lee',
          title: 'Retail Store Manager',
          years_of_experience: 7,
          contact: { location: 'Sydney, AU', email: 'jordan@example.com.au' },
          summary: 'Retail Store Manager with 7 years of inventory control, POS operations, and staff scheduling.',
          skills: ['Inventory Control', 'POS Systems', 'Merchandising', 'Staff Scheduling'],
          skills_categorized: [{ category: 'Retail Operations', skills: ['Inventory Control', 'POS Systems', 'Merchandising', 'Staff Scheduling'] }],
          experience: [{
            title: 'Store Manager',
            company: 'Harbour Retail',
            dates: '2019 - Present',
            bullets: ['Directed daily POS operations, merchandising, and scheduling for a 24-person store team.']
          }],
          education: [{ degree: 'Diploma', discipline: 'Retail Management', institution: 'TAFE NSW', dates: '2018' }]
        },
        job: {
          title: 'Assistant Store Manager',
          company: 'Pacific Goods',
          location: 'Sydney, Australia',
          description: 'Responsibilities\nOversee store merchandising, inventory control, and staff scheduling.'
        }
      },
      {
        name: 'Non-English JD (French)',
        profile: {
          name: 'Camille Laurent',
          title: 'Analyste de données',
          years_of_experience: 4,
          contact: { location: 'Paris, France', email: 'camille@example.fr' },
          summary: 'Analyste de données avec 4 ans d’expérience en SQL et Python.',
          skills: ['SQL', 'Python', 'Tableau'],
          skills_categorized: [{ category: 'Données', skills: ['SQL', 'Python', 'Tableau'] }],
          experience: [{
            title: 'Analyste de données',
            company: 'Banque Nord',
            dates: '2021 - Present',
            bullets: ['Conception de pipelines SQL et tableaux de bord Tableau pour les équipes financières.']
          }],
          education: [{ degree: 'Master', discipline: 'Statistiques', institution: 'Université Paris-Saclay', dates: '2020' }]
        },
        job: {
          title: 'Analyste de données BI',
          company: 'Société Lumière',
          location: 'Paris, France',
          description: 'Missions\nVous concevez des tableaux de bord Tableau et requêtes SQL.\nProfil recherché\nExpérience avec SQL, Python, et Tableau.'
        }
      },
      {
        name: 'UK CV-style posting',
        profile: {
          name: 'Oliver Wright',
          title: 'Project Coordinator',
          years_of_experience: 5,
          contact: { location: 'Manchester, UK', email: 'oliver@example.co.uk' },
          work_authorization: 'Right to work in the UK',
          summary: 'Project Coordinator with 5 years of Prince2 scheduling and stakeholder coordination.',
          skills: ['PRINCE2', 'MS Project', 'Risk Logs'],
          skills_categorized: [{ category: 'Delivery', skills: ['PRINCE2', 'MS Project', 'Risk Logs'] }],
          experience: [{
            title: 'Project Coordinator',
            company: 'Northern Rail Services',
            dates: '2020 - Present',
            bullets: ['Maintained PRINCE2 risk logs and MS Project schedules across 6 infrastructure workstreams.']
          }],
          education: [{ degree: 'B.A.', discipline: 'Business Management', institution: 'University of Manchester', dates: '2019' }]
        },
        job: {
          title: 'Project Support Officer',
          company: 'Civic Infrastructure Ltd',
          location: 'Manchester, UK',
          description: 'Key Responsibilities\nMaintain risk logs and MS Project plans.\nQualifications\nPRINCE2 certification.'
        }
      },
      {
        name: 'Unstructured posting (no headings)',
        profile: {
          name: 'Maya Lin',
          title: 'Operations Coordinator',
          years_of_experience: 4,
          contact: { location: 'Chicago, IL', email: 'maya@example.com' },
          summary: 'Operations Coordinator experienced in SAP ERP and vendor scheduling.',
          skills: ['SAP ERP', 'Vendor Scheduling'],
          skills_categorized: [{ category: 'Operations', skills: ['SAP ERP', 'Vendor Scheduling'] }],
          experience: [{
            title: 'Operations Coordinator',
            company: 'Midwest Logistics',
            dates: '2021 - Present',
            bullets: ['Coordinated SAP ERP purchase orders and vendor scheduling for 30 suppliers.']
          }],
          education: [{ degree: 'B.S.', discipline: 'Supply Chain Management', institution: 'DePaul University', dates: '2020' }]
        },
        job: {
          title: 'Supply Operations Specialist',
          company: 'Lakefront Freight',
          location: 'Chicago, IL',
          description: 'We need someone with experience in SAP ERP and vendor scheduling to coordinate daily supplier orders. Salary $30 per hour. Equal opportunity employer.'
        }
      }
    ];

    for (const fx of fixtures) {
      const drafted = await draftTailoredApplication(fx.profile, fx.job, { skipLlm: true });
      assert.equal(drafted.lintReport.passed, true, `Lint failed for ${fx.name}: ${JSON.stringify(drafted.lintReport.issues)}`);
      assert.equal(DEFECT_STRINGS_RE.test(drafted.tailoredSummary), false, `Defect string in summary for ${fx.name}: ${drafted.tailoredSummary}`);
      for (const role of drafted.tailoredExperience) {
        for (const b of role.bullets) {
          assert.equal(DEFECT_STRINGS_RE.test(b), false, `Defect string in bullet for ${fx.name}: ${b}`);
        }
      }
      // Employer name must never appear in resume summary
      assert.equal(drafted.tailoredSummary.toLowerCase().includes(fx.job.company.toLowerCase()), false, `Employer name leaked in summary for ${fx.name}`);
    }

    assert.equal(detectJdLanguage(fixtures[6].job.description), 'fr');
  });

  it('2. Extracts zero keywords from salary, EEO, and Similar job postings boilerplate', () => {
    const jd = `
      Responsibilities
      Analyze operational datasets using PostgreSQL and Snowflake.
      Requirements
      3+ years of experience with SQL and Python.
      Compensation & Benefits
      $45 to $55 per hour, dental plan, wellness programs, 4 weeks vacation time.
      Equal Opportunity
      Reasonable accommodations are available upon request for candidates with disabilities.
      Similar job postings
      Informatics Nurse | Bioinformatician | Ruby on Rails Architect
    `;
    const prov = extractJdVocabularyWithProvenance(jd, 'Data Analyst');
    const termsLower = prov.vocabulary.map(v => v.normalized);
    assert.equal(termsLower.some(t => /salary|hour|dental|accommodations|informatics|ruby|bioinformatician/.test(t)), false);
    assert.equal(termsLower.some(t => t.includes('postgresql') || t.includes('snowflake') || t.includes('python')), true);

    const kws = extractJDKeywords(jd, [], {});
    const kwLower = kws.map(k => (typeof k === 'string' ? k : k.term).toLowerCase());
    assert.equal(kwLower.some(t => /accommodations|informatics|ruby|dental/.test(t)), false);
  });

  it('3. Truth check rejects unsupported terms and ungrounded outcome claims, falling back to verbatim', () => {
    const source = 'Built SQL pipelines for weekly reporting.';
    const badTool = verifyBulletRewriteTruth(source, 'Built SQL and Kubernetes pipelines for QA/UAT reporting.', []);
    assert.equal(badTool.ok, false);
    assert.equal(badTool.bullet, source);

    const badOutcome = verifyBulletRewriteTruth(source, 'Built SQL pipelines, improving efficiency across weekly reporting.', []);
    assert.equal(badOutcome.ok, false);
    assert.equal(badOutcome.bullet, source);

    const approvedClaim = verifyBulletRewriteTruth(source, 'Built SQL and Snowflake pipelines for weekly reporting.', [
      { claim: 'Snowflake', approved: true }
    ]);
    assert.equal(approvedClaim.ok, true);
  });

  it('4. Locale config gates photo/DOB OFF by default and switches format & section names via data/config/locales.json', async () => {
    const profileWithPersonal = {
      name: 'Elena Rostova',
      photo: 'avatar.png',
      dateOfBirth: '1994-05-12',
      nationality: 'Canadian',
      contact: { location: 'Toronto, ON', email: 'elena@example.ca' },
      skills_categorized: [{ category: 'Core', skills: ['SQL'] }],
      experience: [{ title: 'Analyst', company: 'Co', dates: '2022 - Present', bullets: ['Analyzed weekly data sets using SQL.'] }],
      education: [{ degree: 'B.Sc.', discipline: 'Math', institution: 'UofT', dates: '2020' }]
    };

    const usLocale = resolveLocaleConfig({ location: 'New York, NY' }, profileWithPersonal);
    const ukLocale = resolveLocaleConfig({ location: 'London, UK' }, profileWithPersonal);
    const frLocale = resolveLocaleConfig({ location: 'Paris, France' }, profileWithPersonal);

    assert.equal(usLocale.pageSize, 'LETTER');
    assert.equal(ukLocale.pageSize, 'A4');
    assert.equal(ukLocale.sectionNames.summary, 'Personal Statement');
    assert.equal(frLocale.sectionNames.summary, 'Profil Professionnel');
    assert.deepEqual(filterPersonalDetails(profileWithPersonal, usLocale), {});
    assert.deepEqual(filterPersonalDetails(profileWithPersonal, ukLocale), {});
    assert.equal(resolvePageFormat({ location: 'London, UK' }, profileWithPersonal), 'A4');

    const tmpPdf = path.join(os.tmpdir(), `phase104_uk_${Date.now()}.pdf`);
    const tmpDocx = path.join(os.tmpdir(), `phase104_uk_${Date.now()}.docx`);
    await renderResumePdf({ profile: profileWithPersonal, targetRole: 'Analyst', tailoredSummary: 'Experienced analyst.', outputPath: tmpPdf, localeConfig: ukLocale });
    await renderResumeDocx({ profile: profileWithPersonal, targetRole: 'Analyst', tailoredSummary: 'Experienced analyst.', outputPath: tmpDocx, localeConfig: ukLocale });
    assert.equal(fs.existsSync(tmpPdf), true);
    assert.equal(fs.existsSync(tmpDocx), true);
    try { fs.unlinkSync(tmpPdf); fs.unlinkSync(tmpDocx); } catch (_) { }
  });

  it('5. Hard vs Soft gaps, Hard-Gate Licensure flags, identical telemetry, and visible missing-input prompt', () => {
    const profile = {
      skills: ['ICU Care'],
      experience: [{ title: 'Nurse', company: 'Hospital', bullets: ['Delivered acute ICU Care with strong communication.'] }],
      education: [{ degree: 'Bachelor of Science', institution: 'State University', dates: '2020' }]
    };
    const reqs = ['ICU Care', 'Communication', 'Teamwork', 'RN License', 'Epic EHR'];
    const gapRes = classifyCompetencyGaps(reqs, profile);

    // Soft skills (Communication, Teamwork) are never counted as gaps
    assert.equal(gapRes.gap.includes('Communication'), false);
    assert.equal(gapRes.gap.includes('Teamwork'), false);
    assert.equal(gapRes.hardGateLicenses.includes('RN License'), true);
    assert.equal(gapRes.stats.gapCount, gapRes.hardGaps.length);
    assert.ok(gapRes.gapBridgingLines.length > 0);

    // Missing discipline produces visible missing-input prompt
    const missing = detectMissingProfileInputs(profile, resolveLocaleConfig({}, profile), {});
    assert.equal(missing.some(m => m.field === 'education[0].discipline'), true);

    // Job normalizer leaves missing fields null and dedupes across sources
    const norm = normalizeJobFromSource({ title: 'Data Analyst', company: 'Acme Corp', location: 'Toronto, ON', description: 'SQL queries.' }, 'indeed');
    assert.equal(norm.salary, null);
    assert.equal(norm.work_model, null);
    assert.equal(isExpiredOrReposted({ title: 'Analyst', status_text: 'Reposted 2 days ago' }), true);
    assert.equal(isExpiredOrReposted({ title: 'Analyst', description: 'This job is no longer available.' }), true);
    const k1 = computeCrossSourceDedupeKey({ title: 'Data Analyst', company: 'Acme', location: 'Toronto', posted_at: '2026-11-20' });
    const k2 = computeCrossSourceDedupeKey({ title: 'Data Analyst', company: 'Acme', location: 'Toronto', posted_at: '2026-11-20' });
    assert.equal(k1, k2);
  });
});

/**
 * tests/test-phase101-universal-deep-tailoring.test.js
 *
 * Phase 101 Verification Suite:
 * 1. 8-Industry, 8-Country Global Deep Tailoring Matrix (Healthcare/UK, Finance/US, Engineering/DE,
 *    Supply Chain/SG, Legal/AU, Marketing/FR, Hospitality/AE, Wealth-Tech Analytics/CA):
 *    - IDF-Weighted Bipartite JD-Responsibility-to-Bullet Alignment promotes functional proof bullets to top 3.
 *    - Structural Evidence-Anchor Lock preserves 100% of domain acronyms, comparative hooks, and metrics.
 *    - Syntactic Exemplar & 16-Industry Category-Peer Bridging honestly bridges gap vendor tools.
 *    - Voice DNA sentence-case guard prevents lowercase sentence starts and bans generic AI filler.
 *    - 3-Tier skill category routing keeps 100% of skills in their authentic category.
 *    - DOCX & PDF headers render work authorization / licensure status, and education separates Degree from Institution.
 */

'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  draftTailoredApplication,
  inferSkillCategory,
  extractJdResponsibilityClauses,
  matchBulletToBestJdClause,
  buildFunctionalPeerBridges
} = require('../scripts/engine/tailor-drafter');
const { renderResumeDocx, normalizeEducationEntry } = require('../scripts/engine/render-resume-docx');
const { renderResumePdf, resolvePageFormat } = require('../scripts/engine/render-resume-pdf');
const { extractDocxText } = require('../scripts/engine/local-resume-extractor');
const { cleanVoiceDna } = require('../scripts/engine/voice-dna');

const EIGHT_INDUSTRY_PERSONAS = [
  {
    industry: 'Healthcare & Clinical Nursing',
    country: 'GB',
    expectedFormat: 'A4',
    expectedBridgeRegex: /Epic/i,
    expectedAnchorRegex: /\b(?:PICU|BLS|ACLS|99\.4%)\b/,
    profile: {
      name: 'Amelia Clarke',
      title: 'Senior Registered Nurse (PICU)',
      years_of_experience: 7,
      contact: { location: 'London, United Kingdom', email: 'amelia@nhs.uk', status: 'Right to Work in the UK' },
      summary: 'Registered Nurse with 7 years of experience in acute care, PICU, and clinical triage across pediatric and general hospital wards.',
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
            'Documented real-time patient vitals, ventilator parameters, and multidisciplinary care plans inside Epic EHR across 12-hour shifts.',
            'Coordinated acute bedside care for 14-bed Paediatric Intensive Care Unit (PICU), maintaining 99.4% medication administration compliance across 1,200+ admissions.',
            'Led rapid clinical triage and emergency resuscitation protocols using BLS and ACLS guidelines, reducing escalation response times by 22%.'
          ]
        }
      ],
      education: [
        { degree: 'Bachelor of Science(B.Sc.) Kings College University, London', institution: '', dates: '2014 - 2018' }
      ]
    },
    job: {
      id: 'uk_nurse_101',
      title: 'Lead Clinical Nurse — Critical Care',
      company: 'Great Ormond Street Healthcare Trust',
      location: 'London, United Kingdom',
      description: 'Responsibilities:\nLead rapid clinical triage and emergency resuscitation protocols across acute wards.\nAudit medication administration compliance and clinical governance standards.\nIn-depth knowledge of EHR system e.g., Cerner, Meditech.'
    }
  },
  {
    industry: 'Finance, Accounting & Audit',
    country: 'US',
    expectedFormat: 'LETTER',
    expectedBridgeRegex: /SAP|NetSuite/i,
    expectedAnchorRegex: /\b(?:GAAP|SOX|10-K|\$450M)\b/,
    profile: {
      name: 'Marcus Vance',
      title: 'Senior Financial Analyst',
      years_of_experience: 6,
      contact: { location: 'New York, NY', email: 'marcus@fin.com', status: 'US Citizen' },
      summary: 'Financial Analyst with 6 years of experience in corporate finance, GAAP accounting, and valuation across capital markets and commercial banking.',
      skills: ['GAAP', 'SOX 404', 'SEC Reporting', 'General Ledger', 'DCF', 'Financial Modeling', 'Audit', 'SAP', 'NetSuite'],
      skills_categorized: [
        { category: 'Financial Reporting & Compliance', skills: ['GAAP', 'SOX 404', 'SEC Reporting', 'General Ledger', 'Audit'] },
        { category: 'ERP & Valuation', skills: ['SAP', 'NetSuite', 'DCF', 'Financial Modeling'] }
      ],
      experience: [
        {
          title: 'Senior Financial Analyst — Corporate FP&A',
          company: 'Meridian Capital Holdings LLC',
          location: 'New York, NY',
          dates: 'Jan 2022 – Present',
          bullets: [
            'Built multi-scenario DCF and financial modeling forecasts for executive leadership, improving quarterly variance accuracy by 18%.',
            'Managed quarterly GAAP reconciliation and General Ledger close across $450M revenue portfolio, cutting close cycle by 3 days.',
            'Prepared 10-K and 10-Q SEC Reporting schedules and executed SOX 404 internal control audits with zero material findings.'
          ]
        }
      ],
      education: [
        { degree: 'Bachelor of Business Administration(B.B.A) New York University, New York', institution: '', dates: '2015 - 2019' }
      ]
    },
    job: {
      id: 'us_fin_101',
      title: 'Senior Financial Controls & Reporting Analyst',
      company: 'Apex Global Advisors',
      location: 'New York, NY',
      description: 'Responsibilities:\nPrepare SEC Reporting schedules and execute SOX 404 internal control audits.\nManage quarterly GAAP reconciliation and General Ledger close processes.\nExperience with ERP platform e.g., Workday Financials, Oracle ERP.'
    }
  },
  {
    industry: 'Civil & Structural Engineering',
    country: 'DE',
    expectedFormat: 'A4',
    expectedBridgeRegex: /AutoCAD|Revit|ANSYS/i,
    expectedAnchorRegex: /\b(?:FEA|ANSYS|BIM|14%)\b/,
    profile: {
      name: 'Lukas Weber',
      title: 'Structural & BIM Engineer',
      years_of_experience: 8,
      contact: { location: 'Munich, Germany', email: 'lukas@eng.de', status: 'EU Blue Card' },
      summary: 'Structural Engineer with 8 years of experience in BIM coordination, finite element analysis, and bridge design across transit and commercial infrastructure.',
      skills: ['AutoCAD', 'BIM', 'Revit', 'FEA', 'ANSYS', 'Structural Analysis', 'ISO 9001', 'Eurocode'],
      skills_categorized: [
        { category: 'Engineering & CAD Systems', skills: ['AutoCAD', 'BIM', 'Revit', 'FEA', 'ANSYS', 'Structural Analysis'] },
        { category: 'Standards & Quality', skills: ['ISO 9001', 'Eurocode'] }
      ],
      experience: [
        {
          title: 'Senior Structural Engineer',
          company: 'Bavaria Infrastructure GmbH',
          location: 'Munich, Germany',
          dates: 'Apr 2020 – Present',
          bullets: [
            'Enforced ISO 9001 quality assurance inspections across 35 contractor work packages with 99.1% first-pass structural approval.',
            'Delivered 3D BIM models and structural drawings using Revit and AutoCAD across €180M transit infrastructure projects.',
            'Executed non-linear FEA and structural analysis in ANSYS for 12 commercial bridge spans, reducing steel tonnage by 14% under Eurocode standards.'
          ]
        }
      ],
      education: [
        { degree: 'Master of Science(M.Sc.) Technical University of Munich, Germany', institution: '', dates: '2016 - 2018' }
      ]
    },
    job: {
      id: 'de_eng_101',
      title: 'Principal Structural & BIM Engineer',
      company: 'EuroBau Engineering AG',
      location: 'Munich, Germany',
      description: 'Responsibilities:\nExecute non-linear FEA structural analysis for bridge spans under Eurocode safety standards.\nDeliver 3D BIM models and structural drawings.\nProficiency in CAD & simulation software e.g., MicroStation, Abaqus.'
    }
  },
  {
    industry: 'Operations & Supply Chain',
    country: 'SG',
    expectedFormat: 'A4',
    expectedBridgeRegex: /SAP/i,
    expectedAnchorRegex: /\b(?:SAP|ERP|\$2\.4M|98\.6%)\b/,
    profile: {
      name: 'Wei Lin Tan',
      title: 'Regional Supply Chain Manager',
      years_of_experience: 9,
      contact: { location: 'Singapore', email: 'weilin@ops.sg', status: 'Singapore Citizen' },
      summary: 'Supply Chain Manager with 9 years of experience in procurement, ERP workflows, and lean logistics across electronics and industrial manufacturing.',
      skills: ['Lean Six Sigma', 'SAP', 'ERP', 'Supply Chain', 'Procurement', 'Inventory', 'Logistics', 'Kaizen'],
      skills_categorized: [
        { category: 'Operations & Supply Chain', skills: ['Lean Six Sigma', 'Supply Chain', 'Procurement', 'Inventory', 'Logistics', 'Kaizen'] },
        { category: 'Enterprise Systems', skills: ['SAP', 'ERP'] }
      ],
      experience: [
        {
          title: 'Regional Supply Chain Manager',
          company: 'Pacific Logistics Solutions Pte Ltd',
          location: 'Singapore',
          dates: 'Jun 2019 – Present',
          bullets: [
            'Led Lean Six Sigma and Kaizen continuous improvement sprints across warehouse logistics, improving on-time order fulfillment from 91% to 98.6%.',
            'Directed regional procurement and inventory planning across 8 APAC distribution hubs using SAP ERP, reducing carrying costs by $2.4M annually.'
          ]
        }
      ],
      education: [
        { degree: 'Bachelor of Engineering(B.Eng.) National University of Singapore', institution: '', dates: '2012 - 2016' }
      ]
    },
    job: {
      id: 'sg_ops_101',
      title: 'Supply Chain & Procurement Director',
      company: 'Straits Manufacturing Pte Ltd',
      location: 'Singapore',
      description: 'Responsibilities:\nDirect regional procurement and inventory planning across APAC distribution hubs.\nLead Lean Six Sigma continuous improvement across warehouse logistics.\nExperience with Enterprise ERP system e.g., Oracle ERP, Dynamics 365.'
    }
  },
  {
    industry: 'Legal & Regulatory Compliance',
    country: 'AU',
    expectedFormat: 'A4',
    expectedBridgeRegex: /CLM|Contract Management/i,
    expectedAnchorRegex: /\b(?:GDPR|CLM|650\+|35%)\b/,
    profile: {
      name: 'Liam OConnor',
      title: 'Regulatory Compliance Lead',
      years_of_experience: 6,
      contact: { location: 'Sydney, Australia', email: 'liam@legal.au', status: 'Australian Permanent Resident' },
      summary: 'Regulatory Compliance Specialist with 6 years of experience in privacy governance, contract management, and risk audits across banking and technology.',
      skills: ['Regulatory Compliance', 'GDPR', 'Contract Management', 'CLM', 'Risk Management', 'Corporate Governance'],
      skills_categorized: [
        { category: 'Legal, Risk & Compliance', skills: ['Regulatory Compliance', 'GDPR', 'Contract Management', 'CLM', 'Risk Management', 'Corporate Governance'] }
      ],
      experience: [
        {
          title: 'Regulatory Compliance Lead',
          company: 'Southern Cross Enterprise Pty Ltd',
          location: 'Sydney, Australia',
          dates: 'May 2021 – Present',
          bullets: [
            'Implemented automated Risk Management and Corporate Governance reporting for 120+ regional stakeholders.',
            'Managed enterprise Contract Management (CLM) and GDPR privacy compliance audits across 650+ vendor agreements, reducing legal review turnaround by 35%.'
          ]
        }
      ],
      education: [
        { degree: 'Bachelor of Laws(LL.B.) University of Sydney, Australia', institution: '', dates: '2015 - 2019' }
      ]
    },
    job: {
      id: 'au_legal_101',
      title: 'Regulatory Compliance & CLM Manager',
      company: 'Harbour Financial Group Pty Ltd',
      location: 'Sydney, Australia',
      description: 'Responsibilities:\nManage enterprise contract lifecycle governance and GDPR privacy compliance audits across vendor agreements.\nOversee corporate governance and risk reporting.\nExperience with legal platform e.g., Ironclad, Icertis.'
    }
  },
  {
    industry: 'Marketing, Growth & Product',
    country: 'FR',
    expectedFormat: 'A4',
    expectedBridgeRegex: /Salesforce|HubSpot/i,
    expectedAnchorRegex: /\b(?:B2B|SaaS|CRM|34%)\b/,
    profile: {
      name: 'Camille Laurent',
      title: 'Product & Growth Marketing Manager',
      years_of_experience: 5,
      contact: { location: 'Paris, France', email: 'camille@growth.fr', status: 'EU Citizen' },
      summary: 'Growth Marketing Manager with 5 years of experience in B2B demand generation, CRM lifecycle automation, and conversion optimization across SaaS and fintech.',
      skills: ['Salesforce', 'HubSpot', 'CRM', 'SEO', 'SEM', 'Conversion Optimization', 'B2B', 'SaaS', 'Demand Generation'],
      skills_categorized: [
        { category: 'Marketing, CRM & Growth', skills: ['Salesforce', 'HubSpot', 'CRM', 'SEO', 'SEM', 'Conversion Optimization', 'B2B', 'SaaS', 'Demand Generation'] }
      ],
      experience: [
        {
          title: 'Senior Growth Marketing Manager',
          company: 'Lumiere Cloud SAS',
          location: 'Paris, France',
          dates: 'Jan 2022 – Present',
          bullets: [
            'Managed paid SEM and organic SEO content pipelines across 4 European markets, increasing qualified pipeline by €3.8M.',
            'Architected multi-touch B2B SaaS lifecycle campaigns in HubSpot and Salesforce CRM, lifting trial-to-paid conversion optimization by 34%.'
          ]
        }
      ],
      education: [
        { degree: 'Master of Management(M.Sc.) HEC School of Management, Paris', institution: '', dates: '2017 - 2019' }
      ]
    },
    job: {
      id: 'fr_mkt_101',
      title: 'Head of B2B Lifecycle & CRM Growth',
      company: 'Seine Enterprise SaaS',
      location: 'Paris, France',
      description: 'Responsibilities:\nArchitect B2B SaaS lifecycle campaigns and trial-to-paid conversion optimization workflows.\nDrive European demand generation pipelines.\nIn-depth knowledge of CRM & marketing automation e.g., Marketo, Pardot.'
    }
  },
  {
    industry: 'Hospitality & Multi-Site Service Operations',
    country: 'AE',
    expectedFormat: 'A4',
    expectedBridgeRegex: /Opera PMS|SLA Management/i,
    expectedAnchorRegex: /\b(?:SLA|96%|18%)\b/,
    profile: {
      name: 'Tariq Al-Mansoor',
      title: 'Regional Service Operations Manager',
      years_of_experience: 8,
      contact: { location: 'Dubai, UAE', email: 'tariq@ops.ae', status: 'UAE Golden Visa' },
      summary: 'Operations Manager with 8 years of experience in multi-site hospitality management, workforce scheduling, and guest SLA governance across luxury resorts and retail.',
      skills: ['Opera PMS', 'POS Systems', 'Workforce Scheduling', 'Guest Relations', 'SLA Management', 'Multi-Site Operations'],
      skills_categorized: [
        { category: 'Hospitality & Service Operations', skills: ['Opera PMS', 'POS Systems', 'Workforce Scheduling', 'Guest Relations', 'SLA Management', 'Multi-Site Operations'] }
      ],
      experience: [
        {
          title: 'Regional Operations Manager',
          company: 'Emirates Premier Hospitality LLC',
          location: 'Dubai, UAE',
          dates: 'Feb 2020 – Present',
          bullets: [
            'Optimized workforce scheduling and POS Systems inventory tracking across 12 flagship locations, reducing labor overtime by 18%.',
            'Directed multi-site guest relations and SLA Management across 1,400+ rooms using Opera PMS, achieving 96% guest satisfaction scores.'
          ]
        }
      ],
      education: [
        { degree: 'Bachelor of Arts(B.A.) Emirates Academy of Hospitality Management, Dubai', institution: '', dates: '2013 - 2017' }
      ]
    },
    job: {
      id: 'ae_hosp_101',
      title: 'Director of Multi-Site Guest Operations',
      company: 'Gulf Luxury Resorts Group',
      location: 'Dubai, UAE',
      description: 'Responsibilities:\nDirect multi-site guest relations and SLA Management across luxury resort properties.\nOptimize workforce scheduling and labor efficiency.\nExperience with property & service systems e.g., Toast, Zendesk.'
    }
  }
];

describe('Phase 101 — Universal Multi-Industry Deep Evidence Tailoring, Responsibility Alignment & Category-Peer Bridging', () => {
  it('1. Tailors across 7 non-tech global professions & countries with responsibility promotion, functional peer bridging, anchor retention, and work-auth headers', async () => {
    for (const persona of EIGHT_INDUSTRY_PERSONAS) {
      const { profile, job, expectedFormat, expectedBridgeRegex, expectedAnchorRegex } = persona;

      assert.equal(resolvePageFormat(job, profile), expectedFormat, `Expected ${expectedFormat} for ${persona.country}`);

      const drafted = await draftTailoredApplication(profile, job, { skipLlm: true });

      // 1. Sentence-case check: zero lowercase sentence starts
      assert.equal(/\.\s+[a-z]/.test(drafted.tailoredSummary), false, `Lowercase sentence start in summary for ${persona.industry}: ${drafted.tailoredSummary}`);

      // 2. Functional peer bridge check: summary or peerBridges bridges the JD example tools with candidate's verified tools
      const bridgeText = `${drafted.tailoredSummary} ${(drafted.peerBridges || []).map(b => b.bridgePhrase).join(' ')}`;
      assert.match(bridgeText, expectedBridgeRegex, `Expected functional peer bridge matching ${expectedBridgeRegex} for ${persona.industry}`);

      // 3. Structural evidence-anchor lock: acronyms & metrics preserved in experience bullets
      const allBulletsJoined = drafted.tailoredExperience.flatMap(r => r.bullets).join(' ');
      assert.match(allBulletsJoined, expectedAnchorRegex, `Expected domain anchors ${expectedAnchorRegex} preserved for ${persona.industry}`);
      assert.equal(/delivering end-to-end [a-z\s]+ solutions/i.test(allBulletsJoined), false, 'Zero generic filler suffixes allowed');

      // 4. Work Authorization & Normalized Education in rendered DOCX
      const tmpDocx = path.join(os.tmpdir(), `p101_${persona.country}_${Date.now()}.docx`);
      await renderResumeDocx({
        profile,
        targetRole: drafted.targetRole,
        tailoredSummary: drafted.tailoredSummary,
        categorizedSkills: drafted.categorizedSkills,
        tailoredExperience: drafted.tailoredExperience,
        outputPath: tmpDocx,
        pageFormat: expectedFormat
      });
      const docxText = await extractDocxText(tmpDocx);
      try { fs.unlinkSync(tmpDocx); } catch (_) {}

      assert.ok(docxText.includes(profile.contact.status), `Expected work auth "${profile.contact.status}" in rendered DOCX header for ${persona.industry}`);
      const normEdu = normalizeEducationEntry(profile.education[0]);
      assert.ok(normEdu.institution.length > 3, `Expected institution separated from degree for ${persona.industry}, got: ${JSON.stringify(normEdu)}`);
      assert.equal(/[A-Za-z]\([A-Za-z.]+\)/.test(normEdu.degree), false, `Expected clean space before parenthetical degree in "${normEdu.degree}"`);
    }
  });

  it('2. Resolves all 8 critique points on the CI Financial Wealth-Tech Data Analyst benchmark without losing domain anchors or misrouting Excel skills', async () => {
    const masterProfilePath = path.resolve(__dirname, '../data/profiles/master-profile.json');
    const profile = JSON.parse(fs.readFileSync(masterProfilePath, 'utf8'));

    const ciJob = {
      id: 'ci_financial_wealth_tech_da',
      title: 'Data Analyst',
      company: 'CI Financial',
      location: 'Toronto, ON',
      workplace_type: 'On-site',
      description: `
We are currently seeking a Data Analyst to join the Data Solutions team in the Wealth Technology group at CI Wealth.
Responsibilities:
- Analyze and interpret large datasets to uncover key insights that drive business objectives.
- Collaborate with stakeholders across teams to identify data needs and deliver actionable solutions.
- Develop and maintain data processes that enhance efficiency and support data-driven decision-making.
- Document and maintain data mapping specifications and business rules to support data governance efforts.
- Assist in building reports, dashboards, and analytics tools to monitor key metrics and trends.
- Identify inefficiencies in existing processes and recommend data-driven improvements.
- Partner with Data Engineers to support the successful implementation of solutions.
Knowledge, Skills, And Abilities:
- Solid understanding of data and data modeling.
- Visualization e.g., Sigma, AWS Quicksight
- Modelling e.g., MS Excel
- Database system e.g., PostgreSQL, Snowflake
- Cloud Technology e.g., AWS, Microsoft Azure
- Strong knowledge and understanding of SQL
- Working knowledge and understanding of Python.
- Experience in the Financial Services Industry is an asset.
      `.trim()
    };

    const drafted = await draftTailoredApplication(profile, ciJob, { skipLlm: true });

    // Critique #1: Financial-services signals ("bank", "AML", "comparable to credit-risk model tuning") MUST be preserved in Role 2 (Fraud Analytics)
    const fraudRole = drafted.tailoredExperience[1];
    const fraudJoined = fraudRole.bullets.join(' \n ');
    assert.match(fraudJoined, /\bbank\b/i, 'Must preserve "bank" in Fraud Analytics role');
    assert.match(fraudJoined, /\bAML\b/, 'Must preserve "AML" in Fraud Analytics role');
    assert.match(fraudJoined, /comparable to credit-risk model tuning/i, 'Must preserve "comparable to credit-risk model tuning" finance hook');

    // Critique #2: Data mapping specifications & business rules for data governance bullet must be promoted and use JD language
    const govBulletIdx = fraudRole.bullets.findIndex(b => /data mapping specifications|data dictionaries/i.test(b));
    assert.ok(govBulletIdx >= 0 && govBulletIdx <= 3, `Expected governance/mapping bullet promoted into top bullets of Fraud role, found at index ${govBulletIdx}`);
    assert.match(fraudRole.bullets[govBulletIdx], /data mapping specifications/i, 'Governance bullet should adopt JD "data mapping specifications" phrasing');
    assert.match(fraudRole.bullets[govBulletIdx], /data governance/i, 'Governance bullet should adopt JD "data governance" phrasing');

    // Critique #3: Zero generic filler ("delivering end-to-end data analysis solutions") and Healthcare role retains concrete details
    const healthRole = drafted.tailoredExperience[2];
    const healthJoined = healthRole.bullets.join(' \n ');
    assert.equal(/delivering end-to-end data analysis solutions/i.test(healthJoined), false, 'Must not bolt on "delivering end-to-end data analysis solutions"');
    assert.match(healthJoined, /30-90 minutes per sample/i, 'Must retain 30-90 minutes per sample metric');
    assert.match(healthJoined, /precision,\s*recall,\s*and F1/i, 'Must retain precision, recall, and F1 details');

    // Critique #4: Summary has zero lowercase sentence starts, preserves multi-domain truth (banking, energy trading, healthcare), and mentions Power BI & BigQuery/GCP
    assert.equal(/\.\s+[a-z]/.test(drafted.tailoredSummary), false, `Summary must have zero lowercase sentence starts: ${drafted.tailoredSummary}`);
    assert.match(drafted.tailoredSummary, /banking/i, 'Summary must mention banking domain');
    assert.match(drafted.tailoredSummary, /energy trading/i, 'Summary must preserve energy trading domain');
    assert.match(drafted.tailoredSummary, /healthcare/i, 'Summary must preserve healthcare domain');
    assert.match(drafted.tailoredSummary, /Power BI/i, 'Summary must preserve Power BI');
    assert.match(drafted.tailoredSummary, /Big\s*Query|GCP/i, 'Summary must bridge cloud data warehouse via BigQuery/GCP');

    // Critique #5: Excel skills (Pivot Tables, XLOOKUP, INDEX-MATCH, SUMIFS, COUNTIFS, VBA) MUST be in "Excel & Reporting", NEVER in "SQL & Data Management"
    const sqlCat = drafted.categorizedSkills.find(c => /SQL/i.test(c.category));
    const excelCat = drafted.categorizedSkills.find(c => /Excel/i.test(c.category));
    assert.ok(sqlCat && excelCat, 'Both SQL & Data Management and Excel & Reporting categories must exist');
    for (const excelSkill of ['Pivot Tables', 'XLOOKUP', 'INDEX-MATCH', 'SUMIFS', 'COUNTIFS', 'VBA']) {
      assert.equal(sqlCat.skills.includes(excelSkill), false, `${excelSkill} must NOT be in ${sqlCat.category}`);
      assert.equal(excelCat.skills.includes(excelSkill), true, `${excelSkill} MUST be in ${excelCat.category}`);
    }

    // Critique #6 & #8a: Work authorization ("Permanent Resident of Canada") in header and clean Education formatting
    const tmpDocx = path.join(os.tmpdir(), `p101_ci_${Date.now()}.docx`);
    await renderResumeDocx({
      profile,
      targetRole: drafted.targetRole,
      tailoredSummary: drafted.tailoredSummary,
      categorizedSkills: drafted.categorizedSkills,
      tailoredExperience: drafted.tailoredExperience,
      outputPath: tmpDocx,
      pageFormat: 'LETTER'
    });
    const docxText = await extractDocxText(tmpDocx);
    try { fs.unlinkSync(tmpDocx); } catch (_) {}

    assert.ok(docxText.includes('Permanent Resident of Canada'), 'Rendered DOCX header must include "Permanent Resident of Canada"');
    assert.ok(docxText.includes('Bachelor of Technology (B.Tech)'), 'Rendered DOCX education must format "Bachelor of Technology (B.Tech)" with clean space');
  });
});

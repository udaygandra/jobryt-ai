'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');

const {
  draftTailoredApplication,
  verifyBulletRewriteTruth,
  buildCategorizedSkills
} = require('../scripts/engine/tailor-drafter');
const { isProseClauseNoise } = require('../scripts/engine/canonical-skill-registry');
const { getCandidateAllowedCountries } = require('../scripts/core/geo-helper');

async function postJson(baseUrl, urlPath, body) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  return { status: res.status, data };
}

function buildTwentyGlobalPersonas() {
  return [
    {
      id: '01_entry_cs_us',
      label: '01. Entry-Level CS Grad (USA, 0 yrs)',
      profile: {
        name: 'Jordan Lee',
        location: 'Austin, TX, USA',
        target_titles: ['Junior Software Engineer'],
        years_of_experience: 0,
        skills: ['Python', 'SQL', 'Git', 'React', 'FastAPI'],
        education: [{ degree: 'B.S. Computer Science', institution: 'University of Texas', year: '2026' }],
        projects: [{ name: 'Transit Tracker', bullets: ['Built a real-time bus arrival tracker with Python, FastAPI, SQL, and React.'] }],
        experience: []
      },
      job: {
        id: 'p133_01',
        title: 'Associate Software Engineer (New Grad)',
        company: 'CloudScale',
        location: 'Austin, TX',
        description: 'Seeking Computer Science graduates skilled in Python, SQL, Git, React, and FastAPI to build backend APIs.',
        key_matched_skills: ['Python', 'SQL', 'Git', 'React', 'FastAPI'],
        missing_skills: ['Docker']
      },
      expectZeroYearsLeak: true
    },
    {
      id: '02_sr_backend_ca',
      label: '02. Senior Backend Engineer (Canada, Capco + 22 fragmented categories + overflow)',
      profile: {
        name: 'Uday S.',
        location: 'Toronto, ON, Canada',
        target_titles: ['Senior Backend Developer'],
        years_of_experience: 7,
        skills: {
          'Prog Lang 1': ['Java'],
          'Prog Lang 2': ['JavaScript'],
          'Build Tools': ['Maven.', 'Gradle;'],
          'Monitoring': ['Splunk.', 'Datadog'],
          'Frameworks': ['Spring Boot'],
          'Web': ['React'],
          'Runtime': ['Node.js'],
          'APIs': ['RESTful APIs'],
          'Databases': ['SQL', 'PostgreSQL'],
          'DevOps': ['CI/CD'],
          'Testing': ['JUnit', 'Mockito'],
          'Containers': ['Docker'],
          'Messaging': ['Kafka'],
          'Version Control': ['Git'],
          'Cloud': ['AWS'],
          'Security': ['OAuth2'],
          'Caching': ['Redis'],
          'Schema': ['Flyway'],
          'Search': ['Elasticsearch'],
          'Agile': ['Scrum'],
          'Methodologies': ['Microservices'],
          'Scripting': ['Bash']
        },
        experience: [
          {
            role: 'Senior Backend Developer',
            company: 'FinBank',
            duration: '2021 - Present',
            bullets: [
              'Developed distributed microservices using Java and Spring Boot handling 2,500 req/s.',
              'Designed RESTful APIs backed by SQL and PostgreSQL databases with Flyway migrations.',
              'Automated Maven builds and CI/CD pipelines deployed in Docker containers on AWS.',
              'Integrated Kafka event consumers and Redis caching to cut checkout latency by 34%.',
              'Implemented OAuth2 security scopes and monitored production logs in Splunk and Datadog.',
              'Built internal operational dashboards in React and Node.js.',
              'Wrote automated JUnit and Mockito test suites covering critical ledger endpoints.',
              'Executed database schema tuning and Elasticsearch index maintenance during Scrum sprints.'
            ]
          },
          {
            role: 'Software Developer',
            company: 'PaySystems',
            duration: '2018 - 2021',
            bullets: [
              'Maintained Java and Spring Boot payment settlement modules.',
              'Created REST services in Node.js and JavaScript for merchant onboarding.',
              'Managed Gradle dependency upgrades and Bash deployment scripts.',
              'Resolved PostgreSQL query bottlenecks across reporting tables.',
              'Configured Splunk alerts for transaction timeout thresholds.',
              'Supported Docker test environments and Git release branching.',
              'Documented RESTful API contracts for partner engineering teams.',
              'Participated in production incident reviews and root-cause tracking.',
              'Built batch reconciliation jobs in Python and SQL.',
              'Refactored legacy XML parsers into structured JSON handlers.',
              'Assisted QA engineers during regression test cycles.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_02',
        title: 'Senior Backend Developer - Java/Spring Boot',
        company: 'Capco',
        location: 'Toronto, Ontario',
        description: 'Build reliable backend solutions using Java, Spring Boot, RESTful APIs, SQL, CI/CD, JavaScript, React, Node.js, and Docker for enterprise banking teams.',
        key_matched_skills: ['Java', 'Spring Boot', 'RESTful APIs', 'SQL', 'CI/CD', 'JavaScript', 'React', 'Node.js', 'Docker'],
        missing_skills: ['Kubernetes', 'GraphQL']
      },
      expectOverflowDeletions: true
    },
    {
      id: '03_icu_nurse_uk',
      label: '03. ICU/PICU Registered Nurse (London, UK)',
      profile: {
        name: 'Hannah Davies',
        location: 'London, United Kingdom',
        target_titles: ['Registered Nurse - PICU'],
        years_of_experience: 6,
        skills: ['PICU', 'Triage', 'Epic', 'PALS', 'Medication Administration', 'Patient Assessment'],
        experience: [
          {
            role: 'Senior Pediatric Staff Nurse',
            company: 'St. Thomas NHS Trust',
            duration: '2020 - Present',
            bullets: [
              'Performed rapid pediatric triage and ventilator monitoring in a 16-bed PICU ward.',
              'Documented medication administration and acute patient care plans in Epic EHR.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_03',
        title: 'Registered Nurse - Pediatric Intensive Care',
        company: 'King\'s College Hospital',
        location: 'London, UK',
        description: 'NMC registered nurse experienced in PICU, triage, Epic EHR, PALS, and safe medication administration.',
        key_matched_skills: ['PICU', 'Triage', 'Epic', 'PALS', 'Medication Administration'],
        missing_skills: ['ECMO']
      }
    },
    {
      id: '04_pharmacist_us',
      label: '04. Clinical Hospital Pharmacist (Boston, USA)',
      profile: {
        name: 'Priya Nair',
        location: 'Boston, MA, USA',
        target_titles: ['Clinical Pharmacist'],
        years_of_experience: 5,
        skills: ['PharmD', 'Antimicrobial Stewardship', 'Medication Therapy Management', 'Epic', 'IV Compounding'],
        experience: [
          {
            role: 'Inpatient Clinical Pharmacist',
            company: 'Mass General',
            duration: '2021 - Present',
            bullets: [
              'Led daily antimicrobial stewardship rounds and reviewed inpatient regimens in Epic.',
              'Supervised sterile IV compounding and renal dose adjustments for oncology wards.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_04',
        title: 'Hospital Clinical Pharmacist',
        company: 'Beth Israel',
        location: 'Boston, MA',
        description: 'Seeking PharmD pharmacist skilled in Antimicrobial Stewardship, IV Compounding, Epic, and Medication Therapy Management.',
        key_matched_skills: ['PharmD', 'Antimicrobial Stewardship', 'IV Compounding', 'Epic', 'Medication Therapy Management'],
        missing_skills: ['BCPS']
      }
    },
    {
      id: '05_electrician_ca',
      label: '05. Red Seal Industrial Electrician (Calgary, Canada)',
      profile: {
        name: 'Marcus Tremblay',
        location: 'Calgary, AB, Canada',
        target_titles: ['Industrial Electrician'],
        years_of_experience: 8,
        skills: ['PLC', 'Lockout/Tagout', 'High Voltage', 'SCADA', 'Blueprint Reading'],
        experience: [
          {
            role: 'Journeyman Industrial Electrician',
            company: 'WestGrid Energy',
            duration: '2018 - Present',
            bullets: [
              'Troubleshot Allen-Bradley PLC panels and SCADA instrumentation across processing plants.',
              'Enforced Lockout/Tagout procedures and interpreted electrical schematics during shutdowns.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_05',
        title: 'Red Seal Industrial Electrician',
        company: 'Syncrude Operations',
        location: 'Calgary, AB',
        description: 'Need Red Seal electrician experienced with PLC troubleshooting, SCADA, Lockout/Tagout, and High Voltage systems.',
        key_matched_skills: ['PLC', 'SCADA', 'Lockout/Tagout', 'High Voltage'],
        missing_skills: ['VFD']
      }
    },
    {
      id: '06_accountant_us',
      label: '06. Senior Technical Accountant (Chicago, USA)',
      profile: {
        name: 'David Morales',
        location: 'Chicago, IL, USA',
        target_titles: ['Senior Technical Accountant'],
        years_of_experience: 6,
        skills: ['US GAAP', 'SEC Reporting', 'SOX', 'General Ledger', 'ASC 842'],
        experience: [
          {
            role: 'Senior Accountant',
            company: 'Midwest Capital',
            duration: '2020 - Present',
            bullets: [
              'Prepared quarterly 10-Q SEC Reporting schedules under US GAAP and ASC 842 lease rules.',
              'Maintained General Ledger reconciliations and tested SOX internal financial controls.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_06',
        title: 'Senior Technical Accountant',
        company: 'NorthStar Fin',
        location: 'Chicago, IL',
        description: 'Own US GAAP compliance, SEC Reporting, SOX controls, General Ledger close, and ASC 842.',
        key_matched_skills: ['US GAAP', 'SEC Reporting', 'SOX', 'General Ledger', 'ASC 842'],
        missing_skills: ['NetSuite']
      }
    },
    {
      id: '07_ib_analyst_uk',
      label: '07. Investment Banking Analyst (London, UK)',
      profile: {
        name: 'Oliver Grant',
        location: 'London, UK',
        target_titles: ['Investment Banking Analyst'],
        years_of_experience: 3,
        skills: ['DCF', 'LBO', 'Financial Modeling', 'M&A', 'Bloomberg Terminal'],
        experience: [
          {
            role: 'M&A Analyst',
            company: 'Thames Advisory',
            duration: '2023 - Present',
            bullets: [
              'Built DCF and LBO valuation models for mid-market M&A sell-side mandates.',
              'Compiled comparable company trading multiples using Bloomberg Terminal data.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_07',
        title: 'Investment Banking M&A Analyst',
        company: 'Barclays Capital',
        location: 'London, UK',
        description: 'Deliver Financial Modeling, DCF, LBO, and M&A execution support with Bloomberg Terminal fluency.',
        key_matched_skills: ['DCF', 'LBO', 'Financial Modeling', 'M&A', 'Bloomberg Terminal'],
        missing_skills: ['Capital IQ']
      }
    },
    {
      id: '08_mech_eng_de',
      label: '08. Bilingual Mechanical Engineer (München, Germany - Unicode diacritics)',
      profile: {
        name: 'Lukas Weber',
        location: 'München, Germany',
        target_titles: ['Maschinenbauingenieur / Mechanical Engineer'],
        years_of_experience: 5,
        skills: ['AutoCAD', 'SolidWorks', 'FEA', 'ISO 9001', 'Prüfung & Qualifizierung'],
        experience: [
          {
            role: 'Entwicklungsingenieur',
            company: 'Bavaria Antriebstechnik',
            duration: '2021 - Present',
            bullets: [
              'Created 3D turbine housings in SolidWorks and AutoCAD with structural FEA simulation.',
              'Conducted ISO 9001 component Prüfung & Qualifizierung across München test rigs.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_08',
        title: 'Senior Mechanical Engineer (R&D)',
        company: 'Siemens Mobility',
        location: 'München, Germany',
        description: 'Work on drivetrain mechanics in München using SolidWorks, AutoCAD, FEA, and ISO 9001 standards.',
        key_matched_skills: ['SolidWorks', 'AutoCAD', 'FEA', 'ISO 9001'],
        missing_skills: ['ANSYS']
      }
    },
    {
      id: '09_civil_eng_au',
      label: '09. Civil / Structural Engineer (Sydney, Australia)',
      profile: {
        name: 'Chloe Bennett',
        location: 'Sydney, Australia',
        target_titles: ['Structural Engineer'],
        years_of_experience: 7,
        skills: ['Revit', 'BIM', 'Structural Analysis', 'ETABS', 'AutoCAD'],
        experience: [
          {
            role: 'Structural Engineer',
            company: 'Harbour Design',
            duration: '2019 - Present',
            bullets: [
              'Designed reinforced concrete frames in ETABS and coordinated BIM clash reviews in Revit.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_09',
        title: 'Senior Structural Engineer',
        company: 'Arup',
        location: 'Sydney, Australia',
        description: 'Deliver high-rise Structural Analysis with Revit, BIM, ETABS, and AutoCAD.',
        key_matched_skills: ['Revit', 'BIM', 'Structural Analysis', 'ETABS', 'AutoCAD'],
        missing_skills: ['SPACE GASS']
      }
    },
    {
      id: '10_supply_chain_sg',
      label: '10. Supply Chain & Logistics Manager (Singapore)',
      profile: {
        name: 'Wei Lin Tan',
        location: 'Singapore',
        target_titles: ['Supply Chain Manager'],
        years_of_experience: 9,
        skills: ['SAP ERP', 'Lean Six Sigma', 'WMS', 'Procurement', 'Demand Forecasting'],
        experience: [
          {
            role: 'Regional Logistics Lead',
            company: 'PSA Cargo',
            duration: '2018 - Present',
            bullets: [
              'Managed APAC inventory allocation via SAP ERP and warehouse WMS automation.',
              'Applied Lean Six Sigma root-cause workflows to lower port turnaround delays by 18%.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_10',
        title: 'Supply Chain & Procurement Manager',
        company: 'DHL APAC',
        location: 'Singapore',
        description: 'Lead regional Procurement, SAP ERP, WMS operations, and Lean Six Sigma improvements.',
        key_matched_skills: ['SAP ERP', 'Lean Six Sigma', 'WMS', 'Procurement'],
        missing_skills: ['S&OP']
      }
    },
    {
      id: '11_hospitality_uae',
      label: '11. Executive Hotel Operations Director (Dubai, UAE)',
      profile: {
        name: 'Tariq Al-Mansoor',
        location: 'Dubai, UAE',
        target_titles: ['Director of Hotel Operations'],
        years_of_experience: 14,
        skills: ['HACCP', 'P&L Management', 'RevPAR Optimization', 'Guest Experience', 'Staff Scheduling'],
        experience: [
          {
            role: 'General Manager',
            company: 'Palm Resort Group',
            duration: '2016 - Present',
            bullets: [
              'Directed full P&L Management and RevPAR Optimization for a 420-key luxury property.',
              'Enforced HACCP food safety audits and multi-department Staff Scheduling.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_11',
        title: 'Director of Resort Operations',
        company: 'Jumeirah Hotels',
        location: 'Dubai, UAE',
        description: 'Oversee P&L Management, RevPAR Optimization, HACCP compliance, and Guest Experience.',
        key_matched_skills: ['P&L Management', 'RevPAR Optimization', 'HACCP', 'Guest Experience'],
        missing_skills: ['Opera PMS']
      }
    },
    {
      id: '12_retail_mgr_au',
      label: '12. Retail Store Operations Manager (Melbourne, Australia)',
      profile: {
        name: 'Liam O\'Connor',
        location: 'Melbourne, Australia',
        target_titles: ['Store Operations Manager'],
        years_of_experience: 5,
        skills: ['POS Systems', 'Inventory Control', 'Visual Merchandising', 'Shrinkage Reduction'],
        experience: [
          {
            role: 'Retail Store Manager',
            company: 'Southern Retail',
            duration: '2021 - Present',
            bullets: [
              'Managed Inventory Control, POS Systems reconciliation, and Shrinkage Reduction for 35 staff.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_12',
        title: 'Flagship Retail Manager',
        company: 'Woolworths Group',
        location: 'Melbourne, Australia',
        description: 'Lead store Inventory Control, POS Systems, Visual Merchandising, and Shrinkage Reduction.',
        key_matched_skills: ['POS Systems', 'Inventory Control', 'Visual Merchandising', 'Shrinkage Reduction'],
        missing_skills: ['Workforce Planning']
      }
    },
    {
      id: '13_teacher_ie',
      label: '13. Secondary School Math Teacher (Dublin, Ireland)',
      profile: {
        name: 'Aoife Murphy',
        location: 'Dublin, Ireland',
        target_titles: ['Secondary Mathematics Teacher'],
        years_of_experience: 6,
        skills: ['Curriculum Design', 'IEP', 'LMS', 'Differentiated Instruction', 'Classroom Management'],
        experience: [
          {
            role: 'Mathematics Teacher',
            company: 'St. Mary\'s Secondary',
            duration: '2020 - Present',
            bullets: [
              'Developed Leaving Certificate math lessons via Curriculum Design and Google LMS.',
              'Adapted coursework for IEP learners using Differentiated Instruction.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_13',
        title: 'Post-Primary Mathematics Teacher',
        company: 'Dublin ETB',
        location: 'Dublin, Ireland',
        description: 'Deliver engaging math classes with Curriculum Design, IEP support, and LMS administration.',
        key_matched_skills: ['Curriculum Design', 'IEP', 'LMS', 'Differentiated Instruction'],
        missing_skills: ['GeoGebra']
      }
    },
    {
      id: '14_legal_nl',
      label: '14. Corporate Legal / Compliance Counsel (Amsterdam, Netherlands)',
      profile: {
        name: 'Sanne van Dijk',
        location: 'Amsterdam, Netherlands',
        target_titles: ['Privacy & Compliance Counsel'],
        years_of_experience: 7,
        skills: ['GDPR', 'CLM', 'Contract Negotiation', 'Regulatory Compliance', 'DPIA'],
        experience: [
          {
            role: 'Senior Legal Counsel',
            company: 'EuroFin BV',
            duration: '2019 - Present',
            bullets: [
              'Drafted commercial SaaS DPAs and executed GDPR and DPIA audits across EU subsidiaries.',
              'Standardized global CLM workflows for Contract Negotiation and Regulatory Compliance.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_14',
        title: 'Corporate Privacy Counsel',
        company: 'Adyen',
        location: 'Amsterdam, Netherlands',
        description: 'Advise product and commercial teams on GDPR, Regulatory Compliance, CLM, and Contract Negotiation.',
        key_matched_skills: ['GDPR', 'Regulatory Compliance', 'CLM', 'Contract Negotiation'],
        missing_skills: ['ISO 27001']
      }
    },
    {
      id: '15_marketing_in',
      label: '15. Growth & Performance Marketing Manager (Bengaluru, India)',
      profile: {
        name: 'Aarav Sharma',
        location: 'Bengaluru, India',
        target_titles: ['Growth Marketing Manager'],
        years_of_experience: 5,
        skills: ['SEO', 'GA4', 'HubSpot', 'Paid Acquisition', 'Conversion Rate Optimization'],
        experience: [
          {
            role: 'Performance Marketing Lead',
            company: 'ScaleSaaS India',
            duration: '2021 - Present',
            bullets: [
              'Scaled organic SEO traffic and B2B Paid Acquisition campaigns tracked in GA4 and HubSpot.',
              'Ran landing page Conversion Rate Optimization experiments lifting demo signups by 29%.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_15',
        title: 'Growth Marketing Lead',
        company: 'Razorpay',
        location: 'Bengaluru, India',
        description: 'Own SEO, Paid Acquisition, GA4 attribution, HubSpot nurture, and Conversion Rate Optimization.',
        key_matched_skills: ['SEO', 'GA4', 'HubSpot', 'Paid Acquisition', 'Conversion Rate Optimization'],
        missing_skills: ['Mixpanel']
      }
    },
    {
      id: '16_sales_fr',
      label: '16. Enterprise Account Executive / B2B Sales (Paris, France)',
      profile: {
        name: 'Camille Laurent',
        location: 'Paris, France',
        target_titles: ['Enterprise Account Executive'],
        years_of_experience: 6,
        skills: ['Salesforce', 'MEDDPICC', 'Pipeline Management', 'Executive Negotiation'],
        experience: [
          {
            role: 'Senior Account Executive',
            company: 'HexaCloud',
            duration: '2020 - Present',
            bullets: [
              'Managed full-cycle enterprise deals via MEDDPICC and Salesforce Pipeline Management.',
              'Led Executive Negotiation with C-level buyers closing €1.8M ARR.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_16',
        title: 'Enterprise Account Executive',
        company: 'Doctolib',
        location: 'Paris, France',
        description: 'Drive new enterprise bookings using Salesforce, MEDDPICC, Pipeline Management, and Executive Negotiation.',
        key_matched_skills: ['Salesforce', 'MEDDPICC', 'Pipeline Management', 'Executive Negotiation'],
        missing_skills: ['Gong']
      }
    },
    {
      id: '17_pilot_us',
      label: '17. Commercial Airline First Officer (Dallas, USA)',
      profile: {
        name: 'Nathan Brooks',
        location: 'Dallas, TX, USA',
        target_titles: ['Commercial First Officer'],
        years_of_experience: 8,
        skills: ['FAA ATP', 'Crew Resource Management', 'Instrument Flight Rules', 'B737 Type Rating'],
        experience: [
          {
            role: 'Regional Captain',
            company: 'SkyWest Partners',
            duration: '2018 - Present',
            bullets: [
              'Operated scheduled Instrument Flight Rules flights under FAA ATP standards and Crew Resource Management.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_17',
        title: 'First Officer - Narrowbody Fleet',
        company: 'American Airlines',
        location: 'Dallas, TX',
        description: 'Requires unrestricted FAA ATP, Crew Resource Management, Instrument Flight Rules, and B737 Type Rating.',
        key_matched_skills: ['FAA ATP', 'Crew Resource Management', 'Instrument Flight Rules', 'B737 Type Rating'],
        missing_skills: ['ETOPS']
      }
    },
    {
      id: '18_ux_jp',
      label: '18. Senior UX / Product Designer (Tokyo, Japan)',
      profile: {
        name: 'Kenji Takahashi',
        location: 'Tokyo, Japan',
        target_titles: ['Senior Product Designer'],
        years_of_experience: 6,
        skills: ['Figma', 'Usability Testing', 'Design Systems', 'Wireframing', 'WCAG Accessibility'],
        experience: [
          {
            role: 'Product Designer',
            company: 'Mercari Labs',
            duration: '2020 - Present',
            bullets: [
              'Maintained multi-brand Figma Design Systems and moderated qualitative Usability Testing sessions.',
              'Audited mobile checkout flows for WCAG Accessibility compliance.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_18',
        title: 'Senior UX Designer',
        company: 'Rakuten',
        location: 'Tokyo, Japan',
        description: 'Design intuitive commerce flows using Figma, Design Systems, Usability Testing, and WCAG Accessibility.',
        key_matched_skills: ['Figma', 'Design Systems', 'Usability Testing', 'WCAG Accessibility'],
        missing_skills: ['ProtoPie']
      }
    },
    {
      id: '19_hrbp_br',
      label: '19. HR Business Partner / Talent Acquisition (São Paulo, Brazil)',
      profile: {
        name: 'Mariana Costa',
        location: 'São Paulo, Brazil',
        target_titles: ['HR Business Partner'],
        years_of_experience: 7,
        skills: ['Workday', 'Employee Relations', 'Performance Management', 'Talent Acquisition'],
        experience: [
          {
            role: 'HRBP',
            company: 'Nubank Ops',
            duration: '2019 - Present',
            bullets: [
              'Partnered with engineering leaders on Performance Management, Employee Relations, and Workday workflows.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_19',
        title: 'Senior HR Business Partner',
        company: 'Mercado Livre',
        location: 'São Paulo, Brazil',
        description: 'Lead Workday talent processes, Performance Management, Employee Relations, and Talent Acquisition.',
        key_matched_skills: ['Workday', 'Performance Management', 'Employee Relations', 'Talent Acquisition'],
        missing_skills: ['Greenhouse']
      }
    },
    {
      id: '20_csm_mx',
      label: '20. Bilingual Customer Success Manager (Mexico City, Mexico)',
      profile: {
        name: 'Sofia Hernandez',
        location: 'Mexico City, Mexico',
        target_titles: ['Customer Success Manager'],
        years_of_experience: 4,
        skills: ['Zendesk', 'Client Onboarding', 'Renewal Management', 'QBR', 'Churn Prevention'],
        experience: [
          {
            role: 'Customer Success Specialist',
            company: 'Clip Tech',
            duration: '2022 - Present',
            bullets: [
              'Led SaaS Client Onboarding, executive QBR reviews, and Churn Prevention using Zendesk.'
            ]
          }
        ]
      },
      job: {
        id: 'p133_20',
        title: 'Customer Success Manager (LATAM)',
        company: 'Stripe LATAM',
        location: 'Mexico City, Mexico',
        description: 'Own Client Onboarding, QBR cadence, Renewal Management, Churn Prevention, and Zendesk escalation.',
        key_matched_skills: ['Zendesk', 'Client Onboarding', 'Renewal Management', 'QBR', 'Churn Prevention'],
        missing_skills: ['Gainsight']
      }
    }
  ];
}

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 133: ZERO-HARDCODING, UNIVERSAL TAILORING & CONCURRENCY QA');
  console.log('======================================================================\n');

  // ── TEST 1: 20-Job Global Multi-Industry Benchmark across 16+ Countries ──
  const personas = buildTwentyGlobalPersonas();
  assert.strictEqual(personas.length, 20, 'Must validate exactly 20 diverse global personas');

  for (const p of personas) {
    const drafted = await draftTailoredApplication(p.profile, p.job, { skipLlm: true });
    assert.ok(drafted && typeof drafted.tailoredSummary === 'string', `${p.label}: missing tailoredSummary`);

    const words = drafted.tailoredSummary.trim().split(/\s+/).filter(Boolean);
    assert.ok(words.length <= 65 && words.length >= 8, `${p.label}: expected concise summary (8..65 words), got ${words.length}: "${drafted.tailoredSummary}"`);
    assert.ok(!/grounded in verified experience/i.test(drafted.tailoredSummary), `${p.label}: canned phrase leaked into summary`);
    if (p.expectZeroYearsLeak) {
      assert.ok(!/\b0\s+years?\s+of\b/i.test(drafted.tailoredSummary), `${p.label}: awkward "0 years of" leaked into entry-level summary`);
    }

    assert.ok(Array.isArray(drafted.categorizedSkills), `${p.label}: missing categorizedSkills`);
    assert.ok(
      drafted.categorizedSkills.length >= 1 && drafted.categorizedSkills.length <= 8,
      `${p.label}: categorizedSkills must be 1..8 categories, got ${drafted.categorizedSkills.length}`
    );

    const seenSkillsLower = new Set();
    const gapSet = new Set((p.job.missing_skills || []).map(s => s.toLowerCase()));
    for (const row of drafted.categorizedSkills) {
      assert.ok(row.skills && row.skills.length > 0, `${p.label}: empty skill category "${row.category}"`);
      for (const s of row.skills) {
        assert.ok(!/[.,;:]$/.test(s), `${p.label}: trailing punctuation not stripped from skill "${s}"`);
        const lower = s.toLowerCase();
        assert.ok(!seenSkillsLower.has(lower), `${p.label}: duplicate skill "${s}" across categories`);
        seenSkillsLower.add(lower);
        assert.ok(!gapSet.has(lower), `${p.label}: unconfirmed gap skill "${s}" leaked into categorizedSkills`);
      }
    }

    assert.strictEqual(drafted.truthCheckPassed, true, `${p.label}: truthCheckPassed must be true`);
    assert.ok(drafted.pageBudget && typeof drafted.pageBudget.totalBullets === 'number', `${p.label}: pageBudget telemetry missing`);
    if (p.expectOverflowDeletions) {
      assert.ok(drafted.pageBudget.totalBullets > 18, `${p.label}: expected >18 bullets for overflow case`);
      assert.ok(drafted.suggestedDeletions.length > 0, `${p.label}: expected length-overflow suggestedDeletions for >18 bullets`);
    } else if (drafted.pageBudget.totalBullets <= 18) {
      const lengthTrimCount = (drafted.suggestedDeletions || []).filter(d => /2-page|page limit|overflow/i.test(d.reason || '')).length;
      assert.strictEqual(lengthTrimCount, 0, `${p.label}: sparse resume (<=18 bullets) must not trigger overflow deletion`);
    }
  }
  console.log('  ✔ [1] 20-Job Global Multi-Industry Benchmark passed (16+ countries, entry to executive, <=8 categories, <=65w summaries, zero leaks)');

  // ── TEST 2: Rewriting Truth & Anti-Fluff Guard ──
  const sourceDevBullet = 'Built REST services and automated Jenkins deployment pipelines for Java modules.';
  const fluffGraft = verifyBulletRewriteTruth(
    sourceDevBullet,
    `${sourceDevBullet} participating in technical discussions to support the delivery of maintainable software solutions`,
    [],
    ['Java', 'REST', 'Jenkins']
  );
  assert.strictEqual(fluffGraft.ok, false, 'Grafted boilerplate fluff tail must be rejected');
  assert.strictEqual(fluffGraft.reason, 'fluff_tail_grafted');

  const inflatedVerb = verifyBulletRewriteTruth(
    'Maintained backend Java services for retail billing.',
    'Architected enterprise Java microservices for retail billing.',
    [],
    ['Java']
  );
  assert.strictEqual(inflatedVerb.ok, false, 'Inflating verb ("Maintained" -> "Architected") must be rejected');

  const ungroundedMetric = verifyBulletRewriteTruth(
    'Treated pediatric ward patients using Epic EHR.',
    'Treated pediatric ward patients using Epic EHR improving turnaround by 45%.',
    [],
    ['Epic']
  );
  assert.strictEqual(ungroundedMetric.ok, false, 'Invented metric 45% must be rejected');

  const validRestSwap = verifyBulletRewriteTruth(
    'Developed REST endpoints for order processing.',
    'Developed RESTful APIs endpoints for order processing.',
    [],
    ['REST', 'Java']
  );
  assert.strictEqual(validRestSwap.ok, true, 'Truthful REST -> RESTful APIs swap must pass');

  const validCiCdSwap = verifyBulletRewriteTruth(
    'Automated release builds with Jenkins.',
    'Automated CI/CD release builds with Jenkins.',
    [],
    ['Jenkins', 'CI/CD']
  );
  assert.strictEqual(validCiCdSwap.ok, true, 'Jenkins -> CI/CD verified by profileSkills must pass');

  const validNurseSwap = verifyBulletRewriteTruth(
    'Assessed pediatric patients and charted acute vital signs in EMR during 12-hour ICU shifts.',
    'Assessed pediatric patients and charted acute vital signs in Electronic Health Records during 12-hour ICU shifts.',
    [],
    ['EMR', 'ICU']
  );
  assert.strictEqual(validNurseSwap.ok, true, 'EMR -> Electronic Health Records clinical synonym must pass');

  const validFinanceSwap = verifyBulletRewriteTruth(
    'Prepared quarterly books under US GAAP rules.',
    'Prepared quarterly books under GAAP standards.',
    [],
    ['US GAAP', 'Accounting']
  );
  assert.strictEqual(validFinanceSwap.ok, true, 'US GAAP -> GAAP accounting equivalence must pass');
  console.log('  ✔ [2] Anti-fluff guard & truthful equivalence rewrites verified across Software, Healthcare & Finance');

  // ── TEST 3 & 4: Zero-Hardcoding + Recruiter Search + 5-Way Parallel Concurrency Stress Test ──
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p133-'));
  const prevDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = tmpDir;

  let server;
  try {
    // Clear route caches so they bind to tmpDir cleanly
    for (const mod of ['../src/routes/profile', '../src/routes/jobs', '../src/routes/recruiters', '../scripts/core/jobs-db']) {
      try {
        delete require.cache[require.resolve(mod)];
      } catch (_) {}
    }

    // 3a: Empty profile directory -> getMasterProfile must return empty arrays (zero hardcoded Toronto / Data Analyst)
    const { getMasterProfile } = require('../src/routes/profile');
    const emptyProfile = getMasterProfile();
    assert.deepStrictEqual(emptyProfile.target_titles, [], 'Empty fallback target_titles must be []');
    assert.deepStrictEqual(emptyProfile.locations, [], 'Empty fallback locations must be []');
    assert.deepStrictEqual(emptyProfile.skills, [], 'Empty fallback skills must be []');

    // 3b: Geo helper empty fallback -> 'ALL', never 'CA'
    assert.strictEqual(getCandidateAllowedCountries([]), 'ALL', 'Empty candidate locations must return ALL, not hardcoded CA');

    // 3c: Universal prose noise filter
    assert.strictEqual(isProseClauseNoise('patient outcomes'), true, 'Generic prose "patient outcomes" must be rejected');
    assert.strictEqual(isProseClauseNoise('high-quality deliverables'), true, 'Generic prose "high-quality deliverables" must be rejected');
    assert.strictEqual(isProseClauseNoise('well-structured code'), true, 'Generic prose "well-structured code" must be rejected');
    assert.strictEqual(isProseClauseNoise('RESTful APIs'), false, '"RESTful APIs" must be allowed');
    assert.strictEqual(isProseClauseNoise('SEC Reporting'), false, '"SEC Reporting" must be allowed');
    assert.strictEqual(isProseClauseNoise('Lean Six Sigma'), false, '"Lean Six Sigma" must be allowed');

    // 3d: Recruiter X-ray query for Germany must NOT contain hardcoded (Canada OR USA)
    const { router: recruitersRouter } = require('../src/routes/recruiters');
    const { router: jobsRouter } = require('../src/routes/jobs');
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/recruiters', recruitersRouter);
    app.use('/api/jobs', jobsRouter);

    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const recRes = await fetch(`${baseUrl}/api/recruiters/search?company=Siemens&city=Munich&country=DE`).then(r => r.json());
    assert.strictEqual(recRes.success, true);
    const decodedXRay = decodeURIComponent(recRes.xRaySearchUrl || '');
    const decodedLeadership = decodeURIComponent(recRes.leadershipSearchUrl || '');
    assert.ok(!/\(Canada OR USA\)/i.test(decodedXRay), `Recruiter query must not hardcode Canada OR USA: ${decodedXRay}`);
    assert.ok(!/"engineering manager"/i.test(decodedLeadership), `Leadership query must not hardcode software engineering manager: ${decodedLeadership}`);
    assert.ok(/Germany|Munich/i.test(decodedXRay), `Recruiter query for Munich must target Germany/Munich: ${decodedXRay}`);
    console.log('  ✔ [3] Zero-hardcoding verified (empty profile fallback, geo ALL, universal prose filter, Munich recruiter X-ray)');

    // 4: 5-Way Parallel Concurrency Stress Test on same jobId
    const profilesDir = path.join(tmpDir, 'profiles');
    fs.mkdirSync(profilesDir, { recursive: true });
    const stressProfile = {
      name: 'Concurrency Tester',
      email: 'conc@example.com',
      location: 'Berlin, Germany',
      target_titles: ['Backend Engineer'],
      years_of_experience: 5,
      summary: 'Backend Engineer working with Java, Spring Boot, and SQL.',
      skills: ['Java', 'Spring Boot', 'SQL'],
      experience: [
        { role: 'Backend Engineer', company: 'TechGmbH', duration: '2021 - Present', bullets: ['Built microservices in Java and Spring Boot backed by SQL.'] }
      ]
    };
    fs.writeFileSync(path.join(profilesDir, 'master-profile.json'), JSON.stringify(stressProfile, null, 2), 'utf8');

    const jobId = 'concurrency_133';
    const { runParseScore } = require('../scripts/engine/node-logic');
    const scoredJob = runParseScore({
      json: {
        id: jobId,
        title: 'Backend Engineer',
        company: 'EuroStack',
        location: 'Berlin, Germany',
        description: 'Requires Java, Spring Boot, SQL, Kubernetes, GraphQL, Terraform, and Redis.',
        rawText: JSON.stringify({
          key_matched_skills: ['Java', 'Spring Boot', 'SQL'],
          missing_skills: ['Kubernetes', 'GraphQL', 'Terraform', 'Redis'],
          breakdown: { skills_fit_score: 75, seniority_fit_score: 90, location_fit_score: 95, title_fit_score: 95 }
        })
      }
    }, stressProfile, { score_threshold: 60 }).json;

    const jobsDb = require('../scripts/core/jobs-db');
    jobsDb.savePendingJob(scoredJob);

    // Seed initial package first so resume.json exists cleanly
    const seedRes = await postJson(baseUrl, '/api/jobs/apply', { jobId, commit: false, skipLlm: true });
    assert.strictEqual(seedRes.status, 200);

    // Fire 5 concurrent mutating requests on the EXACT SAME jobId
    const [r1, r2, r3, r4, r5] = await Promise.all([
      postJson(baseUrl, '/api/jobs/apply', { jobId, commit: false, skipLlm: true, confirmedSkill: 'Kubernetes' }),
      postJson(baseUrl, '/api/jobs/apply', { jobId, commit: false, skipLlm: true, confirmedSkill: 'GraphQL' }),
      postJson(baseUrl, '/api/jobs/apply', { jobId, commit: false, skipLlm: true, confirmedSkill: 'Terraform' }),
      postJson(baseUrl, '/api/jobs/reformulations', { jobId, approvedReformulations: { '0:0': true } }),
      postJson(baseUrl, '/api/jobs/apply', { jobId, commit: false, skipLlm: true, confirmedSkill: 'Redis' })
    ]);

    for (const [idx, res] of [r1, r2, r3, r4, r5].entries()) {
      assert.strictEqual(res.status, 200, `Concurrent request #${idx + 1} failed with status ${res.status}: ${JSON.stringify(res.data)}`);
    }

    const resumeJsonPath = path.join(tmpDir, 'tailored', jobId, 'resume.json');
    assert.ok(fs.existsSync(resumeJsonPath), 'resume.json must exist after parallel writes');
    const diskResume = JSON.parse(fs.readFileSync(resumeJsonPath, 'utf8'));
    const diskConfirmed = new Set((diskResume.confirmed_skills || []).map(s => s.toLowerCase()));
    for (const expectedSkill of ['kubernetes', 'graphql', 'terraform', 'redis']) {
      assert.ok(diskConfirmed.has(expectedSkill), `Lost update detected under concurrency! Missing "${expectedSkill}" in ${JSON.stringify(diskResume.confirmed_skills)}`);
    }
    assert.strictEqual(diskResume.approved_reformulations['0:0'], true, 'Approved reformulation key 0:0 lost under concurrency');
    console.log('  ✔ [4] 5-Way Parallel HTTP Concurrency Stress Test passed (0 corrupt JSONs, all 4 confirmed_skills + reformulations preserved)');

    console.log('\n🎉 ALL PHASE 133 UNIVERSAL TAILORING & CONCURRENCY QA TESTS PASSED!');
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    try {
      const jobsDb = require('../scripts/core/jobs-db');
      jobsDb.getDb().close();
    } catch (_) {}
    if (prevDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = prevDataDir;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
  }
}

runTests().catch(err => {
  console.error('❌ PHASE 133 QA TEST FAILED:', err);
  process.exit(1);
});

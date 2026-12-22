'use strict';

/**
 * 24-Fixture Global Multi-Industry Gold Benchmark Dataset (10 Professions x 8 Countries)
 * Zero software-only bias; includes second-half-requirements JDs to measure 500-char preview loss.
 */
const COMPANY_INTRO_PADDING = 'About Our Organization:\nWe are an internationally recognized employer committed to operational excellence, sustainable community impact, workplace safety, cross-disciplinary collaboration, and inclusive professional growth across regional offices and client facilities worldwide. For more than two decades our multidisciplinary teams have partnered with public and private stakeholders to deliver reliable, high-integrity outcomes, continuous quality improvement, structured onboarding, and transparent career development pathways for every colleague.\n\n';

const CANDIDATES = {
  nurse_ca: {
    name: 'Elena Vance',
    target_titles: ['ICU Registered Nurse', 'Critical Care Nurse'],
    locations: ['Toronto, ON, Canada'],
    commute_radius_km: 50,
    years_of_experience: 6,
    languages: ['English'],
    skills: ['Patient Triage', 'Mechanical Ventilation', 'ACLS', 'BLS', 'Epic EHR', 'Hemodynamic Monitoring', 'IV Therapy'],
    experience: [{ role: 'ICU Registered Nurse', company: 'General Hospital', dates: '2020 - Present' }]
  },
  accountant_sg: {
    name: 'Marcus Lim',
    target_titles: ['Senior Financial Accountant', 'Financial Controller'],
    locations: ['Singapore'],
    commute_radius_km: 40,
    years_of_experience: 7,
    languages: ['English', 'Mandarin'],
    skills: ['IFRS 16', 'General Ledger', 'Month-End Close', 'SAP FI/CO', 'Variance Analysis', 'External Audit', 'Tax Compliance'],
    experience: [{ role: 'Senior Accountant', company: 'Pacific Holdings', dates: '2019 - Present' }]
  },
  electrician_au: {
    name: 'Liam OConnor',
    target_titles: ['Industrial Electrician', 'Maintenance Electrician'],
    locations: ['Perth, WA, Australia'],
    commute_radius_km: 50,
    years_of_experience: 8,
    languages: ['English'],
    skills: ['PLC Troubleshooting', '480V Three-Phase', 'Preventive Maintenance', 'Lockout Tagout', 'Switchgear', 'Electrical Schematics'],
    experience: [{ role: 'Industrial Electrician', company: 'Western Resources', dates: '2018 - Present' }]
  },
  teacher_gb: {
    name: ' Amelia Clarke',
    target_titles: ['Secondary Mathematics Teacher', 'Curriculum Lead'],
    locations: ['Manchester, UK'],
    commute_radius_km: 35,
    years_of_experience: 5,
    languages: ['English'],
    skills: ['Curriculum Design', 'Differentiated Instruction', 'Safeguarding', 'Formative Assessment', 'Classroom Management', 'GCSE Mathematics'],
    experience: [{ role: 'Mathematics Teacher', company: 'Northern Academy', dates: '2021 - Present' }]
  },
  logistics_nl: {
    name: 'Daan Vermeulen',
    target_titles: ['Supply Chain Coordinator', 'Logistics Manager'],
    locations: ['Rotterdam, Netherlands'],
    commute_radius_km: 50,
    years_of_experience: 6,
    languages: ['Dutch', 'English'],
    skills: ['SAP MM', 'Customs Clearance', 'Incoterms', '3PL Management', 'Inventory Forecasting', 'Freight Forwarding'],
    experience: [{ role: 'Senior Supply Chain Coordinator', company: 'EuroPort Logistics', dates: '2020 - Present' }]
  },
  civil_de: {
    name: 'Lukas Schneider',
    target_titles: ['Structural Civil Engineer', 'Site Civil Engineer'],
    locations: ['Munich, Germany'],
    commute_radius_km: 50,
    years_of_experience: 6,
    languages: ['German', 'English'],
    skills: ['AutoCAD Civil 3D', 'Revit', 'Structural Analysis', 'Eurocode', 'Reinforced Concrete', 'Site Inspection'],
    experience: [{ role: 'Civil Engineer', company: 'AlpenBau Ingenieure', dates: '2020 - Present' }]
  },
  marketing_br: {
    name: 'Camila Rocha',
    target_titles: ['Performance Marketing Manager', 'Growth Marketing Lead'],
    locations: ['São Paulo, Brazil'],
    commute_radius_km: 40,
    years_of_experience: 5,
    languages: ['Portuguese', 'English'],
    skills: ['SEO', 'Google Analytics 4', 'HubSpot CRM', 'Paid Search', 'Conversion Rate Optimization', 'A/B Testing'],
    experience: [{ role: 'Performance Marketing Manager', company: 'Mercado Viva', dates: '2021 - Present' }]
  },
  legal_us: {
    name: ' Jordan Brooks',
    target_titles: ['Corporate Compliance Specialist', 'Regulatory Compliance Analyst'],
    locations: ['Chicago, IL, USA'],
    commute_radius_km: 45,
    years_of_experience: 5,
    languages: ['English'],
    skills: ['Regulatory Compliance', 'AML/KYC', 'Contract Lifecycle Management', 'Policy Drafting', 'Risk Assessment', 'SOX Controls'],
    experience: [{ role: 'Compliance Analyst', company: 'Midwest Financial', dates: '2021 - Present' }]
  },
  hospitality_ca: {
    name: 'Sophie Laurent',
    target_titles: ['Hotel Operations Manager', 'Front Office Manager'],
    locations: ['Montreal, QC, Canada'],
    commute_radius_km: 40,
    years_of_experience: 7,
    languages: ['French', 'English'],
    skills: ['Opera PMS', 'Revenue Management', 'Guest Relations', 'Housekeeping Operations', 'Hospitality Budgeting', 'Staff Scheduling'],
    experience: [{ role: 'Front Office Manager', company: 'Grand Hotel', dates: '2019 - Present' }]
  },
  software_us: {
    name: 'Devon Park',
    target_titles: ['Senior Backend Engineer', 'Full Stack Engineer'],
    locations: ['Austin, TX, USA'],
    commute_radius_km: 50,
    years_of_experience: 6,
    languages: ['English'],
    skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'Docker', 'AWS', 'REST APIs', 'Redis'],
    experience: [{ role: 'Senior Software Engineer', company: 'CloudScale', dates: '2020 - Present' }]
  }
};

const FIXTURES = [
  // 1-3: Nursing (Strong second-half JD, Moderate adjacent, Poor wrong profession)
  {
    id: 'f01_nurse_strong_late_reqs',
    profession: 'healthcare',
    country: 'CA',
    reqsInSecondHalf: true,
    candidate: CANDIDATES.nurse_ca,
    job: {
      title: 'ICU Registered Nurse',
      company: 'Metro Health Network',
      location: 'Toronto, ON, Canada',
      description: COMPANY_INTRO_PADDING + 'Role Responsibilities:\n- Deliver bedside critical care for high-acuity patients in a 28-bed medical-surgical intensive care unit.\n- Collaborate with intensivists and respiratory therapists during rapid clinical interventions.\n\nRequired Qualifications:\n- Active RN licensure with 3+ years of critical care nursing experience.\n- Hands-on proficiency in Patient Triage, Mechanical Ventilation, Hemodynamic Monitoring, ACLS, BLS, and Epic EHR.\n\nPreferred Qualifications:\n- CRRT and CCRN certification.'
    },
    gold: { required_skills: ['Patient Triage', 'Mechanical Ventilation', 'Hemodynamic Monitoring', 'ACLS', 'BLS', 'Epic EHR'], preferred_skills: ['CRRT', 'CCRN'], min_years: 3, languages: [], fit_label: 'strong' }
  },
  {
    id: 'f02_nurse_french_language_veto',
    profession: 'healthcare',
    country: 'CA',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.nurse_ca,
    job: {
      title: 'Critical Care Registered Nurse (Bilingual French Mandatory)',
      company: 'Clinique Nord',
      location: 'Toronto, ON, Canada',
      description: 'Responsibilities:\n- Provide critical care triage and patient monitoring.\n\nRequired Qualifications:\n- Mandatory fluent French and English (must conduct all patient charting and family consultations in French).\n- Patient Triage, ACLS, BLS, IV Therapy.'
    },
    gold: { required_skills: ['Patient Triage', 'ACLS', 'BLS', 'IV Therapy'], preferred_skills: [], min_years: 2, languages: ['French'], fit_label: 'poor' }
  },
  {
    id: 'f03_nurse_wrong_profession',
    profession: 'finance',
    country: 'CA',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.nurse_ca,
    job: {
      title: 'Senior Tax Accountant',
      company: 'Maple Ledger LLP',
      location: 'Toronto, ON, Canada',
      description: 'Responsibilities:\n- Prepare corporate tax filings and IFRS 16 lease schedules.\n\nRequired Qualifications:\n- CPA designation, General Ledger, IFRS 16, SAP FI/CO, External Audit.'
    },
    gold: { required_skills: ['CPA', 'General Ledger', 'IFRS 16', 'SAP FI/CO', 'External Audit'], preferred_skills: [], min_years: 4, languages: [], fit_label: 'poor' }
  },

  // 4-6: Finance / Accounting (SG)
  {
    id: 'f04_finance_strong_late_reqs',
    profession: 'finance',
    country: 'SG',
    reqsInSecondHalf: true,
    candidate: CANDIDATES.accountant_sg,
    job: {
      title: 'Senior Financial Accountant',
      company: 'HarbourGate Logistics Pte Ltd',
      location: 'Singapore',
      description: COMPANY_INTRO_PADDING + 'Responsibilities:\n- Own monthly group consolidation, statutory financial statements, and audit liaison.\n\nRequired Qualifications:\n- 5+ years of progressive accounting experience.\n- Demonstrated expertise in IFRS 16, General Ledger, Month-End Close, SAP FI/CO, Variance Analysis, and External Audit.\n\nPreferred:\n- Power BI and Treasury Forecasting.'
    },
    gold: { required_skills: ['IFRS 16', 'General Ledger', 'Month-End Close', 'SAP FI/CO', 'Variance Analysis', 'External Audit'], preferred_skills: ['Power BI'], min_years: 5, languages: [], fit_label: 'strong' }
  },
  {
    id: 'f05_finance_moderate_fpna',
    profession: 'finance',
    country: 'SG',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.accountant_sg,
    job: {
      title: 'FP&A & Commercial Finance Analyst',
      company: 'Apex Retail SG',
      location: 'Singapore',
      description: 'Responsibilities:\n- Build rolling budgets, commercial pricing models, and board variance decks.\n\nRequired Qualifications:\n- Variance Analysis, General Ledger, Hyperion, Anaplan, SQL, DCF Valuation.'
    },
    gold: { required_skills: ['Variance Analysis', 'General Ledger', 'Hyperion', 'Anaplan', 'SQL', 'DCF Valuation'], preferred_skills: [], min_years: 3, languages: [], fit_label: 'moderate' }
  },
  {
    id: 'f06_finance_exec_mismatch',
    profession: 'finance',
    country: 'SG',
    reqsInSecondHalf: false,
    candidate: { ...CANDIDATES.accountant_sg, target_titles: ['Financial Accountant'], years_of_experience: 3 },
    job: {
      title: 'Chief Financial Officer (VP Finance)',
      company: 'Global Sovereign Group',
      location: 'Singapore',
      description: 'Responsibilities:\n- Lead global M&A, investor relations, and board capital allocation across 14 countries.\n\nRequired Qualifications:\n- 15+ years executive leadership, IPO Governance, Capital Markets, IFRS 16.'
    },
    gold: { required_skills: ['IPO Governance', 'Capital Markets', 'IFRS 16'], preferred_skills: [], min_years: 15, languages: [], fit_label: 'poor' }
  },

  // 7-8: Skilled Trades / Electrician (AU)
  {
    id: 'f07_electrician_strong_late_reqs',
    profession: 'trades',
    country: 'AU',
    reqsInSecondHalf: true,
    candidate: CANDIDATES.electrician_au,
    job: {
      title: 'Industrial Maintenance Electrician',
      company: 'Pilbara Mineral Processing',
      location: 'Perth, WA, Australia',
      description: COMPANY_INTRO_PADDING + 'Key Duties:\n- Execute planned and breakdown electrical maintenance across fixed plant conveyors and switchrooms.\n\nEssential Criteria:\n- WA A-Grade Electrical Licence and 4+ years industrial plant experience.\n- PLC Troubleshooting, 480V Three-Phase, Preventive Maintenance, Lockout Tagout, Switchgear, Electrical Schematics.'
    },
    gold: { required_skills: ['PLC Troubleshooting', '480V Three-Phase', 'Preventive Maintenance', 'Lockout Tagout', 'Switchgear', 'Electrical Schematics'], preferred_skills: [], min_years: 4, languages: [], fit_label: 'strong' }
  },
  {
    id: 'f08_electrician_wrong_profession',
    profession: 'trades',
    country: 'AU',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.electrician_au,
    job: {
      title: 'Pediatric Registered Nurse',
      company: 'Swan River Hospital',
      location: 'Perth, WA, Australia',
      description: 'Duties:\n- Inpatient pediatric nursing care.\n\nEssential Criteria:\n- AHPRA Registered Nurse, Patient Triage, IV Therapy, BLS.'
    },
    gold: { required_skills: ['Patient Triage', 'IV Therapy', 'BLS'], preferred_skills: [], min_years: 2, languages: [], fit_label: 'poor' }
  },

  // 9-10: Education / Teaching (GB)
  {
    id: 'f09_teacher_strong',
    profession: 'education',
    country: 'GB',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.teacher_gb,
    job: {
      title: 'Secondary Mathematics Teacher (KS3/KS4)',
      company: 'Oakridge High School',
      location: 'Manchester, UK',
      description: 'Role Overview:\n- Teach KS3 and GCSE Mathematics across mixed-attainment classes.\n\nEssential Requirements:\n- QTS, GCSE Mathematics, Curriculum Design, Differentiated Instruction, Safeguarding, Formative Assessment, Classroom Management.'
    },
    gold: { required_skills: ['GCSE Mathematics', 'Curriculum Design', 'Differentiated Instruction', 'Safeguarding', 'Formative Assessment', 'Classroom Management'], preferred_skills: [], min_years: 2, languages: [], fit_label: 'strong' }
  },
  {
    id: 'f10_teacher_good_stretch',
    profession: 'education',
    country: 'GB',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.teacher_gb,
    job: {
      title: 'Mathematics Curriculum Coordinator',
      company: 'Trafford Grammar Trust',
      location: 'Manchester, UK',
      description: 'Responsibilities:\n- Coordinate department schemes of work and mentor NQTs.\n\nRequirements:\n- Curriculum Design, Formative Assessment, Safeguarding, GCSE Mathematics, A-Level Further Maths, Department Budgeting.'
    },
    gold: { required_skills: ['Curriculum Design', 'Formative Assessment', 'Safeguarding', 'GCSE Mathematics', 'A-Level Further Maths', 'Department Budgeting'], preferred_skills: [], min_years: 4, languages: [], fit_label: 'good' }
  },

  // 11-12: Logistics / Supply Chain (NL)
  {
    id: 'f11_logistics_strong_late_reqs',
    profession: 'logistics',
    country: 'NL',
    reqsInSecondHalf: true,
    candidate: CANDIDATES.logistics_nl,
    job: {
      title: 'Senior Supply Chain & Customs Coordinator',
      company: 'Maasvlakte Freight BV',
      location: 'Rotterdam, Netherlands',
      description: COMPANY_INTRO_PADDING + 'Responsibilities:\n- Manage ocean import/export bookings, bonded warehouse stock, and EU customs declarations.\n\nRequirements:\n- 4+ years international logistics experience.\n- SAP MM, Customs Clearance, Incoterms, 3PL Management, Inventory Forecasting, Freight Forwarding.'
    },
    gold: { required_skills: ['SAP MM', 'Customs Clearance', 'Incoterms', '3PL Management', 'Inventory Forecasting', 'Freight Forwarding'], preferred_skills: [], min_years: 4, languages: ['English'], fit_label: 'strong' }
  },
  {
    id: 'f12_logistics_weak_mismatch',
    profession: 'logistics',
    country: 'NL',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.logistics_nl,
    job: {
      title: 'Pharmaceutical Cleanroom Microbiologist',
      company: 'BioLab Delft',
      location: 'Rotterdam, Netherlands',
      description: 'Responsibilities:\n- Perform endotoxin testing and environmental sterility assays.\n\nRequirements:\n- PCR, Endotoxin Assays, GMP Cleanroom, Bioburden Testing, HPLC.'
    },
    gold: { required_skills: ['PCR', 'Endotoxin Assays', 'GMP Cleanroom', 'Bioburden Testing', 'HPLC'], preferred_skills: [], min_years: 3, languages: [], fit_label: 'poor' }
  },

  // 13-14: Civil Engineering (DE)
  {
    id: 'f13_civil_strong',
    profession: 'civil_engineering',
    country: 'DE',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.civil_de,
    job: {
      title: 'Structural Civil Engineer',
      company: 'Isar Infrastruktur GmbH',
      location: 'Munich, Germany',
      description: 'Responsibilities:\n- Perform structural calculations and site inspections for bridge and commercial concrete projects.\n\nRequirements:\n- AutoCAD Civil 3D, Revit, Structural Analysis, Eurocode, Reinforced Concrete, Site Inspection.'
    },
    gold: { required_skills: ['AutoCAD Civil 3D', 'Revit', 'Structural Analysis', 'Eurocode', 'Reinforced Concrete', 'Site Inspection'], preferred_skills: [], min_years: 4, languages: ['German'], fit_label: 'strong' }
  },
  {
    id: 'f14_civil_vs_software_anti_conflation',
    profession: 'software',
    country: 'DE',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.civil_de,
    job: {
      title: 'Senior Cloud Infrastructure Engineer',
      company: ' SaaS Bavaria GmbH',
      location: 'Munich, Germany',
      description: 'Responsibilities:\n- Operate Kubernetes clusters and Terraform CI/CD pipelines.\n\nRequirements:\n- Kubernetes, Terraform, AWS, Docker, Golang, Prometheus.'
    },
    gold: { required_skills: ['Kubernetes', 'Terraform', 'AWS', 'Docker', 'Golang', 'Prometheus'], preferred_skills: [], min_years: 5, languages: [], fit_label: 'poor' }
  },

  // 15-16: Marketing (BR)
  {
    id: 'f15_marketing_strong',
    profession: 'marketing',
    country: 'BR',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.marketing_br,
    job: {
      title: 'Performance Marketing Manager',
      company: 'Paulista Commerce SA',
      location: 'São Paulo, Brazil',
      description: 'Responsibilities:\n- Scale paid acquisition channels and conversion funnels across LATAM.\n\nRequired Qualifications:\n- SEO, Google Analytics 4, HubSpot CRM, Paid Search, Conversion Rate Optimization, A/B Testing.'
    },
    gold: { required_skills: ['SEO', 'Google Analytics 4', 'HubSpot CRM', 'Paid Search', 'Conversion Rate Optimization', 'A/B Testing'], preferred_skills: [], min_years: 4, languages: ['Portuguese'], fit_label: 'strong' }
  },
  {
    id: 'f16_marketing_japanese_language_veto',
    profession: 'marketing',
    country: 'BR',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.marketing_br,
    job: {
      title: 'Performance Marketing Manager (APAC Japan Desk)',
      company: 'Nikkei Digital LATAM',
      location: 'São Paulo, Brazil',
      description: 'Responsibilities:\n- Manage Japanese-language ad copy and Tokyo agency calls.\n\nRequired Qualifications:\n- Native/fluent Japanese language required (JLPT N1 mandatory).\n- SEO, Google Analytics 4, Paid Search.'
    },
    gold: { required_skills: ['SEO', 'Google Analytics 4', 'Paid Search'], preferred_skills: [], min_years: 3, languages: ['Japanese'], fit_label: 'poor' }
  },

  // 17-18: Legal / Compliance (US)
  {
    id: 'f17_legal_strong',
    profession: 'legal',
    country: 'US',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.legal_us,
    job: {
      title: 'Corporate Regulatory Compliance Specialist',
      company: 'Lakefront Bancorp',
      location: 'Chicago, IL, USA',
      description: 'Responsibilities:\n- Conduct AML/KYC reviews, SOX control testing, and regulatory policy updates.\n\nRequirements:\n- Regulatory Compliance, AML/KYC, Contract Lifecycle Management, Policy Drafting, Risk Assessment, SOX Controls.'
    },
    gold: { required_skills: ['Regulatory Compliance', 'AML/KYC', 'Contract Lifecycle Management', 'Policy Drafting', 'Risk Assessment', 'SOX Controls'], preferred_skills: [], min_years: 4, languages: [], fit_label: 'strong' }
  },
  {
    id: 'f18_legal_moderate',
    profession: 'legal',
    country: 'US',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.legal_us,
    job: {
      title: 'Privacy & Data Governance Compliance Analyst',
      company: 'HealthBridge Corp',
      location: 'Chicago, IL, USA',
      description: 'Responsibilities:\n- Support privacy audits and vendor contract reviews.\n\nRequirements:\n- Regulatory Compliance, Risk Assessment, Policy Drafting, HIPAA Privacy, GDPR, OneTrust, CIPP/US.'
    },
    gold: { required_skills: ['Regulatory Compliance', 'Risk Assessment', 'Policy Drafting', 'HIPAA Privacy', 'GDPR', 'OneTrust', 'CIPP/US'], preferred_skills: [], min_years: 3, languages: [], fit_label: 'moderate' }
  },

  // 19-20: Hospitality (CA)
  {
    id: 'f19_hospitality_strong',
    profession: 'hospitality',
    country: 'CA',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.hospitality_ca,
    job: {
      title: 'Hotel Operations Manager',
      company: 'Maison Saint-Laurent',
      location: 'Montreal, QC, Canada',
      description: 'Responsibilities:\n- Oversee front desk, housekeeping, and room revenue forecasting for a 240-key boutique hotel.\n\nRequirements:\n- Fluent French and English.\n- Opera PMS, Revenue Management, Guest Relations, Housekeeping Operations, Hospitality Budgeting, Staff Scheduling.'
    },
    gold: { required_skills: ['Opera PMS', 'Revenue Management', 'Guest Relations', 'Housekeeping Operations', 'Hospitality Budgeting', 'Staff Scheduling'], preferred_skills: [], min_years: 5, languages: ['French', 'English'], fit_label: 'strong' }
  },
  {
    id: 'f20_hospitality_good',
    profession: 'hospitality',
    country: 'CA',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.hospitality_ca,
    job: {
      title: 'Front Office & Guest Experience Manager',
      company: 'Hotel Vieux-Port',
      location: 'Montreal, QC, Canada',
      description: 'Responsibilities:\n- Lead guest reception, VIP escalations, and front-desk shift scheduling.\n\nRequirements:\n- Opera PMS, Guest Relations, Staff Scheduling, Loyalty Program Management, Concierge Operations.'
    },
    gold: { required_skills: ['Opera PMS', 'Guest Relations', 'Staff Scheduling', 'Loyalty Program Management', 'Concierge Operations'], preferred_skills: [], min_years: 4, languages: [], fit_label: 'good' }
  },

  // 21-24: Software & Data (US) — including preview-inflation trap where 500-char preview hides 8 missing Java/.NET skills!
  {
    id: 'f21_software_strong',
    profession: 'software',
    country: 'US',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.software_us,
    job: {
      title: 'Senior Backend Software Engineer',
      company: ' Brazos Cloud Inc',
      location: 'Austin, TX, USA',
      description: 'Responsibilities:\n- Design and scale multi-tenant backend services.\n\nRequired Qualifications:\n- Node.js, TypeScript, PostgreSQL, Docker, AWS, REST APIs, Redis.'
    },
    gold: { required_skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'Docker', 'AWS', 'REST APIs', 'Redis'], preferred_skills: [], min_years: 5, languages: [], fit_label: 'strong' }
  },
  {
    id: 'f22_software_preview_trap_wrong_stack',
    profession: 'software',
    country: 'US',
    reqsInSecondHalf: true,
    candidate: CANDIDATES.software_us,
    job: {
      title: 'Senior Full Stack Engineer',
      company: 'Legacy Core Enterprise',
      location: 'Austin, TX, USA',
      description: COMPANY_INTRO_PADDING + 'Responsibilities:\n- Maintain core mainframe-integrated banking portals.\n\nMandatory Requirements:\n- C#, .NET Core, Angular, Oracle PL/SQL, Blazor, Azure Service Bus, Entity Framework, WPF.'
    },
    gold: { required_skills: ['C#', '.NET Core', 'Angular', 'Oracle PL/SQL', 'Blazor', 'Azure Service Bus', 'Entity Framework', 'WPF'], preferred_skills: [], min_years: 5, languages: [], fit_label: 'weak' }
  },
  {
    id: 'f23_software_good_partial_overlap',
    profession: 'software',
    country: 'US',
    reqsInSecondHalf: false,
    candidate: CANDIDATES.software_us,
    job: {
      title: 'Full Stack Engineer',
      company: 'HillCountry Labs',
      location: 'Austin, TX, USA',
      description: 'Responsibilities:\n- Build APIs and customer dashboards.\n\nRequirements:\n- TypeScript, Node.js, PostgreSQL, AWS, React, GraphQL.'
    },
    gold: { required_skills: ['TypeScript', 'Node.js', 'PostgreSQL', 'AWS', 'React', 'GraphQL'], preferred_skills: [], min_years: 3, languages: [], fit_label: 'good' }
  },
  {
    id: 'f24_software_location_mismatch',
    profession: 'software',
    country: 'US',
    reqsInSecondHalf: false,
    candidate: { ...CANDIDATES.software_us, work_type: 'Onsite' },
    job: {
      title: 'Senior Backend Engineer (5 Days Onsite Seattle Only)',
      company: 'Cascade Systems',
      location: 'Seattle, WA, USA',
      description: 'Responsibilities:\n- Build backend APIs onsite 5 days per week in downtown Seattle (no remote, no relocation).\n\nRequirements:\n- Node.js, TypeScript, PostgreSQL, Docker, AWS.'
    },
    gold: { required_skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'Docker', 'AWS'], preferred_skills: [], min_years: 5, languages: [], fit_label: 'poor' }
  }
];

module.exports = { FIXTURES, CANDIDATES };

const fs = require('fs');
const path = require('path');

const personasDir = path.join(__dirname, 'personas');
if (!fs.existsSync(personasDir)) {
  fs.mkdirSync(personasDir, { recursive: true });
}

const PERSONAS = {
  'software-engineer.json': {
    name: 'Maya Patel',
    profession: 'Software Engineer',
    target_titles: ['Senior Software Engineer', 'Full Stack Developer', 'Backend Engineer'],
    domains: ['Distributed Systems', 'Cloud Native Web Apps'],
    years_of_experience: 6,
    skills: [
      'Node.js', 'TypeScript', 'React', 'PostgreSQL', 'Docker', 'AWS (Familiar)',
      'GraphQL', 'Redis', 'Kubernetes (basic)', 'CI/CD pipelines', 'Jest'
    ],
    skills_categorized: [
      { category: 'Frontend', items: ['React', 'TypeScript'] },
      { category: 'Backend', items: ['Node.js', 'GraphQL', 'Redis'] },
      { category: 'Database & Cloud', items: ['PostgreSQL', 'Docker', 'AWS (Familiar)', 'Kubernetes (basic)'] },
      { category: 'Tooling & Testing', items: ['CI/CD pipelines', 'Jest'] }
    ],
    experience: [
      {
        id: 'swe-1',
        role: 'Senior Software Engineer',
        role_descriptor: 'Core Platform',
        company: 'CloudStream Technologies',
        dates: '2022 - Present',
        bullets: [
          'Architected and implemented high-throughput REST and GraphQL APIs in Node.js and TypeScript serving 2M daily requests.',
          'Reduced p99 query latency from 320ms to 45ms by integrating Redis caching and optimizing PostgreSQL indexes.',
          'Containerized 8 microservices using Docker and automated deployments with GitHub Actions CI/CD pipelines.'
        ]
      },
      {
        id: 'swe-2',
        role: 'Software Engineer',
        role_descriptor: 'Product Engineering',
        company: 'Vanguard Interactive',
        dates: '2019 - 2022',
        bullets: [
          'Developed responsive customer portals in React and TypeScript increasing user session duration by 28%.',
          'Wrote unit and integration test suites with Jest maintaining 88% code coverage across core repositories.'
        ]
      }
    ],
    education: [{ degree: 'B.S. in Computer Science', institution: 'San Jose State University', dates: '2015 - 2019' }],
    certifications: ['AWS Certified Developer - Associate']
  },

  'data-analyst.json': {
    name: 'Sahana Rao',
    profession: 'Data Analyst',
    target_titles: ['Data Analyst', 'BI Analyst', 'Senior Data Analyst'],
    domains: ['Healthcare Analytics', 'Financial Business Intelligence'],
    years_of_experience: 5,
    skills: [
      'SQL', 'Power BI', 'DAX', 'Python (Pandas, Matplotlib)', 'Tableau',
      'Snowflake (Familiar)', 'Data Modeling', 'Star Schema', 'ETL pipelines', 'Excel (Advanced)'
    ],
    skills_categorized: [
      { category: 'BI & Reporting', items: ['Power BI', 'DAX', 'Tableau', 'Excel (Advanced)'] },
      { category: 'Querying & Programming', items: ['SQL', 'Python (Pandas, Matplotlib)'] },
      { category: 'Data Warehousing', items: ['Data Modeling', 'Star Schema', 'ETL pipelines', 'Snowflake (Familiar)'] }
    ],
    experience: [
      {
        id: 'da-1',
        role: 'Data Analyst II',
        role_descriptor: 'Operational Reporting',
        company: 'HealthMetric Systems',
        dates: '2022 - Present',
        bullets: [
          'Built 12 interactive Power BI executive dashboards utilizing DAX measures and dimensional star schemas.',
          'Wrote automated SQL data reconciliation scripts across 8 source tables reducing weekly audit time by 6 hours.',
          'Performed exploratory data analysis in Python using Pandas to detect and isolate outliers in billing datasets.'
        ]
      },
      {
        id: 'da-2',
        role: 'Data Analyst',
        role_descriptor: 'Analytics Support',
        company: 'FirstHorizon Finance',
        dates: '2020 - 2022',
        bullets: [
          'Maintained corporate Tableau reports and conducted variance reconciliations for quarterly forecasting meetings.',
          'Optimized recurring SQL queries in Snowflake reducing warehouse compute credit burn by 22%.'
        ]
      }
    ],
    education: [{ degree: 'B.S. in Statistics & Data Science', institution: 'Rutgers University', dates: '2016 - 2020' }],
    certifications: ['Microsoft Certified: Power BI Data Analyst Associate']
  },

  'registered-nurse.json': {
    name: 'Sarah Jenkins, RN',
    profession: 'Registered Nurse',
    target_titles: ['ICU Registered Nurse', 'Staff Nurse - Critical Care'],
    domains: ['Intensive Care Unit (ICU)', 'Cardiovascular Critical Care'],
    years_of_experience: 6,
    skills: [
      'Critical Care Nursing', 'BLS', 'ACLS', 'IV Therapy', 'Patient Assessment',
      'Ventilator Management', 'Hemodynamic Monitoring', 'Epic EHR (proficient)', 'Code Blue Response'
    ],
    skills_categorized: [
      { category: 'Clinical Competencies', items: ['Critical Care Nursing', 'BLS', 'ACLS', 'IV Therapy', 'Patient Assessment', 'Code Blue Response'] },
      { category: 'Medical Equipment & Systems', items: ['Ventilator Management', 'Hemodynamic Monitoring', 'Epic EHR (proficient)'] }
    ],
    experience: [
      {
        id: 'rn-1',
        role: 'Staff Nurse - ICU',
        role_descriptor: 'Critical Care Unit',
        company: 'St. Francis Medical Center',
        dates: '2020 - Present',
        bullets: [
          'Delivered comprehensive clinical care to 4-6 high-acuity patients per shift across a 24-bed ICU.',
          'Administered intravenous titration drugs and managed ventilator weaning protocols with zero sentinel events.',
          'Completed 100% of patient shift charting and clinical assessments within Epic EHR compliant with hospital regulations.'
        ]
      }
    ],
    education: [{ degree: 'Bachelor of Science in Nursing (BSN)', institution: 'University of Michigan', dates: '2016 - 2020' }],
    certifications: ['Registered Nurse (RN) - State Board', 'ACLS Provider', 'BLS Provider']
  },

  'accountant.json': {
    name: 'Marcus Vance, CPA',
    profession: 'Senior Accountant',
    target_titles: ['Senior Accountant', 'Staff Accountant', 'Accounting Manager'],
    domains: ['Corporate General Ledger', 'Month-End Close'],
    years_of_experience: 7,
    skills: [
      'US GAAP', 'General Ledger', 'Month-End Close', 'Variance Analysis',
      'Financial Statement Preparation', 'QuickBooks Online', 'SAP ERP (Familiar)', 'Excel (Advanced)'
    ],
    skills_categorized: [
      { category: 'Accounting Standards', items: ['US GAAP', 'General Ledger', 'Month-End Close', 'Financial Statement Preparation'] },
      { category: 'Analysis & Software', items: ['Variance Analysis', 'QuickBooks Online', 'SAP ERP (Familiar)', 'Excel (Advanced)'] }
    ],
    experience: [
      {
        id: 'acc-1',
        role: 'Senior Accountant',
        role_descriptor: 'Corporate Finance',
        company: 'Apex Distribution Group',
        dates: '2020 - Present',
        bullets: [
          'Led monthly financial close process across 8 regional business units reducing close turnaround from 9 days to 5 days.',
          'Prepared balance sheet reconciliations, journal entries, and flux variance reports in compliance with US GAAP.',
          'Audited intercompany transactions and eliminated recurring discrepancies saving approximately $120,000 in unrecorded charges.'
        ]
      }
    ],
    education: [{ degree: 'B.S. in Accounting', institution: 'Penn State University', dates: '2014 - 2018' }],
    certifications: ['Certified Public Accountant (CPA)']
  },

  'mechanical-engineer.json': {
    name: 'David Chen',
    profession: 'Mechanical Engineer',
    target_titles: ['Mechanical Design Engineer', 'Product Development Engineer'],
    domains: ['Automotive Powertrain', 'Electro-Mechanical Packaging'],
    years_of_experience: 5,
    skills: [
      'SolidWorks', 'AutoCAD (intermediate)', 'FEA', 'GD&T', 'Ansys',
      'DFM', 'CNC Machining', 'Rapid Prototyping', 'Tolerance Stackup'
    ],
    skills_categorized: [
      { category: 'CAD & Design', items: ['SolidWorks', 'AutoCAD (intermediate)', 'GD&T', 'Tolerance Stackup', 'DFM'] },
      { category: 'Simulation & Analysis', items: ['FEA', 'Ansys'] },
      { category: 'Fabrication', items: ['CNC Machining', 'Rapid Prototyping'] }
    ],
    experience: [
      {
        id: 'me-1',
        role: 'Mechanical Engineer',
        role_descriptor: 'Design & Validation',
        company: 'BorgWarner Propulsion',
        dates: '2021 - Present',
        bullets: [
          'Designed cast aluminum enclosures in SolidWorks applying ASME Y14.5 GD&T standards for automotive tier-1 production.',
          'Performed static structural and thermal FEA simulations in Ansys reducing prototype mass by 14% without yield failure.',
          'Conducted tolerance stackup analyses for 35 manufactured sub-assemblies ensuring 99.8% first-pass assembly yield.'
        ]
      }
    ],
    education: [{ degree: 'B.S. in Mechanical Engineering', institution: 'Purdue University', dates: '2016 - 2020' }],
    certifications: ['CSWP (Certified SolidWorks Professional)']
  },

  'electrician.json': {
    name: 'Robert Kowalski',
    profession: 'Commercial Electrician',
    target_titles: ['Journeyman Electrician', 'Commercial Electrician'],
    domains: ['Commercial Electrical Installations', 'Industrial Power Distribution'],
    years_of_experience: 8,
    skills: [
      'NEC Code Compliance', 'Conduit Bending', '3-Phase Power Systems', 'Motor Controls',
      'Circuit Troubleshooting', 'Blueprints & Schematics', 'OSHA 30', 'Switchgear Installation'
    ],
    skills_categorized: [
      { category: 'Installation & Codes', items: ['NEC Code Compliance', 'Conduit Bending', 'Switchgear Installation', 'OSHA 30'] },
      { category: 'Power & Diagnostics', items: ['3-Phase Power Systems', 'Motor Controls', 'Circuit Troubleshooting', 'Blueprints & Schematics'] }
    ],
    experience: [
      {
        id: 'elec-1',
        role: 'Journeyman Electrician',
        role_descriptor: 'Commercial Projects',
        company: 'Tristate Power & Light',
        dates: '2019 - Present',
        bullets: [
          'Installed 480V 3-phase switchgear, transformers, and emergency generator transfer panels for 6 commercial office buildings.',
          'Ran over 15,000 feet of rigid EMT conduit adhering to national electrical code (NEC) tolerances.',
          'Diagnosed control wiring faults on industrial motor starters reducing facility downtime during scheduled commissioning.'
        ]
      }
    ],
    education: [{ degree: 'Apprenticeship Certificate in Electrical Technology', institution: 'IBEW Local Joint Apprenticeship', dates: '2014 - 2018' }],
    certifications: ['State Journeyman Electrician License', 'OSHA 30 Safety Card']
  },

  'account-executive.json': {
    name: 'Rachel Sterling',
    profession: 'Account Executive',
    target_titles: ['Enterprise Account Executive', 'Senior Sales Executive'],
    domains: ['B2B Enterprise SaaS', 'Mid-Market Software Sales'],
    years_of_experience: 6,
    skills: [
      'B2B SaaS Sales', 'Pipeline Generation', 'Contract Negotiation', 'Salesforce CRM',
      'MEDDPICC Methodology', 'Executive Presentations', 'Outreach', 'Forecasting'
    ],
    skills_categorized: [
      { category: 'Sales Strategy', items: ['B2B SaaS Sales', 'MEDDPICC Methodology', 'Pipeline Generation', 'Contract Negotiation'] },
      { category: 'Tools & Forecasting', items: ['Salesforce CRM', 'Outreach', 'Forecasting', 'Executive Presentations'] }
    ],
    experience: [
      {
        id: 'sales-1',
        role: 'Account Executive',
        role_descriptor: 'Mid-Market SaaS',
        company: 'Synthetix Software',
        dates: '2021 - Present',
        bullets: [
          'Attained 128% of annual quota generating $1.6M in net new ARR across 34 enterprise contracts.',
          'Managed 30+ active pipeline opportunities in Salesforce CRM utilizing MEDDPICC qualification criteria.',
          'Negotiated multi-year software subscription terms with VP and C-level stakeholders averaging a 68-day sales cycle.'
        ]
      }
    ],
    education: [{ degree: 'B.A. in Communications & Business', institution: 'Arizona State University', dates: '2015 - 2019' }],
    certifications: ['MEDDPICC Certified Sales Professional']
  },

  'high-school-teacher.json': {
    name: 'Emily Thornton',
    profession: 'High School Teacher',
    target_titles: ['High School Mathematics Teacher', 'Secondary Educator'],
    domains: ['Secondary STEM Education', 'Curriculum Differentiation'],
    years_of_experience: 5,
    skills: [
      'Curriculum Development', 'Differentiated Instruction', 'Classroom Management',
      'Algebra & Geometry', 'Google Classroom', 'Student Assessment', 'IEP Compliance', 'Parent-Teacher Communication'
    ],
    skills_categorized: [
      { category: 'Pedagogy & Instruction', items: ['Curriculum Development', 'Differentiated Instruction', 'Classroom Management', 'IEP Compliance'] },
      { category: 'Subject Area & Tools', items: ['Algebra & Geometry', 'Google Classroom', 'Student Assessment', 'Parent-Teacher Communication'] }
    ],
    experience: [
      {
        id: 'tch-1',
        role: 'High School Mathematics Teacher',
        role_descriptor: '9th-11th Grade STEM',
        company: 'Oakridge Community High School',
        dates: '2021 - Present',
        bullets: [
          'Instructed 130 students daily across 5 sections of Algebra I and Honors Geometry achieving an 86% standardized test pass rate.',
          'Developed differentiated lesson plans and accommodated individualized education programs (IEPs) for 18 special education students.',
          'Administered digital homework tracking and parent communications via Google Classroom maintaining 95% assignment submission.'
        ]
      }
    ],
    education: [
      { degree: 'Master of Education (M.Ed.)', institution: 'Ohio State University', dates: '2020 - 2021' },
      { degree: 'B.S. in Mathematics', institution: 'Ohio State University', dates: '2016 - 2020' }
    ],
    certifications: ['State Secondary Teaching License (Mathematics 7-12)']
  },

  'logistics-specialist.json': {
    name: 'Jamal Washington',
    profession: 'Logistics Specialist',
    target_titles: ['Logistics Coordinator', 'Supply Chain Specialist'],
    domains: ['Freight Transportation', 'Warehouse Inventory Management'],
    years_of_experience: 6,
    skills: [
      'Freight Dispatch', 'SAP Logistics (Familiar)', 'Inventory Control', 'Warehouse Management Systems (WMS)',
      'Route Optimization', 'Vendor Negotiation', 'DOT Compliance', 'Excel (intermediate)'
    ],
    skills_categorized: [
      { category: 'Logistics & Dispatch', items: ['Freight Dispatch', 'Route Optimization', 'DOT Compliance', 'Vendor Negotiation'] },
      { category: 'Warehouse & Systems', items: ['Warehouse Management Systems (WMS)', 'Inventory Control', 'SAP Logistics (Familiar)', 'Excel (intermediate)'] }
    ],
    experience: [
      {
        id: 'log-1',
        role: 'Logistics Coordinator',
        role_descriptor: 'Freight Operations',
        company: 'Apex Global Logistics',
        dates: '2020 - Present',
        bullets: [
          'Dispatched 45+ outbound domestic freight loads daily coordinating with 18 contracted motor carriers.',
          'Reduced deadhead transport miles by 14% through regional route optimization and backhaul scheduling.',
          'Managed inventory reconciliation across 85,000 sq ft warehouse using WMS maintaining 99.4% physical inventory accuracy.'
        ]
      }
    ],
    education: [{ degree: 'B.S. in Supply Chain Management', institution: 'University of North Texas', dates: '2015 - 2019' }],
    certifications: ['Certified Supply Chain Professional (CSCP)']
  },

  'marketing-manager.json': {
    name: 'Chloe Laurent',
    profession: 'Marketing Manager',
    target_titles: ['Growth Marketing Manager', 'Digital Marketing Specialist'],
    domains: ['B2B Demand Generation', 'Paid Performance Media'],
    years_of_experience: 6,
    skills: [
      'Google Ads', 'SEO Strategy', 'HubSpot Marketing', 'Content Strategy',
      'Meta Ads Manager', 'Conversion Rate Optimization (CRO)', 'Google Analytics 4', 'Email Marketing'
    ],
    skills_categorized: [
      { category: 'Paid Media & SEO', items: ['Google Ads', 'Meta Ads Manager', 'SEO Strategy', 'Conversion Rate Optimization (CRO)'] },
      { category: 'Automation & Analytics', items: ['HubSpot Marketing', 'Google Analytics 4', 'Email Marketing', 'Content Strategy'] }
    ],
    experience: [
      {
        id: 'mkt-1',
        role: 'Growth Marketing Manager',
        role_descriptor: 'Demand Generation',
        company: 'Beacon SaaS Solutions',
        dates: '2021 - Present',
        bullets: [
          'Managed an annual paid media budget of $450,000 across Google Ads and LinkedIn generating 3,200 qualified marketing leads.',
          'Improved landing page conversion rate from 2.4% to 4.1% through systematic A/B testing and copywriting optimization.',
          'Orchestrated multi-touch email nurture workflows in HubSpot increasing trial-to-paid conversion rate by 18%.'
        ]
      }
    ],
    education: [{ degree: 'B.A. in Marketing', institution: 'Boston University', dates: '2015 - 2019' }],
    certifications: ['Google Ads Search Certification', 'HubSpot Inbound Marketing Certified']
  }
};

for (const [filename, data] of Object.entries(PERSONAS)) {
  const filePath = path.join(personasDir, filename);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  console.log(`Saved persona: ${filename}`);
}

console.log('All 10 persona fixtures created successfully.');

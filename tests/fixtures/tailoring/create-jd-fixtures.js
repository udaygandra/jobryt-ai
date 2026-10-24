'use strict';

const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'jds');
fs.mkdirSync(dir, { recursive: true });

const fixtures = [
  {
    id: '01-software-engineer',
    title: 'Senior Full Stack Engineer (Req #8921) - Remote',
    company: 'CloudNova Systems',
    description: `About the Role:
CloudNova Systems is looking for a Senior Full Stack Engineer to lead the architecture of our cloud analytics platform.

Key Responsibilities:
- Design, build, and deploy scalable microservices using Node.js, TypeScript, and Docker
- Develop responsive, accessible web interfaces in React and Next.js
- Optimize relational database queries and schema design in PostgreSQL
- Implement automated CI/CD pipelines and infrastructure as code on AWS
- Mentor junior engineers and conduct rigorous code reviews

Minimum Qualifications:
- 5+ years of professional full stack software engineering experience
- Strong proficiency in TypeScript, Node.js, and modern React
- Hands-on experience with PostgreSQL and relational database performance tuning
- Experience building RESTful APIs and event-driven architectures with message queues
- Experience with Docker containerization and AWS cloud infrastructure

Preferred Qualifications:
- Experience with GraphQL and Redis caching
- Familiarity with Kubernetes orchestration and Terraform
- Bachelor's degree in Computer Science or equivalent practical experience

Benefits:
- Competitive base salary and equity packages
- Unlimited paid time off and comprehensive healthcare coverage
- 401(k) matching up to 5%`
  },
  {
    id: '02-data-engineer',
    title: 'Staff Data Engineer [Hybrid]',
    company: 'FinMetrics Global',
    description: `Job Description:
FinMetrics Global is seeking a Staff Data Engineer to architect enterprise-grade data platforms.

Responsibilities:
- Build fault-tolerant distributed streaming and batch ETL pipelines using Apache Spark and Python
- Manage cloud data warehouse modeling and query optimization in Snowflake
- Stream financial market transaction events using Apache Kafka
- Orchestrate complex DAG workflows using Apache Airflow
- Ensure data governance, lineage, and strict SOC 2 compliance

Requirements:
- 8+ years of hands-on data engineering experience
- Expertise in Python, SQL, and Apache Spark
- Extensive experience with Snowflake and dimensional data modeling
- Proven track record with Apache Kafka streaming architectures
- Deep understanding of Apache Airflow pipeline orchestration

Nice to Have:
- Experience with dbt (data build tool)
- Knowledge of Delta Lake and Apache Iceberg table formats`
  },
  {
    id: '03-registered-nurse',
    title: 'Registered Nurse - Intensive Care Unit (ICU)',
    company: 'Mercy Memorial Hospital',
    description: `Position Summary:
The ICU Registered Nurse delivers specialized nursing care to critically ill patients requiring advanced hemodynamic monitoring.

Duties:
- Conduct rapid patient assessments and administer vasoactive medication infusions
- Manage continuous invasive arterial lines and mechanical ventilator support
- Document patient vital signs, clinical responses, and care plans in Epic EHR (Electronic Health Records)
- Collaborate closely with intensivists, respiratory therapists, and multidisciplinary trauma teams
- Advocate for patient safety and adhere to hospital infection control standards

Qualifications Required:
- Current Registered Nurse (RN) license in good standing
- 3+ years of clinical nursing experience in an Intensive Care Unit (ICU) or Critical Care setting
- Active Basic Life Support (BLS) and Advanced Cardiovascular Life Support (ACLS) certifications
- Demonstrated competency in continuous cardiac rhythm interpretation and airway management
- Hands-on experience documenting in Electronic Health Records (EHR)

Preferred Skills:
- Critical Care Registered Nurse (CCRN) certification
- Experience with continuous renal replacement therapy (CRRT)`
  },
  {
    id: '04-staff-accountant',
    title: 'Staff Accountant - Corporate Treasury',
    company: 'Harborview Financial Group',
    description: `About the Role:
We are hiring a Staff Accountant to manage general ledger accounting and financial reconciliations.

Responsibilities:
- Perform month-end close activities including journal entries and balance sheet reconciliations
- Maintain accuracy of the general ledger according to US GAAP (Generally Accepted Accounting Principles)
- Reconcile multi-currency bank accounts, prepaid expenses, and accrued liabilities
- Prepare monthly financial reporting packages and variance analyses for senior management
- Assist external auditors during annual audits by gathering supporting documentation

Minimum Qualifications:
- 3+ years of progressive corporate accounting experience
- Bachelor's degree in Accounting, Finance, or related business discipline
- Deep working knowledge of US GAAP (Generally Accepted Accounting Principles)
- Advanced proficiency in Microsoft Excel (VLOOKUP, INDEX/MATCH, Pivot Tables)
- Hands-on experience with enterprise general ledger systems like QuickBooks or NetSuite

Preferred Qualifications:
- Active CPA (Certified Public Accountant) candidate or license
- Experience with accounts payable and accounts receivable automated workflows`
  },
  {
    id: '05-mechanical-engineer',
    title: 'Senior Mechanical Engineer - Hardware Prototyping',
    company: 'Apex Robotics Corp',
    description: `Role Overview:
Apex Robotics is seeking an experienced Mechanical Engineer to lead precision mechanical hardware design.

What You Will Do:
- Create parametric 3D CAD models, subassemblies, and detailed engineering drawings in SolidWorks
- Perform structural stress, fatigue, and thermal simulation using Finite Element Analysis (FEA)
- Apply Geometric Dimensioning and Tolerancing (GD&T) per ASME Y14.5 standards
- Oversee rapid physical prototyping using CNC machining, injection molding, and 3D printing
- Validate physical prototypes through rigorous environmental, shock, and vibration testing

Requirements:
- 6+ years of mechanical product design and hardware development experience
- High proficiency in SolidWorks and complex surface modeling
- Hands-on expertise conducting Finite Element Analysis (FEA) and thermal simulations
- Mastery of Geometric Dimensioning and Tolerancing (GD&T)
- Bachelor's of Science in Mechanical Engineering (BSME)

Desired Qualifications:
- Experience with automated robotic actuator mechanisms
- Familiarity with DFM (Design for Manufacturability) and DFA principles`
  },
  {
    id: '06-commercial-electrician',
    title: 'Journeyman Commercial Electrician',
    company: 'Stellar Electric & Power',
    description: `Position Overview:
Stellar Electric is seeking a licensed Journeyman Electrician for commercial construction and industrial retrofit projects.

What You'll Do:
- Install, bend, and route EMT and rigid conduit ranging from 1/2 inch to 4 inches
- Terminate electrical switchgear, transformers, motor control centers, and 480V 3-phase power distribution panels
- Interpret electrical blueprints, schematics, and one-line wiring diagrams
- Troubleshoot electrical faults, ground faults, and continuity issues using multimeters and insulation testers
- Ensure all electrical installations strictly comply with the National Electrical Code (NEC) and OSHA regulations

What You Need:
- Valid Journeyman Electrician License
- 4+ years of commercial or industrial electrical construction experience
- Deep working knowledge of the National Electrical Code (NEC)
- Certified OSHA 10 or OSHA 30 construction safety credential
- Proven proficiency with mechanical and hydraulic conduit benders

Pluses:
- Master Electrician license
- Experience with PLC programming or commercial lighting control systems`
  },
  {
    id: '07-b2b-sales-rep',
    title: 'Enterprise Account Executive (B2B SaaS Sales)',
    company: 'Vanguard Software Solutions',
    description: `About the Position:
Drive high-growth enterprise expansion by closing complex enterprise software contracts.

Key Duties:
- Prospect, qualify, and close six-figure enterprise SaaS subscriptions with Fortune 1000 executives
- Lead complex multi-stakeholder consultative sales cycles from initial discovery to contract execution
- Manage sales pipelines, sales velocity, and accurate revenue forecasting in Salesforce CRM
- Partner with Solutions Engineers to deliver customized product demonstrations and proof of concepts
- Exceed quarterly revenue quotas through strategic account mapping and executive relationship building

Qualifications:
- 5+ years of quota-carrying B2B enterprise software sales experience
- Track record of consistently achieving or exceeding 100% annual sales quota
- Mastery of consultative selling methodologies such as MEDDPICC or Challenger Sale
- Extensive experience managing pipeline stages in Salesforce CRM
- Exceptional executive negotiation and contract closing skills

Nice to Have:
- Prior sales experience in cybersecurity, cloud infrastructure, or compliance software`
  },
  {
    id: '08-high-school-teacher',
    title: 'High School Mathematics Teacher',
    company: 'Oakridge Unified School District',
    description: `Job Summary:
Oakridge High School seeks an inspiring High School Mathematics Teacher for Algebra II and AP Calculus.

Key Responsibilities:
- Design standards-aligned lesson plans, instructional materials, and formative assessments
- Deliver engaging mathematical instruction adhering to state curriculum standards
- Maintain a structured, supportive, and inclusive classroom environment
- Differentiate instruction to support diverse learning styles and students with Individualized Education Plans (IEP)
- Communicate student academic progress constructively with parents, guardians, and academic counselors

Qualifications:
- Valid State Teaching Credential or Professional Educator License in Secondary Mathematics
- Bachelor's degree in Mathematics, Education, or closely related field
- Demonstrated experience teaching Algebra, Geometry, Precalculus, or AP Calculus
- Strong classroom management and positive behavioral intervention skills
- Experience utilizing educational technology and learning management systems (Google Classroom / Canvas)

Preferred:
- Master's degree in Mathematics Education
- Bilingual proficiency (Spanish/English)`
  },
  {
    id: '09-logistics-coordinator',
    title: 'Warehouse & Logistics Coordinator',
    company: 'Pacifica Supply Chain Logistics',
    description: `Role Summary:
Coordinate inbound receiving, inventory control, and outbound freight shipping operations.

Responsibilities:
- Oversee warehouse daily operations including receiving, picking, packing, and dispatching shipments
- Maintain real-time inventory tracking, bin accuracy, and cycle counts in SAP ERP
- Coordinate freight shipping schedules with LTL, FTL, and parcel carriers
- Audit incoming bills of lading (BOL), shipping manifests, and export compliance documents
- Enforce warehouse safety protocols and ensure strict compliance with OSHA standards

What You Bring:
- 3+ years of experience in warehouse operations, inventory control, or logistics coordination
- Hands-on proficiency with SAP ERP or enterprise Warehouse Management Systems (WMS)
- Strong understanding of freight carrier dispatching, LTL, and Bill of Lading (BOL) workflows
- Certified Forklift Operator credential and knowledge of OSHA warehouse safety regulations
- Proficiency with barcode scanners, RF guns, and inventory reconciliation spreadsheets

Preferred:
- APICS / ASCM certification (CPIM or CSCP)`
  },
  {
    id: '10-hr-generalist',
    title: 'Human Resources Generalist',
    company: 'Stratum Global Health',
    description: `Position Overview:
Provide comprehensive HR support across employee lifecycle management, compliance, and employee relations.

Day-to-Day Responsibilities:
- Administer employee onboarding, orientation, and offboarding workflows
- Investigate employee relations concerns and facilitate constructive workplace conflict resolution
- Manage employee benefits programs including open enrollment for healthcare, dental, and retirement plans
- Ensure organizational compliance with federal and state employment laws (FLSA, FMLA, ADA, EEOC)
- Maintain employee records, payroll adjustments, and performance reviews in Workday HRIS

Required Qualifications:
- 4+ years of hands-on Human Resources experience as an HR Generalist or Specialist
- Comprehensive understanding of US labor laws including FLSA, FMLA, and ADA
- Extensive experience administering employee benefits and employee relations investigations
- Proven proficiency with enterprise HRIS platforms, preferably Workday or ADP
- Bachelor's degree in Human Resources, Business Administration, or related discipline

Preferred:
- SHRM-CP, SHRM-SCP, or PHR certification`
  },
  {
    id: '11-digital-marketing-mgr',
    title: 'Digital Marketing Manager - Growth & Performance',
    company: 'Kinetic Media Group',
    description: `About the Role:
Lead customer acquisition and brand growth through data-driven digital marketing campaigns.

What You'll Do:
- Develop and execute multi-channel digital acquisition strategies across Search Engine Optimization (SEO) and paid search
- Manage paid media budgets and campaign optimization across Google Ads, Meta Ads, and LinkedIn Ads
- Analyze website traffic, conversion funnels, and customer journey analytics in Google Analytics 4 (GA4)
- Run continuous conversion rate optimization (CRO) and A/B testing on landing pages
- Oversee email marketing automation, lifecycle nurturing, and customer retention workflows in HubSpot

Requirements:
- 5+ years of digital marketing and growth performance experience
- Proven expertise in Search Engine Optimization (SEO) and Search Engine Marketing (SEM)
- Hands-on mastery of Google Ads, Meta Business Manager, and LinkedIn advertising
- Advanced proficiency with Google Analytics 4 (GA4) and Google Tag Manager
- Strong analytical ability to measure customer acquisition cost (CAC) and return on ad spend (ROAS)

Bonus Points:
- Google Ads and Google Analytics certifications
- Experience in B2B SaaS growth marketing`
  },
  {
    id: '12-cfo-finance-exec',
    title: 'Chief Financial Officer (CFO)',
    company: 'Apex BioTherapeutics Inc',
    description: `Executive Mandate:
Serve as the executive financial leader overseeing corporate finance, capital allocation, and investor relations.

Executive Responsibilities:
- Lead long-term financial strategy, capital allocation, equity financings, and debt structuring
- Present financial performance, projections, and audit findings directly to the Board of Directors
- Oversee corporate accounting, financial planning and analysis (FP&A), and SEC regulatory compliance
- Direct financial due diligence and valuation modeling for mergers and acquisitions (M&A)
- Maintain relationships with commercial banks, institutional investors, and external audit partners

Qualifications:
- 12+ years of senior financial leadership experience with at least 5 years as CFO or VP of Finance
- Proven experience leading capital raises, venture financings, or public market filings
- Deep knowledge of US GAAP, SEC regulations, Sarbanes-Oxley (SOX) compliance, and tax strategy
- Active CPA (Certified Public Accountant) license or MBA in Finance from an accredited institution
- Demonstrated track record managing enterprise P&L exceeding $50M+ annual revenue`
  },
  {
    id: '13-retail-store-manager',
    title: 'Retail Store Manager',
    company: 'Summit Outdoor Outfitters',
    description: `Role Summary:
Oversee daily retail store operations, team leadership, customer satisfaction, and profitability.

Key Responsibilities:
- Manage the retail store Profit and Loss (P&L) statement to achieve sales revenue and gross margin targets
- Recruit, hire, train, and coach retail associates and assistant managers
- Supervise visual merchandising standards, floor resets, and promotional product placement
- Manage store inventory levels, stock replenishments, and loss prevention shrinkage audits
- Resolve customer escalations promptly to ensure outstanding service ratings

What We Need:
- 4+ years of retail store management experience with direct accountability for P&L results
- Demonstrated success leading and developing high-performing retail sales teams
- Strong understanding of visual merchandising, inventory turnover, and loss prevention
- Proficiency with Point of Sale (POS) retail software and staff scheduling tools
- Flexibility to work rotating shifts including weekends and retail peak holidays`
  },
  {
    id: '14-executive-chef',
    title: 'Executive Chef - Fine Dining',
    company: 'Lumiere Bistro & Lounge',
    description: `About the Position:
Lumiere Bistro seeks an Executive Chef to direct all culinary operations, seasonal menu development, and kitchen management.

What You Will Do:
- Create innovative seasonal menus, recipe specifications, and plate presentations
- Manage kitchen Profit & Loss including food cost percentages and culinary labor costs
- Direct line cooking, prep stations, and expedited banquet meal service during high-volume shifts
- Establish and enforce strict kitchen hygiene, sanitation, and food safety standards per HACCP guidelines
- Source fresh ingredients and negotiate competitive wholesale pricing with regional food vendors

Qualifications Required:
- 6+ years of culinary experience with at least 2 years as Executive Chef or Chef de Cuisine
- Proven ability to maintain food costs within targeted budgeted margins
- Current ServSafe Food Manager or equivalent state food safety certification
- Deep knowledge of culinary techniques, knife skills, food chemistry, and HACCP compliance
- Culinary Arts degree from an accredited culinary institute or equivalent professional apprenticeship`
  },
  {
    id: '15-civil-engineer',
    title: 'Civil Project Engineer - Site Development',
    company: 'Paramount Engineering Consultants',
    description: `Job Description:
Paramount Engineering is hiring a Civil Project Engineer for land development, grading, and drainage projects.

Primary Duties:
- Design civil site development plans, roadway alignments, and earthwork grading in AutoCAD Civil 3D
- Perform hydrological stormwater management modeling and erosion control calculations
- Prepare utility layout plans for municipal water, sanitary sewer, and storm drainage systems
- Coordinate with municipal zoning boards and Department of Transportation (DOT) for permit approvals
- Conduct periodic on-site construction inspections to verify contractor plan compliance

Qualifications:
- 4+ years of civil engineering design experience in site development or municipal infrastructure
- Bachelor of Science in Civil Engineering (BSCE)
- Active Professional Engineer (PE) license or Engineer in Training (EIT) certification
- Extensive proficiency in AutoCAD Civil 3D for site grading and utility design
- Strong knowledge of local zoning regulations, stormwater permitting, and DOT design standards`
  },
  {
    id: '16-cybersecurity-analyst',
    title: 'Cybersecurity SOC Analyst (Incident Response)',
    company: 'Sentinel Defense Network',
    description: `Position Overview:
Monitor security operations center (SOC) alerts, triage threat telemetry, and lead incident response.

Key Duties:
- Monitor and analyze real-time security alerts from SIEM (Security Information and Event Management) platforms like Splunk
- Investigate endpoint detection and response (EDR) alerts across enterprise workstations and servers
- Perform digital forensics, malware triage, and root cause analysis for security incidents
- Coordinate threat hunting exercises utilizing the MITRE ATT&CK framework
- Conduct vulnerability scanning and assist infrastructure teams with patch remediation

Qualifications:
- 3+ years of experience in a Security Operations Center (SOC) or Incident Response role
- Hands-on proficiency with SIEM platforms (Splunk, Microsoft Sentinel, or QRadar)
- Solid understanding of TCP/IP networking, firewalls, DNS, and packet analysis using Wireshark
- Knowledge of the NIST Cybersecurity Framework and MITRE ATT&CK matrix
- Industry security certification such as CompTIA Security+, CySA+, or GIAC GCIH`
  },
  {
    id: '17-customer-success',
    title: 'Customer Success Specialist',
    company: 'Beacon SaaS Solutions',
    description: `Role Summary:
Drive enterprise software adoption, customer onboarding satisfaction, and customer retention.

Responsibilities:
- Guide newly signed enterprise clients through product onboarding, technical configuration, and user training
- Serve as the primary post-sales point of contact for customer inquiries, workflow questions, and escalation management
- Monitor account health metrics, product usage logs, and customer satisfaction scores (CSAT / NPS)
- Conduct Quarterly Business Reviews (QBRs) to demonstrate platform ROI and uncover expansion opportunities
- Partner with product management to relay customer feature requests and bug reports

What We Need:
- 3+ years of customer success, client management, or account management experience in B2B SaaS
- Proven record of driving customer retention and reducing customer churn rates
- Hands-on experience with customer ticketing and CRM tools like Zendesk and Salesforce
- Outstanding verbal and written communication skills with strong presentation ability
- Analytical mindset capable of interpreting customer telemetry data to diagnose churn risks`
  },
  {
    id: '18-automotive-tech',
    title: 'Master Automotive Technician',
    company: 'Caliber Precision Motors',
    description: `Job Summary:
Perform diagnostic troubleshooting, mechanical repairs, and scheduled maintenance on modern domestic and foreign vehicles.

What You'll Do:
- Diagnose mechanical and electrical drivability concerns using OBD-II diagnostic scan tools and digital oscilloscopes
- Perform engine repairs, timing belt replacements, cylinder head overhauls, and transmission servicing
- Inspect, overhaul, and service hydraulic brake systems, ABS modules, steering linkages, and suspension components
- Perform precision 4-wheel computerized alignment and tire balancing
- Maintain clean, safe service bays conforming to environmental hazardous waste and OSHA guidelines

Qualifications:
- 5+ years of automotive diagnostic and repair experience
- Valid ASE (Automotive Service Excellence) certifications in engine repair, brakes, and electrical systems
- Expertise with computerized diagnostic scan tools (Snap-on, Autel, or factory scan tools)
- Valid state driver's license with clean driving record
- Ownership of professional mechanic tool set`
  },
  {
    id: '19-product-manager',
    title: 'Senior Product Manager - Mobile Applications',
    company: 'Orbital Digital Labs',
    description: `Position Description:
Define product strategy and roadmap execution for our flagship iOS and Android consumer mobile applications.

What You Will Do:
- Translate customer research, user telemetry, and business objectives into clear Product Requirement Documents (PRDs)
- Lead Agile Scrum sprint rituals including backlog grooming, sprint planning, and user story acceptance
- Collaborate closely with UI/UX product designers to build intuitive mobile workflows and interactive prototypes
- Define and track key performance indicators (KPIs) including monthly active users (MAU), retention, and feature adoption
- Coordinate with engineering and marketing teams to ensure smooth on-time feature launches

Requirements:
- 4+ years of product management experience managing native iOS or Android mobile applications
- Proven track record authoring detailed Product Requirement Documents (PRDs) and user stories
- Deep experience leading cross-functional teams in an Agile Scrum framework
- Strong analytical skills utilizing product analytics platforms like Amplitude or Mixpanel
- Bachelor's degree in Computer Science, Human-Computer Interaction, or related discipline`
  },
  {
    id: '20-physical-therapist',
    title: 'Physical Therapist - Outpatient Orthopedics',
    company: 'MotionCare Rehabilitation Services',
    description: `Position Overview:
Provide comprehensive outpatient physical therapy for musculoskeletal disorders, post-surgical recovery, and sports injuries.

What You'll Do:
- Conduct initial patient evaluations including range of motion, muscle strength, postural alignment, and functional mobility
- Formulate individualized, evidence-based physical therapy care plans and measurable therapeutic goals
- Administer skilled manual therapy techniques, joint mobilizations, and therapeutic exercise protocols
- Educate patients and family members on home exercise programs (HEP) and ergonomic posture principles
- Document patient progress notes and discharge summaries in compliance with Medicare and state licensing standards

Qualifications:
- Doctor of Physical Therapy (DPT) degree from an accredited physical therapy program
- Active state Physical Therapist license in good standing
- Current CPR / Basic Life Support (BLS) certification
- Clinical competence in orthopedic rehabilitation, manual therapy, and neuromuscular re-education
- Strong interpersonal skills with dedication to patient-centered outcomes`
  },
  {
    id: '21-graphic-designer',
    title: 'Senior Graphic Designer - Brand & Visual Identity',
    company: 'Aura Creative Studio',
    description: `About the Role:
Aura Creative is looking for a Senior Graphic Designer to elevate our visual brand identity across digital and print collateral.

What You'll Do:
- Design compelling visual assets for digital marketing campaigns, websites, social media, and brand guidelines
- Create vector illustrations, iconography, and logos in Adobe Illustrator
- Produce high-fidelity page layouts, editorial brochures, and packaging in Adobe InDesign
- Collaborate with marketing teams to design interactive prototypes and UI design systems in Figma
- Prepare production-ready pre-press print files with accurate color profiles (CMYK/Pantone) and bleed specifications

Requirements:
- 5+ years of graphic design experience with a standout creative portfolio
- Expert mastery of Adobe Creative Cloud (Photoshop, Illustrator, InDesign) and Figma
- Deep understanding of typography, grid systems, color theory, and composition
- Proven ability to interpret and expand corporate brand identity guidelines
- Bachelor's degree in Graphic Design, Visual Communications, or equivalent artistic training`
  },
  {
    id: '22-thin-jd',
    title: 'Backend Developer',
    company: 'QuickLaunch Inc',
    description: `Looking for a backend developer. Node.js experience required.`
  },
  {
    id: '23-noisy-jd',
    title: 'Operations Analyst',
    company: 'MegaCorp Global Enterprises',
    description: `About Us:
MegaCorp Global Enterprises is a world-class revolutionary pioneer in visionary synergistic solutions. Our mission is to disrupt boundaries and empower global ecosystems with relentless innovation, fostering diversity, community, and unmatched greatness.

Our Culture:
We believe in dynamic, agile excellence and holistic well-being. We offer complimentary kombucha on tap, ping pong tournaments, monthly dog parades, and catered vegan burritos.

Benefits:
- Premium platinum medical, dental, and vision insurance
- 100% 401(k) company match up to infinity
- Wellness stipends, gym reimbursements, and paid sabbaticals
- Life insurance, disability insurance, and pet insurance

Equal Employment Opportunity:
MegaCorp Global is an Equal Opportunity Employer and is committed to diversity, equity, and inclusion in every aspect of employment. All qualified applicants will receive consideration without regard to race, color, religion, sex, sexual orientation, gender identity, national origin, protected veteran status, disability, or any other legally protected status. We strictly comply with all OFCCP regulations and accommodate disabled applicants upon request.

Qualifications:
- 3+ years experience with SQL and data reconciliation
- Proficiency in Microsoft Excel`
  },
  {
    id: '24-non-english-jd',
    title: 'Desarrollador de Software Senior',
    company: 'Tecnologías Iberoamericanas',
    description: `Acerca del puesto:
Buscamos un Desarrollador de Software Senior para liderar el desarrollo de nuestras aplicaciones en la nube.

Responsabilidades:
- Diseñar e implementar microservicios escalables utilizando Python y Django
- Optimizar consultas en bases de datos relacionales PostgreSQL
- Implementar pruebas unitarias y automatización en entornos de integración continua

Requisitos:
- 5+ años de experiencia comprobada en desarrollo de software
- Dominio de Python, Django y PostgreSQL
- Experiencia en contenedores Docker y servicios de computación en la nube`
  }
];

for (const fix of fixtures) {
  const filePath = path.join(dir, `${fix.id}.json`);
  fs.writeFileSync(filePath, JSON.stringify(fix, null, 2), 'utf8');
}

console.log(`Generated ${fixtures.length} JD fixtures in ${dir}`);

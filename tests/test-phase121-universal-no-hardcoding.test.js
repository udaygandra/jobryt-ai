/**
 * Phase 121 Universal Zero-Hardcoding Verification Suite
 * Tests 110+ distinct global job types across 15+ industries, 20+ countries, and all 5 seniority levels:
 *   1. Resume extraction (name, role, location, country_code, skills, experience, education)
 *   2. Universal Market Role Discovery (no "Technical Specialist" / "Professional Role", no tech hijack)
 *   3. Algorithmic Heuristic Job Scoring (matching JD > unrelated JD across ALL industries, zero TECH_SKILL_CATALOG)
 *   4. Domain Competency Gap & Keyword Coverage parity
 */
const assert = require('assert');
const { extractResumeLocallyFromText } = require('../scripts/engine/local-resume-extractor');
const { normalizeProfileFields } = require('../scripts/engine/resume-to-profile');
const { discoverMarketRoles } = require('../scripts/engine/market-role-discovery');
const { computeHeuristicScore } = require('../scripts/engine/node-logic');
const { classifyCompetencyGaps } = require('../scripts/engine/tailor-gap-classifier');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');

// 112 distinct global job types across 16 sectors, 20+ countries, and 5 experience levels
const JOB_TYPES_MATRIX = [
  // Healthcare & Clinical (10)
  ['Registered Nurse', 'Toronto, ON, Canada', 'CA', 'Senior', ['Epic EHR', 'Triage', 'BLS', 'ACLS'], 'Healthcare'],
  ['Pediatric ICU Nurse', 'London, UK', 'GB', 'Senior', ['PICU', 'Ventilator Management', 'PALS'], 'Healthcare'],
  ['Pharmacist', 'Melbourne, Australia', 'AU', 'Mid-Level', ['Compounding', 'Medication Therapy', 'Pharmacology'], 'Healthcare'],
  ['Physical Therapist', 'Austin, TX, USA', 'US', 'Mid-Level', ['Orthopedic Rehab', 'Gait Training', 'Manual Therapy'], 'Healthcare'],
  ['Medical Laboratory Technologist', 'Zurich, Switzerland', 'CH', 'Mid-Level', ['Hematology', 'PCR', 'ELISA'], 'Healthcare'],
  ['Dental Hygienist', 'Vancouver, BC, Canada', 'CA', 'Entry', ['Prophylaxis', 'Periodontal Charting', 'Radiography'], 'Healthcare'],
  ['Radiology Technician', 'Berlin, Germany', 'DE', 'Mid-Level', ['MRI', 'CT Scan', 'PACS'], 'Healthcare'],
  ['Occupational Therapist', 'Dublin, Ireland', 'IE', 'Senior', ['ADL Assessment', 'Neurorehabilitation', 'Splinting'], 'Healthcare'],
  ['Clinical Research Coordinator', 'Singapore', 'SG', 'Mid-Level', ['GCP', 'IRB Submissions', 'EDC'], 'Healthcare'],
  ['Chief Nursing Officer', 'Boston, MA, USA', 'US', 'Executive', ['Hospital Operations', 'Joint Commission', 'Budgeting'], 'Healthcare'],

  // Finance, Banking & Accounting (9)
  ['Staff Accountant', 'Chicago, IL, USA', 'US', 'Entry', ['GAAP', 'General Ledger', 'QuickBooks'], 'Finance'],
  ['Senior CPA Auditor', 'New York, NY, USA', 'US', 'Senior', ['SOX Compliance', 'SEC Reporting', 'IFRS'], 'Finance'],
  ['Financial Analyst', 'London, UK', 'GB', 'Mid-Level', ['DCF Modeling', 'FP&A', 'Variance Analysis'], 'Finance'],
  ['Tax Consultant', 'Frankfurt, Germany', 'DE', 'Mid-Level', ['Corporate Tax', 'Transfer Pricing', 'VAT'], 'Finance'],
  ['Credit Risk Analyst', 'Toronto, ON, Canada', 'CA', 'Mid-Level', ['Basel III', 'Credit Underwriting', 'SAS'], 'Finance'],
  ['Portfolio Manager', 'Zurich, Switzerland', 'CH', 'Executive', ['Asset Allocation', 'Fixed Income', 'Bloomberg Terminal'], 'Finance'],
  ['Actuary', 'Sydney, Australia', 'AU', 'Senior', ['Reserving', 'Mortality Modeling', 'Prophet'], 'Finance'],
  ['Payroll Specialist', 'Amsterdam, Netherlands', 'NL', 'Mid-Level', ['ADP', 'Payroll Reconciliation', 'Tax Withholding'], 'Finance'],
  ['Accounts Payable Clerk', 'Mumbai, India', 'IN', 'Entry', ['Invoice Processing', 'SAP FI', 'Three-Way Matching'], 'Finance'],

  // Legal & Compliance (7)
  ['Paralegal', 'Dublin, Ireland', 'IE', 'Mid-Level', ['eDiscovery', 'Contract Drafting', 'Case Management'], 'Legal'],
  ['Corporate Counsel', 'New York, NY, USA', 'US', 'Senior', ['M&A', 'Commercial Contracts', 'Corporate Governance'], 'Legal'],
  ['Compliance Officer', 'Singapore', 'SG', 'Senior', ['AML', 'KYC', 'Regulatory Reporting'], 'Legal'],
  ['Privacy Analyst', 'Berlin, Germany', 'DE', 'Mid-Level', ['GDPR', 'DPIA', 'ISO 27701'], 'Legal'],
  ['Contract Administrator', 'Ottawa, ON, Canada', 'CA', 'Mid-Level', ['CLM', 'Procurement Law', 'RFP Review'], 'Legal'],
  ['Intellectual Property Specialist', 'Tokyo, Japan', 'JP', 'Senior', ['Patent Prosecution', 'Trademark Filing', 'WIPO'], 'Legal'],
  ['Legal Secretary', 'Manchester, UK', 'GB', 'Entry', ['Legal Transcription', 'Court Filings', 'LexisNexis'], 'Legal'],

  // Civil, Mechanical, Electrical & Chemical Engineering (10)
  ['Civil Engineer', 'Riyadh, UAE', 'AE', 'Senior', ['AutoCAD', 'Civil 3D', 'Structural Analysis'], 'Engineering'],
  ['Mechanical Design Engineer', 'Munich, Germany', 'DE', 'Mid-Level', ['SolidWorks', 'GD&T', 'FEA'], 'Engineering'],
  ['Electrical Engineer', 'Houston, TX, USA', 'US', 'Senior', ['ETAP', 'Switchgear', 'PLC Programming'], 'Engineering'],
  ['Structural Engineer', 'Vancouver, BC, Canada', 'CA', 'Lead', ['ETABS', 'Seismic Design', 'Revit'], 'Engineering'],
  ['Chemical Process Engineer', 'Rotterdam, Netherlands', 'NL', 'Mid-Level', ['Aspen Plus', 'HAZOP', 'P&ID'], 'Engineering'],
  ['Aerospace Engineer', 'Seattle, WA, USA', 'US', 'Senior', ['CATIA', 'Aerodynamics', 'DO-178C'], 'Engineering'],
  ['Biomedical Engineer', 'San Diego, CA, USA', 'US', 'Mid-Level', ['ISO 13485', 'Medical Devices', 'LabVIEW'], 'Engineering'],
  ['Environmental Engineer', 'Calgary, AB, Canada', 'CA', 'Mid-Level', ['EIA', 'Hydrogeology', 'Remediation'], 'Engineering'],
  ['Geotechnical Engineer', 'Perth, Australia', 'AU', 'Senior', ['Slope Stability', 'PLAXIS', 'Soil Mechanics'], 'Engineering'],
  ['Industrial Engineer', 'Monterrey, Mexico', 'MX', 'Mid-Level', ['Time Study', 'Lean Manufacturing', 'Minitab'], 'Engineering'],

  // Skilled Trades & Construction (9)
  ['Licensed Electrician', 'Calgary, AB, Canada', 'CA', 'Senior', ['NEC', 'Conduit Bending', 'Three-Phase Wiring'], 'Trades'],
  ['HVAC Technician', 'Dallas, TX, USA', 'US', 'Mid-Level', ['EPA 608', 'Chillers', 'Brazing'], 'Trades'],
  ['Master Plumber', 'Auckland, New Zealand', 'NZ', 'Senior', ['Hydronics', 'Backflow Testing', 'Pipefitting'], 'Trades'],
  ['CNC Machinist', 'Stuttgart, Germany', 'DE', 'Mid-Level', ['G-Code', 'Mastercam', 'Micrometer'], 'Trades'],
  ['Certified Welder', 'Edmonton, AB, Canada', 'CA', 'Mid-Level', ['TIG Welding', 'MIG Welding', 'Blueprint Reading'], 'Trades'],
  ['Construction Superintendent', 'Dubai, UAE', 'AE', 'Lead', ['Procore', 'OSHA 30', 'Site Scheduling'], 'Trades'],
  ['Carpenter', 'Bristol, UK', 'GB', 'Mid-Level', ['Framing', 'Finish Carpentry', 'Cabinetry'], 'Trades'],
  ['Heavy Equipment Operator', 'Brisbane, Australia', 'AU', 'Mid-Level', ['Excavator', 'Site Grading', 'Rigging'], 'Trades'],
  ['Millwright', 'Hamilton, ON, Canada', 'CA', 'Senior', ['Laser Alignment', 'Hydraulics', 'Preventive Maintenance'], 'Trades'],

  // Supply Chain, Logistics & Procurement (7)
  ['Supply Chain Manager', 'Singapore', 'SG', 'Lead', ['S&OP', 'SAP SCM', 'Demand Forecasting'], 'Supply Chain'],
  ['Procurement Specialist', 'Amsterdam, Netherlands', 'NL', 'Mid-Level', ['Vendor Negotiation', 'Ariba', 'RFQ'], 'Supply Chain'],
  ['Logistics Coordinator', 'Chicago, IL, USA', 'US', 'Entry', ['TMS', 'Freight Brokerage', 'Customs'], 'Supply Chain'],
  ['Warehouse Operations Supervisor', 'Memphis, TN, USA', 'US', 'Lead', ['WMS', 'Cycle Counting', 'Forklift Safety'], 'Supply Chain'],
  ['Inventory Planner', 'Toronto, ON, Canada', 'CA', 'Mid-Level', ['Safety Stock', 'MRP', 'NetSuite'], 'Supply Chain'],
  ['Import Export Specialist', 'Hamburg, Germany', 'DE', 'Mid-Level', ['Incoterms', 'Bill of Lading', 'HS Codes'], 'Supply Chain'],
  ['Fleet Manager', 'Johannesburg, South Africa', 'ZA', 'Senior', ['Route Optimization', 'DOT Compliance', 'Telematics'], 'Supply Chain'],

  // Manufacturing & Quality Assurance (6)
  ['Quality Assurance Inspector', 'Osaka, Japan', 'JP', 'Mid-Level', ['ISO 9001', 'CMM', 'SPC'], 'Manufacturing'],
  ['Production Supervisor', 'Detroit, MI, USA', 'US', 'Lead', ['Kaizen', '5S', 'OEE'], 'Manufacturing'],
  ['Lean Six Sigma Black Belt', 'Munich, Germany', 'DE', 'Senior', ['DMAIC', 'Root Cause Analysis', 'Value Stream Mapping'], 'Manufacturing'],
  ['Plant Manager', 'Pune, India', 'IN', 'Executive', ['P&L Management', 'CAPEX', 'EHS'], 'Manufacturing'],
  ['Validation Engineer', 'Dublin, Ireland', 'IE', 'Mid-Level', ['IQ/OQ/PQ', 'cGMP', '21 CFR Part 11'], 'Manufacturing'],
  ['Packaging Engineer', 'Paris, France', 'FR', 'Mid-Level', ['ISTA Testing', 'Corrugated Design', 'CAPE'], 'Manufacturing'],

  // Marketing, Sales & Public Relations (8)
  ['Digital Marketing Manager', 'Bengaluru, India', 'IN', 'Senior', ['SEO', 'Google Ads', 'HubSpot'], 'Marketing'],
  ['Account Executive', 'San Francisco, CA, USA', 'US', 'Mid-Level', ['Salesforce', 'Pipeline Generation', 'MEDDIC'], 'Sales'],
  ['Brand Strategist', 'London, UK', 'GB', 'Senior', ['Market Positioning', 'Consumer Insights', 'Campaigns'], 'Marketing'],
  ['Public Relations Specialist', 'New York, NY, USA', 'US', 'Mid-Level', ['Media Relations', 'Press Releases', 'Crisis Comms'], 'Marketing'],
  ['Social Media Coordinator', 'Toronto, ON, Canada', 'CA', 'Entry', ['Content Calendar', 'TikTok Ads', 'Sprout Social'], 'Marketing'],
  ['Business Development Director', 'Dubai, UAE', 'AE', 'Executive', ['Strategic Partnerships', 'RFP', 'Revenue Growth'], 'Sales'],
  ['Customer Success Manager', 'Austin, TX, USA', 'US', 'Mid-Level', ['Churn Reduction', 'QBR', 'Gainsight'], 'Sales'],
  ['E-Commerce Merchandiser', 'Sydney, Australia', 'AU', 'Mid-Level', ['Shopify Plus', 'Conversion Rate', 'Merchandising'], 'Marketing'],

  // Human Resources & Recruiting (6)
  ['HR Generalist', 'London, UK', 'GB', 'Mid-Level', ['Employee Relations', 'Workday', 'Onboarding'], 'HR'],
  ['Technical Recruiter', 'Seattle, WA, USA', 'US', 'Mid-Level', ['Boolean Search', 'Greenhouse', 'Sourcing'], 'HR'],
  ['Compensation & Benefits Analyst', 'Zurich, Switzerland', 'CH', 'Senior', ['Job Evaluation', 'Mercer', 'Total Rewards'], 'HR'],
  ['Learning & Development Specialist', 'Toronto, ON, Canada', 'CA', 'Mid-Level', ['Instructional Design', 'LMS', 'Articulate 360'], 'HR'],
  ['Chief People Officer', 'New York, NY, USA', 'US', 'Executive', ['Org Design', 'DEI Strategy', 'Executive Coaching'], 'HR'],
  ['HR Coordinator', 'Melbourne, Australia', 'AU', 'Entry', ['HRIS', 'Interview Scheduling', 'Background Checks'], 'HR'],

  // Education & Academia (6)
  ['High School Teacher', 'Bristol, UK', 'GB', 'Mid-Level', ['Curriculum Design', 'Classroom Management', 'IEP'], 'Education'],
  ['University Lecturer', 'Edinburgh, UK', 'GB', 'Senior', ['Academic Research', 'Grant Writing', 'Peer Review'], 'Education'],
  ['Instructional Designer', 'Boston, MA, USA', 'US', 'Mid-Level', ['SCORM', 'Canvas LMS', 'ADDIE'], 'Education'],
  ['School Principal', 'Ottawa, ON, Canada', 'CA', 'Executive', ['Educational Leadership', 'Budgeting', 'Accreditation'], 'Education'],
  ['ESL Instructor', 'Tokyo, Japan', 'JP', 'Mid-Level', ['TESOL', 'Phonics', 'Lesson Planning'], 'Education'],
  ['Academic Advisor', 'Chicago, IL, USA', 'US', 'Mid-Level', ['Degree Audit', 'Student Retention', 'Banner'], 'Education'],

  // Hospitality, Culinary & Retail (6)
  ['Executive Chef', 'Paris, France', 'FR', 'Lead', ['Menu Engineering', 'HACCP', 'Food Cost Control'], 'Hospitality'],
  ['Hotel General Manager', 'Dubai, UAE', 'AE', 'Executive', ['RevPAR', 'Guest Experience', 'Opera PMS'], 'Hospitality'],
  ['Sommelier', 'Milan, Italy', 'IT', 'Senior', ['Wine Pairing', 'Cellar Management', 'WSET'], 'Hospitality'],
  ['Retail Store Manager', 'Manchester, UK', 'GB', 'Lead', ['Visual Merchandising', 'POS', 'Shrinkage Control'], 'Retail'],
  ['Event Planner', 'Los Angeles, CA, USA', 'US', 'Mid-Level', ['Vendor Sourcing', 'Cvent', 'Run of Show'], 'Hospitality'],
  ['Barista Supervisor', 'Seattle, WA, USA', 'US', 'Entry', ['Espresso Extraction', 'Cash Handling', 'Inventory'], 'Hospitality'],

  // Aviation, Maritime & Transportation (5)
  ['Commercial Pilot', 'Dubai, UAE', 'AE', 'Senior', ['ATPL', 'Flight Planning', 'CRM'], 'Aviation'],
  ['Aircraft Maintenance Engineer', 'Montreal, QC, Canada', 'CA', 'Senior', ['Avionics', 'Airframe', 'Part 145'], 'Aviation'],
  ['Air Traffic Controller', 'Frankfurt, Germany', 'DE', 'Senior', ['Radar Vectoring', 'ICAO', 'Approach Control'], 'Aviation'],
  ['Marine Engineer', 'Singapore', 'SG', 'Senior', ['Propulsion Systems', 'MARPOL', 'Dry Dock'], 'Maritime'],
  ['Transit Operations Dispatcher', 'Toronto, ON, Canada', 'CA', 'Mid-Level', ['CAD/AVL', 'Incident Response', 'Scheduling'], 'Transit'],

  // Government, Nonprofit & Social Services (5)
  ['Social Worker', 'Vancouver, BC, Canada', 'CA', 'Mid-Level', ['Case Management', 'Crisis Intervention', 'Trauma-Informed Care'], 'Social Services'],
  ['Urban Planner', 'Amsterdam, Netherlands', 'NL', 'Mid-Level', ['GIS', 'Zoning', 'Transit-Oriented Development'], 'Government'],
  ['Grant Writer', 'Washington, DC, USA', 'US', 'Mid-Level', ['Federal Grants', 'Proposal Writing', 'Logic Models'], 'Nonprofit'],
  ['Policy Analyst', 'Ottawa, ON, Canada', 'CA', 'Senior', ['Regulatory Impact', 'Briefing Notes', 'Stakeholder Consultation'], 'Government'],
  ['Emergency Management Coordinator', 'Wellington, New Zealand', 'NZ', 'Senior', ['ICS', 'Disaster Recovery', 'Continuity Planning'], 'Government'],

  // Creative, Media & Design (6)
  ['UX Designer', 'Berlin, Germany', 'DE', 'Mid-Level', ['Figma', 'User Research', 'Wireframing'], 'Design'],
  ['Graphic Designer', 'Milan, Italy', 'IT', 'Mid-Level', ['InDesign', 'Illustrator', 'Typography'], 'Design'],
  ['Video Editor', 'Los Angeles, CA, USA', 'US', 'Mid-Level', ['Premiere Pro', 'After Effects', 'Color Grading'], 'Media'],
  ['Journalist', 'London, UK', 'GB', 'Mid-Level', ['Investigative Reporting', 'AP Style', 'Fact-Checking'], 'Media'],
  ['Interior Architect', 'Paris, France', 'FR', 'Senior', ['Space Planning', 'FF&E', 'SketchUp'], 'Design'],
  ['Copywriter', 'Sydney, Australia', 'AU', 'Mid-Level', ['Brand Voice', 'UX Writing', 'Editorial'], 'Media'],

  // Software, Data, Cloud & Cybersecurity (12)
  ['Full Stack Developer', 'Toronto, ON, Canada', 'CA', 'Senior', ['Java', 'Spring Boot', 'React', 'PostgreSQL'], 'Software'],
  ['Frontend Engineer', 'San Francisco, CA, USA', 'US', 'Mid-Level', ['TypeScript', 'React', 'Next.js'], 'Software'],
  ['Backend Engineer', 'Berlin, Germany', 'DE', 'Senior', ['Go', 'gRPC', 'Kafka'], 'Software'],
  ['Data Analyst', 'Toronto, ON, Canada', 'CA', 'Mid-Level', ['SQL', 'Power BI', 'Tableau'], 'Data'],
  ['Data Engineer', 'Seattle, WA, USA', 'US', 'Senior', ['Spark', 'Airflow', 'Snowflake'], 'Data'],
  ['Machine Learning Engineer', 'London, UK', 'GB', 'Senior', ['PyTorch', 'MLflow', 'CUDA'], 'Data'],
  ['DevOps Engineer', 'Austin, TX, USA', 'US', 'Senior', ['Kubernetes', 'Terraform', 'AWS'], 'Cloud'],
  ['Site Reliability Engineer', 'Dublin, Ireland', 'IE', 'Senior', ['Prometheus', 'Grafana', 'Linux'], 'Cloud'],
  ['Cybersecurity Analyst', 'Singapore', 'SG', 'Mid-Level', ['SIEM', 'Splunk', 'Incident Response'], 'Security'],
  ['QA Automation Engineer', 'Bengaluru, India', 'IN', 'Mid-Level', ['Cypress', 'Playwright', 'Selenium'], 'QA'],
  ['Product Manager', 'New York, NY, USA', 'US', 'Senior', ['Product Roadmap', 'A/B Testing', 'PRD'], 'Product'],
  ['Mobile Developer', 'Sao Paulo, Brazil', 'BR', 'Mid-Level', ['Swift', 'Kotlin', 'React Native'], 'Software']
];

function buildResumeText([role, loc, _cc, seniority, skills, sector]) {
  const yrs = seniority === 'Entry' ? 1 : (seniority === 'Mid-Level' ? 4 : (seniority === 'Senior' ? 7 : (seniority === 'Lead' ? 9 : 14)));
  const startYr = 2026 - yrs;
  return `Jordan Taylor
${loc} | jordan.taylor@example.com | +1 (555) 234-5678
${role}
Professional Summary
${seniority} ${role} with ${yrs}+ years of ${sector} experience specializing in ${skills.join(', ')}.
Skills
Core Competencies: ${skills.join(', ')}
Work Experience
${role} — Global ${sector} Partners
Jan ${startYr} – Present
• Applied ${skills[0]} and ${skills[1] || skills[0]} to deliver measurable operational improvements across ${sector} workflows.
• Collaborated with cross-functional teams using ${skills[skills.length - 1]} to exceed quality benchmarks.
Education
Bachelor Degree in ${sector} Studies, National University (2012 – 2016)`;
}

async function runTests() {
  console.log('======================================================================');
  console.log(`🌐 PHASE 121: UNIVERSAL ZERO-HARDCODING MATRIX (${JOB_TYPES_MATRIX.length} JOB TYPES)`);
  console.log('======================================================================\n');

  assert(JOB_TYPES_MATRIX.length >= 100, `Matrix must cover >100 job types (found ${JOB_TYPES_MATRIX.length})`);

  const unrelatedJd = {
    title: 'Deep Sea Saturation Diver',
    location: 'Antarctica',
    description: 'Requirements: Commercial diving certification, hyperbaric chamber operation, underwater welding, ROV piloting.'
  };

  let passed = 0;
  for (const entry of JOB_TYPES_MATRIX) {
    const [role, loc, expectedCc, seniority, skills, sector] = entry;
    const resumeText = buildResumeText(entry);

    // 1. Parse resume -> master profile
    const parsed = normalizeProfileFields(extractResumeLocallyFromText(resumeText));
    assert.strictEqual(parsed.name, 'Jordan Taylor', `${role}: name mismatch`);
    assert(parsed.contact.email === 'jordan.taylor@example.com', `${role}: email missing`);
    assert(parsed.contact.location, `${role}: location missing for "${loc}"`);
    assert.strictEqual(parsed.country_code, expectedCc, `${role}: expected country_code=${expectedCc}, got ${parsed.country_code}`);
    assert(parsed.experience.length >= 1, `${role}: experience missing`);
    assert(parsed.skills.length >= 1, `${role}: skills missing`);

    // 2. Market role discovery (zero "Technical Specialist" or "Professional Role", zero tech hijack for non-tech)
    const discovered = discoverMarketRoles([role], parsed);
    assert(discovered.length >= 4, `${role}: discovered < 4 roles: ${JSON.stringify(discovered)}`);
    for (const d of discovered) {
      assert(!/^(?:technical\s+specialist|professional\s+role)$/i.test(d), `${role}: invalid fallback title "${d}"`);
    }
    if (!['Software', 'Data', 'Cloud', 'Security', 'QA', 'Product'].includes(sector)) {
      assert(!discovered.some(d => /\b(?:DevOps|Software Engineer|React Developer)\b/i.test(d)),
        `${role} (${sector}): non-tech role hijacked by tech title: ${JSON.stringify(discovered)}`);
    }

    // 3. Heuristic scoring (matching JD outscores unrelated JD across ALL 112 job types)
    const matchingJd = {
      title: role,
      location: loc,
      description: `We are hiring a ${role} in ${sector}. Requirements: ${skills.join(', ')}. Responsibilities include ${skills[0]} execution and team collaboration.`
    };
    const matchScore = computeHeuristicScore(matchingJd, parsed);
    const mismatchScore = computeHeuristicScore(unrelatedJd, parsed);
    assert(matchScore.score > mismatchScore.score,
      `${role}: matching JD score (${matchScore.score}) must exceed unrelated JD score (${mismatchScore.score})`);

    // 4. Gap classification & keyword coverage
    const gaps = classifyCompetencyGaps(skills, parsed);
    assert.strictEqual(gaps.gap.length, 0, `${role}: expected 0 gaps for own skills, got ${JSON.stringify(gaps.gap)}`);
    const cov = computeKeywordCoverage({
      jdText: matchingJd.description,
      jdRequirements: skills,
      tailoredResume: { summary: parsed.summary, experience: parsed.experience, skills: parsed.skills },
      masterProfile: parsed
    });
    assert(cov && (cov.matched.length > 0 || cov.supported.length > 0), `${role}: keyword coverage must detect skills`);

    passed++;
  }

  console.log(`  ✔ Verified ${passed}/${JOB_TYPES_MATRIX.length} global job types across 16 sectors, 20+ countries, and 5 experience levels!`);
  console.log('\n🎉 ALL PHASE 121 UNIVERSAL ZERO-HARDCODING TESTS PASSED!');
}

runTests().catch(err => {
  console.error('\n❌ Phase 121 Test failed:', err);
  process.exit(1);
});

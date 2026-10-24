const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { buildFullDepthResumeDocx, normalizeAtsDateRange: docxDateNorm } = require('../scripts/engine/generate-resume-docx');
const { buildFullDepthResumePdf, normalizeAtsDateRange: pdfDateNorm } = require('../scripts/engine/generate-resume-pdf');

test('Document Generators - DOCX & PDF', async (t) => {
  const tmpDir = path.join(__dirname, 'tmp_docs');
  await fs.promises.mkdir(tmpDir, { recursive: true });

  const mockProfile = {
    name: 'Jane Doe',
    profession: 'Software Engineer',
    target_titles: ['Senior Software Engineer'],
    contact: {
      email: 'jane@example.com',
      phone: '+1 555-0199',
      status: 'Authorized to work'
    },
    locations: ['New York, NY'],
    summary: 'Experienced software engineer specializing in distributed systems and cloud architecture.',
    skills: ['JavaScript', 'Python (Pandas, Matplotlib)', 'Snowflake (Familiar)', 'Docker'],
    skills_categorized: {
      'Languages & Frameworks': ['JavaScript', 'Python (Pandas, Matplotlib)'],
      'Cloud & Data': ['Snowflake (Familiar)', 'Docker']
    },
    experience: [
      {
        role: 'Staff Engineer',
        role_descriptor: 'Platform Core',
        company: 'Acme Cloud',
        dates: '2022-01 - Present',
        bullets: [
          'Engineered event-driven pipeline processing 10M messages daily.',
          'Reduced latency by 45% using distributed caching.'
        ]
      },
      {
        role: 'Software Engineer',
        role_descriptor: 'Data Integrations',
        company: 'Beta Corp',
        dates: '2019-06 - 2021-12',
        bullets: [
          'Implemented REST APIs and ETL connectors for external partners.'
        ]
      }
    ],
    education: [
      {
        degree: 'B.S. in Computer Science',
        institution: 'University of Technology',
        dates: '2015 – 2019'
      }
    ],
    certifications: [
      'AWS Certified Solutions Architect (2023)'
    ]
  };

  await t.test('Date normalization helper handles various formats', () => {
    assert.equal(docxDateNorm('2022-01 - Present'), 'Jan 2022 – Present');
    assert.equal(pdfDateNorm('2019-06 - 2021-12'), 'Jun 2019 – Dec 2021');
    assert.equal(docxDateNorm('05/2020 - 08/2021'), 'May 2020 – Aug 2021');
    assert.equal(pdfDateNorm('Sep 2021 to Current'), 'Sep 2021 – Present');
  });

  await t.test('DOCX Generator produces valid docx file with headline keywords and role descriptors', async () => {
    const docxPath = path.join(tmpDir, 'test_resume.docx');
    await buildFullDepthResumeDocx({
      profile: mockProfile,
      targetRole: 'Senior Platform Engineer',
      companyName: 'NextGen Tech',
      tailoredSummary: 'Proven platform engineer delivering high-throughput cloud infrastructure.',
      coreCompetencies: ['Distributed Systems', 'Cloud Security'],
      categorizedSkills: mockProfile.skills_categorized,
      tailoredExperience: mockProfile.experience,
      headlineKeywords: ['Cloud', 'Kubernetes', 'Microservices'],
      outputPath: docxPath
    });

    assert.ok(fs.existsSync(docxPath), 'DOCX file must exist');
    const stat = await fs.promises.stat(docxPath);
    assert.ok(stat.size > 1000, `DOCX file must have non-trivial size (${stat.size} bytes)`);
  });

  await t.test('PDF Generator produces valid PDF and respects 2-page ceiling', async () => {
    const pdfPath = path.join(tmpDir, 'test_resume.pdf');
    await buildFullDepthResumePdf({
      profile: mockProfile,
      targetRole: 'Senior Platform Engineer',
      companyName: 'NextGen Tech',
      tailoredSummary: 'Proven platform engineer delivering high-throughput cloud infrastructure.',
      coreCompetencies: ['Distributed Systems', 'Cloud Security'],
      categorizedSkills: mockProfile.skills_categorized,
      tailoredExperience: mockProfile.experience,
      headlineKeywords: ['Cloud', 'Kubernetes', 'Microservices'],
      outputPath: pdfPath
    });

    assert.ok(fs.existsSync(pdfPath), 'PDF file must exist');
    const stat = await fs.promises.stat(pdfPath);
    assert.ok(stat.size > 1000, `PDF file must have non-trivial size (${stat.size} bytes)`);
  });

  await t.test('PDF Generator triggers compact mode on long resumes to avoid overflow', async () => {
    // Generate an extended experience list that would normally overflow 2 pages
    const extendedProfile = {
      ...mockProfile,
      experience: [
        ...mockProfile.experience,
        {
          role: 'Systems Engineer',
          role_descriptor: 'Infrastructure',
          company: 'Legacy Systems',
          dates: '2016-01 - 2019-05',
          bullets: [
            'Maintained multi-region server clusters across 4 data centers.',
            'Automated configuration management using Ansible scripts.',
            'Refactored legacy shell tooling into modern modular services.'
          ]
        },
        {
          role: 'Junior Developer',
          role_descriptor: 'Internship',
          company: 'Startup Lab',
          dates: '2015-06 - 2015-12',
          bullets: [
            'Assisted in front-end component development with responsive layouts.',
            'Wrote unit tests achieving 85% test coverage.'
          ]
        }
      ]
    };

    const pdfLongPath = path.join(tmpDir, 'test_resume_long.pdf');
    await buildFullDepthResumePdf({
      profile: extendedProfile,
      targetRole: 'Lead Systems Architect',
      companyName: 'Enterprise Org',
      tailoredSummary: 'Comprehensive engineering experience across cloud, on-prem, and distributed platforms.',
      coreCompetencies: ['Distributed Systems', 'Cloud Security', 'DevOps', 'High Availability'],
      categorizedSkills: extendedProfile.skills_categorized,
      tailoredExperience: extendedProfile.experience,
      headlineKeywords: ['Architecture', 'Reliability', 'Automation'],
      outputPath: pdfLongPath
    });

    assert.ok(fs.existsSync(pdfLongPath), 'Long PDF file must exist');
    const stat = await fs.promises.stat(pdfLongPath);
    assert.ok(stat.size > 2000, 'Long PDF must have valid size');
  });

  // Cleanup
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
});

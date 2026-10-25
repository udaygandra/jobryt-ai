const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const {
  atomizeExperienceBullets,
  inferSubskillCategory,
  reconcileSkillsWithMasterProfile,
  enrichExperienceWithConfirmedSkills,
  buildIntelligentTailoredExperience,
  assembleDeterministicPackage,
  buildFullDepthResumeDocx
} = require('../scripts/engine/tailor-engine');
const { buildFullDepthResumePdf } = require('../scripts/engine/generate-resume-pdf');
const { validateTailored } = require('../scripts/engine/validate-tailored');

test('Phase 80: Resume Formatting Polish, Bullet Atomization & Skill Categorization', async (t) => {
  const tmpDir = path.join(__dirname, 'tmp_phase80');
  await fs.promises.mkdir(tmpDir, { recursive: true });

  const mockProfile = {
    name: 'Sahana Rao D',
    target_titles: ['Data Analyst', 'Business Analyst'],
    contact: {
      email: 'sahana@example.com',
      phone: '+1 (647) 969-3799',
      location: 'Toronto, ON, Canada'
    },
    summary: 'Data Analyst with 5+ years of experience in data analysis, SQL, Power BI, Python, and Excel.',
    skills: [
      'SQL', 'T-SQL', 'Window Functions', 'Stored Procedures',
      'Power BI', 'DAX', 'Power Query', 'Data Modeling',
      'Advanced Excel', 'Conditional Formatting', 'Python', 'Pandas'
    ],
    skills_categorized: [
      { category: 'SQL & Querying', items: ['SQL', 'T-SQL', 'Window Functions', 'Stored Procedures'] },
      { category: 'BI & Visualization', items: ['Power BI', 'DAX', 'Power Query'] },
      { category: 'Excel & Reporting', items: ['Advanced Excel', 'Conditional Formatting'] },
      { category: 'Programming', items: ['Python', 'Pandas'] }
    ],
    experience: [
      {
        role: 'Data Analyst II',
        company: 'Wipro',
        dates: 'Sep 2025 - Present',
        bullets: [
          'Analyzed 15-minute interval electricity market records - Market Clearing Price (MCP), purchase/sell bids, scheduled demand, trading periods, and weather variables across 9 power-generation hub locations and 5 major demand-center cities - to identify pricing trends, demand patterns, and market behavior across peak and off-peak periods. Wrote complex SQL queries using CTEs, window functions (LAG, ROW_NUMBER, PARTITION BY), and multi-table joins to extract, filter, aggregate, and validate market data from multiple source tables, reducing manual data preparation time by approximately 8 hours per week. Performed end-to-end data profiling, cleaning, and validation - detecting and resolving missing values, duplicate timestamps, data type inconsistencies, and chronological errors across 112K+ records before analysis or reporting began. Designed a star schema separating market fact data from a location-based weather dimension table, improving model maintainability and Power BI dashboard performance. Defined and tracked 6 business KPIs - Average MCP, Peak-Period MCP, Price Variation Index, Scheduled Demand, Demand Category Distribution, and Bid Gap Ratio - to support procurement planning and risk monitoring. Developed 3 interactive Power BI dashboards using Power Query, DAX measures, KPI cards, slicers, and comparative visualizations, used daily by trading teams to monitor market conditions and support procurement timing decisions.'
        ]
      }
    ],
    education: [
      {
        degree: 'B.Tech',
        institution: 'Kakatiya Institute of Technology',
        dates: '2017 – 2021'
      }
    ]
  };

  await t.test('1. atomizeExperienceBullets: Decomposes paragraph blobs into discrete action bullets', () => {
    const rawParagraph = mockProfile.experience[0].bullets[0];
    const atomized = atomizeExperienceBullets(rawParagraph);

    assert.ok(atomized.length >= 5, `Expected >= 5 discrete bullets, got ${atomized.length}`);
    for (const bullet of atomized) {
      assert.ok(bullet.length > 20, 'Each bullet must be a substantial statement');
      assert.ok(bullet.length < 500, `Bullet must not be a paragraph wall (got length ${bullet.length})`);
      assert.match(bullet, /^[A-Z]/, 'Each bullet must begin with a capitalized word / action verb');
    }
  });

  await t.test('2. inferSubskillCategory: Correctly classifies diverse domain competencies with 0 artificial categories', () => {
    const categories = ['BI & Visualization', 'Excel & Reporting', 'SQL & Querying', 'Programming'];

    assert.equal(inferSubskillCategory('INDEX', categories), 'Excel & Reporting');
    assert.equal(inferSubskillCategory('INDEX-MATCH', categories), 'Excel & Reporting');
    assert.equal(inferSubskillCategory('XLOOKUP', categories), 'Excel & Reporting');
    assert.equal(inferSubskillCategory('Pivot Tables', categories), 'Excel & Reporting');
    assert.equal(inferSubskillCategory('Financial Planning', categories), 'Business Analysis & Planning');
    assert.equal(inferSubskillCategory('Inventory Management', categories), 'Business Analysis & Planning');
    assert.equal(inferSubskillCategory('PostgreSQL', categories), 'SQL & Querying');
    assert.equal(inferSubskillCategory('Docker', categories), 'Databases & Cloud');
    assert.notEqual(inferSubskillCategory('INDEX', categories), 'Confirmed Additions');
  });

  await t.test('3. reconcileSkillsWithMasterProfile: Eliminates "Confirmed Additions" & routes INDEX into Excel & Reporting', () => {
    const confirmedAdditions = [
      { name: 'INDEX', category: 'Confirmed Additions' }
    ];

    const reconciled = reconcileSkillsWithMasterProfile(mockProfile.skills_categorized, mockProfile, confirmedAdditions);

    assert.equal(reconciled['Confirmed Additions'], undefined, 'Must NEVER contain Confirmed Additions category');
    assert.equal(reconciled['Confirmed Competencies'], undefined, 'Must NEVER contain Confirmed Competencies category');
    assert.ok(Array.isArray(reconciled['Excel & Reporting']), 'Must contain Excel & Reporting');
    assert.ok(reconciled['Excel & Reporting'].includes('INDEX'), 'INDEX must be placed in Excel & Reporting');
  });

  await t.test('4. enrichExperienceWithConfirmedSkills: Weaves INDEX into responsibilities avoiding false positive on "Price Variation Index"', () => {
    const confirmedAdditions = [
      { name: 'INDEX', category: 'Confirmed Additions' }
    ];

    const enriched = enrichExperienceWithConfirmedSkills(mockProfile.experience, confirmedAdditions);
    assert.ok(Array.isArray(enriched[0].bullets), 'Bullets must be an array');
    assert.ok(enriched[0].bullets.length >= 5, 'Bullets must be atomized');

    // Ensure INDEX was woven into analytical/SQL bullet
    const allText = enriched[0].bullets.map(b => b.text).join('\n');
    assert.match(allText, /INDEX-MATCH|INDEX/i, 'INDEX must be woven into experience responsibilities');
    
    // Ensure the original "Price Variation Index" sentence did not prevent weaving
    const sqlBullet = enriched[0].bullets.find(b => b.text.includes('SQL queries'));
    assert.ok(sqlBullet, 'SQL queries bullet must exist');
    assert.match(sqlBullet.text, /INDEX-MATCH|INDEX/i, 'SQL/analytical bullet must mention INDEX-MATCH');
  });

  await t.test('5. PDF & DOCX Generators: Eradicate "Key Focus:" and "Confirmed Additions:" from outputs', async () => {
    const pdfPath = path.join(tmpDir, 'test_clean_resume.pdf');
    const docxPath = path.join(tmpDir, 'test_clean_resume.docx');

    const categorizedSkills = {
      'Excel & Reporting': ['Advanced Excel', 'Conditional Formatting', 'INDEX'],
      'BI & Visualization': ['Power BI', 'DAX', 'Power Query'],
      'SQL & Querying': ['SQL', 'T-SQL', 'Window Functions']
    };

    const tailoredExperience = [
      {
        role: 'Data Analyst II',
        company: 'Wipro',
        dates: 'Sep 2025 - Present',
        bullets: [
          'Analyzed 15-minute interval electricity market records across 9 generation hubs to identify pricing trends.',
          'Wrote complex SQL queries and analytical models leveraging INDEX-MATCH formulas to extract and validate market data.',
          'Developed 3 interactive Power BI dashboards using Power Query and DAX measures for executive reporting.'
        ]
      }
    ];

    // Build PDF
    await buildFullDepthResumePdf({
      profile: mockProfile,
      targetRole: 'Sr. Business Analyst (Merchandise Financial Planning)',
      companyName: 'Foot Locker',
      tailoredSummary: mockProfile.summary,
      coreCompetencies: ['Power BI', 'SQL', 'INDEX', 'Financial Modeling'],
      categorizedSkills,
      tailoredExperience,
      headlineKeywords: ['Power BI', 'Excel', 'Financial Planning'],
      outputPath: pdfPath
    });

    assert.ok(fs.existsSync(pdfPath), 'PDF file must be generated');

    // Build DOCX
    await buildFullDepthResumeDocx({
      profile: mockProfile,
      targetRole: 'Sr. Business Analyst (Merchandise Financial Planning)',
      companyName: 'Foot Locker',
      tailoredSummary: mockProfile.summary,
      coreCompetencies: ['Power BI', 'SQL', 'INDEX', 'Financial Modeling'],
      categorizedSkills,
      tailoredExperience,
      headlineKeywords: ['Power BI', 'Excel', 'Financial Planning'],
      outputPath: docxPath
    });

    assert.ok(fs.existsSync(docxPath), 'DOCX file must be generated');

    // Read docx using mammoth and verify "Key Focus:" and "Confirmed Additions" are absent
    const mammoth = require('mammoth');
    const { value: docxText } = await mammoth.extractRawText({ path: docxPath });

    assert.ok(!docxText.includes('Key Focus:'), 'DOCX text must NOT contain "Key Focus:"');
    assert.ok(!docxText.includes('Confirmed Additions:'), 'DOCX text must NOT contain "Confirmed Additions:"');
    assert.ok(docxText.includes('Excel & Reporting:'), 'DOCX text must contain "Excel & Reporting:"');
    assert.ok(docxText.includes('INDEX'), 'DOCX text must contain "INDEX"');
  });

  await t.test('6. Truth-Lock Validator: Validates package with confirmed INDEX in responsibilities and skills', () => {
    const profileWithSeniority = {
      ...mockProfile,
      years_of_experience: 6,
      experience: [
        {
          role: 'Senior Data Analyst',
          company: 'Wipro',
          dates: 'Sep 2025 – Present',
          bullets: mockProfile.experience[0].bullets
        }
      ]
    };

    const pkg = {
      fit_level: 'high',
      tailored_role_title: 'Sr. Business Analyst (Merchandise Financial Planning)',
      tailored_summary: 'Experienced Senior Data Analyst with 6+ years delivering reporting and analytical models.',
      cover_letter: 'Dear Hiring Manager, I am applying for the Sr. Business Analyst role at Foot Locker.',
      core_competencies: ['Power BI', 'SQL', 'INDEX'],
      categorized_skills: {
        'Excel & Reporting': ['Advanced Excel', 'Conditional Formatting', 'INDEX'],
        'BI & Visualization': ['Power BI', 'DAX']
      },
      tailored_experience: [
        {
          role: 'Senior Data Analyst',
          company: 'Wipro',
          dates: 'Sep 2025 – Present',
          bullets: [
            { text: 'Wrote complex SQL queries and analytical models leveraging INDEX-MATCH formulas to extract data.', source_refs: [0] },
            { text: 'Developed 3 interactive Power BI dashboards using Power Query and DAX measures.', source_refs: [0] }
          ]
        }
      ]
    };

    const valResult = validateTailored(pkg, {
      profile: profileWithSeniority,
      company: 'Foot Locker',
      targetRole: 'Sr. Business Analyst (Merchandise Financial Planning)',
      confirmedAdditions: [{ name: 'INDEX', category: 'Excel & Reporting' }]
    });

    assert.equal(valResult.isValid, true, `Validation should pass, errors: ${JSON.stringify(valResult.errors)}`);
  });

  // Cleanup
  await fs.promises.rm(tmpDir, { recursive: true, force: true });
});

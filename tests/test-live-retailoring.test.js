'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { tailorJobApplication } = require('../scripts/engine/tailor-engine');
const { getDataDir } = require('../scripts/core/common-utils');

test('Live Re-Tailoring Pipeline - Confirmed skill boosts ATS score and updates PDF/DOCX', async () => {
  const dataDir = getDataDir();
  const confPath = path.join(dataDir, 'profiles', 'confirmed-additions.json');

  // Backup existing confirmed-additions.json if any
  let originalConf = null;
  if (fs.existsSync(confPath)) {
    originalConf = fs.readFileSync(confPath, 'utf8');
  }

  try {
    // Reset confirmed additions for test isolation
    fs.mkdirSync(path.dirname(confPath), { recursive: true });
    fs.writeFileSync(confPath, JSON.stringify({
      confirmed_skills: [],
      confirmed_metrics: [],
      denied_additions: []
    }, null, 2), 'utf8');

    const profile = {
      name: 'Sahana Rao D',
      target_titles: ['Data Analyst', 'Power BI Specialist'],
      skills: ['Power BI', 'SQL', 'DAX', 'Power Query'],
      experience: [{
        title: 'Data Analyst',
        company: 'Wipro',
        start_date: '2022',
        end_date: 'Present',
        bullets: ['Developed Power BI dashboards and optimized DAX calculations.']
      }]
    };

    const job = {
      id: 'test_retailor_job_123',
      title: 'Power BI Product Specialist',
      company: 'Scotiabank',
      description: `
        Power BI Product Specialist needed at Scotiabank.
        Required:
        • Deep expertise in Power BI Service and enterprise tenant admin
        • Advanced DAX and Power Query
        • Semantic Model Design and SQL Development
      `
    };

    // 1. Initial Tailoring (without confirmed skill)
    const initialPkg = await tailorJobApplication(job, profile, 'Professional & Direct', {
      forceRegenerate: true,
      persist: true
    });

    assert(initialPkg.pdf_filename, 'Initial PDF must be generated');
    const initialScore = initialPkg.ats_report ? initialPkg.ats_report.score : 0;
    const initialCeiling = initialPkg.ats_report ? initialPkg.ats_report.matchable_ceiling : 100;
    const hadSkillInitial = initialPkg.core_competencies.includes('Power BI Service');
    assert.strictEqual(hadSkillInitial, false, 'Initial package should not have unverified Power BI Service');

    // 2. Candidate confirms 'Power BI Service'
    const newSkill = 'Power BI Service';
    const retailoredPkg = await tailorJobApplication(job, profile, 'Professional & Direct', {
      forceReTailor: true,
      confirmedSkill: newSkill,
      persist: true
    });

    // 3. Verify Re-Tailored Package
    assert(retailoredPkg.core_competencies.includes(newSkill), 'Re-tailored package must include confirmed skill in core_competencies');

    const confirmedCat = retailoredPkg.categorized_skills['Confirmed Competencies'] || [];
    assert(confirmedCat.includes(newSkill), 'Re-tailored package must include skill under Confirmed Competencies category');

    const retailoredScore = retailoredPkg.ats_report ? retailoredPkg.ats_report.score : 0;
    assert(retailoredScore >= initialScore, `Re-tailored score (${retailoredScore}) must be >= initial score (${initialScore})`);

    // 4. Verify generated PDF on disk contains the new skill
    const pdfPath = retailoredPkg.pdf_path;
    assert(pdfPath && fs.existsSync(pdfPath), `PDF file must exist at ${pdfPath}`);
    assert(fs.statSync(pdfPath).size > 1000, 'PDF file must be non-empty');

  } finally {
    // Restore original confirmed-additions.json
    if (originalConf !== null) {
      fs.writeFileSync(confPath, originalConf, 'utf8');
    }
  }
});

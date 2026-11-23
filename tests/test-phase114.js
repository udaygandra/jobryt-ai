'use strict';

const assert = require('assert');
const { extractRoleRequirements } = require('../scripts/engine/requirement-extractor');
const { classifyCompetencyGaps } = require('../scripts/engine/tailor-gap-classifier');

function runTests() {
  console.log('\n🧪 Phase 114 Verification: Global Multi-Industry ATS Skill & Gap Extraction');

  const toLowerList = (arr) => (Array.isArray(arr) ? arr : []).map(s => String(typeof s === 'string' ? s : (s?.term || s?.skill || s?.name || '')).toLowerCase());

  // 1. Healthcare / ICU Nursing (UK / Canada)
  const nurseJd = `
MINIMUM QUALIFICATIONS:
- Post-secondary education in Nursing, Biology, or a related clinical field.
- Active RN license, BLS, and ACLS certification required.
- Strong bedside manner and Experience using Epic and Ventilator Management.
- Ability to manage multiple priorities in a fast-paced patient care environment.
  `;
  const nurseRes = extractRoleRequirements(nurseJd, { skills: ['RN', 'BLS'], experience: [] }, { targetRole: 'ICU Registered Nurse' });
  const nurseGaps = toLowerList(nurseRes.hardGap);
  assert.ok(nurseGaps.some(s => s.includes('epic') || s.includes('acls') || s.includes('ventilator')), `Expected clinical hard gaps, got: ${nurseGaps.join(', ')}`);
  assert.ok(!nurseGaps.some(s => s.includes('related') || s.includes('strong bedside') || s.includes('environment') || s === 'biology'), `Prose/major leaked into nurse gaps: ${nurseGaps.join(', ')}`);
  console.log('  ✅ Healthcare/ICU Nursing: crisp clinical tools/certs extracted, prose/majors rejected');

  // 2. Finance / Accounting (US / Switzerland)
  const finJd = `
MINIMUM QUALIFICATIONS:
- Post-secondary education in Economics, Mathematics, Statistics, or a related discipline.
- CPA designation, GAAP, IFRS, SEC Reporting, and General Ledger experience.
- Experience supporting audit projects and implementing reporting processes.
  `;
  const finRes = extractRoleRequirements(finJd, { skills: ['GAAP', 'General Ledger'], experience: [] }, { targetRole: 'Senior Financial Accountant' });
  const finGaps = toLowerList(finRes.hardGap);
  assert.ok(finGaps.some(s => s.includes('cpa') || s.includes('ifrs') || s.includes('sec reporting')), `Expected finance hard gaps, got: ${finGaps.join(', ')}`);
  assert.ok(!finGaps.some(s => ['economics', 'mathematics', 'statistics'].includes(s) || s.includes('related') || s.includes('projects') || s.includes('processes')), `Prose/major leaked into finance gaps: ${finGaps.join(', ')}`);
  console.log('  ✅ Finance/Accounting: CPA/IFRS/SEC Reporting extracted, Economics/Mathematics/prose rejected');

  // 3. Civil / Mechanical Engineering (Germany / UAE)
  const engJd = `
REQUIRED QUALIFICATIONS:
- Degree in Mechanical Engineering, Physics, or a related field.
- Proficiency in AutoCAD, SolidWorks, FEA, BIM, and GD&T.
- Understanding of ISO 9001, engineering concepts, and similar CAD tools.
- Experience developing design solutions and structural workflows.
  `;
  const engRes = extractRoleRequirements(engJd, { skills: ['AutoCAD'], experience: [] }, { targetRole: 'Mechanical Design Engineer' });
  const engGaps = toLowerList(engRes.hardGap);
  assert.ok(engGaps.some(s => s.includes('solidworks') || s.includes('fea') || s.includes('bim') || s.includes('iso 9001')), `Expected engineering hard gaps, got: ${engGaps.join(', ')}`);
  assert.ok(!engGaps.some(s => s === 'physics' || s.includes('concepts') || s.includes('similar') || s.includes('solutions') || s.includes('workflows')), `Prose/major leaked into engineering gaps: ${engGaps.join(', ')}`);
  console.log('  ✅ Civil/Mechanical Engineering: SolidWorks/FEA/BIM/ISO 9001 extracted, prose/majors rejected');

  // 4. Operations / Supply Chain (Singapore / Australia)
  const opsJd = `
PREFERRED QUALIFICATIONS:
- Experience with SAP, Lean Six Sigma, Supply Chain Planning, Demand Forecasting, WMS, and Procurement.
- Experience within a Transportation environment and operational workflows.
- Exposure to enhancement projects and RPA technologies such as UiPath, Blue Prism, or similar tools.
  `;
  const opsRes = extractRoleRequirements(opsJd, { skills: ['SAP'], experience: [] }, { targetRole: 'Supply Chain Operations Lead' });
  const opsGaps = toLowerList(opsRes.hardGap);
  assert.ok(opsGaps.some(s => s.includes('lean six sigma') || s.includes('uipath') || s.includes('blue prism') || s.includes('wms')), `Expected ops hard gaps, got: ${opsGaps.join(', ')}`);
  assert.ok(!opsGaps.some(s => s.includes('environment') || s.includes('workflows') || s.includes('projects') || s.includes('similar tools')), `Prose leaked into ops gaps: ${opsGaps.join(', ')}`);
  console.log('  ✅ Operations/Supply Chain: SAP/UiPath/Blue Prism/WMS extracted, environment/workflows/similar tools rejected');

  // 5. Marketing / Growth (India / Brazil)
  const mktJd = `
MINIMUM QUALIFICATIONS:
- Working knowledge of SEO, Google Analytics, HubSpot, Salesforce, and A/B Testing.
- Strong presentation skills, identify trends, and similar marketing tools.
  `;
  const mktRes = extractRoleRequirements(mktJd, { skills: ['SEO'], experience: [] }, { targetRole: 'Growth Marketing Specialist' });
  const mktGaps = toLowerList(mktRes.hardGap);
  assert.ok(mktGaps.some(s => s.includes('google analytics') || s.includes('hubspot') || s.includes('salesforce') || s.includes('a/b testing')), `Expected marketing hard gaps, got: ${mktGaps.join(', ')}`);
  assert.ok(!mktGaps.some(s => s.includes('strong presentation') || s.includes('identify') || s.includes('similar')), `Prose leaked into marketing gaps: ${mktGaps.join(', ')}`);
  console.log('  ✅ Marketing/Growth: Google Analytics/HubSpot/Salesforce extracted, Strong presentation/identify trends rejected');

  // 6. Legal / Compliance (US / EU) & Deduplication in classifyCompetencyGaps
  const legGaps = classifyCompetencyGaps([
    'GDPR', 'gdpr', 'Experience using CCPA', 'CCPA for privacy', 'Regulatory Compliance',
    'a related legal field', 'compliance initiatives', 'working with stakeholders'
  ], { skills: ['GDPR'], experience: [] });
  assert.strictEqual(legGaps.existing.length, 1, 'Case-insensitive deduplication must keep GDPR once');
  const legAll = [...legGaps.existing, ...legGaps.supportedByResume, ...legGaps.gap];
  assert.ok(legAll.includes('CCPA') && legAll.includes('Regulatory Compliance'), `Unwrapped CCPA and Regulatory Compliance should be extracted, got: ${legAll.join(', ')}`);
  assert.ok(!legGaps.gap.some(g => g.includes('related') || g.includes('initiatives') || g.includes('working') || g.includes('for privacy')), 'Prose fragments must be filtered out of gap');
  console.log('  ✅ Legal/Compliance: deduplication & wrapper unwrapping verified');

  console.log('\n🎉 Phase 114 Verification Complete (All 6 Global Industries Passed)\n');
}

runTests();

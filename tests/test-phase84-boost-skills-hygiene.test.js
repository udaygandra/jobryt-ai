'use strict';

/**
 * test-phase84-boost-skills-hygiene.test.js
 * Comprehensive Multi-Domain, Cross-Industry Verification Suite for Phase 84.
 *
 * Validates:
 * 1. Zero false-positive existing skill gaps (SQL - In-depth, Python - In-depth, etc.).
 * 2. Complete suppression of non-competencies (portfolio, business experience, collaboration).
 * 3. Morphological bound morpheme protection (multi-dataset never yields Multi).
 * 4. Syntactic delimiter deconstruction & parenthetical unfolding (BI Tools (Looker, Tableau) -> Looker, Tableau).
 * 5. Universal cross-domain coverage: Healthcare, Finance, Civil Engineering, Operations, Software.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');

const {
  extractRoleRequirements,
  canonicalizeCompetencyString,
  extractSkillCandidatesFromLines,
  classifyRequirementsIntoBuckets
} = require('../scripts/engine/requirement-extractor');

const {
  isLegitimateCompetency,
  MORPHOLOGICAL_BOUND_PREFIXES
} = require('../scripts/engine/term-matcher');

describe('Phase 84: Universal Multi-Industry Competency & Boost Skills Hygiene', () => {

  describe('1. Universal Syntactic Status & Evaluative Qualifier Deconstruction', () => {
    it('strips evaluative delimiters across all major professions', () => {
      const testCases = [
        ['SQL - In-depth', 'SQL'],
        ['Python - In-depth', 'Python'],
        ['Power BI - In-depth', 'Power BI'],
        ['Advanced Excel - In-depth', 'Advanced Excel'],
        ['AutoCAD - Expert Level', 'AutoCAD'],
        ['ACLS Certification - Mandatory', 'ACLS Certification'],
        ['US GAAP - In-depth Knowledge', 'US GAAP'],
        ['SAP S/4HANA (Familiarity)', 'SAP S/4HANA'],
        ['Revit - Advanced', 'Revit'],
        ['Lean Six Sigma - Required', 'Lean Six Sigma']
      ];

      for (const [raw, expected] of testCases) {
        const canonical = canonicalizeCompetencyString(raw);
        assert.strictEqual(canonical, expected, `Failed for ${raw}: got ${canonical}, expected ${expected}`);
      }
    });

    it('unfolds parenthetical enumerations into atomic competencies without dangling syntax', () => {
      const unfolded = canonicalizeCompetencyString('BI Tools (Looker, Tableau, Power BI)');
      assert(Array.isArray(unfolded), 'Should unfold to array');
      assert(unfolded.includes('Looker'), 'Should include Looker');
      assert(unfolded.includes('Tableau'), 'Should include Tableau');
      assert(unfolded.includes('Power BI'), 'Should include Power BI');
      assert(!unfolded.some(u => u.includes('(') || u.includes(')')), 'No dangling parentheses allowed');

      const clinical = canonicalizeCompetencyString('EHR Systems (Epic, Cerner)');
      assert(Array.isArray(clinical), 'Clinical EHR should unfold to array');
      assert(clinical.includes('Epic'), 'Should include Epic');
      assert(clinical.includes('Cerner'), 'Should include Cerner');
    });

    it('cleans dangling parentheses and orphaned brackets', () => {
      assert.strictEqual(canonicalizeCompetencyString('(Looker'), 'Looker');
      assert.strictEqual(canonicalizeCompetencyString('Power BI)'), 'Power BI');
      assert.strictEqual(canonicalizeCompetencyString('[AutoCAD]'), 'AutoCAD');
    });
  });

  describe('2. Morphological Bound Morpheme & Compound Entity Shield', () => {
    it('never extracts isolated bound morpheme prefixes', () => {
      const prefixes = ['multi', 'cross', 'inter', 'intra', 'sub', 'pre', 'post', 'non', 'semi'];
      for (const p of prefixes) {
        assert(!isLegitimateCompetency(p), `Prefix "${p}" must be rejected`);
      }

      const extracted = extractSkillCandidatesFromLines([
        'Multi-dataset comparison, cross-platform verification, and pre-commissioning testing experience'
      ]);

      assert(!extracted.includes('Multi'), 'Extracted must never contain Multi');
      assert(!extracted.includes('Cross'), 'Extracted must never contain Cross');
      assert(!extracted.includes('Pre'), 'Extracted must never contain Pre');
    });
  });

  describe('3. Linguistic Semantic Specificity & Non-Competency Gating', () => {
    it('rejects general discourse abstract nouns and generic business filler', () => {
      const nonSkills = [
        'portfolio',
        'business experience',
        'Collaboration',
        'documentation',
        'team skills',
        'influence skills',
        'relationship',
        'meetings',
        'culture',
        'advice',
        'general proficiency'
      ];

      for (const ns of nonSkills) {
        assert(!isLegitimateCompetency(ns), `Should reject generic discourse non-skill: "${ns}"`);
      }
    });

    it('preserves genuine multi-industry technical tools and credentials', () => {
      const genuineSkills = [
        'Python',
        'SQL',
        'Power BI',
        'AutoCAD',
        'Civil 3D',
        'US GAAP',
        'SOX Compliance',
        'ACLS',
        'Epic EHR',
        'SAP S/4HANA',
        'Lean Six Sigma',
        'Finite Element Analysis',
        'Risk Management',
        'Capital at Risk Modeling'
      ];

      for (const gs of genuineSkills) {
        assert(isLegitimateCompetency(gs), `Should allow genuine competency: "${gs}"`);
      }
    });
  });

  describe('4. Universal Bidirectional Subsumption & Existing Immunity', () => {
    it('classifies declared candidate competencies as existing with 0 false gaps (BMO Financial Risk JD)', () => {
      const candidateProfile = {
        skills: ['SQL', 'Python', 'Power BI', 'Advanced Excel', 'Risk Management'],
        experience: [
          {
            title: 'Risk Analyst',
            bullets: [
              'Conducted quantitative analysis using Python and SQL to model portfolio risk.',
              'Designed Power BI dashboards and advanced Excel models for regulatory reporting.'
            ]
          }
        ]
      };

      const jdRequirements = [
        'SQL - In-depth',
        'Python - In-depth',
        'Power BI - In-depth',
        'Advanced Excel - In-depth',
        'Risk Management - Required'
      ];

      const buckets = classifyRequirementsIntoBuckets(jdRequirements, candidateProfile);

      assert.strictEqual(buckets.hardGap.length, 0, 'Candidate already has these skills: must produce 0 hard gaps');
      assert.strictEqual(buckets.existing.length, 5, 'All 5 qualified competencies must be recognized as existing');
    });

    it('drops non-competencies from both hardGap and supportedByResume', () => {
      const candidateProfile = {
        skills: ['Python'],
        experience: [
          {
            title: 'Analyst',
            bullets: [
              'Built strong collaboration across departments and maintained documentation of portfolio models.'
            ]
          }
        ]
      };

      const noisyJdItems = [
        'portfolio',
        'business experience',
        'Collaboration',
        'documentation',
        'team skills'
      ];

      const buckets = classifyRequirementsIntoBuckets(noisyJdItems, candidateProfile);

      assert.strictEqual(buckets.hardGap.length, 0, 'Non-competencies must never be in hardGap');
      assert.strictEqual(buckets.supportedByResume.length, 0, 'Non-competencies must never be in supportedByResume');
    });

    it('resolves acronyms and nominal head subsumption across healthcare, finance, engineering', () => {
      const multiDomainProfile = {
        skills: [
          'BLS Certification',
          'US GAAP',
          'AutoCAD',
          'Building Information Modeling',
          'Epic EHR Systems'
        ]
      };

      const jdTerms = [
        'BLS - Required',
        'GAAP - Mandatory',
        'AutoCAD 2024',
        'BIM',
        'Epic'
      ];

      const buckets = classifyRequirementsIntoBuckets(jdTerms, multiDomainProfile);

      assert.strictEqual(buckets.hardGap.length, 0, 'Cross-domain variants must match declared skills');
      assert.strictEqual(buckets.existing.length, 5, 'All 5 cross-domain terms must be classified as existing');
    });
  });

  describe('5. Real-World End-to-End Extraction on BMO Risk Analyst JD', () => {
    it('produces 0 non-skills and 0 false gaps on the exact user JD', () => {
      const bmoJdText = `
Job Title: Climate Risk Analytics & Reporting, Analyst
Company: BMO
Job Family Group: Data Analytics & Reporting

Requirements:
• SQL - In-depth
• Python - In-depth
• Power BI - In-depth
• Advanced Excel - In-depth
• Risk Management experience
• Portfolio management understanding
• Strong collaboration and business experience
• Multi-dataset analysis capability
`;

      const candidateProfile = {
        skills: ['SQL', 'Python', 'Power BI', 'Advanced Excel', 'Risk Management'],
        experience: [
          {
            title: 'Data & Risk Intern',
            bullets: [
              'Utilized SQL and Python to extract multi-table datasets and execute risk analysis.',
              'Created executive Power BI reports and advanced Excel financial schedules.'
            ]
          }
        ]
      };

      const result = extractRoleRequirements(bmoJdText, candidateProfile, {
        targetRole: 'Climate Risk Analytics & Reporting Analyst',
        company: 'BMO'
      });

      // 1. None of the declared technical skills should be gaps
      const gapNames = result.hardGap.map(g => g.term);
      assert(!gapNames.includes('SQL'), 'SQL must not be a gap');
      assert(!gapNames.includes('Python'), 'Python must not be a gap');
      assert(!gapNames.includes('Power BI'), 'Power BI must not be a gap');
      assert(!gapNames.includes('Advanced Excel'), 'Advanced Excel must not be a gap');

      // 2. Non-competencies must not be in hard gaps or supported
      const allGapAndSupported = [
        ...result.hardGap.map(g => g.term.toLowerCase()),
        ...result.supportedByResume.map(s => s.term.toLowerCase())
      ];

      assert(!allGapAndSupported.includes('portfolio'), 'portfolio must not appear in gaps or supported');
      assert(!allGapAndSupported.includes('business experience'), 'business experience must not appear');
      assert(!allGapAndSupported.includes('collaboration'), 'collaboration must not appear');
      assert(!allGapAndSupported.includes('multi'), 'isolated prefix Multi must not appear');

      // 3. Existing must contain all declared skills
      const existingNames = result.existing.map(e => e.term);
      assert(existingNames.includes('SQL'), 'SQL must be in existing');
      assert(existingNames.includes('Python'), 'Python must be in existing');
      assert(existingNames.includes('Power BI'), 'Power BI must be in existing');
      assert(existingNames.includes('Advanced Excel'), 'Advanced Excel must be in existing');
    });
  });

});

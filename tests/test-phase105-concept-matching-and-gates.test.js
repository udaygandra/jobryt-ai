'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  resolveTermToConcept,
  matchConceptToProfileEvidence
} = require('../scripts/core/taxonomy-resolver');
const { classifyCompetencyGaps } = require('../scripts/engine/tailor-gap-classifier');
const { computeKeywordCoverage } = require('../scripts/engine/keyword-coverage');
const { extractNonResumeGates, extractJdVocabularyWithProvenance } = require('../scripts/engine/jd-analyzer');
const { draftTailoredApplication, verifyBulletRewriteTruth } = require('../scripts/engine/tailor-drafter');
const { generateTailoringDiff } = require('../scripts/engine/tailor-diff');

describe('Phase 105 — Concept-Level Taxonomy Matching, Verb Policy, Bullet-Only Coverage, Context-First & Non-Resume Gates', () => {
  it('1. CDC Durham NOC 21223 fixture: resolves generic taxonomy labels to profile evidence with zero false gaps, context-first bullets, and screening gates separated', async () => {
    const profile = {
      name: 'Taylor Morgan',
      title: 'Data Analyst',
      years_of_experience: 5,
      contact: { location: 'Toronto, ON', email: 'taylor@example.ca' },
      summary: 'Data Analyst with 5 years of experience in SQL, Power BI, Python, and Excel.',
      skills: ['SQL', 'SQL Server', 'BigQuery', 'Python', 'Power BI', 'Excel', 'Microsoft Office Suite', 'DAX'],
      skills_categorized: [
        { category: 'Databases & Cloud', skills: ['SQL', 'SQL Server', 'BigQuery'] },
        { category: 'BI & Spreadsheets', skills: ['Power BI', 'DAX', 'Excel', 'Microsoft Office Suite'] },
        { category: 'Programming', skills: ['Python'] }
      ],
      experience: [
        {
          title: 'Data Analyst II — Power Trading & Market Analytics',
          company: 'Wipro',
          dates: 'Sep 2025 – Present',
          bullets: [
            'Built reusable Python/Pandas workflows for 500K+ per 5 mins time-series records.',
            'Designed a star schema separating market fact data from a location-based weather dimension.',
            'Created reusable DAX measures and reconciled SQL outputs against Power BI reports.'
          ]
        },
        {
          title: 'Data Analyst — Fraud Analytics & Risk Scoring',
          company: 'Wipro',
          dates: 'Jan 2024 – Aug 2025',
          bullets: [
            'Documented threshold logic, topic-to-score mappings, and data dictionaries.',
            'Served as the Data Analyst on Fraud Analytics, a real-time fraud risk-scoring platform for a bank, partnering with Data Scientists and Developers to validate data quality.',
            'Queried curated risk-score tables in BigQuery for case investigations.'
          ]
        }
      ],
      education: [{ degree: 'Bachelor of Science', discipline: 'Statistics', institution: 'University of Toronto', dates: '2020' }]
    };

    const cdcDurhamJd = `
      Responsibilities
      Tasks
      Develop and maintain computer databases.
      Document customers' requirements for projects.
      Test data models and database management systems.
      Computer and technology knowledge
      Mapping and data visualization software
      MS Office
      Spreadsheet
      Computer programming
      Database management
      Security and safety
      Criminal record check
      Work conditions and physical capabilities
      Work under pressure
      Tight deadlines
      Attention to detail
      Sitting
      Languages
      English or French
      Who can apply for this job?
      a Canadian citizen
      a permanent resident of Canada
      Similar job postings
      database analyst (DBA)
    `;

    const reqs = ['Mapping and data visualization software', 'MS Office', 'Spreadsheet', 'Computer programming', 'Database management'];
    const gapRes = classifyCompetencyGaps(reqs, profile, { taxonomy: 'NOC' });

    assert.equal(gapRes.gap.length, 0, `Expected 0 false gaps for NOC taxonomy labels, got: ${JSON.stringify(gapRes.gap)}`);
    assert.equal(gapRes.stats.gapCount, 0);

    // Non-resume screening gates extracted separately, never as keywords
    const gates = extractNonResumeGates(cdcDurhamJd);
    const gateLabels = gates.confirmBeforeApplying.map(g => g.label.toLowerCase());
    assert.ok(gateLabels.some(l => l.includes('criminal record check')));
    assert.ok(gateLabels.some(l => l.includes('sitting')));
    assert.ok(gateLabels.some(l => l.includes('english or french')));

    const prov = extractJdVocabularyWithProvenance(cdcDurhamJd, 'Database Analyst');
    const vocabTerms = prov.vocabulary.map(v => v.normalized);
    assert.equal(vocabTerms.some(t => /criminal|sitting|tight deadlines/.test(t)), false);

    // Draft application: context-first bullet order + tool-deduplicated summary + confirmBeforeApplying
    const drafted = await draftTailoredApplication(profile, {
      title: 'Database Analyst',
      company: 'Community Development Council Durham',
      location: 'Ajax, ON',
      requirements: reqs,
      description: cdcDurhamJd
    }, { skipLlm: true });

    assert.ok(drafted.confirmBeforeApplying.length >= 3);
    assert.match(drafted.tailoredExperience[1].bullets[0], /^Served as the Data Analyst on Fraud Analytics/i);
    assert.equal(drafted.tailoredSummary.toLowerCase().includes('community development council durham'), false);
    assert.equal(/\bpriorities\b/i.test(drafted.tailoredSummary), false);
  });

  it('2. Universal multi-taxonomy & partial matching across Healthcare (O*NET), Skilled Trades (ESCO), Retail, and GIS partial match', () => {
    // O*NET US Healthcare
    const nurseProfile = {
      skills: ['Epic EHR', 'Patient Triage', 'ICU'],
      experience: [{ title: 'RN', company: 'City Hospital', bullets: ['Managed acute ICU patient triage and Epic EHR charting.'] }]
    };
    const ehrMatch = matchConceptToProfileEvidence('Electronic health record EHR software', nurseProfile, { taxonomy: 'ONET' });
    assert.equal(ehrMatch.status, 'matched');

    // ESCO EU Skilled Trade
    const tradeProfile = {
      skills: ['CNC Repair', 'Preventive Maintenance'],
      experience: [{ title: 'Millwright', company: 'Werk GmbH', bullets: ['Executed Preventive Maintenance on CNC lines.'] }]
    };
    const cncMatch = matchConceptToProfileEvidence('Maintain industrial equipment', tradeProfile, { taxonomy: 'ESCO' });
    assert.equal(cncMatch.status, 'matched');

    // O*NET Retail POS
    const retailProfile = {
      skills: ['Square', 'Inventory Control'],
      experience: [{ title: 'Store Lead', company: 'Market Co', bullets: ['Operated Square POS and daily Inventory Control.'] }]
    };
    const posMatch = matchConceptToProfileEvidence('Point of sale POS software', retailProfile, { taxonomy: 'ONET' });
    assert.equal(posMatch.status, 'matched');

    // Partial match: GIS vs generic "Mapping and data visualization software" -> partial, NEVER gap
    const gisProfile = {
      skills: ['ArcGIS', 'QGIS'],
      experience: [{ title: 'GIS Specialist', company: 'Geo Corp', bullets: ['Built spatial maps in ArcGIS and QGIS.'] }]
    };
    const partialRes = classifyCompetencyGaps(['Mapping and data visualization software'], gisProfile, { taxonomy: 'NOC' });
    assert.equal(partialRes.gap.length, 0);
    assert.equal(partialRes.partial.length, 1);
    assert.equal(partialRes.partial[0].term, 'Mapping and data visualization software');
    assert.ok(resolveTermToConcept('Spreadsheet software', 'ONET'));
  });

  it('3. Verb policy bans inflating verbs unless in source, and tailor-diff marks reformulated only when JD term is introduced', () => {
    const src = 'Created reusable DAX measures for weekly reports.';
    for (const badVerb of ['Architected', 'Spearheaded', 'Orchestrated', 'Pioneered']) {
      const res = verifyBulletRewriteTruth(src, `${badVerb} reusable DAX measures for weekly reports.`, []);
      assert.equal(res.ok, false, `Expected ${badVerb} to be rejected`);
      assert.equal(res.bullet, src);
    }

    // Cadence-only change with no JD term introduced -> NOT labeled reformulated
    const diff = generateTailoringDiff({
      masterProfile: {
        summary: 'Analyst',
        skills: ['Python'],
        experience: [{
          title: 'Analyst',
          company: 'Co',
          dates: '2024',
          bullets: ['Built Python workflows for 500K+ per 5 mins time-series records.']
        }]
      },
      tailoredResume: {
        summary: 'Analyst',
        skills: ['Python'],
        experience: [{
          title: 'Analyst',
          company: 'Co',
          dates: '2024',
          bullets: ['Built Python workflows for 500K+ time-series records at 5-minute intervals.']
        }]
      },
      jobContext: { title: 'Data Analyst', company: 'Acme', description: 'Python SQL Power BI' }
    });
    assert.equal(diff.metricsSummary.reformulatedCount, 0);
  });

  it('4. Bullet-only coverage: summary stuffing does NOT inflate keyword coveragePct', () => {
    const masterProfile = {
      skills: ['SQL'],
      experience: [{ title: 'Analyst', company: 'Co', bullets: ['Queried tables using SQL.'] }]
    };
    const jdText = 'Requirements\nSQL, Kubernetes, Terraform, Snowflake.';

    const withoutStuffing = computeKeywordCoverage({
      jdText,
      jdRequirements: ['SQL', 'Kubernetes', 'Terraform', 'Snowflake'],
      tailoredResume: {
        summary: 'Analyst experienced in SQL.',
        skills: ['SQL'],
        experience: [{ title: 'Analyst', company: 'Co', bullets: ['Queried tables using SQL.'] }]
      },
      masterProfile
    });

    const withSummaryStuffing = computeKeywordCoverage({
      jdText,
      jdRequirements: ['SQL', 'Kubernetes', 'Terraform', 'Snowflake'],
      tailoredResume: {
        summary: 'Analyst experienced in SQL, Kubernetes, Terraform, Snowflake.',
        skills: ['SQL'],
        experience: [{ title: 'Analyst', company: 'Co', bullets: ['Queried tables using SQL.'] }]
      },
      masterProfile
    });

    assert.equal(withSummaryStuffing.coveragePct, withoutStuffing.coveragePct);
  });
});

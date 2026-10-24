import test from 'node:test';
import assert from 'node:assert/strict';
import jdAnalyzerPkg from '../scripts/engine/jd-analyzer.js';
import termMatcherPkg from '../scripts/engine/term-matcher.js';

const { analyzeJobDescription } = jdAnalyzerPkg;
const { matchKeyphrases, isLegitimateCompetency, isRoleTitle } = termMatcherPkg;

test('Phase 75: Competency Relevance Guard & Non-Skill Elimination', async (t) => {
  await t.test('isRoleTitle identifies target and candidate roles accurately', () => {
    assert.ok(isRoleTitle('Data Analyst', { targetRole: 'Data Analyst' }), 'Target role must be recognized');
    assert.ok(isRoleTitle('Senior Software Engineer', { targetRole: 'Software Engineer' }), 'Target role variation must be recognized');
    assert.ok(isRoleTitle('Registered Nurse', { targetRole: 'Registered Nurse' }), 'Nurse title must be recognized');
    assert.ok(isRoleTitle('product specialist'), 'Common role term must be recognized');

    // Genuine skills must NOT be flagged as role titles
    assert.strictEqual(isRoleTitle('Python'), false);
    assert.strictEqual(isRoleTitle('SQL'), false);
    assert.strictEqual(isRoleTitle('Data Modeling'), false);
    assert.strictEqual(isRoleTitle('Tableau'), false);
    assert.strictEqual(isRoleTitle('Kubernetes'), false);
  });

  await t.test('isLegitimateCompetency rejects everyday words, seniority modifiers, and role titles', () => {
    // 1. Rejected terms from user report
    assert.strictEqual(isLegitimateCompetency('senior'), false, 'senior must be rejected');
    assert.strictEqual(isLegitimateCompetency('Data'), false, 'isolated Data must be rejected');
    assert.strictEqual(isLegitimateCompetency('Data Analyst', { targetRole: 'Data Analyst' }), false, 'Target role must be rejected');
    assert.strictEqual(isLegitimateCompetency('companies'), false, 'companies must be rejected');
    assert.strictEqual(isLegitimateCompetency('part'), false, 'part must be rejected');
    assert.strictEqual(isLegitimateCompetency('conversations'), false, 'conversations must be rejected');
    assert.strictEqual(isLegitimateCompetency('send'), false, 'send must be rejected');
    assert.strictEqual(isLegitimateCompetency('Clear thinking'), false, 'Clear thinking must be rejected');

    // 2. Additional everyday words and soft buzzwords
    assert.strictEqual(isLegitimateCompetency('people'), false);
    assert.strictEqual(isLegitimateCompetency('world'), false);
    assert.strictEqual(isLegitimateCompetency('junior'), false);
    assert.strictEqual(isLegitimateCompetency('lead'), false);
    assert.strictEqual(isLegitimateCompetency('fast paced'), false);
    assert.strictEqual(isLegitimateCompetency('good communication'), false);

    // 3. Legitimate competencies must PASS
    assert.strictEqual(isLegitimateCompetency('Python'), true);
    assert.strictEqual(isLegitimateCompetency('SQL'), true);
    assert.strictEqual(isLegitimateCompetency('Tableau'), true);
    assert.strictEqual(isLegitimateCompetency('Data Analysis'), true);
    assert.strictEqual(isLegitimateCompetency('Data Modeling'), true);
    assert.strictEqual(isLegitimateCompetency('Machine Learning'), true);
    assert.strictEqual(isLegitimateCompetency('ACLS'), true);
    assert.strictEqual(isLegitimateCompetency('Kubernetes'), true);
  });

  await t.test('Syntrace Data Analyst job fixture: eliminates non-skills and preserves genuine gaps', () => {
    const jdText = `
      About Syntrace:
      Syntrace works with top companies across the world. As part of our team, you will drive business conversations
      and send actionable reports to leadership. We value clear thinking, passion, and strong analytical depth.

      Requirements:
      • 3+ years experience as a Data Analyst or Senior Data Analyst
      • Strong hands-on proficiency in Python
      • Expert SQL querying and data modeling
      • Extensive experience with Tableau and business intelligence
      • Strong understanding of dimensional modeling and data pipelines
    `;

    const brief = analyzeJobDescription(jdText, { jobTitle: 'Data Analyst', company: 'Syntrace' });
    const extractedTerms = brief.keyphrases.map(k => k.term.toLowerCase());

    // Title and everyday words must NOT be extracted as keyphrases
    assert.ok(!extractedTerms.includes('data analyst'), 'Must NOT extract target role title as keyphrase');
    assert.ok(!extractedTerms.includes('data'), 'Must NOT extract isolated category noun Data');
    assert.ok(!extractedTerms.includes('companies'), 'Must NOT extract companies');
    assert.ok(!extractedTerms.includes('part'), 'Must NOT extract part');
    assert.ok(!extractedTerms.includes('conversations'), 'Must NOT extract conversations');
    assert.ok(!extractedTerms.includes('send'), 'Must NOT extract send');
    assert.ok(!extractedTerms.includes('senior'), 'Must NOT extract senior');
    assert.ok(!extractedTerms.includes('clear thinking'), 'Must NOT extract clear thinking');

    // Real technical skills MUST be extracted
    assert.ok(extractedTerms.some(t => t.includes('python')), 'Must extract Python');
    assert.ok(extractedTerms.some(t => t.includes('sql')), 'Must extract SQL');
    assert.ok(extractedTerms.some(t => t.includes('tableau')), 'Must extract Tableau');
    assert.ok(extractedTerms.some(t => t.includes('data modeling')), 'Must extract Data Modeling');

    // Test term matching against a candidate who has SQL and Tableau, but lacks Python
    const profile = {
      title: 'Senior Data Analyst',
      skills: ['SQL', 'Tableau', 'Dimensional Modeling', 'Business Intelligence'],
      experience: [{
        role: 'Data Analyst',
        company: 'Prior Corp',
        bullets: ['Constructed Tableau dashboards and optimized SQL queries']
      }]
    };

    const matches = matchKeyphrases(brief.keyphrases, profile, {
      targetRole: 'Data Analyst'
    });

    const missingTerms = matches.missing.map(m => m.term.toLowerCase());
    const adjacentTerms = matches.adjacent.map(a => a.term.toLowerCase());

    // Python is the authentic missing skill gap
    assert.ok(missingTerms.some(t => t.includes('python')), 'Python must be in missing gaps');

    // Zero non-skills in missing or adjacent
    const junkList = ['data analyst', 'data', 'companies', 'part', 'conversations', 'send', 'senior', 'clear thinking', 'people'];
    for (const junk of junkList) {
      assert.ok(!missingTerms.includes(junk), `Missing gaps must NOT contain: ${junk}`);
      assert.ok(!adjacentTerms.includes(junk), `Adjacent skills must NOT contain: ${junk}`);
    }
  });

  await t.test('Multi-domain job fixture: Healthcare Registered Nurse eliminates noise and preserves clinical skills', () => {
    const nurseJd = `
      Mercy Hospital is hiring a Registered Nurse for our intensive care unit.
      Come join our team and help people during their time of need.
      Requirements:
      • Active RN License
      • ACLS and BLS certifications
      • Demonstrated experience with IV Therapy and patient triage
    `;

    const brief = analyzeJobDescription(nurseJd, { jobTitle: 'Registered Nurse', company: 'Mercy Hospital' });
    const extractedTerms = brief.keyphrases.map(k => k.term.toLowerCase());

    assert.ok(!extractedTerms.includes('registered nurse'), 'Must NOT extract job title');
    assert.ok(!extractedTerms.includes('hospital'), 'Must NOT extract hospital');
    assert.ok(!extractedTerms.includes('people'), 'Must NOT extract people');
    assert.ok(!extractedTerms.includes('help'), 'Must NOT extract help');

    assert.ok(extractedTerms.some(t => t.includes('acls')), 'Must extract ACLS');
    assert.ok(extractedTerms.some(t => t.includes('bls')), 'Must extract BLS');
    assert.ok(extractedTerms.some(t => t.includes('iv therapy')), 'Must extract IV Therapy');

    const profile = {
      title: 'Registered Nurse',
      skills: ['BLS', 'Patient Care'],
      experience: []
    };

    const matches = matchKeyphrases(brief.keyphrases, profile, { targetRole: 'Registered Nurse' });
    const missingTerms = matches.missing.map(m => m.term.toLowerCase());

    assert.ok(missingTerms.some(t => t.includes('acls') || t.includes('iv therapy')), 'Clinical qualifications must be identified as gaps');
    assert.ok(!missingTerms.includes('registered nurse'), 'Job title must not be a gap');
    assert.ok(!missingTerms.includes('hospital'), 'Hospital must not be a gap');
  });
});

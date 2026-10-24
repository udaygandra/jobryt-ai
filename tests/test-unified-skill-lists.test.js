import { describe, it } from 'node:test';
import assert from 'node:assert';
import { matchKeyphrases } from '../scripts/engine/term-matcher.js';
import { assembleDeterministicPackage } from '../scripts/engine/tailor-engine.js';

describe('Phase 74: Single Source of Truth for Adjacent Skills & Redundancy Suppression', () => {

  it('rejects target role titles from being classified as adjacent skills or skill gaps', () => {
    const keyphrases = [
      { term: 'Power BI Product Specialist', canonical: 'power bi product specialist', weight: 1.5 },
      { term: 'Software Engineer', canonical: 'software engineer', weight: 1.0 },
      { term: 'DAX', canonical: 'dax', weight: 1.0 },
      { term: 'SQL', canonical: 'sql', weight: 1.0 }
    ];

    const profile = {
      title: 'Power BI Product Specialist',
      target_roles: ['Power BI Product Specialist', 'Software Engineer'],
      skills: ['DAX']
    };

    const matches = matchKeyphrases(keyphrases, profile, { targetRole: 'Power BI Product Specialist' });

    const adjacentTerms = matches.adjacent.map(a => a.term);
    const missingTerms = matches.missing.map(m => m.term);

    assert.strictEqual(adjacentTerms.includes('Power BI Product Specialist'), false, 'Role title should not be in adjacent skills');
    assert.strictEqual(missingTerms.includes('Power BI Product Specialist'), false, 'Role title should not be in missing skill gaps');
    assert.strictEqual(adjacentTerms.includes('Software Engineer'), false, 'Target role should not be in adjacent skills');
    assert.strictEqual(missingTerms.includes('Software Engineer'), false, 'Target role should not be in missing skill gaps');
    assert.strictEqual(matches.verified.some(v => v.term === 'DAX'), true, 'DAX must be verified');
  });

  it('verifies composite skills and suppresses redundant adjacent suggestions when candidate has constituent skills', () => {
    const keyphrases = [
      { term: 'Power BI', canonical: 'power bi', weight: 1.5 },
      { term: 'DAX', canonical: 'dax', weight: 1.5 },
      { term: 'Power BI Service DAX', canonical: 'power bi service dax', weight: 1.0 },
      { term: 'SQL Stored Procedures', canonical: 'sql stored procedures', weight: 1.0 },
      { term: 'Python Pandas', canonical: 'python pandas', weight: 1.0 }
    ];

    const profile = {
      skills: ['Power BI', 'DAX', 'SQL', 'Stored Procedures']
    };

    const matches = matchKeyphrases(keyphrases, profile);

    const verifiedTerms = matches.verified.map(v => v.term);
    const adjacentTerms = matches.adjacent.map(a => a.term);

    // Power BI and DAX are directly verified
    assert.strictEqual(verifiedTerms.includes('Power BI'), true);
    assert.strictEqual(verifiedTerms.includes('DAX'), true);

    // Power BI Service DAX constituent skills (Power BI + DAX) are already verified -> should be verified composite, NOT an adjacent gap
    assert.strictEqual(verifiedTerms.includes('Power BI Service DAX'), true, 'Composite skill must be marked verified');
    assert.strictEqual(adjacentTerms.includes('Power BI Service DAX'), false, 'Composite skill must not be left as adjacent gap');

    // SQL Stored Procedures constituent skills (SQL + Stored Procedures) are verified
    assert.strictEqual(verifiedTerms.includes('SQL Stored Procedures'), true);
    assert.strictEqual(adjacentTerms.includes('SQL Stored Procedures'), false);

    // Python Pandas is not verified in profile
    assert.strictEqual(verifiedTerms.includes('Python Pandas'), false);
  });

  it('does not classify terms as adjacent based purely on generic words like "data" or "system"', () => {
    const keyphrases = [
      { term: 'Data Architecture', canonical: 'data architecture', weight: 1.0 },
      { term: 'System Administration', canonical: 'system administration', weight: 1.0 }
    ];

    const profile = {
      skills: ['Data Entry', 'System Modeling']
    };

    const matches = matchKeyphrases(keyphrases, profile);
    const adjacentTerms = matches.adjacent.map(a => a.term);

    // Should NOT be adjacent purely because both have "data" or "system"
    assert.strictEqual(adjacentTerms.includes('Data Architecture'), false, 'Should not match adjacency purely on "data"');
    assert.strictEqual(adjacentTerms.includes('System Administration'), false, 'Should not match adjacency purely on "system"');
  });

  it('assembleDeterministicPackage creates matching 1:1 suggestedSkillsToConfirm and preserves all adjacent items', () => {
    const mockMatches = {
      verified: [{ term: 'DAX' }],
      adjacent: [
        { term: 'Power BI Service' },
        { term: 'Fabric' },
        { term: 'Synapse' },
        { term: 'Power Apps' },
        { term: 'Power Automate' },
        { term: 'Azure Data Factory' },
        { term: 'Databricks' },
        { term: 'Snowflake' },
        { term: 'Tableau' },
        { term: 'Looker' }
      ],
      missing: [{ term: 'Docker' }]
    };

    const profile = { name: 'Test Candidate', skills: ['DAX'] };
    const jobBrief = { keyphrases: [], cleanTitle: 'BI Analyst' };

    const pkg = assembleDeterministicPackage({
      profile,
      jobBrief,
      termMatches: mockMatches,
      evidenceSelection: { selectedCompetencies: ['DAX'] },
      company: 'TestCorp',
      targetRole: 'BI Analyst'
    });

    assert.strictEqual(pkg.suggested_skills_to_confirm.length, 10, 'Must preserve all 10 adjacent skills without artificial slicing');
    assert.deepStrictEqual(
      pkg.suggested_skills_to_confirm,
      mockMatches.adjacent.map(a => a.term),
      'suggested_skills_to_confirm must match mockMatches.adjacent terms exactly'
    );
  });

});

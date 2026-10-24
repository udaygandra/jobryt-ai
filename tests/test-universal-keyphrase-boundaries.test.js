import test from 'node:test';
import assert from 'node:assert/strict';
import jdAnalyzerPkg from '../scripts/engine/jd-analyzer.js';

const { analyzeJobDescription, cleanFormatting } = jdAnalyzerPkg;

test('Plan 74.1: Universal Keyphrase Token Hygiene & Boundary Guard', async (t) => {
  await t.test('cleanFormatting preserves HTML <li>, <p>, <br> as line breaks instead of run-together text', () => {
    const htmlJd = `
      <ul>
        <li>Power BI Desktop</li>
        <li>Power BI Service</li>
        <li>DAX</li>
        <li>data transformation</li>
        <li>Semantic Model</li>
        <li>Data Model Design</li>
      </ul>
    `;
    const cleaned = cleanFormatting(htmlJd);
    assert.ok(cleaned.includes('• Power BI Desktop'), 'Must preserve list item boundary');
    assert.ok(cleaned.includes('\n• Power BI Service'), 'Must preserve list item boundary');
    assert.ok(cleaned.includes('\n• DAX'), 'Must preserve list item boundary');
    assert.ok(!cleaned.includes('Power BI Desktop Power BI Service'), 'Must not run list items together');
  });

  await t.test('analyzeJobDescription extracts distinct clean skills from HTML lists without runaway compounds', () => {
    const htmlJd = `
      <h3>Qualifications</h3>
      <ul>
        <li>Power BI Desktop</li>
        <li>Power BI Service</li>
        <li>DAX</li>
        <li>Semantic Model</li>
        <li>Data Model Design</li>
        <li>SQL</li>
        <li>Query Optimization</li>
        <li>Star Schema</li>
        <li>Dimensional Modeling</li>
        <li>Data Integration</li>
      </ul>
      <p>Responsible to understand business requirements, debug issues, and deliver new features with quality technical execution.</p>
    `;

    const brief = analyzeJobDescription('Power BI Product Specialist', htmlJd);
    const allTerms = brief.keyphrases.map(k => k.term.toLowerCase());

    // 1. Must extract legitimate clean skills
    assert.ok(allTerms.some(t => t.includes('power bi desktop')), 'Must include Power BI Desktop');
    assert.ok(allTerms.some(t => t.includes('power bi service')), 'Must include Power BI Service');
    assert.ok(allTerms.some(t => t.includes('dax')), 'Must include DAX');
    assert.ok(allTerms.some(t => t.includes('semantic model')), 'Must include Semantic Model');
    assert.ok(allTerms.some(t => t.includes('data model design') || t.includes('data model')), 'Must include Data Model');
    assert.ok(allTerms.some(t => t.includes('sql')), 'Must include SQL');
    assert.ok(allTerms.some(t => t.includes('star schema')), 'Must include Star Schema');

    // 2. Must NEVER extract runaway overlapping sliding-window fragments
    assert.ok(!allTerms.includes('power bi desktop power'), 'Must NOT extract Power BI Desktop Power');
    assert.ok(!allTerms.includes('bi desktop power bi'), 'Must NOT extract BI Desktop Power BI');
    assert.ok(!allTerms.includes('desktop power bi service'), 'Must NOT extract Desktop Power BI Service');
    assert.ok(!allTerms.includes('power bi service dax'), 'Must NOT extract Power BI Service DAX');
    assert.ok(!allTerms.includes('semantic model data model'), 'Must NOT extract Semantic Model Data Model');
    assert.ok(!allTerms.includes('model data model design'), 'Must NOT extract Model Data Model Design');
    assert.ok(!allTerms.includes('data model design sql'), 'Must NOT extract Data Model Design SQL');
    assert.ok(!allTerms.includes('query optimization star schema'), 'Must NOT extract Query Optimization Star Schema');

    // 3. Must NEVER extract generic action verb phrases or task statements
    assert.ok(!allTerms.includes('understand business'), 'Must NOT extract understand business');
    assert.ok(!allTerms.includes('debug issues'), 'Must NOT extract debug issues');
    assert.ok(!allTerms.includes('new features'), 'Must NOT extract new features');
    assert.ok(!allTerms.includes('quality technical'), 'Must NOT extract quality technical');
  });

  await t.test('analyzeJobDescription rejects truncated boundary residue', () => {
    const text = 'Experience configuring Power BI Gateway con and cloud hybrid connections.';
    const brief = analyzeJobDescription('Data Analyst', text);
    const allTerms = brief.keyphrases.map(k => k.term.toLowerCase());

    assert.ok(!allTerms.includes('power bi gateway con'), 'Must NOT extract truncated phrase with "con"');
    assert.ok(!allTerms.includes('con'), 'Must NOT extract standalone "con"');
  });
});

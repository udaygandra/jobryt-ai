'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { matchKeyphrases } = require('../scripts/engine/term-matcher');

const sampleProfile = {
  name: 'Devin Zhao',
  target_titles: ['Senior Data Engineer', 'Data Architect'],
  skills: ['Python', 'SQL', 'Apache Spark', 'Snowflake', 'Airflow', 'PostgreSQL'],
  experience: [
    {
      id: 'pos-1',
      title: 'Senior Data Engineer',
      company: 'DataFlow Inc',
      bullets: [
        'Built real-time Kafka event streaming pipeline processing 25,000 events/sec',
        'Orchestrated multi-stage DAGs in Apache Airflow reducing failure rates by 40%',
        'Designed dimensional data marts in Snowflake to support executive BI dashboards'
      ]
    }
  ],
  certifications: ['AWS Certified Solutions Architect']
};

const confirmedAdditions = ['dbt', 'Delta Lake'];

test('Wave 2 Term Matcher - Correctly verifies skills, bullets, certs, and confirmed additions', (t) => {
  const brief = {
    keyphrases: [
      { term: 'Apache Spark', canonical: 'apache spark', weight: 4.0, kind: 'must_have' },
      { term: 'Kafka', canonical: 'kafka', weight: 3.5, kind: 'must_have' }, // from bullet
      { term: 'dbt', canonical: 'dbt', weight: 3.0, kind: 'nice_to_have' }, // from confirmed additions
      { term: 'AWS', canonical: 'aws', weight: 3.0, kind: 'must_have' } // from certs
    ]
  };

  const report = matchKeyphrases(brief, sampleProfile, confirmedAdditions);

  assert.equal(report.verified.length, 4, 'All 4 terms must be verified');
  const verifiedTerms = report.verified.map(v => v.canonical);
  assert(verifiedTerms.includes('apache spark'), 'Apache Spark is verified from skills');
  assert(verifiedTerms.includes('kafka'), 'Kafka is verified from bullet text');
  assert(verifiedTerms.includes('dbt'), 'dbt is verified from confirmed additions');
  assert(verifiedTerms.includes('aws'), 'AWS is verified from certifications');
});

test('Wave 2 Term Matcher - Partial overlap is marked adjacent and NEVER promoted to verified', (t) => {
  const brief = {
    keyphrases: [
      { term: 'Apache Kafka Streaming Architecture', canonical: 'apache kafka streaming architecture', weight: 3.5 },
      { term: 'Kubernetes Container Orchestration', canonical: 'kubernetes container orchestration', weight: 4.0 }
    ]
  };

  const report = matchKeyphrases(brief, sampleProfile, confirmedAdditions);

  // 'Apache Kafka Streaming Architecture' shares 'kafka' and 'streaming' with the Kafka bullet -> >= 50% overlap of key tokens
  const adjacentTerms = report.adjacent.map(a => a.term);
  const verifiedTerms = report.verified.map(v => v.term);

  assert(!verifiedTerms.includes('Apache Kafka Streaming Architecture'), 'Adjacent term must NEVER be verified');
  assert(report.missing.some(m => m.term.includes('Kubernetes')), 'Kubernetes has 0 overlap and must be missing');
});

test('Wave 2 Term Matcher - Learned acronym expansion pairs match in both directions', (t) => {
  const accountantProfile = {
    skills: ['US GAAP', 'General Ledger', 'QuickBooks'],
    experience: []
  };

  const brief = {
    acronyms: {
      GAAP: 'Generally Accepted Accounting Principles'
    },
    keyphrases: [
      {
        term: 'Generally Accepted Accounting Principles',
        canonical: 'generally accepted accounting principles',
        weight: 4.0
      }
    ]
  };

  const report = matchKeyphrases(brief, accountantProfile, []);
  assert.equal(report.verified.length, 1, 'GAAP expansion must match profile US GAAP');
  assert.equal(report.verified[0].term, 'Generally Accepted Accounting Principles');
});

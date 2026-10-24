'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { selectEvidence } = require('../scripts/engine/evidence-selector');
const { matchKeyphrases } = require('../scripts/engine/term-matcher');

const sampleProfile = {
  name: 'Morgan Blake',
  experience: [
    {
      id: 'role-recent',
      title: 'Senior Software Engineer',
      company: 'TechCorp',
      period: '2022 - Present',
      bullets: [
        'Built real-time telemetry streaming in Node.js and TypeScript handling 50,000 req/sec',
        'Implemented PostgreSQL database partitioning improving query latency by 45%',
        'Mentored junior engineers and conducted weekly sprint retrospective meetings',
        'Containerized 15 microservices using Docker and automated deployment with GitHub Actions',
        'Spearheaded migration of legacy authentication service to OAuth2 / OIDC'
      ]
    },
    {
      id: 'role-older',
      title: 'Software Developer',
      company: 'StartupX',
      period: '2019 - 2022',
      bullets: [
        'Developed customer portal in React and Redux with 99.8% test coverage',
        'Refactored legacy monolith into REST APIs reducing server memory footprint by 30%',
        'Participated in daily standups and customer support ticket rotation'
      ]
    }
  ]
};

test('Wave 2 Evidence Selector - Scores and orders bullets by JD relevance and metrics', (t) => {
  // Job 1: Heavy backend & database focus (PostgreSQL & Docker)
  const briefBackend = {
    mustHave: ['PostgreSQL', 'Docker', 'TypeScript'],
    keyphrases: [
      { term: 'PostgreSQL', canonical: 'postgresql', weight: 4.0 },
      { term: 'Docker', canonical: 'docker', weight: 3.5 },
      { term: 'TypeScript', canonical: 'typescript', weight: 3.0 }
    ]
  };

  const matchReport = matchKeyphrases(briefBackend, sampleProfile);
  const result = selectEvidence(sampleProfile, briefBackend, matchReport);

  assert(result.selection.length >= 1, 'Selection must contain roles');
  const recentRole = result.selection.find(r => r.roleId === 'role-recent');
  assert(recentRole, 'Recent role must be included');

  // Top bullet in recent role must be PostgreSQL or TypeScript streaming because of high keyword hits + metrics
  const topBullet = recentRole.bullets[0];
  assert(
    topBullet.must_surface.includes('PostgreSQL') || topBullet.must_surface.includes('TypeScript'),
    'Top bullet must surface prioritized keywords'
  );

  // Every item in must_surface must legitimately exist in that bullet's source text
  for (const b of recentRole.bullets) {
    for (const kw of b.must_surface) {
      assert(
        b.sourceText.toLowerCase().includes(kw.toLowerCase()),
        `must_surface term "${kw}" must be in source text "${b.sourceText}"`
      );
    }
  }
});

test('Wave 2 Evidence Selector - Different JDs select different bullets and different keyword orders for same candidate', (t) => {
  // JD A: React Frontend Focus
  const briefFrontend = {
    mustHave: ['React', 'Redux'],
    keyphrases: [
      { term: 'React', canonical: 'react', weight: 4.0 },
      { term: 'Redux', canonical: 'redux', weight: 3.5 }
    ]
  };

  // JD B: Cloud & Containerization Focus
  const briefDevOps = {
    mustHave: ['Docker', 'GitHub Actions'],
    keyphrases: [
      { term: 'Docker', canonical: 'docker', weight: 4.0 },
      { term: 'GitHub Actions', canonical: 'github actions', weight: 3.5 }
    ]
  };

  const matchA = matchKeyphrases(briefFrontend, sampleProfile);
  const selA = selectEvidence(sampleProfile, briefFrontend, matchA);

  const matchB = matchKeyphrases(briefDevOps, sampleProfile);
  const selB = selectEvidence(sampleProfile, briefDevOps, matchB);

  // Older role top bullet for Frontend must be the React bullet
  const olderA = selA.selection.find(r => r.roleId === 'role-older');
  assert(olderA.bullets[0].sourceText.includes('React'), 'Frontend JD must prioritize React bullet in older role');

  // Recent role top bullet for DevOps must be the Docker / microservices bullet
  const recentB = selB.selection.find(r => r.roleId === 'role-recent');
  assert(recentB.bullets[0].sourceText.includes('Docker'), 'DevOps JD must prioritize Docker bullet in recent role');

  // Assert selections are distinct
  assert.notDeepEqual(selA.selection, selB.selection, 'Selections across distinct JDs must not be identical');
});

test('Wave 2 Evidence Selector - Coverage guarantee ensures verified must-haves are represented', (t) => {
  const brief = {
    mustHave: ['Docker'],
    keyphrases: [{ term: 'Docker', canonical: 'docker', weight: 5.0 }]
  };

  const match = matchKeyphrases(brief, sampleProfile);
  const result = selectEvidence(sampleProfile, brief, match);

  assert.equal(result.coverageReport.mustHavesCovered.length, 1);
  assert.equal(result.coverageReport.mustHavesCovered[0], 'Docker');
  assert.equal(result.coverageReport.mustHavesUncovered.length, 0);
});

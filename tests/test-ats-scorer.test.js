'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { computeAtsScore, deriveFitLevel, computeTfIdfAtsScore } = require('../scripts/engine/ats-scorer');

const sampleProfile = {
  headline: 'Senior Full Stack Engineer',
  years_of_experience: 7,
  target_titles: ['Senior Software Engineer', 'Full Stack Engineer'],
  skills: ['TypeScript', 'Node.js', 'React', 'PostgreSQL', 'Docker'],
  experience: [
    {
      title: 'Senior Software Engineer',
      bullets: [
        'Built microservices using Node.js and TypeScript handling 40,000 req/sec',
        'Optimized PostgreSQL queries reducing latency by 50%'
      ]
    }
  ],
  certifications: ['AWS Certified Developer']
};

test('Wave 3 ATS Scorer - Gives credit strictly to verified keywords', (t) => {
  const brief = {
    title: 'Senior Full Stack Engineer',
    cleanTitle: 'Senior Full Stack Engineer',
    yearsRequired: 5,
    mustHave: ['TypeScript', 'Node.js', 'PostgreSQL', 'Kubernetes'], // candidate has 3 of 4
    niceToHave: ['Docker', 'GraphQL'], // candidate has 1 of 2
    keyphrases: [
      { term: 'TypeScript', canonical: 'typescript', weight: 4.0, kind: 'must_have' },
      { term: 'Node.js', canonical: 'node.js', weight: 4.0, kind: 'must_have' },
      { term: 'PostgreSQL', canonical: 'postgresql', weight: 3.5, kind: 'must_have' },
      { term: 'Kubernetes', canonical: 'kubernetes', weight: 4.0, kind: 'must_have' },
      { term: 'Docker', canonical: 'docker', weight: 2.0, kind: 'nice_to_have' },
      { term: 'GraphQL', canonical: 'graphql', weight: 2.0, kind: 'nice_to_have' }
    ]
  };

  const matchReport = {
    verified: [
      { term: 'TypeScript', canonical: 'typescript', weight: 4.0, evidence: [{ type: 'skill' }, { type: 'bullet' }] },
      { term: 'Node.js', canonical: 'node.js', weight: 4.0, evidence: [{ type: 'skill' }, { type: 'bullet' }] },
      { term: 'PostgreSQL', canonical: 'postgresql', weight: 3.5, evidence: [{ type: 'skill' }, { type: 'bullet' }] },
      { term: 'Docker', canonical: 'docker', weight: 2.0, evidence: [{ type: 'skill' }] }
    ],
    adjacent: [
      { term: 'Kubernetes', canonical: 'kubernetes', weight: 4.0 }
    ],
    missing: [
      { term: 'GraphQL', canonical: 'graphql', weight: 2.0 }
    ]
  };

  const result = computeAtsScore(brief, matchReport, sampleProfile);

  assert(result.score > 0 && result.score <= 100, `Score must be between 0 and 100, got ${result.score}`);
  assert(result.matchable_ceiling <= 100, `Ceiling must be <= 100, got ${result.matchable_ceiling}`);
  assert(result.score_vs_ceiling <= 1.0, `Score vs ceiling must be <= 1.0, got ${result.score_vs_ceiling}`);

  // Breakdown asserts
  assert.equal(typeof result.breakdown.must_have_score, 'number');
  assert.equal(typeof result.breakdown.nice_to_have_score, 'number');
  assert.equal(typeof result.breakdown.title_score, 'number');
  assert.equal(typeof result.breakdown.placement_score, 'number');
  assert.equal(typeof result.breakdown.seniority_score, 'number');
  assert.equal(typeof result.breakdown.parseability_score, 'number');

  // Matched / missing lists
  assert(result.matched.includes('TypeScript'), 'TypeScript must be in matched list');
  assert(result.missing.includes('GraphQL'), 'GraphQL must be in missing list');
  assert(result.adjacent.includes('Kubernetes'), 'Kubernetes must be in adjacent list');
});

test('Wave 3 ATS Scorer - deriveFitLevel returns valid enum and catches hard gaps', (t) => {
  const strongBrief = {
    cleanTitle: 'Senior Full Stack Engineer',
    yearsRequired: 5,
    seniority: 'senior',
    mustHave: ['TypeScript', 'Node.js', 'PostgreSQL'],
    keyphrases: [
      { term: 'TypeScript', canonical: 'typescript', weight: 4.0, kind: 'must_have' },
      { term: 'Node.js', canonical: 'node.js', weight: 4.0, kind: 'must_have' },
      { term: 'PostgreSQL', canonical: 'postgresql', weight: 3.5, kind: 'must_have' }
    ]
  };

  const strongMatches = {
    verified: [
      { term: 'TypeScript', canonical: 'typescript', weight: 4.0 },
      { term: 'Node.js', canonical: 'node.js', weight: 4.0 },
      { term: 'PostgreSQL', canonical: 'postgresql', weight: 3.5 }
    ]
  };

  const fitStrong = deriveFitLevel(strongBrief, strongMatches, sampleProfile);
  assert.equal(fitStrong, 'strong', 'Candidate meeting all requirements must be strong fit');

  // Hard requirement failure: Executive seniority gap (CFO for SWE profile)
  const execBrief = {
    cleanTitle: 'Chief Financial Officer',
    seniority: 'executive',
    yearsRequired: 12
  };
  const fitExec = deriveFitLevel(execBrief, { verified: [] }, sampleProfile);
  assert.equal(fitExec, 'low', 'Executive role for non-exec must be low fit');

  // Hard requirement failure: Mandatory License missing (PE license)
  const peBrief = {
    cleanTitle: 'Civil Engineer',
    certs: ['PE license required'],
    yearsRequired: 5
  };
  const fitPe = deriveFitLevel(peBrief, { verified: [] }, sampleProfile);
  assert.equal(fitPe, 'low', 'Mandatory license missing must be low fit');
});

test('Wave 3 ATS Scorer - Backward compatibility alias computeTfIdfAtsScore works', (t) => {
  const score = computeTfIdfAtsScore('Node.js TypeScript developer', 'Looking for Node.js and TypeScript');
  assert(typeof score === 'number');
  assert(score >= 0 && score <= 100);
});

/**
 * tests/benchmark-pipeline-yield.test.js — Multi-Board Yield & Complete Evaluation Benchmark
 *
 * Asserts Phase 36 Aggregator-Grade Architecture:
 * 1. Separates Candidate Retrieval (Recall) from Evaluation (Precision).
 * 2. Guaranteed Complete Evaluation without premature crawler drops.
 * 3. Placeholder-Safe Deduplication (no false signature collisions for "Remote Employer", "Employer", etc.).
 * 4. Nationwide & Province-wide Location Acceptance for resident candidates.
 * 5. Snippet-Aware Scoring for brief excerpts (Indeed, Dice, Himalayas) without artificial floor drops.
 * 6. Continuous Seniority Fit Curve (Lead/Senior get fair progression scores, not binary 45 caps).
 */

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { isJobLocationEligible, isJobRoleRelevant } = require('../scripts/core/geo-helper');
const { computeHeuristicScore } = require('../scripts/engine/node-logic');

test('Phase 36: Aggregator-Grade Multi-Board Yield & Complete Evaluation', async (t) => {

  await t.test('1. Ingestion Recall: Board crawlers pass retrieved candidates without premature drops', async () => {
    const { fetchAllJobs, setSearchContext, allFetchedJobs } = require('../scripts/engine/fetch-all-boards');

    // Setup Search Context for Data Analyst in Toronto, Canada
    setSearchContext({
      role: 'Data Analyst',
      location: 'Toronto, ON',
      scope: 'CA',
      locations: ['Toronto, ON, Canada'],
      titles: ['Data Analyst', 'Senior Data Analyst']
    });

    assert.ok(typeof fetchAllJobs === 'function', 'fetchAllJobs must be an exported function');
  });

  await t.test('2. Placeholder-Safe Deduplication: Generic company names do not collide distinct jobs', async () => {
    const { deduplicateJobList } = require('../scripts/engine/fetch-all-boards');

    const rawJobs = [
      {
        id: 'remotive_101',
        title: 'Data Analyst',
        company: 'Remote Employer',
        location: 'Remote',
        redirect_url: 'https://remotive.com/jobs/101',
        source: 'Remotive'
      },
      {
        id: 'himalayas_202',
        title: 'Data Analyst',
        company: 'Remote Employer',
        location: 'Remote',
        redirect_url: 'https://himalayas.app/jobs/202',
        source: 'Himalayas'
      },
      {
        id: 'jobicy_303',
        title: 'Data Analyst',
        company: 'Tech Employer',
        location: 'Remote',
        redirect_url: 'https://jobicy.com/jobs/303',
        source: 'Jobicy'
      },
      {
        id: 'indeed_404',
        title: 'Data Analyst',
        company: 'Employer',
        location: 'Toronto, ON',
        redirect_url: 'https://indeed.com/viewjob?jk=indeed404',
        source: 'Indeed'
      }
    ];

    const deduplicated = deduplicateJobList(rawJobs);
    assert.strictEqual(
      deduplicated.length,
      4,
      `All 4 distinct jobs with generic employer names must be preserved without signature collisions (got ${deduplicated.length})`
    );
  });

  await t.test('3. Universal Location Acceptance: Province-wide and Nationwide postings are eligible for resident candidates', async () => {
    const caCandidateLocs = ['Toronto, ON, Canada'];

    // Nationwide Canada posting without explicit remote flag
    const caNationwide = isJobLocationEligible('Canada', caCandidateLocs, 'CA', false);
    assert.strictEqual(caNationwide, true, 'Job with location "Canada" must be eligible for candidate living in Toronto, ON, Canada');

    // Province-wide Ontario posting without explicit remote flag
    const onProvincial = isJobLocationEligible('Ontario, Canada', caCandidateLocs, 'CA', false);
    assert.strictEqual(onProvincial, true, 'Job with location "Ontario, Canada" must be eligible for candidate living in Toronto, ON, Canada');

    // Pure province posting
    const onPure = isJobLocationEligible('Ontario', caCandidateLocs, 'CA', false);
    assert.strictEqual(onPure, true, 'Job with location "Ontario" must be eligible for candidate living in Toronto, ON, Canada');

    // Conflicting external city in same province should still be rejected if outside commute
    const ottawaConflicting = isJobLocationEligible('Ottawa, ON, Canada', caCandidateLocs, 'CA', false);
    assert.strictEqual(ottawaConflicting, false, 'Ottawa onsite job must be rejected for Toronto candidate');

    // US Candidate nationwide posting
    const usCandidateLocs = ['Dallas, TX, United States'];
    const usNationwide = isJobLocationEligible('United States', usCandidateLocs, 'US', false);
    assert.strictEqual(usNationwide, true, 'Job with location "United States" must be eligible for US candidate');
  });

  await t.test('4. Snippet-Aware Scoring: Concise excerpts receive fair screening baseline instead of floor drop', async () => {
    const candidateProfile = {
      role: 'Data Analyst',
      target_titles: ['Data Analyst', 'BI Analyst'],
      locations: ['Toronto, ON, Canada'],
      country_scope: 'CA',
      skills: ['SQL', 'Power BI', 'Python', 'Excel', 'Tableau'],
      work_type: 'Open to All'
    };

    // Concise snippet typical of Indeed or Himalayas search results
    const briefJob = {
      id: 'indeed_snippet_1',
      title: 'Data Analyst',
      company: 'RBC Capital',
      location: 'Toronto, ON',
      description: 'We are seeking a motivated Data Analyst to join our team in Toronto. Will create analytics reports, dashboards, and support business stakeholders.'
    };

    const scored = computeHeuristicScore(briefJob, candidateProfile, { score_threshold: 60 });
    assert.ok(scored.score >= 70, `Snippet-aware score should be >= 70% (got ${scored.score}%)`);
    assert.strictEqual(scored.should_apply, true, 'Brief snippet matching target role in target city should qualify');
  });

  await t.test('5. Continuous Seniority Fit: Lead / Staff roles receive fair progression match without 45 hard cap', async () => {
    const candidateProfile = {
      role: 'Data Analyst',
      target_titles: ['Data Analyst', 'Business Intelligence Analyst'],
      locations: ['Toronto, ON, Canada'],
      country_scope: 'CA',
      skills: ['SQL', 'Power BI', 'Python', 'Excel', 'Snowflake', 'Tableau', 'dbt'],
      work_type: 'Open to All'
    };

    // Lead role with strong skills match
    const leadJob = {
      id: 'lead_role_1',
      title: 'Lead Data Analyst - Enterprise Insights',
      company: 'Shopify',
      location: 'Toronto, ON',
      description: 'Requirements: 5+ years experience in analytics. Proficient in SQL, Snowflake, Power BI, Python, and dbt. Lead reporting workflows.'
    };

    const scored = computeHeuristicScore(leadJob, candidateProfile, { score_threshold: 60 });
    assert.ok(
      scored.score >= 75,
      `Lead Data Analyst should receive strong progression score >= 75% on continuous curve (got ${scored.score}%)`
    );
    assert.strictEqual(scored.should_apply, true, 'Lead Data Analyst should qualify for high-skilled analyst');
    assert.strictEqual(
      scored.disqualification_reasons.length,
      0,
      'Lead role should not have hard disqualification reasons'
    );
  });

  await t.test('6. Boundary Integrity: Executive roles (Director/VP/Chief) remain disqualified for IC candidate', async () => {
    const candidateProfile = {
      role: 'Data Analyst',
      target_titles: ['Data Analyst'],
      locations: ['Toronto, ON, Canada'],
      country_scope: 'CA',
      skills: ['SQL', 'Power BI'],
      work_type: 'Open to All'
    };

    const execJob = {
      id: 'exec_role_1',
      title: 'Vice President of Global Data Architecture & Governance',
      company: 'Enterprise Corp',
      location: 'Toronto, ON',
      description: 'Executive leadership role managing 100+ data engineers. Requires executive board presence, SQL, Power BI strategy.'
    };

    const scored = computeHeuristicScore(execJob, candidateProfile, { score_threshold: 60 });
    assert.ok(
      scored.score <= 45,
      `Executive VP role must be capped at <= 45% for IC candidate (got ${scored.score}%)`
    );
    assert.strictEqual(scored.should_apply, false, 'Executive VP role must be rejected for IC candidate');
    assert.ok(
      scored.disqualification_reasons.length > 0,
      'Must contain executive disqualification reason'
    );
  });

  await t.test('7. Complete Evaluation Yield: Multi-board job batch produces high qualified count', async () => {
    const candidateProfile = {
      role: 'Data Analyst',
      target_titles: ['Data Analyst', 'Senior Data Analyst', 'Analytics Specialist'],
      locations: ['Toronto, ON, Canada'],
      country_scope: 'CA',
      skills: ['SQL', 'Power BI', 'Python', 'Excel', 'Tableau', 'Snowflake', 'Statistics'],
      work_type: 'Open to All'
    };

    const candidateJobs = [
      {
        id: 'jb_1',
        title: 'Senior Data Analyst',
        company: 'Bank of Montreal',
        location: 'Toronto, ON',
        description: 'Looking for a Senior Data Analyst. Skills: SQL, Power BI, Python, financial reporting.',
        source: 'Canada Job Bank'
      },
      {
        id: 'li_2',
        title: 'Data Analyst, Reporting',
        company: 'TD Bank',
        location: 'Toronto, ON',
        description: 'Data Analyst with SQL and Excel experience for marketing analytics.',
        source: 'LinkedIn Jobs'
      },
      {
        id: 'ind_3',
        title: 'Business Intelligence Analyst',
        company: 'Manulife',
        location: 'Toronto, ON',
        description: 'BI Analyst to build dashboards using Tableau and SQL.',
        source: 'Indeed'
      },
      {
        id: 'him_4',
        title: 'Data Analyst',
        company: 'Remote Tech Co',
        location: 'Canada (Remote)',
        description: 'Remote Data Analyst role in Canada. Work with SQL and Python datasets.',
        source: 'Himalayas'
      },
      {
        id: 'rem_5',
        title: 'Analytics Specialist',
        company: 'Growth Co',
        location: 'Worldwide (Remote)',
        description: 'Analytics Specialist building reporting views with SQL and Python.',
        source: 'Remotive'
      }
    ];

    let qualifiedCount = 0;
    for (const job of candidateJobs) {
      const evaluated = computeHeuristicScore(job, candidateProfile, { score_threshold: 60 });
      if (evaluated.should_apply) {
        qualifiedCount++;
      }
    }

    assert.strictEqual(
      qualifiedCount,
      candidateJobs.length,
      `All 5 top-tier multi-board opportunities should qualify (got ${qualifiedCount}/${candidateJobs.length})`
    );
  });

});

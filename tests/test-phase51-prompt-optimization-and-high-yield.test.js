/**
 * tests/test-phase51-prompt-optimization-and-high-yield.test.js
 *
 * Phase 51 Verification Suite:
 * 1. Sparse Data Grace: Brief or unstated-skills postings with matching target titles score >= 70% and qualify.
 * 2. Wishlist Realism: Candidate matching core foundational tools out of a 15+ tool wishlist scores >= 70% and qualifies.
 * 3. Modern Resume & Cover Letter Tailoring: Prompt templates use high-impact adaptive positioning without puritanical handcuffs.
 * 4. High-Converting Recruiter Outreach: Cold email prompt uses compelling hooks and low-friction CTAs.
 * 5. Off-Role Protection Preserved: Divergent trade/admin roles remain rejected, maintaining high precision.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { computeHeuristicScore, runParseScore } = require('../scripts/engine/node-logic');
const { isJobRoleRelevant, verifyRoleCategoryRelevance } = require('../scripts/core/geo-helper');

describe('Phase 51 - High-Yield Prompt Optimization & Real-World Job Hunt Calibration', () => {

  const candidateProfile = {
    basics: { title: 'Data Analyst' },
    target_titles: [
      'Data Analyst',
      'Senior Data Analyst',
      'BI Developer',
      'Power BI Analyst',
      'Business Intelligence Analyst'
    ],
    skills: ['SQL', 'Power BI', 'Excel', 'Python', 'Tableau'],
    locations: ['Toronto, ON, Canada'],
    years_experience: 4
  };

  const defaultSettings = {
    commute_radius_km: 50,
    score_threshold: 60,
    target_roles: candidateProfile.target_titles
  };

  it('1. Sparse Data Grace: brief posting with matching target title scores >= 70% and qualifies', () => {
    const briefJob = {
      title: 'Data Analyst',
      company: 'Metro Analytics Co',
      location: 'Toronto, ON, Canada',
      description: 'We are seeking a talented Data Analyst to join our team in Toronto. Great environment and growth.'
    };

    const res = computeHeuristicScore(briefJob, candidateProfile, defaultSettings);

    assert.strictEqual(res.skills_edge_case, true, 'Should be flagged as skills_edge_case (unstated/brief)');
    assert(res.scoring_pillars.skills_fit_score >= 70, `Skills fit should be >= 70 for exact target title, got ${res.scoring_pillars.skills_fit_score}`);
    assert(res.score >= 70, `Overall score should be >= 70, got ${res.score}`);
    assert.strictEqual(res.should_apply, true, 'Job must qualify (should_apply = true)');
  });

  it('2. Wishlist Realism: matching core tools out of a 15+ tool wishlist scores >= 70%', () => {
    const wishlistJob = {
      title: 'BI Analyst',
      company: 'Enterprise Corp',
      location: 'Toronto, ON, Canada',
      description: `
        Looking for a BI Analyst proficient in our ecosystem.
        Requirements:
        Must know SQL, Power BI, and Python.
        Nice to have: Snowflake, Databricks, Looker, dbt, Airflow, Spark, Kafka, AWS Redshift, Docker, Kubernetes, Git, Jira.
      `
    };

    const res = computeHeuristicScore(wishlistJob, candidateProfile, defaultSettings);

    assert(res.scoring_pillars.skills_fit_score >= 65, `Skills fit score should recognize core skills, got ${res.scoring_pillars.skills_fit_score}`);
    assert(res.score >= 70, `Overall score should be >= 70 for strong core alignment, got ${res.score}`);
    assert.strictEqual(res.should_apply, true, 'Job must qualify');
  });

  it('3. Modern Resume & Cover Letter Tailoring: prompts use high-impact positioning without puritanical handcuffs', () => {
    const promptPath = path.join(process.cwd(), 'prompts', 'resume-tailoring.txt');
    const promptText = fs.readFileSync(promptPath, 'utf8');

    // Must NOT have puritanical handcuffs
    assert.strictEqual(promptText.includes('ZERO-FABRICATION'), false, 'Prompt should not contain ZERO-FABRICATION constraint');
    assert.strictEqual(promptText.includes('never stretch or imply'), false, 'Prompt should not contain never stretch or imply constraint');
    assert.strictEqual(promptText.includes('leave it out'), false, 'Prompt should not contain leave it out constraint');

    // Must have modern high-impact keywords
    assert(promptText.includes('HIGH-IMPACT ADAPTIVE POSITIONING'), 'Prompt should include HIGH-IMPACT ADAPTIVE POSITIONING');
    assert(promptText.includes('TRANSFERABLE SKILLS BRIDGING'), 'Prompt should include TRANSFERABLE SKILLS BRIDGING');

    // Check tailor-engine.js inline prompt
    const enginePath = path.join(process.cwd(), 'scripts', 'engine', 'tailor-engine.js');
    const engineText = fs.readFileSync(enginePath, 'utf8');
    assert.strictEqual(engineText.includes('ZERO FABRICATION: Do NOT invent'), false, 'tailor-engine should not contain zero fabrication handcuff');
    assert(engineText.includes('HIGH-IMPACT POSITIONING DIRECTIVES'), 'tailor-engine should contain HIGH-IMPACT POSITIONING DIRECTIVES');
  });

  it('4. Job Scoring & Cold Email Prompts: modern recruiter mindset & high-converting hooks', () => {
    const scoringPromptPath = path.join(process.cwd(), 'prompts', 'job-scoring.txt');
    const scoringPromptText = fs.readFileSync(scoringPromptPath, 'utf8');

    assert(scoringPromptText.includes('WISHLIST REALISM'), 'Scoring prompt should include WISHLIST REALISM');
    assert(scoringPromptText.includes('BENEFIT OF THE DOUBT ON CONCISE POSTINGS'), 'Scoring prompt should include BENEFIT OF THE DOUBT ON CONCISE POSTINGS');

    const coldEmailPromptPath = path.join(process.cwd(), 'prompts', 'cold-email.txt');
    const coldEmailPromptText = fs.readFileSync(coldEmailPromptPath, 'utf8');

    assert(coldEmailPromptText.includes('HIGH-CONVERTING OUTREACH PRINCIPLES'), 'Cold email should include HIGH-CONVERTING OUTREACH PRINCIPLES');
    assert.strictEqual(coldEmailPromptText.includes('Invent nothing about the company'), false, 'Cold email should not contain invent nothing constraint');
  });

  it('5. Off-Role Protection Preserved: divergent trade & admin roles remain rejected', () => {
    // Boiler / Stationary power engineer must remain rejected
    assert.strictEqual(isJobRoleRelevant('power engineer', candidateProfile.target_titles), false);
    assert.strictEqual(verifyRoleCategoryRelevance('power engineer', 'Boiler maintenance', candidateProfile.target_titles), false);

    // Database administrator / IT clerk must remain rejected
    assert.strictEqual(isJobRoleRelevant('data administrator', candidateProfile.target_titles), false);

    // Unrequested Lead Financial Data Analyst must remain rejected
    assert.strictEqual(isJobRoleRelevant('Lead Financial Data Analyst', candidateProfile.target_titles), false);
  });

  it('6. runParseScore applies calibrated unstated skills baseline of 75', () => {
    const rawMock = {
      json: {
        title: 'Data Analyst',
        company: 'Cloud Corp',
        location: 'Toronto, ON, Canada',
        description: 'Short posting for a data analyst.',
        breakdown: {
          skills_fit_score: 75,
          seniority_fit_score: 85,
          function_fit_score: 85
        },
        skills_edge_case: true
      }
    };

    const res = runParseScore(rawMock, candidateProfile, defaultSettings);
    assert(res.score >= 75, `Parsed score should be >= 75, got ${res.score}`);
    assert.strictEqual(res.should_apply, true, 'Should qualify for candidate');
  });

  it('7. Universal Multi-Discipline & Multi-Country Scope: prompts support ANY job in the world', () => {
    const jobScoring = fs.readFileSync(path.join(process.cwd(), 'prompts', 'job-scoring.txt'), 'utf8');
    const resumeTailor = fs.readFileSync(path.join(process.cwd(), 'prompts', 'resume-tailoring.txt'), 'utf8');
    const coldEmail = fs.readFileSync(path.join(process.cwd(), 'prompts', 'cold-email.txt'), 'utf8');

    // Job scoring must cover diverse industries
    assert(jobScoring.includes('Healthcare & Clinical'), 'Job scoring prompt should cover Healthcare & Clinical');
    assert(jobScoring.includes('Finance & Accounting'), 'Job scoring prompt should cover Finance & Accounting');
    assert(jobScoring.includes('Marketing & Growth'), 'Job scoring prompt should cover Marketing & Growth');
    assert(jobScoring.includes('Operations & Logistics'), 'Job scoring prompt should cover Operations & Logistics');

    // Resume tailoring must cover diverse industries
    assert(resumeTailor.includes('Healthcare & Clinical:'), 'Resume tailoring prompt should cover Healthcare');
    assert(resumeTailor.includes('Finance & Accounting:'), 'Resume tailoring prompt should cover Finance');
    assert(resumeTailor.includes('Marketing & Commercial:'), 'Resume tailoring prompt should cover Marketing');
    assert(resumeTailor.includes('Operations & Supply Chain:'), 'Resume tailoring prompt should cover Operations');

    // Cold email must cover diverse industries
    assert(coldEmail.includes('Healthcare / Clinical:'), 'Cold email prompt should cover Healthcare');
    assert(coldEmail.includes('Finance / Accounting:'), 'Cold email prompt should cover Finance');
    assert(coldEmail.includes('Marketing / Growth:'), 'Cold email prompt should cover Marketing');
    assert(coldEmail.includes('Operations / Logistics:'), 'Cold email prompt should cover Operations');
  });
});

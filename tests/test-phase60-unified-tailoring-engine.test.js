const { test, describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const { buildDynamicGenerationPrompt } = require('../scripts/engine/llm-provider');
const { tailorJobApplication, getTailoredArtifactPaths } = require('../scripts/engine/tailor-engine');
const { getDataDir } = require('../scripts/core/common-utils');

describe('Phase 60 - Unified ATS Resume & Cover Letter Tailoring Engine', () => {
  const promptPath = path.join(process.cwd(), 'prompts', 'resume-tailoring.txt');

  it('1. Prompt Contract: 3-tier prioritization, dual-term keywords, action-verb formula & universal domains', () => {
    assert(fs.existsSync(promptPath), 'prompts/resume-tailoring.txt must exist');
    const promptText = fs.readFileSync(promptPath, 'utf8');

    // 3-Tier Requirement Prioritization
    assert(promptText.includes('Priority 1'), 'Must include Priority 1 critical requirements');
    assert(promptText.includes('Priority 2'), 'Must include Priority 2 important qualifications');
    assert(promptText.includes('Priority 3'), 'Must include Priority 3 nice-to-haves');

    // Dual-Term ATS Optimization Syntax
    assert(promptText.includes('Extract, Transform, Load (ETL)'), 'Must include dual-term ETL example');
    assert(promptText.includes('Anti-Money Laundering (AML)'), 'Must include dual-term AML example');

    // Action-Verb Impact Formula
    assert(promptText.includes('strong verb + what you did + how or with what + result'), 'Must define action-verb formula');

    // Non-negotiable truth rules
    assert(promptText.includes('EMPLOYMENT FACTS ARE LOCKED'), 'Must include employment facts lock');
    assert(promptText.includes('SENIORITY CAP'), 'Must include seniority cap');

    // Output Schema Fields
    assert(promptText.includes('"tailored_summary"'), 'Output schema must have tailored_summary');
    assert(promptText.includes('"cover_letter"'), 'Output schema must have cover_letter');
    assert(promptText.includes('"core_competencies"'), 'Output schema must have core_competencies');
    assert(promptText.includes('"key_matching_strengths"'), 'Output schema must have key_matching_strengths');
    assert(promptText.includes('"interview_talking_points"'), 'Output schema must have interview_talking_points');
  });

  it('2. Prompt Loader: buildDynamicGenerationPrompt correctly substitutes placeholders', () => {
    const mockProfile = {
      name: 'Sarah Connor',
      title: 'Senior Systems Architect',
      skills: ['AWS', 'Kubernetes', 'Go', 'Distributed Systems'],
      experience: [
        {
          role: 'Lead Architect',
          company: 'Cyberdyne Systems',
          duration: '2021 - Present',
          bullets: ['Designed fault-tolerant microservices handling 100M+ events/day.']
        }
      ]
    };

    const renderedPrompt = buildDynamicGenerationPrompt(
      mockProfile,
      'We are looking for a Senior Cloud Platform Engineer with Kubernetes and AWS expertise.',
      'Senior Cloud Platform Engineer',
      'Acme Global'
    );

    assert(renderedPrompt.includes('Senior Cloud Platform Engineer'), 'Prompt must contain the target job title');
    assert(renderedPrompt.includes('Acme Global'), 'Prompt must contain the target company');
    assert(renderedPrompt.includes('Cyberdyne Systems'), 'Prompt must contain candidate profile experience');
    assert(renderedPrompt.includes('Kubernetes'), 'Prompt must contain job description skills');
    assert(renderedPrompt.includes('Priority 1'), 'Rendered prompt must retain Priority 1 instructions');
  });

  it('3. Tailoring Engine Fallback & Artifact Generation: produces formulaic summary, strengths & talking points', async () => {
    const testJobId = `phase60_test_job_${Date.now()}`;
    const testProfile = {
      name: 'Alex Mercer',
      title: 'Senior DevOps Engineer',
      years_of_experience: 8,
      skills: ['Terraform', 'CI/CD', 'Docker', 'Python', 'Prometheus'],
      experience: [
        {
          role: 'Staff DevOps Engineer',
          company: 'Apex Cloud',
          duration: '2020 - Present',
          bullets: ['Reduced deployment pipeline latency by 45% using GitHub Actions and Docker.']
        }
      ],
      locations: ['Remote', 'Austin, TX']
    };

    const testJob = {
      id: testJobId,
      title: 'Principal Site Reliability Engineer',
      company: 'OmniCorp',
      description: 'Looking for a Principal SRE with deep Terraform and Prometheus experience.',
      location: 'Remote',
      score: 91
    };

    // Run tailorJobApplication (will use fallback if no LLM key or mock)
    const result = await tailorJobApplication(testJob, testProfile, {
      customTone: 'Direct & Impactful',
      shouldPersist: false
    });

    assert(result, 'Result should be returned');
    assert.strictEqual(result.title, 'Principal Site Reliability Engineer');
    assert.strictEqual(result.company, 'OmniCorp');
    assert(result.tailored_summary.length > 50, 'Tailored summary must be populated');
    assert(Array.isArray(result.key_matching_strengths), 'key_matching_strengths must be an array');
    assert(result.key_matching_strengths.length >= 3, 'Should have at least 3 matching strengths');
    assert(Array.isArray(result.interview_talking_points), 'interview_talking_points must be an array');
    assert(result.interview_talking_points.length >= 2, 'Should have at least 2 talking points');

    // Check disk artifacts
    const artifacts = getTailoredArtifactPaths(testJobId);
    assert(fs.existsSync(artifacts.jsonPath), 'resume.json must be persisted on disk');
    assert(fs.existsSync(artifacts.txtPath), 'cover_letter.txt must be persisted on disk');
    assert(fs.existsSync(artifacts.pdfPath), 'resume.pdf must be persisted on disk');

    const persistedJson = JSON.parse(fs.readFileSync(artifacts.jsonPath, 'utf8'));
    assert(Array.isArray(persistedJson.key_matching_strengths), 'Persisted JSON must contain key_matching_strengths');
    assert(Array.isArray(persistedJson.interview_talking_points), 'Persisted JSON must contain interview_talking_points');
    assert.strictEqual(persistedJson.targetRole, 'Principal Site Reliability Engineer');

    // 4. Cache Hit Re-use
    const cachedResult = await tailorJobApplication(testJob, testProfile, {
      shouldPersist: false
    });

    assert.strictEqual(cachedResult.is_cached, true, 'Second call must be a cache hit');
    assert.deepStrictEqual(cachedResult.key_matching_strengths, persistedJson.key_matching_strengths);
    assert.deepStrictEqual(cachedResult.interview_talking_points, persistedJson.interview_talking_points);

    // Cleanup test artifacts
    try {
      fs.rmSync(artifacts.folder, { recursive: true, force: true });
      if (fs.existsSync(result.pdf_path)) fs.unlinkSync(result.pdf_path);
    } catch (_) {}
  });
});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { tailorJobApplication, getTailoredArtifactPaths } = require('../scripts/engine/tailor-engine');
const { getDataDir } = require('../scripts/core/common-utils');

test('Wave 4 Pipeline - Runs end-to-end tailoring, persists artifacts, computes ATS report, and caches', async () => {
  const profile = {
    name: 'Elena Rostova',
    profession: 'Cybersecurity Analyst',
    target_titles: ['Cybersecurity Analyst', 'Information Security Specialist'],
    domains: ['Threat Detection', 'Incident Response (IR)'],
    years_of_experience: 4,
    skills: ['SIEM', 'Splunk', 'Wireshark', 'Vulnerability Assessment', 'Firewall Configuration', 'Python (basic)', 'Network Security'],
    skills_categorized: [
      { category: 'Security Tools', items: ['Splunk', 'Wireshark', 'Firewall Configuration'] },
      { category: 'Security Practices', items: ['SIEM', 'Vulnerability Assessment', 'Network Security', 'Python (basic)'] }
    ],
    experience: [
      {
        id: 'sec-1',
        role: 'SOC Analyst',
        company: 'CyberGuard Systems',
        dates: '2022 - Present',
        bullets: [
          'Monitored enterprise SIEM alerts using Splunk analyzing over 10,000 security events per day.',
          'Investigated suspicious network traffic with Wireshark identifying and isolating 15 potential malware infections.',
          'Conducted monthly vulnerability assessments across 200 internal endpoints.'
        ]
      }
    ]
  };

  const job = {
    id: `test_pipeline_${Date.now()}`,
    title: 'Cybersecurity Analyst',
    company: 'FinTech Secure',
    description: 'We are seeking a Cybersecurity Analyst with experience in Splunk SIEM, network packet analysis, vulnerability management, and incident response.'
  };

  // 1. Initial Generation (deterministic / local fallback)
  const result = await tailorJobApplication(job, profile, 'Professional & Direct', {
    persist: true,
    provider: 'local-test-provider'
  });

  assert.ok(result, 'Result must exist');
  assert.equal(result.tailored_role_title, 'Cybersecurity Analyst');
  assert.equal(typeof result.ats_keyword_fit, 'number');
  assert.ok(result.ats_keyword_fit > 0, 'ATS fit must be > 0');
  assert.ok(result.ats_report, 'ats_report must be generated');
  assert.ok(result.ats_report.breakdown, 'breakdown must exist');
  assert.ok(result.ats_report.matchable_ceiling > 0, 'matchable_ceiling > 0');
  assert.equal(result.is_cached, false, 'First call is not cached');

  // Verify artifacts on disk
  const artifacts = getTailoredArtifactPaths(result.id);
  assert.ok(fs.existsSync(artifacts.jsonPath), 'resume.json must exist');
  assert.ok(fs.existsSync(artifacts.txtPath), 'cover_letter.txt must exist');
  assert.ok(fs.existsSync(artifacts.pdfPath), 'resume.pdf must exist');
  assert.ok(fs.existsSync(artifacts.docxPath), 'resume.docx must exist');

  const savedJson = JSON.parse(fs.readFileSync(artifacts.jsonPath, 'utf8'));
  assert.equal(savedJson.schema_version, 2);
  assert.ok(savedJson.ats_report, 'saved JSON has ats_report');
  assert.ok(savedJson.generation_mode, 'saved JSON has generation_mode');

  // 2. Second Call should hit cache
  const cachedResult = await tailorJobApplication(job, profile, 'Professional & Direct', {
    persist: true,
    provider: 'local-test-provider'
  });

  assert.equal(cachedResult.is_cached, true, 'Second call must hit cache');
  assert.equal(cachedResult.id, result.id);

  // Cleanup test artifacts
  try {
    fs.rmSync(artifacts.folder, { recursive: true, force: true });
    if (result.pdf_path && fs.existsSync(result.pdf_path)) fs.unlinkSync(result.pdf_path);
    if (result.docx_path && fs.existsSync(result.docx_path)) fs.unlinkSync(result.docx_path);
  } catch (_) {}
});

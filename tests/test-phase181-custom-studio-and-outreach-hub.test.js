/**
 * Phase 181 — Hiring Accelerator (Custom Job Studio & Outreach CRM / Follow-Up Hub)
 * QA Lead Adversarial & Global Multi-Domain Verification Suite
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const XLSX = require('xlsx');

const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jobryt-p181-'));
for (const sub of ['config', 'profiles', 'tracking', 'tailored', 'cache', 'uploads']) {
  fs.mkdirSync(path.join(tmpDataDir, sub), { recursive: true });
}
process.env.DATA_DIR = tmpDataDir;
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';
delete process.env.GEMINI_API_KEY;
delete process.env.GOOGLE_API_KEY;

fs.writeFileSync(path.join(tmpDataDir, 'profiles', 'master-profile.json'), JSON.stringify({
  name: 'Elena Weber',
  country_code: 'DE',
  timezone: 'Europe/Berlin',
  target_titles: ['Mechanical Design Engineer', 'Financial Analyst'],
  locations: ['Munich, Germany'],
  skills: ['AutoCAD', 'SolidWorks', 'FEA', 'GAAP', 'Financial Modeling', 'SQL'],
  experience: [
    {
      role: 'Senior Mechanical Engineer',
      company: 'Bavaria Precision GmbH',
      bullets: ['Led FEA structural validation for 14 industrial turbine assemblies', 'Reduced CAD prototyping cycle time by 22%']
    }
  ]
}, null, 2));

fs.writeFileSync(path.join(tmpDataDir, 'config', 'settings.json'), JSON.stringify({
  country_scope: 'DE',
  timezone: 'Europe/Berlin',
  work_type: 'Open to All',
  score_threshold: 60,
  target_titles: ['Mechanical Design Engineer'],
  locations: ['Munich, Germany']
}, null, 2));

let serverInstance = null;
let baseUrl = '';

test.before(async () => {
  const { server } = require('../server');
  serverInstance = server;
  if (!server.listening) {
    await new Promise((resolve) => server.once('listening', resolve));
  }
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  try {
    const schedulerRoutes = require('../src/routes/scheduler');
    if (schedulerRoutes?.stopScheduler) schedulerRoutes.stopScheduler();
    if (Array.isArray(schedulerRoutes?.schedulerState?.tasks)) {
      for (const t of schedulerRoutes.schedulerState.tasks) {
        try { t.stop(); } catch (_) {}
      }
    }
  } catch (_) {}
  if (serverInstance) {
    try { serverInstance.closeAllConnections?.(); } catch (_) {}
    await new Promise((resolve) => serverInstance.close(() => resolve()));
  }
  try { fs.rmSync(tmpDataDir, { recursive: true, force: true }); } catch (_) {}
});

test('1. SSRF & Scheme Attack: import-job-url & /api/jobs/apply Zod guards block unsafe URLs', async () => {
  const unsafeUrls = [
    'http://127.0.0.1:3000/api/status',
    'http://169.254.169.254/latest/meta-data/',
    'http://localhost/admin',
    'file:///etc/passwd',
    'javascript:alert(1)'
  ];
  for (const url of unsafeUrls) {
    const res = await fetch(`${baseUrl}/api/pipeline/import-job-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    assert.equal(res.status, 400, `Expected HTTP 400 blocking unsafe URL: ${url}`);
  }

  // Zod guard on POST /api/jobs/apply blocks javascript: URL
  const badApply = await fetch(`${baseUrl}/api/jobs/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ job: { title: 'Engineer', company: 'Acme', job_url: 'javascript:alert(1)' } })
  });
  assert.equal(badApply.status, 400, 'POST /api/jobs/apply must block javascript: URLs via Zod');
});

test('2. node-html-parser Structured Extraction: JSON-LD JobPosting & OpenGraph/DOM fallback', () => {
  const { parseStructuredJobHtml } = require('../scripts/engine/jd-fetcher');

  const jsonLdHtml = `
    <html><head><script type="application/ld+json">
    {
      "@context": "https://schema.org",
      "@type": "JobPosting",
      "title": "ICU Registered Nurse",
      "hiringOrganization": { "@type": "Organization", "name": "St. Thomas NHS Trust" },
      "jobLocationType": "TELECOMMUTE",
      "applicantLocationRequirements": { "@type": "Country", "name": "United Kingdom" },
      "baseSalary": { "currency": "GBP", "value": { "minValue": 42000, "maxValue": 52000 } },
      "description": "<p>Manage critical care triage, EHR documentation, and patient care protocols across our intensive care unit. Requirements: active RN registration, ACLS certification, and 3+ years ICU experience.</p>"
    }
    </script></head><body></body></html>
  `;
  const r1 = parseStructuredJobHtml(jsonLdHtml, 'https://jobs.nhs.uk/posting/123');
  assert.equal(r1.extraction_method, 'json-ld');
  assert.equal(r1.title, 'ICU Registered Nurse');
  assert.equal(r1.company, 'St. Thomas NHS Trust');
  assert.equal(r1.work_mode, 'remote');
  assert.match(r1.salary, /GBP 42000 - 52000/);
  assert.match(r1.description, /EHR documentation/i);

  const domHtml = `
    <html><head>
      <meta property="og:title" content="Mechanical Design Engineer - Munich Robotics">
      <meta property="og:site_name" content="Munich Robotics">
    </head><body>
      <nav>Menu Home Login</nav>
      <main class="job-description">
        <h1>Mechanical Design Engineer</h1>
        <p>Aufgaben: Konstruktion von Baugruppen mit SolidWorks und AutoCAD sowie FEA Simulationen.</p>
        <ul><li>Anforderungen: Abgeschlossenes Studium Maschinenbau</li><li>Erfahrung mit FEA und CAD</li></ul>
      </main>
      <footer>Copyright 2026</footer>
    </body></html>
  `;
  const r2 = parseStructuredJobHtml(domHtml, 'https://careers.munichrobotics.de/jobs/42');
  assert.equal(r2.extraction_method, 'dom-parser');
  assert.equal(r2.company, 'Munich Robotics');
  assert.match(r2.description, /SolidWorks/);
  assert.ok(!r2.description.includes('Menu Home Login'), 'Nav chrome must be stripped');
});

test('3. Multilingual & Multi-Domain Custom Eval (DE & FR) + Skill Ledger v5 Parity', async () => {
  const deRes = await fetch(`${baseUrl}/api/pipeline/evaluate-custom`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Maschinenbauingenieur (m/w/d)',
      company: 'Siemens Energy',
      location: 'Munich, Germany',
      description: 'Aufgaben: Entwicklung und Konstruktion komplexer Turbinenkomponenten mit AutoCAD, SolidWorks und FEA-Analysen. Anforderungen: Fundierte Erfahrung in der Strukturmechanik, Kenntnisse in CAD-Systemen und enge Zusammenarbeit im internationalen Team.'
    })
  });
  const deData = await deRes.json();
  assert.equal(deRes.status, 200, 'German JD must pass multilingual authenticity gate');
  assert.equal(deData.success, true);
  assert.ok(Array.isArray(deData.evaluatedJob.matched_skills), 'Must include Canonical Skill Ledger matched_skills');
  assert.ok(Array.isArray(deData.evaluatedJob.missing_skills), 'Must include Canonical Skill Ledger missing_skills');

  const frRes = await fetch(`${baseUrl}/api/pipeline/evaluate-custom`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: 'Analyste Financier Senior',
      company: 'BNP Paribas',
      location: 'Paris, France',
      description: 'Missions: Préparation des états financiers selon les normes GAAP, modélisation financière avancée et analyse SQL. Compétences et expérience requises: solide expérience en finance d’entreprise, maîtrise de Financial Modeling et SQL.'
    })
  });
  const frData = await frRes.json();
  assert.equal(frRes.status, 200, 'French JD must pass multilingual authenticity gate');
  assert.equal(frData.success, true);
});

test('4. Grounded Screening Q&A & STAR Interview Brief (Zero Placeholder Brackets + Zod Guard)', async () => {
  const badRes = await fetch(`${baseUrl}/api/pipeline/custom-prep`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'answer', question: 'Hi', job: { title: 'Engineer', description: 'short' } })
  });
  assert.equal(badRes.status, 400, 'Short/invalid prep payload must return HTTP 400');

  const qaRes = await fetch(`${baseUrl}/api/pipeline/custom-prep`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'answer',
      question: 'Why are you interested in this Mechanical Design Engineer role?',
      job: {
        title: 'Mechanical Design Engineer',
        company: 'Siemens Energy',
        description: 'Design turbine assemblies using SolidWorks, AutoCAD, and FEA structural validation for global energy projects.',
        matched_skills: ['SolidWorks', 'AutoCAD', 'FEA'],
        missing_skills: ['ANSYS']
      }
    })
  });
  const qaData = await qaRes.json();
  assert.equal(qaRes.status, 200);
  assert.equal(qaData.success, true);
  assert.ok(qaData.answer.length >= 60);
  assert.ok(!/\[(?:Your Name|Company Name|Role|Hiring Manager)\]/i.test(qaData.answer), 'Answer must contain zero bracket placeholders');

  const briefRes = await fetch(`${baseUrl}/api/pipeline/custom-prep`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'interview_brief',
      job: {
        title: 'Mechanical Design Engineer',
        company: 'Siemens Energy',
        description: 'Design turbine assemblies using SolidWorks, AutoCAD, and FEA structural validation for global energy projects.',
        matched_skills: ['SolidWorks', 'FEA'],
        missing_skills: ['ANSYS']
      }
    })
  });
  const briefData = await briefRes.json();
  assert.equal(briefRes.status, 200);
  assert.ok(briefData.brief.questions.length >= 3);
  assert.ok(briefData.brief.gap_script.includes('ANSYS'));
});

test('5. Outreach Contacts ACID CRUD, XSS/URL Guard, Formula-Safe XLSX & RFC 5545 .ics Export', async () => {
  // Reject javascript: profile URL
  const xssRes = await fetch(`${baseUrl}/api/recruiters/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ company: 'Siemens', contact_name: 'Max', profile_url: 'javascript:alert(1)' })
  });
  assert.equal(xssRes.status, 400, 'Must block javascript: profile_url');

  // Create contact with spreadsheet formula payload in notes to test XLSX neutralization
  const createRes = await fetch(`${baseUrl}/api/recruiters/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      company: 'Siemens Energy',
      role_title: 'Mechanical Design Engineer',
      contact_name: '=CMD() Hans Mueller',
      contact_role: 'Engineering Manager',
      profile_url: 'https://www.linkedin.com/in/hans-mueller-example',
      email: 'hans@example.com',
      next_followup_at: '2026-12-21'
    })
  });
  const created = await createRes.json();
  assert.equal(createRes.status, 201);
  assert.equal(created.success, true);
  const contactId = created.contact.id;

  // Update contact
  const patchRes = await fetch(`${baseUrl}/api/recruiters/contacts/${encodeURIComponent(contactId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'contacted', followup_count: 1 })
  });
  const patched = await patchRes.json();
  assert.equal(patchRes.status, 200);
  assert.equal(patched.contact.status, 'contacted');

  // Export XLSX and verify formula injection was neutralized
  const xlsxRes = await fetch(`${baseUrl}/api/recruiters/contacts/export`);
  assert.equal(xlsxRes.status, 200);
  const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
  const wb = XLSX.read(xlsxBuf, { type: 'buffer' });
  const rows = XLSX.utils.sheet_to_json(wb.Sheets['Outreach Contacts']);
  assert.ok(rows.length >= 1);
  assert.ok(String(rows[0].Contact).startsWith("'="), 'Formula payload in XLSX export must be neutralized');

  // Calendar .ics download
  const icsRes = await fetch(`${baseUrl}/api/recruiters/followups/test1/calendar.ics?company=Siemens&role=Engineer&date=2026-12-22`);
  assert.equal(icsRes.status, 200);
  const icsText = await icsRes.text();
  assert.ok(icsText.includes('BEGIN:VCALENDAR') && icsText.includes('DTSTART;VALUE=DATE:20261222'));

  // Delete contact
  const delRes = await fetch(`${baseUrl}/api/recruiters/contacts/${encodeURIComponent(contactId)}`, { method: 'DELETE' });
  assert.equal(delRes.status, 200);
});

test('6. Luxon Timezone Follow-Up Cadence Math & 4-Mode Outreach Drafter (<=300 LinkedIn Cap)', async () => {
  const { computeFollowUpRadar } = require('../src/routes/recruiters');

  const radar = computeFollowUpRadar({
    timezone: 'Asia/Tokyo',
    nowIso: '2026-12-20T12:00:00+09:00',
    appliedJobs: [
      { id: 'j1', company: 'Sony', title: 'Systems Engineer', status: 'Applied', applied_at: '2026-12-10T09:00:00+09:00' }, // 10d ago -> Day-7 overdue (-3d)
      { id: 'j2', company: 'Rakuten', title: 'Data Analyst', status: 'Interview', updated_at: '2026-12-19T10:00:00+09:00' }, // 1d ago -> Day-1 thank-you due today
      { id: 'j3', company: 'OldCo', title: 'Analyst', status: 'Rejected', applied_at: '2026-12-01T09:00:00+09:00' } // terminal -> excluded
    ],
    contacts: [
      { id: 'c1', company: 'Toyota', contact_name: 'Kenji', status: 'contacted', followup_count: 2, last_contacted_at: '2026-12-01' } // capped at 2 -> excluded
    ]
  });

  assert.equal(radar.timezone, 'Asia/Tokyo');
  assert.equal(radar.items.length, 2, 'Terminal & capped items must be excluded');
  assert.equal(radar.items[0].company, 'Sony');
  assert.equal(radar.items[0].urgency, 'overdue');
  assert.equal(radar.items[1].company, 'Rakuten');
  assert.equal(radar.items[1].urgency, 'due_today');

  // Test all 4 outreach draft modes & strict <=300 char LinkedIn cap
  for (const mode of ['linkedin_connect', 'hiring_manager_email', 'referral_request', 'stage_followup']) {
    const res = await fetch(`${baseUrl}/api/recruiters/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode,
        company: 'Siemens Energy',
        role_title: 'Mechanical Design Engineer',
        contact_name: 'Hannah',
        stage: 'Interview'
      })
    });
    const d = await res.json();
    assert.equal(res.status, 200, `Mode ${mode} should succeed`);
    assert.equal(d.success, true);
    assert.ok(!/\[(?:Your Name|Company Name|Role|Hiring Manager)\]/i.test(d.body), `${mode} must have zero bracket placeholders`);
    if (mode === 'linkedin_connect') {
      assert.ok(d.body.length <= 300, `LinkedIn Connect exceeded 300 chars: ${d.body.length}`);
    } else {
      assert.ok(d.subject.length > 3, `${mode} should include a subject line`);
    }
  }
});

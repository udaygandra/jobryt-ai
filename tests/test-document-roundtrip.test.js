const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mammoth = require('mammoth');
const { buildFullDepthResumePdf } = require('../scripts/engine/generate-resume-pdf');
const { buildFullDepthResumeDocx } = require('../scripts/engine/generate-resume-docx');

async function extractPdfText(filePath) {
  const pdfPkg = require('pdf-parse');
  const fileBuf = fs.readFileSync(filePath);
  if (typeof pdfPkg === 'function') {
    const res = await pdfPkg(fileBuf);
    return res?.text || '';
  } else if (pdfPkg?.PDFParse) {
    const parser = new pdfPkg.PDFParse({ data: fileBuf });
    await parser.load();
    const res = await parser.getText();
    return res?.text || '';
  }
  return '';
}

test('Wave 5 Document Roundtrip - PDF and DOCX extract cleanly without character spacing fragmentation', async () => {
  const tmpDir = path.join(__dirname, 'tmp_roundtrip');
  await fs.promises.mkdir(tmpDir, { recursive: true });

  const profile = {
    name: 'Sarah Jenkins',
    profession: 'Registered Nurse',
    target_titles: ['Critical Care Registered Nurse'],
    contact: {
      email: 'sarah.jenkins@example.com',
      phone: '(415) 555-0142',
      status: 'US Citizen'
    },
    locations: ['San Francisco, CA'],
    skills: ['ACLS', 'BLS', 'Critical Care', 'Ventilator Management', 'IV Therapy', 'Epic EHR (proficient)'],
    skills_categorized: {
      'Clinical Care': ['ACLS', 'BLS', 'Critical Care', 'IV Therapy'],
      'Medical Technology': ['Ventilator Management', 'Epic EHR (proficient)']
    },
    experience: [
      {
        role: 'ICU Staff Nurse',
        role_descriptor: 'Intensive Care Unit',
        company: 'St. Francis Memorial Hospital',
        dates: '2021-01 - Present',
        bullets: [
          'Administered critical care treatment and managed ventilator protocols for 4 ICU patients per shift.',
          'Maintained zero medication errors across 1,200 patient-hours utilizing Epic EHR.'
        ]
      }
    ],
    education: [
      {
        degree: 'Bachelor of Science in Nursing',
        institution: 'University of California, San Francisco',
        dates: '2016 - 2020'
      }
    ],
    certifications: [
      'ACLS Provider (American Heart Association)',
      'BLS Provider (American Heart Association)'
    ]
  };

  const pdfPath = path.join(tmpDir, `test_roundtrip_${Date.now()}.pdf`);
  const docxPath = path.join(tmpDir, `test_roundtrip_${Date.now()}.docx`);

  const headlineKeywords = ['Critical Care', 'Ventilator Management'];
  const coreCompetencies = ['ACLS', 'BLS', 'Critical Care', 'Ventilator Management', 'IV Therapy', 'Epic EHR (proficient)'];
  const tailoredSummary = 'Registered Nurse with 5+ years of hands-on experience specializing in Intensive Care Unit patient triage, ventilator management, and clinical execution. Demonstrated history of administering critical care protocols, maintaining zero medication errors, and upholding rigorous standards across high-volume medical centers. Consistently applies evidence-based clinical methodologies to optimize patient outcomes and support multidisciplinary healthcare delivery.';

  // 1. Build PDF & DOCX
  await buildFullDepthResumePdf({
    profile,
    targetRole: 'Critical Care Registered Nurse',
    companyName: 'St. Jude Hospital',
    tailoredSummary,
    coreCompetencies,
    categorizedSkills: profile.skills_categorized,
    tailoredExperience: profile.experience,
    headlineKeywords,
    outputPath: pdfPath
  });

  await buildFullDepthResumeDocx({
    profile,
    targetRole: 'Critical Care Registered Nurse',
    companyName: 'St. Jude Hospital',
    tailoredSummary,
    coreCompetencies,
    categorizedSkills: profile.skills_categorized,
    tailoredExperience: profile.experience,
    headlineKeywords,
    outputPath: docxPath
  });

  assert.ok(fs.existsSync(pdfPath), 'PDF file must be generated');
  assert.ok(fs.existsSync(docxPath), 'DOCX file must be generated');

  // 2. Extract and Verify PDF Text
  const pdfText = await extractPdfText(pdfPath);
  assert.ok(pdfText && pdfText.length > 100, 'PDF text must be non-empty');

  // Candidate name should NOT be fragmented (e.g., "S A R A H   J E N K I N S")
  assert.ok(pdfText.includes('SARAH JENKINS') || pdfText.includes('Sarah Jenkins'), 'Candidate name must be extracted without character fragmentation');
  assert.ok(!pdfText.includes('S A R A H'), 'Candidate name must not have letter-spacing spaces between each glyph');

  // Header title & keywords
  assert.ok(pdfText.includes('Critical Care Registered Nurse'), 'Header role must appear in PDF');
  assert.ok(pdfText.includes('Critical Care'), 'Headline keyword must appear in PDF');

  // Skills & Bullets
  assert.ok(pdfText.includes('ACLS'), 'ACLS must appear in PDF');
  assert.ok(pdfText.includes('Ventilator Management'), 'Ventilator Management must appear in PDF');
  assert.ok(pdfText.includes('St. Francis Memorial Hospital'), 'Company must appear in PDF');
  assert.ok(pdfText.includes('medication errors'), 'Bullet text must appear in PDF');

  // 3. Extract and Verify DOCX Text
  const docxRes = await mammoth.extractRawText({ path: docxPath });
  const docxText = docxRes.value;

  assert.ok(docxText && docxText.length > 100, 'DOCX text must be non-empty');
  assert.ok(docxText.includes('SARAH JENKINS'), 'Candidate name must appear in DOCX');
  assert.ok(docxText.includes('Critical Care Registered Nurse'), 'Target role must appear in DOCX');
  assert.ok(docxText.includes('ACLS'), 'Skills must appear in DOCX');
  assert.ok(docxText.includes('St. Francis Memorial Hospital'), 'Company must appear in DOCX');
  assert.ok(docxText.includes('zero medication errors'), 'Bullet text must appear in DOCX');

  // Cleanup
  try {
    fs.unlinkSync(pdfPath);
    fs.unlinkSync(docxPath);
    fs.rmdirSync(tmpDir);
  } catch (_) {}
});

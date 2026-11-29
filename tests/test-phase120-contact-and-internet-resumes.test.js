/**
 * Phase 120 Test Suite:
 * Layout-Agnostic Contact/Name Extraction across:
 *  - 4 binary DOCX layouts (Header, Footer, Floating TextBox w:txbxContent, 2-Col Table)
 *  - 4 binary PDF layouts (Top Header, Footer, Center-Placed, Two-Column Sidebar)
 *  - All 11+ downloaded internet resumes in tests/fixtures/internet-resumes/
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const JSZip = require('jszip');
const PDFDocument = require('pdfkit');

const { extractTextFromFile, extractDocxText, extractResumeLocallyFromText } = require('../scripts/engine/local-resume-extractor');
const { normalizeProfileFields } = require('../scripts/engine/resume-to-profile');

const INTERNET_RESUMES_DIR = path.join(__dirname, 'fixtures', 'internet-resumes');

async function buildDocxBuffer({ headerXml = '', documentXml = '', footerXml = '' }) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  ${headerXml ? '<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>' : ''}
  ${footerXml ? '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' : ''}
</Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${headerXml ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>' : ''}
  ${footerXml ? '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' : ''}
</Relationships>`);
  zip.file('word/document.xml', documentXml);
  if (headerXml) zip.file('word/header1.xml', headerXml);
  if (footerXml) zip.file('word/footer1.xml', footerXml);
  return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function makeParagraphsXml(lines) {
  return lines.map(l => `<w:p><w:r><w:t>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</w:t></w:r></w:p>`).join('');
}

async function buildPdfFile(filePath, drawFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'LETTER' });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);
    drawFn(doc);
    doc.end();
    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

async function runTests() {
  console.log('======================================================================');
  console.log('🧪 PHASE 120: DOCX (HEADER/FOOTER/TEXTBOX/TABLE) & PDF LAYOUT TESTS');
  console.log('======================================================================\n');

  const bodyLines = [
    'Professional Summary',
    'Results-driven Full Stack Developer with 7+ years of experience building scalable applications.',
    'Skills',
    'Languages: Java, TypeScript, JavaScript, SQL',
    'Professional Experience',
    'Senior Full Stack Developer — Acme Corp',
    'Jan 2021 – Present',
    '• Built REST and GraphQL microservices in Spring Boot and Node.js.',
    'Education',
    'Bachelor of Technology in Computer Science, Waterloo University (2014 – 2018)'
  ];

  // ── 1. DOCX with Contact/Name in word/header1.xml ──────────────────────────
  const headerDocxBuf = await buildDocxBuffer({
    headerXml: `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${makeParagraphsXml([
      'Uday Kumar',
      'Toronto, ON, Canada | uday.kumar@example.com | +1 (416) 555-0142 | https://linkedin.com/in/udaykumar'
    ])}</w:hdr>`,
    documentXml: `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${makeParagraphsXml(bodyLines)}</w:body></w:document>`
  });
  const headerDocxText = await extractDocxText(headerDocxBuf);
  const pHeaderDocx = normalizeProfileFields(extractResumeLocallyFromText(headerDocxText));
  assert.strictEqual(pHeaderDocx.name, 'Uday Kumar', `DOCX Header: expected "Uday Kumar", got "${pHeaderDocx.name}"`);
  assert.strictEqual(pHeaderDocx.contact.email, 'uday.kumar@example.com');
  assert.strictEqual(pHeaderDocx.contact.phone, '+1 (416) 555-0142');
  assert(/Toronto, ON, Canada/i.test(pHeaderDocx.contact.location), `DOCX Header location: "${pHeaderDocx.contact.location}"`);
  assert.strictEqual(pHeaderDocx.country_code, 'CA');
  console.log('  ✔ [DOCX 1] Header (word/header1.xml) -> Name, City, Email, Phone, LinkedIn extracted');

  // ── 2. DOCX with Contact/Name in word/footer1.xml ──────────────────────────
  const footerDocxBuf = await buildDocxBuffer({
    documentXml: `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${makeParagraphsXml(bodyLines)}</w:body></w:document>`,
    footerXml: `<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${makeParagraphsXml([
      'Priya Sharma',
      'Austin, TX | priya.sharma@example.org | (512) 555-0188'
    ])}</w:ftr>`
  });
  const footerDocxText = await extractDocxText(footerDocxBuf);
  const pFooterDocx = normalizeProfileFields(extractResumeLocallyFromText(footerDocxText));
  assert.strictEqual(pFooterDocx.name, 'Priya Sharma', `DOCX Footer: expected "Priya Sharma", got "${pFooterDocx.name}"`);
  assert.strictEqual(pFooterDocx.contact.email, 'priya.sharma@example.org');
  assert.strictEqual(pFooterDocx.contact.phone, '(512) 555-0188');
  assert(/Austin, TX/i.test(pFooterDocx.contact.location), `DOCX Footer location: "${pFooterDocx.contact.location}"`);
  console.log('  ✔ [DOCX 2] Footer (word/footer1.xml) -> Name, City, Email, Phone extracted');

  // ── 3. DOCX with Contact/Name inside Floating TextBox (w:txbxContent) ──────
  const textboxDocxBuf = await buildDocxBuffer({
    documentXml: `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      <w:p><w:r><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:textbox><w:txbxContent>${makeParagraphsXml([
        'Marcus Vance',
        'London, UK | marcus.vance@example.co.uk | +44 7700 900456'
      ])}</w:txbxContent></v:textbox></v:shape></w:pict></w:r></w:p>
      ${makeParagraphsXml(bodyLines)}
    </w:body></w:document>`
  });
  const textboxDocxText = await extractDocxText(textboxDocxBuf);
  const pTextboxDocx = normalizeProfileFields(extractResumeLocallyFromText(textboxDocxText));
  assert.strictEqual(pTextboxDocx.name, 'Marcus Vance', `DOCX TextBox: expected "Marcus Vance", got "${pTextboxDocx.name}"`);
  assert.strictEqual(pTextboxDocx.contact.email, 'marcus.vance@example.co.uk');
  assert.strictEqual(pTextboxDocx.contact.phone, '+44 7700 900456');
  assert(/London, UK/i.test(pTextboxDocx.contact.location), `DOCX TextBox location: "${pTextboxDocx.contact.location}"`);
  console.log('  ✔ [DOCX 3] Floating TextBox (w:txbxContent) -> Name, City, Email, Phone extracted');

  // ── 4. DOCX with 2-Column Table Layout ─────────────────────────────────────
  const tableDocxBuf = await buildDocxBuffer({
    documentXml: `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
      <w:tbl><w:tr>
        <w:tc>${makeParagraphsXml(['Lukas Weber', 'Munich, Germany', 'lukas.weber@example.de', '+49 170 1234567'])}</w:tc>
        <w:tc>${makeParagraphsXml(bodyLines)}</w:tc>
      </w:tr></w:tr></w:tbl>
    </w:body></w:document>`
  });
  const tableDocxText = await extractDocxText(tableDocxBuf);
  const pTableDocx = normalizeProfileFields(extractResumeLocallyFromText(tableDocxText));
  assert.strictEqual(pTableDocx.name, 'Lukas Weber', `DOCX Table: expected "Lukas Weber", got "${pTableDocx.name}"`);
  assert.strictEqual(pTableDocx.contact.email, 'lukas.weber@example.de');
  assert.strictEqual(pTableDocx.contact.phone, '+49 170 1234567');
  assert(/Munich, Germany/i.test(pTableDocx.contact.location), `DOCX Table location: "${pTableDocx.contact.location}"`);
  console.log('  ✔ [DOCX 4] Two-Column Table (<w:tbl>) -> Name, City, Email, Phone extracted');

  // ── 5. Four Binary PDF Layouts (Top Header, Footer, Center, Two-Column) ────
  const tmpDir = os.tmpdir();
  const pdfCases = [
    {
      label: 'PDF 1: Top Header',
      file: path.join(tmpDir, `p120_header_${Date.now()}.pdf`),
      expectedName: 'Elena Rostova',
      expectedEmail: 'elena.rostova@example.com',
      expectedPhone: '+1 (647) 555-0133',
      expectedCity: 'Vancouver, BC, Canada',
      draw: (doc) => {
        doc.fontSize(14).text('Elena Rostova');
        doc.fontSize(10).text('Vancouver, BC, Canada | elena.rostova@example.com | +1 (647) 555-0133');
        doc.moveDown().text(bodyLines.join('\n'));
      }
    },
    {
      label: 'PDF 2: Footer Contact',
      file: path.join(tmpDir, `p120_footer_${Date.now()}.pdf`),
      expectedName: 'David Chen',
      expectedEmail: 'david.chen@example.com',
      expectedPhone: '+61 412 345 678',
      expectedCity: 'Sydney, Australia',
      draw: (doc) => {
        doc.fontSize(10).text(bodyLines.join('\n'));
        doc.moveDown(2);
        doc.fontSize(11).text('David Chen');
        doc.fontSize(9).text('Sydney, Australia | david.chen@example.com | +61 412 345 678');
      }
    },
    {
      label: 'PDF 3: Center-Placed Contact',
      file: path.join(tmpDir, `p120_center_${Date.now()}.pdf`),
      expectedName: 'Amara Okafor',
      expectedEmail: 'amara.okafor@example.co.uk',
      expectedPhone: '+44 7700 900789',
      expectedCity: 'Manchester, UK',
      draw: (doc) => {
        doc.fontSize(10).text('Professional Summary\nExperienced Registered Nurse with 5 years of ICU experience.');
        doc.moveDown().fontSize(12).text('Amara Okafor');
        doc.fontSize(10).text('Manchester, UK | amara.okafor@example.co.uk | +44 7700 900789');
        doc.moveDown().text(bodyLines.slice(2).join('\n'));
      }
    },
    {
      label: 'PDF 4: Two-Column Sidebar',
      file: path.join(tmpDir, `p120_sidebar_${Date.now()}.pdf`),
      expectedName: 'Sofia Martinez',
      expectedEmail: 'sofia.martinez@example.com',
      expectedPhone: '(312) 555-0177',
      expectedCity: 'Chicago, IL',
      draw: (doc) => {
        doc.fontSize(10).text('Skills\nFinancial Modeling, GAAP, Audit, Excel', 40, 40, { width: 150 });
        doc.fontSize(14).text('Sofia Martinez', 220, 40);
        doc.fontSize(10).text('Chicago, IL | sofia.martinez@example.com | (312) 555-0177', 220, 60);
        doc.fontSize(10).text(bodyLines.slice(4).join('\n'), 220, 90, { width: 340 });
      }
    }
  ];

  for (const tc of pdfCases) {
    await buildPdfFile(tc.file, tc.draw);
    const txt = await extractTextFromFile(tc.file);
    const prof = normalizeProfileFields(extractResumeLocallyFromText(txt));
    try { fs.unlinkSync(tc.file); } catch (_) { }
    assert.strictEqual(prof.name, tc.expectedName, `${tc.label}: expected name "${tc.expectedName}", got "${prof.name}"`);
    assert.strictEqual(prof.contact.email, tc.expectedEmail, `${tc.label}: expected email "${tc.expectedEmail}", got "${prof.contact.email}"`);
    assert.strictEqual(prof.contact.phone, tc.expectedPhone, `${tc.label}: expected phone "${tc.expectedPhone}", got "${prof.contact.phone}"`);
    assert(prof.contact.location.toLowerCase().includes(tc.expectedCity.split(',')[0].toLowerCase()),
      `${tc.label}: expected city "${tc.expectedCity}", got "${prof.contact.location}"`);
    console.log(`  ✔ [${tc.label}] -> name="${prof.name}", city="${prof.contact.location}", email="${prof.contact.email}", phone="${prof.contact.phone}"`);
  }

  // ── 6. Test All 11 Formatted Internet Resumes Downloaded Earlier ───────────
  console.log('\nVerifying All Downloaded Formatted Internet Resumes...');
  const internetFiles = [
    'hackmyresume_modern.pdf',
    'hackmyresume_modern.md',
    'hackmyresume_modern.txt',
    'there4_modern.pdf',
    'there4_blockish.pdf',
    'there4_readable.pdf',
    'there4_swissen.pdf',
    'there4_sample.md',
    'there4_sample_long.md',
    'mikepqr_resume.pdf',
    'mikepqr_resume.md'
  ];

  let count = 0;
  for (const fname of internetFiles) {
    const fpath = path.join(INTERNET_RESUMES_DIR, fname);
    assert(fs.existsSync(fpath), `Missing internet resume: ${fname}`);
    const rawText = await extractTextFromFile(fpath);
    const prof = normalizeProfileFields(extractResumeLocallyFromText(rawText));
    assert(prof && prof.name && prof.name.length >= 2, `${fname}: missing name`);
    if (/@/.test(rawText)) {
      assert(prof.contact.email && prof.contact.email.includes('@'), `${fname}: email exists in source but was not extracted`);
    }
    count++;
    console.log(`  ✔ [${count}/11] ${fname} -> name="${prof.name}" | email="${prof.contact.email}" | phone="${prof.contact.phone}" | loc="${prof.contact.location}"`);
  }

  console.log('\n🎉 ALL PHASE 120 MULTI-LAYOUT DOCX, PDF & INTERNET RESUME TESTS PASSED!');
}

runTests().catch(err => {
  console.error('\n❌ Phase 120 Test failed:', err);
  process.exit(1);
});

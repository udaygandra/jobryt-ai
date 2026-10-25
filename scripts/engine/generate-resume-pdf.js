const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

/**
 * Normalizes date ranges into ATS-standard MMM YYYY – MMM YYYY format
 */
function normalizeAtsDateRange(datesStr) {
  if (!datesStr || typeof datesStr !== 'string') return '';
  const trimmed = datesStr.trim();
  if (!trimmed) return '';

  const monthMap = {
    '01': 'Jan', '02': 'Feb', '03': 'Mar', '04': 'Apr', '05': 'May', '06': 'Jun',
    '07': 'Jul', '08': 'Aug', '09': 'Sep', '10': 'Oct', '11': 'Nov', '12': 'Dec',
    '1': 'Jan', '2': 'Feb', '3': 'Mar', '4': 'Apr', '5': 'May', '6': 'Jun',
    '7': 'Jul', '8': 'Aug', '9': 'Sep'
  };

  let normalized = trimmed.replace(/\b(\d{4})[-/.](\d{1,2})\b/g, (m, y, mo) => {
    const mon = monthMap[mo] || mo;
    return `${mon} ${y}`;
  });

  normalized = normalized.replace(/\b(\d{1,2})[-/.](\d{4})\b/g, (m, mo, y) => {
    const mon = monthMap[mo] || mo;
    return `${mon} ${y}`;
  });

  normalized = normalized.replace(/\s*(?:–|—|-|to)\s*/gi, ' – ');
  normalized = normalized.replace(/\b(?:present|current)\b/gi, 'Present');

  return normalized;
}

/**
 * Decomposes multi-sentence paragraph walls into crisp, discrete atomic bullet points.
 */
function atomizeExperienceBullets(bullets) {
  if (!bullets) return [];
  const rawList = Array.isArray(bullets) ? bullets : [bullets];
  const atomic = [];

  for (const item of rawList) {
    if (!item) continue;
    const text = typeof item === 'object' && item !== null ? (item.text || '') : String(item);
    const cleanText = text.replace(/^[\s•*·\-–—]+\s*/, '').trim();
    if (!cleanText) continue;

    if (cleanText.includes('\n')) {
      const subLines = cleanText.split('\n')
        .map(l => l.replace(/^[\s•*·\-–—]+\s*/, '').trim())
        .filter(Boolean);
      atomic.push(...atomizeExperienceBullets(subLines));
      continue;
    }

    if (cleanText.length > 160 && /\.\s+[A-Z]/.test(cleanText)) {
      const sentenceRe = new RegExp('(?<=[a-z0-9%)]\\.)\\s+(?=[A-Z])', 'g');
      const sentences = cleanText.split(sentenceRe)
        .map(s => s.replace(/^[\s•*·\-–—]+\s*/, '').trim())
        .filter(s => s.length > 15);

      if (sentences.length > 1) {
        atomic.push(...sentences);
        continue;
      }
    }

    atomic.push(cleanText);
  }

  return atomic;
}

/**
 * Parses skill groups from categorizedSkills or fallback flat array
 */
function parseSkillGroups(input, fallbackSkills = []) {
  const groups = {};

  const addItems = (label, list) => {
    if (!label || !Array.isArray(list) || list.length === 0) return;
    const cleanLabel = String(label).trim();
    if (cleanLabel === 'Confirmed Additions' || cleanLabel === 'Confirmed Competencies') return;
    const cleanList = list.map(s => typeof s === 'string' ? s.trim() : (s?.name || String(s))).filter(Boolean);
    if (cleanList.length > 0) {
      groups[cleanLabel] = (groups[cleanLabel] || []).concat(cleanList);
    }
  };

  if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === 'string') {
        addItems('Core Competencies', [item]);
      } else if (item && typeof item === 'object') {
        const label = item.category || item.name || item.group || item.title || 'Core Competencies';
        const list = Array.isArray(item.items) ? item.items : (Array.isArray(item.skills) ? item.skills : []);
        addItems(label, list);
      }
    }
  } else if (input && typeof input === 'object') {
    for (const [key, val] of Object.entries(input)) {
      if (Array.isArray(val)) {
        addItems(key, val);
      } else if (typeof val === 'string') {
        addItems(key, [val]);
      } else if (val && typeof val === 'object') {
        const label = val.category || val.name || key;
        const list = Array.isArray(val.items) ? val.items : (Array.isArray(val.skills) ? val.skills : []);
        addItems(label, list);
      }
    }
  }

  if (Object.keys(groups).length === 0 && Array.isArray(fallbackSkills) && fallbackSkills.length > 0) {
    addItems('Core Competencies & Technical Skills', fallbackSkills);
  }

  return groups;
}

/**
 * Builds the PDF document into a buffer and returns { buffer, pageCount }
 */
function renderPdfBuffer({
  profile,
  targetRole,
  companyName,
  tailoredSummary,
  coreCompetencies = [],
  categorizedSkills,
  tailoredExperience,
  headlineKeywords = [],
  compact = false
}) {
  return new Promise((resolve, reject) => {
    const margins = compact
      ? { top: 28, bottom: 28, left: 28, right: 28 }
      : { top: 36, bottom: 36, left: 36, right: 36 };

    const doc = new PDFDocument({
      size: 'LETTER',
      margins,
      bufferPages: true,
      autoFirstPage: true
    });

    const buffers = [];
    doc.on('data', b => buffers.push(b));
    doc.on('end', () => {
      resolve({ buffer: Buffer.concat(buffers), pageCount: doc.bufferedPageRange().count });
    });
    doc.on('error', reject);

    const primaryColor = '#111827';
    const darkColor = '#1f2937';
    const grayColor = '#4b5563';
    const lightBorder = '#cbd5e1';

    function checkPageBreak(neededSpace = 50) {
      if (doc.y + neededSpace > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
      }
    }

    // 1. HEADER
    const candidateName = profile.name || 'Candidate';
    doc.font('Helvetica-Bold')
       .fontSize(compact ? 18 : 20)
       .fillColor(darkColor)
       .text(candidateName.toUpperCase(), { align: 'center' });

    const candidateProfession = (targetRole && targetRole !== 'Target Role')
      ? targetRole
      : ((profile.target_titles && profile.target_titles[0]) || profile.profession || 'Professional');

    let headerTitle = candidateProfession;
    if (Array.isArray(headlineKeywords) && headlineKeywords.length > 0) {
      const kws = headlineKeywords.slice(0, 3).map(k => String(k).trim()).filter(Boolean);
      if (kws.length === 1) headerTitle += ` | ${kws[0]}`;
      else if (kws.length === 2) headerTitle += ` | ${kws[0]} & ${kws[1]}`;
      else if (kws.length >= 3) headerTitle += ` | ${kws[0]}, ${kws[1]} & ${kws[2]}`;
    }

    doc.font('Helvetica-Bold')
       .fontSize(compact ? 9.5 : 10)
       .fillColor(primaryColor)
       .moveDown(0.12)
       .text(headerTitle, { align: 'center' });

    // Contact Information
    const contact = profile.contact || {};
    const contactParts = [];
    if (contact.email) contactParts.push(contact.email);
    if (contact.phone) contactParts.push(contact.phone);
    if (profile.locations && profile.locations.length > 0) contactParts.push(profile.locations[0]);
    if (contact.status) contactParts.push(contact.status);

    doc.font('Helvetica')
       .fontSize(compact ? 8 : 8.5)
       .fillColor(grayColor)
       .moveDown(compact ? 0.2 : 0.25)
       .text(contactParts.join('   |   '), { align: 'center' });

    doc.moveDown(compact ? 0.3 : 0.4);

    function addSectionHeader(title) {
      checkPageBreak(compact ? 32 : 40);
      doc.moveDown(compact ? 0.25 : 0.35);
      doc.font('Helvetica-Bold')
         .fontSize(compact ? 9.5 : 10)
         .fillColor(primaryColor)
         .text(title.toUpperCase());

      const y = doc.y + 2;
      doc.strokeColor(lightBorder)
         .lineWidth(0.75)
         .moveTo(doc.page.margins.left, y)
         .lineTo(doc.page.width - doc.page.margins.right, y)
         .stroke();
      doc.moveDown(compact ? 0.22 : 0.3);
    }

    // 2. PROFESSIONAL SUMMARY
    addSectionHeader('Professional Summary');
    const summaryText = tailoredSummary || profile.summary || '';
    doc.font('Helvetica')
       .fontSize(compact ? 8.5 : 9)
       .fillColor(darkColor)
       .text(summaryText, { lineGap: compact ? 1.2 : 2, align: 'justify' });

    // 3. CORE COMPETENCIES & SKILLS
    addSectionHeader('Core Competencies & Skills');

    const skillGroups = parseSkillGroups(categorizedSkills || profile.skills_categorized, profile.skills);

    for (const [groupLabel, skills] of Object.entries(skillGroups)) {
      checkPageBreak(compact ? 15 : 18);
      const uniqueSkills = [...new Set(skills)];
      const skillList = uniqueSkills.join(', ');
      doc.font('Helvetica-Bold')
         .fontSize(compact ? 8 : 8.5)
         .fillColor(darkColor)
         .text(`${groupLabel}: `, { continued: true })
         .font('Helvetica')
         .fillColor(grayColor)
         .text(skillList, { lineGap: compact ? 1.0 : 1.5 });
    }

    // 4. PROFESSIONAL EXPERIENCE
    addSectionHeader('Professional Experience');
    const experiences = (Array.isArray(tailoredExperience) && tailoredExperience.length > 0)
      ? tailoredExperience
      : (profile.experience || []);

    experiences.forEach((exp, expIdx) => {
      checkPageBreak(compact ? 40 : 50);
      if (expIdx > 0) doc.moveDown(compact ? 0.22 : 0.3);

      const origExp = (profile.experience && profile.experience[expIdx]) || {};
      const verifiedRole = exp.role || origExp.role || 'Role';
      const roleDescriptor = exp.role_descriptor || origExp.role_descriptor || null;
      const verifiedCompany = exp.company || origExp.company || 'Company';
      const verifiedDates = normalizeAtsDateRange(origExp.dates || exp.dates || '');

      const roleDisplay = roleDescriptor ? `${verifiedRole} — ${roleDescriptor}` : verifiedRole;

      doc.font('Helvetica-Bold')
         .fontSize(compact ? 9 : 9.5)
         .fillColor(darkColor)
         .text(roleDisplay, { continued: true })
         .font('Helvetica-Bold')
         .fillColor(primaryColor)
         .text(` — ${verifiedCompany}`, { continued: true })
         .font('Helvetica')
         .fillColor(grayColor)
         .text(verifiedDates ? `   |   ${verifiedDates}` : '', { align: 'right' });

      doc.moveDown(compact ? 0.1 : 0.15);

      const bullets = atomizeExperienceBullets(exp.bullets || []);
      for (const bullet of bullets) {
        const rawBullet = typeof bullet === 'object' && bullet !== null ? (bullet.text || '') : String(bullet || '');
        const cleanBullet = rawBullet.replace(/\*\*(.*?)\*\*/g, '$1').trim();
        if (!cleanBullet) continue;
        doc.font('Helvetica')
           .fontSize(compact ? 8 : 8.5)
           .fillColor(darkColor)
           .text('•  ', { indent: 6, continued: true })
           .text(cleanBullet, { lineGap: compact ? 1.0 : 1.5, indent: 6, align: 'left' });
        doc.moveDown(compact ? 0.05 : 0.08);
      }
    });

    // 5. KEY PROJECTS
    const projects = Array.isArray(profile.projects) ? profile.projects : [];
    if (projects.length > 0) {
      addSectionHeader('Key Projects');
      projects.forEach((proj, pIdx) => {
        checkPageBreak(compact ? 24 : 30);
        if (pIdx > 0) doc.moveDown(compact ? 0.15 : 0.2);
        const pName = proj.name || proj.title || 'Project';
        const pTech = Array.isArray(proj.technologies) ? proj.technologies.join(', ') : (proj.technologies || '');
        doc.font('Helvetica-Bold')
           .fontSize(compact ? 8.5 : 9)
           .fillColor(darkColor)
           .text(pName, { continued: Boolean(pTech) });
        if (pTech) {
          doc.font('Helvetica')
             .fontSize(compact ? 7.5 : 8)
             .fillColor(primaryColor)
             .text(`  |  ${pTech}`);
        }
        if (proj.description) {
          doc.moveDown(compact ? 0.05 : 0.08);
          doc.font('Helvetica')
             .fontSize(compact ? 8 : 8.5)
             .fillColor(darkColor)
             .text(proj.description.replace(/\n/g, ' '), { lineGap: compact ? 1.0 : 1.2 });
        }
      });
    }

    // 6. EDUCATION & CERTIFICATIONS
    addSectionHeader('Education & Certifications');
    const education = Array.isArray(profile.education) ? profile.education : [];
    for (const edu of education) {
      checkPageBreak(compact ? 15 : 18);
      doc.font('Helvetica-Bold')
         .fontSize(compact ? 8.5 : 9)
         .fillColor(darkColor)
         .text(edu.degree || 'Degree', { continued: true })
         .font('Helvetica')
         .fillColor(grayColor)
         .text(` — ${edu.institution || ''} (${edu.dates || ''})`);
    }

    const rawCerts = Array.isArray(profile.certifications) ? profile.certifications : [];
    const certs = rawCerts.map(c => {
      if (typeof c === 'string') return c;
      if (c && typeof c === 'object') {
        const name = c.name || c.title || '';
        const issuer = c.issuer || c.organization || '';
        const date = c.date || c.year || '';
        return `${name}${issuer ? ' — ' + issuer : ''}${date ? ' (' + date + ')' : ''}`.trim();
      }
      return String(c);
    }).filter(Boolean);
    if (certs.length > 0) {
      checkPageBreak(compact ? 15 : 18);
      doc.moveDown(compact ? 0.1 : 0.15);
      doc.font('Helvetica-Bold')
         .fontSize(compact ? 8 : 8.5)
         .fillColor(darkColor)
         .text('Certifications: ', { continued: true })
         .font('Helvetica')
         .fillColor(grayColor)
         .text(certs.join('   •   '));
    }

    // Add page numbers
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const oldBottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.font('Helvetica')
         .fontSize(7.5)
         .fillColor('#94a3b8')
         .text(
           `${candidateName}  —  Tailored Resume (${candidateProfession})  |  Page ${i + 1} of ${range.count}`,
           doc.page.margins.left,
           doc.page.height - 20,
           { align: 'center', width: doc.page.width - (doc.page.margins.left * 2), lineBreak: false }
         );
      doc.page.margins.bottom = oldBottom;
    }

    doc.end();
  });
}

/**
 * Main export: builds PDF with dynamic 2-page ceiling compaction
 */
async function buildFullDepthResumePdf(args) {
  const { outputPath } = args;

  // First pass: standard layout
  let result = await renderPdfBuffer({ ...args, compact: false });

  // If standard layout spills past 2 pages, re-render with compact layout
  if (result.pageCount > 2) {
    const compactResult = await renderPdfBuffer({ ...args, compact: true });
    result = compactResult;
  }

  // Write final buffer to output path
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.promises.writeFile(outputPath, result.buffer);
  return outputPath;
}

module.exports = { buildFullDepthResumePdf, normalizeAtsDateRange, parseSkillGroups };


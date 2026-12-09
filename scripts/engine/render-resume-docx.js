/**
 * scripts/engine/render-resume-docx.js — ATS-Optimized Word (.docx) Document Generator
 *
 * Implements industry-standard single-column ATS resume formatting using the `docx` library.
 * Features:
 * - Table-less single column flow (100% ATS parser compliant).
 * - Standard headers: Professional Summary, Core Competencies, Work Experience, Education, Certifications.
 * - Standard margins (0.6 in / 864 twips) and clean line spacing.
 * - Strict preservation of contact literals and verified facts.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  Document,
  Packer,
  Paragraph,
  TextRun: RawTextRun,
  HeadingLevel,
  AlignmentType,
  BorderStyle
} = require('docx');

function cleanXmlText(val) {
  return String(val == null ? '' : val).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '');
}

class TextRun extends RawTextRun {
  constructor(options) {
    if (typeof options === 'string') {
      super(cleanXmlText(options));
    } else if (options && typeof options === 'object') {
      super({ ...options, text: options.text !== undefined ? cleanXmlText(options.text) : options.text });
    } else {
      super(options);
    }
  }
}
const {
  resolveLocaleConfig,
  filterPersonalDetails,
  formatWorkAuthorization
} = require('../core/locale-config');

/**
 * Universal international education entry normalizer:
 * 1. Inserts clean space before parenthetical degree abbreviations ("Bachelor of Technology(B.Tech)" -> "Bachelor of Technology (B.Tech)").
 * 2. Splits concatenated degree + institution strings when institution is empty so only the degree/discipline is bolded.
 */
function normalizeEducationEntry(edu = {}) {
  let degree = String(edu.degree || edu.credential || 'Degree')
    .replace(/([A-Za-z])(\([A-Za-z.\s]{2,20}\))/g, '$1 $2')
    .replace(/\s{2,}/g, ' ')
    .trim();
  let institution = String(edu.institution || edu.school || edu.university || '').trim();
  const field = String(edu.field || edu.major || edu.discipline || '').trim();
  const dates = String(edu.dates || edu.date_range || edu.year || '').trim();
  const gpa = String(edu.gpa || edu.honors || '').trim();

  if (!institution && degree) {
    // Detect where a degree title ends and an institution name begins
    const splitMatch = degree.match(/^((?:Bachelor|Master|Doctor|Ph\.?D|B\.?S\.?|M\.?S\.?|B\.?Tech|M\.?Tech|B\.?E\.?|M\.?E\.?|B\.?A\.?|M\.?A\.?|B\.?B\.?A|M\.?B\.?A|B\.?Sc|M\.?Sc|B\.?Com|LL\.?B\.?|LL\.?M\.?|Associate|Diploma|Post-Secondary)[^,\n]*?(?:\([A-Za-z.\s]{2,15}\))?(?:\s+in\s+[A-Za-z\s&]+?)?)\s+(?=(?:[A-Z][A-Za-z&.'\s-]*?\s+)?\b(?:University|Institute|College|School|Polytechnic|Academy|Universität|Université|Universidad|Universidade|Hochschule|Conservatory|Seminary|Faculty)\b)(.+)$/i);
    if (splitMatch) {
      degree = splitMatch[1].replace(/[,—–\-\s]+$/, '').trim();
      institution = splitMatch[2].replace(/\.\s*$/, '').trim();
    }
  }

  if (field && !degree.toLowerCase().includes(field.toLowerCase())) {
    degree = `${degree} in ${field}`;
  }

  return { degree, institution, dates, gpa };
}

/**
 * Creates a clean section heading for ATS parsers.
 */
function createSectionHeading(title) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 200, after: 80 },
    border: {
      bottom: {
        color: 'CCCCCC',
        space: 2,
        value: BorderStyle.SINGLE,
        size: 6
      }
    },
    children: [
      new TextRun({
        text: title.toUpperCase(),
        bold: true,
        size: 21, // ~10.5pt
        font: 'Calibri',
        color: '1A56A0'
      })
    ]
  });
}

/**
 * Builds an ATS-compliant Word resume document.
 *
 * @param {object} params
 * @param {object} params.profile - Master profile
 * @param {string} params.targetRole - Tailored target role headline
 * @param {string} params.tailoredSummary - Tailored executive summary
 * @param {Array<object>} params.categorizedSkills - Categorized skills array
 * @param {Array<object>} params.tailoredExperience - Tailored work experience
 * @param {string} params.outputPath - Output .docx file path
 * @returns {Promise<string>} Output path
 */
async function renderResumeDocx({
  profile,
  targetRole,
  tailoredSummary,
  categorizedSkills,
  tailoredExperience,
  outputPath,
  pageFormat,
  localeConfig,
  jdMetadata = {}
}) {
  if (!profile) throw new Error('Profile is required for DOCX resume rendering');
  if (!outputPath) throw new Error('outputPath is required');

  const locale = localeConfig || resolveLocaleConfig(jdMetadata, profile, { pageFormat });
  const resolvedPageFormat = String(pageFormat || locale.pageSize || 'LETTER').toUpperCase() === 'A4' ? 'A4' : 'LETTER';
  const sectionNames = locale.sectionNames || {};
  const children = [];

  // 1. Candidate Name (Header)
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [
        new TextRun({
          text: (profile.name || 'Candidate').toUpperCase(),
          bold: true,
          size: 32, // 16pt
          font: 'Calibri',
          color: '111827'
        })
      ]
    })
  );

  // 2. Contact Information Line (work auth & personal details strictly gated by locale config)
  const contactParts = [];
  if (profile.contact) {
    if (profile.contact.location) contactParts.push(profile.contact.location);
    if (profile.contact.phone) contactParts.push(profile.contact.phone);
    if (profile.contact.email) contactParts.push(profile.contact.email);
    if (profile.contact.linkedin) contactParts.push(profile.contact.linkedin);
    if (profile.contact.portfolio) contactParts.push(profile.contact.portfolio);
    if (profile.contact.github) contactParts.push(profile.contact.github);
  }
  const workAuth = formatWorkAuthorization(profile, locale, jdMetadata);
  if (workAuth && !contactParts.some(p => p.toLowerCase().includes(workAuth.toLowerCase()))) {
    contactParts.push(workAuth);
  }
  const allowedPersonal = filterPersonalDetails(profile, locale);
  for (const [k, v] of Object.entries(allowedPersonal)) {
    if (k !== 'photo' && v) contactParts.push(`${k}: ${v}`);
  }
  if (contactParts.length === 0 && profile.email) contactParts.push(profile.email);

  if (contactParts.length > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: contactParts.join('  |  '),
            size: 19, // ~9.5pt
            font: 'Calibri',
            color: '4B5563'
          })
        ]
      })
    );
  }

  // 3. Target Role Headline
  const headline = targetRole || profile.title || 'Professional';
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: headline,
          bold: true,
          size: 23, // ~11.5pt
          font: 'Calibri',
          color: '1A56A0'
        })
      ]
    })
  );

  // 4. Professional Summary
  if (tailoredSummary && tailoredSummary.trim()) {
    children.push(createSectionHeading(sectionNames.summary || 'Professional Summary'));
    children.push(
      new Paragraph({
        spacing: { after: 120, line: 260 },
        children: [
          new TextRun({
            text: tailoredSummary.trim(),
            size: 20, // 10pt
            font: 'Calibri',
            color: '1F2937'
          })
        ]
      })
    );
  }

  // 5. Core Competencies / Skills (strictly omit heading if no non-empty skills exist)
  const rawSkillsToRender = Array.isArray(categorizedSkills) && categorizedSkills.length > 0
    ? categorizedSkills
    : (Array.isArray(profile.skills_categorized) ? profile.skills_categorized : []);

  const skillsToRender = rawSkillsToRender
    .map(cat => {
      const items = (cat.skills || cat.items || []).map(s => (typeof s === 'string' ? s : (s?.name || '')).trim()).filter(Boolean);
      return items.length > 0 ? { category: cat.category || 'Technical Skills', items } : null;
    })
    .filter(Boolean);

  if (skillsToRender.length > 0) {
    children.push(createSectionHeading(sectionNames.skills || 'Core Competencies'));
    for (const cat of skillsToRender) {
      children.push(
        new Paragraph({
          spacing: { after: 60, line: 240 },
          children: [
            new TextRun({
              text: `${cat.category}: `,
              bold: true,
              size: 20,
              font: 'Calibri',
              color: '111827'
            }),
            new TextRun({
              text: cat.items.join(', '),
              size: 20,
              font: 'Calibri',
              color: '374151'
            })
          ]
        })
      );
    }
  }

  // 6. Professional Experience (strictly omit heading if empty)
  const rawExpToRender = Array.isArray(tailoredExperience) && tailoredExperience.length > 0
    ? tailoredExperience
    : (Array.isArray(profile.experience) ? profile.experience : []);
  const expToRender = rawExpToRender.filter(exp =>
    exp && ((exp.title || exp.role || '').trim() || (exp.company || exp.organization || '').trim() || (Array.isArray(exp.bullets) && exp.bullets.some(b => String(b || '').trim().length >= 10)))
  );

  if (expToRender.length > 0) {
    children.push(createSectionHeading(sectionNames.experience || 'Work Experience'));

    for (const exp of expToRender) {
      const roleTitle = exp.title || 'Role';
      const company = exp.company || exp.organization || 'Organization';
      const dates = exp.dates || exp.date_range || `${exp.start_date || ''} - ${exp.end_date || ''}`.trim();
      const location = exp.location || '';

      // Title & Company Line
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 40 },
          children: [
            new TextRun({
              text: roleTitle,
              bold: true,
              size: 21,
              font: 'Calibri',
              color: '111827'
            }),
            new TextRun({
              text: `  |  ${company}`,
              italics: true,
              size: 20,
              font: 'Calibri',
              color: '374151'
            }),
            new TextRun({
              text: dates ? `  |  ${dates}` : '',
              size: 19,
              font: 'Calibri',
              color: '6B7280'
            }),
            new TextRun({
              text: location ? ` (${location})` : '',
              size: 19,
              font: 'Calibri',
              color: '6B7280'
            })
          ]
        })
      );

      // Experience Bullets
      const bullets = Array.isArray(exp.bullets) ? exp.bullets : [];
      for (const b of bullets) {
        if (!b || typeof b !== 'string' || b.trim().length < 10) continue;
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 50, line: 240 },
            children: [
              new TextRun({
                text: b.trim(),
                size: 20, // 10pt
                font: 'Calibri',
                color: '1F2937'
              })
            ]
          })
        );
      }
    }
  }

  // 7. Projects & Initiatives (strictly omit heading if empty)
  const validProjects = (Array.isArray(profile.projects) ? profile.projects : [])
    .filter(p => p && ((p.name || p.title || '').trim() || (p.description || '').trim()));
  if (validProjects.length > 0) {
    children.push(createSectionHeading(sectionNames.projects || 'Projects & Initiatives'));
    for (const proj of validProjects) {
      const pName = (proj.name || proj.title || '').trim();
      const pTech = Array.isArray(proj.technologies) && proj.technologies.length > 0 ? ` (${proj.technologies.join(', ')})` : '';
      const pDesc = (proj.description || '').trim();
      if (pName) {
        children.push(
          new Paragraph({
            spacing: { before: 60, after: pDesc ? 20 : 40 },
            children: [
              new TextRun({ text: pName, bold: true, size: 20, font: 'Calibri', color: '111827' }),
              ...(pTech ? [new TextRun({ text: pTech, size: 19, font: 'Calibri', color: '6B7280' })] : [])
            ]
          })
        );
      }
      if (pDesc) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 40, line: 240 },
            children: [new TextRun({ text: pDesc, size: 20, font: 'Calibri', color: '1F2937' })]
          })
        );
      }
    }
  }

  // 8. Education (strictly omit heading if empty)
  const validEducation = (Array.isArray(profile.education) ? profile.education : [])
    .filter(rawEdu => typeof rawEdu === 'string' ? rawEdu.trim().length > 0 : (rawEdu && ((rawEdu.degree || rawEdu.title || '').trim() || (rawEdu.institution || rawEdu.school || '').trim())))
    .map(normalizeEducationEntry)
    .filter(e => (e.degree || '').trim() || (e.institution || '').trim());
  if (validEducation.length > 0) {
    children.push(createSectionHeading(sectionNames.education || 'Education'));
    for (const { degree, institution, dates, gpa } of validEducation) {

      children.push(
        new Paragraph({
          spacing: { before: 60, after: 40 },
          children: [
            new TextRun({
              text: degree,
              bold: true,
              size: 20,
              font: 'Calibri',
              color: '111827'
            }),
            new TextRun({
              text: institution ? ` — ${institution}` : '',
              size: 20,
              font: 'Calibri',
              color: '374151'
            }),
            new TextRun({
              text: dates ? ` (${dates})` : '',
              size: 19,
              font: 'Calibri',
              color: '6B7280'
            }),
            new TextRun({
              text: gpa ? ` [${gpa}]` : '',
              size: 19,
              font: 'Calibri',
              color: '4B5563'
            })
          ]
        })
      );
    }
  }

  // 9. Certifications (strictly omit heading if empty)
  const validCerts = (Array.isArray(profile.certifications) ? profile.certifications : [])
    .map(cert => ({
      name: (typeof cert === 'string' ? cert : (cert?.name || cert?.title || '')).trim(),
      issuer: (typeof cert === 'object' && cert?.issuer) ? cert.issuer.trim() : ''
    }))
    .filter(c => c.name);
  if (validCerts.length > 0) {
    children.push(createSectionHeading(sectionNames.certifications || 'Certifications & Credentials'));
    for (const cert of validCerts) {
      const issuer = cert.issuer ? ` (${cert.issuer})` : '';
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: `${cert.name}${issuer}`,
              size: 20,
              font: 'Calibri',
              color: '1F2937'
            })
          ]
        })
      );
    }
  }

  // 10. Custom Sections (strictly omit heading if empty)
  const validCustomSections = (Array.isArray(profile.custom_sections) ? profile.custom_sections : [])
    .map(sec => ({
      heading: (sec?.heading || sec?.title || '').trim(),
      items: Array.isArray(sec?.items) ? sec.items.map(i => String(i || '').trim()).filter(Boolean) : []
    }))
    .filter(sec => sec.heading && sec.items.length > 0);

  for (const sec of validCustomSections) {
    children.push(createSectionHeading(sec.heading));
    for (const itemText of sec.items) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 40, line: 240 },
          children: [
            new TextRun({
              text: itemText,
              size: 20,
              font: 'Calibri',
              color: '1F2937'
            })
          ]
        })
      );
    }
  }

  // Build and write Document
  const isA4 = resolvedPageFormat === 'A4';
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: isA4
              ? { width: 11906, height: 16838 } // A4 (210mm x 297mm)
              : { width: 12240, height: 15840 }, // US Letter (8.5in x 11in)
            margin: {
              top: 864, // 0.6 in
              right: 864,
              bottom: 864,
              left: 864
            }
          }
        },
        children
      }
    ]
  });

  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(outputPath, buffer);
  return outputPath;
}

module.exports = {
  renderResumeDocx,
  normalizeEducationEntry
};

const { Document, Packer, Paragraph, TextRun, AlignmentType, BorderStyle } = require('docx');
const fs = require('fs');
const path = require('path');

/**
 * Normalizes date ranges into ATS-standard MMM YYYY – MMM YYYY format
 * e.g. "Sep 2025 – Present", "2024-01 - 2025-08" -> "Jan 2024 – Aug 2025"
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

  // Replace YYYY-MM with Mon YYYY
  let normalized = trimmed.replace(/\b(\d{4})[-/.](\d{1,2})\b/g, (m, y, mo) => {
    const mon = monthMap[mo] || mo;
    return `${mon} ${y}`;
  });

  // Replace MM/YYYY with Mon YYYY
  normalized = normalized.replace(/\b(\d{1,2})[-/.](\d{4})\b/g, (m, mo, y) => {
    const mon = monthMap[mo] || mo;
    return `${mon} ${y}`;
  });

  // Standardize separator to " – "
  normalized = normalized.replace(/\s*(?:–|—|-|to)\s*/gi, ' – ');
  // Ensure "Present" or "Current" capitalized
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
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    return Object.entries(input)
      .filter(([label, list]) => label !== 'Confirmed Additions' && label !== 'Confirmed Competencies' && Array.isArray(list) && list.length > 0)
      .map(([label, list]) => ({
        label,
        skills: list.map(s => String(s).trim()).filter(Boolean)
      }));
  }

  const rawList = Array.isArray(fallbackSkills) ? fallbackSkills : [];
  if (rawList.length === 0) return [];

  return [
    { label: 'Core Competencies', skills: rawList.slice(0, 15) },
    { label: 'Tools & Technologies', skills: rawList.slice(15) }
  ].filter(g => g.skills.length > 0);
}

/**
 * Builds an ATS-optimized, single-column Word (.docx) resume
 */
async function buildFullDepthResumeDocx({
  profile = {},
  targetRole = '',
  companyName = '',
  tailoredSummary = '',
  categorizedSkills = null,
  coreCompetencies = [],
  tailoredExperience = [],
  headlineKeywords = [],
  outputPath
}) {
  const candidateName = (profile.name || 'Candidate').toUpperCase();
  const rawRole = (targetRole && targetRole !== 'Target Role')
    ? targetRole
    : ((profile.target_titles && profile.target_titles[0]) || profile.profession || 'Professional');

  let candidateRole = rawRole;
  if (Array.isArray(headlineKeywords) && headlineKeywords.length > 0) {
    const kws = headlineKeywords.slice(0, 3).map(k => String(k).trim()).filter(Boolean);
    if (kws.length === 1) candidateRole += ` | ${kws[0]}`;
    else if (kws.length === 2) candidateRole += ` | ${kws[0]} & ${kws[1]}`;
    else if (kws.length >= 3) candidateRole += ` | ${kws[0]}, ${kws[1]} & ${kws[2]}`;
  }

  // Contact line
  const contact = profile.contact || {};
  const contactParts = [];
  if (contact.email) contactParts.push(contact.email);
  if (contact.phone) contactParts.push(contact.phone);
  if (profile.locations && profile.locations.length > 0) contactParts.push(profile.locations[0]);
  if (contact.status) contactParts.push(contact.status);
  const contactLine = contactParts.join('   |   ');

  // Helper for section header paragraphs
  function createSectionHeader(title) {
    return new Paragraph({
      spacing: { before: 200, after: 80 },
      border: {
        bottom: {
          color: '94A3B8',
          space: 2,
          style: BorderStyle.SINGLE,
          size: 6
        }
      },
      children: [
        new TextRun({
          text: title.toUpperCase(),
          bold: true,
          size: 20, // 10pt
          color: '0F172A',
          font: 'Calibri'
        })
      ]
    });
  }

  const paragraphs = [];

  // 1. HEADER (Candidate Name, Target Role, Contact Info)
  paragraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 40 },
      children: [
        new TextRun({
          text: candidateName,
          bold: true,
          size: 32, // 16pt
          color: '0F172A',
          font: 'Calibri'
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 40 },
      children: [
        new TextRun({
          text: candidateRole,
          bold: true,
          size: 22, // 11pt
          color: '1E293B',
          font: 'Calibri'
        })
      ]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 140 },
      children: [
        new TextRun({
          text: contactLine,
          size: 18, // 9pt
          color: '475569',
          font: 'Calibri'
        })
      ]
    })
  );

  // 2. PROFESSIONAL SUMMARY
  const summaryText = tailoredSummary || profile.summary || '';
  if (summaryText) {
    paragraphs.push(createSectionHeader('Professional Summary'));
    paragraphs.push(
      new Paragraph({
        spacing: { before: 60, after: 120 },
        alignment: AlignmentType.LEFT,
        children: [
          new TextRun({
            text: summaryText,
            size: 19, // 9.5pt
            color: '1E293B',
            font: 'Calibri'
          })
        ]
      })
    );
  }

  // 3. CORE COMPETENCIES & SKILLS
  const skillGroups = parseSkillGroups(categorizedSkills, profile.skills || []);
  if (skillGroups.length > 0) {
    paragraphs.push(createSectionHeader('Core Competencies & Skills'));

    skillGroups.forEach(group => {
      paragraphs.push(
        new Paragraph({
          spacing: { before: 40, after: 60 },
          children: [
            new TextRun({
              text: `${group.label}: `,
              bold: true,
              size: 19, // 9.5pt
              color: '0F172A',
              font: 'Calibri'
            }),
            new TextRun({
              text: group.skills.join(', '),
              size: 18, // 9pt
              color: '334155',
              font: 'Calibri'
            })
          ]
        })
      );
    });
  }

  // 4. PROFESSIONAL EXPERIENCE
  const experiences = (Array.isArray(tailoredExperience) && tailoredExperience.length > 0)
    ? tailoredExperience
    : (profile.experience || []);

  if (experiences.length > 0) {
    paragraphs.push(createSectionHeader('Professional Experience'));

    experiences.forEach((exp, expIdx) => {
      const origExp = (profile.experience && profile.experience[expIdx]) || {};
      const verifiedRole = exp.role || origExp.role || 'Role';
      const roleDescriptor = exp.role_descriptor || origExp.role_descriptor || null;
      const verifiedCompany = exp.company || origExp.company || 'Company';
      const rawDates = origExp.dates || exp.dates || '';
      const verifiedDates = normalizeAtsDateRange(rawDates);

      const roleDisplay = roleDescriptor ? `${verifiedRole} — ${roleDescriptor}` : verifiedRole;

      // Role, Company, Dates Header line
      paragraphs.push(
        new Paragraph({
          spacing: { before: expIdx === 0 ? 60 : 140, after: 40 },
          children: [
            new TextRun({
              text: roleDisplay,
              bold: true,
              size: 20, // 10pt
              color: '0F172A',
              font: 'Calibri'
            }),
            new TextRun({
              text: ` — ${verifiedCompany}`,
              bold: true,
              size: 20, // 10pt
              color: '1E293B',
              font: 'Calibri'
            }),
            new TextRun({
              text: verifiedDates ? `   |   ${verifiedDates}` : '',
              size: 18, // 9pt
              color: '475569',
              font: 'Calibri'
            })
          ]
        })
      );

      // Bullets
      const bullets = atomizeExperienceBullets(exp.bullets || []);
      bullets.forEach(bullet => {
        const rawBullet = typeof bullet === 'object' && bullet !== null ? (bullet.text || '') : String(bullet || '');
        const cleanBullet = rawBullet.replace(/\*\*(.*?)\*\*/g, '$1').trim();
        if (!cleanBullet) return;
        paragraphs.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { before: 20, after: 30 },
            children: [
              new TextRun({
                text: cleanBullet,
                size: 18, // 9pt
                color: '1E293B',
                font: 'Calibri'
              })
            ]
          })
        );
      });
    });
  }

  // 5. KEY PROJECTS (if present)
  const projects = Array.isArray(profile.projects) ? profile.projects : [];
  if (projects.length > 0) {
    paragraphs.push(createSectionHeader('Key Projects'));
    projects.forEach(proj => {
      const pName = proj.name || proj.title || 'Project';
      const pTech = Array.isArray(proj.technologies) ? proj.technologies.join(', ') : (proj.technologies || '');
      paragraphs.push(
        new Paragraph({
          spacing: { before: 60, after: 30 },
          children: [
            new TextRun({
              text: pName,
              bold: true,
              size: 19,
              color: '0F172A',
              font: 'Calibri'
            }),
            new TextRun({
              text: pTech ? `  |  ${pTech}` : '',
              size: 18,
              color: '475569',
              font: 'Calibri'
            })
          ]
        })
      );
      if (proj.description) {
        paragraphs.push(
          new Paragraph({
            spacing: { before: 10, after: 40 },
            children: [
              new TextRun({
                text: proj.description.replace(/\n/g, ' '),
                size: 18,
                color: '334155',
                font: 'Calibri'
              })
            ]
          })
        );
      }
    });
  }

  // 6. EDUCATION & CERTIFICATIONS
  const education = Array.isArray(profile.education) ? profile.education : [];
  const rawCerts = Array.isArray(profile.certifications) ? profile.certifications : [];
  if (education.length > 0 || rawCerts.length > 0) {
    paragraphs.push(createSectionHeader('Education & Certifications'));

    education.forEach(edu => {
      const degree = edu.degree || 'Degree';
      const inst = edu.institution || '';
      const dates = normalizeAtsDateRange(edu.dates || '');
      paragraphs.push(
        new Paragraph({
          spacing: { before: 40, after: 40 },
          children: [
            new TextRun({
              text: degree,
              bold: true,
              size: 19,
              color: '0F172A',
              font: 'Calibri'
            }),
            new TextRun({
              text: ` — ${inst}${dates ? ` (${dates})` : ''}`,
              size: 18,
              color: '334155',
              font: 'Calibri'
            })
          ]
        })
      );
    });

    rawCerts.forEach(c => {
      let certText = '';
      if (typeof c === 'string') {
        certText = c;
      } else if (c && typeof c === 'object') {
        const name = c.name || c.title || '';
        const issuer = c.issuer || c.organization || '';
        const date = normalizeAtsDateRange(c.date || c.year || '');
        certText = `${name}${issuer ? ' — ' + issuer : ''}${date ? ' (' + date + ')' : ''}`.trim();
      }
      if (certText) {
        paragraphs.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { before: 20, after: 30 },
            children: [
              new TextRun({
                text: certText,
                size: 18,
                color: '334155',
                font: 'Calibri'
              })
            ]
          })
        );
      }
    });
  }

  // Document Assembly
  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 1080, // 0.75 in
              right: 1080,
              bottom: 1080,
              left: 1080
            }
          }
        },
        children: paragraphs
      }
    ]
  });

  const buffer = await Packer.toBuffer(doc);
  if (outputPath) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, buffer);
  }
  return buffer;
}

module.exports = {
  buildFullDepthResumeDocx,
  normalizeAtsDateRange,
  parseSkillGroups
};

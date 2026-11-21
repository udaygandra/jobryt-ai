/**
 * scripts/engine/render-resume-pdf.js — ATS-Optimized PDF Document Generator
 *
 * Implements industry-standard single-column ATS resume PDF generation using `pdfkit`.
 * Reverse-engineered from career-ops generate-pdf.mjs & ai-job-search:
 * - Uses standard static Helvetica fonts to guarantee zero ligature glyph errors (fi/fl) in ATS text extractors.
 * - Single-column standard hierarchy with 0.6 inch (43.2 pt) margins.
 * - Generates high-fidelity, selectable UTF-8 text layer readable by pdftotext and ATS parsers.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const PDFDocument = require('pdfkit');

/**
 * Renders an ATS-optimized single-column PDF resume.
 *
 * @param {object} params
 * @param {object} params.profile - Master profile
 * @param {string} params.targetRole - Tailored target role headline
 * @param {string} params.tailoredSummary - Tailored executive summary
 * @param {Array<object>} params.categorizedSkills - Categorized skills array
 * @param {Array<object>} params.tailoredExperience - Tailored work experience
 * @param {string} params.outputPath - Output .pdf file path
 * @returns {Promise<string>}
 */
const LETTER_COUNTRIES = new Set([
  'US', 'USA', 'UNITED STATES', 'CA', 'CAN', 'CANADA',
  'MX', 'MEXICO', 'PH', 'PHILIPPINES', 'CL', 'CHILE', 'CO', 'COLOMBIA',
  'CR', 'COSTA RICA', 'GT', 'GUATEMALA', 'PA', 'PANAMA', 'PR', 'PUERTO RICO'
]);

/**
 * Resolves global paper format ('LETTER' vs 'A4') from profile preference or job/candidate country signals.
 * Mirrors CareerOps modes/pdf.md Step 6.
 */
function resolvePageFormat(job = {}, profile = {}) {
  const pref = String(profile?.page_format || '').trim().toUpperCase();
  if (pref === 'A4' || pref === 'LETTER') return pref;

  const rawSignals = [
    job?.country,
    job?.location,
    profile?.country,
    profile?.location
  ].filter(Boolean).join(' | ');

  if (!rawSignals) return 'LETTER';

  const upper = rawSignals.toUpperCase();
  // Check explicit Letter country names or ISO codes as whole tokens
  for (const lc of LETTER_COUNTRIES) {
    const escaped = lc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|[^A-Z])${escaped}(?:$|[^A-Z])`).test(upper)) {
      return 'LETTER';
    }
  }
  // Common US/CA state/province abbreviations after comma (e.g. "Austin, TX" or "Toronto, ON")
  if (/,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC|ON|QC|BC|AB|MB|SK|NS|NB|NL|PE)\b/.test(upper)) {
    return 'LETTER';
  }
  return 'A4';
}

function renderResumePdf({
  profile,
  targetRole,
  tailoredSummary,
  categorizedSkills,
  tailoredExperience,
  outputPath,
  pageFormat = 'LETTER'
}) {
  return new Promise((resolve, reject) => {
    try {
      if (!profile) return reject(new Error('Profile is required for PDF rendering'));
      if (!outputPath) return reject(new Error('outputPath is required'));

      const normalizedFormat = String(pageFormat || 'LETTER').toUpperCase() === 'A4' ? 'A4' : 'LETTER';

      // 0.6 in margin = 43.2 points
      const doc = new PDFDocument({
        size: normalizedFormat,
        margins: {
          top: 43.2,
          bottom: 43.2,
          left: 43.2,
          right: 43.2
        },
        info: {
          Title: `${profile.name || 'Candidate'} - Resume`,
          Author: profile.name || 'Candidate',
          Subject: targetRole || profile.title || 'Resume',
          Creator: 'JobRyt AI ATS Engine'
        }
      });

      const stream = fs.createWriteStream(outputPath);
      doc.pipe(stream);

      const margin = 43.2;
      const contentWidth = doc.page.width - (margin * 2);

      // Helper: Draw Section Divider Header
      function drawSectionHeader(title) {
        doc.moveDown(0.6);
        doc.font('Helvetica-Bold')
          .fontSize(11)
          .fillColor('#1A56A0')
          .text(title.toUpperCase(), { width: contentWidth });

        const y = doc.y;
        doc.strokeColor('#CCCCCC')
          .lineWidth(0.75)
          .moveTo(margin, y + 2)
          .lineTo(doc.page.width - margin, y + 2)
          .stroke();

        doc.y = y + 6;
      }

      // 1. Header: Candidate Name
      doc.font('Helvetica-Bold')
        .fontSize(18)
        .fillColor('#111827')
        .text((profile.name || 'Candidate').toUpperCase(), { align: 'center', width: contentWidth });

      // 2. Contact Information Line
      const contactParts = [];
      if (profile.contact) {
        if (profile.contact.location) contactParts.push(profile.contact.location);
        if (profile.contact.phone) contactParts.push(profile.contact.phone);
        if (profile.contact.email) contactParts.push(profile.contact.email);
        if (profile.contact.linkedin) contactParts.push(profile.contact.linkedin);
      }
      if (contactParts.length === 0 && profile.email) contactParts.push(profile.email);

      if (contactParts.length > 0) {
        doc.moveDown(0.2);
        doc.font('Helvetica')
          .fontSize(9)
          .fillColor('#4B5563')
          .text(contactParts.join('  |  '), { align: 'center', width: contentWidth });
      }

      // 3. Target Role Headline
      const headline = targetRole || profile.title || 'Professional';
      doc.moveDown(0.3);
      doc.font('Helvetica-Bold')
        .fontSize(12)
        .fillColor('#1A56A0')
        .text(headline, { align: 'center', width: contentWidth });

      // 4. Professional Summary
      if (tailoredSummary && tailoredSummary.trim()) {
        drawSectionHeader('Professional Summary');
        doc.font('Helvetica')
          .fontSize(9.5)
          .fillColor('#1F2937')
          .text(tailoredSummary.trim(), { width: contentWidth, lineGap: 2 });
      }

      // 5. Core Competencies
      const skillsToRender = Array.isArray(categorizedSkills) && categorizedSkills.length > 0
        ? categorizedSkills
        : (Array.isArray(profile.skills_categorized) ? profile.skills_categorized : []);

      if (skillsToRender.length > 0) {
        drawSectionHeader('Core Competencies');
        for (const cat of skillsToRender) {
          const catName = cat.category || 'Skills';
          const skillsList = (cat.skills || []).map(s => typeof s === 'string' ? s : (s.name || s)).join(', ');
          if (!skillsList) continue;

          doc.font('Helvetica-Bold')
            .fontSize(9.5)
            .fillColor('#111827')
            .text(`${catName}: `, { continued: true, width: contentWidth });

          doc.font('Helvetica')
            .fontSize(9.5)
            .fillColor('#374151')
            .text(skillsList, { width: contentWidth, lineGap: 2 });
        }
      }

      // 6. Professional Experience
      const expToRender = Array.isArray(tailoredExperience) && tailoredExperience.length > 0
        ? tailoredExperience
        : (Array.isArray(profile.experience) ? profile.experience : []);

      if (expToRender.length > 0) {
        drawSectionHeader('Professional Experience');

        for (const exp of expToRender) {
          const roleTitle = exp.title || 'Role';
          const company = exp.company || exp.organization || 'Organization';
          const dates = exp.dates || exp.date_range || `${exp.start_date || ''} - ${exp.end_date || ''}`.trim();
          const location = exp.location || '';

          // Avoid orphan role headers near bottom of page
          if (doc.y > doc.page.height - 120) {
            doc.addPage();
          } else {
            doc.moveDown(0.4);
          }

          // Role Title + Company
          doc.font('Helvetica-Bold')
            .fontSize(10)
            .fillColor('#111827')
            .text(roleTitle, { continued: true });

          doc.font('Helvetica-Oblique')
            .fontSize(9.5)
            .fillColor('#374151')
            .text(`  |  ${company}`, { continued: true });

          if (dates) {
            doc.font('Helvetica')
              .fontSize(9)
              .fillColor('#6B7280')
              .text(`  |  ${dates}`, { continued: Boolean(location) });
          }

          if (location) {
            doc.font('Helvetica')
              .fontSize(9)
              .fillColor('#6B7280')
              .text(` (${location})`);
          } else {
            doc.text('');
          }

          // Bullets
          const bullets = Array.isArray(exp.bullets) ? exp.bullets : [];
          for (const b of bullets) {
            if (!b || typeof b !== 'string' || b.trim().length < 10) continue;

            if (doc.y > doc.page.height - 60) {
              doc.addPage();
            }

            doc.font('Helvetica')
              .fontSize(9)
              .fillColor('#1F2937')
              .text(`•  ${b.trim()}`, {
                width: contentWidth - 10,
                indent: 10,
                lineGap: 1.5
              });
          }
        }
      }

      // 7. Education
      if (Array.isArray(profile.education) && profile.education.length > 0) {
        if (doc.y > doc.page.height - 100) doc.addPage();
        drawSectionHeader('Education');

        for (const edu of profile.education) {
          const degree = edu.degree || edu.credential || 'Degree';
          const institution = edu.institution || edu.school || edu.university || '';
          const dates = edu.dates || edu.date_range || edu.year || '';
          const gpa = edu.gpa || edu.honors || '';

          doc.font('Helvetica-Bold')
            .fontSize(9.5)
            .fillColor('#111827')
            .text(degree, { continued: Boolean(institution) });

          if (institution) {
            doc.font('Helvetica')
              .fontSize(9.5)
              .fillColor('#374151')
              .text(` — ${institution}`, { continued: Boolean(dates || gpa) });
          }
          if (dates) {
            doc.font('Helvetica')
              .fontSize(9)
              .fillColor('#6B7280')
              .text(` (${dates})`, { continued: Boolean(gpa) });
          }
          if (gpa) {
            doc.font('Helvetica')
              .fontSize(9)
              .fillColor('#4B5563')
              .text(` [${gpa}]`);
          } else {
            doc.text('');
          }
        }
      }

      // 8. Certifications
      if (Array.isArray(profile.certifications) && profile.certifications.length > 0) {
        if (doc.y > doc.page.height - 80) doc.addPage();
        drawSectionHeader('Certifications & Credentials');

        for (const cert of profile.certifications) {
          const certName = typeof cert === 'string' ? cert : (cert.name || cert.title || '');
          if (!certName) continue;
          const issuer = typeof cert === 'object' && cert.issuer ? ` (${cert.issuer})` : '';

          doc.font('Helvetica')
            .fontSize(9)
            .fillColor('#1F2937')
            .text(`•  ${certName}${issuer}`, {
              width: contentWidth - 10,
              indent: 10,
              lineGap: 1.5
            });
        }
      }

      doc.end();
      stream.on('finish', () => resolve(outputPath));
      stream.on('error', reject);
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Generates an ATS-optimized PDF resume and returns its binary Buffer.
 */
async function generateResumePdf(profile, targetJob = {}) {
  const tempPath = path.join(os.tmpdir(), `temp_resume_${Date.now()}_${Math.random().toString(36).substring(7)}.pdf`);
  await renderResumePdf({
    profile,
    targetRole: profile.headline || profile.targetRole || targetJob.title,
    tailoredSummary: profile.summary || profile.tailoredSummary,
    categorizedSkills: profile.categorizedSkills || profile.skills_categorized,
    tailoredExperience: profile.experience || profile.tailoredExperience,
    outputPath: tempPath
  });
  const buffer = fs.readFileSync(tempPath);
  try { fs.unlinkSync(tempPath); } catch (_) { }
  return buffer;
}

module.exports = {
  renderResumePdf,
  generateResumePdf,
  resolvePageFormat
};

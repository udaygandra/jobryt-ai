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
const { normalizeEducationEntry } = require('./render-resume-docx');
const {
  resolveLocaleConfig,
  filterPersonalDetails,
  formatWorkAuthorization
} = require('../core/locale-config');

/**
 * Resolves global paper format ('LETTER' vs 'A4') from declarative locale config.
 * Zero hardcoded country lists in code.
 */
function resolvePageFormat(job = {}, profile = {}, options = {}) {
  return resolveLocaleConfig(job, profile, options).pageSize;
}

function renderResumePdf({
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
  return new Promise((resolve, reject) => {
    try {
      if (!profile) return reject(new Error('Profile is required for PDF rendering'));
      if (!outputPath) return reject(new Error('outputPath is required'));

      const locale = localeConfig || resolveLocaleConfig(jdMetadata, profile, { pageFormat });
      const normalizedFormat = String(pageFormat || locale.pageSize || 'LETTER').toUpperCase() === 'A4' ? 'A4' : 'LETTER';
      const sectionNames = locale.sectionNames || {};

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
        drawSectionHeader(sectionNames.summary || 'Professional Summary');
        doc.font('Helvetica')
          .fontSize(9.5)
          .fillColor('#1F2937')
          .text(tailoredSummary.trim(), { width: contentWidth, lineGap: 2 });
      }

      // 5. Core Competencies (strictly omit heading if no non-empty skills exist)
      const rawSkillsToRender = Array.isArray(categorizedSkills) && categorizedSkills.length > 0
        ? categorizedSkills
        : (Array.isArray(profile.skills_categorized) ? profile.skills_categorized : []);

      const skillsToRender = rawSkillsToRender
        .map(cat => {
          const items = (cat.skills || cat.items || []).map(s => (typeof s === 'string' ? s : (s?.name || '')).trim()).filter(Boolean);
          return items.length > 0 ? { category: cat.category || 'Skills', items } : null;
        })
        .filter(Boolean);

      if (skillsToRender.length > 0) {
        drawSectionHeader(sectionNames.skills || 'Core Competencies');
        for (const cat of skillsToRender) {
          doc.font('Helvetica-Bold')
            .fontSize(9.5)
            .fillColor('#111827')
            .text(`${cat.category}: `, { continued: true, width: contentWidth });

          doc.font('Helvetica')
            .fontSize(9.5)
            .fillColor('#374151')
            .text(cat.items.join(', '), { width: contentWidth, lineGap: 2 });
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
        drawSectionHeader(sectionNames.experience || 'Work Experience');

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

      // 7. Projects & Initiatives (strictly omit heading if empty)
      const validProjects = (Array.isArray(profile.projects) ? profile.projects : [])
        .filter(p => p && ((p.name || p.title || '').trim() || (p.description || '').trim()));
      if (validProjects.length > 0) {
        if (doc.y > doc.page.height - 100) doc.addPage();
        drawSectionHeader(sectionNames.projects || 'Projects & Initiatives');
        for (const proj of validProjects) {
          const pName = (proj.name || proj.title || '').trim();
          const pTech = Array.isArray(proj.technologies) && proj.technologies.length > 0 ? ` (${proj.technologies.join(', ')})` : '';
          const pDesc = (proj.description || '').trim();
          if (pName) {
            doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#111827').text(pName, { continued: Boolean(pTech) });
            if (pTech) doc.font('Helvetica').fontSize(9).fillColor('#6B7280').text(pTech);
          }
          if (pDesc) {
            doc.font('Helvetica').fontSize(9).fillColor('#1F2937').text(`•  ${pDesc}`, { width: contentWidth - 10, indent: 10, lineGap: 1.5 });
          }
        }
      }

      // 8. Education (strictly omit heading if empty)
      const validEducation = (Array.isArray(profile.education) ? profile.education : [])
        .filter(rawEdu => typeof rawEdu === 'string' ? rawEdu.trim().length > 0 : (rawEdu && ((rawEdu.degree || rawEdu.title || '').trim() || (rawEdu.institution || rawEdu.school || '').trim())))
        .map(normalizeEducationEntry)
        .filter(e => (e.degree || '').trim() || (e.institution || '').trim());
      if (validEducation.length > 0) {
        if (doc.y > doc.page.height - 100) doc.addPage();
        drawSectionHeader(sectionNames.education || 'Education');

        for (const { degree, institution, dates, gpa } of validEducation) {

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
        if (profile.flag_education_equivalency && locale.educationEquivalencyNote) {
          doc.font('Helvetica-Oblique').fontSize(8).fillColor('#6B7280')
            .text(locale.educationEquivalencyNote, { width: contentWidth });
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
        if (doc.y > doc.page.height - 80) doc.addPage();
        drawSectionHeader(sectionNames.certifications || 'Certifications & Credentials');

        for (const cert of validCerts) {
          const issuer = cert.issuer ? ` (${cert.issuer})` : '';
          doc.font('Helvetica')
            .fontSize(9)
            .fillColor('#1F2937')
            .text(`•  ${cert.name}${issuer}`, {
              width: contentWidth - 10,
              indent: 10,
              lineGap: 1.5
            });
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
        if (doc.y > doc.page.height - 80) doc.addPage();
        drawSectionHeader(sec.heading);
        for (const itemText of sec.items) {
          if (doc.y > doc.page.height - 60) doc.addPage();
          doc.font('Helvetica')
            .fontSize(9)
            .fillColor('#1F2937')
            .text(`•  ${itemText}`, {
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

/**
 * scripts/engine/render-cover-letter.js — ATS-Optimized Cover Letter Generator (TXT, DOCX, PDF)
 *
 * Reverse-engineered from career-ops generate-cover-letter.mjs & ai-job-search 06-cover-letter-templates.md:
 * Renders high-impact, single-page forward-looking cover letters matching candidate profile and target organization.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const PDFDocument = require('pdfkit');
const {
  Document,
  Packer,
  Paragraph,
  TextRun: RawTextRun,
  AlignmentType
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

/**
 * Renders Cover Letter as plain text.
 */
function renderCoverLetterTxt({ coverLetterText, outputPath }) {
  fs.writeFileSync(outputPath, coverLetterText || '', 'utf8');
  return outputPath;
}

/**
 * Renders Cover Letter as Word (.docx).
 */
async function renderCoverLetterDocx({ profile, coverLetterText, companyName, roleTitle, outputPath }) {
  const children = [];

  // Header: Candidate Name & Contact
  children.push(
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: (profile.name || 'Candidate').toUpperCase(),
          bold: true,
          size: 28, // 14pt
          font: 'Calibri',
          color: '111827'
        })
      ]
    })
  );

  const contactParts = [];
  if (profile.contact) {
    if (profile.contact.location) contactParts.push(profile.contact.location);
    if (profile.contact.phone) contactParts.push(profile.contact.phone);
    if (profile.contact.email) contactParts.push(profile.contact.email);
  }
  if (contactParts.length === 0 && profile.email) contactParts.push(profile.email);

  if (contactParts.length > 0) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: contactParts.join('  |  '),
            size: 19,
            font: 'Calibri',
            color: '6B7280'
          })
        ]
      })
    );
  }

  // Date
  children.push(
    new Paragraph({
      spacing: { after: 120 },
      children: [
        new TextRun({
          text: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
          size: 20,
          font: 'Calibri',
          color: '374151'
        })
      ]
    })
  );

  // Subject line
  const subjectRole = roleTitle || 'Application';
  const subjectCompany = companyName ? ` at ${companyName}` : '';
  children.push(
    new Paragraph({
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: `Subject: ${subjectRole}${subjectCompany}`,
          bold: true,
          size: 22,
          font: 'Calibri',
          color: '1A56A0'
        })
      ]
    })
  );

  // Body Paragraphs
  const paragraphs = (coverLetterText || '').split(/\n\s*\n/).filter(p => p.trim());
  for (const para of paragraphs) {
    children.push(
      new Paragraph({
        spacing: { after: 120, line: 260 },
        children: [
          new TextRun({
            text: para.trim(),
            size: 21, // ~10.5pt
            font: 'Calibri',
            color: '1F2937'
          })
        ]
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 864, right: 864, bottom: 864, left: 864 }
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

/**
 * Renders Cover Letter as PDF (.pdf).
 */
function renderCoverLetterPdf({ profile, coverLetterText, companyName, roleTitle, outputPath }) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'LETTER',
        margins: { top: 43.2, bottom: 43.2, left: 43.2, right: 43.2 },
        info: {
          Title: `${profile.name || 'Candidate'} - Cover Letter`,
          Author: profile.name || 'Candidate',
          Subject: `Cover Letter - ${companyName || ''}`,
          Creator: 'JobRyt AI ATS Engine'
        }
      });

      const stream = fs.createWriteStream(outputPath);
      doc.pipe(stream);

      const margin = 43.2;
      const contentWidth = doc.page.width - (margin * 2);

      // Name Header
      doc.font('Helvetica-Bold')
         .fontSize(16)
         .fillColor('#111827')
         .text((profile.name || 'Candidate').toUpperCase(), { width: contentWidth });

      // Contact Line
      const contactParts = [];
      if (profile.contact) {
        if (profile.contact.location) contactParts.push(profile.contact.location);
        if (profile.contact.phone) contactParts.push(profile.contact.phone);
        if (profile.contact.email) contactParts.push(profile.contact.email);
      }
      if (contactParts.length > 0) {
        doc.moveDown(0.2);
        doc.font('Helvetica')
           .fontSize(9)
           .fillColor('#6B7280')
           .text(contactParts.join('  |  '), { width: contentWidth });
      }

      // Divider Line
      doc.moveDown(0.4);
      const y = doc.y;
      doc.strokeColor('#CCCCCC')
         .lineWidth(0.75)
         .moveTo(margin, y)
         .lineTo(doc.page.width - margin, y)
         .stroke();
      doc.y = y + 8;

      // Date
      doc.font('Helvetica')
         .fontSize(9.5)
         .fillColor('#4B5563')
         .text(new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }));

      // Subject Line
      const subjectRole = roleTitle || 'Application';
      const subjectCompany = companyName ? ` at ${companyName}` : '';
      doc.moveDown(0.5);
      doc.font('Helvetica-Bold')
         .fontSize(11)
         .fillColor('#1A56A0')
         .text(`Subject: ${subjectRole}${subjectCompany}`, { width: contentWidth });

      // Letter Body
      doc.moveDown(0.5);
      const paragraphs = (coverLetterText || '').split(/\n\s*\n/).filter(p => p.trim());
      for (const para of paragraphs) {
        doc.font('Helvetica')
           .fontSize(10)
           .fillColor('#1F2937')
           .text(para.trim(), { width: contentWidth, lineGap: 3 });
        doc.moveDown(0.5);
      }

      doc.end();
      stream.on('finish', () => resolve(outputPath));
      stream.on('error', reject);
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = {
  renderCoverLetterTxt,
  renderCoverLetterDocx,
  renderCoverLetterPdf
};

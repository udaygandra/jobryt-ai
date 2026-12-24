/**
 * src/routes/export.js — Spreadsheet Export (Excel & CSV) and Resume Artifacts Delivery Routes
 *
 * Implements clean Excel & CSV exports of applied jobs and delivery of generated ATS resumes & cover letters.
 *
 * Endpoints:
 *   - GET /api/export/xlsx
 *   - GET /api/export/csv
 *   - GET /api/resume/download/:filename
 *   - GET /api/resume/cover-letter/:id
 *   - GET /api/resume/json/:id
 */

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const jobsDb = require('../../scripts/core/jobs-db');
const { getDataDir, sanitizeArtifactFilename, safeJoin, neutralizeSpreadsheetCell } = require('../../scripts/core/common-utils');

const dataDir = getDataDir();

// GET /api/export/xlsx
router.get('/xlsx', (req, res) => {
  try {
    let XLSX;
    try { XLSX = require('xlsx'); } catch (_) {}
    if (!XLSX) return res.status(500).json({ error: 'XLSX package unavailable' });

    const { resolveAppliedRowOwnerName } = require('../../scripts/core/profile-identity');
    const applied = typeof jobsDb.getEnrichedAppliedJobsWithContacts === 'function'
      ? jobsDb.getEnrichedAppliedJobsWithContacts()
      : jobsDb.getAppliedJobs();
    const allContacts = typeof jobsDb.getOutreachContacts === 'function' ? jobsDb.getOutreachContacts(500) : [];
    const jobTitleById = new Map(applied.map(a => [a.id, `${a.title} (${a.company})`]));
    const wb = XLSX.utils.book_new();
    const baseUrl = `${req.protocol}://${req.get('host')}`;

    const rows = applied.map(a => {
      const cleanId = String(a.id || a.jobId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
      const contacts = Array.isArray(a.linked_contacts) ? a.linked_contacts : [];
      const primary = contacts[0] || null;
      const contactSummary = contacts.map(c => c.contact_role ? `${c.contact_name} (${c.contact_role})` : c.contact_name).join('; ');
      const contactLinks = contacts.map(c => c.profile_url || c.email || '').filter(Boolean).join('; ');
      const ownerName = resolveAppliedRowOwnerName(a) || '';
      const included = Array.isArray(a.included_artifacts) ? a.included_artifacts.join(', ') : '';

      return {
        'ID': neutralizeSpreadsheetCell(a.id),
        'Candidate / Profile': neutralizeSpreadsheetCell(ownerName),
        'Applied Date': neutralizeSpreadsheetCell(a.applied_at ? a.applied_at.slice(0, 10) : ''),
        'Job Title': neutralizeSpreadsheetCell(a.title),
        'Company': neutralizeSpreadsheetCell(a.company),
        'Location': neutralizeSpreadsheetCell(a.location),
        'Match Score': a.match_score,
        'Status': neutralizeSpreadsheetCell(a.status),
        'Included Artifacts': neutralizeSpreadsheetCell(included),
        'Referral / Recruiter Contact': neutralizeSpreadsheetCell(contactSummary),
        'Outreach Channel': neutralizeSpreadsheetCell(primary?.channel || ''),
        'Outreach Status': neutralizeSpreadsheetCell(primary?.status || ''),
        'Last Contacted': neutralizeSpreadsheetCell(primary?.last_contacted_at || ''),
        'Contact Profile / Email': neutralizeSpreadsheetCell(contactLinks),
        'Follow-Up Date': neutralizeSpreadsheetCell(a.follow_up_date || primary?.next_followup_at || ''),
        'Interview Date': neutralizeSpreadsheetCell(a.interview_date || ''),
        'Last Updated': neutralizeSpreadsheetCell(a.updated_at ? a.updated_at.slice(0, 10) : ''),
        'Resume File': neutralizeSpreadsheetCell(a.pdf_filename || a.docx_filename || ''),
        'Resume Download': a.pdf_filename ? `${baseUrl}/api/resume/download/${encodeURIComponent(a.pdf_filename)}` : (a.docx_filename ? `${baseUrl}/api/resume/download/${encodeURIComponent(a.docx_filename)}` : ''),
        'Cover Letter Link': cleanId ? `${baseUrl}/api/resume/cover-letter/${encodeURIComponent(cleanId)}` : '',
        'Job Posting URL': neutralizeSpreadsheetCell(a.job_url || ''),
        'Source': neutralizeSpreadsheetCell(a.source || 'Direct'),
        'Notes': neutralizeSpreadsheetCell(a.notes || '')
      };
    });

    const ws1 = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Message': 'No applied jobs recorded yet' }]);
    XLSX.utils.book_append_sheet(wb, ws1, 'Applied Jobs');

    const contactRows = allContacts.map(c => ({
      'Contact ID': neutralizeSpreadsheetCell(c.id),
      'Company': neutralizeSpreadsheetCell(c.company),
      'Linked Application': neutralizeSpreadsheetCell(c.applied_job_id ? (jobTitleById.get(c.applied_job_id) || c.applied_job_id) : (c.role_title || '')),
      'Contact Name': neutralizeSpreadsheetCell(c.contact_name),
      'Contact Role': neutralizeSpreadsheetCell(c.contact_role || ''),
      'Channel': neutralizeSpreadsheetCell(c.channel || 'linkedin'),
      'Status': neutralizeSpreadsheetCell(c.status || 'to_contact'),
      'Follow-Up Count': Number(c.followup_count || 0),
      'Last Contacted': neutralizeSpreadsheetCell(c.last_contacted_at || ''),
      'Next Follow-Up': neutralizeSpreadsheetCell(c.next_followup_at || ''),
      'Profile URL': neutralizeSpreadsheetCell(c.profile_url || ''),
      'Email': neutralizeSpreadsheetCell(c.email || ''),
      'Notes': neutralizeSpreadsheetCell(c.notes || '')
    }));
    const ws2 = XLSX.utils.json_to_sheet(contactRows.length ? contactRows : [{ 'Message': 'No outreach contacts recorded yet' }]);
    XLSX.utils.book_append_sheet(wb, ws2, 'Outreach & Referrals');

    const allEvents = typeof jobsDb.getAllApplicationEvents === 'function' ? jobsDb.getAllApplicationEvents(1000) : [];
    const eventRows = allEvents.map(ev => ({
      'Timestamp': neutralizeSpreadsheetCell(ev.created_at || ''),
      'Application ID': neutralizeSpreadsheetCell(ev.applied_job_id || ''),
      'Job Title': neutralizeSpreadsheetCell(ev.job_title || ''),
      'Company': neutralizeSpreadsheetCell(ev.company || ''),
      'Event Type': neutralizeSpreadsheetCell(ev.type || ''),
      'Details': neutralizeSpreadsheetCell(ev.payload ? JSON.stringify(ev.payload) : '')
    }));
    const ws3 = XLSX.utils.json_to_sheet(eventRows.length ? eventRows : [{ 'Message': 'No application activity recorded yet' }]);
    XLSX.utils.book_append_sheet(wb, ws3, 'Activity');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Applied_Jobs_${new Date().toISOString().slice(0, 10)}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/export/csv
router.get('/csv', (req, res) => {
  try {
    const { resolveAppliedRowOwnerName } = require('../../scripts/core/profile-identity');
    const applied = typeof jobsDb.getEnrichedAppliedJobsWithContacts === 'function'
      ? jobsDb.getEnrichedAppliedJobsWithContacts()
      : jobsDb.getAppliedJobs();
    const headers = [
      'ID', 'Candidate / Profile', 'Applied Date', 'Job Title', 'Company', 'Location', 'Match Score',
      'Status', 'Included Artifacts', 'Referral / Recruiter Contact', 'Outreach Channel', 'Outreach Status',
      'Last Contacted', 'Contact Profile / Email', 'Follow-Up Date', 'Interview Date', 'Last Updated',
      'Job URL', 'Source', 'Notes', 'Resume File'
    ];
    const escapeCsv = (val) => {
      const s = neutralizeSpreadsheetCell(val).replace(/"/g, '""');
      return `"${s}"`;
    };

    let csvContent = headers.join(',') + '\n';
    for (const a of applied) {
      const contacts = Array.isArray(a.linked_contacts) ? a.linked_contacts : [];
      const primary = contacts[0] || null;
      const contactSummary = contacts.map(c => c.contact_role ? `${c.contact_name} (${c.contact_role})` : c.contact_name).join('; ');
      const contactLinks = contacts.map(c => c.profile_url || c.email || '').filter(Boolean).join('; ');
      const row = [
        escapeCsv(a.id),
        escapeCsv(resolveAppliedRowOwnerName(a) || ''),
        escapeCsv(a.applied_at),
        escapeCsv(a.title),
        escapeCsv(a.company),
        escapeCsv(a.location),
        escapeCsv(a.match_score),
        escapeCsv(a.status),
        escapeCsv(Array.isArray(a.included_artifacts) ? a.included_artifacts.join(', ') : ''),
        escapeCsv(contactSummary),
        escapeCsv(primary?.channel || ''),
        escapeCsv(primary?.status || ''),
        escapeCsv(primary?.last_contacted_at || ''),
        escapeCsv(contactLinks),
        escapeCsv(a.follow_up_date || primary?.next_followup_at || ''),
        escapeCsv(a.interview_date || ''),
        escapeCsv(a.updated_at ? a.updated_at.slice(0, 10) : ''),
        escapeCsv(a.job_url),
        escapeCsv(a.source),
        escapeCsv(a.notes || ''),
        escapeCsv(a.pdf_filename || a.docx_filename || '')
      ];
      csvContent += row.join(',') + '\n';
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="Applied_Jobs_${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csvContent);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/resume/download/:filename
router.get('/download/:filename', (req, res) => {
  try {
    const filename = sanitizeArtifactFilename(req.params.filename);
    if (!filename) {
      return res.status(400).json({ error: 'Invalid artifact filename. Only .pdf and .docx tailored files are permitted.' });
    }
    let filePath = null;

    // Serve strictly from application-scoped tailored subdirectories (newest if multiple)
    const tailoredDir = path.join(dataDir, 'tailored');
    if (fs.existsSync(tailoredDir)) {
      const subdirs = fs.readdirSync(tailoredDir);
      let newestMtime = -1;
      for (const sub of subdirs) {
        let candidate;
        try {
          candidate = safeJoin(tailoredDir, sub, filename);
        } catch (_) {
          continue;
        }
        if (fs.existsSync(candidate)) {
          const stat = fs.statSync(candidate);
          if (stat.isFile() && stat.mtimeMs > newestMtime) {
            newestMtime = stat.mtimeMs;
            filePath = candidate;
          }
        }
      }
    }

    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    // Never serve stale cached tailored documents
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const safeHeaderFilename = filename.replace(/["\\\r\n]/g, '_');
    const isDocx = filename.toLowerCase().endsWith('.docx');
    if (isDocx) {
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${safeHeaderFilename}"`);
    } else {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeHeaderFilename}"`);
    }
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/resume/cover-letter/:id
router.get('/cover-letter/:id', (req, res) => {
  try {
    const cleanId = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    const txtPath = path.join(dataDir, 'tailored', cleanId, 'cover_letter.txt');

    if (!fs.existsSync(txtPath)) {
      // Check if text is stored in DB
      const job = jobsDb.findJobRecord(req.params.id);
      if (job && job.cover_letter) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.send(job.cover_letter);
      }
      return res.status(404).json({ error: 'Cover letter not found for this job' });
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `inline; filename="${cleanId}_cover_letter.txt"`);
    fs.createReadStream(txtPath).pipe(res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/resume/json/:id
router.get('/json/:id', (req, res) => {
  try {
    const cleanId = String(req.params.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    const jsonPath = path.join(dataDir, 'tailored', cleanId, 'resume.json');

    if (!fs.existsSync(jsonPath)) {
      return res.status(404).json({ error: 'Tailored resume JSON not found for this job' });
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    fs.createReadStream(jsonPath).pipe(res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = { router };

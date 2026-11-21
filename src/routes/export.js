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
const { getDataDir } = require('../../scripts/core/common-utils');

const dataDir = getDataDir();

// GET /api/export/xlsx
router.get('/xlsx', (req, res) => {
  try {
    let XLSX;
    try { XLSX = require('xlsx'); } catch (_) {}
    if (!XLSX) return res.status(500).json({ error: 'XLSX package unavailable' });

    const applied = jobsDb.getAppliedJobs();
    const wb = XLSX.utils.book_new();

    const rows = applied.map(a => {
      const cleanId = String(a.id || a.jobId || '').replace(/[^a-zA-Z0-9_-]/g, '_');
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      return {
        'ID': a.id,
        'Applied Date': a.applied_at ? a.applied_at.slice(0, 10) : '',
        'Job Title': a.title,
        'Company': a.company,
        'Location': a.location,
        'Match Score': a.match_score,
        'Status': a.status,
        'Resume File': a.pdf_filename || a.docx_filename || '',
        'Resume Download': a.pdf_filename ? `${baseUrl}/api/resume/download/${encodeURIComponent(a.pdf_filename)}` : (a.docx_filename ? `${baseUrl}/api/resume/download/${encodeURIComponent(a.docx_filename)}` : ''),
        'Cover Letter Link': cleanId ? `${baseUrl}/api/resume/cover-letter/${encodeURIComponent(cleanId)}` : '',
        'Job Posting URL': a.job_url || '',
        'Source': a.source || 'Direct',
        'Notes': a.notes || ''
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 'Message': 'No applied jobs recorded yet' }]);
    XLSX.utils.book_append_sheet(wb, ws, 'Applied Jobs');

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
    const applied = jobsDb.getAppliedJobs();
    const headers = ['ID', 'Applied Date', 'Job Title', 'Company', 'Location', 'Match Score', 'Job URL', 'Source', 'Status', 'Notes', 'Resume File'];
    const escapeCsv = (val) => {
      const s = String(val == null ? '' : val).replace(/"/g, '""');
      return `"${s}"`;
    };

    let csvContent = headers.join(',') + '\n';
    for (const a of applied) {
      const row = [
        escapeCsv(a.id),
        escapeCsv(a.applied_at),
        escapeCsv(a.title),
        escapeCsv(a.company),
        escapeCsv(a.location),
        escapeCsv(a.match_score),
        escapeCsv(a.job_url),
        escapeCsv(a.source),
        escapeCsv(a.status),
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
    const filename = path.basename(req.params.filename);
    let filePath = null;

    // Prefer the application-scoped tailored subdirectory file first (newest if multiple)
    const tailoredDir = path.join(dataDir, 'tailored');
    if (fs.existsSync(tailoredDir)) {
      const subdirs = fs.readdirSync(tailoredDir);
      let newestMtime = -1;
      for (const sub of subdirs) {
        const candidate = path.join(tailoredDir, sub, filename);
        if (fs.existsSync(candidate)) {
          const mtime = fs.statSync(candidate).mtimeMs;
          if (mtime > newestMtime) {
            newestMtime = mtime;
            filePath = candidate;
          }
        }
      }
    }

    // Fallback to dataDir root
    if (!filePath) {
      const rootCandidate = path.join(dataDir, filename);
      if (fs.existsSync(rootCandidate)) {
        filePath = rootCandidate;
      }
    }

    if (!filePath || !fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File not found' });
    }

    // Never serve stale cached tailored documents
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const isDocx = filename.endsWith('.docx');
    if (isDocx) {
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    } else {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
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

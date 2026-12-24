/**
 * src/routes/recruiters.js — Outreach CRM, Luxon Follow-Up Radar & 4-Mode Grounded Drafter
 *
 * Industry-standard hiring outreach toolkit:
 * - Global X-Ray search (Recruiters, Hiring Managers, Team Peers/Alumni) across 20+ countries
 * - Luxon timezone-aware Follow-Up Cadence Radar (Applied Day 7/14, Interview Day 1/5, Screen Day 2)
 * - 4-Mode Grounded Outreach Drafter (LinkedIn Connect <=300 chars, Hiring Manager Email, Referral, Follow-Up)
 * - ACID SQLite Outreach Contacts CRM with Zod validation, XLSX formula-safe export, & RFC 5545 .ics export
 */

const express = require('express');
const router = express.Router();
const { z } = require('zod');
const { DateTime } = require('luxon');
const XLSX = require('xlsx');
const { getMasterProfile } = require('./profile');
const jobsDb = require('../../scripts/core/jobs-db');
const settingsHelper = require('../../scripts/core/settings-helper');
const { neutralizeSpreadsheetCell } = require('../../scripts/core/common-utils');
const { callLLMWithResilience } = require('../../scripts/engine/llm-provider');

const SafeHttpUrlSchema = z.string().trim().max(1000).refine(
  (v) => !v || /^https?:\/\//i.test(v),
  { message: 'Profile URL must start with http:// or https://' }
).optional().default('');

const ContactCreateSchema = z.object({
  id: z.string().trim().max(120).optional(),
  applied_job_id: z.string().trim().max(160).optional().default(''),
  company: z.string().trim().min(1, 'Company is required').max(140),
  role_title: z.string().trim().max(160).optional().default(''),
  contact_name: z.string().trim().min(1, 'Contact name is required').max(140),
  contact_role: z.string().trim().max(140).optional().default(''),
  channel: z.enum(['linkedin', 'email', 'referral', 'phone', 'other']).optional().default('linkedin'),
  profile_url: SafeHttpUrlSchema,
  email: z.string().trim().max(160).refine(
    (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
    { message: 'Invalid email address format' }
  ).optional().default(''),
  status: z.enum(['to_contact', 'contacted', 'replied', 'interviewing', 'closed']).optional().default('to_contact'),
  followup_count: z.number().int().min(0).max(20).optional(),
  last_contacted_at: z.string().trim().max(40).optional().default(''),
  next_followup_at: z.string().trim().max(40).optional().default(''),
  notes: z.string().trim().max(1500).optional().default('')
});

const ContactPatchSchema = ContactCreateSchema.partial();

const OutreachDraftSchema = z.object({
  mode: z.enum(['linkedin_connect', 'hiring_manager_email', 'referral_request', 'stage_followup']).default('linkedin_connect'),
  company: z.string().trim().min(1, 'Company is required').max(140),
  role_title: z.string().trim().max(160).optional().default(''),
  contact_name: z.string().trim().max(120).optional().default(''),
  stage: z.string().trim().max(60).optional().default('Applied'),
  context_notes: z.string().trim().max(1000).optional().default('')
});

function stripBracketPlaceholders(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/\[(?:Your Name|Company Name|Role|Hiring Manager|Contact Name|Date|City|Insert[^\]]*)\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function enforceLinkedInLimit(text, maxLen = 300) {
  const clean = stripBracketPlaceholders(text).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return clean.slice(0, maxLen - 1).replace(/\s+\S*$/, '').trim() + '…';
}

function resolveCandidateTimezone(settings = {}, profile = {}, queryTz = '') {
  const requested = String(queryTz || '').trim();
  if (requested && requested.length <= 64) {
    const reqDt = DateTime.now().setZone(requested);
    if (reqDt.isValid) return requested;
  }
  const tz = settings?.timezone || profile?.timezone || 'UTC';
  const dt = DateTime.now().setZone(tz);
  return dt.isValid ? tz : 'UTC';
}

/**
 * Computes timezone-aware follow-up cadence items across active applied_jobs and outreach_contacts.
 * Cadence rules:
 * - Applied: Day 7 first follow-up, Day 14 second follow-up (capped at 2 cold nudges)
 * - Interview / Interviewing: Day 1 Thank-You, Day 5 post-interview check-in
 * - Recruiter Screen / Screening / Phone Screen / Offer: Day 2 check-in
 */
function computeFollowUpRadar({ appliedJobs = [], contacts = [], timezone = 'UTC', nowIso = null } = {}) {
  const nowDt = nowIso
    ? DateTime.fromISO(nowIso, { zone: timezone }).startOf('day')
    : DateTime.now().setZone(timezone).startOf('day');
  const todayStr = nowDt.toISODate();
  const items = [];

  const TERMINAL_STATUSES = new Set(['rejected', 'withdrawn', 'ghosted', 'archived', 'accepted', 'declined']);

  for (const job of appliedJobs) {
    const statusRaw = String(job.status || 'Applied').trim();
    const statusLower = statusRaw.toLowerCase();
    if (TERMINAL_STATUSES.has(statusLower)) continue;

    // Determine anchor date (explicit follow_up_date OR last status/applied date)
    let dueDt = null;
    let cadenceReason = '';
    const explicitFollowUp = String(job.follow_up_date || '').trim();
    if (explicitFollowUp) {
      const parsed = DateTime.fromISO(explicitFollowUp, { zone: timezone }).startOf('day');
      if (parsed.isValid) {
        dueDt = parsed;
        cadenceReason = `Scheduled follow-up (${statusRaw})`;
      }
    }

    if (!dueDt) {
      const anchorRaw = job.updated_at || job.applied_at || job.created_at;
      const anchorDt = anchorRaw ? DateTime.fromISO(String(anchorRaw), { zone: timezone }).startOf('day') : null;
      if (!anchorDt || !anchorDt.isValid) continue;

      const daysElapsed = Math.floor(nowDt.diff(anchorDt, 'days').days);
      if (statusLower.includes('interview')) {
        dueDt = anchorDt.plus({ days: daysElapsed < 3 ? 1 : 5 });
        cadenceReason = daysElapsed < 3 ? '24h Post-Interview Thank-You' : 'Day-5 Post-Interview Check-in';
      } else if (statusLower.includes('screen') || statusLower.includes('offer')) {
        dueDt = anchorDt.plus({ days: 2 });
        cadenceReason = `Day-2 ${statusRaw} Follow-Up`;
      } else {
        // Standard Applied cadence: Day 7 first nudge, Day 14 second nudge, cap after Day 21
        if (daysElapsed > 21) continue;
        const targetOffset = daysElapsed < 11 ? 7 : 14;
        dueDt = anchorDt.plus({ days: targetOffset });
        cadenceReason = targetOffset === 7 ? 'Day-7 Application Follow-Up' : 'Day-14 Final Follow-Up';
      }
    }

    const diffDays = Math.floor(dueDt.diff(nowDt, 'days').days);
    if (diffDays <= 3) {
      items.push({
        id: `app_${job.id || job.job_id}`,
        source_type: 'application',
        record_id: String(job.id || job.job_id),
        company: job.company || 'Employer',
        role_title: job.title || '',
        contact_name: '',
        stage: statusRaw,
        due_date: dueDt.toISODate(),
        days_delta: diffDays,
        urgency: diffDays < 0 ? 'overdue' : (diffDays === 0 ? 'due_today' : 'upcoming'),
        reason: cadenceReason
      });
    }
  }

  for (const c of contacts) {
    if (c.status === 'closed') continue;
    if ((c.followup_count || 0) >= 2 && c.status === 'contacted') continue; // Anti-spam cap
    let dueDt = null;
    let reason = 'Scheduled contact follow-up';
    if (c.next_followup_at) {
      const parsed = DateTime.fromISO(c.next_followup_at, { zone: timezone }).startOf('day');
      if (parsed.isValid) dueDt = parsed;
    } else if (c.last_contacted_at && c.status === 'contacted') {
      const lastDt = DateTime.fromISO(c.last_contacted_at, { zone: timezone }).startOf('day');
      if (lastDt.isValid) {
        dueDt = lastDt.plus({ days: 7 });
        reason = 'Day-7 Outreach Follow-Up';
      }
    }
    if (!dueDt) continue;
    const diffDays = Math.floor(dueDt.diff(nowDt, 'days').days);
    if (diffDays <= 3) {
      items.push({
        id: `cnt_${c.id}`,
        source_type: 'contact',
        record_id: c.id,
        company: c.company,
        role_title: c.role_title || '',
        contact_name: c.contact_name,
        stage: c.status,
        due_date: dueDt.toISODate(),
        days_delta: diffDays,
        urgency: diffDays < 0 ? 'overdue' : (diffDays === 0 ? 'due_today' : 'upcoming'),
        reason
      });
    }
  }

  items.sort((a, b) => a.days_delta - b.days_delta);
  return { timezone, today: todayStr, items };
}

function escapeIcsText(str) {
  return String(str || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function buildIcsReminder({ uid, summary, description, dateIso }) {
  const cleanDate = String(dateIso || DateTime.utc().toISODate()).replace(/-/g, '').slice(0, 8);
  const dtStamp = DateTime.utc().toFormat("yyyyMMdd'T'HHmmss'Z'");
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//JobRyt AI//Follow-Up Radar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}@jobryt.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART;VALUE=DATE:${cleanDate}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ].join('\r\n');
}

// GET /api/recruiters/search (Backward-compatible + Peers/Alumni X-Ray)
router.get('/search', (req, res) => {
  try {
    const company = (req.query.company || '').trim();
    const city = (req.query.city || '').trim();
    const roleParam = (req.query.role || '').trim();
    if (!company) {
      return res.status(400).json({ error: 'Company parameter is required' });
    }

    const profile = getMasterProfile();
    const candidateRole = roleParam || (profile.target_titles && profile.target_titles[0]) || 'Specialist';
    const { detectCountryFromLocation, GLOBAL_MARKETS } = require('../../scripts/core/geo-helper');
    const rawCountry = (
      req.query.country ||
      profile.country_code ||
      detectCountryFromLocation(city || profile.contact?.location || (profile.locations && profile.locations[0]) || '') ||
      ''
    ).toString().trim();
    const marketObj = (GLOBAL_MARKETS || []).find(m => m.code.toUpperCase() === rawCountry.toUpperCase());
    const countryName = marketObj ? marketObj.name : rawCountry;

    const locQuery = city
      ? (countryName ? `("${city}" OR "${countryName}")` : `"${city}"`)
      : (countryName ? `"${countryName}"` : '');
    const xRayQuery1 = `site:linkedin.com/in/ ("recruiter" OR "talent acquisition" OR "technical recruiter" OR "people partner") "${company}" ${locQuery}`.trim();
    const xRayQuery2 = `site:linkedin.com/in/ ("hiring manager" OR "director" OR "head of" OR "manager" OR "lead") "${company}" ${locQuery}`.trim();
    const xRayQuery3 = `site:linkedin.com/in/ ("${candidateRole}" OR "senior ${candidateRole}") "${company}" ${locQuery}`.trim();

    // 4th X-Ray Query: Former Colleagues & School Alumni at Target Company (5-10x higher referral reply rate)
    const companyLower = company.toLowerCase();
    const pastEmployers = (Array.isArray(profile.experience) ? profile.experience : [])
      .map(e => String(e?.company || '').trim())
      .filter(c => c.length >= 2 && c.toLowerCase() !== companyLower && !/^(self|freelance|confidential|employer)$/i.test(c));
    const schools = (Array.isArray(profile.education) ? profile.education : [])
      .map(ed => String(ed?.institution || ed?.school || ed?.university || '').trim())
      .filter(s => s.length >= 3);
    const rawAffils = [...pastEmployers.slice(0, 4), ...schools.slice(0, 2)];
    const seenAffilKeys = new Set();
    const sharedAffiliations = [];
    for (const a of rawAffils) {
      const k = typeof jobsDb.normalizeCompanyKey === 'function' ? jobsDb.normalizeCompanyKey(a) : a.toLowerCase();
      if (!k || seenAffilKeys.has(k)) continue;
      seenAffilKeys.add(k);
      sharedAffiliations.push(a);
    }
    const xRayQuery4 = sharedAffiliations.length > 0
      ? `site:linkedin.com/in/ "${company}" (${sharedAffiliations.map(a => `"${a}"`).join(' OR ')})`
      : `site:linkedin.com/in/ "${company}" ("alumni" OR "referral" OR "${candidateRole}") ${locQuery}`.trim();

    const googleSearchUrl1 = `https://www.google.com/search?q=${encodeURIComponent(xRayQuery1)}`;
    const googleSearchUrl2 = `https://www.google.com/search?q=${encodeURIComponent(xRayQuery2)}`;
    const googleSearchUrl3 = `https://www.google.com/search?q=${encodeURIComponent(xRayQuery3)}`;
    const googleSearchUrl4 = `https://www.google.com/search?q=${encodeURIComponent(xRayQuery4)}`;
    const linkedInCompanyUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} recruiter`)}`;

    const draftNote = enforceLinkedInLimit(
      `Hi! I noticed your team's work at ${company} and recently applied for the ${candidateRole} role. My verified background aligns closely with your priorities—would love to connect and share how I can contribute!`,
      300
    );

    const savedCompanyContacts = typeof jobsDb.getOutreachContactsByCompany === 'function'
      ? jobsDb.getOutreachContactsByCompany(company)
      : [];

    res.json({
      success: true,
      company,
      city,
      role: candidateRole,
      country: countryName,
      sharedAffiliations,
      savedCompanyContacts,
      alumniColleaguesSearchUrl: googleSearchUrl4,
      xRaySearchUrl: googleSearchUrl1,
      leadershipSearchUrl: googleSearchUrl2,
      peersSearchUrl: googleSearchUrl3,
      linkedInSearchUrl: linkedInCompanyUrl,
      draftLinkedInNote: draftNote
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/recruiters/followups — Luxon Timezone-Aware Follow-Up Radar
router.get('/followups', (req, res) => {
  try {
    const profile = getMasterProfile();
    const settings = settingsHelper.getSettings(profile);
    const timezone = resolveCandidateTimezone(settings, profile, req.query.tz || '');
    const appliedJobs = jobsDb.getAppliedJobs() || [];
    const contacts = jobsDb.getOutreachContacts() || [];
    const radar = computeFollowUpRadar({ appliedJobs, contacts, timezone });
    res.json({ success: true, ...radar });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/recruiters/followups/:id/calendar.ics — RFC 5545 Calendar Reminder
router.get('/followups/:id/calendar.ics', (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    const company = String(req.query.company || 'Target Company').trim().slice(0, 140);
    const role = String(req.query.role || '').trim().slice(0, 140);
    const reason = String(req.query.reason || 'Follow-Up').trim().slice(0, 160);
    const dateIso = String(req.query.date || DateTime.utc().toISODate()).trim();
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');

    const ics = buildIcsReminder({
      uid: `jobryt-followup-${safeId}`,
      summary: `Jobryt Follow-Up: ${company}${role ? ` (${role})` : ''}`,
      description: `${reason} — Follow up on your ${role || 'application'} at ${company}.`,
      dateIso
    });
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="followup-${safeId}.ics"`);
    return res.send(ics);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/recruiters/draft — 4-Mode Grounded Outreach Drafter
router.post('/draft', async (req, res) => {
  try {
    const parsed = OutreachDraftSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: parsed.error.issues?.[0]?.message || 'Invalid outreach draft parameters.'
      });
    }
    const { mode, company, role_title, contact_name, stage, context_notes } = parsed.data;
    const profile = getMasterProfile();
    const candidateName = (profile.name && profile.name !== 'Your Name') ? profile.name : '';
    const role = role_title || (profile.target_titles && profile.target_titles[0]) || 'this role';
    const skills = (Array.isArray(profile.skills) ? profile.skills : [])
      .flatMap(s => typeof s === 'string' ? [s] : (Array.isArray(s?.skills) ? s.skills : [s?.name || '']))
      .filter(Boolean)
      .slice(0, 5);
    const greeting = contact_name ? `Hi ${contact_name},` : 'Hi there,';
    const signOff = candidateName ? `Best,\n${candidateName}` : 'Best regards,';

    const modeInstructions = {
      linkedin_connect: 'Write a LinkedIn connection request note STRICTLY under 280 characters (plain text, no subject line, no brackets).',
      hiring_manager_email: 'Write a concise 3-paragraph cold email/InMail to a hiring manager with a clear Subject line and specific value alignment.',
      referral_request: 'Write a respectful, low-friction referral request to a team peer or alumni at the company (under 140 words).',
      stage_followup: `Write a polite, concise follow-up message tailored to application stage "${stage}" (under 120 words).`
    };

    const DraftOutputSchema = z.object({
      subject: z.string().optional().default(''),
      body: z.string().min(20)
    });

    const prompt = [
      'Return ONLY valid JSON: {"subject":"...","body":"..."}',
      modeInstructions[mode],
      'STRICT RULES: Use ONLY verified facts below. Never invent metrics or employers. Never output bracket placeholders like [Company Name] or [Your Name].',
      `CANDIDATE: ${candidateName || 'Experienced professional'} | SKILLS: ${skills.join(', ') || 'Verified domain skills'}`,
      `TARGET: ${role} at ${company} | RECIPIENT: ${contact_name || 'Hiring Team'} | STAGE: ${stage}`,
      context_notes ? `EXTRA CONTEXT: ${context_notes}` : ''
    ].filter(Boolean).join('\n');

    let subject = '';
    let body = '';
    let source = 'profile_grounded';

    try {
      const llmRes = await callLLMWithResilience({
        prompt,
        timeoutMs: 10000,
        retries: 1,
        cacheable: true,
        taskType: `outreach_${mode}`,
        signal: req.abortSignal || null
      });
      if (llmRes.success && llmRes.rawText) {
        const jm = llmRes.rawText.match(/\{[\s\S]*\}/);
        if (jm) {
          const v = DraftOutputSchema.safeParse(JSON.parse(jm[0]));
          if (v.success) {
            subject = stripBracketPlaceholders(v.data.subject);
            body = stripBracketPlaceholders(v.data.body);
            source = llmRes.cached ? 'ai_cached' : 'ai';
          }
        }
      }
    } catch (_) { }

    if (!body) {
      const skillStr = skills.slice(0, 3).join(', ') || 'my core domain experience';
      if (mode === 'linkedin_connect') {
        body = `${greeting} I recently applied for the ${role} role at ${company}. With hands-on experience in ${skillStr}, I'd love to connect and learn more about your team's priorities!`;
      } else if (mode === 'hiring_manager_email') {
        subject = `${role} — ${candidateName || 'Application'} (${company})`;
        body = `${greeting}\n\nI recently submitted my application for the ${role} position at ${company} and wanted to reach out directly. My verified background in ${skillStr} aligns closely with the deliverables your team is hiring for.\n\nIf helpful, I would welcome a brief 10-minute conversation to share relevant examples of my work and learn what success looks like in the first 90 days.\n\n${signOff}`;
      } else if (mode === 'referral_request') {
        subject = `Quick question about ${role} at ${company}`;
        body = `${greeting}\n\nI saw you're on the team at ${company} and I'm very interested in the open ${role} role. My background focuses on ${skillStr}, and ${company}'s work really stands out to me.\n\nWould you be open to a quick 5-minute chat about your experience on the team—or sharing a referral if you think my background is a strong fit? No pressure at all either way.\n\n${signOff}`;
      } else {
        const isInterview = /interview/i.test(stage);
        subject = isInterview ? `Thank you — ${role} at ${company}` : `Following up: ${role} at ${company}`;
        body = isInterview
          ? `${greeting}\n\nThank you for taking the time to speak with me about the ${role} role at ${company}. Our discussion reinforced my enthusiasm for contributing with my background in ${skillStr}.\n\nPlease let me know if any additional information would be helpful as your team decides next steps.\n\n${signOff}`
          : `${greeting}\n\nI hope your week is going well. I'm following up on my recent application for the ${role} role at ${company}. I remain very excited about the opportunity to bring my experience in ${skillStr} to your team and would love to know if there are any updates on the hiring timeline.\n\n${signOff}`;
      }
    }

    if (mode === 'linkedin_connect') {
      subject = '';
      body = enforceLinkedInLimit(body, 300);
    }

    return res.json({
      success: true,
      mode,
      subject,
      body,
      char_count: body.length,
      max_chars: mode === 'linkedin_connect' ? 300 : null,
      source
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/recruiters/contacts — List Saved Outreach Contacts
router.get('/contacts', (req, res) => {
  try {
    const contacts = jobsDb.getOutreachContacts(250);
    res.json({ success: true, contacts });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/recruiters/contacts/export — Formula-Safe Excel (.xlsx) Export
router.get('/contacts/export', (req, res) => {
  try {
    const contacts = jobsDb.getOutreachContacts(500);
    const rows = contacts.map(c => ({
      Company: neutralizeSpreadsheetCell(c.company),
      Role: neutralizeSpreadsheetCell(c.role_title),
      Contact: neutralizeSpreadsheetCell(c.contact_name),
      Title: neutralizeSpreadsheetCell(c.contact_role),
      Channel: neutralizeSpreadsheetCell(c.channel),
      Status: neutralizeSpreadsheetCell(c.status),
      Email: neutralizeSpreadsheetCell(c.email),
      ProfileURL: neutralizeSpreadsheetCell(c.profile_url),
      LastContacted: neutralizeSpreadsheetCell(c.last_contacted_at),
      NextFollowUp: neutralizeSpreadsheetCell(c.next_followup_at),
      Notes: neutralizeSpreadsheetCell(c.notes)
    }));
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Company: '', Role: '', Contact: '', Status: '' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Outreach Contacts');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="jobryt-outreach-contacts.xlsx"');
    return res.send(buf);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/recruiters/contacts — Create Contact
router.post('/contacts', (req, res) => {
  try {
    const parsed = ContactCreateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: parsed.error.issues?.[0]?.message || 'Invalid contact fields.'
      });
    }
    const saved = jobsDb.upsertOutreachContact(parsed.data);
    return res.status(201).json({ success: true, contact: saved });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// PATCH /api/recruiters/contacts/:id — Update Contact or Log Follow-Up
router.patch('/contacts/:id', (req, res) => {
  try {
    const existing = jobsDb.getOutreachContactById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Contact not found.' });
    }
    const parsed = ContactPatchSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: parsed.error.issues?.[0]?.message || 'Invalid contact update.'
      });
    }
    const updated = jobsDb.upsertOutreachContact({ ...existing, ...parsed.data, id: existing.id });
    return res.json({ success: true, contact: updated });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// DELETE /api/recruiters/contacts/:id — Delete Contact
router.delete('/contacts/:id', (req, res) => {
  try {
    const deleted = jobsDb.deleteOutreachContact(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Contact not found.' });
    }
    return res.json({ success: true, id: req.params.id });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = { router, computeFollowUpRadar, buildIcsReminder, enforceLinkedInLimit };

import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Phase 38: Pagination, Multi-Criterion Sorting & Board Filter Engine', () => {

  const mockJobs = [
    {
      id: 'job-1',
      title: 'Senior Full Stack Engineer',
      company: 'Acme Corp',
      location: 'Toronto, ON',
      source: 'LinkedIn Jobs',
      score: 92,
      score_breakdown: { skills_match: 95 },
      distance_km: 12,
      is_remote: false,
      created: '2026-10-15T12:00:00Z',
      matched_skills: ['React', 'Node.js', 'PostgreSQL']
    },
    {
      id: 'job-2',
      title: 'Lead Frontend Developer',
      company: 'TechFlow Global',
      location: 'Remote',
      source: 'Adzuna',
      score: 88,
      score_breakdown: { skills_match: 90 },
      distance_km: null,
      is_remote: true,
      created: '2026-10-16T14:30:00Z',
      matched_skills: ['Vue', 'TypeScript', 'Tailwind']
    },
    {
      id: 'job-3',
      title: 'Software Engineer II',
      company: 'Canada Health Systems',
      location: 'Ottawa, ON',
      source: 'Canada Job Bank',
      score: 78,
      score_breakdown: { skills_match: 82 },
      distance_km: 85,
      is_remote: false,
      created: '2026-10-14T09:15:00Z',
      matched_skills: ['Python', 'Django']
    },
    {
      id: 'job-4',
      title: 'Cloud DevOps Architect',
      company: 'Federal Infrastructure',
      location: 'Washington, DC',
      source: 'USAJOBS',
      score: 85,
      score_breakdown: { skills_match: 98 }, // Highest skills match
      distance_km: 350,
      is_remote: false,
      created: '2026-10-17T08:00:00Z', // Newest
      matched_skills: ['AWS', 'Kubernetes', 'Terraform']
    },
    {
      id: 'job-5',
      title: 'Staff Platform Engineer',
      company: 'Indeed Careers',
      location: 'Toronto, ON',
      source: 'Indeed',
      score: 94, // Highest overall score
      score_breakdown: { skills_match: 88 },
      distance_km: 5, // Closest non-remote
      is_remote: false,
      created: '2026-10-12T10:00:00Z',
      matched_skills: ['Go', 'Docker', 'Distributed Systems']
    }
  ];

  it('1. Sorting by Relevance / Total Score orders descending by overall match score', () => {
    const sorted = [...mockJobs].sort((a, b) => {
      const scoreA = Number(a.score ?? a.match_score ?? a.overall_score) || 0;
      const scoreB = Number(b.score ?? b.match_score ?? b.overall_score) || 0;
      return scoreB - scoreA;
    });

    assert.strictEqual(sorted[0].id, 'job-5', 'Highest total score (94) should be first');
    assert.strictEqual(sorted[1].id, 'job-1', 'Second highest (92) should be second');
    assert.strictEqual(sorted[sorted.length - 1].id, 'job-3', 'Lowest score (78) should be last');
  });

  it('2. Sorting by Skill Match % orders descending by skills breakdown percentage', () => {
    const sorted = [...mockJobs].sort((a, b) => {
      const scoreA = Number(a.score_breakdown?.skills_match ?? a.skills_score ?? a.score) || 0;
      const scoreB = Number(b.score_breakdown?.skills_match ?? b.skills_score ?? b.score) || 0;
      return scoreB - scoreA;
    });

    assert.strictEqual(sorted[0].id, 'job-4', 'Highest skill match (98%) should be first');
    assert.strictEqual(sorted[1].id, 'job-1', 'Second highest skill match (95%) should be second');
  });

  it('3. Sorting by Distance prioritizes 100% remote (0 km) followed by closest physical distance', () => {
    const sorted = [...mockJobs].sort((a, b) => {
      const isRemoteA = a.is_remote || /(remote|anywhere|telecommute)/i.test(a.location || '');
      const isRemoteB = b.is_remote || /(remote|anywhere|telecommute)/i.test(b.location || '');
      const distA = isRemoteA ? 0 : (Number(a.distance_km) || 999);
      const distB = isRemoteB ? 0 : (Number(b.distance_km) || 999);
      return distA - distB;
    });

    assert.strictEqual(sorted[0].id, 'job-2', 'Remote job should have effective 0 km distance');
    assert.strictEqual(sorted[1].id, 'job-5', 'Closest physical job (5 km) should be second');
    assert.strictEqual(sorted[sorted.length - 1].id, 'job-4', 'Farthest physical job (350 km) should be last');
  });

  it('4. Sorting by Recency / Date orders newest postings first', () => {
    const sorted = [...mockJobs].sort((a, b) => {
      const dateA = new Date(a.scanned_at || a.created || 0).getTime() || 0;
      const dateB = new Date(b.scanned_at || b.created || 0).getTime() || 0;
      return dateB - dateA;
    });

    assert.strictEqual(sorted[0].id, 'job-4', 'Newest date (Oct 17) should be first');
    assert.strictEqual(sorted[1].id, 'job-2', 'Second newest (Oct 16) should be second');
    assert.strictEqual(sorted[sorted.length - 1].id, 'job-5', 'Oldest date (Oct 12) should be last');
  });

  it('5. Dynamic Board Filter isolation and aggregation', () => {
    const boardCounts = {};
    mockJobs.forEach(j => {
      const src = (j.source || j.job_board || '').trim();
      if (src) boardCounts[src] = (boardCounts[src] || 0) + 1;
    });

    assert.strictEqual(Object.keys(boardCounts).length, 5, 'Should discover 5 unique boards');
    assert.strictEqual(boardCounts['LinkedIn Jobs'], 1);
    assert.strictEqual(boardCounts['Adzuna'], 1);
    assert.strictEqual(boardCounts['Canada Job Bank'], 1);
    assert.strictEqual(boardCounts['USAJOBS'], 1);
    assert.strictEqual(boardCounts['Indeed'], 1);

    // Filter test
    const linkedInOnly = mockJobs.filter(j => j.source === 'LinkedIn Jobs');
    assert.strictEqual(linkedInOnly.length, 1);
    assert.strictEqual(linkedInOnly[0].id, 'job-1');
  });

  it('6. Pagination Slicing & Boundary Clamping Math', () => {
    // Generate 27 mock items
    const manyJobs = Array.from({ length: 27 }, (_, i) => ({ id: `item-${i + 1}`, score: 100 - i }));

    const pageSize = 10;
    const totalItems = manyJobs.length;
    const totalPages = Math.ceil(totalItems / pageSize);
    assert.strictEqual(totalPages, 3, '27 items at 10/page should yield 3 pages');

    // Page 1 slice
    let currentPage = 1;
    let startIdx = (currentPage - 1) * pageSize;
    let endIdx = Math.min(startIdx + pageSize, totalItems);
    let page1 = manyJobs.slice(startIdx, endIdx);
    assert.strictEqual(page1.length, 10);
    assert.strictEqual(page1[0].id, 'item-1');
    assert.strictEqual(page1[9].id, 'item-10');

    // Page 3 slice (remainder page)
    currentPage = 3;
    startIdx = (currentPage - 1) * pageSize;
    endIdx = Math.min(startIdx + pageSize, totalItems);
    let page3 = manyJobs.slice(startIdx, endIdx);
    assert.strictEqual(page3.length, 7, 'Last page should contain remainder 7 items');
    assert.strictEqual(page3[0].id, 'item-21');
    assert.strictEqual(page3[6].id, 'item-27');

    // Out-of-bounds boundary clamping test
    let requestedPage = 5;
    let clampedPage = Math.min(Math.max(1, requestedPage), totalPages);
    assert.strictEqual(clampedPage, 3, 'Page 5 should clamp to max page 3');
  });

  it('7. Applied Pipeline text search and multi-field match (title, company, notes)', () => {
    const mockApplied = [
      { id: 'app-1', title: 'Senior Backend Engineer', company: 'Shopify', location: 'Remote', status: 'Applied', notes: 'Referred by Dave' },
      { id: 'app-2', title: 'Frontend Lead', company: 'Stripe', location: 'Toronto, ON', status: 'Interviewing', notes: 'Screening call scheduled' },
      { id: 'app-3', title: 'Engineering Manager', company: 'Amazon', location: 'Vancouver, BC', status: 'Tailored', notes: '' }
    ];

    // Search query for "dave" (in notes)
    const q1 = 'dave';
    const res1 = mockApplied.filter(a => {
      const text = `${a.title} ${a.company} ${a.location} ${a.notes}`.toLowerCase();
      return text.includes(q1);
    });
    assert.strictEqual(res1.length, 1);
    assert.strictEqual(res1[0].id, 'app-1');

    // Search query for "stripe" (in company)
    const q2 = 'stripe';
    const res2 = mockApplied.filter(a => {
      const text = `${a.title} ${a.company} ${a.location} ${a.notes}`.toLowerCase();
      return text.includes(q2);
    });
    assert.strictEqual(res2.length, 1);
    assert.strictEqual(res2[0].id, 'app-2');
  });

});

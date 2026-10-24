import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

describe('Phase 74: Light-Theme Visual Polish Verification', () => {
  const cssPath = path.resolve('public/css/theme.css');
  const css = fs.readFileSync(cssPath, 'utf8');

  it('contains light mode overrides for modal backdrops and containers', () => {
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal'), 'Must include #applied-confirm-modal backdrop override');
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal > div'), 'Must include #applied-confirm-modal dialog override');
    assert.ok(css.includes('background-color: #FFFFFF !important;'), 'Must have pure white dialog background in light mode');
  });

  it('contains light mode overrides for .bg-[#1C2026] and surface insets', () => {
    assert.ok(css.includes('[data-theme="light"] .bg-\\[\\#1C2026\\]'), 'Must include .bg-[#1C2026] light mode override');
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal #pkg-modal-resume-chip'), 'Must include resume chip light override');
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal #pkg-modal-ats-report-card'), 'Must include ATS report card light override');
  });

  it('contains light mode overrides for tab switch navigation', () => {
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal .bg-\\[\\#111317\\].border-\\[\\#2B3036\\]'), 'Must style tab switch bar');
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal button.text-\\[\\#9AA0A6\\]'), 'Must style inactive tab buttons');
  });

  it('contains light mode overrides for skill pills and action buttons', () => {
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal #pkg-modal-skills-list > div'), 'Must style boost skill pills');
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal #pkg-modal-ats-adjacent-cloud > span'), 'Must style ATS adjacent skill pills');
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal #btn-modal-dl-docx'), 'Must style Word download button');
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal #btn-modal-dl-pdf'), 'Must style PDF download button');
    assert.ok(css.includes('[data-theme="light"] #applied-confirm-modal #btn-pkg-submit'), 'Must style submit button');
  });
});

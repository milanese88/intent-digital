import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLienChecks, lienCheckFromChecklist, applyLienChecklist } from './lienChecks.js';

test('cleans input', () => {
  assert.deepEqual(cleanLienChecks({ taxes: { state: 'clear', note: '  ok ' }, bogus: { state: 'clear' }, title: { state: 'maybe' } }), { taxes: { state: 'clear', note: 'ok', at: null } });
});

test('status from the checklist', () => {
  assert.equal(lienCheckFromChecklist({}).check.status, 'not_available');
  assert.equal(lienCheckFromChecklist({ taxes: { state: 'clear' } }).check.status, 'watch');
  const all = Object.fromEntries(['taxes', 'records', 'municipal', 'title'].map((k) => [k, { state: 'clear' }]));
  assert.equal(lienCheckFromChecklist(all).check.status, 'clear');
  const f = lienCheckFromChecklist({ taxes: { state: 'found', note: '2025 tax certificate, $6,140' } });
  assert.equal(f.check.status, 'red_flag');
  assert.match(f.alert.detail, /^Property taxes: 2025 tax certificate/);
});

test('applies to a cached payload and rescores', () => {
  const payload = { ran_at: 'x', checks: [{ key: 'flood', risk: 75 }, { key: 'liens', status: 'not_available', risk: null }], alerts: [] };
  const out = applyLienChecklist(payload, { taxes: { state: 'found' } }, { computeScore: (cs) => ({ score: cs.filter((c) => c.risk != null).length, level: 'L' }) });
  assert.equal(out.checks[1].status, 'red_flag');
  assert.equal(out.score, 2);
  assert.equal(out.alerts.length, 1);
});

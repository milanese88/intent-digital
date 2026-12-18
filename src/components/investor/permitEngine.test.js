import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toIsoDate, classifyWork, statusKind, normalizePermits, summarizePermits, permitRisk, tablePermitType, fromTableRows } from './permitEngine.js';

const today = '2026-12-18';
const ftl = [
  { number: 'BLD-WIN-23080009', type: 'Window and Door Permit', status: 'Complete', issued: '08/02/2023', expires: '12/07/2023', description: 'REPLACE 11 WINDOWS OPENING + 3 DOOR OPENINGS ALL IMPACT' },
  { number: 'PM-19090745', type: 'Mechanical HVAC Changeout Permit', status: 'Complete', issued: '09/11/2019', description: 'A/C CHANGEOUT' },
  { number: 'PM-16080375', type: 'Window and Door Permit', status: 'Complete', issued: '08/04/2016', description: 'RETROFIT 1 DOOR IN ONE OPENING WITH IMPACT ~NOC' },
  { number: 'PM-10020190', type: 'Re-Roof Permit', status: 'Complete', issued: '02/03/2010', description: 'TILE REROOF 2288 S.F.' },
  { number: 'PM-06031373', type: 'Mechanical HVAC Changeout Permit', status: 'Complete', issued: '03/10/2006', description: 'REPLACE 2.5 TON AC 7 KW HEAT' }
];

test('dates', () => {
  assert.equal(toIsoDate('08/02/2023'), '2023-08-02');
  assert.equal(toIsoDate('2025-06-02T00:00:00'), '2025-06-02');
  assert.equal(toIsoDate(''), null);
});

test('work and status', () => {
  assert.equal(classifyWork({ type: 'Re-Roof Permit' }), 'roof');
  assert.equal(classifyWork({ type: 'Mechanical HVAC Changeout Permit' }), 'hvac');
  assert.equal(classifyWork({ type: 'Window and Door Permit' }), 'windows');
  assert.equal(classifyWork({ type: 'Miscellaneous Building Permit', description: 'TUB TO SHOWER CONVERSION' }), 'remodel');
  assert.equal(statusKind('Complete'), 'closed');
  assert.equal(statusKind('Final'), 'closed');
  assert.equal(statusKind('Expired'), 'expired');
  assert.equal(statusKind('Issued', { expires: '2024-01-01', today }), 'expired');
  assert.equal(statusKind('In Review', { expires: '2024-01-01', today }), 'open');
  assert.equal(statusKind('Closed - Resolved'), 'closed');
});

test('5331 NE 16th Ter summary matches LauderBuild', () => {
  const p = normalizePermits(ftl, { today });
  const s = summarizePermits(p, { today });
  assert.equal(s.count, 5);
  assert.equal(s.openCount + s.expiredCount, 0);
  assert.deepEqual([s.roof.year, s.roof.age, s.roof.material], [2010, 16, 'tile']);
  assert.equal(s.hvac.year, 2019);
  assert.deepEqual([s.windows.year, s.windows.impact], [2023, true]);
  assert.equal(s.last.number, 'BLD-WIN-23080009');
  assert.equal(s.flags.length, 0, 'tile under 20 years: watch only at 17+');
  assert.equal(permitRisk(s).status, 'clear');
});

test('old shingle roof and open permits', () => {
  const p = normalizePermits([
    { number: 'R1', type: 'Roof', status: 'Final', issued: '2008-05-01', description: 'shingle reroof' },
    { number: 'E1', type: 'Electrical Work', status: 'Issued', issued: '2022-01-01', expires: '2022-07-01' },
    { number: 'M1', type: 'Miscellaneous Building Permit', status: 'In Review', applied: '2025-11-25' }
  ], { today });
  const s = summarizePermits(p, { today, codeCases: normalizePermits([{ number: 'C1', type: 'Code Enforcement', status: 'Open' }], { today }) });
  assert.equal(s.expiredCount, 1);
  assert.equal(s.openCount, 1);
  assert.equal(s.openCodeCount, 1);
  assert.deepEqual(s.flags.map((f) => f.key), ['open_permits', 'code_cases', 'roof_age']);
  assert.equal(permitRisk(s).status, 'red_flag');
});

test('table round trip', () => {
  assert.equal(tablePermitType('hvac'), 'mep');
  assert.equal(tablePermitType('windows'), 'remodel');
  const [r] = fromTableRows([{ permit_number: 'X', permit_type: 'roof', status: 'completed', issue_date: '2010-02-03', description: '[Re-Roof Permit \u00b7 Complete] Tile reroof', source: 'report' }]);
  assert.deepEqual([r.type, r.status, r.description, r.issued], ['Re-Roof Permit', 'Complete', 'Tile reroof', '2010-02-03']);
});

test('dates from the database (Date objects) survive', () => {
  assert.equal(toIsoDate(new Date('2010-02-03T00:00:00Z')), '2010-02-03');
  const [r] = fromTableRows([{ permit_number: 'PM-10020190', permit_type: 'roof', status: 'completed', issue_date: new Date('2010-02-03T00:00:00Z'), description: '[Re-Roof Permit \u00b7 Complete] Tile reroof 2288 sq ft', source: 'report' }]);
  const s = summarizePermits(normalizePermits([r], { today }), { today });
  assert.equal(s.roof.year, 2010);
  assert.equal(s.roof.material, 'tile');
  assert.equal(s.last.date, '2010-02-03');
});

import { zoningRelief } from './permitEngine.js';
test('code case statuses and zoning relief', () => {
  assert.equal(statusKind('Complied'), 'closed');
  assert.equal(statusKind('Approved'), 'closed');
  const z = zoningRelief(normalizePermits([
    { number: 'PLN-ZONV-1', type: 'Z- Zoning Verification Letter', status: 'Complete' },
    { number: 'PLN-BOA-1', type: 'Z- Board of Adjustment (BOA)', status: 'In Review', applied: '2026-11-01' },
    { number: 'PLN-VAR-1', type: 'Z-Zoning Variance', status: 'Approved', issued: '2019-01-01' }
  ], { today }));
  assert.equal(z.count, 2);
  assert.equal(z.pending.length, 1);
});

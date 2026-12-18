import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAssistantContext, compact, pickSetbacks } from './assistantContext.js';

test('compact drops empties and rounds', () => {
  assert.deepEqual(compact({ a: null, b: '', c: 1.234567, d: [], e: { f: undefined } }), { c: 1.23 });
});

test('builds only sections that have facts', () => {
  const { sheet, sections } = buildAssistantContext({
    property: { address: '5331 NE 16th Ter', city: 'Fort Lauderdale', sqft: 1820, list_price: '575000' },
    comps: [{ address: '1 A St', sold_price: 690000, sqft: 2000 }],
    flood: { zone: 'AE', isSFHA: true }
  });
  assert.deepEqual(sections, ['property', 'comps', 'flood']);
  assert.equal(sheet.property.list_price, 575000);
  assert.equal(sheet.comps.sold[0].price_per_sqft, 345);
  assert.equal(sheet.flood.special_flood_hazard_area, true);
});

test('best move keeps ranking and gates', () => {
  const { sheet } = buildAssistantContext({
    bestMove: {
      isComplete: true,
      winner: { name: 'Live there as is', score: 77 },
      summary: 'Best as a home.',
      moves: [{ name: 'Flip', score: 30, word: 'Weak', gates: ['Needs $120,000, above your $100,000'], cashIn: 120000 }],
      comps: { low: 579123, high: 873456 }
    }
  });
  assert.equal(sheet.best_move.winner.score, 77);
  assert.equal(sheet.best_move.moves[0].blocked_by, 'Needs $120,000, above your $100,000');
  assert.equal(sheet.best_move.estimated_value_low, 579000);
});

test('deal inputs unwrap touched values and skip before', () => {
  const { sheet } = buildAssistantContext({
    strategyInputs: { flip: { arv: { value: 800000, touched: true }, rehabBudget: 60000, before: { arv: 1 } } }
  });
  assert.deepEqual(sheet.deal, { flip: { arv: 800000, rehabBudget: 60000 } });
});

test('setbacks summary reads the finder result', () => {
  const sb = pickSetbacks({
    measuredFrom: 'map', confidence: 'medium', lotSqft: 7494, lotWidth: 103, lotDepth: 80,
    houseFootprintSqft: 1850, totalFootprintSqft: 1850, coveragePct: 0.2469,
    rows: [{ key: 'rear', label: 'Rear', need: 15, have: 22.44, status: 'room' }],
    groundRoomSqft: 700, groundLimitedBy: 'setbacks', room: { behind: 520, sides: 180, behindDepth: 7.44, envWidth: 70 },
    floorRoomSqft: 4100, warnings: ['Side yards grow']
  }, { covered: true, city: 'Fort Lauderdale', code: 'RS-8', codeName: 'ULDR' });
  const { sheet, sections } = buildAssistantContext({ setbacks: sb });
  assert.deepEqual(sections, ['setbacks']);
  assert.equal(sheet.setbacks.lot_coverage_now_pct, 24.7);
  assert.equal(sheet.setbacks.rule_vs_today[0].today, 22.4);
  assert.equal(sheet.setbacks.room_behind_house_sqft, 520);
  assert.equal(sheet.setbacks.measured_from, 'county map outline (about ±2 ft)');
});

import { pickPermits } from './assistantContext.js';
import { normalizePermits, summarizePermits } from './permitEngine.js';
test('permits section for the assistant', () => {
  const permits = normalizePermits([{ number: 'PM-10020190', type: 'Re-Roof Permit', status: 'Complete', issued: '02/03/2010', description: 'TILE REROOF 2288 S.F.' }]);
  const ctx = { connected: true, city: 'Fort Lauderdale', sourceName: 'LauderBuild', checkedAt: '2026-12-18T15:00:00Z', codeCasesChecked: true, codeCases: [], permits, summary: summarizePermits(permits, { today: '2026-12-18' }) };
  const { sheet, sections } = buildAssistantContext({ permits: ctx });
  assert.deepEqual(sections, ['permits']);
  assert.equal(sheet.permits.roof.year, 2010);
  assert.equal(sheet.permits.roof.material, 'tile');
  assert.equal(sheet.permits.code_cases.open, 0);
  assert.match(sheet.permits.source, /\(LauderBuild\), checked 2026-12-18/);
  assert.equal(pickPermits({ city: 'Boca Raton', connected: false }).status, 'not connected for Boca Raton');
});

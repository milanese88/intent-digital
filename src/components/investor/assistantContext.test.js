import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAssistantContext, compact } from './assistantContext.js';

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

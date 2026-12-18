import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAdditions, newAddition, changeAdditionType, rehabWithAdditions, ADDITION_TYPES } from './additionsEngine.js';

test('newAddition uses the type defaults', () => {
  const a = newAddition('bed_bath');
  const t = ADDITION_TYPES.find((x) => x.id === 'bed_bath');
  assert.equal(a.sqft, t.sqft);
  assert.equal(a.costPsf, t.costPsf);
  assert.equal(a.beds, 1);
  assert.equal(a.baths, 1);
  const b = changeAdditionType(a, 'bathroom');
  assert.equal(b.id, a.id);
  assert.equal(b.beds, 0);
  assert.equal(b.baths, 1);
});

test('computeAdditions: cost, new sq ft and price-per-sq-ft value', () => {
  const r = computeAdditions({
    additions: [{ type: 'bed_bath', sqft: 260, costPsf: 325, beds: 1, baths: 1 }],
    baseSqft: 1509, baseBeds: 3, baseBaths: 2, baseValue: 695000, valuePpsf: 461,
    glaRate: 148, bedAdjustment: 10000, bathAdjustment: 7500, softCostPct: 10, contingencyPct: 10
  });
  assert.equal(r.addedSqft, 260);
  assert.equal(r.newSqft, 1769);
  assert.equal(r.newBeds, 4);
  assert.equal(r.newBaths, 3);
  assert.equal(r.hardCost, 84500);
  assert.equal(r.softCost, 8450);
  assert.equal(r.contingency, 9295);
  assert.equal(r.totalCost, 102245);
  assert.equal(r.valueByPpsf, 461 * 1769);
  assert.equal(r.valueByAppraiser, 695000 + 260 * 148 + 10000 + 7500);
  assert.equal(r.method, 'ppsf');
  assert.equal(r.valueAfter, r.valueByPpsf);
  assert.equal(r.valueAdded, r.valueByPpsf - 695000);
  assert.equal(r.netGain, r.valueAdded - r.totalCost);
});

test('computeAdditions: appraiser method and garage conversion takes the garage off', () => {
  const r = computeAdditions({
    additions: [{ type: 'garage_conversion', sqft: 400, costPsf: 120, beds: 1, baths: 0 }],
    baseSqft: 1500, baseValue: 600000, glaRate: 150, bedAdjustment: 10000, bathAdjustment: 7500,
    garageAdjustment: 15000, softCostPct: 0, contingencyPct: 0, method: 'appraiser'
  });
  assert.equal(r.method, 'appraiser');
  assert.equal(r.valueAfter, 600000 + 400 * 150 + 10000 - 15000);
  assert.equal(r.losesGarage, true);
  assert.ok(r.warnings.some((w) => /garage/i.test(w)));
});

test('computeAdditions: no value yet means no value after, cost still shown', () => {
  const r = computeAdditions({ additions: [{ type: 'bedroom', sqft: 150, costPsf: 275 }], baseSqft: 1500 });
  assert.equal(r.totalCost, Math.round(150 * 275 * 1.1 * 1.1));
  assert.equal(r.valueAfter, null);
  assert.equal(r.netGain, null);
});

test('rehabWithAdditions never double counts', () => {
  assert.equal(rehabWithAdditions(50000, 0, 100000), 150000);
  assert.equal(rehabWithAdditions(150000, 100000, 120000), 170000);
  assert.equal(rehabWithAdditions(170000, 120000, 0), 50000);
  assert.equal(rehabWithAdditions('', 0, 30000), 30000);
});

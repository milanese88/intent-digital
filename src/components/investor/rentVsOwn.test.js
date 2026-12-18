import test from 'node:test';
import assert from 'node:assert/strict';
import { rentVsOwn } from './rentVsOwn.js';

const live = { currentRentMo: 2400, monthlyPi: 2600, monthlyMip: 250, homesteadTaxMo: 450, liveInInsuranceMo: 500, hoaMonthly: 0, creditedOtherUnitsRentMo: 0, year1Principal: 4200, year1Appreciation: 12000, liveInYears: 2, valueAfterReno: 400000 };

test('per year: rent x12 against the full cost of owning', () => {
  const r = rentVsOwn(live, 'year');
  assert.equal(r.rent, 28800);
  assert.equal(r.own, (2600 + 250 + 450 + 500) * 12);
  assert.equal(r.extra, 45600 - 28800);
  assert.equal(r.principal, 4200);
  assert.equal(r.netAfterPrincipal, 16800 - 4200);
  assert.equal(r.netAfterEquity, 12600 - 12000);
  assert.deepEqual(r.lines.map((l) => l.key), ['pi', 'mip', 'tax', 'ins']);
  assert.deepEqual(r.overLiveIn, { rent: 57600, own: 91200 });
  assert.equal(r.upkeepYr, 4000);
});

test('per month and the other units credit', () => {
  const r = rentVsOwn({ ...live, creditedOtherUnitsRentMo: 1500 }, 'month');
  assert.equal(r.own, 3800 - 1500);
  assert.equal(r.extra, 2300 - 2400);
  assert.equal(r.principal, 350);
  assert.equal(r.lines.at(-1).value, -1500);
});

test('no rent entered asks for it', () => {
  assert.equal(rentVsOwn({ ...live, currentRentMo: 0 }).hasRent, false);
  assert.equal(rentVsOwn(null), null);
});

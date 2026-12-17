import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBestMove, resolveAssumptions, scale, scoreWord } from './bestMoveEngine.js';

const investor = {
  purchasePrice: 530000, loanType: 'conventional_investment', downPaymentPct: 25, interestRatePct: 7.25,
  loanTermYears: 30, propertyTaxesYr: 10600, insuranceYr: '', floodInsuranceYr: 2400, isFloodEnabled: true, hoaMo: 0
};
const baseArgs = (over = {}) => ({
  property: { sqft: 1509, county: 'Broward', list_price: 575000 },
  strategyInputs: {
    rental: { ...investor, monthlyRent: '' },
    flip: { ...investor, loanType: 'hard_money', downPaymentPct: 10, interestRatePct: 11, loanTermYears: 1, isInterestOnly: true, holdingMonths: 6, sellingCostsPct: 8 },
    brrrr: { ...investor },
    live_in: { purchasePrice: 530000, currentRentMo: 2400, liveInYears: 2, floodInsuranceYr: 2400, homeownerInsuranceYr: 6000, marketRentMo: '' }
  },
  profile: { liquid_cash: 100000 },
  appraisalAsIs: 695000,
  asIsGrid: { confidencePct: 76, confidenceScore: 'High', rangeLow: 579000, rangeHigh: 873000, usedComps: new Array(7) },
  market: { ppsf_change_pct: -1.6, sales_last_12m: 369, distressed_share_pct: 1.6 },
  isSFHA: true,
  floodZone: 'AE',
  ...over
});

test('scale: piecewise linear and clamped at the ends', () => {
  assert.equal(scale(5, [[0, 0], [10, 100]]), 50);
  assert.equal(scale(-5, [[0, 0], [10, 100]]), 0);
  assert.equal(scale(50, [[0, 0], [10, 100]]), 100);
  assert.equal(scale(null, [[0, 0], [10, 100]]), null);
});

test('scoreWord bands', () => {
  assert.equal(scoreWord(80), 'Strong');
  assert.equal(scoreWord(60), 'Workable');
  assert.equal(scoreWord(45), 'Thin');
  assert.equal(scoreWord(30), 'Weak');
  assert.equal(scoreWord(10), 'Doesn\u2019t work');
  assert.equal(scoreWord(null), 'Needs data');
});

test('resolveAssumptions: estimates a renovation and value when none entered', () => {
  const a = resolveAssumptions({ property: { sqft: 1509 }, strategyInputs: { live_in: { purchasePrice: 530000 } }, appraisalAsIs: 695000 });
  assert.equal(a.price, 530000);
  assert.equal(a.rehabSource, 'estimated');
  assert.equal(a.rehab, 60000);
  assert.equal(a.arvSource, 'estimated');
  assert.equal(a.arv, 755000);
});

test('resolveAssumptions: entered values win over estimates', () => {
  const a = resolveAssumptions({
    property: { sqft: 1509 },
    strategyInputs: { flip: { purchasePrice: 500000, rehabBudget: 90000, arv: 800000 }, rental: { monthlyRent: 4200 } },
    appraisalAsIs: 695000
  });
  assert.equal(a.rehab, 90000);
  assert.equal(a.arv, 800000);
  assert.equal(a.rent, 4200);
  assert.equal(a.rentSource, 'entered');
});

test('buildBestMove: ranks every move, winner first, needs-data moves last', () => {
  const r = buildBestMove(baseArgs());
  assert.equal(r.isComplete, true);
  assert.ok(r.moves.length >= 6);
  assert.equal(r.moves[0], r.winner);
  const scored = r.moves.filter((m) => m.score != null);
  for (let i = 1; i < scored.length; i += 1) assert.ok(scored[i - 1].score >= scored[i].score);
  const firstNull = r.moves.findIndex((m) => m.score == null);
  if (firstNull >= 0) assert.ok(r.moves.slice(firstNull).every((m) => m.score == null));
  assert.ok(r.missing.some((m) => m.key === 'rent'));
});

test('buildBestMove: a move that needs more cash than you have is capped', () => {
  const r = buildBestMove(baseArgs());
  const flip = r.moves.find((m) => m.key === 'flip');
  assert.ok(flip.cashIn > 100000);
  assert.ok(flip.score <= 35);
  assert.ok(flip.gates.length > 0);
});

test('buildBestMove: with rent every move is scored and a rent break-even is given', () => {
  const args = baseArgs();
  args.strategyInputs.rental.monthlyRent = 4000;
  const r = buildBestMove(args);
  assert.ok(r.moves.every((m) => m.score != null));
  const rentChange = r.changes.find((c) => c.key === 'rent');
  if (rentChange) assert.match(rentChange.strong, /^Rent of \$[\d,]+ a month or more$/);
});

test('buildBestMove: no price means no ranking', () => {
  const r = buildBestMove({ property: {}, strategyInputs: {} });
  assert.equal(r.isComplete, false);
  assert.ok(r.hint);
});

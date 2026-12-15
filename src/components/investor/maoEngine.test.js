import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MAO_GLOBAL_DEFAULTS,
  MAO_DISCLAIMER,
  assessArvConfidence,
  buildInitialMaoInputs,
  validateMaoInputs,
  calculateFlipMao,
  calculateRentalMao,
  calculateBrrrrMao,
  calculateLiveInFhaMao,
  calculateMao,
  buildMaoSensitivityMatrix,
  formatMaoBadgeSummary,
  comparePropertiesByMaoGap
} from './maoEngine.js';

const BASE_FLIP_INPUTS = {
  ...DEFAULT_MAO_GLOBAL_DEFAULTS,
  strategy: 'flip',
  county: 'Broward',
  units: 1,
  floodZone: 'X',
  floodSfha: false,
  askingPrice: 460000,
  arv: 600000,
  sqft: 1800,
  rehabMode: 'lump_sum',
  rehabLumpSum: 50000,
  contingencyPct: 10, // totalRehab = 55,000
  buyClosingPct: 2,
  sellClosingPct: 7,
  monthsHeld: 6,
  monthlyTaxes: 600,
  monthlyInsurance: 350,
  monthlyFloodInsurance: 200,
  monthlyUtilities: 300,
  monthlyHoa: 0,
  loanType: 'hard_money',
  ltvPct: 80,
  ratePct: 10.5,
  pointsPct: 2,
  termYears: 1,
  interestOnly: true,
  rehabFinancedPct: 100,
  flipProfitMode: 'pct',
  flipTargetProfitPct: 15, // 15% of 600k = 90,000 > 35,000 floor
  flipMinProfitFloor: 35000,
  flipTargetProfitDollar: 50000
};

test('Flip MAO: exact algebraic plug-back matches target profit, supports %/floor/$ toggle, zero rehab, AE flood, negative MAO', () => {
  const res = calculateFlipMao(BASE_FLIP_INPUTS);
  assert.equal(res.ready, true);
  assert.equal(res.strategy, 'flip');
  assert.ok(res.mao > 0);
  // Plug-back verification: projected profit at MAO is within $5 rounding of targetProfit ($90,000)
  assert.equal(res.summaryMetrics.targetProfit, 90000);
  assert.ok(Math.abs(res.summaryMetrics.projectedProfit - 90000) <= 5);
  // 70% rule quick check: 600,000 * 0.70 - 55,000 = 365,000
  assert.equal(res.seventyPercentRule, 365000);
  assert.equal(res.askExceedsMao, res.askingPrice > res.mao);

  // Min dollar floor triggers when ARV * % < floor
  const floorRes = calculateFlipMao({
    ...BASE_FLIP_INPUTS,
    arv: 200000,
    rehabLumpSum: 10000,
    flipTargetProfitPct: 10, // 20,000 < 35,000 floor
    flipMinProfitFloor: 35000
  });
  assert.equal(floorRes.summaryMetrics.targetProfit, 35000);

  // Fixed $ profit mode toggle
  const dollarRes = calculateFlipMao({
    ...BASE_FLIP_INPUTS,
    flipProfitMode: 'dollar',
    flipTargetProfitDollar: 65000
  });
  assert.equal(dollarRes.summaryMetrics.targetProfit, 65000);
  assert.ok(dollarRes.mao > res.mao);

  // Zero rehab edge case
  const zeroRehab = calculateFlipMao({
    ...BASE_FLIP_INPUTS,
    rehabMode: 'lump_sum',
    rehabLumpSum: 0,
    loanType: 'cash',
    ltvPct: 0
  });
  assert.equal(zeroRehab.rehab.totalRehab, 0);
  assert.equal(zeroRehab.summaryMetrics.financingCosts, 0);
  // Cash formula check: (600000 - 42000 - 0 - 7500 - 90000) / 1.02 = 451470.59
  assert.equal(zeroRehab.mao, 451471);

  // AE flood zone adds flood insurance holding line
  const floodRes = calculateFlipMao({
    ...BASE_FLIP_INPUTS,
    floodZone: 'AE',
    floodSfha: true,
    monthlyFloodInsurance: 250
  });
  assert.equal(
    floodRes.summaryMetrics.holdingCosts,
    res.summaryMetrics.holdingCosts + 250 * 6
  );
  assert.ok(floodRes.flags.some((f) => /AE/i.test(f.text)));

  // Negative MAO when costs + target exceed ARV
  const negRes = calculateFlipMao({
    ...BASE_FLIP_INPUTS,
    arv: 150000,
    rehabLumpSum: 140000
  });
  assert.equal(negRes.ready, true);
  assert.ok(negRes.mao < 0);
  assert.equal(negRes.isNegativeMao, true);
  assert.ok(negRes.flags.some((f) => f.severity === 'red_flag'));
});

test('Rental MAO: solves lower of Cash-on-Cash and DSCR prices using exact NOI, handles zero rehab and negative NOI', () => {
  const rentalInputs = {
    ...DEFAULT_MAO_GLOBAL_DEFAULTS,
    strategy: 'rental',
    askingPrice: 350000,
    arv: 390000,
    sqft: 1500,
    rehabMode: 'lump_sum',
    rehabLumpSum: 20000,
    contingencyPct: 10, // 22,000 total rehab
    buyClosingPct: 2,
    loanType: 'conventional',
    ltvPct: 75,
    ratePct: 7.0,
    pointsPct: 0,
    termYears: 30,
    interestOnly: false,
    monthlyRent: 3600,
    vacancyPct: 5,
    maintenancePct: 5,
    capexPct: 5,
    managementPct: 8,
    monthlyTaxes: 450,
    monthlyInsurance: 300,
    monthlyFloodInsurance: 200,
    floodZone: 'X',
    floodSfha: false,
    monthlyHoa: 0,
    rentalTargetCocPct: 8,
    rentalMinDscr: 1.25
  };

  const res = calculateRentalMao(rentalInputs);
  assert.equal(res.ready, true);
  assert.ok(res.mao > 0);
  const { pDscr, pCoc, annualNoi, actualDscr, actualCocPct } = res.summaryMetrics;
  assert.equal(res.mao, Math.min(pDscr, pCoc));
  // NOI = 43200 - 43200*0.23 - 12*(450+300) = 43200 - 9936 - 9000 = 24264
  assert.equal(annualNoi, 24264);
  assert.ok(actualDscr >= 1.24, `Expected actual DSCR >= 1.25, got ${actualDscr}`);
  assert.ok(actualCocPct >= 7.9, `Expected actual CoC >= 8%, got ${actualCocPct}`);

  // All-cash purchase -> DSCR unbounded, CoC binds cleanly
  const cashRental = calculateRentalMao({
    ...rentalInputs,
    loanType: 'cash',
    ltvPct: 0,
    rehabLumpSum: 0
  });
  assert.equal(cashRental.summaryMetrics.pDscr, null);
  assert.ok(cashRental.mao > 0);

  // Negative NOI when rent cannot cover fixed expenses
  const negNoi = calculateRentalMao({
    ...rentalInputs,
    monthlyRent: 400,
    monthlyTaxes: 600
  });
  assert.ok(negNoi.summaryMetrics.annualNoi <= 0);
  assert.ok(negNoi.flags.some((f) => f.severity === 'red_flag'));

  // Missing rent prompts gracefully instead of NaN
  const missingRent = calculateRentalMao({
    ...rentalInputs,
    monthlyRent: null
  });
  assert.equal(missingRent.ready, false);
  assert.equal(missingRent.mao, null);
  assert.ok(missingRent.missingInputs.some((m) => m.key === 'monthlyRent'));
});

test('BRRRR MAO: solves refi proceeds + cash left equation and reports actual cash left at MAO', () => {
  const brrrrInputs = {
    ...DEFAULT_MAO_GLOBAL_DEFAULTS,
    strategy: 'brrrr',
    askingPrice: 400000,
    arv: 550000,
    sqft: 1800,
    rehabMode: 'lump_sum',
    rehabLumpSum: 60000,
    contingencyPct: 10, // 66,000 total rehab
    buyClosingPct: 2,
    monthsHeld: 6,
    monthlyTaxes: 550,
    monthlyInsurance: 350,
    monthlyFloodInsurance: 200,
    floodZone: 'X',
    floodSfha: false,
    monthlyUtilities: 300,
    monthlyHoa: 0,
    loanType: 'hard_money',
    ltvPct: 80,
    ratePct: 10.5,
    pointsPct: 2,
    termYears: 1,
    interestOnly: true,
    rehabFinancedPct: 100,
    refiLtvPct: 75,
    refiClosingPct: 2,
    refiRatePct: 7.0,
    refiTermYears: 30,
    brrrrTargetCashLeft: 10000,
    monthlyRent: 4200
  };

  const res = calculateBrrrrMao(brrrrInputs);
  assert.equal(res.ready, true);
  assert.ok(res.mao > 0);
  // Actual cash left at MAO must match brrrrTargetCashLeft within rounding
  assert.ok(Math.abs(res.summaryMetrics.actualCashLeftAtMao - 10000) <= 10);
  assert.equal(res.summaryMetrics.grossRefiLoan, Math.round(550000 * 0.75));
  assert.ok(res.summaryMetrics.postRefiDscr > 0);

  // Zero rehab
  const zeroRehabBrrrr = calculateBrrrrMao({
    ...brrrrInputs,
    rehabLumpSum: 0
  });
  assert.ok(zeroRehabBrrrr.mao > res.mao);
});

test('Live-in FHA MAO: solves max monthly payment cap, enforces county FHA loan limit, shows 3.5% down, flags >limit and >203k threshold', () => {
  const profile = {
    credit_tier: '740-759',
    mao_defaults: {
      fha203kRehabThreshold: 75000
    }
  };

  const liveInInputs = {
    ...DEFAULT_MAO_GLOBAL_DEFAULTS,
    strategy: 'live_in',
    county: 'Broward',
    units: 1,
    askingPrice: 520000,
    arv: 580000,
    sqft: 1800,
    rehabMode: 'lump_sum',
    rehabLumpSum: 20000,
    contingencyPct: 10, // 22,000 <= 75,000
    downPaymentPct: 3.5,
    ratePct: 6.25,
    termYears: 30,
    monthlyTaxes: 650,
    monthlyInsurance: 350,
    monthlyFloodInsurance: 200,
    floodZone: 'X',
    floodSfha: false,
    monthlyHoa: 150,
    liveInMaxMonthlyPayment: 4200,
    fha203kRehabThreshold: 75000
  };

  const res = calculateLiveInFhaMao(liveInInputs, {}, profile);
  assert.equal(res.ready, true);
  assert.ok(res.mao > 0);
  // Payment at MAO must be <= max monthly payment (within $5 integer rounding)
  assert.ok(res.summaryMetrics.totalMonthlyPaymentAtMao <= 4205);
  assert.equal(res.summaryMetrics.downPaymentAtMao, Math.round(res.mao * 0.035));
  assert.equal(res.summaryMetrics.needs203k, false);
  assert.equal(res.summaryMetrics.usesLimited203k, true);

  // High budget + high asking price exceeds Broward 1-unit FHA limit ($667,000 / 0.965 = $691,191)
  const overLimit = calculateLiveInFhaMao(
    {
      ...liveInInputs,
      askingPrice: 820000,
      liveInMaxMonthlyPayment: 8000
    },
    {},
    profile
  );
  assert.equal(overLimit.summaryMetrics.cappedByFhaLimit, true);
  assert.equal(overLimit.summaryMetrics.askExceedsFhaLimit, true);
  assert.equal(overLimit.mao, Math.floor(667000 / 0.965));
  assert.ok(overLimit.flags.some((f) => /FHA limit/i.test(f.text)));

  // Rehab above custom 203(k) threshold flags Standard 203(k)
  const heavyRehab = calculateLiveInFhaMao(
    {
      ...liveInInputs,
      rehabLumpSum: 90000, // 99,000 with 10% contingency > 75,000
      fha203kRehabThreshold: 75000
    },
    {},
    profile
  );
  assert.equal(heavyRehab.summaryMetrics.needs203k, true);
  assert.ok(heavyRehab.flags.some((f) => /203\(k\)/i.test(f.text)));
});

test('Validation rejects negative numbers and out-of-range LTV, and sensitivity grid produces 5x4 ARV x Rehab matrix', () => {
  const bad = validateMaoInputs('flip', {
    ...BASE_FLIP_INPUTS,
    ltvPct: 110,
    monthlyTaxes: -50
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.ltvPct);
  assert.ok(bad.errors.monthlyTaxes);

  const matrix = buildMaoSensitivityMatrix({
    strategy: 'flip',
    inputs: BASE_FLIP_INPUTS
  });
  assert.equal(matrix.rows.length, 5);
  assert.equal(matrix.rehabCols.length, 4);
  const baseCell = matrix.rows[2].cells[0];
  assert.equal(baseCell.isBaseCell, true);
  assert.equal(baseCell.mao, calculateFlipMao(BASE_FLIP_INPUTS).mao);
  // Higher ARV -> higher MAO; higher Rehab -> lower MAO
  assert.ok(matrix.rows[4].cells[0].mao > matrix.rows[0].cells[0].mao);
  assert.ok(matrix.rows[2].cells[3].mao < matrix.rows[2].cells[0].mao);
});

test('assessArvConfidence flags thin/stale comps, buildInitialMaoInputs tracks input sources & rent fallback, and ranking sorts best gap first', () => {
  const thin = assessArvConfidence({
    comps: [
      { id: 1, address: '100 Main', sold_price: 500000, sold_date: '2026-11-01', include_in_valuation: true }
    ],
    effectiveDate: new Date('2026-12-15')
  });
  assert.equal(thin.isLowConfidence, true);
  assert.equal(thin.compCount, 1);

  const stale = assessArvConfidence({
    comps: [
      { id: 1, sold_price: 500000, sold_date: '2025-01-01' },
      { id: 2, sold_price: 510000, sold_date: '2025-02-01' },
      { id: 3, sold_price: 520000, sold_date: '2026-10-01' }
    ],
    effectiveDate: new Date('2026-12-15')
  });
  assert.equal(stale.isLowConfidence, true);
  assert.equal(stale.staleCompCount, 2);

  // Rent fallback from locationData Census tract median rent + source attribution
  const init = buildInitialMaoInputs({
    property: {
      id: 'p1',
      list_price: 450000,
      sqft: 1800,
      county: 'Palm Beach',
      just_value: 400000,
      strategy: 'rental',
      flood_zone: 'AE',
      flood_sfha: true
    },
    locationData: { people_housing: { tract: { median_rent: 3150 } } },
    profile: { mao_defaults: { buyClosingPct: 2.5, fha203kRehabThreshold: 60000 } }
  });
  assert.equal(init.inputs.monthlyRent, 3150);
  assert.equal(init.inputs.isHighRiskFlood, true);
  assert.equal(init.inputs.fha203kRehabThreshold, 60000);
  assert.equal(init.fieldSources.askingPrice, 'property');
  assert.equal(init.fieldSources.buyClosingPct, 'defaults');

  const calc = calculateMao({ strategy: 'flip', inputs: BASE_FLIP_INPUTS, fieldSources: init.fieldSources });
  assert.ok(calc.steps.every((s) => ['property', 'defaults', 'edited', 'calculated'].includes(s.source)));

  // Badge formatting & ranking
  const propGood = {
    id: 'a',
    strategy: 'flip',
    list_price: 380000,
    mao_result: { ready: true, strategy: 'flip', mao: 420000 }
  };
  const propOver = {
    id: 'b',
    strategy: 'flip',
    list_price: 460000,
    mao_result: {
      ready: true,
      strategy: 'flip',
      mao: 420000,
      arvConfidence: { isLowConfidence: true, warningText: 'Only 1 comp' }
    }
  };
  const propMissing = { id: 'c', strategy: 'flip', list_price: 500000 };

  const badgeOver = formatMaoBadgeSummary({ property: propOver });
  assert.equal(badgeOver.label, 'MAO $420,000 | $40K over ask');
  assert.equal(badgeOver.tone, 'over_ask');
  assert.equal(badgeOver.isLowConfidence, true);

  const badgeGood = formatMaoBadgeSummary({ property: propGood });
  assert.equal(badgeGood.label, 'MAO $420,000 | $40K under ask');
  assert.equal(badgeGood.tone, 'under_ask');

  const sorted = [propMissing, propOver, propGood].sort((a, b) => comparePropertiesByMaoGap(a, b));
  assert.deepEqual(sorted.map((p) => p.id), ['a', 'b', 'c']);
  assert.equal(MAO_DISCLAIMER, 'Estimates for analysis only, not financial advice.');
});

import fs from 'node:fs';
import path from 'node:path';
import { CANONICAL_MIGRATION_ORDER, MIGRATION_SCHEMA_SIGNATURES } from '../../../scripts/db/_lib.mjs';

test('add_mao_columns.sql migration is registered, idempotent, enables RLS, revokes anon/authenticated, and has zero test rows', () => {
  const sqlPath = path.resolve(process.cwd(), 'migrations/add_mao_columns.sql');
  assert.ok(fs.existsSync(sqlPath), 'migrations/add_mao_columns.sql must exist');
  const sqlText = fs.readFileSync(sqlPath, 'utf8');

  assert.ok(CANONICAL_MIGRATION_ORDER.includes('add_mao_columns.sql'));
  const sig = MIGRATION_SCHEMA_SIGNATURES['add_mao_columns.sql'];
  assert.ok(sig?.tables?.includes('mao_history'));
  assert.ok(sig?.indexes?.includes('idx_mao_history_owner_property'));

  assert.match(sqlText, /ADD COLUMN IF NOT EXISTS mao_assumptions/i);
  assert.match(sqlText, /ADD COLUMN IF NOT EXISTS mao_result/i);
  assert.match(sqlText, /ADD COLUMN IF NOT EXISTS mao_updated_at/i);
  assert.match(sqlText, /ADD COLUMN IF NOT EXISTS mao_defaults/i);
  assert.match(sqlText, /CREATE TABLE IF NOT EXISTS mao_history/i);
  assert.match(sqlText, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sqlText, /REVOKE ALL ON mao_history FROM anon,\s*authenticated/i);
  assert.doesNotMatch(sqlText, /\bINSERT\s+INTO\b/i, 'migration must contain zero test rows');
});


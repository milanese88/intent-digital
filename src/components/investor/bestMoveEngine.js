/**
 * Best move engine
 * ----------------
 * Runs one property through every strategy the Studio already knows and ranks them.
 *
 *   Live there (as is) · Live in and add value (FHA 203k) · Live in, then sell (year 2)
 *   Live in, rent it, buy a second · Flip · BRRRR · Buy and hold rental
 *
 * Each move is scored 0–100:  location 30% · comps 30% · return 40%,
 * then checked against the buyer's cash and the FHA loan limit.
 *
 * Every figure comes from the existing engines in underwriting.js. This file only
 * lines the strategies up on the same assumptions (price, rent, renovation, value)
 * so they can be compared fairly, and explains the result in plain words.
 *
 * Pure functions, no React. Estimates for analysis only, not financial advice.
 */
import {
  underwriteFlip,
  underwriteRental,
  underwriteBrrrr,
  underwriteLiveInPlan
} from './underwriting.js';

export const BEST_MOVE_WEIGHTS = { location: 0.3, comps: 0.3, return: 0.4 };
export const BEST_MOVE_DISCLAIMER = 'Estimates for analysis only, not financial advice.';

// Light renovation estimate used only when no budget has been entered anywhere ($/sf).
const ESTIMATED_RENO_PER_SF = 40;
const LIMITED_203K_MAX = 75000;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const n = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const pos = (v) => { const x = n(v); return x != null && x > 0 ? x : null; };
const clamp = (x, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
const safe = (fn) => { try { return fn(); } catch (e) { return null; } };
const frac = (v) => { const x = n(v); if (x == null) return null; return Math.abs(x) > 1.5 ? x / 100 : x; };

/** Piecewise-linear map of x through [[x0, s0], [x1, s1], ...] (points sorted by x). */
export function scale(x, points) {
  if (x == null || Number.isNaN(x)) return null;
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i += 1) {
    const [x1, s1] = points[i];
    const [x0, s0] = points[i - 1];
    if (x <= x1) return s0 + ((x - x0) / (x1 - x0)) * (s1 - s0);
  }
  return points[points.length - 1][1];
}

function weighted(parts) {
  const live = parts.filter((p) => p.score != null);
  if (!live.length) return null;
  const w = live.reduce((s, p) => s + p.weight, 0);
  return live.reduce((s, p) => s + p.score * p.weight, 0) / w;
}

export const money = (v) => {
  const x = n(v);
  if (x == null) return '—';
  return `${x < 0 ? '−' : ''}$${Math.round(Math.abs(x)).toLocaleString('en-US')}`;
};
const signed = (v) => (n(v) == null ? '—' : `${v >= 0 ? '+' : '−'}${money(Math.abs(v))}`);
const pctText = (v, d = 0) => (n(v) == null ? '—' : `${v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(d)}%`);
const roundTo = (v, step) => Math.round(v / step) * step;

export function scoreWord(score) {
  if (score == null) return 'Needs data';
  if (score >= 75) return 'Strong';
  if (score >= 55) return 'Workable';
  if (score >= 40) return 'Thin';
  if (score >= 25) return 'Weak';
  return 'Doesn\u2019t work';
}

// ---------------------------------------------------------------------------
// Shared assumptions: one price, one rent, one renovation, one value for every move
// ---------------------------------------------------------------------------
export function resolveAssumptions({
  property = {},
  strategyInputs = {},
  appraisalAsIs = null,
  appraisalArv = null,
  marketRentFallback = null
} = {}) {
  const r = strategyInputs.rental || {};
  const f = strategyInputs.flip || {};
  const b = strategyInputs.brrrr || {};
  const l = strategyInputs.live_in || {};

  const price = pos(l.purchasePrice) || pos(f.purchasePrice) || pos(r.purchasePrice) || pos(b.purchasePrice)
    || pos(property.offer_price) || pos(property.list_price);
  const sqft = pos(property.sqft) || pos(property.living_area);
  const asIs = pos(appraisalAsIs);

  // Renovation: the largest budget entered on any strategy, else the saved budget, else an estimate.
  const enteredRehab = [l.rehabBudget, f.rehabBudget, b.rehabBudget, r.rehabBudget, property.rehab_budget]
    .map(pos).filter(Boolean);
  let rehab = enteredRehab.length ? Math.max(...enteredRehab) : null;
  let rehabSource = rehab != null ? 'entered' : null;
  if (rehab == null && sqft) {
    rehab = roundTo(sqft * ESTIMATED_RENO_PER_SF, 5000);
    rehabSource = 'estimated';
  }

  // Value after renovation: appraisal ARV grid, else an entered ARV, else as-is value + renovation cost.
  const enteredArv = [f.arv, b.arv, l.valueAfterRenoTouched ? l.valueAfterReno : null].map(pos).filter(Boolean);
  let arv = pos(appraisalArv);
  let arvSource = arv != null ? 'appraisal' : null;
  if (arv == null && enteredArv.length) { arv = Math.max(...enteredArv); arvSource = 'entered'; }
  if (arv == null && asIs != null) { arv = roundTo(asIs + (rehab || 0), 1000); arvSource = 'estimated'; }

  // Market rent: typed on rental / BRRRR / live-in, else data on file.
  let rent = pos(r.monthlyRent) || pos(b.monthlyRent) || (l.marketRentTouched ? pos(l.marketRentMo) : null);
  let rentSource = rent != null ? 'entered' : null;
  if (rent == null && pos(l.marketRentMo)) { rent = pos(l.marketRentMo); rentSource = l.marketRentSource || 'rent data'; }
  if (rent == null && pos(marketRentFallback)) { rent = pos(marketRentFallback); rentSource = 'rent data'; }

  return { price, sqft, asIs, rehab, rehabSource, arv, arvSource, rent, rentSource };
}

// Same mapping UnderwritePanel uses for rental / flip / BRRRR.
// Landlord insurance estimate used only when none was entered (same default as the live-in plan).
const DEFAULT_LANDLORD_INSURANCE_YR = 4800;

function sharedEngineInputs(ci = {}, price, profile, fallbackInsuranceYr = DEFAULT_LANDLORD_INSURANCE_YR) {
  const v = (x) => (x !== '' && x != null ? Number(x) : null);
  return {
    purchasePrice: price || 0,
    loanType: ci.loanType,
    isCash: ci.loanType === 'cash',
    downPaymentPct: Number(ci.downPaymentPct) || 0,
    interestRatePct: Number(ci.interestRatePct) || 0,
    loanTermYears: Number(ci.loanTermYears) || 0,
    isInterestOnly: Boolean(ci.isInterestOnly),
    pointsPct: Number(ci.pointsPct) || 0,
    pmiPct: Number(ci.pmiPct) || 0,
    propertyTaxesYr: v(ci.propertyTaxesYr),
    insuranceYr: v(ci.insuranceYr) ?? fallbackInsuranceYr,
    floodInsuranceYr: v(ci.floodInsuranceYr),
    isFloodEnabled: Boolean(ci.isFloodEnabled),
    hoaMo: Number(ci.hoaMo) || 0,
    isHoaEnabled: Boolean(ci.isHoaEnabled),
    specialAssessmentsMo: Number(ci.specialAssessmentsMo) || 0,
    earnestMoney: v(ci.earnestMoney),
    sellerCredits: Number(ci.sellerCredits) || 0,
    ownerTitlePaidByBuyer: ci.ownerTitlePaidByBuyer !== false,
    escrowMonths: Number(ci.escrowMonths) || 3,
    prepaidInterestDays: Number(ci.prepaidInterestDays) || 15,
    reserveMonths: ci.reserveMonths != null ? Number(ci.reserveMonths) : 6,
    profileLiquidCash: profile?.liquid_cash != null ? Number(profile.liquid_cash) : 100000
  };
}

// ---------------------------------------------------------------------------
// Location and comps (shared by every move)
// ---------------------------------------------------------------------------
export function scoreLocation({ market = null, isSFHA = null, floodZone = null } = {}) {
  const trend = n(market?.ppsf_change_pct);
  const sales = n(market?.sales_last_12m);
  const distressed = n(market?.distressed_share_pct);
  const signals = [];

  const trendScore = scale(trend, [[-10, 20], [-3, 45], [0, 60], [3, 75], [8, 90]]);
  if (trend != null) {
    signals.push({
      tone: trend >= 2 ? 'good' : trend >= -2 ? 'warn' : 'bad',
      text: trend >= 2 ? `Prices rising: ${trend > 0 ? '+' : ''}${trend.toFixed(1)}% over 6 months`
        : trend >= -2 ? `Prices flat: ${trend > 0 ? '+' : ''}${trend.toFixed(1)}% over 6 months`
        : `Prices falling: ${trend.toFixed(1)}% over 6 months`
    });
  }
  const salesScore = scale(sales, [[0, 30], [50, 50], [150, 70], [300, 85], [600, 95]]);
  if (sales != null) {
    signals.push({
      tone: sales >= 150 ? 'good' : sales >= 50 ? 'warn' : 'bad',
      text: `${Math.round(sales).toLocaleString('en-US')} sales a year in the ZIP${sales >= 150 ? ', easy to resell or rent' : ', a thinner market'}`
    });
  }
  const distressedScore = scale(distressed, [[0, 90], [3, 80], [8, 55], [15, 30]]);
  if (distressed != null) {
    signals.push({
      tone: distressed <= 4 ? 'good' : distressed <= 10 ? 'warn' : 'bad',
      text: `Distressed sales ${distressed.toFixed(1)}% of the market`
    });
  }
  const floodScore = isSFHA === true ? 55 : isSFHA === false ? 85 : null;
  if (isSFHA === true) {
    signals.push({ tone: 'bad', text: `Flood zone ${floodZone || 'SFHA'}: flood insurance required` });
  } else if (isSFHA === false && floodZone) {
    signals.push({ tone: 'good', text: `Flood zone ${floodZone}: outside the high-risk area` });
  }

  const score = weighted([
    { score: trendScore, weight: 0.35 },
    { score: salesScore, weight: 0.3 },
    { score: distressedScore, weight: 0.15 },
    { score: floodScore, weight: 0.2 }
  ]);
  return { score: score == null ? 60 : Math.round(score), trend, signals, hasData: score != null };
}

export function scoreComps({ price, asIs, grid = null, usedCompCount = null } = {}) {
  const signals = [];
  if (!asIs || !price) {
    return { score: 35, discount: null, signals: [{ tone: 'bad', text: 'Add at least 3 sold comps to value the property' }], hasData: false };
  }
  const confidencePct = n(grid?.confidencePct);
  const count = n(usedCompCount ?? grid?.usedComps?.length);
  const low = pos(grid?.rangeLow);
  const high = pos(grid?.rangeHigh);
  const discount = (asIs - price) / price;
  const underValue = (asIs - price) / asIs;
  const width = low && high ? (high - low) / asIs : null;

  if (count != null) {
    signals.push({
      tone: count >= 5 ? 'good' : count >= 3 ? 'warn' : 'bad',
      text: `${count} sold comp${count === 1 ? '' : 's'} used${confidencePct != null ? `, confidence ${String(grid?.confidenceScore || '').toLowerCase() || 'n/a'} (${confidencePct}%)` : ''}`
    });
  }
  signals.push({
    tone: discount >= 0.05 ? 'good' : discount >= -0.03 ? 'warn' : 'bad',
    text: discount >= 0
      ? `Est. value ${money(asIs)}: the price is ${pctText(underValue)} under value`
      : `Est. value ${money(asIs)}, ${pctText(-discount)} below the price`
  });
  if (width != null) {
    signals.push({
      tone: width <= 0.25 ? 'good' : width <= 0.5 ? 'warn' : 'bad',
      text: `Value range ${money(low)} to ${money(high)}${width > 0.4 ? ': comps disagree, treat the value with care' : ''}`
    });
  }

  const score = weighted([
    { score: confidencePct, weight: 0.35 },
    { score: scale(discount, [[-0.15, 20], [0, 50], [0.1, 70], [0.2, 85], [0.3, 95]]), weight: 0.35 },
    { score: scale(width, [[0.1, 90], [0.25, 70], [0.5, 45], [0.8, 25]]), weight: 0.15 },
    { score: scale(count, [[0, 10], [3, 55], [5, 75], [8, 90]]), weight: 0.15 }
  ]);
  return { score: Math.round(score ?? 50), discount, underValue, low, high, signals, hasData: true };
}

// ---------------------------------------------------------------------------
// The moves
// ---------------------------------------------------------------------------
function runLiveIn(liveInputs, a, profile, county, { rehab, value }) {
  const rehabPaidBy = rehab > 0 ? (rehab <= LIMITED_203K_MAX ? 'limited_203k' : 'standard_203k') : 'cash';
  return safe(() => underwriteLiveInPlan({
    ...liveInputs,
    purchasePrice: a.price,
    rehabBudget: rehab,
    rehabPaidBy,
    valueAfterReno: value,
    valueAfterRenoTouched: true,
    marketRentMo: a.rent != null ? a.rent : '',
    county,
    mySavings: profile?.liquid_cash != null ? Number(profile.liquid_cash) : null
  }, profile));
}

const burdenPenalty = (overRentMo) => scale(Math.max(0, overRentMo || 0), [[0, 0], [1000, 5], [2500, 12], [4000, 20]]);

function liveReturnScore(res, rehab) {
  const basis = (res.buy?.purchasePrice || 0) + rehab;
  const equity = rehab > 0 ? n(res.improve?.netForcedEquity) : n(res.improve?.valueAdded);
  const eqPct = basis > 0 && equity != null ? equity / basis : null;
  const base = scale(eqPct, [[-0.1, 10], [0, 35], [0.1, 60], [0.2, 80], [0.3, 92]]) ?? 40;
  return clamp(base - burdenPenalty(res.live?.vsCurrentRentMo));
}

export function buildBestMove({
  property = {},
  strategyInputs = {},
  profile = null,
  appraisalAsIs = null,
  appraisalArv = null,
  asIsGrid = null,
  usedCompCount = null,
  market = null,
  isSFHA = null,
  floodZone = null,
  marketRentFallback = null
} = {}) {
  const a = resolveAssumptions({ property, strategyInputs, appraisalAsIs, appraisalArv, marketRentFallback });
  if (!a.price) {
    return { isComplete: false, hint: 'Add a price or your offer to rank the moves.', moves: [] };
  }
  const cash = profile?.liquid_cash != null ? Number(profile.liquid_cash) : null;
  const county = property?.county || property?.parcel_county || 'Broward';
  const location = scoreLocation({ market, isSFHA, floodZone });
  const comps = scoreComps({ price: a.price, asIs: a.asIs, grid: asIsGrid, usedCompCount });
  const arvPenalty = a.arvSource === 'estimated' ? 10 : 0;
  const rehab = a.rehab || 0;
  const value = a.arv || a.asIs || a.price;
  const asIsValue = a.asIs || a.price;
  const liveInputs = strategyInputs.live_in || {};
  const moves = [];

  const finish = (m) => {
    const compsScore = clamp(comps.score - (m.usesArv ? arvPenalty : 0));
    let score = m.returnScore == null
      ? null
      : Math.round(
        BEST_MOVE_WEIGHTS.location * location.score
        + BEST_MOVE_WEIGHTS.comps * compsScore
        + BEST_MOVE_WEIGHTS.return * m.returnScore
      );
    const gates = [];
    if (score != null && cash != null && m.cashIn != null && m.cashIn > cash) {
      gates.push(`Needs ${money(m.cashIn)}, above your ${money(cash)}`);
      score = Math.min(score, 35);
    }
    if (score != null && m.overFhaLimit) {
      gates.push('Loan is over the FHA limit for this county');
      score = Math.min(score, 30);
    }
    moves.push({ ...m, compsScore, score, word: scoreWord(score), gates });
  };

  // 1–2. Live there: as is, and with a renovation (203k)
  const liveAsIs = runLiveIn(liveInputs, a, profile, county, { rehab: 0, value: asIsValue });
  const liveReno = rehab > 0 ? runLiveIn(liveInputs, a, profile, county, { rehab, value }) : null;
  const livePlan = liveReno?.isComplete ? liveReno : liveAsIs;
  const livePlanRehab = livePlan === liveReno ? rehab : 0;

  if (liveAsIs?.isComplete) {
    const eq = n(liveAsIs.improve?.valueAdded);
    finish({
      key: 'live_in',
      name: 'Live there as is',
      sub: 'FHA, 3.5% down, your home',
      returnScore: liveReturnScore(liveAsIs, 0),
      headline: `${signed(eq)} equity on day one`,
      detail: `${money(liveAsIs.live?.netLiveInMonthlyCost)}/mo`,
      monthly: n(liveAsIs.live?.netLiveInMonthlyCost),
      cashIn: n(liveAsIs.buy?.totalOutOfPocketCash),
      overFhaLimit: Boolean(liveAsIs.buy?.overFhaLimit),
      equity: eq,
      overRentMo: n(liveAsIs.live?.vsCurrentRentMo),
      result: liveAsIs
    });
  }
  if (liveReno?.isComplete) {
    const eq = n(liveReno.improve?.netForcedEquity);
    finish({
      key: 'live_add_value',
      name: 'Live in it and add value',
      sub: `FHA 203(k): buy, renovate ${money(rehab)}, live there`,
      usesArv: true,
      returnScore: liveReturnScore(liveReno, rehab),
      headline: `${signed(eq)} equity after reno`,
      detail: `${money(liveReno.live?.netLiveInMonthlyCost)}/mo`,
      monthly: n(liveReno.live?.netLiveInMonthlyCost),
      cashIn: n(liveReno.buy?.totalOutOfPocketCash),
      overFhaLimit: Boolean(liveReno.buy?.overFhaLimit),
      equity: eq,
      overRentMo: n(liveReno.live?.vsCurrentRentMo),
      result: liveReno
    });
  }

  // 3. Live in, then sell in year 2 (gain tax-free as a primary home)
  if (livePlan?.isComplete && livePlan.exit?.sell?.year2) {
    const y2 = livePlan.exit.sell.year2;
    const extraCost = Math.max(0, n(livePlan.live?.vsCurrentRentMo) || 0) * 24;
    const net = (n(y2.profitAfterEstTax) || 0) - extraCost;
    const cashIn = n(livePlan.buy?.totalOutOfPocketCash);
    const multiple = cashIn ? net / cashIn : null;
    finish({
      key: 'live_sell',
      name: 'Live in, then sell (year 2)',
      sub: livePlanRehab > 0 ? 'Primary home, renovate, sell' : 'Primary home, then sell',
      usesArv: livePlanRehab > 0,
      returnScore: scale(multiple, [[-0.5, 10], [0, 35], [0.5, 60], [1, 75], [2, 90]]),
      headline: `${signed(net)} after 2 years${y2.qualifiesSection121 ? ', tax-free' : ''}`,
      detail: 'net of the extra monthly cost',
      monthly: n(livePlan.live?.netLiveInMonthlyCost),
      cashIn,
      overFhaLimit: Boolean(livePlan.buy?.overFhaLimit),
      net,
      result: livePlan
    });
  }

  // 4. Live in, rent it, buy a second
  if (livePlan?.isComplete) {
    const cf = n(livePlan.exit?.rent?.monthlyCashFlow);
    const series = Array.isArray(livePlan.wealthSeries) ? livePlan.wealthSeries : [];
    const w10 = n(series.find((s) => s.year === 10)?.keepAndBuyNextNetWorth);
    const hasRent = livePlan.hasMarketRent && cf != null;
    finish({
      key: 'live_rent_next',
      name: 'Live in, rent it, buy a second',
      sub: 'Your home first, a rental from year 2',
      usesArv: livePlanRehab > 0,
      returnScore: hasRent
        ? clamp((scale(cf, [[-2000, 10], [-500, 35], [0, 55], [300, 70], [800, 88]]) * 0.75) + (scale(w10, [[0, 30], [150000, 60], [400000, 85]]) ?? 50) * 0.25)
        : null,
      needs: hasRent ? null : 'rent',
      headline: hasRent ? `${cf >= 0 ? '+' : '−'}${money(Math.abs(cf))}/mo as a rental` : 'Add market rent',
      detail: hasRent && w10 != null ? `${money(w10)} net worth by year 10` : 'to score this move',
      monthly: n(livePlan.live?.netLiveInMonthlyCost),
      cashIn: n(livePlan.buy?.totalOutOfPocketCash),
      overFhaLimit: Boolean(livePlan.buy?.overFhaLimit),
      cashFlow: cf,
      result: livePlan
    });
  }

  // 5. Flip
  const fIn = strategyInputs.flip || {};
  const flip = value ? safe(() => underwriteFlip({
    ...sharedEngineInputs(fIn, a.price, profile),
    rehabBudget: rehab,
    arv: value,
    holdingMonths: Number(fIn.holdingMonths) || 6,
    holdingCostMo: fIn.holdingCostMo !== '' && fIn.holdingCostMo != null ? Number(fIn.holdingCostMo) : null,
    sellingCostsPct: Number(fIn.sellingCostsPct) || 8
  })) : null;
  if (flip?.isComplete) {
    const profit = n(flip.projectedProfit);
    const margin = profit != null && value ? profit / value : null;
    finish({
      key: 'flip',
      name: 'Flip',
      sub: `Buy, renovate, sell in ${Number(fIn.holdingMonths) || 6} months`,
      usesArv: true,
      returnScore: scale(margin, [[-0.1, 5], [0, 25], [0.1, 60], [0.15, 78], [0.2, 90]]),
      headline: `${signed(profit)} · ${pctText(margin, 1)} margin`,
      detail: `${Number(fIn.holdingMonths) || 6} months`,
      cashIn: n(flip.liquidCashDetails?.totalLiquidCashNeeded),
      profit,
      margin,
      maxOffer: n(flip.maxOffer),
      result: flip
    });
  }

  // 6. BRRRR
  const bIn = strategyInputs.brrrr || {};
  const brrrr = value ? safe(() => underwriteBrrrr({
    ...sharedEngineInputs(bIn, a.price, profile),
    rehabBudget: rehab,
    arv: value,
    holdingMonths: Number(bIn.holdingMonths) || 6,
    refiLtvPct: Number(bIn.refiLtvPct) || 75,
    refiRatePct: Number(bIn.refiRatePct) || 7.25,
    refiTermYears: Number(bIn.refiTermYears) || 30,
    refiClosingPct: Number(bIn.refiClosingPct) || 2,
    monthlyRent: a.rent,
    vacancyPct: Number(bIn.vacancyPct) || 5,
    maintenancePct: Number(bIn.maintenancePct) || 5,
    capexPct: Number(bIn.capexPct) || 5,
    managementPct: Number(bIn.managementPct) || 0
  })) : null;
  if (brrrr) {
    const left = n(brrrr.cashLeftInDeal);
    const cf = n(brrrr.postRefiMonthlyCashFlow);
    const basis = a.price + rehab;
    const hasRent = cf != null;
    finish({
      key: 'brrrr',
      name: 'BRRRR',
      sub: 'Renovate, rent, refinance',
      usesArv: true,
      returnScore: hasRent && left != null
        ? clamp(0.5 * scale(left / basis, [[0, 85], [0.1, 65], [0.2, 45], [0.35, 25]]) + 0.5 * scale(cf, [[-2000, 10], [-500, 30], [0, 50], [300, 70], [800, 88]]))
        : null,
      needs: hasRent ? null : 'rent',
      headline: left != null ? `${money(Math.max(0, left))} left in the deal` : 'Add market rent',
      detail: hasRent ? `${cf >= 0 ? '+' : '−'}${money(Math.abs(cf))}/mo after refinance` : 'to score this move',
      cashIn: n(brrrr.initialLiquidCashDetails?.totalLiquidCashNeeded),
      cashLeft: left,
      cashFlow: cf,
      result: brrrr
    });
  }

  // 7. Buy and hold rental
  const rIn = strategyInputs.rental || {};
  const rental = safe(() => underwriteRental({
    ...sharedEngineInputs(rIn, a.price, profile),
    monthlyRent: a.rent,
    vacancyPct: Number(rIn.vacancyPct) || 5,
    maintenancePct: Number(rIn.maintenancePct) || 5,
    capexPct: Number(rIn.capexPct) || 5,
    managementPct: Number(rIn.managementPct) || 0
  }));
  if (rental) {
    const cf = n(rental.monthlyCashFlow);
    const coc = frac(rental.cashOnCash);
    const hasRent = a.rent != null && cf != null;
    finish({
      key: 'rental',
      name: 'Buy and hold rental',
      sub: 'Investor loan, rent from day one',
      returnScore: hasRent ? scale(coc, [[-0.1, 10], [0, 35], [0.05, 60], [0.08, 75], [0.12, 90]]) : null,
      needs: hasRent ? null : 'rent',
      headline: hasRent ? `${cf >= 0 ? '+' : '−'}${money(Math.abs(cf))}/mo` : 'Add market rent',
      detail: hasRent && coc != null ? `${pctText(coc, 1)} cash-on-cash` : 'to score this move',
      cashIn: n(rental.liquidCashDetails?.totalLiquidCashNeeded ?? rental.cashNeeded),
      cashFlow: cf,
      result: rental
    });
  }

  // Rank: scored moves first (high to low), moves that need data last.
  moves.sort((x, y) => {
    if (x.score == null && y.score == null) return 0;
    if (x.score == null) return 1;
    if (y.score == null) return -1;
    if (y.score !== x.score) return y.score - x.score;
    if ((y.returnScore ?? 0) !== (x.returnScore ?? 0)) return (y.returnScore ?? 0) - (x.returnScore ?? 0);
    return (x.cashIn ?? Infinity) - (y.cashIn ?? Infinity);
  });
  moves.forEach((m, i) => { m.rank = i + 1; m.why = explainMove(m, { a, cash, comps, location }); });
  const winner = moves.find((m) => m.score != null) || null;

  const missing = buildMissing({ a, isSFHA, strategyInputs });
  const changes = buildChanges({ a, moves, winner, liveInputs, profile, county, livePlanRehab, value, comps });
  const confidence = missing.length === 0 && comps.score >= 70 ? 'high' : missing.length <= 2 ? 'medium' : 'low';

  return {
    isComplete: Boolean(winner),
    hint: winner ? null : 'Add a price and comps to rank the moves.',
    assumptions: a,
    location,
    comps,
    moves,
    winner,
    summary: winner ? explainWinner(winner, { a, cash, comps, moves }) : null,
    confidence,
    missing,
    changes,
    weights: BEST_MOVE_WEIGHTS,
    disclaimer: BEST_MOVE_DISCLAIMER
  };
}

// ---------------------------------------------------------------------------
// Plain-language explanations
// ---------------------------------------------------------------------------
function explainMove(m, { a, cash, comps }) {
  if (m.gates.length) return `${m.gates.join('. ')}.`;
  if (m.needs === 'rent') return 'Add a market rent to see whether rent covers the payment.';
  const disc = comps.underValue;
  switch (m.key) {
    case 'live_add_value':
      return `${disc != null && disc > 0.05 ? `You buy about ${pctText(disc)} under value, and ` : ''}the renovation is folded into a low-down FHA loan.`;
    case 'live_in':
      return m.overRentMo > 0
        ? `Costs ${money(m.overRentMo)}/mo more than you pay now, but the payment builds your equity.`
        : 'Costs about what you pay now, and the payment builds your equity.';
    case 'live_sell':
      return m.net > 0
        ? 'After two years as your home the gain is tax-free.'
        : 'Selling costs and the extra monthly cost eat the gain in two years.';
    case 'live_rent_next':
      return m.cashFlow >= 0
        ? 'Rent covers the payment once you move out, and the equity helps fund the next purchase.'
        : 'Builds wealth over time, but rent won\u2019t cover the payment once you move out.';
    case 'flip':
      return m.margin == null ? 'Needs a value after renovation.'
        : m.margin >= 0.15 ? 'Clears the margin a flip needs.'
        : m.margin > 0 ? `Profit is below the 10–15% margin a flip needs${a.price > (m.maxOffer || 0) ? `; the 70% rule caps the price at ${money(m.maxOffer)}` : ''}.`
        : 'Loses money at this price.';
    case 'brrrr':
      return m.cashFlow >= 0
        ? (m.cashLeft <= 0 ? 'The refinance returns all your cash and rent covers the loan.' : 'Rent covers the new loan; some cash stays in the deal.')
        : 'The refinance returns cash, but rent won\u2019t carry the new loan.';
    case 'rental':
      return m.cashFlow >= 0 ? 'Rent covers the payment from day one.' : 'Investor loans need a larger down payment and rent comes in under the payment.';
    default:
      return '';
  }
}

function explainWinner(w, { a, cash, comps, moves }) {
  const parts = [];
  const disc = comps.underValue;
  if (disc != null && disc > 0.05) parts.push(`You can buy it about ${pctText(disc)} under what the comps say it\u2019s worth.`);
  else if (disc != null && disc < -0.03) parts.push(`The price is about ${pctText(-disc)} above what the comps support, so the return has to come from the plan, not the purchase.`);
  if (w.key === 'live_add_value') parts.push('A renovation adds real value here, and an FHA 203(k) loan lets you fold that work into a low down payment.');
  if (w.key === 'live_in') parts.push('Living in it keeps the down payment low and the payment builds your equity.');
  if (w.key === 'live_sell') parts.push('Two years as your home makes the gain tax-free when you sell.');
  if (w.key === 'live_rent_next') parts.push('Once you move out, rent covers the payment and the equity helps fund your next purchase.');
  if (w.key === 'flip') parts.push('The margin after renovation and selling costs is wide enough for a flip.');
  if (w.key === 'brrrr') parts.push('The refinance pulls your cash back out while rent carries the new loan.');
  if (w.key === 'rental') parts.push('Rent covers the payment from day one.');
  const rentMoves = moves.filter((m) => ['rental', 'brrrr'].includes(m.key) && m.cashFlow != null);
  if (['live_in', 'live_add_value', 'live_sell'].includes(w.key) && rentMoves.length && rentMoves.every((m) => m.cashFlow < 0)) {
    parts.push('Rent here won\u2019t cover an investor loan yet, so living in it is what makes the numbers work.');
  }
  if (cash != null && w.cashIn != null && w.cashIn <= cash) parts.push(`It needs ${money(w.cashIn)} of your ${money(cash)}.`);
  return parts.join(' ');
}

function buildMissing({ a, isSFHA, strategyInputs }) {
  const out = [];
  if (a.rent == null) out.push({ key: 'rent', text: 'Market rent', action: 'Add rent' });
  else if (a.rentSource !== 'entered') out.push({ key: 'rent', text: `Market rent (using ${money(a.rent)} from ${a.rentSource})`, action: 'Confirm rent' });
  if (a.rehabSource === 'estimated') out.push({ key: 'rehab', text: `Renovation budget (using ${money(a.rehab)}, about $${ESTIMATED_RENO_PER_SF}/sf)`, action: 'Set budget' });
  if (a.arvSource === 'estimated') out.push({ key: 'arv', text: `Value after renovation (using ${money(a.arv)})`, action: 'Run ARV comps' });
  const l = strategyInputs.live_in || {};
  const r = strategyInputs.rental || {};
  if (r.insuranceYr == null || r.insuranceYr === '') out.push({ key: 'insurance', text: `Landlord insurance (using ${money(DEFAULT_LANDLORD_INSURANCE_YR)}/yr)`, action: 'Add quote' });
  if (isSFHA === true && !l.floodInsuranceTouched) out.push({ key: 'flood', text: 'Flood insurance quote', action: 'Add quote' });
  return out;
}

function buildChanges({ a, moves, winner, liveInputs, profile, county, livePlanRehab, value, comps }) {
  const out = [];
  const find = (k) => moves.find((m) => m.key === k);

  // Rent that makes "live in, rent it, buy a second" carry itself
  const rentNext = find('live_rent_next');
  if (rentNext && (rentNext.cashFlow == null || rentNext.cashFlow < 0)) {
    let lo = 500;
    let hi = 20000;
    const cfAt = (rent) => n(safe(() => runLiveIn(liveInputs, { ...a, rent }, profile, county, { rehab: livePlanRehab, value: livePlanRehab > 0 ? value : (a.asIs || a.price) }))?.exit?.rent?.monthlyCashFlow);
    if ((cfAt(hi) ?? -1) >= 0) {
      for (let i = 0; i < 24; i += 1) {
        const mid = (lo + hi) / 2;
        if ((cfAt(mid) ?? -1) >= 0) hi = mid; else lo = mid;
      }
      out.push({ key: 'rent', strong: `Rent of ${money(roundTo(hi, 50))} a month or more`, text: 'covers the payment once you move out, which makes \u201cLive in, rent it, buy a second\u201d a real option.' });
    }
  }

  // Price that passes the 70% rule for a flip
  const flip = find('flip');
  if (flip && flip.maxOffer != null && flip.maxOffer > 0 && a.price > flip.maxOffer && winner?.key !== 'flip') {
    out.push({ key: 'flip', strong: `A price of ${money(roundTo(flip.maxOffer, 1000))} or less`, text: 'lets the flip pass the 70% rule.' });
  }

  // Low end of the value range
  if (winner && comps.low && a.asIs && winner.equity != null) {
    const ratio = comps.low / a.asIs;
    const lowValue = (winner.usesArv ? value : a.asIs) * ratio;
    const lowEquity = lowValue - a.price - (winner.usesArv ? (a.rehab || 0) : 0);
    out.push({
      key: 'low',
      strong: `A value near ${money(roundTo(lowValue, 1000))}`,
      text: lowEquity > 0
        ? `(the low end of the comps) still leaves about ${money(roundTo(lowEquity, 1000))} of equity.`
        : '(the low end of the comps) would leave no equity, so negotiate the price.'
    });
  }
  return out;
}

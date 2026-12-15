/**
 * Max Allowable Offer (MAO) Calculation Engine — Investor Studio
 *
 * Pure ES module (no React, no DB dependencies). Computes the highest purchase price
 * a buyer can pay while hitting target returns across four strategies:
 *   1. Flip
 *   2. Rental
 *   3. BRRRR
 *   4. Live-in FHA
 */

import {
  FINANCING_CONFIG,
  getMergedFinancingConfig,
  getFhaLimitForProperty
} from '../../config/financing.js';
import { getDeveloperMillageForCounty } from '../../config/developerCosts.js';
import { normalizeCountyName } from '../../config/counties.js';
import { calculateMortgagePayment } from './underwriting.js';
import { resolveCompIsIncluded } from './valuationEngine.js';

export const MAO_DISCLAIMER = 'Estimates for analysis only, not financial advice.';

export const ALLOWED_MAO_STRATEGIES = ['flip', 'rental', 'brrrr', 'live_in'];

export const MAO_STRATEGY_META = {
  flip: { id: 'flip', label: 'Flip' },
  rental: { id: 'rental', label: 'Rental' },
  brrrr: { id: 'brrrr', label: 'BRRRR' },
  live_in: { id: 'live_in', label: 'Live-in FHA' }
};

export const MAO_LOAN_TYPE_OPTIONS = [
  { id: 'hard_money', label: 'Hard money' },
  { id: 'conventional', label: 'Conventional' },
  { id: 'dscr', label: 'DSCR' },
  { id: 'fha', label: 'FHA (with MIP)' },
  { id: 'cash', label: 'Cash (no loan)' }
];

export const MAO_SOURCE_LABELS = {
  property: 'from property',
  defaults: 'from your defaults',
  edited: 'edited by you',
  calculated: 'calculated'
};

export const DEFAULT_MAO_LOAN_PRESETS = {
  flip: {
    loanType: 'hard_money',
    ltvPct: 80,
    ratePct: 10.5,
    pointsPct: 2.0,
    termYears: 1,
    interestOnly: true,
    rehabFinancedPct: 100
  },
  rental: {
    loanType: 'conventional',
    ltvPct: 75,
    ratePct: 7.0,
    pointsPct: 0,
    termYears: 30,
    interestOnly: false,
    rehabFinancedPct: 0
  },
  brrrr: {
    loanType: 'hard_money',
    ltvPct: 80,
    ratePct: 10.5,
    pointsPct: 2.0,
    termYears: 1,
    interestOnly: true,
    rehabFinancedPct: 100,
    refiLtvPct: 75,
    refiClosingPct: 2.0,
    refiRatePct: 7.0,
    refiTermYears: 30
  },
  live_in: {
    loanType: 'fha',
    ltvPct: 96.5,
    downPaymentPct: 3.5,
    ratePct: 6.25,
    pointsPct: 0,
    termYears: 30,
    interestOnly: false,
    rehabFinancedPct: 0
  }
};

export const DEFAULT_MAO_GLOBAL_DEFAULTS = {
  // Rehab
  rehabMode: 'per_sqft', // 'per_sqft' | 'lump_sum'
  rehabPerSqft: 55,
  rehabLumpSum: 0,
  contingencyPct: 10,

  // Closing costs
  buyClosingPct: 2.0,
  sellClosingPct: 7.0, // includes agent fees

  // Holding (monthly defaults + hold period)
  monthsHeld: 6,
  monthlyInsurance: 350,
  monthlyFloodInsurance: 200, // auto-included when flood zone is AE/VE or SFHA
  monthlyUtilities: 300,

  // Operating expenses (Rental & BRRRR post-refi)
  vacancyPct: 5.0,
  maintenancePct: 5.0,
  capexPct: 5.0,
  managementPct: 8.0,

  // Targets per strategy
  flipProfitMode: 'pct', // 'pct' (% of ARV with min floor) | 'dollar'
  flipTargetProfitPct: 15.0,
  flipMinProfitFloor: 35000,
  flipTargetProfitDollar: 50000,

  rentalTargetCocPct: 8.0,
  rentalMinDscr: 1.25,

  brrrrTargetCashLeft: 10000,

  liveInMaxMonthlyPayment: 3800,
  fha203kRehabThreshold: FINANCING_CONFIG.fha.limited203kMaxRehab, // $75,000

  // Per-strategy financing presets
  financingByStrategy: {
    flip: { ...DEFAULT_MAO_LOAN_PRESETS.flip },
    rental: { ...DEFAULT_MAO_LOAN_PRESETS.rental },
    brrrr: { ...DEFAULT_MAO_LOAN_PRESETS.brrrr },
    live_in: { ...DEFAULT_MAO_LOAN_PRESETS.live_in }
  }
};

function numOrNull(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function numOrDefault(v, fallback) {
  const n = numOrNull(v);
  return n != null ? n : fallback;
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

export function fmtMaoMoney(val) {
  if (val == null || !Number.isFinite(Number(val))) return '—';
  const num = Math.round(Number(val));
  const absStr = Math.abs(num).toLocaleString('en-US');
  return num < 0 ? `-$${absStr}` : `$${absStr}`;
}

export function fmtMaoShortDelta(val) {
  if (val == null || !Number.isFinite(Number(val))) return '—';
  const abs = Math.abs(Number(val));
  if (abs >= 1000000) {
    return `$${(abs / 1000000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (abs >= 1000) {
    return `$${Math.round(abs / 1000).toLocaleString('en-US')}K`;
  }
  return `$${Math.round(abs).toLocaleString('en-US')}`;
}

export function normalizeStrategyKey(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (ALLOWED_MAO_STRATEGIES.includes(s)) return s;
  return 'flip';
}

export function isHighRiskFloodZone(floodZone, floodSfha) {
  if (floodSfha === true || floodSfha === 'T' || floodSfha === 'true') return true;
  const z = String(floodZone || '').trim().toUpperCase();
  return z.startsWith('A') || z.startsWith('V');
}

/**
 * Sanitizes global MAO user defaults stored in investor_profile.
 */
export function sanitizeMaoDefaults(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const clampNum = (v, min, max, fallback) => {
    const n = numOrNull(v);
    if (n == null || n < min || n > max) return fallback;
    return n;
  };

  const out = {
    rehabMode: src.rehabMode === 'lump_sum' ? 'lump_sum' : 'per_sqft',
    rehabPerSqft: clampNum(src.rehabPerSqft, 0, 1000, DEFAULT_MAO_GLOBAL_DEFAULTS.rehabPerSqft),
    rehabLumpSum: clampNum(src.rehabLumpSum, 0, 5000000, DEFAULT_MAO_GLOBAL_DEFAULTS.rehabLumpSum),
    contingencyPct: clampNum(src.contingencyPct, 0, 100, DEFAULT_MAO_GLOBAL_DEFAULTS.contingencyPct),
    buyClosingPct: clampNum(src.buyClosingPct, 0, 25, DEFAULT_MAO_GLOBAL_DEFAULTS.buyClosingPct),
    sellClosingPct: clampNum(src.sellClosingPct, 0, 25, DEFAULT_MAO_GLOBAL_DEFAULTS.sellClosingPct),
    monthsHeld: clampNum(src.monthsHeld, 1, 60, DEFAULT_MAO_GLOBAL_DEFAULTS.monthsHeld),
    monthlyInsurance: clampNum(src.monthlyInsurance, 0, 20000, DEFAULT_MAO_GLOBAL_DEFAULTS.monthlyInsurance),
    monthlyFloodInsurance: clampNum(src.monthlyFloodInsurance, 0, 20000, DEFAULT_MAO_GLOBAL_DEFAULTS.monthlyFloodInsurance),
    monthlyUtilities: clampNum(src.monthlyUtilities, 0, 10000, DEFAULT_MAO_GLOBAL_DEFAULTS.monthlyUtilities),
    vacancyPct: clampNum(src.vacancyPct, 0, 50, DEFAULT_MAO_GLOBAL_DEFAULTS.vacancyPct),
    maintenancePct: clampNum(src.maintenancePct, 0, 50, DEFAULT_MAO_GLOBAL_DEFAULTS.maintenancePct),
    capexPct: clampNum(src.capexPct, 0, 50, DEFAULT_MAO_GLOBAL_DEFAULTS.capexPct),
    managementPct: clampNum(src.managementPct, 0, 40, DEFAULT_MAO_GLOBAL_DEFAULTS.managementPct),
    flipProfitMode: src.flipProfitMode === 'dollar' ? 'dollar' : 'pct',
    flipTargetProfitPct: clampNum(src.flipTargetProfitPct, 0, 100, DEFAULT_MAO_GLOBAL_DEFAULTS.flipTargetProfitPct),
    flipMinProfitFloor: clampNum(src.flipMinProfitFloor, 0, 5000000, DEFAULT_MAO_GLOBAL_DEFAULTS.flipMinProfitFloor),
    flipTargetProfitDollar: clampNum(src.flipTargetProfitDollar, 0, 5000000, DEFAULT_MAO_GLOBAL_DEFAULTS.flipTargetProfitDollar),
    rentalTargetCocPct: clampNum(src.rentalTargetCocPct, 0, 100, DEFAULT_MAO_GLOBAL_DEFAULTS.rentalTargetCocPct),
    rentalMinDscr: clampNum(src.rentalMinDscr, 0.1, 5, DEFAULT_MAO_GLOBAL_DEFAULTS.rentalMinDscr),
    brrrrTargetCashLeft: clampNum(src.brrrrTargetCashLeft, 0, 5000000, DEFAULT_MAO_GLOBAL_DEFAULTS.brrrrTargetCashLeft),
    liveInMaxMonthlyPayment: clampNum(src.liveInMaxMonthlyPayment, 100, 100000, DEFAULT_MAO_GLOBAL_DEFAULTS.liveInMaxMonthlyPayment),
    fha203kRehabThreshold: clampNum(
      src.fha203kRehabThreshold,
      0,
      1000000,
      DEFAULT_MAO_GLOBAL_DEFAULTS.fha203kRehabThreshold
    ),
    financingByStrategy: {}
  };

  for (const strat of ALLOWED_MAO_STRATEGIES) {
    const def = DEFAULT_MAO_LOAN_PRESETS[strat];
    const custom = src.financingByStrategy?.[strat] || {};
    const loanType = MAO_LOAN_TYPE_OPTIONS.some((o) => o.id === custom.loanType)
      ? custom.loanType
      : def.loanType;
    out.financingByStrategy[strat] = {
      loanType,
      ltvPct: clampNum(custom.ltvPct, 0, 100, def.ltvPct),
      downPaymentPct: clampNum(custom.downPaymentPct, 0, 100, def.downPaymentPct ?? (100 - def.ltvPct)),
      ratePct: clampNum(custom.ratePct, 0, 40, def.ratePct),
      pointsPct: clampNum(custom.pointsPct, 0, 20, def.pointsPct),
      termYears: clampNum(custom.termYears, 0, 40, def.termYears),
      interestOnly: custom.interestOnly !== undefined ? Boolean(custom.interestOnly) : Boolean(def.interestOnly),
      rehabFinancedPct: clampNum(custom.rehabFinancedPct, 0, 100, def.rehabFinancedPct || 0),
      refiLtvPct: clampNum(custom.refiLtvPct, 0, 100, def.refiLtvPct ?? 75),
      refiClosingPct: clampNum(custom.refiClosingPct, 0, 15, def.refiClosingPct ?? 2),
      refiRatePct: clampNum(custom.refiRatePct, 0, 40, def.refiRatePct ?? 7.0),
      refiTermYears: clampNum(custom.refiTermYears, 1, 40, def.refiTermYears ?? 30)
    };
  }

  return out;
}

/**
 * Resolves the user's global MAO defaults from investor_profile (plus rate sheet & 203k cap).
 */
export function getMergedMaoDefaults(profile = null) {
  const rawDefaults =
    profile?.mao_defaults ||
    profile?.valuation_defaults?.mao_defaults ||
    {};
  const merged = sanitizeMaoDefaults(rawDefaults);

  // If user didn't customize MAO loan rates yet, seed from profile.rate_sheet
  const tier = profile?.credit_tier || '740-759';
  const getSheetRate = (sheetKey, fallback) => {
    const entry = profile?.rate_sheet?.[sheetKey];
    if (!entry || entry.base_rate == null) return fallback;
    const adj = entry.adjustments?.[tier] != null ? Number(entry.adjustments[tier]) : 0;
    const total = Number(entry.base_rate) + (Number.isFinite(adj) ? adj : 0);
    return Number.isFinite(total) && total >= 0 ? Number(total.toFixed(3)) : fallback;
  };

  if (!rawDefaults?.financingByStrategy?.flip?.ratePct) {
    merged.financingByStrategy.flip.ratePct = getSheetRate('hard_money', merged.financingByStrategy.flip.ratePct);
  }
  if (!rawDefaults?.financingByStrategy?.rental?.ratePct) {
    merged.financingByStrategy.rental.ratePct = getSheetRate('conventional_investment', merged.financingByStrategy.rental.ratePct);
  }
  if (!rawDefaults?.financingByStrategy?.brrrr?.ratePct) {
    merged.financingByStrategy.brrrr.ratePct = getSheetRate('hard_money', merged.financingByStrategy.brrrr.ratePct);
  }
  if (!rawDefaults?.financingByStrategy?.brrrr?.refiRatePct) {
    merged.financingByStrategy.brrrr.refiRatePct = getSheetRate('dscr', merged.financingByStrategy.brrrr.refiRatePct);
  }
  if (!rawDefaults?.financingByStrategy?.live_in?.ratePct) {
    merged.financingByStrategy.live_in.ratePct = getSheetRate('fha', merged.financingByStrategy.live_in.ratePct);
  }

  // Respect existing Buying Profile 203(k) cap if not separately overridden in mao_defaults
  if (rawDefaults?.fha203kRehabThreshold == null) {
    const profile203k = numOrNull(
      profile?.financing_overrides?.fha?.limited203kMaxRehab ??
        profile?.valuation_defaults?.financing_overrides?.fha?.limited203kMaxRehab
    );
    if (profile203k != null && profile203k >= 0) {
      merged.fha203kRehabThreshold = profile203k;
    }
  }

  return merged;
}

/**
 * Returns default financing terms for a given loan type + strategy.
 */
export function getLoanPresetForType(loanType, strategy = 'flip', profile = null) {
  const defaults = getMergedMaoDefaults(profile);
  const stratPreset = defaults.financingByStrategy?.[strategy] || DEFAULT_MAO_LOAN_PRESETS[strategy] || DEFAULT_MAO_LOAN_PRESETS.flip;

  switch (loanType) {
    case 'cash':
      return {
        loanType: 'cash',
        ltvPct: 0,
        downPaymentPct: 100,
        ratePct: 0,
        pointsPct: 0,
        termYears: 0,
        interestOnly: false,
        rehabFinancedPct: 0
      };
    case 'hard_money':
      return {
        ...stratPreset,
        loanType: 'hard_money',
        ltvPct: 80,
        downPaymentPct: 20,
        ratePct: defaults.financingByStrategy.flip.ratePct ?? 10.5,
        pointsPct: 2.0,
        termYears: 1,
        interestOnly: true,
        rehabFinancedPct: strategy === 'flip' || strategy === 'brrrr' ? 100 : 0
      };
    case 'conventional':
      return {
        ...stratPreset,
        loanType: 'conventional',
        ltvPct: strategy === 'live_in' ? 80 : 75,
        downPaymentPct: strategy === 'live_in' ? 20 : 25,
        ratePct: defaults.financingByStrategy.rental.ratePct ?? 7.0,
        pointsPct: 0,
        termYears: 30,
        interestOnly: false,
        rehabFinancedPct: 0
      };
    case 'dscr':
      return {
        ...stratPreset,
        loanType: 'dscr',
        ltvPct: 75,
        downPaymentPct: 25,
        ratePct: 7.75,
        pointsPct: 1.0,
        termYears: 30,
        interestOnly: false,
        rehabFinancedPct: 0
      };
    case 'fha':
      return {
        ...stratPreset,
        loanType: 'fha',
        ltvPct: 96.5,
        downPaymentPct: 3.5,
        ratePct: defaults.financingByStrategy.live_in.ratePct ?? 6.25,
        pointsPct: 0,
        termYears: 30,
        interestOnly: false,
        rehabFinancedPct: 0
      };
    default:
      return { ...stratPreset };
  }
}

function monthsBetweenDates(dateStr, refDate = new Date()) {
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  const months =
    (refDate.getFullYear() - d.getFullYear()) * 12 +
    (refDate.getMonth() - d.getMonth()) +
    (refDate.getDate() - d.getDate()) / 30;
  return Math.max(0, Math.round(months * 10) / 10);
}

/**
 * Evaluates whether ARV rests on thin (<3) or stale (>6 months) comparable sales.
 */
export function assessArvConfidence({ comps = [], appraisalGrid = null, effectiveDate = new Date() } = {}) {
  const validIncluded = (Array.isArray(comps) ? comps : []).filter(
    (c) => c && resolveCompIsIncluded(c) && Number(c.sold_price) > 0
  );

  const compCount = validIncluded.length;
  let staleCompCount = 0;
  let totalMonths = 0;
  let datedCount = 0;
  let oldestCompMonths = null;

  const compsUsed = validIncluded.map((c) => {
    const ageMo = monthsBetweenDates(c.sold_date, effectiveDate);
    if (ageMo != null) {
      datedCount += 1;
      totalMonths += ageMo;
      if (oldestCompMonths == null || ageMo > oldestCompMonths) {
        oldestCompMonths = ageMo;
      }
      if (ageMo > 6) {
        staleCompCount += 1;
      }
    }
    return {
      id: c.id ?? null,
      address: c.address ?? null,
      sold_price: Number(c.sold_price) || null,
      sold_date: c.sold_date ?? null,
      sqft: c.sqft != null ? Number(c.sqft) : null,
      distance_miles: c.distance_miles != null ? Number(c.distance_miles) : null,
      age_months: ageMo
    };
  });

  const avgCompAgeMonths = datedCount > 0 ? Math.round((totalMonths / datedCount) * 10) / 10 : null;
  const reasons = [];

  if (compCount === 0) {
    reasons.push('No comparable sales are included yet.');
  } else if (compCount < 3) {
    reasons.push(`Only ${compCount} comp${compCount === 1 ? '' : 's'} included (recommend ≥ 3).`);
  }

  if (compCount > 0 && staleCompCount > 0 && staleCompCount / compCount >= 0.5) {
    reasons.push(`${staleCompCount} of ${compCount} comps sold over 6 months ago.`);
  }

  if (appraisalGrid?.confidenceScore === 'Low') {
    const gridReason = appraisalGrid?.lowConfidenceReasons?.[0];
    if (gridReason && !reasons.includes(gridReason)) {
      reasons.push(gridReason);
    } else if (reasons.length === 0) {
      reasons.push('Appraisal grid flagged LOW confidence due to comp dispersion or adjustments.');
    }
  }

  const isLowConfidence = compCount < 3 || (compCount > 0 && staleCompCount / compCount >= 0.5) || appraisalGrid?.confidenceScore === 'Low';

  let level = 'high';
  if (compCount === 0) level = 'none';
  else if (isLowConfidence) level = 'low';
  else if (appraisalGrid?.confidenceScore === 'Medium' || staleCompCount > 0) level = 'medium';

  const warningText =
    reasons.length > 0
      ? `Thin or stale comps (${reasons[0]})`
      : null;

  return {
    level,
    isLowConfidence,
    compCount,
    staleCompCount,
    avgCompAgeMonths,
    oldestCompMonths,
    warningText,
    reasons,
    compsUsed
  };
}

/**
 * Monthly P&I payment factor per $1 of financed loan principal.
 */
function monthlyPiFactorPerDollar(ratePct, termYears, interestOnly = false) {
  const rAnnual = Math.max(0, Number(ratePct) || 0) / 100;
  if (interestOnly) {
    return rAnnual / 12;
  }
  const years = Number(termYears) || 0;
  if (years <= 0) return 0;
  return calculateMortgagePayment(1, rAnnual, years);
}

/**
 * Derives initial editable MAO assumptions & source labels from saved property + comps + location + profile.
 */
export function buildInitialMaoInputs({
  property = {},
  siteData = null,
  comps = [],
  appraisalArvGrid = null,
  appraisalAsIsGrid = null,
  rawCompValue = null,
  locationData = null,
  underwriteSummary = null,
  profile = null,
  savedAssumptions = null,
  strategyOverride = null
} = {}) {
  const defaults = getMergedMaoDefaults(profile);
  const strategy = normalizeStrategyKey(strategyOverride || savedAssumptions?.strategy || property?.strategy);
  const saved = savedAssumptions && typeof savedAssumptions === 'object' ? savedAssumptions : null;
  const savedSources = saved?.fieldSources && typeof saved.fieldSources === 'object' ? saved.fieldSources : {};

  const floodZone =
    siteData?.floodData?.flood_zone ??
    siteData?.flood?.flood_zone ??
    property?.flood_zone ??
    null;
  const floodSfha =
    siteData?.floodData?.flood_sfha ??
    siteData?.floodData?.isSfha ??
    siteData?.flood?.is_sfha ??
    property?.flood_sfha ??
    null;
  const highRiskFlood = isHighRiskFloodZone(floodZone, floodSfha);

  const zoningCode =
    siteData?.zoningData?.zoning_code ??
    siteData?.zoning?.code ??
    property?.zoning_code ??
    null;

  const countyName =
    normalizeCountyName(property?.parcel_county) ||
    normalizeCountyName(property?.county) ||
    property?.county ||
    'Broward';
  const units = Math.max(1, Math.round(Number(property?.units) || 1));

  // Best available ARV: comps/appraisal ARV -> comps market value -> As-Is appraisal
  const derivedArv =
    numOrNull(appraisalArvGrid?.reconciledValue) ??
    numOrNull(rawCompValue) ??
    numOrNull(appraisalAsIsGrid?.reconciledValue) ??
    null;

  // Monthly taxes from county millage * (just_value || list_price) when available
  const taxBasis = numOrNull(property?.just_value) ?? numOrNull(property?.list_price);
  const millage = getDeveloperMillageForCounty(countyName);
  const derivedMonthlyTax =
    taxBasis != null && taxBasis > 0
      ? Math.round((taxBasis * (millage / 1000)) / 12)
      : null;

  // Monthly rent priority: property/underwriting rent -> location Census median rent -> null
  const underwriteRent = numOrNull(underwriteSummary?.inputs?.monthlyRent);
  const propRent = numOrNull(property?.monthly_rent);
  const censusTractRent = numOrNull(locationData?.people_housing?.tract?.median_rent);
  const censusCountyRent = numOrNull(locationData?.people_housing?.county?.median_rent);
  const derivedRent = propRent ?? underwriteRent ?? censusTractRent ?? censusCountyRent ?? null;
  const rentFallbackLabel =
    propRent != null || underwriteRent != null
      ? null
      : censusTractRent != null
        ? 'Census tract median rent estimate'
        : censusCountyRent != null
          ? 'County median rent estimate'
          : null;

  const propSqft = numOrNull(property?.sqft) ?? 0;
  const propRehabBudget = numOrNull(property?.rehab_budget);
  const hasPropRehab = propRehabBudget != null && propRehabBudget > 0;
  const propHoaMonthly =
    property?.has_hoa === false
      ? 0
      : numOrDefault(property?.hoa_monthly, 0);

  const presetLoan = defaults.financingByStrategy?.[strategy] || DEFAULT_MAO_LOAN_PRESETS[strategy];

  const pick = (key, propVal, defVal) => {
    if (saved && Object.prototype.hasOwnProperty.call(saved, key)) {
      const sVal = saved[key];
      const src = savedSources[key] || 'edited';
      return { val: sVal, src };
    }
    if (propVal !== undefined && propVal !== null && propVal !== '') {
      return { val: propVal, src: 'property' };
    }
    return { val: defVal, src: 'defaults' };
  };

  const fieldSources = {};
  const setField = (key, propVal, defVal) => {
    const picked = pick(key, propVal, defVal);
    fieldSources[key] = picked.src;
    return picked.val;
  };

  const askingPrice = setField('askingPrice', numOrNull(property?.list_price), null);
  const arv = setField('arv', derivedArv, null);
  const sqft = setField('sqft', propSqft > 0 ? propSqft : null, 0);
  const beds = setField('beds', numOrNull(property?.beds), null);
  const baths = setField('baths', numOrNull(property?.baths), null);
  const yearBuilt = setField('yearBuilt', numOrNull(property?.year_built), null);

  const rehabMode = setField(
    'rehabMode',
    hasPropRehab ? 'lump_sum' : null,
    defaults.rehabMode
  );
  const rehabPerSqft = setField('rehabPerSqft', null, defaults.rehabPerSqft);
  const rehabLumpSum = setField(
    'rehabLumpSum',
    hasPropRehab ? propRehabBudget : null,
    defaults.rehabLumpSum
  );
  const contingencyPct = setField('contingencyPct', null, defaults.contingencyPct);

  const buyClosingPct = setField('buyClosingPct', null, defaults.buyClosingPct);
  const sellClosingPct = setField('sellClosingPct', null, defaults.sellClosingPct);

  const monthsHeld = setField('monthsHeld', null, defaults.monthsHeld);
  const monthlyTaxes = setField('monthlyTaxes', derivedMonthlyTax, 0);
  const monthlyInsurance = setField('monthlyInsurance', null, defaults.monthlyInsurance);
  const monthlyFloodInsurance = setField(
    'monthlyFloodInsurance',
    highRiskFlood ? defaults.monthlyFloodInsurance : 0,
    highRiskFlood ? defaults.monthlyFloodInsurance : 0
  );
  const monthlyUtilities = setField('monthlyUtilities', null, defaults.monthlyUtilities);
  const monthlyHoa = setField('monthlyHoa', propHoaMonthly > 0 ? propHoaMonthly : null, 0);

  const loanType = setField('loanType', null, presetLoan.loanType);
  const ltvPct = setField('ltvPct', null, presetLoan.ltvPct);
  const downPaymentPct = setField('downPaymentPct', null, presetLoan.downPaymentPct ?? (100 - presetLoan.ltvPct));
  const ratePct = setField('ratePct', null, presetLoan.ratePct);
  const pointsPct = setField('pointsPct', null, presetLoan.pointsPct);
  const termYears = setField('termYears', null, presetLoan.termYears);
  const interestOnly = setField('interestOnly', null, Boolean(presetLoan.interestOnly));
  const rehabFinancedPct = setField('rehabFinancedPct', null, presetLoan.rehabFinancedPct || 0);

  const refiLtvPct = setField('refiLtvPct', null, defaults.financingByStrategy.brrrr.refiLtvPct);
  const refiClosingPct = setField('refiClosingPct', null, defaults.financingByStrategy.brrrr.refiClosingPct);
  const refiRatePct = setField('refiRatePct', null, defaults.financingByStrategy.brrrr.refiRatePct);
  const refiTermYears = setField('refiTermYears', null, defaults.financingByStrategy.brrrr.refiTermYears);

  const monthlyRent = setField('monthlyRent', derivedRent, null);
  const vacancyPct = setField('vacancyPct', null, defaults.vacancyPct);
  const maintenancePct = setField('maintenancePct', null, defaults.maintenancePct);
  const capexPct = setField('capexPct', null, defaults.capexPct);
  const managementPct = setField('managementPct', null, defaults.managementPct);

  const flipProfitMode = setField('flipProfitMode', null, defaults.flipProfitMode);
  const flipTargetProfitPct = setField('flipTargetProfitPct', null, defaults.flipTargetProfitPct);
  const flipMinProfitFloor = setField('flipMinProfitFloor', null, defaults.flipMinProfitFloor);
  const flipTargetProfitDollar = setField('flipTargetProfitDollar', null, defaults.flipTargetProfitDollar);

  const rentalTargetCocPct = setField('rentalTargetCocPct', null, defaults.rentalTargetCocPct);
  const rentalMinDscr = setField('rentalMinDscr', null, defaults.rentalMinDscr);

  const brrrrTargetCashLeft = setField('brrrrTargetCashLeft', null, defaults.brrrrTargetCashLeft);

  const liveInMaxMonthlyPayment = setField('liveInMaxMonthlyPayment', null, defaults.liveInMaxMonthlyPayment);
  const fha203kRehabThreshold = setField('fha203kRehabThreshold', null, defaults.fha203kRehabThreshold);

  const mergedFinConfig = getMergedFinancingConfig(profile);
  const fhaLimitInfo = getFhaLimitForProperty(countyName, units, mergedFinConfig);
  const liveInFit = evaluateLiveInFitCompat({
    property,
    floodZone,
    floodSfha,
    zoningCode,
    countyName,
    units
  });

  const arvConfidence = assessArvConfidence({
    comps,
    appraisalGrid: appraisalArvGrid || appraisalAsIsGrid
  });

  const inputs = {
    strategy,
    county: countyName,
    units,
    hasHoa: property?.has_hoa ?? (propHoaMonthly > 0 ? true : null),
    floodZone,
    floodSfha: Boolean(floodSfha),
    isHighRiskFlood: highRiskFlood,
    zoningCode,
    askingPrice,
    arv,
    sqft,
    beds,
    baths,
    yearBuilt,
    rehabMode,
    rehabPerSqft,
    rehabLumpSum,
    contingencyPct,
    buyClosingPct,
    sellClosingPct,
    monthsHeld,
    monthlyTaxes,
    monthlyInsurance,
    monthlyFloodInsurance,
    monthlyUtilities,
    monthlyHoa,
    loanType,
    ltvPct,
    downPaymentPct,
    ratePct,
    pointsPct,
    termYears,
    interestOnly,
    rehabFinancedPct,
    refiLtvPct,
    refiClosingPct,
    refiRatePct,
    refiTermYears,
    monthlyRent,
    rentFallbackLabel,
    vacancyPct,
    maintenancePct,
    capexPct,
    managementPct,
    flipProfitMode,
    flipTargetProfitPct,
    flipMinProfitFloor,
    flipTargetProfitDollar,
    rentalTargetCocPct,
    rentalMinDscr,
    brrrrTargetCashLeft,
    liveInMaxMonthlyPayment,
    fha203kRehabThreshold
  };

  return {
    inputs,
    fieldSources,
    arvConfidence,
    fhaLimitInfo,
    liveInFit,
    isHighRiskFlood: highRiskFlood
  };
}

function evaluateLiveInFitCompat({ property, floodZone, floodSfha, zoningCode, countyName, units }) {
  return {
    county: countyName,
    units,
    floodZone,
    isHighRiskFlood: isHighRiskFloodZone(floodZone, floodSfha),
    zoningCode: zoningCode || property?.zoning_code || null,
    propertyType: property?.property_type || null
  };
}

/**
 * Validates numeric assumptions & identifies missing required inputs cleanly without throwing.
 */
export function validateMaoInputs(strategy, inputs = {}) {
  const errors = {};
  const missingInputs = [];

  const checkNonNeg = (key, label, max = null) => {
    const raw = inputs[key];
    if (raw === '' || raw == null) return;
    const n = Number(raw);
    if (!Number.isFinite(n)) {
      errors[key] = `${label} must be a valid number.`;
      return;
    }
    if (n < 0) {
      errors[key] = `${label} cannot be negative.`;
      return;
    }
    if (max != null && n > max) {
      errors[key] = `${label} cannot exceed ${max}.`;
    }
  };

  checkNonNeg('askingPrice', 'Asking price');
  checkNonNeg('arv', 'ARV / estimated value');
  checkNonNeg('sqft', 'Living sqft');
  checkNonNeg('rehabPerSqft', 'Rehab $/sqft');
  checkNonNeg('rehabLumpSum', 'Rehab lump sum');
  checkNonNeg('contingencyPct', 'Contingency %', 100);
  checkNonNeg('buyClosingPct', 'Buy closing %', 50);
  checkNonNeg('sellClosingPct', 'Sell closing %', 50);
  checkNonNeg('monthsHeld', 'Months held', 120);
  checkNonNeg('monthlyTaxes', 'Monthly taxes');
  checkNonNeg('monthlyInsurance', 'Monthly insurance');
  checkNonNeg('monthlyFloodInsurance', 'Monthly flood insurance');
  checkNonNeg('monthlyUtilities', 'Monthly utilities');
  checkNonNeg('monthlyHoa', 'Monthly HOA');
  checkNonNeg('ltvPct', 'LTV %', 100);
  checkNonNeg('downPaymentPct', 'Down payment %', 100);
  checkNonNeg('ratePct', 'Interest rate %', 40);
  checkNonNeg('pointsPct', 'Loan points %', 20);
  checkNonNeg('termYears', 'Loan term (years)', 50);
  checkNonNeg('refiLtvPct', 'Refi LTV %', 100);
  checkNonNeg('refiClosingPct', 'Refi closing %', 25);
  checkNonNeg('refiRatePct', 'Refi rate %', 40);
  checkNonNeg('refiTermYears', 'Refi term (years)', 50);
  checkNonNeg('monthlyRent', 'Monthly rent');
  checkNonNeg('vacancyPct', 'Vacancy %', 95);
  checkNonNeg('maintenancePct', 'Maintenance %', 95);
  checkNonNeg('capexPct', 'CapEx %', 95);
  checkNonNeg('managementPct', 'Management %', 95);
  checkNonNeg('flipTargetProfitPct', 'Target profit %', 100);
  checkNonNeg('flipMinProfitFloor', 'Min profit floor');
  checkNonNeg('flipTargetProfitDollar', 'Target profit $');
  checkNonNeg('rentalTargetCocPct', 'Target Cash-on-Cash %', 200);
  checkNonNeg('rentalMinDscr', 'Minimum DSCR', 10);
  checkNonNeg('brrrrTargetCashLeft', 'Target cash left in deal');
  checkNonNeg('liveInMaxMonthlyPayment', 'Max monthly payment');
  checkNonNeg('fha203kRehabThreshold', '203(k) rehab threshold');

  if (
    strategy !== 'live_in' &&
    inputs.loanType !== 'cash' &&
    numOrDefault(inputs.ltvPct, 0) > 0 &&
    !inputs.interestOnly &&
    numOrDefault(inputs.termYears, 0) <= 0
  ) {
    errors.termYears = 'Loan term must be greater than 0 years for an amortizing loan.';
  }

  if (strategy === 'live_in' && numOrDefault(inputs.termYears, 0) <= 0) {
    errors.termYears = 'FHA loan term must be greater than 0 years.';
  }

  // Required inputs by strategy (prompt gracefully instead of returning NaN)
  if (strategy === 'flip') {
    if (!(numOrNull(inputs.arv) > 0)) {
      missingInputs.push({
        key: 'arv',
        label: 'ARV / estimated value',
        message: 'Enter an ARV (or add comps on Value & Comps) to calculate your Flip MAO.'
      });
    }
  } else if (strategy === 'rental') {
    if (!(numOrNull(inputs.monthlyRent) > 0)) {
      missingInputs.push({
        key: 'monthlyRent',
        label: 'Monthly rent',
        message: 'Enter an expected monthly rent to calculate Rental MAO.'
      });
    }
  } else if (strategy === 'brrrr') {
    if (!(numOrNull(inputs.arv) > 0)) {
      missingInputs.push({
        key: 'arv',
        label: 'ARV / estimated value',
        message: 'Enter an ARV to calculate your post-rehab BRRRR refinance MAO.'
      });
    }
  } else if (strategy === 'live_in') {
    if (!(numOrNull(inputs.liveInMaxMonthlyPayment) > 0)) {
      missingInputs.push({
        key: 'liveInMaxMonthlyPayment',
        label: 'Max monthly payment',
        message: 'Enter your target max monthly housing payment to solve your Live-in FHA MAO.'
      });
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    missingInputs
  };
}

/**
 * Shared rehab calculation with contingency.
 */
export function computeRehabBreakdown(inputs = {}) {
  const mode = inputs.rehabMode === 'lump_sum' ? 'lump_sum' : 'per_sqft';
  const sqft = Math.max(0, numOrDefault(inputs.sqft, 0));
  const perSqft = Math.max(0, numOrDefault(inputs.rehabPerSqft, 0));
  const lumpSum = Math.max(0, numOrDefault(inputs.rehabLumpSum, 0));
  const contingencyPct = clamp(numOrDefault(inputs.contingencyPct, 0), 0, 100);

  const baseRehab = Math.round(mode === 'lump_sum' ? lumpSum : sqft * perSqft);
  const contingency = Math.round(baseRehab * (contingencyPct / 100));
  const totalRehab = baseRehab + contingency;

  return {
    mode,
    sqft,
    perSqft,
    lumpSum,
    contingencyPct,
    baseRehab,
    contingency,
    totalRehab
  };
}

function resolveRehabSource(inputs, fieldSources = {}) {
  if (inputs.rehabMode === 'lump_sum') {
    return fieldSources.rehabLumpSum || fieldSources.rehabMode || 'defaults';
  }
  const sfSrc = fieldSources.sqft || 'defaults';
  const rateSrc = fieldSources.rehabPerSqft || 'defaults';
  if (sfSrc === 'edited' || rateSrc === 'edited') return 'edited';
  if (sfSrc === 'property') return 'property';
  return 'defaults';
}

function buildGapMetrics(mao, askingPrice) {
  const ask = numOrNull(askingPrice);
  if (mao == null || !Number.isFinite(mao) || ask == null || ask <= 0) {
    return {
      askingPrice: ask,
      gap: null,
      gapPct: null,
      askExceedsMao: false
    };
  }
  const gap = Math.round(mao - ask); // positive => MAO above ask (good), negative => ask exceeds MAO
  const gapPct = Math.round((gap / ask) * 1000) / 10;
  return {
    askingPrice: ask,
    gap,
    gapPct,
    askExceedsMao: ask > mao
  };
}

/**
 * 1. FLIP MAO SOLVER
 * MAO = ARV - sell costs - rehab (incl. contingency) - holding - financing - buy closing - target profit
 */
export function calculateFlipMao(inputs = {}, fieldSources = {}) {
  const validation = validateMaoInputs('flip', inputs);
  const rehab = computeRehabBreakdown(inputs);
  const arv = numOrNull(inputs.arv);

  if (!validation.valid || validation.missingInputs.length > 0 || !(arv > 0)) {
    return {
      ready: false,
      strategy: 'flip',
      mao: null,
      ...buildGapMetrics(null, inputs.askingPrice),
      seventyPercentRule: arv > 0 ? Math.round(arv * 0.7 - rehab.totalRehab) : null,
      rehab,
      summaryMetrics: {},
      steps: [],
      flags: [],
      validationErrors: validation.errors,
      missingInputs: validation.missingInputs
    };
  }

  const sellClosingPct = numOrDefault(inputs.sellClosingPct, 7);
  const buyClosingPct = numOrDefault(inputs.buyClosingPct, 2);
  const sellCosts = Math.round(arv * (sellClosingPct / 100));

  const monthsHeld = Math.max(0, numOrDefault(inputs.monthsHeld, 6));
  const includeFlood = isHighRiskFloodZone(inputs.floodZone, inputs.floodSfha);
  const monthlyFlood = includeFlood ? numOrDefault(inputs.monthlyFloodInsurance, 0) : 0;
  const monthlyHolding =
    numOrDefault(inputs.monthlyTaxes, 0) +
    numOrDefault(inputs.monthlyInsurance, 0) +
    monthlyFlood +
    numOrDefault(inputs.monthlyUtilities, 0) +
    numOrDefault(inputs.monthlyHoa, 0);
  const holdingCosts = Math.round(monthlyHolding * monthsHeld);

  // Flip target profit: % of ARV with min $ floor, or explicit $ toggle
  const profitMode = inputs.flipProfitMode === 'dollar' ? 'dollar' : 'pct';
  const pctProfit = Math.round(arv * (numOrDefault(inputs.flipTargetProfitPct, 15) / 100));
  const floorProfit = Math.round(numOrDefault(inputs.flipMinProfitFloor, 35000));
  const dollarProfit = Math.round(numOrDefault(inputs.flipTargetProfitDollar, 50000));
  const floorApplied = profitMode === 'pct' && floorProfit > pctProfit;
  const targetProfit = profitMode === 'dollar' ? dollarProfit : Math.max(pctProfit, floorProfit);

  // Financing costs (proportional to purchase price P + fixed portion on financed rehab)
  const isCash = inputs.loanType === 'cash' || numOrDefault(inputs.ltvPct, 0) <= 0;
  const ltv = isCash ? 0 : clamp(numOrDefault(inputs.ltvPct, 80), 0, 100) / 100;
  const rateMonthly = isCash ? 0 : numOrDefault(inputs.ratePct, 10.5) / 100 / 12;
  const pointsFrac = isCash ? 0 : numOrDefault(inputs.pointsPct, 2) / 100;
  const rehabFinPct =
    isCash || inputs.loanType !== 'hard_money'
      ? 0
      : clamp(numOrDefault(inputs.rehabFinancedPct, 100), 0, 100) / 100;

  const carryFactor = pointsFrac + rateMonthly * monthsHeld;
  const kFin = ltv * carryFactor;
  const fixedRehabFinancing = Math.round(rehab.totalRehab * rehabFinPct * carryFactor);
  const kBuy = buyClosingPct / 100;

  const netBeforePurchase =
    arv - sellCosts - rehab.totalRehab - holdingCosts - fixedRehabFinancing - targetProfit;
  const mao = Math.round(netBeforePurchase / (1 + kBuy + kFin));

  const buyClosingAtMao = Math.round(mao * kBuy);
  const financingOnPurchaseAtMao = Math.round(mao * kFin);
  const totalFinancingAtMao = financingOnPurchaseAtMao + fixedRehabFinancing;
  const projectedProfitAtMao =
    arv - sellCosts - rehab.totalRehab - holdingCosts - totalFinancingAtMao - buyClosingAtMao - mao;
  const totalCashNeededAtMao =
    Math.round(mao * (1 - ltv) + buyClosingAtMao + rehab.totalRehab * (1 - rehabFinPct) + holdingCosts + totalFinancingAtMao);
  const projectedRoiPct =
    totalCashNeededAtMao > 0
      ? Math.round((projectedProfitAtMao / totalCashNeededAtMao) * 1000) / 10
      : null;

  const seventyPercentRule = Math.round(arv * 0.7 - rehab.totalRehab);

  const steps = [
    {
      label: 'After-Repair Value (ARV)',
      formula: 'Exit resale value',
      value: arv,
      source: fieldSources.arv || 'defaults'
    },
    {
      label: `Sell closing costs (${sellClosingPct}%)`,
      formula: `${fmtMaoMoney(arv)} × ${sellClosingPct}% (incl. agent fees)`,
      value: -sellCosts,
      source: fieldSources.sellClosingPct || 'defaults'
    },
    {
      label: `Rehab + ${rehab.contingencyPct}% contingency`,
      formula:
        rehab.mode === 'lump_sum'
          ? `${fmtMaoMoney(rehab.baseRehab)} lump sum + ${fmtMaoMoney(rehab.contingency)}`
          : `${rehab.sqft.toLocaleString()} sf × $${rehab.perSqft}/sf + ${fmtMaoMoney(rehab.contingency)}`,
      value: -rehab.totalRehab,
      source: resolveRehabSource(inputs, fieldSources)
    },
    {
      label: `Holding costs (${monthsHeld} mo)`,
      formula: `${fmtMaoMoney(monthlyHolding)}/mo × ${monthsHeld} mo${includeFlood ? ' (incl. AE/VE flood ins.)' : ''}`,
      value: -holdingCosts,
      source: fieldSources.monthsHeld || fieldSources.monthlyTaxes || 'defaults'
    },
    {
      label: isCash ? 'Financing costs (Cash)' : `Financing (${inputs.loanType}, ${Math.round(ltv * 100)}% LTV)`,
      formula: isCash
        ? 'All-cash purchase ($0 loan costs)'
        : `Points (${numOrDefault(inputs.pointsPct, 0)}%) + ${numOrDefault(inputs.ratePct, 0)}% interest over ${monthsHeld} mo`,
      value: -totalFinancingAtMao,
      source: fieldSources.ratePct || fieldSources.ltvPct || 'defaults'
    },
    {
      label: `Buy closing costs (${buyClosingPct}%)`,
      formula: `${fmtMaoMoney(mao)} × ${buyClosingPct}%`,
      value: -buyClosingAtMao,
      source: fieldSources.buyClosingPct || 'defaults'
    },
    {
      label:
        profitMode === 'dollar'
          ? 'Target profit (fixed $)'
          : floorApplied
            ? `Target profit (min floor $${Math.round(floorProfit / 1000)}K)`
            : `Target profit (${numOrDefault(inputs.flipTargetProfitPct, 15)}% of ARV)`,
      formula:
        profitMode === 'dollar'
          ? 'Fixed profit target'
          : floorApplied
            ? `Max(${numOrDefault(inputs.flipTargetProfitPct, 15)}% ARV = ${fmtMaoMoney(pctProfit)}, floor ${fmtMaoMoney(floorProfit)})`
            : `${fmtMaoMoney(arv)} × ${numOrDefault(inputs.flipTargetProfitPct, 15)}%`,
      value: -targetProfit,
      source:
        profitMode === 'dollar'
          ? (fieldSources.flipTargetProfitDollar || 'defaults')
          : (fieldSources.flipTargetProfitPct || 'defaults')
    },
    {
      label: 'Max Allowable Offer (MAO)',
      formula: 'Solved algebraically so profit = target at MAO',
      value: mao,
      source: 'calculated',
      isResult: true
    }
  ];

  const flags = [];
  if (mao < 0) {
    flags.push({
      severity: 'red_flag',
      text: `Negative MAO (${fmtMaoMoney(mao)}): rehab, costs, and target profit exceed ARV.`
    });
  }
  if (includeFlood) {
    flags.push({
      severity: 'watch',
      text: `High-risk flood zone (${inputs.floodZone || 'SFHA'}): ${fmtMaoMoney(monthlyFlood)}/mo flood insurance included in holding costs.`
    });
  }

  return {
    ready: true,
    strategy: 'flip',
    mao,
    ...buildGapMetrics(mao, inputs.askingPrice),
    seventyPercentRule,
    rehab,
    summaryMetrics: {
      arv,
      totalRehab: rehab.totalRehab,
      sellCosts,
      holdingCosts,
      financingCosts: totalFinancingAtMao,
      buyClosingCosts: buyClosingAtMao,
      targetProfit,
      projectedProfit: projectedProfitAtMao,
      projectedRoiPct,
      totalCashNeeded: totalCashNeededAtMao,
      primaryReturnLabel: 'Target Profit',
      primaryReturnValue: `${fmtMaoMoney(targetProfit)}${projectedRoiPct != null ? ` (${projectedRoiPct}% CoC)` : ''}`
    },
    steps,
    flags,
    isNegativeMao: mao < 0,
    validationErrors: {},
    missingInputs: []
  };
}

/**
 * 2. RENTAL MAO SOLVER
 * Solves algebraically for P_coc (Cash-on-Cash >= target) and P_dscr (DSCR >= min),
 * using NOI = rent - vacancy - taxes - insurance - flood - maintenance - capex - management - HOA.
 * Returns min(P_coc, P_dscr).
 */
export function calculateRentalMao(inputs = {}, fieldSources = {}) {
  const validation = validateMaoInputs('rental', inputs);
  const rehab = computeRehabBreakdown(inputs);
  const arv = numOrNull(inputs.arv);
  const monthlyRent = numOrNull(inputs.monthlyRent);

  if (!validation.valid || validation.missingInputs.length > 0 || !(monthlyRent > 0)) {
    return {
      ready: false,
      strategy: 'rental',
      mao: null,
      ...buildGapMetrics(null, inputs.askingPrice),
      seventyPercentRule: arv > 0 ? Math.round(arv * 0.7 - rehab.totalRehab) : null,
      rehab,
      summaryMetrics: {},
      steps: [],
      flags: [],
      validationErrors: validation.errors,
      missingInputs: validation.missingInputs
    };
  }

  const vacancyPct = numOrDefault(inputs.vacancyPct, 5);
  const maintenancePct = numOrDefault(inputs.maintenancePct, 5);
  const capexPct = numOrDefault(inputs.capexPct, 5);
  const managementPct = numOrDefault(inputs.managementPct, 8);
  const buyClosingPct = numOrDefault(inputs.buyClosingPct, 2);

  const includeFlood = isHighRiskFloodZone(inputs.floodZone, inputs.floodSfha);
  const monthlyFlood = includeFlood ? numOrDefault(inputs.monthlyFloodInsurance, 0) : 0;

  const annualGrossRent = monthlyRent * 12;
  const annualVacancy = annualGrossRent * (vacancyPct / 100);
  const annualVarOpEx = annualGrossRent * ((maintenancePct + capexPct + managementPct) / 100);
  const annualFixedOpEx =
    12 *
    (numOrDefault(inputs.monthlyTaxes, 0) +
      numOrDefault(inputs.monthlyInsurance, 0) +
      monthlyFlood +
      numOrDefault(inputs.monthlyHoa, 0));
  const annualOperatingExpenses = Math.round(annualVacancy + annualVarOpEx + annualFixedOpEx);
  const annualNoi = Math.round(annualGrossRent - annualOperatingExpenses);

  const isCash = inputs.loanType === 'cash' || numOrDefault(inputs.ltvPct, 0) <= 0;
  const ltv = isCash ? 0 : clamp(numOrDefault(inputs.ltvPct, 75), 0, 100) / 100;
  const ratePct = isCash ? 0 : numOrDefault(inputs.ratePct, 7.0);
  const pointsFrac = isCash ? 0 : numOrDefault(inputs.pointsPct, 0) / 100;
  const termYears = isCash ? 0 : numOrDefault(inputs.termYears, 30);
  const interestOnly = isCash ? false : Boolean(inputs.interestOnly);
  const annualMipRate = inputs.loanType === 'fha' && !isCash ? 0.0055 : 0;

  const piFactor = isCash ? 0 : monthlyPiFactorPerDollar(ratePct, termYears, interestOnly);
  const annualDebtServicePerDollarOfLoan = isCash ? 0 : piFactor * 12 + annualMipRate;
  const kDs = ltv * annualDebtServicePerDollarOfLoan; // Annual debt service per $1 of purchase price P

  const targetCoc = numOrDefault(inputs.rentalTargetCocPct, 8) / 100;
  const minDscr = numOrDefault(inputs.rentalMinDscr, 1.25);

  const kCash = 1 - ltv + buyClosingPct / 100 + ltv * pointsFrac; // Cash out-of-pocket per $1 of purchase price P
  const fixedCash = rehab.totalRehab;

  const flags = [];
  if (annualNoi <= 0) {
    flags.push({
      severity: 'red_flag',
      text: `Net Operating Income is ${fmtMaoMoney(annualNoi)}/yr — rent cannot cover operating expenses at this level.`
    });
  }

  let pDscr = Infinity;
  if (!isCash && kDs > 0 && minDscr > 0) {
    pDscr = annualNoi / (minDscr * kDs);
  }

  let pCoc = Infinity;
  const cocDenom = kDs + targetCoc * kCash;
  if (cocDenom > 0) {
    pCoc = (annualNoi - targetCoc * fixedCash) / cocDenom;
  }

  const rawMao = Math.min(pDscr, pCoc);
  const mao = Number.isFinite(rawMao) ? Math.round(rawMao) : 0;

  let bindingConstraint = 'Both';
  if (pDscr < pCoc - 1) bindingConstraint = 'DSCR';
  else if (pCoc < pDscr - 1) bindingConstraint = 'Cash-on-Cash';
  if (isCash) bindingConstraint = 'Cash-on-Cash (All Cash)';

  const annualDebtServiceAtMao = Math.round(Math.max(0, mao) * kDs);
  const annualCashFlowAtMao = annualNoi - annualDebtServiceAtMao;
  const cashInvestedAtMao = Math.round(Math.max(0, mao) * kCash + fixedCash);
  const actualCocAtMao =
    cashInvestedAtMao > 0
      ? Math.round((annualCashFlowAtMao / cashInvestedAtMao) * 1000) / 10
      : null;
  const actualDscrAtMao =
    annualDebtServiceAtMao > 0
      ? Math.round((annualNoi / annualDebtServiceAtMao) * 100) / 100
      : null;

  const seventyPercentRule = arv > 0 ? Math.round(arv * 0.7 - rehab.totalRehab) : null;

  if (mao < 0) {
    flags.push({
      severity: 'red_flag',
      text: `Negative MAO (${fmtMaoMoney(mao)}): NOI cannot hit ${numOrDefault(inputs.rentalTargetCocPct, 8)}% Cash-on-Cash with ${fmtMaoMoney(fixedCash)} upfront rehab.`
    });
  }
  if (inputs.rentFallbackLabel) {
    flags.push({
      severity: 'watch',
      text: `Using ${inputs.rentFallbackLabel} (${fmtMaoMoney(monthlyRent)}/mo). Edit rent to match actual unit comps.`
    });
  }
  if (includeFlood) {
    flags.push({
      severity: 'watch',
      text: `High-risk flood zone (${inputs.floodZone || 'SFHA'}): ${fmtMaoMoney(monthlyFlood)}/mo flood insurance included in NOI.`
    });
  }

  const steps = [
    {
      label: 'Gross annual rent',
      formula: `${fmtMaoMoney(monthlyRent)}/mo × 12`,
      value: annualGrossRent,
      source: fieldSources.monthlyRent || 'defaults'
    },
    {
      label: `Vacancy & variable OpEx (${vacancyPct + maintenancePct + capexPct + managementPct}%)`,
      formula: `Vacancy ${vacancyPct}% + Maint ${maintenancePct}% + CapEx ${capexPct}% + Mgmt ${managementPct}%`,
      value: -Math.round(annualVacancy + annualVarOpEx),
      source: fieldSources.vacancyPct || 'defaults'
    },
    {
      label: 'Fixed annual expenses (Tax/Ins/Flood/HOA)',
      formula: `${fmtMaoMoney(Math.round(annualFixedOpEx / 12))}/mo × 12`,
      value: -Math.round(annualFixedOpEx),
      source: fieldSources.monthlyTaxes || 'defaults'
    },
    {
      label: 'Net Operating Income (NOI)',
      formula: 'Effective income − operating expenses',
      value: annualNoi,
      source: 'calculated'
    },
    {
      label: `DSCR cap price (min ${minDscr}x DSCR)`,
      formula: isCash
        ? 'No debt service (All cash)'
        : `${fmtMaoMoney(annualNoi)} ÷ (${minDscr} × ${(kDs * 100).toFixed(2)}% debt factor)`,
      value: Number.isFinite(pDscr) ? Math.round(pDscr) : null,
      source: isCash ? 'defaults' : (fieldSources.rentalMinDscr || 'defaults')
    },
    {
      label: `Cash-on-Cash price (${numOrDefault(inputs.rentalTargetCocPct, 8)}% CoC, incl. ${fmtMaoMoney(rehab.totalRehab)} rehab)`,
      formula: `(NOI − ${numOrDefault(inputs.rentalTargetCocPct, 8)}% × Rehab) ÷ (DebtFactor + ${numOrDefault(inputs.rentalTargetCocPct, 8)}% × CashFactor)`,
      value: Number.isFinite(pCoc) ? Math.round(pCoc) : null,
      source: fieldSources.rentalTargetCocPct || 'defaults'
    },
    {
      label: `Max Allowable Offer (${bindingConstraint} binds)`,
      formula: 'min(DSCR price, Cash-on-Cash price)',
      value: mao,
      source: 'calculated',
      isResult: true
    }
  ];

  return {
    ready: true,
    strategy: 'rental',
    mao,
    ...buildGapMetrics(mao, inputs.askingPrice),
    seventyPercentRule,
    rehab,
    summaryMetrics: {
      monthlyRent,
      annualNoi,
      pDscr: Number.isFinite(pDscr) ? Math.round(pDscr) : null,
      pCoc: Number.isFinite(pCoc) ? Math.round(pCoc) : null,
      bindingConstraint,
      monthlyCashFlowAtMao: Math.round(annualCashFlowAtMao / 12),
      cashInvestedAtMao,
      actualCocPct: actualCocAtMao,
      actualDscr: actualDscrAtMao,
      primaryReturnLabel: `${bindingConstraint} binds`,
      primaryReturnValue: `${actualCocAtMao != null ? `${actualCocAtMao}% CoC` : '—'} · ${actualDscrAtMao != null ? `${actualDscrAtMao}x DSCR` : 'All cash'}`
    },
    steps,
    flags,
    isNegativeMao: mao < 0,
    validationErrors: {},
    missingInputs: []
  };
}

/**
 * 3. BRRRR MAO SOLVER
 * MAO = (ARV × refi LTV − refi closing) + target cash left in deal − rehab − buy closing − holding − financing costs
 */
export function calculateBrrrrMao(inputs = {}, fieldSources = {}) {
  const validation = validateMaoInputs('brrrr', inputs);
  const rehab = computeRehabBreakdown(inputs);
  const arv = numOrNull(inputs.arv);

  if (!validation.valid || validation.missingInputs.length > 0 || !(arv > 0)) {
    return {
      ready: false,
      strategy: 'brrrr',
      mao: null,
      ...buildGapMetrics(null, inputs.askingPrice),
      seventyPercentRule: arv > 0 ? Math.round(arv * 0.7 - rehab.totalRehab) : null,
      rehab,
      summaryMetrics: {},
      steps: [],
      flags: [],
      validationErrors: validation.errors,
      missingInputs: validation.missingInputs
    };
  }

  const refiLtvPct = clamp(numOrDefault(inputs.refiLtvPct, 75), 0, 100);
  const refiClosingPct = clamp(numOrDefault(inputs.refiClosingPct, 2), 0, 25);
  const grossRefiLoan = Math.round(arv * (refiLtvPct / 100));
  const refiClosingCosts = Math.round(grossRefiLoan * (refiClosingPct / 100));
  const netRefiProceeds = grossRefiLoan - refiClosingCosts;

  const targetCashLeft = Math.max(0, Math.round(numOrDefault(inputs.brrrrTargetCashLeft, 10000)));
  const buyClosingPct = numOrDefault(inputs.buyClosingPct, 2);
  const monthsHeld = Math.max(0, numOrDefault(inputs.monthsHeld, 6));

  const includeFlood = isHighRiskFloodZone(inputs.floodZone, inputs.floodSfha);
  const monthlyFlood = includeFlood ? numOrDefault(inputs.monthlyFloodInsurance, 0) : 0;
  const monthlyHolding =
    numOrDefault(inputs.monthlyTaxes, 0) +
    numOrDefault(inputs.monthlyInsurance, 0) +
    monthlyFlood +
    numOrDefault(inputs.monthlyUtilities, 0) +
    numOrDefault(inputs.monthlyHoa, 0);
  const holdingCosts = Math.round(monthlyHolding * monthsHeld);

  const isCash = inputs.loanType === 'cash' || numOrDefault(inputs.ltvPct, 0) <= 0;
  const ltv = isCash ? 0 : clamp(numOrDefault(inputs.ltvPct, 80), 0, 100) / 100;
  const rateMonthly = isCash ? 0 : numOrDefault(inputs.ratePct, 10.5) / 100 / 12;
  const pointsFrac = isCash ? 0 : numOrDefault(inputs.pointsPct, 2) / 100;
  const rehabFinPct =
    isCash || inputs.loanType !== 'hard_money'
      ? 0
      : clamp(numOrDefault(inputs.rehabFinancedPct, 100), 0, 100) / 100;

  const carryFactor = pointsFrac + rateMonthly * monthsHeld;
  const kFin = ltv * carryFactor;
  const fixedRehabFinancing = Math.round(rehab.totalRehab * rehabFinPct * carryFactor);
  const kBuy = buyClosingPct / 100;

  const mao = Math.round(
    (netRefiProceeds + targetCashLeft - rehab.totalRehab - holdingCosts - fixedRehabFinancing) /
      (1 + kBuy + kFin)
  );

  const buyClosingAtMao = Math.round(mao * kBuy);
  const totalFinancingAtMao = Math.round(mao * kFin) + fixedRehabFinancing;
  const totalAllInAtMao = mao + buyClosingAtMao + rehab.totalRehab + holdingCosts + totalFinancingAtMao;
  const actualCashLeftAtMao = totalAllInAtMao - netRefiProceeds;
  const equityAtRefi = arv - grossRefiLoan;

  // Optional post-refi cash flow if rent is available
  const monthlyRent = numOrNull(inputs.monthlyRent);
  let postRefiMonthlyCashFlow = null;
  let postRefiDscr = null;
  if (monthlyRent > 0) {
    const annualGross = monthlyRent * 12;
    const opExPct =
      numOrDefault(inputs.vacancyPct, 5) +
      numOrDefault(inputs.maintenancePct, 5) +
      numOrDefault(inputs.capexPct, 5) +
      numOrDefault(inputs.managementPct, 8);
    const annualNoi =
      annualGross * (1 - opExPct / 100) -
      12 *
        (numOrDefault(inputs.monthlyTaxes, 0) +
          numOrDefault(inputs.monthlyInsurance, 0) +
          monthlyFlood +
          numOrDefault(inputs.monthlyHoa, 0));
    const refiPiMonthly = calculateMortgagePayment(
      grossRefiLoan,
      numOrDefault(inputs.refiRatePct, 7.0) / 100,
      numOrDefault(inputs.refiTermYears, 30)
    );
    const annualDebt = refiPiMonthly * 12;
    postRefiMonthlyCashFlow = Math.round((annualNoi - annualDebt) / 12);
    postRefiDscr = annualDebt > 0 ? Math.round((annualNoi / annualDebt) * 100) / 100 : null;
  }

  const seventyPercentRule = Math.round(arv * 0.7 - rehab.totalRehab);

  const flags = [];
  if (mao < 0) {
    flags.push({
      severity: 'red_flag',
      text: `Negative MAO (${fmtMaoMoney(mao)}): refi proceeds + allowed cash left cannot cover rehab and holding costs.`
    });
  }
  if (includeFlood) {
    flags.push({
      severity: 'watch',
      text: `High-risk flood zone (${inputs.floodZone || 'SFHA'}): ${fmtMaoMoney(monthlyFlood)}/mo flood insurance included.`
    });
  }

  const steps = [
    {
      label: `Refinance loan (${refiLtvPct}% of ${fmtMaoMoney(arv)} ARV)`,
      formula: `${fmtMaoMoney(arv)} × ${refiLtvPct}%`,
      value: grossRefiLoan,
      source: fieldSources.refiLtvPct || 'defaults'
    },
    ...(refiClosingCosts > 0
      ? [
          {
            label: `Refi closing costs (${refiClosingPct}%)`,
            formula: `${fmtMaoMoney(grossRefiLoan)} × ${refiClosingPct}%`,
            value: -refiClosingCosts,
            source: fieldSources.refiClosingPct || 'defaults'
          }
        ]
      : []),
    {
      label: 'Target cash left in deal',
      formula: 'Allowable unrecovered equity after refi',
      value: targetCashLeft,
      source: fieldSources.brrrrTargetCashLeft || 'defaults'
    },
    {
      label: `Rehab + ${rehab.contingencyPct}% contingency`,
      formula:
        rehab.mode === 'lump_sum'
          ? `${fmtMaoMoney(rehab.baseRehab)} + ${fmtMaoMoney(rehab.contingency)}`
          : `${rehab.sqft.toLocaleString()} sf × $${rehab.perSqft}/sf + ${fmtMaoMoney(rehab.contingency)}`,
      value: -rehab.totalRehab,
      source: resolveRehabSource(inputs, fieldSources)
    },
    {
      label: `Holding costs (${monthsHeld} mo)`,
      formula: `${fmtMaoMoney(monthlyHolding)}/mo × ${monthsHeld} mo`,
      value: -holdingCosts,
      source: fieldSources.monthsHeld || 'defaults'
    },
    {
      label: isCash ? 'Acquisition financing (Cash)' : `Acquisition financing (${inputs.loanType})`,
      formula: isCash ? 'All cash' : `Points & interest over ${monthsHeld} mo`,
      value: -totalFinancingAtMao,
      source: fieldSources.ratePct || 'defaults'
    },
    {
      label: `Buy closing costs (${buyClosingPct}%)`,
      formula: `${fmtMaoMoney(mao)} × ${buyClosingPct}%`,
      value: -buyClosingAtMao,
      source: fieldSources.buyClosingPct || 'defaults'
    },
    {
      label: 'Max Allowable Offer (MAO)',
      formula: `Total all-in ${fmtMaoMoney(totalAllInAtMao)} − Net refi ${fmtMaoMoney(netRefiProceeds)} = ${fmtMaoMoney(actualCashLeftAtMao)} cash left`,
      value: mao,
      source: 'calculated',
      isResult: true
    }
  ];

  return {
    ready: true,
    strategy: 'brrrr',
    mao,
    ...buildGapMetrics(mao, inputs.askingPrice),
    seventyPercentRule,
    rehab,
    summaryMetrics: {
      arv,
      grossRefiLoan,
      netRefiProceeds,
      totalAllInAtMao,
      actualCashLeftAtMao,
      targetCashLeft,
      equityAtRefi,
      postRefiMonthlyCashFlow,
      postRefiDscr,
      primaryReturnLabel: 'Cash left at MAO',
      primaryReturnValue: `${fmtMaoMoney(actualCashLeftAtMao)} (${fmtMaoMoney(equityAtRefi)} equity)`
    },
    steps,
    flags,
    isNegativeMao: mao < 0,
    validationErrors: {},
    missingInputs: []
  };
}

/**
 * 4. LIVE-IN FHA MAO SOLVER
 * Finds the max purchase price where P&I + MIP + taxes + insurance (+ flood) + HOA <= max monthly payment,
 * capped at the county FHA base loan limit. Shows 3.5% down, limit-exceeded flag, and 203(k) flag.
 */
export function calculateLiveInFhaMao(inputs = {}, fieldSources = {}, profile = null) {
  const validation = validateMaoInputs('live_in', inputs);
  const rehab = computeRehabBreakdown(inputs);
  const arv = numOrNull(inputs.arv);
  const maxPayment = numOrNull(inputs.liveInMaxMonthlyPayment);

  const mergedFin = getMergedFinancingConfig(profile);
  const fhaLimitInfo = getFhaLimitForProperty(
    inputs.county || 'Broward',
    inputs.units || 1,
    mergedFin
  );

  if (!validation.valid || validation.missingInputs.length > 0 || !(maxPayment > 0)) {
    return {
      ready: false,
      strategy: 'live_in',
      mao: null,
      ...buildGapMetrics(null, inputs.askingPrice),
      seventyPercentRule: arv > 0 ? Math.round(arv * 0.7 - rehab.totalRehab) : null,
      rehab,
      summaryMetrics: { fhaLimitInfo },
      steps: [],
      flags: [],
      validationErrors: validation.errors,
      missingInputs: validation.missingInputs
    };
  }

  const downPct = clamp(
    numOrDefault(inputs.downPaymentPct, mergedFin.fha.minDownPct ?? 3.5),
    0,
    100
  );
  const baseLoanFactor = Math.max(0.01, 1 - downPct / 100);
  const ufmipPct = mergedFin.fha.ufmipPct ?? 1.75;
  const financedLoanFactor = baseLoanFactor * (1 + ufmipPct / 100);

  const ratePct = numOrDefault(inputs.ratePct, mergedFin.defaults.fhaInterestRatePct ?? 6.25);
  const termYears = Math.max(1, numOrDefault(inputs.termYears, mergedFin.fha.loanTermYears ?? 30));
  const piPerFinancedDollar = monthlyPiFactorPerDollar(ratePct, termYears, false);

  const includeFlood = isHighRiskFloodZone(inputs.floodZone, inputs.floodSfha);
  const monthlyFlood = includeFlood ? numOrDefault(inputs.monthlyFloodInsurance, 0) : 0;
  const fixedMonthly =
    numOrDefault(inputs.monthlyTaxes, 0) +
    numOrDefault(inputs.monthlyInsurance, 0) +
    monthlyFlood +
    numOrDefault(inputs.monthlyHoa, 0);

  const availableForPiMip = maxPayment - fixedMonthly;

  const standardMipPct = mergedFin.fha.annualMipPct ?? 0.55;
  const highBalMipPct = mergedFin.fha.annualMipHighBalancePct ?? 0.75;
  const highBalThreshold = mergedFin.fha.highBalanceBaseLoanThreshold ?? 726200;

  const factorForMip = (mipPct) =>
    financedLoanFactor * piPerFinancedDollar + (baseLoanFactor * (mipPct / 100)) / 12;

  let pPayment;
  if (availableForPiMip <= 0) {
    // Fixed escrow + HOA already meet or exceed budget; express true negative algebraic solve
    pPayment = availableForPiMip / factorForMip(standardMipPct);
  } else {
    const pLow = availableForPiMip / factorForMip(standardMipPct);
    const lowBaseLoan = pLow * baseLoanFactor;
    if (lowBaseLoan <= highBalThreshold) {
      pPayment = pLow;
    } else {
      const pHigh = availableForPiMip / factorForMip(highBalMipPct);
      pPayment =
        pHigh * baseLoanFactor > highBalThreshold
          ? pHigh
          : highBalThreshold / baseLoanFactor;
    }
  }

  const maxPriceAtFhaLimit = Math.floor(fhaLimitInfo.limit / baseLoanFactor);
  const paymentBoundedPrice = Math.round(pPayment);
  const mao = Math.round(Math.min(paymentBoundedPrice, maxPriceAtFhaLimit));
  const cappedByFhaLimit = maxPriceAtFhaLimit < paymentBoundedPrice;

  const asking = numOrNull(inputs.askingPrice);
  const askingBaseLoan = asking != null ? Math.round(asking * baseLoanFactor) : null;
  const askExceedsFhaLimit = askingBaseLoan != null && askingBaseLoan > fhaLimitInfo.limit;

  const safeMao = Math.max(0, mao);
  const downPaymentAtMao = Math.round(safeMao * (downPct / 100));
  const baseLoanAtMao = Math.round(safeMao * baseLoanFactor);
  const ufmipAtMao = Math.round(baseLoanAtMao * (ufmipPct / 100));
  const totalLoanAtMao = baseLoanAtMao + ufmipAtMao;
  const activeMipPct =
    baseLoanAtMao > highBalThreshold ? highBalMipPct : standardMipPct;
  const monthlyPiAtMao = Math.round(
    calculateMortgagePayment(totalLoanAtMao, ratePct / 100, termYears)
  );
  const monthlyMipAtMao = Math.round((baseLoanAtMao * (activeMipPct / 100)) / 12);
  const totalMonthlyPaymentAtMao = Math.round(monthlyPiAtMao + monthlyMipAtMao + fixedMonthly);

  // 203(k) rehab threshold check (defaults to Limited 203k $75K cap, configurable in investor_profile)
  const threshold203k = numOrDefault(
    inputs.fha203kRehabThreshold,
    mergedFin.fha.limited203kMaxRehab ?? 75000
  );
  const needs203k = rehab.totalRehab > threshold203k;
  const usesLimited203k = rehab.totalRehab > 0 && rehab.totalRehab <= threshold203k;

  const seventyPercentRule = arv > 0 ? Math.round(arv * 0.7 - rehab.totalRehab) : null;

  const flags = [];
  if (mao < 0) {
    flags.push({
      severity: 'red_flag',
      text: `Taxes, insurance, and HOA (${fmtMaoMoney(fixedMonthly)}/mo) already exceed your ${fmtMaoMoney(maxPayment)}/mo max payment.`
    });
  }
  if (askExceedsFhaLimit) {
    flags.push({
      severity: 'red_flag',
      text: `Asking price (${fmtMaoMoney(asking)}) requires a ${fmtMaoMoney(askingBaseLoan)} base loan, exceeding the ${fhaLimitInfo.countyKey} ${fhaLimitInfo.units}-unit FHA limit of ${fmtMaoMoney(fhaLimitInfo.limit)}${fhaLimitInfo.verify ? ' (verify current HUD cap)' : ''}.`
    });
  } else if (cappedByFhaLimit) {
    flags.push({
      severity: 'watch',
      text: `Your ${fmtMaoMoney(maxPayment)}/mo budget supports ${fmtMaoMoney(paymentBoundedPrice)}, but MAO is capped at ${fmtMaoMoney(maxPriceAtFhaLimit)} by the ${fhaLimitInfo.countyKey} FHA loan limit (${fmtMaoMoney(fhaLimitInfo.limit)}).`
    });
  }

  if (needs203k) {
    flags.push({
      severity: 'red_flag',
      text: `FHA Standard 203(k) flag: estimated rehab (${fmtMaoMoney(rehab.totalRehab)}) exceeds your ${fmtMaoMoney(threshold203k)} 203(k) threshold — requires HUD 203(k) consultant.`
    });
  } else if (usesLimited203k) {
    flags.push({
      severity: 'watch',
      text: `Eligible for FHA Limited 203(k): rehab (${fmtMaoMoney(rehab.totalRehab)}) is within your ${fmtMaoMoney(threshold203k)} threshold.`
    });
  }

  if (includeFlood) {
    flags.push({
      severity: 'watch',
      text: `High-risk flood zone (${inputs.floodZone || 'SFHA'}): ${fmtMaoMoney(monthlyFlood)}/mo flood insurance included in monthly payment.`
    });
  }

  const steps = [
    {
      label: 'Target max monthly payment',
      formula: 'Budget cap for P&I + MIP + taxes + insurance + HOA',
      value: maxPayment,
      source: fieldSources.liveInMaxMonthlyPayment || 'defaults'
    },
    {
      label: 'Monthly taxes, insurance, flood & HOA',
      formula: `${fmtMaoMoney(inputs.monthlyTaxes)} tax + ${fmtMaoMoney(inputs.monthlyInsurance)} ins${includeFlood ? ` + ${fmtMaoMoney(monthlyFlood)} flood` : ''}${inputs.monthlyHoa > 0 ? ` + ${fmtMaoMoney(inputs.monthlyHoa)} HOA` : ''}`,
      value: -Math.round(fixedMonthly),
      source: fieldSources.monthlyTaxes || 'defaults'
    },
    {
      label: 'Remaining monthly budget for P&I + MIP',
      formula: `${fmtMaoMoney(maxPayment)} − ${fmtMaoMoney(fixedMonthly)}`,
      value: Math.round(availableForPiMip),
      source: 'calculated'
    },
    {
      label: `Max price from payment (${ratePct}%, ${downPct}% down, ${ufmipPct}% UFMIP + ${activeMipPct}% MIP)`,
      formula: 'Solved algebraically from P&I + MIP factor',
      value: paymentBoundedPrice,
      source: 'calculated'
    },
    {
      label: `County FHA loan limit cap (${fhaLimitInfo.countyKey} · ${fhaLimitInfo.units}-unit)`,
      formula: `${fmtMaoMoney(fhaLimitInfo.limit)} max base loan ÷ ${(baseLoanFactor * 100).toFixed(1)}% LTV`,
      value: maxPriceAtFhaLimit,
      source: 'defaults'
    },
    {
      label: 'Max Allowable Offer (MAO)',
      formula: `${cappedByFhaLimit ? 'Capped by county FHA limit' : 'Capped by monthly payment'} (${fmtMaoMoney(downPaymentAtMao)} = ${downPct}% down)`,
      value: mao,
      source: 'calculated',
      isResult: true
    }
  ];

  return {
    ready: true,
    strategy: 'live_in',
    mao,
    ...buildGapMetrics(mao, inputs.askingPrice),
    seventyPercentRule,
    rehab,
    summaryMetrics: {
      maxPayment,
      totalMonthlyPaymentAtMao,
      monthlyPiAtMao,
      monthlyMipAtMao,
      fixedMonthly: Math.round(fixedMonthly),
      downPct,
      downPaymentAtMao,
      baseLoanAtMao,
      totalLoanAtMao,
      fhaLimitInfo,
      maxPriceAtFhaLimit,
      cappedByFhaLimit,
      askExceedsFhaLimit,
      needs203k,
      usesLimited203k,
      threshold203k,
      primaryReturnLabel: `${downPct}% Down · FHA Payment`,
      primaryReturnValue: `${fmtMaoMoney(downPaymentAtMao)} down · ${fmtMaoMoney(totalMonthlyPaymentAtMao)}/mo`
    },
    steps,
    flags,
    isNegativeMao: mao < 0,
    validationErrors: {},
    missingInputs: []
  };
}

/**
 * Dispatcher for all 4 MAO strategies.
 */
export function calculateMao({ strategy, inputs, fieldSources = {}, profile = null } = {}) {
  const s = normalizeStrategyKey(strategy || inputs?.strategy);
  if (s === 'rental') return calculateRentalMao(inputs, fieldSources);
  if (s === 'brrrr') return calculateBrrrrMao(inputs, fieldSources);
  if (s === 'live_in') return calculateLiveInFhaMao(inputs, fieldSources, profile);
  return calculateFlipMao(inputs, fieldSources);
}

/**
 * Builds the 5 x 4 Sensitivity Table:
 *   Rows: ARV at -10%, -5%, base, +5%, +10%
 *   Cols: Rehab at base, +10%, +20%, +30%
 */
export function buildMaoSensitivityMatrix({
  strategy,
  inputs = {},
  fieldSources = {},
  profile = null
} = {}) {
  const s = normalizeStrategyKey(strategy || inputs?.strategy);
  const arvMultipliers = [
    { offsetPct: -10, mult: 0.9, label: '-10%' },
    { offsetPct: -5, mult: 0.95, label: '-5%' },
    { offsetPct: 0, mult: 1.0, label: 'Base ARV' },
    { offsetPct: 5, mult: 1.05, label: '+5%' },
    { offsetPct: 10, mult: 1.1, label: '+10%' }
  ];
  const rehabMultipliers = [
    { offsetPct: 0, mult: 1.0, label: 'Base Rehab' },
    { offsetPct: 10, mult: 1.1, label: '+10%' },
    { offsetPct: 20, mult: 1.2, label: '+20%' },
    { offsetPct: 30, mult: 1.3, label: '+30%' }
  ];

  const baseArv = numOrNull(inputs.arv);
  const baseRehab = computeRehabBreakdown(inputs);
  const ask = numOrNull(inputs.askingPrice);

  const rows = arvMultipliers.map((arvRow) => {
    const scenarioArv = baseArv != null && baseArv > 0 ? Math.round(baseArv * arvRow.mult) : null;
    const cells = rehabMultipliers.map((rehCol) => {
      const scenarioRehabInputs =
        inputs.rehabMode === 'lump_sum'
          ? { rehabMode: 'lump_sum', rehabLumpSum: Math.round(numOrDefault(inputs.rehabLumpSum, 0) * rehCol.mult) }
          : { rehabMode: 'per_sqft', rehabPerSqft: Math.round(numOrDefault(inputs.rehabPerSqft, 0) * rehCol.mult * 100) / 100 };

      const scenarioInputs = {
        ...inputs,
        ...scenarioRehabInputs,
        arv: scenarioArv
      };

      const res = calculateMao({
        strategy: s,
        inputs: scenarioInputs,
        fieldSources,
        profile
      });

      const scenarioRehabTotal = computeRehabBreakdown(scenarioInputs).totalRehab;
      return {
        arvMult: arvRow.mult,
        rehabMult: rehCol.mult,
        scenarioArv,
        scenarioRehabTotal,
        mao: res.ready ? res.mao : null,
        askExceedsMao: res.ready && ask != null && ask > 0 ? ask > res.mao : false,
        isBaseCell: arvRow.offsetPct === 0 && rehCol.offsetPct === 0
      };
    });

    return {
      offsetPct: arvRow.offsetPct,
      label: arvRow.label,
      scenarioArv,
      isBaseRow: arvRow.offsetPct === 0,
      cells
    };
  });

  const rehabCols = rehabMultipliers.map((c) => ({
    offsetPct: c.offsetPct,
    label: c.label,
    scenarioRehabTotal: Math.round(baseRehab.totalRehab * c.mult)
  }));

  return {
    strategy: s,
    hasArv: baseArv != null && baseArv > 0,
    askingPrice: ask,
    rehabCols,
    rows
  };
}

/**
 * Computes compact badge summary ("MAO $XXX,XXX | $40K over ask") for saved property cards.
 * Uses stored `property.mao_result` when available for the property's selected strategy,
 * otherwise runs a quick calculation from `property.mao_assumptions` + property fields if possible.
 */
export function formatMaoBadgeSummary({ property, maoResult = null, profile = null } = {}) {
  if (!property) {
    return {
      ready: false,
      label: 'MAO —',
      tone: 'muted',
      mao: null,
      gap: null,
      strategy: 'flip',
      isLowConfidence: false,
      confidenceWarning: null
    };
  }

  const strategy = normalizeStrategyKey(property.strategy);
  const storedResult =
    maoResult ||
    (property.mao_result &&
    typeof property.mao_result === 'object' &&
    property.mao_result.ready &&
    (!property.mao_result.strategy || property.mao_result.strategy === strategy)
      ? property.mao_result
      : null);

  let resolved = storedResult;
  if (!resolved) {
    const savedAssump =
      property.mao_assumptions && typeof property.mao_assumptions === 'object'
        ? property.mao_assumptions
        : null;
    if (savedAssump && Object.keys(savedAssump).length > 0) {
      const init = buildInitialMaoInputs({
        property,
        profile,
        savedAssumptions: savedAssump,
        strategyOverride: strategy
      });
      const calc = calculateMao({
        strategy,
        inputs: init.inputs,
        fieldSources: init.fieldSources,
        profile
      });
      if (calc.ready) {
        resolved = {
          ...calc,
          arvConfidence: init.arvConfidence
        };
      }
    }
  }

  if (!resolved || !resolved.ready || resolved.mao == null) {
    return {
      ready: false,
      label: 'MAO — Set ARV / assumptions',
      tone: 'muted',
      mao: null,
      gap: null,
      strategy,
      isLowConfidence: false,
      confidenceWarning: null
    };
  }

  const mao = Math.round(Number(resolved.mao));
  const ask = numOrNull(property.list_price);
  const gap = ask != null && ask > 0 ? Math.round(mao - ask) : null;
  const askExceedsMao = gap != null ? gap < 0 : false;

  let deltaText = '';
  if (gap != null) {
    if (gap < 0) deltaText = ` | ${fmtMaoShortDelta(gap)} over ask`;
    else if (gap > 0) deltaText = ` | ${fmtMaoShortDelta(gap)} under ask`;
    else deltaText = ' | at ask';
  }

  const conf = resolved.arvConfidence || null;
  const isLowConfidence = Boolean(
    strategy !== 'live_in' &&
      strategy !== 'rental' &&
      conf &&
      conf.isLowConfidence
  );

  return {
    ready: true,
    label: `MAO ${fmtMaoMoney(mao)}${deltaText}`,
    tone: gap == null ? 'neutral' : askExceedsMao ? 'over_ask' : 'under_ask',
    mao,
    askingPrice: ask,
    gap,
    askExceedsMao,
    strategy,
    isLowConfidence,
    confidenceWarning: isLowConfidence ? (conf.warningText || 'Low-confidence ARV (thin/stale comps)') : null
  };
}

/**
 * Comparator for "Rank my saved properties by gap to MAO".
 * Highest positive gap (most room below MAO) ranks first; missing MAO sorts last.
 */
export function comparePropertiesByMaoGap(a, b, profile = null) {
  const sumA = formatMaoBadgeSummary({ property: a, profile });
  const sumB = formatMaoBadgeSummary({ property: b, profile });

  const hasA = sumA.ready && sumA.gap != null;
  const hasB = sumB.ready && sumB.gap != null;

  if (hasA && hasB) {
    if (sumB.gap !== sumA.gap) return sumB.gap - sumA.gap;
    return (sumB.mao || 0) - (sumA.mao || 0);
  }
  if (hasA) return -1;
  if (hasB) return 1;
  return 0;
}

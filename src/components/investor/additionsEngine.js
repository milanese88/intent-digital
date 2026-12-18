/**
 * Additions planner
 * -----------------
 * Prices one or more additions to the house (a bedroom, a bath, a suite, a garage
 * conversion...) and values the result two ways:
 *
 *   1. Price per sq ft: the appraiser's value per sq ft x the new total sq ft.
 *   2. Appraiser check: today's value + added sq ft x the appraisal's GLA rate
 *      + the grid's per-bedroom and per-bath amounts (what an appraiser usually allows).
 *
 * Construction cost = sq ft x cost per sq ft, plus soft costs (permits, plans,
 * engineering) and a contingency. Estimates for analysis only.
 */

export const ADDITION_TYPES = [
  { id: 'bedroom', label: 'Bedroom', sqft: 150, costPsf: 275, beds: 1, baths: 0 },
  { id: 'bathroom', label: 'Full bathroom', sqft: 60, costPsf: 450, beds: 0, baths: 1 },
  { id: 'half_bath', label: 'Half bath', sqft: 30, costPsf: 400, beds: 0, baths: 0.5 },
  { id: 'bed_bath', label: 'Bedroom + bath', sqft: 260, costPsf: 325, beds: 1, baths: 1 },
  { id: 'primary_suite', label: 'Primary suite', sqft: 400, costPsf: 325, beds: 1, baths: 1 },
  { id: 'family_room', label: 'Family room', sqft: 300, costPsf: 250, beds: 0, baths: 0 },
  { id: 'garage_conversion', label: 'Garage conversion', sqft: 400, costPsf: 120, beds: 1, baths: 0, convertsGarage: true },
  { id: 'second_story', label: 'Second story', sqft: 800, costPsf: 300, beds: 2, baths: 1 },
  { id: 'other', label: 'Other', sqft: 200, costPsf: 250, beds: 0, baths: 0 }
];

export const ADDITION_DEFAULTS = {
  softCostPct: 10,     // permits, plans, engineering, impact fees
  contingencyPct: 10,  // surprises
  bedAdjustment: 10000,
  bathAdjustment: 7500,
  garageAdjustment: 15000
};

const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const pos = (v) => { const x = num(v); return x != null && x > 0 ? x : null; };

export function additionTypeById(id) {
  return ADDITION_TYPES.find((t) => t.id === id) || ADDITION_TYPES[ADDITION_TYPES.length - 1];
}

/** A new addition row with the type's typical size and cost. */
export function newAddition(typeId = 'bed_bath') {
  const t = additionTypeById(typeId);
  return { id: `add_${Math.random().toString(36).slice(2, 9)}`, type: t.id, sqft: t.sqft, costPsf: t.costPsf, beds: t.beds, baths: t.baths };
}

/** Switching type resets size, cost, beds and baths to that type's typical values. */
export function changeAdditionType(row, typeId) {
  const t = additionTypeById(typeId);
  return { ...row, type: t.id, sqft: t.sqft, costPsf: t.costPsf, beds: t.beds, baths: t.baths };
}

export function computeAdditions({
  additions = [],
  baseSqft = null,
  baseBeds = null,
  baseBaths = null,
  baseValue = null,
  valuePpsf = null,
  glaRate = null,
  bedAdjustment = ADDITION_DEFAULTS.bedAdjustment,
  bathAdjustment = ADDITION_DEFAULTS.bathAdjustment,
  garageAdjustment = ADDITION_DEFAULTS.garageAdjustment,
  softCostPct = ADDITION_DEFAULTS.softCostPct,
  contingencyPct = ADDITION_DEFAULTS.contingencyPct,
  method = 'ppsf'
} = {}) {
  const rows = (additions || []).map((a) => {
    const sqft = Math.max(0, num(a.sqft) || 0);
    const costPsf = Math.max(0, num(a.costPsf) || 0);
    return {
      ...a,
      sqft,
      costPsf,
      beds: Math.max(0, num(a.beds) || 0),
      baths: Math.max(0, num(a.baths) || 0),
      hardCost: Math.round(sqft * costPsf),
      convertsGarage: Boolean(additionTypeById(a.type).convertsGarage)
    };
  });

  const addedSqft = rows.reduce((s, r) => s + r.sqft, 0);
  const addedBeds = rows.reduce((s, r) => s + r.beds, 0);
  const addedBaths = rows.reduce((s, r) => s + r.baths, 0);
  const hardCost = rows.reduce((s, r) => s + r.hardCost, 0);
  const softCost = Math.round(hardCost * (Math.max(0, num(softCostPct) || 0) / 100));
  const contingency = Math.round((hardCost + softCost) * (Math.max(0, num(contingencyPct) || 0) / 100));
  const totalCost = hardCost + softCost + contingency;

  const sqft0 = pos(baseSqft);
  const value0 = pos(baseValue);
  const ppsf = pos(valuePpsf) || (value0 && sqft0 ? value0 / sqft0 : null);
  const newSqft = sqft0 != null ? sqft0 + addedSqft : null;
  const losesGarage = rows.some((r) => r.convertsGarage);

  // 1. Price per sq ft on the new total
  const valueByPpsf = ppsf && newSqft ? Math.round(ppsf * newSqft) : null;

  // 2. Appraiser check: GLA rate per added sq ft + bed / bath amounts - garage lost
  const gla = pos(glaRate);
  const valueByAppraiser = value0 != null && gla != null
    ? Math.round(
      value0
      + addedSqft * gla
      + addedBeds * (num(bedAdjustment) || 0)
      + addedBaths * (num(bathAdjustment) || 0)
      - (losesGarage ? (num(garageAdjustment) || 0) : 0)
    )
    : null;

  const useAppraiser = method === 'appraiser' && valueByAppraiser != null;
  const valueAfter = useAppraiser ? valueByAppraiser : (valueByPpsf ?? valueByAppraiser);
  const valueAdded = valueAfter != null && value0 != null ? valueAfter - value0 : null;
  const netGain = valueAdded != null ? valueAdded - totalCost : null;
  const returnOnCost = netGain != null && totalCost > 0 ? netGain / totalCost : null;
  const allInPerSqft = addedSqft > 0 ? Math.round(totalCost / addedSqft) : null;

  const warnings = [];
  if (sqft0 && addedSqft / sqft0 > 0.25) {
    warnings.push('Adds more than 25% to the house. Appraisers rarely give full price per sq ft for that much new space, so lean on the appraiser check.');
  }
  if (valueByPpsf != null && valueByAppraiser != null && valueByPpsf - valueByAppraiser > 25000) {
    warnings.push(`Price per sq ft is ${'$'}${Math.round(valueByPpsf - valueByAppraiser).toLocaleString('en-US')} above the appraiser check. A lender\u2019s appraisal will likely land closer to the check.`);
  }
  if (addedBeds > 0) warnings.push('A bedroom only counts with a closet and an egress window.');
  if (losesGarage) warnings.push('Converting the garage removes it: appraisers usually take value off for the lost garage.');
  if (addedSqft > 0) warnings.push('Confirm setbacks and lot coverage in Site & zoning before you count on the space.');
  if (allInPerSqft != null && ppsf != null && allInPerSqft > ppsf) {
    warnings.push(`It costs ${'$'}${allInPerSqft.toLocaleString('en-US')}/sf to build and the house is worth about ${'$'}${Math.round(ppsf).toLocaleString('en-US')}/sf, so the addition costs more than it adds.`);
  }

  return {
    rows,
    addedSqft,
    addedBeds,
    addedBaths,
    newSqft,
    newBeds: num(baseBeds) != null ? num(baseBeds) + addedBeds : null,
    newBaths: num(baseBaths) != null ? num(baseBaths) + addedBaths : null,
    hardCost,
    softCost,
    contingency,
    totalCost,
    allInPerSqft,
    valuePpsf: ppsf ? Math.round(ppsf) : null,
    glaRate: gla,
    baseValue: value0,
    valueByPpsf,
    valueByAppraiser,
    method: useAppraiser ? 'appraiser' : 'ppsf',
    valueAfter,
    valueAdded,
    netGain,
    returnOnCost,
    losesGarage,
    warnings
  };
}

/**
 * Rehab budget to carry into a strategy once additions are applied.
 * Removes whatever was applied before, so applying twice never double counts.
 */
export function rehabWithAdditions(currentRehab, previouslyApplied, newCost) {
  const base = Math.max(0, (num(currentRehab) || 0) - (num(previouslyApplied) || 0));
  return Math.round(base + Math.max(0, num(newCost) || 0));
}

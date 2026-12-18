/*
 * Builds the compact fact sheet the property assistant answers from.
 * Only what the Studio already shows for this property goes in: no guesses,
 * no empty fields, rounded numbers, short lists. Each top-level key is a
 * "section" the answer can name as its source.
 */

export const ASSISTANT_SECTIONS = {
  property: 'Property',
  headline: 'Deal summary',
  best_move: 'Best move',
  comps: 'Comps',
  appraisal: 'Appraisal',
  market: 'Market',
  flood: 'Flood',
  zoning: 'Site & zoning',
  setbacks: 'Setbacks',
  permits: 'Permits',
  deal: 'Deal inputs',
  buyer: 'Your buying profile'
};

const num = (v) => {
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const round = (v, step = 1) => {
  const n = num(v);
  return n == null ? null : Math.round(n / step) * step;
};
const text = (v, max = 240) => {
  if (v == null) return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  if (!s) return null;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/** Drops null/empty values (recursively) so the sheet only holds facts. */
export function compact(value, depth = 0) {
  if (depth > 5) return undefined;
  if (value == null) return undefined;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 100) / 100 : undefined;
  if (typeof value === 'string') return text(value, 400) ?? undefined;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    const out = value.map((v) => compact(v, depth + 1)).filter((v) => v !== undefined);
    return out.length ? out : undefined;
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'function') continue;
      const c = compact(v, depth + 1);
      if (c !== undefined) out[k] = c;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return undefined;
}

function pickProperty(p = {}) {
  return {
    address: text(p.address),
    city: text(p.city),
    state: text(p.state),
    zip: text(p.zip),
    county: text(p.county || p.parcel_county),
    folio: text(p.parcel_id),
    subdivision: text(p.subdivision || p.subject_details?.subdivision),
    property_type: text(p.property_type),
    units: num(p.units),
    beds: num(p.beds),
    baths: num(p.baths),
    living_sqft: num(p.sqft),
    lot_sqft: num(p.lot_sqft),
    year_built: num(p.year_built),
    list_price: round(p.list_price),
    status: text(p.status),
    condition: text(p.condition),
    roof_year: num(p.roof_year),
    has_hoa: p.has_hoa == null ? null : Boolean(p.has_hoa),
    hoa_monthly: round(p.hoa_monthly),
    pool: p.pool == null ? null : Boolean(p.pool),
    waterfront: p.waterfront == null ? null : Boolean(p.waterfront),
    my_notes: text(p.notes, 600)
  };
}

function pickComps(comps = []) {
  return (comps || []).slice(0, 12).map((c) => ({
    address: text(c.address, 80),
    sold_price: round(c.sold_price),
    sold_date: text(c.sold_date || c.close_date || c.sale_date, 20),
    living_sqft: num(c.sqft),
    price_per_sqft: round(c.price_per_sqft ?? (num(c.sold_price) && num(c.sqft) ? num(c.sold_price) / num(c.sqft) : null)),
    beds: num(c.beds),
    baths: num(c.baths),
    year_built: num(c.year_built),
    lot_sqft: num(c.lot_sqft),
    distance_mi: num(c.distance_miles ?? c.distance),
    pool: c.pool == null ? null : Boolean(c.pool),
    waterfront: c.waterfront == null ? null : Boolean(c.waterfront),
    condition: text(c.condition, 40),
    notes: text(c.notes, 140)
  }));
}

function pickGrid(grid) {
  if (!grid) return null;
  const used = grid.usedComps || grid.comps || [];
  return {
    value: round(grid.reconciledValue, 1000),
    price_per_sqft: round(grid.reconciledPpsf),
    low: round(grid.lowValue ?? grid.rangeLow ?? grid.low, 1000),
    high: round(grid.highValue ?? grid.rangeHigh ?? grid.high, 1000),
    comps_used: Array.isArray(used) ? used.length : null,
    adjusted: Array.isArray(used)
      ? used.slice(0, 8).map((u) => ({
        address: text(u.address || u.comp?.address, 60),
        adjusted_price: round(u.adjustedPrice ?? u.adjusted_price ?? u.adjustedValue, 1000),
        net_adjustment_pct: round(u.netAdjustmentPct ?? u.netPct)
      }))
      : null
  };
}

function pickBestMove(r) {
  if (!r || !r.isComplete) return r?.hint ? { status: r.hint } : null;
  return {
    winner: r.winner ? { name: r.winner.name, score: r.winner.score } : null,
    summary: text(r.summary, 600),
    confidence: typeof r.confidence === 'object' ? text(r.confidence?.label || r.confidence?.word) : text(r.confidence),
    location_score: round(r.location?.score),
    comps_score: round(r.comps?.score),
    estimated_value_low: round(r.comps?.low, 1000),
    estimated_value_high: round(r.comps?.high, 1000),
    price_vs_value_pct: round(r.comps?.discount),
    moves: (r.moves || []).map((m) => ({
      name: m.name,
      score: m.score,
      verdict: m.word,
      headline: text(m.headline, 120),
      monthly: round(m.monthly),
      cash_needed: round(m.cashIn),
      equity: round(m.equity),
      blocked_by: m.gates?.length ? m.gates.join('; ') : null,
      needs: m.needs || null
    })),
    location_signals: (r.location?.signals || []).map((s) => text(s.text, 120)),
    comps_signals: (r.comps?.signals || []).map((s) => text(s.text, 120)),
    what_would_change_it: (r.changes || []).map((c) => text(c.text || c, 160)),
    missing_data: (r.missing || []).map((m) => text(m.text || m, 120)),
    assumptions: r.assumptions
      ? {
        rent: round(r.assumptions.rent),
        rent_source: text(r.assumptions.rentSource, 40),
        landlord_insurance_yr: round(r.assumptions.insurance ?? r.assumptions.landlordInsurance),
        rehab_budget: round(r.assumptions.rehab ?? r.assumptions.rehabBudget)
      }
      : null
  };
}

/** Setbacks finder result (computeSetbacks + resolveRules) in plain fields. */
export function pickSetbacks(r, rules) {
  if (!r) return null;
  const ft = (v) => (num(v) == null ? null : Math.round(num(v) * 10) / 10);
  return {
    rules: rules?.covered
      ? { city: text(rules.city, 40), zoning: text(rules.code, 20), code_name: text(rules.codeName, 80), front_yard_note: text(rules.frontSource || rules.frontNote, 120), ...(rules.source === 'ai' ? { rules_source: `read from the city code by AI (${rules.ai?.confidence || 'low'} confidence), not hand-checked: tell the buyer to confirm the numbers in the code` } : {}) }
      : rules ? { city: text(rules.city, 40), zoning: text(rules.code, 20), covered: false } : { covered: false },
    measured_from: r.measuredFrom === 'survey' ? 'your survey' : r.measuredFrom === 'map' ? 'county map outline (about ±2 ft)' : null,
    confidence: text(r.confidence, 10),
    lot_sqft: num(r.lotSqft),
    lot_width_ft: num(r.lotWidth),
    lot_depth_ft: num(r.lotDepth),
    corner_lot: r.corner,
    waterfront: r.waterfront,
    house_footprint_sqft: num(r.houseFootprintSqft),
    all_buildings_footprint_sqft: num(r.totalFootprintSqft),
    lot_coverage_now_pct: r.coveragePct != null ? Math.round(r.coveragePct * 1000) / 10 : null,
    rule_vs_today: (r.rows || []).map((row) => ({
      item: text(row.label || row.key, 40),
      rule: row.need != null ? (typeof row.need === 'number' ? Math.round(row.need * 10) / 10 : text(row.need, 40)) : null,
      today: row.have != null ? (typeof row.have === 'number' ? Math.round(row.have * 10) / 10 : text(row.have, 40)) : null,
      status: row.status === 'short' ? 'does not meet today\u2019s rule' : row.status === 'room' ? 'room to spare' : row.status === 'ok' ? 'meets it, little room' : null,
      note: text(row.note, 100)
    })),
    room_to_add_on_ground_sqft: num(r.groundRoomSqft),
    ground_room_limited_by: text(r.groundLimitedBy, 20),
    room_behind_house_sqft: num(r.room?.behind),
    depth_behind_house_ft: ft(r.room?.behindDepth),
    buildable_width_ft: ft(r.room?.envWidth),
    room_beside_house_sqft: num(r.room?.sides),
    room_to_add_floor_area_sqft: num(r.floorRoomSqft),
    planned_addition: r.addition
      ? { sqft: num(r.addition.sqft), result: text(r.addition.where, 60), coverage_after_pct: r.addition.coverageAfter != null ? Math.round(r.addition.coverageAfter * 1000) / 10 : null }
      : null,
    watch_for: (r.warnings || []).slice(0, 6).map((w) => text(w, 200))
  };
}

/** Permit history (api/investor/permit-lookup) in plain fields. */
export function pickPermits(ctx) {
  if (!ctx || !ctx.summary) return ctx && ctx.city ? { status: ctx.lookupError ? 'city portal did not answer' : `not connected for ${ctx.city}` } : null;
  const s = ctx.summary;
  const item = (p) => ({ date: p.date, work: p.work, type: text(p.type, 60), status: text(p.status, 30), description: text(p.description, 120), number: p.number });
  return {
    source: ctx.connected ? `${ctx.city} (${ctx.sourceName}), checked ${String(ctx.checkedAt || '').slice(0, 10)}` : 'uploaded permit report',
    permits_on_record: s.count,
    open_or_expired: (s.openItems || []).map(item),
    roof: s.roof ? { year: s.roof.year, age_years: s.roof.age, material: s.roof.material } : 'no roof permit on record',
    ac: s.hvac ? { year: s.hvac.year, age_years: s.hvac.age } : 'no A/C permit on record',
    windows: s.windows ? { year: s.windows.year, impact: s.windows.impact } : 'no window permit on record',
    water_heater: s.waterHeater ? { year: s.waterHeater.year } : null,
    code_cases: ctx.codeCasesChecked ? { on_record: (ctx.codeCases || []).length, open: s.openCodeCount } : 'not checked',
    flags: (s.flags || []).map((f) => text(f.text, 240)),
    recent: (ctx.permits || []).slice(0, 12).map(item),
    note: 'Work done without a permit does not show in permit records.'
  };
}

function pickDeal(strategyInputs) {
  if (!strategyInputs) return null;
  const keep = {};
  for (const [k, v] of Object.entries(strategyInputs)) {
    if (!v || typeof v !== 'object') continue;
    const row = {};
    for (const [field, raw] of Object.entries(v)) {
      const value = raw && typeof raw === 'object' && 'value' in raw ? raw.value : raw;
      if (field === 'additionsPlan' && value && typeof value === 'object') {
        row.additions = {
          added_sqft: num(value.addedSqft),
          rooms: Array.isArray(value.rooms) ? value.rooms.map((r) => text(r.label || r.type, 40)) : null,
          cost: round(value.totalCost ?? value.cost),
          value_added: round(value.valueAdded)
        };
      } else if (field === 'before') {
        continue;
      } else if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
        row[field] = typeof value === 'string' ? text(value, 60) : value;
      }
    }
    keep[k] = row;
  }
  return keep;
}

/**
 * @returns {{ sheet: object, sections: string[] }} the compact fact sheet and the
 *   section keys it holds (the only names an answer may cite).
 */
export function buildAssistantContext({
  property,
  headline,
  bestMove,
  comps,
  asIsGrid,
  arvGrid,
  market,
  flood,
  zoning,
  setbacks,
  permits,
  strategyInputs,
  profile
} = {}) {
  const raw = {
    property: pickProperty(property || {}),
    headline: headline
      ? {
        reference_price: round(headline.refPrice),
        reference_label: text(headline.refLabel, 30),
        estimated_value: round(headline.estValue, 1000),
        estimated_range: text(headline.estRangeText, 60),
        value_vs_price_pct: round(headline.estVsRefPct),
        cash_needed: round(headline.cashNeeded),
        monthly_payment: round(headline.monthlyPayment),
        strategy: text(headline.strategy, 30),
        result: headline.resultLabel ? `${headline.resultLabel}: ${headline.resultValue ?? ''} ${headline.resultSub ?? ''}`.trim() : null,
        verdict: text(headline.verdict, 300)
      }
      : null,
    best_move: pickBestMove(bestMove),
    comps: comps?.length ? { count: comps.length, sold: pickComps(comps) } : null,
    appraisal: (asIsGrid || arvGrid)
      ? { as_is: pickGrid(asIsGrid), after_repair: pickGrid(arvGrid) }
      : null,
    market: market
      ? {
        zip: text(market.zip, 10),
        median_sale_price: round(market.medianSalePrice ?? market.median_sale_price, 1000),
        median_price_per_sqft: round(market.medianPpsf ?? market.median_ppsf),
        days_on_market: round(market.medianDom ?? market.median_dom ?? market.dom),
        yoy_price_change_pct: round(market.yoyPct ?? market.yoy_pct ?? market.priceChangePct),
        months_of_supply: num(market.monthsSupply ?? market.months_of_supply),
        trend: text(market.trend, 40)
      }
      : null,
    flood: flood && (flood.zone || flood.isSFHA != null)
      ? { zone: text(flood.zone, 20), special_flood_hazard_area: Boolean(flood.isSFHA), flood_insurance_required_with_loan: Boolean(flood.isSFHA) }
      : null,
    zoning: zoning
      ? {
        code: text(zoning.zoning_code || zoning.code, 30),
        description: text(zoning.zoning_description || zoning.description, 120),
        jurisdiction: text(zoning.jurisdiction || zoning.city, 60),
        future_land_use: text(zoning.future_land_use, 60)
      }
      : null,
    setbacks: setbacks || null,
    permits: pickPermits(permits),
    deal: pickDeal(strategyInputs),
    buyer: profile
      ? {
        cash_available: round(profile.cashAvailable ?? profile.cash_available ?? profile.liquidCash),
        loan_type: text(profile.loanType ?? profile.loan_type, 30),
        current_rent: round(profile.currentRent ?? profile.current_rent),
        monthly_budget: round(profile.monthlyBudget ?? profile.monthly_budget)
      }
      : null
  };
  const sheet = compact(raw) || {};
  return { sheet, sections: Object.keys(sheet) };
}

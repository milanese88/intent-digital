/**
 * Rent vs. own: what you pay in rent today against what owning this home costs,
 * per month or per year. Built from the live-in plan's phase 02 numbers, so it
 * always matches the Live card.
 */

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * @param live   results.live from the live-in plan (underwriting.js phase02Live)
 * @param period 'year' | 'month'
 */
export function rentVsOwn(live, period = 'year') {
  if (!live) return null;
  const k = period === 'month' ? 1 : 12;
  const rent = n(live.currentRentMo) * k;
  const lines = [
    { key: 'pi', label: 'Mortgage (principal and interest)', value: n(live.monthlyPi) * k },
    { key: 'mip', label: 'FHA mortgage insurance', value: n(live.monthlyMip) * k },
    { key: 'tax', label: 'Property taxes (with homestead)', value: n(live.homesteadTaxMo) * k },
    { key: 'ins', label: 'Home and flood insurance', value: n(live.liveInInsuranceMo) * k },
    { key: 'hoa', label: 'HOA', value: n(live.hoaMonthly) * k }
  ].filter((l) => l.value > 0.5);
  const credit = n(live.creditedOtherUnitsRentMo) * k;
  if (credit > 0.5) lines.push({ key: 'units', label: 'Rent from the other units', value: -credit });
  const own = lines.reduce((s, l) => s + l.value, 0);
  const extra = own - rent;

  // First year only: part of the payment is savings (principal), and the home may gain value.
  const principal = n(live.year1Principal) * (k / 12);
  const appreciation = n(live.year1Appreciation) * (k / 12);
  const netAfterPrincipal = extra - principal;
  const netAfterEquity = netAfterPrincipal - appreciation;

  const years = Math.max(1, n(live.liveInYears) || 1);
  return {
    period,
    rent,
    own,
    lines,
    extra,
    principal,
    appreciation,
    netAfterPrincipal,
    netAfterEquity,
    liveInYears: years,
    overLiveIn: { rent: n(live.currentRentMo) * 12 * years, own: (own / k) * 12 * years },
    hasRent: n(live.currentRentMo) > 0,
    upkeepYr: n(live.valueAfterReno) * 0.01
  };
}

import React, { useMemo } from 'react';
import {
  underwriteFlip,
  underwriteRental,
  underwriteBrrrr,
  formatLiveInChosenExitHeadline
} from './underwriting.js';

/*
 * "Deal at a glance" — the one page a partner needs to decide:
 * verdict + max offer, value check, return, cash needed, stress test, risk flags.
 * Every number comes from the saved analysis, the comps and the county record.
 */

const C = {
  espresso: '#1B130D',
  burgundy: '#3A1418',
  cream: '#FAF8F4',
  beige: '#F2EEE8',
  border: '#E4DDD3',
  muted: 'rgba(52, 41, 42, 0.6)',
  blue: '#BDD3E2',
  blueSoft: '#D3E2EC',
  brown: '#3A2A1E',
  good: '#3F5A3A',
  goodBg: 'rgba(63, 90, 58, 0.1)',
  warn: '#8A5A1F',
  warnBg: 'rgba(196, 150, 70, 0.14)',
  bad: '#8B1E2D',
  badBg: 'rgba(139, 30, 45, 0.08)'
};
const HEAD = 'var(--font-display, "Instrument Serif", Georgia, serif)';
const BODY = 'var(--font-sans, "Inter", "Montserrat", sans-serif)';

const num = (v) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const money = (v) => {
  const n = num(v);
  if (n == null) return '—';
  const sign = n < 0 ? '−' : '';
  return `${sign}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
};
const pct = (v, digits = 1) => {
  const n = num(v);
  if (n == null) return '—';
  const p = Math.abs(n) <= 1.5 ? n * 100 : n; // accept 0.12 or 12
  return `${p.toFixed(digits)}%`;
};
const toneStyle = (tone) =>
  tone === 'good' ? { color: C.good, bg: C.goodBg }
    : tone === 'bad' ? { color: C.bad, bg: C.badBg }
    : tone === 'warn' ? { color: C.warn, bg: C.warnBg }
    : { color: C.brown, bg: C.blueSoft };

function safe(fn) {
  try { return fn(); } catch (e) { return null; }
}

function Label({ children }) {
  return (
    <div style={{ fontSize: '10.5px', fontWeight: 600, color: C.muted, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
      {children}
    </div>
  );
}

function Kpi({ label, value, sub, tone }) {
  const t = tone ? toneStyle(tone) : null;
  return (
    <div className="rd-card" style={{ backgroundColor: '#FFFFFF', border: `1px solid ${C.border}`, borderRadius: '12px', padding: '12px 14px', minWidth: 0 }}>
      <Label>{label}</Label>
      <div className="rd-num" style={{ fontSize: '20px', fontWeight: 600, color: t ? t.color : C.espresso, marginTop: '3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</div>
      {sub && <div style={{ fontSize: '11.5px', color: C.muted, marginTop: '2px', lineHeight: 1.35 }}>{sub}</div>}
    </div>
  );
}

function Block({ title, children, style }) {
  return (
    <div className="avoid-break" style={{ backgroundColor: C.cream, border: `1px solid ${C.border}`, borderRadius: '14px', padding: '14px 16px', ...style }}>
      <div className="rd-title" style={{ fontFamily: HEAD, fontSize: '19px', color: C.espresso, marginBottom: '10px' }}>{title}</div>
      {children}
    </div>
  );
}

export default function DealAtAGlance({
  strategy,
  inputs = {},
  results = {},
  property = {},
  countyData = {},
  cmaStats = {},
  indicatedValues = {},
  subjectSqft,
  arvCheck,
  includedComps = [],
  closingDetails = {},
  liquidDetails = {},
  showFinances = true
}) {
  const g = useMemo(() => {
    const strat = (strategy || 'flip').toLowerCase();
    const price = num(inputs.purchasePrice) || num(property.list_price) || null;
    const rehab = num(inputs.rehabBudget) ?? num(results.improve?.rehabBudget) ?? 0;
    const arv = strat === 'live_in'
      ? (num(results.improve?.valueAfterReno) || num(inputs.arv))
      : num(inputs.arv);
    const asIsValue = num(indicatedValues.mid);
    const sqft = num(subjectSqft);
    const offerPpsf = price && sqft ? price / sqft : null;
    const medianPpsf = num(cmaStats.medianPpsf);
    const vsMedianPct = offerPpsf && medianPpsf ? (offerPpsf - medianPpsf) / medianPpsf : null;

    // All-in cost
    let allIn = null;
    if (strat === 'flip') allIn = num(results.totalCost);
    else if (strat === 'brrrr') allIn = num(results.allInCost);
    if (allIn == null && price) allIn = price + (rehab || 0) + (num(closingDetails.totalClosingCosts) || num(results.closingCosts) || 0);
    const allInPctArv = allIn && arv ? allIn / arv : null;

    // Max offer
    let maxOffer = null;
    let maxOfferNote = '';
    if (strat === 'flip' && num(results.maxOffer) != null) {
      maxOffer = num(results.maxOffer);
      maxOfferNote = '70% of ARV minus rehab';
    } else if ((strat === 'flip' || strat === 'brrrr') && arv) {
      maxOffer = Math.round(arv * 0.7 - (rehab || 0));
      maxOfferNote = '70% of ARV minus rehab';
    }

    // Cash needed
    const cashToClose =
      num(closingDetails.balanceDueAtClosing) ??
      num(results.cashNeeded) ??
      num(results.buy?.cashToCloseAtTable);
    const cashTotal =
      num(liquidDetails.totalLiquidCashNeeded) ??
      num(results.buy?.totalOutOfPocketCash) ??
      num(results.cashNeeded);
    const loanAmount =
      num(results.loan) ?? num(results.buyLoan) ?? num(results.buy?.totalFhaLoan) ?? null;

    // Return KPIs + tone
    let kpis = [];
    let tone = 'neutral';
    if (strat === 'flip') {
      const profit = num(results.projectedProfit);
      const roi = num(results.roi);
      const margin = profit != null && arv ? profit / arv : null;
      kpis = [
        { label: 'Net profit', value: money(profit), tone: profit == null ? null : profit > 0 ? 'good' : 'bad' },
        { label: 'ROI', value: pct(roi) },
        { label: 'Margin on ARV', value: pct(margin) },
        { label: 'Timeline', value: `${num(inputs.holdingMonths) ?? 6} months` }
      ];
      tone = profit == null ? 'neutral' : profit <= 0 ? 'bad' : allInPctArv != null && allInPctArv <= 0.75 ? 'good' : 'warn';
    } else if (strat === 'rental') {
      const cf = num(results.monthlyCashFlow);
      const dscr = num(results.dscr);
      kpis = [
        { label: 'Cash flow / mo', value: money(cf), tone: cf == null ? null : cf > 0 ? 'good' : 'bad' },
        { label: 'Cap rate', value: pct(results.capRate) },
        { label: 'Cash-on-cash', value: pct(results.cashOnCash) },
        { label: 'DSCR', value: dscr != null ? dscr.toFixed(2) : '—', tone: dscr == null ? null : dscr >= 1.2 ? 'good' : dscr >= 1 ? 'warn' : 'bad', sub: 'Lenders usually want 1.20+' }
      ];
      tone = cf == null ? 'neutral' : cf <= 0 ? 'bad' : cf >= 200 && (dscr == null || dscr >= 1.2) ? 'good' : 'warn';
    } else if (strat === 'brrrr') {
      const cf = num(results.postRefiMonthlyCashFlow);
      const left = num(results.cashLeftInDeal);
      kpis = [
        { label: 'Cash left in deal', value: money(left), tone: left == null ? null : left <= 0 ? 'good' : null, sub: left != null && left <= 0 ? 'All cash back at refi' : null },
        { label: 'Cash flow after refi', value: money(cf), tone: cf == null ? null : cf > 0 ? 'good' : 'bad' },
        { label: 'Cash-on-cash', value: results.isInfiniteCoC ? 'Infinite' : pct(results.cashOnCash) },
        { label: 'Refi loan', value: money(results.refiLoan) }
      ];
      tone = cf == null ? 'neutral' : cf <= 0 ? 'bad' : left != null && left <= (allIn || 0) * 0.15 ? 'good' : 'warn';
    } else if (strat === 'live_in') {
      const net = num(results.live?.netLiveInMonthlyCost);
      const delta = num(results.live?.monthlyDeltaVsCurrentRent);
      kpis = [
        { label: 'Monthly cost to live', value: money(net) },
        { label: 'vs. your rent today', value: delta == null ? '—' : `${delta > 0 ? '+' : ''}${money(delta)}`, tone: delta == null ? null : delta <= 0 ? 'good' : 'warn' },
        { label: 'Equity at exit', value: money(results.improve?.equityAtExit) },
        { label: 'Chosen exit', value: safe(() => formatLiveInChosenExitHeadline(results)) || '—' }
      ];
      tone = 'neutral';
    }

    // Verdict text
    let verdict = results.verdict || '';
    if (!verdict) {
      verdict = tone === 'good' ? 'The numbers work at this price.'
        : tone === 'bad' ? "The numbers don't work at this price."
        : tone === 'warn' ? 'It works, but the margin is thin.'
        : 'Review the plan below.';
    }

    // Stress test
    let stress = null;
    const holdMonths = num(inputs.holdingMonths);
    if (strat === 'flip' && arv && price) {
      const run = (over) => safe(() => num(underwriteFlip({ ...inputs, ...over }).projectedProfit));
      const base = run({});
      if (base != null) {
        stress = {
          metric: 'Net profit',
          rows: [
            { label: 'As planned', v: base },
            { label: 'ARV 10% lower', v: run({ arv: arv * 0.9 }) },
            { label: 'Rehab 20% over', v: run({ rehabBudget: rehab * 1.2 }) },
            { label: '3 months longer', v: run({ holdingMonths: (holdMonths ?? 6) + 3 }) },
            { label: 'All three at once', v: run({ arv: arv * 0.9, rehabBudget: rehab * 1.2, holdingMonths: (holdMonths ?? 6) + 3 }) }
          ]
        };
      }
    } else if (strat === 'rental' && price && num(inputs.monthlyRent)) {
      const rent = num(inputs.monthlyRent);
      const rate = num(inputs.interestRatePct);
      const ratePct = rate != null ? (rate > 1 ? rate : rate * 100) : null;
      const run = (over) => safe(() => num(underwriteRental({ ...inputs, ...over }).monthlyCashFlow));
      const base = run({});
      if (base != null) {
        stress = {
          metric: 'Cash flow / mo',
          rows: [
            { label: 'As planned', v: base },
            { label: 'Rent 10% lower', v: run({ monthlyRent: rent * 0.9 }) },
            { label: 'Vacancy 10%', v: run({ vacancyPct: 10 }) },
            ...(ratePct != null ? [{ label: 'Rate +1 point', v: run({ interestRatePct: ratePct + 1 }) }] : []),
            { label: 'All at once', v: run({ monthlyRent: rent * 0.9, vacancyPct: 10, ...(ratePct != null ? { interestRatePct: ratePct + 1 } : {}) }) }
          ]
        };
      }
    } else if (strat === 'brrrr' && arv && price) {
      const run = (over) => safe(() => num(underwriteBrrrr({ ...inputs, ...over }).postRefiMonthlyCashFlow));
      const runLeft = (over) => safe(() => num(underwriteBrrrr({ ...inputs, ...over }).cashLeftInDeal));
      const base = run({});
      if (base != null) {
        const rent = num(inputs.monthlyRent);
        stress = {
          metric: 'Cash flow after refi',
          extraMetric: 'Cash left in deal',
          rows: [
            { label: 'As planned', v: base, x: runLeft({}) },
            { label: 'ARV 10% lower', v: run({ arv: arv * 0.9 }), x: runLeft({ arv: arv * 0.9 }) },
            { label: 'Rehab 20% over', v: run({ rehabBudget: rehab * 1.2 }), x: runLeft({ rehabBudget: rehab * 1.2 }) },
            ...(rent ? [{ label: 'Rent 10% lower', v: run({ monthlyRent: rent * 0.9 }), x: runLeft({ monthlyRent: rent * 0.9 }) }] : [])
          ]
        };
      }
    }

    // Risk flags
    const flags = [];
    const fz = (property.flood_zone || '').toString().trim().toUpperCase();
    if (!fz) flags.push({ tone: 'warn', title: 'Flood zone not verified', text: 'Check FEMA zone and get an insurance quote before offering.' });
    else if (/^(A|V)/.test(fz)) flags.push({ tone: 'bad', title: `High-risk flood zone (${fz})`, text: 'Flood insurance is likely required and can be costly; check elevation certificate.' });
    else flags.push({ tone: 'good', title: `Flood zone ${fz}`, text: 'Outside the high-risk flood area per FEMA.' });

    const zoning = property.zoning_code || property.zoning || countyData.zoning;
    flags.push(zoning
      ? { tone: 'good', title: `Zoning ${zoning}`, text: property.zoning_desc || 'Confirm the plan fits the allowed use.' }
      : { tone: 'warn', title: 'Zoning not verified', text: 'Confirm allowed use with the city before closing.' });

    const yb = num(countyData.year_built) || num(property.year_built);
    if (yb) {
      const age = new Date().getFullYear() - yb;
      if (age >= 40) flags.push({ tone: 'warn', title: `Built ${yb} (${age} years old)`, text: 'Check roof age, electrical, plumbing and any 40-year recertification.' });
      else if (age >= 25) flags.push({ tone: 'neutral', title: `Built ${yb}`, text: 'Check roof age and major systems in inspection.' });
    }

    if (arvCheck?.isAbove15) {
      flags.push({ tone: 'bad', title: `ARV is ${arvCheck.diffPct}% above the comps`, text: `Comps point to about ${money(arvCheck.cmaMid)}. The deal depends on a value the comps don't fully support.` });
    }
    if (includedComps.length > 0 && includedComps.length < 3) {
      flags.push({ tone: 'warn', title: `Only ${includedComps.length} comp${includedComps.length === 1 ? '' : 's'}`, text: 'Add more recent sales to confirm value.' });
    }
    if ((strat === 'flip' || strat === 'brrrr') && !rehab) {
      flags.push({ tone: 'warn', title: 'No rehab budget entered', text: 'Add a scope and budget before trusting the return.' });
    }

    return {
      strat, price, arv, asIsValue, offerPpsf, medianPpsf, vsMedianPct, allIn, allInPctArv,
      maxOffer, maxOfferNote, cashToClose, cashTotal, loanAmount, kpis, tone, verdict, stress, flags, rehab
    };
  }, [strategy, inputs, results, property, countyData, cmaStats, indicatedValues, subjectSqft, arvCheck, includedComps, closingDetails, liquidDetails]);

  const t = toneStyle(g.tone);
  const stratLabel = { flip: 'Flip', rental: 'Rental', brrrr: 'BRRRR', live_in: 'Live-in (FHA)' }[g.strat] || g.strat;
  const offerVsMax = g.price && g.maxOffer ? g.price - g.maxOffer : null;

  return (
    <div style={{ fontFamily: BODY, color: C.espresso, display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Verdict */}
      <div className="avoid-break rd-banner" style={{ backgroundColor: C.burgundy, color: C.cream, borderRadius: '16px', padding: '18px 20px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px', alignItems: 'center' }}>
        <div>
          <div style={{ display: 'inline-block', fontSize: '11px', fontWeight: 600, padding: '3px 10px', borderRadius: '999px', backgroundColor: t.bg === C.blueSoft ? C.blueSoft : '#FFFFFF', color: t.color }}>
            {stratLabel} · {g.tone === 'good' ? 'Good deal' : g.tone === 'bad' ? 'Does not work' : g.tone === 'warn' ? 'Thin margin' : 'Review'}
          </div>
          <div style={{ fontFamily: HEAD, fontSize: '26px', lineHeight: 1.15, marginTop: '8px' }}>{g.verdict}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' }}>
          <div>
            <div style={{ fontSize: '11px', opacity: 0.7 }}>Offer price</div>
            <div style={{ fontSize: '20px', fontWeight: 600 }}>{money(g.price)}</div>
          </div>
          <div>
            <div style={{ fontSize: '11px', opacity: 0.7 }}>Max offer</div>
            <div style={{ fontSize: '20px', fontWeight: 600, color: offerVsMax != null && offerVsMax > 0 ? '#F3B8B8' : C.blue }}>{g.maxOffer != null ? money(g.maxOffer) : '—'}</div>
            {g.maxOfferNote && <div style={{ fontSize: '10.5px', opacity: 0.65 }}>{g.maxOfferNote}</div>}
          </div>
        </div>
      </div>

      {/* Value check */}
      <Block title="Is the price right?">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
          <Kpi label="Value from comps" value={money(g.asIsValue)} sub={`${includedComps.length} comps · median ${g.medianPpsf ? `$${g.medianPpsf}/sf` : '—'}`} />
          <Kpi
            label="Your price per sq ft"
            value={g.offerPpsf ? `$${Math.round(g.offerPpsf)}/sf` : '—'}
            sub={g.vsMedianPct != null ? `${Math.abs(Math.round(g.vsMedianPct * 100))}% ${g.vsMedianPct <= 0 ? 'below' : 'above'} comp median` : null}
            tone={g.vsMedianPct == null ? null : g.vsMedianPct <= -0.1 ? 'good' : g.vsMedianPct <= 0.05 ? 'warn' : 'bad'}
          />
          {g.arv != null && <Kpi label={g.strat === 'live_in' ? 'Value after reno' : 'ARV'} value={money(g.arv)} sub={arvCheck ? `${arvCheck.diffPct > 0 ? '+' : ''}${arvCheck.diffPct}% vs comps` : null} tone={arvCheck?.isAbove15 ? 'bad' : null} />}
          <Kpi
            label="All-in cost"
            value={money(g.allIn)}
            sub={g.allInPctArv != null ? `${Math.round(g.allInPctArv * 100)}% of ${g.strat === 'live_in' ? 'value' : 'ARV'} · target ≤ 75%` : 'Price + rehab + closing'}
            tone={g.allInPctArv == null ? null : g.allInPctArv <= 0.75 ? 'good' : g.allInPctArv <= 0.85 ? 'warn' : 'bad'}
          />
        </div>
      </Block>

      {/* Return */}
      {g.kpis.length > 0 && (
        <Block title={g.strat === 'live_in' ? 'Living there and the exit' : 'The return'}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
            {g.kpis.map((k) => <Kpi key={k.label} {...k} />)}
          </div>
        </Block>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '14px' }}>
        {/* Cash needed */}
        <Block title="Cash needed">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13.5px' }}>
            {[
              ['Purchase price', money(g.price)],
              ['Loan amount', g.loanAmount ? money(g.loanAmount) : 'Cash'],
              ['Rehab budget', money(g.rehab)],
              ['Cash to close', money(g.cashToClose)],
              ...(showFinances && g.cashTotal != null ? [['Total cash incl. rehab & reserves', money(g.cashTotal)]] : [])
            ].map(([k, v], i, arr) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', paddingBottom: '7px', borderBottom: i < arr.length - 1 ? `1px solid ${C.border}` : 'none', fontWeight: i === arr.length - 1 ? 600 : 400 }}>
                <span style={{ color: i === arr.length - 1 ? C.espresso : C.muted }}>{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </div>
        </Block>

        {/* Stress test */}
        <Block title="What if things go wrong?">
          {g.stress ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: C.muted }}>
                <span>Scenario</span>
                <span>{g.stress.metric}{g.stress.extraMetric ? ` · ${g.stress.extraMetric}` : ''}</span>
              </div>
              {g.stress.rows.map((r, i) => {
                const rt = r.v == null ? null : r.v > 0 ? 'good' : 'bad';
                const s = rt ? toneStyle(rt) : null;
                return (
                  <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '6px 10px', borderRadius: '8px', backgroundColor: i === 0 ? '#FFFFFF' : 'transparent', border: i === 0 ? `1px solid ${C.border}` : 'none' }}>
                    <span style={{ fontWeight: i === 0 ? 600 : 400 }}>{r.label}</span>
                    <span style={{ fontWeight: 600, color: s ? s.color : C.espresso, whiteSpace: 'nowrap' }}>
                      {money(r.v)}{r.x !== undefined ? <span style={{ color: C.muted, fontWeight: 400 }}> · {money(r.x)}</span> : null}
                    </span>
                  </div>
                );
              })}
              <div style={{ fontSize: '11.5px', color: C.muted, marginTop: '4px', lineHeight: 1.4 }}>
                {g.stress.rows.slice(1).every((r) => r.v == null || r.v > 0)
                  ? 'Still positive in every scenario: the deal has a safety margin.'
                  : 'Turns negative in at least one scenario: negotiate price or tighten the budget.'}
              </div>
            </div>
          ) : (
            <div style={{ fontSize: '13px', color: C.muted, lineHeight: 1.45 }}>
              {g.strat === 'live_in'
                ? 'See the live-in plan for payment, exit and equity scenarios.'
                : 'Add ARV, rehab and rent in the analysis to see the stress test.'}
            </div>
          )}
        </Block>
      </div>

      {/* Risk */}
      <Block title="Risks to check">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '8px' }}>
          {g.flags.map((f) => {
            const s = toneStyle(f.tone);
            return (
              <div key={f.title} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', backgroundColor: '#FFFFFF', border: `1px solid ${C.border}`, borderRadius: '10px', padding: '10px 12px' }}>
                <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: s.color, marginTop: '5px', flex: 'none' }} />
                <div>
                  <div style={{ fontSize: '13.5px', fontWeight: 600 }}>{f.title}</div>
                  <div style={{ fontSize: '12px', color: C.muted, marginTop: '2px', lineHeight: 1.4 }}>{f.text}</div>
                </div>
              </div>
            );
          })}
        </div>
      </Block>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  ADDITION_TYPES,
  ADDITION_DEFAULTS,
  computeAdditions,
  newAddition,
  changeAdditionType
} from './additionsEngine.js';

/*
 * Additions: add rooms to the house and see what they cost and what they add,
 * valued at the appraiser's $/sf on the new total sq ft, with an appraiser-style check.
 * "Apply to this analysis" carries the cost and the new value into every strategy.
 */

const C = { ink: '#1B130D', text: '#4A413A', muted: '#8C7F76', cap: '#6B5443', line: '#E4DDD3', soft: '#EFE9E1', cream: '#FAF6F0', burgundy: '#3A1418', good: '#3F5A3A', bad: '#8B1E2D', warn: '#8A5A1F' };
const F = "'Inter Tight', 'Inter', sans-serif";
const money = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : `${v < 0 ? '−' : ''}$${Math.round(Math.abs(v)).toLocaleString('en-US')}`);
const signedMoney = (v) => (v == null ? '—' : `${v >= 0 ? '+' : '−'}${money(Math.abs(v))}`);
const sf = (v) => (v == null ? '—' : `${Math.round(v).toLocaleString('en-US')} sf`);
const fmtCount = (v) => (v == null ? '—' : Number.isInteger(v) ? String(v) : v.toFixed(1));

const CSS = `
.adp { font-family: ${F}; color: ${C.ink}; font-variant-numeric: tabular-nums; }
.adp-cap { font-size: 10.5px; font-weight: 300; letter-spacing: .16em; text-transform: uppercase; color: ${C.cap}; }
.adp-row { display: grid; grid-template-columns: 1.6fr 0.8fr 0.9fr 0.55fr 0.55fr 1fr 70px; gap: 12px; align-items: end; padding: 12px 0; border-top: 1px solid ${C.soft}; }
.adp input, .adp select { width: 100%; box-sizing: border-box; height: 40px; border: 1px solid #DCD3C7; background: #fff; padding: 0 10px; font-family: ${F}; font-size: 14px; color: ${C.ink}; border-radius: 0; }
.adp input:focus, .adp select:focus { outline: 1px solid ${C.ink}; outline-offset: 0; }
.adp-link { background: none !important; border: none !important; border-bottom: 1px solid currentColor !important; padding: 0 0 3px !important; font-family: ${F}; font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: ${C.ink}; cursor: pointer; white-space: nowrap; }
.adp-btn { background: ${C.burgundy} !important; color: ${C.cream} !important; border: none !important; height: 40px; padding: 0 20px !important; font-family: ${F}; font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; cursor: pointer; }
.adp-btn:hover { background: ${C.ink} !important; }
.adp-btn:disabled { opacity: .45; cursor: not-allowed; }
.adp-seg { display: inline-flex; border: 1px solid #DCD3C7; }
.adp-seg button { white-space: nowrap; background: transparent !important; border: none !important; height: 34px; padding: 0 14px !important; font-family: ${F}; font-size: 12px; color: ${C.muted}; cursor: pointer; }
.adp-seg button[aria-pressed="true"] { background: ${C.ink} !important; color: ${C.cream} !important; }
.adp-kpis { display: grid; grid-template-columns: repeat(5, 1fr); border-top: 1px solid ${C.line}; border-bottom: 1px solid ${C.line}; }
.adp-kpis > div { padding: 14px 14px 14px 0; }
.adp-kpis > div + div { padding-left: 14px; border-left: 1px solid ${C.soft}; }
@media (max-width: 860px) {
  .adp-row { grid-template-columns: 1fr 1fr; }
  .adp-row > :first-child { grid-column: 1 / -1; }
  .adp-head { display: none !important; }
  .adp-kpis { grid-template-columns: 1fr 1fr; }
  .adp-kpis > div + div { border-left: none; padding-left: 0; }
}
`;

function Label({ children }) {
  return <span className="adp-cap" style={{ display: 'block', marginBottom: '6px' }}>{children}</span>;
}

export default function AdditionsPlanner({
  property,
  appraisalGrid,
  appraisalAsIs,
  appraisalArv,
  appliedPlan,
  onApply,
  onRemove
}) {
  const [open, setOpen] = useState(Boolean(appliedPlan));
  const [rows, setRows] = useState(() => appliedPlan?.additions?.length ? appliedPlan.additions : [newAddition('bed_bath')]);
  const [softCostPct, setSoftCostPct] = useState(appliedPlan?.softCostPct ?? ADDITION_DEFAULTS.softCostPct);
  const [contingencyPct, setContingencyPct] = useState(appliedPlan?.contingencyPct ?? ADDITION_DEFAULTS.contingencyPct);
  const [method, setMethod] = useState(appliedPlan?.method || 'ppsf');
  const [valueBase, setValueBase] = useState(appliedPlan?.valueBase || 'as_is');

  // New property: start over (or from that property's applied plan)
  useEffect(() => {
    setRows(appliedPlan?.additions?.length ? appliedPlan.additions : [newAddition('bed_bath')]);
    setSoftCostPct(appliedPlan?.softCostPct ?? ADDITION_DEFAULTS.softCostPct);
    setContingencyPct(appliedPlan?.contingencyPct ?? ADDITION_DEFAULTS.contingencyPct);
    setMethod(appliedPlan?.method || 'ppsf');
    setValueBase(appliedPlan?.valueBase || 'as_is');
    setOpen(Boolean(appliedPlan));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [property?.id]);

  const baseSqft = Number(property?.sqft) || Number(property?.living_area) || null;
  const baseBeds = property?.beds != null ? Number(property.beds) : null;
  const baseBaths = property?.full_baths != null
    ? Number(property.full_baths) + 0.5 * (Number(property.half_baths) || 0)
    : (property?.baths != null ? Number(property.baths) : null);
  const hasArv = Number(appraisalArv) > 0;
  const baseValue = valueBase === 'arv' && hasArv ? Number(appraisalArv) : (Number(appraisalAsIs) || null);
  const rates = appraisalGrid?.effectiveRates || {};
  const valuePpsf = valueBase === 'as_is' && appraisalGrid?.reconciledPpsf
    ? appraisalGrid.reconciledPpsf
    : (baseValue && baseSqft ? baseValue / baseSqft : null);

  const calc = useMemo(() => computeAdditions({
    additions: rows,
    baseSqft,
    baseBeds,
    baseBaths,
    baseValue,
    valuePpsf,
    glaRate: rates.glaRate,
    bedAdjustment: rates.bed ?? ADDITION_DEFAULTS.bedAdjustment,
    bathAdjustment: rates.fullBath ?? ADDITION_DEFAULTS.bathAdjustment,
    garageAdjustment: rates.garageBay ?? ADDITION_DEFAULTS.garageAdjustment,
    softCostPct,
    contingencyPct,
    method
  }), [rows, baseSqft, baseBeds, baseBaths, baseValue, valuePpsf, rates.glaRate, rates.bed, rates.fullBath, rates.garageBay, softCostPct, contingencyPct, method]);

  const update = (id, patch) => setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const canApply = calc.addedSqft > 0 && calc.valueAfter != null;
  const isApplied = Boolean(appliedPlan);
  const appliedMatches = isApplied && appliedPlan.appliedCost === calc.totalCost && appliedPlan.appliedValue === calc.valueAfter;

  return (
    <section className="adp" style={{ border: `1px solid ${C.line}`, background: '#FFFFFF', padding: '20px 22px', marginBottom: '20px' }}>
      <style>{CSS}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <h4 style={{ margin: 0, fontSize: '17px', fontWeight: 200, textTransform: 'uppercase', letterSpacing: '.03em' }}>Additions</h4>
          <p style={{ margin: '6px 0 0', fontSize: '13px', fontWeight: 300, color: C.text }}>
            {isApplied
              ? `Applied: +${sf(appliedPlan.addedSqft)} for ${money(appliedPlan.appliedCost)}, value ${money(appliedPlan.appliedValue)} in every strategy.`
              : 'Add rooms to the house and see what they cost and what they add at the appraiser\u2019s value per sq ft.'}
          </p>
        </div>
        <button type="button" className="adp-link" onClick={() => setOpen((o) => !o)}>
          {open ? 'Close' : isApplied ? 'Edit additions' : 'Plan an addition'}
        </button>
      </div>

      {open && (
        <div style={{ marginTop: '18px' }}>
          {/* Rows */}
          <div className="adp-row adp-head adp-cap" style={{ borderTop: 'none', paddingBottom: 0 }}>
            <span>Type</span><span>Sq ft</span><span>Cost $/sf</span><span>Beds +</span><span>Baths +</span><span>Cost</span><span />
          </div>
          {rows.map((r) => (
            <div key={r.id} className="adp-row">
              <select aria-label="Type of addition" value={r.type} onChange={(e) => setRows((prev) => prev.map((x) => (x.id === r.id ? changeAdditionType(x, e.target.value) : x)))}>
                {ADDITION_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <input aria-label="Square feet" placeholder="Sq ft" inputMode="numeric" value={r.sqft} onChange={(e) => update(r.id, { sqft: e.target.value.replace(/[^\d.]/g, '') })} />
              <input aria-label="Construction cost per square foot" placeholder="Cost $/sf" inputMode="numeric" value={r.costPsf} onChange={(e) => update(r.id, { costPsf: e.target.value.replace(/[^\d.]/g, '') })} />
              <input aria-label="Bedrooms added" placeholder="Beds +" inputMode="numeric" value={r.beds} onChange={(e) => update(r.id, { beds: e.target.value.replace(/[^\d.]/g, '') })} />
              <input aria-label="Bathrooms added" placeholder="Baths +" inputMode="decimal" value={r.baths} onChange={(e) => update(r.id, { baths: e.target.value.replace(/[^\d.]/g, '') })} />
              <div style={{ fontSize: '14px', height: '40px', display: 'flex', alignItems: 'center' }}>
                {money((Number(r.sqft) || 0) * (Number(r.costPsf) || 0))}
              </div>
              <div style={{ height: '40px', display: 'flex', alignItems: 'center' }}>
                {rows.length > 1 && (
                  <button type="button" className="adp-link" style={{ color: C.muted }} onClick={() => setRows((prev) => prev.filter((x) => x.id !== r.id))}>Remove</button>
                )}
              </div>
            </div>
          ))}
          <div style={{ padding: '12px 0 4px', borderTop: `1px solid ${C.soft}` }}>
            <button type="button" className="adp-link" onClick={() => setRows((prev) => [...prev, newAddition('bedroom')])}>+ Add another</button>
          </div>
          <p style={{ margin: '8px 0 0', fontSize: '11.5px', color: C.muted }}>
            Costs start at typical South Florida rates for each type. Change them to your contractor&rsquo;s numbers.
          </p>

          {/* Assumptions */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '16px', marginTop: '20px' }}>
            <div>
              <Label>Value the house at</Label>
              <div className="adp-seg" role="group" aria-label="Value the house at">
                <button type="button" aria-pressed={valueBase === 'as_is'} onClick={() => setValueBase('as_is')}>As is</button>
                <button type="button" aria-pressed={valueBase === 'arv'} disabled={!hasArv} title={hasArv ? '' : 'Run the ARV appraisal first'} onClick={() => setValueBase('arv')}>After reno</button>
              </div>
              <div style={{ fontSize: '12px', color: C.muted, marginTop: '6px' }}>
                {baseValue ? `${money(baseValue)} · ${money(calc.valuePpsf)}/sf on ${sf(baseSqft)}` : 'Add comps in Appraisal to value the house'}
              </div>
            </div>
            <div>
              <Label>Value the addition by</Label>
              <div className="adp-seg" role="group" aria-label="Value the addition by">
                <button type="button" aria-pressed={method === 'ppsf'} onClick={() => setMethod('ppsf')}>Per sq ft</button>
                <button type="button" aria-pressed={method === 'appraiser'} disabled={calc.valueByAppraiser == null} onClick={() => setMethod('appraiser')}>Appraiser</button>
              </div>
            </div>
            <label>
              <Label>Permits, plans, fees (%)</Label>
              <input inputMode="decimal" value={softCostPct} onChange={(e) => setSoftCostPct(e.target.value.replace(/[^\d.]/g, ''))} />
            </label>
            <label>
              <Label>Contingency (%)</Label>
              <input inputMode="decimal" value={contingencyPct} onChange={(e) => setContingencyPct(e.target.value.replace(/[^\d.]/g, ''))} />
            </label>
          </div>

          {/* Results */}
          <div className="adp-kpis" style={{ marginTop: '22px' }}>
            <div>
              <div className="adp-cap">Total sq ft</div>
              <div style={{ fontSize: '22px', fontWeight: 300, marginTop: '6px' }}>{sf(calc.newSqft)}</div>
              <div style={{ fontSize: '12px', color: C.muted, marginTop: '3px' }}>{baseSqft ? `${sf(baseSqft)} + ${sf(calc.addedSqft)}` : 'Add the house sq ft'}</div>
            </div>
            <div>
              <div className="adp-cap">Beds / baths</div>
              <div style={{ fontSize: '22px', fontWeight: 300, marginTop: '6px' }}>{fmtCount(calc.newBeds)} / {fmtCount(calc.newBaths)}</div>
              <div style={{ fontSize: '12px', color: C.muted, marginTop: '3px' }}>from {fmtCount(baseBeds)} / {fmtCount(baseBaths)}</div>
            </div>
            <div>
              <div className="adp-cap">Cost to build</div>
              <div style={{ fontSize: '22px', fontWeight: 300, marginTop: '6px' }}>{money(calc.totalCost)}</div>
              <div style={{ fontSize: '12px', color: C.muted, marginTop: '3px' }}>{calc.allInPerSqft ? `${money(calc.allInPerSqft)}/sf all in` : '—'}</div>
            </div>
            <div>
              <div className="adp-cap">Value after</div>
              <div style={{ fontSize: '22px', fontWeight: 300, marginTop: '6px' }}>{money(calc.valueAfter)}</div>
              <div style={{ fontSize: '12px', color: C.muted, marginTop: '3px' }}>{calc.valueAdded != null ? `${signedMoney(calc.valueAdded)} added` : '—'}</div>
            </div>
            <div>
              <div className="adp-cap">Net gain</div>
              <div style={{ fontSize: '22px', fontWeight: 300, marginTop: '6px', color: calc.netGain == null ? C.ink : calc.netGain >= 0 ? C.good : C.bad }}>{signedMoney(calc.netGain)}</div>
              <div style={{ fontSize: '12px', color: C.muted, marginTop: '3px' }}>{calc.returnOnCost != null ? `${Math.round(calc.returnOnCost * 100)}% on the cost` : 'value added minus cost'}</div>
            </div>
          </div>

          {/* The two valuations side by side */}
          <div style={{ fontSize: '13px', fontWeight: 300, color: C.text, marginTop: '14px', lineHeight: 1.6 }}>
            <div>
              <span style={{ fontWeight: 400, color: C.ink }}>Price per sq ft:</span>{' '}
              {calc.valueByPpsf != null ? `${money(calc.valuePpsf)}/sf × ${sf(calc.newSqft)} = ${money(calc.valueByPpsf)}` : 'needs the appraisal value and the house sq ft'}
            </div>
            <div>
              <span style={{ fontWeight: 400, color: C.ink }}>Appraiser check:</span>{' '}
              {calc.valueByAppraiser != null
                ? `${money(calc.baseValue)} + ${sf(calc.addedSqft)} at ${money(calc.glaRate)}/sf (GLA rate) + ${money(rates.bed ?? ADDITION_DEFAULTS.bedAdjustment)} per bedroom + ${money(rates.fullBath ?? ADDITION_DEFAULTS.bathAdjustment)} per bath${calc.losesGarage ? ` − ${money(rates.garageBay ?? ADDITION_DEFAULTS.garageAdjustment)} garage` : ''} = ${money(calc.valueByAppraiser)}`
                : 'needs the appraisal grid (add comps in Appraisal)'}
            </div>
          </div>

          {calc.warnings.length > 0 && (
            <div style={{ marginTop: '14px' }}>
              {calc.warnings.map((w) => (
                <div key={w} style={{ display: 'flex', gap: '10px', padding: '7px 0', borderTop: `1px solid ${C.soft}`, fontSize: '12.5px', fontWeight: 300, color: C.text, lineHeight: 1.5 }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: C.warn, marginTop: '7px', flex: 'none' }} />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Apply */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '22px', marginTop: '20px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="adp-btn"
              disabled={!canApply || appliedMatches}
              onClick={() => onApply && onApply(calc, { additions: rows, softCostPct: Number(softCostPct) || 0, contingencyPct: Number(contingencyPct) || 0, method: calc.method, valueBase })}
            >
              {appliedMatches ? 'Applied' : isApplied ? 'Update the analysis' : 'Apply to this analysis'}
            </button>
            {isApplied && (
              <button type="button" className="adp-link" style={{ color: C.muted }} onClick={() => onRemove && onRemove()}>Take out of the analysis</button>
            )}
            <span style={{ fontSize: '12px', color: C.muted, flex: '1 1 260px' }}>
              Adds {money(calc.totalCost)} to the renovation budget and sets the value after renovation to {money(calc.valueAfter)} in Rental, Flip, BRRRR and Live-in. Best move updates too.
            </span>
          </div>
        </div>
      )}
    </section>
  );
}

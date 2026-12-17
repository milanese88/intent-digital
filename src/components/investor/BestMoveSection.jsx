import React, { useMemo } from 'react';
import { buildBestMove, money } from './bestMoveEngine.js';

/*
 * Best move tab: every strategy for this property, scored on location, comps and
 * return, checked against your cash, with the winner in the warm brown band.
 * Layout follows the approved canvas board (Investor Studio — Best move report).
 */

const C = {
  ink: '#1B130D',
  text: '#4A413A',
  muted: '#8C7F76',
  cap: '#6B5443',
  line: '#E4DDD3',
  soft: '#EFE9E1',
  band: '#3A2A1E',
  onBand: '#FAF6F0',
  burgundy: '#3A1418',
  good: '#3F5A3A',
  warn: '#C4964A',
  bad: '#8B1E2D'
};
const F = "'Inter Tight', 'Inter', sans-serif";
const toneColor = (t) => (t === 'good' ? C.good : t === 'bad' ? C.bad : C.warn);
const wordColor = (w) => ({ Strong: C.good, Workable: C.cap, Thin: '#8A5A1F', Weak: C.bad }[w] || (w === 'Needs data' ? C.muted : C.bad));

const CSS = `
.bm { font-family: ${F}; color: ${C.ink}; font-variant-numeric: tabular-nums; }
.bm-cap { font-size: 10.5px; font-weight: 300; letter-spacing: .16em; text-transform: uppercase; color: ${C.cap}; }
.bm-h { font-size: 22px; font-weight: 200; text-transform: uppercase; letter-spacing: .02em; margin: 0; }
.bm-row { display: grid; grid-template-columns: 34px 1.35fr 150px 1.05fr 104px 1.6fr; gap: 18px; align-items: start; padding: 18px 14px; border-top: 1px solid ${C.line}; }
.bm-kpis { display: grid; grid-template-columns: repeat(4, 1fr); }
.bm-pillars { display: grid; grid-template-columns: repeat(3, 1fr); gap: 44px; }
.bm-split { display: grid; grid-template-columns: 1.3fr 1fr; gap: 56px; }
.bm-link { background: none !important; border: none !important; border-bottom: 1px solid currentColor !important; padding: 0 0 3px !important; font-family: ${F}; font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: ${C.ink}; cursor: pointer; white-space: nowrap; }
.bm-btn { background: ${C.burgundy} !important; color: ${C.onBand} !important; border: none !important; height: 40px; padding: 0 20px !important; font-family: ${F}; font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; cursor: pointer; }
.bm-btn:hover { background: ${C.ink} !important; }
@media (max-width: 860px) {
  .bm-band { padding: 28px 22px !important; }
  .bm-band-top { flex-direction: column; gap: 22px !important; }
  .bm-band-score { border-left: none !important; padding-left: 0 !important; width: auto !important; }
  .bm-kpis { grid-template-columns: 1fr 1fr; }
  .bm-kpis > div { padding: 14px 12px 0 0 !important; border-left: none !important; }
  .bm-head { display: none !important; }
  .bm-row { grid-template-columns: 26px 1fr; gap: 8px 12px; padding: 16px 4px; }
  .bm-row > :nth-child(n+3) { grid-column: 2; }
  .bm-pillars, .bm-split { grid-template-columns: 1fr; gap: 32px; }
  .bm-title { font-size: 32px !important; }
}
`;

function kpiFor(w) {
  switch (w.key) {
    case 'live_add_value': return { label: 'Equity after reno', value: money(w.equity) };
    case 'live_in': return { label: 'Equity on day one', value: money(w.equity) };
    case 'live_sell': return { label: 'Gain after 2 years', value: money(w.net) };
    case 'live_rent_next': return { label: 'As a rental', value: `${money(w.cashFlow)}/mo` };
    case 'flip': return { label: 'Projected profit', value: money(w.profit) };
    case 'brrrr': return { label: 'Left in the deal', value: money(Math.max(0, w.cashLeft || 0)) };
    default: return { label: 'Cash flow', value: `${money(w.cashFlow)}/mo` };
  }
}
function nextDecision(w) {
  if (['live_in', 'live_add_value', 'live_sell', 'live_rent_next'].includes(w.key)) return { value: 'Year 2', sub: 'keep and rent, or sell tax-free' };
  if (w.key === 'flip') return { value: 'Month 6', sub: 'list it once the work is done' };
  if (w.key === 'brrrr') return { value: 'Refinance', sub: 'after the work and a tenant' };
  return { value: 'Year 5', sub: 'review rent and refinance' };
}

function Bar({ value, strong }) {
  return (
    <div style={{ height: '2px', background: C.soft, marginTop: '8px' }}>
      <div style={{ height: '2px', width: `${Math.max(0, Math.min(100, value || 0))}%`, background: strong ? C.burgundy : C.muted }} />
    </div>
  );
}

function Pillar({ name, score, weight, signals }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontSize: '17px', fontWeight: 200, textTransform: 'uppercase', letterSpacing: '.02em' }}>{name}</span>
        <span style={{ fontSize: '22px', fontWeight: 300 }}>{score ?? '—'}<span style={{ fontSize: '12px', color: C.muted }}> / 100</span></span>
      </div>
      <div className="bm-cap" style={{ marginTop: '4px' }}>{weight} of the score</div>
      <div style={{ margin: '12px 0 8px' }}><Bar value={score} strong /></div>
      {signals.map((s, i) => (
        <div key={i} style={{ display: 'flex', gap: '10px', padding: '8px 0', borderTop: `1px solid ${C.soft}`, fontSize: '13px', fontWeight: 300, lineHeight: 1.5 }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: toneColor(s.tone), marginTop: '7px', flex: 'none' }} />
          <span>{s.text}</span>
        </div>
      ))}
    </div>
  );
}

export default function BestMoveSection({
  property,
  strategyInputs,
  profile,
  appraisalAsIs,
  appraisalArv,
  asIsGrid,
  usedCompCount,
  market,
  isSFHA,
  floodZone,
  onGoToTab
}) {
  const r = useMemo(() => buildBestMove({
    property,
    strategyInputs: strategyInputs || {},
    profile,
    appraisalAsIs,
    appraisalArv,
    asIsGrid,
    usedCompCount,
    market,
    isSFHA,
    floodZone
  }), [property, strategyInputs, profile, appraisalAsIs, appraisalArv, asIsGrid, usedCompCount, market, isSFHA, floodZone]);

  if (!r.isComplete || !r.winner) {
    return (
      <div className="bm" style={{ padding: '48px 0', textAlign: 'center' }}>
        <style>{CSS}</style>
        <h3 className="bm-h">Best move</h3>
        <p style={{ fontSize: '14px', fontWeight: 300, color: C.text, margin: '14px auto 22px', maxWidth: '52ch' }}>
          {r.hint || 'Add a price and sold comps to rank the moves for this property.'}
        </p>
        <button type="button" className="bm-link" onClick={() => onGoToTab && onGoToTab('comps')}>Add comps</button>
      </div>
    );
  }

  const w = r.winner;
  const k1 = kpiFor(w);
  const nd = nextDecision(w);
  const cash = profile?.liquid_cash != null ? Number(profile.liquid_cash) : null;
  const returnSignals = [
    { tone: 'good', text: `${w.headline}${w.detail ? ` · ${w.detail}` : ''}` },
    cash != null && w.cashIn != null
      ? { tone: w.cashIn <= cash ? 'good' : 'bad', text: `Cash in ${money(w.cashIn)} of your ${money(cash)}` }
      : null,
    w.overRentMo > 0 ? { tone: 'warn', text: `Costs ${money(w.overRentMo)}/mo more than you pay now while you live there` } : null,
    ['live_in', 'live_add_value', 'live_sell', 'live_rent_next'].includes(w.key)
      ? { tone: 'good', text: 'Gain is tax-free if you sell after 2 years as your home' }
      : null
  ].filter(Boolean);
  const goFor = (key) => (key === 'arv' ? 'appraisal' : 'deal');
  const confText = { high: 'confidence high', medium: 'confidence medium', low: 'confidence low' }[r.confidence];

  return (
    <div className="bm">
      <style>{CSS}</style>

      {/* Verdict band */}
      <section className="bm-band" style={{ background: C.band, color: C.onBand, padding: '40px 44px 36px' }}>
        <div className="bm-band-top" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '40px' }}>
          <div style={{ maxWidth: '640px' }}>
            <div style={{ fontSize: '10.5px', letterSpacing: '.18em', textTransform: 'uppercase', color: 'rgba(250,246,240,.72)' }}>Best move for this property</div>
            <h2 className="bm-title" style={{ fontSize: '46px', fontWeight: 100, textTransform: 'uppercase', letterSpacing: '-.01em', lineHeight: 1.04, margin: '14px 0 0', color: C.onBand }}>{w.name}</h2>
            <p style={{ fontSize: '15px', fontWeight: 300, lineHeight: 1.7, color: 'rgba(250,246,240,.9)', margin: '18px 0 0' }}>{r.summary}</p>
          </div>
          <div className="bm-band-score" style={{ flex: 'none', width: '250px', borderLeft: '1px solid rgba(250,246,240,.18)', paddingLeft: '28px' }}>
            <div style={{ fontSize: '10.5px', letterSpacing: '.16em', textTransform: 'uppercase', color: 'rgba(250,246,240,.72)' }}>Score</div>
            <div style={{ fontSize: '58px', fontWeight: 200, lineHeight: 1, marginTop: '8px', color: C.onBand }}>{w.score}</div>
            <div style={{ fontSize: '12.5px', color: 'rgba(250,246,240,.82)', marginTop: '8px' }}>{w.word} · {confText}</div>
            {r.missing.length > 0 && (
              <div style={{ fontSize: '12px', color: 'rgba(250,246,240,.66)', marginTop: '4px', lineHeight: 1.5 }}>
                {r.missing.length} assumption{r.missing.length === 1 ? ' is' : 's are'} still estimated.
              </div>
            )}
          </div>
        </div>
        <div className="bm-kpis" style={{ marginTop: '32px', borderTop: '1px solid rgba(250,246,240,.18)' }}>
          {[
            { label: k1.label, value: k1.value, sub: w.detail },
            { label: 'Cash in', value: money(w.cashIn), sub: cash != null ? `of your ${money(cash)}` : 'set your cash in your buying profile' },
            { label: 'Monthly', value: w.monthly != null ? money(w.monthly) : '—', sub: w.monthly != null ? 'while you live there' : 'not a monthly plan' },
            { label: 'Next decision', value: nd.value, sub: nd.sub }
          ].map((k, i) => (
            <div key={k.label} style={{ padding: i === 0 ? '16px 18px 0 0' : '16px 18px 0', borderLeft: i === 0 ? 'none' : '1px solid rgba(250,246,240,.12)' }}>
              <div style={{ fontSize: '10.5px', letterSpacing: '.16em', textTransform: 'uppercase', color: 'rgba(250,246,240,.7)' }}>{k.label}</div>
              <div style={{ fontSize: '26px', fontWeight: 300, marginTop: '6px', color: C.onBand }}>{k.value}</div>
              <div style={{ fontSize: '12px', color: 'rgba(250,246,240,.68)', marginTop: '3px' }}>{k.sub}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Ranking */}
      <section style={{ marginTop: '44px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '16px', flexWrap: 'wrap' }}>
          <h3 className="bm-h">Every move, ranked</h3>
          <span style={{ fontSize: '12px', color: C.muted }}>Score = location 30% · comps 30% · return 40%, then checked against your cash and loan limits</span>
        </div>
        <div className="bm-row bm-head bm-cap" style={{ borderTop: 'none', paddingTop: '22px', paddingBottom: '10px' }}>
          <span>#</span><span>Move</span><span>Score</span><span>Return</span><span>Cash in</span><span>Why</span>
        </div>
        {r.moves.map((m) => {
          const first = m === w;
          return (
            <div key={m.key} className="bm-row" style={{ background: first ? '#FAF6F0' : 'transparent' }}>
              <div style={{ fontSize: '22px', fontWeight: 200, color: first ? C.burgundy : C.muted }}>{m.rank}</div>
              <div>
                <div style={{ fontSize: '15px', fontWeight: first ? 400 : 300, textTransform: 'uppercase', letterSpacing: '.04em' }}>{m.name}</div>
                <div style={{ fontSize: '12px', color: C.muted, marginTop: '4px' }}>{m.sub}</div>
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                  <span style={{ fontSize: '20px', fontWeight: 300 }}>{m.score ?? '—'}</span>
                  <span style={{ fontSize: '10px', letterSpacing: '.14em', textTransform: 'uppercase', color: wordColor(m.word) }}>{m.word}</span>
                </div>
                <Bar value={m.score} strong={first} />
              </div>
              <div>
                <div style={{ fontSize: '14.5px' }}>{m.headline}</div>
                <div style={{ fontSize: '12px', color: C.muted, marginTop: '4px' }}>{m.detail}</div>
              </div>
              <div style={{ fontSize: '14px' }}>{money(m.cashIn)}</div>
              <div style={{ fontSize: '13px', fontWeight: 300, color: C.text, lineHeight: 1.55 }}>{m.why}</div>
            </div>
          );
        })}
        <div style={{ borderTop: `1px solid ${C.line}` }} />
      </section>

      {/* Pillars */}
      <section style={{ marginTop: '48px' }}>
        <h3 className="bm-h">Why it ranks first</h3>
        <div className="bm-pillars" style={{ marginTop: '22px' }}>
          <Pillar name="Location" score={r.location.score} weight="30%" signals={r.location.signals.length ? r.location.signals : [{ tone: 'warn', text: 'No market data for this ZIP yet' }]} />
          <Pillar name="Comps" score={w.compsScore} weight="30%" signals={r.comps.signals} />
          <Pillar name="Return" score={w.returnScore != null ? Math.round(w.returnScore) : null} weight="40%" signals={returnSignals} />
        </div>
      </section>

      {/* What would change it · still missing */}
      <section className="bm-split" style={{ marginTop: '48px' }}>
        <div>
          <h3 className="bm-h">What would change the answer</h3>
          <div style={{ marginTop: '14px', fontSize: '14px', fontWeight: 300, lineHeight: 1.6 }}>
            {r.changes.length ? r.changes.map((c, i) => (
              <div key={c.key} style={{ padding: '12px 0', borderTop: `1px solid ${C.line}`, borderBottom: i === r.changes.length - 1 ? `1px solid ${C.line}` : 'none' }}>
                <span style={{ fontWeight: 400 }}>{c.strong}</span> {c.text}
              </div>
            )) : (
              <div style={{ padding: '12px 0', borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}`, color: C.text }}>The ranking holds across the value range of the comps.</div>
            )}
          </div>
        </div>
        <div>
          <h3 className="bm-h">Still missing</h3>
          <div style={{ marginTop: '14px', fontSize: '14px', fontWeight: 300, lineHeight: 1.6 }}>
            {r.missing.length ? r.missing.map((m, i) => (
              <div key={m.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', padding: '12px 0', borderTop: `1px solid ${C.line}`, borderBottom: i === r.missing.length - 1 ? `1px solid ${C.line}` : 'none' }}>
                <span>{m.text}</span>
                <button type="button" className="bm-link" onClick={() => onGoToTab && onGoToTab(goFor(m.key))}>{m.action}</button>
              </div>
            )) : (
              <div style={{ padding: '12px 0', borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}`, color: C.text }}>Nothing. Every assumption is your own.</div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '22px', alignItems: 'center', marginTop: '26px', flexWrap: 'wrap' }}>
            <button type="button" className="bm-btn" onClick={() => onGoToTab && onGoToTab('deal')}>Model this in Deal</button>
            <button type="button" className="bm-link" onClick={() => onGoToTab && onGoToTab('max_offer')}>See max offer</button>
          </div>
        </div>
      </section>

      <p style={{ margin: '40px 0 0', fontSize: '11.5px', color: C.muted }}>
        {r.disclaimer} Figures come from this property&rsquo;s analysis, comps and county record; anything listed under Still missing is an estimate.
      </p>
    </div>
  );
}

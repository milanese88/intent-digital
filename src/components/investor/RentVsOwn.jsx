import React, { useState } from 'react';
import { formatCurrency } from './underwriting.js';
import { rentVsOwn } from './rentVsOwn.js';

const HEADING_FONT = 'var(--font-heading, "Instrument Serif", Georgia, serif)';
const BODY_FONT = 'var(--font-sans, "Montserrat", sans-serif)';
const INK = '#34292A';
const MUTED = 'rgba(52, 41, 42, 0.65)';
const LINE = 'rgba(52, 41, 42, 0.12)';
const BURGUNDY = '#41101B';
const GREEN = '#3F5A3A';

const money = (v) => formatCurrency(Math.round(Math.abs(v)));

/*
 * Rent vs. own (Deal > Live-in plan): what she pays in rent today against the
 * full cost of owning this home, per year or per month, and how much of the
 * difference comes back as equity.
 */
export default function RentVsOwn({ live, onFocusRent }) {
  const [period, setPeriod] = useState('year');
  const r = rentVsOwn(live, period);
  if (!r) return null;
  const per = period === 'year' ? '/yr' : '/mo';
  const more = r.extra > 0.5;
  const less = r.extra < -0.5;

  const seg = (id, label) => (
    <button
      key={id}
      type="button"
      className="rvo-seg-btn"
      aria-pressed={period === id}
      onClick={() => setPeriod(id)}
    >
      {label}
    </button>
  );

  return (
    <section className="rvo" style={{ background: '#FFFFFF', border: `1px solid ${LINE}`, borderRadius: '14px', padding: '22px 24px', fontFamily: BODY_FONT, color: INK, marginTop: '18px' }}>
      <style>{`
        .rvo .rvo-seg { display: inline-flex; border: 1px solid #DCD3C7; }
        .rvo .rvo-seg .rvo-seg-btn { all: unset; cursor: pointer; padding: 7px 14px; font-family: ${BODY_FONT}; font-size: 12px; color: ${MUTED}; }
        .rvo .rvo-seg .rvo-seg-btn[aria-pressed="true"] { background: #1B130D; color: #FAF8F4; }
        .rvo .rvo-grid { display: grid; grid-template-columns: minmax(220px, 1fr) minmax(280px, 1.4fr); gap: 0; border-top: 1px solid ${LINE}; margin-top: 16px; }
        .rvo .rvo-col { padding: 18px 0; }
        .rvo .rvo-col + .rvo-col { border-left: 1px solid ${LINE}; padding-left: 24px; }
        @media (max-width: 720px) { .rvo .rvo-grid { grid-template-columns: 1fr; } .rvo .rvo-col + .rvo-col { border-left: none; border-top: 1px solid ${LINE}; padding-left: 0; } }
        .rvo .rvo-cap { font-size: 10px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: ${MUTED}; }
        .rvo .rvo-big { font-family: ${HEADING_FONT}; font-size: 32px; line-height: 1.1; margin-top: 6px; }
        .rvo .rvo-row { display: flex; justify-content: space-between; gap: 16px; font-size: 12.5px; padding: 6px 0; border-bottom: 1px solid rgba(52, 41, 42, 0.06); }
        .rvo .rvo-link { all: unset; cursor: pointer; font-size: 12px; color: ${INK}; border-bottom: 1px solid ${INK}; }
      `}</style>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <div className="rvo-cap" style={{ color: BURGUNDY }}>Rent vs. own</div>
          <div style={{ fontFamily: HEADING_FONT, fontSize: '22px', marginTop: '4px' }}>What you pay now vs. owning this home</div>
        </div>
        <div className="rvo-seg" role="group" aria-label="Show amounts">
          {seg('year', 'Per year')}
          {seg('month', 'Per month')}
        </div>
      </div>

      {!r.hasRent ? (
        <p style={{ fontSize: '13px', color: MUTED, margin: '16px 0 0', lineHeight: 1.6 }}>
          Add what you pay in rent today and this compares it with owning.{' '}
          {onFocusRent && <button type="button" className="rvo-link" onClick={onFocusRent}>Enter current rent</button>}
        </p>
      ) : (
        <>
          <div className="rvo-grid">
            <div className="rvo-col">
              <div className="rvo-cap">Renting today</div>
              <div className="rvo-big">{money(r.rent)}<span style={{ fontSize: '15px', color: MUTED }}>{per}</span></div>
              <div style={{ fontSize: '12px', color: MUTED, marginTop: '6px' }}>Your current rent{period === 'year' ? ` (${money(r.rent / 12)}/mo × 12)` : ''}</div>
            </div>
            <div className="rvo-col">
              <div className="rvo-cap">Owning this home</div>
              <div className="rvo-big">{money(r.own)}<span style={{ fontSize: '15px', color: MUTED }}>{per}</span></div>
              <div style={{ marginTop: '10px' }}>
                {r.lines.map((l) => (
                  <div className="rvo-row" key={l.key}>
                    <span style={{ color: MUTED }}>{l.label}</span>
                    <span>{l.value < 0 ? `−${money(l.value)}` : money(l.value)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ borderTop: `1px solid ${LINE}`, paddingTop: '16px' }}>
            <div style={{ fontFamily: HEADING_FONT, fontSize: '24px', color: more ? BURGUNDY : GREEN }}>
              {more ? `${money(r.extra)}${per} more than renting` : less ? `${money(r.extra)}${per} less than renting` : 'About the same as your rent'}
            </div>
            {more && r.principal > 0.5 && (
              <p style={{ fontSize: '13px', lineHeight: 1.65, margin: '8px 0 0', maxWidth: '72ch' }}>
                Of what you&rsquo;d pay, about <strong style={{ fontWeight: 600 }}>{money(r.principal)}{per}</strong> in the first year pays down your loan, so it stays yours as equity.
                {' '}That leaves <strong style={{ fontWeight: 600 }}>{money(Math.max(0, r.netAfterPrincipal))}{per}</strong> of real extra cost
                {r.appreciation > 0.5 ? (
                  <>
                    {r.netAfterEquity <= 0
                      ? `, and the home's expected growth (about ${money(r.appreciation)}${per}) would more than cover it.`
                      : `, or about ${money(r.netAfterEquity)}${per} if the home grows as expected (about ${money(r.appreciation)}${per}).`}
                  </>
                ) : '.'}
              </p>
            )}
            <div style={{ display: 'flex', gap: '28px', flexWrap: 'wrap', fontSize: '12px', color: MUTED, marginTop: '12px' }}>
              <span>Over your {r.liveInYears}-year live-in: rent {money(r.overLiveIn.rent)} · owning {money(r.overLiveIn.own)}</span>
              {r.upkeepYr > 0 && <span>Not counted: repairs and upkeep, often about 1% of the value a year ({money(period === 'year' ? r.upkeepYr : r.upkeepYr / 12)}{per})</span>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

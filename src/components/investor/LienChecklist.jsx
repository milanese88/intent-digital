import React, { useEffect, useRef, useState } from 'react';
import { LIEN_ITEMS, linkFor } from './lienChecks.js';

/*
 * Liens & title checklist (Due diligence tab). Each source is checked by the buyer
 * (the county sites don't allow automated reading); the result counts in the score.
 */

const C = { ink: '#1B130D', text: '#4A413A', muted: '#8C7F76', cap: '#6B5443', line: '#E4DDD3', soft: '#EFE9E1', border: '#DCD3C7', burgundy: '#3A1418', bad: '#8B1E2D', good: '#3F5A3A', onDark: '#FAF6F0' };
const F = "'Inter Tight', 'Inter', sans-serif";

const CSS = `
.lc { font-family: ${F}; color: ${C.ink}; background: #fff; border: 1px solid ${C.line}; padding: 30px 32px 22px; margin-top: 22px; }
.lc * { box-sizing: border-box; }
.lc-title { font-family: ${F} !important; font-size: 24px !important; font-weight: 200 !important; text-transform: uppercase; letter-spacing: .03em; color: ${C.ink} !important; margin: 0 !important; line-height: 1.2; }
.lc-sub { font-size: 12.5px !important; color: ${C.muted} !important; margin: 7px 0 0 !important; font-weight: 300; line-height: 1.5; max-width: 80ch; }
.lc-cap { font-size: 10px; letter-spacing: .16em; text-transform: uppercase; color: ${C.cap}; }
.lc-row { display: grid; grid-template-columns: 1.1fr 1.6fr auto; gap: 22px; padding: 18px 0; border-top: 1px solid ${C.soft}; align-items: start; }
.lc-row:first-of-type { border-top: 1px solid ${C.line}; }
.lc-q { font-size: 14px; font-weight: 400; margin-top: 6px; }
.lc-how { font-size: 13px; font-weight: 300; color: ${C.text}; line-height: 1.55; }
:is(#portal-root, .lc-root) .lc .lc-link.lc-link { background: none !important; border: none !important; border-bottom: 1px solid currentColor !important; border-radius: 0 !important; padding: 0 0 2px !important; min-height: 0 !important; font-family: ${F} !important; font-size: 10.5px !important; font-weight: 400 !important; letter-spacing: .16em !important; text-transform: uppercase !important; color: ${C.ink} !important; text-decoration: none !important; display: inline-block; margin-top: 10px; line-height: 1.4; }
.lc-seg { display: inline-flex; border: 1px solid ${C.border}; }
:is(#portal-root, .lc-root) .lc .lc-seg button.lc-opt { background: #fff !important; border: none !important; border-radius: 0 !important; height: 34px; min-height: 0 !important; padding: 0 14px !important; font-family: ${F} !important; font-size: 10.5px !important; font-weight: 400 !important; letter-spacing: .14em !important; text-transform: uppercase !important; color: ${C.muted} !important; cursor: pointer; box-shadow: none !important; }
:is(#portal-root, .lc-root) .lc .lc-seg button.lc-opt + button.lc-opt { border-left: 1px solid ${C.border} !important; }
:is(#portal-root, .lc-root) .lc .lc-seg button.lc-opt[aria-pressed="true"][data-v="clear"] { background: ${C.good} !important; color: ${C.onDark} !important; }
:is(#portal-root, .lc-root) .lc .lc-seg button.lc-opt[aria-pressed="true"][data-v="found"] { background: ${C.bad} !important; color: ${C.onDark} !important; }
.lc input.lc-note { width: 100%; margin-top: 10px; border: 1px solid ${C.border}; border-radius: 0; padding: 9px 10px; font-family: ${F}; font-size: 13px; font-weight: 300; color: ${C.ink}; background: #fff; }
.lc-date { font-size: 11px; color: ${C.muted}; margin-top: 8px; }
.lc-foot { margin-top: 6px; padding-top: 14px; border-top: 1px solid ${C.line}; font-size: 11.5px; color: ${C.muted}; display: flex; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.lc-err { color: ${C.bad}; font-size: 12.5px; }
@media (max-width: 860px) {
  .lc { padding: 22px 18px; }
  .lc-row { grid-template-columns: 1fr; gap: 10px; }
}
`;

const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export default function LienChecklist({ property, isActive = true, onSaved, showToast }) {
  const id = property?.id;
  const county = property?.parcel_county || property?.county;
  const [checks, setChecks] = useState({});
  const [status, setStatus] = useState('idle'); // idle | loading | saving | saved | error
  const [error, setError] = useState('');
  const loadedFor = useRef(null);

  useEffect(() => {
    if (!isActive || !id || loadedFor.current === id) return;
    loadedFor.current = id;
    setStatus('loading');
    fetch(`/api/investor/lien-checks?property_id=${encodeURIComponent(id)}`, { credentials: 'same-origin' })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok) throw new Error(j.error || 'Checklist could not be loaded.');
        setChecks(j.checks || {});
        setStatus('idle');
      })
      .catch((e) => { setError(e.message); setStatus('error'); });
  }, [id, isActive]);

  const save = async (next) => {
    setChecks(next);
    setStatus('saving');
    setError('');
    try {
      const res = await fetch('/api/investor/lien-checks', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ property_id: id, checks: next })
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Could not save.');
      setStatus('saved');
      onSaved?.();
    } catch (e) {
      setError(e.message);
      setStatus('error');
      showToast?.('Liens checklist could not be saved');
    }
  };

  const setState = (key, value) => {
    const cur = checks[key] || {};
    const state = cur.state === value ? null : value;
    save({ ...checks, [key]: { ...cur, state, at: new Date().toISOString() } });
  };
  const setNoteLocal = (key, note) => setChecks((c) => ({ ...c, [key]: { ...(c[key] || {}), note } }));

  if (!id) return null;
  const done = LIEN_ITEMS.filter((i) => checks[i.key]?.state).length;

  return (
    <section className="lc" aria-labelledby="lc-title">
      <style>{CSS}</style>
      <h3 id="lc-title" className="lc-title">Liens &amp; title</h3>
      <p className="lc-sub">
        Lien records can&rsquo;t be read automatically: the county tax site doesn&rsquo;t allow it and Official Records are searched by the owner&rsquo;s name. Check each source, mark what you found, and it counts in the Due diligence score.
      </p>
      <div style={{ marginTop: '22px' }}>
        {LIEN_ITEMS.map((item) => {
          const v = checks[item.key] || {};
          const link = linkFor(item, county);
          return (
            <div key={item.key} className="lc-row">
              <div>
                <div className="lc-cap">{item.label}</div>
                <div className="lc-q">{item.question}</div>
              </div>
              <div>
                <div className="lc-how">{item.how}{item.key === 'taxes' && property?.parcel_id ? ` Folio ${property.parcel_id}.` : ''}</div>
                {link && <a className="lc-link" href={link.url} target="_blank" rel="noopener noreferrer">Open {link.label}</a>}
                {(v.state === 'found' || v.note) && (
                  <input
                    className="lc-note"
                    value={v.note || ''}
                    placeholder={v.state === 'found' ? 'What did you find? e.g. 2025 tax certificate, $6,140' : 'Note'}
                    aria-label={`${item.label} note`}
                    onChange={(e) => setNoteLocal(item.key, e.target.value)}
                    onBlur={() => save(checks)}
                  />
                )}
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="lc-seg" role="group" aria-label={`${item.label} result`}>
                  <button type="button" className="lc-opt" data-v="clear" aria-pressed={v.state === 'clear'} onClick={() => setState(item.key, 'clear')}>Clear</button>
                  <button type="button" className="lc-opt" data-v="found" aria-pressed={v.state === 'found'} onClick={() => setState(item.key, 'found')}>Found</button>
                </div>
                {v.state && v.at && <div className="lc-date">Checked {fmtDate(v.at)}</div>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="lc-foot">
        <span>{done} of {LIEN_ITEMS.length} checked. Your title company&rsquo;s search is the final word before closing.</span>
        <span>{status === 'saving' ? 'Saving\u2026' : status === 'saved' ? 'Saved' : ''}{error && <span className="lc-err"> {error}</span>}</span>
      </div>
    </section>
  );
}

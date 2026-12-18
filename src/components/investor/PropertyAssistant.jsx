import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { buildBestMove } from './bestMoveEngine.js';
import { buildAssistantContext, compact, pickSetbacks, pickPermits } from './assistantContext.js';
import { loadRulesQuiet } from './zoningRulesClient.js';
import { computeSetbacks } from './setbacksEngine.js';
import { fetchSiteGeometry } from './parcelGeometry.js';

/* Same inputs as the Site & zoning tab, so the numbers match what she sees there. */
async function loadSetbacks({ property, siteData, countyData, plannedAddSqft }) {
  const lat = Number(property?.lat);
  const lng = Number(property?.lng);
  const zd = siteData?.zoningData || {};
  const titleCase = (t) => (t ? String(t).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : t);
  let geom = null;
  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng)) {
    try {
      geom = await fetchSiteGeometry({ lat, lng, parcelId: property?.parcel_id || null, county: property?.county || property?.parcel_county || null });
    } catch (e) { geom = null; }
  }
  const cz = geom?.countyZoning || null;
  const rules = await loadRulesQuiet({
    municipality: zd.municipality || property?.municipality || countyData?.municipality || titleCase(cz?.city) || null,
    zoningCode: zd.zoning_code || property?.zoning_code || cz?.code || null,
    subdivision: countyData?.subdivision_name || property?.subdivision_name || property?.subdivision || null
  });
  let frontIndex = null;
  try {
    const saved = property?.id ? localStorage.getItem(`setback-front:${property.id}`) : null;
    frontIndex = saved != null && saved !== '' ? Number(saved) : null;
  } catch (e) { frontIndex = null; }
  const r = computeSetbacks({
    lot: geom?.lot || null,
    buildings: geom?.buildings || [],
    neighbours: geom?.neighbours || [],
    addressPt: geom?.addressPt || null,
    streets: geom?.streets || [],
    driveways: geom?.driveways || [],
    rules: rules?.covered ? rules : null,
    lotSqftFallback: countyData?.land_sqft || property?.land_sqft || property?.lot_sqft || null,
    livingSqft: Number(property?.sqft) || null,
    options: { frontIndex, waterfront: null, corner: null, survey: {}, plannedAddSqft: Number(plannedAddSqft) || 0 }
  });
  return pickSetbacks(r, rules);
}

/*
 * "Ask about this property": a quiet right-hand panel where Claude answers
 * questions using only this property's analysis (Best move, comps, appraisal,
 * county record, flood, zoning, Deal inputs). Layout follows the approved
 * canvas board (Investor Studio — Ask about this property).
 */

const C = {
  ink: '#1B130D',
  text: '#4A413A',
  muted: '#8C7F76',
  cap: '#6B5443',
  line: '#E4DDD3',
  border: '#DCD3C7',
  soft: '#F2EEE8',
  burgundy: '#3A1418',
  onDark: '#FAF6F0'
};
const F = "'Inter Tight', 'Inter', sans-serif";

const STARTERS = [
  'Is this a good deal for me?',
  'What would you offer?',
  'What could go wrong?',
  'Can I add a bedroom here?',
  'Explain the comps',
  'Write a summary for my partner'
];

const CSS = `
.pa-dim { position: fixed; inset: 0; background: rgba(27,19,13,.28); z-index: 1200; }
.pa { position: fixed; top: 0; right: 0; bottom: 0; width: 470px; max-width: 100vw; background: #FFFFFF; border-left: 1px solid ${C.line}; z-index: 1201; display: flex; flex-direction: column; font-family: ${F}; color: ${C.ink}; }
.pa * { box-sizing: border-box; }
.pa-title { font-family: ${F} !important; font-size: 20px !important; font-weight: 200 !important; text-transform: uppercase; letter-spacing: .03em; color: ${C.ink} !important; margin: 0 !important; line-height: 1.2; }
.pa-sub { font-size: 12px !important; color: ${C.muted} !important; margin: 6px 0 0 !important; font-weight: 300; line-height: 1.45; }
.pa-link { background: none !important; border: none !important; border-bottom: 1px solid currentColor !important; border-radius: 0 !important; padding: 0 0 2px !important; font-family: ${F} !important; font-size: 10.5px !important; font-weight: 400 !important; letter-spacing: .16em !important; text-transform: uppercase !important; color: ${C.ink} !important; cursor: pointer; white-space: nowrap; }
.pa-link.muted { color: ${C.cap} !important; }
.pa-link:disabled { opacity: .45; cursor: default; }
.pa-chip { background: #FFFFFF !important; border: 1px solid ${C.border} !important; border-radius: 0 !important; padding: 7px 11px !important; font-family: ${F} !important; font-size: 12px !important; font-weight: 300 !important; letter-spacing: 0 !important; text-transform: none !important; color: ${C.ink} !important; margin: 0 6px 8px 0; cursor: pointer; }
.pa-chip:hover { border-color: ${C.ink} !important; }
.pa-chip:disabled { opacity: .5; cursor: default; }
.pa-ask { background: ${C.burgundy} !important; color: ${C.onDark} !important; border: none !important; border-radius: 0 !important; padding: 0 18px !important; font-family: ${F} !important; font-size: 10.5px !important; font-weight: 400 !important; letter-spacing: .16em !important; text-transform: uppercase !important; cursor: pointer; }
.pa-ask:hover { background: ${C.ink} !important; }
.pa-ask:disabled { opacity: .5; cursor: default; }
.pa-q { align-self: flex-end; max-width: 82%; background: ${C.soft}; padding: 11px 14px; font-size: 13.5px; font-weight: 300; line-height: 1.55; white-space: pre-wrap; }
.pa-a { font-size: 13.5px; font-weight: 300; line-height: 1.65; color: ${C.ink}; }
.pa-a p { margin: 0 0 10px !important; color: ${C.ink} !important; font-size: 13.5px !important; font-weight: 300; line-height: 1.65; white-space: pre-wrap; }
.pa-a p:last-child { margin-bottom: 0 !important; }
.pa-src { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.pa-src span { font-size: 10px; letter-spacing: .12em; text-transform: uppercase; color: ${C.cap}; border-bottom: 1px solid ${C.border}; padding-bottom: 2px; }
.pa-err { font-size: 13px; color: #8B1E2D; line-height: 1.5; }
.pa-input { flex: 1; border: none !important; outline: none; resize: none; padding: 13px 14px !important; font-family: ${F} !important; font-size: 14px !important; font-weight: 300; color: ${C.ink}; background: transparent; min-height: 46px; max-height: 140px; line-height: 1.45; border-radius: 0 !important; }
.pa-input::placeholder { color: ${C.muted}; }
.pa .pa-input:focus, .pa .pa-input:focus-visible { outline: none !important; box-shadow: none !important; }
.pa-form:focus-within { box-shadow: 0 0 0 1px ${C.ink}; }
.pa-thinking { font-size: 12.5px; color: ${C.muted}; letter-spacing: .02em; }
.pa-thinking i { display: inline-block; width: 4px; height: 4px; background: ${C.cap}; margin-left: 4px; animation: pa-dot 1.2s infinite ease-in-out; }
.pa-thinking i:nth-child(2) { animation-delay: .2s; } .pa-thinking i:nth-child(3) { animation-delay: .4s; }

.pa :focus-visible { outline: 2px solid ${C.burgundy}; outline-offset: 2px; }
.pa ::selection { background: #BDD3E2; color: ${C.ink}; }
@keyframes pa-dot { 0%, 80%, 100% { opacity: .2; } 40% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .pa-thinking i { animation: none; opacity: .6; } }
@media (max-width: 560px) { .pa { width: 100vw; border-left: none; } .pa .pa-input { font-size: 16px !important; } }
`;

/* Answers are plain text; strip any stray markdown and show list lines as their own short paragraphs. */
export function cleanAnswer(text) {
  return String(text || '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function Paragraphs({ text }) {
  const parts = cleanAnswer(text).split(/\n+/).map((s) => s.trim()).filter(Boolean);
  return parts.map((p, i) => <p key={i}>{p}</p>);
}

const storeKey = (id) => `property-assistant:${id}`;

export default function PropertyAssistant({
  open,
  onClose,
  property,
  headline,
  strategyInputs,
  profile,
  comps,
  asIsGrid,
  arvGrid,
  appraisalAsIs,
  appraisalArv,
  usedCompCount,
  market,
  isSFHA,
  floodZone,
  zoning,
  siteData,
  countyData,
  plannedAddSqft,
  onSaveNote,
  showToast
}) {
  const [turns, setTurns] = useState([]); // { role, content, sources?, error? }
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);
  const inputRef = useRef(null);
  const propertyId = property?.id;
  const [setbacks, setSetbacks] = useState(null);
  const setbacksJob = useRef(null);
  const [permits, setPermits] = useState(null);
  const permitsJob = useRef(null);

  // The city's permit history (Fort Lauderdale, Oakland Park, or an uploaded report).
  useEffect(() => {
    if (!open || !propertyId) return undefined;
    let alive = true;
    setPermits(null);
    permitsJob.current = fetch(`/api/investor/permit-lookup?property_id=${encodeURIComponent(propertyId)}`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((ctx) => { if (alive) setPermits(ctx); return ctx; })
      .catch(() => null);
    return () => { alive = false; };
  }, [open, propertyId]);

  // Measure the lot once per property while the panel is open (cached by the map loader).
  useEffect(() => {
    if (!open || !property) return undefined;
    let alive = true;
    setSetbacks(null);
    const job = loadSetbacks({ property, siteData, countyData, plannedAddSqft })
      .then((sb) => { if (alive) setSetbacks(sb); return sb; })
      .catch(() => null);
    setbacksJob.current = job;
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, propertyId, siteData?.zoningData?.zoning_code, countyData?.parcel_id, plannedAddSqft]);

  // Keep the conversation for this property while the tab is open.
  useEffect(() => {
    if (!propertyId) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storeKey(propertyId)) || '[]');
      setTurns(Array.isArray(saved) ? saved : []);
    } catch (e) { setTurns([]); }
  }, [propertyId]);
  useEffect(() => {
    if (!propertyId) return;
    try { sessionStorage.setItem(storeKey(propertyId), JSON.stringify(turns.slice(-20))); } catch (e) { /* storage full or blocked */ }
  }, [turns, propertyId]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [turns, busy]);

  const context = useMemo(() => {
    if (!open) return null;
    let bestMove = null;
    try {
      bestMove = buildBestMove({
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
      });
    } catch (e) { bestMove = null; }
    return buildAssistantContext({
      property,
      headline,
      bestMove,
      comps,
      asIsGrid,
      arvGrid,
      market,
      flood: { zone: floodZone, isSFHA },
      zoning,
      setbacks,
      permits,
      strategyInputs,
      profile
    });
  }, [open, setbacks, permits, property, headline, strategyInputs, profile, comps, asIsGrid, arvGrid, appraisalAsIs, appraisalArv, usedCompCount, market, isSFHA, floodZone, zoning]);

  const ask = async (questionText) => {
    const question = String(questionText ?? draft).trim();
    if (!question || busy || !context) return;
    const history = turns.filter((t) => !t.error).map((t) => ({ role: t.role, content: t.content }));
    setTurns((prev) => [...prev, { role: 'user', content: question }]);
    setDraft('');
    setBusy(true);
    let sheet = context.sheet;
    if (!setbacks && setbacksJob.current) {
      // Wait briefly for the lot measurement so "can I build" questions get it.
      const sb = await Promise.race([setbacksJob.current, new Promise((r) => setTimeout(() => r(null), 8000))]);
      const packed = sb ? compact(sb) : null;
      if (packed) sheet = { ...sheet, setbacks: packed };
    }
    if (!permits && permitsJob.current) {
      const ctx = await Promise.race([permitsJob.current, new Promise((r) => setTimeout(() => r(null), 12000))]);
      const packed = ctx ? compact(pickPermits(ctx)) : null;
      if (packed) sheet = { ...sheet, permits: packed };
    }
    try {
      const res = await fetch('/api/investor/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ question, sheet, history })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'The assistant could not answer just now.');
      setTurns((prev) => [...prev, { role: 'assistant', content: data.answer, sources: data.sources || [] }]);
    } catch (e) {
      setTurns((prev) => [...prev, { role: 'assistant', content: e.message || 'Something went wrong.', error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const copy = async (textToCopy) => {
    try { await navigator.clipboard.writeText(textToCopy); showToast?.('Answer copied'); } catch (e) { showToast?.('Could not copy'); }
  };

  const save = async (turn, question) => {
    if (!onSaveNote) return;
    const date = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const note = `Assistant · ${date}${question ? `\nQ: ${question}` : ''}\n${cleanAnswer(turn.content)}`;
    const ok = await onSaveNote(note);
    showToast?.(ok === false ? 'Could not save to notes' : 'Saved to property notes');
  };

  const clear = () => {
    setTurns([]);
    try { sessionStorage.removeItem(storeKey(propertyId)); } catch (e) { /* ignore */ }
  };

  if (!open || typeof document === 'undefined') return null;

  const address = property?.address || 'this property';
  const usedStarters = new Set(turns.filter((t) => t.role === 'user').map((t) => t.content));
  const nextStarters = STARTERS.filter((s) => !usedStarters.has(s)).slice(0, turns.length ? 3 : 6);

  // Rendered on <body> so the page's own button styles (header actions, drawing sheet) can't reach it.
  return createPortal(
    <div className="pa-root">
      <style>{CSS}</style>
      <div className="pa-dim" onClick={onClose} aria-hidden="true" />
      <aside className="pa" role="dialog" aria-modal="true" aria-label="Ask about this property">
        <div style={{ padding: '22px 24px 16px', borderBottom: `1px solid ${C.line}`, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
          <div>
            <h2 className="pa-title">Ask about this property</h2>
            <p className="pa-sub">Answers from this property&rsquo;s analysis, comps, county record and setbacks.</p>
          </div>
          <div style={{ display: 'flex', gap: '16px', flexShrink: 0, paddingTop: '4px' }}>
            {turns.length > 0 && <button type="button" className="pa-link muted" onClick={clear} disabled={busy}>Clear</button>}
            <button type="button" className="pa-link" onClick={onClose}>Close</button>
          </div>
        </div>

        <div ref={scrollRef} style={{ flex: 1, overflowY: 'auto', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
          {turns.length === 0 && (
            <div className="pa-a" style={{ color: C.text }}>
              <div style={{ fontSize: "13.5px", lineHeight: 1.65, color: C.text }}>
                Ask anything about {address}: whether it fits you, what to offer, what could go wrong, what you could build. Answers use only what your Studio has for this property, and name the sections they come from.
              </div>
            </div>
          )}
          {turns.map((t, i) => {
            if (t.role === 'user') return <div key={i} className="pa-q">{t.content}</div>;
            if (t.error) return <div key={i} className="pa-err">{t.content}</div>;
            const question = turns[i - 1]?.role === 'user' ? turns[i - 1].content : '';
            return (
              <div key={i} className="pa-a">
                <Paragraphs text={t.content} />
                {t.sources?.length > 0 && (
                  <div className="pa-src">{t.sources.map((s) => <span key={s.key}>{s.label}</span>)}</div>
                )}
                <div style={{ display: 'flex', gap: '18px', marginTop: '14px' }}>
                  <button type="button" className="pa-link muted" onClick={() => copy(cleanAnswer(t.content))}>Copy</button>
                  {onSaveNote && <button type="button" className="pa-link muted" onClick={() => save(t, question)}>Save to notes</button>}
                </div>
              </div>
            );
          })}
          {busy && <div className="pa-thinking">Reading this property&rsquo;s analysis<i /><i /><i /></div>}
        </div>

        <div style={{ padding: '14px 24px 20px', borderTop: `1px solid ${C.line}` }}>
          {nextStarters.length > 0 && (
            <div style={{ marginBottom: '6px', display: 'flex', flexWrap: 'wrap' }}>
              {nextStarters.map((s) => (
                <button key={s} type="button" className="pa-chip" disabled={busy} onClick={() => ask(s)}>{s}</button>
              ))}
            </div>
          )}
          <form
            className="pa-form"
            onSubmit={(e) => { e.preventDefault(); ask(); }}
            style={{ display: 'flex', border: `1px solid ${C.ink}`, alignItems: 'stretch' }}
          >
            <textarea
              ref={inputRef}
              className="pa-input"
              rows={1}
              value={draft}
              maxLength={1200}
              placeholder={typeof window !== 'undefined' && window.innerWidth < 560 ? 'Ask a question\u2026' : `Ask anything about ${address}\u2026`}
              aria-label="Your question"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } }}
            />
            <button type="submit" className="pa-ask" disabled={busy || !draft.trim()}>Ask</button>
          </form>
          <div style={{ fontSize: '11px', color: C.muted, marginTop: '8px', lineHeight: 1.45 }}>
            Uses only this property&rsquo;s data in your Studio. Estimates for analysis, not financial advice.
          </div>
        </div>
      </aside>
    </div>,
    document.body
  );
}

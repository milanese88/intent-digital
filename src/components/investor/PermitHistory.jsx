import React, { useEffect, useRef, useState } from 'react';
import { WORK_LABELS } from './permitEngine.js';

/*
 * Permit history (Due diligence tab). Live records from the city's permit portal
 * (Fort Lauderdale · LauderBuild, Oakland Park · EnerGov) plus any uploaded
 * permit report. Layout follows the approved canvas board (Investor Studio — Permit history).
 */

const C = {
  ink: '#1B130D', text: '#4A413A', muted: '#8C7F76', cap: '#6B5443', line: '#E4DDD3', soft: '#EFE9E1',
  border: '#DCD3C7', burgundy: '#3A1418', bad: '#8B1E2D', good: '#3F5A3A', onDark: '#FAF6F0'
};
const F = "'Inter Tight', 'Inter', sans-serif";

const CSS = `
.ph { font-family: ${F}; color: ${C.ink}; background: #fff; border: 1px solid ${C.line}; padding: 30px 32px 24px; margin-top: 22px; }
.ph * { box-sizing: border-box; }
.ph-title { font-family: ${F} !important; font-size: 24px !important; font-weight: 200 !important; text-transform: uppercase; letter-spacing: .03em; color: ${C.ink} !important; margin: 0 !important; line-height: 1.2; }
.ph-sub { font-size: 12.5px !important; color: ${C.muted} !important; margin: 7px 0 0 !important; font-weight: 300; line-height: 1.5; }
.ph-cap { font-size: 10px; letter-spacing: .16em; text-transform: uppercase; color: ${C.cap}; }
:is(#portal-root, .ph-root) .ph .ph-link.ph-link { background: none !important; border: none !important; border-bottom: 1px solid currentColor !important; border-radius: 0 !important; padding: 0 0 2px !important; min-height: 0 !important; font-family: ${F} !important; font-size: 10.5px !important; font-weight: 400 !important; letter-spacing: .16em !important; text-transform: uppercase !important; color: ${C.ink} !important; cursor: pointer; text-decoration: none !important; white-space: nowrap; display: inline-block; line-height: 1.4; }
:is(#portal-root, .ph-root) .ph .ph-link.ph-link:disabled { opacity: .45; cursor: default; }
:is(#portal-root, .ph-root) .ph .ph-btn.ph-btn { background: ${C.burgundy} !important; color: ${C.onDark} !important; border: none !important; border-radius: 0 !important; height: 40px; padding: 0 20px !important; font-family: ${F} !important; font-size: 10.5px !important; font-weight: 400 !important; letter-spacing: .16em !important; text-transform: uppercase !important; cursor: pointer; }
:is(#portal-root, .ph-root) .ph .ph-btn.ph-btn:hover { background: ${C.ink} !important; }
:is(#portal-root, .ph-root) .ph .ph-btn.ph-btn:disabled { opacity: .5; cursor: default; }
.ph-kpis { display: grid; grid-template-columns: repeat(5, 1fr); margin-top: 24px; border-top: 1px solid ${C.line}; border-bottom: 1px solid ${C.line}; }
.ph-kpis > div { padding: 16px 16px 16px 0; }
.ph-kpis > div + div { border-left: 1px solid ${C.soft}; padding-left: 16px; }
.ph-big { font-size: 26px; font-weight: 300; margin-top: 8px; line-height: 1.1; }
.ph-small { font-size: 12px; color: ${C.muted}; margin-top: 4px; }
.ph-flag { display: flex; gap: 12px; align-items: baseline; font-size: 13.5px; font-weight: 300; line-height: 1.6; margin-top: 14px; color: ${C.ink}; }
.ph-flag i { width: 7px; height: 7px; flex-shrink: 0; transform: translateY(-1px); }
.ph-row { display: grid; grid-template-columns: 84px 1fr 2.1fr 110px 160px; gap: 16px; padding: 14px 0; border-top: 1px solid ${C.soft}; align-items: baseline; font-size: 13.5px; font-weight: 300; }
.ph .ph-row .ph-num, .ph .ph-row .ph-num a { font-family: ${F} !important; font-style: normal !important; font-size: 11.5px !important; color: ${C.muted}; letter-spacing: .02em; word-break: break-all; }
.ph .ph-row .ph-num a { color: ${C.muted}; text-decoration: none; border-bottom: 1px solid ${C.border}; }
.ph-st { font-size: 10px; letter-spacing: .14em; text-transform: uppercase; }
.ph-foot { margin-top: 18px; padding-top: 14px; border-top: 1px solid ${C.line}; display: flex; justify-content: space-between; gap: 16px; font-size: 11.5px; color: ${C.muted}; flex-wrap: wrap; }
.ph-up { margin-top: 22px; border: 1px dashed ${C.border}; padding: 20px 22px; }
.ph-up textarea { width: 100%; min-height: 120px; border: 1px solid ${C.border}; border-radius: 0; padding: 12px; font-family: ${F}; font-size: 13px; font-weight: 300; color: ${C.ink}; resize: vertical; margin-top: 12px; background: #fff; }
.ph-err { color: ${C.bad}; font-size: 13px; margin-top: 10px; line-height: 1.5; }
.ph-muted { font-size: 13.5px; font-weight: 300; color: ${C.text}; line-height: 1.6; }
@media (max-width: 860px) {
  .ph { padding: 22px 18px; }
  .ph-kpis { grid-template-columns: 1fr 1fr; }
  .ph-kpis > div { border-left: none !important; padding: 14px 10px 4px 0 !important; }
  .ph-head { display: none !important; }
  .ph-row { grid-template-columns: 72px 1fr; gap: 4px 12px; }
  .ph-row > div:nth-child(3) { grid-column: 2; }
  .ph-row > div:nth-child(4), .ph-row > div:nth-child(5) { grid-column: 2; }
}
`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = (iso) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : '—');
const timeOf = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date().toDateString() === d.toDateString();
  const t = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return today ? `today, ${t}` : `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${t}`;
};
const statusTone = (k) => (k === 'closed' ? C.good : k === 'void' ? C.muted : C.bad);
const statusText = (p) => p.status || (p.kind === 'closed' ? 'Complete' : p.kind);
/* City records are in capitals: sentence case, keep trade abbreviations, drop filing codes like ~NOC. */
const KEEP = { 'a/c': 'A/C', ac: 'A/C', hvac: 'HVAC', kw: 'kW', sf: 'sf', 's.f.': 'sf', ne: 'NE', nw: 'NW', se: 'SE', sw: 'SW', fpl: 'FPL', pv: 'PV' };
const cap = (str) => {
  if (!str) return str;
  const t = String(str).replace(/[~;,]?\s*\bnoc\b\.?/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const out = t.replace(/[a-z/.]+/g, (w) => KEEP[w] || w);
  return out.charAt(0).toUpperCase() + out.slice(1);
};

function toBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('Could not read that file.'));
    r.readAsDataURL(file);
  });
}

export default function PermitHistory({ property, isActive = true, showToast }) {
  const id = property?.id;
  const [data, setData] = useState(null);
  const [state, setState] = useState('idle'); // idle | loading | ready | error
  const [error, setError] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [pasted, setPasted] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileRef = useRef(null);
  const loadedFor = useRef(null);
  // Cities without a known portal: the saved link, or Claude finds it the first time.
  const [portal, setPortal] = useState({ status: 'idle', portal: null, reason: null });

  const load = async (refresh = false) => {
    if (!id) return;
    setState('loading');
    setError('');
    try {
      const res = await fetch(`/api/investor/permit-lookup?property_id=${encodeURIComponent(id)}${refresh ? '&refresh=1' : ''}`, { credentials: 'same-origin' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Permits could not be loaded.');
      setData(json);
      setState('ready');
    } catch (e) {
      setError(e.message);
      setState('error');
    }
  };

  useEffect(() => {
    if (!isActive || !id || loadedFor.current === id) return;
    loadedFor.current = id;
    setData(null);
    setShowUpload(false);
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isActive]);

  const upload = async (file) => {
    setUploading(true);
    setUploadError('');
    try {
      const body = { property_id: id };
      if (file) {
        body.fileBase64 = await toBase64(file);
        body.filename = file.name;
      } else {
        body.text = pasted;
      }
      const res = await fetch('/api/investor/permit-lookup', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'The report could not be read.');
      setData(json);
      setState('ready');
      setShowUpload(false);
      setPasted('');
      showToast?.(`${json.saved} permit${json.saved === 1 ? '' : 's'} saved from the report${json.skipped ? ` (${json.skipped} without a date skipped)` : ''}`);
    } catch (e) {
      setUploadError(e.message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  if (!id) return null;
  const s = data?.summary || null;
  const permits = data?.permits || [];
  const codeCases = data?.codeCases || [];
  const sourceLine = data
    ? [
      data.connected ? `${data.city} \u00b7 ${data.sourceName}` : data.city || null,
      property?.parcel_id ? `folio ${property.parcel_id}` : null,
      data.connected && data.checkedAt ? `checked ${timeOf(data.checkedAt)}` : null,
      data.report ? `report uploaded ${timeOf(data.report.uploadedAt) || ''}`.trim() : null
    ].filter(Boolean).join(' \u00b7 ')
    : 'Looking up the city\u2019s permit records\u2026';

  const ordered = [...permits.filter((p) => p.kind === 'open' || p.kind === 'expired'), ...permits.filter((p) => !(p.kind === 'open' || p.kind === 'expired'))];
  const kpis = s ? [
    ['Open permits', String(s.openCount + s.expiredCount), s.openCount + s.expiredCount ? `${s.expiredCount ? `${s.expiredCount} expired` : ''}${s.expiredCount && s.openCount ? ' \u00b7 ' : ''}${s.openCount ? `${s.openCount} open` : ''}` : 'none open or expired', s.openCount + s.expiredCount > 0],
    ['Roof', s.roof ? String(s.roof.year) : '—', s.roof ? [s.roof.material, `${s.roof.age} years`].filter(Boolean).join(' \u00b7 ') : 'no permit on record', s.flags.some((f) => f.key === 'roof_age' && f.tone === 'bad')],
    ['A/C', s.hvac ? String(s.hvac.year) : '—', s.hvac ? `${s.hvac.age} years` : 'no permit on record'],
    ['Windows', s.windows ? String(s.windows.year) : '—', s.windows ? (s.windows.impact ? 'impact' : `${s.windows.age} years`) : 'no permit on record'],
    ['Last permit', s.last ? monthYear(s.last.date) : '—', `${s.count} on record`]
  ] : [];

  const notConnected = data && !data.connected && !data.supported && !data.lookupError;
  const needsPortal = Boolean(notConnected && !data.searchUrl && data.city);
  useEffect(() => {
    if (!needsPortal) return undefined;
    let alive = true;
    const county = property?.parcel_county || property?.county || '';
    const qs = new URLSearchParams({ city: data.city, county });
    (async () => {
      try {
        setPortal({ status: 'checking', portal: null, reason: null });
        let r = await fetch(`/api/investor/permit-portal?${qs}`, { credentials: 'same-origin' }).then((x) => x.json());
        if (!alive) return;
        if (r.status === 'none') {
          setPortal({ status: 'finding', portal: null, reason: null });
          const res = await fetch('/api/investor/permit-portal', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ city: data.city, county }) });
          r = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(r.error || 'Couldn\u2019t look up the portal.');
        }
        if (alive) setPortal({ status: r.portal ? 'ok' : 'not_found', portal: r.portal || null, reason: r.reason || null });
      } catch (e) {
        if (alive) setPortal({ status: 'error', portal: null, reason: e.message });
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsPortal, data?.city]);
  const portalUrl = data?.searchUrl || portal.portal?.searchUrl || null;
  const uploadPanel = (
    <div className="ph-up">
      <div className="ph-cap">{data?.report ? 'Replace the permit report' : 'Add the permit report'}</div>
      <div className="ph-muted" style={{ marginTop: '8px' }}>
        Download or print the permit history from the city&rsquo;s portal, then choose the file (PDF, CSV or text) or paste the text. Claude reads it into this timeline; names and contacts are left out.
      </div>
      <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste the permit report text here" aria-label="Permit report text" />
      <div style={{ display: 'flex', gap: '18px', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap' }}>
        <button type="button" className="ph-btn" disabled={uploading || pasted.trim().length < 20} onClick={() => upload(null)}>{uploading ? 'Reading\u2026' : 'Read pasted report'}</button>
        <button type="button" className="ph-link" disabled={uploading} onClick={() => fileRef.current?.click()}>Choose a file</button>
        <input ref={fileRef} type="file" accept=".pdf,.csv,.txt,application/pdf,text/csv,text/plain" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
        <button type="button" className="ph-link" disabled={uploading} onClick={() => { setShowUpload(false); setUploadError(''); }} style={{ color: `${C.cap}` }}>Cancel</button>
      </div>
      {uploadError && <div className="ph-err">{uploadError}</div>}
    </div>
  );

  return (
    <section className="ph" aria-labelledby="ph-title">
      <style>{CSS}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '20px', flexWrap: 'wrap' }}>
        <div>
          <h3 id="ph-title" className="ph-title">Permit history</h3>
          <p className="ph-sub">{sourceLine}</p>
        </div>
        <div style={{ display: 'flex', gap: '22px', paddingTop: '6px', flexWrap: 'wrap' }}>
          {data?.connected && <button type="button" className="ph-link" disabled={state === 'loading'} onClick={() => load(true)}>Refresh</button>}
          {data?.searchUrl && <a className="ph-link" href={data.searchUrl} target="_blank" rel="noopener noreferrer">Open in {data.sourceName || 'city portal'}</a>}
          {(data?.extraLinks || []).map((l) => <a key={l.url} className="ph-link" href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>)}
          {data && !showUpload && (data.connected || s) && <button type="button" className="ph-link" onClick={() => setShowUpload(true)}>{data.report ? 'Replace report' : 'Upload report'}</button>}
        </div>
      </div>

      {state === 'loading' && !data && <div className="ph-muted" style={{ marginTop: '22px' }}>Checking the city&rsquo;s permit records. This can take a few seconds.</div>}

      {data?.lookupError && (
        <div className="ph-up" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
          <div style={{ maxWidth: '64ch' }}>
            <div className="ph-muted">{data.sourceName || `The ${data.city || 'city'} permit portal`} didn&rsquo;t answer this time. Try Refresh in a minute, open it directly{property?.parcel_id ? ` and search parcel ${property.parcel_id}` : ''}, or upload the permit report.</div>
            <div className="ph-small" style={{ marginTop: '6px' }}>Details: {data.lookupError}</div>
          </div>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
            <button type="button" className="ph-link" disabled={state === 'loading'} onClick={() => load(true)}>{state === 'loading' ? 'Checking\u2026' : 'Refresh'}</button>
            {!showUpload && <button type="button" className="ph-btn" onClick={() => setShowUpload(true)}>Upload permit report</button>}
          </div>
        </div>
      )}
      {state === 'error' && <div className="ph-err">{error}</div>}

      {s && (
        <>
          <div className="ph-kpis">
            {kpis.map(([label, big, small, bad]) => (
              <div key={label}>
                <div className="ph-cap">{label}</div>
                <div className="ph-big" style={bad ? { color: C.bad } : undefined}>{big}</div>
                <div className="ph-small">{small}</div>
              </div>
            ))}
          </div>
          {s.flags.map((f) => (
            <div key={f.key} className="ph-flag"><i style={{ background: f.tone === 'bad' ? C.bad : C.burgundy }} /><span>{f.text}</span></div>
          ))}
          {permits.length > 0 ? (
            <div style={{ marginTop: '24px' }}>
              <div className="ph-row ph-head" style={{ borderTop: 'none', paddingTop: 0 }}>
                <div className="ph-cap">Date</div><div className="ph-cap">Work</div><div className="ph-cap">Description</div><div className="ph-cap">Status</div><div className="ph-cap">Permit</div>
              </div>
              {ordered.map((p, i) => (
                <div key={`${p.number}-${i}`} className="ph-row">
                  <div>{monthYear(p.date)}</div>
                  <div style={{ fontWeight: 400 }}>{WORK_LABELS[p.work] || 'Other'}</div>
                  <div>{cap(p.description) || p.type}</div>
                  <div className="ph-st" style={{ color: statusTone(p.kind) }}>{statusText(p)}</div>
                  <div className="ph-num">{p.url ? <a href={p.url} target="_blank" rel="noopener noreferrer">{p.number}</a> : p.number}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="ph-muted" style={{ marginTop: '20px' }}>No permits on record for this folio.</div>
          )}
          {codeCases.length > 0 && (
            <div style={{ marginTop: '26px' }}>
              <div className="ph-cap" style={{ marginBottom: '6px' }}>Code cases</div>
              {codeCases.map((c, i) => (
                <div key={`${c.number}-${i}`} className="ph-row">
                  <div>{monthYear(c.date)}</div>
                  <div style={{ fontWeight: 400 }}>{c.type || 'Code case'}</div>
                  <div>{cap(c.description)}</div>
                  <div className="ph-st" style={{ color: c.kind === 'closed' ? C.good : C.bad }}>{statusText(c)}</div>
                  <div className="ph-num">{c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer">{c.number}</a> : c.number}</div>
                </div>
              ))}
            </div>
          )}
          <div className="ph-foot">
            <span>Public permit records{data.connected ? ' from the city' : ' from the uploaded report'}. Work done without a permit won&rsquo;t show here.{data.partial ? ' Showing the newest records only.' : ''}</span>
            {data.connected && data.codeCasesChecked && <span>{codeCases.length ? `Code cases: ${codeCases.length} on record` : 'Code cases: none found'}</span>}
          </div>
        </>
      )}

      {notConnected && !s && !showUpload && (
        <div className="ph-up" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '24px', flexWrap: 'wrap' }}>
          <div className="ph-muted" style={{ maxWidth: '62ch' }}>
            {data.searchUrl
              ? `${data.city || 'This city'}\u2019s permit portal can\u2019t be read automatically (it blocks automated searches). Search it`
              : portal.status === 'checking' || portal.status === 'finding'
                ? `Finding ${data.city || 'the city'}\u2019s permit search\u2026 the first time takes under a minute; after that it\u2019s saved for every property in this city.`
                : portal.portal
                  ? `${data.city}\u2019s permits aren\u2019t read automatically. Search them on ${portal.portal.kind === 'department' ? 'the building department\u2019s page' : 'the city\u2019s portal'}`
                  : `${data.city ? `${data.city}\u2019s` : 'This city\u2019s'} permits aren\u2019t connected. Search the city\u2019s permit portal`}
            {portal.status === 'checking' || portal.status === 'finding' ? '' : `${property?.parcel_id ? ` with folio ${property.parcel_id}` : ''}, then upload or paste the permit report and Claude turns it into this timeline.`}
            {portal.portal?.note && !data.searchUrl ? ` ${portal.portal.note}` : ''}
            {portal.portal && !data.searchUrl ? <span className="ph-muted" style={{ display: 'block', marginTop: '6px', fontSize: '11.5px' }}>Link found by Claude from the city&rsquo;s website.</span> : null}
          </div>
          <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
            {portalUrl && <a className="ph-link" href={portalUrl} target="_blank" rel="noopener noreferrer">Search {data.city}&rsquo;s permits</a>}
            <button type="button" className="ph-btn" onClick={() => setShowUpload(true)}>Upload permit report</button>
          </div>
        </div>
      )}

      {showUpload && uploadPanel}
    </section>
  );
}

import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useZoningRules } from './zoningRulesClient.js';
import { computeSetbacks, unprojector } from './setbacksEngine.js';
import SitePlanSheet from './SitePlanSheet.jsx';

// The 3D view (three.js) loads only when its tab is opened.
const Massing3D = lazy(() => import('./Massing3D.jsx'));
import { fetchSiteGeometry, aerialFor, countyAerialUrl, IMAGERY_CREDIT } from './parcelGeometry.js';

/*
 * Setbacks & buildable area (top of Site & zoning).
 * Lot lines + house outline from public maps, our own rules library for the city's code,
 * the zone you're allowed to build in, today's distances, and whether the planned addition fits.
 */

const C = { ink: '#1B130D', text: '#4A413A', muted: '#8C7F76', cap: '#6B5443', line: '#E4DDD3', soft: '#EFE9E1', cream: '#FAF6F0', burgundy: '#3A1418', brown: '#3A2A1E', blue: '#BDD3E2', blueLine: '#5E7F99', good: '#3F5A3A', warn: '#8A5A1F', bad: '#8B1E2D' };
const F = "'Inter Tight', 'Inter', sans-serif";
const ft = (v) => (v == null || Number.isNaN(Number(v)) ? '—' : `${Math.round(Number(v) * 10) / 10} ft`);
const sf = (v) => (v == null ? '—' : `${Math.round(v).toLocaleString('en-US')} sf`);
const pct = (v) => (v == null ? '—' : `${Math.round(v * 1000) / 10}%`);

const CSS = `
.sbk { font-family: ${F}; color: ${C.ink}; font-variant-numeric: tabular-nums; }
.sbk-cap { font-size: 10.5px; font-weight: 300; letter-spacing: .16em; text-transform: uppercase; color: ${C.cap}; }
.sbk-h { margin: 0; font-weight: 200; text-transform: uppercase; letter-spacing: .02em; }
.sbk-link { background: none !important; border: none !important; border-bottom: 1px solid currentColor !important; padding: 0 0 3px !important; font-family: ${F}; font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; color: ${C.ink}; cursor: pointer; white-space: nowrap; text-decoration: none; }
.sbk-kpis { display: grid; grid-template-columns: 1.6fr 1fr 0.8fr 0.8fr; border-top: 1px solid ${C.line}; border-bottom: 1px solid ${C.line}; }
.sbk-kpis > div { padding: 14px 16px 14px 0; }
.sbk-kpis > div + div { padding-left: 16px; border-left: 1px solid ${C.soft}; }
.sbk-grid { display: grid; grid-template-columns: minmax(300px, 440px) 1fr; gap: 44px; align-items: start; }
.sbk-row { display: grid; grid-template-columns: 1.15fr .9fr .9fr .7fr .9fr 1.6fr; gap: 12px; padding: 11px 0; border-top: 1px solid ${C.line}; font-size: 13.5px; font-weight: 300; align-items: baseline; }
.sbk input { width: 100%; box-sizing: border-box; height: 38px; border: 1px solid #DCD3C7; background: #fff; padding: 0 10px; font-family: ${F}; font-size: 14px; color: ${C.ink}; border-radius: 0; }
.sbk-seg { display: inline-flex; border: 1px solid #DCD3C7; }
.sbk-seg button { white-space: nowrap; background: transparent !important; border: none !important; height: 32px; padding: 0 12px !important; font-family: ${F}; font-size: 12px; color: ${C.muted}; cursor: pointer; }
.sbk-seg button[aria-pressed="true"] { background: ${C.ink} !important; color: ${C.cream} !important; }
@media (max-width: 900px) {
  .sbk-kpis { grid-template-columns: 1fr 1fr; }
  .sbk-kpis > div + div { border-left: none; padding-left: 0; }
  .sbk-grid { grid-template-columns: 1fr; gap: 28px; }
  .sbk-row { grid-template-columns: 1fr 1fr 1fr; }
  .sbk-row > :nth-child(n+4) { grid-column: span 1; }
  .sbk-row > :last-child { grid-column: 1 / -1; }
  .sbk-head { display: none !important; }
  .sbk-big { font-size: 21px !important; }
  .sbk-kpis > div:first-child { grid-column: 1 / -1; }
}
`;

const STATUS = {
  room: { label: 'Room', color: C.good },
  ok: { label: 'OK', color: C.cap },
  short: { label: 'Closer than code', color: C.bad },
  unknown: { label: '—', color: C.muted },
  info: { label: '', color: C.muted }
};

function LotDrawing({ r, labels = true }) {
  const d = r.drawing;
  if (!d) return null;
  const { lotRect } = d;
  const W = 440; const H = 560; const pad = 46;
  const lotW = lotRect.rMax - lotRect.rMin; const lotD = lotRect.vMax - lotRect.vMin;
  const s = Math.min((W - pad * 2) / lotW, (H - pad * 2 - 28) / lotD);
  const ox = (W - lotW * s) / 2; const oy = pad;
  // street at the bottom: v = 0 at the bottom edge
  const X = (rr) => ox + (rr - lotRect.rMin) * s;
  const Y = (vv) => oy + (lotRect.vMax - vv) * s;
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.r).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ') + ' Z';
  const env = r.envelope;
  const hr = d.houseRect;
  const m = r.measured || {};
  const req = r.required || {};
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: `${W}px`, display: 'block' }} role="img" aria-label="Lot plan with setbacks and the house">
      <defs>
        <pattern id="sbk-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke={C.burgundy} strokeWidth="1" opacity=".35" />
        </pattern>
      </defs>
      <path d={path(d.lot)} fill="#FFFFFF" stroke={C.ink} strokeWidth="1.2" />
      {env && env.valid && (
        <rect x={X(env.rMin)} y={Y(env.vMax)} width={(env.rMax - env.rMin) * s} height={(env.vMax - env.vMin) * s} fill={C.blue} fillOpacity=".35" stroke={C.blueLine} strokeDasharray="5 4" />
      )}
      {env && env.valid && hr && r.room?.behind > 0 && (
        <rect x={X(env.rMin)} y={Y(env.vMax)} width={(env.rMax - env.rMin) * s} height={r.room.behindDepth * s} fill="url(#sbk-hatch)" />
      )}
      <clipPath id="sbk-lotclip"><path d={path(d.lot)} /></clipPath>
      {(d.driveways || []).map((line, i) => (line.length > 3 && Math.hypot(line[0].r - line[line.length - 1].r, line[0].v - line[line.length - 1].v) < 1 ? (
        <path key={`dw${i}`} clipPath="url(#sbk-lotclip)" d={path(line)} fill="#CFC6BA" />
      ) : (
        <polyline key={`dw${i}`} clipPath="url(#sbk-lotclip)" points={line.map((p) => `${X(p.r).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ')} fill="none" stroke="#CFC6BA" strokeWidth={Math.max(6, 10 * s)} strokeLinejoin="round" strokeLinecap="round" />
      )))}
      {d.accessory.map((a, i) => <path key={i} d={path(a)} fill="#8C7F76" fillOpacity=".55" />)}
      {d.house && <path d={path(d.house)} fill={C.brown} />}
      {hr && (
        <text x={X((hr.rMin + hr.rMax) / 2)} y={Y((hr.vMin + hr.vMax) / 2) + 4} fill={C.cream} fontSize="10.5" letterSpacing="1.4" textAnchor="middle">HOUSE {Math.round(r.houseFootprintSqft || 0).toLocaleString('en-US')} SF</text>
      )}
      {r.room?.behind > 0 && env?.valid && (
        <text x={X((env.rMin + env.rMax) / 2)} y={Y(env.vMax) + (r.room.behindDepth * s) / 2 + 4} fill={C.burgundy} fontSize="10.5" letterSpacing="1.4" textAnchor="middle">ROOM BEHIND ≈ {Math.round(r.room.behind).toLocaleString('en-US')} SF</text>
      )}
      {/* street */}
      <rect x={X(lotRect.rMin)} y={Y(lotRect.vMin) + 6} width={lotW * s} height="22" fill={C.soft} />
      <text x={X((lotRect.rMin + lotRect.rMax) / 2)} y={Y(lotRect.vMin) + 21} fill={C.cap} fontSize="10" letterSpacing="2" textAnchor="middle">STREET</text>
      {r.waterfront && <text x={X((lotRect.rMin + lotRect.rMax) / 2)} y={Y(lotRect.vMax) - 8} fill={C.blueLine} fontSize="10" letterSpacing="2" textAnchor="middle">WATER</text>}
      {labels && hr && (
        <g fontSize="10" fill={C.burgundy}>
          <line x1={X((hr.rMin + hr.rMax) / 2)} y1={Y(lotRect.vMin)} x2={X((hr.rMin + hr.rMax) / 2)} y2={Y(hr.vMin)} stroke={C.burgundy} strokeDasharray="2 3" />
          <text x={X((hr.rMin + hr.rMax) / 2) + 5} y={(Y(lotRect.vMin) + Y(hr.vMin)) / 2 + 3}>{ft(m.front)}</text>
          <line x1={X((hr.rMin + hr.rMax) / 2)} y1={Y(hr.vMax)} x2={X((hr.rMin + hr.rMax) / 2)} y2={Y(lotRect.vMax)} stroke={C.burgundy} strokeDasharray="2 3" />
          <text x={X((hr.rMin + hr.rMax) / 2) + 5} y={Y(lotRect.vMax) + 14}>{ft(m.rear)}</text>
          <text x={X(lotRect.rMin) + 3} y={Y(hr.vMin) + 14}>{ft(m.left)}</text>
          <text x={X(lotRect.rMax) - 3} y={Y(hr.vMin) + 14} textAnchor="end">{ft(m.right)}</text>
        </g>
      )}
      {labels && req.front != null && (
        <g fontSize="10" fill={C.blueLine}>
          <text x={X(lotRect.rMax) + 4} y={Y(req.front / 2) + 3}>{req.front} ft</text>
          <text x={X(lotRect.rMax) + 4} y={Y(lotRect.vMax - req.rear / 2) + 3}>{req.rear} ft</text>
        </g>
      )}
      <text x={X((lotRect.rMin + lotRect.rMax) / 2)} y={oy - 26} fill={C.cap} fontSize="10" letterSpacing="1.5" textAnchor="middle">{Math.round(lotW)} FT</text>
      <text x={ox - 14} y={Y((lotRect.vMin + lotRect.vMax) / 2)} fill={C.cap} fontSize="10" letterSpacing="1.5" textAnchor="middle" transform={`rotate(-90 ${ox - 14} ${Y((lotRect.vMin + lotRect.vMax) / 2)})`}>{Math.round(lotD)} FT</text>
    </svg>
  );
}

function AerialDrawing({ geom, r }) {
  const [zoom, setZoom] = useState(20);
  const view = useMemo(() => (geom?.lotLL ? aerialFor(geom.lotLL, { zoom }) : null), [geom, zoom]);
  const [errors, setErrors] = useState(0);
  // If the sharpest tiles aren't there, step down one zoom level (once per level)
  const onTileError = () => setErrors((n) => {
    const next = n + 1;
    if (view && next >= Math.ceil(view.tiles.length / 2) && zoom > 18) { setZoom((z) => z - 1); return 0; }
    return next;
  });
  const [countyFailed, setCountyFailed] = useState(false);
  const countyUrl = geom?.countyAerial?.exportUrl && view?.merc && !countyFailed ? countyAerialUrl(geom.countyAerial.exportUrl, view.merc) : null;
  const failed = !countyUrl && zoom <= 18 && view && errors >= view.tiles.length;
  if (!view) return null;
  const unproj = unprojector(geom.origin.lat, geom.origin.lng);
  const toPx = (ptFt) => view.place(unproj(ptFt));
  const poly = (ringFt) => ringFt.map(toPx).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const lotPts = geom.lotLL.map(view.place).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  // Envelope corners: from the street-aligned frame back to feet, then to pixels
  let envPts = null;
  if (r.envelope?.valid && r.frame) {
    const { o, n, rdir } = r.frame;
    const back = (rr, vv) => ({ x: o.x + rr * rdir.x + vv * n.x, y: o.y + rr * rdir.y + vv * n.y });
    const e = r.envelope;
    envPts = [back(e.rMin, e.vMin), back(e.rMax, e.vMin), back(e.rMax, e.vMax), back(e.rMin, e.vMax)];
  }
  const buildingsOnLot = (geom.buildings || []).filter((b) => b.length >= 3);
  return (
    <div>
      {failed ? (
        <p style={{ fontSize: '13px', fontWeight: 300, color: C.text }}>The aerial image didn&rsquo;t load. The plan view still shows the measurements.</p>
      ) : (
        <svg viewBox={`0 0 ${view.width} ${view.height}`} width="100%" style={{ display: 'block', background: '#2A1E18' }} role="img" aria-label="Aerial photo of the lot with the lot lines and where you can build">
          {view.tiles.map((t) => (
            <image key={t.key} href={t.url} x={t.x} y={t.y} width="256" height="256" preserveAspectRatio="none" onError={onTileError} />
          ))}
          {countyUrl && (
            <image href={countyUrl} x="0" y="0" width={view.width} height={view.height} preserveAspectRatio="none" onError={() => setCountyFailed(true)} />
          )}
          {envPts && <polygon points={poly(envPts)} fill={C.blue} fillOpacity=".22" stroke="#DCEAF3" strokeDasharray="7 5" strokeWidth="1.6" />}
          {buildingsOnLot.map((b, i) => <polygon key={i} points={poly(b)} fill="none" stroke="#F2C9CF" strokeWidth="1.2" strokeOpacity=".9" />)}
          <polygon points={lotPts} fill="none" stroke="#FFFFFF" strokeWidth="2.2" />
        </svg>
      )}
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', fontSize: '11.5px', color: C.cap, marginTop: '6px' }}>
        <span>
          <span style={{ display: 'inline-block', width: '14px', height: '6px', background: '#5C6E50', borderTop: '2px solid #FFFFFF', verticalAlign: '0' }} /> Lot lines &nbsp;
          <span style={{ display: 'inline-block', width: '12px', height: '0', borderTop: '2px dashed #5E7F99', verticalAlign: '3px' }} /> Where you can build &nbsp;
          <span style={{ display: 'inline-block', width: '12px', height: '0', borderTop: '2px solid #C98A93', verticalAlign: '3px' }} /> Building outlines
        </span>
        <span style={{ color: C.muted }}>{countyUrl ? (geom.countyAerial.credit || 'Aerial \u00a9 Broward County Property Appraiser') : IMAGERY_CREDIT}</span>
      </div>
    </div>
  );
}

export default function SetbacksSection({
  property,
  siteData,
  countyData,
  plannedAddSqft = 0,
  onGoToTab
}) {
  const [geom, setGeom] = useState(null);
  const [state, setState] = useState('idle'); // idle | loading | ready | error
  const [error, setError] = useState('');
  const [frontIndex, setFrontIndexState] = useState(null);
  const [view, setView] = useState('plan');
  const frontKey = property?.id ? `setback-front:${property.id}` : null;
  const setFrontIndex = (i) => {
    setFrontIndexState(i);
    try { if (frontKey) localStorage.setItem(frontKey, String(i)); } catch (e) { /* ignore */ }
  };
  const [waterfront, setWaterfront] = useState(null);
  const [corner, setCorner] = useState(null);
  const [showSurvey, setShowSurvey] = useState(false);
  const [showSheet, setShowSheet] = useState(false);
  const [survey, setSurvey] = useState({ front: '', rear: '', left: '', right: '' });

  const lat = Number(property?.lat);
  const lng = Number(property?.lng);

  useEffect(() => {
    setGeom(null); setWaterfront(null); setCorner(null);
    try {
      const saved = frontKey ? localStorage.getItem(frontKey) : null;
      setFrontIndexState(saved != null && saved !== '' ? Number(saved) : null);
    } catch (e) { setFrontIndexState(null); }
    setSurvey({ front: '', rear: '', left: '', right: '' });
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (!lat && !lng)) { setState('error'); setError('This property has no map location yet.'); return undefined; }
    let alive = true;
    setState('loading');
    fetchSiteGeometry({ lat, lng, parcelId: property?.parcel_id || null, county: property?.county || property?.parcel_county || null })
      .then((g) => { if (alive) { setGeom(g); setState('ready'); } })
      .catch((e) => { if (alive) { setError(e.message || 'The map services didn\u2019t answer.'); setState('error'); } });
    return () => { alive = false; };
  }, [property?.id, lat, lng]);

  const zd = siteData?.zoningData || {};
  const cz = geom?.countyZoning || null;
  const titleCase = (t) => (t ? String(t).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : t);
  const municipality = zd.municipality || property?.municipality || countyData?.municipality || titleCase(cz?.city) || null;
  const zoningCode = zd.zoning_code || property?.zoning_code || cz?.code || null;
  const zoningFromCounty = !zd.zoning_code && !property?.zoning_code && Boolean(cz?.code);
  const subdivision = countyData?.subdivision_name || property?.subdivision_name || property?.subdivision || null;
  const county = property?.county || property?.parcel_county || null;
  const { rules, status: rulesStatus, message: rulesMessage, reread: rereadRules } = useZoningRules({ municipality, zoningCode, subdivision, county });
  const aiRules = rules?.source === 'ai';
  const fmtDay = (d) => (d ? new Date(String(d).length <= 10 ? `${d}T12:00:00` : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
  const lotSqftFallback = countyData?.land_sqft || property?.land_sqft || property?.lot_sqft || null;

  const r = useMemo(() => computeSetbacks({
    lot: geom?.lot || null,
    buildings: geom?.buildings || [],
    neighbours: geom?.neighbours || [],
    addressPt: geom?.addressPt || null,
    streets: geom?.streets || [],
    driveways: geom?.driveways || [],
    rules: rules?.covered ? rules : null,
    lotSqftFallback,
    livingSqft: Number(property?.sqft) || null,
    options: { frontIndex, waterfront, corner, survey, plannedAddSqft }
  }), [geom, rules, lotSqftFallback, property?.sqft, frontIndex, waterfront, corner, survey, plannedAddSqft]);

  const spec = [
    municipality,
    zoningCode && `${zoningCode}${rules?.covered ? ` ${rules.name.toLowerCase()}` : ''}`,
    subdivision && String(subdivision).toLowerCase() !== String(municipality || '').toLowerCase() && subdivision.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()),
    r.lotSqft && `Lot ${sf(r.lotSqft)}${r.lotWidth ? ` (${r.lotWidth} × ${r.lotDepth} ft)` : ''}`,
    r.hasGeometry && (r.corner ? 'Corner lot' : 'Interior lot'),
    r.hasGeometry && (r.waterfront ? 'Backs onto water' : 'Not on the water')
  ].filter(Boolean).join(' · ');

  const fitColor = r.addition?.fit === 'fits' ? C.good : r.addition?.fit === 'up' ? C.warn : C.bad;
  const codeUrl = rules?.codeUrl || zd.code_url || null;

  return (
    <section className="sbk" style={{ background: '#FFFFFF', border: `1px solid ${C.line}`, padding: '26px 26px 22px', marginBottom: '22px' }}>
      <style>{CSS}</style>
      <SitePlanSheet
        open={showSheet}
        onClose={() => setShowSheet(false)}
        property={property}
        geom={geom}
        r={r}
        rules={rules}
        municipality={municipality}
        zoningCode={zoningCode}
        subdivision={subdivision && String(subdivision).toLowerCase() !== String(municipality || '').toLowerCase() ? subdivision : null}
        addedSqft={plannedAddSqft}
        floodZone={siteData?.floodData?.flood_zone || siteData?.floodData?.floodZone || property?.flood_zone || null}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '16px', flexWrap: 'wrap' }}>
        <h3 className="sbk-h" style={{ fontSize: '26px' }}>Setbacks &amp; buildable area</h3>
        <div style={{ display: 'flex', gap: '20px' }}>
          {state === 'ready' && r.drawing && (
            <button type="button" className="sbk-link" onClick={() => setShowSheet(true)}>Download site plan</button>
          )}
          <button type="button" className="sbk-link" onClick={() => setShowSurvey((v) => !v)}>{showSurvey ? 'Hide survey' : 'Enter survey distances'}</button>
          {codeUrl && <a className="sbk-link" href={codeUrl} target="_blank" rel="noopener noreferrer">Open city code</a>}
        </div>
      </div>
      {spec && <p className="sbk-cap" style={{ margin: '10px 0 0', lineHeight: 1.6 }}>{spec}</p>}

      {!rules?.covered && (
        <p style={{ margin: '16px 0 0', padding: '12px 14px', background: C.cream, fontSize: '13.5px', fontWeight: 300, color: C.text, lineHeight: 1.6 }}>
          {!zoningCode
            ? (state === 'loading'
              ? 'Looking up the zoning\u2026'
              : 'The zoning code didn\u2019t load from the city or county map for this parcel. Type it in the Zoning card below (from the city\u2019s zoning map) and the setbacks fill in here.')
            : !municipality
              ? `Zoning ${zoningCode}, but the city for this parcel didn\u2019t load, so the setbacks can\u2019t be looked up. Check the city in the Zoning card below.`
              : rulesStatus === 'checking'
                ? `Looking up the ${zoningCode} rules for ${municipality}\u2026`
                : rulesStatus === 'reading'
                  ? `Reading the ${municipality} code for the ${zoningCode} district. The first time takes about a minute; after that it\u2019s saved for every property in this district.`
                  : rulesStatus === 'not_found'
                    ? `Couldn\u2019t find the ${zoningCode} setbacks in the ${municipality} code${rulesMessage ? `: ${rulesMessage.replace(/\.$/, '')}` : ''}. The lot and house measurements below still work; check the required setbacks in the city code.`
                    : rulesStatus === 'error'
                      ? `Couldn\u2019t read the ${municipality} code right now${rulesMessage ? ` (${rulesMessage.replace(/\.$/, '')})` : ''}.`
                      : `${zoningCode} in ${municipality} isn\u2019t in the setbacks library yet.`}
          {(rulesStatus === 'not_found' || rulesStatus === 'error') && (
            <>{' '}<button type="button" className="sbk-link" style={{ marginLeft: '6px' }} onClick={rereadRules}>Try again</button></>
          )}
        </p>
      )}

      {aiRules && (
        <p style={{ margin: '16px 0 0', padding: '12px 14px', background: '#EEF4F8', borderLeft: '2px solid #BDD3E2', fontSize: '13px', fontWeight: 300, color: C.text, lineHeight: 1.6 }}>
          {`These ${zoningCode} rules were read from the ${rules.codeName}${rules.section ? ` (${rules.section})` : ''} by Claude${rules.readAt ? ` on ${fmtDay(rules.readAt)}` : ''}, ${rules.ai?.confidence || 'low'} confidence. They aren\u2019t hand-checked like the library cities: open the code and confirm the numbers before you rely on them.`}
          {' '}
          {rules.codeUrl && <a className="sbk-link" style={{ marginLeft: '6px' }} href={rules.codeUrl} target="_blank" rel="noopener noreferrer">Open the code</a>}
          <button type="button" className="sbk-link" style={{ marginLeft: '14px' }} onClick={rereadRules}>Read again</button>
        </p>
      )}

      {/* Headline */}
      {rules?.covered && (
        <div className="sbk-kpis" style={{ marginTop: '20px' }}>
          <div>
            <div className="sbk-cap">You can still add</div>
            <div className="sbk-big" style={{ fontSize: '28px', fontWeight: 200, marginTop: '6px' }}>
              {r.groundRoomSqft != null ? `≈ ${sf(r.groundRoomSqft)} on the ground` : state === 'loading' ? 'Measuring the lot…' : '—'}
            </div>
            <div style={{ fontSize: '12.5px', color: C.muted, marginTop: '4px', lineHeight: 1.5 }}>
              {r.groundRoomSqft != null
                ? `${r.groundLimitedBy === 'coverage' ? 'limited by lot coverage' : 'inside the setbacks'}${r.floorRoomSqft != null ? ` · up to ${sf(r.floorRoomSqft)} of floor area with a second story` : ''}`
                : r.floorRoomSqft != null ? `Up to ${sf(r.floorRoomSqft)} of floor area under the FAR limit` : ''}
            </div>
          </div>
          <div>
            <div className="sbk-cap">Planned addition</div>
            {r.addition ? (
              <>
                <div style={{ fontSize: '20px', fontWeight: 300, marginTop: '8px' }}>{sf(r.addition.sqft)}</div>
                <div style={{ fontSize: '11px', letterSpacing: '.12em', textTransform: 'uppercase', color: fitColor, marginTop: '4px' }}>{r.addition.where || 'Needs the lot outline'}</div>
              </>
            ) : (
              <>
                <div style={{ fontSize: '15px', fontWeight: 300, marginTop: '10px', color: C.text }}>None yet</div>
                <button type="button" className="sbk-link" style={{ marginTop: '6px' }} onClick={() => onGoToTab && onGoToTab('deal')}>Plan one in Deal</button>
              </>
            )}
          </div>
          <div>
            <div className="sbk-cap">Coverage {r.addition ? 'after' : 'today'}</div>
            <div style={{ fontSize: '20px', fontWeight: 300, marginTop: '8px' }}>{pct(r.addition?.coverageAfter ?? r.coveragePct)}</div>
            <div style={{ fontSize: '12px', color: C.muted, marginTop: '4px' }}>{r.band ? `of ${pct(r.band.coverage)} allowed` : '—'}</div>
          </div>
          <div>
            <div className="sbk-cap">Confidence</div>
            <div style={{ fontSize: '20px', fontWeight: 300, marginTop: '8px', textTransform: 'capitalize' }}>{r.confidence}</div>
            <div style={{ fontSize: '12px', color: C.muted, marginTop: '4px' }}>
              {r.measuredFrom === 'survey' ? 'from your survey' : r.hasGeometry ? 'outline from aerial map, ±2 ft' : 'no outline yet'}
            </div>
          </div>
        </div>
      )}

      {showSurvey && (
        <div style={{ marginTop: '18px', padding: '14px 16px', background: C.cream }}>
          <div className="sbk-cap" style={{ marginBottom: '10px' }}>Distances from the survey, house to lot line (ft)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '12px' }}>
            {['front', 'rear', 'left', 'right'].map((k) => (
              <label key={k}>
                <span className="sbk-cap" style={{ display: 'block', marginBottom: '6px' }}>{k === 'left' ? 'Left side' : k === 'right' ? 'Right side' : k}</span>
                <input inputMode="decimal" placeholder={r.measured?.[k] != null && r.measuredFrom !== 'survey' ? String(Math.round(r.measured[k] * 10) / 10) : ''} value={survey[k]} onChange={(e) => setSurvey((s) => ({ ...s, [k]: e.target.value.replace(/[^\d.]/g, '') }))} />
              </label>
            ))}
          </div>
          <p style={{ margin: '10px 0 0', fontSize: '12px', color: C.muted }}>Left and right as seen from the street. Leave a box empty to keep the map measurement.</p>
        </div>
      )}

      <div className="sbk-grid" style={{ marginTop: '24px', ...(view === '3d' ? { gridTemplateColumns: '1fr' } : {}) }}>
        {/* Plan */}
        <div>
          {state === 'loading' && <p style={{ fontSize: '13.5px', fontWeight: 300, color: C.muted }}>Reading the lot lines and the house outline…</p>}
          {state === 'error' && (
            <p style={{ fontSize: '13.5px', fontWeight: 300, color: C.text, lineHeight: 1.6 }}>
              {error} The rules and the coverage numbers still apply; enter the survey distances to measure the house.
            </p>
          )}
          {state === 'ready' && r.drawing && (
            <div className="sbk-seg" role="group" aria-label="View" style={{ marginBottom: '12px' }}>
              <button type="button" aria-pressed={view === 'plan'} onClick={() => setView('plan')}>Plan</button>
              <button type="button" aria-pressed={view === 'aerial'} onClick={() => setView('aerial')}>Aerial</button>
              <button type="button" aria-pressed={view === '3d'} onClick={() => setView('3d')}>3D</button>
            </div>
          )}
          {state === 'ready' && r.drawing && view === 'plan' && <LotDrawing r={r} />}
          {state === 'ready' && r.drawing && view === 'aerial' && <AerialDrawing geom={geom} r={r} />}
          {state === 'ready' && r.drawing && view === '3d' && (
            <Suspense fallback={<p style={{ fontSize: '13.5px', fontWeight: 300, color: C.muted }}>Loading the 3D view…</p>}>
              <Massing3D r={r} geom={geom} rules={rules?.covered ? (r.effectiveRules || rules) : null} plannedAddSqft={plannedAddSqft} address={property?.address} />
            </Suspense>
          )}
          {state === 'ready' && r.drawing && (
            <>
              {view === 'plan' && <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', fontSize: '11.5px', color: C.cap, marginTop: '6px' }}>
                <span><span style={{ display: 'inline-block', width: '10px', height: '10px', background: C.brown, verticalAlign: '-1px' }} /> House today</span>
                <span><span style={{ display: 'inline-block', width: '10px', height: '10px', background: C.blue, border: `1px dashed ${C.blueLine}`, verticalAlign: '-1px' }} /> Where you can build</span>
                {r.accessoryCount > 0 && <span><span style={{ display: 'inline-block', width: '10px', height: '10px', background: C.muted, verticalAlign: '-1px' }} /> Other structures</span>}
                {(r.drawing.driveways || []).length > 0 && <span><span style={{ display: 'inline-block', width: '10px', height: '10px', background: '#CFC6BA', verticalAlign: '-1px' }} /> Driveway</span>}
              </div>}
              <p style={{ margin: '10px 0 0', fontSize: '12px', color: C.muted, lineHeight: 1.5 }}>
                Front read from the {geom?.fromCounty && r.frontFrom !== 'you' ? `county ${r.frontFrom || 'parcel map'}` : (r.frontFrom || 'parcel map')}{geom?.streetNames?.length ? ` (${geom.streetNames.slice(0, 2).join(', ')})` : ''}.
                {view === 'plan' && !(r.drawing.driveways || []).length ? ' Driveways show in the Aerial view.' : ''}
              </p>
              <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'center', marginTop: '16px' }}>
                <button type="button" className="sbk-link" onClick={() => setFrontIndex(((r.frontIndex ?? 0) + 1) % (r.edgeCount || 1))}>Wrong front? Turn the lot</button>
                <div className="sbk-seg" role="group" aria-label="Backs onto water">
                  <button type="button" aria-pressed={!r.waterfront} onClick={() => setWaterfront(false)}>Dry lot</button>
                  <button type="button" aria-pressed={r.waterfront} onClick={() => setWaterfront(true)}>On the water</button>
                </div>
                <div className="sbk-seg" role="group" aria-label="Corner lot">
                  <button type="button" aria-pressed={!r.corner} onClick={() => setCorner(false)}>Interior</button>
                  <button type="button" aria-pressed={r.corner} onClick={() => setCorner(true)}>Corner</button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Required vs today */}
        <div>
          <h4 className="sbk-h" style={{ fontSize: '18px' }}>Required vs. today</h4>
          {rules?.covered ? (
            <>
              <div className="sbk-row sbk-head sbk-cap" style={{ borderTop: 'none', paddingTop: '14px' }}>
                <span>Rule</span><span>Code requires</span><span>Today</span><span>Status</span><span>Margin</span><span>Note</span>
              </div>
              {r.rows.map((row) => {
                const st = STATUS[row.status] || STATUS.unknown;
                const isArea = row.key === 'coverage' || row.key === 'far';
                const need = row.key === 'height' ? `${row.need} ft` : isArea ? `${row.key === 'far' ? row.pct : pct(row.pct)} · ${sf(row.need)}` : ft(row.need);
                const have = row.key === 'height' ? (property?.stories ? `${property.stories} story` : '—') : isArea ? sf(row.have) : ft(row.have);
                const margin = row.margin == null ? '' : isArea ? `${sf(Math.abs(row.margin))} ${row.margin >= 0 ? 'more' : 'over'}` : `${ft(Math.abs(row.margin))} ${row.margin >= 0 ? 'to spare' : 'short'}`;
                return (
                  <div key={row.key} className="sbk-row">
                    <span style={{ fontWeight: 400 }}>{row.label}</span>
                    <span>{need}</span>
                    <span>{have}</span>
                    <span style={{ color: st.color, fontSize: '10.5px', letterSpacing: '.14em', textTransform: 'uppercase' }}>{st.label}</span>
                    <span>{margin}</span>
                    <span style={{ color: C.muted, fontSize: '12px' }}>{row.note}</span>
                  </div>
                );
              })}
              <div style={{ borderTop: `1px solid ${C.line}` }} />
            </>
          ) : (
            <p style={{ fontSize: '13.5px', fontWeight: 300, color: C.text, marginTop: '12px' }}>
              {r.hasGeometry && r.measured?.front != null
                ? `Measured today: front ${ft(r.measured.front)}, rear ${ft(r.measured.rear)}, left ${ft(r.measured.left)}, right ${ft(r.measured.right)}.`
                : 'No measurements yet.'}
            </p>
          )}

          {r.warnings.length > 0 && (
            <>
              <h4 className="sbk-h" style={{ fontSize: '18px', marginTop: '28px' }}>Watch for</h4>
              <div style={{ marginTop: '8px' }}>
                {r.warnings.map((w) => (
                  <div key={w} style={{ padding: '9px 0', borderTop: `1px solid ${C.line}`, fontSize: '13px', fontWeight: 300, lineHeight: 1.55, color: C.text }}>{w}</div>
                ))}
                <div style={{ borderTop: `1px solid ${C.line}` }} />
              </div>
            </>
          )}

          <p style={{ fontSize: '11.5px', color: C.muted, margin: '18px 0 0', lineHeight: 1.6 }}>
            {zoningFromCounty ? `Zoning ${zoningCode} from the county\u2019s ${cz.layer || 'zoning'} layer; confirm it on the city map. ` : ''}
            {rules?.covered ? (aiRules
              ? `Rules: ${rules.codeName}${rules.section ? ` ${rules.section}` : ''}, ${rules.code}, read by Claude ${fmtDay(rules.readAt || rules.checked)}${rules.ai?.sources?.length ? ` from ${rules.ai.sources.map((u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }).filter(Boolean).filter((h, i, a) => a.indexOf(h) === i).join(', ')}` : ''}. `
              : `Rules: ${rules.codeName} ${rules.section}, ${rules.code} table, checked ${fmtDay(rules.checked)}. `) : ''}
            {geom?.fromCounty
              ? `Lot lines and streets: Broward County Property Appraiser map (folio ${property?.parcel_id}). Building outlines: ${geom.sources?.buildings || 'FEMA USA Structures'}${geom.sources?.buildings === 'FEMA USA Structures' ? ' (traced from imagery, ±2 ft)' : ''}. `
              : 'Lot lines: Florida Department of Revenue statewide parcel map. House outline: FEMA USA Structures footprints (traced from imagery, ±2 ft). '}
            Estimates for analysis only: confirm with a survey and the city zoning desk before you count on the space.
          </p>
        </div>
      </div>
    </section>
  );
}

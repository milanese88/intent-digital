import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

/*
 * Site plan sheet (SP-1), CAD style, 11 x 17 landscape.
 * Drawn to a standard engineering scale from the setbacks finder's real geometry:
 * county lot lines with bearings and distances, house and other structures, driveway,
 * setback lines, the addition applied in Deal, street right-of-way, zoning and site data,
 * general notes and a vertical title block. "Save as PDF" uses the browser's print dialog.
 */

const INK = '#1B130D';
const MID = '#4A413A';
const LITE = '#8C7F76';
const MONO = "'Geist Mono', 'IBM Plex Mono', ui-monospace, monospace";
const DPI = 96;                       // CSS px per inch
const SCALES = [10, 20, 30, 40, 50, 60]; // 1" = N'-0"
const PLAN_W = 10.0 * DPI;            // drawing area (px)
const PLAN_H = 9.35 * DPI;

const PRINT_CSS = `
.spx-overlay { position: fixed; inset: 0; z-index: 2000; background: rgba(27, 19, 13, 0.72); overflow: auto; }
.spx-toolbar { position: sticky; top: 0; z-index: 2; display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 14px 22px; background: #1B130D; color: #FAF6F0; font-family: 'Inter Tight', sans-serif; }
.spx-toolbar button { background: transparent !important; color: #FAF6F0 !important; border: none !important; border-bottom: 1px solid currentColor !important; border-radius: 0 !important; padding: 0 0 3px !important; font-size: 10.5px; letter-spacing: .16em; text-transform: uppercase; cursor: pointer; }
.spx-toolbar .spx-primary { background: #FAF6F0 !important; color: #1B130D !important; border: none !important; padding: 10px 18px !important; }
.spx-stage { padding: 28px; display: flex; justify-content: center; }
.spx-scaler { transform-origin: top center; }
.spx-sheet { width: 17in; height: 11in; background: #FFFFFF; color: ${INK}; font-family: ${MONO}; text-transform: uppercase; position: relative; box-shadow: 0 24px 60px rgba(0,0,0,.35); }
.spx-sheet * { box-sizing: border-box; }
.spx-frame { position: absolute; inset: 0.25in; border: 1.6px solid ${INK}; display: grid; grid-template-columns: 1fr 3.05in 2.55in; }
.spx-frame::after { content: ''; position: absolute; inset: 4px; border: .5px solid ${INK}; pointer-events: none; }
.spx-h { font-size: 9.5px; font-weight: 600; letter-spacing: .14em; border-bottom: 1px solid ${INK}; padding-bottom: 4px; margin-bottom: 6px; }
.spx-s { font-size: 7.4px; line-height: 1.55; letter-spacing: .04em; }
.spx-t { width: 100%; border-collapse: collapse; }
.spx-t td { font-size: 7.2px; padding: 3px 0; border-bottom: .5px solid #B9AEA2; letter-spacing: .03em; }
.spx-t td:nth-child(n+2) { text-align: right; }
@media print {
  @page { size: 17in 11in; margin: 0; }
  html, body { background: #FFFFFF !important; }
  body > *:not(.spx-portal) { display: none !important; }
  .spx-overlay { position: static !important; background: #FFFFFF !important; overflow: visible !important; }
  .spx-toolbar { display: none !important; }
  .spx-stage { padding: 0 !important; display: block !important; }
  .spx-scaler { transform: none !important; }
  .spx-sheet { box-shadow: none !important; }
}
`;

const ftin = (v) => {
  if (v == null || Number.isNaN(v)) return '—';
  let f = Math.floor(v);
  let i = Math.round((v - f) * 12);
  if (i === 12) { f += 1; i = 0; }
  return `${f}'-${i}"`;
};
const fmtSf = (v) => (v == null ? '—' : `${Math.round(v).toLocaleString('en-US')} SF`);
const pct = (v) => (v == null ? '—' : `${Math.round(v * 1000) / 10}%`);

/** Quadrant bearing (N 22°15'30" E) for a line from a to b, feet with x = east, y = north. */
export function bearingOf(a, b) {
  let az = (Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI;
  if (az < 0) az += 360;
  let ns; let ew; let ang;
  if (az <= 90) { ns = 'N'; ew = 'E'; ang = az; } else if (az <= 180) { ns = 'S'; ew = 'E'; ang = 180 - az; } else if (az <= 270) { ns = 'S'; ew = 'W'; ang = az - 180; } else { ns = 'N'; ew = 'W'; ang = 360 - az; }
  let d = Math.floor(ang);
  let mFloat = (ang - d) * 60;
  let m = Math.floor(mFloat);
  let s = Math.round((mFloat - m) * 60);
  if (s === 60) { s = 0; m += 1; }
  if (m === 60) { m = 0; d += 1; }
  return `${ns} ${d}°${String(m).padStart(2, '0')}'${String(s).padStart(2, '0')}" ${ew}`;
}

function cloudPath(x0, y0, x1, y1, rad = 6) {
  const edge = (ax, ay, bx, by) => {
    const n = Math.max(2, Math.floor(Math.hypot(bx - ax, by - ay) / (rad * 1.6)));
    return Array.from({ length: n }, (_, i) => [ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n]);
  };
  const pts = [...edge(x0, y0, x1, y0), ...edge(x1, y0, x1, y1), ...edge(x1, y1, x0, y1), ...edge(x0, y1, x0, y0)];
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)} `;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const r = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
    d += `A${r.toFixed(1)},${r.toFixed(1)} 0 0 1 ${b[0].toFixed(1)},${b[1].toFixed(1)} `;
  });
  return d;
}

function Txt({ x, y, children, size = 7.6, anchor = 'start', rot, weight = 400, fill = INK, ls = 0.4 }) {
  return (
    <text x={x} y={y} textAnchor={anchor} transform={rot != null ? `rotate(${rot} ${x} ${y})` : undefined}
      style={{ fontFamily: MONO, fontSize: `${size}px`, fontWeight: weight, letterSpacing: `${ls}px`, fill, textTransform: 'uppercase' }}>
      {children}
    </text>
  );
}

function Plan({ r, geom, addition, streetName }) {
  const d = r.drawing;
  const lr = d.lotRect;
  const lotW = lr.rMax - lr.rMin;
  const lotD = lr.vMax - lr.vMin;
  const streetDepth = 32;
  // smallest standard scale that fits lot + street + callout margin
  const scaleFt = SCALES.find((s) => {
    const P = DPI / s;
    return (lotW + 30) * P + 250 <= PLAN_W && (lotD + streetDepth + 22) * P <= PLAN_H - 90;
  }) || SCALES[SCALES.length - 1];
  const P = DPI / scaleFt;
  const ox = Math.max(70, (PLAN_W - 250 - lotW * P) / 2);
  const oy = Math.max(60, (PLAN_H - 100 - (lotD + streetDepth) * P) / 2);
  const X = (rr) => ox + (rr - lr.rMin) * P;
  const Y = (vv) => oy + (lr.vMax - vv) * P;
  const path = (pts) => `${pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.r).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ')} Z`;
  const line = (x1, y1, x2, y2, w = 0.5, dash, c = INK) => <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={c} strokeWidth={w} strokeDasharray={dash} />;
  const tick = (x, y) => line(x - 3, y + 3, x + 3, y - 3, 0.9);
  const dimH = (r0, r1, v, off = 0, key) => {
    const y = Y(v) + off; const x0 = X(r0); const x1 = X(r1);
    if (Math.abs(x1 - x0) < 8) return null;
    return <g key={key}>{line(x0, y, x1, y, 0.45)}{tick(x0, y)}{tick(x1, y)}<Txt x={(x0 + x1) / 2} y={y - 3} anchor="middle">{ftin(Math.abs(r1 - r0))}</Txt></g>;
  };
  const dimV = (rr, v0, v1, off = 0, key) => {
    const x = X(rr) + off; const y0 = Y(v0); const y1 = Y(v1);
    if (Math.abs(y1 - y0) < 8) return null;
    return <g key={key}>{line(x, y0, x, y1, 0.45)}{tick(x, y0)}{tick(x, y1)}<Txt x={x - 4} y={(y0 + y1) / 2} anchor="middle" rot={-90}>{ftin(Math.abs(v1 - v0))}</Txt></g>;
  };

  const hr = d.houseRect;
  const env = r.envelope;
  const rightX = X(lr.rMax) + 30;
  const callouts = [];
  const callout = (px, py, ty, lines, key) => {
    callouts.push(
      <g key={key}>
        <circle cx={px} cy={py} r="1.5" fill={INK} />
        {line(px, py, rightX, ty, 0.5)}
        {line(rightX, ty, rightX + 120, ty, 0.5)}
        {lines.map((ln, i) => <Txt key={i} x={rightX + 2} y={ty - 4 - (lines.length - 1 - i) * 9} size={6.6}>{ln}</Txt>)}
      </g>
    );
  };

  // lot edges with bearings (from county feet coordinates, same order as the drawing)
  const edgeLabels = (geom?.lot || []).map((a, i, arr) => {
    const b = arr[(i + 1) % arr.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 8) return null;
    const pa = d.lot[i]; const pb = d.lot[(i + 1) % d.lot.length];
    const x1 = X(pa.r); const y1 = Y(pa.v); const x2 = X(pb.r); const y2 = Y(pb.v);
    let ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
    const mx = (x1 + x2) / 2; const my = (y1 + y2) / 2;
    // push label outside the lot
    const cx = X((lr.rMin + lr.rMax) / 2); const cy = Y((lr.vMin + lr.vMax) / 2);
    const nx = mx - cx; const ny = my - cy; const nl = Math.hypot(nx, ny) || 1;
    const lx = mx + (nx / nl) * 9; const ly = my + (ny / nl) * 9 + 3;
    return <Txt key={`b${i}`} x={lx} y={ly} anchor="middle" rot={ang} weight={500}>{`${bearingOf(a, b)}  ${len.toFixed(2)}'`}</Txt>;
  });

  // proposed addition: schematic block at the rear centre of the house
  let add = null;
  if (addition?.sqft > 0 && hr) {
    const hw = hr.rMax - hr.rMin;
    const w = Math.max(10, Math.min(hw - 4, Math.sqrt(addition.sqft * 1.5)));
    const depth = addition.sqft / w;
    const r0 = (hr.rMin + hr.rMax) / 2 - w / 2;
    add = { r0, r1: r0 + w, v0: hr.vMax, v1: hr.vMax + depth, w, depth };
    add.rearLeft = lr.vMax - add.v1;
    add.rearReq = r.required?.rear ?? null;
    add.short = add.rearReq != null && add.rearLeft < add.rearReq - 0.05 ? add.rearReq - add.rearLeft : 0;
  }

  // north arrow angle in drawing (degrees clockwise from up)
  let northDeg = 0;
  if (r.frame) northDeg = (Math.atan2(r.frame.rdir.y, r.frame.n.y) * 180) / Math.PI;

  // callouts
  if (add) callout(X((add.r0 + add.r1) / 2), Y((add.v0 + add.v1) / 2), Y(lr.vMax) - 6, ['PROPOSED 1-STORY ADDITION', `${fmtSf(addition.sqft)} · LOCATION SCHEMATIC`], 'c-add');
  if (hr) callout(X(hr.rMax - 3), Y(hr.vMax - 4), Y(hr.vMax - 4), ['EXISTING STRUCTURE', `${fmtSf(r.houseFootprintSqft)} FOOTPRINT`], 'c-house');
  (d.accessory || []).slice(0, 1).forEach((a) => {
    const c = a.reduce((s, p) => ({ r: s.r + p.r / a.length, v: s.v + p.v / a.length }), { r: 0, v: 0 });
    callout(X(c.r), Y(c.v), Y(c.v) + 14, ['EXISTING ACCESSORY', 'STRUCTURE'], 'c-acc');
  });
  if ((d.driveways || []).length) {
    const dw = d.driveways[0];
    const c = dw[Math.floor(dw.length / 2)];
    callout(X(c.r), Y(Math.max(c.v, lr.vMin + 2)), Y(lr.vMin) - 12, ['EXISTING DRIVEWAY'], 'c-dw');
  }
  callout(X(lr.rMax), Y((lr.vMin + lr.vMax) * 0.42), Y((lr.vMin + lr.vMax) * 0.42), ['PROPERTY LINE (TYP.)'], 'c-pl');

  const streetY = (dv) => Y(lr.vMin - dv);
  const sx0 = X(lr.rMin) - 40; const sx1 = X(lr.rMax) + 40;

  return {
    scaleFt,
    northDeg,
    add,
    svg: (
      <svg viewBox={`0 0 ${PLAN_W} ${PLAN_H}`} width={PLAN_W} height={PLAN_H} style={{ position: 'absolute', left: 0, top: 0 }}>
        <defs>
          <pattern id="spx-ex" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="4" stroke={INK} strokeWidth=".35" /></pattern>
          <pattern id="spx-pr" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="4" stroke={INK} strokeWidth=".5" /><line x1="0" y1="0" x2="4" y2="0" stroke={INK} strokeWidth=".5" /></pattern>
          <pattern id="spx-cc" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".55" fill={MID} /><circle cx="6.5" cy="5" r=".4" fill={MID} /><path d="M4 7 l1.2 -1.6 l1 1.6 z" fill="none" stroke={MID} strokeWidth=".35" /></pattern>
          <clipPath id="spx-lot"><path d={path(d.lot)} /></clipPath>
        </defs>
        {/* street */}
        {line(sx0, streetY(9), sx1, streetY(9), 0.6)}
        {line(sx0, streetY(25), sx1, streetY(25), 0.5, '22 4 4 4')}
        <Txt x={sx1 - 2} y={streetY(25) - 3} size={11} anchor="end">℄</Txt>
        <Txt x={(sx0 + sx1) / 2} y={streetY(15) + 3} size={9} anchor="middle" weight={500} ls={2.5}>{streetName || 'STREET'}</Txt>
        <Txt x={(sx0 + sx1) / 2} y={streetY(19.5) + 3} size={6.6} anchor="middle" fill={MID}>(R/W WIDTH PER PLAT · VERIFY)</Txt>
        <Txt x={sx0 + 2} y={streetY(9) - 3} size={6.2} fill={MID}>EDGE OF PAVEMENT (APPROX.)</Txt>
        {/* lot */}
        <path d={path(d.lot)} fill="none" stroke={INK} strokeWidth="1.6" strokeDasharray="18 3 3 3 3 3" />
        {edgeLabels}
        {/* setbacks */}
        {env?.valid && (
          <g>
            <rect x={X(env.rMin)} y={Y(env.vMax)} width={(env.rMax - env.rMin) * P} height={(env.vMax - env.vMin) * P} fill="none" stroke={INK} strokeWidth=".5" strokeDasharray="6 3" />
            <Txt x={X(env.rMin) + 3} y={Y(env.vMin) - 3} size={6.2} fill={MID}>{`${ftin(r.required.front)} FRONT SETBACK`}</Txt>
            <Txt x={X(env.rMin) + 3} y={Y(env.vMax) + 9} size={6.2} fill={MID}>{`${ftin(r.required.rear)} REAR SETBACK`}</Txt>
            <Txt x={X(env.rMin) - 3} y={Y((env.vMin + env.vMax) / 2)} size={6.2} fill={MID} anchor="middle" rot={-90}>{`${ftin(r.required.left)} SIDE SETBACK`}</Txt>
          </g>
        )}
        {/* driveways */}
        {(d.driveways || []).map((dw, i) => (dw.length > 3 && Math.hypot(dw[0].r - dw[dw.length - 1].r, dw[0].v - dw[dw.length - 1].v) < 1
          ? <path key={`dw${i}`} clipPath="url(#spx-lot)" d={path(dw)} fill="url(#spx-cc)" stroke={INK} strokeWidth=".7" />
          : <polyline key={`dw${i}`} clipPath="url(#spx-lot)" points={dw.map((p) => `${X(p.r).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ')} fill="none" stroke={LITE} strokeWidth={10 * P} strokeLinejoin="round" strokeOpacity=".45" />))}
        {/* structures */}
        {(d.accessory || []).map((a, i) => <path key={`a${i}`} d={path(a)} fill="none" stroke={INK} strokeWidth=".7" strokeDasharray="3 2" />)}
        {d.house && <path d={path(d.house)} fill="url(#spx-ex)" stroke={INK} strokeWidth="1.4" />}
        {add && (
          <g>
            <rect x={X(add.r0)} y={Y(add.v1)} width={add.w * P} height={add.depth * P} fill="url(#spx-pr)" stroke={INK} strokeWidth="1.6" />
            {add.short > 0 && (
              <g>
                <path d={cloudPath(X(add.r0) - 8, Y(add.v1) - 8, X(add.r1) + 8, Y(add.v0) + 6)} fill="none" stroke={INK} strokeWidth=".9" />
                <path d={`M${X(add.r1) + 18},${Y(add.v1) - 19} L${X(add.r1) + 27},${Y(add.v1) - 4} L${X(add.r1) + 9},${Y(add.v1) - 4} Z`} fill="#FFFFFF" stroke={INK} strokeWidth=".9" />
                <Txt x={X(add.r1) + 18} y={Y(add.v1) - 6} size={8} anchor="middle" weight={600}>1</Txt>
              </g>
            )}
          </g>
        )}
        {/* dimensions from the house to each line */}
        {hr && [
          dimV((hr.rMin + hr.rMax) / 2, lr.vMin, hr.vMin, 0, 'df'),
          dimV(add ? (add.r0 + 2) : (hr.rMin + hr.rMax) / 2, add ? add.v1 : hr.vMax, lr.vMax, 0, 'dr'),
          dimH(lr.rMin, hr.rMin, hr.vMin + Math.min(4, (hr.vMax - hr.vMin) / 3), 0, 'dl'),
          dimH(hr.rMax, lr.rMax, hr.vMin + Math.min(4, (hr.vMax - hr.vMin) / 3), 0, 'drr'),
          dimH(hr.rMin, hr.rMax, hr.vMin, -8, 'dw'),
          dimV(hr.rMin, hr.vMin, hr.vMax, -8, 'dd')
        ]}
        {callouts}
      </svg>
    )
  };
}

export default function SitePlanSheet({
  open,
  onClose,
  property,
  geom,
  r,
  rules,
  municipality,
  zoningCode,
  subdivision,
  addedSqft = 0,
  floodZone
}) {
  const [scale, setScale] = useState(0.6);
  useEffect(() => {
    if (!open) return undefined;
    const fit = () => setScale(Math.min(1, (window.innerWidth - 60) / (17 * DPI)));
    fit();
    window.addEventListener('resize', fit);
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('resize', fit); window.removeEventListener('keydown', onKey); };
  }, [open, onClose]);

  const plan = useMemo(() => (r?.drawing ? Plan({
    r,
    geom,
    addition: addedSqft > 0 ? { sqft: addedSqft } : null,
    streetName: geom?.streetNames?.[0] || null
  }) : null), [r, geom, addedSqft]);

  const [host, setHost] = useState(null);
  useEffect(() => {
    if (!open) return undefined;
    const el = document.createElement('div');
    el.className = 'spx-portal';
    document.body.appendChild(el);
    setHost(el);
    return () => { document.body.removeChild(el); setHost(null); };
  }, [open]);

  if (!open || !plan || !host) return null;

  const today = new Date();
  const dateShort = `${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}.${String(today.getFullYear()).slice(2)}`;
  const dateLong = `${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}.${today.getFullYear()}`;
  const folio = property?.parcel_id ? String(property.parcel_id).replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3') : '—';
  const living = Number(property?.sqft) || null;
  const addSf = addedSqft > 0 ? addedSqft : 0;
  const lotSf = r.lotSqft;
  const coverageAfter = lotSf && r.totalFootprintSqft != null ? (r.totalFootprintSqft + addSf) / lotSf : null;
  const rowsBy = Object.fromEntries((r.rows || []).map((x) => [x.key, x]));
  const add = plan.add;
  const req = r.required || {};
  const m = r.measured || {};
  const covered = Boolean(rules?.covered);
  const zoneLine = [municipality, zoningCode, covered ? `${rules.codeName.replace(/^.*?ULDR/, 'ULDR')} ${rules.section}` : null].filter(Boolean).join(' · ');
  const notes = [
    'PRELIMINARY SITE PLAN FOR ANALYSIS ONLY. NOT A SURVEY. NOT FOR CONSTRUCTION.',
    `LOT LINES FROM ${geom?.fromCounty ? 'BROWARD COUNTY PROPERTY APPRAISER PARCEL MAP' : 'FLORIDA DEPT. OF REVENUE STATEWIDE PARCEL MAP'}; BEARINGS AND DISTANCES COMPUTED FROM THE MAP. VERIFY WITH A SURVEY.`,
    `BUILDING OUTLINES FROM ${(geom?.sources?.buildings || 'FEMA USA STRUCTURES').toUpperCase()}, TRACED FROM AERIAL IMAGERY (±2 FT).`,
    covered ? `SETBACKS PER ${rules.codeName.toUpperCase()} ${rules.section}. CONFIRM WITH CITY ZONING.` : 'SETBACKS NOT IN LIBRARY FOR THIS ZONING. CONFIRM WITH CITY ZONING.',
    add ? 'PROPOSED ADDITION LOCATION IS SCHEMATIC, SIZED FROM THE DEAL TAB.' : 'NO ADDITION APPLIED IN THE DEAL TAB.',
    'STREET EDGE OF PAVEMENT AND CENTERLINE ARE APPROXIMATE.',
    floodZone && /^(A|V)/i.test(String(floodZone)) ? 'F.F.E. OF NEW CONSTRUCTION TO MEET BFE PER FEMA AND FBC.' : null
  ].filter(Boolean);

  return createPortal(
    <div className="spx-overlay" role="dialog" aria-modal="true" aria-label="Site plan sheet">
      <style>{PRINT_CSS}</style>
      <div className="spx-toolbar">
        <span style={{ fontSize: '11px', letterSpacing: '.16em', textTransform: 'uppercase' }}>Site plan · SP-1 · 11 × 17</span>
        <div style={{ display: 'flex', gap: '22px', alignItems: 'center' }}>
          <span style={{ fontSize: '11.5px', color: 'rgba(250,246,240,.7)' }}>In the print dialog choose &ldquo;Save as PDF&rdquo;, paper 11 × 17 (Tabloid), landscape.</span>
          <button type="button" className="spx-primary" onClick={() => window.print()}>Save as PDF</button>
          <button type="button" onClick={onClose}>Close</button>
        </div>
      </div>
      <div className="spx-stage">
        <div className="spx-scaler" style={{ transform: `scale(${scale})`, height: `${11 * DPI * scale}px` }}>
          <div className="spx-sheet">
            <div className="spx-frame">
              {/* drawing */}
              <div style={{ position: 'relative', borderRight: `1px solid ${INK}`, overflow: 'hidden' }}>
                {plan.svg}
                <svg width="54" height="70" viewBox="0 0 54 70" style={{ position: 'absolute', right: '26px', top: '20px', transform: `rotate(${plan.northDeg}deg)` }} aria-label="North arrow">
                  <circle cx="27" cy="38" r="20" fill="none" stroke={INK} strokeWidth=".8" />
                  <path d="M27 12 L34 46 L27 40 Z" fill={INK} />
                  <path d="M27 12 L20 46 L27 40 Z" fill="none" stroke={INK} strokeWidth=".8" />
                  <text x="27" y="9" textAnchor="middle" style={{ fontFamily: MONO, fontSize: '10px', fontWeight: 600 }}>N</text>
                </svg>
                <div style={{ position: 'absolute', left: '24px', bottom: '18px', display: 'flex', alignItems: 'flex-end', gap: '16px' }}>
                  <div style={{ width: '34px', height: '34px', border: `1px solid ${INK}`, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '15px', fontWeight: 600 }}>1</div>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600, letterSpacing: '.12em' }}>Site plan</div>
                    <div style={{ borderTop: `1.4px solid ${INK}`, marginTop: '3px', paddingTop: '3px', fontSize: '7.6px' }}>{`Scale: 1" = ${plan.scaleFt}'-0"`}</div>
                  </div>
                  <svg width="200" height="24" style={{ marginLeft: '14px' }}>
                    {(() => {
                      const u = DPI / plan.scaleFt; // px per ft
                      const seg = plan.scaleFt / 2;  // ft per segment
                      return (
                        <g>
                          <rect x="0" y="4" width={seg * u} height="5" fill={INK} />
                          <rect x={seg * u} y="4" width={seg * u} height="5" fill="#fff" stroke={INK} strokeWidth=".6" />
                          <rect x={2 * seg * u} y="4" width={2 * seg * u} height="5" fill={INK} />
                          {[0, seg, 2 * seg, 4 * seg].map((v) => <text key={v} x={v * u} y="20" style={{ fontFamily: MONO, fontSize: '7px' }}>{v === 4 * seg ? `${v} FT` : v}</text>)}
                        </g>
                      );
                    })()}
                  </svg>
                </div>
              </div>

              {/* data column */}
              <div style={{ padding: '14px', borderRight: `1px solid ${INK}`, display: 'flex', flexDirection: 'column', gap: '13px' }}>
                <div>
                  <div className="spx-h">Zoning data</div>
                  <div className="spx-s" style={{ marginBottom: '4px' }}>{zoneLine || 'ZONING NOT AVAILABLE'}</div>
                  <table className="spx-t"><tbody>
                    <tr><td /><td>Req&rsquo;d</td><td>Prov&rsquo;d</td></tr>
                    <tr><td>Front</td><td>{covered ? ftin(req.front) : '—'}</td><td>{ftin(m.front)}</td></tr>
                    <tr><td>Side (L / R)</td><td>{covered ? `${ftin(req.left)} / ${ftin(req.right)}` : '—'}</td><td>{`${ftin(m.left)} / ${ftin(m.right)}`}</td></tr>
                    <tr><td>Rear</td><td>{covered ? ftin(req.rear) : '—'}</td><td>{add ? ftin(add.rearLeft) : ftin(m.rear)}{add?.short > 0 ? ' △1' : ''}</td></tr>
                    <tr><td>Height</td><td>{covered ? `${rules.maxHeight}'-0" MAX` : '—'}</td><td>{property?.stories ? `${property.stories} STORY` : '—'}</td></tr>
                    <tr><td>Lot coverage</td><td>{rowsBy.coverage?.need != null ? `${pct(rowsBy.coverage.pct)} · ${fmtSf(rowsBy.coverage.need)}` : '—'}</td><td>{coverageAfter != null ? `${pct(coverageAfter)} · ${fmtSf(r.totalFootprintSqft + addSf)}` : '—'}</td></tr>
                    <tr><td>FAR</td><td>{rowsBy.far?.need != null ? `${rowsBy.far.pct} · ${fmtSf(rowsBy.far.need)}` : '—'}</td><td>{living ? fmtSf(living + addSf) : '—'}</td></tr>
                  </tbody></table>
                </div>
                <div>
                  <div className="spx-h">Site data</div>
                  <table className="spx-t"><tbody>
                    <tr><td>Lot area</td><td>{fmtSf(lotSf)}</td></tr>
                    <tr><td>Lot dimensions</td><td>{r.lotWidth ? `${r.lotWidth}' × ${r.lotDepth}'` : '—'}</td></tr>
                    <tr><td>Flood zone</td><td>{floodZone ? `${floodZone}${/^(A|V)/i.test(String(floodZone)) ? ' · BFE TBD' : ''}` : '—'}</td></tr>
                    <tr><td>Exist. living area</td><td>{fmtSf(living)}</td></tr>
                    <tr><td>Proposed addition</td><td>{addSf ? fmtSf(addSf) : '—'}</td></tr>
                    <tr><td>Total living area</td><td>{living ? fmtSf(living + addSf) : '—'}</td></tr>
                  </tbody></table>
                </div>
                <div>
                  <div className="spx-h">Legend</div>
                  <div className="spx-s" style={{ display: 'grid', gridTemplateColumns: '38px 1fr', gap: '5px 8px', alignItems: 'center' }}>
                    <svg width="38" height="8"><line x1="0" y1="4" x2="38" y2="4" stroke={INK} strokeWidth="1.6" strokeDasharray="10 2 2 2 2 2" /></svg><span>Property line</span>
                    <svg width="38" height="8"><line x1="0" y1="4" x2="38" y2="4" stroke={INK} strokeWidth=".6" strokeDasharray="5 3" /></svg><span>Setback line</span>
                    <svg width="38" height="8"><line x1="0" y1="4" x2="38" y2="4" stroke={INK} strokeWidth=".6" strokeDasharray="12 3 3 3" /></svg><span>Centerline</span>
                    <svg width="38" height="10"><rect x="1" y="1" width="36" height="8" fill="url(#spx-ex)" stroke={INK} /></svg><span>Existing structure</span>
                    <svg width="38" height="10"><rect x="1" y="1" width="36" height="8" fill="url(#spx-pr)" stroke={INK} strokeWidth="1.4" /></svg><span>Proposed addition</span>
                    <svg width="38" height="10"><rect x="1" y="1" width="36" height="8" fill="url(#spx-cc)" stroke={INK} /></svg><span>Paving</span>
                  </div>
                </div>
                <div>
                  <div className="spx-h">General notes</div>
                  <ol className="spx-s" style={{ margin: 0, paddingLeft: '12px' }}>{notes.map((n) => <li key={n}>{n}</li>)}</ol>
                </div>
                {add?.short > 0 && (
                  <div className="spx-s" style={{ border: `1px solid ${INK}`, padding: '6px 8px' }}>
                    <b>△1</b> {`ADDITION ENCROACHES ${ftin(add.rearReq)} REAR SETBACK BY ${ftin(add.short)}. REDUCE DEPTH TO ${ftin(Math.max(0, add.depth - add.short))} OR RELOCATE.`}
                  </div>
                )}
              </div>

              {/* title block */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '16px 14px', borderBottom: `1px solid ${INK}` }}>
                  <img src="/images/brand/florencia-nunez-wordmark-espresso.webp" alt="Florencia Nuñez" style={{ width: '170px', height: 'auto', display: 'block' }} />
                  <div className="spx-s" style={{ marginTop: '8px' }}>Design direction · Real estate</div>
                  <div className="spx-s">Fort Lauderdale, FL</div>
                </div>
                <div className="spx-s" style={{ padding: '12px 14px', borderBottom: `1px solid ${INK}` }}>
                  <div style={{ color: '#6B5443' }}>Project</div>
                  <div style={{ fontSize: '9.5px', fontWeight: 600, marginTop: '2px' }}>{property?.address || '—'}</div>
                  <div>{[property?.city, [property?.state || 'FL', property?.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</div>
                  {subdivision && <div>{subdivision}</div>}
                  <div>{`Folio ${folio}`}</div>
                </div>
                <div className="spx-s" style={{ padding: '12px 14px', borderBottom: `1px solid ${INK}` }}>
                  <div style={{ color: '#6B5443' }}>Revisions</div>
                  <table className="spx-t" style={{ marginTop: '4px' }}><tbody>
                    <tr><td>No.</td><td>Date</td><td>Description</td></tr>
                    <tr><td>0</td><td>{dateShort}</td><td>Preliminary</td></tr>
                    {add?.short > 0 && <tr><td>△1</td><td>—</td><td>Setback revision</td></tr>}
                  </tbody></table>
                </div>
                <div style={{ flex: 1, padding: '12px 14px', borderBottom: `1px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div className="spx-s" style={{ border: `1px dashed ${LITE}`, width: '150px', height: '110px', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>Preliminary<br />Not for<br />construction</div>
                </div>
                <div className="spx-s" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderBottom: `1px solid ${INK}` }}>
                  <div style={{ padding: '6px 14px', borderRight: `1px solid ${INK}` }}><div style={{ color: '#6B5443' }}>Date</div>{dateLong}</div>
                  <div style={{ padding: '6px 14px' }}><div style={{ color: '#6B5443' }}>Scale</div>{`1" = ${plan.scaleFt}'-0"`}</div>
                  <div style={{ padding: '6px 14px', borderRight: `1px solid ${INK}`, borderTop: `1px solid ${INK}` }}><div style={{ color: '#6B5443' }}>Drawn</div>FN</div>
                  <div style={{ padding: '6px 14px', borderTop: `1px solid ${INK}` }}><div style={{ color: '#6B5443' }}>Checked</div>—</div>
                </div>
                <div style={{ padding: '10px 14px 14px' }}>
                  <div className="spx-s" style={{ color: '#6B5443' }}>Sheet title</div>
                  <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '.12em' }}>Site plan</div>
                  <div style={{ fontSize: '38px', fontWeight: 500, letterSpacing: '.02em', marginTop: '6px' }}>SP-1</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  , host);
}

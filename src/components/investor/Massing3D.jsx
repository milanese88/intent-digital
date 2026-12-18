import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { massingModel } from './massingModel.js';
import { fetchNearbyBuildings } from './parcelGeometry.js';
import { centroid } from './setbacksEngine.js';

/*
 * 3D view of the lot (Site & zoning → 3D). SketchUp-style massing built from the
 * same county shapes as the Plan view: lot, house and accessory footprints,
 * driveways, neighbors' buildings, and the buildable envelope (setbacks up to
 * the height limit, with the side yards stepping in above the threshold).
 * Loaded only when the 3D tab opens (React.lazy), so the rest of the Studio stays light.
 */

const C = { ink: '#1B130D', cap: '#6B5443', muted: '#8C7F76', line: '#E4DDD3', border: '#DCD3C7', burgundy: '#3A1418', onDark: '#FAF6F0', good: '#3F5A3A', bad: '#8B1E2D' };
const F = "'Inter Tight', 'Inter', sans-serif";

const CSS = `
.m3 { position: relative; width: 100%; aspect-ratio: 16 / 9; min-height: 360px; max-height: 600px; background: linear-gradient(#8fb6da 0%, #c9dcec 38%, #e6edf0 62%); overflow: hidden; border: 1px solid ${C.line}; font-family: ${F}; }
.m3 canvas { display: block; width: 100% !important; height: 100% !important; cursor: grab; touch-action: none; }
.m3 canvas:active { cursor: grabbing; }
.m3-bar { position: absolute; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.m3-seg { display: inline-flex; border: 1px solid ${C.border}; background: #fff; }
:is(#portal-root, .m3-root, body) .m3 .m3-seg button.m3-b { background: #fff !important; border: none !important; border-radius: 0 !important; min-height: 0 !important; height: 30px; padding: 0 11px !important; font-family: ${F} !important; font-size: 10px !important; font-weight: 400 !important; letter-spacing: .14em !important; text-transform: uppercase !important; color: ${C.muted} !important; cursor: pointer; box-shadow: none !important; }
:is(#portal-root, .m3-root, body) .m3 .m3-seg button.m3-b + button.m3-b { border-left: 1px solid ${C.border} !important; }
:is(#portal-root, .m3-root, body) .m3 .m3-seg button.m3-b[aria-pressed="true"] { background: ${C.ink} !important; color: ${C.onDark} !important; }
:is(#portal-root, .m3-root, body) .m3 button.m3-save { background: ${C.burgundy} !important; color: ${C.onDark} !important; border: none !important; border-radius: 0 !important; min-height: 0 !important; height: 32px; padding: 0 14px !important; font-family: ${F} !important; font-size: 10px !important; font-weight: 400 !important; letter-spacing: .16em !important; text-transform: uppercase !important; cursor: pointer; }
.m3-note { background: rgba(255,255,255,.9); padding: 6px 10px; font-size: 11.5px; color: #4A413A; line-height: 1.4; max-width: 340px; }
.m3-note b { font-weight: 500; }
.m3-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 13px; color: #4A413A; background: rgba(250,248,244,.7); text-align: center; padding: 20px; }
@media (max-width: 700px) { .m3 { aspect-ratio: 4 / 5; } .m3-note { max-width: 240px; } }
`;

const VIEWS = ['street', 'side', 'rear', 'top'];

function useWebGL() {
  return useMemo(() => {
    try {
      const c = document.createElement('canvas');
      return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
    } catch (e) { return false; }
  }, []);
}

export default function Massing3D({ r, geom, rules, plannedAddSqft = 0, stories = 1, address = '' }) {
  const host = useRef(null);
  const api = useRef(null);
  const ok = useWebGL();
  const [view, setView] = useState('street');
  const [layers, setLayers] = useState({ envelope: true, addition: true, neighbors: true });
  const [second, setSecond] = useState(false);
  // The site map only carries buildings right next to the lot; for the 3D view, add the
  // houses within about 60 m so big lots still show their neighbors.
  const [nearby, setNearby] = useState([]);
  useEffect(() => {
    let alive = true;
    setNearby([]);
    fetchNearbyBuildings(geom).then((b) => { if (alive) setNearby(b); }).catch(() => {});
    return () => { alive = false; };
  }, [geom]);
  const geom3d = useMemo(() => {
    if (!geom || !nearby.length) return geom;
    const have = (geom.buildings || []).map((b) => centroid(b));
    const extra = nearby.filter((b) => { const c = centroid(b); return !have.some((h) => Math.hypot(h.x - c.x, h.y - c.y) < 8); });
    return extra.length ? { ...geom, buildings: [...(geom.buildings || []), ...extra] } : geom;
  }, [geom, nearby]);
  const model = useMemo(() => massingModel({ r, geom: geom3d, rules, plannedAddSqft, stories, second }), [r, geom3d, rules, plannedAddSqft, stories, second]);

  // Build the scene whenever the model changes.
  useEffect(() => {
    if (!ok || !host.current || !model) return undefined;
    const el = host.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xe3ebef, model.span * 3.2, model.span * 9);
    const cam = new THREE.PerspectiveCamera(30, 1, 1, model.span * 20);
    const V = model.view || { center: model.center, span: model.span };
    const target = new THREE.Vector3(V.center.x, 3, V.center.z - 4);

    scene.add(new THREE.HemisphereLight(0xeaf2fb, 0xb9b39a, 1.25));
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.2);
    sun.position.set(model.center.x + 120, 170, model.center.z + 90);
    sun.target.position.copy(target);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sb = model.span * 1.6;
    Object.assign(sun.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb, near: 10, far: 900 });
    sun.shadow.bias = -0.0004;
    scene.add(sun, sun.target);

    const groups = { envelope: new THREE.Group(), addition: new THREE.Group(), neighbors: new THREE.Group(), base: new THREE.Group() };
    Object.values(groups).forEach((g) => scene.add(g));
    const disposables = [];
    const EDGE = new THREE.LineBasicMaterial({ color: 0x1b1b1b });
    disposables.push(EDGE);
    const mat = (color, o = {}) => { const m = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, ...o }); disposables.push(m); return m; };
    const add = (group, geomObj, material, { edges = true, shadow = true, receive = true, edgeMat = EDGE } = {}) => {
      disposables.push(geomObj);
      const m = new THREE.Mesh(geomObj, material);
      m.castShadow = shadow; m.receiveShadow = receive;
      group.add(m);
      if (edges) { const eg = new THREE.EdgesGeometry(geomObj, 20); disposables.push(eg); m.add(new THREE.LineSegments(eg, edgeMat)); }
      return m;
    };
    // footprint (r, v) -> extruded prism from y0 to y1; scene x = r, z = -v (street in front)
    const prism = (pts, y0, y1) => {
      const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.r, p.v)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.translate(0, y0, 0);
      g.scale(1, 1, 1);
      return g;
    };
    const flat = (pts, y) => {
      const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.r, p.v)));
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      g.translate(0, y, 0);
      return g;
    };
    const hipRoof = (rc, y, h, over) => {
      const a = rc.rMin - over, b = rc.rMax + over, c = rc.vMin - over, d = rc.vMax + over;
      const alongR = b - a >= d - c;
      const inset = (alongR ? d - c : b - a) / 2;
      const P = (rr, vv, yy) => [rr, yy, -vv];
      const ridge = alongR
        ? [P(a + inset, (c + d) / 2, y + h), P(b - inset, (c + d) / 2, y + h)]
        : [P((a + b) / 2, c + inset, y + h), P((a + b) / 2, d - inset, y + h)];
      const k = [P(a, c, y), P(b, c, y), P(b, d, y), P(a, d, y)];
      const tri = alongR
        ? [k[0], k[1], ridge[1], k[0], ridge[1], ridge[0], k[1], k[2], ridge[1], k[2], k[3], ridge[0], k[2], ridge[0], ridge[1], k[3], k[0], ridge[0]]
        : [k[0], k[1], ridge[0], k[1], k[2], ridge[1], k[1], ridge[1], ridge[0], k[2], k[3], ridge[1], k[3], k[0], ridge[0], k[3], ridge[0], ridge[1]];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flat(), 3));
      g.computeVertexNormals();
      return g;
    };

    // ground, street, sidewalk
    const big = model.span * 30;
    add(groups.base, new THREE.PlaneGeometry(big, big).rotateX(-Math.PI / 2).translate(model.center.x, -0.06, model.center.z), mat(0x9db57a), { edges: false, shadow: false });
    if (model.street) {
      const s = model.street;
      add(groups.base, flat(s.sidewalk, 0.02), mat(0xd9d6cf), { edges: false, shadow: false });
      add(groups.base, flat(s.road, 0.01), mat(0x7d7f80), { edges: false, shadow: false });
      for (const dash of s.dashes) add(groups.base, flat(dash, 0.03), mat(0xf2e7b8), { edges: false, shadow: false });
    }
    // lot and property line
    add(groups.base, flat(model.lot, 0.04), mat(0xa9c283), { edges: false, shadow: false });
    const plPts = [...model.lot, model.lot[0]].map((p) => new THREE.Vector3(p.r, 0.15, -p.v));
    const plg = new THREE.BufferGeometry().setFromPoints(plPts); disposables.push(plg);
    const plm = new THREE.LineBasicMaterial({ color: 0x3a1418 }); disposables.push(plm);
    groups.base.add(new THREE.Line(plg, plm));
    // driveways
    for (const d of model.driveways) add(groups.base, flat(d, 0.08), mat(0xcfccc4), { edges: false, shadow: false });

    // house: walls, windows on street-facing walls, hip or flat roof
    const STUCCO = mat(0xf3efe6); const TILE = mat(0xa9654c); const GLASS = mat(0x37505f); const FRAME = mat(0xffffff); const DOOR = mat(0x6d4a32);
    if (model.house) {
      const h = model.house;
      add(groups.base, prism(h.pts, 0, h.wallTop), STUCCO);
      if (h.roof === 'hip') add(groups.base, hipRoof(h.rect, h.wallTop, h.roofRise, 2), TILE);
      else add(groups.base, prism(h.roofPts, h.wallTop, h.wallTop + 1.2), TILE);
      for (const w of h.openings) {
        const g = new THREE.BoxGeometry(w.width, w.height, 0.35);
        const m = add(groups.base, g, w.door ? DOOR : GLASS, { edges: true, shadow: false });
        m.position.set(w.x, w.y, w.z); m.rotation.y = w.rot;
        const fg = new THREE.BoxGeometry(w.width + 0.6, w.height + 0.6, 0.2);
        const fm = add(groups.base, fg, FRAME, { edges: false, shadow: false });
        fm.position.set(w.x - Math.sin(w.rot) * 0.05, w.y, w.z - Math.cos(w.rot) * 0.05); fm.rotation.y = w.rot;
      }
      if (h.upper) {
        add(groups.base, prism(h.upper.pts, h.upper.y0, h.upper.y1), mat(h.upper.fits ? 0xdbe7ef : 0xe7c4c4, { transparent: true, opacity: 0.92 }));
      }
    }
    for (const a of model.accessory) { add(groups.base, prism(a, 0, 9), mat(0xeae5dc)); add(groups.base, prism(a, 9, 9.6), mat(0xa39d94)); }

    // planned addition (from Deal)
    if (model.addition) {
      const ad = model.addition;
      add(groups.addition, prism(ad.pts, 0, ad.height), mat(ad.fits ? 0xe8cfd2 : 0xe9b9b9));
      add(groups.addition, prism(ad.roofPts, ad.height, ad.height + 0.8), mat(0x8e5560));
    }

    // neighbors' buildings
    for (const n of model.neighbors) {
      add(groups.neighbors, prism(n.pts, 0, 10), mat(0xf2f0ec));
      add(groups.neighbors, n.rect && n.simple ? hipRoof(n.rect, 10, 6, 1.5) : prism(n.pts, 10, 11), mat(0xa7a29a));
    }

    // buildable envelope (glass with dashed edges)
    if (model.envelope) {
      const e = model.envelope;
      const shape = new THREE.Shape(e.section.map(([x, y]) => new THREE.Vector2(x, y)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: e.vMax - e.vMin, bevelEnabled: false });
      g.translate(0, 0, -e.vMax);
      disposables.push(g);
      const glass = new THREE.MeshBasicMaterial({ color: 0x8fc0e0, transparent: true, opacity: 0.13, depthWrite: false }); disposables.push(glass);
      groups.envelope.add(new THREE.Mesh(g, glass));
      const eg = new THREE.EdgesGeometry(g); disposables.push(eg);
      const dm = new THREE.LineDashedMaterial({ color: 0x1f5f8b, dashSize: 2, gapSize: 1 }); disposables.push(dm);
      const lines = new THREE.LineSegments(eg, dm); lines.computeLineDistances();
      groups.envelope.add(lines);
      const foot = flat([{ r: e.rMin, v: e.vMin }, { r: e.rMax, v: e.vMin }, { r: e.rMax, v: e.vMax }, { r: e.rMin, v: e.vMax }], 0.12);
      const fm = new THREE.MeshBasicMaterial({ color: 0x8fc0e0, transparent: true, opacity: 0.22, depthWrite: false }); disposables.push(fm, foot);
      groups.envelope.add(new THREE.Mesh(foot, fm));
    }

    // a few palms near the street for scale (decor)
    const palm = (x, z, hgt) => {
      add(groups.base, new THREE.CylinderGeometry(0.5, 0.8, hgt, 8).translate(x, hgt / 2, z), mat(0x8b7356), { edges: false });
      for (let i = 0; i < 9; i++) {
        const g = new THREE.ConeGeometry(1.3, 10, 4); g.translate(0, 5, 0); g.rotateZ(-1.15); g.rotateY((i / 9) * Math.PI * 2); g.translate(x, hgt, z);
        add(groups.base, g, mat(0x4f7a3a), { edges: false });
      }
    };
    for (const p of model.palms) palm(p.r, -p.v, p.h);

    // camera presets
    const placements = {
      street: [V.center.x + V.span * 0.68, V.span * 0.5, V.center.z + V.span * 1.12],
      side: [V.center.x + V.span * 1.35, V.span * 0.42, V.center.z - V.span * 0.05],
      rear: [V.center.x - V.span * 0.6, V.span * 0.5, V.center.z - V.span * 1.15],
      top: [V.center.x, V.span * 2.4, V.center.z + 0.01]
    };
    const controls = new OrbitControls(cam, renderer.domElement);
    controls.target.copy(target);
    controls.enableDamping = false;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = V.span * 0.35;
    controls.maxDistance = V.span * 5;

    const render = () => renderer.render(scene, cam);
    const resize = () => {
      const w = el.clientWidth || 800; const hh = el.clientHeight || 500;
      renderer.setSize(w, hh, false);
      cam.aspect = w / hh; cam.updateProjectionMatrix(); render();
    };
    const go = (name) => { cam.position.set(...placements[name]); cam.lookAt(target); controls.update(); render(); };
    controls.addEventListener('change', render);
    const ro = new ResizeObserver(resize); ro.observe(el);
    resize();
    go(api.current?.view || 'street');

    api.current = {
      view: api.current?.view || 'street',
      go: (name) => { api.current.view = name; go(name); },
      setLayer: (key, on) => { groups[key].visible = on; render(); },
      snapshot: () => { render(); return renderer.domElement.toDataURL('image/png'); }
    };
    Object.entries(layers).forEach(([k, on]) => { groups[k].visible = on; });
    render();

    return () => {
      ro.disconnect();
      controls.dispose();
      disposables.forEach((d) => d.dispose && d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === el) el.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, model]);

  useEffect(() => { if (api.current) Object.entries(layers).forEach(([k, on]) => api.current.setLayer(k, on)); }, [layers]);

  const pick = (name) => { setView(name); api.current?.go(name); };
  const save = () => {
    const url = api.current?.snapshot();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `3d-${String(address || 'site').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${view}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  };

  if (!ok) return <div className="m3"><style>{CSS}</style><div className="m3-msg">This browser can&rsquo;t show 3D (WebGL is off). The Plan and Aerial views have the same numbers.</div></div>;
  if (!model) return <div className="m3"><style>{CSS}</style><div className="m3-msg">The 3D view needs the lot outline from the county map. It isn&rsquo;t available for this property yet.</div></div>;

  const fit = model.secondCheck;
  return (
    <div className="m3" ref={host} aria-label={`3D view of ${address || 'the lot'}`} role="img">
      <style>{CSS}</style>
      <div className="m3-bar" style={{ left: 12, top: 12 }}>
        <div className="m3-seg" role="group" aria-label="Camera">
          {VIEWS.map((v) => <button key={v} type="button" className="m3-b" aria-pressed={view === v} onClick={() => pick(v)}>{v}</button>)}
        </div>
      </div>
      <div className="m3-bar" style={{ right: 12, top: 12 }}>
        <button type="button" className="m3-save" onClick={save}>Save image</button>
      </div>
      <div className="m3-bar" style={{ left: 12, bottom: 12, right: 12, justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <div className="m3-seg" role="group" aria-label="Layers">
            <button type="button" className="m3-b" aria-pressed={layers.envelope} onClick={() => setLayers((l) => ({ ...l, envelope: !l.envelope }))}>Envelope</button>
            {model.addition && <button type="button" className="m3-b" aria-pressed={layers.addition} onClick={() => setLayers((l) => ({ ...l, addition: !l.addition }))}>Addition</button>}
            <button type="button" className="m3-b" aria-pressed={layers.neighbors} onClick={() => setLayers((l) => ({ ...l, neighbors: !l.neighbors }))}>Neighbors</button>
          </div>
          {model.house && <div className="m3-seg" role="group" aria-label="Try a second story"><button type="button" className="m3-b" aria-pressed={!second} onClick={() => setSecond(false)}>1 story</button><button type="button" className="m3-b" aria-pressed={second} onClick={() => setSecond(true)}>Try 2nd story</button></div>}
        </div>
        <div className="m3-note">
          {second && fit ? <><b style={{ color: fit.fits ? C.good : C.bad }}>{fit.fits ? 'A second story fits.' : 'A second story doesn\u2019t fit as drawn.'}</b> {fit.text}</> : <>Drag to turn, scroll to zoom. Lot and buildings from the county map, ±2 ft{model.addition ? '; the addition from Deal' : ''}. Windows and palms are illustrative.</>}
        </div>
      </div>
    </div>
  );
}

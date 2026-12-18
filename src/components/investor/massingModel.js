/*
 * Turns the setbacks finder's result into simple 3D shapes, all in the lot's
 * street frame (r = along the street to the right, v = into the lot, feet).
 * Pure data: Massing3D.jsx draws it. Scene mapping: x = r, z = -v, y = up.
 */

const STORY = 10; // wall height per story, ft

const area = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i]; const q = pts[(i + 1) % pts.length]; a += p.r * q.v - q.r * p.v; }
  return a / 2;
};
const rectOf = (pts) => ({
  rMin: Math.min(...pts.map((p) => p.r)), rMax: Math.max(...pts.map((p) => p.r)),
  vMin: Math.min(...pts.map((p) => p.v)), vMax: Math.max(...pts.map((p) => p.v))
});
const rectPts = (rc) => [{ r: rc.rMin, v: rc.vMin }, { r: rc.rMax, v: rc.vMin }, { r: rc.rMax, v: rc.vMax }, { r: rc.rMin, v: rc.vMax }];
const inside = (pt, poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]; const b = poly[j];
    if ((a.v > pt.v) !== (b.v > pt.v) && pt.r < ((b.r - a.r) * (pt.v - a.v)) / (b.v - a.v) + a.r) c = !c;
  }
  return c;
};
const centroid = (pts) => ({ r: pts.reduce((s, p) => s + p.r, 0) / pts.length, v: pts.reduce((s, p) => s + p.v, 0) / pts.length });
const clean = (pts) => {
  const out = (pts || []).filter((p) => p && Number.isFinite(p.r) && Number.isFinite(p.v));
  if (out.length > 3 && Math.hypot(out[0].r - out[out.length - 1].r, out[0].v - out[out.length - 1].v) < 0.01) out.pop();
  return out;
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** A thick ribbon (polygons) along a polyline, for driveways drawn as center lines. */
function ribbon(line, width = 10) {
  const out = [];
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]; const b = line[i + 1];
    const len = Math.hypot(b.r - a.r, b.v - a.v);
    if (len < 0.5) continue;
    const nr = (-(b.v - a.v) / len) * (width / 2); const nv = ((b.r - a.r) / len) * (width / 2);
    out.push([{ r: a.r + nr, v: a.v + nv }, { r: b.r + nr, v: b.v + nv }, { r: b.r - nr, v: b.v - nv }, { r: a.r - nr, v: a.v - nv }]);
  }
  return out;
}

/** Windows (and one front door) on walls at least 10 ft long. */
function openings(pts, { wallTop }) {
  const ccw = area(pts) > 0;
  const out = [];
  let door = null;
  let bestFront = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.r - a.r, b.v - a.v);
    if (len < 10) return;
    const tr = (b.r - a.r) / len; const tv = (b.v - a.v) / len;
    // outward normal
    const nr = ccw ? tv : -tv; const nv = ccw ? -tr : tr;
    const rot = Math.atan2(nr, -nv);
    const n = Math.max(1, Math.floor((len - 6) / 9));
    const step = (len - 6) / n;
    const slots = [];
    for (let k = 0; k < n; k++) slots.push(3 + step * (k + 0.5));
    const facesStreet = nv < -0.7;
    if (facesStreet && len > bestFront) { bestFront = len; door = { i, slot: Math.floor(slots.length / 2) }; }
    slots.forEach((d, k) => out.push({ edge: i, k, at: d, a, tr, tv, nr, nv, rot }));
  });
  return out.map((o) => {
    const isDoor = door && o.edge === door.i && o.k === door.slot;
    const r = o.a.r + o.tr * o.at + o.nr * 0.2; const v = o.a.v + o.tv * o.at + o.nv * 0.2;
    return isDoor
      ? { door: true, width: 3.4, height: 7, x: r, y: 3.5, z: -v, rot: o.rot }
      : { door: false, width: 4.5, height: Math.min(4.2, wallTop - 5), x: r, y: 3 + Math.min(4.2, wallTop - 5) / 2, z: -v, rot: o.rot };
  });
}

/**
 * @param r      computeSetbacks() result (needs r.drawing, r.envelope, r.frame)
 * @param geom   fetchSiteGeometry() result (buildings in feet {x,y}) for neighbors
 * @param rules  resolveRules() result (maxHeight, side, sideHeightThreshold, sideExtraPerFootAbove)
 */
export function massingModel({ r, geom, rules, plannedAddSqft = 0, stories = 1, second = false } = {}) {
  const d = r?.drawing;
  if (!d || !d.lot || d.lot.length < 3 || !d.lotRect) return null;
  const lot = clean(d.lot);
  const lr = d.lotRect;
  const lotW = lr.rMax - lr.rMin; const lotD = lr.vMax - lr.vMin;
  const span = Math.max(lotW, lotD) + 40;
  const center = { x: (lr.rMin + lr.rMax) / 2, z: -(lr.vMin + lr.vMax) / 2 };
  const maxH = Number(rules?.maxHeight) || 35;
  const thr = Number(rules?.sideHeightThreshold) || null;
  const extra = Number(rules?.sideExtraPerFootAbove) || 0;

  // street along the front line (v < 0)
  const r0 = lr.rMin - span * 4; const r1 = lr.rMax + span * 4;
  const band = (v0, v1) => [{ r: r0, v: v0 }, { r: r1, v: v0 }, { r: r1, v: v1 }, { r: r0, v: v1 }];
  const dashes = [];
  for (let x = r0; x < r1; x += 22) dashes.push([{ r: x, v: -23.3 }, { r: x + 10, v: -23.3 }, { r: x + 10, v: -22.7 }, { r: x, v: -22.7 }]);
  const street = { road: band(-38, -8), sidewalk: band(-7, -2), dashes };

  // house
  let house = null;
  const hp = clean(d.house);
  const wallTop = STORY * Math.max(1, Number(stories) || 1) * (second ? 2 : 1);
  if (hp.length >= 3) {
    const rect = d.houseRect || rectOf(hp);
    const rectArea = (rect.rMax - rect.rMin) * (rect.vMax - rect.vMin);
    const simple = rectArea > 0 && Math.abs(area(hp)) / rectArea > 0.85;
    const roofRise = Math.min(8, 0.28 * Math.min(rect.rMax - rect.rMin, rect.vMax - rect.vMin));
    house = {
      pts: hp,
      rect,
      wallTop,
      roof: simple ? 'hip' : 'flat',
      roofRise,
      roofPts: hp,
      openings: openings(hp, { wallTop: STORY }),
      upper: null
    };
    if (second) house.upper = { pts: hp, y0: STORY, y1: wallTop, fits: true };
  }

  // second-story check: height and side yards at that height
  let secondCheck = null;
  if (house) {
    // a second story with the same roof; if that tops the height limit, try a lower-pitch roof
    let rise = house.roofRise;
    let lowRoof = false;
    if (STORY * 2 + rise > maxH && maxH - STORY * 2 >= 2) { rise = maxH - STORY * 2; lowRoof = true; }
    const H = STORY * 2 + rise;
    const storiesOk = !(Number(rules?.maxStories) && Number(rules.maxStories) < 2);
    const needSide = (Number(rules?.side) || 5) + (thr ? Math.max(0, H - thr) * extra : 0);
    const m = r.measured || {};
    const sides = [m.left, m.right].filter((x) => Number.isFinite(x));
    const tightest = sides.length ? Math.min(...sides) : null;
    const heightKnown = Number(rules?.maxHeight) > 0;
    const heightOk = !heightKnown || H <= maxH;
    const sideOk = tightest == null ? true : tightest >= needSide - 0.5;
    const fits = heightOk && sideOk && storiesOk;
    const frac = extra === 0.5 ? '½' : Math.abs(extra - 1 / 3) < 1e-6 ? '⅓' : String(Math.round(extra * 100) / 100);
    const parts = [heightKnown ? `About ${Math.round(H)} ft tall of ${maxH} ft allowed${lowRoof ? ', with a lower-pitch roof' : ''}.` : `About ${Math.round(H)} ft tall; the code didn\u2019t give a height limit, so check it.`];
    if (thr && extra) parts.push(`At that height each side needs ${Math.round(needSide * 10) / 10} ft (${rules.side ?? 5} ft plus ${frac} ft per foot above ${thr} ft).`);
    if (tightest != null) parts.push(sideOk ? `The house has ${Math.round(tightest * 10) / 10} ft on its tightest side.` : `The house has only ${Math.round(tightest * 10) / 10} ft on its tightest side, so the upper floor would need to step in about ${Math.ceil(needSide - tightest)} ft.`);
    secondCheck = { fits, height: H, needSide, tightest, text: parts.join(' ') };
    if (house.upper) house.upper.fits = fits;
    if (second && lowRoof) house.roofRise = rise;
  }

  // planned addition, behind the house inside the envelope
  let addition = null;
  const env = r.envelope;
  const sq = Number(plannedAddSqft) || 0;
  if (sq > 0 && house && env && env.valid) {
    const hr = house.rect;
    const envW = env.rMax - env.rMin;
    const behind = Math.max(0, env.vMax - Math.max(hr.vMax, env.vMin));
    let w = clamp(Math.sqrt(sq * 1.5), 12, Math.max(12, envW));
    let depth = sq / w;
    if (behind > 0 && depth > behind) { depth = behind; w = Math.min(envW, sq / depth); }
    const rc = clamp((hr.rMin + hr.rMax) / 2, env.rMin + w / 2, env.rMax - w / 2);
    const v0 = Math.max(hr.vMax, env.vMin);
    const rect = { rMin: rc - w / 2, rMax: rc + w / 2, vMin: v0, vMax: v0 + depth };
    const fits = r.addition ? r.addition.fit === 'fits' : sq <= (r.room?.behind || 0);
    addition = {
      sqft: sq,
      pts: rectPts(rect),
      roofPts: rectPts({ rMin: rect.rMin - 0.8, rMax: rect.rMax + 0.8, vMin: rect.vMin, vMax: rect.vMax + 0.8 }),
      height: STORY - 1,
      fits
    };
  }

  // buildable envelope: setbacks up to the height limit, sides stepping in above the threshold
  let envelope = null;
  if (env && env.valid) {
    const rise = thr && extra ? Math.max(0, maxH - thr) * extra : 0;
    const halfW = (env.rMax - env.rMin) / 2;
    const step = Math.min(rise, halfW - 1);
    const section = step > 0
      ? [[env.rMin, 0], [env.rMax, 0], [env.rMax, thr], [env.rMax - step, maxH], [env.rMin + step, maxH], [env.rMin, thr]]
      : [[env.rMin, 0], [env.rMax, 0], [env.rMax, maxH], [env.rMin, maxH]];
    envelope = { section, vMin: env.vMin, vMax: env.vMax, rMin: env.rMin, rMax: env.rMax, height: maxH };
  }

  // driveways
  const driveways = [];
  for (const line of d.driveways || []) {
    const pts = clean(line);
    if (pts.length < 2) continue;
    const closed = line.length > 3 && Math.hypot(line[0].r - line[line.length - 1].r, line[0].v - line[line.length - 1].v) < 1;
    if (closed && pts.length >= 3) driveways.push(pts);
    else driveways.push(...ribbon(pts));
  }

  // neighbors' buildings (not on this lot), within reach of the camera
  const neighbors = [];
  const f = r.frame;
  if (f && Array.isArray(geom?.buildings)) {
    const toRV = (p) => ({ r: (p.x - f.o.x) * f.rdir.x + (p.y - f.o.y) * f.rdir.y, v: (p.x - f.o.x) * f.n.x + (p.y - f.o.y) * f.n.y });
    for (const b of geom.buildings) {
      if (!Array.isArray(b) || b.length < 3) continue;
      const pts = clean(b.map(toRV));
      if (pts.length < 3) continue;
      const c = centroid(pts);
      if (inside(c, lot)) continue;
      if (Math.abs(c.r - (lr.rMin + lr.rMax) / 2) > span * 1.6 || Math.abs(c.v - (lr.vMin + lr.vMax) / 2) > span * 1.6) continue;
      const rect = rectOf(pts);
      const ra = (rect.rMax - rect.rMin) * (rect.vMax - rect.vMin);
      neighbors.push({ pts, rect, simple: ra > 0 && Math.abs(area(pts)) / ra > 0.85, d: Math.hypot(c.r - (lr.rMin + lr.rMax) / 2, c.v - (lr.vMin + lr.vMax) / 2) });
    }
    // nearest first, so the houses next door always make the cut
    neighbors.sort((a, b) => a.d - b.d).splice(30);
  }

  const accessory = (d.accessory || []).map(clean).filter((a) => a.length >= 3);
  const palms = [
    { r: lr.rMin + 4, v: lr.vMin + 6, h: 24 },
    { r: lr.rMax - 5, v: lr.vMax - 6, h: 22 }
  ];

  // camera framing: on big lots frame the house and the street in front of it, not the whole lot
  let view = { center, span };
  if (house && span > 150) {
    const hr = house.rect;
    const vC = Math.max(0, hr.vMax) / 2;
    const vs = Math.min(span, Math.max(110, Math.max(hr.rMax - hr.rMin, hr.vMax) + 60));
    view = { center: { x: (hr.rMin + hr.rMax) / 2, z: -vC }, span: vs };
  }

  return { lot, street, house, accessory, driveways, neighbors, addition, envelope, secondCheck, palms, center, span, view };
}

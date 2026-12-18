/**
 * Setbacks engine
 * ---------------
 * Turns a lot outline, the buildings on it and the city's rules into:
 *  - which side faces the street (front), the rear, left and right, corner or not
 *  - today's distance from the house to each lot line
 *  - the zone where you're allowed to build (the setback envelope)
 *  - room left on the ground (inside the setbacks and under lot coverage) and in floor area (FAR)
 *  - whether a planned addition fits
 *
 * Works in feet in a local frame: v = depth from the front line into the lot,
 * r = across the lot (left to right as seen from the street). Lots are treated as
 * their bounding rectangle in that frame; irregular lots are flagged.
 * Pure functions, no network. Estimates for analysis only.
 */
import { bandFor, rulesForLot, ftFraction } from './setbackRules.js';

const FT_PER_M = 3.28084;

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
export function projector(lat0, lng0) {
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111320 * FT_PER_M;
  const ky = 110540 * FT_PER_M;
  return ([lng, lat]) => ({ x: (lng - lng0) * kx, y: (lat - lat0) * ky });
}

/** Inverse of projector: feet back to [lng, lat]. */
export function unprojector(lat0, lng0) {
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111320 * FT_PER_M;
  const ky = 110540 * FT_PER_M;
  return ({ x, y }) => [lng0 + x / kx, lat0 + y / ky];
}

/** Shortest distance from point p to segment a-b, and the closest point. */
function segDist(p, a, b) {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const L = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L));
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { d: Math.hypot(p.x - q.x, p.y - q.y), q };
}

/** Distance from an edge's midpoint to the nearest street that lies on its outer side (ft), or null. */
export function streetDistance(edge, streets = []) {
  let best = null;
  streets.forEach((line) => {
    for (let i = 0; i < line.length - 1; i += 1) {
      const { d, q } = segDist(edge.mid, line[i], line[i + 1]);
      const outward = (q.x - edge.mid.x) * edge.out.x + (q.y - edge.mid.y) * edge.out.y;
      if (outward > 0 && outward >= d * 0.7 && (best == null || d < best)) best = d;
    }
  });
  return best;
}

export function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}
export const area = (pts) => Math.abs(signedArea(pts));

export function centroid(pts) {
  const a = signedArea(pts);
  if (!a) return pts.reduce((s, p) => ({ x: s.x + p.x / pts.length, y: s.y + p.y / pts.length }), { x: 0, y: 0 });
  let cx = 0; let cy = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const p = pts[i]; const q = pts[(i + 1) % pts.length];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f; cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function pointInPolygon(pt, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const a = pts[i]; const b = pts[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Drops the closing duplicate vertex and near-duplicate points; makes the ring counter-clockwise. */
export function cleanRing(pts) {
  const out = [];
  pts.forEach((p) => {
    const last = out[out.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.3) out.push(p);
  });
  if (out.length > 2 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < 0.3) out.pop();
  return signedArea(out) < 0 ? out.reverse() : out;
}

function edgesOf(pts) {
  return pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x; const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    // ring is CCW, so the outward normal of a->b is (dy, -dx)
    return { i, a, b, len, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, out: { x: dy / len, y: -dx / len }, dir: { x: dx / len, y: dy / len } };
  });
}

// ---------------------------------------------------------------------------
// Lot reading: which edges face a street (no neighbour parcel beyond them)
// ---------------------------------------------------------------------------
export function classifyEdges(lot, neighbours = [], probeFt = 12, streets = []) {
  return edgesOf(lot).map((e) => {
    const probe = { x: e.mid.x + e.out.x * probeFt, y: e.mid.y + e.out.y * probeFt };
    const neighbour = neighbours.some((n) => pointInPolygon(probe, n));
    const street = streets.length ? streetDistance(e, streets) : null;
    return { ...e, open: !neighbour && e.len >= 12, street, onStreet: street != null && street <= 90 && e.len >= 12 };
  });
}

/**
 * Picks the front edge: the open edge closest to the address point (geocoded points
 * sit near the street), else the longest open edge, else the edge closest to the point.
 */
export function pickFront(edges, addressPt, forcedIndex = null) {
  if (forcedIndex != null && edges[forcedIndex]) return edges[forcedIndex];
  // Best evidence: the lot line that faces a real street (street map). Nearest street wins;
  // on a corner, the shorter street side is the front, as codes usually define it.
  const onStreet = edges.filter((e) => e.onStreet);
  if (onStreet.length) {
    const nearest = Math.min(...onStreet.map((e) => e.street));
    const candidates = onStreet.filter((e) => e.street <= nearest + 15);
    return [...candidates].sort((a, b) => a.len - b.len)[0];
  }
  const dist = (e) => (addressPt ? Math.hypot(e.mid.x - addressPt.x, e.mid.y - addressPt.y) : -e.len);
  const open = edges.filter((e) => e.open);
  const pool = open.length ? open : edges.filter((e) => e.len >= 12);
  return [...(pool.length ? pool : edges)].sort((a, b) => dist(a) - dist(b))[0];
}

/** Frame with v pointing into the lot from the front line, r to the right as seen from the street. */
function frameFrom(front) {
  const n = { x: -front.out.x, y: -front.out.y };
  const rdir = { x: n.y, y: -n.x };
  const o = front.mid;
  return (p) => ({ r: (p.x - o.x) * rdir.x + (p.y - o.y) * rdir.y, v: (p.x - o.x) * n.x + (p.y - o.y) * n.y });
}

const extents = (pts) => ({
  rMin: Math.min(...pts.map((p) => p.r)),
  rMax: Math.max(...pts.map((p) => p.r)),
  vMin: Math.min(...pts.map((p) => p.v)),
  vMax: Math.max(...pts.map((p) => p.v))
});

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
/**
 * @param lot          lot ring in feet {x,y}[] (see projector), or null
 * @param buildings    building rings in feet [{x,y}[]], any order
 * @param neighbours   neighbouring parcel rings in feet
 * @param addressPt    address point in feet
 * @param rules        resolveRules() result (covered === true) or null
 * @param lotSqftFallback  county land sq ft when there is no outline
 * @param livingSqft   heated / living area (for floor area ratio)
 * @param options      { frontIndex, waterfront: true|false|null, corner: true|false|null, survey: {front, rear, left, right}, plannedAddSqft }
 */
export function computeSetbacks({
  lot = null,
  buildings = [],
  neighbours = [],
  addressPt = null,
  streets = [],
  driveways = [],
  rules = null,
  lotSqftFallback = null,
  livingSqft = null,
  options = {}
} = {}) {
  const out = { hasGeometry: false, warnings: [], rows: [] };
  const lotArea = lot && lot.length >= 3 ? area(lot) : null;
  const lotSqft = lotArea || (Number(lotSqftFallback) > 0 ? Number(lotSqftFallback) : null);
  out.lotSqft = lotSqft ? Math.round(lotSqft) : null;

  // Buildings on this lot: centroid inside the lot. Largest is the house.
  let onLot = [];
  if (lot) onLot = buildings.filter((b) => b.length >= 3 && pointInPolygon(centroid(b), lot)).sort((a, b) => area(b) - area(a));
  const house = onLot[0] || null;
  const accessory = onLot.slice(1);
  const footprintSqft = onLot.reduce((s, b) => s + area(b), 0);
  out.houseFootprintSqft = house ? Math.round(area(house)) : null;
  out.totalFootprintSqft = onLot.length ? Math.round(footprintSqft) : null;
  out.accessoryCount = accessory.length;

  // ---- Orientation
  let req = null;
  let measured = { front: null, rear: null, left: null, right: null };
  let lotRect = null;
  let houseRect = null;
  let frame = null;
  let corner = options.corner ?? null;
  let waterfront = options.waterfront ?? null;
  let cornerSide = null; // 'left' | 'right'

  if (lot && lot.length >= 3) {
    out.hasGeometry = true;
    const edges = classifyEdges(lot, neighbours, 12, streets);
    out.frontFrom = options.frontIndex != null ? 'you' : edges.some((e) => e.onStreet) ? 'street map' : 'parcel map';
    const front = pickFront(edges, addressPt, options.frontIndex);
    frame = frameFrom(front);
    const lotPts = lot.map(frame);
    lotRect = extents(lotPts);
    out.frontIndex = front.i;
    out.edgeCount = edges.length;
    out.lotWidth = Math.round(lotRect.rMax - lotRect.rMin);
    out.lotDepth = Math.round(lotRect.vMax - lotRect.vMin);
    const rectArea = (lotRect.rMax - lotRect.rMin) * (lotRect.vMax - lotRect.vMin);
    out.irregular = rectArea > 0 && lotArea / rectArea < 0.88;
    if (out.irregular) out.warnings.push('The lot isn\u2019t a simple rectangle, so distances are read against its outer edges. A survey gives the exact numbers.');

    // Which other edges are open: a side street (corner) or water behind
    const nDir = { x: -front.out.x, y: -front.out.y };
    const openOthers = edges.filter((e) => e.open && e.i !== front.i);
    const facing = (e) => e.out.x * nDir.x + e.out.y * nDir.y; // +1 = faces away from street (rear)
    const hasStreetData = edges.some((e) => e.street != null);
    const sideOpen = hasStreetData
      ? edges.filter((e) => e.i !== front.i && e.onStreet && Math.abs(facing(e)) < 0.5)
      : openOthers.filter((e) => Math.abs(facing(e)) < 0.5);
    // Open behind the house with no street there: most likely a canal
    const rearOpen = openOthers.some((e) => facing(e) > 0.5 && !e.onStreet);
    if (corner == null) corner = sideOpen.length > 0;
    if (corner && sideOpen.length) {
      const mid = frame(sideOpen[0].mid);
      cornerSide = mid.r > (lotRect.rMin + lotRect.rMax) / 2 ? 'right' : 'left';
    }
    if (waterfront == null) waterfront = rearOpen;
    out.rearOpen = rearOpen;

    if (house) {
      houseRect = extents(house.map(frame));
      measured = {
        front: houseRect.vMin - lotRect.vMin,
        rear: lotRect.vMax - houseRect.vMax,
        left: houseRect.rMin - lotRect.rMin,
        right: lotRect.rMax - houseRect.rMax
      };
    } else {
      out.warnings.push('No building outline found on this lot in the footprint map. Enter the survey distances to measure the house.');
    }
    const n = { x: -front.out.x, y: -front.out.y };
    out.frame = { o: front.mid, n, rdir: { x: n.y, y: -n.x } };
    out.drawing = {
      driveways: driveways.map((line) => line.map(frame)),
      lot: lotPts,
      house: house ? house.map(frame) : null,
      accessory: accessory.map((b) => b.map(frame)),
      lotRect,
      houseRect
    };
  }
  out.corner = Boolean(corner);
  out.cornerSide = cornerSide;
  out.waterfront = Boolean(waterfront);

  // Survey overrides
  const sv = options.survey || {};
  ['front', 'rear', 'left', 'right'].forEach((k) => {
    if (sv[k] !== '' && sv[k] != null && !Number.isNaN(Number(sv[k]))) measured[k] = Number(sv[k]);
  });
  out.measured = measured;
  const tight = out.hasGeometry && !Object.values(sv).some((v) => v !== '' && v != null)
    ? ['front', 'rear', 'left', 'right'].filter((k) => measured[k] != null && measured[k] < 2)
    : [];
  if (tight.length) {
    const names = tight.map((k) => (k === 'left' || k === 'right' ? `${k} side` : k)).join(' and ');
    out.warnings.push(`The map puts the house under 2 ft from the ${names} lot line. The house outline is traced from aerial photos (roof edge, eaves included) and can sit 2\u20133 ft off the county lot lines, so treat that side as unknown until you check the survey.`);
  }
  out.measuredFrom = Object.values(sv).some((v) => v !== '' && v != null) ? 'survey' : (out.hasGeometry ? 'map' : null);

  // ---- Requirements
  if (rules && rules.covered) {
    const width = out.lotWidth || null;
    rules = rulesForLot(rules, width);
    out.effectiveRules = rules;
    const cornerYard = width && rules.cornerPctOfWidth ? Math.min(rules.cornerMax, rules.cornerPctOfWidth * width) : rules.cornerMax;
    const cornerNote = rules.cornerPctOfWidth ? `${Math.round(rules.cornerPctOfWidth * 100)}% of lot width, no more than ${rules.cornerMax} ft` : `${rules.cornerMax} ft on the street side`;
    const grows = rules.sideHeightThreshold && rules.sideExtraPerFootAbove;
    const sideNote = `${grows ? `${rules.side} ft up to ${rules.sideHeightThreshold} ft tall, +${ftFraction(rules.sideExtraPerFootAbove)} ft per foot above` : `${rules.side} ft`}${rules.narrowApplied ? ` (lot under ${rules.narrowApplied} ft wide)` : ''}`;
    const sideFor = (which) => {
      if (out.corner && cornerSide === which) return { ft: Math.round(cornerYard * 10) / 10, label: 'Corner side', note: cornerNote };
      return { ft: rules.side, label: which === 'left' ? 'Side (left)' : 'Side (right)', note: sideNote };
    };
    const left = sideFor('left');
    const right = sideFor('right');
    req = {
      front: rules.front,
      rear: waterfront ? rules.rearWaterway : rules.rear,
      left: left.ft,
      right: right.ft
    };
    const band = bandFor(rules, lotSqft);
    const coverageCap = band && lotSqft ? band.coverage * lotSqft : null;
    // No FAR in the code (Oakland Park): floor area is capped by stories over the coverage limit.
    const farRatio = band ? (band.far != null ? band.far : rules.maxStories ? band.coverage * rules.maxStories : null) : null;
    const farCap = farRatio != null && lotSqft ? farRatio * lotSqft : null;
    out.required = req;
    out.band = band;

    const status = (have, need) => {
      if (have == null) return { status: 'unknown', margin: null };
      const m = have - need;
      if (m < -0.5) return { status: 'short', margin: m };
      if (m < 3) return { status: 'ok', margin: m };
      return { status: 'room', margin: m };
    };
    out.rows = [
      { key: 'front', label: 'Front', need: req.front, have: measured.front, ...status(measured.front, req.front), note: rules.frontSource ? `${rules.section}, ${rules.frontSource}` : rules.frontNote ? `${rules.section}, ${rules.frontNote}` : `${rules.section}` },
      { key: 'left', label: left.label, need: req.left, have: measured.left, ...status(measured.left, req.left), note: left.note },
      { key: 'right', label: right.label, need: req.right, have: measured.right, ...status(measured.right, req.right), note: right.note },
      { key: 'rear', label: waterfront ? 'Rear (on the water)' : 'Rear', need: req.rear, have: measured.rear, ...status(measured.rear, req.rear), note: waterfront ? `${rules.rearWaterway} ft when the lot backs onto a waterway` : `${rules.rearWaterway} ft if the lot backs onto a waterway` },
      { key: 'height', label: 'Height', need: rules.maxHeight, have: null, status: 'info', margin: null, note: rules.maxHeight ? `Max ${rules.maxHeight} ft${rules.maxStories ? `, ${rules.maxStories} stories` : ''}` : 'Not stated in the code' },
      {
        key: 'coverage', label: 'Lot coverage',
        need: coverageCap, have: out.totalFootprintSqft,
        status: coverageCap == null || out.totalFootprintSqft == null ? 'unknown' : out.totalFootprintSqft > coverageCap ? 'short' : 'room',
        margin: coverageCap != null && out.totalFootprintSqft != null ? coverageCap - out.totalFootprintSqft : null,
        pct: band?.coverage, note: band ? `Lots up to ${Number.isFinite(band.upTo) ? `${band.upTo.toLocaleString('en-US')} sf` : 'any size'}` : ''
      },
      {
        key: 'far', label: 'Floor area (FAR)',
        need: farCap, have: Number(livingSqft) || null,
        status: farCap == null || !livingSqft ? 'unknown' : livingSqft > farCap ? 'short' : 'room',
        margin: farCap != null && livingSqft ? farCap - livingSqft : null,
        pct: farRatio, note: band?.far == null && rules.maxStories ? `No FAR limit; ${rules.maxStories} stories over ${Math.round(band.coverage * 100)}% coverage` : 'Counts every floor'
      }
    ];

    // ---- Envelope and room to add
    if (lotRect) {
      const env = {
        rMin: lotRect.rMin + req.left,
        rMax: lotRect.rMax - req.right,
        vMin: lotRect.vMin + req.front,
        vMax: lotRect.vMax - req.rear
      };
      env.valid = env.rMax > env.rMin && env.vMax > env.vMin;
      out.envelope = env;
      out.envelopeSqft = env.valid ? Math.round((env.rMax - env.rMin) * (env.vMax - env.vMin)) : 0;
      if (houseRect && env.valid) {
        const w = env.rMax - env.rMin;
        const behind = Math.max(0, env.vMax - Math.max(houseRect.vMax, env.vMin)) * w;
        const bandV = Math.max(0, Math.min(houseRect.vMax, env.vMax) - Math.max(houseRect.vMin, env.vMin));
        const leftRoom = Math.max(0, Math.min(houseRect.rMin, env.rMax) - env.rMin) * bandV;
        const rightRoom = Math.max(0, env.rMax - Math.max(houseRect.rMax, env.rMin)) * bandV;
        const front = Math.max(0, Math.min(houseRect.vMin, env.vMax) - env.vMin) * w;
        out.room = {
          behind: Math.round(behind),
          sides: Math.round(leftRoom + rightRoom),
          front: Math.round(front),
          behindDepth: Math.max(0, env.vMax - Math.max(houseRect.vMax, env.vMin)),
          envWidth: w
        };
        const geometric = behind + leftRoom + rightRoom + front;
        const byCoverage = coverageCap != null && out.totalFootprintSqft != null ? coverageCap - out.totalFootprintSqft : Infinity;
        out.groundRoomSqft = Math.max(0, Math.round(Math.min(geometric, byCoverage)));
        out.groundLimitedBy = byCoverage < geometric ? 'coverage' : 'setbacks';
      }
    } else if (coverageCap != null && out.totalFootprintSqft != null) {
      out.groundRoomSqft = Math.max(0, Math.round(coverageCap - out.totalFootprintSqft));
      out.groundLimitedBy = 'coverage';
    }
    out.floorRoomSqft = farCap != null && livingSqft ? Math.max(0, Math.round(farCap - livingSqft)) : null;
    out.coveragePct = lotSqft && out.totalFootprintSqft != null ? out.totalFootprintSqft / lotSqft : null;

    // ---- Planned addition
    const add = Number(options.plannedAddSqft) || 0;
    if (add > 0) {
      const coverageAfter = lotSqft && out.totalFootprintSqft != null ? (out.totalFootprintSqft + add) / lotSqft : null;
      let fit = 'unknown';
      let where = '';
      if (out.groundRoomSqft != null) {
        if (out.room && add <= out.room.behind) { fit = 'fits'; where = 'Fits behind the house'; }
        else if (add <= out.groundRoomSqft) { fit = 'fits'; where = 'Fits on the ground'; }
        else if (out.floorRoomSqft != null && add <= out.floorRoomSqft) { fit = 'up'; where = 'Only as a second story'; }
        else { fit = 'no'; where = 'Doesn\u2019t fit the setbacks and coverage'; }
      }
      out.addition = { sqft: add, fit, where, coverageAfter };
    }

    if (rules.notes) out.warnings.push(...rules.notes);
    if (grows) out.warnings.push(`Side yards grow ${ftFraction(rules.sideExtraPerFootAbove)} ft for every foot above ${rules.sideHeightThreshold} ft, so a second story may need to step in.`);
    if (out.rows.some((r) => r.status === 'short' && ['front', 'left', 'right', 'rear'].includes(r.key))) {
      out.warnings.push('The house sits closer than today\u2019s rule on at least one side. It may be legally nonconforming: fine to keep, but additions usually must meet the current setbacks.');
    }
  }

  // Confidence
  out.confidence = out.measuredFrom === 'survey' ? 'high' : out.hasGeometry && out.houseFootprintSqft ? 'medium' : 'low';
  return out;
}

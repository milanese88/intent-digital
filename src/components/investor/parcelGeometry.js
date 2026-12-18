/**
 * Parcel and building outlines from public ArcGIS services (called from the browser).
 *
 *  - Lot lines: Florida Department of Revenue statewide parcel map (county appraiser GIS,
 *    collected every year), with a second statewide copy as a fallback.
 *  - Buildings: FEMA / Oak Ridge National Laboratory "USA Structures" footprints
 *    (every building over ~450 sq ft, traced from imagery; public domain).
 *
 * Results are cached per location for the browser session.
 */
import { projector, cleanRing, centroid, area } from './setbacksEngine.js';

export const PARCEL_SERVICES = [
  'https://services5.arcgis.com/GcvM6vDlR2gM4x31/arcgis/rest/services/FL_Parcels/FeatureServer/0',
  'https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer/0'
];
export const STRUCTURE_SERVICE = 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0';
export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
export const IMAGERY_EXPORT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export';
export const IMAGERY_CREDIT = 'Imagery \u00a9 Esri, Maxar, Earthstar Geographics';

/**
 * Streets and mapped driveways around the lot, from OpenStreetMap.
 * Streets tell us which lot line is the front; driveways are drawn when mapped.
 */
async function fetchStreets(box, timeoutMs = 12000) {
  const bb = `${box.ymin},${box.xmin},${box.ymax},${box.xmax}`;
  const q = `[out:json][timeout:15];(
    way["highway"~"^(residential|tertiary|secondary|primary|trunk|unclassified|living_street|road)$"](${bb});
    way["highway"="service"]["service"="driveway"](${bb});
  );out geom;`;
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(q)}`,
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const ways = (data.elements || []).filter((e) => Array.isArray(e.geometry) && e.geometry.length > 1);
  const toLL = (w) => w.geometry.map((g) => [g.lon, g.lat]);
  return {
    streets: ways.filter((w) => w.tags?.highway !== 'service').map((w) => ({ name: w.tags?.name || null, ll: toLL(w) })),
    driveways: ways.filter((w) => w.tags?.highway === 'service').map((w) => ({ ll: toLL(w) }))
  };
}

// Web Mercator (EPSG:3857) metres, for the aerial image
export function toMercator([lng, lat]) {
  const R = 6378137;
  return { x: (lng * Math.PI / 180) * R, y: Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI / 180) / 2)) * R };
}

/** Aerial image of the lot area plus a function placing [lng, lat] on it in pixels. */
export function aerialFor(lotLL, { width = 880, padRatio = 0.35 } = {}) {
  const pts = lotLL.map(toMercator);
  let xmin = Math.min(...pts.map((p) => p.x)); let xmax = Math.max(...pts.map((p) => p.x));
  let ymin = Math.min(...pts.map((p) => p.y)); let ymax = Math.max(...pts.map((p) => p.y));
  const pad = Math.max(xmax - xmin, ymax - ymin) * padRatio;
  xmin -= pad; xmax += pad; ymin -= pad; ymax += pad;
  const height = Math.round(width * ((ymax - ymin) / (xmax - xmin)));
  const url = `${IMAGERY_EXPORT}?bbox=${xmin},${ymin},${xmax},${ymax}&bboxSR=3857&imageSR=3857&size=${width},${height}&format=jpg&f=image`;
  const place = (ll) => {
    const m = toMercator(ll);
    return { x: ((m.x - xmin) / (xmax - xmin)) * width, y: ((ymax - m.y) / (ymax - ymin)) * height };
  };
  return { url, width, height, place };
}

const DEG_PAD = 0.0005; // ~55 m around the lot for neighbours and buildings

async function arcgisQuery(service, params, timeoutMs = 10000) {
  const url = new URL(`${service}/query`);
  Object.entries({ f: 'json', outSR: '4326', inSR: '4326', returnGeometry: 'true', outFields: 'OBJECTID', ...params })
    .forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || 'Map service error');
  return data.features || [];
}

const pointQuery = (lng, lat) => ({ geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint', spatialRel: 'esriSpatialRelIntersects' });
const boxQuery = (b) => ({
  geometry: `${b.xmin},${b.ymin},${b.xmax},${b.ymax}`,
  geometryType: 'esriGeometryEnvelope',
  spatialRel: 'esriSpatialRelIntersects'
});

/** Outer ring of an ArcGIS polygon as [lng, lat][] (largest ring wins). */
function outerRing(feature) {
  const rings = feature?.geometry?.rings;
  if (!rings || !rings.length) return null;
  return rings.reduce((best, r) => (r.length > (best?.length || 0) ? r : best), null);
}

function bboxOf(ring, pad = 0) {
  const xs = ring.map((p) => p[0]); const ys = ring.map((p) => p[1]);
  return { xmin: Math.min(...xs) - pad, ymin: Math.min(...ys) - pad, xmax: Math.max(...xs) + pad, ymax: Math.max(...ys) + pad };
}

/**
 * Fetch the lot outline, its neighbours and the buildings around it.
 * Returns rings already projected to feet around the address point.
 */
export async function fetchSiteGeometry({ lat, lng }) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
    throw new Error('This property has no map location yet.');
  }
  const key = `site-geom-v2:${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
  try {
    const cached = sessionStorage.getItem(key);
    if (cached) return JSON.parse(cached);
  } catch (e) { /* storage unavailable */ }

  const toFt = projector(Number(lat), Number(lng));
  const project = (ring) => cleanRing(ring.map(toFt));

  // 1. The lot: parcel under the address point, else the nearest parcel within ~15 m
  let lotRing = null;
  let parcelService = null;
  let lastError = null;
  for (const service of PARCEL_SERVICES) {
    try {
      let feats = await arcgisQuery(service, pointQuery(lng, lat));
      if (!feats.length) {
        const d = 0.00014;
        feats = await arcgisQuery(service, boxQuery({ xmin: lng - d, ymin: lat - d, xmax: lng + d, ymax: lat + d }));
        feats.sort((a, b) => {
          const ca = centroid(project(outerRing(a) || [])); const cb = centroid(project(outerRing(b) || []));
          return Math.hypot(ca.x, ca.y) - Math.hypot(cb.x, cb.y);
        });
      }
      const ring = feats.map(outerRing).find((r) => r && r.length >= 4);
      if (ring) { lotRing = ring; parcelService = service; break; }
    } catch (e) { lastError = e; }
  }
  if (!lotRing) throw new Error(lastError ? `The parcel map didn\u2019t answer (${lastError.message}).` : 'No parcel outline found at this location.');

  const box = bboxOf(lotRing, DEG_PAD);
  const lot = project(lotRing);

  // 2. Neighbouring parcels (to tell street sides from shared lot lines)
  let neighbours = [];
  try {
    const feats = await arcgisQuery(parcelService, boxQuery(box));
    neighbours = feats.map(outerRing).filter(Boolean).map(project)
      .filter((r) => {
        if (r.length < 3) return false;
        const sameShape = Math.abs(area(r) - area(lot)) < area(lot) * 0.01;
        const samePlace = Math.hypot(centroid(r).x - centroid(lot).x, centroid(r).y - centroid(lot).y) < 3;
        return !(sameShape && samePlace); // drop the lot itself
      });
  } catch (e) { /* corner / water detection falls back to the user's choice */ }

  // 3. Buildings around the lot
  let buildings = [];
  let buildingsError = null;
  try {
    const feats = await arcgisQuery(STRUCTURE_SERVICE, boxQuery(bboxOf(lotRing, 0.00005)));
    buildings = feats.map(outerRing).filter(Boolean).map(project).filter((r) => r.length >= 3);
  } catch (e) { buildingsError = e.message; }

  // 4. Streets and driveways (OpenStreetMap)
  let streets = [];
  let driveways = [];
  let streetNames = [];
  try {
    const st = await fetchStreets(bboxOf(lotRing, 0.0012));
    streets = st.streets.map((w) => w.ll.map(toFt));
    driveways = st.driveways.map((w) => w.ll.map(toFt));
    streetNames = [...new Set(st.streets.map((w) => w.name).filter(Boolean))];
  } catch (e) { /* front falls back to the parcel map */ }

  const result = {
    lot,
    lotLL: lotRing,
    origin: { lat: Number(lat), lng: Number(lng) },
    neighbours,
    buildings,
    streets,
    driveways,
    streetNames,
    addressPt: { x: 0, y: 0 },
    sources: { parcels: parcelService, buildings: STRUCTURE_SERVICE },
    buildingsError,
    fetchedAt: new Date().toISOString()
  };
  try { sessionStorage.setItem(key, JSON.stringify(result)); } catch (e) { /* ignore */ }
  return result;
}

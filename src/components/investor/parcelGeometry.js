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
  const key = `site-geom:${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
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

  const result = {
    lot,
    neighbours,
    buildings,
    addressPt: { x: 0, y: 0 },
    sources: { parcels: parcelService, buildings: STRUCTURE_SERVICE },
    buildingsError,
    fetchedAt: new Date().toISOString()
  };
  try { sessionStorage.setItem(key, JSON.stringify(result)); } catch (e) { /* ignore */ }
  return result;
}

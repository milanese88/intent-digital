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
// Public OpenStreetMap query servers, tried in order (the main one is often busy)
export const OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter'
];
export const IMAGERY_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';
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
  let data = null;
  let lastErr = null;
  for (const base of OVERPASS_URLS) {
    try {
      const res = await fetch(`${base}?data=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
      break;
    } catch (e) { lastErr = e; }
  }
  if (!data) throw lastErr || new Error('Street map unavailable');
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

/**
 * Aerial view of the lot built from Esri World Imagery tiles (Web Mercator).
 * Returns the tiles to draw, the view size, and place([lng, lat]) -> pixels.
 */
export function aerialFor(lotLL, { zoom = 20, padRatio = 0.35, maxTiles = 25 } = {}) {
  const scale = 256 * 2 ** zoom;
  const gx = (lng) => ((lng + 180) / 360) * scale;
  const gy = (lat) => {
    const s2 = Math.sin((lat * Math.PI) / 180);
    return (0.5 - Math.log((1 + s2) / (1 - s2)) / (4 * Math.PI)) * scale;
  };
  const xs = lotLL.map((p) => gx(p[0])); const ys = lotLL.map((p) => gy(p[1]));
  let x0 = Math.min(...xs); let x1 = Math.max(...xs); let y0 = Math.min(...ys); let y1 = Math.max(...ys);
  const pad = Math.max(x1 - x0, y1 - y0) * padRatio;
  x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  // keep it square-ish so the lot sits in the middle
  const side = Math.max(x1 - x0, y1 - y0);
  const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2;
  x0 = cx - side / 2; x1 = cx + side / 2; y0 = cy - side / 2; y1 = cy + side / 2;
  const tiles = [];
  for (let tx = Math.floor(x0 / 256); tx <= Math.floor(x1 / 256); tx += 1) {
    for (let ty = Math.floor(y0 / 256); ty <= Math.floor(y1 / 256); ty += 1) {
      tiles.push({ key: `${zoom}/${ty}/${tx}`, url: `${IMAGERY_TILES}/${zoom}/${ty}/${tx}`, x: tx * 256 - x0, y: ty * 256 - y0 });
    }
  }
  if (tiles.length > maxTiles && zoom > 17) return aerialFor(lotLL, { zoom: zoom - 1, padRatio, maxTiles });
  const R = 6378137;
  const mx = (px) => (px / scale) * 2 * Math.PI * R - Math.PI * R;
  const my = (py) => Math.PI * R - (py / scale) * 2 * Math.PI * R;
  return {
    merc: { xmin: mx(x0), xmax: mx(x1), ymin: my(y1), ymax: my(y0) },
    tiles,
    width: side,
    height: side,
    place: (ll) => ({ x: gx(ll[0]) - x0, y: gy(ll[1]) - y0 })
  };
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

/** Broward County Property Appraiser map, through our server (exact folio). */
async function fetchCountyGeometry(parcelId) {
  const res = await fetch(`/api/site/parcel-geometry?parcel_id=${encodeURIComponent(parcelId)}`, { credentials: 'include', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`County map ${res.status}`);
  return res.json();
}

/** Builds the county aerial export URL for the area an aerialFor() view covers. */
export function countyAerialUrl(exportUrl, merc, px = 1024) {
  const isImage = /exportImage$/.test(exportUrl);
  const params = new URLSearchParams({
    bbox: `${merc.xmin},${merc.ymin},${merc.xmax},${merc.ymax}`,
    bboxSR: '3857',
    imageSR: '3857',
    size: `${px},${px}`,
    format: 'jpg',
    f: 'image'
  });
  if (isImage) params.set('interpolation', 'RSP_BilinearInterpolation');
  return `${exportUrl}?${params.toString()}`;
}

/**
 * Fetch the lot outline, its neighbours and the buildings around it.
 * Returns rings already projected to feet around the address point.
 */
export async function fetchNearbyBuildings(geom, padDeg = 0.0006) {
  // Building outlines within ~60 m of the lot (FEMA USA Structures, every county), in the
  // same feet frame as fetchSiteGeometry. The 3D view uses them for the neighbors' houses.
  if (!geom?.lotLL?.length || !geom.origin) return [];
  const key = `nearby-bldg-v1:${Number(geom.origin.lat).toFixed(6)},${Number(geom.origin.lng).toFixed(6)}`;
  try {
    const cached = sessionStorage.getItem(key);
    if (cached) return JSON.parse(cached);
  } catch (e) { /* storage unavailable */ }
  const toFt = projector(Number(geom.origin.lat), Number(geom.origin.lng));
  const feats = await arcgisQuery(STRUCTURE_SERVICE, { ...boxQuery(bboxOf(geom.lotLL, padDeg)), resultRecordCount: '250' }, 12000);
  const rings = feats.map(outerRing).filter(Boolean).map((ring) => cleanRing(ring.map(toFt))).filter((r) => r.length >= 3);
  try { sessionStorage.setItem(key, JSON.stringify(rings)); } catch (e) { /* ignore */ }
  return rings;
}

export async function fetchSiteGeometry({ lat, lng, parcelId = null, county = null }) {
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) {
    throw new Error('This property has no map location yet.');
  }
  const folio = String(parcelId || '').replace(/\D/g, '');
  const key = `site-geom-v5:${folio || ''}:${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
  try {
    const cached = sessionStorage.getItem(key);
    if (cached) return JSON.parse(cached);
  } catch (e) { /* storage unavailable */ }

  const toFt = projector(Number(lat), Number(lng));
  const project = (ring) => cleanRing(ring.map(toFt));

  // 0. Broward: the Property Appraiser's own map, by exact folio
  const isBroward = !county || /broward/i.test(String(county));
  if (folio.length === 12 && isBroward) {
    try {
      const c = await fetchCountyGeometry(folio);
      if (c?.lot?.length >= 4) {
        let buildings = (c.buildings || []).map(project).filter((r) => r.length >= 3);
        let buildingsSource = 'Broward County Property Appraiser';
        let buildingsError = null;
        if (!c.buildings) {
          try {
            const feats = await arcgisQuery(STRUCTURE_SERVICE, boxQuery(bboxOf(c.lot, 0.00005)));
            buildings = feats.map(outerRing).filter(Boolean).map(project).filter((r) => r.length >= 3);
            buildingsSource = 'FEMA USA Structures';
          } catch (e) { buildingsError = e.message; }
        }
        let streets = (c.streets || []).map((s2) => s2.ll.map(toFt));
        let streetNames = [...new Set((c.streets || []).map((s2) => s2.name).filter(Boolean))];
        let driveways = (c.driveways || []).map((d) => d.map(toFt));
        if (!streets.length) {
          try {
            const st = await fetchStreets(bboxOf(c.lot, 0.0012));
            streets = st.streets.map((w) => w.ll.map(toFt));
            streetNames = [...new Set(st.streets.map((w) => w.name).filter(Boolean))];
            if (!driveways.length) driveways = st.driveways.map((w) => w.ll.map(toFt));
          } catch (e) { /* front falls back to the parcel map */ }
        }
        const result = {
          lot: project(c.lot),
          lotLL: c.lot,
          origin: { lat: Number(lat), lng: Number(lng) },
          neighbours: (c.neighbours || []).map(project).filter((r) => r.length >= 3),
          buildings,
          streets,
          driveways,
          streetNames,
          addressPt: { x: 0, y: 0 },
          countyAerial: c.aerial || null,
          countyZoning: c.zoning || null,
          sources: { parcels: c.source, buildings: buildingsSource, streets: c.streets?.length ? c.source : 'OpenStreetMap', services: c.services },
          fromCounty: true,
          buildingsError,
          fetchedAt: new Date().toISOString()
        };
        if (streets.length && !buildingsError) {
          try { sessionStorage.setItem(key, JSON.stringify(result)); } catch (e) { /* ignore */ }
        }
        return result;
      }
    } catch (e) { /* fall back to the statewide maps below */ }
  }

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
    sources: { parcels: 'Florida Department of Revenue statewide parcel map', buildings: 'FEMA USA Structures', streets: 'OpenStreetMap' },
    fromCounty: false,
    buildingsError,
    fetchedAt: new Date().toISOString()
  };
  // Only remember complete answers, so a busy street server gets another try next time
  if (streets.length && !buildingsError) {
    try { sessionStorage.setItem(key, JSON.stringify(result)); } catch (e) { /* ignore */ }
  }
  return result;
}

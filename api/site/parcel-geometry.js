import { getUserFromSession } from '../_lib/session.js';
import { sendSafeApiError } from '../_lib/db.js';

/**
 * GET /api/site/parcel-geometry?parcel_id=<12-digit folio>&lat=&lng=
 *
 * Reads the Broward County Property Appraiser's public map (the same one at bcpa.net):
 *   - the lot outline for this exact folio and the parcels around it
 *   - streets (to tell which lot line is the front)
 *   - building outlines and driveways, when the county publishes those layers
 *   - the newest county aerial, as an export URL the browser can show
 *
 * The county renames its services every year (BCPA_EXTERNAL_JAN24 -> _JAN26 ...),
 * so service and layer names are discovered at run time and cached for 12 hours.
 * Server side because county map servers usually don't allow browser (CORS) calls.
 */

const BCPA = 'https://gisweb-adapters.bcpa.net/arcgis/rest/services';
const UA = 'IntentDigital-InvestorStudio/1.0';
const TTL_MS = 12 * 60 * 60 * 1000;
let catalogCache = null; // { at, value }

async function getJson(url, timeoutMs = 9000) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`HTTP ${res.status} from county map`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || 'County map error');
  return data;
}

const yearOf = (name) => {
  const m4 = String(name).match(/(20\d{2})/);
  if (m4) return Number(m4[1]);
  const m2 = String(name).match(/(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)_?(\d{2})\b/i);
  return m2 ? 2000 + Number(m2[1]) : 0;
};
const newest = (list) => [...list].sort((a, b) => yearOf(b.name) - yearOf(a.name))[0] || null;

async function listLayers(serviceName, type = 'MapServer') {
  const data = await getJson(`${BCPA}/${serviceName}/${type}/layers?f=json`, 12000);
  return (data.layers || []).map((l) => ({ id: l.id, name: l.name, geometryType: l.geometryType, fields: (l.fields || []).map((f) => f.name) }));
}

/** Finds the current county services and the layers we need. */
async function discover() {
  if (catalogCache && Date.now() - catalogCache.at < TTL_MS) return catalogCache.value;
  const root = await getJson(`${BCPA}?f=json`);
  const services = (root.services || []).filter((s) => s.type === 'MapServer' || s.type === 'ImageServer');

  const external = newest(services.filter((s) => /EXTERNAL/i.test(s.name) && s.type === 'MapServer'));
  const basemap = newest(services.filter((s) => /BASEMAP/i.test(s.name) && s.type === 'MapServer'));
  const aerial = newest(services.filter((s) => /AERIAL|ORTHO|IMAGERY/i.test(s.name)));

  const value = { external: null, basemap: null, aerial: null };
  if (external) {
    const layers = await listLayers(external.name);
    const parcels = layers.find((l) => /^parcels?$/i.test(l.name)) || layers.find((l) => /parcel/i.test(l.name) && /Polygon/i.test(l.geometryType || ''));
    value.external = {
      name: external.name,
      parcels: parcels ? { id: parcels.id, folioField: parcels.fields.find((f) => /^FOLIO$/i.test(f)) || 'FOLIO' } : null,
      buildings: layers.find((l) => /build|footprint|struct/i.test(l.name) && /Polygon/i.test(l.geometryType || '')) || null,
      driveways: layers.find((l) => /drive|pavement|paved/i.test(l.name)) || null,
      zoning: layers.find((l) => /zoning/i.test(l.name) && /Polygon/i.test(l.geometryType || '')) || null
    };
  }
  if (basemap) {
    const layers = await listLayers(basemap.name);
    value.basemap = {
      name: basemap.name,
      streets: layers.find((l) => /^all_?streets$/i.test(l.name)) || layers.find((l) => /street/i.test(l.name) && /Polyline/i.test(l.geometryType || '')) || null,
      buildings: layers.find((l) => /build|footprint/i.test(l.name) && /Polygon/i.test(l.geometryType || '')) || null,
      driveways: layers.find((l) => /drive|pavement|paved/i.test(l.name) && /Polygon|Polyline/i.test(l.geometryType || '')) || null,
      zoning: layers.find((l) => /zoning/i.test(l.name) && /Polygon/i.test(l.geometryType || '')) || null
    };
  }
  if (aerial) value.aerial = { name: aerial.name, type: aerial.type, year: yearOf(aerial.name) || null };
  catalogCache = { at: Date.now(), value };
  return value;
}

// County data is NAD83 State Plane; aerial maps and FEMA outlines are WGS84. Without a datum
// shift the county lot lines land about 1 m (3 ft) off everything else, so ask for one
// (NAD_1983_To_WGS_1984_5) and fall back to a plain request if the server refuses it.
const DATUM_SHIFT = '1515';
let datumShiftOk = true;

async function query(serviceName, layerId, params) {
  const build = (withShift) => {
    const url = new URL(`${BCPA}/${serviceName}/MapServer/${layerId}/query`);
    Object.entries({ f: 'json', outSR: '4326', returnGeometry: 'true', outFields: '*', ...params }).forEach(([k, v]) => url.searchParams.set(k, v));
    if (withShift) url.searchParams.set('datumTransformation', DATUM_SHIFT);
    return url.toString();
  };
  if (datumShiftOk) {
    try {
      const data = await getJson(build(true));
      return data.features || [];
    } catch (e) {
      datumShiftOk = false; // server doesn't support it: stop asking
    }
  }
  const data = await getJson(build(false));
  return data.features || [];
}

const ringOf = (f) => {
  const rings = f?.geometry?.rings;
  if (!rings?.length) return null;
  return rings.reduce((best, r) => (r.length > (best?.length || 0) ? r : best), null);
};
const pathsOf = (f) => f?.geometry?.paths || (f?.geometry?.rings ? [ringOf(f)] : []);
const bbox = (ring, pad) => {
  const xs = ring.map((p) => p[0]); const ys = ring.map((p) => p[1]);
  return { xmin: Math.min(...xs) - pad, ymin: Math.min(...ys) - pad, xmax: Math.max(...xs) + pad, ymax: Math.max(...ys) + pad };
};
const envelope = (b) => ({
  geometry: `${b.xmin},${b.ymin},${b.xmax},${b.ymax}`,
  geometryType: 'esriGeometryEnvelope',
  inSR: '4326',
  spatialRel: 'esriSpatialRelIntersects'
});

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: `Method ${req.method} not allowed` });
    const user = await getUserFromSession(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const folio = String(req.query?.parcel_id || '').replace(/\D/g, '');
    if (folio.length !== 12) return res.status(400).json({ error: 'A 12-digit Broward folio is required.' });

    const cat = await discover();
    if (!cat.external?.parcels) return res.status(502).json({ error: 'The county parcel layer could not be found.' });

    // 1. The lot, by exact folio
    const lotFeats = await query(cat.external.name, cat.external.parcels.id, { where: `${cat.external.parcels.folioField}='${folio}'` });
    const lot = lotFeats.map(ringOf).find((r) => r && r.length >= 4);
    if (!lot) return res.status(404).json({ error: 'The county map has no outline for this folio.' });

    const near = envelope(bbox(lot, 0.0005));
    const wide = envelope(bbox(lot, 0.0012));
    const tight = envelope(bbox(lot, 0.00005));
    const safe = async (fn) => { try { return await fn(); } catch (e) { return null; } };

    // 2. Neighbours, streets, buildings, driveways, in parallel
    const [nbFeats, stFeats, bdFeats, dwFeats] = await Promise.all([
      safe(() => query(cat.external.name, cat.external.parcels.id, { ...near, outFields: cat.external.parcels.folioField })),
      cat.basemap?.streets ? safe(() => query(cat.basemap.name, cat.basemap.streets.id, { ...wide, outFields: 'STREETNAME' })) : null,
      (cat.external.buildings || cat.basemap?.buildings)
        ? safe(() => (cat.external.buildings
          ? query(cat.external.name, cat.external.buildings.id, { ...tight, outFields: 'OBJECTID' })
          : query(cat.basemap.name, cat.basemap.buildings.id, { ...tight, outFields: 'OBJECTID' })))
        : null,
      (cat.external.driveways || cat.basemap?.driveways)
        ? safe(() => (cat.external.driveways
          ? query(cat.external.name, cat.external.driveways.id, { ...tight, outFields: 'OBJECTID' })
          : query(cat.basemap.name, cat.basemap.driveways.id, { ...tight, outFields: 'OBJECTID' })))
        : null
    ]);

    const folioField = cat.external.parcels.folioField;
    const neighbours = (nbFeats || [])
      .filter((f) => String(f.attributes?.[folioField] || '') !== folio)
      .map(ringOf).filter(Boolean);
    const streets = (stFeats || []).flatMap((f) => pathsOf(f).map((p) => ({ name: f.attributes?.STREETNAME || null, ll: p })));
    const buildings = bdFeats ? bdFeats.map(ringOf).filter(Boolean) : null;
    const driveways = dwFeats ? dwFeats.flatMap(pathsOf).filter(Boolean) : null;

    // 3. Zoning from the county's countywide "City Zoning Codes" layer (backup for the city maps)
    let zoning = null;
    const zLayer = cat.external.zoning ? { svc: cat.external.name, layer: cat.external.zoning } : (cat.basemap?.zoning ? { svc: cat.basemap.name, layer: cat.basemap.zoning } : null);
    if (zLayer) {
      const xs = lot.map((p) => p[0]); const ys = lot.map((p) => p[1]);
      const cx = xs.reduce((a, b) => a + b, 0) / xs.length; const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
      const zf = await safe(() => query(zLayer.svc, zLayer.layer.id, {
        geometry: `${cx},${cy}`, geometryType: 'esriGeometryPoint', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnGeometry: 'false'
      }));
      const attrs = zf?.[0]?.attributes || null;
      if (attrs) {
        const keys = Object.keys(attrs);
        const pick = (re) => keys.find((k) => re.test(k) && attrs[k] != null && String(attrs[k]).trim() !== '');
        const codeKey = pick(/^(ZONING|ZONE|ZONE_?CODE|ZONECLASS|ZONING_?CODE|ZONE_?CLASS|CODE)$/i) || pick(/zon/i);
        const descKey = pick(/desc|name/i);
        const cityKey = pick(/city|muni|jurisd/i);
        if (codeKey) {
          zoning = {
            code: String(attrs[codeKey]).trim(),
            description: descKey && descKey !== codeKey ? String(attrs[descKey]).trim() : null,
            city: cityKey ? String(attrs[cityKey]).trim() : null,
            layer: zLayer.layer.name
          };
        }
      }
    }

    // 4. Newest county aerial (MapServer export works for tiled and dynamic services)
    const aerial = cat.aerial
      ? {
        year: cat.aerial.year,
        exportUrl: `${BCPA}/${cat.aerial.name}/${cat.aerial.type}/${cat.aerial.type === 'ImageServer' ? 'exportImage' : 'export'}`,
        credit: `Aerial ${cat.aerial.year || ''} \u00a9 Broward County Property Appraiser`.replace('  ', ' ')
      }
      : null;

    res.setHeader('Cache-Control', 'private, max-age=3600');
    return res.status(200).json({
      source: 'Broward County Property Appraiser',
      services: { parcels: cat.external.name, basemap: cat.basemap?.name || null, aerial: cat.aerial?.name || null },
      folio,
      lot,
      neighbours,
      streets,
      buildings,        // null when the county doesn't publish building outlines
      driveways,        // null when the county doesn't publish driveways
      zoning,           // { code, description, city, layer } from the county zoning layer, or null
      aerial
    });
  } catch (err) {
    return sendSafeApiError(res, err, 'parcel-geometry');
  }
}

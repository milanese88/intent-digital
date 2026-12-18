import { getUserFromSession } from '../_lib/session.js';
import { getDb, parseJsonbObject, sendSafeApiError } from '../_lib/db.js';
import {
  SUPPORTED_COUNTIES,
  normalizeCountyName,
  getCountyAppraiserLabel
} from '../../src/config/counties.js';
import {
  DEVELOPER_MILLAGE_BY_COUNTY,
  getDeveloperMillageForCounty
} from '../../src/config/developerCosts.js';
import { normalizeAddress } from '../../src/utils/addressNorm.js';
import { buildPermitContext, permitChecks } from '../_lib/permits/context.js';
import { applyLienChecklist } from '../../src/components/investor/lienChecks.js';

export const FEMA_NFHL_PRIMARY_URL =
  'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer';
export const FEMA_NFHL_MIRROR_URL =
  'https://msc.fema.gov/arcgis/rest/services/NFHL_Print/NFHLQuery/MapServer';

const FEMA_NFHL_ENDPOINTS = [FEMA_NFHL_PRIMARY_URL, FEMA_NFHL_MIRROR_URL];
const FEMA_TOTAL_TIMEOUT_MS = 8000;
const FEMA_PRIMARY_ATTEMPT_TIMEOUT_MS = 4000;

export const CHECK_WEIGHTS = {
  flood: 30,
  taxes: 15,
  code_violations: 20,
  liens: 15,
  permits: 15,
  zoning: 5
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// In-memory cache of dynamically discovered layer IDs per MapServer base URL (1h TTL)
const layerCatalogCache = new Map();
const LAYER_CATALOG_TTL_MS = 60 * 60 * 1000;

export function clearFemaLayerCatalogCache() {
  layerCatalogCache.clear();
}

export function scoreToRiskLevel(score) {
  if (score == null || !Number.isFinite(Number(score))) return 'Not available';
  const s = Math.max(0, Math.min(100, Math.round(Number(score))));
  if (s <= 24) return 'Low';
  if (s <= 49) return 'Moderate';
  if (s <= 74) return 'High';
  return 'Severe';
}

/**
 * Computes the re-normalized weighted average risk score (0–100) across AVAILABLE checks only.
 * Checks with status === 'not_available' or risk == null are excluded from both numerator and denominator.
 */
export function computeDueDiligenceScore(checks = []) {
  const available = (Array.isArray(checks) ? checks : []).filter(
    (c) =>
      c &&
      c.status !== 'not_available' &&
      c.risk != null &&
      Number.isFinite(Number(c.risk)) &&
      (CHECK_WEIGHTS[c.key] || 0) > 0
  );

  if (available.length === 0) {
    return { score: null, level: 'Not available', availableCount: 0, totalCount: checks.length };
  }

  let weightedSum = 0;
  let weightTotal = 0;
  for (const c of available) {
    const w = CHECK_WEIGHTS[c.key] || 0;
    const r = Math.max(0, Math.min(100, Number(c.risk)));
    weightedSum += r * w;
    weightTotal += w;
  }

  if (weightTotal <= 0) {
    return { score: null, level: 'Not available', availableCount: 0, totalCount: checks.length };
  }

  const score = Math.max(0, Math.min(100, Math.round(weightedSum / weightTotal)));
  return {
    score,
    level: scoreToRiskLevel(score),
    availableCount: available.length,
    totalCount: checks.length
  };
}

/**
 * Classifies FEMA NFHL attributes according to Step 1 rules:
 *   - Zones A* / V* -> 'red_flag'
 *   - Zone X shaded (0.2% annual chance) -> 'watch'
 *   - Zone X unshaded -> 'clear'
 */
export function classifyFemaFloodZone({ fldZone, zoneSubty, sfhaTf, staticBfe, firmPanel, firmEffDate }) {
  const z = String(fldZone || '').trim().toUpperCase();
  const rawSub = zoneSubty != null && String(zoneSubty).trim() !== '' ? String(zoneSubty).trim() : null;
  const subUpper = (rawSub || '').toUpperCase();
  const sfha = sfhaTf != null && String(sfhaTf).trim() !== '' ? String(sfhaTf).trim().toUpperCase() : null;
  const bfeNum =
    staticBfe != null && Number.isFinite(Number(staticBfe)) && Number(staticBfe) > -9990
      ? Number(staticBfe)
      : null;

  if (!z) {
    return {
      status: 'not_available',
      risk: null,
      zoneDisplay: null,
      note: 'FEMA NFHL returned no flood hazard zone for these coordinates.',
      facts: [],
      alert: null
    };
  }

  const isCoastalVelocity = z.startsWith('V');
  const isZoneA = z.startsWith('A');
  const isXShaded =
    z === 'X' &&
    (subUpper.includes('0.2') || subUpper.includes('500') || subUpper.includes('SHADED'));
  const isXUnshaded = z === 'X' && !isXShaded;

  let status = 'watch';
  let risk = 45;
  let zoneDisplay = z;
  let alert = null;

  if (isCoastalVelocity || isZoneA || sfha === 'T') {
    status = 'red_flag';
    risk = isCoastalVelocity ? 90 : 75;
    zoneDisplay = bfeNum != null ? `${z} (BFE ${bfeNum} ft)` : z;
    alert = {
      severity: 'red_flag',
      title: `High-risk FEMA flood zone (${zoneDisplay})`,
      detail: isCoastalVelocity
        ? `Coastal high-hazard velocity zone (SFHA)${firmPanel ? ` on FIRM panel ${firmPanel}` : ''}. Mandatory flood insurance applies to federally backed loans, and new structures require elevated pile/column construction above BFE plus local freeboard.`
        : `Special Flood Hazard Area (1% annual chance flood)${firmPanel ? ` on FIRM panel ${firmPanel}` : ''}. Flood insurance is required for federally backed mortgages, and new construction or >50% substantial improvements must meet BFE plus local freeboard.`
    };
  } else if (isXShaded) {
    status = 'watch';
    risk = 40;
    zoneDisplay = 'X (shaded · 0.2%)';
    alert = {
      severity: 'watch',
      title: 'Moderate flood hazard — Zone X (shaded 0.2%)',
      detail: `Parcel sits in FEMA's 0.2% annual chance (500-year) flood area${firmPanel ? ` (FIRM panel ${firmPanel})` : ''}. Flood insurance is not federally mandated, but verify finished-floor elevation and carrier quotes.`
    };
  } else if (isXUnshaded || z === 'C') {
    status = 'clear';
    risk = 10;
    zoneDisplay = z === 'X' ? 'X (unshaded)' : z;
  } else {
    status = 'watch';
    risk = 45;
    zoneDisplay = z;
    alert = {
      severity: 'watch',
      title: `Undetermined or transitional flood zone (${z})`,
      detail: `FEMA designates this area as Zone ${z}${firmPanel ? ` (FIRM panel ${firmPanel})` : ''}. Confirm local flood plain requirements with the municipality.`
    };
  }

  const facts = [
    { label: 'Flood zone', value: zoneDisplay },
    { label: 'Zone subtype', value: rawSub || 'Not specified' },
    {
      label: 'Special Flood Hazard Area',
      value: sfha === 'T' ? 'Yes (SFHA)' : sfha === 'F' ? 'No' : 'Not available'
    },
    {
      label: 'Static BFE',
      value: bfeNum != null ? `${bfeNum} ft` : 'Not applicable'
    },
    {
      label: 'FIRM panel',
      value: firmPanel
        ? firmEffDate
          ? `${firmPanel} (eff. ${firmEffDate})`
          : String(firmPanel)
        : 'Not available'
    }
  ];

  return {
    status,
    risk,
    zoneDisplay,
    note: null,
    facts,
    alert
  };
}

function createAttemptSignal(parentSignal, attemptMs) {
  const ac = new AbortController();
  const onParentAbort = () => ac.abort(parentSignal.reason || new Error('Timed out'));
  if (parentSignal.aborted) {
    ac.abort(parentSignal.reason || new Error('Timed out'));
    return { signal: ac.signal, cleanup: () => {} };
  }
  parentSignal.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => {
    ac.abort(new Error(`FEMA endpoint attempt timed out after ${attemptMs}ms`));
  }, attemptMs);
  return {
    signal: ac.signal,
    cleanup: () => {
      clearTimeout(timer);
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  };
}

async function discoverFemaLayersByName(baseUrl, signal, fetchImpl) {
  const cached = layerCatalogCache.get(baseUrl);
  if (cached && Date.now() - cached.fetchedAt < LAYER_CATALOG_TTL_MS) {
    return cached;
  }

  const url = `${baseUrl}?f=json`;
  const res = await fetchImpl(url, {
    headers: {
      'User-Agent': 'IntentDigital-InvestorStudio/1.0',
      Accept: 'application/json'
    },
    signal
  });
  if (!res.ok) {
    throw new Error(`FEMA layer list HTTP ${res.status}`);
  }
  const meta = await res.json();
  if (meta?.error) {
    throw new Error(meta.error.message || 'FEMA MapServer metadata error');
  }
  const layers = Array.isArray(meta?.layers) ? meta.layers : [];
  const floodZonesLayer = layers.find(
    (l) => String(l?.name || '').trim().toLowerCase() === 'flood hazard zones'
  );
  if (!floodZonesLayer || floodZonesLayer.id == null) {
    throw new Error('Layer "Flood Hazard Zones" not found in FEMA NFHL service');
  }

  const firmPanelsLayer = layers.find((l) =>
    /^firm\s+panels?$/i.test(String(l?.name || '').trim())
  );

  const entry = {
    floodZonesLayerId: floodZonesLayer.id,
    firmPanelsLayerId: firmPanelsLayer?.id ?? null,
    fetchedAt: Date.now()
  };
  layerCatalogCache.set(baseUrl, entry);
  return entry;
}

async function queryArcGisPointLayer(baseUrl, layerId, lng, lat, outFields, signal, fetchImpl) {
  const u = new URL(`${baseUrl}/${layerId}/query`);
  u.searchParams.set('geometry', `${lng},${lat}`);
  u.searchParams.set('geometryType', 'esriGeometryPoint');
  u.searchParams.set('inSR', '4326');
  u.searchParams.set('spatialRel', 'esriSpatialRelIntersects');
  u.searchParams.set('outFields', outFields);
  u.searchParams.set('returnGeometry', 'false');
  u.searchParams.set('f', 'json');

  const res = await fetchImpl(u.toString(), {
    headers: {
      'User-Agent': 'IntentDigital-InvestorStudio/1.0',
      Accept: 'application/json'
    },
    signal
  });
  if (!res.ok) {
    throw new Error(`FEMA layer "${layerId}" query HTTP ${res.status}`);
  }
  const json = await res.json();
  if (json?.error) {
    throw new Error(json.error.message || `FEMA layer "${layerId}" query error`);
  }
  return json;
}

/**
 * Runs the live FEMA NFHL flood hazard check using parcel lat/lng from county_parcels.
 * Enforces an overall 8-second timeout and resolves the "Flood Hazard Zones" layer dynamically by name.
 */
export async function runFemaFloodCheck({
  parcel,
  ranAt,
  fetchImpl = fetch,
  endpoints = FEMA_NFHL_ENDPOINTS,
  timeoutMs = FEMA_TOTAL_TIMEOUT_MS
}) {
  const source = 'FEMA National Flood Hazard Layer (NFHL)';
  const lat = parcel?.lat != null ? Number(parcel.lat) : NaN;
  const lng = parcel?.lng != null ? Number(parcel.lng) : NaN;

  if (!parcel) {
    return {
      check: {
        key: 'flood',
        title: 'Flood (FEMA)',
        status: 'not_available',
        risk: null,
        facts: [],
        note: 'Property is not matched to a county_parcels record yet.',
        source,
        checked_at: ranAt,
        record_url: null
      },
      alert: null
    };
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return {
      check: {
        key: 'flood',
        title: 'Flood (FEMA)',
        status: 'not_available',
        risk: null,
        facts: [],
        note: 'Parcel coordinates (lat/lng) are not available in county_parcels.',
        source,
        checked_at: ranAt,
        record_url: null
      },
      alert: null
    };
  }

  const recordUrl = `https://msc.fema.gov/portal/search?AddressQuery=${encodeURIComponent(`${lat},${lng}`)}`;
  const totalController = new AbortController();
  let timedOut = false;
  const totalTimer = setTimeout(() => {
    timedOut = true;
    totalController.abort(new Error(`FEMA NFHL request timed out after ${Math.round(timeoutMs / 1000)}s`));
  }, timeoutMs);

  let lastErr = null;
  try {
    for (let i = 0; i < endpoints.length; i++) {
      if (totalController.signal.aborted) break;
      const baseUrl = endpoints[i];
      const perAttemptBudget =
        endpoints.length > 1 && i === 0
          ? Math.min(FEMA_PRIMARY_ATTEMPT_TIMEOUT_MS, timeoutMs)
          : timeoutMs;
      const { signal, cleanup } = createAttemptSignal(totalController.signal, perAttemptBudget);

      try {
        const { floodZonesLayerId, firmPanelsLayerId } = await discoverFemaLayersByName(
          baseUrl,
          signal,
          fetchImpl
        );

        const queryFirmPanel = async () => {
          if (firmPanelsLayerId == null) return { features: [] };
          try {
            return await queryArcGisPointLayer(
              baseUrl,
              firmPanelsLayerId,
              lng,
              lat,
              'FIRM_PAN,EFF_DATE',
              signal,
              fetchImpl
            );
          } catch {
            // Retry once on transient FEMA TLS socket reset within remaining budget
            if (signal.aborted) return { features: [] };
            return await queryArcGisPointLayer(
              baseUrl,
              firmPanelsLayerId,
              lng,
              lat,
              'FIRM_PAN,EFF_DATE',
              signal,
              fetchImpl
            ).catch(() => ({ features: [] }));
          }
        };

        const [zoneRes, panelRes] = await Promise.all([
          queryArcGisPointLayer(
            baseUrl,
            floodZonesLayerId,
            lng,
            lat,
            'FLD_ZONE,ZONE_SUBTY,SFHA_TF,STATIC_BFE',
            signal,
            fetchImpl
          ),
          queryFirmPanel()
        ]);

        const zoneAttr = zoneRes?.features?.[0]?.attributes || null;
        if (!zoneAttr || !zoneAttr.FLD_ZONE) {
          return {
            check: {
              key: 'flood',
              title: 'Flood (FEMA)',
              status: 'not_available',
              risk: null,
              facts: [],
              note: 'No FEMA flood hazard zone polygon returned for parcel coordinates.',
              source,
              checked_at: ranAt,
              record_url: recordUrl
            },
            alert: null
          };
        }

        const panelAttr = panelRes?.features?.[0]?.attributes || {};
        const firmPanel = panelAttr.FIRM_PAN ? String(panelAttr.FIRM_PAN).trim() : null;
        const firmEffDate =
          panelAttr.EFF_DATE != null && Number.isFinite(Number(panelAttr.EFF_DATE))
            ? new Date(Number(panelAttr.EFF_DATE)).toISOString().slice(0, 10)
            : null;

        const classified = classifyFemaFloodZone({
          fldZone: zoneAttr.FLD_ZONE,
          zoneSubty: zoneAttr.ZONE_SUBTY,
          sfhaTf: zoneAttr.SFHA_TF,
          staticBfe: zoneAttr.STATIC_BFE,
          firmPanel,
          firmEffDate
        });

        return {
          check: {
            key: 'flood',
            title: 'Flood (FEMA)',
            status: classified.status,
            risk: classified.risk,
            facts: classified.facts,
            note: classified.note,
            source,
            checked_at: ranAt,
            record_url: recordUrl
          },
          alert: classified.alert
            ? {
                key: 'flood',
                ...classified.alert,
                source,
                record_url: recordUrl
              }
            : null
        };
      } catch (err) {
        lastErr = err;
      } finally {
        cleanup();
      }
    }
  } finally {
    clearTimeout(totalTimer);
  }

  const rawReason = timedOut
    ? `FEMA NFHL service timed out after ${Math.round(timeoutMs / 1000)}s.`
    : (lastErr?.cause?.code
        ? `FEMA NFHL query failed (${lastErr.cause.code}: ${lastErr.message}).`
        : `FEMA NFHL query failed (${lastErr?.message || 'service unavailable'}).`);

  return {
    check: {
      key: 'flood',
      title: 'Flood (FEMA)',
      status: 'not_available',
      risk: null,
      facts: [],
      note: rawReason,
      source,
      checked_at: ranAt,
      record_url: recordUrl
    },
    alert: null
  };
}

function fmtUsd(amount) {
  if (amount == null || !Number.isFinite(Number(amount))) return 'Not available';
  return `$${Math.round(Number(amount)).toLocaleString('en-US')}`;
}

/**
 * Builds the Property Taxes check strictly from county_parcels.just_value and
 * src/config/developerCosts.js getDeveloperMillageForCounty. Never invents missing values.
 */
export function buildPropertyTaxesCheck({ parcel, property, ranAt }) {
  const resolvedCounty =
    normalizeCountyName(parcel?.county) ||
    normalizeCountyName(property?.parcel_county) ||
    normalizeCountyName(property?.county) ||
    null;

  const appraiserLabel = resolvedCounty
    ? getCountyAppraiserLabel(resolvedCounty)
    : 'County Property Appraiser';
  const source = resolvedCounty
    ? `${appraiserLabel} roll (county_parcels${parcel?.roll_year ? ` ${parcel.roll_year}` : ''}) & county millage config`
    : 'County parcel roll (county_parcels) & county millage config';

  const hasCountyMillage =
    resolvedCounty != null &&
    Object.prototype.hasOwnProperty.call(DEVELOPER_MILLAGE_BY_COUNTY, resolvedCounty);
  const millageMills = hasCountyMillage ? getDeveloperMillageForCounty(resolvedCounty) : null;

  const rawJust = parcel?.just_value;
  const justValue =
    rawJust != null && rawJust !== '' && Number.isFinite(Number(rawJust)) && Number(rawJust) > 0
      ? Number(rawJust)
      : null;

  if (justValue == null || millageMills == null) {
    const facts = [
      {
        label: 'County just value',
        value: justValue != null ? fmtUsd(justValue) : 'Not available'
      },
      {
        label: 'County millage',
        value:
          millageMills != null
            ? `${millageMills} mills (${(millageMills / 10).toFixed(2)}%)`
            : 'Not available'
      },
      {
        label: 'Est. annual taxes after purchase',
        value: 'Not available'
      },
      {
        label: 'Current billed tax / exemptions',
        value: 'Not available'
      },
      {
        label: 'Delinquent taxes / certificates',
        value: 'Not available'
      }
    ];

    return {
      check: {
        key: 'taxes',
        title: 'Property taxes',
        status: 'not_available',
        risk: null,
        facts,
        note:
          justValue == null
            ? 'County just_value is not available in county_parcels for this property.'
            : 'County millage rate is not configured for this county.',
        source,
        checked_at: ranAt,
        record_url: null
      },
      alert: null
    };
  }

  const estAnnualTaxes = Math.round(justValue * (millageMills / 1000));
  const estMonthlyTaxes = Math.round(estAnnualTaxes / 12);

  const facts = [
    {
      label: 'County just value',
      value: `${fmtUsd(justValue)}${parcel?.roll_year ? ` (${parcel.roll_year} roll)` : ''}`
    },
    {
      label: 'County millage',
      value: `${millageMills} mills (${(millageMills / 10).toFixed(2)}%)`
    },
    {
      label: 'Est. annual taxes after purchase',
      value: `${fmtUsd(estAnnualTaxes)}/yr (~${fmtUsd(estMonthlyTaxes)}/mo)`
    },
    {
      label: 'Current billed tax / exemptions',
      value: 'Not available'
    },
    {
      label: 'Delinquent taxes / certificates',
      value: 'Not available'
    }
  ];

  return {
    check: {
      key: 'taxes',
      title: 'Property taxes',
      status: 'clear',
      risk: 15,
      facts,
      note: null,
      source,
      checked_at: ranAt,
      record_url: null
    },
    alert: null
  };
}

export function buildUnconnectedCheck({ key, title, source, ranAt }) {
  return {
    key,
    title,
    status: 'not_available',
    risk: null,
    facts: [],
    note: 'Not connected for this city yet',
    source,
    checked_at: ranAt,
    record_url: null
  };
}

async function resolveParcelForSavedProperty(sql, property) {
  if (!property) return null;
  const preferredCounty =
    normalizeCountyName(property.parcel_county) ||
    normalizeCountyName(property.county) ||
    null;
  const candidateCounties = preferredCounty
    ? [preferredCounty, ...SUPPORTED_COUNTIES.filter((c) => c !== preferredCounty)]
    : [...SUPPORTED_COUNTIES];

  const rawParcelId = property.parcel_id ? String(property.parcel_id).trim() : '';
  if (rawParcelId) {
    const stripped = rawParcelId.replace(/[^0-9A-Za-z]/g, '');
    const candidateFolios = Array.from(new Set([rawParcelId, stripped].filter(Boolean)));
    const rows = await sql`
      SELECT county, parcel_id, address, city, zip, just_value, lat, lng, roll_year
      FROM county_parcels
      WHERE county = ANY(${candidateCounties})
        AND parcel_id = ANY(${candidateFolios})
      LIMIT 3;
    `;
    if (rows.length > 0) {
      if (preferredCounty) {
        const exactCountyRow = rows.find((r) => r.county === preferredCounty);
        if (exactCountyRow) return exactCountyRow;
      }
      return rows[0];
    }
  }

  // Fallback only when parcel_id was not saved: exact normalized street address match
  if (property.address) {
    const norm = normalizeAddress(property.address);
    if (norm.number && norm.street) {
      const targetAddr = `${norm.number} ${norm.street}`.toLowerCase();
      const rows = await sql`
        SELECT county, parcel_id, address, city, zip, just_value, lat, lng, roll_year
        FROM county_parcels
        WHERE county = ANY(${preferredCounty ? [preferredCounty] : SUPPORTED_COUNTIES})
          AND lower(address) = ${targetAddr}
        LIMIT 2;
      `;
      if (rows.length === 1) {
        return rows[0];
      }
    }
  }

  return null;
}

/**
 * Executes a full Step 1 Due Diligence run for an owned property + its county_parcels row.
 */
export async function runDueDiligenceForProperty({
  property,
  parcel,
  ranAt = new Date().toISOString(),
  fetchImpl = fetch,
  permitContext = null
}) {
  // Permits and code cases come from the city portal when the city is connected (see api/_lib/permits).
  const live = permitChecks(permitContext, ranAt);
  const [floodOut, taxesOut] = await Promise.all([
    runFemaFloodCheck({ parcel, ranAt, fetchImpl }),
    Promise.resolve(buildPropertyTaxesCheck({ parcel, property, ranAt }))
  ]);

  const checks = [
    floodOut.check,
    taxesOut.check,
    live.code || buildUnconnectedCheck({
      key: 'code_violations',
      title: 'Code violations',
      source: 'Municipal code enforcement (not connected)',
      ranAt
    }),
    buildUnconnectedCheck({
      key: 'liens',
      title: 'Liens',
      source: 'County Clerk of Courts official records (not connected)',
      ranAt
    }),
    live.permits || buildUnconnectedCheck({
      key: 'permits',
      title: 'Building permits',
      source: 'Municipal building department (not connected)',
      ranAt
    }),
    live.zoning || buildUnconnectedCheck({
      key: 'zoning',
      title: 'Zoning variances',
      source: 'Municipal planning & zoning board (not connected)',
      ranAt
    })
  ];

  const rawAlerts = [floodOut.alert, taxesOut.alert, ...live.alerts].filter(Boolean);
  const severityOrder = { red_flag: 0, watch: 1 };
  const alerts = rawAlerts.sort(
    (a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9)
  );

  const { score, level } = computeDueDiligenceScore(checks);

  return {
    ran_at: ranAt,
    score,
    level,
    alerts,
    checks
  };
}

export default async function handler(req, res) {
  try {
    const user = await getUserFromSession(req);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', ['GET', 'POST']);
      return res.status(405).json({ error: `Method ${req.method} not allowed` });
    }

    const cleanEmail = (user.email || '').trim().toLowerCase();
    const rawPropertyId =
      req.query?.property_id ??
      (req.body && typeof req.body === 'object' ? req.body.property_id : null);
    const propertyId = rawPropertyId ? String(rawPropertyId).trim() : '';

    if (!propertyId || !UUID_RE.test(propertyId)) {
      return res.status(400).json({ error: 'A valid property_id is required.' });
    }

    const forceRefresh =
      req.method === 'POST' ||
      req.query?.refresh === '1' ||
      req.query?.refresh === 'true';

    const sql = getDb();

    // 1. Verify ownership of saved property
    const propRows = await sql`
      SELECT id, owner_email, address, city, zip, county, parcel_county, parcel_id, lat, lng, year_built, before_offer_checklist
      FROM investor_properties
      WHERE id = ${propertyId}
        AND lower(owner_email) = ${cleanEmail}
      LIMIT 1;
    `;

    if (propRows.length === 0) {
      return res.status(404).json({ error: 'Saved property not found.' });
    }
    const property = propRows[0];
    // The liens check comes from the buyer's checklist and is applied on every read.
    const lienChecks = parseJsonbObject(property.before_offer_checklist).lien_checks || {};
    const withLiens = (payload) => applyLienChecklist(payload, lienChecks, {
      county: property.parcel_county || property.county,
      computeScore: computeDueDiligenceScore
    });

    // 2. Return latest cached run from due_diligence_runs unless "Run again" was requested
    if (!forceRefresh) {
      try {
        const cachedRows = await sql`
          SELECT result, created_at
          FROM due_diligence_runs
          WHERE lower(owner_email) = ${cleanEmail}
            AND property_id = ${propertyId}
          ORDER BY created_at DESC
          LIMIT 1;
        `;
        if (cachedRows.length > 0) {
          const parsed = parseJsonbObject(cachedRows[0].result);
          if (parsed && Array.isArray(parsed.checks)) {
            return res.status(200).json(withLiens({
              ran_at: parsed.ran_at || new Date(cachedRows[0].created_at).toISOString(),
              score: parsed.score ?? null,
              level: parsed.level || scoreToRiskLevel(parsed.score),
              alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
              checks: parsed.checks
            }));
          }
        }
      } catch (cacheReadErr) {
        if (cacheReadErr?.code !== '42P01') {
          console.warn('[due-diligence] cache read skipped:', cacheReadErr?.code || cacheReadErr?.message);
        }
      }
    }

    // 3. Resolve county_parcels row and execute live checks
    const parcel = await resolveParcelForSavedProperty(sql, property);
    let permitContext = null;
    try {
      permitContext = await buildPermitContext({ sql, property, ownerEmail: cleanEmail, refresh: forceRefresh, timeoutMs: 12000 });
    } catch (permitErr) {
      console.warn('[due-diligence] permits skipped:', permitErr?.message);
    }
    const resultPayload = await runDueDiligenceForProperty({
      property,
      parcel,
      ranAt: new Date().toISOString(),
      permitContext
    });

    // 4. Cache run in due_diligence_runs ("Run again" inserts a new run row)
    try {
      await sql`
        INSERT INTO due_diligence_runs (owner_email, property_id, result)
        VALUES (${cleanEmail}, ${propertyId}, ${sql.json(resultPayload)});
      `;
    } catch (cacheWriteErr) {
      if (cacheWriteErr?.code !== '42P01') {
        console.warn('[due-diligence] cache write skipped:', cacheWriteErr?.code || cacheWriteErr?.message);
      }
    }

    return res.status(200).json(withLiens(resultPayload));
  } catch (err) {
    return sendSafeApiError(
      res,
      err,
      'Error in /api/investor/due-diligence',
      'Unable to run due diligence checks right now.'
    );
  }
}

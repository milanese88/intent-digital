import crypto from 'node:crypto';
import { getUserFromSession } from '../_lib/session.js';
import { getDb, parseJsonbObject, sendSafeApiError } from '../_lib/db.js';

// Private share links for a saved property (opened at /p/<token>, no login).
// GET    /api/investor/shares?property_id=UUID   -> { items }
// POST   { property_id, recipient_name, from_name, from_phone, from_email, note, expires_days, sections, headline } -> { share, url }
// PATCH  { id, revoke: true }                     -> { share }
//
// Only whitelisted, shareable fields are copied into the link's snapshot.
// Owner email, notes, listing URL, buying profile and cash on hand are never included.

const SECTION_KEYS = ['numbers', 'deal', 'report', 'tools', 'underwrite', 'editable', 'comps', 'photos', 'due_diligence', 'financing'];
const SECTION_DEFAULTS = { numbers: true, deal: true, report: true, tools: true, underwrite: true, editable: true, comps: true, photos: true, due_diligence: true, financing: false };

const PROPERTY_FIELDS = [
  'address', 'city', 'state', 'zip', 'county', 'property_type', 'units', 'beds', 'baths', 'sqft', 'lot_sqft',
  'year_built', 'pool', 'garage', 'waterfront', 'boat_dock', 'boat_dock_sqft', 'construction_type', 'condition',
  'has_hoa', 'hoa_monthly', 'subdivision_name', 'hoa_name', 'list_price', 'offer_price', 'price_source', 'strategy'
];

function cleanText(v, max = 200) {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}

function cleanNumber(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cleanSections(raw) {
  const out = {};
  for (const k of SECTION_KEYS) {
    out[k] = raw && Object.prototype.hasOwnProperty.call(raw, k) ? Boolean(raw[k]) : SECTION_DEFAULTS[k];
  }
  if (!out.underwrite) out.editable = false;
  return out;
}

// Headline numbers come from the owner's own screen (what she sees in the dark KPI band)
function cleanHeadline(h = {}) {
  return {
    refPrice: cleanNumber(h.refPrice),
    refLabel: cleanText(h.refLabel, 40),
    estValue: cleanNumber(h.estValue),
    estRangeText: cleanText(h.estRangeText, 60),
    estVsRefPct: cleanNumber(h.estVsRefPct),
    cashNeeded: cleanNumber(h.cashNeeded),
    monthlyPayment: cleanNumber(h.monthlyPayment),
    strategy: cleanText(h.strategy, 20),
    resultLabel: cleanText(h.resultLabel, 40),
    resultValue: cleanText(h.resultValue, 40),
    resultSub: cleanText(h.resultSub, 80),
    verdict: cleanText(h.verdict, 400)
  };
}

// Links always point at the public site, never at a (login-protected) Vercel preview.
// Override with PUBLIC_SITE_URL in Vercel if the domain changes.
const PUBLIC_SITE_URL = (process.env.PUBLIC_SITE_URL || 'https://www.intent-digital.com').replace(/\/+$/, '');

function shareUrl(req, token) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return `http://${host}/p/${token}`;
  return `${PUBLIC_SITE_URL}/p/${token}`;
}

function publicShape(row, req) {
  if (!row) return null;
  return {
    id: row.id,
    token: row.token,
    url: shareUrl(req, row.token),
    property_id: row.property_id,
    recipient_name: row.recipient_name,
    from_name: row.from_name,
    from_phone: row.from_phone,
    from_email: row.from_email,
    note: row.note,
    sections: parseJsonbObject(row.sections),
    expires_at: row.expires_at,
    revoked_at: row.revoked_at,
    view_count: row.view_count,
    last_viewed_at: row.last_viewed_at,
    created_at: row.created_at
  };
}

export default async function handler(req, res) {
  try {
    const user = await getUserFromSession(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const sql = getDb();
    const email = (user.email || '').trim().toLowerCase();

    if (req.method === 'GET') {
      const propertyId = cleanText(req.query?.property_id, 64);
      if (!propertyId) return res.status(400).json({ error: 'property_id is required' });
      try {
        const rows = await sql`
          SELECT * FROM property_shares
          WHERE lower(owner_email) = ${email} AND property_id = ${propertyId}
          ORDER BY created_at DESC
          LIMIT 50;
        `;
        return res.status(200).json({ items: rows.map((r) => publicShape(r, req)) });
      } catch (err) {
        if (err?.code === '42P01') return res.status(200).json({ items: [], schemaNeedsUpdate: true });
        throw err;
      }
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const propertyId = cleanText(body.property_id, 64);
      if (!propertyId) return res.status(400).json({ error: 'property_id is required' });

      const props = await sql`
        SELECT * FROM investor_properties
        WHERE id = ${propertyId} AND lower(owner_email) = ${email}
        LIMIT 1;
      `;
      if (!props[0]) return res.status(404).json({ error: 'Property not found.' });
      const p = props[0];

      const sections = cleanSections(body.sections || {});
      const property = {};
      for (const f of PROPERTY_FIELDS) {
        if (p[f] !== undefined && p[f] !== null) property[f] = p[f];
      }
      property.county = p.county || p.parcel_county || property.county || null;

      let photos = [];
      if (sections.photos) {
        try {
          const rows = await sql`
            SELECT blob_url, caption, is_cover, sort_order
            FROM investor_property_photos
            WHERE property_id = ${propertyId}
            ORDER BY is_cover DESC NULLS LAST, sort_order ASC NULLS LAST, created_at ASC
            LIMIT 40;
          `;
          photos = rows.filter((r) => r.blob_url).map((r) => ({ url: r.blob_url, caption: r.caption || null }));
        } catch (_) {
          photos = [];
        }
      }

      // Latest saved analysis per strategy (used by the shared Underwrite in step 2)
      let analyses = [];
      if (sections.underwrite) {
        try {
          const rows = await sql`
            SELECT DISTINCT ON (strategy) strategy, inputs, results, created_at
            FROM investor_analyses
            WHERE property_id = ${propertyId} AND lower(owner_email) = ${email}
            ORDER BY strategy, created_at DESC;
          `;
          analyses = rows.map((r) => ({
            strategy: r.strategy,
            inputs: parseJsonbObject(r.inputs),
            results: parseJsonbObject(r.results),
            saved_at: r.created_at
          }));
        } catch (_) {
          analyses = [];
        }
      }

      const snapshot = {
        property,
        headline: cleanHeadline(body.headline || {}),
        photos,
        analyses,
        created_at: new Date().toISOString()
      };

      const days = Number(body.expires_days);
      const expiresAt = Number.isFinite(days) && days > 0 ? new Date(Date.now() + Math.min(days, 365) * 86400000).toISOString() : null;
      const token = crypto.randomBytes(9).toString('base64url');

      const rows = await sql`
        INSERT INTO property_shares (
          token, owner_email, property_id, recipient_name, from_name, from_phone, from_email, note, sections, snapshot, expires_at, updated_at
        ) VALUES (
          ${token}, ${email}, ${propertyId}, ${cleanText(body.recipient_name, 120)}, ${cleanText(body.from_name, 120)},
          ${cleanText(body.from_phone, 40)}, ${cleanText(body.from_email, 160)}, ${cleanText(body.note, 1000)}, ${sql.json(sections)}, ${sql.json(snapshot)},
          ${expiresAt}, now()
        )
        RETURNING *;
      `;
      const share = publicShape(rows[0], req);
      return res.status(201).json({ share, url: share.url });
    }

    if (req.method === 'PATCH') {
      const body = req.body || {};
      const id = cleanText(body.id, 64);
      if (!id) return res.status(400).json({ error: 'id is required' });
      if (!body.revoke) return res.status(400).json({ error: 'Nothing to update.' });
      const rows = await sql`
        UPDATE property_shares
        SET revoked_at = now(), updated_at = now()
        WHERE id = ${id} AND lower(owner_email) = ${email}
        RETURNING *;
      `;
      if (!rows[0]) return res.status(404).json({ error: 'Link not found.' });
      return res.status(200).json({ share: publicShape(rows[0], req) });
    }

    res.setHeader('Allow', 'GET, POST, PATCH');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return sendSafeApiError(res, err, 'Property shares API');
  }
}

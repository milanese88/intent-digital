import { getUserFromSession } from '../_lib/session.js';
import { getDb, parseJsonbObject, sendSafeApiError } from '../_lib/db.js';
import {
  ALLOWED_MAO_STRATEGIES,
  normalizeStrategyKey
} from '../../src/components/investor/maoEngine.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeNum(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

function sanitizeCompsSnapshot(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 30).map((c) => ({
    id: c?.id ?? null,
    address: c?.address != null ? String(c.address).slice(0, 200) : null,
    sold_price: sanitizeNum(c?.sold_price),
    sold_date: c?.sold_date != null ? String(c.sold_date).slice(0, 32) : null,
    sqft: sanitizeNum(c?.sqft),
    distance_miles: sanitizeNum(c?.distance_miles),
    age_months: sanitizeNum(c?.age_months)
  }));
}

export default async function handler(req, res) {
  try {
    const user = await getUserFromSession(req);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const sql = getDb();
    const cleanEmail = (user.email || '').trim().toLowerCase();

    // GET /api/investor/mao?property_id=...
    if (req.method === 'GET') {
      const propertyId = req.query?.property_id ? String(req.query.property_id).trim() : '';
      if (!propertyId || !UUID_RE.test(propertyId)) {
        return res.status(400).json({ error: 'A valid property_id is required.' });
      }

      const propRows = await sql`
        SELECT id FROM investor_properties
        WHERE id = ${propertyId} AND lower(owner_email) = ${cleanEmail}
        LIMIT 1;
      `;
      if (propRows.length === 0) {
        return res.status(404).json({ error: 'Saved property not found.' });
      }

      let saved = { mao_assumptions: {}, mao_result: {}, mao_updated_at: null };
      try {
        const cols = await sql`
          SELECT mao_assumptions, mao_result, mao_updated_at
          FROM investor_properties
          WHERE id = ${propertyId} AND lower(owner_email) = ${cleanEmail}
          LIMIT 1;
        `;
        if (cols.length > 0) {
          saved = {
            mao_assumptions: parseJsonbObject(cols[0].mao_assumptions),
            mao_result: parseJsonbObject(cols[0].mao_result),
            mao_updated_at: cols[0].mao_updated_at || null
          };
        }
      } catch (colErr) {
        if (colErr?.code !== '42703') throw colErr;
      }

      let history = [];
      try {
        const histRows = await sql`
          SELECT id, property_id, strategy, arv, asking_price, comps_used, assumptions, result, created_at
          FROM mao_history
          WHERE property_id = ${propertyId} AND lower(owner_email) = ${cleanEmail}
          ORDER BY created_at DESC
          LIMIT 25;
        `;
        history = histRows.map((h) => ({
          id: h.id,
          property_id: h.property_id,
          strategy: h.strategy,
          arv: h.arv != null ? Number(h.arv) : null,
          asking_price: h.asking_price != null ? Number(h.asking_price) : null,
          comps_used: Array.isArray(h.comps_used) ? h.comps_used : [],
          assumptions: parseJsonbObject(h.assumptions),
          result: parseJsonbObject(h.result),
          created_at: h.created_at
        }));
      } catch (histErr) {
        if (histErr?.code !== '42P01') throw histErr;
      }

      return res.status(200).json({ ...saved, history });
    }

    // POST / PUT /api/investor/mao
    if (req.method === 'POST' || req.method === 'PUT') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const propertyId = body.property_id ? String(body.property_id).trim() : '';
      if (!propertyId || !UUID_RE.test(propertyId)) {
        return res.status(400).json({ error: 'A valid property_id is required.' });
      }

      const rawStrategy = body.strategy ? String(body.strategy).trim().toLowerCase() : 'flip';
      if (!ALLOWED_MAO_STRATEGIES.includes(rawStrategy)) {
        return res.status(400).json({
          error: `Strategy must be one of: ${ALLOWED_MAO_STRATEGIES.join(', ')}`
        });
      }
      const strategy = normalizeStrategyKey(rawStrategy);

      const propRows = await sql`
        SELECT id FROM investor_properties
        WHERE id = ${propertyId} AND lower(owner_email) = ${cleanEmail}
        LIMIT 1;
      `;
      if (propRows.length === 0) {
        return res.status(404).json({ error: 'Saved property not found.' });
      }

      const assumptions =
        body.assumptions && typeof body.assumptions === 'object' && !Array.isArray(body.assumptions)
          ? body.assumptions
          : {};
      const result =
        body.result && typeof body.result === 'object' && !Array.isArray(body.result)
          ? body.result
          : {};
      const arv = sanitizeNum(body.arv ?? assumptions.arv ?? result?.summaryMetrics?.arv);
      const askingPrice = sanitizeNum(body.asking_price ?? assumptions.askingPrice ?? result?.askingPrice);
      const compsUsed = sanitizeCompsSnapshot(body.comps_used);

      try {
        const updatedRows = await sql`
          UPDATE investor_properties
          SET
            mao_assumptions = ${sql.json(assumptions)},
            mao_result = ${sql.json(result)},
            mao_updated_at = now()
          WHERE id = ${propertyId} AND lower(owner_email) = ${cleanEmail}
          RETURNING mao_assumptions, mao_result, mao_updated_at;
        `;

        const snapRows = await sql`
          INSERT INTO mao_history (
            owner_email,
            property_id,
            strategy,
            arv,
            asking_price,
            comps_used,
            assumptions,
            result
          ) VALUES (
            ${cleanEmail},
            ${propertyId},
            ${strategy},
            ${arv},
            ${askingPrice},
            ${sql.json(compsUsed)},
            ${sql.json(assumptions)},
            ${sql.json(result)}
          )
          RETURNING id, property_id, strategy, arv, asking_price, comps_used, assumptions, result, created_at;
        `;

        return res.status(200).json({
          mao_assumptions: parseJsonbObject(updatedRows[0]?.mao_assumptions),
          mao_result: parseJsonbObject(updatedRows[0]?.mao_result),
          mao_updated_at: updatedRows[0]?.mao_updated_at || new Date().toISOString(),
          snapshot: snapRows[0] || null
        });
      } catch (dbErr) {
        return sendSafeApiError(
          res,
          dbErr,
          'Save MAO error',
          'Unable to save Max Allowable Offer right now.'
        );
      }
    }

    res.setHeader('Allow', ['GET', 'POST', 'PUT']);
    return res.status(405).json({ error: `Method ${req.method} not allowed` });
  } catch (err) {
    return sendSafeApiError(
      res,
      err,
      'Unhandled error in /api/investor/mao',
      'Unable to process MAO request right now.'
    );
  }
}

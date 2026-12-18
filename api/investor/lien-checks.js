import { getUserFromSession } from '../_lib/session.js';
import { getDb, parseJsonbObject, sendSafeApiError } from '../_lib/db.js';
import { cleanLienChecks } from '../../src/components/investor/lienChecks.js';

/**
 * GET /api/investor/lien-checks?property_id=...      -> { checks }
 * PUT /api/investor/lien-checks { property_id, checks } -> { checks }
 * The liens checklist, saved in investor_properties.before_offer_checklist.lien_checks.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  try {
    const user = await getUserFromSession(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    const email = String(user.email || '').trim().toLowerCase();
    const sql = getDb();
    const body = req.method === 'PUT' ? (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {})) : {};
    const id = String(req.query?.property_id || body.property_id || '').trim();
    if (!UUID_RE.test(id)) return res.status(400).json({ error: 'A valid property_id is required.' });

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT before_offer_checklist FROM investor_properties
        WHERE id = ${id} AND lower(owner_email) = ${email} LIMIT 1;
      `;
      if (!rows.length) return res.status(404).json({ error: 'Saved property not found.' });
      return res.status(200).json({ checks: cleanLienChecks(parseJsonbObject(rows[0].before_offer_checklist).lien_checks) });
    }

    if (req.method === 'PUT') {
      const checks = cleanLienChecks(body.checks);
      const rows = await sql`
        UPDATE investor_properties
        SET before_offer_checklist = jsonb_set(COALESCE(before_offer_checklist, '{}'::jsonb), '{lien_checks}', ${sql.json(checks)}, true)
        WHERE id = ${id} AND lower(owner_email) = ${email}
        RETURNING id;
      `;
      if (!rows.length) return res.status(404).json({ error: 'Saved property not found.' });
      return res.status(200).json({ checks });
    }

    res.setHeader('Allow', ['GET', 'PUT']);
    return res.status(405).json({ error: `Method ${req.method} not allowed` });
  } catch (err) {
    return sendSafeApiError(res, err, 'Lien checklist error');
  }
}

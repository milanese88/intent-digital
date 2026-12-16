import { getUserFromSession } from '../_lib/session.js';
import { getDb, sendSafeApiError } from '../_lib/db.js';
import { sanitizeReportStyle } from '../../src/components/investor/reportStyle.js';

// Saved looks for the Deal Report / PDF.
// GET     /api/investor/report-presets          -> { items }
// POST    { name, settings, is_default? }       -> { preset }
// PATCH   { id, name?, settings?, is_default? }  -> { preset }
// DELETE  /api/investor/report-presets?id=UUID  -> { ok }
//
// Owner only (share-link guests never reach this endpoint).

function cleanName(v) {
  const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, 60) : null;
}

function shape(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    settings: sanitizeReportStyle(row.settings),
    is_default: Boolean(row.is_default),
    updated_at: row.updated_at
  };
}

export default async function handler(req, res) {
  try {
    const user = await getUserFromSession(req);
    if (!user || user.guest) return res.status(401).json({ error: 'Unauthorized' });

    const sql = getDb();
    const email = (user.email || '').trim().toLowerCase();

    if (req.method === 'GET') {
      try {
        const rows = await sql`
          SELECT * FROM report_presets
          WHERE lower(owner_email) = ${email}
          ORDER BY is_default DESC, created_at ASC
          LIMIT 50;
        `;
        return res.status(200).json({ items: rows.map(shape) });
      } catch (err) {
        if (err?.code === '42P01') return res.status(200).json({ items: [], schemaNeedsUpdate: true });
        throw err;
      }
    }

    if (req.method === 'POST') {
      const body = req.body || {};
      const name = cleanName(body.name);
      if (!name) return res.status(400).json({ error: 'Give the preset a name.' });
      const settings = sanitizeReportStyle(body.settings);
      const makeDefault = Boolean(body.is_default);
      const count = await sql`SELECT count(*)::int AS n FROM report_presets WHERE lower(owner_email) = ${email};`;
      if ((count[0]?.n || 0) >= 50) return res.status(400).json({ error: 'You have 50 presets. Delete one first.' });
      if (makeDefault) {
        await sql`UPDATE report_presets SET is_default = false, updated_at = now() WHERE lower(owner_email) = ${email} AND is_default;`;
      }
      const rows = await sql`
        INSERT INTO report_presets (owner_email, name, settings, is_default)
        VALUES (${email}, ${name}, ${sql.json(settings)}, ${makeDefault})
        RETURNING *;
      `;
      return res.status(201).json({ preset: shape(rows[0]) });
    }

    if (req.method === 'PATCH') {
      const body = req.body || {};
      const id = String(body.id || '').slice(0, 64);
      if (!id) return res.status(400).json({ error: 'id is required' });
      const existing = await sql`SELECT * FROM report_presets WHERE id = ${id} AND lower(owner_email) = ${email} LIMIT 1;`;
      if (!existing[0]) return res.status(404).json({ error: 'Preset not found.' });

      const name = body.name !== undefined ? cleanName(body.name) : existing[0].name;
      if (!name) return res.status(400).json({ error: 'Give the preset a name.' });
      const settings = body.settings !== undefined ? sanitizeReportStyle(body.settings) : sanitizeReportStyle(existing[0].settings);
      let isDefault = Boolean(existing[0].is_default);
      if (body.is_default !== undefined) {
        isDefault = Boolean(body.is_default);
        if (isDefault) {
          await sql`UPDATE report_presets SET is_default = false, updated_at = now() WHERE lower(owner_email) = ${email} AND is_default AND id <> ${id};`;
        }
      }
      const rows = await sql`
        UPDATE report_presets
        SET name = ${name}, settings = ${sql.json(settings)}, is_default = ${isDefault}, updated_at = now()
        WHERE id = ${id} AND lower(owner_email) = ${email}
        RETURNING *;
      `;
      return res.status(200).json({ preset: shape(rows[0]) });
    }

    if (req.method === 'DELETE') {
      const id = String(req.query?.id || '').slice(0, 64);
      if (!id) return res.status(400).json({ error: 'id is required' });
      await sql`DELETE FROM report_presets WHERE id = ${id} AND lower(owner_email) = ${email};`;
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    return sendSafeApiError(res, err, 'Report presets API');
  }
}

import { getDb, parseJsonbObject, sendSafeApiError } from './_lib/db.js';

// PUBLIC (no login): GET /api/share?token=XXXX
// Returns only the frozen, whitelisted snapshot of a shared property.
// 404 for unknown tokens; 410 for links that were turned off or expired.

export default async function handler(req, res) {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    const token = String(req.query?.token || '').trim();
    if (!/^[A-Za-z0-9_-]{8,40}$/.test(token)) {
      return res.status(404).json({ error: 'This link is not valid.' });
    }

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');

    const sql = getDb();
    const rows = await sql`
      SELECT id, property_id, recipient_name, from_name, from_phone, from_email, note, sections, snapshot, expires_at, revoked_at, created_at
      FROM property_shares
      WHERE token = ${token}
      LIMIT 1;
    `;
    const row = rows[0];
    if (!row) return res.status(404).json({ error: 'This link is not valid.' });
    if (row.revoked_at) return res.status(410).json({ error: 'This link was turned off by the person who shared it.' });
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
      return res.status(410).json({ error: 'This link has expired. Ask for a new one.' });
    }

    // Count the visit (non-blocking for the viewer if it fails)
    try {
      await sql`
        UPDATE property_shares
        SET view_count = view_count + 1, last_viewed_at = now()
        WHERE id = ${row.id};
      `;
    } catch (_) {
      // ignore
    }

    const sections = parseJsonbObject(row.sections);
    const snapshot = parseJsonbObject(row.snapshot);
    return res.status(200).json({
      property_id: (sections.report !== false || sections.tools !== false) ? row.property_id : null,
      recipient_name: row.recipient_name,
      from_name: row.from_name,
      from_phone: row.from_phone,
      from_email: row.from_email,
      note: row.note,
      sections,
      expires_at: row.expires_at,
      shared_at: row.created_at,
      property: snapshot.property || {},
      headline: sections.numbers || sections.deal ? (snapshot.headline || {}) : {},
      photos: sections.photos ? (snapshot.photos || []) : [],
      analyses: sections.underwrite ? (snapshot.analyses || []) : []
    });
  } catch (err) {
    return sendSafeApiError(res, err, 'Shared property', 'This link could not be opened right now. Try again in a minute.');
  }
}

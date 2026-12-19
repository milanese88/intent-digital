import { getUserFromSession } from '../_lib/session.js';
import { getDb, sendSafeApiError, parseJsonbObject } from '../_lib/db.js';
import { del } from '@vercel/blob';
import { DOC_KIND_IDS, UPLOAD_TYPES, MAX_UPLOAD_BYTES } from '../../src/components/designer/documentKinds.js';

/**
 * Designer Hub documents: proposals, contracts, guides, questionnaires,
 * mood board templates and portfolio pieces.
 * Step 1 stores uploaded files (the file itself goes straight to Vercel Blob
 * through /api/designer/document-upload); built templates come next.
 *
 * GET    ?kind=proposals            -> { documents }
 * GET    ?counts=1                  -> { counts: { proposals: 2, ... } }
 * POST   { kind, title, file_url, file_name, content_type, file_size }   (uploaded file)
 * POST   { kind, title, source: 'built', body }                          (built from the kit)
 * PATCH  { id, title?, body? }
 * DELETE ?id=...
 */

let tableReady = false;
export async function ensureDocumentsTable(sql) {
  if (tableReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS designer_documents (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_email TEXT NOT NULL,
      kind TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'upload',
      title TEXT NOT NULL,
      file_url TEXT,
      file_name TEXT,
      content_type TEXT,
      file_size INTEGER,
      body JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  await sql`CREATE INDEX IF NOT EXISTS designer_documents_owner_kind ON designer_documents (lower(owner_email), kind)`;
  tableReady = true;
}

const isBlobUrl = (u) => /^https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\//i.test(String(u || ''));
const MAX_BODY_CHARS = 400000;
// Returns the body object when it is valid and small enough, else null.
// Stored with sql.json() so postgres.js writes real JSONB (not a JSON string).
const cleanBody = (b) => {
  const obj = typeof b === 'string' ? parseJsonbObject(b) : b;
  if (!obj || typeof obj !== 'object' || !Array.isArray(obj.pages)) return null;
  return JSON.stringify(obj).length > MAX_BODY_CHARS ? null : obj;
};
// Older rows were saved double-encoded; always hand the browser an object.
const out = (row) => (row ? { ...row, body: row.body == null ? null : parseJsonbObject(row.body) } : row);
const cleanTitle = (t, fallback = 'Untitled') => (String(t || '').replace(/\s+/g, ' ').trim().slice(0, 120) || fallback);

export default async function handler(req, res) {
  try {
    const user = await getUserFromSession(req);
    if (!user || user.guest) return res.status(401).json({ error: 'Unauthorized' });
    const email = String(user.email || '').trim().toLowerCase();
    const sql = getDb();
    await ensureDocumentsTable(sql);

    if (req.method === 'GET') {
      if (req.query?.counts) {
        const rows = await sql`SELECT kind, count(*)::int AS n FROM designer_documents WHERE lower(owner_email) = ${email} GROUP BY kind`;
        return res.status(200).json({ counts: Object.fromEntries(rows.map((r) => [r.kind, r.n])) });
      }
      const kind = String(req.query?.kind || '');
      if (!DOC_KIND_IDS.includes(kind)) return res.status(400).json({ error: 'Unknown document type.' });
      const documents = await sql`
        SELECT id, kind, source, title, file_url, file_name, content_type, file_size, body, created_at, updated_at
        FROM designer_documents
        WHERE lower(owner_email) = ${email} AND kind = ${kind}
        ORDER BY updated_at DESC`;
      return res.status(200).json({ documents: documents.map(out) });
    }

    if (req.method === 'POST') {
      const b = req.body || {};
      if (!DOC_KIND_IDS.includes(b.kind)) return res.status(400).json({ error: 'Unknown document type.' });
      if (b.source === 'built') {
        const obj = cleanBody(b.body);
        if (!obj) return res.status(400).json({ error: 'That document is empty or too large.' });
        const rows = await sql`
          INSERT INTO designer_documents (owner_email, kind, source, title, body)
          VALUES (${email}, ${b.kind}, 'built', ${cleanTitle(b.title)}, ${sql.json(obj)})
          RETURNING id, kind, source, title, file_url, file_name, content_type, file_size, body, created_at, updated_at`;
        return res.status(201).json({ document: out(rows[0]) });
      }
      if (!isBlobUrl(b.file_url)) return res.status(400).json({ error: 'Upload the file first.' });
      const size = Number(b.file_size) || null;
      if (size && size > MAX_UPLOAD_BYTES) return res.status(400).json({ error: 'That file is larger than 40 MB.' });
      const type = String(b.content_type || '').slice(0, 120);
      const name = String(b.file_name || '').slice(0, 200);
      const rows = await sql`
        INSERT INTO designer_documents (owner_email, kind, source, title, file_url, file_name, content_type, file_size)
        VALUES (${email}, ${b.kind}, 'upload', ${cleanTitle(b.title, name.replace(/\.[a-z0-9]+$/i, '') || 'Untitled')}, ${b.file_url}, ${name}, ${UPLOAD_TYPES[type] ? type : type || null}, ${size})
        RETURNING id, kind, source, title, file_url, file_name, content_type, file_size, body, created_at, updated_at`;
      return res.status(201).json({ document: rows[0] });
    }

    if (req.method === 'PATCH') {
      const { id, title, body } = req.body || {};
      if (!id) return res.status(400).json({ error: 'id is required.' });
      let obj = null;
      if (body !== undefined) {
        obj = cleanBody(body);
        if (!obj) return res.status(400).json({ error: 'That document is too large to save.' });
      }
      if (!obj && title === undefined) return res.status(400).json({ error: 'Nothing to save.' });
      let rows;
      if (obj && title !== undefined) {
        rows = await sql`UPDATE designer_documents SET title = ${cleanTitle(title)}, body = ${sql.json(obj)}, updated_at = NOW()
          WHERE id = ${id} AND lower(owner_email) = ${email} RETURNING id, kind, source, title, file_url, file_name, content_type, file_size, body, created_at, updated_at`;
      } else if (obj) {
        rows = await sql`UPDATE designer_documents SET body = ${sql.json(obj)}, updated_at = NOW()
          WHERE id = ${id} AND lower(owner_email) = ${email} RETURNING id, kind, source, title, file_url, file_name, content_type, file_size, body, created_at, updated_at`;
      } else {
        rows = await sql`UPDATE designer_documents SET title = ${cleanTitle(title)}, updated_at = NOW()
          WHERE id = ${id} AND lower(owner_email) = ${email} RETURNING id, kind, source, title, file_url, file_name, content_type, file_size, body, created_at, updated_at`;
      }
      if (!rows.length) return res.status(404).json({ error: 'Document not found.' });
      return res.status(200).json({ document: out(rows[0]) });
    }

    if (req.method === 'DELETE') {
      const id = req.query?.id || req.body?.id;
      if (!id) return res.status(400).json({ error: 'id is required.' });
      const rows = await sql`DELETE FROM designer_documents WHERE id = ${id} AND lower(owner_email) = ${email} RETURNING file_url`;
      if (!rows.length) return res.status(404).json({ error: 'Document not found.' });
      if (isBlobUrl(rows[0].file_url)) {
        try { await del(rows[0].file_url, { token: process.env.BLOB_READ_WRITE_TOKEN }); } catch (e) { console.warn('designer doc blob delete:', e.message); }
      }
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: `Method ${req.method} not allowed` });
  } catch (err) {
    return sendSafeApiError(res, err, 'designer-documents', 'Couldn\u2019t load your documents.');
  }
}

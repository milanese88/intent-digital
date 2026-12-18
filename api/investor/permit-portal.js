import { getUserFromSession, getCleanEnv } from '../_lib/session.js';
import { getDb, sendSafeApiError } from '../_lib/db.js';
import { PERMIT_SOURCES, PERMIT_SEARCH_LINKS, normalizeCity } from '../_lib/permits/index.js';
import { findPermitPortal } from '../_lib/permits/permitPortalAi.js';
import { AI_MODEL } from '../_lib/zoningRulesAi.js';

/**
 * Permit search page for any city.
 * GET  /api/investor/permit-portal?city=Pompano%20Beach&county=Broward
 *      -> { status: 'known' | 'ok' | 'not_found' | 'none', portal?, reason? }
 * POST { city, county, refresh? } -> finds it with Claude once and saves it.
 */

let tableReady = false;
async function ensureTable(sql) {
  if (tableReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS permit_portals (
      city_key TEXT PRIMARY KEY,
      city TEXT NOT NULL,
      county TEXT,
      status TEXT NOT NULL,
      portal JSONB,
      reason TEXT,
      model TEXT,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
  tableReady = true;
}

const WINDOW_MS = 60 * 60 * 1000;
const hits = new Map();
function allow(key, max = 20) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= max) return false;
  list.push(now);
  hits.set(key, list);
  return true;
}

function shape(row) {
  if (!row) return { status: 'none' };
  let portal = row.portal;
  if (typeof portal === 'string') { try { portal = JSON.parse(portal); } catch (e) { portal = null; } }
  return { status: row.status, portal: row.status === 'ok' ? { ...portal, foundBy: 'claude', foundAt: row.updated_at } : null, reason: row.reason || null };
}

export default async function handler(req, res) {
  try {
    const user = await getUserFromSession(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });
    const src = req.method === 'GET' ? (req.query || {}) : (req.body || {});
    const cityRaw = typeof src.city === 'string' ? src.city.trim().slice(0, 60) : '';
    const key = normalizeCity(cityRaw);
    if (!key) return res.status(400).json({ error: 'city is required.' });
    const county = /palm/i.test(src.county || '') ? 'Palm Beach' : /broward/i.test(src.county || '') ? 'Broward' : null;

    const known = PERMIT_SOURCES[key] || PERMIT_SEARCH_LINKS[key];
    if (known) {
      return res.status(200).json({ status: 'known', portal: { city: known.city, name: known.name, searchUrl: known.searchUrl, extraLinks: known.extraLinks || [] } });
    }

    const sql = getDb();
    await ensureTable(sql);
    const rows = await sql`SELECT * FROM permit_portals WHERE city_key = ${key} LIMIT 1`;
    const existing = rows[0] || null;
    if (req.method === 'GET') return res.status(200).json(shape(existing));
    if (req.method !== 'POST') return res.status(405).json({ error: `Method ${req.method} not allowed` });
    if (user.guest) return res.status(403).json({ error: 'Only the owner can look up new permit portals.' });
    if (existing && !src.refresh) return res.status(200).json(shape(existing));

    const apiKey = getCleanEnv('ANTHROPIC_API_KEY');
    if (!apiKey) return res.status(503).json({ error: 'Claude is not connected. Add ANTHROPIC_API_KEY in Vercel and redeploy.' });
    if (!allow(String(user.id || user.email || 'owner'))) return res.status(429).json({ error: 'That\u2019s a lot of new cities in an hour. Try again a little later.' });

    const city = cityRaw.replace(/\b\w/g, (c) => c.toUpperCase());
    let out;
    try {
      out = await findPermitPortal({ apiKey, city, county });
    } catch (e) {
      return res.status(502).json({ error: e.message || 'Couldn\u2019t look up the permit portal.' });
    }
    const status = out.ok ? 'ok' : 'not_found';
    const saved = await sql`
      INSERT INTO permit_portals (city_key, city, county, status, portal, reason, model, created_by)
      VALUES (${key}, ${city}, ${county}, ${status}, ${out.ok ? sql.json(out.portal) : null}, ${out.ok ? null : out.reason}, ${AI_MODEL}, ${String(user.email || user.id || '')})
      ON CONFLICT (city_key) DO UPDATE SET
        county = EXCLUDED.county, status = EXCLUDED.status, portal = EXCLUDED.portal,
        reason = EXCLUDED.reason, model = EXCLUDED.model, updated_at = NOW()
      RETURNING *`;
    return res.status(200).json(shape(saved[0]));
  } catch (err) {
    return sendSafeApiError(res, err, 'permit-portal', 'Couldn\u2019t load the permit portal.');
  }
}

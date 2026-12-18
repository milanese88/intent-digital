import { getUserFromSession, getCleanEnv } from '../_lib/session.js';
import { getDb, sendSafeApiError } from '../_lib/db.js';
import { normCity, normCode, readRulesWithClaude, cleanAiRules, bandsForJson, reviveBands, AI_MODEL } from '../_lib/zoningRulesAi.js';

/**
 * Setback rules for cities and districts that aren't in the typed-in library.
 *
 * GET  /api/investor/zoning-rules?municipality=Oakland%20Park&code=R-1
 *      -> { status: 'ok' | 'not_found' | 'none', rules?, reason?, updatedAt? }
 * POST /api/investor/zoning-rules  { municipality, code, county?, refresh? }
 *      Reads the district from the city's code with Claude (web search + fetch),
 *      checks every number, saves it once per city + district and returns it.
 */

const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 15;
const hits = new Map();
function allow(key) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) return false;
  list.push(now);
  hits.set(key, list);
  return true;
}

let tableReady = false;
async function ensureTable(sql) {
  if (tableReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS zoning_rules (
      municipality TEXT NOT NULL,
      zoning_code TEXT NOT NULL,
      county TEXT,
      status TEXT NOT NULL,
      rules JSONB,
      reason TEXT,
      model TEXT,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (municipality, zoning_code)
    )`;
  tableReady = true;
}

function shape(row) {
  if (!row) return { status: 'none' };
  let rules = row.rules;
  if (typeof rules === 'string') { try { rules = JSON.parse(rules); } catch (e) { rules = null; } }
  return {
    status: row.status,
    rules: row.status === 'ok' && rules ? reviveForJson(rules) : null,
    reason: row.reason || null,
    updatedAt: row.updated_at
  };
}
// Bands travel as [maxLotSqft|null, coverage, far|null]; the browser revives null as "any size".
function reviveForJson(rules) { return bandsForJson(reviveBands(rules)); }

export default async function handler(req, res) {
  try {
    const user = await getUserFromSession(req);
    if (!user) return res.status(401).json({ error: 'Unauthorized' });

    const src = req.method === 'GET' ? (req.query || {}) : (req.body || {});
    const municipality = normCity(src.municipality);
    const code = normCode(src.code);
    if (!municipality || !code) return res.status(400).json({ error: 'municipality and code are required.' });

    const sql = getDb();
    await ensureTable(sql);
    const rows = await sql`SELECT * FROM zoning_rules WHERE municipality = ${municipality} AND zoning_code = ${code} LIMIT 1`;
    const existing = rows[0] || null;

    if (req.method === 'GET') return res.status(200).json(shape(existing));
    if (req.method !== 'POST') return res.status(405).json({ error: `Method ${req.method} not allowed` });

    if (user.guest) return res.status(403).json({ error: 'Only the owner can read new zoning codes.' });
    if (existing && !src.refresh) return res.status(200).json(shape(existing));

    const apiKey = getCleanEnv('ANTHROPIC_API_KEY');
    if (!apiKey) return res.status(503).json({ error: 'Claude is not connected. Add ANTHROPIC_API_KEY in Vercel and redeploy.' });
    if (!allow(String(user.id || user.email || 'owner'))) {
      return res.status(429).json({ error: 'That\u2019s a lot of new zoning codes in an hour. Try again a little later.' });
    }

    const county = typeof src.county === 'string' ? src.county.replace(/\s*county\s*$/i, '').trim().slice(0, 40) : null;
    let out;
    try {
      const { raw } = await readRulesWithClaude({ apiKey, municipality, county, code });
      out = cleanAiRules(raw, { code, model: AI_MODEL });
    } catch (e) {
      return res.status(e.status === 401 ? 503 : 502).json({ error: e.message || 'Couldn\u2019t read the city code.' });
    }

    const status = out.ok ? 'ok' : 'not_found';
    const rulesJson = out.ok ? bandsForJson(out.rules) : null;
    const saved = await sql`
      INSERT INTO zoning_rules (municipality, zoning_code, county, status, rules, reason, model, created_by)
      VALUES (${municipality}, ${code}, ${county}, ${status}, ${rulesJson ? sql.json(rulesJson) : null}, ${out.ok ? null : out.reason}, ${AI_MODEL}, ${String(user.email || user.id || '')})
      ON CONFLICT (municipality, zoning_code) DO UPDATE SET
        county = EXCLUDED.county,
        status = EXCLUDED.status,
        rules = EXCLUDED.rules,
        reason = EXCLUDED.reason,
        model = EXCLUDED.model,
        updated_at = NOW()
      RETURNING *`;
    return res.status(200).json(shape(saved[0]));
  } catch (err) {
    return sendSafeApiError(res, err, 'zoning-rules', 'Couldn\u2019t load the zoning rules.');
  }
}

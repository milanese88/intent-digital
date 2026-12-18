/**
 * Zoning rules read from a city's code by Claude
 * ----------------------------------------------
 * When a city or district isn't in our typed-in setbacks library, the server asks
 * Claude to find that district's residential dimensional standards in the city's
 * own code (web search + web fetch), and to return them as JSON in the same shape
 * as the library. Every number is checked for range before it is saved; anything
 * the code doesn't state stays null so the Studio never shows an invented rule.
 */

export const AI_MODEL = 'claude-sonnet-5-5';
const API_URL = 'https://api.anthropic.com/v1/messages';

export function normCity(m) {
  if (!m) return null;
  const s = String(m)
    .replace(/^\s*(city|town|village)\s+of\s+/i, '')
    .toLowerCase()
    .replace(/[^a-z .'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || s === 'unknown' || s === 'unincorporated') return s ? s.replace(/\b\w/g, (c) => c.toUpperCase()) : null;
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function normCode(code) {
  if (!code) return null;
  return String(code).toUpperCase().replace(/\s+/g, '').replace(/^([A-Z]+)(\d)/, '$1-$2');
}

export const SYSTEM = `You read municipal zoning codes for a real estate analysis tool in South Florida.

Task: find the residential dimensional standards (setbacks, height, lot coverage, floor area ratio) for ONE zoning district in ONE city's or county's land development code, and return them as JSON.

How to work:
- Search for the official code first: library.municode.com, codelibrary.amlegal.com, ecode360.com, or the city's own website (zoning guides, setback tables). Prefer the code text or its dimensional table over summaries, and the current code over old PDFs.
- Read the page that has the district's table (web fetch) when the search snippet isn't enough.
- Use the standards for a single-family house (principal building). If the table splits by lot width or by building height, capture that in the fields below.
- Never guess. If the code doesn't state a number, use null. If you cannot find this district in this jurisdiction's code, set "found": false and explain in "reason".

Return ONLY one JSON object, no prose before or after, with exactly these keys:
{
  "found": true,
  "reason": null,
  "district_name": "Single-family residential",
  "code_name": "Oakland Park Land Development Code",
  "section": "§24-52",
  "code_url": "https://...",
  "source_urls": ["https://..."],
  "front_ft": 25,
  "front_note": null,
  "side_ft": 7.5,
  "side_height_threshold_ft": 15,
  "side_extra_per_foot_above": 0.5,
  "narrow_lot": { "max_width_ft": 60, "side_ft": 5, "side_extra_per_foot_above": 0.3333 },
  "corner_side_ft": 15,
  "corner_pct_of_lot_width": null,
  "rear_ft": 15,
  "waterway_rear_ft": 15,
  "max_height_ft": 27,
  "max_stories": 2,
  "lot_coverage": [ { "max_lot_sqft": null, "coverage_pct": 40, "far": null } ],
  "min_lot_sqft": null,
  "min_lot_width_ft": null,
  "notes": ["short plain-English notes about anything special: front yard by block average, special plats, waterway rules"],
  "confidence": "high"
}

Field rules:
- All distances in feet. side_ft is the interior side yard for a one-story house.
- side_height_threshold_ft and side_extra_per_foot_above: only when the side yard grows with height (e.g. "+1 ft for each foot above 22 ft" is 22 and 1; "one-half the building height above 15 ft" with a 7.5 ft side is 15 and 0.5). Otherwise null and null.
- narrow_lot: only when narrower lots get a different side yard; otherwise null.
- corner_side_ft: street-side yard on a corner lot. corner_pct_of_lot_width: only when the code states it as a percent of lot width (e.g. 0.25), with corner_side_ft as the cap.
- lot_coverage: one entry per lot-size band, smallest first; max_lot_sqft null for "any size". coverage_pct is a percent (40 = 40%). far is a ratio (0.6) or null when the code has no FAR.
- front_note: when the front yard isn't a single number (block average, range), say so in a few words and put the default in front_ft.
- confidence: "high" when you read the district's table in the code itself, "medium" when from an official city guide or a partly legible table, "low" otherwise.`;

export function buildUserPrompt({ municipality, county, code }) {
  const where = municipality && !/unincorporated/i.test(municipality)
    ? `the City of ${municipality}${county ? `, ${county} County` : ''}, Florida`
    : `unincorporated ${county || ''} County, Florida`;
  return `Zoning district: ${code}\nJurisdiction: ${where}\n\nFind the residential setbacks, height, lot coverage and FAR for the ${code} district in ${where}, and return the JSON object.`;
}

/** The last {...} block in the model's text. */
export function extractJson(text) {
  if (!text) return null;
  const s = String(text).replace(/```json|```/g, '');
  const end = s.lastIndexOf('}');
  if (end < 0) return null;
  // walk back to the matching opening brace
  let depth = 0;
  for (let i = end; i >= 0; i -= 1) {
    if (s[i] === '}') depth += 1;
    else if (s[i] === '{') {
      depth -= 1;
      if (depth === 0) {
        try { return JSON.parse(s.slice(i, end + 1)); } catch (e) { return null; }
      }
    }
  }
  return null;
}

const num = (v, lo, hi) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
const url = (u) => (typeof u === 'string' && /^https:\/\/[^\s]+$/i.test(u) ? u : null);
const text = (t, max = 300) => (typeof t === 'string' && t.trim() ? t.trim().slice(0, max) : null);

/**
 * Check the model's JSON and turn it into the library's rule shape.
 * Returns { ok: true, rules } or { ok: false, reason }.
 */
export function cleanAiRules(raw, { code, checked = new Date().toISOString().slice(0, 10), model = AI_MODEL } = {}) {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'The code reader returned no usable answer.' };
  if (raw.found === false) return { ok: false, reason: text(raw.reason, 400) || `Couldn't find the ${code} district in this city's code.` };
  const front = num(raw.front_ft, 0, 100);
  const side = num(raw.side_ft, 0, 60);
  const rear = num(raw.rear_ft, 0, 100);
  if (front == null || side == null || rear == null) {
    return { ok: false, reason: `The code reader couldn't confirm the front, side and rear yards for ${code}.` };
  }
  const thr = num(raw.side_height_threshold_ft, 8, 60);
  const extra = num(raw.side_extra_per_foot_above, 0.05, 2);
  const nl = raw.narrow_lot && typeof raw.narrow_lot === 'object' ? raw.narrow_lot : null;
  const narrowLot = nl && num(nl.max_width_ft, 20, 200) != null && num(nl.side_ft, 0, 60) != null
    ? {
      maxWidth: num(nl.max_width_ft, 20, 200),
      side: num(nl.side_ft, 0, 60),
      ...(thr && num(nl.side_extra_per_foot_above, 0.05, 2) != null ? { sideExtraPerFootAbove: num(nl.side_extra_per_foot_above, 0.05, 2) } : {})
    }
    : null;
  const bands = (Array.isArray(raw.lot_coverage) ? raw.lot_coverage : [])
    .map((b) => {
      let cov = num(b?.coverage_pct, 0.05, 100);
      if (cov != null && cov > 1) cov /= 100;
      if (cov == null || cov < 0.05) return null;
      const max = b?.max_lot_sqft == null ? Infinity : num(b.max_lot_sqft, 1000, 10000000) ?? Infinity;
      return [max, Math.round(cov * 1000) / 1000, num(b?.far, 0.05, 10)];
    })
    .filter(Boolean)
    .sort((a, b) => a[0] - b[0]);
  const cornerMax = num(raw.corner_side_ft, 0, 60);
  const sources = [...new Set([url(raw.code_url), ...(Array.isArray(raw.source_urls) ? raw.source_urls.map(url) : [])].filter(Boolean))].slice(0, 5);
  const notes = (Array.isArray(raw.notes) ? raw.notes : []).map((n) => text(n, 280)).filter(Boolean).slice(0, 4);
  const frontNote = text(raw.front_note, 200);
  const confidence = ['high', 'medium', 'low'].includes(raw.confidence) ? raw.confidence : 'low';

  const rules = {
    name: text(raw.district_name, 80) || `${code} district`,
    codeName: text(raw.code_name, 120) || 'City code',
    codeUrl: url(raw.code_url) || sources[0] || null,
    section: text(raw.section, 60) || '',
    checked,
    front,
    ...(frontNote ? { frontNote } : {}),
    side,
    sideHeightThreshold: thr && extra ? thr : null,
    sideExtraPerFootAbove: thr && extra ? extra : 0,
    ...(narrowLot ? { narrowLot } : {}),
    cornerMax: cornerMax ?? side,
    cornerPctOfWidth: num(raw.corner_pct_of_lot_width, 0.05, 1),
    rear,
    rearWaterway: num(raw.waterway_rear_ft, 0, 100) ?? rear,
    maxHeight: num(raw.max_height_ft, 10, 200),
    maxStories: num(raw.max_stories, 1, 20),
    ...(bands.length ? { bands } : {}),
    minLotSqft: num(raw.min_lot_sqft, 500, 10000000),
    minLotWidth: num(raw.min_lot_width_ft, 10, 1000),
    notes,
    ai: { confidence, sources, model }
  };
  return { ok: true, rules };
}

/** Bands survive JSON (Infinity -> null) and come back as Infinity. */
export function reviveBands(rules) {
  if (!rules || !Array.isArray(rules.bands)) return rules;
  return { ...rules, bands: rules.bands.map(([max, c, f]) => [max == null ? Infinity : max, c, f ?? null]) };
}
export function bandsForJson(rules) {
  if (!rules || !Array.isArray(rules.bands)) return rules;
  return { ...rules, bands: rules.bands.map(([max, c, f]) => [Number.isFinite(max) ? max : null, c, f ?? null]) };
}

function lastText(content) {
  return (content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
}

/**
 * Ask Claude to read the code. Handles pause_turn continuations and falls back to
 * web search alone if web fetch isn't available on the account.
 */
export async function readRulesWithClaude({ apiKey, municipality, county, code, fetchImpl = fetch, budgetMs = 240000 }) {
  return askClaudeWithWebSearch({ apiKey, system: SYSTEM, user: buildUserPrompt({ municipality, county, code }), fetchImpl, budgetMs });
}

/**
 * One question to Claude with web search (and web fetch when the account has it).
 * Follows pause_turn, returns the last JSON object in the answer as `raw`.
 */
export async function askClaudeWithWebSearch({ apiKey, system, user, fetchImpl = fetch, budgetMs = 240000, maxSearch = 5, maxFetch = 4, maxTokens = 4000 }) {
  const started = Date.now();
  const tools = (withFetch) => [
    { type: 'web_search_20250305', name: 'web_search', max_uses: maxSearch },
    ...(withFetch && maxFetch ? [{ type: 'web_fetch_20250910', name: 'web_fetch', max_uses: maxFetch }] : [])
  ];
  let withFetch = maxFetch > 0;
  const messages = [{ role: 'user', content: user }];

  for (let round = 0; round < 6; round += 1) {
    const left = budgetMs - (Date.now() - started);
    if (left < 8000) throw Object.assign(new Error('Claude took too long to answer. Try again.'), { code: 'timeout' });
    const headers = { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' };
    if (withFetch) headers['anthropic-beta'] = 'web-fetch-2025-09-10';
    const resp = await fetchImpl(API_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: AI_MODEL, max_tokens: maxTokens, system, tools: tools(withFetch), messages }),
      signal: AbortSignal.timeout(Math.min(left - 2000, 150000))
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const msg = String(data?.error?.message || '');
      if (withFetch && resp.status === 400 && /fetch|beta|tool/i.test(msg)) { withFetch = false; round -= 1; continue; }
      const err = new Error(resp.status === 401 ? 'The Claude key was not accepted. Check ANTHROPIC_API_KEY in Vercel.'
        : resp.status === 429 ? 'Claude is busy right now. Try again in a minute.'
          : /web search/i.test(msg) ? 'Web search is turned off for this Claude account. Turn it on in the Claude Console (Settings, Privacy or Features), then try again.'
            : `Claude couldn't answer (${resp.status}).`);
      err.code = 'upstream';
      err.status = resp.status;
      throw err;
    }
    if (data.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: data.content });
      continue;
    }
    const raw = extractJson(lastText(data.content));
    return { raw, usage: data.usage || null, withFetch };
  }
  throw Object.assign(new Error('Claude took too many steps. Try again.'), { code: 'timeout' });
}

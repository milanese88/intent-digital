/**
 * Permit search page for a city the Studio doesn't read automatically.
 * Claude finds the city's official public permit search once; the server keeps it
 * (permit_portals table) for every later property in that city.
 */
import { askClaudeWithWebSearch, extractJson } from '../zoningRulesAi.js';

export const PORTAL_SYSTEM = `You find official building permit search pages for a real estate analysis tool in South Florida.

Task: for ONE city, town or county in Florida, find the official web page where the public can search that jurisdiction's building permits (by address, parcel/folio or permit number), and return it as JSON.

Rules:
- Use the jurisdiction's own website to find the link (look for "permit search", "permit history", "citizen access", "self service", "eServices"). The page you return must belong to the jurisdiction or the permit software it uses (accela.com, tylerhost.net, aspgov.com, sagesgov.com, citizenserve.com, mygovernmentonline.org, etc.). Never return a third-party data site.
- Some small towns have their building department run by the county or a private provider; then return that provider's official search page and say so in "note".
- If you cannot find a public search page, return the jurisdiction's building department page instead and set "kind": "department".
- Never guess a URL you did not see.

Return ONLY one JSON object:
{
  "found": true,
  "kind": "search",
  "name": "Pompano Beach permit portal",
  "url": "https://...",
  "software": "Accela" | "EnerGov" | "Click2Gov" | "SagesGov" | "CitizenServe" | "other" | null,
  "note": "short plain-English note, or null",
  "confidence": "high" | "medium" | "low"
}
If nothing official exists, return {"found": false, "reason": "..."}.`;

const url = (u) => (typeof u === 'string' && /^https:\/\/[^\s"<>]+$/i.test(u) ? u : null);
const BLOCKED = /(permitintel|permithunt|permitmint|countyoffice|publicrecords|searchsystems|buildzoom|zillow|redfin|realtor|yelp|bbb\.org|mapquest)/i;

export function cleanPortal(raw, city) {
  if (!raw || raw.found === false) return { ok: false, reason: (raw && typeof raw.reason === 'string' && raw.reason.slice(0, 300)) || `Couldn't find ${city}'s permit search.` };
  const u = url(raw.url);
  if (!u || BLOCKED.test(u)) return { ok: false, reason: `Couldn't confirm an official permit search for ${city}.` };
  return {
    ok: true,
    portal: {
      city,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : `${city} permit search`,
      searchUrl: u,
      kind: raw.kind === 'department' ? 'department' : 'search',
      software: typeof raw.software === 'string' ? raw.software.slice(0, 30) : null,
      note: typeof raw.note === 'string' ? raw.note.slice(0, 240) : null,
      confidence: ['high', 'medium', 'low'].includes(raw.confidence) ? raw.confidence : 'low'
    }
  };
}

export async function findPermitPortal({ apiKey, city, county, fetchImpl = fetch }) {
  const where = /unincorporated/i.test(city) ? `unincorporated ${county || ''} County, Florida (the county's own building permits)` : `${city}, ${county ? `${county} County, ` : ''}Florida`;
  const { raw } = await askClaudeWithWebSearch({
    apiKey,
    system: PORTAL_SYSTEM,
    user: `Jurisdiction: ${where}\n\nFind its official public building permit search page and return the JSON object.`,
    fetchImpl,
    budgetMs: 100000,
    maxSearch: 4,
    maxFetch: 2,
    maxTokens: 1500
  });
  return cleanPortal(raw, city);
}

export { extractJson };

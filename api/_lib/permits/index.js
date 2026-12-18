/**
 * Which permit portal covers which city, and one lookup function for all of them.
 * Cities not listed here get a link to their own search instead.
 */
import { lookupLauderBuild, lauderBuildSearchUrl } from './lauderbuild.js';
import { lookupEnerGov } from './energov.js';

const OAKLAND_PARK = 'https://oaklandparkfl-energovweb.tylerhost.net';

export const PERMIT_SOURCES = {
  'fort lauderdale': {
    city: 'Fort Lauderdale',
    name: 'LauderBuild',
    searchUrl: lauderBuildSearchUrl,
    lookup: (folio, opts) => lookupLauderBuild(folio, opts)
  },
  'oakland park': {
    city: 'Oakland Park',
    name: 'Oakland Park permit portal',
    searchUrl: `${OAKLAND_PARK}/apps/SelfService#/search`,
    lookup: (folio, opts) => lookupEnerGov(folio, { ...opts, baseUrl: OAKLAND_PARK })
  }
};

/** Search pages for cities we don't read automatically yet (verified links only). */
export const PERMIT_SEARCH_LINKS = {
  'delray beach': { city: 'Delray Beach', name: 'Delray Beach eServices', searchUrl: 'https://cityofdelraybeachfl-energovweb.tylerhost.net/apps/selfservice#/home' }
};

export function normalizeCity(city) {
  return String(city || '').toLowerCase().replace(/^city of\s+/, '').replace(/\s+/g, ' ').trim();
}

const cache = new Map(); // folio -> { at, value }
const TTL_MS = 10 * 60 * 1000;

/**
 * @returns {Promise<{connected:boolean, city:string|null, source?:object, searchUrl?:string|null,
 *   permits?:object[], codeCases?:object[], codeCasesChecked?:boolean, partial?:boolean, checkedAt?:string}>}
 */
export async function lookupPermits({ city, folio, refresh = false, fetchImpl, timeoutMs } = {}) {
  const key = normalizeCity(city);
  const src = PERMIT_SOURCES[key];
  const cleanFolio = String(folio || '').replace(/\D/g, '');
  if (!src) {
    const link = PERMIT_SEARCH_LINKS[key];
    return { connected: false, city: link?.city || city || null, searchUrl: link?.searchUrl || null, sourceName: link?.name || null };
  }
  if (!cleanFolio) return { connected: false, city: src.city, searchUrl: src.searchUrl, sourceName: src.name, reason: 'no_folio' };
  const cacheKey = `${key}:${cleanFolio}`;
  const hit = cache.get(cacheKey);
  if (!refresh && hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const out = await src.lookup(cleanFolio, { ...(fetchImpl ? { fetchImpl } : {}), ...(timeoutMs ? { timeoutMs } : {}) });
  const value = {
    connected: true,
    city: src.city,
    sourceName: src.name,
    searchUrl: src.searchUrl,
    folio: cleanFolio,
    checkedAt: new Date().toISOString(),
    ...out
  };
  cache.set(cacheKey, { at: Date.now(), value });
  return value;
}

/**
 * Which permit portal covers which city, and one lookup function for all of them.
 * Cities not listed here get a link to their own search instead.
 */
import { lookupLauderBuild, lauderBuildSearchUrl } from './lauderbuild.js';
import { lookupEnerGov } from './energov.js';

const OAKLAND_PARK = 'https://oaklandparkfl-energovweb.tylerhost.net';
const DELRAY = 'https://cityofdelraybeachfl-energovweb.tylerhost.net';
const BOCA = 'https://bocaratonfl-energovpub.tylerhost.net';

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
  },
  'delray beach': {
    city: 'Delray Beach',
    name: 'Delray Beach eServices',
    searchUrl: `${DELRAY}/apps/selfservice#/search`,
    lookup: (folio, opts) => lookupEnerGov(folio, { ...opts, baseUrl: DELRAY, tenantUrl: 'Home', extended: true })
  },
  'boca raton': {
    city: 'Boca Raton',
    name: 'Boca eHub',
    searchUrl: `${BOCA}/apps/selfservice/BocaRatonFLProd#/search`,
    // eHub holds permits from 2016 on; the historical site (permits up to Feb 2023) is behind a CAPTCHA, so we only link it.
    extraLinks: [{ label: 'Older permits (Boca historical site)', url: 'https://boca-egov.aspgov.com/Click2GovBP/index.html' }],
    lookup: (folio, opts) => lookupEnerGov(folio, { ...opts, baseUrl: BOCA, tenantName: 'BocaRatonFLProd', tenantUrl: 'BocaRatonFLProd', extended: true })
  }
};

/** Search pages for cities we don't read automatically yet (verified links only). */
// Boynton Beach (SagesGov) and Lake Worth Beach (Click2Gov) put their public search behind a CAPTCHA,
// so the Studio links to them instead of reading them.
export const PERMIT_SEARCH_LINKS = {
  'boynton beach': {
    city: 'Boynton Beach',
    name: 'SagesGov',
    searchUrl: 'https://www.sagesgov.com/boyntonbeach-fl/portal/search.aspx',
    extraLinks: [{ label: 'Permits before May 2021', url: 'https://byb2-egov.aspgov.com/Click2GovBP/index.html' }]
  },
  'lake worth beach': { city: 'Lake Worth Beach', name: 'Lake Worth Beach permit search', searchUrl: 'https://lkwo-egov.aspgov.com/Click2GovBP/selectpermit.html' },
  'lake worth': { city: 'Lake Worth Beach', name: 'Lake Worth Beach permit search', searchUrl: 'https://lkwo-egov.aspgov.com/Click2GovBP/selectpermit.html' }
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
    return { connected: false, city: link?.city || city || null, searchUrl: link?.searchUrl || null, sourceName: link?.name || null, extraLinks: link?.extraLinks || [] };
  }
  if (!cleanFolio) return { connected: false, city: src.city, searchUrl: src.searchUrl, sourceName: src.name, extraLinks: src.extraLinks || [], reason: 'no_folio' };
  const cacheKey = `${key}:${cleanFolio}`;
  const hit = cache.get(cacheKey);
  if (!refresh && hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const out = await src.lookup(cleanFolio, { ...(fetchImpl ? { fetchImpl } : {}), ...(timeoutMs ? { timeoutMs } : {}) });
  const value = {
    connected: true,
    city: src.city,
    sourceName: src.name,
    searchUrl: src.searchUrl,
    extraLinks: src.extraLinks || [],
    folio: cleanFolio,
    checkedAt: new Date().toISOString(),
    ...out
  };
  cache.set(cacheKey, { at: Date.now(), value });
  return value;
}

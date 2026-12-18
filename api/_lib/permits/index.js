/**
 * Which permit portal covers which city, and one lookup function for all of them.
 * Cities not listed here get a link to their own search instead.
 */
import { lookupAccela, lauderBuildSearchUrl } from './lauderbuild.js';
import { lookupEnerGov } from './energov.js';

/*
 * Every Broward and Palm Beach city was checked on Dec 18, 2026:
 *  - Tyler EnerGov and Accela portals with an open public search are read automatically
 *    (EnerGov looks up its own tenant, so a city is one line here);
 *  - portals behind a CAPTCHA or bot check (Pembroke Pines, Miramar, Sunrise, West Palm Beach,
 *    Boynton Beach, Lake Worth Beach) and Hollywood's building site (search errors) get a link;
 *  - any other city gets its search page found once by Claude (api/investor/permit-portal.js).
 */
const energov = (city, host, extra = {}) => {
  const root = /^https?:/.test(host) ? host : `https://${host}/apps/selfservice`;
  return {
    city,
    name: extra.name || `${city} permit portal`,
    searchUrl: extra.searchUrl || `${root}#/search`,
    ...(extra.extraLinks ? { extraLinks: extra.extraLinks } : {}),
    lookup: (folio, opts) => lookupEnerGov(folio, { ...opts, root })
  };
};
const accela = (city, root, modules, extra = {}) => ({
  city,
  name: extra.name || `${city} Citizen Access`,
  searchUrl: `${root}/Cap/CapHome.aspx?module=${modules.permits}&TabName=${modules.permits}`,
  lookup: (folio, opts) => lookupAccela(folio, { ...opts, root, modules, name: extra.name || `${city} Citizen Access` })
});
const ACA = 'https://aca-prod.accela.com';

export const PERMIT_SOURCES = {
  // Broward
  'fort lauderdale': { ...accela('Fort Lauderdale', `${ACA}/FTL`, { permits: 'Permits', enforcement: 'Enforcement', planning: 'Planning' }, { name: 'LauderBuild' }), searchUrl: lauderBuildSearchUrl },
  'cooper city': accela('Cooper City', `${ACA}/COOPER`, { permits: 'Building', enforcement: 'Enforcement', planning: 'Planning' }),
  weston: accela('Weston', `${ACA}/WESTON`, { permits: 'Building', enforcement: null, planning: 'Planning' }),
  plantation: accela('Plantation', 'https://aca.plantation.org/CitizenAccess', { permits: 'Building', enforcement: 'Enforcement', planning: 'Planning' }, { name: 'Plantation E-Permit portal' }),
  'oakland park': energov('Oakland Park', 'oaklandparkfl-energovweb.tylerhost.net'),
  lauderhill: energov('Lauderhill', 'cityoflauderhillfl-energovweb.tylerhost.net'),
  'dania beach': energov('Dania Beach', 'cityofdaniabeachfl-energovweb.tylerhost.net'),
  // Palm Beach
  'delray beach': energov('Delray Beach', 'cityofdelraybeachfl-energovweb.tylerhost.net', { name: 'Delray Beach eServices' }),
  'boca raton': energov('Boca Raton', 'bocaratonfl-energovpub.tylerhost.net', {
    name: 'Boca eHub',
    searchUrl: 'https://bocaratonfl-energovpub.tylerhost.net/apps/selfservice/BocaRatonFLProd#/search',
    // eHub holds permits from 2016 on; the historical site (permits up to Feb 2023) is behind a CAPTCHA, so we only link it.
    extraLinks: [{ label: 'Older permits (Boca historical site)', url: 'https://boca-egov.aspgov.com/Click2GovBP/index.html' }]
  }),
  'palm beach': energov('Palm Beach', 'townofpalmbeachfl-energovweb.tylerhost.net', { name: 'Town of Palm Beach permit portal' }),
  'riviera beach': energov('Riviera Beach', 'rivierabeachfl-energovweb.tylerhost.net'),
  'lake park': energov('Lake Park', 'townoflakeparkfl-energovweb.tylerhost.net'),
  wellington: energov('Wellington', 'wellingtonfl-energovweb.tylerhost.net'),
  'palm beach gardens': energov('Palm Beach Gardens', 'palmbeachgardensfl-energovweb.tylerhost.net')
};

/** Search pages for cities we can't read automatically (verified links). */
const link = (city, name, searchUrl, extraLinks) => ({ city, name, searchUrl, ...(extraLinks ? { extraLinks } : {}) });
export const PERMIT_SEARCH_LINKS = {
  'pembroke pines': link('Pembroke Pines', 'Pembroke Pines permit portal', 'https://pembrokepinesfl-energovweb.tylerhost.net/apps/selfservice#/search'),
  miramar: link('Miramar', 'Miramar permit portal', 'https://miramarfl-energovweb.tylerhost.net/apps/selfservice#/search'),
  sunrise: link('Sunrise', 'Sunrise permit portal', 'https://energov.sunrisefl.gov/EnerGov_Prod/selfservice#/search'),
  hollywood: link('Hollywood', 'Hollywood permit self-service', 'https://apps.hollywoodfl.org/building/PermitStatus.aspx', [
    { label: 'Code cases and planning (Accela)', url: `${ACA}/HOLLYWOOD/Cap/CapHome.aspx?module=Enforcement&TabName=Enforcement` }
  ]),
  'west palm beach': link('West Palm Beach', 'West Palm Beach permit portal', 'https://westpalmbeachfl-energovpub.tylerhost.net/apps/selfservice#/search'),
  'boynton beach': link('Boynton Beach', 'SagesGov', 'https://www.sagesgov.com/boyntonbeach-fl/portal/search.aspx', [
    { label: 'Permits before May 2021', url: 'https://byb2-egov.aspgov.com/Click2GovBP/index.html' }
  ]),
  'lake worth beach': link('Lake Worth Beach', 'Lake Worth Beach permit search', 'https://lkwo-egov.aspgov.com/Click2GovBP/selectpermit.html'),
  'lake worth': link('Lake Worth Beach', 'Lake Worth Beach permit search', 'https://lkwo-egov.aspgov.com/Click2GovBP/selectpermit.html'),
  'unincorporated broward': link('Unincorporated Broward', 'Broward County permit search', 'https://dpepp.broward.org/BCS/Default.aspx?PossePresentation=ParcelSearchByAddress')
};

export function normalizeCity(city) {
  return String(city || '').toLowerCase()
    .replace(/^(city|town|village)\s+of\s+/, '')
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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

/**
 * Permits and code cases from Accela Citizen Access portals: Fort Lauderdale's
 * LauderBuild, Cooper City, Weston, Plantation (self-hosted), and any other city
 * on Accela (one line in index.js).
 *
 * The public search needs no account. We make the same request the search page
 * makes: load the page, send its form back with the parcel number, read the
 * result table. One lookup per property, a few pages at most.
 */

const BASE = 'https://aca-prod.accela.com';
const AGENCY = 'FTL';
const originOf = (u) => (String(u).match(/^https?:\/\/[^/]+/) || [BASE])[0];
const UA = 'Mozilla/5.0 (compatible; IntentDigital-InvestorStudio/1.0; permit lookup)';
const MAX_PAGES = 5;
const GRID = 'ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList';
const GRID_TARGET = 'ctl00$PlaceHolderMain$dgvPermitList$gdvPermitList';

export const lauderBuildSearchUrl = `${BASE}/${AGENCY}/Cap/CapHome.aspx?module=Permits&TabName=Permits`;

const decode = (s) => String(s || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/\s+/g, ' ').trim();

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i'));
  return m ? m[1] : null;
};

/** Every named hidden input of the ASP.NET form. */
export function hiddenFields(html) {
  const out = new URLSearchParams();
  for (const tag of String(html).match(/<input\b[^>]*>/gi) || []) {
    if (!/type\s*=\s*"hidden"/i.test(tag)) continue;
    const name = attr(tag, 'name');
    if (!name) continue;
    out.set(htmlValue(name), htmlValue(attr(tag, 'value')));
  }
  return out;
}
// Hidden values (view state) must keep their exact characters: only undo entities.
const htmlValue = (v) => String(v || '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Rows of the result table. */
export function parseGrid(html, origin = BASE) {
  const s = String(html);
  const tableTag = (s.match(new RegExp(`<table\\b[^>]*id="${GRID}"[^>]*>`, 'i')) || [])[0];
  if (!tableTag) return { found: false, pageCount: 0, total: null, rows: [] };
  const pageCount = Number(attr(tableTag, 'pagecount')) || 1;
  const totalText = (s.match(/Showing\s+\d+-\d+\s+of\s+([\d,+]+)/i) || [])[1] || null;
  const prefixes = [...new Set([...s.matchAll(new RegExp(`id="(${GRID}_ctl\\d+)_lblUpdatedTime"`, 'g'))].map((m) => m[1]))];
  const field = (p, name, tag = 'span') => {
    const m = s.match(new RegExp(`id="${p}_${name}"[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
    return m ? decode(m[1]) : '';
  };
  const rows = prefixes.map((p) => {
    const link = s.match(new RegExp(`id="${p}_hlPermitNumber"[^>]*href="([^"]+)"`, 'i'));
    return {
      date: field(p, 'lblUpdatedTime'),
      number: field(p, 'lblPermitNumber1') || field(p, 'lblPermitNumber') || field(p, 'hlPermitNumber', 'a'),
      type: field(p, 'lblType'),
      status: field(p, 'lblStatus'),
      project: field(p, 'lblProjectName'),
      description: field(p, 'lblDescription'),
      address: field(p, 'lblAddress'),
      expires: field(p, 'lblExpirationDate'),
      url: link ? `${origin}${htmlValue(link[1])}` : null
    };
  }).filter((r) => r.number);
  return { found: true, pageCount, total: totalText, rows };
}

/** A single record's detail page (LauderBuild opens it directly when only one record matches). */
export function parseDetail(html, url) {
  const s = String(html);
  const byId = (id) => {
    const m = s.match(new RegExp(`id="ctl00_PlaceHolderMain_${id}"[^>]*>([\\s\\S]*?)</span>`, 'i'));
    return m ? decode(m[1]) : '';
  };
  const number = byId('lblPermitNumber');
  if (!number) return null;
  const text = decode(s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '));
  const desc = (text.match(/Project Description:\s*(.+?)(?:\s+Owner:|\s+More Details|\s+Application Information|$)/i) || [])[1] || '';
  const date = (text.match(/(?:Violation Date|Opened Date|Application Date|Issued Date|Date):\s*(\d{1,2}\/\d{1,2}\/\d{4})/i) || [])[1] || '';
  return {
    date,
    number,
    type: byId('lblPermitType'),
    status: byId('lblRecordStatus'),
    project: '',
    description: desc.replace(/^QALERT#?\s*\d+\s*/i, '').slice(0, 200),
    address: '',
    expires: '',
    url: url || null
  };
}

function cookieJar() {
  const jar = new Map();
  return {
    take(res) {
      const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
      for (const c of list) {
        const [pair] = String(c).split(';');
        const i = pair.indexOf('=');
        if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
      }
    },
    header() { return [...jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  };
}

async function searchModule(module, folio, { fetchImpl, timeoutMs, root = `${BASE}/${AGENCY}`, name = 'LauderBuild' }) {
  const url = `${root}/Cap/CapHome.aspx?module=${module}&TabName=${module}`;
  const origin = originOf(root);
  const jar = cookieJar();
  const get = async (init = {}) => {
    const res = await fetchImpl(url, {
      ...init,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: url,
        ...(init.method === 'POST' ? { Origin: origin } : {}),
        ...(jar.header() ? { Cookie: jar.header() } : {}),
        ...(init.headers || {})
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    });
    jar.take(res);
    if (!res.ok) throw new Error(`${name} answered ${res.status}`);
    return { html: await res.text(), finalUrl: res.url };
  };

  const first = await get();
  let form = hiddenFields(first.html);
  if (!form.has('__VIEWSTATE')) {
    const title = decode((first.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').slice(0, 80);
    throw new Error(`${name} search page didn't load (${title || 'no title'} \u00b7 ${first.html.length} bytes)`);
  }
  form.set('__EVENTTARGET', 'ctl00$PlaceHolderMain$btnNewSearch');
  form.set('__EVENTARGUMENT', '');
  form.set('ctl00$PlaceHolderMain$generalSearchForm$txtGSParcelNo', folio);
  const post = (body) => get({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });

  let page = await post(form);
  let grid = parseGrid(page.html, origin);
  if (!grid.found) {
    // One match opens the record itself instead of a list.
    const single = parseDetail(page.html, page.finalUrl);
    if (single) return { rows: [single] };
    if (/no records found/i.test(page.html.replace(/<script[\s\S]*?<\/script>/gi, '')) || !/CapDetail/i.test(page.finalUrl)) {
      // The search page came back with no table: nothing on record for this parcel.
      if (/generalSearchForm/i.test(page.html)) return { rows: [] };
    }
    const title = decode((page.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').slice(0, 80);
    const heading = decode((page.html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').slice(0, 80);
    throw new Error(`${name} returned an unexpected page (${[title, heading, page.finalUrl.replace(origin, '')].filter(Boolean).join(' \u00b7 ')})`);
  }
  const rows = [...grid.rows];
  for (let n = 2; n <= Math.min(grid.pageCount, MAX_PAGES); n += 1) {
    form = hiddenFields(page.html);
    form.set('__EVENTTARGET', GRID_TARGET);
    form.set('__EVENTARGUMENT', `Page$${n}`);
    page = await post(form);
    const next = parseGrid(page.html, origin);
    if (!next.rows.length) break;
    rows.push(...next.rows);
  }
  return { rows, partial: grid.pageCount > MAX_PAGES };
}

/**
 * @returns {{ permits: object[], codeCases: object[], partial: boolean }}
 *   raw records in the shared permit shape (see permitEngine.normalizePermits)
 */
export async function lookupAccela(folio, {
  root = `${BASE}/${AGENCY}`, name = 'LauderBuild',
  modules = { permits: 'Permits', enforcement: 'Enforcement', planning: 'Planning' },
  fetchImpl = fetch, timeoutMs = 15000
} = {}) {
  const opts = { fetchImpl, timeoutMs, root, name };
  const [permits, cases, planning] = await Promise.all([
    searchModule(modules.permits, folio, opts),
    modules.enforcement ? searchModule(modules.enforcement, folio, opts).catch(() => null) : null,
    modules.planning ? searchModule(modules.planning, folio, opts).catch(() => null) : null
  ]);
  const toPermit = (r) => ({
    number: r.number,
    type: r.type,
    status: r.status,
    issued: r.date,
    expires: r.expires || null,
    description: r.description || r.project || '',
    url: r.url,
    source: name
  });
  return {
    permits: permits.rows.map(toPermit),
    codeCases: cases ? cases.rows.map(toPermit) : [],
    codeCasesChecked: Boolean(cases),
    planning: planning ? planning.rows.map(toPermit) : [],
    planningChecked: Boolean(planning),
    partial: Boolean(permits.partial)
  };
}

/** Fort Lauderdale (kept for older callers). */
export const lookupLauderBuild = (folio, opts = {}) => lookupAccela(folio, opts);

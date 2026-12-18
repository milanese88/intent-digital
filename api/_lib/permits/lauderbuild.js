/**
 * Fort Lauderdale permits and code cases from LauderBuild (Accela Citizen Access).
 *
 * LauderBuild's public search needs no account. We make the same request the
 * search page makes: load the page, send its form back with the parcel number,
 * read the result table. One lookup per property, a few pages at most.
 */

const BASE = 'https://aca-prod.accela.com';
const AGENCY = 'FTL';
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
export function parseGrid(html) {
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
      number: field(p, 'lblPermitNumber1') || field(p, 'hlPermitNumber', 'a'),
      type: field(p, 'lblType'),
      status: field(p, 'lblStatus'),
      project: field(p, 'lblProjectName'),
      description: field(p, 'lblDescription'),
      address: field(p, 'lblAddress'),
      expires: field(p, 'lblExpirationDate'),
      url: link ? `${BASE}${htmlValue(link[1])}` : null
    };
  }).filter((r) => r.number);
  return { found: true, pageCount, total: totalText, rows };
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

async function searchModule(module, folio, { fetchImpl, timeoutMs }) {
  const url = `${BASE}/${AGENCY}/Cap/CapHome.aspx?module=${module}&TabName=${module}`;
  const jar = cookieJar();
  const get = async (init = {}) => {
    const res = await fetchImpl(url, {
      ...init,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: url,
        ...(init.method === 'POST' ? { Origin: BASE } : {}),
        ...(jar.header() ? { Cookie: jar.header() } : {}),
        ...(init.headers || {})
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    });
    jar.take(res);
    if (!res.ok) throw new Error(`LauderBuild answered ${res.status}`);
    return { html: await res.text(), finalUrl: res.url };
  };

  const first = await get();
  let form = hiddenFields(first.html);
  if (!form.has('__VIEWSTATE')) {
    const title = decode((first.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').slice(0, 80);
    throw new Error(`LauderBuild search page didn't load (${title || 'no title'} \u00b7 ${first.html.length} bytes)`);
  }
  form.set('__EVENTTARGET', 'ctl00$PlaceHolderMain$btnNewSearch');
  form.set('__EVENTARGUMENT', '');
  form.set('ctl00$PlaceHolderMain$generalSearchForm$txtGSParcelNo', folio);
  const post = (body) => get({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });

  let page = await post(form);
  let grid = parseGrid(page.html);
  if (!grid.found) {
    // One match opens the record itself instead of a list.
    const num = (page.html.match(/id="ctl00_PlaceHolderMain_lblPermitNumber"[^>]*>([^<]+)/i) || [])[1];
    if (num) return { rows: [{ number: decode(num), type: '', status: '', description: '', url: page.finalUrl }], partial: true };
    if (/no records found/i.test(page.html)) return { rows: [] };
    const title = decode((page.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').slice(0, 80);
    const heading = decode((page.html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '').slice(0, 80);
    throw new Error(`LauderBuild returned an unexpected page (${[title, heading, page.finalUrl.replace(BASE, '')].filter(Boolean).join(' \u00b7 ')})`);
  }
  const rows = [...grid.rows];
  for (let n = 2; n <= Math.min(grid.pageCount, MAX_PAGES); n += 1) {
    form = hiddenFields(page.html);
    form.set('__EVENTTARGET', GRID_TARGET);
    form.set('__EVENTARGUMENT', `Page$${n}`);
    page = await post(form);
    const next = parseGrid(page.html);
    if (!next.rows.length) break;
    rows.push(...next.rows);
  }
  return { rows, partial: grid.pageCount > MAX_PAGES };
}

/**
 * @returns {{ permits: object[], codeCases: object[], partial: boolean }}
 *   raw records in the shared permit shape (see permitEngine.normalizePermits)
 */
export async function lookupLauderBuild(folio, { fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const [permits, cases] = await Promise.all([
    searchModule('Permits', folio, { fetchImpl, timeoutMs }),
    searchModule('Enforcement', folio, { fetchImpl, timeoutMs }).catch(() => null)
  ]);
  const toPermit = (r) => ({
    number: r.number,
    type: r.type,
    status: r.status,
    issued: r.date,
    expires: r.expires || null,
    description: r.description || r.project || '',
    url: r.url,
    source: 'LauderBuild'
  });
  return {
    permits: permits.rows.map(toPermit),
    codeCases: cases ? cases.rows.map(toPermit) : [],
    codeCasesChecked: Boolean(cases),
    partial: Boolean(permits.partial)
  };
}

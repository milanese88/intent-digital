/*
 * Permit rules shared by the server (lookups, due diligence) and the Studio
 * (Permit history card, assistant). Pure functions only.
 *
 * A permit, everywhere in the app:
 *   { number, type, work, status, applied, issued, finaled, expires, description, url, source }
 * Dates are 'YYYY-MM-DD' strings or null.
 */

const pad = (n) => String(n).padStart(2, '0');

/** '08/02/2023', '2023-08-02T00:00:00', 1691000000000 -> '2023-08-02' */
export function toIsoDate(value) {
  if (value == null || value === '') return null;
  // Database DATE columns come back as Date objects (midnight UTC).
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const s = String(value).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += y > 50 ? 1900 : 2000;
    return `${y}-${pad(m[1])}-${pad(m[2])}`;
  }
  return null;
}

const yearOf = (iso) => (iso ? Number(iso.slice(0, 4)) : null);

/** What kind of work the permit covers. */
const WORK_RULES = [
  ['roof', /re-?roof|roof(ing)?\b|shingle|tile roof|metal roof/i],
  ['hvac', /\bhvac\b|a\/c|\bac\b|air cond|mechanical|heat pump|condenser|air handler|ductwork/i],
  ['windows', /window|door|shutter|impact|hurricane protection|garage door|storefront|glazing/i],
  ['water_heater', /water heater|\bwh\b|tankless/i],
  ['solar', /solar|photovoltaic|\bpv\b/i],
  ['pool', /\bpool\b|\bspa\b/i],
  ['generator', /generator/i],
  ['electrical', /electric|panel|service upgrade|\belec\b/i],
  ['plumbing', /plumb|sewer|repipe|backflow|irrigation/i],
  ['demolition', /demo(lition)?\b/i],
  ['new_build', /new (single|sfr|residence|construction|home)|new building/i],
  ['addition', /addition|add on|enclos/i],
  ['remodel', /remodel|renovat|alteration|interior|kitchen|bath|shower|\btub\b|cabinet|drywall/i],
  ['fence', /fence|wall\b|gate/i],
  ['driveway', /driveway|paver|concrete|slab|sidewalk/i],
  ['code', /code case|code enforcement|violation/i]
];

export const WORK_LABELS = {
  roof: 'Roof',
  hvac: 'A/C',
  windows: 'Windows & doors',
  water_heater: 'Water heater',
  solar: 'Solar',
  pool: 'Pool',
  generator: 'Generator',
  electrical: 'Electrical',
  plumbing: 'Plumbing',
  demolition: 'Demolition',
  new_build: 'New construction',
  addition: 'Addition',
  remodel: 'Remodel',
  fence: 'Fence',
  driveway: 'Driveway & paving',
  code: 'Code case',
  other: 'Other'
};

export function classifyWork({ type = '', work = '', description = '' } = {}) {
  // The record type is the most reliable signal; the description is a fallback.
  for (const text of [`${type} ${work}`, description]) {
    for (const [key, re] of WORK_RULES) if (re.test(text || '')) return key;
  }
  return 'other';
}

/** closed | open | expired | void */
export function statusKind(status, { expires, finaled, today } = {}) {
  const s = String(status || '').toLowerCase();
  if (/void|withdraw|cancel|denied|revoked|rejected/.test(s)) return 'void';
  if (/expir|lapsed|abandon/.test(s)) return 'expired';
  if (/complete|final|closed|resolved|complied|abated|no violation|approved|granted|c\.?o\.? issued|certificate of (occupancy|completion)/.test(s) || finaled) return 'closed';
  const todayIso = today || new Date().toISOString().slice(0, 10);
  if (expires && expires < todayIso && !/review|applied|submitted|pending|hold/.test(s)) return 'expired';
  return 'open';
}

/** Impact windows/doors mentioned? */
const isImpact = (p) => /impact|hurricane/i.test(`${p.type} ${p.description}`);
const roofMaterial = (p) => {
  const t = `${p.type} ${p.description}`.toLowerCase();
  if (/tile/.test(t)) return 'tile';
  if (/metal/.test(t)) return 'metal';
  if (/shingle/.test(t)) return 'shingle';
  if (/flat|modified|built.?up|tpo|membrane/.test(t)) return 'flat';
  return null;
};

/** Adds work, kind and dates to raw records; newest first. */
export function normalizePermits(raw = [], { today } = {}) {
  return (raw || [])
    .filter(Boolean)
    .map((p) => {
      const out = {
        number: p.number ? String(p.number).trim() : null,
        type: p.type ? String(p.type).trim() : '',
        work_class: p.work_class ? String(p.work_class).trim() : '',
        status: p.status ? String(p.status).trim() : '',
        applied: toIsoDate(p.applied),
        issued: toIsoDate(p.issued),
        finaled: toIsoDate(p.finaled),
        expires: toIsoDate(p.expires),
        description: p.description ? String(p.description).replace(/\s+/g, ' ').trim() : '',
        url: p.url || null,
        source: p.source || null,
        job_value: p.job_value != null && Number.isFinite(Number(p.job_value)) ? Number(p.job_value) : null
      };
      out.work = classifyWork({ type: out.type, work: out.work_class, description: out.description });
      out.kind = statusKind(out.status, { expires: out.expires, finaled: out.finaled, today });
      out.date = out.issued || out.applied || out.finaled || null;
      return out;
    })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

function latest(permits, work, extra = () => true) {
  return permits.find((p) => p.work === work && p.kind !== 'void' && p.date && extra(p)) || null;
}

/**
 * The summary row and flags for the Permit history card, due diligence and the assistant.
 * @param permits normalized permits (normalizePermits)
 * @param codeCases normalized code cases (same shape)
 */
export function summarizePermits(permits = [], { codeCases = [], today, yearBuilt } = {}) {
  const now = today || new Date().toISOString().slice(0, 10);
  const thisYear = Number(now.slice(0, 4));
  const open = permits.filter((p) => p.kind === 'open');
  const expired = permits.filter((p) => p.kind === 'expired');
  const openCodes = (codeCases || []).filter((c) => c.kind === 'open' || c.kind === 'expired');

  const roofP = latest(permits, 'roof');
  const hvacP = latest(permits, 'hvac');
  const winP = latest(permits, 'windows');
  const whP = latest(permits, 'water_heater');
  const age = (p) => (p ? thisYear - yearOf(p.date) : null);

  const roof = roofP ? { year: yearOf(roofP.date), age: age(roofP), material: roofMaterial(roofP), number: roofP.number, open: roofP.kind !== 'closed' } : null;
  const hvac = hvacP ? { year: yearOf(hvacP.date), age: age(hvacP), number: hvacP.number } : null;
  const windows = winP ? { year: yearOf(winP.date), age: age(winP), impact: permits.some((p) => p.work === 'windows' && isImpact(p)), number: winP.number } : null;
  const waterHeater = whP ? { year: yearOf(whP.date), age: age(whP), number: whP.number } : null;

  const flags = [];
  if (open.length || expired.length) {
    const n = open.length + expired.length;
    const parts = [];
    if (expired.length) parts.push(`${expired.length} expired`);
    if (open.length) parts.push(`${open.length} still open`);
    flags.push({
      tone: 'bad',
      key: 'open_permits',
      text: `${n === 1 ? 'One permit is' : `${n} permits are`} not closed (${parts.join(', ')}). Ask the seller to close ${n === 1 ? 'it' : 'them'} before closing: an open permit can stay with the property and the new owner.`
    });
  }
  if (openCodes.length) {
    flags.push({
      tone: 'bad',
      key: 'code_cases',
      text: `${openCodes.length === 1 ? 'One code enforcement case is' : `${openCodes.length} code enforcement cases are`} open. Fines and liens from code cases can attach to the property.`
    });
  }
  if (roof) {
    const old = roof.material === 'tile' || roof.material === 'metal' ? 20 : 15;
    if (roof.age >= old) {
      const mat = roof.material ? `${roof.material} ` : '';
      const note = roof.material === 'tile' || roof.material === 'metal'
        ? `${roof.material === 'tile' ? 'Tile' : 'Metal'} usually gets more years than shingle with insurers, but`
        : 'Many Florida insurers look hard at roofs this age, so';
      flags.push({ tone: 'watch', key: 'roof_age', text: `The ${mat}roof is from ${roof.year}, about ${roof.age} years old. ${note} ask your insurance agent for a quote before you offer.` });
    } else if (roof.age >= old - 3) {
      flags.push({ tone: 'watch', key: 'roof_age', text: `The roof is from ${roof.year} (${roof.age} years). Budget for replacement within a few years.` });
    }
  } else if (permits.length && (!yearBuilt || thisYear - Number(yearBuilt) > 12)) {
    flags.push({ tone: 'watch', key: 'roof_unknown', text: 'No roof permit on record. Ask for the roof\u2019s age and a 4-point inspection before you offer.' });
  }
  if (hvac && hvac.age >= 12) {
    flags.push({ tone: 'watch', key: 'hvac_age', text: `The A/C is from ${hvac.year}, about ${hvac.age} years old. Budget for a replacement.` });
  }

  return {
    count: permits.length,
    openCount: open.length,
    expiredCount: expired.length,
    openItems: [...expired, ...open],
    codeCaseCount: (codeCases || []).length,
    openCodeCount: openCodes.length,
    roof,
    hvac,
    windows,
    waterHeater,
    last: permits.find((p) => p.date) || null,
    flags,
    good: !flags.some((f) => f.tone === 'bad')
  };
}

/** Maps a permit to the property_permits table's allowed permit_type values. */
export function tablePermitType(work) {
  if (work === 'roof') return 'roof';
  if (work === 'pool') return 'pool';
  if (work === 'demolition') return 'demolition';
  if (work === 'new_build') return 'new_build';
  if (work === 'addition') return 'addition';
  if (work === 'remodel' || work === 'windows') return 'remodel';
  if (['hvac', 'electrical', 'plumbing', 'water_heater', 'solar', 'generator'].includes(work)) return 'mep';
  return 'other';
}

/** Rows saved from an uploaded report (property_permits) back into the permit shape. */
export function fromTableRows(rows = []) {
  return (rows || []).map((r) => {
    const raw = String(r.description || '');
    const m = raw.match(/^\[([^\]]*)\]\s*/); // "[Record type · status] description"
    const meta = m ? m[1].split(' \u00b7 ') : [];
    return {
      number: r.permit_number,
      type: meta[0] || r.permit_type,
      status: meta[1] || r.status,
      issued: toIsoDate(r.issue_date),
      finaled: toIsoDate(r.final_date),
      description: m ? raw.slice(m[0].length) : raw,
      job_value: r.job_value,
      source: r.source
    };
  });
}

/** Zoning records that change what's allowed on the lot (variances, board of adjustment, rezoning, site plans). */
const ZONING_RELIEF = /varian|board of adjustment|\bboa\b|rezon|special exception|conditional use|site plan|waiver|deviation/i;
export function zoningRelief(planning = []) {
  const items = (planning || []).filter((p) => ZONING_RELIEF.test(`${p.type} ${p.work_class || ''} ${p.description}`));
  return { items, pending: items.filter((p) => p.kind === 'open'), count: items.length };
}

/**
 * Due diligence check (permits) from a summary: status + 0-100 risk.
 * clear: nothing open; watch: old roof / A/C or no roof record; red_flag: open or expired permits.
 */
export function permitRisk(summary) {
  if (!summary) return { status: 'not_available', risk: null };
  if (summary.openCount + summary.expiredCount > 0) return { status: 'red_flag', risk: Math.min(90, 60 + 10 * (summary.openCount + summary.expiredCount)) };
  if (summary.flags.some((f) => f.tone === 'watch')) return { status: 'watch', risk: 40 };
  return { status: 'clear', risk: 10 };
}

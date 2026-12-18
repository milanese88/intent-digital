/*
 * Liens checklist (Due diligence). Lien records can't be read automatically:
 * the county tax site's terms forbid automated access and Official Records are
 * searched by owner name. So the buyer checks each source and records the result;
 * the Liens check in the score is built from that checklist.
 */

export const LIEN_ITEMS = [
  {
    key: 'taxes',
    label: 'Property taxes',
    question: 'Taxes paid, no tax certificates',
    how: 'Search the folio on the Tax Collector\u2019s site. Look for delinquent years or tax certificates.',
    links: {
      Broward: { label: 'Broward Tax Collector', url: 'https://county-taxes.net/broward/broward/property-tax' },
      'Palm Beach': { label: 'Palm Beach Tax Collector', url: 'https://www.pbctax.gov' }
    }
  },
  {
    key: 'records',
    label: 'Recorded liens',
    question: 'No open liens, judgments or lis pendens',
    how: 'Search the owner\u2019s name in Official Records. Look for liens, judgments, lis pendens and unsatisfied mortgages.',
    links: {
      Broward: { label: 'Broward Official Records', url: 'https://officialrecords.broward.org/AcclaimWeb' },
      'Palm Beach': { label: 'Palm Beach Clerk Official Records', url: 'https://mypalmbeachclerk.com/records' }
    }
  },
  {
    key: 'municipal',
    label: 'Municipal liens',
    question: 'City lien letter: nothing owed',
    how: 'Order the city\u2019s lien search letter (code fines, utilities, special assessments). Usually done once you\u2019re under contract.',
    links: {}
  },
  {
    key: 'title',
    label: 'Title search',
    question: 'Title commitment is clear',
    how: 'Your title company\u2019s search is the final word on liens before closing.',
    links: {}
  }
];

export const LIEN_STATES = ['clear', 'found'];

/** Keeps only known keys and values; adds nothing that wasn't set. */
export function cleanLienChecks(input = {}) {
  const out = {};
  for (const item of LIEN_ITEMS) {
    const v = input?.[item.key];
    if (!v || typeof v !== 'object') continue;
    const state = LIEN_STATES.includes(v.state) ? v.state : null;
    const note = typeof v.note === 'string' ? v.note.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
    if (!state && !note) continue;
    out[item.key] = { state, note, at: typeof v.at === 'string' ? v.at.slice(0, 30) : null };
  }
  return out;
}

const countyKey = (county) => (/palm/i.test(county || '') ? 'Palm Beach' : 'Broward');
export const linkFor = (item, county) => item.links[countyKey(county)] || null;

/** The Liens due-diligence check (and alert) from the saved checklist. */
export function lienCheckFromChecklist(checks = {}, { county, ranAt } = {}) {
  const c = cleanLienChecks(checks);
  const done = LIEN_ITEMS.filter((i) => c[i.key]?.state);
  const found = LIEN_ITEMS.filter((i) => c[i.key]?.state === 'found');
  const facts = LIEN_ITEMS.map((i) => ({
    label: i.label,
    value: c[i.key]?.state === 'clear' ? 'Clear' : c[i.key]?.state === 'found' ? `Found${c[i.key].note ? `: ${c[i.key].note}` : ''}` : 'Not checked yet'
  }));
  const base = {
    key: 'liens',
    title: 'Liens',
    facts,
    source: 'Your checklist (Tax Collector, Official Records, city lien letter, title search)',
    checked_at: done.length ? done.map((i) => c[i.key].at).filter(Boolean).sort().pop() || ranAt : ranAt,
    record_url: linkFor(LIEN_ITEMS[0], county)?.url || null
  };
  if (found.length) {
    const note = `${found.map((i) => i.label.toLowerCase()).join(' and ')}: ${found.map((i) => c[i.key].note).filter(Boolean).join('; ') || 'lien found'}. Liens stay with the property: get payoff amounts and have them paid at closing.`;
    return {
      check: { ...base, status: 'red_flag', risk: 80, note: note.charAt(0).toUpperCase() + note.slice(1) },
      alert: { severity: 'red_flag', title: 'Lien found', detail: note.charAt(0).toUpperCase() + note.slice(1) }
    };
  }
  if (!done.length) {
    return { check: { ...base, status: 'not_available', risk: null, note: 'Not checked yet. Use the Liens checklist below.' }, alert: null };
  }
  if (done.length < LIEN_ITEMS.length) {
    return { check: { ...base, status: 'watch', risk: 30, note: `${done.length} of ${LIEN_ITEMS.length} checked, nothing found so far. The title search is the final word before closing.` }, alert: null };
  }
  return { check: { ...base, status: 'clear', risk: 10, note: null }, alert: null };
}

/** Replaces the liens check in a due diligence payload and recomputes the score with the given scorer. */
export function applyLienChecklist(payload, checks, { county, computeScore }) {
  if (!payload || !Array.isArray(payload.checks)) return payload;
  const { check, alert } = lienCheckFromChecklist(checks, { county, ranAt: payload.ran_at });
  const list = payload.checks.map((c) => (c.key === 'liens' ? check : c));
  const alerts = [...(payload.alerts || []).filter((a) => a.title !== 'Lien found'), ...(alert ? [alert] : [])];
  const { score, level } = computeScore(list);
  return { ...payload, checks: list, alerts, score, level };
}

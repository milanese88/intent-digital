/**
 * Everything the Studio knows about a property's permits, in one place:
 * the live city lookup (when the city is connected) plus any permit report
 * uploaded for it. Used by the permit-lookup API and by due diligence.
 */
import { lookupPermits, normalizeCity, PERMIT_SOURCES } from './index.js';
import { normalizePermits, summarizePermits, permitRisk, fromTableRows, zoningRelief } from '../../../src/components/investor/permitEngine.js';

/** City that issues permits for this parcel: county jurisdiction table first, then the address. */
export async function resolveMunicipality(sql, property) {
  const county = /palm/i.test(property?.parcel_county || property?.county || '') ? 'Palm Beach' : 'Broward';
  const parcelId = property?.parcel_id ? String(property.parcel_id).trim() : null;
  if (sql && parcelId) {
    try {
      const rows = await sql`
        SELECT municipality FROM parcel_jurisdiction
        WHERE county = ${county} AND parcel_id = ${parcelId}
        LIMIT 1;
      `;
      const m = rows[0]?.municipality;
      if (m && !/unknown|unincorporated/i.test(m)) return { city: m, from: 'county' };
      if (m && /unincorporated/i.test(m)) return { city: `Unincorporated ${county}`, from: 'county' };
    } catch (e) { /* table not migrated yet */ }
  }
  return property?.city ? { city: property.city, from: 'address' } : { city: null, from: null };
}

export async function loadReportRows(sql, ownerEmail, propertyId) {
  try {
    return await sql`
      SELECT permit_number, permit_type, issue_date, final_date, job_value, status, description, source, created_at
      FROM property_permits
      WHERE lower(owner_email) = ${ownerEmail} AND property_id = ${propertyId} AND source = 'report'
      ORDER BY issue_date DESC NULLS LAST;
    `;
  } catch (e) {
    return [];
  }
}

/**
 * @returns {{ city, connected, lookup, lookupError, report, permits, codeCases, summary }}
 */
export async function buildPermitContext({ sql, property, ownerEmail, refresh = false, timeoutMs = 15000 }) {
  const { city, from } = await resolveMunicipality(sql, property);
  let lookup = null;
  let lookupError = null;
  try {
    lookup = await lookupPermits({ city, folio: property?.parcel_id, refresh, timeoutMs });
  } catch (e) {
    const cause = e?.cause?.code || e?.cause?.message || '';
    lookupError = [e?.name === 'TimeoutError' ? 'timed out' : e?.message, cause].filter(Boolean).join(': ') || 'The city permit portal did not answer.';
    console.warn('[permits] lookup failed', normalizeCity(city), lookupError);
  }
  const reportRows = ownerEmail && property?.id ? await loadReportRows(sql, ownerEmail, property.id) : [];
  // A connected city whose portal failed keeps its name and search link.
  const known = PERMIT_SOURCES[normalizeCity(city)] || null;
  const report = reportRows.length
    ? { permits: fromTableRows(reportRows), uploadedAt: reportRows.reduce((a, r) => (String(r.created_at) > a ? String(r.created_at) : a), '') }
    : null;

  // Live records win; report records fill in what the live lookup doesn't have.
  const live = lookup?.connected ? lookup.permits || [] : [];
  const seen = new Set(live.map((p) => String(p.number || '').toUpperCase()));
  const merged = [...live, ...(report?.permits || []).filter((p) => !seen.has(String(p.number || '').toUpperCase()))];
  const permits = normalizePermits(merged);
  const codeCases = normalizePermits(lookup?.codeCases || []);
  const planning = normalizePermits(lookup?.planning || []);
  const hasData = Boolean(lookup?.connected) || Boolean(report);
  const summary = hasData ? summarizePermits(permits, { codeCases, yearBuilt: property?.year_built }) : null;
  return {
    city,
    cityFrom: from,
    connected: Boolean(lookup?.connected),
    supported: Boolean(known),
    sourceName: lookup?.sourceName || known?.name || null,
    searchUrl: lookup?.searchUrl || known?.searchUrl || null,
    extraLinks: lookup?.extraLinks || known?.extraLinks || [],
    checkedAt: lookup?.checkedAt || null,
    codeCasesChecked: Boolean(lookup?.codeCasesChecked),
    planningChecked: Boolean(lookup?.planningChecked),
    planning,
    zoning: lookup?.planningChecked ? zoningRelief(planning) : null,
    partial: Boolean(lookup?.partial),
    lookupError,
    report: report ? { count: report.permits.length, uploadedAt: report.uploadedAt } : null,
    permits,
    codeCases,
    summary
  };
}

const yearsText = (x) => (x ? `${x.year}${x.age != null ? ` (${x.age} yrs)` : ''}` : 'No permit on record');

/** Due diligence checks (permits, code violations) and alerts from a permit context. */
export function permitChecks(ctx, ranAt) {
  const out = { permits: null, code: null, zoning: null, alerts: [] };
  if (!ctx) return out;
  const s = ctx.summary;
  const source = ctx.connected ? `${ctx.city} \u00b7 ${ctx.sourceName}` : (ctx.report ? 'Uploaded permit report' : null);
  if (s) {
    const { status, risk } = permitRisk(s);
    out.permits = {
      key: 'permits',
      title: 'Building permits',
      status,
      risk,
      facts: [
        { label: 'Permits on record', value: String(s.count) },
        { label: 'Open or expired', value: String(s.openCount + s.expiredCount) },
        { label: 'Roof', value: s.roof ? `${yearsText(s.roof)}${s.roof.material ? `, ${s.roof.material}` : ''}` : 'No permit on record' },
        { label: 'A/C', value: yearsText(s.hvac) },
        { label: 'Windows', value: s.windows ? `${yearsText(s.windows)}${s.windows.impact ? ', impact' : ''}` : 'No permit on record' }
      ],
      note: s.flags.find((f) => !['code_cases'].includes(f.key))?.text || null,
      source,
      checked_at: ctx.checkedAt || ranAt,
      record_url: ctx.searchUrl || null
    };
    for (const f of s.flags.filter((f) => f.key !== 'code_cases')) {
      out.alerts.push({ severity: f.tone === 'bad' ? 'red_flag' : 'watch', title: f.key === 'open_permits' ? 'Open or expired permits' : f.key.startsWith('roof') ? 'Roof age' : 'A/C age', detail: f.text });
    }
  }
  if (ctx.connected && ctx.codeCasesChecked) {
    const open = s ? s.openCodeCount : 0;
    out.code = {
      key: 'code_violations',
      title: 'Code violations',
      status: open ? 'red_flag' : 'clear',
      risk: open ? 75 : 10,
      facts: [
        { label: 'Code cases on record', value: String(ctx.codeCases.length) },
        { label: 'Open', value: String(open) }
      ],
      note: open ? s.flags.find((f) => f.key === 'code_cases')?.text || null : null,
      source: `${ctx.city} \u00b7 ${ctx.sourceName}`,
      checked_at: ctx.checkedAt || ranAt,
      record_url: ctx.searchUrl || null
    };
    if (open) out.alerts.push({ severity: 'red_flag', title: 'Open code enforcement case', detail: out.code.note });
  }
  if (ctx.connected && ctx.zoning) {
    const z = ctx.zoning;
    const latest = z.items[0];
    out.zoning = {
      key: 'zoning',
      title: 'Zoning variances',
      status: z.pending.length ? 'watch' : 'clear',
      risk: z.pending.length ? 45 : 5,
      facts: [
        { label: 'Variances, BOA, rezoning, site plans', value: String(z.count) },
        { label: 'Pending', value: String(z.pending.length) },
        ...(latest ? [{ label: 'Latest', value: `${latest.type || 'Record'} \u00b7 ${latest.status || latest.kind}${latest.date ? ` \u00b7 ${latest.date.slice(0, 4)}` : ''}` }] : [])
      ],
      note: z.pending.length
        ? 'A zoning application is still pending on this parcel. Ask what it is for: it can change what you are allowed to build or how the lot can be used.'
        : z.count ? 'Past zoning relief on record. Approved variances usually stay with the land; read the conditions before you plan changes.' : null,
      source: `${ctx.city} \u00b7 ${ctx.sourceName}`,
      checked_at: ctx.checkedAt || ranAt,
      record_url: ctx.searchUrl || null
    };
    if (z.pending.length) out.alerts.push({ severity: 'watch', title: 'Pending zoning application', detail: out.zoning.note });
  }
  return out;
}

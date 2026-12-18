import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hiddenFields, parseGrid, lookupLauderBuild } from './lauderbuild.js';
import { mapResults, searchBody, lookupEnerGov } from './energov.js';
import { lookupPermits } from './index.js';

const G = 'ctl00_PlaceHolderMain_dgvPermitList_gdvPermitList';
const row = (n, d, num, type, status, desc, exp) => `<tr><td><span id="${G}_ctl0${n}_lblUpdatedTime" css="x">${d}</span></td><td><a id="${G}_ctl0${n}_hlPermitNumber" href="/FTL/Cap/CapDetail.aspx?Module=Permits&amp;capID1=23CAP"> <strong> <span id="${G}_ctl0${n}_lblPermitNumber1">${num}</span></strong> </a> <input type="hidden" id="RecordId" value="23CAP-00000-00T3A"></td><td><span id="${G}_ctl0${n}_lblType">${type}</span></td><td><div id="${G}_ctl0${n}_panelStatus"> <span id="${G}_ctl0${n}_lblStatus">${status}</span> </div></td><td><span id="${G}_ctl0${n}_lblProjectName">5331 NE 16 TER - R &amp; R</span></td><td><span id="${G}_ctl0${n}_lblDescription">${desc}</span></td><td><span id="${G}_ctl0${n}_lblExpirationDate">${exp}</span></td></tr>`;
const page = (rows, pagecount = 1) => `<form name="aspnetForm" method="post"><input type="hidden" name="__EVENTTARGET" id="__EVENTTARGET" value="" />
<input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="gSb+Y/U=&amp;x" /><input type="hidden" name="ctl00$HeaderNavigation$hdnShowReportLink" value="Y" />
<table class="ACA_GridView" pagecount="${pagecount}" id="${G}"><tr><td>Showing 1-${rows.length} of ${rows.length}</td></tr>${rows.join('')}</table></form>`;

test('reads the ASP.NET form and the LauderBuild result table', () => {
  const html = page([row(2, '08/02/2023', 'BLD-WIN-23080009', 'Window and Door Permit', 'Complete', 'REPLACE 11 WINDOWS OPENING + 3 DOOR OPENINGS ALL IMPACT', '12/07/2023'), row(3, '02/03/2010', 'PM-10020190', 'Re-Roof Permit', 'Complete', 'TILE REROOF 2288 S.F.', '08/03/2010')]);
  const f = hiddenFields(html);
  assert.equal(f.get('__VIEWSTATE'), 'gSb+Y/U=&x');
  assert.equal(f.get('ctl00$HeaderNavigation$hdnShowReportLink'), 'Y');
  assert.equal(f.has('RecordId'), false);
  const g = parseGrid(html);
  assert.equal(g.rows.length, 2);
  assert.deepEqual([g.rows[0].number, g.rows[0].status, g.rows[0].expires, g.rows[1].type], ['BLD-WIN-23080009', 'Complete', '12/07/2023', 'Re-Roof Permit']);
  assert.match(g.rows[0].url, /CapDetail\.aspx\?Module=Permits&capID1=23CAP$/);
});

test('LauderBuild lookup posts the parcel number, follows pages and keeps cookies', async () => {
  const calls = [];
  const fake = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body, cookie: init.headers?.Cookie });
    const isEnf = /Enforcement/.test(url);
    const body = init.body ? new URLSearchParams(init.body) : null;
    let html;
    if (!body) html = page([]).replace(/<table[\s\S]*<\/table>/, '');
    else if (body.get('__EVENTARGUMENT') === 'Page$2') html = page([row(2, '03/10/2006', 'PM-06031373', 'Mechanical HVAC Changeout Permit', 'Complete', 'REPLACE 2.5 TON AC', '')], 2);
    else html = isEnf ? page([]) : page([row(2, '02/03/2010', 'PM-10020190', 'Re-Roof Permit', 'Complete', 'TILE REROOF', '')], 2);
    return { ok: true, status: 200, url, headers: { get: () => 'ASP.NET_SessionId=abc; path=/', getSetCookie: () => ['ASP.NET_SessionId=abc; path=/'] }, text: async () => html };
  };
  const out = await lookupLauderBuild('494211070830', { fetchImpl: fake });
  assert.deepEqual(out.permits.map((p) => p.number), ['PM-10020190', 'PM-06031373']);
  const search = calls.find((c) => c.method === 'POST' && /Permits/.test(c.url));
  assert.equal(new URLSearchParams(search.body).get('ctl00$PlaceHolderMain$generalSearchForm$txtGSParcelNo'), '494211070830');
  assert.equal(search.cookie, 'ASP.NET_SessionId=abc');
  assert.equal(out.codeCasesChecked, true);
});

test('EnerGov keeps only this parcel and splits permits from code cases', () => {
  const r = mapResults([
    { ModuleName: 5, CaseNumber: 'CODE1', CaseType: 'Code Enforcement ', CaseStatus: 'Closed - Resolved', ApplyDate: '2022-03-25T17:10:44', MainParcel: '494223250010', Description: '40 YEAR VIOLATION' },
    { ModuleName: 2, CaseNumber: '2025-06-0001802-ELEC', CaseType: 'Electrical Work', CaseWorkclass: 'Electrical: Miscellaneous', CaseStatus: 'Final', ApplyDate: '2025-06-02', IssueDate: '2025-07-15', FinalDate: '2025-09-29', ExpireDate: '2025-12-29', MainParcel: '494223250010', Description: 'ONLINE SUBMITTAL - MISC ELEC' },
    { ModuleName: 2, CaseNumber: 'OTHER', MainParcel: '494221AC4370' },
    { ModuleName: 3, CaseNumber: 'INSP', MainParcel: '494223250010' }
  ], '494223250010', 'https://x');
  assert.deepEqual(r.permits.map((p) => p.number), ['2025-06-0001802-ELEC']);
  assert.equal(r.permits[0].description, 'MISC ELEC');
  assert.deepEqual(r.codeCases.map((p) => p.number), ['CODE1']);
  assert.equal(searchBody('494223250010', 2).PageNumber, 2);
});

test('EnerGov lookup sends the tenant headers and pages', async () => {
  const seen = [];
  const fake = async (url, init) => {
    const b = JSON.parse(init.body); seen.push([b.Keyword, b.PageNumber, init.headers.tenantName]);
    return { ok: true, json: async () => ({ Success: true, Result: { TotalPages: 2, EntityResults: [{ ModuleName: 2, CaseNumber: `P${b.PageNumber}`, CaseStatus: 'Final', MainParcel: '494223250010' }] } }) };
  };
  const out = await lookupEnerGov('494223250010', { baseUrl: 'https://op', fetchImpl: fake });
  assert.deepEqual(seen, [['494223250010', 1, 'EnerGovProd'], ['494223250010', 2, 'EnerGovProd']]);
  assert.deepEqual(out.permits.map((p) => p.number), ['P1', 'P2']);
});

test('cities without a connector get their link, not an error', async () => {
  const r = await lookupPermits({ city: 'Boynton Beach', folio: '08434521010000010' });
  assert.equal(r.connected, false);
  assert.match(r.searchUrl, /sagesgov/);
  assert.equal(r.extraLinks.length, 1);
  const l = await lookupPermits({ city: 'City of Lake Worth Beach', folio: '1' });
  assert.match(l.searchUrl, /lkwo/);
  const u = await lookupPermits({ city: 'Wellington', folio: '1' });
  assert.deepEqual([u.connected, u.searchUrl], [false, null]);
});

test('Delray and Boca read EnerGov with the newer search body and their tenant', async () => {
  const seen = [];
  const fake = async (url, init) => {
    const b = JSON.parse(init.body);
    seen.push({ url, tenant: init.headers.tenantName, tu: init.headers['Tyler-TenantUrl'], ext: 'LicenseCriteria' in b });
    return { ok: true, json: async () => ({ Success: true, Result: { TotalPages: 1, EntityResults: [
      { ModuleName: 2, CaseNumber: 'BPC-1', CaseStatus: 'Complete', MainParcel: '06434720280000371' },
      { ModuleName: 3, CaseNumber: 'PZ-1', CaseStatus: 'Approved', MainParcel: '06434720280000371' },
      { ModuleName: 8, CaseNumber: 'BTR-1', CaseStatus: 'Issued', MainParcel: '06434720280000371' }
    ] } }) };
  };
  const boca = await lookupPermits({ city: 'Boca Raton', folio: '06434720280000371', fetchImpl: fake, refresh: true });
  assert.equal(boca.connected, true);
  assert.deepEqual(boca.permits.map((p) => p.number), ['BPC-1']);
  assert.deepEqual(boca.planning.map((p) => p.number), ['PZ-1']);
  assert.equal(boca.extraLinks.length, 1);
  await lookupPermits({ city: 'Delray Beach', folio: '12434616010820060', fetchImpl: fake, refresh: true });
  assert.deepEqual(seen.map((s) => [s.tenant, s.tu, s.ext]), [['BocaRatonFLProd', 'BocaRatonFLProd', true], ['EnerGovProd', 'Home', true]]);
  assert.match(seen[1].url, /delraybeach/);
});

import { permitChecks } from './context.js';
import { normalizePermits, summarizePermits } from '../../../src/components/investor/permitEngine.js';
test('due diligence checks from a permit context', () => {
  const permits = normalizePermits([{ number: 'R', type: 'Re-Roof Permit', status: 'Complete', issued: '02/03/2005', description: 'TILE REROOF' }]);
  const codeCases = normalizePermits([{ number: 'CE1', type: 'Code Case', status: 'Open', issued: '12/16/2026' }]);
  const ctx = { connected: true, city: 'Fort Lauderdale', sourceName: 'LauderBuild', codeCasesChecked: true, permits, codeCases, summary: summarizePermits(permits, { codeCases, today: '2026-12-18' }), searchUrl: 'u' };
  const c = permitChecks(ctx, 'now');
  assert.equal(c.permits.status, 'watch');
  assert.equal(c.code.status, 'red_flag');
  assert.deepEqual(c.alerts.map((a) => a.severity), ['watch', 'red_flag']);
  assert.match(c.permits.facts[2].value, /2005 \(21 yrs\), tile/);
});

import { parseDetail } from './lauderbuild.js';
test('single-record page (code case) is read with its real status', () => {
  const html = `<script>var norecords = 'No records found.';</script><div class="ACA_TabRow">Record <span id="ctl00_PlaceHolderMain_lblPermitNumber" dir="ltr">CE23070407</span>: <span id="ctl00_PlaceHolderMain_lblPermitType">Code Case</span></div>
  <span id="ctl00_PlaceHolderMain_lblRecordStatusTitle">Record Status:</span> <span id="ctl00_PlaceHolderMain_lblRecordStatus">Complied</span>
  <div>Project Description:QALERT# 1092814 DRIVEWAY IS SEVERLY DAMAGED AND DANGEROUS Owner:SOMEONE *5331 NE 16 TER</div><div>Violation Date:07/31/2023 Violation Code:9-304(b)</div>`;
  const r = parseDetail(html, 'https://aca-prod.accela.com/FTL/Cap/CapDetail.aspx?x');
  assert.deepEqual([r.number, r.type, r.status, r.date], ['CE23070407', 'Code Case', 'Complied', '07/31/2023']);
  assert.equal(r.description, 'DRIVEWAY IS SEVERLY DAMAGED AND DANGEROUS');
  assert.doesNotMatch(JSON.stringify(r), /SOMEONE/);
  const [c] = normalizePermits([{ ...r, issued: r.date }]);
  assert.equal(c.kind, 'closed');
});
test('zoning check from planning records', () => {
  const planning = normalizePermits([{ number: 'PLN-BOA-1', type: 'Z- Board of Adjustment (BOA)', status: 'In Review', applied: '2026-11-01' }]);
  const ctx = { connected: true, city: 'Fort Lauderdale', sourceName: 'LauderBuild', planningChecked: true, planning, zoning: { items: planning, pending: planning, count: 1 }, permits: [], codeCases: [], summary: null };
  const c = permitChecks(ctx, 'now');
  assert.equal(c.zoning.status, 'watch');
});

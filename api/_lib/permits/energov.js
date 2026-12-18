/**
 * Permits and code cases from Tyler EnerGov Self Service portals
 * (Oakland Park; other cities on EnerGov can be added to the list in index.js).
 *
 * The public search needs no account: we send the same search the portal's
 * own page sends, by folio, and keep only records on that exact parcel.
 */

const UA = 'Mozilla/5.0 (compatible; IntentDigital-InvestorStudio/1.0; permit lookup)';
const PAGE_SIZE = 100;
const MAX_PAGES = 4;
const MODULE_PERMIT = 2;
const MODULE_CODE_CASE = 5;
// Module numbers: 2 permit, 3 plan (Boca's planning approvals come back as 3), 5 code case.
const PLAN_MODULES = new Set([1, 3]);

// Newer EnerGov portals (Delray Beach, Boca Raton) reject a search without these blocks.
const EXTENDED = {"BusinessLicenseCriteria": {"LicenseNumber": null, "LicenseTypeId": null, "LicenseClassId": null, "LicenseStatusId": null, "BusinessStatusId": null, "LicenseYear": null, "ApplicationDateFrom": null, "ApplicationDateTo": null, "IssueDateFrom": null, "IssueDateTo": null, "ExpirationDateFrom": null, "ExpirationDateTo": null, "SearchMainAddress": false, "CompanyTypeId": null, "CompanyName": null, "BusinessTypeId": null, "Description": null, "CompanyOpenedDateFrom": null, "CompanyOpenedDateTo": null, "CompanyClosedDateFrom": null, "CompanyClosedDateTo": null, "LastAuditDateFrom": null, "LastAuditDateTo": null, "ParcelNumber": null, "Address": null, "TaxID": null, "DBA": null, "ExcludeCases": null, "TypeId": null, "WorkClassIds": null, "ContactId": null, "PageNumber": 0, "PageSize": 0, "SortBy": null, "SortAscending": false}, "ProfessionalLicenseCriteria": {"LicenseNumber": null, "HolderFirstName": null, "HolderMiddleName": null, "HolderLastName": null, "HolderCompanyName": null, "LicenseTypeId": null, "LicenseClassId": null, "LicenseStatusId": null, "IssueDateFrom": null, "IssueDateTo": null, "ExpirationDateFrom": null, "ExpirationDateTo": null, "ApplicationDateFrom": null, "ApplicationDateTo": null, "Address": null, "MainParcel": null, "SearchMainAddress": false, "ExcludeCases": null, "TypeId": null, "WorkClassIds": null, "ContactId": null, "PageNumber": 0, "PageSize": 0, "SortBy": null, "SortAscending": false}, "LicenseCriteria": {"LicenseNumber": null, "LicenseTypeId": null, "LicenseClassId": null, "LicenseStatusId": null, "BusinessStatusId": null, "ApplicationDateFrom": null, "ApplicationDateTo": null, "IssueDateFrom": null, "IssueDateTo": null, "ExpirationDateFrom": null, "ExpirationDateTo": null, "SearchMainAddress": false, "CompanyTypeId": null, "CompanyName": null, "BusinessTypeId": null, "Description": null, "CompanyOpenedDateFrom": null, "CompanyOpenedDateTo": null, "CompanyClosedDateFrom": null, "CompanyClosedDateTo": null, "LastAuditDateFrom": null, "LastAuditDateTo": null, "ParcelNumber": null, "Address": null, "TaxID": null, "DBA": null, "ExcludeCases": null, "TypeId": null, "WorkClassIds": null, "ContactId": null, "HolderFirstName": null, "HolderMiddleName": null, "HolderLastName": null, "MainParcel": null, "EnableDescriptionSearchForBLicense": false, "EnableDescriptionSearchForPLicense": false, "EnableDescriptionSearchForOperationalPermit": false, "IsOperationalPermit": false, "PageNumber": 0, "PageSize": 0, "SortBy": null, "SortAscending": false}, "PlanSortList": [{"Key": "relevance", "Value": "Relevance"}], "PermitSortList": [{"Key": "relevance", "Value": "Relevance"}], "InspectionSortList": [{"Key": "relevance", "Value": "Relevance"}], "CodeCaseSortList": [{"Key": "relevance", "Value": "Relevance"}], "RequestSortList": [{"Key": "relevance", "Value": "Relevance"}], "LicenseSortList": [{"Key": "relevance", "Value": "Relevance"}], "ProjectSortList": [{"Key": "relevance", "Value": "Relevance"}], "SortOrderList": [{"Key": true, "Value": "Ascending"}, {"Key": false, "Value": "Descending"}]};

const blank = (extra = {}) => ({
  Address: null, ParcelNumber: null, SearchMainAddress: false, ContactId: null, TypeId: null, WorkClassIds: null,
  ExcludeCases: null, EnableDescriptionSearch: false, PageNumber: 0, PageSize: 0, SortBy: null, SortAscending: false, ...extra
});

/** The search body the portal sends (empty criteria for every module but the keyword). */
export function searchBody(keyword, pageNumber = 1, { extended = false } = {}) {
  return {
    ...(extended ? JSON.parse(JSON.stringify(EXTENDED)) : {}),
    Keyword: keyword,
    ExactMatch: true,
    SearchModule: 1,
    FilterModule: 1,
    SearchMainAddress: false,
    PlanCriteria: blank({ PlanNumber: null, PlanTypeId: null, PlanWorkclassId: null, PlanStatusId: null, ProjectName: null, ApplyDateFrom: null, ApplyDateTo: null, ExpireDateFrom: null, ExpireDateTo: null, CompleteDateFrom: null, CompleteDateTo: null, Description: null }),
    PermitCriteria: blank({ PermitNumber: null, PermitTypeId: null, PermitWorkclassId: null, PermitStatusId: null, ProjectName: null, IssueDateFrom: null, IssueDateTo: null, Description: null, ExpireDateFrom: null, ExpireDateTo: null, FinalDateFrom: null, FinalDateTo: null, ApplyDateFrom: null, ApplyDateTo: null }),
    InspectionCriteria: { Keyword: null, ExactMatch: false, Complete: null, InspectionNumber: null, InspectionTypeId: null, InspectionStatusId: null, RequestDateFrom: null, RequestDateTo: null, ScheduleDateFrom: null, ScheduleDateTo: null, Address: null, SearchMainAddress: false, ContactId: null, TypeId: [], WorkClassIds: [], ParcelNumber: null, DisplayCodeInspections: false, ExcludeCases: [], ExcludeFilterModules: [], HiddenInspectionTypeIDs: null, PageNumber: 0, PageSize: 0, SortBy: null, SortAscending: false },
    CodeCaseCriteria: { CodeCaseNumber: null, CodeCaseTypeId: null, CodeCaseStatusId: null, ProjectName: null, OpenedDateFrom: null, OpenedDateTo: null, ClosedDateFrom: null, ClosedDateTo: null, Address: null, ParcelNumber: null, Description: null, SearchMainAddress: false, RequestId: null, ExcludeCases: null, ContactId: null, EnableDescriptionSearch: false, PageNumber: 0, PageSize: 0, SortBy: null, SortAscending: false },
    RequestCriteria: { RequestNumber: null, RequestTypeId: null, RequestStatusId: null, ProjectName: null, EnteredDateFrom: null, EnteredDateTo: null, DeadlineDateFrom: null, DeadlineDateTo: null, CompleteDateFrom: null, CompleteDateTo: null, Address: null, ParcelNumber: null, SearchMainAddress: false, PageNumber: 0, PageSize: 0, SortBy: null, SortAscending: false },
    ProjectCriteria: { ProjectNumber: null, ProjectName: null, Address: null, ParcelNumber: null, StartDateFrom: null, StartDateTo: null, ExpectedEndDateFrom: null, ExpectedEndDateTo: null, CompleteDateFrom: null, CompleteDateTo: null, Description: null, SearchMainAddress: false, ContactId: null, TypeId: null, ExcludeCases: null, EnableDescriptionSearch: false, PageNumber: 0, PageSize: 0, SortBy: null, SortAscending: false },
    ExcludeCases: null,
    HiddenInspectionTypeIDs: null,
    PageNumber: pageNumber,
    PageSize: PAGE_SIZE,
    SortBy: null,
    SortAscending: true
  };
}

const digits = (v) => String(v || '').replace(/\D/g, '');

export function mapResults(entities = [], folio, portalUrl) {
  const permits = [];
  const codeCases = [];
  const planning = [];
  for (const e of entities || []) {
    if (digits(e.MainParcel) !== folio) continue;
    const rec = {
      number: e.CaseNumber,
      type: (e.CaseType || '').trim(),
      work_class: (e.CaseWorkclass || '').trim(),
      status: (e.CaseStatus || '').trim(),
      applied: e.ApplyDate,
      issued: e.IssueDate,
      finaled: e.FinalDate || e.CompleteDate,
      expires: e.ExpireDate,
      description: (e.Description || '').replace(/^ONLINE SUBMITTAL\s*-\s*/i, ''),
      url: portalUrl,
      source: 'EnerGov'
    };
    if (e.ModuleName === MODULE_PERMIT) permits.push(rec);
    else if (e.ModuleName === MODULE_CODE_CASE) codeCases.push(rec);
    else if (PLAN_MODULES.has(e.ModuleName)) planning.push(rec);
  }
  return { permits, codeCases, planning };
}

const tenants = new Map(); // api root -> { id, name, url }

/** The portal's own tenant (id, name, url), read from its tenant list once per server start. */
export async function discoverTenant(root, { fetchImpl = fetch, timeoutMs = 10000 } = {}) {
  if (tenants.has(root)) return tenants.get(root);
  const res = await fetchImpl(`${root}/api/tenants/gettenantslist`, { headers: { Accept: 'application/json', 'User-Agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  if (/challenge-required/i.test(text)) throw new Error('Permit portal asks for a browser check (bot protection)');
  if (!res.ok) throw new Error(`Permit portal answered ${res.status}`);
  let data = null;
  try { data = JSON.parse(text); } catch (e) { throw new Error('Permit portal sent an unexpected answer'); }
  const list = Array.isArray(data?.Result) ? data.Result : [];
  const t = list.find((x) => x.IsActive !== false) || list[0];
  if (!t) throw new Error('Permit portal has no public site');
  const out = { id: String(t.TenantID ?? 1), name: t.TenantName, url: t.TenantUrl || 'home' };
  tenants.set(root, out);
  return out;
}

export async function lookupEnerGov(folio, { baseUrl, root: rootIn = null, tenantId = null, tenantName = null, tenantUrl = null, extended = true, fetchImpl = fetch, timeoutMs = 15000 } = {}) {
  const root = rootIn || `${baseUrl}/apps/selfservice`;
  if (!tenantName) {
    const t = await discoverTenant(root, { fetchImpl, timeoutMs });
    tenantId = t.id; tenantName = t.name; tenantUrl = t.url;
  }
  tenantId = tenantId || '1';
  tenantUrl = tenantUrl || 'home';
  const api = `${root}/api/energov/search/search`;
  const portalUrl = `${root}${tenantUrl && !/^home$/i.test(tenantUrl) ? `/${tenantUrl}` : ''}#/search?m=1&fm=1&ps=10&pn=1&em=true&st=${folio}`;
  const all = [];
  let totalPages = 1;
  for (let page = 1; page <= Math.min(totalPages, MAX_PAGES); page += 1) {
    const res = await fetchImpl(api, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json;charset=utf-8',
        Accept: 'application/json',
        'User-Agent': UA,
        tenantId: String(tenantId),
        tenantName,
        'Tyler-TenantUrl': tenantUrl,
        'Tyler-Tenant-Culture': 'en-US'
      },
      body: JSON.stringify(searchBody(folio, page, { extended })),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(/challenge-required/i.test(t) ? 'Permit portal asks for a browser check (bot protection)' : `Permit portal answered ${res.status}`);
    }
    const data = await res.json();
    if (data?.Success === false) throw new Error(data.ErrorMessage || 'Permit portal error');
    const result = data?.Result || {};
    totalPages = Number(result.TotalPages) || 1;
    all.push(...(result.EntityResults || []));
  }
  return { ...mapResults(all, folio, portalUrl), codeCasesChecked: true, planningChecked: true, partial: totalPages > MAX_PAGES };
}

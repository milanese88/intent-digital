import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CHECK_WEIGHTS,
  scoreToRiskLevel,
  computeDueDiligenceScore,
  classifyFemaFloodZone,
  runFemaFloodCheck,
  buildPropertyTaxesCheck,
  runDueDiligenceForProperty,
  clearFemaLayerCatalogCache
} from '../../../api/investor/due-diligence.js';
import {
  CANONICAL_MIGRATION_ORDER,
  MIGRATION_SCHEMA_SIGNATURES
} from '../../../scripts/db/_lib.mjs';

test('scoreToRiskLevel and computeDueDiligenceScore re-normalize weights across available checks only', () => {
  assert.equal(scoreToRiskLevel(0), 'Low');
  assert.equal(scoreToRiskLevel(24), 'Low');
  assert.equal(scoreToRiskLevel(25), 'Moderate');
  assert.equal(scoreToRiskLevel(49), 'Moderate');
  assert.equal(scoreToRiskLevel(50), 'High');
  assert.equal(scoreToRiskLevel(74), 'High');
  assert.equal(scoreToRiskLevel(75), 'Severe');
  assert.equal(scoreToRiskLevel(100), 'Severe');
  assert.equal(scoreToRiskLevel(null), 'Not available');

  // Verify exact Step 1 weights sum to 100
  assert.deepEqual(CHECK_WEIGHTS, {
    flood: 30,
    taxes: 15,
    code_violations: 20,
    liens: 15,
    permits: 15,
    zoning: 5
  });

  // 2 available checks (flood=40 weight 30, taxes=15 weight 15) + 4 not_available checks:
  // Re-normalized score = round((40*30 + 15*15) / (30 + 15)) = round(1425 / 45) = 32 (Moderate)
  const sampleChecks = [
    { key: 'flood', status: 'watch', risk: 40 },
    { key: 'taxes', status: 'clear', risk: 15 },
    { key: 'code_violations', status: 'not_available', risk: null },
    { key: 'liens', status: 'not_available', risk: null },
    { key: 'permits', status: 'not_available', risk: null },
    { key: 'zoning', status: 'not_available', risk: null }
  ];
  const res = computeDueDiligenceScore(sampleChecks);
  assert.equal(res.score, 32);
  assert.equal(res.level, 'Moderate');
  assert.equal(res.availableCount, 2);
  assert.equal(res.totalCount, 6);

  // When 0 checks are available, score is null (never 0 / Clear)
  const noneRes = computeDueDiligenceScore(
    sampleChecks.map((c) => ({ ...c, status: 'not_available', risk: null }))
  );
  assert.equal(noneRes.score, null);
  assert.equal(noneRes.level, 'Not available');
  assert.equal(noneRes.availableCount, 0);
});

test('classifyFemaFloodZone maps A*/V* to red_flag, X shaded (0.2%) to watch, and X unshaded to clear', () => {
  const ae = classifyFemaFloodZone({
    fldZone: 'AE',
    zoneSubty: null,
    sfhaTf: 'T',
    staticBfe: 8,
    firmPanel: '12099C0590F',
    firmEffDate: '2017-10-05'
  });
  assert.equal(ae.status, 'red_flag');
  assert.equal(ae.risk, 75);
  assert.equal(ae.alert?.severity, 'red_flag');
  assert.ok(ae.facts.some((f) => f.label === 'Static BFE' && f.value === '8 ft'));

  const ve = classifyFemaFloodZone({
    fldZone: 'VE',
    zoneSubty: 'COASTAL FLOODPLAIN',
    sfhaTf: 'T',
    staticBfe: 13,
    firmPanel: '12099C0380F',
    firmEffDate: '2017-10-05'
  });
  assert.equal(ve.status, 'red_flag');
  assert.equal(ve.risk, 90);

  const xShaded = classifyFemaFloodZone({
    fldZone: 'X',
    zoneSubty: '0.2 PCT ANNUAL CHANCE FLOOD HAZARD IN COASTAL ZONE',
    sfhaTf: 'F',
    staticBfe: -9999,
    firmPanel: '12085C0526H',
    firmEffDate: '2020-02-19'
  });
  assert.equal(xShaded.status, 'watch');
  assert.equal(xShaded.risk, 40);
  assert.equal(xShaded.alert?.severity, 'watch');
  assert.ok(xShaded.facts.some((f) => f.label === 'Static BFE' && f.value === 'Not applicable'));

  const xUnshaded = classifyFemaFloodZone({
    fldZone: 'X',
    zoneSubty: 'AREA OF MINIMAL FLOOD HAZARD',
    sfhaTf: 'F',
    staticBfe: -9999,
    firmPanel: '12099C0760F',
    firmEffDate: '2017-10-05'
  });
  assert.equal(xUnshaded.status, 'clear');
  assert.equal(xUnshaded.risk, 10);
  assert.equal(xUnshaded.alert, null);
});

test('runFemaFloodCheck discovers Flood Hazard Zones layer dynamically by name and handles timeouts cleanly', async () => {
  clearFemaLayerCatalogCache();
  const calledUrls = [];

  // Use non-default layer IDs (91 and 14) to prove zero hardcoded layer numbers
  const mockFetch = async (url) => {
    const u = String(url);
    calledUrls.push(u);
    if (u.endsWith('/MapServer?f=json')) {
      return {
        ok: true,
        async json() {
          return {
            layers: [
              { id: 14, name: 'FIRM Panels' },
              { id: 91, name: 'Flood Hazard Zones' }
            ]
          };
        }
      };
    }
    if (u.includes('/91/query')) {
      return {
        ok: true,
        async json() {
          return {
            features: [
              {
                attributes: {
                  FLD_ZONE: 'AE',
                  ZONE_SUBTY: null,
                  SFHA_TF: 'T',
                  STATIC_BFE: 9
                }
              }
            ]
          };
        }
      };
    }
    if (u.includes('/14/query')) {
      return {
        ok: true,
        async json() {
          return {
            features: [{ attributes: { FIRM_PAN: '12011C0369H', EFF_DATE: 1408320000000 } }]
          };
        }
      };
    }
    throw new Error(`Unexpected URL: ${u}`);
  };

  const out = await runFemaFloodCheck({
    parcel: { county: 'Broward', parcel_id: '504210680090', lat: 26.1125, lng: -80.1513 },
    ranAt: '2026-12-15T12:00:00.000Z',
    fetchImpl: mockFetch,
    endpoints: ['https://example.test/arcgis/rest/services/public/NFHL/MapServer']
  });

  assert.equal(out.check.status, 'red_flag');
  assert.equal(out.check.risk, 75);
  assert.ok(calledUrls.some((u) => u.includes('/91/query')), 'must query dynamically discovered layer 91');
  assert.ok(calledUrls.some((u) => u.includes('/14/query')), 'must query dynamically discovered FIRM panel layer 14');

  // Verify timeout / failure -> not_available with reason (never Clear)
  clearFemaLayerCatalogCache();
  const slowFetch = (_url, opts) =>
    new Promise((_resolve, reject) => {
      opts?.signal?.addEventListener('abort', () => {
        reject(opts.signal.reason || new Error('Aborted'));
      });
    });

  const timedOut = await runFemaFloodCheck({
    parcel: { county: 'Martin', parcel_id: '23-40-42-002-000-01070-1', lat: 26.978, lng: -80.1119 },
    ranAt: '2026-12-15T12:00:00.000Z',
    fetchImpl: slowFetch,
    endpoints: ['https://slow.example.test/MapServer'],
    timeoutMs: 60
  });
  assert.equal(timedOut.check.status, 'not_available');
  assert.equal(timedOut.check.risk, null);
  assert.deepEqual(timedOut.check.facts, []);
  assert.match(timedOut.check.note, /timed out/i);
});

test('buildPropertyTaxesCheck computes just_value × millage and shows Not available for missing DB fields', () => {
  const ranAt = '2026-12-15T12:00:00.000Z';
  const martin = buildPropertyTaxesCheck({
    parcel: { county: 'Martin', parcel_id: '23-40-42-002-000-01070-1', just_value: '2344940', roll_year: 2026 },
    property: { county: 'Martin' },
    ranAt
  });
  assert.equal(martin.check.status, 'clear');
  assert.equal(martin.check.risk, 15);
  // 2,344,940 * 15.8 / 1000 = 37,050.052 -> $37,050/yr
  const estFact = martin.check.facts.find((f) => f.label === 'Est. annual taxes after purchase');
  assert.ok(estFact);
  assert.match(estFact.value, /\$37,050\/yr/);
  const delinqFact = martin.check.facts.find((f) => f.label === 'Delinquent taxes / certificates');
  assert.equal(delinqFact?.value, 'Not available');

  // Missing just_value -> not_available, never invented
  const missing = buildPropertyTaxesCheck({
    parcel: { county: 'Palm Beach', parcel_id: '000', just_value: null },
    property: { county: 'Palm Beach' },
    ranAt
  });
  assert.equal(missing.check.status, 'not_available');
  assert.equal(missing.check.risk, null);
  assert.equal(
    missing.check.facts.find((f) => f.label === 'Est. annual taxes after purchase')?.value,
    'Not available'
  );
});

test('runDueDiligenceForProperty marks code violations, liens, permits, and zoning as not_available (never Clear)', async () => {
  clearFemaLayerCatalogCache();
  const mockFetch = async (url) => {
    const u = String(url);
    if (u.endsWith('?f=json')) {
      return {
        ok: true,
        async json() {
          return { layers: [{ id: 28, name: 'Flood Hazard Zones' }, { id: 3, name: 'FIRM Panels' }] };
        }
      };
    }
    if (u.includes('/28/query')) {
      return {
        ok: true,
        async json() {
          return {
            features: [
              {
                attributes: {
                  FLD_ZONE: 'X',
                  ZONE_SUBTY: 'AREA OF MINIMAL FLOOD HAZARD',
                  SFHA_TF: 'F',
                  STATIC_BFE: -9999
                }
              }
            ]
          };
        }
      };
    }
    return { ok: true, async json() { return { features: [] }; } };
  };

  const payload = await runDueDiligenceForProperty({
    property: { id: '5992f89e-65d2-4ee4-bfcb-5a486efd631a', county: 'Palm Beach' },
    parcel: {
      county: 'Palm Beach',
      parcel_id: '00424504060000780',
      just_value: '579156',
      lat: 26.574508,
      lng: -80.158868,
      roll_year: 2026
    },
    ranAt: '2026-12-15T12:00:00.000Z',
    fetchImpl: mockFetch
  });

  assert.equal(payload.checks.length, 6);
  assert.equal(payload.score, 12);
  assert.equal(payload.level, 'Low');

  for (const key of ['code_violations', 'liens', 'permits', 'zoning']) {
    const c = payload.checks.find((x) => x.key === key);
    assert.ok(c, `missing check ${key}`);
    assert.equal(c.status, 'not_available', `${key} must be not_available, never clear`);
    assert.equal(c.risk, null);
    assert.deepEqual(c.facts, []);
    assert.equal(c.note, 'Not connected for this city yet');
  }
});

test('add_due_diligence.sql migration is registered, idempotent, RLS-protected, revokes anon/authenticated, and has zero test rows', () => {
  const sqlPath = path.resolve(process.cwd(), 'migrations/add_due_diligence.sql');
  assert.ok(fs.existsSync(sqlPath), 'migrations/add_due_diligence.sql must exist');
  const sqlText = fs.readFileSync(sqlPath, 'utf8');

  assert.ok(CANONICAL_MIGRATION_ORDER.includes('add_due_diligence.sql'));
  const sig = MIGRATION_SCHEMA_SIGNATURES['add_due_diligence.sql'];
  assert.ok(sig?.tables?.includes('due_diligence_runs'));
  assert.ok(sig?.indexes?.includes('idx_due_diligence_runs_owner_property'));

  assert.match(sqlText, /CREATE TABLE IF NOT EXISTS due_diligence_runs/i);
  assert.match(sqlText, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sqlText, /REVOKE ALL ON due_diligence_runs FROM anon,\s*authenticated/i);
  assert.doesNotMatch(sqlText, /\bINSERT\s+INTO\b/i, 'migration must contain zero test rows');

  // Verify DueDiligenceSection UI has zero orange colors
  const uiCode = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/investor/DueDiligenceSection.jsx'),
    'utf8'
  );
  assert.doesNotMatch(uiCode, /#f97316|#fb923c|#ea580c|#f59e0b|#f0ad4e|orange/i);
  assert.match(uiCode, /Based on \{availableCount\} of \{totalCount\} checks/);
  assert.match(uiCode, /Where each check comes from/);
});

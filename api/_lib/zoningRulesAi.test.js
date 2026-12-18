import test from 'node:test';
import assert from 'node:assert/strict';
import { normCity, normCode, extractJson, cleanAiRules, readRulesWithClaude, bandsForJson, reviveBands } from './zoningRulesAi.js';

const sample = {
  found: true,
  district_name: 'Single-family residential',
  code_name: 'Wilton Manors LDR',
  section: '§040-030',
  code_url: 'https://library.municode.com/fl/wilton_manors',
  source_urls: ['https://library.municode.com/fl/wilton_manors', 'javascript:alert(1)'],
  front_ft: 25, side_ft: 7.5, side_height_threshold_ft: null, side_extra_per_foot_above: null,
  narrow_lot: null, corner_side_ft: 15, corner_pct_of_lot_width: null,
  rear_ft: 15, waterway_rear_ft: 20, max_height_ft: 30, max_stories: 2,
  lot_coverage: [{ max_lot_sqft: null, coverage_pct: 40, far: null }],
  notes: ['Front yard may be reduced on some plats.'], confidence: 'high'
};

test('names: city and district keys are stable', () => {
  assert.equal(normCity('CITY OF WILTON MANORS'), 'Wilton Manors');
  assert.equal(normCity('fort lauderdale'), 'Fort Lauderdale');
  assert.equal(normCode('rs 8'), 'RS-8');
  assert.equal(normCode('R1A'), 'R-1A');
});

test('extracts the JSON object after search chatter', () => {
  const j = extractJson('I searched the code.\n```json\n{"found": true, "a": {"b": 1}}\n```');
  assert.deepEqual(j, { found: true, a: { b: 1 } });
  assert.equal(extractJson('no json here'), null);
});

test('cleans the model answer into library rules', () => {
  const { ok, rules } = cleanAiRules(sample, { code: 'RS-5', checked: '2026-12-18' });
  assert.equal(ok, true);
  assert.equal(rules.front, 25);
  assert.equal(rules.side, 7.5);
  assert.equal(rules.sideHeightThreshold, null);
  assert.equal(rules.sideExtraPerFootAbove, 0);
  assert.equal(rules.rearWaterway, 20);
  assert.deepEqual(rules.bands, [[Infinity, 0.4, null]]);
  assert.deepEqual(rules.ai.sources, ['https://library.municode.com/fl/wilton_manors']);
  assert.equal(rules.ai.confidence, 'high');
  const back = reviveBands(JSON.parse(JSON.stringify(bandsForJson(rules))));
  assert.deepEqual(back.bands, [[Infinity, 0.4, null]]);
});

test('refuses answers without the basic yards, and out-of-range numbers', () => {
  assert.equal(cleanAiRules({ ...sample, rear_ft: null }, { code: 'RS-5' }).ok, false);
  assert.equal(cleanAiRules({ ...sample, side_ft: 400 }, { code: 'RS-5' }).ok, false);
  assert.equal(cleanAiRules({ found: false, reason: 'No such district.' }, { code: 'X-9' }).reason, 'No such district.');
  const r = cleanAiRules({ ...sample, max_height_ft: 9000 }, { code: 'RS-5' }).rules;
  assert.equal(r.maxHeight, null);
});

test('reader follows pause_turn and returns the final JSON', async () => {
  const calls = [];
  const fake = async (u, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body);
    if (calls.length === 1) return { ok: true, json: async () => ({ stop_reason: 'pause_turn', content: [{ type: 'text', text: 'searching' }] }) };
    return { ok: true, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(sample) }] }) };
  };
  const out = await readRulesWithClaude({ apiKey: 'k', municipality: 'Wilton Manors', county: 'Broward', code: 'RS-5', fetchImpl: fake });
  assert.equal(out.raw.front_ft, 25);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].messages.length, 2);
  assert.ok(calls[0].tools.some((t) => t.name === 'web_search'));
});

test('reader drops web fetch when the account does not have it', async () => {
  let n = 0;
  const fake = async (u, opts) => {
    n += 1;
    const body = JSON.parse(opts.body);
    if (body.tools.some((t) => t.name === 'web_fetch')) return { ok: false, status: 400, json: async () => ({ error: { message: 'Unknown tool type web_fetch' } }) };
    return { ok: true, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(sample) }] }) };
  };
  const out = await readRulesWithClaude({ apiKey: 'k', municipality: 'Wilton Manors', code: 'RS-5', fetchImpl: fake });
  assert.equal(out.withFetch, false);
  assert.equal(n, 2);
});

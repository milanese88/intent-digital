import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newBody, startingPages, fillFromProject, sectionNumbers, contentsFor, approvalFigures, parseMoney, money, fillText } from './kitModel.js';
import { DOC_KIND_IDS } from '../documentKinds.js';

const now = new Date('2026-12-19T12:00:00Z');

test('every document type starts with a cover and some pages', () => {
  for (const k of DOC_KIND_IDS) {
    const pages = startingPages(k);
    assert.equal(pages[0].type, 'cover', k);
    assert.ok(pages.length >= 2, k);
    assert.equal(new Set(pages.map((p) => p.id)).size, pages.length, `${k} ids unique`);
  }
});

test('proposal numbering and contents skip the cover', () => {
  const b = newBody('proposals', now);
  const nums = sectionNumbers(b.pages);
  assert.equal(nums[0], '');
  assert.equal(nums[1], '01');
  const ci = b.pages.findIndex((p) => p.type === 'contents');
  const list = contentsFor(b.pages, ci);
  assert.equal(list[0].title, 'The process');
  assert.ok(list.every((r) => r.title));
});

const data = {
  project: { id: 'pr1', name: 'The Reyes Residence', location: 'Las Olas Isles', cover_url: 'https://x/cover.jpg' },
  rooms: [
    { id: 'r1', name: 'Living room', brief: 'Calm and warm.', palette: ['#E9E0D2', { hex: '5A1A22', name: 'Oxblood' }] },
    { id: 'r2', name: 'Kitchen', palette: [] },
  ],
  items: [
    { room_id: 'r1', name: 'Sofa', qty: 1, unit_cost: 9000, total: 9000, category: 'furniture' },
    { room_id: 'r1', name: 'Lamp', qty: 2, unit_cost: 500, total: 1000, category: 'lighting' },
    { room_id: 'r2', name: 'Stools', qty: 2, unit_cost: 800, total: 1600, category: 'furniture' },
    { room_id: null, name: 'Design fee', qty: 1, unit_cost: 9500, total: 9500, category: 'design_fee' },
  ],
  imagesByRoom: {
    r1: [{ blob_url: 'https://x/before.jpg', kind: 'before' }, { blob_url: 'https://x/after1.jpg', kind: 'after' }, { blob_url: 'https://x/plan.jpg', kind: 'plan' }],
    r2: [{ blob_url: 'https://x/k.jpg', kind: 'mood' }],
  },
};

test('fill from a project: fields, rooms, prices, fee, photos', () => {
  const b = newBody('proposals', now);
  b.pages[1].t.body = 'My own words';
  const f = fillFromProject(b, data, now);
  assert.equal(f.projectId, 'pr1');
  assert.equal(f.fields.projectName, 'The Reyes Residence');
  assert.equal(f.fields.location, 'Las Olas Isles');
  assert.equal(f.pages[1].t.body, 'My own words');
  const rooms = f.pages.filter((p) => p.type === 'room');
  assert.deepEqual(rooms.map((r) => r.t.title), ['Living room', 'Kitchen']);
  assert.equal(rooms[0].ph.main, 'https://x/after1.jpg');
  assert.equal(rooms[0].swatches[1].color, '#5A1A22');
  const inv = f.pages.find((p) => p.type === 'investment');
  assert.deepEqual(inv.rows.map((r) => [r.name, r.amount]), [['Living room', 10000], ['Kitchen', 1600]]);
  const ap = f.pages.find((p) => p.type === 'approval');
  assert.equal(ap.fee, 9500);
  const fig = approvalFigures(f.pages, ap);
  assert.equal(fig.total, 11600);
  assert.equal(fig.deposit, Math.round((11600 + 9500) / 2));
  assert.equal(f.pages.find((p) => p.type === 'plan').ph.plan, 'https://x/plan.jpg');
  const all = f.pages.flatMap((p) => Object.values(p.ph));
  assert.ok(!all.includes('https://x/before.jpg'), 'before photos are not used');
  assert.equal(f.pages[0].ph.main, 'https://x/cover.jpg');
});

test('fill keeps photos already chosen', () => {
  const b = newBody('proposals', now);
  b.pages[0].ph.main = 'https://x/mine.jpg';
  const f = fillFromProject(b, data, now);
  assert.equal(f.pages[0].ph.main, 'https://x/mine.jpg');
});

test('fill with an empty project does not crash', () => {
  const f = fillFromProject(newBody('contracts', now), { project: { id: 'p', name: 'X' }, rooms: [], items: [], imagesByRoom: {} }, now);
  assert.equal(f.fields.projectName, 'X');
});

test('money helpers', () => {
  assert.equal(parseMoney('$24,500'), 24500);
  assert.equal(parseMoney('abc'), 0);
  assert.equal(money(77300), '$77,300');
  assert.equal(fillText('Dear {client},', { clientNames: 'Ana & Marco' }), 'Dear Ana & Marco,');
});

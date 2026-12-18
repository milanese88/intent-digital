import { test } from 'node:test';
import assert from 'node:assert/strict';
import { massingModel } from './massingModel.js';

const lot = [{ r: -40, v: 0 }, { r: 40, v: 0 }, { r: 40, v: 93 }, { r: -40, v: 93 }];
const house = [{ r: -29, v: 34 }, { r: 29, v: 34 }, { r: 29, v: 66 }, { r: -29, v: 66 }];
const r = {
  drawing: { lot, house, accessory: [], driveways: [[{ r: 20, v: 0 }, { r: 20, v: 34 }]], lotRect: { rMin: -40, rMax: 40, vMin: 0, vMax: 93 }, houseRect: { rMin: -29, rMax: 29, vMin: 34, vMax: 66 } },
  envelope: { rMin: -35, rMax: 35, vMin: 25, vMax: 78, valid: true },
  measured: { left: 11, right: 11 },
  room: { behind: 840 },
  frame: { o: { x: 0, y: 0 }, n: { x: 0, y: 1 }, rdir: { x: 1, y: 0 } }
};
const rules = { maxHeight: 35, side: 5, sideHeightThreshold: 22, sideExtraPerFootAbove: 1 };

test('builds the lot, house, envelope and street', () => {
  const m = massingModel({ r, rules });
  assert.equal(m.house.roof, 'hip');
  assert.equal(m.house.wallTop, 10);
  assert.deepEqual(m.envelope.section[3], [22, 35], 'sides step in 13 ft by 35 ft');
  assert.ok(m.street.road.every((p) => p.v < 0));
  assert.equal(m.driveways.length, 1);
  const doors = m.house.openings.filter((o) => o.door);
  assert.equal(doors.length, 1);
  assert.ok(doors[0].z > -35, 'door on the street side (v = 34)');
});

test('addition goes behind the house, inside the envelope', () => {
  const m = massingModel({ r, rules, plannedAddSqft: 260 });
  const vs = m.addition.pts.map((p) => p.v);
  assert.equal(Math.min(...vs), 66);
  assert.ok(Math.max(...vs) <= 78.01);
  assert.ok(m.addition.fits);
});

test('second story check uses the side step-in', () => {
  const m = massingModel({ r, rules, second: true });
  assert.equal(m.house.wallTop, 20);
  assert.ok(m.secondCheck.height > 22);
  assert.equal(m.secondCheck.fits, true);
  const tight = massingModel({ r: { ...r, measured: { left: 6, right: 20 } }, rules, second: true });
  assert.equal(tight.secondCheck.fits, false);
  assert.match(tight.secondCheck.text, /step in about \d+ ft/);
});

test('neighbors come from county footprints off the lot', () => {
  const geom = { buildings: [[{ x: -30, y: 40 }, { x: 30, y: 40 }, { x: 30, y: 60 }, { x: -30, y: 60 }], [{ x: 60, y: 30 }, { x: 110, y: 30 }, { x: 110, y: 64 }, { x: 60, y: 64 }]] };
  const m = massingModel({ r, rules, geom });
  assert.equal(m.neighbors.length, 1);
});

test('no lot outline, no model', () => {
  assert.equal(massingModel({ r: {} }), null);
});

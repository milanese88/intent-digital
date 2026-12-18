import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSetbacks, cleanRing, projector, area } from './setbacksEngine.js';
import { resolveRules } from './setbackRules.js';

// Build a rotated 70 x 100 ft lot; street below the front edge (v = 0).
const ang = (20 * Math.PI) / 180;
const rot = ({ r, v }) => ({ x: r * Math.cos(ang) - v * Math.sin(ang), y: r * Math.sin(ang) + v * Math.cos(ang) });
const rect = (r0, r1, v0, v1) => cleanRing([rot({ r: r0, v: v0 }), rot({ r: r1, v: v0 }), rot({ r: r1, v: v1 }), rot({ r: r0, v: v1 })]);
const lot = rect(0, 70, 0, 100);
const house = rect(8, 54, 27, 63);
const leftN = rect(-70, 0, 0, 100);
const rightN = rect(70, 140, 0, 100);
const rearN = rect(0, 70, 100, 200);
const addressPt = rot({ r: 35, v: 3 });
const rs8 = resolveRules({ municipality: 'Fort Lauderdale', zoningCode: 'RS-8', subdivision: 'CORAL RIDGE ISLES' });

test('projector: one degree of latitude is about 362,000 ft', () => {
  const p = projector(26, -80);
  const d = p([-80, 27]).y - p([-80, 26]).y;
  assert.ok(Math.abs(d - 362664) < 1000);
});

test('reads the front, measures the house and finds the room behind it', () => {
  const r = computeSetbacks({ lot, buildings: [house], neighbours: [leftN, rightN, rearN], addressPt, rules: rs8, livingSqft: 1509, options: { plannedAddSqft: 260 } });
  assert.equal(r.hasGeometry, true);
  assert.equal(r.lotWidth, 70);
  assert.equal(r.lotDepth, 100);
  assert.equal(Math.round(r.lotSqft), 7000);
  assert.equal(r.corner, false);
  assert.equal(r.waterfront, false);
  assert.ok(Math.abs(r.measured.front - 27) < 0.5);
  assert.ok(Math.abs(r.measured.rear - 37) < 0.5);
  assert.ok(Math.abs(r.measured.left - 8) < 0.5);
  assert.ok(Math.abs(r.measured.right - 16) < 0.5);
  assert.deepEqual(r.required, { front: 25, rear: 15, left: 5, right: 5 });
  assert.equal(r.room.behind, 1320);
  assert.equal(r.band.coverage, 0.5);
  assert.equal(r.floorRoomSqft, 5250 - 1509);
  assert.equal(r.addition.fit, 'fits');
  assert.equal(r.addition.where, 'Fits behind the house');
});

test('open side means corner lot; open rear means waterfront', () => {
  const corner = computeSetbacks({ lot, buildings: [house], neighbours: [rightN, rearN], addressPt, rules: rs8 });
  assert.equal(corner.corner, true);
  assert.equal(corner.cornerSide, 'left');
  assert.equal(corner.required.left, 17.5); // 25% of 70 ft
  const water = computeSetbacks({ lot, buildings: [house], neighbours: [leftN, rightN], addressPt, rules: rs8 });
  assert.equal(water.waterfront, true);
  assert.equal(water.required.rear, 25);
});

test('Coral Isles gets the 15 ft special front; Coral Ridge Isles does not', () => {
  assert.equal(resolveRules({ municipality: 'Fort Lauderdale', zoningCode: 'RS-8', subdivision: 'CORAL ISLES' }).front, 15);
  assert.equal(rs8.front, 25);
});

test('survey distances override the map and raise confidence', () => {
  const r = computeSetbacks({ lot, buildings: [house], neighbours: [leftN, rightN, rearN], addressPt, rules: rs8, options: { survey: { front: 24, rear: '', left: 7.5, right: '' } } });
  assert.equal(r.measured.front, 24);
  assert.equal(r.measured.left, 7.5);
  assert.equal(r.measuredFrom, 'survey');
  assert.equal(r.confidence, 'high');
  assert.equal(r.rows.find((x) => x.key === 'front').status, 'short');
});

test('no outline: coverage and floor area still computed from county lot size', () => {
  const r = computeSetbacks({ rules: rs8, lotSqftFallback: 7000, livingSqft: 1509 });
  assert.equal(r.hasGeometry, false);
  assert.equal(r.floorRoomSqft, 3741);
  assert.equal(r.confidence, 'low');
});

test('cleanRing makes rings counter-clockwise and drops the closing point', () => {
  const cw = [{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 0 }];
  const c = cleanRing(cw);
  assert.equal(c.length, 4);
  assert.equal(area(c), 100);
});

test('a real street beats the address pin when picking the front', () => {
  // Pin sits near the LEFT lot line (like a pin on the roof of a house close to that side)
  const pinNearSide = rot({ r: 4, v: 50 });
  // Street runs along the bottom (v = -20), parallel to the front line
  const street = [rot({ r: -200, v: -20 }), rot({ r: 300, v: -20 })];
  const noStreet = computeSetbacks({ lot, buildings: [house], neighbours: [], addressPt: pinNearSide, rules: rs8 });
  assert.notEqual(Math.round(noStreet.measured.front), 27); // pin alone picks the wrong side
  const withStreet = computeSetbacks({ lot, buildings: [house], neighbours: [], addressPt: pinNearSide, streets: [street], rules: rs8 });
  assert.equal(withStreet.frontFrom, 'street map');
  assert.ok(Math.abs(withStreet.measured.front - 27) < 0.5);
  assert.equal(withStreet.corner, false);
});

test('two streets on adjacent sides make a corner lot, shorter street side is the front', () => {
  const bottom = [rot({ r: -200, v: -20 }), rot({ r: 300, v: -20 })];
  const left = [rot({ r: -20, v: -200 }), rot({ r: -20, v: 300 })];
  const r = computeSetbacks({ lot, buildings: [house], neighbours: [rightN, rearN], streets: [bottom, left], addressPt, rules: rs8 });
  assert.equal(r.corner, true);
  assert.equal(r.lotWidth, 70);
  assert.ok(Math.abs(r.measured.front - 27) < 0.5);
});

test('Oakland Park R-1: 7.5 ft sides on wide lots, 5 ft under 60 ft, no FAR but 2 stories over 40%', () => {
  const op = resolveRules({ municipality: 'OAKLAND PARK', zoningCode: 'R1' });
  assert.equal(op.covered, true);
  assert.equal(op.maxHeight, 27);
  const r = computeSetbacks({ lot, buildings: [house], neighbours: [leftN, rightN, rearN], addressPt, rules: op, livingSqft: 1509 });
  assert.equal(r.required.left, 7.5);
  assert.equal(r.required.front, 25);
  assert.equal(r.required.rear, 15);
  assert.equal(r.floorRoomSqft, Math.round(0.8 * r.lotSqft - 1509));
  const lotN = rect(0, 55, 0, 100);
  const houseN = rect(6, 46, 27, 63);
  const n = computeSetbacks({ lot: lotN, buildings: [houseN], neighbours: [], addressPt: rot({ r: 27, v: 3 }), rules: op, livingSqft: 1400 });
  assert.equal(n.required.left, 5);
  assert.ok(Math.abs(n.effectiveRules.sideExtraPerFootAbove - 1 / 3) < 1e-9);
  assert.ok(n.rows.find((x) => x.key === 'left').note.includes('⅓'));
});

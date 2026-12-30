// What floats (src/sea/float.ts): a long swell carries the hull, a chop is evened out, an unsound one goes down, a hard blow breaks it.
import { expect, test } from "bun:test";
import { chopMotion } from "../src/game/shiptypes";
import { ditching, floatHeight, floatStep, freshAfloat, type Hull, periods, skimmed, sunk } from "../src/sea/float";

const R = 6_371_000;
const HULL: Hull = {
  len: 14,
  beam: 9,
  draught: 0.8,
  foot: 3,
  afloat: Infinity,
  skim: 90,
  rub: 0,
  trim: 0.1,
  sink: 4,
  along: 70,
  bank: 0.2,
};
const at = { lat: 0.3, lon: 1, heading: 0 };
/** waves of a length and an amplitude [m] going north, as deep water carries them */
const waves = (L: number, a: number, t: () => number) => (lat: number) => {
  const k = (2 * Math.PI) / L;
  return a * Math.sin(k * (lat - 0.3) * R - Math.sqrt(9.81 * k) * t());
};
/** its highest and its greatest pitch over the last of two minutes */
function ride(L: number, a: number, H = HULL) {
  let t = 0,
    A = freshAfloat(),
    up = 0,
    pitch = 0;
  const W = waves(L, a, () => t);
  for (; t < 120; t += 1 / 60) {
    A = floatStep(A, H, at, W, 1 / 60);
    if (t > 60) (up = Math.max(up, Math.abs(A.heave))), (pitch = Math.max(pitch, Math.abs(A.pitch)));
  }
  return { up, pitch };
}

test("a long swell carries it whole, a chop shorter than it hardly moves it", () => {
  const swell = ride(150, 0.6);
  expect(swell.up).toBeGreaterThan(0.55);
  expect(swell.up).toBeLessThan(0.75);
  // (its deck along the swell's slope: 2π a / L)
  expect(swell.pitch).toBeGreaterThan(0.02);
  expect(swell.pitch).toBeLessThan(0.04);
  expect(ride(4, 0.15).up).toBeLessThan(0.04);
});

test("a still sea: still, at its line; the same whatever the frames", () => {
  let A = freshAfloat({ heave: 0.5 });
  for (let i = 0; i < 1800; i++) A = floatStep(A, HULL, at, () => 0, 1 / 60);
  expect(Math.abs(A.heave)).toBeLessThan(1e-4);
  expect(floatHeight(A, HULL)).toBeCloseTo(HULL.foot - HULL.draught, 3);
  let a = freshAfloat({ heave: 0.5 }),
    b = freshAfloat({ heave: 0.5 });
  for (let i = 0; i < 120; i++) a = floatStep(a, HULL, at, () => 0, 1 / 60);
  for (let i = 0; i < 20; i++) b = floatStep(b, HULL, at, () => 0, 0.1);
  expect(Math.abs(a.heave - b.heave)).toBeLessThan(0.02);
});

test("the wind's short waves make it tremble on a still swell, less than a ship rolls in them", () => {
  const go = (hs: number) => {
    let A = freshAfloat(),
      most = 0,
      up = 0;
    for (let i = 0; i < 1800; i++) {
      A = floatStep(A, HULL, at, () => 0, 1 / 60, undefined, 0, chopMotion(HULL.len, HULL.beam, hs, i / 60, 7));
      most = Math.max(most, Math.abs(A.roll));
      up = Math.max(up, Math.abs(A.heave));
    }
    return { most, up };
  };
  expect(go(0)).toEqual({ most: 0, up: 0 });
  expect(go(0.6).most).toBeWithin(0.01, 0.08);
  expect(go(0.6).up).toBeWithin(0.03, 0.25);
});

test("a tight hull stays up, one that takes water goes down (the witness)", () => {
  const leaky = { ...HULL, afloat: 60 };
  let A = freshAfloat(),
    B = freshAfloat();
  for (let i = 0; i < 90 * 60; i++) (A = floatStep(A, HULL, at, () => 0, 1 / 60)), (B = floatStep(B, leaky, at, () => 0, 1 / 60));
  expect(A.taken).toBe(0);
  expect(sunk(A, HULL, 5)).toBe(false);
  expect(B.taken).toBe(1);
  expect(sunk(B, leaky, 5)).toBe(true);
});

test("the water's height not known: it goes as it is told, and nothing jumps when it is known again", () => {
  let A = freshAfloat();
  for (let i = 0; i < 600; i++) A = floatStep(A, HULL, at, () => null, 1 / 60, { heave: 0.4, pitch: 0.05, roll: 0 });
  expect(A.heave).toBeCloseTo(0.4, 2);
  const B = floatStep(A, HULL, at, () => -0.4, 1 / 60);
  expect(Math.abs(B.heave - A.heave)).toBeLessThan(0.02);
});

test("it is braked by the water, and broken past what it takes", () => {
  let v = 60,
    x = 0;
  for (let t = 0; t < 30; t += 1 / 60) (v = skimmed(v, HULL, 1 / 60)), (x += v / 60);
  expect(v).toBeLessThan(4);
  expect(Math.abs(v - 60 * Math.exp(-x / HULL.skim))).toBeLessThan(0.3);
  expect(ditching(HULL, 1.5, 60, 0.05)).toBe("afloat");
  expect(ditching(HULL, 5, 60, 0.05)).toBe("sink");
  expect(ditching(HULL, 1.5, 60, 0.4)).toBe("wing");
  expect(ditching(HULL, 1.5, 90, 0.05)).toBe("speed");
  expect(ditching(HULL, 1.5, 60, 0.05, -0.04)).toBe("nose");
  expect(ditching(HULL, 1.5, 5, 0.05, -0.04)).toBe("afloat");
});

test("its periods are a craft's: a second or a few", () => {
  for (const T of Object.values(periods(HULL))) {
    expect(T).toBeGreaterThan(1);
    expect(T).toBeLessThan(8);
  }
});

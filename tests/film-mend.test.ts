import { expect, test } from "bun:test";
import { easeFilmEV } from "./e2e/lib/film-exposure";
import { mendFilter, oddFrames } from "../scripts/media/film-mend";

// The films' two defects found frame by frame in « ATLANTIS » (27 Dec 2026): a frame alone badly drawn, an exposure moved in steps.

const N = 64 * 36 * 3;
/** a picture panning: a soft pattern moved by `x`, its light `k` */
const pic = (x: number, k = 1) => Uint8Array.from({ length: N }, (_, i) => k * (110 + 60 * Math.sin((i / 3 + x) / 9)));
const pan = (n: number, k: (i: number) => number = () => 1) => Array.from({ length: n }, (_, i) => pic(i * 0.1, k(i)));

test("a frame alone, or two, unlike their neighbours: found, whatever else moves", () => {
  const f = pan(40);
  f[12] = f[12]!.map((v, i) => (i < N / 2 ? 255 - v : v)); // (half the picture: another view's)
  f[25] = f[25]!.map((v) => Math.max(0, v - 8)); // (a sky a little off: ATLANTIS's second frame of Mach 1)
  f[31] = f[32] = pic(3, 1.4); // (two in a row)
  expect(oddFrames(f)).toEqual([12, 25, 31, 32]);
  expect(mendFilter([12, 25], 24)).toBe("select='not(eq(n\\,12)+eq(n\\,25))',fps=24:start_time=0");
  // (a shot's first frame, half drawn; the film's own)
  const other = pan(20).map((p) => p.map((v) => 255 - v));
  other[0] = other[0]!.map((v, i) => (i < N / 2 ? 128 : v));
  expect(oddFrames([...pan(20), ...other])).toEqual([20]);
  expect(oddFrames(other)).toEqual([0]);
});

test("none in a pan, at a cut, at a light that changes and stays, in a slow fade", () => {
  expect(oddFrames(pan(40))).toEqual([]);
  expect(oddFrames([...pan(20), ...pan(20).map((p) => p.map((v) => 255 - v))])).toEqual([]);
  expect(oddFrames(pan(40, (i) => (i < 20 ? 1 : 0.7)))).toEqual([]);
  expect(oddFrames(pan(40, (i) => 1 - i / 60))).toEqual([]);
  expect(mendFilter([], 24)).toBe("");
});

test("the film's exposure: never a step, a dazzle closed in under a second, a passing glare hardly followed", () => {
  const run = (target: (i: number) => number, n: number, ev = 0) => {
    let s = { ev, dazzled: false };
    return Array.from({ length: n }, (_, i) => (s = easeFilmEV(s, target(i), 1 / 24)).ev);
  };
  // (an engine lit: three stops)
  const lit = run(() => -3, 24);
  expect(lit[0]).toBeGreaterThan(-0.5);
  expect(lit[23]).toBeLessThan(-2.5);
  // (eight frames a stop under, as over the runway's lights)
  const glare = run((i) => (i < 8 ? -1.2 : 0), 60);
  expect(Math.min(...glare)).toBeGreaterThan(-0.4);
  expect(Math.abs(glare[59]!)).toBeLessThan(0.2);
  // (one frame's change never over a sixth of a stop, short of a dazzle; no reading yet: held)
  const steps = run((i) => (i % 30 < 15 ? 1 : -0.4), 120);
  expect(Math.max(...steps.map((v, i) => Math.abs(v - (steps[i - 1] ?? 0))))).toBeLessThan(1 / 6);
  expect(easeFilmEV({ ev: 2, dazzled: false }, Number.NaN, 1 / 24).ev).toBe(2);
});

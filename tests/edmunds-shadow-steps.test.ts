import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import traceWGSL from "../src/shaders/trace.wgsl" with { type: "text" };
import { edmundsSample } from "../src/terrain";

// The near steps of the ground's shadow on Edmunds (trace.wgsl nearShadow, 8 to 32 m from the point; the shadow map past them): three reads of the relief stand
// for the six of before 30 Dec 2026. Judged against a march in steps of 3 %, on land all over the world, under a low and a high star.
type V3 = [number, number, number];
const R = 6.371e6,
  N = 30_000,
  FIRST = 8,
  NEAR = 32;
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.sqrt(dot(a, a));
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const [second, third] = /const EDM_STEPS_M = vec2f\(([\d.]+), ([\d.]+)\);/.exec(traceWGSL)!.slice(1).map(Number) as [number, number];

/** the star's share left at a point by the relief within 32 m, the steps by `next`; `reads`: how many heights it took */
function lit(q: V3, h: number, L: V3, jitter: number, next: (d: number) => number) {
  let s = 1,
    reads = 0;
  for (let d = FIRST * 2 ** (0.3 * jitter); d <= NEAR && s > 0; d = next(d)) {
    const p: V3 = [0, 1, 2].map((i) => q[i]! * (1 + h / R) + (L[i]! * d) / R) as V3;
    const r = Math.sqrt(dot(p, p));
    const over = (r - 1) * R - edmundsSample(unit(p), R, Math.max(0.05, d * 0.02)).h + 0.5 + 0.0025 * d;
    s = Math.min(s, smooth(-1, 1, over / (d * 0.0087)));
    reads++;
  }
  return { s, reads };
}
const WAYS = {
  three: (d: number) => (d < second - 0.01 ? second : d < third - 0.01 ? third : Infinity),
  six: (d: number) => d * 1.24,
  // (the witness: the far end not read)
  one: () => Infinity,
};
const FINE = (d: number) => (d < NEAR - 0.05 ? Math.min(NEAR - 0.01, d * 1.03) : Infinity);

test.each([5, 10, 15])("three reads are nearer the whole march than the six they replace, the star at %d°", (el) => {
  const wrong = { three: 0, six: 0, one: 0 },
    missed = { three: 0, six: 0, one: 0 },
    reads = { three: 0, six: 0, one: 0 };
  let points = 0;
  const e = (el * Math.PI) / 180;
  for (let k = 0; k < N; k++) {
    // (the golden angle over the sphere, the star's bearing and the jitter by the same turn: no chance in it)
    const z = 1 - (2 * k + 1) / N,
      a = k * 2.399963229728653,
      c = Math.sqrt(1 - z * z),
      q: V3 = [c * Math.cos(a), c * Math.sin(a), z];
    const h = edmundsSample(q, R).h;
    if (h <= 0) continue;
    points++;
    const t = unit(cross(q, [0, 0, 1])),
      u = cross(q, t),
      b = k * 1.7,
      j = (k * 0.618034) % 1;
    const L = [0, 1, 2].map((i) => q[i]! * Math.sin(e) + (t[i]! * Math.cos(b) + u[i]! * Math.sin(b)) * Math.cos(e)) as V3;
    const truth = lit(q, h, L, 0, FINE).s;
    for (const way of ["three", "six", "one"] as const) {
      const got = lit(q, h, L, j, WAYS[way]);
      wrong[way] += Math.abs(got.s - truth);
      if (Math.abs(got.s - truth) > 0.1) missed[way]++;
      reads[way] += got.reads;
    }
  }
  expect(points).toBeGreaterThan(15_000);
  expect(reads.three / points).toBeLessThan(3.01);
  expect(reads.three).toBeLessThan(0.5 * reads.six);
  // (the points whose light is off by a tenth, and the error over all of them)
  expect(missed.three).toBeLessThan(missed.six);
  expect(wrong.three).toBeLessThan(wrong.six);
  // (and the measure sees a march cut short)
  expect(missed.one).toBeGreaterThan(3 * missed.three);
});

test("the last read stands at the reach where the shadow map takes over, inside the finest waves of the relief", () => {
  const reach = Number(/BODY_SUN_NEAR_M = ([\d.]+)/.exec(readFileSync(`${import.meta.dir}/../src/renderer.ts`, "utf8"))![1]);
  expect(reach).toBe(NEAR);
  expect(second).toBeGreaterThan(FIRST * 2 ** 0.3);
  expect(third).toBeLessThan(reach);
  expect(third).toBeGreaterThan(reach - 0.05);
  // (edmundsRelief's layers: the frequency of the finest, its octaves — the waves' length on the ground)
  const layers = (name: string) =>
    new RegExp(`fn edmundsRelief[\\s\\S]*?let ${name} = array<f32, 7>\\(([^)]*)\\)`).exec(traceWGSL)![1]!.split(",").map(Number);
  const f = layers("freqs"),
    o = layers("maxO");
  const finest = Math.min(...f.map((x, i) => R / x / 2.03 ** (Math.ceil(o[i]!) - 1)));
  expect(finest).toBeGreaterThan(2 * reach);
});

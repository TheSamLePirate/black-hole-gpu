import { expect, test } from "bun:test";
import { groundR, planetFrame } from "../src/landing";
import type { Vec3 } from "../src/math/vec3";
import {
  turnHarmonics,
  UNDER_WAVE_FLOATS,
  UnderWave,
  underWaveAt,
  underWaveUniform,
  WAVE_DIVE_M,
  WAVE_NEAR_M,
  usedTo,
  waveComing,
  waveDive,
} from "../src/sea/under-wave";
import shader from "../src/shaders/under-wave.wgsl" with { type: "text" };
import { millerWaves } from "../src/terrain";

// The view from under Miller's giant wave (src/sea/under-wave.ts): when it is drawn, where the water stands, what the free camera's floor allows.
const F = planetFrame("miller", 109.6, 0.998, 1e8);
const mR = F.R * F.mPerM;
const D = Math.PI / 180;
const T0 = 109.6 * 492.5490947;
/** the scene's tripod: where a wave comes over it within a minute */
const Q: Vec3 = [Math.cos(-17.9898 * D) * Math.cos(124.4764 * D), Math.cos(-17.9898 * D) * Math.sin(124.4764 * D), Math.sin(-17.9898 * D)];
const AXES: [Vec3, Vec3, Vec3] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
/** the local patch of an eye `h` metres over the sea's level at Q */
const eyeAt = (h: number) => ({ centre: Q.map((x) => -x * (1 + h / mR)) as Vec3, axes: AXES });

test("drawn only with a wave over the eye, or about to cut the lens", () => {
  let first = Number.NaN;
  for (let s = 0; s <= 140; s += 0.5) {
    const sea = millerWaves(Q, T0 + s, mR);
    const w = underWaveAt(eyeAt(150), mR, T0 + s);
    expect([s, w !== null]).toEqual([s, sea - 150 > -WAVE_NEAR_M]);
    if (w) {
      expect(w.depth).toBeCloseTo(sea - 150, 2);
      if (Number.isNaN(first)) first = s;
      // (the surface leans as the wave does: never level on its face, never past 40°)
      expect(Math.abs(Math.hypot(...w.out) - 1)).toBeLessThan(1e-9);
      expect(w.out[0] * w.up[0] + w.out[1] * w.up[1] + w.out[2] * w.up[2]).toBeGreaterThan(Math.cos(40 * D));
    }
  }
  expect(first).toBeGreaterThan(40);
  expect(first).toBeLessThan(65);
  // (the knee-deep sea between the waves: never, wherever the eye is)
  for (const h of [-0.4, 0, 1.5, 400]) expect(underWaveAt(eyeAt(h), mR, T0)).toBeNull();
  // (high over them, nothing is even read)
  expect(underWaveAt(eyeAt(5000), mR, T0 + 140)).toBeNull();
});

test("the free camera's floor: as ever on the shallow sea, a few metres down under a wave, without a step", () => {
  for (const h of [0, 0.5, 3]) expect(waveDive(h)).toBe(0);
  expect(1.5 - waveDive(500)).toBe(-WAVE_DIVE_M);
  let was = waveDive(0);
  for (let h = 0; h < 40; h += 0.1) {
    const d = waveDive(h);
    expect(d).toBeGreaterThanOrEqual(was);
    expect(d - was).toBeLessThan(0.11);
    // (never under the bed, half a metre down)
    expect(h + 1.5 - d).toBeGreaterThan(-0.5);
    was = d;
  }
});

test("an eye left still: the wave comes over it, it goes under, then rises with the water and is never deeper than the floor says", () => {
  let r = F.R + 150 / F.mPerM;
  let under = 0;
  for (let s = 0; s <= 140; s += 0.25) {
    const f = planetFrame("miller", (T0 + s) / 492.5490947, 0.998, 1e8);
    const g = groundR(f, [Q[0] * f.R, Q[1] * f.R, Q[2] * f.R]);
    r = Math.max(r, g + (1.5 - waveDive((g - f.R) * f.mPerM)) / f.mPerM);
    const depth = (g - r) * f.mPerM;
    expect(depth).toBeLessThan(WAVE_DIVE_M + 1e-3);
    if (depth > 0) under++;
  }
  expect(under).toBeGreaterThan(200);
});

const camera = { right: [1, 0, 0] as Vec3, up: [0, 1, 0] as Vec3, fwd: [0, 0, 1] as Vec3 };
const SH = Array.from({ length: 9 }, (_, k) => [0.3 / (k + 1), 0.2 * Math.cos(k), 0.1 * Math.sin(k)] as Vec3);

test("its uniform: the shader's, finite, the view's axes square, the ripples' place wrapped", () => {
  // (ten vec4 and nine: as the shader lays them out)
  expect([...shader.matchAll(/^ {2}(\w+): vec4f,/gm)].length * 4 + 36).toBe(UNDER_WAVE_FLOATS);
  const w = underWaveAt(eyeAt(150), mR, T0 + 70)!;
  const f = underWaveUniform(w, {
    near: { axes: AXES },
    camera,
    fovDegrees: 60,
    width: 1280,
    height: 720,
    time: 99,
    probe: { sh: SH, dir: [0, 0.6, 0.8] },
    exposure: 2,
  });
  expect(f.length).toBe(UNDER_WAVE_FLOATS);
  expect(f.every(Number.isFinite)).toBe(true);
  const v = (k: number) => [f[k]!, f[k + 1]!, f[k + 2]!];
  const d = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  expect(Math.abs(d(v(0), v(4))) + Math.abs(d(v(0), v(8))) + Math.abs(d(v(4), v(8)))).toBeLessThan(1e-5);
  expect(d(v(8), v(8))).toBeCloseTo(1, 5);
  for (const k of [36, 37]) expect(f[k]! >= 0 && f[k]! < 1024).toBe(true);
});

test("the ripples stay in the water: a still eye's place in them does not move as the wave leans, a swimmer's by as far as he goes", () => {
  const wrapped = (d: number) => ((((d + 512) % 1024) + 1024) % 1024) - 512;
  const at = (q: Vec3, h: number, s: number) => {
    const near = { centre: q.map((x) => -x * (1 + h / mR)) as Vec3, axes: AXES };
    const w = underWaveAt(near, mR, T0 + s)!;
    const probe = { sh: SH, dir: [0, 0.6, 0.8] as Vec3 };
    return underWaveUniform(w, { near, camera, fovDegrees: 60, width: 1280, height: 720, time: s, probe, exposure: 1 });
  };
  const gap = (a: Float32Array, b: Float32Array) => Math.hypot(wrapped(b[36]! - a[36]!), wrapped(b[37]! - a[37]!));
  // (an image apart, the wave leaning: until 1 Jan 2027 they went by 20 to 280 m)
  for (const [s, h] of [
    [56, 150],
    [60, 190],
    [100, 760],
    [140, 1028],
  ] as const)
    expect(gap(at(Q, h, s), at(Q, h, s + 1 / 60))).toBeLessThan(1e-3);
  // (two metres swum north)
  const north = Q.map((x, k) => x + ((k === 2 ? 1 : 0) * 2) / mR / Math.cos(17.9898 * D));
  const l = Math.hypot(...north);
  const there = north.map((x) => x / l) as Vec3;
  expect(gap(at(Q, 150, 56), at(there, 150, 56))).toBeCloseTo(2, 1);
});

test("what drifts in it repeats with the ripples, so that the eye's place may be wrapped", () => {
  const spans = /const SPANS = vec3f\(([^)]+)\)/.exec(shader)![1]!.split(",").map(Number);
  expect(spans.length).toBe(3);
  for (const s of spans) expect(Math.abs(1024 / s - Math.round(1024 / s))).toBeLessThan(1e-9);
});

test("the sky turned to the surface's axes is the same sky", () => {
  const same = turnHarmonics(SH, (d) => d);
  for (const [k, c] of same.entries()) for (const i of [0, 1, 2]) expect(c[i]!).toBeCloseTo(SH[k]![i]!, 2);
  // (a quarter turn, four times)
  const quarter = (d: Vec3): Vec3 => [d[1], -d[0], d[2]];
  let t: Vec3[] = SH;
  for (let n = 0; n < 4; n++) t = turnHarmonics(t, quarter);
  for (const [k, c] of t.entries()) for (const i of [0, 1, 2]) expect(c[i]!).toBeCloseTo(SH[k]![i]!, 1);
});

test("nothing is made on the device until a wave is near", () => {
  const asked: string[] = [];
  const device = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...a: unknown[]) => (asked.push(String(name)), name === "createRenderPipelineAsync" ? new Promise(() => {}) : { a }),
    },
  );
  const u = new UnderWave(device as never);
  expect(asked).toEqual([]);
  // (and drawn before its pipeline is there: nothing)
  u.encode(
    {} as never,
    {} as never,
    () => {},
    () => undefined,
  );
  expect([asked.length, u.drawn, u.ready]).toEqual([0, 0, false]);
  (globalThis as { GPUBufferUsage?: unknown }).GPUBufferUsage ??= { UNIFORM: 64, COPY_DST: 8 };
  u.prepare();
  u.prepare();
  // (the water's, the one that lays it, and what drifts in it: once each)
  expect(asked.filter((x) => x === "createRenderPipelineAsync").length).toBe(3);
});

test("the eye gets used to the water: as bright as it wants it where there is light, no more than its bound, nothing in the dark", () => {
  const sky: Vec3 = [0.2, 0.2, 0.2];
  const near = usedTo([0.3, 0.3, 0.3], sky, 0.6, 1);
  const deep = usedTo([0.3, 0.3, 0.3], sky, 0.6, 2.5);
  // (deeper, more; the light behind the wave — under the surface's plane —, more again)
  expect(deep[1]).toBeGreaterThan(near[1]);
  expect(usedTo([0.3, 0.3, 0.3], sky, -0.3, 2.5)[1]).toBeGreaterThan(deep[1]);
  expect(near[1]).toBeGreaterThan(1);
  // (a light four times less, shown four times as bright: raised alike, the same on the screen)
  const one = usedTo([1, 1, 1], [0.5, 0.5, 0.5], 0.6, 2.5),
    four = usedTo([0.25, 0.25, 0.25], [0.125, 0.125, 0.125], 0.6, 2.5, 4);
  expect(one[1]).toBeGreaterThan(1.2);
  for (const c of [0, 1, 2]) expect(four[c]!).toBeCloseTo(one[c]!, 9);
  // (a little of its colour taken off: red, which the water takes, raised more than green)
  expect(deep[0]).toBeGreaterThan(deep[1]);
  // (an orange light brought back to white: the blue it lacks raised as much as it lacks it)
  const orange = usedTo([0, 0, 0], [0.4, 0.2, 0.1], 0.6, 2.5),
    white = usedTo([0, 0, 0], [0.24, 0.24, 0.24], 0.6, 2.5);
  for (const [c, l] of [0.4, 0.2, 0.1].entries()) expect((orange[c]! * l) / (white[c]! * 0.24)).toBeCloseTo(1, 6);
  // (bounded, and steady: a night stays a night, no light is no gain)
  for (const c of usedTo([0, 0, 0], [1e-4, 1e-4, 1e-4], 0.6, 2.5)) expect(c).toBeLessThanOrEqual(16 * 2.2);
  expect(usedTo([0, 0, 0], [0, 0, 0], 0.6, 2.5)).toEqual([1, 1, 1]);
});

test("its pass is made ready seconds before the water is at the lens, and nowhere else", () => {
  const first = (is: (s: number) => boolean) => {
    for (let s = 0; s <= 140; s += 0.25) if (is(s)) return s;
    return Number.NaN;
  };
  const ready = first((s) => waveComing(eyeAt(150), mR, T0 + s)),
    under = first((s) => underWaveAt(eyeAt(150), mR, T0 + s) !== null);
  expect(under - ready).toBeGreaterThan(8);
  // (not for the knee-deep sea, nor from high over the tallest wave)
  for (const h of [0.5, 150, 400]) expect(waveComing(eyeAt(h), mR, T0)).toBe(false);
  expect(waveComing(eyeAt(5000), mR, T0 + 140)).toBe(false);
});

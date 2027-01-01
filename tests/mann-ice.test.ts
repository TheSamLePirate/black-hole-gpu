import { expect, test } from "bun:test";
import traceWGSL from "../src/shaders/trace.wgsl" with { type: "text" };
import { SITES, siteDir } from "../src/game/sites";
import { GEAR, groundR, planetFrame, seatAtRest, stepLocal, type LocalState } from "../src/landing";
import { MANN_CREVASSE_DEPTH, mannCloud, mannCrevasse, relief, SURF } from "../src/terrain";

type V3 = [number, number, number];
const unit = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
const F = planetFrame("mann", 5000, 0.998, 1e8);
const mR = F.R * F.mPerM;

test("the crevasses' and clouds' constants are the tracer's (trace.wgsl)", () => {
  expect(Number(/const MANN_CREVASSE_DEPTH = ([\d.]+);/.exec(traceWGSL)![1])).toBe(MANN_CREVASSE_DEPTH);
  // (their noises' scales and offsets, the same)
  for (const k of [
    "q * 5200.0 + vec3f(8.0)",
    "5120.0 * ((q - vec3f(h) * 0.000244140625) + MANN_REST)",
    "const MC_GAP = 70.0;",
    "mannAt(q, vec3i(711, -711, 1006))",
    "mannAt(q, vec3i(207, -207, -293))",
    "q * 120.0 + vec3f(31.0)",
    "q * 900.0 + vec3f(7.0)",
    "q * 3000.0 + vec3f(5.0)",
  ])
    expect(traceWGSL).toContain(k);
});

/** the ground's two ways at q, along a crack (they lie along the rows' planes) and across it [unit] */
const ways = (q: V3): { along: V3; across: V3 } => {
  const n: V3 = [0.5, -0.5, Math.SQRT1_2];
  const d = n[0] * q[0] + n[1] * q[1] + n[2] * q[2];
  const across = unit([n[0] - d * q[0], n[1] - d * q[1], n[2] - d * q[2]]);
  return { across, along: [q[1] * across[2] - q[2] * across[1], q[2] * across[0] - q[0] * across[2], q[0] * across[1] - q[1] * across[0]] };
};
const at = (q: V3, w: V3, m: number): V3 => unit([q[0] + (w[0] * m) / mR, q[1] + (w[1] * m) / mR, q[2] + (w[2] * m) / mR]);
/** places inside cracks, drawn all over the glaciers (their way across the rows not too slanted) */
function cracks(many: number): V3[] {
  const out: V3[] = [];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2_000_000 && out.length < many; i++) {
    const z = 2 * rnd() - 1,
      l = 2 * Math.PI * rnd(),
      c = Math.sqrt(1 - z * z);
    const q: V3 = [c * Math.cos(l), c * Math.sin(l), z];
    if (Math.abs(0.5 * (q[0] - q[1]) + Math.SQRT1_2 * q[2]) < 0.8 && mannCrevasse(q, 0.3, 0.05, mR) > 0.85) out.push(q);
  }
  return out;
}

test("Mann's glaciers are cracked: short parallel cracks, open at both ends, few of them, ~14 m deep, felt on foot", () => {
  const all = cracks(300);
  expect(all.length).toBe(300);
  const wide: number[] = [],
    long: number[] = [];
  for (const q of all) {
    const { across, along } = ways(q);
    const reach = (w: V3, most: number, step: number) => {
      let m = 0;
      while (m < most && mannCrevasse(at(q, w, m), 0.3, 0.05, mR) > 0.02) m += step;
      return m;
    };
    const back = (w: V3): V3 => [-w[0], -w[1], -w[2]];
    wide.push(reach(across, 60, 0.1) + reach(back(across), 60, 0.1));
    // (followed along the rows' plane, which the bend leaves by metres: its length is at least that)
    long.push(reach(along, 600, 0.5) + reach(back(along), 600, 0.5));
  }
  wide.sort((a, b) => a - b);
  long.sort((a, b) => a - b);
  // (never a pit nor a loop: a few metres across — 7.2 at most, met here at the slant their rows' bend gives them —, all of them ended)
  expect(wide[150]!).toBeGreaterThan(2);
  expect(wide[150]!).toBeLessThan(8);
  expect(wide[299]!).toBeLessThan(15);
  expect(long[150]!).toBeGreaterThan(5 * wide[150]!);
  expect(long[299]!).toBeLessThan(300);
  // (few: under one per cent of the glaciers, some)
  let n = 0;
  for (let i = 0; i < 100_000; i++) {
    const z = ((i * 0.618034) % 1) * 2 - 1,
      c = Math.sqrt(1 - z * z);
    if (mannCrevasse([c * Math.cos(i * 2.399963), c * Math.sin(i * 2.399963), z], 0.3, 0.05, mR) > 0.5) n++;
  }
  expect(n / 100_000).toBeGreaterThan(0.001);
  expect(n / 100_000).toBeLessThan(0.01);
});

test("the crevasses fade with the distance: wider, fainter, then gone; none where the ice is high", () => {
  for (const q of cracks(40)) {
    const { across } = ways(q);
    // (what a crack takes from the ice, along a line across it: the same near as at a footprint of 5 m — no more, no less than half)
    const taken = (foot: number) => {
      let s = 0;
      for (let m = -30; m <= 30; m += 0.25) s += mannCrevasse(at(q, across, m), 0.3, foot, mR);
      return s;
    };
    const [near, far] = [taken(0.05), taken(5)];
    expect(far / near).toBeGreaterThan(0.5);
    expect(far / near).toBeLessThan(2);
    // (as far as the half-metre of the finest mesh, the ground that is touched, to the last figure)
    expect(mannCrevasse(q, 0.3, 0.5, mR)).toBe(mannCrevasse(q, 0.3, 0.05, mR));
    expect(mannCrevasse(q, 0.3, 5, mR)).toBeLessThan(0.6);
    expect(mannCrevasse(q, 0.3, 14, mR)).toBe(0);
    expect(mannCrevasse(q, 0.5, 0.05, mR)).toBe(0);
  }
});

test("a craft saved at rest on the former ground is put on this one; one that moves, or hangs higher, is left alone", () => {
  for (const q of cracks(20)) {
    for (const off of [-14, -3, 0, 6, 14]) {
      const g = groundR(F, [q[0] * F.R, q[1] * F.R, q[2] * F.R]);
      const r = g + (GEAR + off) / F.mPerM;
      const L: LocalState = { xi: [q[0] * r, q[1] * r, q[2] * r], w: [0, 0, 0], landed: false };
      expect(seatAtRest(F, L)).toBe(true);
      expect(L.landed).toBe(true);
      expect(Math.abs((Math.hypot(...L.xi) - g) * F.mPerM - GEAR)).toBeLessThan(0.01);
    }
    const high = F.R + (4000 + GEAR) / F.mPerM + 0.01 * F.R;
    const far: LocalState = { xi: [q[0] * high, q[1] * high, q[2] * high], w: [0, 0, 0], landed: false };
    const g = groundR(F, far.xi) + (GEAR + 2) / F.mPerM;
    const moving: LocalState = { xi: [q[0] * g, q[1] * g, q[2] * g], w: [3 / 299792458, 0, 0], landed: false };
    for (const L of [far, moving]) {
      const was = JSON.stringify(L);
      expect(seatAtRest(F, L)).toBe(false);
      expect(JSON.stringify(L)).toBe(was);
    }
  }
});

test("Mann's relief has them where its glaciers are", () => {
  // (a crack's middle against the ice 9 m to each side: 14 m lower in a glacier, no lower on the high ice)
  const dips = cracks(300).map((q) => {
    const { across } = ways(q);
    return 0.5 * (relief(SURF.ice, at(q, across, 9), mR) + relief(SURF.ice, at(q, across, -9), mR)) - relief(SURF.ice, q, mR);
  });
  const deep = dips.filter((d) => d > 10).length,
    flat = dips.filter((d) => Math.abs(d) < 5).length;
  expect(deep).toBeGreaterThan(20);
  expect(flat).toBeGreaterThan(20);
  expect(Math.max(...dips)).toBeLessThan(20);
});

test("Mann's frozen clouds: slabs ~2 km up, and a craft flown into one is struck", () => {
  let q: V3 | null = null;
  for (let a = 0; a < 3 && !q; a += 1e-3)
    for (let b = -1; b < 1 && !q; b += 0.05) {
      const p = unit([Math.cos(a), Math.sin(a), b]);
      if (mannCloud(p).mask > 0.9) q = p;
    }
  expect(q).not.toBeNull();
  const c = mannCloud(q!);
  expect(c.bottom).toBeGreaterThan(1300);
  expect(c.top).toBeLessThan(2600);
  expect(c.top - c.bottom).toBeGreaterThan(40);
  // (a craft in the slab's middle, moving at 100 m/s: struck)
  const r = F.R + (0.5 * (c.bottom + c.top)) / F.mPerM;
  const L: LocalState = { xi: [q![0] * r, q![1] * r, q![2] * r], w: [100 / 299792458, 0, 0], landed: false };
  const out = stepLocal(F, L, 1e-12, [0, 0, 0]);
  expect(out.cloud).toBe(true);
  expect(out.impact!).toBeGreaterThan(50);
});

test("Edmunds' relief: its biomes and canyons match the tracer, within its bound", () => {
  expect(traceWGSL).toContain("fn edmundsRelief(");
  expect(traceWGSL).toContain("if (surf == 2u) { return 6000.0; }");
  // (Edmunds' relief within its bound — trace.wgsl reliefMax 6000)
  for (let i = 0; i < 200; i++) {
    const q = unit([Math.cos(i * 0.31), Math.sin(i * 0.31), Math.sin(i * 0.17)]);
    const h = relief(SURF.rock, q, 6.371e6);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(6000);
  }
});

test("Mann's camp stands clear of the cracks: a craft placed there has its whole span on whole ice", () => {
  const camp = SITES.find((s) => s.body === "mann")!;
  const q = siteDir(camp) as V3;
  const { along, across } = ways(q);
  let near = 0;
  for (let x = -12; x <= 12; x++)
    for (let y = -12; y <= 12; y++) expect(mannCrevasse(at(at(q, along, x), across, y), 0.3, 0.05, mR)).toBe(0);
  // (and the test sees cracks: there are some within 200 m)
  for (let x = -200; x <= 200; x += 2)
    for (let y = -200; y <= 200; y += 2) if (mannCrevasse(at(at(q, along, x), across, y), 0.3, 0.05, mR) > 0.5) near++;
  expect(near).toBeGreaterThan(0);
});

test("their walls are never steeper than 10 m a metre: a rounding of some centimetres is no more than a hand of height", () => {
  let worst = 0;
  for (const q of cracks(60)) {
    const { across } = ways(q);
    for (let m = -12; m < 12; m += 0.05) {
      const d = mannCrevasse(at(q, across, m + 0.05), 0.3, 0.05, mR) - mannCrevasse(at(q, across, m), 0.3, 0.05, mR);
      worst = Math.max(worst, (Math.abs(d) * MANN_CREVASSE_DEPTH) / 0.05);
    }
  }
  expect(worst).toBeGreaterThan(5);
  expect(worst).toBeLessThan(10);
});

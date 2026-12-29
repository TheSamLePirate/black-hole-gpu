import { test, expect } from "bun:test";
import {
  Contrails,
  contrailPersistence as persistOf,
  contrailThreshold,
  engineTrail,
  MAX_SEGMENTS,
  PERSISTENT_LIFE,
  SEG_FLOATS,
  tipTrail,
  trailLife,
  trailLook,
  type V3,
} from "../src/contrails";
import { airAt } from "../src/aero";
import { solarBody } from "../src/system/solar";

test("Schmidt–Appleman: trails at cruise altitude on Earth, not at the ground; always on Titan, never on Venus", () => {
  const at = (body: string, km: number) => {
    const a = airAt(solarBody(body)!.atmosphere, km * 1e3);
    return engineTrail(1, a.rho, a.T, a.gas.R);
  };
  expect(at("earth", 0)).toBe(0);
  expect(at("earth", 5)).toBe(0);
  expect(at("earth", 10)).toBeGreaterThan(0.9);
  expect(at("earth", 70)).toBe(0);
  expect(at("titan", 0)).toBeGreaterThan(0.9);
  expect(at("venus", 10)).toBe(0);
  // (the threshold rises with the pressure: −38 °C or so at 250 hPa)
  expect(contrailThreshold(25000)).toBeGreaterThan(232);
  expect(contrailThreshold(25000)).toBeLessThan(242);
  expect(contrailThreshold(100000)).toBeGreaterThan(contrailThreshold(25000));
  expect(engineTrail(0, 0.4, 220, 287)).toBe(0);
});

test("wingtip vortices: pulling hard in warm dense air only", () => {
  expect(tipTrail(1.05, 1.2, 288, 100)).toBeGreaterThan(0.9);
  expect(tipTrail(0.6, 1.2, 288, 100)).toBe(0);
  expect(tipTrail(1.0, 0.3, 288, 100)).toBe(0);
  expect(tipTrail(1.0, 1.2, 240, 100)).toBe(0);
});

test("a trail drawn on, carried with the air, widening and thinning, then gone", () => {
  const C = new Contrails();
  const carry = (p: V3, dt: number): V3 => [p[0] + 10 * dt, p[1], p[2]];
  // a craft flying along y at 250 m/s for 20 s
  for (let t = 0; t <= 20; t += 0.05) C.step(t, "earth", carry, [{ key: "e0", p: [0, 250 * t, 0], kind: 0, str: 1 }]);
  const tr = C.trails[0]!;
  expect(tr.pts.length).toBeGreaterThan(100);
  // (the oldest point drifted with the air: 20 s × 10 m/s)
  expect(tr.pts[0]!.p[0]).toBeGreaterThan(190);
  const young = trailLook(0, 1, 1),
    old = trailLook(0, 60, 1);
  expect(old.w).toBeGreaterThan(5 * young.w);
  expect(old.tau).toBeLessThan(young.tau);
  // the source off: the trail stays, then sublimates
  for (let t = 20; t <= 200; t += 1) C.step(t, "earth", carry, []);
  expect(C.trails.length).toBe(0);
});

test("a source placed elsewhere (a cut, a place picked): its trail ended there, another begun — not a segment across the jump", () => {
  const C = new Contrails();
  const still = (p: V3): V3 => p;
  // a jet at 6.7 km flying 220 m/s for 5 s, then put on a final 60 m over the sea 40 km off, flying on
  for (let t = 0; t <= 5; t += 1 / 24) C.step(t, "earth", still, [{ key: "e0", p: [0, 220 * t, 6700], kind: 0, str: 1 }]);
  for (let t = 5 + 1 / 24; t <= 8; t += 1 / 24) C.step(t, "earth", still, [{ key: "e0", p: [40_000, 80 * (t - 5), 60], kind: 0, str: 1 }]);
  const E = C.trails.filter((x) => x.key === "e0");
  expect(E.length).toBe(2);
  expect(E[0]!.open).toBe(false);
  expect(E[1]!.open).toBe(true);
  // no segment of either longer than the step's flight (witness: one unbroken trail had a 40 km segment)
  const longest = Math.max(
    ...E.flatMap((tr) => tr.pts.slice(1).map((q, i) => Math.hypot(...([0, 1, 2].map((c) => q.p[c]! - tr.pts[i]!.p[c]!) as V3)))),
  );
  expect(longest).toBeLessThan(300);
  // a missile at 1 000 m/s, its frame rate low (10 i/s): not a jump
  const M = new Contrails();
  for (let t = 0; t <= 3; t += 0.1) M.step(t, "earth", still, [{ key: "m1", p: [0, 1000 * t, 3000], kind: 4, str: 1 }]);
  expect(M.trails.filter((x) => x.key === "m1").length).toBe(1);
});

test("a trail born last still drawn when old ones would fill the budget: each its share from its head, the nearest first", () => {
  // (eight engines' trails for 150 s — a fight's jets, ~700 points each —, then a wreck's black smoke born at the end — before
  // 2 Dec 2026 served in the order of birth, the old trails took all MAX_SEGMENTS and the smoke none)
  const C = new Contrails();
  for (let t = 0; t <= 150; t += 0.02) {
    const src: { key: string; p: V3; kind: 0 | 10; str: number }[] = Array.from({ length: 8 }, (_, k) => ({
      key: `e${k}`,
      p: [0, 40 * k, -250 * t] as V3,
      kind: 0 as const,
      str: 1,
    }));
    if (t > 145) src.push({ key: "w1", p: [300, 0, -200 * (t - 145)], kind: 10, str: 1 });
    C.step(t, "earth", (p) => p, src);
  }
  const out = new Float32Array(MAX_SEGMENTS * SEG_FLOATS);
  const ax: [V3, V3, V3] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const n = C.view(150, [0, 0, -250 * 150], ax, out);
  expect(n).toBe(MAX_SEGMENTS);
  let smoke = 0;
  for (let k = 0; k < n; k++) if (out[k * SEG_FLOATS + 12] === 10) smoke++;
  // (all of the smoke's ~125 segments — 5 s at 200 m/s, a point every 8 m —, well within its share)
  expect(smoke).toBeGreaterThan(100);
  // (the engines' trails their youngest parts: a segment within 100 m of the ship)
  let near = false;
  for (let k = 0; k < n; k++) if (out[k * SEG_FLOATS + 12] === 0 && Math.abs(out[k * SEG_FLOATS + 2]!) < 100) near = true;
  expect(near).toBe(true);
});

test("segments handed over in the ship's frame, at most MAX_SEGMENTS", () => {
  const C = new Contrails();
  for (let t = 0; t <= 400; t += 0.02)
    C.step(t, "earth", (p) => p, [
      { key: "e0", p: [0, 0, -300 * t], kind: 0, str: 1 },
      { key: "e1", p: [5, 0, -300 * t], kind: 0, str: 1 },
    ]);
  const out = new Float32Array(MAX_SEGMENTS * SEG_FLOATS);
  // the ship at the head, nose along −z of the body: its z axis is the body's −z
  const n = C.view(
    400,
    [0, 0, -120000],
    [
      [-1, 0, 0],
      [0, 1, 0],
      [0, 0, -1],
    ],
    out,
  );
  expect(n).toBeGreaterThan(100);
  expect(n).toBeLessThanOrEqual(MAX_SEGMENTS);
  // (the first segment starts at the engine: behind the ship's origin is −z in its frame, here 0)
  expect(Math.abs(out[2]!)).toBeLessThan(1);
  // (the trail behind the ship: negative z)
  expect(out[6]!).toBeLessThan(0);
  // (thinned, not cut: the trail still reaches back ~150 s × 300 m/s)
  const zs = Array.from({ length: n }, (_, i) => out[i * SEG_FLOATS + 6]!);
  expect(Math.min(...zs)).toBeLessThan(-30000);
});

test("the replay's trails: played again from a state kept on the way, the same as they were (the state untouched)", () => {
  const carry = (p: V3, dt: number): V3 => [p[0] + 2 * dt, p[1], p[2]];
  const srcAt = (t: number) => [
    { key: "m1", p: [250 * t, 30 * Math.sin(t), 3000] as V3, kind: 4 as const, str: 1 },
    { key: "e0", p: [250 * t, 0, 3000] as V3, kind: 0 as const, str: t < 6 ? 1 : 0 },
  ];
  const live = new Contrails();
  let snap: ReturnType<Contrails["snapshot"]> | null = null;
  const steps: number[] = [];
  for (let k = 0; k <= 600; k++) {
    const t = k / 60;
    live.step(t, "earth", carry, srcAt(t));
    if (k === 240) snap = live.snapshot();
    if (k > 240) steps.push(t);
  }
  const again = new Contrails();
  again.restore(snap!);
  for (const t of steps) again.step(t, "earth", carry, srcAt(t));
  const view = (c: Contrails) => {
    const out = new Float32Array(MAX_SEGMENTS * SEG_FLOATS);
    const n = c.view(
      10,
      [2500, 0, 3000],
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      out,
    );
    return [...out.slice(0, n * SEG_FLOATS)];
  };
  expect(view(again).length).toBeGreaterThan(0);
  expect(view(again)).toEqual(view(live));
  // (the state kept untouched by the play: a second play the same)
  const third = new Contrails();
  third.restore(snap!);
  for (const t of steps) third.step(t, "earth", carry, srcAt(t));
  expect(view(third)).toEqual(view(live));
});

// Q8 C8: the engines' trails persist where the high cirrus says the air is supersaturated over ice

test("persistent trails: none in a clear sky, whole under the model's high cirrus, the life and the spread with it", () => {
  expect(persistOf({ layers: [] })).toBe(0);
  expect(persistOf({ layers: [{ base: 1200, cover: 0.8 }] })).toBe(0);
  expect(persistOf({ layers: [{ base: 8000, cover: 0.7 }] })).toBe(1);
  expect(persistOf({ model: { high: 0.05 } })).toBe(0);
  expect(persistOf({ model: { high: 0.9 } })).toBe(1);
  expect(trailLife(0, 0)).toBe(150);
  expect(trailLife(0, 1)).toBe(PERSISTENT_LIFE);
  expect(trailLife(1, 1)).toBe(3.5);
  // (at 10 min: gone in dry air, still there and wider when persistent)
  expect(trailLook(0, 600, 1, 0).tau).toBe(0);
  const p = trailLook(0, 600, 1, 1);
  expect(p.tau).toBeGreaterThan(0);
  expect(p.w).toBeGreaterThan(250);
});

test("a short burst's smoke (kind 12): a ball at each point, never a ribbon — as wide as long, it was a square with dotted seams", () => {
  const draw = (kind: 4 | 12) => {
    const C = new Contrails();
    // (an ejection seat's rocket: a second at 150 m/s, then nothing)
    for (let k = 0; k <= 60; k++) C.step(k / 60, "earth", (p) => p, [{ key: "ejr", p: [0, 0, (150 * k) / 60], kind, str: 1 }]);
    C.step(4, "earth", (p) => p, []);
    const out = new Float32Array(MAX_SEGMENTS * SEG_FLOATS);
    const n = C.view(
      4,
      [0, 0, 0],
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      out,
    );
    return Array.from({ length: n }, (_, i) => [...out.slice(i * SEG_FLOATS, (i + 1) * SEG_FLOATS)]);
  };
  const long = (s: number[]) => Math.hypot(s[0]! - s[4]!, s[1]! - s[5]!, s[2]! - s[6]!);
  const balls = draw(12);
  expect(balls.length).toBeGreaterThan(20);
  for (const s of balls) {
    expect(long(s)).toBe(0);
    expect(s[3]).toBe(s[7]!);
    expect(s[12]).toBe(12);
  }
  // (each its own rank, whatever has gone before it)
  expect(new Set(balls.map((s) => s[10])).size).toBe(balls.length);
  // (the witness: the ribbon it was, its pieces shorter than they are wide)
  expect(draw(4).some((s) => s[3]! * 2 > long(s))).toBe(true);
});

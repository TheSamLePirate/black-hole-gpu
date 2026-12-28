import { describe, expect, test } from "bun:test";
import "../src/net/visuals";
import { Contrails, MAX_SEGMENTS, PUFFS, SEG_FLOATS, type V3 } from "../src/contrails";
import { gearOf } from "../src/heli/hung";
import { type CraftSample, decodeCraft, emptyVisual, encodeCraft, F_LIGHTS, H145, type HeliVisual } from "../src/net/proto";
import { RemoteTrack } from "../src/net/remote";

// H7 (docs/PLAN-NAVETTE-HELICOPTERES.md): what the room's others see of a helicopter besides its blades — what hangs, its cable, its floats —: on the
// wire (net/proto.ts), eased (net/remote.ts), drawn as the flown one's (heli/hung.ts gearOf).
const sample = (heli?: HeliVisual, o: Partial<CraftSample> = {}): CraftSample => ({
  ...{ slot: 2, seq: 1, t: 10, frame: 0, body: 0, kind: H145, flags: F_LIGHTS },
  ...{ p: [4.2e6, 1e5, 4.7e6], v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], a: [0, 0, 0] },
  vis: { ...emptyVisual(), throttle: 0.4, fan: 1, stovl: 1, pitch: 0.1, heli },
  ...o,
});
const G: HeliVisual = { load: "survivor", hoist: true, free: false, down: false, to: [0.53, -1.41, -34.22], floats: 0 };
const there = (h?: HeliVisual) => decodeCraft(encodeCraft(sample(h)))!.vis;

describe("a helicopter's load in the room", () => {
  test("the wire: 104 bytes, its load to the centimetre, its blades kept, no aeroplane's surfaces", () => {
    expect(encodeCraft(sample(G)).byteLength).toBe(104);
    const v = there(G);
    expect(v.heli).toEqual(G);
    expect([v.throttle, v.fan, v.stovl].map((x) => Math.round(x * 100))).toEqual([40, 100, 100]);
    for (const k of ["gear", "flaps", "brake", "nozzle", "alpha", "cl", "mach", "steer", "comp"] as const) expect(v[k]).toBe(0);
    for (const h of [
      { ...G, load: "crate" as const, hoist: false, free: true },
      { ...G, load: "hook" as const, down: true, floats: 1 },
    ])
      expect(there(h).heli).toEqual(h);
    // (nothing; an older page's sample, its gear's byte in the way: nothing either)
    expect(there().heli).toMatchObject({ load: null, floats: 0 });
    const old = new Uint8Array(encodeCraft(sample()));
    old[86] = 255;
    expect(decodeCraft(old)!.vis.heli!.load).toBeNull();
    // (another kind's sample: no such block)
    expect(decodeCraft(encodeCraft(sample(G, { kind: 3 })))!.vis.heli).toBeUndefined();
  });
  test("eased from one sample to the next while it is the same load; another: at once", () => {
    const T = new RemoteTrack(2);
    const put = (t: number, h: HeliVisual) => T.push({ ...sample(h), t, seq: Math.round(t * 10) });
    put(10, G);
    put(10.1, { ...G, to: [0.53, -1.41, -36.22] });
    expect(T.at(10.05)!.vis.heli!.to[2]).toBeCloseTo(-35.22, 1);
    put(10.2, { ...G, load: "hook", to: [0, 0, -1] });
    expect(T.at(10.15)!.vis.heli).toMatchObject({ load: "hook", to: [0, 0, -1] });
  });
  test("drawn: its arm, its cable from the arm to the load; let go: no cable, upright; its floats", () => {
    const ids = (h: HeliVisual) => gearOf(h, [0, 1, 0]).map((x) => x.id);
    expect(ids(G)).toEqual(["heli-hoist", "heli-cable", "heli-survivor"]);
    expect(ids({ ...G, load: "crate", hoist: false, free: true })).toEqual(["heli-hoist", "heli-crate"]);
    expect(ids({ ...G, load: null, floats: 0.5 })).toEqual(["heli-hoist", ...Array(4).fill("heli-float")]);
    const [, cable, load] = gearOf(G, [0, 1, 0]);
    expect(Math.hypot(...cable!.y)).toBeCloseTo(
      Math.hypot(cable!.p[0] - load!.p[0], cable!.p[1] - load!.p[1], cable!.p[2] - load!.p[2]),
      6,
    );
    expect(gearOf({ ...G, free: true }, [0, 1, 0])[1]!.y).toEqual([0, 1, 0]);
  });
});

describe("the distress signal's smoke (contrails.ts kind 11)", () => {
  const src = { key: "heli-smoke", p: [0, 0, 0] as V3, mid: [4, 11, 2] as V3, to: [30, 26, 12] as V3, kind: 11 as const, str: 0.9 };
  const puffsAt = (C: Contrails, now: number) => {
    C.step(now, "earth", (p) => p, [src]);
    const out = new Float32Array(MAX_SEGMENTS * SEG_FLOATS);
    const n = C.view(
      now,
      [0, 0, 0],
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      out,
    );
    return Array.from({ length: n }, (_, k) => [...out.subarray(k * SEG_FLOATS, (k + 1) * SEG_FLOATS)]);
  };
  test("puffs, not a ribbon: born small and dense at its foot, wide and thin at its top, each carried on from one image to the next", () => {
    const C = new Contrails();
    const now = -1.277e9;
    const a = puffsAt(C, now),
      b = puffsAt(C, now + 0.02);
    expect(a.length).toBeWithin(PUFFS.n - 6, PUFFS.n + 1);
    const low = a.filter((q) => q[1]! < 2),
      high = a.filter((q) => q[1]! > 18);
    const mean = (l: number[][], i: number) => l.reduce((s, q) => s + q[i]!, 0) / l.length;
    expect(mean(high, 3)).toBeGreaterThan(3 * mean(low, 3));
    expect(mean(low, 8)).toBeGreaterThan(3 * mean(high, 8));
    let same = 0;
    for (const q of a) {
      expect(q.every(Number.isFinite)).toBe(true);
      // (its rank and where across it: 4 × rank … + 2)
      expect([q[10]! % 4, q[11]! - q[10]!, q[12]]).toEqual([0, 2, 11]);
      const r = b.find((x) => x[10] === q[10]);
      if (!r) continue;
      same++;
      expect(Math.hypot(r[0]! - q[0]!, r[1]! - q[1]!, r[2]! - q[2]!)).toBeLessThan(0.3);
    }
    expect(same).toBeGreaterThan(PUFFS.n - 8);
  });
});

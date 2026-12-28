import { describe, expect, test } from "bun:test";
import { parseA320 } from "../src/a320/rig";
import { otherHeliVoice } from "../src/controller/netcraft";
import { lampSeen, lampsFrom, lampsSent, NET_LAMPS, netLamps } from "../src/controller/netlamps";
import { REACH, SEARCH_CONE } from "../src/craft-beams";
import { MACHINES } from "../src/heli/machines";
import { type CraftSample, decodeCraft, emptyVisual, encodeCraft, H145, KINDS, type LampsVisual, SHUTTLE } from "../src/net/proto";
import { RemoteTrack } from "../src/net/remote";
import type { VesselId } from "../src/vessels";

// The others' craft by night, and their helicopters heard (docs/PLAN-RESEAU-APPAREILS.md A3 — src/controller/netlamps.ts, netcraft.ts
// otherHeliVoice): their lights on the wire, an older page's sample read and this one's by an older page, where each lamp is, when it is lit,
// what of it comes to an eye, the beams they throw.

type V3 = [number, number, number];
const F35 = KINDS.indexOf("f35");
const sample = (kind: number, lamps?: LampsVisual, vis: Partial<CraftSample["vis"]> = {}): CraftSample => ({
  ...{ slot: 1, seq: 1, t: 10, frame: 0, body: 0, kind, flags: 4 },
  ...{ p: [4.2e6, 1e5, 4.7e6], v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], a: [0, 0, 0] },
  vis: { ...emptyVisual(), ...vis, ...(lamps ? { lamps } : {}) },
});
const wire = (s: CraftSample) => decodeCraft(encodeCraft(s))!.vis;
const lamps = (o: Partial<LampsVisual> = {}): LampsVisual => ({ landing: false, strobes: false, search: null, ...o });
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l) as V3;
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

describe("a craft's lights on the wire", () => {
  test("each alone; a helicopter's searchlight's way within two degrees; what hangs under it untouched", () => {
    for (const kind of [F35, H145])
      for (const L of [lamps(), lamps({ landing: true }), lamps({ strobes: true })]) expect(wire(sample(kind, L)).lamps).toEqual(L);
    const heli = { load: "crate" as const, hoist: true, free: false, down: false, to: [1.5, -2, -31.25] as V3, floats: 0.6 };
    for (const way of [
      [0, -0.35, 0.94],
      [0.7, -0.5, 0.5],
      [-0.9, 0, -0.4],
      [0, -1, 0],
    ] as V3[]) {
      const v = wire(sample(H145, lamps({ search: norm(way), landing: true }), { heli, throttle: 0.4, fan: 1, stovl: 1 }));
      expect(dot(v.lamps!.search!, norm(way))).toBeGreaterThan(Math.cos((2 * Math.PI) / 180));
      expect([v.lamps!.landing, v.heli!.load, v.heli!.hoist, v.heli!.to]).toEqual([true, "crate", true, [1.5, -2, -31.25]]);
      expect(v.stovl).toBe(1);
    }
    // (an aeroplane has no searchlight: its brake and its burner's bytes are its own)
    const jet = wire(sample(F35, lamps({ search: [0, 0, 1] }), { boost: 2, brake: 0.5 }));
    expect(jet.lamps!.search).toBeNull();
    expect(jet.boost).toBe(2);
    expect(jet.brake).toBeCloseTo(0.5, 2);
  });
  test("an older page's sample: none lit; the Shuttle's mark is not a light; ours read by an older page: its craft as before", () => {
    expect(wire(sample(F35)).lamps).toEqual(lamps());
    expect(wire(sample(SHUTTLE)).lamps).toBeUndefined();
    // (what an older page reads of a sample are the bytes before 103, the searchlight's two apart: ours leaves them as it had them)
    const [on, off] = [lamps({ landing: true, strobes: true }), undefined].map(
      (L) => new Uint8Array(encodeCraft(sample(F35, L, { boost: 1, gear: 1 }))),
    );
    expect([...on!.subarray(0, 103)]).toEqual([...off!.subarray(0, 103)]);
  });
  test("read between two samples: on or off as the latest, the searchlight swept, still a way", () => {
    const T = new RemoteTrack(1);
    const put = (t: number, L: LampsVisual) => T.push({ ...sample(H145, L), t, seq: t * 10 });
    put(10, lamps({ search: [0, 0, 1] }));
    put(10.1, lamps({ search: [0, -1, 0], landing: true }));
    const L = T.at(10.05)!.vis.lamps!;
    expect(L.landing).toBe(true);
    expect(Math.hypot(...L.search!)).toBeCloseTo(1, 6);
    expect(L.search![2]).toBeGreaterThan(0.5);
    expect(L.search![1]).toBeLessThan(-0.5);
  });
});

describe("where they are, when they are lit", () => {
  test("the rigged craft's as their meshes have them (the A320's on its sharklets)", async () => {
    for (const id of ["a320", "h145", "ec130"] as const) {
      const b = Bun.gunzipSync(new Uint8Array(await Bun.file(`assets/${id}/${id}.bin`).arrayBuffer()));
      const rig = parseA320(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer).lamps;
      for (const D of NET_LAMPS[id]!) {
        const near = rig.filter((L) => L.kind === D.kind && Math.hypot(...L.p.map((x, k) => x - D.at[k]!)) < 0.02);
        expect({ id, kind: D.kind, at: D.at, n: near.length }).toEqual({ id, kind: D.kind, at: D.at, n: 1 });
      }
      // (red on the left, green on the right: x is to the left)
      const nav = NET_LAMPS[id]!.filter((D) => D.kind === "nav");
      expect(nav.find((D) => D.at[0] > 1)!.colour[0]).toBeGreaterThan(2);
      expect(nav.find((D) => D.at[0] < -1)!.colour[1]).toBeGreaterThan(2);
    }
  });
  test("by its switches: navigation, strobes, landing — the F-35's and the A320's with the gear down alone —, the searchlight", () => {
    const at = (id: VesselId, L: LampsVisual, nav = false, gear = 1, t = 0.02) =>
      netLamps(id, { ...emptyVisual(), gear, lamps: L }, nav, t);
    for (const id of ["ranger", "f35", "a320", "h145", "ec130"] as const) {
      expect(at(id, lamps())).toEqual([]);
      expect(at(id, lamps(), true).length).toBeGreaterThanOrEqual(3);
      expect(at(id, lamps({ strobes: true })).length).toBeGreaterThanOrEqual(2);
      expect(at(id, lamps({ strobes: true }), false, 1, 0.6)).toEqual([]);
      const land = at(id, lamps({ landing: true }));
      expect(land.every((l) => l.reach === REACH.landing && l.beam![2] > 0.5)).toBe(true);
      expect(land.length).toBeGreaterThan(0);
    }
    expect(at("f35", lamps({ landing: true }), false, 0)).toEqual([]);
    expect(at("a320", lamps({ landing: true }), false, 0)).toEqual([]);
    expect(at("h145", lamps({ landing: true }), false, 0).length).toBe(1);
    const s = at("h145", lamps({ search: [0, -1, 0] }));
    expect(s).toEqual([{ p: [0, 0.35, 3.2], rgb: [9, 8.7, 7.8], beam: [0, -1, 0], cone: SEARCH_CONE, reach: REACH.search }]);
    // (an older page's: its navigation lights alone; the Shuttle, the drone: none known)
    expect(netLamps("h145", emptyVisual(), true, 0.3).length).toBe(3);
    expect(at("shuttle", lamps({ landing: true }), true)).toEqual([]);
  });
  test("a beam in the eye dazzles, from behind it is dark; all round, a navigation light", () => {
    const l = { p: [0, 0, 0] as V3, rgb: [1, 1, 1] as V3, beam: [0, 0, 1] as V3, cone: 0.97 };
    expect(lampSeen(l, [0, 0, 1])).toBe(1);
    expect(lampSeen(l, [0, 1, 0])).toBeCloseTo(0.04, 6);
    expect(lampSeen(l, [0, 0, -1])).toBe(0);
    expect(lampSeen({ p: l.p, rgb: l.rgb }, [0, 0, -1])).toBe(1);
  });
  test("placed on the camera's axes: a craft a hundred metres ahead, turned to us", () => {
    // (its nose towards the eye — −z —, its left to our right: x)
    const S: V3[] = [
      [-1, 0, 0],
      [0, 1, 0],
      [0, 0, -1],
    ];
    const L = [
      { p: [2, 0, 5] as V3, rgb: [1, 0, 0] as V3 },
      { p: [0, 0, 5] as V3, rgb: [1, 1, 1] as V3, beam: [0, 0, 1] as V3, cone: 0.97, reach: 190 },
    ];
    const r = lampsFrom(L, S, [0, 0, 100]);
    expect(r.glares.map((g) => g.c)).toEqual([
      [-2, 0, 95],
      [0, 0, 95],
    ]);
    expect(r.glares[1]!.rgb[0]).toBe(1);
    expect(r.beams).toEqual([{ p: [0, 0, 95], d: [0, 0, -1], cone: 0.97, reach: 190 }]);
    // (going away: its landing light not seen, its beam still on the ground ahead of it)
    const away = lampsFrom(
      L,
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ] as V3[],
      [0, 0, 100],
    );
    expect(away.glares.length).toBe(1);
    expect(away.beams.length).toBe(1);
  });
  test("ours said by our switches", () => {
    expect(lampsSent({ landingLights: true, strobeLights: false }, null)).toEqual({ landing: true, strobes: false, search: null });
  });
});

describe("another's helicopter heard", () => {
  const v = (o: Partial<CraftSample["vis"]>) => ({ ...emptyVisual(), fan: 1, throttle: 0.5, ...o });
  test("its blades' beat at its own rotor's pace; louder loaded; stopped: silent", () => {
    for (const id of ["h145", "ec130"] as const) {
      const K = MACHINES[id];
      const at = otherHeliVoice(id, v({}), [0, 0, 0], 0)!;
      expect(at.beatHz).toBeCloseTo((K.main.omega * K.main.blades) / (2 * Math.PI), 3);
      expect(at.beat).toBeGreaterThan(0.5);
      expect(otherHeliVoice(id, v({ throttle: 0.9 }), [0, 0, 0], 0)!.beat).toBeGreaterThan(at.beat);
      expect(otherHeliVoice(id, v({ fan: 0.4 }), [0, 0, 0], 0)!.beat).toBeLessThan(0.1 * at.beat);
      expect(otherHeliVoice(id, v({ fan: 0 }), [0, 0, 0], 0)).toBeNull();
      // (coming down with speed ahead: its blades slap)
      expect(otherHeliVoice(id, v({}), [0, 30, -4], -4)!.slap).toBeGreaterThan(at.slap + 0.3);
    }
  });
});

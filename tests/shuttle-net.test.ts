// PLAN-RESEAU-APPAREILS A1: the Space Shuttle in the room — its block on the wire (its bay, its surfaces, its stack, each engine, its
// chute), an older page's sample read by this one and this one's read by an older page: neither says something false —, eased between
// samples, drawn (its rig, its flames, what hangs under it), its arm's event read.
import "../src/net/visuals";
import { describe, expect, test } from "bun:test";
import { type CraftSample, decodeCraft, emptyVisual, encodeCraft, SHUTTLE, SHUTTLE_ELEVON, type ShuttleVisual } from "../src/net/proto";
import { RemoteTrack } from "../src/net/remote";
import { type ArmShown, readArmShown, RemoteShuttle, shuttleLevels, shuttleParts } from "../src/shuttle/shown";
import { jetLevel } from "../src/jets";
import { VESSELS } from "../src/vessels";

const block = (o: Partial<ShuttleVisual> = {}): ShuttleVisual => ({
  bay: 0,
  elevon: [0, 0],
  flap: 0,
  ...{ tank: false, boosters: false, main: [0, 0, 0], srb: 0 },
  ...{ ku: false, ring: false, probes: [false, false], gone: { arm: false, ku: false }, chute: null },
  ...o,
});
const sample = (shuttle?: ShuttleVisual, vis: Partial<CraftSample["vis"]> = {}, o: Partial<CraftSample> = {}): CraftSample => ({
  ...{ slot: 1, seq: 1, t: 10, frame: 0, body: 0, kind: SHUTTLE, flags: 0 },
  ...{ p: [4.2e6, 1e5, 4.7e6], v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], a: [0, 0, 0] },
  vis: { ...emptyVisual(), ...vis, ...(shuttle ? { shuttle } : {}) },
  ...o,
});
const there = (S?: ShuttleVisual, vis: Partial<CraftSample["vis"]> = {}) => decodeCraft(encodeCraft(sample(S, vis)))!.vis;
const near = (a: number, b: number, e: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(e);

describe("the Shuttle's block on the wire", () => {
  test("104 bytes; every field back within its step; its gear, brake, throttle, incidence and lift as any craft's", () => {
    const S = block({
      ...{ bay: 0.62, elevon: [-0.4, 0.25], flap: -0.3, tank: true, boosters: true, main: [1, 0, 0.67], srb: 0.8 },
      ...{ ku: true, probes: [true, false], gone: { arm: false, ku: true } },
      chute: { open: 0.4, out: 0.55, away: 0 },
    });
    expect(encodeCraft(sample(S)).byteLength).toBe(104);
    const v = there(S, { throttle: 0.5, boost: 1, gear: 1, brake: 0.25, alpha: 11.5, cl: 0.52 });
    const T = v.shuttle!;
    near(T.bay, 0.62, 1 / 255);
    T.elevon.forEach((x, k) => near(x, S.elevon[k]!, 1 / 127));
    near(T.flap, -0.3, 1 / 127);
    T.main.forEach((x, k) => near(x, S.main[k]!, 1 / 200));
    near(T.srb, 0.8, 1 / 200);
    expect([T.tank, T.boosters, T.ku, T.ring, ...T.probes, T.gone.arm, T.gone.ku]).toEqual([
      true,
      true,
      true,
      false,
      true,
      false,
      false,
      true,
    ]);
    near(T.chute!.open, 0.4, 1 / 255);
    near(T.chute!.out, 0.55, 0.005);
    expect(T.chute!.away).toBe(0);
    expect([v.gear, v.alpha, v.cl]).toEqual([1, 11.5, 0.52]);
    near(v.brake, 0.25, 1 / 255);
    near(v.throttle, 0.5, 1 / 255);
    // (each flag alone: no two on one bit)
    const flags: Partial<ShuttleVisual>[] = [
      ...[{ tank: true }, { boosters: true }, { ku: true }, { ring: true }],
      ...[{ probes: [true, false] as [boolean, boolean] }, { probes: [false, true] as [boolean, boolean] }],
      ...[{ gone: { arm: true, ku: false } }, { gone: { arm: false, ku: true } }],
    ];
    for (const f of flags) expect(there(block(f)).shuttle).toEqual(block(f));
    // (let go, its chute falls behind: how far; the past of its end kept at it; none seen: none)
    near(there(block({ chute: { open: 0.6, out: 1, away: 12.5 } })).shuttle!.chute!.away, 12.5, 0.25);
    expect(there(block({ chute: { open: 0.6, out: 1, away: 500 } })).shuttle!.chute!.away).toBe(77.5);
    expect(there(block({ chute: { open: 0, out: 0, away: 0 } })).shuttle!.chute).not.toBeNull();
    expect(there(block()).shuttle!.chute).toBeNull();
  });

  test("an older page's sample: no block — its gear down stays down, nothing else affirmed", () => {
    // (as sent before 28 Dec 2026: no mark, its Mach in bytes the engines have now)
    const v = there(undefined, { gear: 1, throttle: 0.9, brake: 0.5, mach: 24.6, cl: 0.4 });
    expect(v.shuttle).toBeUndefined();
    expect(v.gear).toBe(1);
    const P = new RemoteShuttle().step({ dt: 0.1, gear: v.gear, brake: v.brake, v: 0, S: v.shuttle });
    expect(P.props["fdm/jsbsim/gear/gear-pos-norm"]).toBe(1);
    expect(P.chute).toBeNull();
    expect(shuttleParts(v.shuttle)).toEqual([]);
    // (its Mach not read as engines burning)
    const L = shuttleLevels(VESSELS.shuttle.jets.length, 0, v.shuttle);
    expect(L.every((x) => x === 0)).toBe(true);
    // (and no other kind reads a block)
    expect(decodeCraft(encodeCraft(sample(block({ tank: true }), {}, { kind: 3 })))!.vis.shuttle).toBeUndefined();
  });

  test("this page's sample on an older one: its throttle, boost, gear, incidence and lift where they were; its kind known", () => {
    const b = new DataView(
      encodeCraft(
        sample(block({ bay: 1, tank: true, main: [1, 1, 1], srb: 1 }), { throttle: 1, boost: 1, gear: 1, alpha: -3.2, cl: 0.41 }),
      ),
    );
    expect(b.getUint8(14)).toBe(7);
    // (the offsets that page reads and shows of a Shuttle: its flame, its gear, its tips' vortices)
    expect([b.getUint8(84), b.getUint8(85), b.getUint8(86)]).toEqual([255, 100, 255]);
    expect([b.getInt16(94, true), b.getInt16(96, true)]).toEqual([-320, 410]);
    // (and its check on a sample: every number finite, the length)
    expect(b.byteLength).toBe(104);
  });
});

describe("the Shuttle drawn from its samples", () => {
  test("eased between two samples; what hangs under it, the latest's", () => {
    const T = new RemoteTrack(1);
    T.push(sample(block({ bay: 0, main: [1, 1, 1], tank: true, boosters: true }), {}, { t: 0 }));
    T.push(sample(block({ bay: 1, main: [0, 0, 0], tank: true, boosters: false }), {}, { t: 0.1 }));
    const S = T.at(0.05)!.vis.shuttle!;
    near(S.bay, 0.5, 1e-9);
    near(S.main[1], 0.5, 1e-9);
    expect([S.tank, S.boosters]).toEqual([true, false]);
  });

  test("its rig: gear, bay, elevons in degrees; antenna and probes at their own pace, but as they are when first seen", () => {
    const R = new RemoteShuttle();
    const K = "fdm/jsbsim/systems/mechanical/ku-antenna-pos";
    const a = R.step({ dt: 0.1, gear: 0, brake: 0.3, v: 0, S: block({ bay: 1, elevon: [-0.5, 0.5], ku: true }) });
    expect(a.props[K]).toBe(1);
    expect(a.props["fdm/jsbsim/systems/mechanical/pb-door-left-animation"]).toBeCloseTo(0.2, 9);
    expect(a.props["fdm/jsbsim/fcs/inboard-elevon-left-pos-deg"]).toBe(-0.5 * SHUTTLE_ELEVON);
    expect(a.props["fdm/jsbsim/fcs/outboard-elevon-right-pos-deg"]).toBe(0.5 * SHUTTLE_ELEVON);
    expect(a.props["fdm/jsbsim/fcs/speedbrake-pos-norm"]).toBe(0.3);
    // (stowed: a twenty-third of its way a second, not at once)
    const b = R.step({ dt: 1, gear: 1, brake: 0, v: 0, S: block() });
    expect(b.props[K]).toBeCloseTo(1 - 1 / 23, 6);
    expect(b.props["fdm/jsbsim/gear/gear-pos-norm"]).toBe(1);
  });

  test("its flames: in orbit its two orbital engines alone; climbing, the climb's five by their own levels, one of them out", () => {
    const V = VESSELS.shuttle;
    const lit = (throttle: number, S?: ShuttleVisual) => {
      const levels = shuttleLevels(V.jets.length, throttle, S);
      const th = { throttle, boost: 1, force: [0, 0, 0] as [number, number, number], torque: [0, 0, 0] as [number, number, number] };
      return V.jets.flatMap((J, i) => (J.main && jetLevel(V, J, i, { ...th, time: 0, air: 0, levels }) > 0 ? [i] : []));
    };
    const n = V.jets.length;
    expect(lit(1, block())).toEqual([0, 1]);
    expect(lit(1)).toEqual([0, 1]);
    expect(lit(1, block({ tank: true, boosters: true, main: [1, 0, 1], srb: 1 }))).toEqual([n - 5, n - 3, n - 2, n - 1]);
    expect(lit(0, block())).toEqual([]);
    // (the witness: without its levels — as before 28 Dec 2026 — an orbital burn lit the main engines and the boosters too)
    const bare = V.jets.flatMap((J, i) =>
      J.main && jetLevel(V, J, i, { throttle: 1, force: [0, 0, 0], torque: [0, 0, 0], time: 0, air: 0 }) > 0 ? [i] : [],
    );
    expect(bare).toEqual([0, 1, n - 5, n - 4, n - 3, n - 2, n - 1]);
  });

  test("what hangs under it: its tank and two boosters, then its tank, then nothing; Hubble on its berth, then let go", () => {
    const ids = (S?: ShuttleVisual, A?: ArmShown) => shuttleParts(S, A).map((p) => p.id);
    expect(ids(block({ tank: true, boosters: true }))).toEqual(["shuttle-tank", "shuttle-srb", "shuttle-srb"]);
    expect(ids(block({ tank: true }))).toEqual(["shuttle-tank"]);
    expect(ids(block())).toEqual([]);
    const A: ArmShown = {
      out: 1,
      q: [0, 10, -20, 0, 0, 0],
      load: "berth",
      at: [0, 12, -2],
      axes: [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
    };
    expect(ids(block(), A)).toEqual(["hubble-berth", "hubble"]);
    expect(ids(block(), { ...A, load: "free", at: undefined, axes: undefined })).toEqual(["hubble-berth"]);
  });
});

describe("its arm's event", () => {
  const A: ArmShown = { out: 1, q: [10, 40, -60, 5, 0, 90], load: "none" };
  test("read back; its joints kept within their ends; what is not one refused", () => {
    expect(readArmShown(JSON.parse(JSON.stringify(A)))).toEqual(A);
    expect(readArmShown({ ...A, q: [900, 0, 0, 0, 0, 0] })!.q[0]).toBe(177.4);
    const ax = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    for (const bad of [
      ...[null, 3, {}, { ...A, q: [1, 2, 3] }, { ...A, q: [1, 2, Number.NaN, 0, 0, 0] }, { ...A, out: 7 }, { ...A, load: "bomb" }],
      ...[
        { ...A, at: [0, 0, 1e9], axes: ax },
        { ...A, at: [0, 0, 1] },
        {
          ...A,
          at: [0, 0, 1],
          axes: [
            [9, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
        },
      ],
    ])
      expect(readArmShown(bad)).toBeNull();
  });
  test("moved smoothly to where it was last said to be; at once when first seen; stowed: its cradles again", () => {
    const R = new RemoteShuttle();
    const J = "fdm/jsbsim/systems/rms/ang-shoulder-yaw-deg";
    const go = (arm: ArmShown | null, dt = 0.05) => R.step({ dt, gear: 0, brake: 0, v: 0, S: block({ bay: 1 }), arm }).props[J];
    expect(go(A)).toBe(10);
    const x = Number(go({ ...A, q: [30, 40, -60, 5, 0, 90] }));
    expect(x).toBeGreaterThan(10);
    expect(x).toBeLessThan(16);
    for (let k = 0; k < 60; k++) go({ ...A, q: [30, 40, -60, 5, 0, 90] });
    expect(Number(go({ ...A, q: [30, 40, -60, 5, 0, 90] }))).toBeCloseTo(30, 2);
    expect(go(null)).toBeUndefined();
  });
});

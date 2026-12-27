import { describe, expect, test } from "bun:test";
import { HeliFlight, isaAir } from "../src/heli/flight";
import { H145 } from "../src/heli/h145";
import { hang, HOIST, HOOK, type Line, lean, LOADS, stepLine } from "../src/heli/line";

// H5 (docs/PLAN-NAVETTE-HELICOPTERES.md): what hangs under the H145 — the sling's load and the hoist's: the line only pulls, the load beats as a
// pendulum of its length, trails in the wind, is dragged and set down on the ground; the craft carries its weight, and flies with it.
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const still = { p: [0, 0, 100], v: [0, 0, 0], R: I, w: [0, 0, 0], wind: [0, 0, 0], rho: 1.225, g: 9.81, wash: 0, ground: () => 0 };
const DT = 1 / 240;
const run = (L: Line, s: number, o: Partial<typeof still> = {}, each: (t: number, F: number[], M: number[]) => void = () => {}) => {
  for (let k = 0; k < s / DT; k++) {
    const F = [0, 0, 0],
      M = [0, 0, 0];
    stepLine(L, { dt: DT, ...still, ...o }, F, M);
    each(k * DT, F, M);
  }
  return L;
};

describe("a load on a line, the craft held", () => {
  test("at rest: its weight on the hook, straight below; the line barely longer", () => {
    const L = hang("crate", HOOK.at, HOOK.line, I, [0, 0, 0]);
    let pull = 0;
    run(L, 5, {}, (_, F) => void (pull = F[2]!));
    expect(pull).toBeCloseTo(-LOADS.crate.mass * 9.81, -1);
    expect(L.r[2]).toBeWithin(HOOK.at[2] - HOOK.line - 0.09, HOOK.at[2] - HOOK.line);
    expect(lean(L, I)).toBeLessThan(0.1);
  });
  test("it swings: the beat of a pendulum its length", () => {
    const L = hang("crate", HOOK.at, HOOK.line, I, [0, 0, 0]);
    L.r[0] += 1.2;
    const cross: number[] = [];
    let was = 1;
    run(L, 20, { rho: 0 }, (t) => {
      const x = L.r[0] - HOOK.at[0];
      if (was < 0 && x >= 0) cross.push(t);
      was = x;
    });
    expect(cross[1]! - cross[0]!).toBeCloseTo(2 * Math.PI * Math.sqrt(HOOK.line / 9.81), 1);
  });
  test("in the wind it trails down it; a heavy crate less than a man", () => {
    const at = (k: "crate" | "rescuer") => run(hang(k, HOOK.at, 20, I, [0, 0, 0]), 60, { wind: [25, 0, 0] });
    const c = at("crate"),
      m = at("rescuer");
    expect(c.r[0]).toBeGreaterThan(0.5);
    expect(lean(m, I)).toBeGreaterThan(2 * lean(c, I));
    expect(lean(m, I)).toBeLessThan(60);
  });
  test("the hoist pays out a metre a second; on the ground the cable goes slack, the craft carries nothing", () => {
    const L = hang("rescuer", HOIST.at, HOIST.stowed, I, [0, 0, 0]);
    L.asked = 60;
    run(L, 10, { p: [0, 0, 45] });
    expect(L.length).toBeCloseTo(HOIST.stowed + 10, 1);
    run(L, 60, { p: [0, 0, 45] });
    expect([L.down, L.pull]).toEqual([true, 0]);
    expect(L.r[2] + 45).toBeCloseTo(LOADS.rescuer.foot, 1);
    // (reeled in: off the ground again)
    L.asked = HOIST.stowed;
    run(L, 40, { p: [0, 0, 45] });
    expect(L.down).toBe(false);
    expect(L.pull).toBeGreaterThan(500);
  });
  test("made fast beside its middle, it turns the craft that way; dragged, the ground holds it back", () => {
    let roll = 0;
    run(hang("survivor", HOIST.at, 10, I, [0, 0, 0]), 3, {}, (_, __, M) => void (roll = M[0]!));
    // (right side down: + about the nose)
    expect(roll).toBeCloseTo(LOADS.survivor.mass * 9.81 * 1.5, -2);
    const L = hang("crate", HOOK.at, 10, I, [5, 0, 0]);
    let drag = 0;
    run(L, 2.5, { p: [0, 0, 13.2], v: [5, 0, 0] }, (_, F) => void (drag = Math.min(drag, F[0]!)));
    expect(drag).toBeLessThan(-300);
  });
  test("let go: it falls, lies there, pulls no more", () => {
    const L = hang("crate", HOOK.at, 10, I, [0, 0, 0]);
    L.free = true;
    run(L, 12);
    expect([L.down, L.pull]).toEqual([true, 0]);
    expect(Math.hypot(...L.v)).toBeLessThan(0.05);
  });
});

describe("the craft with it", () => {
  const LET_GO = { roll: 0, pitch: 0, yaw: 0, lever: 0, climb: 0 };
  const hover = (kind: "crate" | "bucket" | null) => {
    const F = new HeliFlight({ lat: 0.8, lon: 0.1, heading: 1 }, () => 0);
    F.placeAir({ lat: 0.8, lon: 0.1, heading: 1, h: 60 }, 0);
    if (kind) F.line = hang(kind, HOOK.at, HOOK.line, F.R, F.state.v);
    for (let k = 0; k < 30 * 30; k++) F.advance(1 / 30, LET_GO);
    return F;
  };
  test("its hover held under it, more torque asked: about its weight's share", () => {
    const a = hover(null),
      b = hover("bucket");
    expect([a.lost, b.lost]).toEqual([null, null]);
    expect(Math.hypot(b.state.v[0]!, b.state.v[1]!, b.state.v[2]!)).toBeLessThan(0.5);
    // (its weight, and the rotor's wash on it)
    expect(b.line!.pull).toBeWithin(LOADS.bucket.mass * 9.7, LOADS.bucket.mass * 11);
    const lift = (F: HeliFlight) => F.out!.thrust;
    expect(lift(b) - lift(a)).toBeWithin(LOADS.bucket.mass * 9, LOADS.bucket.mass * 11);
    expect(b.out!.torque[0]).toBeGreaterThan(a.out!.torque[0] + 0.12);
  });
  test("its tail fan's shaft broken: it turns on itself, right about", () => {
    const F = hover(null);
    F.fanDriven = 0;
    for (let k = 0; k < 60; k++) F.advance(1 / 30, LET_GO);
    // (the rotor turns to the left seen from above: the hull goes to the right)
    expect(F.state.w[2]!).toBeLessThan(-0.6);
  });
  test("no hydraulics: the blades follow the hands slowly; it still flies", () => {
    const F = hover(null);
    F.helped = 0;
    const was = F.blades.collective;
    F.advance(1 / 30, { ...LET_GO, climb: 1 });
    expect(Math.abs(F.blades.collective - was)).toBeLessThan(0.006);
    expect(isaAir(0).rho).toBeCloseTo(1.225, 2);
    expect(H145.skids.length).toBe(4);
  });
});

import { beforeEach, describe, expect, test } from "bun:test";
import { type Collider, cone, cylinder, ellipsoid, prism } from "../src/drone/colliders";
import type { Sticks } from "../src/heli/afcs";
import { H145 } from "../src/heli/h145";
import { FLOATS, HeliFlight } from "../src/heli/flight";
import { clearSpot, discDepth, topNear } from "../src/heli/world";
import type { Vec3 } from "../src/physics";

// H6 (docs/PLAN-NAVETTE-HELICOPTERES.md): what the H145 stands on and strikes besides the plain ground — src/heli/world.ts, flight.ts —: a roof,
// a wall, a pole, a tree, a ship's deck under way, the water. The ground 100 m over the ellipsoid; its solids in the frame of where it is set.
const LET_GO: Sticks = { roll: 0, pitch: 0, yaw: 0, lever: 0, climb: 0 };
const AT = { lat: 0.75, lon: 0.1, heading: Math.PI / 2 };
let F: HeliFlight;
let solids: Collider[] = [];
const fly = (s: number, u: Partial<Sticks> = {}, each?: () => void) => {
  for (let k = 0; k < s * 60 && !F.lost; k++) {
    F.advance(1 / 60, { ...LET_GO, ...u });
    each?.();
  }
  return F.sensed();
};
const block = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number) =>
  prism([x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0], z0, z1);
/** hovering `h` metres over the ground, its nose east */
const hover = (h: number) => {
  F.place(AT);
  expect(F.placeAir({ ...AT, h: 100 + h }, 0)).toBe(true);
  // (its frame's zero: where it was put)
};
beforeEach(() => {
  solids = [];
  F = new HeliFlight(AT, () => 100);
  F.world = { solids: () => solids };
});

describe("the rotor's disc", () => {
  test("a pole is met wherever it stands round it, and only within its reach", () => {
    for (let k = 0; k < 97; k++) {
      const a = k * 0.6473;
      const pole = (r: number) => cylinder(r * Math.cos(a), r * Math.sin(a), 0.12, -10, 10, "wood");
      expect(discDepth(pole(5.4 - 0.1), [0, 0, 0], [0, 0, 1])).toBeGreaterThan(0);
      expect(discDepth(pole(5.4 + 0.3), [0, 0, 0], [0, 0, 1])).toBe(0);
      expect(discDepth(pole(2), [0, 0, 11], [0, 0, 1])).toBe(0);
    }
  });
  test("a wall by its nearest side, a crown by its middle; tilted, its low side reaches lower", () => {
    const w = block(5, -20, 9, 20, 0, 6);
    expect(discDepth(w, [0, 0, 3], [0, 0, 1])).toBeWithin(0.3, 0.55);
    expect(discDepth(w, [0, 0, 6.5], [0, 0, 1])).toBe(0);
    // (leant to the wall by 10°)
    expect(discDepth(w, [0, 0, 6.5], [Math.sin(0.17), 0, Math.cos(0.17)])).toBeGreaterThan(0);
    expect(discDepth(w, [0, 0, 6.5], [-Math.sin(0.17), 0, Math.cos(0.17)])).toBe(0);
    expect(discDepth(block(-30, -30, 30, 30, 0, 6), [0, 0, 5], [0, 0, 1])).toBeGreaterThan(0.9);
    expect(discDepth(ellipsoid(7, 0, 0, 3, 3, 4), [0, 0, 0], [0, 0, 1])).toBeGreaterThan(1);
    expect(discDepth(cone(7, 0, 9, 8, 3), [0, 0, 8.5], [0, 0, 1])).toBe(0);
  });
});

describe("a roof", () => {
  test("set down on it from a hover: it stands there, its height told from it; it takes off again", () => {
    hover(32);
    solids = [block(-12, -12, 12, 12, -40, -20)];
    fly(1);
    expect(F.sensed().radar).toBeWithin(18, 22);
    fly(30, { climb: -1 });
    expect([F.lost, F.onGround, F.floored]).toEqual([null, true, true]);
    expect(F.state.p[2]! + H145.skids[0]![2]).toBeCloseTo(-20.03, 1);
    expect(F.touch).toBeLessThan(1);
    expect(F.floorAt(0, 0)).toBeCloseTo(-20, 5);
    expect(F.floorAt(30, 0)!).toBeCloseTo(-32, 1);
    fly(6, { climb: 1 });
    expect(F.onGround).toBe(false);
    expect(F.sensed().radar).toBeGreaterThan(5);
  });
  test("a building there when it is set down: on its roof; under a bridge high enough: on the road", () => {
    solids = [block(-9, -9, 9, 9, -3, 14)];
    F.place(AT);
    expect(F.state.p[2]! + H145.skids[0]![2]).toBeCloseTo(13.96, 2);
    fly(3);
    expect([F.lost, F.onGround]).toEqual([null, true]);
    solids = [block(-9, -9, 9, 9, 7, 9)];
    F.place(AT);
    expect(F.state.p[2]! + H145.skids[0]![2]).toBeCloseTo(-0.04, 2);
    fly(3);
    expect([F.lost, F.onGround]).toEqual([null, true]);
  });
  test("a building drawn round it as it stands: lifted onto it; its roof drawn anew 40 cm higher: with it, not thrown", () => {
    fly(2);
    solids = [block(-9, -9, 9, 9, -3, 11)];
    fly(2);
    expect(F.state.p[2]! + H145.skids[0]![2]).toBeCloseTo(10.96, 1);
    solids = [block(-9, -9, 9, 9, -3, 11.4)];
    let most = 0;
    fly(3, {}, () => void (most = Math.max(most, Math.abs(F.state.v[2]!))));
    expect(F.state.p[2]! + H145.skids[0]![2]).toBeCloseTo(11.36, 1);
    expect(most).toBeLessThan(0.3);
    expect(F.lost).toBeNull();
  });
});

describe("what breaks it", () => {
  test("flown into a wall: its rotor, on the structure, where its disc meets it", () => {
    hover(10);
    solids = [block(40, -30, 60, 30, -20, 15)];
    fly(30, { pitch: -0.4 });
    expect([F.lost, F.struck]).toEqual(["rotor", "structure"]);
    expect(F.state.p[0]!).toBeWithin(33.5, 35.2);
    expect(F.state.engines).toEqual([false, false]);
  });
  test("a trunk no wider than an arm is not flown through", () => {
    for (const y of [-4.9, -3.1, -0.4, 1.7, 4.4]) {
      hover(10);
      solids = [cylinder(35, y, 0.08, -12, 8, "wood")];
      fly(30, { pitch: -0.5 });
      expect([F.lost, F.struck]).toEqual(["rotor", "tree"]);
    }
  });
  test("over the wall's top: nothing", () => {
    hover(20);
    solids = [block(20, -30, 30, 30, -20, -3.2)];
    fly(12, { pitch: -0.6 });
    expect(F.lost).toBeNull();
    expect(F.state.p[0]!).toBeGreaterThan(40);
  });
  test("a tree: its twigs cut, they shake it; farther in, its rotor", () => {
    hover(10);
    const crown = (x: number) => ellipsoid(x, 0, 1.75, 3, 3, 4);
    solids = [crown(3 + H145.main.R + 0.09 - 0.3)];
    fly(1);
    expect(F.lost).toBeNull();
    expect(F.twigs).toBeGreaterThan(0.5);
    solids = [crown(30)];
    fly(30, { pitch: -0.3 });
    expect([F.lost, F.struck]).toEqual(["rotor", "tree"]);
  });
  test("a solid come into view round it is not struck; out of it, the next one is", () => {
    hover(10);
    solids = [block(-20, -20, 20, 20, -20, 15)];
    fly(2);
    expect(F.lost).toBeNull();
    fly(16, { pitch: -0.5 });
    expect(F.lost).toBeNull();
    expect(F.state.p[0]!).toBeGreaterThan(28);
    const x = F.state.p[0]!;
    solids = [block(x + 60, -20, x + 90, 20, -20, 15)];
    fly(20, { pitch: -0.5 });
    expect([F.lost, F.struck]).toEqual(["rotor", "structure"]);
  });
});

describe("a ship under way", () => {
  // (a deck 60 m by 30, 12 m over the sea, going east at 9 m/s, rising and falling 60 cm every 9 s; an island on its right side)
  let t = 0;
  let speed = 9;
  const heave = () => 0.6 * Math.sin((2 * Math.PI * t) / 9);
  const rise = () => ((0.6 * 2 * Math.PI) / 9) * Math.cos((2 * Math.PI * t) / 9);
  let frame: { o: Vec3; e: Vec3; n: Vec3; u: Vec3 };
  const local = (q: Vec3): Vec3 => {
    const d = [0, 1, 2].map((k) => q[k]! - frame.o[k]!);
    const on = (a: Vec3) => d[0]! * a[0] + d[1]! * a[1] + d[2]! * a[2];
    return [on(frame.e) - speed * t, on(frame.n), on(frame.u)];
  };
  const top = (p: Vec3) => (Math.abs(p[0]) > 30 || Math.abs(p[1]) > 15 ? Number.NaN : (p[1] < -11 ? 30 : 12) + heave());
  const sail = (s: number, u: Partial<Sticks> = {}, each?: () => void) => {
    for (let k = 0; k < s * 60 && !F.lost; k++) {
      F.advance(1 / 60, { ...LET_GO, ...u });
      t += 1 / 60;
      each?.();
    }
    return F.sensed();
  };
  /** its place on the deck */
  const aboard = () => local(F.position());
  beforeEach(() => {
    t = 0;
    speed = 9;
    F.place(AT);
    const A = F.anchor;
    frame = { o: A.origin as Vec3, e: A.e as Vec3, n: A.n as Vec3, u: A.u as Vec3 };
    F.world = {
      deck: (q) => {
        const p = local(q);
        const h = top(p);
        if (!Number.isFinite(h) || p[2] < h - 3) return null;
        const v = [0, 1, 2].map((k) => frame.e[k]! * speed + frame.u[k]! * rise()) as Vec3;
        return { h: p[2] - h, n: frame.u, v };
      },
      hull: (q) => {
        const p = local(q);
        const h = top(p);
        return Number.isFinite(h) && p[2] < h - 0.05 && p[2] > -10;
      },
      wet: () => true,
    };
    F.place(AT);
  });
  test("set down on it, it stands on it and goes with it: a minute on, less than 5 cm from where it was", () => {
    expect(F.state.p[2]! + H145.skids[0]![2]).toBeCloseTo(11.96, 1);
    sail(2);
    const a = aboard();
    let most = 0;
    sail(60, {}, () => void (most = Math.max(most, Math.hypot(aboard()[0] - a[0], aboard()[1] - a[1]))));
    expect([F.lost, F.onGround, F.floored]).toEqual([null, true, true]);
    expect(most).toBeLessThan(0.05);
    expect(F.position()[0]).not.toBe(frame.o[0]);
    expect(Math.abs(aboard()[2] - top(aboard()) + H145.skids[0]![2])).toBeLessThan(0.06);
  });
  test("frames of a third of a second: still on it", () => {
    sail(1);
    const a = aboard();
    for (let k = 0; k < 60; k++) {
      F.advance(1 / 3, LET_GO);
      t += 1 / 3;
    }
    expect([F.lost, F.onGround]).toEqual([null, true]);
    expect(Math.hypot(aboard()[0] - a[0], aboard()[1] - a[1])).toBeLessThan(0.3);
  });
  test("up to a hover over it: held over the deck, not over the sea; down again on it", () => {
    sail(2);
    sail(2.6, { climb: 1 });
    sail(8);
    expect(F.onGround).toBe(false);
    expect(F.afcs.place).not.toBeNull();
    const a = aboard();
    const b = sail(20);
    expect(Math.hypot(aboard()[0] - a[0], aboard()[1] - a[1])).toBeLessThan(1);
    expect(Math.hypot(b.ahead, b.right)).toBeLessThan(0.4);
    expect(F.state.v[0]!).toBeWithin(8, 10);
    sail(25, { climb: -1 });
    expect([F.lost, F.floored]).toEqual([null, true]);
    expect(F.touch).toBeLessThan(1.6);
  });
  test("overflown fast, it does not take it with it; a hover it passes under stays over the sea", () => {
    F.placeAir({ ...AT, h: 100 + 30 }, 40);
    const a = sail(1);
    const b = sail(3);
    expect(Math.abs(b.ahead - a.ahead)).toBeLessThan(2);
    expect([...F.ref]).toEqual([0, 0, 0]);
  });
  test("aside into its island: its rotor, on the ship", () => {
    sail(2);
    sail(2.6, { climb: 1 });
    sail(3);
    sail(20, { roll: 0.6 });
    expect([F.lost, F.struck]).toEqual(["rotor", "ship"]);
  });
  test("off its side it is over the sea again: its speeds told from it", () => {
    sail(2);
    sail(4, { climb: 1 });
    sail(20, { roll: -0.6 });
    expect([...F.ref]).toEqual([0, 0, 0]);
    expect(F.lost).toBeNull();
  });
});

describe("the water", () => {
  beforeEach(() => {
    F.world = { wet: () => true };
    hover(6);
  });
  test("its floats folded: it goes under", () => {
    fly(40, { climb: -1 });
    expect([F.lost !== null, F.struck]).toEqual([true, "water"]);
    expect(F.overGround()!).toBeLessThan(0.5);
  });
  test("its floats full: afloat, slowed by the water, its hull dry; off again", () => {
    F.floats = 1;
    fly(12, { climb: -1 });
    expect([F.lost, F.onGround]).toEqual([null, true]);
    fly(14);
    const deep = -(F.overGround()! + H145.skids[0]![2]);
    expect(deep).toBeWithin(FLOATS.sag * 0.7, FLOATS.sag * 1.2);
    expect(Math.hypot(F.state.v[0]!, F.state.v[1]!)).toBeLessThan(0.4);
    fly(6, { climb: 1 });
    expect(F.onGround).toBe(false);
  });
  // (a swell of 1.2 m going north, its period deep water's; what it does to the helicopter over its last half minute)
  const ride = (long: number, high: number) => {
    let now = 0;
    const k = (2 * Math.PI) / long;
    F.world = { wet: () => true, swell: (lat) => (high / 2) * Math.sin(k * (lat - AT.lat) * 6_371_000 - Math.sqrt(9.81 * k) * now) };
    F.floats = 1;
    fly(14, { climb: -1 }, () => void (now += 1 / 60));
    let lo = Infinity,
      hi = -Infinity,
      lean = 0;
    fly(30, {}, () => {
      now += 1 / 60;
      lo = Math.min(lo, F.state.p[2]!);
      hi = Math.max(hi, F.state.p[2]!);
      // (its nose to the east, the swell across it: its left side goes up and down)
      lean = Math.max(lean, Math.abs(F.R[7]!));
    });
    expect([F.lost, F.onGround]).toEqual([null, true]);
    return { rise: hi - lo, lean };
  };
  test("afloat, a swell carries it up and down and leans it; a still sea does neither (the witness)", () => {
    const swell = ride(100, 1.2);
    expect(swell.rise).toBeWithin(0.9, 1.6);
    expect(swell.lean).toBeWithin(0.02, 0.09);
  });
  test("a still sea: it stays where it is", () => {
    const calm = ride(100, 0);
    expect(calm.rise).toBeLessThan(0.05);
    expect(calm.lean).toBeLessThan(0.02);
  });
  test("a height read late — a step of half a metre — is no blow", () => {
    F.floats = 1;
    let up = 0;
    F.world = { wet: () => true, swell: () => up };
    fly(14, { climb: -1 });
    up = 0.5;
    fly(6);
    expect([F.lost, F.onGround]).toEqual([null, true]);
  });
});

describe("where it can land", () => {
  const flat = () => 0;
  test("a clear place is taken as it is; a tree near it, the nearest that is clear", () => {
    expect(clearSpot([], 3, 4, flat)).toEqual([3, 4]);
    const trees = [cylinder(4, 0, 0.3, 0, 12), ellipsoid(4, 0, 9, 4, 4, 5)];
    const p = clearSpot(trees, 0, 0, flat)!;
    expect(Math.hypot(p[0] - 4, p[1])).toBeGreaterThan(H145.main.R);
    expect(Math.hypot(...p)).toBeLessThan(13);
  });
  test("never on the water, nor on a slope, nor in a wood", () => {
    expect(clearSpot([], 0, 0, () => null)).toBeNull();
    expect(clearSpot([], 0, 0, (x) => 0.3 * x)).toBeNull();
    const wood = Array.from({ length: 400 }, (_, k) => cylinder(6 * ((k % 20) - 10), 6 * (Math.floor(k / 20) - 10), 0.2, 0, 15));
    expect(clearSpot(wood, 0, 0, flat)).toBeNull();
    const shore = clearSpot([], 0, 0, (x) => (x < 10 ? null : 0))!;
    expect(shore[0]).toBeGreaterThan(12);
  });
  test("on a roof: its own building does not stand in the way, a taller one beside it does", () => {
    const roof = block(-20, -20, 20, 20, 0, 15);
    const on = (x: number, y: number) => (Math.abs(x) < 20 && Math.abs(y) < 20 ? 15 : 0);
    expect(clearSpot([roof], 0, 0, on)).toEqual([0, 0]);
    const p = clearSpot([roof, block(3, -20, 9, 20, 0, 30)], 0, 0, on)!;
    expect(Math.abs(p[0] - 6)).toBeGreaterThan(3 + H145.main.R);
  });
  test("the highest thing round a place", () => {
    const l = [block(0, 0, 10, 10, 0, 8), cylinder(20, 0, 1, 0, 25)];
    expect([topNear(l, 5, 5, 1), topNear(l, 15, 0, 5), topNear(l, 40, 40, 5)]).toEqual([8, 25, Number.NEGATIVE_INFINITY]);
  });
});

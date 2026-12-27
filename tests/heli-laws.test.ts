import { describe, expect, test } from "bun:test";
import { type AfcsState, ASKED, freshAfcs, levelPitch, type Sensed, stepAfcs, type Sticks, TRACK } from "../src/heli/afcs";
import { H145 } from "../src/heli/h145";
import { HeliFlight, TOUCH } from "../src/heli/flight";

// The H145's laws one by one (src/heli/afcs.ts, called with what its sensors would tell) and its skids on a ground that slopes, that slides
// under it, that moves (src/heli/flight.ts contact, followGround) — what the whole flights of heli-flight.test.ts do not tell apart.
const dt = 1 / 240;
const LET_GO: Sticks = { roll: 0, pitch: 0, yaw: 0, lever: 0, climb: 0 };
const STILL: Sensed = {
  ...{ bank: 0, pitch: 0, heading: 0, p: 0, q: 0, r: 0, ahead: 0, right: 0, climb: 0, air: 0, slip: 0, east: 0, north: 0, height: 50 },
  ...{ radar: 50, antiTorque: 0, torque: 0.5, nr: 1, onGround: false },
};
const held = (o: Partial<AfcsState> = {}): AfcsState => ({
  ...{ ...freshAfcs(), iPitch: -levelPitch(0), iBank: 0 },
  ...o,
});
const law = (A: AfcsState, s: Partial<Sensed> = {}, u: Partial<Sticks> = {}, steps = 1) => {
  let b = stepAfcs(A, { ...STILL, ...s }, { ...LET_GO, ...u }, dt);
  for (let k = 1; k < steps; k++) b = stepAfcs(A, { ...STILL, ...s }, { ...LET_GO, ...u }, dt);
  return b;
};

describe("the hover's law", () => {
  test("blown off its place it leans back to it, whichever way its nose points", () => {
    for (const heading of [0, 1, 2.5, -2]) {
      const place = held({ place: [0, 0] });
      const s = Math.sin(heading),
        c = Math.cos(heading);
      // (3 m ahead of its place: nose up, the stick back — fore < 0; 3 m to its right: leaning left)
      const ahead = law(place, { heading, east: 3 * s, north: 3 * c });
      const right = law(held({ place: [0, 0] }), { heading, east: 3 * c, north: -3 * s });
      expect(ahead.fore).toBeLessThan(-0.05);
      expect(Math.abs(ahead.left)).toBeLessThan(0.02);
      expect(right.left).toBeGreaterThan(0.05);
      expect(Math.abs(right.fore)).toBeLessThan(0.02);
    }
  });
  test("the place is taken when it stops, dropped as the stick moves or on the ground", () => {
    const A = held();
    law(A, { ahead: 1.2, east: 4, north: 5 });
    expect(A.place).toBeNull();
    law(A, { ahead: 0.3, east: 4, north: 5 });
    expect(A.place).toEqual([4, 5]);
    law(A, {}, { roll: 0.4 });
    expect([A.place, A.right]).toEqual([null, 0.4 * TRACK.side]);
    A.place = [1, 1];
    A.ahead = 12;
    law(A, { onGround: true });
    expect([A.place, A.ahead, A.right]).toEqual([null, 0, 0] as never);
  });
  test("nearly still and let go, no speed is kept; faster, it is", () => {
    const slow = held({ ahead: 1.2 });
    law(slow, { ahead: 1 });
    expect(slow.ahead).toBe(0);
    const on = held({ ahead: 5 });
    law(on, { ahead: 5 });
    expect(on.ahead).toBe(5);
  });
  test("the speed asked never runs far ahead of the one it has", () => {
    const A = held();
    law(A, { ahead: 0 }, { pitch: -1 }, 240 * 6);
    expect(A.ahead).toBeCloseTo(6, 1);
  });
  test("the stick back stops it; it goes back only once let go and pulled again", () => {
    const A = held({ ahead: 0.5 });
    law(A, { ahead: 0.4 }, { pitch: 1 }, 240);
    expect([A.ahead, A.stopped]).toEqual([0, true]);
    law(A);
    expect(A.stopped).toBe(false);
    law(A, {}, { pitch: 1 }, 240);
    expect(A.ahead).toBeLessThan(-2);
  });
  test("a steady push is learnt — its trims gather against it, ahead and aside —, not on the ground, not aside while fast", () => {
    const A = held({ place: [0, 0] });
    law(A, { east: 2, north: 3 }, {}, 240 * 5);
    expect(A.iPitch).toBeGreaterThan(0.05 - levelPitch(0));
    expect(A.iBank).toBeLessThan(-0.03);
    const G = held();
    law(G, { onGround: true, ahead: 3, right: 3 }, {}, 240 * 5);
    expect([G.iPitch, G.iBank]).toEqual([-levelPitch(0), 0]);
    const fast = held({ ahead: 40 });
    law(fast, { ahead: 40, air: 40, right: 3 }, {}, 240 * 5);
    expect(fast.iBank).toBe(0);
  });
  test("the heading kept while fast is forgotten slow", () => {
    const A = held({ ahead: 40 });
    law(A, { ahead: 40, air: 40, heading: 1 });
    expect(A.course).toBe(1);
    // (off it: it banks back)
    expect(law(A, { ahead: 40, air: 40, heading: 0.8 }).left).toBeLessThan(-0.02);
    law(A, { ahead: 5, air: 5, heading: 0.8 });
    expect(A.course).toBeNull();
  });
  test("the lever let go on the ground comes down; asked up it rises; near the ground the sink asked is less", () => {
    const A = held({ lever: 0.4 });
    law(A, { onGround: true, radar: 0 }, {}, 120);
    expect(A.lever).toBeCloseTo(0.4 - 0.175, 2);
    const low = held({ lever: 0.4 }),
      high = held({ lever: 0.4 });
    const a = law(low, { radar: 1, climb: -0.9 }, { climb: -1 }).collective,
      b = law(high, { radar: 60, climb: -0.9 }, { climb: -1 }).collective;
    expect(a).toBeCloseTo(0.4, 2);
    expect(b).toBeLessThan(0.2);
  });
  test("too much torque takes the lever down, a slowing rotor too", () => {
    const A = held({ lever: 0.8, height: 50 });
    expect(law(A, { torque: 1.2 }, {}, 240).collective).toBeLessThan(0.35);
    expect(A.lever).toBeLessThan(0.6);
    expect(law(held({ lever: 0.8, height: 50 }), { nr: 0.92 }).collective).toBeCloseTo(0.8 - 3 * 0.065, 3);
  });
});

describe("the other laws", () => {
  test("« att »: let go, its trim is what it holds; the stick adds to it", () => {
    const A = held({ mode: "att", trimPitch: 0.1 });
    // (at its trim: nothing asked of the nose)
    expect(Math.abs(law(A, { pitch: 0.1 }).fore)).toBeLessThan(1e-9);
    // (level: the nose to come up — the stick back)
    expect(law(held({ mode: "att", trimPitch: 0.1 })).fore).toBeLessThan(-0.05);
    expect(law(held({ mode: "att", trimPitch: 0.1 }), { pitch: 0.1 }, { pitch: 1 }).fore).toBeCloseTo(
      -0.55 * 2.2 * ASKED.pitch - 0.9 * 0.7 * dt,
      1,
    );
  });
  test("bare: the sticks and the lever only, nothing gathered", () => {
    const A = held({ mode: "off", fore: 0.4, left: 0.3, heading: 1, place: [1, 1], height: 3 });
    expect(law(A, {}, { roll: 0.2, pitch: 0.3, yaw: 0.4, lever: 0.6 })).toEqual({ collective: 0.6, fore: -0.3, left: -0.2, pedal: -0.4 });
    expect([A.fore, A.left, A.lever, A.heading, A.place, A.height]).toEqual([0, 0, 0.6, null, null, null]);
  });
  test("an attitude error is gathered in flight, and let go on the ground", () => {
    const A = held({ mode: "sas" });
    law(A, { p: 0.2, q: 0.2, r: 0.2 }, {}, 240);
    // (rolling right, its nose going down and left: the stick to the left, back; the pedals right)
    expect(A.left).toBeCloseTo(0.14, 2);
    expect(A.fore).toBeCloseTo(-0.18, 2);
    expect(A.pedal).toBeCloseTo(0.3 - 0.26, 2);
    const G = held({ mode: "sas", fore: 0.5, left: 0.5, pedal: 0.5 });
    law(G, { onGround: true, p: 0.2, q: 0.2, r: 0.2 }, {}, 240);
    for (const x of [G.fore, G.left, G.pedal]) expect(x).toBeCloseTo(0.5 * Math.exp(-1), 2);
  });
});

describe("the skids", () => {
  type Ground = (e: number, n: number) => number | null;
  /** a flight over a ground told in metres east and north of its start, over 100 m */
  const over = (g: Ground) => {
    const at = { lat: 0.75, lon: 0.1, heading: 0 };
    const N = 6_388_000 * Math.cos(at.lat),
      M = 6_367_000;
    const G = { g };
    const F = new HeliFlight(at, (lat, lon) => {
      const h = G.g((lon - at.lon) * N, (lat - at.lat) * M);
      return h === null ? null : 100 + h;
    });
    return { F, set: (x: Ground) => void (G.g = x) };
  };
  const fly = (F: HeliFlight, s: number, u: Partial<Sticks> = {}) => {
    for (let k = 0; k < s * 60; k++) F.advance(1 / 60, { ...LET_GO, ...u });
  };
  const up = (F: HeliFlight) => F.overGround()! + H145.skids[0]![2];
  test("on a slope of 6° it stands leaning with it, and does not slide", () => {
    for (const [e, n] of [
      [0.105, 0],
      [0, 0.105],
    ] as const) {
      const { F } = over((x, y) => e * x + n * y);
      fly(F, 6);
      const s = F.sensed();
      expect([F.lost, F.onGround]).toEqual([null, true]);
      // (facing north: the ground rising to the east lifts its right side; to the north, its nose)
      expect(s.bank).toBeCloseTo(-Math.atan(e), 1);
      expect(s.pitch).toBeCloseTo(Math.atan(n), 1);
      expect(Math.hypot(s.ahead, s.right)).toBeLessThan(0.02);
      expect(Math.hypot(F.state.p[0]!, F.state.p[1]!)).toBeLessThan(0.6);
    }
  });
  test("on a slope steeper than its rubbing holds, it slides down", () => {
    const { F } = over((x) => 0.7 * x);
    F.state.engines = [false, false];
    F.state.heli.rotor.omega = 0;
    fly(F, 3);
    expect(F.state.p[0]!).toBeLessThan(-1);
  });
  test("set down with some way on, it rubs to a stop, and stays where it stopped", () => {
    const { F } = over(() => 0);
    fly(F, 1);
    F.state.v[1] = 3;
    fly(F, 4);
    const y = F.state.p[1]!;
    // (v²/2µg = 1 m)
    expect(y).toBeWithin(0.7, 1.6);
    fly(F, 4);
    expect(F.state.p[1]!).toBeCloseTo(y, 2);
  });
  test("its touch is told; past its limit it is lost; lifted off, the next is a new one", () => {
    for (const [v, lost] of [
      [2, null],
      [TOUCH.lost + 1.5, "ground"],
    ] as const) {
      const { F } = over(() => 0);
      fly(F, 1);
      F.state.p[2] = F.state.p[2]! + 0.4;
      F.state.v[2] = -v;
      fly(F, 1);
      expect(F.lost).toBe(lost as never);
      expect(F.touch).toBeWithin(v - 1, v + 1.2);
    }
  });
  test("its rotor stopped may be low over a bank; turning, it is lost", () => {
    for (const turning of [false, true]) {
      const { F } = over(() => 0);
      F.state.engines = [turning, turning];
      if (!turning) F.state.heli.rotor.omega = 0;
      // (rolled until a tip is under the ground, its skids off it)
      F.state.p[2] = 1.8;
      F.state.q.set([Math.cos(0.45), Math.sin(0.45), 0, 0]);
      F.advance(1 / 60, LET_GO);
      expect(F.lost).toBe(turning ? "rotor" : null);
    }
  });
  test("a finer ground come in under it: standing, it goes with it at rest; over it, it is kept out of it", () => {
    const { F, set } = over(() => 0);
    fly(F, 2);
    set(() => 0.7);
    fly(F, 1);
    expect(F.geodetic().h - 100.7 + H145.skids[0]![2]).toBeWithin(-0.1, 0.05);
    expect(F.touch).toBeLessThan(0.3);
    set(() => -0.5);
    fly(F, 1 / 60);
    expect(F.geodetic().h - 99.5 + H145.skids[0]![2]).toBeWithin(-0.1, 0.05);
    fly(F, 4, { climb: 1 });
    const h = F.geodetic().h;
    set(() => h - 100 + 5);
    fly(F, 1 / 30);
    expect(up(F)).toBeGreaterThan(0.1);
    expect(F.lost).toBeNull();
  });
  test("no ground known under it, it flies on; none known at first, it does not move", () => {
    const { F, set } = over(() => 0);
    fly(F, 4, { climb: 1 });
    set(() => null);
    fly(F, 4);
    expect([F.lost, F.onGround, F.overGround()]).toEqual([null, false, null]);
    expect(Number.isFinite(F.state.p[2]!)).toBe(true);
    const W = over(() => null);
    const z = W.F.state.p[2];
    fly(W.F, 2, { climb: 1 });
    expect(W.F.state.p[2]).toBe(z!);
    W.set(() => 3);
    W.F.state.v[2] = 4;
    W.F.advance(1 / 240, LET_GO);
    expect([W.F.onGround, W.F.state.v[2]! < 0.1]).toEqual([true, true]);
  });
  test("time held, or going back, nothing moves; its anchor follows it past 800 m", () => {
    const { F } = over(() => 0);
    fly(F, 1);
    const s = JSON.stringify([...F.state.p, F.state.turn]);
    F.advance(0, LET_GO);
    F.advance(-1, LET_GO);
    F.advance(Number.NaN, LET_GO);
    expect(JSON.stringify([...F.state.p, F.state.turn])).toBe(s);
    F.placeAir({ lat: 0.75, lon: 0.1, heading: 0, h: 600 }, 60);
    const a = F.anchor;
    fly(F, 16);
    expect(F.anchor).not.toBe(a);
    expect(Math.hypot(F.state.p[0]!, F.state.p[1]!)).toBeLessThan(805);
  });
});

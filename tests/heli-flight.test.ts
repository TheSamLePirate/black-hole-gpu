import { beforeEach, describe, expect, test } from "bun:test";
import { AFCS_MODES, type Sticks } from "../src/heli/afcs";
import { HeliFlight } from "../src/heli/flight";
import { heliPose, restHeli } from "../src/heli/pose";
import { H145, H145_MAIN } from "../src/heli/h145";
import { cartToGeodetic, WGS84_A, WGS84_F } from "../src/system/ellipsoid";

// H1–H2 (docs/PLAN-NAVETTE-HELICOPTERES.md): the H145 flown by its sticks — src/heli/flight.ts, src/heli/afcs.ts —, over a ground 100 m
// over the ellipsoid: what a player does and what must come of it.
const D = 180 / Math.PI;
const LET_GO: Sticks = { roll: 0, pitch: 0, yaw: 0, lever: 0, climb: 0 };
let F: HeliFlight;
let ground = (_lat: number, _lon: number): number | null => 100;
const fly = (s: number, u: Partial<Sticks> = {}, each?: () => void) => {
  for (let k = 0; k < s * 60 && !F.lost; k++) {
    F.advance(1 / 60, { ...LET_GO, ...u });
    each?.();
  }
  return F.sensed();
};
const up = () => (F.overGround() ?? Number.NaN) + H145.skids[0]![2];
beforeEach(() => {
  ground = () => 100;
  F = new HeliFlight({ lat: 0.75, lon: 0.1, heading: 0.5 }, (a, b) => ground(a, b));
});

describe("the hands-on hover (« gtc »)", () => {
  test("on its skids, nothing touched, it does not move", () => {
    const s = fly(20);
    expect(F.onGround).toBe(true);
    expect(Math.hypot(s.east, s.north)).toBeLessThan(0.05);
    expect(Math.abs(up())).toBeLessThan(0.05);
    expect(s.heading).toBeCloseTo(0.5, 2);
    expect(F.out!.nr).toBeWithin(0.98, 1.05);
  });
  test("the lever up: it climbs; let go: its place, its height and its heading are held within 0.6 m and 2°", () => {
    fly(3);
    // (off the ground gently, then faster: let go, it stops within a metre and a half; its rotor never slowed)
    let least = 9;
    fly(4, { climb: 1 }, () => {
      least = Math.min(least, F.out!.nr);
    });
    expect(up()).toBeGreaterThan(4.5);
    expect(least).toBeGreaterThan(0.975);
    const at = up();
    fly(9);
    expect(up() - at).toBeWithin(0, 1.8);
    const a = F.sensed();
    expect([!!F.afcs.place, F.afcs.height !== null, F.afcs.heading !== null]).toEqual([true, true, true]);
    fly(20, {}, () => {
      const b = F.sensed();
      expect(Math.hypot(b.east - a.east, b.north - a.north)).toBeLessThan(0.6);
      expect(Math.abs(b.height - a.height)).toBeLessThan(0.3);
      expect(Math.abs(b.heading - a.heading) * D).toBeLessThan(2);
    });
  });
  test("a steady wind of 10 m/s: the place is still held", () => {
    fly(3);
    fly(4, { climb: 1 });
    fly(6);
    F.wind.set([-6, 8, 0]);
    fly(14);
    const a = F.sensed();
    const b = fly(8);
    expect(Math.hypot(b.east - a.east, b.north - a.north)).toBeLessThan(1);
    expect(Math.hypot(b.ahead, b.right)).toBeLessThan(0.3);
  });
  test("the stick ahead gathers speed, let go it is kept; the other way it stops and does not fly back", () => {
    fly(3);
    fly(5, { climb: 1 });
    fly(4);
    const h = up();
    const a = fly(12, { pitch: -1 });
    expect(a.ahead).toBeGreaterThan(30);
    const b = fly(8);
    const c = fly(4);
    expect(Math.abs(c.ahead - b.ahead)).toBeLessThan(1.5);
    expect(Math.abs(up() - h)).toBeLessThan(6);
    const e = fly(24, { pitch: 1 });
    expect(Math.abs(e.ahead)).toBeLessThan(1);
    fly(8);
    expect(F.afcs.place).not.toBeNull();
  });
  test("fast, the stick aside banks it and it turns; let go, wings level, the new heading kept", () => {
    fly(3);
    fly(6, { climb: 1 });
    fly(3);
    fly(14, { pitch: -1 });
    fly(4);
    const a = F.sensed();
    const b = fly(5, { roll: 0.7 });
    expect(b.bank * D).toBeWithin(15, 40);
    expect(Math.sin(b.heading - a.heading)).toBeGreaterThan(0.3);
    fly(8);
    const c = F.sensed();
    const e = fly(6);
    expect(Math.abs(c.bank * D)).toBeLessThan(5);
    expect(Math.abs(Math.sin(e.heading - c.heading)) * D).toBeLessThan(3);
  });
  test("the lever held down to the ground: it slows by itself, touches under 1 m/s, stays there", () => {
    fly(3);
    fly(7, { climb: 1 });
    fly(5);
    F.touch = 0;
    fly(40, { climb: -1 });
    expect([F.onGround, F.lost]).toEqual([true, null]);
    expect(F.touch).toBeLessThan(1);
    expect(F.blades.collective).toBeLessThan(0.02);
  });
  test("asked all it has, the torque stays by its limit and the rotor keeps its speed", () => {
    F.load = 1300;
    fly(3);
    let most = 0,
      least = 2;
    fly(15, { climb: 1 }, () => {
      most = Math.max(most, ...F.out!.torque);
      least = Math.min(least, F.out!.nr);
    });
    expect(most).toBeLessThan(H145.limits.takeoff * 1.12);
    expect(least).toBeGreaterThan(H145.limits.nrMin);
  });
});

describe("the other ways", () => {
  test("« att »: the stick asks a bank, let go it comes back level", () => {
    expect(F.placeAir({ lat: 0.75, lon: 0.1, heading: 0.5, h: 700 }, 50)).toBe(true);
    const lever = F.blades.collective;
    F.afcs.mode = "att";
    const a = fly(4, { roll: 0.6, lever });
    expect(a.bank * D).toBeWithin(12, 32);
    expect(Math.abs(fly(5, { lever }).bank * D)).toBeLessThan(5);
  });
  test("« sas » and bare: the stick's way is the craft's — right, right side down; back, nose up", () => {
    for (const mode of ["sas", "off"] as const) {
      F.placeAir({ lat: 0.75, lon: 0.1, heading: 0.5, h: 700 }, 40);
      const lever = F.blades.collective;
      const b0 = F.sensed();
      F.afcs.mode = mode;
      const { fore, left, pedal } = F.blades;
      const bare = mode === "off" ? { roll: -left, pitch: -fore, yaw: -pedal } : LET_GO;
      const r = fly(0.7, { ...bare, lever, roll: bare.roll + 0.3 });
      expect(r.bank).toBeGreaterThan(b0.bank + 0.03);
      F.placeAir({ lat: 0.75, lon: 0.1, heading: 0.5, h: 700 }, 40);
      F.afcs.mode = mode;
      const n = fly(0.7, { ...bare, lever, pitch: bare.pitch + 0.3 });
      expect(n.pitch).toBeGreaterThan(b0.pitch + 0.02);
    }
  });
});

describe("what goes wrong", () => {
  test("an engine out in a light cruise: it flies on; both: the rotor slows unless the lever comes down", () => {
    F.placeAir({ lat: 0.75, lon: 0.1, heading: 0.5, h: 900 }, 33);
    F.state.engines[0] = false;
    fly(10);
    expect([F.lost, F.out!.nr > H145.limits.nrMin]).toEqual([null, true]);
    expect(F.out!.torque[0]).toBeLessThan(1e-3);
    F.state.engines[1] = false;
    F.afcs.mode = "att";
    fly(5, { lever: F.blades.collective });
    const held = F.out!.nr;
    F.placeAir({ lat: 0.75, lon: 0.1, heading: 0.5, h: 900 }, 33);
    F.state.engines = [false, false];
    F.afcs.mode = "att";
    fly(5, { lever: 0.05 });
    expect(F.out!.nr).toBeGreaterThan(held + 0.1);
  });
  test("dry tanks stop its engines; it drinks some 230 kg an hour in a cruise", () => {
    F.placeAir({ lat: 0.75, lon: 0.1, heading: 0.5, h: 900 }, 60);
    const f0 = F.state.fuel;
    fly(60);
    expect((f0 - F.state.fuel) * 60).toBeWithin(170, 330);
    F.state.fuel = 0;
    fly(6);
    expect(Math.max(...F.out!.torque)).toBeLessThan(1e-3);
  });
  test("struck: too hard on its skids, its rotor into a slope — said how, and nothing moves any more", () => {
    F.placeAir({ lat: 0.75, lon: 0.1, heading: 0.5, h: 112 }, 0);
    F.state.v[2] = -20;
    fly(6, { climb: -1 });
    expect(F.lost).not.toBeNull();
    const p = [...F.state.p];
    F.advance(1, { ...LET_GO, climb: 1 });
    expect([...F.state.p]).toEqual(p);
    F.place({ lat: 0.75, lon: 0.1, heading: 0.5 });
    expect([F.lost, F.onGround]).toEqual([null, true]);
  });
  test("set down before its ground is known, it waits for it, then stands on it", () => {
    ground = () => null;
    F.place({ lat: 0.8, lon: 0.2, heading: 1 });
    fly(2, { climb: 1 });
    ground = () => 342;
    fly(1);
    const g = F.geodetic();
    expect(g.h - 342 + H145.skids[0]![2]).toBeWithin(-0.1, 0.1);
  });
});

test("its place on the Earth goes on across its anchors: 3 km flown, the distance and the height true (WGS84)", () => {
  F.placeAir({ lat: 0.75, lon: 0.1, heading: Math.PI / 2, h: 500 }, 60);
  const a = F.geodetic();
  let flown = 0;
  fly(50, {}, () => (flown += Math.hypot(F.state.v[0]!, F.state.v[1]!) / 60));
  const b = cartToGeodetic(WGS84_A, WGS84_F, F.position());
  const N = WGS84_A / Math.sqrt(1 - (2 * WGS84_F - WGS84_F ** 2) * Math.sin(0.75) ** 2);
  const dist = Math.hypot((b.lon - a.lon) * N * Math.cos(0.75), (b.lat - a.lat) * 6_370_000);
  expect(Math.abs(dist - flown)).toBeLessThan(15);
  expect(Math.abs(b.h - 500)).toBeLessThan(12);
});

test("the same sticks make the same flight, whatever the frames", () => {
  const run = (hz: number) => {
    const G = new HeliFlight({ lat: 0.75, lon: 0.1, heading: 0.5 }, () => 100);
    for (let k = 0; k < 12 * hz; k++) G.advance(1 / hz, { ...LET_GO, climb: k < 5 * hz ? 1 : 0, pitch: k > 7 * hz ? -0.6 : 0 });
    return [...G.state.p];
  };
  const a = run(60),
    b = run(24);
  expect(run(60)).toEqual(a);
  expect(Math.hypot(...a.map((x, k) => x - b[k]!))).toBeLessThan(1);
});

test("no way of flying, no stick held anywhere, gives a figure that is not a number", () => {
  for (const mode of AFCS_MODES)
    for (const u of [
      { climb: 1, lever: 1 },
      { roll: 1, pitch: -1, lever: 0.5 },
      { yaw: -1, pitch: 1, lever: 0 },
    ]) {
      F.placeAir({ lat: 0.75, lon: 0.1, heading: 0.5, h: 1500 }, 20);
      F.afcs.mode = mode;
      fly(12, u);
      for (const x of [...F.state.p, ...F.state.v, ...F.state.q, ...F.state.w, F.out!.nr]) expect(Number.isFinite(x)).toBe(true);
    }
});

describe("its pose", () => {
  const at = { turn: 1, fan: 0, omega: 0, fanOmega: 0, b0: 0.05, bx: 0.02, by: -0.01, collective: 0.15, fore: 0.05, left: 0.02, pedal: 0 };
  test("stopped, its blades droop; turning, they cone up and lean with the disc", () => {
    const rest = restHeli().props as Record<string, number>;
    for (let k = 0; k < H145_MAIN.blades; k++) expect(rest[`h145/flap-${k}`]).toBeCloseTo(-0.035 * D, 5);
    const P = heliPose({ ...at, omega: H145_MAIN.omega }).props as Record<string, number>;
    const flaps = Array.from({ length: 5 }, (_, k) => P[`h145/flap-${k}`]!);
    expect(flaps.reduce((a, b) => a + b, 0) / 5).toBeCloseTo(0.05 * D, 5);
    expect(Math.max(...flaps) - Math.min(...flaps)).toBeGreaterThan(1.5);
  });
  test("its blur is drawn when an image cannot hold the turn: not stopped, not in a film's frozen time", () => {
    expect(heliPose({ ...at, omega: 40, fanOmega: 370 }).smear.every((x) => x > 0)).toBe(true);
    expect(heliPose({ ...at, omega: 40, fanOmega: 370 }, 0).smear).toEqual([0, 0]);
    expect(restHeli().props["h145/disc"]).toBe(0);
  });
});

import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { type HeliLead, heliSlot, type HeliWing, WING, wingAt, wingSet } from "../src/controller/heliform";
import { newGo } from "../src/heli/nav";
import { heliApi } from "../src/heli/api";
import { ourGroundPose } from "../src/game/place";
import type { Vec3 } from "../src/math/vec3";
import { geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { setGroundRelief } from "../src/system/our-surface";
import { flight, resetFlights } from "./helpers/flight";

// A helicopter in formation on another craft (controller/heliform.ts), flown by its own flight and its own control system: joined from two
// kilometres off, held in a cruise, a turn, a climb, down to a hover; its leader lost, or far too fast: let go, in flight.
type W = HeliWing["at"];
const AT = { lat: 34.905, lon: -117.884 };
const GROUND = 700;
const D = Math.PI / 180;
/** a leader flown by hand: his speed [m/s], his turn [rad/s], his climb [m/s], as told */
class Lead {
  lat = AT.lat * D;
  lon = AT.lon * D;
  h = GROUND + 250;
  way = 0;
  speed = 0;
  turn = 0;
  climb = 0;
  gone = false;
  step(dt: number) {
    this.way += this.turn * dt;
    this.lat += (this.speed * Math.cos(this.way) * dt) / 6_360_000;
    this.lon += (this.speed * Math.sin(this.way) * dt) / (6_378_000 * Math.cos(this.lat));
    this.h += this.climb * dt;
  }
  now = (): HeliLead | null => {
    if (this.gone) return null;
    const p = geodeticToCart(WGS84_A, WGS84_F, this.lat, this.lon, this.h) as Vec3;
    const [s, c] = [Math.sin(this.lat), Math.cos(this.lat)];
    const [so, co] = [Math.sin(this.lon), Math.cos(this.lon)];
    const of = (e: number, n: number, u: number): Vec3 => [
      -so * e - s * co * n + c * co * u,
      co * e - s * so * n + c * so * u,
      c * n + s * u,
    ];
    const [e, n] = [Math.sin(this.way), Math.cos(this.way)];
    return { p, v: of(e * this.speed, n * this.speed, this.climb), fwd: of(e, n, 0) };
  };
}
function begin(kind: "h145" | "ec130", back = 2000) {
  const g = ourGroundPose("earth", AT.lat, AT.lon, 0);
  const run = flight({ ...g, landed: g.landed }, false, "f35");
  run.c.onJetStart = () => {};
  const api = heliApi(run.c);
  run.fly(0.1);
  expect(api.fly(kind)).toBeNull();
  expect(api.air({ lat: AT.lat - back / 111_000, lon: AT.lon, h: GROUND + 150, hdg: 0, speed: 30 })).toBeNull();
  const L = new Lead();
  const W = { slot: 3, pos: 2, at: heliSlot(2, 24), lead: L.now };
  const join = () => run.c.heliGo([{ lat: 0, lon: 0, name: "Ana", wing: { ...W, begun: false } }]);
  join();
  /** flown so long; the farthest off its place, over the last `last` seconds [m] */
  const fly = (s: number, last = s) => {
    let far = 0;
    for (let k = 0; k < s * 30; k++) {
      L.step(1 / 30);
      run.fly(1 / 30);
      const F = run.c.flownHeli()!;
      const now = L.now();
      if (now && k >= (s - last) * 30) {
        const N = wingAt(F, W, now);
        far = Math.max(far, Math.hypot(N.east, N.north, N.height - F.state.p[2]!));
      }
    }
    return far;
  };
  return { run, api, L, fly, join, on: () => !!run.c.heliRun?.go };
}

describe("the place and the way to it", () => {
  test("each place its own: right, left, further right, in trail; a rotor clear of the leader and of each other", () => {
    const [two, three, four] = [2, 3, 4].map((p) => heliSlot(p, 24)) as [W, W, W];
    const [tail, tail2] = [heliSlot(0, 24, 1), heliSlot(0, 24, 2)];
    expect([two.right, three.right, four.right, tail.right]).toEqual([24, -24, 48, 0]);
    const all = [{ right: 0, back: 0, up: 0 }, two, three, four, tail, tail2];
    for (const [i, a] of all.entries())
      for (const b of all.slice(i + 1)) expect(Math.hypot(a.right - b.right, a.back - b.back)).toBeGreaterThanOrEqual(24);
    expect(all.slice(1).every((a) => a.back > 0 && a.up > 0)).toBe(true);
  });
  test("asked: his velocity and the closing together, its own fastest at the most — behind him, ahead, across; never there for good", () => {
    const toward = (e: number, n: number, v: [number, number, number]) => {
      const F = { ref: new Float64Array(v), follow: null } as unknown as Parameters<typeof wingSet>[0];
      const G = newGo({ phase: "over", speed: 1 });
      wingSet(F, G, { east: e, north: n, height: 200, v, way: 0 }, 50, true, 1);
      const d = Math.hypot(e, n);
      return { G, all: Math.hypot(v[0] + (G.speed * e) / d, v[1] + (G.speed * n) / d) };
    };
    for (const [e, n] of [
      [0, 2000],
      [0, -2000],
      [2000, 0],
      [-1500, 900],
    ] as const) {
      const { G, all } = toward(e, n, [0, 45, 0]);
      expect(all).toBeCloseTo(WING.self, 6);
      expect(G.phase).toBe("slow");
      expect(G.hover).toBe(150);
    }
    // (he goes as fast as it can: a little closing left)
    expect(toward(0, 2000, [0, 66, 0]).G.speed).toBeCloseTo(6, 6);
    const F = { ref: new Float64Array(3), follow: null } as unknown as Parameters<typeof wingSet>[0];
    for (const phase of ["climb", "cruise"] as const) {
      const G = newGo({ phase });
      wingSet(F, G, { east: 0, north: 900, height: 200, v: [0, 0, 0], way: 0 }, 50, true, 0.03);
      expect(G.phase).toBe(phase);
    }
  });
});

describe("a helicopter in formation", () => {
  beforeEach(() => {
    resetFlights();
    setGroundRelief("earth", () => GROUND);
  });
  afterEach(() => {
    setGroundRelief("earth", null);
    resetFlights();
  });
  for (const kind of ["h145", "ec130"] as const)
    test(`${kind}: joined, held in a cruise, a turn, a climb, a hover`, () => {
      const w = begin(kind);
      w.L.speed = 45;
      const seen: Record<string, number> = {};
      seen.join = w.fly(240, 5);
      seen.cruise = w.fly(40);
      w.L.turn = 2 * D;
      seen.turn = w.fly(60);
      w.L.turn = 0;
      w.L.climb = 4;
      seen.climb = w.fly(30, 20);
      w.L.climb = 0;
      for (let k = 0; k < 30; k++) {
        w.L.speed -= 1.5;
        w.fly(1);
      }
      seen.hover = w.fly(40, 10);
      console.log(kind, JSON.stringify(seen));
      expect(w.on()).toBe(true);
      expect(w.api.state()!.lost).toBeNull();
      expect(seen.join).toBeLessThan(12);
      expect(seen.cruise).toBeLessThan(8);
      expect(seen.turn).toBeLessThan(20);
      expect(seen.climb).toBeLessThan(12);
      expect(seen.hover).toBeLessThan(5);
    }, 60_000);
  test("begun beside him, at his speed: no braking first, its place taken from there", () => {
    const w = begin("ec130", 30);
    w.L.h = GROUND + 150;
    w.L.speed = 40;
    w.api.air({ lat: AT.lat, lon: AT.lon + 0.00022, h: GROUND + 150, hdg: 0, speed: 40 });
    w.join();
    const seen = [w.fly(30), w.fly(20)];
    console.log(`beside him: ${seen.map((x) => x.toFixed(1))} m off its place at most`);
    expect(seen[0]).toBeLessThan(35);
    expect(seen[1]).toBeLessThan(4);
  }, 60_000);
  test("its leader lost: let go, flying on; the hand on the stick lets go too", () => {
    const w = begin("h145", 200);
    w.L.speed = 40;
    w.fly(60);
    w.L.gone = true;
    w.fly(1);
    expect(w.on()).toBe(false);
    expect(w.run.msgs.join("|")).toContain("Ana lost");
    w.fly(5);
    expect(w.api.state()!.lost).toBeNull();
    const v = begin("h145", 200);
    v.L.speed = 30;
    v.fly(20);
    expect(v.on()).toBe(true);
    v.run.c.codes.add("KeyW");
    v.fly(1);
    expect(v.on()).toBe(false);
  }, 60_000);
  test("too fast a leader: left behind, said, flying on", () => {
    const w = begin("h145", 3000);
    w.L.speed = 200;
    w.fly(100);
    expect(w.on()).toBe(false);
    expect(w.run.msgs.join("|")).toContain("left it behind");
    expect(w.api.state()!.lost).toBeNull();
  }, 60_000);
});

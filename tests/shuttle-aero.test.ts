// The Space Shuttle's aerodynamics (src/shuttle/aero.ts) against NASA's wind-tunnel listings at their own points, and the orbiter's published
// figures — its glide ratio about 1 at 40° of incidence and Mach 25, 2 at Mach 2.5, 4.5 to 5 subsonic —, its trim, its authority; then its
// surfaces and its drag chute through a flight (src/shuttle/flight.ts).
import { describe, expect, test } from "bun:test";
import { type Air, airAt, type V3 } from "../src/aero";

import { restSurfaces, shuttleAuthority, shuttleForces } from "../src/shuttle/aero";
import { CHUTE, ShuttleFlight } from "../src/shuttle/flight";
import { BODY_FLAP, ELEVON } from "../src/shuttle/pose";

const EARTH_AIR = { rho0: 1.225, H: 8500, model: "us76" as const };
const D = Math.PI / 180;
const at = (hKm: number, mach: number, alphaDeg: number): { v: V3; air: Air } => {
  const air = airAt(EARTH_AIR, hKm * 1e3);
  const V = mach * air.a;
  return { v: [0, -V * Math.sin(alphaDeg * D), V * Math.cos(alphaDeg * D)], air };
};
const fly = (hKm: number, mach: number, alphaDeg: number, s = {}, w: V3 = [0, 0, 0], agl?: number) => {
  const { v, air } = at(hKm, mach, alphaDeg);
  return shuttleForces(v, air, w, { ...restSurfaces(), ...s }, agl);
};
const ld = (o: { L: number; D: number }) => o.L / o.D;

describe("the Shuttle's aerodynamics", () => {
  test("NASA's measured points read back: the craft bare, its elevons, its body flap, its speed brake", () => {
    // (Mach, incidence, elevons, body flap, speed brake [°], then CL and CD as listed: OA25 pages 555, 537, 567, 551, OA53B 611, 598, OA77 693, 583)
    const SB = 24.92 / 87.2;
    for (const [m, a, elevon, bf, brake, cl, cd] of [
      [0.35, 10.223, 0, 0, SB, 0.41293, 0.09822],
      [0.35, 10.125, -10, -20.7, SB, 0.14794, 0.07147],
      [0.35, 10.212, 0, 0, 54.92 / 87.2, 0.39095, 0.11811],
      [0.98, 8.905, 15, 10.3, SB, 0.73564, 0.2742],
      [1.6, 15.82, 0, 0, 55 / 87.2, 0.6466, 0.3149],
      [2, 15.75, 15, -11.7, 55 / 87.2, 0.5923, 0.3071],
      [10, 39, 0, 0, 0, 0.9177, 0.8216],
      [8, 35, -20, -11.7, 0, 0.7436, 0.5913],
    ] as const) {
      const o = fly(20, m, a, { elevon, bodyFlap: bf * D, brake });
      const qS = o.q * 249.91;
      expect(Math.abs(o.L / qS - cl)).toBeLessThan(0.02);
      expect(Math.abs(o.D / qS - cd)).toBeLessThan(0.012);
    }
  });
  test("its glide ratio: 1 at Mach 25 and 40°, 2 at Mach 2.5, 4.5 to 6 subsonic at its best", () => {
    expect(ld(fly(75, 25, 40))).toBeWithin(0.9, 1.1);
    expect(ld(fly(25, 2.5, 15))).toBeWithin(1.8, 2.3);
    const best = Math.max(...[8, 10, 12, 14].map((a) => ld(fly(3, 0.45, a, { bodyFlap: 0 }))));
    expect(best).toBeWithin(4.4, 6);
  });
  test("the speed brake and the gear cost it drag; the ground near lifts it", () => {
    const clean = fly(1, 0.45, 8, { bodyFlap: 0 });
    expect(fly(1, 0.45, 8, { bodyFlap: 0, brake: 1 }).D / clean.D).toBeWithin(1.4, 2);
    expect(fly(1, 0.45, 8, { bodyFlap: 0, gear: 1 }).D / clean.D).toBeWithin(1.1, 1.4);
    expect(fly(0, 0.3, 10, { bodyFlap: 0 }, [0, 0, 0], 3).L / fly(0, 0.3, 10, { bodyFlap: 0 }).L).toBeWithin(1.05, 1.3);
  });
  test("trimmed from Mach 25 to the flare: no pitching moment, the elevons within their travel", () => {
    for (const [h, m, a] of [
      [75, 25, 40],
      [50, 10, 35],
      [25, 2.5, 12],
      [10, 0.8, 8],
      [0, 0.3, 11],
    ] as const) {
      const o = fly(h, m, a);
      expect(Math.abs(o.M[0]) / (o.q * 250 * 12)).toBeLessThan(1e-3);
      expect(o.trim!.elevon).toBeWithin(ELEVON.up, ELEVON.down);
      expect(o.trim!.flap).toBeWithin(BODY_FLAP.up - 1e-9, BODY_FLAP.down + 1e-9);
    }
  });
  test("its damping against its turn; a sideslip pushes it back sideways", () => {
    const { v, air } = at(5, 0.6, 8);
    // (the ship's x: its nose up turns about −x — right-handed —; the moments against)
    expect(shuttleForces(v, air, [0.1, 0, 0], restSurfaces(), undefined).M[0]).toBeLessThan(fly(5, 0.6, 8).M[0] - 1e4);
    expect(shuttleForces(v, air, [0, 0, 0.2], restSurfaces(), undefined).M[2]).toBeLessThan(-1e4);
    const slip = shuttleForces([v[0] + 15, v[1], v[2]], air, [0, 0, 0], restSurfaces(), undefined);
    expect(slip.F[0]).toBeLessThan(-1e3);
  });
  test("its authority: roll and pitch down to the flare, the rudder nothing above Mach 3.5", () => {
    const I: V3 = [9.3e6, 9.5e6, 1.22e6];
    const low = at(0, 0.3, 10),
      high = at(35, 5, 25);
    const a = shuttleAuthority(low.v, low.air, I, restSurfaces());
    expect(a[0]).toBeGreaterThan(0.1);
    expect(a[2]).toBeGreaterThan(0.2);
    expect(a[1]).toBeGreaterThan(0.05);
    expect(shuttleAuthority(high.v, high.air, I, restSurfaces())[1]).toBe(0);
  });
});

describe("its surfaces and its chute", () => {
  const roll = { dt: 1 / 30, brake: 1, gear: true, mains: true, three: true };
  test("the chute: refused in the air and too fast; fired, reefed, opened, let go at 60 kt", () => {
    const f = new ShuttleFlight();
    expect(f.deploy(false, 90)).toBe(false);
    expect(f.deploy(true, 130)).toBe(false);
    expect(f.canopy).toBe(0);
    expect(f.deploy(true, 98)).toBe(true);
    expect(f.deploy(true, 98)).toBe(false);
    const seen: string[] = [];
    let speed = 98;
    let most = 0;
    for (let i = 0; i < 30 * 60 && f.chute !== "gone"; i++) {
      const o = f.step({ ...roll, speed });
      if (seen.at(-1) !== f.chute) seen.push(f.chute);
      most = Math.max(most, o.shuttle.chute);
      if (f.chute === "reefed") expect(o.shuttle.chute).toBeLessThanOrEqual(CHUTE.reef);
      speed -= 2.5 / 30;
    }
    expect(seen).toEqual(["mortar", "reefed", "full", "gone"]);
    expect(most).toBe(1);
    expect(speed).toBeWithin(CHUTE.vGo - 1, CHUTE.vGo + 0.1);
    expect(f.canopy).toBe(0);
    expect(f.jettison()).toBe(false);
  });
  test("open, it brakes: 0.15 to 0.6 g at 90 m/s", () => {
    const g = (fly(0, 0.265, 0, { chute: 1 }).D - fly(0, 0.265, 0).D) / 98.5e3 / 9.81;
    expect(g).toBeWithin(0.15, 0.6);
  });
  test("the speed brake takes its actuator's 8 s; the body flap trails under Mach 0.9, trims above", () => {
    const f = new ShuttleFlight();
    const fast = at(25, 2.5, 12),
      slow = at(3, 0.5, 8);
    f.step({ ...roll, mains: false, three: false, speed: 700, brake: 0, ...fast });
    expect(Math.abs(f.flap!)).toBeGreaterThan(0.02);
    for (let i = 0; i < 30 * 30; i++) f.step({ ...roll, mains: false, three: false, speed: 160, ...slow });
    expect(f.flap).toBeCloseTo(0, 6);
    const b = new ShuttleFlight();
    for (let i = 0; i < 30 * 4; i++) b.step({ ...roll, speed: 60 });
    expect(b.brake).toBeCloseTo(0.5, 1);
  });
});

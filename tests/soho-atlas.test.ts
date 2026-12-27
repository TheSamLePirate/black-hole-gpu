// SOHO's launch (src/soho/atlas.ts, scripts/soho/ascent.ts, src/system/soho-launch.ts): the Atlas IIAS against the maker's guide, the flight
// against the telemetry read aloud on NASA's film of it, its pad, and no leap from the pad to the orbit nor where a piece is let go.
import { beforeAll, describe, expect, test } from "bun:test";
import { cross as crossOf, fly, solve, type Start, type Steering, unit as unitOf } from "../scripts/soho/ascent";
import { cross, dot, len, sub, unit } from "../src/math/vec3";
import type { Vec3 } from "../src/physics";
import { CASTOR, castor, ENGINES, LIFTOFF_MASS, MASS, PAD_36B, SEQUENCE, STATION, stationX, thrustOf } from "../src/soho/atlas";
import { cartToGeodetic, geodeticToCart, WGS84_A, WGS84_F } from "../src/system/ellipsoid";
import { addEphemeris } from "../src/system/de440";
import { geoidDeg, setGeoid } from "../src/system/geoid-grid";
import { loadHeights } from "../src/system/heights-file";
import { addSohoOrbit, sceneOf, SOHO_T, sohoAxes, sohoCraft, sohoOrbit, sohoTrack } from "../src/system/soho";
import { addSohoAscent, dropAt, engineLevels, launchEvents, LAUNCH_MS, PIECES, pieceState, rocketState } from "../src/system/soho-launch";
import { bodyAxes, M_METRES, M_SECONDS, solarBody, solarState } from "../src/system/solar";

const root = new URL("..", import.meta.url).pathname;
const read = (p: string) => Bun.file(`${root}${p}`).arrayBuffer();
const MILE = 1609.344;
const MPH = 0.44704;
const at = (s: number) => sceneOf(LAUNCH_MS + s * 1e3);
/** a home-frame point on the Earth's axes [m] */
const earthly = (X: Vec3, t: number): Vec3 => {
  const A = bodyAxes(solarBody("earth")!, t);
  const d = sub(X, solarState("earth", t).pos);
  return [dot(d, A[0]) * M_METRES, dot(d, A[1]) * M_METRES, dot(d, A[2]) * M_METRES];
};

beforeAll(async () => {
  addEphemeris(await read("assets/ephemeris/de440.bin"));
  setGeoid(await loadHeights("", async () => new Response(await read("assets/earth/geoid-egm2008-15.bin"))));
  addSohoOrbit(await read("assets/soho/orbit.bin"));
  addSohoAscent(await read("assets/soho/ascent.bin"));
});

describe("the Atlas IIAS", () => {
  test("it weighs what NASA says, and leaves the ground at 1.3 g", () => {
    expect(Math.abs(LIFTOFF_MASS - 236_268)).toBeLessThan(500);
    const push = thrustOf("booster", 101_325) + thrustOf("sustainer", 101_325) + 2 * castor(1) * thrustOf("castor", 101_325);
    expect(push / LIFTOFF_MASS / 9.80665).toBeGreaterThan(1.25);
    expect(push / LIFTOFF_MASS / 9.80665).toBeLessThan(1.35);
  });
  test("a Castor burns its propellant, no more, in the time it is lit", () => {
    let s = 0;
    for (let t = 0; t < 60; t += 0.01) s += castor(t) * 0.01;
    expect(Math.abs(s * ENGINES.castor.flow - MASS.srbPropellant)).toBeLessThan(200);
    expect(castor(0)).toBe(0);
    expect(castor(CASTOR.burn + CASTOR.tail)).toBe(0);
  });
  test("it stands 47 m high", () => {
    expect(STATION.nose).toBeGreaterThan(46.5);
    expect(STATION.nose).toBeLessThan(47.5);
  });
  test("the guide's typical flight comes out: its heights, speeds, accelerations and wind (AMPG fig. 2-22)", () => {
    const la = (28.468 * Math.PI) / 180;
    const up: Vec3 = [Math.cos(la), 0, Math.sin(la)];
    const S: Start = { r: geodeticToCart(WGS84_A, WGS84_F, la, 0, 0) as Vec3, pole: [0, 0, 1], up, sea: 9 };
    const gc = unitOf(S.r);
    const n = unitOf(crossOf(gc, [0, 1, 0]));
    const h = crossOf(n, gc);
    const R = 6378137 + 178e3;
    const V = Math.sqrt(398600.4355e9 / R);
    const G: Steering = { kick: 0.145, turn: 0, a: 0.6, b: -0.15, c: 0, d: 0, burn: 300 };
    const { f, off } = solve(
      S,
      (t) => {
        const a = (V / R) * t;
        return {
          r: [0, 1, 2].map((i) => R * (gc[i]! * Math.cos(a) + h[i]! * Math.sin(a))) as Vec3,
          v: [0, 1, 2].map((i) => V * (h[i]! * Math.cos(a) - gc[i]! * Math.sin(a))) as Vec3,
        };
      },
      G,
      { payload: 3630, castor34: 57.5, drop12: 88.1, drop34: 114.1 },
    );
    expect(Math.hypot(...off)).toBeLessThan(0.1);
    // (its cut-off at 5.2 g, at 167.9 s in the guide's table; its Centaur lit at 290.4, cut at 567.5)
    expect(Math.abs(f.events.beco - 167.9)).toBeLessThan(4);
    expect(Math.abs(f.events.mes1 - 290.4)).toBeLessThan(15);
    expect(Math.abs(f.events.meco1 - 567.5)).toBeLessThan(35);
    // (read on the figure: ± 3 km, ± 0.1 km/s)
    for (const [t, km, kms] of [
      [100, 26, 0.9],
      [165, 74, 2.95],
      [200, 101, 3.25],
      [250, 138, 3.75],
      [300, 162, 4.1],
      [400, 179, 4.95],
    ] as const) {
      const k = f.knots.find((q) => q.t >= t)!;
      expect(Math.abs(k.h / 1e3 - km), `${t} s: ${(k.h / 1e3).toFixed(1)} km`).toBeLessThan(7);
      expect(Math.abs(k.speed / 1e3 - kms), `${t} s: ${(k.speed / 1e3).toFixed(2)} km/s`).toBeLessThan(0.22);
    }
    const top = f.knots.reduce((a, b) => (b.q > a.q ? b : a));
    expect(Math.abs(top.q - 36e3)).toBeLessThan(4e3);
    expect(Math.abs(top.t - 78)).toBeLessThan(8);
    expect(Math.max(...f.knots.map((k) => k.g))).toBeCloseTo(5.2, 1);
  });
  test("a positive witness: too steep a start does not give the guide's flight", () => {
    const la = (28.468 * Math.PI) / 180;
    const S: Start = {
      r: geodeticToCart(WGS84_A, WGS84_F, la, 0, 0) as Vec3,
      pole: [0, 0, 1],
      up: [Math.cos(la), 0, Math.sin(la)],
      sea: 9,
    };
    const f = fly(
      S,
      unitOf(crossOf(unitOf(S.r), [0, 1, 0])),
      { kick: 0.08, turn: 0, a: 0, b: 0, c: 0, d: 0, burn: 1 },
      { upTo: "package" },
    );
    expect(f.knots.find((k) => k.t >= 165)!.h / 1e3).toBeGreaterThan(90);
  });
});

describe("AC-121's own flight", () => {
  test("what the telemetry's reader said on NASA's film", () => {
    // « Nine miles in altitude, five miles downrange. Velocity 1,249 miles per hour »: read about T + 81 s, said six seconds later
    const a = rocketState(at(81))!;
    expect(a.h / MILE).toBeCloseTo(9.2, 0);
    expect(Math.abs(a.speed / MPH - 1249)).toBeLessThan(40);
    // « 22 miles in altitude, 22 miles downrange », the second solids burnt out
    const pad = earthly(rocketState(at(0))!.X, at(0));
    const q = earthly(rocketState(at(118))!.X, at(118));
    const arc = Math.acos(dot(unit(pad), unit(q))) * 6373e3;
    expect(Math.abs(arc / MILE - 22)).toBeLessThan(1.5);
    expect(Math.abs(rocketState(at(118))!.h / MILE - 22)).toBeLessThan(1.5);
    // « altitude one mile. 275 miles per hour »
    const b = rocketState(at(31))!;
    expect(Math.abs(b.speed / MPH - 275)).toBeLessThan(25);
    expect(Math.abs(b.h / MILE - 1)).toBeLessThan(0.25);
  });
  test("some ten minutes of ascent, its Centaur left with what its second burn takes", () => {
    const e = launchEvents()!;
    expect(e.meco1 / 60).toBeGreaterThan(9.2);
    expect(e.meco1 / 60).toBeLessThan(10.5);
    // (the orbit's builder undoes the second burn to 9.5 t)
    expect(Math.abs(rocketState(at(e.meco1 - 0.01))!.mass - 9520)).toBeLessThan(400);
    expect(e.beco).toBeLessThan(e.package);
    expect(e.package).toBeLessThan(e.fairing);
    expect(e.fairing).toBeLessThan(e.seco);
    expect(Math.abs(LAUNCH_MS + e.meco1 * 1e3 - SOHO_T.meco1)).toBeLessThan(1);
  });
  test("standing on pad 36B, upright, its umbilicals to its tower, until it leaves", () => {
    for (const s of [-3600, -10, 0]) {
      const r = rocketState(at(s))!;
      const g = cartToGeodetic(WGS84_A, WGS84_F, earthly(r.X, at(s)));
      expect((g.lat * 180) / Math.PI).toBeCloseTo(PAD_36B.lat, 6);
      expect((g.lon * 180) / Math.PI).toBeCloseTo(PAD_36B.lon, 6);
      const base = g.h + stationX(0) - geoidDeg(PAD_36B.lat, PAD_36B.lon);
      expect(base).toBeCloseTo(PAD_36B.base, 2);
      const A = bodyAxes(solarBody("earth")!, at(s));
      const n = [g.lat, g.lon] as const;
      const up: Vec3 = [Math.cos(n[0]) * Math.cos(n[1]), Math.cos(n[0]) * Math.sin(n[1]), Math.sin(n[0])];
      const own = (v: Vec3): Vec3 => [dot(v, A[0]), dot(v, A[1]), dot(v, A[2])];
      expect(dot(own(r.axes[0]), up)).toBeGreaterThan(0.999999);
      const north: Vec3 = [-Math.sin(n[0]) * Math.cos(n[1]), -Math.sin(n[0]) * Math.sin(n[1]), Math.cos(n[0])];
      const east = cross(north, up);
      const z = own(r.axes[2]);
      expect(((Math.atan2(dot(z, east), dot(z, north)) * 180) / Math.PI + 360) % 360).toBeCloseTo(208, 1);
    }
    expect(rocketState(at(-4 * 3600))).toBeNull();
  });
  test("no leap: its place and its speed agree all along, and the orbit goes on from its last instant", () => {
    const from = (t: number) => sub(sohoOrbit(t)!.X, solarState("earth", t).pos);
    const vel = (t: number) => sub(sohoOrbit(t)!.V, solarState("earth", t).vel);
    const h = 0.05;
    let worst = 0;
    for (let s = 0.2; s < 700; s += 0.37) {
      const [a, b] = [at(s - h), at(s + h)];
      const v = (len(sub(from(b), from(a))) * M_METRES) / ((b - a) * M_SECONDS);
      const w = (len(vel(at(s))) * M_METRES) / M_SECONDS;
      worst = Math.max(worst, Math.abs(v - w));
    }
    expect(worst).toBeLessThan(3);
    const e = launchEvents()!.meco1;
    const [a, b] = [at(e - 0.02), at(e + 0.02)];
    const step = (len(sub(from(b), from(a))) * M_METRES) / ((b - a) * M_SECONDS);
    expect(Math.abs(step - (len(vel(b)) * M_METRES) / M_SECONDS)).toBeLessThan(20);
    // (its nose neither)
    for (let s = 1; s < 900; s += 0.5) {
      const A = [at(s), at(s + 0.5)].map((t) => {
        const o = sohoOrbit(t)!;
        return sohoAxes(o.X, o.V, t);
      });
      for (const k of [0, 2]) expect(dot(A[0]![k]!, A[1]![k]!), `axis ${k} at ${s} s`).toBeGreaterThan(Math.cos(0.2));
    }
  });
  test("its engines as the film shows them", () => {
    expect(engineLevels(-5)).toMatchObject({ booster: 0, sustainer: 0, castors: [0, 0, 0, 0], centaur: 0 });
    const a = engineLevels(20);
    expect(a.booster).toBe(1);
    expect(a.castors[0]).toBeGreaterThan(0.9);
    expect(a.castors[1]).toBe(0);
    // dark between the pairs, the second lit at 61.6 s
    expect(Math.max(...engineLevels(60).castors)).toBe(0);
    expect(engineLevels(63).castors[1]).toBeGreaterThan(0.9);
    expect(engineLevels(180)).toMatchObject({ booster: 0, sustainer: 1 });
    expect(engineLevels(400)).toMatchObject({ sustainer: 0, centaur: 1 });
  });
  test("each piece leaves from where it was, then falls behind", () => {
    for (const p of PIECES) {
      const t0 = dropAt(p);
      expect(pieceState(p, at(t0 - 0.05))).toBeNull();
      const a = pieceState(p, at(t0 + 0.001))!;
      const r = rocketState(at(t0 + 0.001))!;
      expect(len(sub(a.X, r.X)) * M_METRES, p).toBeLessThan(0.1);
      expect(dot(a.axes[0], r.axes[0])).toBeGreaterThan(0.9999);
      const b = pieceState(p, at(t0 + 8))!;
      const q = rocketState(at(t0 + 8))!;
      expect(dot(sub(b.X, q.X), q.axes[0]) * M_METRES, p).toBeLessThan(-5);
      expect(pieceState(p, at(t0 + 61))).toBeNull();
    }
    expect(SEQUENCE.drop12).toBeLessThan(SEQUENCE.drop34);
  });
  test("near it, the game's own fall does not carry the rocket away from its flight", () => {
    const t = at(100);
    const o = sohoOrbit(t)!;
    sohoTrack.state(t, o.X);
    const later = sohoTrack.state(at(110), sohoOrbit(at(110))!.X)!;
    expect(len(sub(later.X, sohoOrbit(at(110))!.X)) * M_METRES).toBeLessThan(0.01);
    expect(sohoCraft(o.X, sohoAxes(o.X, o.V, t), t).mode).toBe("attached");
  });
});

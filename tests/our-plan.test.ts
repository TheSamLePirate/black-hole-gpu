import { expect, test } from "bun:test";
import type { Vec3 } from "../src/physics";
import { ourOrbitPose } from "../src/game/place";
import { earthStart } from "../src/system/our-side";
import { predictOurs } from "../src/system/our-predict";
import { bPlane, keplerProp, lambert, planOurOrbit, planOurTransfer, refineOurNode, returnPerigee } from "../src/system/our-plan";
import { M_METRES, M_SECONDS, solarBody, solarState } from "../src/system/solar";

// Flight planning in our universe: two-body tools, then transfers aimed with the n-body predictor —
// an orbit change, the Artemis II free return round the Moon, the way back from the Moon.

const C = 299792458;
const KM = 1e3 / M_METRES;
const DAY = 86400 / M_SECONDS;
const accel = (2 * 9.80665) / ((C * C) / M_METRES); // the Ranger's Crew engine at 2 g
const o = { lead: 60 / M_SECONDS, mouthR: 0.05, accel };

test("Kepler's and Lambert's problems agree (an orbit and back)", () => {
  const mu = solarBody("earth")!.mass;
  const r0: Vec3 = [7000 * KM, 0, 0];
  const v0: Vec3 = [0, Math.sqrt(mu / r0[0]) * 1.2, 0.1 * Math.sqrt(mu / r0[0])];
  const dt = 3600 / M_SECONDS; // (a quarter turn: not the 180° where Lambert is degenerate)
  const k = keplerProp(mu, r0, v0, dt);
  const L = lambert(mu, r0, k.r, dt, [0, 0, 1])!;
  expect(Math.hypot(...L.v1.map((x, i) => x - v0[i]!)) * C).toBeLessThan(1e-3);
  expect(Math.hypot(...L.v2.map((x, i) => x - k.v[i]!)) * C).toBeLessThan(1e-3);
  // (energy kept by the propagation)
  const e0 = (v0[0] ** 2 + v0[1] ** 2 + v0[2] ** 2) / 2 - mu / 7000 / KM;
  const e1 = Math.hypot(...k.v) ** 2 / 2 - mu / Math.hypot(...k.r);
  expect(Math.abs(e1 - e0) / Math.abs(e0)).toBeLessThan(1e-10);
});

test("a Hohmann transfer from 400 to 1 000 km: the textbook burns, its far apsis at 1 000 km on the path flown", () => {
  const t0 = 109.6;
  const s = earthStart(t0, 400, true);
  const p = planOurOrbit(s.X, s.vel, t0, 1000e3, { ...o, accel: 0 });
  if ("error" in p) throw new Error(p.error);
  const mu = solarBody("earth")!.mass,
    R = solarBody("earth")!.radius;
  const r1 = R + 400 * KM,
    r2 = R + 1000 * KM,
    a = (r1 + r2) / 2;
  const dv1 = Math.sqrt(mu * (2 / r1 - 1 / a)) - Math.sqrt(mu / r1);
  const dv2 = Math.sqrt(mu / r2) - Math.sqrt(mu * (2 / r2 - 1 / a));
  // (within a few m/s of two bodies' — the oblateness's share)
  expect(Math.abs(Math.hypot(...p.nodes[0]!.dv) - dv1) * C).toBeLessThan(8);
  expect(Math.abs(p.nodes[1]!.dv[0] - dv2) * C).toBeLessThan(8);
  expect(p.nodes[1]!.then).toBe("circularize");
  // the departure aimed on the predicted path: its far apsis 1 000 km up (two bodies' fell ~15 km
  // short), the second burn there
  const path = predictOurs(s.X, s.vel, t0, [p.nodes[0]!], { tMax: p.nodes[1]!.t - t0 + 600 / M_SECONDS, maxSteps: 20000, mouthR: 0.05 });
  let far = 0,
    tFar = 0;
  for (let i = 0; i < path.pts.length; i++) {
    const E = solarState("earth", path.times[i]!);
    const d = Math.hypot(...path.pts[i]!.map((x, k) => x - E.pos[k]!));
    if (d > far) (far = d), (tFar = path.times[i]!);
  }
  expect(Math.abs((far - r2) * M_METRES)).toBeLessThan(500);
  expect(Math.abs(tFar - p.nodes[1]!.t) * M_SECONDS).toBeLessThan(30);
});

test("a Hohmann's circularization re-aimed after the departure stays at its apsis, not a later turn's", () => {
  // (the transfer orbit comes back to 1 000 km every turn: the re-aim once took the pass nearest that
  // height over its whole look-ahead — three turns on — and the node autopilot flew there, a day late)
  const t0 = 109.6;
  const s = earthStart(t0, 400, true);
  const p = planOurOrbit(s.X, s.vel, t0, 1000e3, { ...o, accel: 0 });
  if ("error" in p) throw new Error(p.error);
  const t1 = p.nodes[0]!.t + 120 / M_SECONDS;
  const path = predictOurs(s.X, s.vel, t0, [p.nodes[0]!], { tMax: t1 - t0 + 1e-3, maxSteps: 20000, mouthR: 0.05 });
  const at = path.pts.length - 1;
  const r = refineOurNode(path.pts[at]!, path.vels[at]!, path.times[at]!, p.mission, p.nodes[1]!, o);
  expect(r).not.toBeNull();
  expect(Math.abs(r!.t - p.nodes[1]!.t) * M_SECONDS).toBeLessThan(60);
  expect(Math.abs(Math.hypot(...r!.dv) - Math.hypot(...p.nodes[1]!.dv)) * C).toBeLessThan(2);
});

test("a Moon transfer's departure re-aimed onto another meeting: the correction aims at that one, the pass at 100 km", () => {
  // (the Artemis scene's own date: the planner's aim rough — 2 163 km for 100 —, the departure's re-aim
  // slid onto the 2.2-day branch; the correction, held to the old meeting, then found no aim and the
  // Ranger met the Moon's ground. The re-aim now says its meeting, the mission takes it up)
  const t0 = 109.6;
  const s = earthStart(t0, 400, true);
  const p = planOurTransfer(s.X, s.vel, t0, { kind: "transfer", target: "moon", arrival: "orbit", altM: 100e3, returnAltM: 0 }, o);
  if ("error" in p) throw new Error(p.error);
  const r = refineOurNode(s.X, s.vel, t0, p.mission, p.nodes[0]!, o)!;
  expect(r.tArrive).toBeDefined();
  const m = { ...p.mission, tEnd: p.mission.tEnd + r.tArrive! - p.mission.tArrive, tArrive: r.tArrive! };
  // (flown to just after the burn, then the correction re-aimed from there)
  const mcc = p.nodes[1]!;
  const after = predictOurs(s.X, s.vel, t0, [{ t: r.t, dv: r.dv }], {
    tMax: r.t - t0 + 600 / M_SECONDS,
    maxSteps: 200000,
    step: 0.02,
    accel,
  });
  const k = after.pts.length - 1;
  const fix = refineOurNode(after.pts[k]!, after.vels[k]!, after.times[k]!, m, mcc, o)!;
  expect(fix).not.toBeNull();
  expect(Math.hypot(...fix.dv) * C).toBeGreaterThan(0.5);
  // (the departure aimed at the height, its side left to the correction: a few m/s — the side asked of the
  // departure, the B-plane's first sample inside the sphere for its hyperbola, it was tens to hundreds)
  expect(Math.hypot(...fix.dv) * C).toBeLessThan(15);
  const path = predictOurs(after.pts[k]!, after.vels[k]!, after.times[k]!, [{ t: fix.t, dv: fix.dv }], {
    tMax: 6 * DAY,
    maxSteps: 200000,
    step: 0.02,
    accel,
  });
  const bp = bPlane(path, "moon")!;
  expect(Math.abs((bp.ca.d - solarBody("moon")!.radius) / KM - 100)).toBeLessThan(15);
}, 480_000);

/** a 400 km orbit about `home` on a date, days after the scenes' own (the guides' scan, 29 Dec 2026) */
const orbitAt = (home: string, days: number, inc: number, raan: number, nu: number) => {
  const t = 109.6 + days * DAY;
  const q = ourOrbitPose({ body: home, altKm: 400, inc, raan, nu }, t);
  return { t, X: q.X, V: q.vel };
};
const goalOf = (target: string) => ({ kind: "transfer" as const, target, arrival: "orbit" as const, altM: 100e3, returnAltM: 0 });

test("a wait of days for the Moon: aimed in the orbit's plane as it will have turned, the pass near the 100 km asked", () => {
  // (the plane of the day it was asked kept: 102 774 km here, 154 403 km in the guides' capture, a 3.9 km/s burn — flown, its correction
  // found nothing either)
  const s = orbitAt("earth", 15.5, 28.5, 335, 200);
  const p = planOurTransfer(s.X, s.V, s.t, goalOf("moon"), o);
  if ("error" in p) throw new Error(p.error);
  const pass = (bPlane(p.path, "moon")!.ca.d - solarBody("moon")!.radius) / KM;
  const wait = (p.nodes[0]!.t - s.t) / DAY;
  console.log(`  the Moon: ${wait.toFixed(1)} days of wait, passes at ${pass.toFixed(0)} km · ${p.note}`);
  expect(wait).toBeGreaterThan(2);
  expect(Math.abs(pass - 100)).toBeLessThan(30);
  expect(Math.hypot(...p.nodes[0]!.dv) * C).toBeLessThan(3200);
}, 240_000);

// The engines' accelerations as the game has them [g]: the Endurance's (0.12 of the crew setting's 2 g, its propellant aboard), at the crew
// setting's 1 g, the Lander's, the Ranger's, the Cinema engine's. (Until 29 Dec 2026 only the Ranger's 2 g was tried: at the Endurance's,
// its twenty-minute burn aimed as an impulse, the plans were refused or cost 5.5, 8.2, 897 732 km/s.)
const ENGINES = { "Endurance, 1 g": 0.115, Endurance: 0.232, Lander: 1.5, Ranger: 2, Cinema: 85 };
const withEngine = (g: number) => ({ ...o, accel: (g * 9.80665) / ((C * C) / M_METRES) });
const placed = (home: string, altKm: number, inc: number, days: number) => {
  const t = 109.6 + days * DAY;
  const q = ourOrbitPose({ body: home, altKm, inc, raan: 335, nu: 200 }, t);
  return { t, X: q.X, V: q.vel };
};
/** each engine a date, a height, an inclination of its own: [g's name, height, inclination, days] */
const MOON_CASES: [keyof typeof ENGINES, number, number, number][] = [
  ["Endurance", 800, 51.6, 0],
  ["Endurance", 800, 51.6, 16],
  ["Endurance", 400, 28.5, 2],
  ["Endurance", 2000, 5, 0],
  ["Endurance, 1 g", 400, 51.6, 11],
  ["Lander", 200, 90, 1],
  ["Ranger", 800, 51.6, 16],
  ["Cinema", 400, 51.6, 7],
];
for (const [name, alt, inc, days] of MOON_CASES)
  test(`to the Moon with every engine: ${name}, ${alt} km at ${inc}°, day ${days}`, () => {
    const s = placed("earth", alt, inc, days);
    const p = planOurTransfer(s.X, s.V, s.t, goalOf("moon"), withEngine(ENGINES[name]));
    if ("error" in p) throw new Error(p.error);
    const pass = (bPlane(p.path, "moon")!.ca.d - solarBody("moon")!.radius) / KM;
    const [P, N, R] = p.nodes[0]!.dv.map((x) => x * C) as Vec3;
    console.log(`  ${name}: ${P.toFixed(0)} / ${N.toFixed(0)} / ${R.toFixed(0)} m/s, passes at ${pass.toFixed(0)} km`);
    expect(Math.abs(pass - 100)).toBeLessThan(30);
    // (along the velocity, as every tangent departure: no plane change, no radial push — 8.12 of the 8.18 km/s were across)
    expect(Math.hypot(N, R)).toBeLessThan(30);
    expect(P).toBeLessThan(name === "Endurance, 1 g" ? 3700 : 3300);
    // (the shape of the bug: the impulse's own burn flown by this engine does not even come near)
    if (name === "Endurance" && days === 0) {
      const impulse = planOurTransfer(s.X, s.V, s.t, goalOf("moon"), withEngine(ENGINES.Cinema));
      if ("error" in impulse) throw new Error(impulse.error);
      const n = impulse.nodes[0]!;
      const flown = predictOurs(s.X, s.V, s.t, [{ t: n.t, dv: n.dv }], {
        tMax: n.t - s.t + 7 * DAY,
        maxSteps: 200000,
        accel: withEngine(0.232).accel,
      });
      expect((bPlane(flown, "moon")!.ca.d - solarBody("moon")!.radius) / KM).toBeGreaterThan(20_000);
    }
  }, 240_000);

test("back from the Moon and across to Mars with the Endurance's engine: a fair burn, the pass near the one asked", () => {
  const m = placed("moon", 100, 20, 0);
  const back = planOurTransfer(m.X, m.V, m.t, goalOf("earth"), withEngine(ENGINES.Endurance));
  if ("error" in back) throw new Error(back.error);
  expect(Math.hypot(...back.nodes[0]!.dv) * C).toBeLessThan(900);
  const e = placed("earth", 800, 51.6, 0);
  const mars = planOurTransfer(e.X, e.V, e.t, goalOf("mars"), withEngine(ENGINES.Endurance));
  if ("error" in mars) throw new Error(mars.error);
  expect(Math.hypot(...mars.nodes[0]!.dv) * C).toBeLessThan(4600);
  expect(Math.abs((bPlane(mars.path, "mars")!.ca.d - solarBody("mars")!.radius) / KM - 100)).toBeLessThan(400);
}, 480_000);

test("to the Sun–Earth L2 with the Endurance's engine: the burn little over the Ranger's", () => {
  const s = placed("earth", 400, 28.5, 3);
  const at = (g: number) => {
    const p = planOurTransfer(
      s.X,
      s.V,
      s.t,
      { kind: "transfer", target: "lag:earth:2", arrival: "halo", altM: 260_000e3, returnAltM: 0 },
      withEngine(g),
    );
    if ("error" in p) throw new Error(p.error);
    return Math.hypot(...p.nodes[0]!.dv) * C;
  };
  const [weak, strong] = [at(ENGINES.Endurance), at(ENGINES.Ranger)];
  expect(strong).toBeLessThan(3500);
  expect(weak - strong).toBeLessThan(400);
}, 240_000);

test("an engine too weak for one burn — the Shuttle's two, 0.055 g — is refused with its reason, no plan sold", () => {
  const s = placed("earth", 800, 51.6, 0);
  const p = planOurTransfer(s.X, s.V, s.t, goalOf("moon"), withEngine(0.0553));
  expect("error" in p && p.error).toMatch(/too weak to leave Earth in one burn from this orbit \([\d.]+ h of it for 2\.9\d km\/s\)/);
}, 240_000);

test("an aim that does not get there is refused, with how far it passes — never sold as « rough »", () => {
  const s = orbitAt("mars", 0, 51.6, 0, 0);
  const p = planOurTransfer(s.X, s.V, s.t, goalOf("phobos"), o);
  expect("error" in p && p.error).toMatch(/Phobos did not converge \(it would pass [\d,]+ km away\)/);
}, 240_000);

test("Artemis II: a free return round the Moon, the pass at 7 000 km, back to a 200 km perigee", () => {
  const t0 = 109.6;
  const s = earthStart(t0, 400, true);
  const p = planOurTransfer(
    s.X,
    s.vel,
    t0,
    { kind: "transfer", target: "moon", arrival: "freeReturn", altM: 7000e3, returnAltM: 200e3 },
    o,
  );
  if ("error" in p) throw new Error(p.error);
  const tli = p.nodes[0]!;
  // (a TLI: ~3.1 km/s along the velocity)
  expect(tli.dv[0] * C).toBeGreaterThan(3000);
  expect(tli.dv[0] * C).toBeLessThan(3200);
  expect(Math.hypot(tli.dv[1], tli.dv[2]) * C).toBeLessThan(30);
  // flown with its finite 2 g burn: the pass and the way home as asked
  const path = predictOurs(s.X, s.vel, t0, [{ t: tli.t, dv: tli.dv }], { tMax: 10 * DAY, maxSteps: 200000, step: 0.02, accel });
  const bp = bPlane(path, "moon")!;
  const pass = (bp.ca.d - solarBody("moon")!.radius) / KM;
  expect(Math.abs(pass - 7000)).toBeLessThan(100);
  // (the perigee home is very sensitive — 0.1 m/s at the burn is ~100 km there: the corrections in
  // flight take the rest)
  const rp = returnPerigee(path, "moon", "earth")!;
  expect(Math.abs(rp.rp / KM - 6371 - 200)).toBeLessThan(300);
  // (the pass after 3–5 days, home after 7–9)
  const tPass = (path.times[bp.ca.i]! - t0) / DAY,
    tHome = (path.times[rp.pe.i]! - t0) / DAY;
  expect(tPass).toBeGreaterThan(3);
  expect(tPass).toBeLessThan(5);
  expect(tHome).toBeGreaterThan(7);
  expect(tHome).toBeLessThan(9);
  expect(p.nodes.map((n) => n.role)).toEqual(["depart", "mcc", "mccReturn", "captureHome"]);
}, 480_000);

test("from a low lunar orbit back to the Earth: a ~0.8 km/s burn, a perigee near the one asked", () => {
  const t0 = 300;
  const M = solarState("moon", t0);
  const mb = solarBody("moon")!;
  const r = mb.radius + 100 * KM;
  const X: Vec3 = [M.pos[0] + r, M.pos[1], M.pos[2]];
  const V: Vec3 = [M.vel[0], M.vel[1] + Math.sqrt(mb.mass / r), M.vel[2]];
  const p = planOurTransfer(X, V, t0, { kind: "transfer", target: "earth", arrival: "orbit", altM: 200e3, returnAltM: 200e3 }, o);
  if ("error" in p) throw new Error(p.error);
  const dv = Math.hypot(...p.nodes[0]!.dv) * C;
  expect(dv).toBeGreaterThan(600);
  expect(dv).toBeLessThan(1100);
  const path = predictOurs(X, V, t0, [{ t: p.nodes[0]!.t, dv: p.nodes[0]!.dv }], { tMax: 7 * DAY, maxSteps: 200000, step: 0.02, accel });
  const rp = returnPerigee(path, "moon", "earth")!;
  // (the correction halfway down takes the rest: here within a few hundred km)
  expect(Math.abs(rp.rp / KM - 6371 - 200)).toBeLessThan(400);
}, 480_000);

test("to Mars: a launch window, a ~3.7 km/s escape, a correction of a few m/s, a capture ~2.4 km/s", () => {
  const t0 = 109.6;
  const s = earthStart(t0, 400, true);
  const p = planOurTransfer(s.X, s.vel, t0, { kind: "transfer", target: "mars", arrival: "orbit", altM: 300e3, returnAltM: 200e3 }, o);
  if ("error" in p) throw new Error(p.error);
  expect(p.nodes.map((n) => n.role)).toEqual(["depart", "mcc", "mcc", "mcc", "capture"]);
  const [tmi, mcc, , , cap] = p.nodes as [
    (typeof p.nodes)[0],
    (typeof p.nodes)[0],
    (typeof p.nodes)[0],
    (typeof p.nodes)[0],
    (typeof p.nodes)[0],
  ];
  // (the window: within a synodic period, ~2.1 years)
  expect((tmi.t - t0) / DAY).toBeGreaterThan(0);
  expect((tmi.t - t0) / DAY).toBeLessThan(800);
  expect(Math.hypot(...tmi.dv) * C).toBeGreaterThan(3400);
  expect(Math.hypot(...tmi.dv) * C).toBeLessThan(4200);
  // (the escape aimed on the n-body way out: little left for the correction)
  expect(Math.hypot(...mcc.dv) * C).toBeLessThan(10);
  expect(Math.abs(cap.dv[0]) * C).toBeGreaterThan(1800);
  expect(Math.abs(cap.dv[0]) * C).toBeLessThan(2800);
  // (the flight: 5 to 9 months)
  const tof = (cap.t - tmi.t) / DAY;
  expect(tof).toBeGreaterThan(140);
  expect(tof).toBeLessThan(280);
}, 480_000);

test("a Moon departure from anywhere on the orbit: aimed at the height asked, its side left to the correction", () => {
  // (from these three points of a 400 km orbit the aim was rough — the pass planned at 789, 985 and 840 km
  // for 100 —: the B-plane's hyperbola taken at the first sample inside the Moon's sphere made its
  // Jacobian noise, and the departure was asked a side it hardly answers. The corrections then paid
  // 20 to 330 m/s, and flown 0.9° off at 43 m/s, the pass came 16 km over the ground)
  for (const t0 of [130, 170, 210]) {
    const s = earthStart(t0, 400, true);
    const p = planOurTransfer(s.X, s.vel, t0, { kind: "transfer", target: "moon", arrival: "orbit", altM: 100e3, returnAltM: 0 }, o);
    if ("error" in p) throw new Error(p.error);
    const bp = bPlane(p.path, "moon")!;
    expect(Math.abs((bp.rp - solarBody("moon")!.radius) / KM - 100)).toBeLessThan(20);
  }
}, 480_000);

test("a cruise across the planets: the map's step and one four times finer reach the same place, years on", () => {
  // (29 Dec 2026: 7 million km apart after 1,500 days, at random from one trial of an aim to the next — the frame shaken by Saturn's
  // moons sampled at steps of days, the Earth's last pull missed by steps of 540,000 km as it is left)
  const t0 = 109.6;
  const E = solarState("earth", t0);
  const u = E.vel.map((v) => v / Math.hypot(...E.vel));
  const X = E.pos.map((x, k) => x + u[k]! * 1.39e6 * KM) as Vec3;
  const V = E.vel.map((v, k) => v + u[k]! * (10e3 / C)) as Vec3;
  const end = (step: number) => predictOurs(X, V, t0, [], { tMax: 1500 * DAY, maxSteps: 100_000, step });
  const [map, fine] = [end(0.02), end(0.005)];
  const apart = Math.hypot(...map.pts.at(-1)!.map((x, k) => x - fine.pts.at(-1)![k]!)) / KM;
  console.log(`  ${apart.toFixed(0)} km apart after 1,500 days, ${map.pts.length} and ${fine.pts.length} steps`);
  expect(apart).toBeLessThan(50_000);
  expect(map.pts.length).toBeLessThan(400);
}, 240_000);

test("to Saturn from 800 km up: aimed over its rings, nothing left to correct (refused from one point of the orbit in three)", () => {
  // (the guides' chapter 2, 29 Dec 2026: « the aim at Saturn did not converge (it would pass 395,300 km away) »; from here, 95 million km)
  const t0 = 109.6;
  const s = earthStart(t0, 800, true);
  const p = planOurTransfer(s.X, s.vel, t0, { kind: "transfer", target: "saturn", arrival: "orbit", altM: 200e3, returnAltM: 200e3 }, o);
  if ("error" in p) throw new Error(p.error);
  console.log(`  ${p.note}`);
  const pass = (bPlane(p.path, "saturn")!.ca.d - solarBody("saturn")!.radius) / KM;
  expect(Math.abs(pass - p.mission.goal.altM / 1e3)).toBeLessThan(1500);
  // (raised over the rings: the height told is the one flown)
  expect(p.mission.goal.altM / 1e3).toBeGreaterThan(80_000);
  expect(Math.hypot(...p.nodes.find((n) => n.role === "mcc")!.dv) * C).toBeLessThan(20);
}, 240_000);

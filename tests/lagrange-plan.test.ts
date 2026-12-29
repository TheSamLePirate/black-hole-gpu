import { expect, test } from "bun:test";
import type { Vec3 } from "../src/physics";
import { ourOrbitPose } from "../src/game/place";
import { lagrangeGoalState } from "../src/system/lagrange-plan";
import { elementsOf, coastOrbit, lambert, type OurPlanOk, planOurTransfer, stateAt } from "../src/system/our-plan";
import { M_METRES, M_SECONDS, solarBody, solarState } from "../src/system/solar";

// The plans to the Lagrange points and to the probes about them (src/system/lagrange-plan.ts): they wait for the day the point crosses the
// orbit's plane, burn along the velocity, and get there. They once left within the turn, whatever the plane: 7.3 km/s to JWST and 4.7 to
// the Moon's L1 for some 3.2, 5.9 + 7.7 to the Sun–Earth L4 (29 Dec 2026).

const C = 299792458;
const DAY = 86400 / M_SECONDS;
const accelOf = (g: number) => (g * 9.80665) / ((C * C) / M_METRES);
const mag = (v: Vec3) => Math.hypot(...v);
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function planned(g: number, altKm: number, inc: number, target: string, day: number, arrival: string, body = "earth") {
  const t = day * DAY;
  const q = ourOrbitPose({ body, altKm, inc, raan: (day * 77) % 360, nu: (day * 131) % 360 }, t);
  const o = { lead: 60 / M_SECONDS, mouthR: 0.05, accel: accelOf(g) };
  const p = planOurTransfer(q.X, q.vel, t, { kind: "transfer", target, arrival, altM: 0, returnAltM: 0 } as never, o);
  return { p, t, q };
}
/** how far from its goal the plan's path is at its arrival [km] */
function missKm(p: OurPlanOk) {
  const { goal, tArrive, haloPhase0, haloBranch } = p.mission;
  const at = stateAt(p.path, tArrive)!;
  return (mag(minus(at.X, lagrangeGoalState(goal.target, goal.arrival, goal.altM, tArrive, haloPhase0, haloBranch)!.pos)) * M_METRES) / 1e3;
}
/** the cheapest departure within the turn, by Lambert's arc in \`days\`: how it once left [m/s] */
function leavingNow(q: { X: Vec3; vel: Vec3 }, t: number, target: string, arrival: string, days: number) {
  const E = solarState("earth", t),
    mu = solarBody("earth")!.mass;
  const r0 = minus(q.X, E.pos),
    v0 = minus(q.vel, E.vel);
  const el = elementsOf(mu, r0, v0),
    tof = days * DAY;
  let best = Infinity;
  for (let k = 0; k < 96; k++) {
    const dt = (el.period * k) / 96;
    const s = coastOrbit("earth", mu, r0, v0, dt, t);
    const to = minus(lagrangeGoalState(target, arrival, 0, t + dt + tof)!.pos, solarState("earth", t + dt + tof).pos);
    const h: Vec3 = [el.h[0] / mag(el.h), el.h[1] / mag(el.h), el.h[2] / mag(el.h)];
    const L = lambert(mu, s.r, to, tof, h);
    if (L) best = Math.min(best, mag(minus(L.v1, s.v)) * C);
  }
  return best;
}

const NEAR: [g: number, altKm: number, inc: number, target: string, day: number, arrival: string, off: number][] = [
  // (the four engines of the game, low and high orbits, steep and flat, dates of all sorts)
  [2, 400, 28.5, "jwst", 0, "orbit", 5],
  [0.232, 800, 51.6, "jwst", 18, "orbit", 30],
  [1.5, 400, 51.6, "lag:earth:2", 54, "halo", 600],
  [0.115, 2000, 28.5, "lag:earth:1", 3, "halo", 600],
  [85, 300, 51.6, "soho", 14, "orbit", 5],
  [2, 400, 28.5, "lag:moon:1", 9.3, "station", 60],
  [0.232, 800, 51.6, "lag:moon:1", 6.2, "halo", 60],
  [2, 300, 5, "lag:moon:4", 15, "station", 60],
];
for (const [g, altKm, inc, target, day, arrival, off] of NEAR)
  test(`${target} at ${g} g from ${altKm} km, ${inc}°, day ${day}: the right day waited for, one burn along the velocity`, () => {
    const { p, t } = planned(g, altKm, inc, target, day, arrival);
    if ("error" in p) throw new Error(p.error);
    const leave = p.nodes[0]!;
    // (out of the orbit's plane, or up and down: nothing — what cost the most)
    expect(Math.hypot(leave.dv[1], leave.dv[2]) * C).toBeLessThan(1);
    expect(leave.dv[0] * C).toBeGreaterThan(2950);
    expect(leave.dv[0] * C).toBeLessThan(3250);
    expect((leave.t - t) / DAY).toBeLessThan(60);
    expect(missKm(p)).toBeLessThan(off);
  }, 120_000);

test("(the witness) leaving within the turn, as before: half as dear again, and more", () => {
  for (const [target, day, days] of [
    ["jwst", 18, 29],
    ["lag:moon:1", 6, 4.2],
  ] as const) {
    const { p, t, q } = planned(2, 400, 28.5, target, day, "station");
    if ("error" in p) throw new Error(p.error);
    expect(leavingNow(q, t, target, "station", days)).toBeGreaterThan(1.4 * p.nodes[0]!.dv[0] * C);
  }
}, 120_000);

test("far points: the window and the flight that cost the least — the Sun–Earth L4 and L5, Mars's L2", () => {
  for (const [target, leave, insert] of [
    ["lag:earth:4", 3600, 2300],
    ["lag:earth:5", 3500, 2300],
    ["lag:mars:2", 4500, 3200],
  ] as const) {
    const { p } = planned(2, 400, 28.5, target, 20, "station");
    if ("error" in p) throw new Error(`${target}: ${p.error}`);
    expect(mag(p.nodes[0]!.dv) * C).toBeLessThan(leave);
    expect(mag(p.nodes[p.nodes.length - 1]!.dv) * C).toBeLessThan(insert);
    expect(missKm(p)).toBeLessThan(20_000);
  }
}, 240_000);

test("never sold: a path that does not go there, an engine too weak", () => {
  // (from a lunar orbit to the Sun–Earth L2: once a plan of 854 m/s that missed it by 1.7 million km)
  const moon = planned(2, 100, 30, "lag:earth:2", 9, "halo", "moon").p;
  if (!("error" in moon)) expect(missKm(moon)).toBeLessThan(10_000);
  const weak = planned(0.055, 300, 28.5, "jwst", 0, "orbit").p;
  expect("error" in weak && weak.error).toContain("too weak");
}, 240_000);

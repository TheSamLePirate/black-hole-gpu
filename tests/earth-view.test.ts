import { expect, test } from "bun:test";
import type { Vec3 } from "../src/physics";
import { bodyView, earthView, ourState } from "../src/system/our-side";
import { bodyFixedOf, fromBodyFixed, gearHeight } from "../src/system/our-surface";
import { presets } from "../src/settings";
import { LANDSCAPES } from "../src/system/landscapes";
import { M_METRES, M_SECONDS } from "../src/units";

// The Earth's scenes' placements: on the ground, the ship level on its gear, its nose under the body
// it looks at; in orbit, its nose on it (the north up when it looks straight down).

const t0 = 109.6;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

test("on the ground: on the gear, level, the nose under the Moon", () => {
  const v = earthView(t0, { at: [-25.34, 131.03], look: "moon" });
  expect(v.landed?.body).toBe("earth");
  expect(Math.abs(gearHeight("earth", v.X, t0))).toBeLessThan(1e-3);
  expect(Math.abs(dot(v.fwd, v.up))).toBeLessThan(1e-9);
  const M = ourState("moon", t0).pos;
  const d = unit([M[0] - v.X[0], M[1] - v.X[1], M[2] - v.X[2]]);
  const h = unit([d[0] - v.up[0] * dot(d, v.up), d[1] - v.up[1] * dot(d, v.up), d[2] - v.up[2] * dot(d, v.up)]);
  expect(dot(h, v.fwd)).toBeGreaterThan(0.999999);
});

test("in orbit: the nose on the Earth's centre, the north up, a circular speed", () => {
  const v = earthView(t0, { at: [-10, -40], altKm: 15000, look: "earth" });
  const E = ourState("earth", t0);
  const r: Vec3 = [v.X[0] - E.pos[0], v.X[1] - E.pos[1], v.X[2] - E.pos[2]];
  expect(dot(v.fwd, unit(r))).toBeLessThan(-0.999999);
  expect(Math.abs(dot(v.fwd, v.up))).toBeLessThan(1e-9);
  // (the up: towards the north pole's side)
  expect(v.landed).toBeUndefined();
  const rel: Vec3 = [v.vel[0] - E.vel[0], v.vel[1] - E.vel[1], v.vel[2] - E.vel[2]];
  expect(Math.abs(dot(unit(rel), unit(r)))).toBeLessThan(1e-9);
});

test("the Earth's scenes all place the camera", () => {
  const names = Object.keys(presets).filter((n) => n.startsWith("Earth:"));
  expect(names.length).toBe(24 + LANDSCAPES.length);
  for (const n of names) {
    const p = presets[n]!;
    // (the space station's: beside it at the real time now — iss.test.ts)
    if (p.pose === "iss" || p.pose === "hubble" || p.pose === "fleet" || p.pose === "fleetSpin") continue;
    expect(typeof p.pose).toBe("object");
    const v = earthView(p.time!, p.pose as Parameters<typeof earthView>[1]);
    expect(v.X.every(Number.isFinite)).toBe(true);
  }
});

test("Earthrise: from the Moon's limb, the Earth 4° over the horizon, in the east", () => {
  const p = presets["Moon: Earthrise"]!;
  const v = bodyView(p.time!, p.pose as Parameters<typeof bodyView>[1]);
  expect(v.landed?.body).toBe("moon");
  const E = ourState("earth", p.time!).pos;
  const d = unit([E[0] - v.X[0], E[1] - v.X[1], E[2] - v.X[2]]);
  expect(Math.abs((Math.asin(dot(d, v.up)) * 180) / Math.PI - 4)).toBeLessThan(0.3);
});

// Apollo 11's Earthrise (AS11-44): 110 km up, westward as Apollo's orbits; the Earth's centre over the Moon's limb
// (the apparent horizon, the dip of a 1 737.4 km sphere) rising ~0.05°/s: a third of it over the limb at the scene's
// start, 30 s on where it stands from the photograph's pose (2° N 101.6° E at 17:45:00 — the e2e's, framed on the scan).
// Witness: the same place eastward (no `retrograde`) — the Earth setting.
test("Apollo 11's Earthrise: westward, the Earth rising over the limb to the photograph's place", () => {
  const p = presets["Moon: Apollo 11's Earthrise, 20 July 1969"]!;
  const pose = p.pose as Parameters<typeof bodyView>[1];
  expect(p.ship).toBe(false);
  const R = 1737.4e3 / M_METRES;
  // (the Earth's centre over the limb [°], dt [s] on: the camera carried along its speed from the Moon, in the Moon's
  // frame at t — 49 km in 30 s, the orbit's bend a few hundred metres)
  const overLimb = (t: number, v: ReturnType<typeof bodyView>, dt: number) => {
    const M = ourState("moon", t);
    const r: Vec3 = [0, 1, 2].map((i) => v.X[i]! - M.pos[i]! + (v.vel[i]! - M.vel[i]!) * (dt / M_SECONDS)) as Vec3;
    const E = ourState("earth", t).pos;
    const d = unit([E[0] - M.pos[0] - r[0], E[1] - M.pos[1] - r[1], E[2] - M.pos[2] - r[2]]);
    const el = (Math.asin(dot(d, unit(r))) * 180) / Math.PI;
    const dip = (Math.acos(R / Math.hypot(...r)) * 180) / Math.PI;
    return el + dip;
  };
  const v = bodyView(p.time!, pose);
  const start = overLimb(p.time!, v, 0);
  const photo = overLimb(p.time!, v, 30);
  const tPhoto = p.time! + 30 / M_SECONDS;
  const ref = overLimb(tPhoto, bodyView(tPhoto, { ...pose, at: [2, 101.6] }), 0);
  expect(Math.abs(photo - ref)).toBeLessThan(0.15);
  expect(Math.abs(photo - start - 1.52)).toBeLessThan(0.1);
  // (partly risen: its centre under the limb by less than its 0.95° radius)
  expect(start).toBeGreaterThan(-0.9);
  expect(start).toBeLessThan(0);
  // (witness: eastward, the same place — the Earth going down behind the limb)
  const east = bodyView(p.time!, { ...pose, retrograde: undefined });
  expect(overLimb(p.time!, east, 30)).toBeLessThan(start - 1.2);
});

test("a view aimed at a place: the nose on it (the Moon's shadow from orbit)", () => {
  const p = presets["Earth: the Moon's shadow from orbit, 12 Aug 2026"]!;
  const pose = p.pose as Parameters<typeof bodyView>[1];
  const v = bodyView(p.time!, pose);
  const Q = fromBodyFixed("earth", bodyFixedOf("earth", pose.aim![0], pose.aim![1], 0), p.time!);
  expect(dot(v.fwd, unit([Q[0] - v.X[0], Q[1] - v.X[1], Q[2] - v.X[2]]))).toBeGreaterThan(1 - 1e-9);
});

// Any of our worlds: an orbit placed by its phase (the angle at the body from the Sun to the camera),
// a place on the ground by the Sun's height there, the ship tilted off the body (its back to it)
test("other worlds: the phase, the Sun's height, the tilt", () => {
  const deg = 180 / Math.PI;
  for (const [body, phase] of [
    ["mars", 35],
    ["moon", 80],
    ["saturn", 150],
  ] as const) {
    const v = bodyView(t0, { body, altKm: 5000, phase, look: body });
    const B = ourState(body, t0).pos,
      S = ourState("sun", t0).pos;
    const c = unit([v.X[0] - B[0], v.X[1] - B[1], v.X[2] - B[2]]),
      s = unit([S[0] - B[0], S[1] - B[1], S[2] - B[2]]);
    expect(Math.abs(Math.acos(dot(c, s)) * deg - phase)).toBeLessThan(0.5);
  }
  const g = bodyView(t0, { body: "mars", at: [-4.6, 0], sunEl: 2, look: "sun" });
  expect(g.landed?.body).toBe("mars");
  const S = ourState("sun", t0).pos;
  const el = Math.asin(dot(g.up, unit([S[0] - g.X[0], S[1] - g.X[1], S[2] - g.X[2]]))) * deg;
  expect(Math.abs(el - 2)).toBeLessThan(0.5);
  // tilted 60°: the body 60° above the nose, the ship's axes orthonormal
  const t = bodyView(t0, { body: "jupiter", altKm: 200000, phase: 30, look: "jupiter", tilt: 60 });
  const J = ourState("jupiter", t0).pos;
  const d = unit([J[0] - t.X[0], J[1] - t.X[1], J[2] - t.X[2]]);
  expect(Math.abs(dot(d, t.fwd) - 0.5)).toBeLessThan(1e-6);
  expect(dot(d, t.up)).toBeGreaterThan(0.866 - 1e-6);
  expect(Math.abs(dot(t.fwd, t.up))).toBeLessThan(1e-9);
});

test("the real ground's scenes: on the ground there, level, the nose towards the place they look at", () => {
  for (const [n, at] of [
    ["Earth: Yosemite Valley from Tunnel View", [37.7156, -119.6773]],
    ["Earth: Everest at sunset from Kala Patthar", [27.9957, 86.8288]],
    ["Earth: Saint-Jean-de-Valériscle, the Cévennes", [44.233, 4.143]],
  ] as const) {
    const p = presets[n]!;
    const pose = p.pose as Parameters<typeof bodyView>[1];
    const v = bodyView(p.time!, pose);
    expect(v.landed?.body).toBe("earth");
    expect(p.ship).toBe(false);
    // (where the scene says it stands: its place on the Earth's axes)
    const here = fromBodyFixed("earth", bodyFixedOf("earth", at[0], at[1], 0), p.time!);
    const E = ourState("earth", p.time!).pos;
    const up = unit([v.X[0] - E[0], v.X[1] - E[1], v.X[2] - E[2]]);
    expect(dot(up, unit([here[0] - E[0], here[1] - E[1], here[2] - E[2]]))).toBeGreaterThan(1 - 1e-9); // (within ~300 m)
    expect(Math.abs(dot(v.fwd, v.up))).toBeLessThan(1e-9);
    const P = fromBodyFixed("earth", bodyFixedOf("earth", pose.aim![0], pose.aim![1], 0), p.time!);
    const d = unit([P[0] - v.X[0], P[1] - v.X[1], P[2] - v.X[2]]);
    const h = unit([d[0] - v.up[0] * dot(d, v.up), d[1] - v.up[1] * dot(d, v.up), d[2] - v.up[2] * dot(d, v.up)]);
    expect(dot(h, v.fwd)).toBeGreaterThan(0.9999);
  }
});

test("every world's scene has its gallery entry", async () => {
  const { PRESET_INFO } = await import("../src/ui/schema");
  const worlds = Object.keys(presets).filter((n) => typeof presets[n]!.pose === "object");
  // (28 + 1: Apollo 11's Earthrise, 15 Dec 2026; + 1: SOHO, 25 Dec 2026; + 1: Edmunds' surf beach, 30 Dec 2026; + 1: the lunar take-off's, 31 Dec 2026)
  expect(worlds.length).toBe(22 + 32 + LANDSCAPES.length);
  for (const n of worlds) expect(PRESET_INFO[n]?.group).toBeDefined();
});

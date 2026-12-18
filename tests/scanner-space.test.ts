import { expect, test } from "bun:test";
import { criticalImpact, isco } from "../src/physics";
import { SCAN_SPACE_POINTS } from "../src/scanner/pass";
import { bodyToCamera, holeRings, orbitFigures, type ScanNear, sphereSine, type V3 } from "../src/scanner/space";

// PLAN-SCANNER-AAA SC6 — the space mode's figures (scanner/space.ts): the body's frame into the camera's, the orbit's directions from
// the eye, the prograde, the sphere of influence, the hole's rings.

// (a rotation of the camera's frame: 30° about z, then 50° about x)
const rot = (q: V3): V3 => {
  const a = (30 * Math.PI) / 180;
  const b = (50 * Math.PI) / 180;
  const p: V3 = [q[0] * Math.cos(a) - q[1] * Math.sin(a), q[0] * Math.sin(a) + q[1] * Math.cos(a), q[2]];
  return [p[0], p[1] * Math.cos(b) - p[2] * Math.sin(b), p[1] * Math.sin(b) + p[2] * Math.cos(b)];
};
const near = (r: V3, R: number, M = rot): ScanNear => ({
  centre: M([-r[0] / R, -r[1] / R, -r[2] / R]),
  axes: [M([1, 0, 0]), M([0, 1, 0]), M([0, 0, 1])],
  radius: R,
});
const close = (a: V3, b: V3, d = 9) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, d));

test("the body's frame into the camera's: the triad both know (the eye's direction, east, north) — any vector rotated as the axes", () => {
  const R = 1;
  const r: V3 = [1.2, 0.4, 0.5];
  const T = bodyToCamera(r, [0, 0, 1], near(r, R))!;
  for (const q of [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [0.3, -2, 5],
  ] as V3[])
    close(T(q), rot(q));
  // (the identity: the camera's frame the body's)
  const I = bodyToCamera(
    r,
    [0, 0, 1],
    near(r, R, (q) => q),
  )!;
  close(I([0.3, -2, 5]), [0.3, -2, 5]);
  // (over a pole: no east — none)
  expect(bodyToCamera([0, 0, 2], [0, 0, 1], near([0, 0, 2], R))).toBeNull();
});

test("the orbit from the eye: a circle about the body through the craft — the breaks at the eye, the far side behind the body, the prograde, the SOI", () => {
  const R = 1;
  const mu = 1;
  const rr = 1.5;
  const r: V3 = [rr, 0, 0];
  const v: V3 = [0, Math.sqrt(mu / rr), 0];
  const f = orbitFigures({ body: "x", r, v, mu, pole: [0, 0, 1], soi: 10 }, near(r, R))!;
  expect(f.count).toBe(SCAN_SPACE_POINTS);
  close(f.prograde, rot([0, 1, 0]));
  // (the craft's own point — the first and the last — and the segments into it broken)
  expect(f.points[3]).toBe(0);
  expect(f.points[(f.count - 1) * 4 + 3]).toBe(0);
  expect(f.points[(f.count - 2) * 4 + 3]).toBe(0);
  // (half-way round: the point opposite the craft, behind the body — dimmed; a quarter round: seen)
  const half = Math.round((f.count - 1) / 2);
  expect(f.points[half * 4 + 3]).toBeCloseTo(0.6, 6);
  const quarter = Math.round((f.count - 1) / 4);
  expect(f.points[quarter * 4 + 3]).toBe(1);
  // (its direction: the point at a quarter round — [0, 1.5, 0] about the centre — seen from the eye at [1.5, 0, 0])
  const nu = (2 * Math.PI * quarter) / (f.count - 1);
  const pBody: V3 = [rr * Math.cos(nu) - rr, rr * Math.sin(nu), 0];
  const L = Math.hypot(...pBody);
  close(
    [f.points[quarter * 4]!, f.points[quarter * 4 + 1]!, f.points[quarter * 4 + 2]!],
    rot([pBody[0] / L, pBody[1] / L, pBody[2] / L]),
    6,
  );
  // (each direction a unit vector)
  for (let k = 0; k < f.count; k++) expect(Math.hypot(f.points[k * 4]!, f.points[k * 4 + 1]!, f.points[k * 4 + 2]!)).toBeCloseTo(1, 5);
  // (inside its sphere of influence: no ring; outside, its sine)
  expect(f.soiSine).toBe(0);
  const far: V3 = [20, 0, 0];
  const g = orbitFigures({ body: "x", r: far, v: [0, 0.2, 0], mu, pole: [0, 0, 1], soi: 10 }, near(far, R))!;
  expect(g.soiSine).toBeCloseTo(0.5, 9);
  // (no orbit: a fall straight down — no plane)
  expect(orbitFigures({ body: "x", r, v: [-0.1, 0, 0], mu, pole: [0, 0, 1], soi: 10 }, near(r, R))).toBeNull();
});

test("a hyperbola: its arm within three times the eye's distance, every point on it", () => {
  const R = 1;
  const r: V3 = [3, 0, 0];
  const f = orbitFigures({ body: "x", r, v: [0, 1.2, 0], mu: 1, pole: [0, 0, 1], soi: Infinity }, near(r, R))!;
  expect(f.count).toBe(SCAN_SPACE_POINTS);
  expect(f.soiSine).toBe(0);
});

test("the hole's rings: the shadow's 3√3 √(1 − 2/r)/r without spin, Kerr's mean critical impact with; the ISCO's, 10 M's, 20 M's spheres", () => {
  expect(sphereSine(3, 50)).toBeCloseTo((3 * Math.sqrt(3) * Math.sqrt(1 - 2 / 50)) / 50, 12);
  expect(sphereSine(10, 50)).toBeCloseTo((10 / Math.sqrt(0.8)) * (Math.sqrt(1 - 2 / 50) / 50), 12);
  // (the eye within the sphere, or a sphere inside the photon sphere: none)
  expect(sphereSine(10, 8)).toBe(0);
  expect(sphereSine(2.5, 50)).toBe(0);
  // (far: the angle the impact over the distance)
  expect(sphereSine(20, 1e6) * 1e6).toBeCloseTo(20 / Math.sqrt(0.9), 3);
  const s0 = holeRings(50, 0);
  expect(s0[0]).toBeCloseTo(sphereSine(3, 50), 12);
  expect(s0[1]).toBeCloseTo(sphereSine(6, 50), 12);
  expect(s0[2]).toBeCloseTo(sphereSine(10, 50), 12);
  expect(s0[3]).toBeCloseTo(sphereSine(20, 50), 12);
  const a = 0.94;
  const c = criticalImpact(a);
  const s1 = holeRings(50, a);
  expect(s1[0]).toBeCloseTo((0.5 * (c.pro + c.retro) * Math.sqrt(1 - 2 / 50)) / 50, 12);
  expect(isco(a)).toBeLessThan(3);
  expect(s1[1]).toBe(0); // (the ISCO within the photon sphere: on the shadow's edge)
  expect(holeRings(50, 0.5)[1]).toBeCloseTo(sphereSine(isco(0.5), 50), 12);
  // (inside the photon sphere: no shadow's ring; the rings sorted outward)
  expect(holeRings(2.8, 0)[0]).toBe(0);
  expect(s0[0]).toBeLessThan(s0[1]);
  expect(s0[1]).toBeLessThan(s0[2]);
  expect(s0[2]).toBeLessThan(s0[3]);
});

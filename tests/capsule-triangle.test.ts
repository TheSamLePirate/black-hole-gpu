// The capsule-triangle contact (src/math/capsule-triangle.ts — the collisions' test, system/collide.ts) against a brute force written
// apart: the segment sampled finely, each sample's distance to the triangle by the textbook closest point (Ericson, Real-Time
// Collision Detection §5.1.5). Seeded cases of every kind — through the face, beside an edge, past a vertex, parallel, degenerate
// segments —, the ones within the brute force's error of the radius skipped. (The proofs' map's debt, 9 Dec 2026.)
import { expect, test } from "bun:test";
import { capsuleTriangle } from "../src/math/capsule-triangle";
import type { Vec3 } from "../src/physics";

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mad = (a: Vec3, b: Vec3, s: number): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

/** The closest point of a triangle to a point (Ericson §5.1.5). */
function closest(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return mad(a, ab, d1 / (d1 - d3));
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return mad(a, ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return mad(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  const den = 1 / (va + vb + vc);
  return mad(mad(a, ab, vb * den), ac, vc * den);
}
const N = 2000;
function bruteDistance(p: Vec3, q: Vec3, a: Vec3, b: Vec3, c: Vec3) {
  let best = Infinity;
  const d = sub(q, p);
  for (let i = 0; i <= N; i++) {
    const s = mad(p, d, i / N);
    const k = sub(s, closest(s, a, b, c));
    best = Math.min(best, Math.sqrt(dot(k, k)));
  }
  return best;
}

let seed = 12345;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const pt = (s = 4): Vec3 => [(rnd() - 0.5) * s, (rnd() - 0.5) * s, (rnd() - 0.5) * s];

test("the contact agrees with a brute force on 600 seeded capsules and triangles", () => {
  let checked = 0;
  for (let i = 0; i < 600; i++) {
    const a = pt();
    const b = pt();
    const c = pt();
    // (a degenerate segment one time in ten: a sphere)
    const p = pt(6);
    const q = i % 10 === 0 ? p : pt(6);
    const r = 0.05 + rnd() * 1.5;
    const dist = bruteDistance(p, q, a, b, c);
    // (the brute force's error: half a sample's spacing)
    const err = Math.sqrt(dot(sub(q, p), sub(q, p))) / N + 1e-9;
    if (Math.abs(dist - r) <= err * 2) continue;
    expect({ i, hit: capsuleTriangle(p, q, r, a, b, c) }).toEqual({ i, hit: dist < r });
    checked++;
  }
  expect(checked).toBeGreaterThan(550);
});

test("the cases by name: through the face, beside an edge, past a vertex, parallel above", () => {
  const a: Vec3 = [0, 0, 0];
  const b: Vec3 = [2, 0, 0];
  const c: Vec3 = [0, 2, 0];
  // (through the face, radius tiny: the segment crosses the plane inside)
  expect(capsuleTriangle([0.5, 0.5, -1], [0.5, 0.5, 1], 1e-6, a, b, c)).toBe(true);
  // (parallel, 0.3 above the face: within 0.31, not within 0.29)
  expect(capsuleTriangle([0.2, 0.2, 0.3], [0.8, 0.3, 0.3], 0.31, a, b, c)).toBe(true);
  expect(capsuleTriangle([0.2, 0.2, 0.3], [0.8, 0.3, 0.3], 0.29, a, b, c)).toBe(false);
  // (beside the edge b–c, outside the triangle in its plane: the edge's distance (x+y−2)/√2 = 1/√2 ≈ 0.7071)
  expect(capsuleTriangle([1.5, 1.5, 0], [1.5, 1.5, 0], 0.71, a, b, c)).toBe(true);
  expect(capsuleTriangle([1.5, 1.5, 0], [1.5, 1.5, 0], 0.7, a, b, c)).toBe(false);
  // (past the vertex a, along the diagonal: distance 1)
  const s = Math.SQRT1_2;
  expect(capsuleTriangle([-s, -s, 0], [-s, -s, 0], 1.01, a, b, c)).toBe(true);
  expect(capsuleTriangle([-s, -s, 0], [-s, -s, 0], 0.99, a, b, c)).toBe(false);
});

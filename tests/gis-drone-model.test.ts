import { expect, test } from "bun:test";
import { droneModel } from "../src/gis/drone-model";

// PLAN-DRONE-AAA D2 (Sam's S10): the drone's generic model made in the code — cheap (a few hundred triangles), in the craft pass's
// common layout (10 floats a vertex, material 90's flat colour), each triangle wound to face its stored normal, its size a
// 0.25 kg-class quadcopter's, its rotors' discs faded by the GIS objects' dither (alpha word 4 + coverage), the rest opaque.

const M = droneModel();
const V = M.verts;
const at = (i: number) => [V[10 * i]!, V[10 * i + 1]!, V[10 * i + 2]!];

test("cheap: a few hundred triangles, the common layout, material 90", () => {
  expect(M.tris).toBeGreaterThan(200);
  expect(M.tris).toBeLessThan(3000);
  expect(V.length % 10).toBe(0);
  for (let i = 0; i < V.length; i += 10) expect(V[i + 6]).toBe(90);
  for (const k of M.idx) expect(k).toBeLessThan(V.length / 10);
});

test("each triangle faces its stored normal; the normals are unit", () => {
  let bad = 0;
  for (let t = 0; t < M.idx.length; t += 3) {
    const [a, b, c] = [M.idx[t]!, M.idx[t + 1]!, M.idx[t + 2]!];
    const A = at(a),
      B = at(b),
      C = at(c);
    const e1 = [B[0]! - A[0]!, B[1]! - A[1]!, B[2]! - A[2]!],
      e2 = [C[0]! - A[0]!, C[1]! - A[1]!, C[2]! - A[2]!];
    const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const s = [V[10 * a + 3]!, V[10 * a + 4]!, V[10 * a + 5]!];
    if (n[0]! * s[0]! + n[1]! * s[1]! + n[2]! * s[2]! < 0) bad++;
  }
  expect(bad).toBe(0);
  for (let i = 0; i < V.length; i += 10) expect(Math.hypot(V[i + 3]!, V[i + 4]!, V[i + 5]!)).toBeCloseTo(1, 5);
});

test("its size: a small quadcopter's (span ≈ 0.42 m between rotor tips, under 0.15 m tall), on its own axes", () => {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length / 10; i++) {
    const p = at(i);
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, p[k]!);
      hi[k] = Math.max(hi[k]!, p[k]!);
    }
  }
  expect(hi[0]! - lo[0]!).toBeGreaterThan(0.3);
  expect(hi[0]! - lo[0]!).toBeLessThan(0.5);
  expect(hi[2]! - lo[2]!).toBeGreaterThan(0.3);
  expect(hi[2]! - lo[2]!).toBeLessThan(0.5);
  expect(hi[1]! - lo[1]!).toBeLessThan(0.15);
  // (the gimbal's lens ahead and below: the nose +z, up +y)
  const lens = Math.max(...Array.from({ length: V.length / 10 }, (_, i) => (V[10 * i + 1]! < -0.04 ? V[10 * i + 2]! : -1)));
  expect(lens).toBeGreaterThan(0.1);
});

test("the rotors' blur discs dithered (word 4.25), everything else opaque (word 1) — the blades among them", () => {
  const words = new Set<number>();
  for (let i = 0; i < V.length; i += 10) words.add(Math.round(V[i + 7]! * 100) / 100);
  expect([...words].sort()).toEqual([1, 4.25]);
  // (Sam, 10 Dec: « pas d'hélices » — eight opaque blades reaching out to 7.5 cm from their hubs, above the motors)
  let far = 0;
  for (let i = 0; i < V.length; i += 10)
    if (V[i + 7] === 1 && V[i + 1]! > 0.018 && Math.abs(Math.abs(V[i]!) - 0.125) < 0.08 && Math.abs(V[i + 2]!) > 0.03) far++;
  expect(far).toBeGreaterThan(8 * 8);
});

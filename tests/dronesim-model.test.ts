import { expect, test } from "bun:test";
import type { Airframe } from "../src/drone/airframe";
import { droneMesh, motorDiagonal } from "../src/drone/model";
import { col, cross, MeshKit, unit } from "../src/drone/mesh-kit";
import { FPV5_FREESTYLE } from "../src/drone/presets";
import { VESSELS } from "../src/vessels";

// PLAN-DRONE-SIM-AAA DS2c: the flown drone's model made from its airframe — what is seen is what flies —: its bottom at the
// contact depth the flight reads, its props of the airframe's diameter at its rotors, its camera tilted by the airframe's angle and
// the FPV view at its lens, its pack's size from its mass; cheap, in the craft pass's common layout, each face wound to its normal.

const AF = FPV5_FREESTYLE;
const FAMILIES: Airframe[] = [AF, { ...AF, family: "whoop" }, { ...AF, family: "longrange" }, { ...AF, family: "photo" }];

const at = (V: Float32Array, i: number) => [V[10 * i]!, V[10 * i + 1]!, V[10 * i + 2]!] as const;

function bounds(V: Float32Array) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 10)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, V[i + k]!);
      hi[k] = Math.max(hi[k]!, V[i + k]!);
    }
  return { lo, hi };
}

test("every family: cheap, the common layout, material 90, each face wound to its unit normal, opaque or dithered", () => {
  for (const af of FAMILIES) {
    const M = droneMesh(af);
    const V = M.verts;
    expect(M.tris).toBeGreaterThan(300);
    expect(M.tris).toBeLessThan(3000);
    expect(V.length % 10).toBe(0);
    for (const k of M.idx) expect(k).toBeLessThan(V.length / 10);
    const words = new Set<number>();
    for (let i = 0; i < V.length; i += 10) {
      expect(V[i + 6]).toBe(90);
      expect(Math.hypot(V[i + 3]!, V[i + 4]!, V[i + 5]!)).toBeCloseTo(1, 5);
      words.add(Math.round(V[i + 7]! * 100) / 100);
    }
    expect([...words].sort()).toEqual([1, 4.25]);
    let bad = 0;
    for (let t = 0; t < M.idx.length; t += 3) {
      const A = at(V, M.idx[t]!),
        B = at(V, M.idx[t + 1]!),
        C = at(V, M.idx[t + 2]!);
      const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
        e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
      const s = 10 * M.idx[t]!;
      if (n[0]! * V[s + 3]! + n[1]! * V[s + 4]! + n[2]! * V[s + 5]! < 0) bad++;
    }
    expect(bad).toBe(0);
  }
});

test("its underside is the flight's contact depth (frameBelow), and moves with it", () => {
  for (const af of FAMILIES) {
    const M = droneMesh(af);
    const { lo, hi } = bounds(M.verts);
    expect(lo[1]).toBeCloseTo(-af.frameBelow, 6);
    expect(M.layout.bottom).toBeCloseTo(-af.frameBelow, 6);
    expect(M.layout.top).toBeCloseTo(hi[1]!, 6);
  }
  // (the negative witness: a deeper frame — its model follows)
  const deep = droneMesh({ ...AF, frameBelow: 0.04 });
  expect(bounds(deep.verts).lo[1]).toBeCloseTo(-0.04, 6);
});

test("the X frame's props: the airframe's diameter, their blur centred on its rotors (FLU → x left, y up, z nose)", () => {
  const M = droneMesh(AF);
  const V = M.verts;
  const D = AF.prop.diameter;
  expect(M.layout.hubs).toHaveLength(4);
  AF.rotors.forEach((r, k) => {
    const h = M.layout.hubs[k]!;
    expect(h).toEqual([r.y, r.z, r.x]);
    let far = 0;
    for (let i = 0; i < V.length; i += 10)
      if (V[i + 7]! > 4) {
        const d = Math.hypot(V[i]! - h[0], V[i + 2]! - h[2]);
        // (its own disc's vertices: the neighbours' are a side, 0.16 m, away)
        if (d < D / 2 + 0.01) far = Math.max(far, d);
      }
    expect(far).toBeCloseTo(D / 2, 4);
  });
  // (its span between prop tips: the motor diagonal and a prop — a 225 mm 5″'s ≈ 0.29 m along a side)
  const { lo, hi } = bounds(V);
  const side = 2 * Math.abs(AF.rotors[0]!.x) + D;
  expect(hi[2]! - lo[2]!).toBeCloseTo(side, 2);
  expect(hi[0]! - lo[0]!).toBeCloseTo(side, 2);
  // (seen blades: opaque vertices out past 80 % of a prop's radius from a hub, at the props' height)
  let blades = 0;
  for (let i = 0; i < V.length; i += 10)
    if (V[i + 7] === 1)
      for (const h of M.layout.hubs) {
        const d = Math.hypot(V[i]! - h[0], V[i + 2]! - h[2]);
        if (d > 0.8 * (D / 2) && d < D / 2 + 1e-3 && Math.abs(V[i + 1]! - h[1]) < 0.004) blades++;
      }
  expect(blades).toBeGreaterThanOrEqual(4 * 3 * 8);
});

test("the FPV camera: tilted up by the airframe's angle, its lens at the front; the cockpit view there", () => {
  for (const tiltDeg of [0, 30, 45]) {
    const M = droneMesh({ ...AF, camera: { ...AF.camera, tiltDeg } });
    const t = (tiltDeg * Math.PI) / 180;
    expect(M.layout.look[0]).toBeCloseTo(0, 9);
    expect(M.layout.look[1]).toBeCloseTo(Math.sin(t), 9);
    expect(M.layout.look[2]).toBeCloseTo(Math.cos(t), 9);
    // (its lens ahead of the frame's plates, between the bottom and the top)
    expect(M.layout.eye[2]).toBeGreaterThan(0.055);
    expect(M.layout.eye[1]).toBeGreaterThan(M.layout.bottom);
    expect(M.layout.eye[1]).toBeLessThan(M.layout.top);
  }
  const L = droneMesh(AF).layout;
  const cockpit = VESSELS.drone.mounts.cockpit;
  expect(cockpit.eye).toEqual([L.eye[0], L.eye[1], L.eye[2]]);
  const aim = cockpit.aim.map((a, k) => a - cockpit.eye[k]!);
  const n = Math.hypot(...aim);
  for (let k = 0; k < 3; k++) expect(aim[k]! / n).toBeCloseTo(L.look[k]!, 9);
});

test("the pack's size from its mass (a 6S 1300's 75 × 35 × 40 mm at 209 g), the frame's from its diagonal", () => {
  const top = (af: Airframe) => droneMesh(af).layout.top;
  const heavy = { ...AF, battery: { ...AF.battery, mass: AF.battery.mass * 8 } };
  // (eight times the mass: twice the sizes — an 80 mm tall pack on the top plate: the bottom plate's 5 mm, the 27 mm between the
  // plates, the top plate's 2 mm, its strap's 1.8 mm)
  expect(top(heavy)).toBeCloseTo(-AF.frameBelow + 0.005 + 0.027 + 0.002 + 0.08 + 0.0018, 4);
  const big = { ...AF, rotors: AF.rotors.map((r) => ({ ...r, x: r.x * 1.4, y: r.y * 1.4 })) };
  expect(motorDiagonal(big) / motorDiagonal(AF)).toBeCloseTo(1.4, 9);
  const wB = bounds(droneMesh(big).verts),
    wA = bounds(droneMesh(AF).verts);
  expect(wB.hi[2]! - wB.lo[2]!).toBeGreaterThan(wA.hi[2]! - wA.lo[2]!);
});

test("the whoop's ducts close around its props; the photo quad scaled to the airframe's diagonal", () => {
  const W = droneMesh({ ...AF, family: "whoop" });
  const R = AF.prop.diameter / 2;
  const h = W.layout.hubs[0]!;
  let wall = 0;
  for (let i = 0; i < W.verts.length; i += 10) {
    const d = Math.hypot(W.verts[i]! - h[0], W.verts[i + 2]! - h[2]);
    if (d > R + 0.001 && d < R + 0.0045) wall++;
  }
  expect(wall).toBeGreaterThan(24 * 4);
  const P = droneMesh({ ...AF, family: "photo" });
  const { lo, hi } = bounds(P.verts);
  // (its motors' span scaled from the replayed quad's 0.327 m diagonal to the airframe's 0.225 m)
  expect(hi[0]! - lo[0]!).toBeLessThan(0.3);
  expect(hi[0]! - lo[0]!).toBeGreaterThan(0.2);
});

test("the common kit (drone/mesh-kit.ts): a box's 12 triangles, a tube's 8 per side, all wound to their normals", () => {
  const K = new MeshKit();
  K.box([0, 0, 0], [1, 0, 0], [0, 2, 0], [0, 0, 3], col(10, 20, 30));
  expect(K.done().tris).toBe(12);
  K.tube([0, 0, 0], [0, 1, 0], 1, 0.9, 0.5, 16, col(1, 2, 3));
  K.cylinder([0, 0, 0], unit([1, 1, 0]), 0.2, 1, 10, col(1, 2, 3));
  K.disc([0, 1, 0], 0.5, 12, col(1, 2, 3), 4.25);
  const M = K.done();
  expect(M.tris).toBe(12 + 8 * 16 + (2 * 10 + 2 * 10) + 2 * 12);
  let bad = 0;
  for (let t = 0; t < M.idx.length; t += 3) {
    const A = at(M.verts, M.idx[t]!),
      B = at(M.verts, M.idx[t + 1]!),
      C = at(M.verts, M.idx[t + 2]!);
    const n = cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]);
    const s = 10 * M.idx[t]!;
    if (n[0] * M.verts[s + 3]! + n[1] * M.verts[s + 4]! + n[2] * M.verts[s + 5]! < 0) bad++;
  }
  expect(bad).toBe(0);
  // (material 90's colour: r + 256 g, b / 255)
  expect(col(10, 20, 30)).toEqual([10 + 256 * 20, 30 / 255]);
});

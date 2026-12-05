// The GIS viewer's glTF reader and drawing (docs/PLAN-GIS-VIEWER-AAA.md G4-3D) against real files: Khronos's sample models
// (tests/fixtures/gltf-khronos, their licences in its README), each built to show one thing wrong — checked here by numbers,
// in the browser by tests/e2e/gis-gltf.e2e.test.ts. Sam, 5 Dec 2026: « le gltf, j'suis pas sûr qu'il fonctionne bien ».

import { describe, expect, test } from "bun:test";
import { readGltf } from "../src/gis/gltf";
import type { GisMesh } from "../src/gis/mesh";
import { pictureMaterial, SHIP_FLOATS, shipVerts, VERTEX_COLOUR_MATERIAL } from "../src/gis/model-mesh";

const DIR = `${import.meta.dir}/fixtures/gltf-khronos`;
const bytes = async (name: string) => new Uint8Array(await Bun.file(`${DIR}/${name}.glb`).arrayBuffer());
const POSE = { heading: 0, tilt: 0, roll: 0, scale: [1, 1, 1] as [number, number, number] };

/** A GLB with its JSON changed (its binary chunk kept). */
function withJson(glb: Uint8Array, edit: (j: Record<string, unknown>) => void): Uint8Array {
  const d = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const jl = d.getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl)));
  edit(j);
  let s = new TextEncoder().encode(JSON.stringify(j));
  const pad = (4 - (s.length % 4)) % 4;
  s = Uint8Array.from([...s, ...Array(pad).fill(0x20)]);
  const rest = glb.subarray(20 + jl);
  const out = new Uint8Array(12 + 8 + s.length + rest.length);
  const o = new DataView(out.buffer);
  o.setUint32(0, 0x46546c67, true);
  o.setUint32(4, 2, true);
  o.setUint32(8, out.length, true);
  o.setUint32(12, s.length, true);
  o.setUint32(16, 0x4e4f534a, true);
  out.set(s, 20);
  out.set(rest, 20 + s.length);
  return out;
}

/** In the craft's layout (x left, y up, z forward — glTF's own axes): the share of triangles whose front (counter-clockwise, the
 *  pass culls the others) agrees with their vertices' normals. */
function frontAgrees(verts: Float32Array, idx: Uint32Array): number {
  let ok = 0,
    n = 0;
  for (let k = 0; k + 2 < idx.length; k += 3) {
    const P = [0, 1, 2].map((j) => [0, 1, 2].map((q) => verts[idx[k + j]! * SHIP_FLOATS + q]!));
    const u = [0, 1, 2].map((q) => P[1]![q]! - P[0]![q]!),
      v = [0, 1, 2].map((q) => P[2]![q]! - P[0]![q]!);
    const c = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    if (Math.hypot(...c) < 1e-9) continue;
    let s = 0;
    for (let j = 0; j < 3; j++) for (let q = 0; q < 3; q++) s += c[q]! * verts[idx[k + j]! * SHIP_FLOATS + 3 + q]!;
    n++;
    if (s > 0) ok++;
  }
  return n ? ok / n : 0;
}

/** Each colour's arrow (the more elongated of its material's two pieces) aimed at its target: the target's centre's distance
 *  to the arrow's axis over the arrow's length, the worst of the six. */
function worstAim(m: GisMesh): number {
  let worst = 0;
  for (const g of m.groups) {
    if (g.material === 0) continue; // (the base cube)
    // the group's two pieces (arrow, target — apart in space; their faces' vertices not shared): two means from the farthest pair
    const vs = [...new Set(Array.from(m.idx.subarray(g.start, g.start + g.count)))].map((v) => [
      m.pos[v * 3]!,
      m.pos[v * 3 + 1]!,
      m.pos[v * 3 + 2]!,
    ]);
    const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    let A = vs[0]!,
      B = vs[0]!;
    for (const p of vs) if (dist(p, vs[0]!) > dist(B, vs[0]!)) B = p;
    for (const p of vs) if (dist(p, B) > dist(A, B)) A = p;
    let pieces: number[][][] = [];
    for (let i = 0; i < 20; i++) {
      pieces = [[], []];
      for (const p of vs) pieces[dist(p, A) <= dist(p, B) ? 0 : 1]!.push(p);
      const mean = (q: number[][]) => [0, 1, 2].map((j) => q.reduce((s, p) => s + p[j]!, 0) / q.length);
      A = mean(pieces[0]!);
      B = mean(pieces[1]!);
    }
    const shapes = pieces.map((pts) => {
      const c = [0, 1, 2].map((q) => pts.reduce((s, p) => s + p[q]!, 0) / pts.length);
      // the principal axis (power iteration on the covariance)
      const C = [0, 1, 2].map((a) => [0, 1, 2].map((b) => pts.reduce((s, p) => s + (p[a]! - c[a]!) * (p[b]! - c[b]!), 0)));
      let ax = [1, 0.3, 0.1];
      for (let i = 0; i < 50; i++) {
        const nx = [0, 1, 2].map((a) => C[a]![0]! * ax[0]! + C[a]![1]! * ax[1]! + C[a]![2]! * ax[2]!);
        const l = Math.hypot(...nx) || 1;
        ax = nx.map((x) => x / l);
      }
      const proj = pts.map((p) => (p[0]! - c[0]!) * ax[0]! + (p[1]! - c[1]!) * ax[1]! + (p[2]! - c[2]!) * ax[2]!);
      const len = Math.max(...proj) - Math.min(...proj);
      const radial = Math.max(...pts.map((p, i) => Math.hypot(...[0, 1, 2].map((q) => p[q]! - c[q]! - proj[i]! * ax[q]!))));
      return { c, ax, len, elong: len / (radial || 1e-6) };
    });
    if (shapes.length !== 2) throw new Error(`material ${g.material}: ${shapes.length} pieces`);
    const [arrow, target] = shapes[0]!.elong > shapes[1]!.elong ? [shapes[0]!, shapes[1]!] : [shapes[1]!, shapes[0]!];
    const d = [0, 1, 2].map((q) => target.c[q]! - arrow.c[q]!);
    const along = d[0]! * arrow.ax[0]! + d[1]! * arrow.ax[1]! + d[2]! * arrow.ax[2]!;
    const off = Math.hypot(...[0, 1, 2].map((q) => d[q]! - along * arrow.ax[q]!));
    worst = Math.max(worst, off / arrow.len);
  }
  return worst;
}

describe("Khronos's sample models", () => {
  test("all read whole: no error, no unread required extension, some triangles", async () => {
    for (const name of ["OrientationTest", "NegativeScaleTest", "TextureCoordinateTest", "BoxVertexColors", "TextureSettingsTest"]) {
      const m = await readGltf(await bytes(name));
      expect(m.idx.length).toBeGreaterThan(0);
      expect(m.notes).toEqual([]);
    }
  });

  test("OrientationTest: each arrow aims at its target — quaternions and matrices; a transposed rotation would miss", async () => {
    const glb = await bytes("OrientationTest");
    const aim = worstAim(await readGltf(glb));
    expect(aim).toBeLessThan(0.05);
    // the witness: the rotations transposed (quaternions conjugated, matrices transposed) — the readers' classic error
    const wrong = withJson(glb, (j) => {
      for (const n of j.nodes as { rotation?: number[]; matrix?: number[] }[]) {
        if (n.rotation) n.rotation = [-n.rotation[0]!, -n.rotation[1]!, -n.rotation[2]!, n.rotation[3]!];
        if (n.matrix) {
          const M = n.matrix;
          n.matrix = [M[0]!, M[4]!, M[8]!, M[3]!, M[1]!, M[5]!, M[9]!, M[7]!, M[2]!, M[6]!, M[10]!, M[11]!, M[12]!, M[13]!, M[14]!, M[15]!];
        }
      }
    });
    expect(worstAim(await readGltf(wrong))).toBeGreaterThan(0.2);
  });

  test("NegativeScaleTest: the mirrored nodes' triangles face as their normals", async () => {
    // (the witness, 5 Dec 2026: the reader’s turn of the winding left out, 0.50 of them agree — the mirrored half inside out)
    const { verts, idx } = shipVerts(await readGltf(await bytes("NegativeScaleTest")), POSE);
    expect(frontAgrees(verts, idx)).toBeGreaterThan(0.97);
  });

  test("every sample: the fronts agree with the normals (the pass culls the backs)", async () => {
    for (const name of ["OrientationTest", "TextureCoordinateTest", "BoxVertexColors", "TextureSettingsTest"]) {
      const { verts, idx } = shipVerts(await readGltf(await bytes(name)), POSE);
      expect({ name, agree: frontAgrees(verts, idx) > 0.97 }).toEqual({ name, agree: true });
    }
  });

  test("TextureSettingsTest: its samplers' addressing read (clamped, mirrored, by axis) and carried in the picture's material", async () => {
    const m = await readGltf(await bytes("TextureSettingsTest"));
    const wraps = new Set(m.materials.map((mt) => (mt.wrap ? mt.wrap.join(",") : "0,0")));
    for (const w of ["1,0", "0,1", "2,0", "0,2"]) expect(wraps.has(w)).toBe(true);
    expect(m.materials.some((mt) => mt.twoSided)).toBe(true);
    // drawn: material 200 + layer + 64 × (3 u + v)
    const { verts, idx } = shipVerts(m, POSE, undefined, () => 3);
    const ids = new Set<number>();
    for (let k = 0; k < idx.length; k++) ids.add(verts[idx[k]! * SHIP_FLOATS + 6]!);
    for (const id of [203, 203 + 64 * 3, 203 + 64 * 1, 203 + 64 * 6, 203 + 64 * 2]) expect(ids.has(id)).toBe(true);
    expect(pictureMaterial(5, [2, 1])).toBe(200 + 5 + 64 * 7);
  });

  test("BoxVertexColors: each vertex's colour its glTF position (east −x, north z, up y)", async () => {
    const m = await readGltf(await bytes("BoxVertexColors"));
    expect(m.col).toBeDefined();
    for (let v = 0; v < m.pos.length / 3; v++) {
      const [e, n, u] = [m.pos[v * 3]!, m.pos[v * 3 + 1]!, m.pos[v * 3 + 2]!];
      expect(m.col![v * 3]!).toBeCloseTo(-e, 2);
      expect(m.col![v * 3 + 1]!).toBeCloseTo(u, 2);
      expect(m.col![v * 3 + 2]!).toBeCloseTo(n, 2);
    }
    // drawn: material 199, its linear colour in the UV and the AO's float — the white corner (1, 1, 1) white, the black one black,
    // a red corner red (interpolated as they are: no packed bytes to stripe a face)
    const { verts } = shipVerts(m, POSE);
    const at = (x: number, y: number, z: number) => {
      for (let v = 0; v < verts.length / SHIP_FLOATS; v++)
        if (
          Math.abs(verts[v * SHIP_FLOATS]! - x) < 1e-4 &&
          Math.abs(verts[v * SHIP_FLOATS + 1]! - y) < 1e-4 &&
          Math.abs(verts[v * SHIP_FLOATS + 2]! - z) < 1e-4
        )
          return [verts[v * SHIP_FLOATS + 8]!, verts[v * SHIP_FLOATS + 9]!, verts[v * SHIP_FLOATS + 7]!, verts[v * SHIP_FLOATS + 6]!];
      return null;
    };
    // (no material in the file: glTF's default, white)
    expect(m.materials[0]!.colour).toEqual([1, 1, 1, 1]);
    expect(at(1, 1, 1)!.map((c) => Math.round(c * 1000) / 1000)).toEqual([1, 1, 1, VERTEX_COLOUR_MATERIAL]);
    expect(at(0, 0, 0)).toEqual([0, 0, 0, VERTEX_COLOUR_MATERIAL]);
    // glTF (1, 0, 0) red: east −1, up 0, north 0 → the layout's x 1
    expect(at(1, 0, 0)!.map((c) => Math.round(c * 1000) / 1000)).toEqual([1, 0, 0, VERTEX_COLOUR_MATERIAL]);
  });

  test("TextureCoordinateTest: a vertical plane facing north; its top-left piece's UVs near (0, 0) — v down, as the picture", async () => {
    const m = await readGltf(await bytes("TextureCoordinateTest"));
    // (facing the viewer, glTF's +z, is facing north)
    expect(m.max[1]! - m.min[1]!).toBeLessThan(0.1);
    expect(m.max[2]! - m.min[2]!).toBeGreaterThan(2);
    // the vertex of its highest, eastmost corner: its top left seen from its front (from the north, looking south, east is left)
    let best = -1,
      score = -Infinity;
    for (let v = 0; v < m.pos.length / 3; v++) {
      const s = m.pos[v * 3 + 2]! + m.pos[v * 3]!;
      if (s > score) {
        score = s;
        best = v;
      }
    }
    expect(m.uv[best * 2]!).toBeLessThan(0.45);
    expect(m.uv[best * 2 + 1]!).toBeLessThan(0.45);
  });
});

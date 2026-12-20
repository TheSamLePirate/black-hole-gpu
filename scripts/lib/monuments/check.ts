// The monuments' checks at the build: each GLB read back by the game's reader, its pieces closed and turned outward.
import { readGltf } from "../../../src/gis/gltf";
import { closedTriangles } from "../../../src/gis/model-mesh";

export interface MeshReport {
  triangles: number;
  /** the share of triangles in closed pieces */
  closed: number;
  /** the share of triangles whose normal points away from the piece's inside (sampled by the face's normal vs its vertex normals) */
  outward: number;
  size: [number, number, number];
  /** its top over its anchor (z = 0, the ground) [m] */
  top: number;
  notes: string[];
}

/** A GLB read by the game: its triangles, how closed, its box in metres (east, north, up). */
export async function checkGlb(bytes: Uint8Array): Promise<MeshReport> {
  const m = await readGltf(bytes);
  const tris = m.idx.length / 3;
  let closed = 0;
  for (const g of m.groups) {
    const c = closedTriangles(m.pos, m.idx, g.start, g.count);
    for (const x of c) closed += x;
  }
  // (each triangle's winding against its vertices' normals: the same side for a face wound outward)
  let agree = 0;
  for (let t = 0; t < tris; t++) {
    const [a, b, c] = [m.idx[3 * t]!, m.idx[3 * t + 1]!, m.idx[3 * t + 2]!];
    const P = (i: number) => [m.pos[3 * i]!, m.pos[3 * i + 1]!, m.pos[3 * i + 2]!];
    const pa = P(a),
      pb = P(b),
      pc = P(c);
    const u = pb.map((v, i) => v - pa[i]!),
      w = pc.map((v, i) => v - pa[i]!);
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const vn = [0, 1, 2].map((k) => m.nrm[3 * a + k]! + m.nrm[3 * b + k]! + m.nrm[3 * c + k]!);
    if (n[0]! * vn[0]! + n[1]! * vn[1]! + n[2]! * vn[2]! > 0) agree++;
  }
  if (!m.pos.every(Number.isFinite) || !m.nrm.every(Number.isFinite)) throw new Error("non-finite positions or normals");
  return {
    triangles: tris,
    closed: closed / tris,
    outward: agree / tris,
    size: [m.max[0]! - m.min[0]!, m.max[1]! - m.min[1]!, m.max[2]! - m.min[2]!],
    top: m.max[2]!,
    notes: [...m.notes],
  };
}

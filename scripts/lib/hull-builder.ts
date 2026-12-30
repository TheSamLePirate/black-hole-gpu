// The drawn boats ' common tools (scripts/build-ships.ts, scripts/build-boats.ts): the painted materials, the traffic mesh file, a builder of faces (flat
// normals: hard edges), boxes, hulls. In the ship's frame: x its left, y up — 0 its waterline —, z its bow.
const out = "assets/traffic";

export interface Mesh {
  pos: number[];
  nrm: number[];
  uv: number[];
  part: number[];
  idx: number[];
}
export const empty = (): Mesh => ({ pos: [], nrm: [], uv: [], part: [], idx: [] });

/** The materials (ship.wgsl): the container ship's maps, then the painted ones. */
export const M = {
  hull: 44,
  bridge: 45,
  boxes: 46,
  antifoul: 47,
  white: 48,
  navy: 49,
  deck: 50,
  sail: 51,
  metal: 52,
  accent: 53,
  grey: 54,
  glass: 42,
} as const;

export function write(name: string, m: Mesh) {
  const nv = m.pos.length / 3,
    ni = m.idx.length;
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv; i++)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, m.pos[3 * i + k]!);
      hi[k] = Math.max(hi[k]!, m.pos[3 * i + k]!);
    }
  const buf = new ArrayBuffer(40 + nv * 40 + ni * 4);
  new Uint8Array(buf, 0, 4).set(new TextEncoder().encode("TRFC"));
  const u = new Uint32Array(buf, 0, 4);
  u[1] = 1;
  u[2] = nv;
  u[3] = ni;
  new Float32Array(buf, 16, 6).set([...lo, ...hi]);
  const v = new Float32Array(buf, 40, nv * 10);
  for (let i = 0; i < nv; i++)
    v.set(
      [
        m.pos[3 * i]!,
        m.pos[3 * i + 1]!,
        m.pos[3 * i + 2]!,
        m.nrm[3 * i]!,
        m.nrm[3 * i + 1]!,
        m.nrm[3 * i + 2]!,
        m.part[i]!,
        1,
        m.uv[2 * i]!,
        m.uv[2 * i + 1]!,
      ],
      i * 10,
    );
  new Uint32Array(buf, 40 + nv * 40, ni).set(m.idx);
  // (gzipped: read by ship.ts loadTraffic's `inflated` — two thirds lighter, the same bytes)
  return Bun.write(`${out}/${name}.bin`, Bun.gzipSync(new Uint8Array(buf), { level: 9 })).then(() =>
    console.log(
      `${name}: ${nv} vertices, ${ni / 3} triangles, ${(hi[0]! - lo[0]!).toFixed(1)} × ${(hi[1]! - lo[1]!).toFixed(1)} × ${(hi[2]! - lo[2]!).toFixed(1)} m (draught ${(-lo[1]!).toFixed(1)} m)`,
    ),
  );
}

export class Builder {
  m = empty();
  /** a point inside what is being drawn: each face turned away from it (counter-clockwise seen from outside) */
  inside: number[] | null = null;
  quad(a: number[], b: number[], c: number[], d: number[], mat: number) {
    this.tri(a, b, c, mat);
    this.tri(a, c, d, mat);
  }
  tri(a: number[], b0: number[], c0: number[], mat: number) {
    let b = b0,
      c = c0;
    const e1 = [0, 1, 2].map((i) => b[i]! - a[i]!),
      e2 = [0, 1, 2].map((i) => c[i]! - a[i]!);
    let n = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const l = Math.hypot(...n);
    if (l < 1e-9) return;
    const I = this.inside;
    if (I && n[0]! * (a[0]! - I[0]!) + n[1]! * (a[1]! - I[1]!) + n[2]! * (a[2]! - I[2]!) < 0) {
      [b, c] = [c, b];
      n = n.map((x) => -x);
    }
    const base = this.m.pos.length / 3;
    for (const p of [a, b, c]) {
      this.m.pos.push(p[0]!, p[1]!, p[2]!);
      this.m.nrm.push(n[0]! / l, n[1]! / l, n[2]! / l);
      this.m.uv.push(0, 0);
      this.m.part.push(mat);
    }
    this.m.idx.push(base, base + 1, base + 2);
  }
  /** a box: across x0…x1, up y0…y1, along z0…z1 (its top narrowed by `taper` each side) */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat: number, top = mat, taper = 0) {
    const p = (x: number, y: number, z: number) => [x, y, z];
    const t = taper;
    const was = this.inside;
    this.inside = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const A = p(x0, y0, z0),
      B = p(x1, y0, z0),
      C = p(x1, y0, z1),
      D = p(x0, y0, z1);
    const E = p(x0 + t, y1, z0 + t),
      F = p(x1 - t, y1, z0 + t),
      G = p(x1 - t, y1, z1 - t),
      H = p(x0 + t, y1, z1 - t);
    this.quad(E, H, G, F, top);
    this.quad(A, B, C, D, mat);
    this.quad(A, E, F, B, mat); // its back (z0)
    this.quad(D, C, G, H, mat); // its front (z1)
    this.quad(A, D, H, E, mat); // x0
    this.quad(B, F, G, C, mat); // x1
    this.inside = was;
  }
  /** a deck's windows: a dark band round a box, a hand's breadth proud */
  windows(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
    this.box(x0 - 0.05, x1 + 0.05, y0, y1, z0 - 0.05, z1 + 0.05, M.glass);
  }
  /**
   * A hull: its half-beam along its length (`half(f)`, f 0 its stern to 1 its bow), its depth from its keel to its
   * deck, its waterline — sections joined, its bottom antifouling, its topsides `paint`, its deck, its transom.
   */
  hull(L: number, B: number, keel: number, deck: number, paint: number, sheer = 0) {
    const n = 40;
    const half = (f: number) => {
      // (a fine bow — its last fifth drawn in —, a full stern a transom's width)
      const bow = f > 0.62 ? Math.sqrt(Math.max(0, 1 - ((f - 0.62) / 0.38) ** 2)) : 1;
      const stern = f < 0.12 ? 0.82 + 0.18 * (f / 0.12) : 1;
      return (B / 2) * bow * stern;
    };
    const rows: number[][][] = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const z = -L / 2 + f * L;
      const b = half(f);
      const top = deck + sheer * (2 * f - 1) ** 2 + (f > 0.8 ? (f - 0.8) * 2.5 * sheer : 0);
      // (its keel rising to the stem forward)
      const k = f > 0.85 ? keel + (top - keel) * 0.35 * ((f - 0.85) / 0.15) : keel;
      // a section: keel, bilge, waterline, deck edge — its right side (x < 0: the left is +x)
      rows.push([
        [0, k, z],
        [-b * 0.7, k + 0.1 * (0 - k), z],
        [-b * 0.97, k * 0.35, z],
        [-b, 0, z],
        [-b * 1.02, top, z],
      ]);
    }
    for (let i = 0; i < n; i++) {
      const a = rows[i]!,
        c = rows[i + 1]!;
      // (inside: on its axis, between its keel and its deck)
      this.inside = [0, (a[0]![1]! + a[4]![1]!) / 2, (a[0]![2]! + c[0]![2]!) / 2];
      for (let j = 0; j < 4; j++) {
        const mat = j < 3 ? M.antifoul : paint;
        // right side (x < 0), then its mirror
        this.quad(a[j]!, a[j + 1]!, c[j + 1]!, c[j]!, mat);
        const mi = (p: number[]) => [-p[0]!, p[1]!, p[2]!];
        this.quad(mi(a[j]!), mi(c[j]!), mi(c[j + 1]!), mi(a[j + 1]!), mat);
      }
      // the deck
      const mi = (p: number[]) => [-p[0]!, p[1]!, p[2]!];
      this.quad(a[4]!, mi(a[4]!), mi(c[4]!), c[4]!, M.deck);
    }
    // the transom
    const r = rows[0]!;
    this.inside = [0, (r[0]![1]! + r[4]![1]!) / 2, r[0]![2]! + 1];
    for (let j = 0; j < 4; j++) {
      const mi = (p: number[]) => [-p[0]!, p[1]!, p[2]!];
      this.quad(r[j]!, mi(r[j]!), mi(r[j + 1]!), r[j + 1]!, j < 3 ? M.antifoul : paint);
    }
    this.inside = null;
    return half;
  }
}

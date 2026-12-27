// The launch complexes' kit (scripts/build-launch-pad.ts — PLAN-NAVETTE-HELICOPTERES N5): steelwork, concrete and piping, drawn in a
// pad's frame (e east, n north, u up [m]) and written in the craft's mesh format for ship.ts (« TRFC »: position, normal, material,
// ambient occlusion, UV — the ship frame x west, y up, z north). Made for any pad: towers, trusses, decks, railings, stairs, pipes,
// spheres, tanks. Every face is one-sided and closed solids show their outside alone — the pass culls back faces —; what may be seen
// from both sides (a railing's panel, a sheet) is drawn as a thin solid.
//
// Materials (ship.wgsl padMat, the pad's own pipeline HULL_PAD): their colour packed in the UV as 90's (r + 256 g, b / 255).
import type { V3 } from "../../src/launch/layout";
import { TriBVH } from "../../src/system/collide";

export type { V3 };
export const MAT = {
  /** the hardstand's concrete: joints, stains, the crawler's tracks */ concrete: 170,
  /** painted structural steel, weathered by the sea: rust at the edges and running down */ steel: 171,
  /** a deck's open grating */ grating: 172,
  /** the trench's refractory brick, scorched */ brick: 173,
  /** bare or galvanised metal: pipes, handrails, jackets */ metal: 174,
  /** profiled sheet cladding (the ribs along u) */ siding: 175,
  /** a lamp: its colour, lit with the pad's lights */ lamp: 176,
  /** a red obstruction light: always lit */ beacon: 177,
  /** smooth paint: the spheres, the tanks, the mast's fibreglass */ paint: 178,
  /** the launcher's deck: steel burnt by each launch */ burnt: 179,
  /** the crawlerway's river gravel */ gravel: 180,
} as const;
export type Mat = (typeof MAT)[keyof typeof MAT];
export type Col = readonly [number, number, number];

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
export const mix = (a: V3, b: V3, t: number): V3 => add(a, mul(sub(b, a), t));

export class Pad {
  private pos: number[] = [];
  private nrm: number[] = [];
  private mat: number[] = [];
  private uv: number[] = [];
  private idx: number[] = [];
  get triangles() {
    return this.idx.length / 3;
  }

  private v(p: V3, n: V3, mat: Mat, c: Col): number {
    this.pos.push(...p);
    this.nrm.push(...n);
    this.mat.push(mat);
    this.uv.push(Math.round(c[0]) + 256 * Math.round(c[1]), c[2] / 255);
    return this.mat.length - 1;
  }
  /** a flat triangle, anticlockwise from its outside */
  tri(a: V3, b: V3, c: V3, mat: Mat, col: Col) {
    const n = cross(sub(b, a), sub(c, a));
    if (len(n) < 1e-9) return;
    const u = unit(n);
    this.idx.push(this.v(a, u, mat, col), this.v(b, u, mat, col), this.v(c, u, mat, col));
  }
  /** a flat quad, anticlockwise from its outside */
  quad(a: V3, b: V3, c: V3, d: V3, mat: Mat, col: Col) {
    const u = unit(cross(sub(c, a), sub(d, b)));
    const i = [a, b, c, d].map((p) => this.v(p, u, mat, col));
    this.idx.push(i[0]!, i[1]!, i[2]!, i[0]!, i[2]!, i[3]!);
  }
  /** a sheet seen from both sides */
  sheet(a: V3, b: V3, c: V3, d: V3, mat: Mat, col: Col) {
    this.quad(a, b, c, d, mat, col);
    this.quad(d, c, b, a, mat, col);
  }
  /** a box about c: half sizes h along its axes X, Y, Z (right-handed) */
  obox(c: V3, h: V3, mat: Mat, col: Col, X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1], faces = 63) {
    const p = (x: number, y: number, z: number): V3 => add(c, add(mul(X, x * h[0]), add(mul(Y, y * h[1]), mul(Z, z * h[2]))));
    const F: V3[][] = [
      [p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), p(1, -1, 1)],
      [p(-1, 1, -1), p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1)],
      [p(1, 1, -1), p(-1, 1, -1), p(-1, 1, 1), p(1, 1, 1)],
      [p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1)],
      [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)],
      [p(-1, 1, -1), p(1, 1, -1), p(1, -1, -1), p(-1, -1, -1)],
    ];
    F.forEach((q, i) => {
      if (faces & (1 << i)) this.quad(q[0]!, q[1]!, q[2]!, q[3]!, mat, col);
    });
  }
  /** an upright box from its lowest corner to its highest (faces: bits +e −e +n −n top bottom) */
  box(lo: V3, hi: V3, mat: Mat, col: Col, faces = 63) {
    this.obox(mul(add(lo, hi), 0.5), mul(sub(hi, lo), 0.5), mat, col, undefined, undefined, undefined, faces);
  }
  /** axes about a member from a to b: along, across, its up */
  private frame(a: V3, b: V3, up?: V3): [V3, V3, V3] {
    const Z = unit(sub(b, a));
    const U: V3 = up ?? (Math.abs(Z[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1]);
    const X = unit(cross(U, Z));
    return [X, cross(Z, X), Z];
  }
  /** a rectangular member from a to b: w across, h along its up */
  beam(a: V3, b: V3, w: number, h: number, mat: Mat, col: Col, up?: V3, ends = true) {
    const [X, Y, Z] = this.frame(a, b, up);
    this.obox(mix(a, b, 0.5), [w / 2, h / 2, len(sub(b, a)) / 2], mat, col, X, Y, Z, ends ? 63 : 15);
  }
  /** a rolled steel section (an I) from a to b: its flanges w wide, h apart */
  ibeam(a: V3, b: V3, w: number, h: number, mat: Mat, col: Col, up?: V3) {
    const [X, Y, Z] = this.frame(a, b, up);
    const t = Math.max(0.02, h * 0.07);
    const L = len(sub(b, a)) / 2;
    const c = mix(a, b, 0.5);
    for (const s of [1, -1]) this.obox(add(c, mul(Y, (s * (h - t)) / 2)), [w / 2, t / 2, L], mat, col, X, Y, Z, 15);
    this.obox(c, [t / 2, h / 2 - t, L], mat, col, X, Y, Z, 3);
  }
  /** a round tube from a to b, smooth, open unless capped */
  tube(a: V3, b: V3, r: number, mat: Mat, col: Col, seg = 8, caps = false, r1 = r) {
    const [X, Y, Z] = this.frame(a, b);
    const ring = (p: V3, R: number) =>
      Array.from({ length: seg + 1 }, (_, k) => {
        const t = (2 * Math.PI * k) / seg;
        const d = add(mul(X, Math.cos(t)), mul(Y, Math.sin(t)));
        return this.v(add(p, mul(d, R)), d, mat, col);
      });
    const A = ring(a, r),
      B = ring(b, r1);
    for (let k = 0; k < seg; k++) this.idx.push(A[k]!, A[k + 1]!, B[k + 1]!, A[k]!, B[k + 1]!, B[k]!);
    if (!caps) return;
    for (const [p, R, s] of [
      [a, r, -1],
      [b, r1, 1],
    ] as const) {
      const n = mul(Z, s);
      const m = this.v(p, n, mat, col);
      const rim = Array.from({ length: seg + 1 }, (_, k) => {
        const t = (2 * Math.PI * k) / seg;
        return this.v(add(p, add(mul(X, R * Math.cos(t)), mul(Y, R * Math.sin(t)))), n, mat, col);
      });
      for (let k = 0; k < seg; k++) this.idx.push(m, ...(s > 0 ? [rim[k]!, rim[k + 1]!] : [rim[k + 1]!, rim[k]!]));
    }
  }
  /** a pipe through points, its elbows mitred by spheres' stand-in: a joint a little wider */
  pipe(path: readonly V3[], r: number, mat: Mat, col: Col, seg = 10) {
    for (let i = 0; i + 1 < path.length; i++) this.tube(path[i]!, path[i + 1]!, r, mat, col, seg, i === 0 || i + 2 === path.length);
    for (const p of path.slice(1, -1)) this.ball(p, r * 1.12, mat, col, seg, Math.max(4, seg >> 1));
  }
  /** a surface of revolution about the vertical through c: its profile (radius, height), from below up */
  lathe(c: V3, prof: readonly (readonly [number, number])[], mat: Mat, col: Col, seg = 32, crease = false) {
    const row = (r: number, z: number, nr: number, nz: number) =>
      Array.from({ length: seg + 1 }, (_, k) => {
        const t = (2 * Math.PI * k) / seg;
        const [x, y] = [Math.cos(t), Math.sin(t)];
        return this.v([c[0] + x * r, c[1] + y * r, c[2] + z], unit([x * nr, y * nr, nz]), mat, col);
      });
    const slope = (i: number): [number, number] => {
      const [r0, z0] = prof[i]!,
        [r1, z1] = prof[i + 1]!;
      const L = Math.hypot(r1 - r0, z1 - z0) || 1;
      return [(z1 - z0) / L, -(r1 - r0) / L];
    };
    for (let i = 0; i + 1 < prof.length; i++) {
      const s = slope(i);
      const at = (j: number): [number, number] => {
        const o = j === i ? i - 1 : i + 1;
        if (crease || o < 0 || o + 1 >= prof.length) return s;
        const q = slope(o);
        // (a corner over 40° stays one)
        return s[0] * q[0] + s[1] * q[1] < 0.77 ? s : [s[0] + q[0], s[1] + q[1]];
      };
      const A = row(prof[i]![0], prof[i]![1], ...at(i)),
        B = row(prof[i + 1]![0], prof[i + 1]![1], ...at(i + 1));
      for (let k = 0; k < seg; k++) {
        if (prof[i]![0] > 1e-6) this.idx.push(A[k]!, A[k + 1]!, B[k + 1]!);
        if (prof[i + 1]![0] > 1e-6) this.idx.push(A[k]!, B[k + 1]!, B[k]!);
      }
    }
  }
  ball(c: V3, r: number, mat: Mat, col: Col, seg = 24, rings = 12) {
    this.lathe(
      c,
      Array.from({ length: rings + 1 }, (_, i) => {
        const t = -Math.PI / 2 + (Math.PI * i) / rings;
        return [i === 0 || i === rings ? 0 : r * Math.cos(t), r * Math.sin(t)] as const;
      }),
      mat,
      col,
      seg,
    );
  }
  /** a floor: its top grated (or plain), its edge, its underside — holes cut out of it, [e0, e1, n0, n1] each */
  deck(
    lo: readonly [number, number],
    hi: readonly [number, number],
    u: number,
    t: number,
    mat: Mat,
    col: Col,
    holes: readonly (readonly [number, number, number, number])[] = [],
  ) {
    const es = [...new Set([lo[0], hi[0], ...holes.flatMap((h) => [h[0], h[1]])])]
      .filter((x) => x >= lo[0] && x <= hi[0])
      .sort((a, b) => a - b);
    const ns = [...new Set([lo[1], hi[1], ...holes.flatMap((h) => [h[2], h[3]])])]
      .filter((x) => x >= lo[1] && x <= hi[1])
      .sort((a, b) => a - b);
    const solid = (e: number, n: number) =>
      e > lo[0] && e < hi[0] && n > lo[1] && n < hi[1] && !holes.some((h) => e > h[0] && e < h[1] && n > h[2] && n < h[3]);
    for (let i = 0; i + 1 < es.length; i++)
      for (let j = 0; j + 1 < ns.length; j++) {
        const [e0, e1, n0, n1] = [es[i]!, es[i + 1]!, ns[j]!, ns[j + 1]!];
        const [e, n] = [(e0 + e1) / 2, (n0 + n1) / 2];
        if (!solid(e, n)) continue;
        const open = [!solid(e1 + 1e-4, n), !solid(e0 - 1e-4, n), !solid(e, n1 + 1e-4), !solid(e, n0 - 1e-4), true, true];
        this.box(
          [e0, n0, u - t],
          [e1, n1, u],
          mat,
          col,
          open.reduce((m, o, k) => m | (o ? 1 << k : 0), 0),
        );
      }
  }
  /** a handrail along a path (its deck's level): a top rail, a middle one, a toe board, its posts */
  rail(path: readonly V3[], mat: Mat, col: Col, h = 1.07) {
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i]!,
        b = path[i + 1]!;
      const L = len(sub(b, a));
      if (L < 0.2) continue;
      for (const z of [h, h * 0.52]) this.beam(add(a, [0, 0, z]), add(b, [0, 0, z]), 0.05, 0.05, mat, col, undefined, false);
      this.beam(add(a, [0, 0, 0.06]), add(b, [0, 0, 0.06]), 0.02, 0.12, mat, col, undefined, false);
      const n = Math.max(1, Math.round(L / 2));
      for (let k = i === 0 ? 0 : 1; k <= n; k++) {
        const p = mix(a, b, k / n);
        this.beam(p, add(p, [0, 0, h]), 0.05, 0.05, mat, col, undefined, false);
      }
    }
  }
  /** a flight of stairs from a up to b, w wide: its treads, its two strings, its handrails */
  stairs(a: V3, b: V3, w: number, tread: Mat, mat: Mat, col: Col) {
    const run: V3 = [b[0] - a[0], b[1] - a[1], 0];
    const D = unit(run),
      S = unit(cross(D, [0, 0, 1]));
    const n = Math.max(2, Math.round((b[2] - a[2]) / 0.2));
    for (let i = 1; i < n; i++) {
      const p = mix(a, b, i / n);
      this.obox(p, [len(run) / n / 1.8, w / 2, 0.025], tread, col, D, cross([0, 0, 1], D), [0, 0, 1], 63);
    }
    for (const s of [1, -1]) {
      const o = mul(S, (s * w) / 2);
      this.beam(add(a, o), add(b, o), 0.05, 0.28, mat, col);
      for (const z of [0.95, 0.5])
        this.beam(add(add(a, o), [0, 0, z]), add(add(b, o), [0, 0, z]), 0.045, 0.045, mat, col, undefined, false);
    }
  }
  /** a box truss from a to b: four chords (w across, h high), its bays braced both ways on each side */
  truss(a: V3, b: V3, w: number, h: number, bays: number, chord: number, web: number, mat: Mat, col: Col, faces = 15) {
    const [X, Y] = this.frame(a, b);
    const c = (t: number, x: number, y: number) => add(mix(a, b, t), add(mul(X, (x * w) / 2), mul(Y, (y * h) / 2)));
    const Q = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    for (const [x, y] of Q) this.beam(c(0, x, y), c(1, x, y), chord, chord, mat, col);
    for (let k = 0; k < 4; k++) {
      if (!(faces & (1 << k))) continue;
      const p = Q[k]!,
        q = Q[(k + 1) % 4]!;
      for (let i = 0; i <= bays; i++) {
        this.beam(c(i / bays, ...p), c(i / bays, ...q), web, web, mat, col, undefined, false);
        if (i < bays) this.beam(c((i + (i % 2)) / bays, ...p), c((i + 1 - (i % 2)) / bays, ...q), web, web, mat, col, undefined, false);
      }
    }
  }
  /** a wire hanging between two points, sagging by `sag` [m] at its middle */
  wire(a: V3, b: V3, sag: number, r: number, mat: Mat, col: Col, n = 16, seg = 4) {
    const at = (t: number) => add(mix(a, b, t), [0, 0, -4 * sag * t * (1 - t)]);
    for (let i = 0; i < n; i++) this.tube(at(i / n), at((i + 1) / n), r, mat, col, seg);
  }

  /** The vertices shared, the occlusion baked against this part and its surroundings, the file written (gzip). `about`: what stands
   *  round it, casting on it but not in it. */
  async write(file: string, about: readonly Pad[] = [], rays = 40, reach = 22): Promise<{ tris: number; bytes: number }> {
    const nv = this.mat.length;
    const key = new Map<string, number>();
    const map = new Uint32Array(nv);
    const keep: number[] = [];
    for (let i = 0; i < nv; i++) {
      const k = [this.pos[3 * i]!, this.pos[3 * i + 1]!, this.pos[3 * i + 2]!, this.nrm[3 * i]!, this.nrm[3 * i + 1]!, this.nrm[3 * i + 2]!]
        .map((x) => Math.round(x * 1000))
        .concat(this.mat[i]!, this.uv[2 * i]!, Math.round(this.uv[2 * i + 1]! * 255))
        .join();
      let j = key.get(k);
      if (j === undefined) {
        key.set(k, (j = keep.length));
        keep.push(i);
      }
      map[i] = j;
    }
    // the occlusion's surroundings
    const P: number[] = [],
      T: number[] = [];
    for (const m of [this, ...about]) {
      const o = P.length / 3;
      for (const x of m.pos) P.push(x);
      for (const x of m.idx) T.push(x + o);
    }
    const bvh = new TriBVH(new Float32Array(P), new Uint32Array(T));
    const dirs = Array.from({ length: rays }, (_, i) => {
      const z = Math.sqrt((i + 0.5) / rays),
        r = Math.sqrt(1 - z * z),
        t = i * 2.399963;
      return [r * Math.cos(t), r * Math.sin(t), z] as V3;
    });
    const F = new Float32Array(keep.length * 10);
    const ship = (a: number[], i: number): V3 => [-a[3 * i]!, a[3 * i + 2]!, a[3 * i + 1]!];
    keep.forEach((i, j) => {
      const n: V3 = [this.nrm[3 * i]!, this.nrm[3 * i + 1]!, this.nrm[3 * i + 2]!];
      const p: V3 = [this.pos[3 * i]!, this.pos[3 * i + 1]!, this.pos[3 * i + 2]!];
      const X = unit(cross(Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], n)),
        Y = cross(n, X);
      const o = add(p, mul(n, 0.03));
      let open = 0;
      for (const d of dirs) {
        const w = add(add(mul(X, d[0]), mul(Y, d[1])), mul(n, d[2]));
        const h = bvh.segment(o, add(o, mul(w, reach)));
        // (a wall far off takes less of the sky than one at hand)
        // (and a beam's own thickness hides less than its line says: steelwork stays open to the light)
        open += h ? 0.25 + 0.6 * h.t ** 0.4 : 1;
      }
      F.set(
        [...ship(this.pos, i), ...ship(this.nrm, i), this.mat[i]!, Math.min(open / rays, 0.999), this.uv[2 * i]!, this.uv[2 * i + 1]!],
        10 * j,
      );
    });
    const I = new Uint32Array(this.idx.map((i) => map[i]!));
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < keep.length; i++)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, F[10 * i + k]!);
        hi[k] = Math.max(hi[k]!, F[10 * i + k]!);
      }
    const buf = new ArrayBuffer(40 + F.byteLength + I.byteLength);
    new Uint8Array(buf, 0, 4).set(new TextEncoder().encode("TRFC"));
    new Uint32Array(buf, 4, 3).set([1, keep.length, I.length]);
    new Float32Array(buf, 16, 6).set([...lo, ...hi]);
    new Float32Array(buf, 40, F.length).set(F);
    new Uint32Array(buf, 40 + F.byteLength, I.length).set(I);
    const z = Bun.gzipSync(new Uint8Array(buf), { level: 9 });
    // (the same bytes at each build: gzip's date out)
    z.fill(0, 4, 8);
    await Bun.write(file, z);
    return { tris: I.length / 3, bytes: z.length };
  }
}

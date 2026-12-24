// The parts of the craft one sits in that the view holds. From its cockpit the A320 was drawn whole — its flight deck's 441 000
// triangles and its hull's 106 000, some 38 000 of them in the view —, in the depth, in the colour and in its own mask (24 Dec 2026).
// Its triangles in short runs, each within a sphere in its part's own frame (its rig moves the part: the sphere goes with it); an image
// draws the runs whose sphere meets the view's pyramid, in the mesh's own order. Conservative: a run left out has no point in the image.
// Never the shadow map's: what is behind the eye still casts there.

/** the triangles of a run at most */
const RUN = 128;
/** two kept runs this near [triangles] drawn in one go: fewer draws */
const JOIN = 256;
/** [m] round every sphere: the float32's rounding in the shader, the refraction's lift at a metre */
const PAD = 0.05;

const W = 6;

export class ShipCull {
  /** a run: its first index, its indices, its part (−1: always drawn), its sphere (centre, radius) — by `W` numbers and `R` numbers */
  private readonly runs: Int32Array;
  private readonly balls: Float64Array;
  readonly count: number;

  /**
   * The mesh's opaque triangles (idx up to `solid`), `verts` by 10 numbers a vertex: its place, its normal, its material, its part and
   * its occlusion in one (the part the integer), its picture's place. `posed(mat)`: a material its part's map alone moves — a run with
   * another, or a triangle across two parts, is always drawn.
   */
  constructor(verts: Float32Array, idx: Uint32Array, solid: number, posed: (mat: number) => boolean) {
    const runs: number[] = [];
    const balls: number[] = [];
    const part = (t: number) => {
      const p = Math.floor(verts[10 * idx[t]! + 7]!);
      for (let k = 0; k < 3; k++) {
        const v = 10 * idx[t + k]!;
        if (Math.floor(verts[v + 7]!) !== p || !posed(verts[v + 6]!)) return -1;
      }
      return p;
    };
    let at = 0;
    while (at < solid) {
      const p = part(at);
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      let end = at;
      while (end < solid && end - at < 3 * RUN && part(end) === p) {
        for (let k = 0; k < 3; k++)
          for (let j = 0; j < 3; j++) {
            const x = verts[10 * idx[end + k]! + j]!;
            if (x < lo[j]!) lo[j] = x;
            if (x > hi[j]!) hi[j] = x;
          }
        end += 3;
      }
      const c = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2);
      let r = 0;
      for (let i = at; i < end; i++) {
        const v = 10 * idx[i]!;
        r = Math.max(r, Math.hypot(verts[v]! - c[0]!, verts[v + 1]! - c[1]!, verts[v + 2]! - c[2]!));
      }
      runs.push(at, end - at, p);
      balls.push(c[0]!, c[1]!, c[2]!, r, 0, 0);
      at = end;
    }
    this.runs = new Int32Array(runs);
    this.balls = new Float64Array(balls);
    this.count = runs.length / 3;
  }

  /**
   * The indices to draw, [first, count] after [first, count], in the mesh's order. `inst`: the instance records (20 numbers each, a
   * column-major map first), `at` the craft's, `parts` its first part's; the view's half-width and half-height at a metre; `slack` [m]:
   * how far a vertex can be from where its part's map puts it (the wings' bend).
   */
  visible(inst: Float32Array, at: number, parts: number, tanX: number, tanY: number, slack = 0, out: number[] = []): number[] {
    out.length = 0;
    const M = at * 20;
    const nx = 1 / Math.hypot(1, tanX);
    const ny = 1 / Math.hypot(1, tanY);
    for (let i = 0; i < this.count; i++) {
      const first = this.runs[3 * i]!;
      const n = this.runs[3 * i + 1]!;
      const p = this.runs[3 * i + 2]!;
      if (p >= 0) {
        const P = (parts + p) * 20;
        const b = i * W;
        const x = this.balls[b]!;
        const y = this.balls[b + 1]!;
        const z = this.balls[b + 2]!;
        const qx = inst[P]! * x + inst[P + 4]! * y + inst[P + 8]! * z + inst[P + 12]!;
        const qy = inst[P + 1]! * x + inst[P + 5]! * y + inst[P + 9]! * z + inst[P + 13]!;
        const qz = inst[P + 2]! * x + inst[P + 6]! * y + inst[P + 10]! * z + inst[P + 14]!;
        const cx = inst[M]! * qx + inst[M + 4]! * qy + inst[M + 8]! * qz + inst[M + 12]!;
        const cy = inst[M + 1]! * qx + inst[M + 5]! * qy + inst[M + 9]! * qz + inst[M + 13]!;
        const cz = inst[M + 2]! * qx + inst[M + 6]! * qy + inst[M + 10]! * qz + inst[M + 14]!;
        // (what the two maps can stretch a length by, at most: their columns' lengths together)
        const r = this.balls[b + 3]! * stretch(inst, P) * stretch(inst, M) + slack + PAD;
        if (cz < -r || (Math.abs(cx) - tanX * cz) * nx > r || (Math.abs(cy) - tanY * cz) * ny > r) continue;
      }
      const k = out.length;
      if (k && first - (out[k - 2]! + out[k - 1]!) <= 3 * JOIN) out[k - 1] = first + n - out[k - 2]!;
      else out.push(first, n);
    }
    return out;
  }
}

/** the most a map can stretch a length by: 1 for a turn (its columns' lengths each within a thousandth of 1), else their root sum square */
function stretch(m: Float32Array, at: number): number {
  let sum = 0;
  let turn = true;
  for (let c = 0; c < 3; c++) {
    const q = m[at + 4 * c]! ** 2 + m[at + 4 * c + 1]! ** 2 + m[at + 4 * c + 2]! ** 2;
    sum += q;
    if (Math.abs(q - 1) > 2e-3) turn = false;
  }
  return turn ? 1.01 : Math.sqrt(sum);
}

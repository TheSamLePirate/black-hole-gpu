// The far buildings' blocks that reach the buildings' shadow map (scenery-raster.ts encodeShadow): the map spans ±900 m round the
// camera, the pool holds a whole region's cells — every place of it was drawn from the Sun (6 144 blocks × 256 × 54 vertices, 11.5 ms
// a redraw on the M1 Max, 24 Dec 2026, a hitch each 128 m flown). Each block's box is kept here as it is uploaded, in its cell's
// frame; a redraw keeps the blocks whose box meets the map's square, seen along the Sun. Conservative: a block left out has no
// vertex in the square — the same map to the bit. The depth cuts nothing (sunClip clamps it).

/** what a block's box holds: its cell's metres (east, north), its known grounds and heights, its unknown grounds' heights */
const W = 9;
/** [m] over the box: the f32 maths of the shader, a cell's tilt against the scene's horizontal */
const MARGIN_M = 5;

export class FarShadowCull {
  private box: Float64Array;
  private slotOf: Int32Array;
  private countOf: Uint16Array;
  private frames: Float32Array;
  constructor(
    readonly blocks: number,
    slots: number,
  ) {
    this.box = new Float64Array(blocks * W);
    this.slotOf = new Int32Array(blocks);
    this.countOf = new Uint16Array(blocks);
    this.frames = new Float32Array(slots * 16);
  }
  /** block b: n records from `first` of a cell's words (12 a building — building-cells.ts), in its cell's slot */
  upload(b: number, words: Uint32Array, first: number, n: number, slot: number) {
    const f = new Float32Array(words.buffer, words.byteOffset, words.length);
    const B = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity, 0, 0, 0];
    for (let i = first; i < first + n; i++) {
      const o = i * 12;
      const eave = f[o + 3]!,
        roof = f[o + 4]!;
      if (!(eave + roof > 0)) continue; // (masked: the shader draws none of it)
      const sides = words[o + 5]!;
      const r = Math.hypot((sides & 0xffff) * 0.1, (sides >>> 16) * 0.1);
      B[0] = Math.min(B[0]!, f[o]! - r);
      B[1] = Math.max(B[1]!, f[o]! + r);
      B[2] = Math.min(B[2]!, f[o + 1]! - r);
      B[3] = Math.max(B[3]!, f[o + 1]! + r);
      const lo = Math.min(0, eave),
        hi = Math.max(eave, eave + roof);
      // (its ground the source's — RecordFlag.GroundKnown —, else the relief's plane under its cell: the frame's)
      if ((words[o + 6]! >>> 24) & 8) {
        B[4] = Math.min(B[4]!, f[o + 2]! + lo);
        B[5] = Math.max(B[5]!, f[o + 2]! + hi);
      } else {
        B[6] = Math.min(B[6]!, lo);
        B[7] = Math.max(B[7]!, hi);
        B[8] = 1;
      }
    }
    this.box.set(B, b * W);
    this.slotOf[b] = slot;
    this.countOf[b] = n;
  }
  clear(b: number) {
    this.countOf[b] = 0;
  }
  /** a cell's frame as the shader has it: its origin (w: its fade-in, < 0 hidden), its axes (w: the relief's plane) */
  frame(slot: number, f: Float32Array) {
    this.frames.set(f, slot * 16);
  }
  /** the records to draw into the Sun's view `sun` (right and up, each with its half-extent; towards the Sun; the centre): runs of
   *  the pool's places [first, count] */
  runs(sun: ArrayLike<number>): [number, number][] {
    const out: [number, number][] = [];
    for (let b = 0; b < this.blocks; b++) {
      const n = this.countOf[b]!;
      if (!n || !this.meets(b, sun)) continue;
      const last = out[out.length - 1];
      if (last && last[0] + last[1] === b * 256) last[1] += n;
      else out.push([b * 256, n]);
    }
    return out;
  }
  private meets(b: number, sun: ArrayLike<number>): boolean {
    const o = b * W,
      B = this.box,
      c = this.slotOf[b]! * 16,
      F = this.frames;
    const e0 = B[o]!,
      e1 = B[o + 1]!,
      n0 = B[o + 2]!,
      n1 = B[o + 3]!;
    if (e0 > e1 || F[c + 3]! < 0) return false; // (nothing standing in it, or its cell the near meshes')
    let g0 = B[o + 4]!,
      g1 = B[o + 5]!;
    if (B[o + 8]) {
      const se = F[c + 11]!,
        sn = F[c + 15]!;
      g0 = Math.min(g0, F[c + 7]! + Math.min(se * e0, se * e1) + Math.min(sn * n0, sn * n1) + B[o + 6]!);
      g1 = Math.max(g1, F[c + 7]! + Math.max(se * e0, se * e1) + Math.max(sn * n0, sn * n1) + B[o + 7]!);
    }
    for (const a of [0, 4]) {
      const x = sun[a]!,
        y = sun[a + 1]!,
        z = sun[a + 2]!;
      const at = (F[c]! - sun[12]!) * x + (F[c + 1]! - sun[13]!) * y + (F[c + 2]! - sun[14]!) * z;
      const E = F[c + 4]! * x + F[c + 5]! * y + F[c + 6]! * z,
        N = F[c + 8]! * x + F[c + 9]! * y + F[c + 10]! * z,
        U = F[c + 12]! * x + F[c + 13]! * y + F[c + 14]! * z;
      const lo = at + Math.min(E * e0, E * e1) + Math.min(N * n0, N * n1) + Math.min(U * g0, U * g1);
      const hi = at + Math.max(E * e0, E * e1) + Math.max(N * n0, N * n1) + Math.max(U * g0, U * g1);
      const h = sun[a + 3]! + MARGIN_M;
      if (lo > h || hi < -h) return false;
    }
    return true;
  }
}

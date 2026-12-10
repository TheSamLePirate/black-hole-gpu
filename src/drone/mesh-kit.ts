// The drones' models' common kit (PLAN-DRONE-SIM-AAA DS2c): the primitives the replayed drone's quad (gis/drone-model.ts) and the
// flown drones' frames (drone/model.ts) are made of — quads wound to face their normals, boxes of any orientation, capped
// cylinders, open tubes (a whoop's ducts), flat discs (the rotors' dithered blur) —, their vertices in the craft pass's common
// layout: 10 floats (place, normal, material 90 — a flat colour, its sRGB in its UV —, its alpha word in the ao slot: 1 opaque,
// 4 + coverage dithered by ship.wgsl gisKeep). Pure: no GPU, no game state.

export type V3 = [number, number, number];
/** an sRGB colour as material 90 reads it: (r + 256 g, b / 255) */
export type Colour = [number, number];

export const col = (r: number, g: number, b: number): Colour => [r + 256 * g, b / 255];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const unit = (a: V3): V3 => scale(a, 1 / (Math.hypot(...a) || 1));

export interface MeshOut {
  verts: Float32Array;
  idx: Uint32Array;
  tris: number;
}

export class MeshKit {
  readonly v: number[] = [];
  readonly ix: number[] = [];

  private vert(p: V3, n: V3, c: Colour, word: number) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], 90, word, c[0], c[1]);
  }

  /** a quad (its four corners in order), its normal, its colour, its alpha word (1: opaque) — wound to face its normal */
  quad(q: V3[], n: V3, c: Colour, word = 1) {
    const b = this.v.length / 10;
    for (const p of q) this.vert(p, n, c, word);
    const ok =
      dot(
        cross(
          [q[1]![0] - q[0]![0], q[1]![1] - q[0]![1], q[1]![2] - q[0]![2]],
          [q[2]![0] - q[0]![0], q[2]![1] - q[0]![1], q[2]![2] - q[0]![2]],
        ),
        n,
      ) > 0;
    if (ok) this.ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
    else this.ix.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }

  /** a box: its centre and its three half-axes (any orientation, at right angles) */
  box(c: V3, a: V3, b: V3, d: V3, colour: Colour) {
    for (const [u, s, t] of [
      [a, b, d],
      [b, d, a],
      [d, a, b],
    ] as [V3, V3, V3][])
      for (const sg of [1, -1]) {
        const f = add(c, scale(u, sg));
        this.quad(
          [add(add(f, s), t), add(add(f, s), scale(t, -1)), add(add(f, scale(s, -1)), scale(t, -1)), add(add(f, scale(s, -1)), t)],
          unit(scale(u, sg)),
          colour,
        );
      }
  }

  /** two unit vectors across the axis `ax` (unit), the second ax × first */
  private static across(ax: V3): [V3, V3] {
    const e1 = unit(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    return [e1, cross(ax, e1)];
  }

  /** a flat fan at `c0`, normal `nn`, its rim at `ring(k)` (k = 0…n−1) around it, wound to face `nn` */
  private fan(c0: V3, nn: V3, ring: (k: number) => V3, n: number, colour: Colour, word = 1) {
    const b = this.v.length / 10;
    this.vert(c0, nn, colour, word);
    for (let k = 0; k < n; k++) this.vert(add(c0, ring(k)), nn, colour, word);
    for (let k = 0; k < n; k++) {
      const i0 = b + 1 + k,
        i1 = b + 1 + ((k + 1) % n);
      if (dot(cross(ring(k), ring(k + 1)), nn) > 0) this.ix.push(b, i0, i1);
      else this.ix.push(b, i1, i0);
    }
  }

  /** a cylinder along `ax` (unit): its base's centre, radius, height, sides; its top capped (the bottom too when asked) */
  cylinder(base: V3, ax: V3, r: number, h: number, n: number, colour: Colour, bottom = true) {
    const [e1, e2] = MeshKit.across(ax);
    const ring = (k: number): V3 => {
      const a = (2 * Math.PI * k) / n;
      return add(scale(e1, r * Math.cos(a)), scale(e2, r * Math.sin(a)));
    };
    const top = add(base, scale(ax, h));
    for (let k = 0; k < n; k++) {
      const p = ring(k),
        q = ring(k + 1);
      this.quad([add(base, p), add(base, q), add(top, q), add(top, p)], unit(add(p, q)), colour);
    }
    this.fan(top, ax, ring, n, colour);
    if (bottom) this.fan(base, scale(ax, -1), ring, n, colour);
  }

  /** an open tube along `ax` (unit) — a duct —: its base's centre, outer and inner radii, height, sides; its outer and inner walls,
   *  its two rims */
  tube(base: V3, ax: V3, rOut: number, rIn: number, h: number, n: number, colour: Colour) {
    const [e1, e2] = MeshKit.across(ax);
    const dir = (k: number): V3 => {
      const a = (2 * Math.PI * k) / n;
      return add(scale(e1, Math.cos(a)), scale(e2, Math.sin(a)));
    };
    const top = add(base, scale(ax, h));
    for (let k = 0; k < n; k++) {
      const p = dir(k),
        q = dir(k + 1);
      const out = unit(add(p, q));
      this.quad([add(base, scale(p, rOut)), add(base, scale(q, rOut)), add(top, scale(q, rOut)), add(top, scale(p, rOut))], out, colour);
      this.quad(
        [add(base, scale(p, rIn)), add(base, scale(q, rIn)), add(top, scale(q, rIn)), add(top, scale(p, rIn))],
        scale(out, -1),
        colour,
      );
      for (const [c0, nn] of [
        [top, ax],
        [base, scale(ax, -1)],
      ] as [V3, V3][])
        this.quad([add(c0, scale(p, rIn)), add(c0, scale(q, rIn)), add(c0, scale(q, rOut)), add(c0, scale(p, rOut))], nn, colour);
    }
  }

  /** a flat disc (both faces) at `c`, normal up (+y), its alpha word */
  disc(c: V3, r: number, n: number, colour: Colour, word: number) {
    for (const nn of [
      [0, 1, 0],
      [0, -1, 0],
    ] as V3[]) {
      const b = this.v.length / 10;
      this.vert(c, nn, colour, word);
      for (let k = 0; k < n; k++) {
        const a = (2 * Math.PI * k) / n;
        this.vert([c[0] + r * Math.cos(a), c[1], c[2] + r * Math.sin(a)], nn, colour, word);
      }
      for (let k = 0; k < n; k++) {
        const i0 = b + 1 + k,
          i1 = b + 1 + ((k + 1) % n);
        if (nn[1] > 0) this.ix.push(b, i1, i0);
        else this.ix.push(b, i0, i1);
      }
    }
  }

  done(): MeshOut {
    return { verts: new Float32Array(this.v), idx: new Uint32Array(this.ix), tris: this.ix.length / 3 };
  }
}

// What a craft, a wheel or a walker stands on at a launch pad (docs/PLAN-NAVETTE-HELICOPTERES.md N5): the mound's own triangles — the
// meshes' (layout.ts moundTriangles) — and the launcher's deck over them. The flame trench is a hole there, its floor its own level. Pure.
import { HOLES, MLP, moundTriangles, type V3 } from "./layout";

interface Face {
  p: [V3, V3, V3];
  n: V3;
  box: [number, number, number, number];
}
let faces: Face[] | null = null;
function mound(): Face[] {
  return (faces ??= moundTriangles().map(({ p }) => {
    const [a, b, c] = p;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const,
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    const xs = p.map((q) => q[0]),
      ys = p.map((q) => q[1]);
    return { p, n: [n[0] / l, n[1] / l, n[2] / l], box: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] };
  }));
}

export interface PadGround {
  /** its height in the pad's frame [m] and its normal there */
  u: number;
  n: V3;
  on: "mound" | "launcher";
}
/** The highest pad surface at (e, n) at or under `from` [m] — `from` a little over the feet: under the launcher, the hardstand —; null: none. */
export function padGround(e: number, n: number, from = Infinity): PadGround | null {
  let best: PadGround | null = null;
  if (
    from >= MLP.top - 0.5 &&
    Math.abs(e) <= MLP.halfE &&
    Math.abs(n) <= MLP.halfN &&
    !HOLES.some((h) => e > h[0] && e < h[1] && n > h[2] && n < h[3])
  )
    return { u: MLP.top, n: [0, 0, 1], on: "launcher" };
  for (const f of mound()) {
    if (e < f.box[0] || e > f.box[1] || n < f.box[2] || n > f.box[3] || f.n[2] < 1e-3) continue;
    const [a, b, c] = f.p;
    const side = (p: V3, q: V3) => (q[0] - p[0]) * (n - p[1]) - (q[1] - p[1]) * (e - p[0]);
    if (side(a, b) < -1e-6 || side(b, c) < -1e-6 || side(c, a) < -1e-6) continue;
    const u = a[2] - (f.n[0] * (e - a[0]) + f.n[1] * (n - a[1])) / f.n[2];
    if (u <= from && (!best || u > best.u)) best = { u, n: f.n, on: "mound" };
  }
  return best;
}

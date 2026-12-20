// The towers' and modern landmarks' parts (docs/MONUMENTS.md): window strips on a block, banded blocks, a surface of revolution
// cut in twisted strips of two materials, the plan of a Y — built on mesh.ts, metres, east-north-up.

import { type Mesh, type P2, type V3, ccw } from "./mesh";

/** the plan of a Y: three arms of width w reaching L from the centre, the first toward `phase` degrees off east */
export function yPlan(L: number, w: number, phase = 90, tipSides = 4): P2[] {
  const out: P2[] = [];
  const D = Math.PI / 180;
  for (let k = 0; k < 3; k++) {
    const a = (phase + 120 * k) * D;
    const d: P2 = [Math.cos(a), Math.sin(a)],
      p: P2 = [-d[1], d[0]];
    const tip = L - w / 2;
    // the arm's right side, its round tip, its left side
    for (let s = 0; s <= tipSides; s++) {
      const t = -Math.PI / 2 + (Math.PI * s) / tipSides;
      out.push([
        d[0] * (tip + (w / 2) * Math.cos(t)) + p[0] * (w / 2) * Math.sin(t),
        d[1] * (tip + (w / 2) * Math.cos(t)) + p[1] * (w / 2) * Math.sin(t),
      ]);
    }
    // the valley between this arm and the next
    const v = a + 60 * D,
      r = w / 2 / Math.sin(60 * D);
    out.push([r * Math.cos(v), r * Math.sin(v)]);
  }
  return out;
}

/**
 * Dark window strips on the faces of a polygon prism from z0 to z1: on each edge, strips of width w every `step` metres, proud by
 * `proud` (the piers between them the prism's own material).
 */
export function strips(M: Mesh, m: number, poly: P2[], z0: number, z1: number, step: number, w: number, proud = 0.15): void {
  const p = ccw(poly);
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!,
      b = p[(i + 1) % p.length]!;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.floor((L - step * 0.5) / step);
    if (n < 1) continue;
    const t: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
      o: P2 = [t[1], -t[0]];
    const pad = (L - (n - 1) * step) / 2;
    for (let k = 0; k < n; k++) {
      const s = pad + k * step;
      const c0: P2 = [a[0] + t[0] * (s - w / 2), a[1] + t[1] * (s - w / 2)],
        c1: P2 = [a[0] + t[0] * (s + w / 2), a[1] + t[1] * (s + w / 2)];
      const q = (c: P2, d: number): P2 => [c[0] + o[0] * d, c[1] + o[1] * d];
      M.prism(m, [q(c0, -0.05), q(c1, -0.05), q(c1, proud), q(c0, proud)], z0, z1);
    }
  }
}

/**
 * A surface of revolution (profile [radius, z] bottom to top) cut in `n` sectors, each of the material `pick(k)` — the sectors
 * twisted by `twist(z)` degrees: spirals. Flat facets (a diagrid's look); its ends capped.
 */
export function twistedLathe(
  M: Mesh,
  mats: (k: number) => number,
  profile: P2[],
  n: number,
  twist: (z: number) => number,
  capMat?: number,
): void {
  const D = Math.PI / 180;
  const pt = (j: number, i: number): V3 => {
    const [r, z] = profile[j]!;
    const a = (360 * i) / n + twist(z);
    return [r * Math.cos(a * D), r * Math.sin(a * D), z];
  };
  for (let i = 0; i < n; i++)
    for (let j = 0; j + 1 < profile.length; j++) {
      const a = pt(j, i),
        b = pt(j, i + 1),
        c = pt(j + 1, i + 1),
        d = pt(j + 1, i);
      const m = mats(i);
      if (profile[j + 1]![0] < 1e-6) M.face(m, [a, b, c]);
      else if (profile[j]![0] < 1e-6) M.face(m, [a, c, d]);
      else {
        M.face(m, [a, b, c]);
        M.face(m, [a, c, d]);
      }
    }
  const cm = capMat ?? mats(0);
  if (profile[0]![0] > 1e-6) M.face(cm, Array.from({ length: n }, (_, i) => pt(0, i)).reverse());
  const last = profile.length - 1;
  if (profile[last]![0] > 1e-6)
    M.face(
      cm,
      Array.from({ length: n }, (_, i) => pt(last, i)),
    );
}

/** a polygon scaled about a point */
export const scaleAbout = (poly: P2[], c: P2, k: number): P2[] => poly.map((p) => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]);

// What the builders of SOHO's models share (build-soho-model.ts, build-atlas-model.ts): parametric surfaces — boxes, turned profiles, tubes,
// cables, creased blankets — gathered in one mesh, and the sky's share baked in its vertices.

export type V = [number, number, number];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: V): V => mul(a, 1 / (Math.hypot(...a) || 1));

// ------------------------------------------------------------------------------------ the blankets' creases
export const hash = (x: number, y: number, z: number, k: number) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Folded cloth: the highest of the tilted planes of the cells around — flats meeting on sharp ridges. In [−1, 1] or so. */
export function folds(p: V, size: number, seed: number): number {
  const q: V = mul(p, 1 / size);
  const c = q.map(Math.floor) as V;
  let best = -1e9;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (let k = -1; k <= 1; k++) {
        const x = c[0] + i;
        const y = c[1] + j;
        const z = c[2] + k;
        const o: V = [x + hash(x, y, z, seed), y + hash(x, y, z, seed + 1), z + hash(x, y, z, seed + 2)];
        const g: V = [hash(x, y, z, seed + 3) - 0.5, hash(x, y, z, seed + 4) - 0.5, hash(x, y, z, seed + 5) - 0.5];
        const d = sub(q, o);
        const h = 1.5 * dot(d, g) - 0.55 * dot(d, d) + 0.25 * hash(x, y, z, seed + 6);
        if (h > best) best = h;
      }
  return best;
}
export const crease = (p: V, amp: number, seed: number) =>
  amp * (0.62 * folds(p, 0.17, seed) - 0.5 * folds(add(p, [3.1, 7.7, 1.3]), 0.24, seed + 11) + 0.3 * folds(p, 0.075, seed + 23));

// ------------------------------------------------------------------------------------ the mesh
export interface Mat {
  part: string;
  kind: number;
  col: V;
  /** its creases' depth [m] (0: a hard surface) */
  amp?: number;
  seed?: number;
  /** its grid's step [m] */
  step?: number;
}
export const vp: number[] = [];
export const vn: number[] = [];
export const vm: number[] = [];
export const mats: Mat[] = [];
export const ix: number[] = [];

/** A surface p(u, v), u and v in [0, 1], on nu × nv cells, creased along its normal (none at its edges unless `free`). */
export function surface(
  m: Mat,
  f: (u: number, v: number) => V,
  nu: number,
  nv: number,
  o: { free?: boolean; flip?: boolean; wrap?: boolean } = {},
) {
  const mi = mats.push(m) - 1;
  const e = 1e-4;
  const flat = (u: number, v: number): V => {
    const u0 = Math.min(Math.max(u, e), 1 - e);
    const v0 = Math.min(Math.max(v, e), 1 - e);
    const n = unit(cross(sub(f(u0 + e, v0), f(u0 - e, v0)), sub(f(u0, v0 + e), f(u0, v0 - e))));
    return o.flip ? mul(n, -1) : n;
  };
  const amp = m.amp ?? 0;
  const at = (u: number, v: number): V => {
    const p = f(u, v);
    if (!amp) return p;
    const edge = (x: number) => Math.min(1, Math.max(0, Math.min(x, 1 - x)) / 0.06);
    const k = o.free ? 1 : o.wrap ? edge(v) : edge(u) * edge(v);
    return add(p, flat(u, v), crease(p, amp, m.seed ?? 1) * k + 0.25 * amp * k);
  };
  const base = vp.length / 3;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const v = j / nv;
      const p = at(u, v);
      let n: V;
      if (amp) {
        const du = 0.35 / nu;
        const dv = 0.35 / nv;
        const wrapU = (x: number) => (o.wrap ? x : Math.min(1, Math.max(0, x)));
        n = unit(cross(sub(at(wrapU(u + du), v), at(wrapU(u - du), v)), sub(at(u, Math.min(1, v + dv)), at(u, Math.max(0, v - dv)))));
        if (o.flip) n = mul(n, -1);
      } else n = flat(u, v);
      vp.push(...p);
      vn.push(...n);
      vm.push(mi);
    }
  const w = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = base + j * w + i;
      const q = [a, a + 1, a + w + 1, a, a + w + 1, a + w];
      if (o.flip) q.reverse();
      ix.push(...q);
    }
}
export const cells = (len: number, step: number) => Math.max(1, Math.round(len / step));

/** A flat or slightly creased rectangle: centre c, half-sides a and b (vectors), its normal a × b */
export function sheet(m: Mat, c: V, a: V, b: V) {
  const s = m.step ?? (m.amp ? 0.03 : 9);
  surface(m, (u, v) => add(add(c, a, 2 * u - 1), b, 2 * v - 1), cells(2 * Math.hypot(...a), s), cells(2 * Math.hypot(...b), s));
}
/** A box on a frame (centre, axes, half-sides), its edges cut at r [m]; `skip`: faces left open ("+x", "-y"…) */
export function box(m: Mat, c: V, h: V, o: { ax?: [V, V, V]; r?: number; skip?: string[] } = {}) {
  const ax =
    o.ax ??
    ([
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ] as [V, V, V]);
  const r = Math.min(o.r ?? 0.006, 0.45 * Math.min(...h));
  const faces: [number, number][] = [
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [2, 1],
    [2, -1],
  ];
  const names = "xyz";
  for (const [k, s] of faces) {
    if (o.skip?.includes(`${s > 0 ? "+" : "-"}${names[k]}`)) continue;
    const i = (k + 1) % 3;
    const j = (k + 2) % 3;
    const cc = add(c, ax[k]!, s * h[k]!);
    sheet(m, cc, mul(ax[i]!, (h[i]! - r) * s), mul(ax[j]!, h[j]! - r));
  }
  // the cut edges and corners (hard: the blanket's seams)
  const e: Mat = { ...m, amp: 0 };
  for (let k = 0; k < 3; k++) {
    const i = (k + 1) % 3;
    const j = (k + 2) % 3;
    for (const si of [1, -1])
      for (const sj of [1, -1]) {
        const mid = add(add(c, ax[i]!, si * (h[i]! - r / 2)), ax[j]!, sj * (h[j]! - r / 2));
        const across = mul(add(mul(ax[i]!, si), ax[j]!, -sj), r / 2);
        const along = mul(ax[k]!, (h[k]! - r) * si * sj);
        sheet(e, mid, across, along);
      }
  }
}
/** A frame with the given x axis (its third axis near `up`) */
export function frame(d: V, up: V = [0, 0, 1]): [V, V, V] {
  const x = unit(d);
  const u = Math.abs(dot(x, up)) > 0.95 ? ([0, 1, 0] as V) : up;
  const y = unit(cross(u, x));
  return [x, y, cross(x, y)];
}
/** A turned profile about an axis from `o` along `d`: [along, radius] points, `n` sides */
export function lathe(m: Mat, o: V, d: V, prof: [number, number][], n = 32, inside = false) {
  const [x, y, z] = frame(d);
  for (let i = 0; i + 1 < prof.length; i++) {
    const [a0, r0] = prof[i]!;
    const [a1, r1] = prof[i + 1]!;
    const len = Math.hypot(a1 - a0, r1 - r0);
    if (len < 1e-6) continue;
    const s = m.step ?? 0.03;
    const nu = m.amp ? Math.max(n, cells(2 * Math.PI * Math.max(r0, r1), s)) : n;
    surface(
      m,
      (u, v) => {
        const t = 2 * Math.PI * u;
        const r = r0 + (r1 - r0) * v;
        return add(add(add(o, x, a0 + (a1 - a0) * v), y, r * Math.cos(t)), z, r * Math.sin(t));
      },
      nu,
      m.amp ? cells(len, s) : 1,
      { wrap: true, flip: !inside },
    );
  }
}
export const tube = (m: Mat, a: V, b: V, r: number, n = 12, caps = true) => {
  const L = Math.hypot(...sub(b, a));
  lathe(
    m,
    a,
    sub(b, a),
    caps
      ? [
          [0, 0],
          [0, r],
          [L, r],
          [L, 0],
        ]
      : [
          [0, r],
          [L, r],
        ],
    n,
  );
};
/** A disc facing d */
export const disc = (m: Mat, c: V, d: V, r: number, n = 32) =>
  lathe(
    m,
    c,
    d,
    [
      [0, r],
      [0, 0],
    ],
    n,
  );
/** A cable through points (a smooth curve) */
export function cable(m: Mat, pts: V[], r: number) {
  const at = (t: number): V => {
    const k = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
    const x = t * (pts.length - 1) - k;
    const P = (i: number) => pts[Math.min(pts.length - 1, Math.max(0, i))]!;
    const [a, b, c, d] = [P(k - 1), P(k), P(k + 1), P(k + 2)];
    return [0, 1, 2].map(
      (i) =>
        0.5 *
        (2 * b[i]! +
          (c[i]! - a[i]!) * x +
          (2 * a[i]! - 5 * b[i]! + 4 * c[i]! - d[i]!) * x * x +
          (3 * b[i]! - a[i]! - 3 * c[i]! + d[i]!) * x ** 3),
    ) as V;
  };
  surface(
    m,
    (u, v) => {
      const t = Math.min(0.999, Math.max(0.001, v));
      const [, y, z] = frame(sub(at(Math.min(1, t + 0.01)), at(Math.max(0, t - 0.01))), [0.31, 0.2, 0.93]);
      return add(add(at(v), y, r * Math.cos(2 * Math.PI * u)), z, r * Math.sin(2 * Math.PI * u));
    },
    7,
    (pts.length - 1) * 8,
    { wrap: true, flip: true },
  );
}

// ------------------------------------------------------------------------------------ the sky's share (ambient occlusion)
/** For each vertex, the share of the sky its surface sees through the mesh, 2.5 m about it (48 rays, cosine-weighted). `seen(v)`: which
 *  triangles may hide it (null: all). */
export function bakeSky(seen: (v: number) => ((tri: number) => boolean) | null): Float32Array {
  const NV = vp.length / 3;
  const P = Float32Array.from(vp);
  const N = Float32Array.from(vn);
  const I = Uint32Array.from(ix);
  const NT = I.length / 3;
  /** a tree of boxes over the triangles, 4 per leaf (median split) */
  const order = Uint32Array.from({ length: NT }, (_, i) => i);
  const cen = new Float32Array(NT * 3);
  for (let t = 0; t < NT; t++)
    for (let k = 0; k < 3; k++) cen[3 * t + k] = (P[3 * I[3 * t]! + k]! + P[3 * I[3 * t + 1]! + k]! + P[3 * I[3 * t + 2]! + k]!) / 3;
  const nodeBox: number[] = [];
  const nodeA: number[] = [];
  const nodeB: number[] = [];
  function build(a: number, b: number): number {
    const id = nodeA.length;
    const lo = [1e9, 1e9, 1e9];
    const hi = [-1e9, -1e9, -1e9];
    for (let i = a; i < b; i++)
      for (let c = 0; c < 3; c++) {
        const v = 3 * I[3 * order[i]! + c]!;
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k]!, P[v + k]!);
          hi[k] = Math.max(hi[k]!, P[v + k]!);
        }
      }
    nodeBox.push(...lo, ...hi);
    nodeA.push(0);
    nodeB.push(0);
    if (b - a <= 4) {
      nodeA[id] = -1 - a;
      nodeB[id] = b;
      return id;
    }
    const w = [0, 1, 2].map((k) => hi[k]! - lo[k]!);
    const k = w.indexOf(Math.max(...w));
    order.subarray(a, b).sort((p, q) => cen[3 * p + k]! - cen[3 * q + k]!);
    const m = (a + b) >> 1;
    nodeA[id] = build(a, m);
    nodeB[id] = build(m, b);
    return id;
  }
  build(0, NT);
  const BX = Float32Array.from(nodeBox);
  const NA = Int32Array.from(nodeA);
  const NB = Int32Array.from(nodeB);
  const stack = new Int32Array(64);
  function hit(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    far: number,
    sees: ((tri: number) => boolean) | null,
  ): boolean {
    const ix_ = 1 / dx;
    const iy_ = 1 / dy;
    const iz_ = 1 / dz;
    let sp = 0;
    stack[sp++] = 0;
    while (sp) {
      const n = stack[--sp]!;
      const b = 6 * n;
      const x0 = (BX[b]! - ox) * ix_;
      const x1 = (BX[b + 3]! - ox) * ix_;
      const y0 = (BX[b + 1]! - oy) * iy_;
      const y1 = (BX[b + 4]! - oy) * iy_;
      const z0 = (BX[b + 2]! - oz) * iz_;
      const z1 = (BX[b + 5]! - oz) * iz_;
      const t0 = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
      const t1 = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), far);
      if (t0 > t1) continue;
      if (NA[n]! >= 0) {
        stack[sp++] = NA[n]!;
        stack[sp++] = NB[n]!;
        continue;
      }
      for (let i = -1 - NA[n]!; i < NB[n]!; i++) {
        if (sees && !sees(order[i]!)) continue;
        const t = 3 * order[i]!;
        const a = 3 * I[t]!;
        const q = 3 * I[t + 1]!;
        const r = 3 * I[t + 2]!;
        const ax = P[a]!;
        const ay = P[a + 1]!;
        const az = P[a + 2]!;
        const e1x = P[q]! - ax;
        const e1y = P[q + 1]! - ay;
        const e1z = P[q + 2]! - az;
        const e2x = P[r]! - ax;
        const e2y = P[r + 1]! - ay;
        const e2z = P[r + 2]! - az;
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det;
        const tx = ox - ax;
        const ty = oy - ay;
        const tz = oz - az;
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const sx = ty * e1z - tz * e1y;
        const sy = tz * e1x - tx * e1z;
        const sz = tx * e1y - ty * e1x;
        const v = (dx * sx + dy * sy + dz * sz) * inv;
        if (v < 0 || u + v > 1) continue;
        const T = (e2x * sx + e2y * sy + e2z * sz) * inv;
        if (T > 0.002 && T < far) return true;
      }
    }
    return false;
  }
  const RAYS = 48;
  const sky = new Float32Array(NV);
  for (let v = 0; v < NV; v++) {
    const sees = seen(v);
    const n: V = [N[3 * v]!, N[3 * v + 1]!, N[3 * v + 2]!];
    const [, a, b] = frame(n, [0.3, 0.5, 0.81]);
    const o = add([P[3 * v]!, P[3 * v + 1]!, P[3 * v + 2]!], n, 0.004);
    let free = 0;
    const spin = hash(v, 7, 3, 5) * 6.283;
    for (let i = 0; i < RAYS; i++) {
      // (cosine-weighted, a golden spiral)
      const r2 = (i + 0.5) / RAYS;
      const s = Math.sqrt(r2);
      const t = spin + i * 2.399963;
      const c = Math.sqrt(1 - r2);
      const d = add(add(mul(n, c), a, s * Math.cos(t)), b, s * Math.sin(t));
      if (!hit(o[0], o[1], o[2], d[0], d[1], d[2], 2.5, sees)) free++;
    }
    sky[v] = free / RAYS;
  }
  return sky;
}

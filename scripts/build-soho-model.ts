// Builds SOHO's model (assets/soho/soho.bin) from nothing but this file and src/soho/parts.ts: bun scripts/build-soho-model.ts
//
// No public model of SOHO has its flight dress (NASA's 25 000 triangles are flat grey and gold): this one is drawn from the
// photographs of its integration (ESA/NASA, soho.nascom.nasa.gov/gallery/Spacecraft: soho_photo1 – 16), the labelled drawing of ISSI
// SR-002 p. vi and the exploded view of ESA Bulletin 84, on the proportions of NASA's 3D Resources model (width over its
// arrays 9.5 m). Its blankets are carbon-black and copper Kapton, creased; its front panel is of mirror tiles.
//
// What it does: parametric surfaces (each its own grid, creased where it is a blanket) into one mesh; the sky's share baked in
// each vertex (48 rays through a tree of its triangles, the arrays open); three levels of detail (meshoptimizer).
//
// Out, gzipped, little endian: "SOHM", u32 version 2, u32 levels (the probe's three, the Centaur's three), f32 radius; per level u32 first index, u32 indices;
// u32 vertices, u32 indices; vertices × 24 bytes (src/meshbox.ts: position f32×3 [m], normal snorm8×3 and the sky's share
// snorm8, colour sRGB unorm8×3 and its surface kind (parts.ts KIND) unorm8, part uint8, 3 × 0); indices u32.

import { gzipSync } from "bun";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { ARRAY, FLOOR, HGA, KIND, partIndex, type SohoPart } from "../src/soho/parts";

type V = [number, number, number];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => mul(a, 1 / (Math.hypot(...a) || 1));

// ------------------------------------------------------------------------------------ the blankets' creases
const hash = (x: number, y: number, z: number, k: number) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647) ^ Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Folded cloth: the highest of the tilted planes of the cells around — flats meeting on sharp ridges. In [−1, 1] or so. */
function folds(p: V, size: number, seed: number): number {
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
const crease = (p: V, amp: number, seed: number) =>
  amp * (0.62 * folds(p, 0.17, seed) - 0.5 * folds(add(p, [3.1, 7.7, 1.3]), 0.24, seed + 11) + 0.3 * folds(p, 0.075, seed + 23));

// ------------------------------------------------------------------------------------ the mesh
interface Mat {
  part: SohoPart;
  kind: number;
  col: V;
  /** its creases' depth [m] (0: a hard surface) */
  amp?: number;
  seed?: number;
  /** its grid's step [m] */
  step?: number;
}
const vp: number[] = [];
const vn: number[] = [];
const vm: number[] = [];
const mats: Mat[] = [];
const ix: number[] = [];

/** A surface p(u, v), u and v in [0, 1], on nu × nv cells, creased along its normal (none at its edges unless `free`). */
function surface(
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
const cells = (len: number, step: number) => Math.max(1, Math.round(len / step));

/** A flat or slightly creased rectangle: centre c, half-sides a and b (vectors), its normal a × b */
function sheet(m: Mat, c: V, a: V, b: V) {
  const s = m.step ?? (m.amp ? 0.03 : 9);
  surface(m, (u, v) => add(add(c, a, 2 * u - 1), b, 2 * v - 1), cells(2 * Math.hypot(...a), s), cells(2 * Math.hypot(...b), s));
}
/** A box on a frame (centre, axes, half-sides), its edges cut at r [m]; `skip`: faces left open ("+x", "-y"…) */
function box(m: Mat, c: V, h: V, o: { ax?: [V, V, V]; r?: number; skip?: string[] } = {}) {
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
function frame(d: V, up: V = [0, 0, 1]): [V, V, V] {
  const x = unit(d);
  const u = Math.abs(dot(x, up)) > 0.95 ? ([0, 1, 0] as V) : up;
  const y = unit(cross(u, x));
  return [x, y, cross(x, y)];
}
/** A turned profile about an axis from `o` along `d`: [along, radius] points, `n` sides */
function lathe(m: Mat, o: V, d: V, prof: [number, number][], n = 32, inside = false) {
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
const tube = (m: Mat, a: V, b: V, r: number, n = 12, caps = true) => {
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
const disc = (m: Mat, c: V, d: V, r: number, n = 32) =>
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
function cable(m: Mat, pts: V[], r: number) {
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

// ------------------------------------------------------------------------------------ the materials
const black = (part: SohoPart, seed: number, amp = 0.01): Mat => ({ part, kind: KIND.blackMli, col: [0.13, 0.13, 0.145], amp, seed });
const copper = (part: SohoPart, seed: number, amp = 0.011): Mat => ({ part, kind: KIND.copperMli, col: [0.89, 0.6, 0.34], amp, seed });
const silver = (part: SohoPart, seed: number, amp = 0.008): Mat => ({ part, kind: KIND.silverMli, col: [0.86, 0.86, 0.88], amp, seed });
const hard = (part: SohoPart, kind: number, col: V): Mat => ({ part, kind, col });
const alu = (p: SohoPart) => hard(p, KIND.aluminium, [0.8, 0.8, 0.82]);
const alodine = (p: SohoPart) => hard(p, KIND.alodine, [0.74, 0.68, 0.52]);
const white = (p: SohoPart) => hard(p, KIND.white, [0.93, 0.93, 0.9]);
const dark = (p: SohoPart) => hard(p, KIND.black, [0.07, 0.07, 0.075]);
const glass = (p: SohoPart) => hard(p, KIND.glass, [0.1, 0.12, 0.2]);
const gold = (p: SohoPart) => hard(p, KIND.gold, [0.95, 0.72, 0.32]);
const X: V = [1, 0, 0];
const F = (x: number) => FLOOR + x;

/** White round fasteners over a face (the blankets' buttons), on a grid of its half-sides */
function buttons(part: SohoPart, c: V, a: V, b: V, na: number, nb: number, r = 0.011) {
  const n = unit(cross(a, b));
  for (let i = 0; i < na; i++)
    for (let j = 0; j < nb; j++) {
      const p = add(add(c, a, na === 1 ? 0 : (2 * i) / (na - 1) - 1), b, nb === 1 ? 0 : (2 * j) / (nb - 1) - 1);
      lathe(
        white(part),
        add(p, n, 0.004),
        n,
        [
          [0, r],
          [0.004, r * 0.8],
          [0.005, 0],
        ],
        8,
      );
    }
}

// ------------------------------------------------------------------------------------ the service module
{
  const H = 0.95;
  const Y = 1.32;
  const Z = 1.54;
  const cy = 0.88;
  const cz = 1.08;
  const ring: [number, number][] = [
    [Y, -cz],
    [Y, cz],
    [cy, Z],
    [-cy, Z],
    [-Y, cz],
    [-Y, -cz],
    [-cy, -Z],
    [cy, -Z],
  ];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % 8]!;
    const c: V = [F(H / 2), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const h: V = [0, (b[0] - a[0]) / 2, (b[1] - a[1]) / 2];
    const L = Math.hypot(...h);
    const n = unit(cross(h, X));
    sheet(black("svm", 30 + i, 0.014), c, mul(h, (L - 0.012) / L), [H / 2 - 0.02, 0, 0]);
    // the copper trims at the corners and along the lower edge
    const t: Mat = hard("svm", KIND.gold, [0.86, 0.5, 0.2]);
    box(t, add([F(H / 2), a[0], a[1]], unit([0, a[0], a[1]]), 0.002), [H / 2, 0.012, 0.012], { r: 0.003 });
    box(t, add(add(c, X, -H / 2 + 0.008), n, 0.006), [0.009, 0.006, L - 0.02], { ax: [X, n, unit(h)], r: 0.002 });
    box(t, add(add(c, X, H / 2 - 0.008), n, 0.006), [0.009, 0.006, L - 0.02], { ax: [X, n, unit(h)], r: 0.002 });
    buttons("svm", add(c, n, 0.012), mul(h, 0.86), [H / 2 - 0.09, 0, 0], L > 0.8 ? 6 : 3, 3);
  });
  // its radiators: white patches on the ±z faces, mirror tiles behind the arrays
  for (const s of [1, -1]) {
    box(white("svm"), [F(0.52), -0.32 * s, s * (Z + 0.012)], [0.15, 0.15, 0.008], { r: 0.003 });
    box(white("svm"), [F(0.62), 0.45 * s, s * (Z + 0.012)], [0.1, 0.14, 0.008], { r: 0.003 });
    box(hard("svm", KIND.osr, [0.8, 0.82, 0.86]), [F(0.5), s * (Y + 0.012), 0], [0.3, 0.008, 0.72], { r: 0.003 });
  }
  // floor and roof: fans of eight, creased
  for (const [x, m, up] of [
    [0, copper("svm", 50, 0.014), -1],
    [H, black("svm", 51, 0.013), 1],
  ] as const)
    surface(
      m,
      (u0, v) => {
        const u = ((u0 % 1) + 1) % 1;
        const k = Math.min(7, Math.floor(u * 8));
        const f = u * 8 - k;
        const a = ring[k]!;
        const b = ring[(k + 1) % 8]!;
        return [F(x), (a[0] + (b[0] - a[0]) * f) * v, (a[1] + (b[1] - a[1]) * f) * v];
      },
      160,
      34,
      { wrap: true, flip: up < 0 },
    );
}
// the thrusters: four posts at the corners, a pair of nozzles on each, two low ones between; four nozzles under the floor
{
  const nozzle = (c: V, d: V) => {
    lathe(
      hard("thrusters", KIND.titanium, [0.5, 0.47, 0.44]),
      c,
      d,
      [
        [-0.05, 0],
        [-0.05, 0.012],
        [0, 0.012],
        [0.012, 0.007],
        [0.05, 0.022],
        [0.052, 0.02],
        [0.014, 0.005],
      ],
      14,
    );
  };
  for (const sy of [1, -1])
    for (const sz of [1, -1]) {
      const c: V = [F(1.22), sy * 1.0, sz * 1.05];
      const out = unit([0, sy * 0.4, sz * 1]);
      const ax: [V, V, V] = [X, cross(out, X), out];
      box(black("thrusters", 60 + sy + 2 * sz, 0.006), c, [0.27, 0.05, 0.065], { ax, r: 0.01 });
      box(alodine("thrusters"), add(c, X, 0.3), [0.03, 0.045, 0.06], { ax, r: 0.006 });
      for (const k of [1, -1]) nozzle(add(add(add(c, X, 0.345), out, 0.03), ax[1], 0.028 * k), unit(add(mul(X, 0.866), out, 0.5)));
      cable(
        hard("thrusters", KIND.titanium, [0.7, 0.68, 0.64]),
        [add(c, out, -0.07), [F(1.02), sy * 0.6, sz * 1.25], [F(0.99), 0, sz * 1.4]],
        0.006,
      );
      nozzle([F(-0.04), sy * 0.86, sz * 1.02], [-1, 0, 0]);
      box(alodine("thrusters"), [F(-0.02), sy * 0.86, sz * 1.02], [0.02, 0.05, 0.05]);
    }
  for (const sz of [1, -1]) {
    box(black("thrusters", 70 + sz, 0.005), [F(1.05), 0, sz * 1.42], [0.1, 0.07, 0.05], { r: 0.01 });
    for (const k of [1, -1]) nozzle([F(1.1), 0.03 * k, sz * 1.48], [0, 0, sz]);
  }
}
// the low-gain antennas, one on each ±z face; the launch adapter's ring; the high-gain antenna in it
for (const sz of [1, -1]) {
  lathe(
    dark("lga"),
    [F(0.12), 0.35, sz * 1.54],
    [0, 0, sz],
    [
      [0, 0],
      [0, 0.03],
      [0.2, 0.03],
      [0.21, 0.045],
      [0.26, 0.045],
      [0.34, 0.006],
      [0.34, 0],
    ],
    20,
  );
}
lathe(
  gold("adapter"),
  [F(0), 0, 0],
  [-1, 0, 0],
  [
    [0, 0.62],
    [0.03, 0.62],
    [0.03, 0.598],
    [0.22, 0.598],
    [0.22, 0.615],
    [0.25, 0.615],
    [0.25, 0.575],
    [0.0, 0.575],
  ],
  96,
);
for (let i = 0; i < 48; i++) {
  const a = (2 * Math.PI * i) / 48;
  lathe(
    alu("adapter"),
    [F(-0.235), 0.606 * Math.cos(a), 0.606 * Math.sin(a)],
    [0, Math.cos(a), Math.sin(a)],
    [
      [0, 0.006],
      [0.014, 0.006],
      [0.014, 0],
    ],
    6,
  );
}
{
  tube(silver("hgaBase", 80, 0.004), [F(0), 0, 0], [F(-0.2), 0, 0], 0.11, 24);
  box(copper("hgaBase", 81, 0.005), [F(-0.2), 0, 0], [0.05, 0.13, 0.1], { r: 0.012 });
  tube(alu("hgaBase"), [F(-0.29), -0.12, 0], [F(-0.29), 0.12, 0], 0.035, 18);
  tube(alu("hgaBase"), [F(-0.24), 0.09, 0], [F(-0.31), 0.09, 0], 0.022);
  tube(alu("hgaBase"), [F(-0.24), -0.09, 0], [F(-0.31), -0.09, 0], 0.022);
  // the dish: black outside, its hollow turned to −x
  const p = HGA.pivot;
  const prof: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const r = (HGA.r * i) / 12;
    prof.push([0.03 + (r * r) / (4 * 0.26), r]);
  }
  lathe({ ...hard("hga", KIND.white, [0.82, 0.81, 0.78]) }, p, [-1, 0, 0], prof, 56, true);
  lathe(dark("hga"), add(p, X, 0.012), [-1, 0, 0], prof, 56);
  lathe(
    dark("hga"),
    add(p, X, -(0.03 + HGA.r ** 2 / 1.04)),
    [-1, 0, 0],
    [
      [-0.012, HGA.r],
      [-0.012, HGA.r + 0.008],
      [0.006, HGA.r + 0.008],
      [0.006, HGA.r],
    ],
    56,
  );
  lathe(
    white("hga"),
    add(p, X, -0.03),
    [-1, 0, 0],
    [
      [0, 0.03],
      [0.12, 0.024],
      [0.2, 0.06],
      [0.225, 0.06],
      [0.23, 0],
    ],
    28,
  );
  for (let i = 0; i < 3; i++) {
    const a = (2 * Math.PI * i) / 3;
    tube(
      dark("hga"),
      add(p, [-0.1, 0.26 * Math.cos(a), 0.26 * Math.sin(a)]),
      add(p, [-0.24, 0.05 * Math.cos(a), 0.05 * Math.sin(a)]),
      0.004,
      6,
    );
  }
  lathe(
    alu("hga"),
    p,
    X,
    [
      [-0.03, 0.08],
      [0.03, 0.06],
      [0.05, 0],
    ],
    20,
  );
}
// the arrays: the yoke's strip and struts, two panels of 27 cells by 14 on each side
for (const s of [1, -1] as const) {
  const [yoke, inner, outer] = (s > 0 ? ["yokeP", "innerP", "outerP"] : ["yokeM", "innerM", "outerM"]) as SohoPart[];
  const x = ARRAY.x;
  const strip = hard(yoke!, KIND.gold, [0.9, 0.66, 0.26]);
  box(strip, [x, s * 1.68, 0], [0.008, 0.12, ARRAY.halfZ], { r: 0.003 });
  for (const z of [0.86, -0.86]) {
    tube(alu(yoke!), [x, s * ARRAY.yoke, z], [x, s * 1.58, z], 0.02, 14);
    box(alu(yoke!), [x, s * (ARRAY.yoke - 0.02), z], [0.05, 0.03, 0.045], { r: 0.008 });
    tube(alu(yoke!), [x, s * 1.79, z], [x, s * ARRAY.inner, z], 0.014, 10);
  }
  const panel = (part: SohoPart, y0: number, y1: number) => {
    const c = (y0 + y1) / 2;
    const h = (y1 - y0) / 2;
    const face = hard(part, KIND.cells, [0.05, 0.08, 0.26]);
    const back = hard(part, KIND.arrayBack, [0.62, 0.55, 0.44]);
    sheet(face, [x + 0.012, s * c, 0], [0, h - 0.02, 0], [0, 0, ARRAY.halfZ - 0.02]);
    sheet(back, [x - 0.012, s * c, 0], [0, 0, ARRAY.halfZ], [0, h, 0]);
    // (its frame)
    const fr = hard(part, KIND.arrayBack, [0.7, 0.62, 0.48]);
    for (const k of [1, -1]) {
      box(fr, [x, s * c, k * (ARRAY.halfZ - 0.01)], [0.0125, h, 0.01], { r: 0.002 });
      box(fr, [x, s * c + k * (h - 0.01), 0], [0.0125, 0.01, ARRAY.halfZ], { r: 0.002 });
    }
    // (on its back: the cell strings' harness, three pads)
    for (const z of [0.75, -0.75])
      box(hard(part, KIND.arrayBack, [0.36, 0.32, 0.27]), [x - 0.014, s * c, z], [0.003, h - 0.06, 0.05], { r: 0.001 });
    for (const z of [1.0, 0, -1.0])
      lathe(
        alu(part),
        [x - 0.013, s * c, z],
        [-1, 0, 0],
        [
          [0, 0.03],
          [0.012, 0.026],
          [0.012, 0],
        ],
        14,
      );
  };
  panel(inner!, ARRAY.inner, ARRAY.outer - 0.05);
  panel(outer!, ARRAY.outer, ARRAY.tip);
  for (const z of [0.86, -0.86]) box(alu(inner!), [x, s * (ARRAY.outer - 0.025), z], [0.02, 0.04, 0.03], { r: 0.005 });
}

// ------------------------------------------------------------------------------------ the payload module
box(black("plm", 90, 0.02), [F(1.28), 0, 0], [0.31, 0.93, 0.98], { r: 0.02 });
// (its blanket's top under the mirrors: it billows by 2 cm)
box(black("plm", 91, 0.018), [F(2.29), 0, 0], [0.73, 0.76, 0.76], { r: 0.015 });
// (electronics on the lower enclosure's sides, a radiator plate, harnesses down to it)
box(alodine("plm"), [F(1.3), -0.96, -0.45], [0.2, 0.05, 0.26], { r: 0.01 });
box(white("plm"), [F(1.3), 0.35, 1.0], [0.12, 0.13, 0.01]);
box(white("plm"), [F(1.32), -0.97, 0.4], [0.13, 0.01, 0.15]);
for (let i = 0; i < 9; i++) {
  const y = -0.62 + 0.03 * i;
  cable(
    hard("plm", KIND.cable, i % 3 ? [0.85, 0.52, 0.24] : [0.9, 0.9, 0.88]),
    [
      [F(1.95), y, 0.79],
      [F(1.75), y + 0.04 * Math.sin(i), 0.86],
      [F(1.62), y + 0.05, 0.92],
      [F(1.5), y + 0.02, 1.0],
    ],
    0.006,
  );
  cable(
    hard("plm", KIND.cable, i % 2 ? [0.85, 0.52, 0.24] : [0.9, 0.9, 0.88]),
    [
      [F(1.9), -0.79, y + 0.75],
      [F(1.72), -0.87, y + 0.72],
      [F(1.58), -0.95, y + 0.78],
    ],
    0.006,
  );
}
// the front panel: mirror tiles on a black edge; its openings
{
  const x = F(3.1);
  box(hard("osr", KIND.osr, [0.84, 0.86, 0.9]), [x, -0.03, 0.0], [0.014, 0.79, 0.75], { r: 0.003, skip: ["-x"] });
  box(dark("osr"), [x - 0.02, -0.03, 0.0], [0.006, 0.78, 0.74], { r: 0.002 });
  for (const y of [0.7, 0, -0.7]) for (const z of [0.6, -0.6]) tube(alodine("osr"), [F(3.05), y, z], [F(3.09), y, z], 0.02, 10);
  // the fine Sun sensors' window: a square and two round ones in a copper frame
  box(gold("osr"), [x + 0.016, 0.36, 0.42], [0.004, 0.075, 0.12], { r: 0.002 });
  box(dark("osr"), [x + 0.021, 0.36, 0.475], [0.003, 0.06, 0.055], { r: 0.001 });
  for (const y of [0.395, 0.325]) {
    disc(dark("osr"), [x + 0.0215, y, 0.36], X, 0.026, 20);
    disc(glass("osr"), [x + 0.0222, y, 0.36], X, 0.017, 20);
  }
  // VIRGO, through the diamond opening at the centre: two radiometers' cavities, the photometers' windows
  const d: [V, V, V] = [X, unit([0, 1, 1]), unit([0, -1, 1])];
  box(gold("virgo"), [x + 0.0165, 0.05, 0.06], [0.004, 0.128, 0.1], { ax: d, r: 0.002 });
  box(dark("virgo"), [x + 0.0215, 0.05, 0.06], [0.003, 0.115, 0.087], { ax: d, r: 0.001 });
  const v = (a: number, b: number): V => add(add([x + 0.0255, 0.05, 0.06], d[1], a), d[2], b);
  for (const [a, b, r] of [
    [0.06, 0.035, 0.026],
    [0.06, -0.035, 0.026],
    [-0.01, 0.045, 0.014],
    [-0.045, 0.045, 0.014],
    [-0.08, 0.045, 0.014],
    [-0.04, -0.03, 0.034],
  ] as const) {
    lathe(
      alu("virgo"),
      v(a, b),
      X,
      [
        [0, r * 1.35],
        [0.008, r * 1.3],
        [0.008, r],
      ],
      24,
    );
    disc(r > 0.02 ? dark("virgo") : glass("virgo"), v(a, b), X, r, 24);
  }
  box(alu("virgo"), [F(2.98), 0.05, 0.06], [0.1, 0.12, 0.1], { ax: d, r: 0.01 });
}
// UVCS: the great copper cylinder, its gold band, its silver front and door, its pivot foot
{
  const o: V = [0, 1.2, -0.12];
  const at = (x: number): V => [F(x), o[1], o[2]];
  lathe(
    copper("uvcs", 100, 0.013),
    at(1.22),
    X,
    [
      [0, 0.17],
      [0.1, 0.25],
      [1.62, 0.285],
    ],
    72,
  );
  lathe(
    gold("uvcs"),
    at(2.84),
    X,
    [
      [0, 0.285],
      [0, 0.312],
      [0.02, 0.315],
      [0.15, 0.315],
      [0.17, 0.312],
      [0.17, 0.28],
    ],
    80,
  );
  lathe(
    dark("uvcs"),
    at(2.985),
    X,
    [
      [0, 0.3155],
      [0.016, 0.3165],
      [0.018, 0.3155],
    ],
    80,
  );
  lathe(
    copper("uvcs", 101, 0.012),
    at(3.01),
    X,
    [
      [0, 0.265],
      [0.33, 0.275],
    ],
    72,
  );
  lathe(
    silver("uvcs", 102, 0.006),
    at(3.34),
    X,
    [
      [0, 0.275],
      [0.004, 0.27],
      [0.006, 0],
    ],
    64,
  );
  lathe(
    alodine("uvcs"),
    at(1.05),
    X,
    [
      [0, 0],
      [0, 0.09],
      [0.19, 0.13],
      [0.19, 0],
    ],
    24,
  );
  tube(alodine("uvcs"), at(0.95), at(1.06), 0.035, 14);
  // (its telescopes' slots under the door, the door ajar on its mechanism)
  box(dark("uvcs"), [F(3.352), 1.25, -0.02], [0.003, 0.09, 0.05], { r: 0.001 });
  const lid = frame([0.94, 0.2, 0.28]);
  box(alodine("uvcs"), [F(3.42), 1.33, 0.06], [0.012, 0.12, 0.075], { ax: lid, r: 0.004 });
  for (let i = -3; i <= 3; i++)
    box(dark("uvcs"), add([F(3.434), 1.33, 0.06], lid[1], i * 0.03), [0.002, 0.011, 0.06], { ax: lid, r: 0.0005 });
  box(dark("uvcs"), [F(3.38), 1.27, 0.11], [0.03, 0.03, 0.03], { r: 0.005 });
  // (its radiators: white windows in the blanket)
  for (const [x, a] of [
    [2.1, 0.9],
    [2.1, 2.0],
    [1.55, 0.9],
    [1.55, 2.0],
    [2.1, -0.4],
  ] as const) {
    const n: V = [0, Math.cos(a), Math.sin(a)];
    box(white("uvcs"), add(at(x), n, 0.287), [0.06, 0.006, 0.09], { ax: [X, n, cross(X, n)], r: 0.002 });
  }
  for (const x of [1.5, 2.7]) tube(alodine("uvcs"), at(x), [F(x), 0.78, -0.1], 0.03, 12);
}
// EIT: its square head, its round opening, its narrow tube
{
  const y = 0.98;
  const z = 0.52;
  box(copper("eit", 110, 0.007), [F(3.0), y, z], [0.24, 0.125, 0.125], { r: 0.012 });
  lathe(
    dark("eit"),
    [F(3.246), y, z],
    X,
    [
      [0, 0.088],
      [0.004, 0.086],
      [0.004, 0.076],
      [-0.12, 0.07],
      [-0.12, 0],
    ],
    40,
    false,
  );
  disc(glass("eit"), [F(3.13), y, z], X, 0.068, 32);
  lathe(
    copper("eit", 111, 0.006),
    [F(1.85), y, z],
    X,
    [
      [0, 0],
      [0, 0.075],
      [0.9, 0.09],
    ],
    40,
  );
  box(white("eit"), [F(2.05), y + 0.04, z + 0.13], [0.12, 0.12, 0.006], { r: 0.003 });
  tube(alodine("eit"), [F(2.05), y, z + 0.06], [F(2.05), y + 0.02, z + 0.13], 0.02);
  tube(alodine("eit"), [F(2.6), y - 0.05, z - 0.05], [F(2.6), 0.74, 0.4], 0.025);
  buttons("eit", [F(3.0), y, z + 0.135], [0.2, 0, 0], [0, 0.09, 0], 3, 2, 0.008);
}
// CDS: the black tower under its copper lid, two doors and their motors
{
  const z = 1.14;
  box(black("cds", 120, 0.009), [F(2.08), 0, z], [0.72, 0.31, 0.3], { r: 0.012 });
  box(dark("cds"), [F(2.12), 0, z + 0.31], [0.22, 0.27, 0.012], { r: 0.004 });
  buttons("cds", [F(2.12), 0, z + 0.324], [0.18, 0, 0], [0, 0.23, 0], 2, 2, 0.014);
  buttons("cds", [F(2.1), 0.318, z], [0.62, 0, 0], [0, 0, -0.24], 6, 2);
  buttons("cds", [F(2.1), -0.318, z], [0.62, 0, 0], [0, 0, 0.24], 6, 2);
  lathe(
    dark("cds"),
    [F(2.8), 0, z],
    X,
    [
      [0, 0.2],
      [0.17, 0.2],
    ],
    40,
  );
  lathe(
    gold("cds"),
    [F(2.84), 0, z],
    X,
    [
      [0, 0.202],
      [0, 0.208],
      [0.03, 0.208],
      [0.03, 0.202],
    ],
    40,
  );
  const l: Mat = copper("cds", 121, 0.01);
  box(l, [F(2.985), -0.02, z], [0.012, 0.42, 0.33], { r: 0.004 });
  buttons("cds", [F(3.0), -0.02, z], [0, 0.38, 0], [0, 0, 0.28], 5, 3, 0.012);
  for (const [y, k] of [
    [0.14, 1],
    [-0.16, -1],
  ] as const) {
    lathe(
      white("cds"),
      [F(3.012), y, z - 0.03 * k],
      X,
      [
        [0, 0.085],
        [0.03, 0.085],
        [0.036, 0.07],
        [0.036, 0],
      ],
      36,
    );
    box(alu("cds"), [F(3.03), y, z + 0.075 * k], [0.02, 0.05, 0.02], { r: 0.004 });
    tube(white("cds"), [F(3.03), y - 0.11 * k, z + 0.1 * k], [F(3.03), y + 0.1 * k, z + 0.1 * k], 0.022, 16);
  }
  disc(dark("cds"), [F(3.004), -0.3, z + 0.24], X, 0.03, 20);
}
// LASCO: its long tube between two boxes, the plate of its three coronagraphs
{
  const y = 0.42;
  const z = -1.08;
  lathe(
    silver("lasco", 130, 0.006),
    [F(1.72), y, z],
    X,
    [
      [0, 0.235],
      [0.98, 0.235],
    ],
    64,
  );
  box(black("lasco", 131, 0.007), [F(1.5), y, z], [0.24, 0.29, 0.27], { r: 0.012 });
  box(black("lasco", 132, 0.007), [F(2.86), y, z], [0.18, 0.29, 0.27], { r: 0.012 });
  box(alu("lasco"), [F(3.055), y, z], [0.01, 0.3, 0.28], { r: 0.003 });
  // C1 the smallest, C2, C3 the widest: rims, their occulters' discs before C2 and C3
  for (const [a, b, r, occ] of [
    [0.13, 0.12, 0.05, 0],
    [-0.12, 0.1, 0.062, 0.03],
    [-0.01, -0.12, 0.078, 0.042],
  ] as const) {
    const c: V = [F(3.066), y + a, z + b];
    lathe(
      gold("lasco"),
      c,
      X,
      [
        [0, r * 1.35],
        [0.014, r * 1.3],
        [0.014, r * 1.02],
        [-0.004, r],
      ],
      40,
    );
    lathe(
      dark("lasco"),
      c,
      X,
      [
        [0.012, r],
        [0.001, r * 0.94],
        [0.001, 0],
      ],
      40,
    );
    if (occ) {
      disc(hard("lasco", KIND.black, [0.02, 0.02, 0.022]), add(c, X, 0.02), X, occ, 32);
      tube(dark("lasco"), add(c, [0.018, 0, -occ]), add(c, [0.018, 0, -r]), 0.004, 6);
    }
  }
  for (const k of [-0.16, 0, 0.16]) box(alodine("lasco"), [F(2.2 + 2 * k), y, z - 0.24], [0.1, 0.12, 0.008], { r: 0.003 });
}
// SUMER: the long black box, its alodine front plate, its pivots (the wheels) and its radiator
{
  const y = -0.5;
  const z = -1.08;
  box(black("sumer", 140, 0.01), [F(2.2), y, z], [0.95, 0.27, 0.27], { r: 0.012 });
  box(alodine("sumer"), [F(3.17), y, z], [0.012, 0.26, 0.26], { r: 0.004 });
  box(dark("sumer"), [F(3.184), y + 0.06, z + 0.03], [0.003, 0.075, 0.075], { r: 0.001 });
  for (const [a, b] of [
    [-0.16, 0.16],
    [-0.16, -0.17],
    [0.19, -0.18],
  ] as const)
    lathe(
      alu("sumer"),
      [F(3.182), y + a, z + b],
      X,
      [
        [0, 0.018],
        [0.008, 0.016],
        [0.008, 0],
      ],
      14,
    );
  for (const x of [1.72, 2.08]) {
    const c: V = [F(x), y - 0.285, z + 0.1];
    lathe(
      gold("sumer"),
      c,
      [0, -1, 0],
      [
        [0, 0.075],
        [0.02, 0.075],
        [0.02, 0.058],
        [0.004, 0.058],
      ],
      32,
    );
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * i) / 4;
      tube(gold("sumer"), add(c, [0, -0.012, 0]), add(c, [0.062 * Math.cos(a), -0.012, 0.062 * Math.sin(a)]), 0.004, 5);
    }
    disc(alu("sumer"), add(c, [0, -0.003, 0]), [0, -1, 0], 0.058, 28);
  }
  buttons("sumer", [F(2.2), y, z - 0.282], [0.85, 0, 0], [0, -0.21, 0], 8, 2);
  box(white("sumer"), [F(2.65), y - 0.28, z - 0.08], [0.16, 0.006, 0.12], { r: 0.002 });
}
// MDI: the silver box, its window's collar, the octagonal cooler of its camera
{
  const y = -1.06;
  const z = 0.12;
  box(silver("mdi", 150, 0.005), [F(2.3), y, z], [0.6, 0.2, 0.18], { r: 0.012 });
  lathe(
    alu("mdi"),
    [F(2.9), y, z],
    X,
    [
      [0, 0.095],
      [0.1, 0.095],
      [0.1, 0.11],
      [0.12, 0.11],
      [0.12, 0.085],
      [0.05, 0.08],
      [0.05, 0],
    ],
    36,
  );
  disc(glass("mdi"), [F(2.955), y, z], X, 0.078, 36);
  const oct: [number, number][] = [
    [0, 0.17],
    [0.014, 0.17],
    [0.014, 0],
  ];
  tube(alodine("mdi"), [F(1.95), y - 0.19, z], [F(1.95), y - 0.24, z], 0.05, 16);
  lathe(white("mdi"), [F(1.95), y - 0.235, z], [0, -1, 0], oct, 8);
  for (const x of [2.35, 2.62])
    lathe(
      alu("mdi"),
      [F(x), y - 0.205, z],
      [0, -1, 0],
      [
        [0, 0.05],
        [0.014, 0.047],
        [0.014, 0.034],
        [0.002, 0.034],
        [0.002, 0],
      ],
      24,
    );
  buttons("mdi", [F(2.3), y, z + 0.19], [0.52, 0, 0], [0, 0.15, 0], 5, 2, 0.009);
}
// GOLF: the black box beside it, its round window
{
  const y = -1.04;
  const z = -0.36;
  box(black("golf", 160, 0.008), [F(2.42), y, z], [0.5, 0.2, 0.17], { r: 0.012 });
  box(copper("golf", 161, 0.004), [F(2.935), y, z], [0.012, 0.19, 0.16], { r: 0.004 });
  lathe(
    alu("golf"),
    [F(2.945), y + 0.02, z],
    X,
    [
      [0, 0.075],
      [0.03, 0.07],
      [0.03, 0.058],
      [0.006, 0.055],
    ],
    32,
  );
  disc(glass("golf"), [F(2.955), y + 0.02, z], X, 0.056, 32);
  box(dark("golf"), [F(2.5), y - 0.208, z], [0.12, 0.006, 0.1], { r: 0.002 });
}
// CELIAS: three sensors — CTOF's box, STOF's drum between its collars, HSTOF's face; MTOF and the proton monitor on the other side
{
  box(copper("celias", 170, 0.007), [F(2.8), 0.6, 0.9], [0.18, 0.13, 0.14], { r: 0.01 });
  lathe(
    dark("celias"),
    [F(2.985), 0.6, 0.9],
    X,
    [
      [0, 0.055],
      [0.02, 0.055],
      [0.02, 0.04],
      [0.002, 0.036],
      [0.002, 0],
    ],
    28,
  );
  const c: V = [F(2.86), 0.4, 0.96];
  lathe(
    hard("celias", KIND.gold, [0.78, 0.36, 0.26]),
    c,
    X,
    [
      [0, 0.085],
      [0.18, 0.085],
    ],
    32,
  );
  for (let i = 0; i < 4; i++)
    lathe(
      gold("celias"),
      add(c, X, 0.02 + 0.045 * i),
      X,
      [
        [0, 0.086],
        [0, 0.092],
        [0.008, 0.092],
        [0.008, 0.086],
      ],
      32,
    );
  lathe(
    alu("celias"),
    add(c, X, 0.18),
    X,
    [
      [0, 0.09],
      [0.012, 0.085],
      [0.012, 0],
    ],
    32,
  );
  box(copper("celias", 171, 0.006), [F(2.68), 0.42, 0.95], [0.12, 0.14, 0.13], { r: 0.01 });
  const g: V = [F(3.0), 0.56, 0.7];
  box(copper("celias", 172, 0.004), g, [0.09, 0.11, 0.07], { r: 0.008 });
  for (let i = -2; i <= 2; i++)
    for (const k of [-1, 1]) box(dark("celias"), add(g, [0.096, 0.04 * i, 0.03 * k]), [0.002, 0.013, 0.02], { r: 0.0005 });
  box(copper("celias", 173, 0.005), [F(2.86), -0.62, -0.86], [0.13, 0.1, 0.08], { r: 0.008 });
}
// COSTEP and ERNE at the −y, +z corner: small telescopes in copper, looking along the magnetic field's way, 45° off the Sun
{
  const d = frame(unit([0.76, -0.46, 0.46]));
  const c: V = [F(2.82), -0.95, 0.56];
  box(copper("costep", 180, 0.005), c, [0.16, 0.1, 0.1], { ax: d, r: 0.008 });
  for (const k of [-1, 1])
    lathe(
      alu("costep"),
      add(add(c, d[0], 0.16), d[1], 0.045 * k),
      d[0],
      [
        [0, 0.034],
        [0.06, 0.03],
        [0.06, 0.022],
        [0.01, 0.018],
        [0.01, 0],
      ],
      20,
    );
  box(alodine("costep"), add(c, d[2], -0.13), [0.13, 0.09, 0.025], { ax: d, r: 0.005 });
  const e = frame(unit([0.7, -0.5, 0.5]));
  const q: V = [F(2.42), -0.74, 0.94];
  box(alodine("erne"), q, [0.14, 0.12, 0.12], { ax: e, r: 0.01 });
  box(silver("erne", 181, 0.004), add(q, e[0], 0.17), [0.03, 0.13, 0.13], { ax: e, r: 0.006 });
  for (const k of [-1, 1])
    lathe(
      dark("erne"),
      add(add(q, e[0], 0.205), e[2], 0.06 * k),
      e[0],
      [
        [0, 0.045],
        [0.012, 0.043],
        [0.012, 0.036],
        [0.001, 0.034],
        [0.001, 0],
      ],
      24,
    );
}
// SWAN: two units looking to the ±z halves of the sky — a foot, a periscope of two turning mirrors in silver foil
for (const [part, s, seed] of [
  ["swanP", 1, 190],
  ["swanM", -1, 195],
] as const) {
  const c: V = [F(1.12), 0.86 * s, 1.28 * s];
  box(black(part, seed, 0.005), c, [0.13, 0.1, 0.09], { r: 0.01 });
  tube(alodine(part), add(c, [0.13, 0, 0]), add(c, [0.17, 0, 0]), 0.055, 24);
  const top = add(c, [0.22, 0, 0]);
  lathe(
    silver(part, seed + 1, 0.006),
    top,
    [0, 0.4 * s, s],
    [
      [-0.09, 0],
      [-0.085, 0.055],
      [0, 0.075],
      [0.06, 0.072],
      [0.12, 0.09],
      [0.17, 0.086],
    ],
    36,
  );
  lathe(
    dark(part),
    top,
    [0, 0.4 * s, s],
    [
      [0.17, 0.086],
      [0.165, 0.07],
      [0.09, 0.05],
      [0.09, 0],
    ],
    30,
  );
}
// the star trackers: two black baffles, side by side, off to the −y, +z side
{
  const d = unit([0.12, -0.72, 0.68]);
  for (const x of [1.86, 2.1]) {
    const c: V = [F(x), -0.6, 1.0];
    box(dark("startrackers"), add(c, d, -0.12), [0.09, 0.09, 0.09], { ax: [X, cross(d, X), d], r: 0.01 });
    lathe(
      dark("startrackers"),
      c,
      d,
      [
        [-0.05, 0.05],
        [0.06, 0.06],
        [0.08, 0.088],
        [0.46, 0.092],
      ],
      40,
    );
    lathe(
      dark("startrackers"),
      c,
      d,
      [
        [0.1, 0.084],
        [0.46, 0.088],
      ],
      40,
      true,
    );
    lathe(
      hard("startrackers", KIND.alodine, [0.78, 0.72, 0.6]),
      c,
      d,
      [
        [0.455, 0.0935],
        [0.485, 0.0935],
        [0.485, 0.087],
        [0.455, 0.087],
      ],
      40,
    );
    disc(glass("startrackers"), add(c, d, 0.1), d, 0.08, 28);
    // (its baffles' rings, inside)
    for (const a of [0.18, 0.27, 0.36])
      lathe(
        dark("startrackers"),
        c,
        d,
        [
          [a, 0.087],
          [a, 0.07],
        ],
        32,
      );
  }
  box(alodine("startrackers"), [F(1.98), -0.62, 0.86], [0.24, 0.09, 0.06], { r: 0.008 });
}

// ------------------------------------------------------------------------------------ the Centaur (AC-121's second stage)
// 10.06 m by 3.05 m, two RL10A-4 (planet4589.org, spaceflightnow.com); its look: NASA KSC-95PC-1746 — the mustard of its foam, bare
// since the fairing left —, its front: the launch adapter, the equipment module's cone, the stub adapter. Under the probe's own adapter
// ring; last in the mesh, drawn apart (its own levels) while it is there.
const CENTAUR_FROM = ix.length;
{
  const c = (s: number): number => F(-0.25 - s);
  const D: V = [-1, 0, 0];
  const at = (s: number): V => [c(s), 0, 0];
  const foam: Mat = { ...hard("centaur", KIND.foam, [0.62, 0.49, 0.25]) };
  const bare = hard("centaur", KIND.aluminium, [0.74, 0.74, 0.76]);
  const band = hard("centaur", KIND.white, [0.82, 0.81, 0.78]);
  lathe(
    bare,
    at(0),
    D,
    [
      [0, 0.58],
      [0, 0.625],
      [0.05, 0.63],
      [0.35, 0.87],
      [0.4, 0.88],
    ],
    96,
  );
  lathe(
    alodine("centaur"),
    at(0.4),
    D,
    [
      [0, 0.7],
      [0, 0.93],
      [0.68, 1.45],
      [0.72, 1.5],
    ],
    96,
  );
  // (the avionics round its cone)
  for (let i = 0; i < 14; i++) {
    const a = (2 * Math.PI * (i + 0.3)) / 14;
    const n = unit([0.61, 0.79 * Math.cos(a), 0.79 * Math.sin(a)]);
    const w = 0.13 + 0.07 * hash(i, 3, 1, 9);
    box(
      i % 4 === 1 ? white("centaur") : i % 3 ? black("centaur", 200 + i, 0.004) : alu("centaur"),
      [c(0.78), 1.25 * Math.cos(a), 1.25 * Math.sin(a)],
      [0.08 + 0.05 * hash(i, 1, 2, 9), w, 0.17],
      {
        ax: [n, unit(cross([0, -Math.sin(a), Math.cos(a)], n)), [0, -Math.sin(a), Math.cos(a)]],
        r: 0.01,
      },
    );
  }
  lathe(
    band,
    at(1.12),
    D,
    [
      [0, 1.42],
      [0, 1.545],
      [0.05, 1.55],
      [0.09, 1.53],
      [0.6, 1.53],
      [0.63, 1.555],
      [0.68, 1.555],
      [0.68, 1.52],
    ],
    128,
  );
  for (let i = 0; i < 64; i++) {
    const a = (2 * Math.PI * i) / 64;
    lathe(
      bare,
      [c(1.46), 1.53 * Math.cos(a), 1.53 * Math.sin(a)],
      [0, Math.cos(a), Math.sin(a)],
      [
        [0, 0.012],
        [0.012, 0.01],
        [0.012, 0],
      ],
      6,
    );
  }
  // the tank under its foam, its seams, the band it was held to the interstage by
  lathe(
    foam,
    at(1.8),
    D,
    [
      [0, 1.525],
      [0.03, 1.545],
      [2.55, 1.545],
    ],
    128,
  );
  lathe(
    hard("centaur", KIND.foam, [0.42, 0.33, 0.17]),
    at(4.35),
    D,
    [
      [0, 1.545],
      [0.008, 1.54],
      [0.022, 1.54],
      [0.03, 1.545],
    ],
    128,
  );
  lathe(
    foam,
    at(4.38),
    D,
    [
      [0, 1.545],
      [2.5, 1.545],
      [2.54, 1.525],
    ],
    128,
  );
  lathe(
    bare,
    at(6.92),
    D,
    [
      [0, 1.52],
      [0, 1.56],
      [0.09, 1.56],
      [0.12, 1.53],
      [0.42, 1.525],
    ],
    128,
  );
  // the cable tunnel and the hydrogen's lines down its side
  box(foam, [c(4.35), 0, 1.6], [2.5, 0.11, 0.07], { r: 0.03 });
  tube(bare, [c(1.9), 0.55, 1.5], [c(7.0), 0.55, 1.5], 0.045, 14);
  tube(bare, [c(2.6), -1.6, -0.1], [c(7.2), -1.6, -0.1], 0.06, 14);
  // the oxygen tank's bottom, its bright blanket, the thrust barrel
  const dome: [number, number][] = [];
  for (let i = 0; i <= 14; i++) {
    const a = (i / 14) * (Math.PI / 2) * 0.86;
    dome.push([0.98 * Math.sin(a), 1.5 * Math.cos(a)]);
  }
  lathe(silver("centaur", 210, 0.012), at(7.34), D, dome, 96);
  lathe(
    bare,
    at(8.2),
    D,
    [
      [0, 0.42],
      [0.24, 0.4],
      [0.24, 0],
    ],
    48,
  );
  // the bottles about the engines: helium, hydrazine
  for (const [a, r, m] of [
    [0.6, 0.3, 0],
    [2.4, 0.3, 0],
    [3.7, 0.26, 1],
    [5.5, 0.26, 1],
  ] as const) {
    const o: V = [c(7.95), 1.12 * Math.cos(a), 1.12 * Math.sin(a)];
    const p: [number, number][] = [];
    for (let i = 0; i <= 12; i++) p.push([-r * Math.cos((Math.PI * i) / 12), r * Math.sin((Math.PI * i) / 12)]);
    lathe(m ? hard("centaur", KIND.titanium, [0.6, 0.57, 0.52]) : gold("centaur"), o, D, p, 28);
  }
  // its small thrusters, four pairs on the aft ring
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    for (const k of [-0.05, 0.05]) {
      const o: V = [c(7.22), 1.6 * Math.cos(a + k), 1.6 * Math.sin(a + k)];
      box(bare, o, [0.06, 0.04, 0.04], { r: 0.006 });
      lathe(
        hard("centaur", KIND.titanium, [0.4, 0.37, 0.34]),
        add(o, D, 0.05),
        D,
        [
          [0, 0.012],
          [0.09, 0.035],
        ],
        14,
      );
    }
  }
  // two RL10A-4: the pumps, the chamber, the bell of tubes and its carbon end
  for (const s of [1, -1]) {
    const o: V = [c(8.3), s * 0.66, 0];
    const bell: [number, number][] = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      bell.push([0.32 + 1.42 * u, 0.075 + 0.51 * u ** 0.62]);
    }
    lathe(
      bare,
      o,
      D,
      [
        [-0.06, 0],
        [-0.06, 0.16],
        [0.06, 0.17],
        [0.1, 0.13],
        [0.22, 0.125],
        [0.32, 0.075],
      ],
      32,
    );
    lathe(hard("centaur", KIND.titanium, [0.62, 0.6, 0.58]), o, D, bell.slice(0, 11), 64);
    lathe(hard("centaur", KIND.black, [0.16, 0.15, 0.15]), o, D, bell.slice(10), 64);
    lathe(
      hard("centaur", KIND.bell, [0.2, 0.18, 0.17]),
      add(o, D, 0.0),
      D,
      bell.map(([a, r]) => [a, r - 0.006] as [number, number]),
      64,
      true,
    );
    disc(hard("centaur", KIND.bell, [0.2, 0.18, 0.17]), [o[0] - 0.33, o[1], 0], D, 0.074, 24);
    for (const [t, r] of [
      [0.75, 0.375],
      [1.12, 0.46],
    ] as const)
      lathe(
        bare,
        add(o, D, t),
        D,
        [
          [0, r],
          [0.012, r + 0.02],
          [0.03, r + 0.02],
          [0.042, r + 0.01],
        ],
        64,
      );
    box(bare, [o[0] - 0.1, o[1], 0.24], [0.16, 0.09, 0.09], { r: 0.02 });
    tube(silver("centaur", 220, 0.003), [o[0] - 0.02, o[1] - 0.05 * s, 0.3], [o[0] + 0.45, 0.25 * s, 0.35], 0.055, 16);
    tube(bare, [o[0] - 0.05, o[1], -0.2], [o[0] - 0.5, o[1], -0.29], 0.03, 12);
    // (the arms that steer it)
    for (const z of [0.3, -0.3]) tube(bare, [o[0] + 0.2, o[1] * 0.4, z], [o[0] - 0.36, o[1], z * 0.45], 0.02, 10);
  }
}

// ------------------------------------------------------------------------------------ the sky's share (ambient occlusion)
const NV = vp.length / 3;
const P = Float32Array.from(vp);
const N = Float32Array.from(vn);
const I = Uint32Array.from(ix);
const NT = I.length / 3;
/** its first triangle, its first vertex: the probe's own sky does not see it (it is there an hour of thirty years) */
const CENTAUR_TRI = CENTAUR_FROM / 3;
const CENTAUR_VERT = I[CENTAUR_FROM]!;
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
function hit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, own: boolean): boolean {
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
      if (own && order[i]! >= CENTAUR_TRI) continue;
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
    if (!hit(o[0], o[1], o[2], d[0], d[1], d[2], 2.5, v < CENTAUR_VERT)) free++;
  }
  sky[v] = free / RAYS;
}

// ------------------------------------------------------------------------------------ packed
const STRIDE = 24;
const raw = new Uint8Array(NV * STRIDE);
const dv = new DataView(raw.buffer);
let radius = 0;
for (let v = 0; v < NV; v++) {
  const o = v * STRIDE;
  const m = mats[vm[v]!]!;
  for (let k = 0; k < 3; k++) {
    // (to a tenth of a millimetre: it packs better)
    dv.setFloat32(o + 4 * k, Math.round(P[3 * v + k]! * 1e4) / 1e4, true);
    dv.setInt8(o + 12 + k, Math.round(N[3 * v + k]! * 127));
    dv.setUint8(o + 16 + k, Math.round(m.col[k]! * 255));
  }
  dv.setInt8(o + 15, Math.round(sky[v]! * 127));
  dv.setUint8(o + 19, m.kind);
  dv.setUint8(o + 20, partIndex(m.part));
  if (v < CENTAUR_VERT) radius = Math.max(radius, Math.hypot(P[3 * v]!, P[3 * v + 1]!, P[3 * v + 2]!));
}
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
// the same vertices welded
const seen = new Map<string, number>();
const remap = new Uint32Array(NV);
const kept: number[] = [];
for (let v = 0; v < NV; v++) {
  const key = Buffer.from(raw.buffer, v * STRIDE, STRIDE).toString("latin1");
  let id = seen.get(key);
  if (id === undefined) {
    id = kept.length;
    seen.set(key, id);
    kept.push(v);
  }
  remap[v] = id;
}
const wi: number[] = [];
for (let t = 0; t < NT; t++) {
  const [a, b, c] = [remap[I[3 * t]!]!, remap[I[3 * t + 1]!]!, remap[I[3 * t + 2]!]!];
  if (a !== b && b !== c && c !== a) wi.push(a, b, c);
}
let idx = Uint32Array.from(wi);
let vb = new Uint8Array(kept.length * STRIDE);
kept.forEach((v, i) => vb.set(raw.subarray(v * STRIDE, (v + 1) * STRIDE), i * STRIDE));
// the levels: all of it; an eighth (a few hundred pixels); a sixtieth (a few dozen)
const pos = new Float32Array(kept.length * 3);
kept.forEach((v, i) => pos.set(P.subarray(3 * v, 3 * v + 3), 3 * i));
// — the probe's own three, then the Centaur's three
const isC = (t: number) => vb[wi[3 * t]! * STRIDE + 20] === partIndex("centaur");
const split = [false, true].map((c) => Uint32Array.from(wi.filter((_, i) => isC(Math.floor(i / 3)) === c)));
const levels = split.flatMap((own) => [
  own,
  ...(
    [
      [0.14, 0.004],
      [0.022, 0.02],
    ] as const
  ).map(
    ([share, err]) =>
      MeshoptSimplifier.simplify(own, pos, 3, Math.floor((own.length * share) / 3) * 3, err, [
        "Prune",
      ] as never)[0] as Uint32Array<ArrayBuffer>,
  ),
]);
const all = new Uint32Array(levels.reduce((a, l) => a + l.length, 0));
let at = 0;
const spans = levels.map((l) => {
  all.set(l, at);
  at += l.length;
  return [at - l.length, l.length] as const;
});
// (each level's triangles for the cache, the vertices in the first's order)
const [re, unique] = MeshoptEncoder.reorderMesh(Uint32Array.from([...levels[0]!, ...levels[3]!]), true, true);
const vb2 = new Uint8Array(unique * STRIDE);
for (let v = 0; v < kept.length; v++) if (re[v]! !== 0xffffffff) vb2.set(vb.subarray(v * STRIDE, (v + 1) * STRIDE), re[v]! * STRIDE);
vb = vb2;
idx = all.map((i) => re[i]!) as Uint32Array<ArrayBuffer>;

const head = new DataView(new ArrayBuffer(16 + 8 * spans.length + 8));
new Uint8Array(head.buffer).set(new TextEncoder().encode("SOHM"));
head.setUint32(4, 2, true);
head.setUint32(8, spans.length, true);
head.setFloat32(12, radius, true);
spans.forEach(([a, n], i) => {
  head.setUint32(16 + 8 * i, a, true);
  head.setUint32(20 + 8 * i, n, true);
});
head.setUint32(16 + 8 * spans.length, unique, true);
head.setUint32(20 + 8 * spans.length, idx.length, true);
const out = Buffer.concat([new Uint8Array(head.buffer), vb, new Uint8Array(idx.buffer)]);
const gz = gzipSync(out, { level: 9 });
await Bun.write(new URL("../assets/soho/soho.bin", import.meta.url).pathname, gz);
console.log(
  `${unique} vertices, triangles ${spans.map((s) => s[1] / 3).join(" / ")}, radius ${radius.toFixed(2)} m, ${(out.length / 1e6).toFixed(1)} MB, ${(gz.length / 1e6).toFixed(2)} MB gzip`,
);

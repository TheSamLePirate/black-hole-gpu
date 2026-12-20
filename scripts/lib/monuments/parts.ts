// The monuments' shared materials and architectural parts (docs/MONUMENTS.md): columns, colonnades, arcades, cornices, domes,
// spires, banded glass shafts, lattices — built on mesh.ts, in metres, east-north-up.

import { type Material, type Mesh, type P2, type V3, add, archHole, circle, lerp3, rect, Rz, T } from "./mesh";

/** the palette: sRGB colours read on photographs of each stone or finish in daylight (approached) */
export const PALETTE = {
  limestone: { name: "limestone", rgb: [214, 204, 182], weather: 0.1 },
  limestoneDark: { name: "limestone-dark", rgb: [176, 165, 144], weather: 0.12 },
  travertine: { name: "travertine", rgb: [205, 190, 160], weather: 0.14 },
  marble: { name: "marble", rgb: [232, 228, 219], weather: 0.05 },
  marbleWarm: { name: "marble-warm", rgb: [222, 208, 184], weather: 0.1 },
  sandstone: { name: "sandstone", rgb: [210, 176, 128], weather: 0.12 },
  sandstoneRed: { name: "sandstone-red", rgb: [168, 92, 70], weather: 0.1 },
  granite: { name: "granite", rgb: [150, 146, 140], weather: 0.08 },
  granitePink: { name: "granite-pink", rgb: [176, 144, 128], weather: 0.06 },
  sarsen: { name: "sarsen", rgb: [158, 152, 136], weather: 0.18 },
  tuff: { name: "tuff", rgb: [120, 110, 98], weather: 0.16 },
  brick: { name: "brick", rgb: [150, 72, 56], weather: 0.08 },
  brickRed: { name: "brick-red", rgb: [168, 52, 42], weather: 0.06 },
  plaster: { name: "plaster", rgb: [226, 220, 206], weather: 0.04 },
  concrete: { name: "concrete", rgb: [178, 176, 170], weather: 0.06 },
  concreteWarm: { name: "concrete-warm", rgb: [196, 188, 172], weather: 0.05 },
  copper: { name: "copper-patina", rgb: [108, 170, 146], weather: 0.08 },
  bronze: { name: "bronze", rgb: [96, 74, 50], weather: 0.05, rough: 0.5, metal: 1 },
  gold: { name: "gold", rgb: [212, 170, 72], noFootShade: true, rough: 0.35, metal: 1 },
  steel: { name: "steel", rgb: [168, 172, 178], noFootShade: true, rough: 0.4, metal: 1 },
  steelDark: { name: "steel-dark", rgb: [72, 76, 82], noFootShade: true, rough: 0.5, metal: 1 },
  stainless: { name: "stainless", rgb: [196, 200, 206], noFootShade: true, rough: 0.25, metal: 1 },
  glass: { name: "glass", rgb: [64, 86, 104], noFootShade: true, rough: 0.08 },
  glassBlue: { name: "glass-blue", rgb: [70, 110, 140], noFootShade: true, rough: 0.08 },
  glassGreen: { name: "glass-green", rgb: [78, 112, 108], noFootShade: true, rough: 0.08 },
  glassDark: { name: "glass-dark", rgb: [36, 44, 54], noFootShade: true, rough: 0.08 },
  white: { name: "white", rgb: [236, 236, 232], weather: 0.02 },
  tile: { name: "tile-white", rgb: [240, 238, 228], weather: 0.02 },
  red: { name: "red", rgb: [196, 52, 36], weather: 0.03 },
  intlOrange: { name: "international-orange", rgb: [222, 84, 38], weather: 0.03 },
  slate: { name: "slate", rgb: [72, 76, 84], weather: 0.04 },
  leadRoof: { name: "lead-roof", rgb: [96, 102, 108], weather: 0.04 },
  dark: { name: "dark", rgb: [30, 30, 32], noFootShade: true },
  clockFace: { name: "clock-face", rgb: [236, 228, 200], noFootShade: true },
  grass: { name: "grass", rgb: [92, 120, 60], weather: 0.1 },
  water: { name: "water", rgb: [52, 78, 92], noFootShade: true, rough: 0.05 },
  wood: { name: "wood", rgb: [110, 76, 48], weather: 0.08 },
  basalt: { name: "basalt", rgb: [88, 80, 74], weather: 0.14 },
  redOchre: { name: "red-ochre", rgb: [150, 70, 52], weather: 0.1 },
} satisfies Record<string, Material>;

export type Pal = keyof typeof PALETTE;
/** the material's index in the mesh */
export const mat = (M: Mesh, k: Pal, over: Partial<Material> = {}): number =>
  M.mat({ ...(PALETTE[k] as Material), ...over, name: over.name ?? PALETTE[k].name });

/** a classical column at (x, y) from z0: its base, a shaft tapering to `top` of its radius (entasis approached), a capital */
export function column(
  M: Mesh,
  m: number,
  x: number,
  y: number,
  z0: number,
  h: number,
  r: number,
  o: { sides?: number; top?: number; order?: "doric" | "ionic" | "corinthian" | "tuscan"; plinth?: boolean } = {},
): void {
  const n = o.sides ?? 16;
  const top = o.top ?? 0.82;
  const order = o.order ?? "doric";
  const base = order === "doric" ? 0 : 0.5 * r;
  const cap = order === "corinthian" ? 1.15 * r * 2 : order === "ionic" ? 0.7 * r : 0.55 * r;
  const shaft = h - base - cap;
  M.at(T(x, y, z0), () => {
    if (o.plinth || order === "ionic" || order === "corinthian" || order === "tuscan") {
      if (o.plinth) M.block(m, 0, 0, 0, 2.7 * r, 2.7 * r, 0.25 * r);
      M.lathe(
        m,
        [
          [1.3 * r, o.plinth ? 0.25 * r : 0],
          [1.3 * r, base * 0.45],
          [1.1 * r, base * 0.6],
          [1.15 * r, base * 0.8],
          [r, base],
          [0, base],
        ].map(([a, b]) => [a!, b!] as P2),
        n,
      );
    }
    // (the shaft: a slight swell a third up, its flutes as the sides)
    const prof: P2[] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const swell = 0.02 * Math.sin(Math.PI * Math.min(1, t * 1.5));
      prof.push([r * (1 - (1 - top) * t + swell), base + shaft * t]);
    }
    M.lathe(m, [[0, base], ...prof, [0, base + shaft]], n);
    const z = base + shaft;
    if (order === "doric" || order === "tuscan") {
      // echinus and abacus
      M.lathe(
        m,
        [
          [0, z],
          [top * r, z],
          [1.25 * r, z + cap * 0.55],
          [0, z + cap * 0.55],
          // (its flare's normals not smoothed into its flat faces: they would point inwards there)
        ],
        n,
        { smoothAlong: false },
      );
      M.block(m, 0, 0, z + cap * 0.55, 2.6 * r, 2.6 * r, cap * 0.45);
    } else if (order === "ionic") {
      M.block(m, 0, 0, z, 2.2 * r, 1.6 * r, cap * 0.6);
      for (const s of [-1, 1]) M.at(T(s * 1.05 * r, 0, z + cap * 0.3), () => M.tube(m, [0, -0.8 * r, 0], [0, 0.8 * r, 0], 0.32 * r, 8));
      M.block(m, 0, 0, z + cap * 0.6, 2.4 * r, 2.4 * r, cap * 0.4);
    } else {
      // corinthian: a bell of leaves, its abacus
      M.lathe(
        m,
        [
          [0, z],
          [top * r, z],
          [top * r * 1.1, z + cap * 0.35],
          [1.35 * r, z + cap * 0.8],
          [0, z + cap * 0.8],
        ],
        n,
      );
      M.block(m, 0, 0, z + cap * 0.8, 2.8 * r, 2.8 * r, cap * 0.2);
    }
  });
}

/** a row of columns from a to b (n of them, ends included) */
export function colonnade(
  M: Mesh,
  m: number,
  a: P2,
  b: P2,
  n: number,
  z0: number,
  h: number,
  r: number,
  o: Parameters<typeof column>[7] = {},
): void {
  for (let k = 0; k < n; k++) {
    const t = n === 1 ? 0.5 : k / (n - 1);
    column(M, m, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z0, h, r, o);
  }
}

/** a moulded band around a polygon (a cornice): its outline grown by `out`, from z to z + h */
export function band(M: Mesh, m: number, poly: P2[], z: number, h: number, out: number): void {
  M.prism(m, grow(poly, out), z, z + h);
}
/** a polygon offset outward by d (its corners mitred) */
export function grow(poly: P2[], d: number): P2[] {
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += poly[i]![0] * poly[(i + 1) % n]![1] - poly[(i + 1) % n]![0] * poly[i]![1];
  const s = area > 0 ? 1 : -1;
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n]!,
      b = poly[(i + 1) % n]!;
    const e1 = norm2([p[0] - a[0], p[1] - a[1]]),
      e2 = norm2([b[0] - p[0], b[1] - p[1]]);
    const n1: P2 = [e1[1] * s, -e1[0] * s],
      n2: P2 = [e2[1] * s, -e2[0] * s];
    const bis = norm2([n1[0] + n2[0], n1[1] + n2[1]]);
    const k = d / Math.max(0.2, bis[0] * n1[0] + bis[1] * n1[1]);
    return [p[0] + bis[0] * k, p[1] + bis[1] * k];
  });
}
const norm2 = (v: P2): P2 => {
  const l = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / l, v[1] / l];
};

/** a dome: a hemisphere (or a stretched one: `rise` its height over its radius), on its drum's top at z */
export function dome(M: Mesh, m: number, cx: number, cy: number, z: number, r: number, rise = 1, n = 24, rings = 8): void {
  const prof: P2[] = [];
  for (let k = 0; k <= rings; k++) {
    const a = (Math.PI / 2) * (k / rings);
    prof.push([r * Math.cos(a), z + r * rise * Math.sin(a)]);
  }
  M.at(T(cx, cy, 0), () => M.lathe(m, [[0, z], ...prof], n));
}
/** an onion dome (bulb wider than its neck, its tip drawn up), its foot's radius r at z, its height h */
export function onion(M: Mesh, m: number, cx: number, cy: number, z: number, r: number, h: number, n = 16, bulge = 1.25): void {
  const prof: P2[] = [
    [0, z],
    [r, z],
    [r * bulge, z + 0.22 * h],
    [r * bulge * 1.02, z + 0.34 * h],
    [r * bulge * 0.9, z + 0.48 * h],
    [r * 0.62, z + 0.62 * h],
    [r * 0.3, z + 0.76 * h],
    [r * 0.1, z + 0.9 * h],
    [0, z + h],
  ];
  M.at(T(cx, cy, 0), () => M.lathe(m, prof, n));
}
/** a cross on a sphere, a finial (its height h) */
export function finial(M: Mesh, m: number, x: number, y: number, z: number, h: number): void {
  M.sphere(m, [x, y, z + 0.12 * h], 0.12 * h, 8, 5);
  M.beam(m, [x, y, z + 0.2 * h], [x, y, z + h], 0.06 * h);
  M.beam(m, [x - 0.22 * h, y, z + 0.7 * h], [x + 0.22 * h, y, z + 0.7 * h], 0.05 * h);
}

/**
 * A shaft of glass in bands: a polygon (anticlockwise) from z0 to z1, every `floor` metres a spandrel band of `frame` (proud by
 * `proud`, `bandH` high) — the floors read from afar, and vertical fins every `fin` corners when given.
 */
export function glassShaft(
  M: Mesh,
  glass: number,
  frame: number,
  poly: P2[],
  z0: number,
  z1: number,
  o: { floor?: number; bandH?: number; proud?: number; scaleAt?: (z: number) => number; every?: number } = {},
): void {
  const floor = o.floor ?? 4;
  const every = o.every ?? 4;
  const bandH = o.bandH ?? 0.9;
  const proud = o.proud ?? 0.12;
  const k = o.scaleAt ?? (() => 1);
  const ringAt = (z: number, d = 0): V3[] => {
    const g = d ? grow(poly, d / Math.max(1e-6, k(z))) : poly;
    return g.map((p) => [p[0] * k(z), p[1] * k(z), z] as V3);
  };
  // the glass core whole, then its bands (every `every` floors one, the floors between read by the glass's own reflections)
  const steps = Math.max(1, Math.round((z1 - z0) / (floor * every)));
  const rings: V3[][] = [];
  for (let s = 0; s <= steps; s++) rings.push(ringAt(z0 + ((z1 - z0) * s) / steps));
  M.loft(glass, rings);
  for (let s = 1; s < steps; s++) {
    const z = z0 + ((z1 - z0) * s) / steps;
    M.loft(frame, [ringAt(z - bandH / 2, proud), ringAt(z + bandH / 2, proud)]);
  }
}

/** a square lattice leg (four chords, their panels braced) from foot rectangle to head rectangle (corners anticlockwise) */
export function latticeBox(M: Mesh, m: number, foot: V3[], head: V3[], panels: number, chord: number, brace: number): void {
  const at = (k: number, c: number) => lerp3(foot[c]!, head[c]!, k / panels);
  for (let c = 0; c < 4; c++) M.beam(m, foot[c]!, head[c]!, chord);
  for (let k = 0; k <= panels; k++) for (let c = 0; c < 4; c++) M.beam(m, at(k, c), at(k, (c + 1) % 4), brace);
  for (let k = 0; k < panels; k++)
    for (let c = 0; c < 4; c++) {
      const d = (c + 1) % 4;
      M.beam(m, at(k, c), at(k + 1, d), brace * 0.8);
      M.beam(m, at(k, d), at(k + 1, c), brace * 0.8);
    }
}

/** a wall along x with a row of arched openings (n bays between x0 and x1), its face toward −y at y0 */
export function arcadeWall(
  M: Mesh,
  m: number,
  x0: number,
  x1: number,
  y0: number,
  z0: number,
  z1: number,
  thick: number,
  n: number,
  o: { open?: number; sill?: number; spring?: number; pointed?: number; seg?: number } = {},
): void {
  const bay = (x1 - x0) / n;
  const half = (bay * (o.open ?? 0.6)) / 2;
  const sill = o.sill ?? 0;
  const spring = o.spring ?? (z1 - z0 - sill) * 0.75 - half;
  const holes: P2[][] = [];
  for (let k = 0; k < n; k++) holes.push(archHole(x0 + bay * (k + 0.5), z0 + sill, half, Math.max(0, spring), o.seg ?? 8, o.pointed ?? 0));
  M.wallX(m, x0, x1, z0, z1, y0, thick, holes);
}

/** windows as dark insets on a wall along x at y (its face to −y): rows × cols, each w × h, their sills from z0 every dz */
export function windowsX(
  M: Mesh,
  m: number,
  x0: number,
  x1: number,
  y: number,
  cols: number,
  rows: number,
  z0: number,
  dz: number,
  w: number,
  h: number,
  depth = 0.08,
): void {
  const dx = (x1 - x0) / cols;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      M.box(m, [x0 + dx * (c + 0.5) - w / 2, y - depth, z0 + r * dz], [x0 + dx * (c + 0.5) + w / 2, y + 0.02, z0 + r * dz + h]);
}

/** a regular polygon's corners scaled (for towers) */
export const ngon = (n: number, r: number, phase = 0) => circle(r, n, phase);
export { rect, add, Rz, T };

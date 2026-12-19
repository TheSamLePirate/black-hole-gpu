// The lighthouses' towers (docs/PLAN-PHARES-AAA.md PH4): a tower made from what the sources say of it — its height, its focal
// height over the sea, its shape (OSM lighthouse:shape, the lists of lights' description: « White round tower, red bands »), its
// colours and their pattern — and, where they say nothing, a plain white masonry tower: its lantern at the light's focal height
// over the ground under it, a gallery, a watch room, the lantern's glazing between its mullions, its roof. The optic is not drawn:
// the glazing is opaque — the craft's glass (158) is drawn clear: the lantern looked open, its roof floating (e2e phares-nuit,
// 19 Dec 2026) —; its turning is the beams' (beamAzimuths: the same instant a ship at a bearing sees the flash, a panel faces it —
// world/lighthouses/character.ts lightAt — beams.ts).
// Meshes for the craft's pass (ship.ts setDynamicMesh): vertices of 10 floats (position, normal, material, occlusion, uv), the
// materials 90 (flat colour, sRGB packed in uv: r + 256·g in u, b in v) and 159 (metal). Local frame: x west, y up,
// z north (right-handed, as the approach lights' — controller/lighthouses.ts places it on the geodetic axes), origin at the foot
// on the ground. Pure.

import type { Character } from "./character";
import type { Lighthouse } from "./tiles";

export type V3 = [number, number, number];
export type RGB = [number, number, number];

/** the tower's kind: a masonry or concrete tower (a solid of revolution or a prism), a lattice of steel, a column or mast */
export type TowerKind = "tower" | "lattice" | "column";

/** What the mesh is made from. */
export interface TowerProfile {
  kind: TowerKind;
  /** the lantern's centre over the foot [m] — the light's focal height over the ground */
  lanternAt: number;
  /** the focal height over the sea that comes with it [m] (the source's when it fits the ground, else the tower's) */
  focal: number;
  /** the shaft's radius at the foot and the top [m]; its sides (4 square, 8 octagonal, 24 round) */
  r0: number;
  r1: number;
  sides: number;
  /** the shaft's top over the foot [m] (the gallery's floor) */
  shaftTop: number;
  /** the lantern's radius and glazed height [m] */
  lr: number;
  lh: number;
  /** the shaft's colours, top band first, and their pattern */
  colours: RGB[];
  pattern: "plain" | "horizontal" | "vertical";
  /** the bands' count (horizontal) */
  bands: number;
  /** the lantern roof's colour */
  roof: RGB;
  /** the tower's whole height over the foot [m] */
  height: number;
  /** a heritage tower's Wikidata item (heritage.ts: its own mesh) */
  heritage?: string;
  /** the radius its foot covers [m] (the plinth's, a heritage tower's base or crown): the game's buildings under it left out */
  footprint: number;
}

/** colours by their names (OSM seamark colours, the lists of lights' words), sRGB */
export const TOWER_COLOURS: Record<string, RGB> = {
  white: [0.92, 0.92, 0.9],
  red: [0.72, 0.13, 0.1],
  black: [0.08, 0.08, 0.08],
  green: [0.12, 0.45, 0.22],
  grey: [0.55, 0.55, 0.55],
  gray: [0.55, 0.55, 0.55],
  yellow: [0.92, 0.76, 0.12],
  lightyellow: [0.94, 0.9, 0.72],
  cream: [0.94, 0.9, 0.76],
  brown: [0.45, 0.3, 0.2],
  blue: [0.12, 0.26, 0.6],
  orange: [0.9, 0.45, 0.1],
  pink: [0.9, 0.62, 0.66],
  stone: [0.66, 0.63, 0.57],
};
const STONE = TOWER_COLOURS.stone!;
const WHITE = TOWER_COLOURS.white!;
export const DARK: RGB = [0.1, 0.1, 0.11];
/** the lantern's glazing seen from outside (sRGB, a flat dark tint: the craft's glass 158 is drawn clear — e2e phares-nuit, 19 Dec 2026: the lantern looked open, its roof floating) */
export const GLAZING: RGB = [0.16, 0.2, 0.22];

/** the colour words of a text, in their order (« White square tower, black bands » → white, black) */
export function colourWords(text: string): string[] {
  const out: string[] = [];
  for (const w of text.toLowerCase().split(/[^a-z]+/)) if (w && TOWER_COLOURS[w] && w !== "stone") out.push(w === "gray" ? "grey" : w);
  return out;
}

/** The tower's profile: `groundMsl` the ground's height over the sea at its foot [m] (null not known: taken at the sea). */
export function towerProfile(l: Lighthouse, groundMsl: number | null): TowerProfile {
  const g = Math.max(groundMsl ?? 0, 0);
  const rec = l.rec;
  const sh = (rec.sh ?? "").toLowerCase();
  // (the lantern at the source's focal height when it is over the ground by 3 m at least — a focal height under the relief read is
  // the relief's or the source's error: the tower's own then)
  let lanternAt: number;
  if (l.focalKnown && l.focal - g >= 3) lanternAt = l.focal - g;
  else if (rec.h !== undefined) lanternAt = rec.h * 0.86;
  else lanternAt = 14;
  lanternAt = Math.min(Math.max(lanternAt, 3), 140);
  const kind: TowerKind = /lattice|skeleton|framework|pylon|trellis|metal frame/.test(sh)
    ? "lattice"
    : /column|mast|post|pole|pillar|pile\b/.test(sh)
      ? "column"
      : "tower";
  const sides = /square|quadrangular|pyramid/.test(sh) ? 4 : /hexagonal/.test(sh) ? 6 : /octagonal/.test(sh) ? 8 : 24;
  const lh = Math.min(Math.max(lanternAt * 0.1, 1.4), 4.2);
  const lr = kind === "column" ? 0.55 : Math.min(Math.max(lanternAt * 0.075, 0.9), 2.4);
  const shaftTop = Math.max(lanternAt - lh / 2 - 0.25 * lh - 0.35, 1);
  const taper = /pyramid/.test(sh) ? 0.45 : /cylindric/.test(sh) ? 1 : sides === 4 ? 0.85 : 0.72;
  const r0 = kind === "column" ? 0.4 : Math.min(Math.max(lanternAt * 0.085 + 1.2, 1.6), 8);
  const r1 = kind === "column" ? 0.4 : Math.max(r0 * taper, lr + 0.35);
  // (the colours: OSM's, else the description's words, else white — a masonry or stone tower its stone)
  const words = rec.co ? rec.co.split(";").map((w) => w.trim().toLowerCase()) : colourWords(sh);
  const colours = words.map((w) => TOWER_COLOURS[w]).filter((c): c is RGB => !!c);
  if (!colours.length) colours.push(/masonry|stone|granite/.test(sh) && !/white/.test(sh) ? STONE : WHITE);
  let pattern: TowerProfile["pattern"] =
    rec.pa === "vertical" ? "vertical" : rec.pa === "horizontal" || /band|stripe/.test(sh) ? "horizontal" : "plain";
  if (colours.length < 2) pattern = "plain";
  const bands = pattern === "horizontal" ? Math.max(colours.length, Math.min(Math.round(shaftTop / 7), 7) | 0) || colours.length : 1;
  const roof = colours.some((c) => c === TOWER_COLOURS.red) ? TOWER_COLOURS.red! : DARK;
  const height = lanternAt + lh / 2 + lr * 0.7 + 1.2;
  return {
    kind,
    lanternAt,
    focal: g + lanternAt,
    r0,
    r1,
    sides,
    shaftTop,
    lr,
    lh,
    colours,
    pattern,
    bands,
    roof,
    height,
    footprint: r0 + 0.5,
  };
}

/** The outline a tower's foot masks the game's buildings with (system/building-masks.ts: a building whose centre falls inside is
 *  not drawn — OSM / Overture map many lighthouses as a building, extruded over the tower: Bell Rock stood hidden in a block, e2e
 *  phares-nuit PH6, 19 Dec 2026): a 16-gon `r` [m] about the foot, [lon, lat] [°] (flat east/north offsets: a few metres). */
export function towerMaskRing(lat: number, lon: number, r: number): [number, number][] {
  const mLat = 111_320,
    mLon = 111_320 * Math.cos((lat * Math.PI) / 180);
  const out: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    const t = (i / 16) * 2 * Math.PI;
    out.push([lon + (r * Math.cos(t)) / mLon, lat + (r * Math.sin(t)) / mLat]);
  }
  return out;
}

/** a vertex's colour for materials 90, 159 (r and g packed in u, b in v — sRGB) */
export const pack = (c: RGB): [number, number] => [Math.round(c[0] * 255) + 256 * Math.round(c[1] * 255), c[2]];

/** A mesh being made. */
export class Mesh {
  v: number[] = [];
  ix: number[] = [];
  /** a triangle (wound with its normal: flipped when cross(b − a, c − a) runs against it) */
  tri(a: V3, b: V3, c: V3, na: V3, nb: V3, nc: V3, mat: number, col: RGB) {
    const k = this.v.length / 10;
    const [u, w] = pack(col);
    for (const [p, n] of [
      [a, na],
      [b, nb],
      [c, nc],
    ] as const)
      this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], mat, 1, u, w);
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    const n = [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]];
    if (cr[0]! * n[0]! + cr[1]! * n[1]! + cr[2]! * n[2]! >= 0) this.ix.push(k, k + 1, k + 2);
    else this.ix.push(k, k + 2, k + 1);
  }
  quad(a: V3, b: V3, c: V3, d: V3, na: V3, nb: V3, nc: V3, nd: V3, mat: number, col: RGB) {
    this.tri(a, b, c, na, nb, nc, mat, col);
    this.tri(a, c, d, na, nc, nd, mat, col);
  }
  /** A surface of revolution: a profile [r, y] about the y axis (its normal (dy, −dr): outward going up, up going in on a top),
   *  `sides` facets (flat-shaded up to 12, smooth over), turned by `turn` [rad]. */
  lathe(
    profile: [number, number][],
    sides: number,
    mat: number,
    col: RGB | ((facet: number) => RGB),
    turn = sides === 4 ? Math.PI / 4 : 0,
  ) {
    const smooth = sides > 12;
    for (let i = 0; i + 1 < profile.length; i++) {
      const [ra, ya] = profile[i]!,
        [rb, yb] = profile[i + 1]!;
      if (ra === rb && ya === yb) continue;
      const dl = Math.hypot(rb - ra, yb - ya);
      const nr = (yb - ya) / dl,
        ny = -(rb - ra) / dl;
      for (let s = 0; s < sides; s++) {
        const t0 = turn + (s / sides) * 2 * Math.PI,
          t1 = turn + ((s + 1) / sides) * 2 * Math.PI,
          tm = (t0 + t1) / 2;
        const at = (r: number, y: number, t: number): V3 => [r * Math.cos(t), y, r * Math.sin(t)];
        const nAt = (t: number): V3 => [nr * Math.cos(t), ny, nr * Math.sin(t)];
        const n0 = smooth ? nAt(t0) : nAt(tm),
          n1 = smooth ? nAt(t1) : nAt(tm);
        const c = typeof col === "function" ? col(s) : col;
        this.quad(at(ra, ya, t0), at(ra, ya, t1), at(rb, yb, t1), at(rb, yb, t0), n0, n1, n1, n0, mat, c);
      }
    }
  }
  /** A beam of square section `w` [m] from a to b (its four sides). */
  beam(a: V3, b: V3, w: number, mat: number, col: RGB) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(d[0]!, d[1]!, d[2]!) || 1;
    const t = d.map((x) => x / L) as V3;
    const ref: V3 = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm(cross(t, ref)),
      v = cross(t, u);
    const h = w / 2;
    const corner = (p: V3, su: number, sv: number): V3 => [
      p[0] + (u[0] * su + v[0] * sv) * h,
      p[1] + (u[1] * su + v[1] * sv) * h,
      p[2] + (u[2] * su + v[2] * sv) * h,
    ];
    const sidesUV: [number, number, number, number][] = [
      [1, -1, 1, 1],
      [1, 1, -1, 1],
      [-1, 1, -1, -1],
      [-1, -1, 1, -1],
    ];
    for (const [a1, a2, b1, b2] of sidesUV) {
      const n = norm([u[0] * (a1 + b1) + v[0] * (a2 + b2), u[1] * (a1 + b1) + v[1] * (a2 + b2), u[2] * (a1 + b1) + v[2] * (a2 + b2)]);
      this.quad(corner(a, a1, a2), corner(a, b1, b2), corner(b, b1, b2), corner(b, a1, a2), n, n, n, n, mat, col);
    }
  }
  /** A box centred at c, of half-sizes h, turned by `yaw` about y [rad]. */
  box(c: V3, h: V3, yaw: number, mat: number, col: RGB) {
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw);
    const R = (p: V3): V3 => [c[0] + p[0] * cy - p[2] * sy, c[1] + p[1], c[2] + p[0] * sy + p[2] * cy];
    const Rn = (n: V3): V3 => [n[0] * cy - n[2] * sy, n[1], n[0] * sy + n[2] * cy];
    const [x, y, z] = h;
    const faces: [V3, V3[]][] = [
      [
        [1, 0, 0],
        [
          [x, -y, -z],
          [x, y, -z],
          [x, y, z],
          [x, -y, z],
        ],
      ],
      [
        [-1, 0, 0],
        [
          [-x, -y, -z],
          [-x, -y, z],
          [-x, y, z],
          [-x, y, -z],
        ],
      ],
      [
        [0, 1, 0],
        [
          [-x, y, -z],
          [-x, y, z],
          [x, y, z],
          [x, y, -z],
        ],
      ],
      [
        [0, -1, 0],
        [
          [-x, -y, -z],
          [x, -y, -z],
          [x, -y, z],
          [-x, -y, z],
        ],
      ],
      [
        [0, 0, 1],
        [
          [-x, -y, z],
          [x, -y, z],
          [x, y, z],
          [-x, y, z],
        ],
      ],
      [
        [0, 0, -1],
        [
          [-x, -y, -z],
          [-x, y, -z],
          [x, y, -z],
          [x, -y, -z],
        ],
      ],
    ];
    for (const [n, q] of faces) {
      const nn = Rn(n);
      this.quad(R(q[0]!), R(q[1]!), R(q[2]!), R(q[3]!), nn, nn, nn, nn, mat, col);
    }
  }
  done() {
    return { verts: new Float32Array(this.v), idx: new Uint32Array(this.ix), tris: this.ix.length / 3 };
  }
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** The tower's mesh. */
export function towerMesh(P: TowerProfile): { verts: Float32Array; idx: Uint32Array; tris: number } {
  const M = new Mesh();
  const top = P.shaftTop;
  if (P.kind === "lattice") lattice(M, P);
  else {
    // (the foot: a plinth sunk 2 m — the relief under it not flat —, then the shaft in its bands)
    const plinth = P.kind === "column" ? 0.6 : P.r0 + 0.5;
    M.lathe(
      [
        [0, -2],
        [plinth, -2],
        [plinth, 0.6],
        [P.r0, 0.6],
      ],
      Math.min(P.sides, P.kind === "column" ? 12 : P.sides),
      90,
      P.kind === "column" ? STONE : shade(P.colours[P.colours.length - 1]!, 0.8),
    );
    const rAt = (y: number) => P.r0 + ((P.r1 - P.r0) * (y - 0.6)) / Math.max(top - 0.6, 0.1);
    if (P.pattern === "vertical") {
      // (vertical stripes: the facets shared out between the colours, two stripes a colour)
      const n = Math.max(P.sides, 24);
      M.lathe(
        [
          [P.r0, 0.6],
          [P.r1, top],
        ],
        n,
        90,
        (f) => P.colours[Math.floor((f / n) * P.colours.length * 2) % P.colours.length]!,
      );
    } else {
      const n = P.pattern === "horizontal" ? P.bands : 1;
      for (let b = 0; b < n; b++) {
        // (the bands from the top: the first colour the highest — the seamarks' order)
        const y1 = top - ((top - 0.6) * b) / n,
          y0 = top - ((top - 0.6) * (b + 1)) / n;
        M.lathe(
          [
            [rAt(y0), y0],
            [rAt(y1), y1],
          ],
          P.sides,
          90,
          P.colours[b % P.colours.length]!,
        );
      }
    }
    // (the gallery's corbel and floor, its rail; the watch room)
    const rg = P.r1 + (P.kind === "column" ? 0.3 : 0.8);
    M.lathe(
      [
        [P.r1, top - 0.5],
        [rg, top],
        [rg, top + 0.3],
        [0, top + 0.3],
      ],
      Math.max(P.sides, 12),
      90,
      DARK,
    );
    gallery(M, rg - 0.08, top + 0.3, P.kind === "column" ? 8 : 16);
  }
  lantern(M, P, P.kind === "lattice" ? top : top + 0.3);
  return M.done();
}

/** a colour darkened */
export function shade(c: RGB, k: number): RGB {
  return [c[0] * k, c[1] * k, c[2] * k];
}

/** the gallery's rail: its posts and its top rail [m], painted `col` */
export function gallery(M: Mesh, r: number, y: number, posts: number, col: RGB = DARK) {
  for (let i = 0; i < posts; i++) {
    const t = (i / posts) * 2 * Math.PI;
    M.beam([r * Math.cos(t), y, r * Math.sin(t)], [r * Math.cos(t), y + 1, r * Math.sin(t)], 0.05, 159, col);
    const t1 = ((i + 1) / posts) * 2 * Math.PI;
    M.beam([r * Math.cos(t), y + 1, r * Math.sin(t)], [r * Math.cos(t1), y + 1, r * Math.sin(t1)], 0.06, 159, col);
  }
}

/** the watch room, the lantern's mullions and low wall, its roof, ball and rod — from the gallery's floor y; its frame painted `frame` */
export function lantern(M: Mesh, P: Pick<TowerProfile, "lr" | "lh" | "lanternAt" | "colours" | "roof">, y: number, frame: RGB = DARK) {
  const lr = P.lr,
    rw = lr + 0.15;
  const glassFrom = P.lanternAt - P.lh / 2;
  // (the watch room, up to the glazing)
  if (glassFrom - 0.25 > y)
    M.lathe(
      [
        [rw, y],
        [rw, glassFrom],
        [lr * 0.5, glassFrom],
      ],
      16,
      90,
      P.colours[0]!,
    );
  // (the lantern's glazing, then its mullions over it)
  const n = 10;
  const yTop = glassFrom + P.lh;
  M.lathe(
    [
      [lr - 0.02, glassFrom],
      [lr - 0.02, yTop],
    ],
    n,
    90,
    GLAZING,
    0,
  );
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * Math.PI;
    M.beam([lr * Math.cos(t), glassFrom, lr * Math.sin(t)], [lr * Math.cos(t), yTop, lr * Math.sin(t)], 0.07, 159, frame);
  }
  M.lathe(
    [
      [lr, glassFrom - 0.02],
      [lr, glassFrom + 0.12],
      [lr - 0.05, glassFrom + 0.12],
    ],
    n,
    159,
    DARK,
    0,
  );
  // (the roof: its eave, its cone, the ball and the lightning rod)
  const roofTop = yTop + lr * 0.7;
  M.lathe(
    [
      [0, yTop],
      [lr + 0.2, yTop],
      [lr + 0.2, yTop + 0.12],
      [0.22, roofTop],
      [0, roofTop],
    ],
    16,
    90,
    P.roof,
  );
  const b = 0.25;
  M.lathe(
    [
      [0, roofTop],
      [b, roofTop + b],
      [0, roofTop + 2 * b],
    ],
    8,
    159,
    DARK,
  );
  M.beam([0, roofTop + 2 * b, 0], [0, roofTop + 2 * b + 1, 0], 0.04, 159, DARK);
}

/** a steel lattice tower: four legs, their braces, a platform under the lantern */
function lattice(M: Mesh, P: TowerProfile) {
  const top = P.shaftTop;
  const a0 = Math.max(P.r0 * 0.9, 1.2),
    a1 = Math.max(P.lr + 0.3, a0 * 0.45);
  const col = P.colours[0]!;
  const legs: [number, number][] = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  const at = (y: number, s: [number, number]): V3 => {
    const a = a0 + ((a1 - a0) * Math.max(y, 0)) / top;
    return [s[0] * a, y, s[1] * a];
  };
  for (const s of legs) M.beam(at(-1, s), at(top, s), 0.18, 90, col);
  const steps = Math.max(2, Math.round(top / 4));
  for (let k = 0; k < steps; k++) {
    const y0 = (top * k) / steps,
      y1 = (top * (k + 1)) / steps;
    for (let i = 0; i < 4; i++) {
      const s = legs[i]!,
        t = legs[(i + 1) % 4]!;
      M.beam(at(y0, s), at(y1, t), 0.08, 90, P.colours[(k + 1) % P.colours.length]!);
      M.beam(at(y0, t), at(y1, s), 0.08, 90, P.colours[(k + 1) % P.colours.length]!);
      M.beam(at(y1, s), at(y1, t), 0.08, 90, col);
    }
  }
  M.box([0, top + 0.1, 0], [a1 + 0.4, 0.1, a1 + 0.4], 0, 90, DARK);
  gallery(M, a1 + 0.3, top + 0.2, 8);
  M.box(
    [0, top + 0.2 + (P.lanternAt - P.lh / 2 - top - 0.2) / 2, 0],
    [0.25, Math.max((P.lanternAt - P.lh / 2 - top - 0.2) / 2, 0.05), 0.25],
    0,
    90,
    DARK,
  );
}

/** The light's beams now: each flash of its period, the bearing [°] its panel faces (the instant a ship there sees it) — a rotating
 *  optic's; none for a fixed one. `t` the light's clock with its phase [s]. */
export function beamAzimuths(c: Character, t: number): { azimuth: number; colour: number; width: number }[] {
  if (!c.rotating || !c.timeline.length) return [];
  const out: { azimuth: number; colour: number; width: number }[] = [];
  let x = 0;
  for (const s of c.timeline) {
    if (s.level > 0) {
      const mid = x + s.dur / 2;
      // (lightAt reads x = t + bearing/360·P: the flash's middle seen at the bearing where t + β·P/360 ≡ mid)
      const az = ((((360 * (mid - t)) / c.period) % 360) + 360) % 360;
      out.push({ azimuth: az, colour: s.colour, width: (360 * s.dur) / c.period });
    }
    x += s.dur;
  }
  return out;
}

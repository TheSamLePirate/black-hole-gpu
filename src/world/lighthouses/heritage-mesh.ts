// The heritage lighthouses' meshes (docs/PLAN-PHARES-AAA.md PH6): a tower described part by part from its sources — the
// shaft's sections stacked from the foot (round, polygonal, their profile straight or curved as Bell Rock's and Fastnet's), the
// reef it stands on, corbels and galleries, rows of windows, columns, domes, a square tower's ramp, the keepers' houses, a
// helideck — made into a mesh for the craft's pass as the generic towers' (tower.ts: the same vertices, materials 90 and 159,
// the same frame: x west, y up, z north, origin at the foot). The towers' data: heritage.ts. Pure.

import { GLAZING, gallery, lantern, Mesh, type RGB, shade, type V3 } from "./tower";

/** A part of the tower, bottom up; heights over the foot [m], radii [m]; `c` its axis off the tower's [m, x west, z north] — a
 *  turret, a second rock, an older tower's stump. */
export type HeritagePart = PartShape & { c?: [number, number] };
type PartShape =
  /** a section of the shaft: from r0 at y0 to r1 at y1, `sides` (4 square, 8 octagonal, ≥ 16 round), its profile straight or
   *  curved (`curve` > 1: r(u) = r1 + (r0 − r1)·(1 − u)^curve — the concave foot of a rock tower), turned by `turn` [rad] */
  | { k: "shaft"; y0: number; y1: number; r0: number; r1: number; sides: number; col: RGB; curve?: number; turn?: number }
  /** the reef or rock under the foot: an uneven mound from 8 m under the foot's sea to `top`, `r` wide at the water */
  | { k: "rock"; r: number; top: number; col: RGB; seed: number }
  /** a flat ring or disc: a floor, a platform, a cornice (from r0 inside to r out, `t` thick, its top at y) */
  | { k: "disc"; y: number; r: number; r0?: number; t: number; sides: number; col: RGB; turn?: number }
  /** a corbel: a cone flaring from rIn at y − h to rOut at y */
  | { k: "corbel"; y: number; rIn: number; rOut: number; h: number; sides: number; col: RGB; turn?: number }
  /** a gallery's rail at y (its floor's top), radius r, painted col (dark when not said) */
  | { k: "rail"; y: number; r: number; posts: number; col?: RGB }
  /** a row of windows on a face of radius r: n dark panes w × h centred at y, standing out by 5 cm */
  | { k: "windows"; y: number; r: number; n: number; w: number; h: number; turn?: number; col?: RGB }
  /** columns or pilasters about a tier: n beams of width w from y0 to y1 at radius r */
  | { k: "columns"; y0: number; y1: number; r: number; n: number; w: number; col: RGB; turn?: number }
  /** a dome: a quarter of an ellipse from radius r at y up to y + h */
  | { k: "dome"; y: number; r: number; h: number; sides: number; col: RGB }
  /** a square tower's ramp drawn on its faces: a band `w` high climbing `turns` times from y0 to y1 round the square whose corners
   *  stand at radius rc and angles turn + k·90° (the shaft's `turn`) */
  | { k: "ramp"; y0: number; y1: number; rc: number; turn: number; turns: number; w: number; col: RGB }
  /** a building: a box centred at `at` [x west, y, z north], half-sizes h, turned by yaw [rad]; its roof pitched along its x when given */
  | { k: "house"; at: V3; h: V3; yaw: number; col: RGB; roof?: RGB; pitch?: number }
  /** a helideck over the lantern: a disc of radius r at y on `legs` legs down to y0 */
  | { k: "deck"; y: number; y0: number; r: number; legs: number; col: RGB };

/** The lantern: its glazing's centre over the foot [m], radius, glazed height, roof's colour, its watch room's colour, and the
 *  floor it stands on (the top gallery's) */
export interface HeritageLantern {
  at: number;
  lr: number;
  lh: number;
  roof: RGB;
  watch: RGB;
  floor: number;
  /** its mullions' and low wall's paint (dark when not said) */
  frame?: RGB;
}

const lathe = (M: Mesh, profile: [number, number][], sides: number, mat: number, col: RGB, turn?: number) =>
  M.lathe(profile, sides, mat, col, turn ?? (sides === 4 ? Math.PI / 4 : sides === 8 ? Math.PI / 8 : 0));

/** a small, stable pseudo-random number in [0, 1) */
function hash(a: number, b: number): number {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** One part into the mesh (moved off the axis by its `c`). */
export function addPart(M: Mesh, p: HeritagePart) {
  const from = M.v.length;
  shapeInto(M, p);
  if (p.c)
    for (let i = from; i < M.v.length; i += 10) {
      M.v[i] = M.v[i]! + p.c[0];
      M.v[i + 2] = M.v[i + 2]! + p.c[1];
    }
}

function shapeInto(M: Mesh, p: PartShape) {
  switch (p.k) {
    case "shaft": {
      const n = p.curve ? 10 : 1;
      const prof: [number, number][] = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const r = p.curve ? p.r1 + (p.r0 - p.r1) * (1 - u) ** p.curve : p.r0 + (p.r1 - p.r0) * u;
        prof.push([r, p.y0 + (p.y1 - p.y0) * u]);
      }
      lathe(M, prof, p.sides, 90, p.col, p.turn);
      break;
    }
    case "rock": {
      // (an uneven mound: 14 facets, three rings whose radii wander — the reef awash at the foot, its top under the tower)
      // (a top under the water — a platform's foot on a slope —: one slope from the sea floor to it; the Tower of Hercules' rock stood
      // upside down, its rings over its top — e2e phares-nuit PH6, 19 Dec 2026)
      const sides = 14,
        rings: [number, number][] =
          p.top > 0
            ? [
                [p.r * 1.35, -8],
                [p.r, 0],
                [p.r * 0.8, p.top * 0.6],
                [p.r * 0.55, p.top],
              ]
            : [
                [p.r * 1.35, -8],
                [p.r * 0.55, p.top],
              ];
      for (let i = 0; i + 1 < rings.length; i++)
        for (let s = 0; s < sides; s++) {
          const t0 = (s / sides) * 2 * Math.PI,
            t1 = ((s + 1) / sides) * 2 * Math.PI;
          const at = (ring: number, side: number, t: number): V3 => {
            const k = 0.8 + 0.4 * hash(p.seed + ring, side % sides);
            const [r, y] = rings[ring]!;
            return [r * k * Math.cos(t), y, r * k * Math.sin(t)];
          };
          const a = at(i, s, t0),
            b = at(i, s + 1, t1),
            c = at(i + 1, s + 1, t1),
            d = at(i + 1, s, t0);
          const n = faceNormal(a, b, c);
          M.quad(a, b, c, d, n, n, n, n, 90, shade(p.col, 0.85 + 0.3 * hash(p.seed, s + 7 * i)));
        }
      lathe(
        M,
        [
          [p.r * 0.55, p.top],
          [0, p.top],
        ],
        sides,
        90,
        p.col,
      );
      break;
    }
    case "disc":
      lathe(
        M,
        [
          [p.r0 ?? 0, p.y - p.t],
          [p.r, p.y - p.t],
          [p.r, p.y],
          [p.r0 ?? 0, p.y],
        ],
        p.sides,
        90,
        p.col,
        p.turn,
      );
      break;
    case "corbel":
      lathe(
        M,
        [
          [p.rIn, p.y - p.h],
          [p.rOut, p.y],
        ],
        p.sides,
        90,
        p.col,
        p.turn,
      );
      break;
    case "rail":
      gallery(M, p.r, p.y, p.posts, p.col);
      break;
    case "windows": {
      const col = p.col ?? GLAZING;
      for (let i = 0; i < p.n; i++) {
        const t = (p.turn ?? 0) + (i / p.n) * 2 * Math.PI;
        // (the box's x along the radius: yaw so its local x points out at t — box() turns x by yaw in the x–z plane)
        M.box([p.r * Math.cos(t), p.y, p.r * Math.sin(t)], [0.08, p.h / 2, p.w / 2], t, 90, col);
      }
      break;
    }
    case "columns":
      for (let i = 0; i < p.n; i++) {
        const t = (p.turn ?? 0) + (i / p.n) * 2 * Math.PI;
        M.beam([p.r * Math.cos(t), p.y0, p.r * Math.sin(t)], [p.r * Math.cos(t), p.y1, p.r * Math.sin(t)], p.w, 90, p.col);
      }
      break;
    case "dome": {
      const prof: [number, number][] = [];
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * (Math.PI / 2);
        prof.push([p.r * Math.cos(a), p.y + p.h * Math.sin(a)]);
      }
      lathe(M, prof, p.sides, 90, p.col);
      break;
    }
    case "ramp": {
      // (the band runs round the four faces: each face a quarter of a turn, the band a sloped quad standing out by 8 cm)
      const faces = Math.round(p.turns * 4);
      const dy = (p.y1 - p.y0) / faces;
      const o = p.rc + 0.08 * Math.SQRT2;
      const corner = (k: number): [number, number] => [Math.cos(p.turn + (k * Math.PI) / 2), Math.sin(p.turn + (k * Math.PI) / 2)];
      for (let f = 0; f < faces; f++) {
        const [ax, az] = corner(f),
          [bx, bz] = corner(f + 1);
        const y = p.y0 + f * dy;
        const a: V3 = [ax * o, y, az * o],
          b: V3 = [bx * o, y + dy, bz * o];
        const n = norm([(ax + bx) / 2, 0, (az + bz) / 2]);
        M.quad(a, b, [b[0], b[1] + p.w, b[2]], [a[0], a[1] + p.w, a[2]], n, n, n, n, 90, p.col);
      }
      break;
    }
    case "house": {
      M.box(p.at, p.h, p.yaw, 90, p.col);
      if (p.roof) {
        // (a ridge along the house's x, its two slopes and gables)
        const cy = Math.cos(p.yaw),
          sy = Math.sin(p.yaw);
        const R = (q: V3): V3 => [p.at[0] + q[0] * cy - q[2] * sy, p.at[1] + q[1], p.at[2] + q[0] * sy + q[2] * cy];
        const [x, y, z] = p.h;
        const ridge = y + (p.pitch ?? 0.6) * z;
        const e = 0.25;
        const A = R([-x - e, y, -z - e]),
          B = R([x + e, y, -z - e]),
          C = R([x + e, ridge, 0]),
          D = R([-x - e, ridge, 0]),
          E = R([-x - e, y, z + e]),
          F = R([x + e, y, z + e]);
        const n1 = faceNormal(A, B, C),
          n2 = faceNormal(F, E, D);
        M.quad(A, B, C, D, n1, n1, n1, n1, 90, p.roof);
        M.quad(F, E, D, C, n2, n2, n2, n2, 90, p.roof);
        const g0 = R([-x, y, -z]),
          g1 = R([-x, y, z]),
          g2 = R([-x, ridge - 0.05, 0]);
        const h0 = R([x, y, z]),
          h1 = R([x, y, -z]),
          h2 = R([x, ridge - 0.05, 0]);
        const ng = faceNormal(g0, g1, g2),
          nh = faceNormal(h0, h1, h2);
        M.tri(g0, g1, g2, ng, ng, ng, 90, p.col);
        M.tri(h0, h1, h2, nh, nh, nh, 90, p.col);
      }
      break;
    }
    case "deck": {
      lathe(
        M,
        [
          [0, p.y - 0.3],
          [p.r, p.y - 0.3],
          [p.r, p.y],
          [0, p.y],
        ],
        12,
        159,
        p.col,
      );
      for (let i = 0; i < p.legs; i++) {
        const t = (i / p.legs) * 2 * Math.PI + Math.PI / p.legs;
        M.beam(
          [p.r * 0.55 * Math.cos(t), p.y0, p.r * 0.55 * Math.sin(t)],
          [p.r * 0.75 * Math.cos(t), p.y - 0.3, p.r * 0.75 * Math.sin(t)],
          0.25,
          159,
          p.col,
        );
      }
      gallery(M, p.r - 0.05, p.y, 16);
      break;
    }
  }
}

function faceNormal(a: V3, b: V3, c: V3): V3 {
  const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return norm([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
}
function norm(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/** The whole tower: its parts, then its lantern on its floor. */
export function heritageMeshOf(parts: HeritagePart[], L: HeritageLantern): { verts: Float32Array; idx: Uint32Array; tris: number } {
  const M = new Mesh();
  for (const p of parts) addPart(M, p);
  lantern(M, { lr: L.lr, lh: L.lh, lanternAt: L.at, colours: [L.watch], roof: L.roof }, L.floor, L.frame);
  return M.done();
}

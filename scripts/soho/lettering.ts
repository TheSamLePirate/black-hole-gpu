// The lettering of SOHO's rocket (build-atlas-model.ts, build-soho-model.ts): letters drawn by strokes, discs, bands, laid on a turned skin a few
// millimetres off it. The rocket's frame: x up the nose, the angle from +y towards +z (src/soho/atlas.ts stationX).
import { stationX } from "../../src/soho/atlas";
import { type Mat, surface, type V } from "./mesh";

/** a place round the rocket: its station, its angle from the emblem's side (+y) towards the umbilicals' (+z), its distance from the axis */
export const round = (st: number, a: number, r: number): V => [stationX(st), r * Math.cos(a), r * Math.sin(a)];

export type Pt = [number, number];
/** The letters' strokes on a cell 4 wide, 6 high (x right, y up), a pen's width about them */
export const GLYPH: Record<string, Pt[][]> = {
  A: [
    [
      [0, 0],
      [0, 4],
      [1.2, 6],
      [2.8, 6],
      [4, 4],
      [4, 0],
    ],
    [
      [0, 2.6],
      [4, 2.6],
    ],
  ],
  C: [
    [
      [4, 4.8],
      [4, 6],
      [0, 6],
      [0, 0],
      [4, 0],
      [4, 1.2],
    ],
  ],
  D: [
    [
      [0, 0],
      [0, 6],
      [3, 6],
      [4, 5],
      [4, 1],
      [3, 0],
      [0, 0],
    ],
  ],
  E: [
    [
      [4, 6],
      [0, 6],
      [0, 0],
      [4, 0],
    ],
    [
      [0, 3],
      [3.2, 3],
    ],
  ],
  H: [
    [
      [0, 0],
      [0, 6],
    ],
    [
      [4, 0],
      [4, 6],
    ],
    [
      [0, 3],
      [4, 3],
    ],
  ],
  I: [
    [
      [2, 0],
      [2, 6],
    ],
  ],
  K: [
    [
      [0, 0],
      [0, 6],
    ],
    [
      [4, 6],
      [0.2, 2.8],
    ],
    [
      [1.4, 3.7],
      [4, 0],
    ],
  ],
  L: [
    [
      [0, 6],
      [0, 0],
      [4, 0],
    ],
  ],
  M: [
    [
      [0, 0],
      [0, 6],
      [2, 3],
      [4, 6],
      [4, 0],
    ],
  ],
  N: [
    [
      [0, 0],
      [0, 6],
      [4, 0],
      [4, 6],
    ],
  ],
  O: [
    [
      [0.8, 0],
      [0, 0.8],
      [0, 5.2],
      [0.8, 6],
      [3.2, 6],
      [4, 5.2],
      [4, 0.8],
      [3.2, 0],
      [0.8, 0],
    ],
  ],
  R: [
    [
      [0, 0],
      [0, 6],
      [3.2, 6],
      [4, 5.2],
      [4, 3.8],
      [3.2, 3],
      [0, 3],
    ],
    [
      [2, 3],
      [4, 0],
    ],
  ],
  S: [
    [
      [4, 5],
      [3.2, 6],
      [0.8, 6],
      [0, 5.2],
      [0, 3.8],
      [0.8, 3],
      [3.2, 3],
      [4, 2.2],
      [4, 0.8],
      [3.2, 0],
      [0.8, 0],
      [0, 1],
    ],
  ],
  U: [
    [
      [0, 6],
      [0, 0.8],
      [0.8, 0],
      [3.2, 0],
      [4, 0.8],
      [4, 6],
    ],
  ],
  T: [
    [
      [0, 6],
      [4, 6],
    ],
    [
      [2, 6],
      [2, 0],
    ],
  ],
  "1": [
    [
      [1, 5],
      [2, 6],
      [2, 0],
    ],
  ],
  "2": [
    [
      [0, 5.2],
      [0.8, 6],
      [3.2, 6],
      [4, 5.2],
      [4, 3.8],
      [3.2, 3],
      [0.8, 3],
      [0, 2.2],
      [0, 0],
      [4, 0],
    ],
  ],
  e: [
    [
      [0.2, 2],
      [3.8, 2],
      [3.6, 3.4],
      [2.6, 4],
      [1.2, 4],
      [0.2, 3],
      [0, 2],
      [0.3, 0.8],
      [1.2, 0],
      [3.4, 0.2],
    ],
  ],
  s: [
    [
      [3.6, 3.6],
      [2.4, 4],
      [0.8, 3.9],
      [0.2, 3],
      [0.9, 2.2],
      [3, 1.8],
      [3.8, 1],
      [3, 0.1],
      [1, 0],
      [0.1, 0.5],
    ],
  ],
  a: [
    [
      [0.4, 3.6],
      [1.6, 4],
      [3, 3.8],
      [3.7, 3],
      [3.7, 0],
    ],
    [
      [3.7, 1],
      [2.4, 0],
      [0.9, 0],
      [0.1, 0.9],
      [0.7, 2],
      [3.7, 2.3],
    ],
  ],
};
/** The surface's point at (across, up) of a decal: across along the skin, up along x, `lift` off it */
export type Skin = (across: number, up: number, lift: number) => V;
/** On a turned skin of radius r(station), centred at an angle */
export const onSkin =
  (centre: number, at: number, r: (st: number) => number): Skin =>
  (u, w, lift) => {
    const st = at + w;
    const R = r(st);
    // (seen from outside, right is the way its angle grows)
    return round(st, centre + u / R, R + lift);
  };
/** a strip from p to q on the skin, w wide, bent to it */
export function strip(m: Mat, skin: Skin, p: Pt, q: Pt, w: number, lift = 0.004, over0 = 1, over1 = 1) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const d: Pt = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
  const n: Pt = [-d[1], d[0]];
  const h = w / 2;
  surface(
    m,
    (u, v) => {
      // (its ends run on by half its width, unless an elbow's spot rounds them)
      const s = -h * over0 + (L + h * (over0 + over1)) * u;
      const c = (v - 0.5) * w;
      return skin(p[0] + d[0] * s + n[0] * c, p[1] + d[1] * s + n[1] * c, lift);
    },
    Math.max(1, Math.ceil(L / 0.12)),
    1,
    { flip: true },
  );
}
/** a line of the pen through points: its strips cut square at their ends, a round spot at each elbow (a hair under: no two in one plane) */
export function stroke(m: Mat, skin: Skin, line: readonly Pt[], pen: number, lift = 0.004) {
  for (let j = 0; j + 1 < line.length; j++)
    strip(m, skin, line[j]!, line[j + 1]!, pen, lift + 0.0004 * (j % 2), j > 0 ? 0 : 1, j + 2 < line.length ? 0 : 1);
  for (const p of line.slice(1, -1)) spot(m, skin, p, pen / 2, lift - 0.0006);
}
/** a round spot of the pen: the strokes' ends and elbows */
const spot = (m: Mat, skin: Skin, c: Pt, r: number, lift: number) =>
  surface(m, (u, v) => skin(c[0] + r * v * Math.cos(2 * Math.PI * u), c[1] + r * v * Math.sin(2 * Math.PI * u), lift), 14, 1, {
    wrap: true,
  });
/** Letters standing on the skin: their left foot, their height, the pen */
export function word(
  m: Mat,
  skin: Skin,
  text: string,
  at: Pt,
  high: number,
  pen: number,
  o: { down?: number; wide?: number; gap?: number; lift?: number } = {},
) {
  const k = high / 6;
  const kx = (o.wide ?? high * 0.67) / 4;
  [...text].forEach((c, i) => {
    const x = at[0] + (o.down ? 0 : i * ((o.wide ?? high * 0.67) + (o.gap ?? high * 0.26)));
    const y = at[1] - (o.down ? i * o.down : 0);
    for (const line of GLYPH[c] ?? [])
      stroke(
        m,
        skin,
        line.map((p): Pt => [x + p[0] * kx, y + p[1] * k]),
        pen,
        o.lift,
      );
  });
}
/** a patch of the skin: a polar one (a disc, a star, a ring) about c, its outline by the angle */
export function blob(m: Mat, skin: Skin, c: Pt, r0: (a: number) => number, r1: (a: number) => number, n: number, lift: number) {
  surface(
    m,
    (u, v) => {
      const a = 2 * Math.PI * u;
      const r = r0(a) + (r1(a) - r0(a)) * v;
      return skin(c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), lift);
    },
    n,
    3,
    { wrap: true, flip: false },
  );
}
export const quad = (m: Mat, skin: Skin, p: [Pt, Pt, Pt, Pt], lift: number, n = 12) =>
  surface(
    m,
    (u, v) => {
      const a: Pt = [p[0][0] + (p[1][0] - p[0][0]) * u, p[0][1] + (p[1][1] - p[0][1]) * u];
      const b: Pt = [p[3][0] + (p[2][0] - p[3][0]) * u, p[3][1] + (p[2][1] - p[3][1]) * u];
      return skin(a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, lift);
    },
    n,
    2,
    { flip: true },
  );

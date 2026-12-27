// Launch Complex 36, pad B, as it stood for SOHO on 2 December 1995 (docs/PLAN-SOHO-AAA.md SO9c) → assets/launch/lc36-*.bin, a mesh a rigid part:
//   lc36-base   the launch and service building, its ramp, the flame deflector's bucket, the launcher under the Atlas, the rails
//   lc36-field  the ground and its roads, the propellants' tanks, the light masts, the hydrogen's burn stack
//   lc36-tower  the umbilical tower: its fifteen levels, its air ducts, its dishes, its mast, its sign
//   lc36-boom   an umbilical boom (drawn twice), about its hinge; lc36-damper the ground wind damper, about its hinge
//   lc36-duct   the fairing's air duct, hanging from the tower: gone at the lift-off
//   lc36-mst    the mobile service tower, rolled back
// The kit's frame turned: e along 118° (away from the emblem's side), n along 28° (where the flames leave), u from the building's deck.
// Read on the Atlas Mission Planner's Guide (DTIC ADA258845) fig. 5-8 (the site), 5-9 (the service tower), 5-10 (the umbilical tower), 5-13 (the
// building), at the tower's width on the photographs of this launch (NASA KSC-95PC-1746 to 1748, PL95C-11578 to 11596), which give the looks. What
// neither shows is made up plainly. No file of anyone's: nothing to license.
//   bun scripts/build-lc36.ts [--draft] [part…]
import { BOOM, DAMPER, DUCT, FLOODS_36, GROUND_36, LEVELS_36, TOWER_36 } from "../src/soho/pad36";
import { add, type Col, cross, len, MAT, type Mat, mix, mul, Pad, sub, unit, type V3 } from "./launch/kit";
import { GLYPH } from "./soho/lettering";

const STEEL: Col = [150, 153, 146],
  STEEL_D: Col = [104, 108, 104],
  STEEL_L: Col = [186, 188, 182],
  GREENISH: Col = [104, 124, 112],
  PANEL: Col = [98, 146, 116],
  PANEL_D: Col = [78, 118, 95],
  ROOF: Col = [176, 176, 168],
  CONC: Col = [166, 160, 148],
  CONC_D: Col = [128, 122, 112],
  WHITE: Col = [224, 224, 218],
  PIPE: Col = [200, 201, 198],
  YELLOW: Col = [206, 168, 40],
  ORANGE: Col = [205, 142, 52],
  SAND: Col = [150, 138, 112],
  GRASS: Col = [86, 92, 58],
  ROAD: Col = [112, 110, 106],
  BLACK: Col = [34, 34, 36],
  WARM: Col = [255, 220, 160],
  RED: Col = [255, 34, 20];
const draft = process.argv.includes("--draft");
const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const G = GROUND_36;
const T = TOWER_36;

/** a flat ground cell cut into pieces no wider than `step` (the occlusion is kept by the vertices) */
function floor(m: Pad, lo: readonly [number, number], hi: readonly [number, number], u: number, mat: Mat, col: Col, step: number) {
  const a = Math.max(1, Math.ceil((hi[0] - lo[0]) / step)),
    b = Math.max(1, Math.ceil((hi[1] - lo[1]) / step));
  for (let i = 0; i < a; i++)
    for (let j = 0; j < b; j++) {
      const [e0, e1] = [lo[0] + ((hi[0] - lo[0]) * i) / a, lo[0] + ((hi[0] - lo[0]) * (i + 1)) / a];
      const [n0, n1] = [lo[1] + ((hi[1] - lo[1]) * j) / b, lo[1] + ((hi[1] - lo[1]) * (j + 1)) / b];
      m.quad([e0, n0, u], [e1, n0, u], [e1, n1, u], [e0, n1, u], mat, col);
    }
}
/** a wall from a to b, upright between two heights at each end, its outside on the left of the way… seen from the right */
function wall(
  m: Pad,
  a: readonly [number, number],
  b: readonly [number, number],
  lo: number,
  ha: number,
  hb: number,
  mat: Mat,
  col: Col,
  step = 5,
) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const k = Math.max(1, Math.ceil(L / step));
  const v = Math.max(1, Math.ceil((Math.max(ha, hb) - lo) / 3));
  const at = (t: number, s: number): V3 => {
    const h = ha + (hb - ha) * t;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, lo + (h - lo) * s];
  };
  for (let i = 0; i < k; i++)
    for (let j = 0; j < v; j++)
      m.quad(at(i / k, j / v), at((i + 1) / k, j / v), at((i + 1) / k, (j + 1) / v), at(i / k, (j + 1) / v), mat, col);
}
/** a horizontal tank on its saddles */
function tank(m: Pad, a: V3, b: V3, r: number, col: Col) {
  const ax = unit(sub(b, a));
  m.tube(a, b, r, MAT.paint, col, 28);
  // (its ends, domed)
  for (const [p, s] of [
    [a, -1],
    [b, 1],
  ] as const) {
    let [q, w] = [p, r];
    for (let i = 1; i <= 5; i++) {
      const t = (i / 5) * (Math.PI / 2);
      const p1 = add(p, mul(ax, s * 0.5 * r * Math.sin(t)));
      const w1 = Math.max(r * Math.cos(t), 0.01);
      if (s > 0) m.tube(q, p1, w, MAT.paint, col, 28, false, w1);
      else m.tube(p1, q, w1, MAT.paint, col, 28, false, w);
      [q, w] = [p1, w1];
    }
  }
  const S = unit(cross(ax, [0, 0, 1]));
  for (const t of [0.18, 0.82]) {
    const c = mix(a, b, t);
    m.obox([c[0], c[1], (G + c[2] - 0.6 * r) / 2], [r * 0.8, 0.25, (c[2] - 0.6 * r - G) / 2], MAT.concrete, CONC_D, S, ax, [0, 0, 1]);
  }
  for (const t of [0.05, 0.35, 0.65, 0.95]) {
    const c = mix(a, b, t);
    m.tube(add(c, mul(ax, -0.06)), add(c, mul(ax, 0.06)), r * 1.015, MAT.metal, STEEL_L, 28);
  }
}

// ------------------------------------------------------------------------------------------------- the launch and service building
function base(): Pad {
  const m = new Pad();
  const [n0, n1, w, e] = [-28, 3.8, -7.1, 7.5];
  // the deck, open over the bucket under the rocket; the ramp's flat then its slope (fig. 5-13)
  const hole = [-3.3, 3.3, -2.3, 3.8] as const;
  const grid = (lo: [number, number], hi: [number, number]) => floor(m, lo, hi, 0, MAT.concrete, CONC, 3);
  grid([w, n0], [e, hole[2]]);
  grid([w, hole[2]], [hole[0], n1]);
  grid([hole[1], hole[2]], [e, n1]);
  const R = 4.4;
  const flat = -46,
    foot = -112;
  floor(m, [-R, flat], [R, n0], 0, MAT.concrete, CONC, 4);
  for (let i = 0; i < 14; i++) {
    const n = (t: number) => flat + ((foot - flat) * t) / 14;
    const u = (t: number) => (G * t) / 14;
    for (const [a, b] of [
      [-R, 0],
      [0, R],
    ] as const)
      m.quad([a, n(i + 1), u(i + 1)], [b, n(i + 1), u(i + 1)], [b, n(i), u(i)], [a, n(i), u(i)], MAT.concrete, CONC);
  }
  // its walls: bays between pilasters, doors at the ground, two floors
  const side = (x: number, a: number, b: number) =>
    x < 0 ? wall(m, [x, b], [x, a], G, 0, 0, MAT.concrete, CONC_D) : wall(m, [x, a], [x, b], G, 0, 0, MAT.concrete, CONC_D);
  side(w, n0, n1);
  side(e, n0, n1);
  side(-R, flat, n0);
  side(R, flat, n0);
  wall(m, [w, n0], [-R, n0], G, 0, 0, MAT.concrete, CONC_D);
  wall(m, [R, n0], [e, n0], G, 0, 0, MAT.concrete, CONC_D);
  wall(m, [-R, flat], [-R, foot], G, 0, G, MAT.concrete, CONC_D);
  wall(m, [R, foot], [R, flat], G, G, 0, MAT.concrete, CONC_D);
  wall(m, [hole[1], n1], [e, n1], G, 0, 0, MAT.concrete, CONC_D);
  wall(m, [w, n1], [hole[0], n1], G, 0, 0, MAT.concrete, CONC_D);
  for (let n = flat + 3; n < n1; n += 5) {
    const x = n < n0 ? [-R, R] : [w, e];
    for (const s of x) {
      const o = Math.sign(s) * 0.18;
      m.box([Math.min(s, s + o), n - 0.25, G], [Math.max(s, s + o), n + 0.25, 0.02], MAT.concrete, CONC);
      m.box([Math.min(s, s + o * 0.6), n + 1.4, G], [Math.max(s, s + o * 0.6), n + 2.5, G + 2.2], MAT.steel, n % 3 ? STEEL_D : GREENISH);
    }
  }
  for (const s of [w, e])
    m.box([Math.min(s, s + Math.sign(s) * 0.14), n0, -3.1], [Math.max(s, s + Math.sign(s) * 0.14), n1, -2.9], MAT.concrete, CONC);
  // its edge's rails
  const rails = (p: V3[]) => m.rail(p, MAT.steel, YELLOW);
  rails([
    [-R, foot + 6, G * 0.91],
    [-R, flat, 0],
    [-R, n0, 0],
    [w + 0.15, n0 + 0.15, 0],
    [w + 0.15, n1 - 0.15, 0],
    [hole[0] - 0.3, n1 - 0.15, 0],
  ]);
  rails([
    [R, foot + 6, G * 0.91],
    [R, flat, 0],
    [R, n0, 0],
    [e - 0.15, n0 + 0.15, 0],
    [e - 0.15, n1 - 0.15, 0],
    [hole[1] + 0.3, n1 - 0.15, 0],
  ]);
  // the stairs up its side, behind the tower
  m.stairs([e + 0.8, -26.5, G], [e + 0.8, -20.5, G / 2], 1.1, MAT.grating, MAT.steel, STEEL_D);
  m.box([e + 0.1, -20.5, G / 2 - 0.08], [e + 2.8, -19.2, G / 2], MAT.grating, STEEL_D);
  m.stairs([e + 2.1, -20.5, G / 2], [e + 2.1, -26.5, 0], 1.1, MAT.grating, MAT.steel, STEEL_D);
  m.box([e, -27.9, -0.08], [e + 2.8, -26.5, 0], MAT.grating, STEEL_D);

  // the bucket: steel plate from under the engines, curved out to the north-north-east between two walls that close in to its prow
  const prow = 17.6,
    W = 4.9;
  const bed: [number, number][] = [
    [hole[2], -0.9],
    [hole[2] + 0.4, -2.4],
    [-0.9, -3.7],
    [0.6, -4.7],
    [2.6, -5.35],
    [5, -5.65],
    [9, -5.8],
    [prow, -5.95],
  ];
  const half = (n: number) => (n < 4.6 ? 3.3 + (W - 3.3) * Math.min(Math.max((n - 1) / 3.6, 0), 1) : W);
  for (let i = 0; i + 1 < bed.length; i++) {
    const [a, b] = [bed[i]!, bed[i + 1]!];
    for (let k = 0; k < 6; k++) {
      const x = (s: number, n: number) => half(n) * (s / 3 - 1);
      m.quad(
        [x(k, a[0]), a[0], a[1]],
        [x(k + 1, a[0]), a[0], a[1]],
        [x(k + 1, b[0]), b[0], b[1]],
        [x(k, b[0]), b[0], b[1]],
        MAT.burnt,
        [122, 96, 78],
      );
    }
  }
  // (its walls, both faces, and their coping)
  const lip = -0.75;
  const run: [number, number, number][] = [
    [3.3, hole[2], 0],
    [3.3, 1, 0],
    [W, 4.6, lip],
    [W, 8.6, lip],
  ];
  for (const s of [1, -1]) {
    for (let i = 0; i + 1 < run.length; i++) {
      const [a, b] = [run[i]!, run[i + 1]!];
      const [p, q] = [
        [s * a[0], a[1]],
        [s * b[0], b[1]],
      ] as [[number, number], [number, number]];
      if (s > 0) wall(m, q, p, G, b[2], a[2], MAT.brick, [126, 108, 90], 2);
      else wall(m, p, q, G, a[2], b[2], MAT.brick, [126, 108, 90], 2);
      if (i === 0) continue;
      const o = 0.8 * s;
      if (s > 0) wall(m, [p[0] + o, p[1]], [q[0] + o, q[1]], G, a[2], b[2], MAT.concrete, CONC_D, 3);
      else wall(m, [q[0] + o, q[1]], [p[0] + o, p[1]], G, b[2], a[2], MAT.concrete, CONC_D, 3);
      const top: V3[] = [
        [p[0], p[1], a[2]],
        [p[0] + o, p[1], a[2]],
        [q[0] + o, q[1], b[2]],
        [q[0], q[1], b[2]],
      ];
      m.sheet(top[0]!, top[1]!, top[2]!, top[3]!, MAT.concrete, CONC);
    }
    // the wings that turn the jet up and apart at the prow
    m.beam([s * W, 8.6, -3.4], [s * 0.4, prow, -4.9], 0.5, 1.6, MAT.burnt, [108, 88, 74], [0, 0, 1]);
    // (its water: a header along the lip, its nozzles)
    m.pipe(
      [
        [s * (W + 1.4), 6.8, G + 0.4],
        [s * (W + 1.4), 6.8, -0.3],
        [s * (W + 0.3), 6.8, -0.3],
        [s * (W + 0.3), 2.8, 0.25],
      ],
      0.16,
      MAT.metal,
      PIPE,
    );
  }
  // the launcher: the frame about the engines, its four arms at the rocket's foot (the photographs show a low dark tangle there)
  for (const s of [1, -1]) {
    m.ibeam([s * 3.6, -3.4, 0.45], [s * 3.6, 4.4, 0.45], 0.5, 0.9, MAT.steel, STEEL_D);
    m.ibeam([-3.6, s < 0 ? -3.1 : 4.1, 0.45], [3.6, s < 0 ? -3.1 : 4.1, 0.45], 0.5, 0.9, MAT.steel, STEEL_D);
    // (the hold-down arms on the engines' sides, their struts)
    m.beam([s * 3.5, 0, 0.8], [s * 2.62, 0, 2.6], 0.5, 0.42, MAT.steel, GREENISH);
    m.beam([s * 3.6, -1.6, 0.8], [s * 2.75, -0.2, 2.35], 0.24, 0.24, MAT.steel, STEEL_D);
    m.beam([s * 3.6, 1.6, 0.8], [s * 2.75, 0.2, 2.35], 0.24, 0.24, MAT.steel, STEEL_D);
    m.box([s * 3.5 - 0.5, -0.6, 0.1], [s * 3.5 + 0.5, 0.6, 1.3], MAT.steel, STEEL_D);
    for (const n of [-2.4, 3.2]) m.box([s * 4.5 - 0.6, n - 0.5, 0], [s * 4.5 + 0.6, n + 0.5, 1.1], MAT.steel, n < 0 ? STEEL_L : GREENISH);
    // the tail service masts: kerosene on one side, oxygen on the other
    m.beam([s * 2.6, -3.9, 0], [s * 1.9, -3.2, 3.6], 0.35, 0.35, MAT.steel, STEEL);
    m.pipe(
      [
        [s * 5.6, -9, 0.35],
        [s * 5.6, -4.6, 0.35],
        [s * 2.9, -4.2, 0.5],
        [s * 2.1, -3.4, 3.2],
        [s * 1.75, -2.4, 3.3],
      ],
      0.13,
      MAT.metal,
      WHITE,
    );
  }
  // the lines on the deck, from the tower's foot and the stores
  for (const [i, x] of [-6.3, -5.9, -5.5].entries())
    m.pipe(
      [
        [x, -27, 0.35],
        [x, -8 + i, 0.35],
        [x + 1.6, -5 + i, 0.35],
      ],
      0.11 + 0.03 * i,
      MAT.metal,
      i === 1 ? WHITE : PIPE,
    );
  for (const n of [-26, -21, -16, -11]) m.box([-6.6, n - 0.1, 0], [-5.2, n + 0.1, 0.24], MAT.steel, STEEL_D);
  for (const [a, b, h, x, y] of [
    [-3.2, -14, 2.1, 1.2, 2.2],
    [-1, -20, 2.4, 1.4, 1.2],
    [2.2, -24.5, 2.2, 2.4, 1.6],
    [-3.4, -23.5, 1.6, 1, 2.6],
    [1.8, -11.5, 1.5, 0.9, 1.4],
  ] as const)
    m.box([a - x / 2, b - y / 2, 0], [a + x / 2, b + y / 2, h], MAT.steel, STEEL_L, 31);

  // the service tower's rails, either side, on their own beams, to the end of its way
  for (const x of [-10.6, 10.6])
    for (const d of [-0.9, 0.9]) {
      floor(m, [x + d - 0.45, -12], [x + d + 0.45, 128], G + 0.12, MAT.concrete, CONC, 10);
      m.box([x + d - 0.06, -12, G + 0.12], [x + d + 0.06, 128, G + 0.27], MAT.metal, STEEL_D, 31);
    }
  return m;
}

// ----------------------------------------------------------------------------------------------------------------- the site about it
function field(): Pad {
  const m = new Pad();
  // the ground: rings about the pad, sand and thin grass; the roads and the aprons laid on it
  const rs = [0, 4, 8, 12, 17, 22, 28, 34, 42, 50, 58, 66, 76, 86, 98, 110, 122, 134, 142, 156, 172, 190];
  for (let i = 0; i + 1 < rs.length; i++) {
    const [r0, r1] = [rs[i]!, rs[i + 1]!];
    const k = Math.max(16, Math.round((2 * Math.PI * r1) / 9));
    for (let j = 0; j < k; j++) {
      const at = (r: number, t: number): V3 => {
        const a = (2 * Math.PI * t) / k;
        // (it dips under the land about it at its rim)
        return [r * Math.cos(a), r * Math.sin(a), G - (r > 180 ? 0.25 : 0)];
      };
      const [mat, col] = r0 === 134 ? ([MAT.concrete, ROAD] as const) : ([MAT.gravel, r0 < 134 ? SAND : GRASS] as const);
      if (r0 === 0) m.tri(at(0, 0), at(r1, j), at(r1, j + 1), mat, col);
      else m.quad(at(r0, j), at(r1, j), at(r1, j + 1), at(r0, j + 1), mat, col);
    }
  }
  const lay = (e0: number, n0: number, e1: number, n1: number, u: number, col: Col) =>
    floor(m, [e0, n0], [e1, n1], G + u, MAT.concrete, col, 6);
  // (the hardstand about the building and along the service tower's way; the stores' aprons, the roads to them)
  lay(-20, -34, 20, 34, 0.06, CONC_D);
  lay(-15, 34, 15, 130, 0.06, CONC_D);
  lay(-9, -134, 9, -108, 0.06, ROAD);
  lay(20, -27, 80, -9, 0.06, ROAD);
  lay(48, -69, 72, -52, 0.06, ROAD);
  lay(38, -66, 46, -27, 0.06, ROAD);
  lay(46, -64, 48, -57, 0.06, ROAD);
  lay(-134, -24, -20, -2, 0.06, ROAD);
  lay(-90, -44, -24, -24, 0.06, ROAD);
  lay(-9, -108, -4.6, -34, 0.06, ROAD);
  lay(4.6, -108, 9, -34, 0.06, ROAD);
  // the liquid hydrogen: its sphere's stand-in there was a long tank, its lines to the tower
  tank(m, [58, -18, G + 2.6], [76, -18, G + 2.6], 1.9, WHITE);
  tank(m, [54, -63, G + 2.1], [66, -63, G + 2.1], 1.6, WHITE);
  tank(m, [54, -58, G + 1.7], [62, -58, G + 1.7], 1.2, WHITE);
  tank(m, [-128, -15, G + 3], [-108, -15, G + 3], 2.3, WHITE);
  tank(m, [-124, -8, G + 2.2], [-110, -8, G + 2.2], 1.6, WHITE);
  tank(m, [-42, -33, G + 2], [-28, -33, G + 2], 1.5, WHITE);
  // (the helium's and the nitrogen's bottles, racked)
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++)
      m.tube([-80, -38 + 1.2 * i, G + 0.8 + 1.1 * j], [-66, -38 + 1.2 * i, G + 0.8 + 1.1 * j], 0.45, MAT.paint, PIPE, 12, true);
  for (const [e, n, x, y, h, c] of [
    [-54, 1, 9, 6, 4.2, STEEL_L],
    [-84, 8, 6, 4, 3.2, STEEL_L],
    [26, -44, 5, 14, 3.4, STEEL_L],
    [-22, -52, 5, 9, 3, STEEL_L],
    [-60, -30, 4, 6, 3.4, GREENISH],
  ] as const) {
    m.box([e - x / 2, n - y / 2, G], [e + x / 2, n + y / 2, G + h], MAT.siding, c, 31);
    m.box([e - x / 2 - 0.2, n - y / 2 - 0.2, G + h], [e + x / 2 + 0.2, n + y / 2 + 0.2, G + h + 0.2], MAT.steel, STEEL_D);
  }
  // the lines on their sleepers: hydrogen and kerosene from the east, oxygen and the gases from the west
  const line = (path: V3[], r: number, col: Col) => {
    m.pipe(path, r, MAT.metal, col);
    for (let i = 0; i + 1 < path.length; i++) {
      const L = len(sub(path[i + 1]!, path[i]!));
      for (let d = 3; d < L; d += 6) {
        const p = mix(path[i]!, path[i + 1]!, d / L);
        m.beam([p[0], p[1], G], [p[0], p[1], p[2] - r], 0.16, 0.16, MAT.steel, STEEL_D, undefined, false);
      }
    }
  };
  line(
    [
      [58, -18, G + 1.2],
      [16, -18, G + 1.2],
      [9.4, -16, G + 1.2],
    ],
    0.2,
    WHITE,
  );
  line(
    [
      [54, -62, G + 0.9],
      [14, -62, G + 0.9],
      [14, -24, G + 0.9],
      [8, -22, G + 0.9],
    ],
    0.15,
    PIPE,
  );
  line(
    [
      [-108, -14, G + 1.1],
      [-14, -14, G + 1.1],
      [-7.4, -12, G + 1.1],
    ],
    0.24,
    WHITE,
  );
  line(
    [
      [-66, -36, G + 0.8],
      [-13, -36, G + 0.8],
      [-13, -20, G + 0.8],
      [-7.4, -18, G + 0.8],
    ],
    0.09,
    PIPE,
  );
  // the hydrogen's burn stack
  m.tube([103, -18, G], [103, -18, G + 17], 0.22, MAT.metal, STEEL_L, 12, true);
  m.tube([103, -18, G + 17], [103, -18, G + 18.2], 0.36, MAT.metal, STEEL_D, 12, true);
  for (let i = 0; i < 3; i++) {
    const a = (2 * Math.PI * i) / 3;
    m.wire([103, -18, G + 14], [103 + 9 * Math.cos(a), -18 + 9 * Math.sin(a), G], 0.1, 0.012, MAT.metal, STEEL_D, 6);
  }
  // the covered cableway to the blockhouse
  m.box([-13.5, -20, G], [-7.1, -17.6, G + 2.6], MAT.concrete, CONC_D, 31);
  m.box([-16, -19.6, G], [-13.5, 128, G + 0.7], MAT.concrete, CONC_D, 31);
  // the light masts: a thin pole, two or three heads at its top
  for (const [i, [e, n, h]] of FLOODS_36.entries()) {
    const top = h - 0.3;
    m.tube([e, n, G], [e, n, top], 0.17, MAT.steel, STEEL_D, 8, true, 0.1);
    const to = unit([-e, -n, 0]);
    const S = unit(cross([0, 0, 1], to));
    m.beam(add([e, n, top], mul(S, -1.1)), add([e, n, top], mul(S, 1.1)), 0.09, 0.09, MAT.steel, STEEL_D);
    for (const k of i % 2 ? [-0.9, 0, 0.9] : [-0.8, 0.8]) {
      const c = add(add([e, n, top + 0.4], mul(S, k)), mul(to, 0.1));
      const F = unit([to[0], to[1], 0.35]);
      const U = cross(F, S);
      m.obox(c, [0.34, 0.26, 0.16], MAT.steel, STEEL_D, S, U, mul(F, 1));
      m.obox(add(c, mul(F, 0.175)), [0.29, 0.21, 0.02], MAT.lamp, [255, 246, 228], S, U, mul(F, 1));
    }
  }
  return m;
}

// ------------------------------------------------------------------------------------------------------------------ the umbilical tower
/** strokes of the lettering stood on a plane: `at` its lower left, `x` and `y` its axes */
function letters(
  m: Pad,
  text: string,
  at: V3,
  x: V3,
  y: V3,
  high: number,
  pen: number,
  o: { wide?: number; gap?: number; slant?: number } = {},
) {
  const wide = o.wide ?? 0.62 * high,
    gap = o.gap ?? 0.24 * high;
  const N = cross(x, y);
  [...text].forEach((c, i) => {
    for (const l of GLYPH[c] ?? [])
      for (let j = 0; j + 1 < l.length; j++) {
        const p = (q: readonly [number, number]): V3 => {
          const v = (q[1] / 6) * high;
          return add(add(at, mul(x, i * (wide + gap) + (q[0] / 4) * wide + (o.slant ?? 0) * v)), mul(y, v));
        };
        const [a, b] = [p(l[j]!), p(l[j + 1]!)];
        const d = unit(sub(b, a));
        const w = cross(N, d);
        m.obox(add(mix(a, b, 0.5), mul(N, 0.012)), [len(sub(b, a)) / 2 + pen / 2, pen / 2, 0.012], MAT.paint, BLACK, d, w, N, 31);
      }
  });
}
function tower(): Pad {
  const m = new Pad();
  const [e0, e1, n0, n1] = [T.e0, T.e1, T.n0, T.n1];
  const lv = [0, ...LEVELS_36];
  const ring: [number, number][] = [
    [e0, n0],
    [e1, n0],
    [e1, n1],
    [e0, n1],
  ];
  const wide = new Set([6, 11, 14]); // (levels 6, 12 and 15: galleries out all round, fig. 5-10)
  for (const [e, n] of ring) {
    m.box([e - 0.5, n - 0.5, 0], [e + 0.5, n + 0.5, 0.25], MAT.concrete, CONC, 31);
    for (let i = 0; i + 1 < lv.length; i++) m.ibeam([e, n, lv[i]!], [e, n, lv[i + 1]!], 0.36, 0.36, MAT.steel, STEEL_L);
  }
  LEVELS_36.forEach((z, f) => {
    const z0 = lv[f]!;
    ring.forEach(([e, n], i) => {
      const [e2, n2] = ring[(i + 1) % 4]!;
      m.ibeam([e, n, z - 0.22], [e2, n2, z - 0.22], 0.2, 0.36, MAT.steel, STEEL);
      m.beam([e, n, (z0 + z) / 2], [e2, n2, (z0 + z) / 2], 0.09, 0.09, MAT.steel, STEEL_D, undefined, false);
      const flip = (i + f) % 2 === 0;
      m.beam([flip ? e : e2, flip ? n : n2, z0 + 0.1], [flip ? e2 : e, flip ? n2 : n, z - 0.4], 0.16, 0.16, MAT.steel, STEEL);
    });
    const out = wide.has(f + 1) || f === 14 ? 1.35 : 0.55;
    const lo: [number, number] = [e0 - out, n0 - (out > 1 ? 1.1 : 0.3)],
      hi: [number, number] = [e1 + 0.3, n1 + out];
    const well = [e0 + 1.7, e1 - 0.35, n0 + 0.8, n1 - 1.4] as const;
    m.deck(lo, hi, z, 0.07, MAT.grating, STEEL_D, f < 14 ? [well] : []);
    m.rail(
      [
        [hi[0], lo[1], z],
        [lo[0], lo[1], z],
        [lo[0], hi[1], z],
        [hi[0], hi[1], z],
        [hi[0], lo[1], z],
      ],
      MAT.steel,
      STEEL_L,
    );
    if (out > 1)
      for (const n of [lo[1] + 0.2, (n0 + n1) / 2, hi[1] - 0.2])
        m.beam([lo[0] + 0.1, n, z - 0.1], [e0, n, z - 1.5], 0.09, 0.09, MAT.steel, STEEL_D);
    // the stairs in their well, a flight a level
    if (f < 14) {
      const z1 = LEVELS_36[f + 1]!;
      const up = f % 2 === 0;
      m.stairs(
        [up ? e0 + 2.15 : e1 - 0.8, up ? well[2] + 0.2 : well[3] - 0.2, z],
        [up ? e0 + 2.15 : e1 - 0.8, up ? well[3] - 0.2 : well[2] + 0.2, z1],
        0.8,
        MAT.grating,
        MAT.steel,
        STEEL_D,
      );
      m.box([e0 + 1.7, up ? well[3] - 0.2 : well[2], z1 - 0.07], [e1 - 0.35, up ? well[3] : well[2] + 0.2, z1], MAT.grating, STEEL_D);
    }
    // cabinets and boxes of valves, the lamps
    if (f % 2) m.box([e0 + 0.3, n0 + 0.6, z], [e0 + 1.1, n0 + 1.9, z + 1.7], MAT.steel, f % 3 ? STEEL_L : GREENISH, 31);
    else m.box([e0 + 0.2, n1 - 1.8, z], [e0 + 0.9, n1 - 0.7, z + 1.4], MAT.steel, STEEL_L, 31);
    // (its back sheeted green, here and there: PL05C-11583)
    if (f > 2 && f < 14 && f % 3 !== 2) m.box([e1 + 0.12, n0 + 0.3, z0 + 0.3], [e1 + 0.17, n1 - 2.2, z - 0.5], MAT.siding, PANEL_D);
    if (f % 3 === 1) {
      m.beam([e0 - 0.4, n0 + 3, z + 2.5], [e0 - 0.4, n0 + 3, z + 2.7], 0.28, 0.16, MAT.lamp, WARM);
      m.beam([e0 - 0.4, n0 + 3, z + 2.7], [e0, n0 + 3, z + 2.9], 0.05, 0.05, MAT.steel, STEEL_D, undefined, false);
    }
  });
  const top = LEVELS_36[14]!;
  // the hydrogen's vent: a great pipe up its corner, its flap at the top; the risers beside
  m.tube([e1 - 0.4, n0 - 0.75, 0.4], [e1 - 0.4, n0 - 0.75, top + 6.4], 0.33, MAT.metal, WHITE, 18, true);
  for (let i = 0; i < 15; i += 2)
    m.tube([e1 - 0.4, n0 - 0.75, LEVELS_36[i]! - 0.1], [e1 - 0.4, n0 - 0.75, LEVELS_36[i]! + 0.1], 0.4, MAT.metal, STEEL_L, 18, true);
  m.pipe(
    [
      [e1 - 0.4, n0 - 0.75, 0.9],
      [e1 - 0.4, n0 - 2.4, 0.9],
      [e1 - 0.4, n0 - 4.4, 0.4],
    ],
    0.33,
    MAT.metal,
    WHITE,
    16,
  );
  for (const [i, r] of [0.13, 0.08, 0.11, 0.06, 0.06].entries())
    m.tube(
      [e0 + 0.5 + 0.34 * i, n1 + 0.24, 0.2],
      [e0 + 0.5 + 0.34 * i, n1 + 0.24, i < 3 ? LEVELS_36[10]! : top],
      r,
      MAT.metal,
      i % 2 ? WHITE : PIPE,
      10,
    );
  // (the cables' trays)
  for (const n of [n0 + 2.4, n0 + 3.1]) m.box([e0 - 0.14, n, 0.3], [e0 - 0.05, n + 0.45, top - 3], MAT.steel, STEEL_D, 47);

  // its air ducts, forked white elbows on the side towards the emblem's (95PC-1746)
  const ductAt = (n: number, z: number, tail: number, r: number) => {
    const e = e0 - 0.75;
    for (const s of [1, -1]) {
      m.pipe(
        [
          [e + 0.7, n + 0.95 * s, z + 2.2],
          [e, n + 0.95 * s, z + 2.2],
          [e, n + 0.95 * s, z + 1.2],
          [e, n + 0.18 * s, z],
        ],
        r,
        MAT.metal,
        WHITE,
        14,
      );
      m.box([e - 0.55, n + 0.95 * s - 0.5, z + 0.95], [e + 0.45, n + 0.95 * s + 0.5, z + 1.55], MAT.paint, WHITE);
    }
    m.pipe(
      [
        [e, n, z + 0.1],
        [e, n, z - 0.9],
        [e, n + (tail > 3 ? 0 : 0.5), z - tail],
      ],
      r * 1.05,
      MAT.metal,
      WHITE,
      14,
    );
  };
  ductAt(n0 + 2.9, 41.2, 2.4, 0.2);
  ductAt(n0 + 2.5, 28.6, 6.6, 0.22);

  // the top: the winch's frame, the two dishes and the small one, the mast and its rod
  for (const [e, n] of ring) m.ibeam([e, n, top], [e, n, top + 2.6], 0.24, 0.24, MAT.steel, STEEL);
  ring.forEach(([e, n], i) => {
    const [e2, n2] = ring[(i + 1) % 4]!;
    m.ibeam([e, n, top + 2.6], [e2, n2, top + 2.6], 0.2, 0.3, MAT.steel, STEEL);
  });
  m.box([e0 + 0.5, n0 + 2.4, top + 0.05], [e0 + 2.4, n0 + 4.4, top + 1.5], MAT.steel, STEEL_L, 31);
  const dish = (c: V3, r: number, face: V3, open: boolean) => {
    const F = unit(face),
      X = unit(cross([0, 0, 1], F)),
      Y = cross(F, X);
    const p = (q: number, a: number): V3 =>
      add(add(c, mul(F, 0.28 * r * (q / r) ** 2)), add(mul(X, q * Math.cos(a)), mul(Y, q * Math.sin(a))));
    const k = 24;
    for (let j = 0; j < k; j++) {
      const [a, b] = [(2 * Math.PI * j) / k, (2 * Math.PI * (j + 1)) / k];
      if (open) {
        m.beam(p(r, a), p(r, b), 0.05, 0.05, MAT.steel, STEEL_L, F, false);
        m.beam(p(0.55 * r, a), p(0.55 * r, b), 0.03, 0.03, MAT.steel, STEEL_L, F, false);
        if (j % 2 === 0) m.beam(p(0.05, a), p(r, a), 0.03, 0.03, MAT.steel, STEEL_L, F, false);
      } else
        for (let i = 0; i < 4; i++) {
          const [q0, q1] = [Math.max((r * i) / 4, 0.01), (r * (i + 1)) / 4];
          m.sheet(p(q0, a), p(q1, a), p(q1, b), p(q0, b), MAT.paint, WHITE);
        }
    }
    m.beam(add(c, mul(F, -0.5)), c, 0.16, 0.16, MAT.steel, STEEL_D);
    m.beam(c, add(c, mul(F, 0.75 * r)), 0.05, 0.05, MAT.steel, STEEL_D);
    m.beam([c[0], c[1], c[2] - r - 0.4].map((x, i) => x - 0.5 * F[i]!) as V3, add(c, mul(F, -0.5)), 0.12, 0.12, MAT.steel, STEEL_D);
  };
  dish([e0 - 0.2, n1 - 0.6, top + 4.4], 1.2, [-1, 0.35, 0.1], true);
  dish([e0 - 0.9, n0 + 0.6, top + 0.9], 1.15, [-1, -0.2, 0.12], false);
  dish([e0 - 0.9, n0 + 0.2, LEVELS_36[13]! - 0.6], 0.45, [-1, -0.1, 0], false);
  const M: V3 = [e1 - 0.6, n0 + 0.7, top];
  m.truss([M[0], M[1], top], [M[0], M[1], top + 6.9], 0.85, 0.85, 7, 0.09, 0.05, MAT.steel, STEEL_L);
  m.box([M[0] - 0.75, M[1] - 0.75, top + 6.8], [M[0] + 0.75, M[1] + 0.75, top + 6.9], MAT.grating, STEEL_D);
  m.rail(
    [
      [M[0] - 0.7, M[1] - 0.7, top + 6.9],
      [M[0] + 0.7, M[1] - 0.7, top + 6.9],
      [M[0] + 0.7, M[1] + 0.7, top + 6.9],
      [M[0] - 0.7, M[1] + 0.7, top + 6.9],
      [M[0] - 0.7, M[1] - 0.7, top + 6.9],
    ],
    MAT.steel,
    STEEL_L,
    0.9,
  );
  m.tube([M[0], M[1] - 0.6, top + 5], [M[0], M[1] - 0.6, top + 12], 0.09, MAT.paint, WHITE, 8, true, 0.06);
  m.tube([M[0], M[1] - 0.6, top + 12], [M[0], M[1] - 0.6, top + 18.6], 0.05, MAT.paint, WHITE, 6, true, 0.02);
  m.ball([M[0] + 0.6, M[1] + 0.6, top + 8.1], 0.14, MAT.beacon, RED, 10, 6);

  // its sign: « ATLAS CENTAUR », the maker's name under it, on the emblem's side
  const zs = 19.2;
  const [sa, sb] = [n1 + 0.1, n0 - 0.4];
  m.box([e0 - 0.75, sb, zs - 1.2], [e0 - 0.66, sa, zs + 1.25], MAT.paint, WHITE);
  for (const n of [sb + 0.6, (sa + sb) / 2, sa - 0.6])
    m.beam([e0 - 0.62, n, zs - 1.2], [e0 - 0.62, n, zs + 1.25], 0.08, 0.08, MAT.steel, STEEL_D);
  const X: V3 = [0, -1, 0],
    Y: V3 = [0, 0, 1];
  const row = (s: string, z: number, h: number, pen: number, o: { wide: number; gap: number; slant?: number }) => {
    const L = s.length * (o.wide + o.gap) - o.gap;
    letters(m, s, [e0 - 0.752, (sa + sb) / 2 + L / 2, z], X, Y, h, pen, o);
  };
  row("ATLAS", zs + 0.42, 0.56, 0.12, { wide: 0.4, gap: 0.16 });
  row("CENTAUR", zs - 0.32, 0.56, 0.12, { wide: 0.4, gap: 0.16 });
  row("LOCKHEED MARTIN", zs - 0.95, 0.24, 0.06, { wide: 0.17, gap: 0.12, slant: 0.2 });
  m.beam([e0 - 0.757, sa - 0.4, zs - 0.52], [e0 - 0.757, sb + 0.5, zs - 0.52], 0.02, 0.03, MAT.paint, STEEL_D);
  return m;
}

// ----------------------------------------------------------------------------------------------- what swings away: along +e from its hinge
/** a boom: a truss that narrows towards the rocket, its lines sagging under it, its plate at the end */
function boom(): Pad {
  const m = new Pad();
  const L = BOOM.length;
  const n = 6;
  const c = (t: number, y: number, z: number): V3 => [L * t, y * (0.75 - 0.35 * t), z > 0 ? 0.55 - 0.15 * t : -1.35 + 1.1 * t];
  for (const y of [1, -1]) for (const z of [1, -1]) m.beam(c(0, y, z), c(0.93, y, z), 0.13, 0.13, MAT.steel, STEEL_L);
  for (let i = 0; i <= n; i++) {
    const t = (0.93 * i) / n;
    for (const y of [1, -1]) {
      m.beam(c(t, y, 1), c(t, y, -1), 0.07, 0.07, MAT.steel, STEEL_L, undefined, false);
      if (i < n)
        m.beam(c(t, y, i % 2 ? 1 : -1), c((0.93 * (i + 1)) / n, y, i % 2 ? -1 : 1), 0.07, 0.07, MAT.steel, STEEL_L, undefined, false);
    }
    for (const z of [1, -1]) m.beam(c(t, 1, z), c(t, -1, z), 0.06, 0.06, MAT.steel, STEEL_L, undefined, false);
  }
  m.box([0, -0.4, 0.56], [0.86 * L, 0.4, 0.62], MAT.grating, STEEL_D);
  m.rail(
    [
      [0, -0.42, 0.62],
      [0.86 * L, -0.42, 0.62],
    ],
    MAT.steel,
    STEEL_L,
    0.95,
  );
  m.tube([0, 0, -1.7], [0, 0, 1.2], 0.17, MAT.steel, STEEL_D, 12, true);
  // (the hydrogen's and the oxygen's lines, white, and the cables, drooping to the plate)
  for (const [y, r, k] of [
    [0.62, 0.12, 0.5],
    [-0.62, 0.09, 0.75],
    [0.2, 0.05, 1.05],
    [-0.2, 0.05, 1.2],
  ] as const)
    m.wire([0.2, y, 0.3], [L - 0.35, 0.5 * y, 0.15], k, r, MAT.metal, r > 0.08 ? WHITE : STEEL_D, 14, 8);
  m.box([L - 0.42, -0.45, -0.4], [L - 0.24, 0.45, 0.45], MAT.steel, STEEL_L);
  for (const y of [0.25, -0.25]) m.tube([L - 0.24, 0.8 * y, 0.05], [L, 0.8 * y, 0.05], 0.09, MAT.metal, WHITE, 10, true);
  return m;
}
/** the ground wind damper: an orange frame, its arm wrapped in a silver blanket, its collar's end */
function damper(): Pad {
  const m = new Pad();
  const L = DAMPER.length;
  for (const y of [0.7, -0.7]) {
    m.beam([0, y, 0], [0.55 * L, y * 0.4, 0], 0.16, 0.16, MAT.steel, ORANGE);
    m.beam([0, y, -1.7], [0.55 * L, y * 0.4, -0.12], 0.16, 0.16, MAT.steel, ORANGE);
    m.beam([0, y, -1.7], [0, y, 0], 0.14, 0.14, MAT.steel, ORANGE);
    m.beam([0.27 * L, y * 0.7, -0.85], [0.27 * L, y * 0.7, 0], 0.1, 0.1, MAT.steel, ORANGE);
  }
  m.beam([0, 0.7, 0], [0, -0.7, 0], 0.14, 0.14, MAT.steel, ORANGE);
  m.beam([0, 0.7, -1.7], [0, -0.7, -1.7], 0.14, 0.14, MAT.steel, ORANGE);
  m.tube([0.5 * L, 0, -0.05], [L - 0.25, 0, -0.05], 0.34, MAT.metal, WHITE, 12, true, 0.27);
  for (let i = 0; i < 5; i++) m.tube([(0.55 + 0.08 * i) * L, 0, -0.05], [(0.56 + 0.08 * i) * L, 0, -0.05], 0.36, MAT.metal, PIPE, 12, true);
  m.box([L - 0.25, -0.55, -0.3], [L, 0.55, 0.2], MAT.steel, STEEL_D);
  return m;
}
/** the air's duct from level 14 to the fairing, sagging (fig. 5-10) */
function duct(): Pad {
  const m = new Pad();
  const { from, to } = DUCT;
  const at = (t: number): V3 => {
    const p = mix(from, to, t);
    // (a hose that leaves level, dips below its end and comes up to it)
    return [p[0], p[1], p[2] - 1.9 * Math.sin(Math.PI * t) ** 1.3 - 0.5 * Math.sin(2 * Math.PI * t)];
  };
  const n = 26;
  for (let i = 0; i < n; i++) {
    m.tube(at(i / n), at((i + 1) / n), 0.19, MAT.metal, WHITE, 12);
    m.ball(at(i / n), 0.2, MAT.metal, WHITE, 10, 5);
  }
  m.wire(from, to, 0.15, 0.015, MAT.metal, STEEL_D, 8);
  return m;
}

// -------------------------------------------------------------------------------------------------------------- the mobile service tower
/** 209 ft on its rails (fig. 5-9): two towers of steel either side of the rocket's way, bridged at the top, green panels inside its horseshoe */
function mst(): Pad {
  const m = new Pad();
  const FT = 0.3048;
  const H = 209 * FT;
  // (its own origin: the ground, between its rails, at its middle; open to the south, where the rocket was)
  const lv = [1.5, 18.5, 27, 35, 43.5, 52, 60.5, 69, 79, 89, 99, 109, 119, 129, 139, 149, 159, 169, 179, 189].map((x) => x * FT);
  const [w0, w1] = [4.4, 11.6]; // (each leg, from the middle)
  const [n0, n1] = [-7.5, 7.5];
  const N = [n0, n0 + 5, n0 + 10, n1];
  for (const s of [1, -1]) {
    const col: [number, number][] = [
      [s * w0, N[0]!],
      [s * w1, N[0]!],
      [s * w1, N[1]!],
      [s * w1, N[2]!],
      [s * w1, N[3]!],
      [s * w0, N[3]!],
    ];
    for (const [e, n] of col)
      for (let i = 0; i + 1 < lv.length; i += 2)
        m.ibeam([e, n, lv[i]!], [e, n, lv[Math.min(i + 2, lv.length - 1)]!], 0.42, 0.42, MAT.steel, STEEL_L);
    // the bogies on the rails
    for (const n of [n0 + 0.8, n1 - 0.8]) m.box([s * 10.6 - 1.4, n - 1.7, 0.2], [s * 10.6 + 1.4, n + 1.7, 1.5], MAT.steel, STEEL_D);
    m.ibeam([s * 10.6, n0 - 1, 1.6], [s * 10.6, n1 + 1, 1.6], 0.6, 1, MAT.steel, STEEL);
    lv.forEach((z, f) => {
      if (!f) return;
      const z0 = lv[f - 1]!;
      for (let i = 0; i + 1 < col.length; i++) {
        const [a, b] = [col[i]!, col[i + 1]!];
        m.ibeam([a[0], a[1], z - 0.2], [b[0], b[1], z - 0.2], 0.2, 0.36, MAT.steel, STEEL_L);
        const flip = (i + f) % 2 === 0;
        const [p, q] = flip ? [a, b] : [b, a];
        m.beam([p[0], p[1], z0], [q[0], q[1], z - 0.4], 0.18, 0.18, MAT.steel, STEEL_L);
      }
      m.box([Math.min(s * w0, s * w1), n0, z - 0.08], [Math.max(s * w0, s * w1), n1, z], MAT.grating, STEEL_D);
      m.rail(
        [
          [s * w1, n1, z],
          [s * w1, n0, z],
        ],
        MAT.steel,
        STEEL_L,
      );
      if (z0 > 5) {
        // (the panels: on the rocket's side and on the face towards the pad, a window a level)
        const c = f % 5 === 3 ? ([128, 150, 146] as Col) : f % 2 ? PANEL : ([92, 138, 110] as Col);
        m.box([Math.min(s * w0, s * (w0 + 4)), n0 - 0.16, z0 + 0.12], [Math.max(s * w0, s * (w0 + 4)), n0 - 0.08, z - 0.06], MAT.siding, c);
        m.box(
          [s * (w0 + 1.4) - 0.5, n0 - 0.2, z0 + 1],
          [s * (w0 + 1.4) + 0.5, n0 - 0.15, z0 + 2.1],
          MAT.lamp,
          f % 3 ? [70, 62, 50] : [235, 190, 120],
        );
        m.box([Math.min(s * w0, s * (w0 - 0.08)), n0, z0 + 0.12], [Math.max(s * w0, s * (w0 - 0.08)), n1, z - 0.06], MAT.siding, c);
      }
      if (f % 4 === 1) m.box([s * (w1 + 0.1) - 0.15, n0 + 1, z + 2.4], [s * (w1 + 0.1) + 0.15, n0 + 1.3, z + 2.6], MAT.lamp, WARM);
    });
  }
  // the back wall between the legs, its platforms folded; the bridge, its crane, the roof's cladding
  for (let f = 1; f < lv.length; f++) {
    const [z0, z] = [lv[f - 1]!, lv[f]!];
    m.ibeam([-w0, n1, z - 0.2], [w0, n1, z - 0.2], 0.2, 0.36, MAT.steel, STEEL);
    m.beam([f % 2 ? -w0 : w0, n1, z0], [f % 2 ? w0 : -w0, n1, z - 0.4], 0.18, 0.18, MAT.steel, STEEL);
    if (z0 > 5) m.box([-w0, n1 + 0.1, z0 + 0.1], [w0, n1 + 0.18, z - 0.06], MAT.siding, f % 2 ? PANEL_D : PANEL);
    if (f > 4 && f % 2)
      for (const s of [1, -1])
        m.box([Math.min(s * w0, s * (w0 - 1.5)), n0 + 2, z], [Math.max(s * w0, s * (w0 - 1.5)), n1 - 2, z + 0.12], MAT.grating, YELLOW);
  }
  const zt = lv[lv.length - 1]!;
  for (const n of [n0 - 3.2, n0, n1])
    m.truss([-w1 - 0.4, n, zt + 1.6], [w1 + 0.4, n, zt + 1.6], 1, 2.6, 12, 0.24, 0.14, MAT.steel, STEEL_L);
  for (const s of [1, -1]) {
    m.truss([s * w1, n0 - 3.2, zt + 1.6], [s * w1, n1, zt + 1.6], 1, 2.6, 6, 0.24, 0.14, MAT.steel, STEEL_L);
    m.beam([s * w1, n0, zt - 5], [s * w1, n0 - 3.2, zt + 0.4], 0.24, 0.24, MAT.steel, STEEL_L);
    m.box(
      [Math.min(s * (w1 + 0.6), s * (w1 + 0.7)), n0 - 3.6, zt - 0.4],
      [Math.max(s * (w1 + 0.6), s * (w1 + 0.7)), n1 + 0.4, H],
      MAT.siding,
      ROOF,
    );
  }
  m.box([-w1 - 0.7, n0 - 3.7, zt + 0.4], [w1 + 0.7, n0 - 3.6, H], MAT.siding, ROOF);
  m.box([-w1 - 0.7, n1 + 0.4, zt - 0.4], [w1 + 0.7, n1 + 0.5, H], MAT.siding, ROOF);
  m.box([-w1 - 0.7, n0 - 1.4, H], [w1 + 0.7, n1 + 0.5, H + 0.15], MAT.siding, ROOF);
  // the lightning mast, its beacon
  m.truss([w1 - 2, 0, H], [w1 - 2, 0, H + 8], 1.2, 1.2, 7, 0.1, 0.06, MAT.steel, [168, 74, 58]);
  m.tube([w1 - 2, 0, H + 8], [w1 - 2, 0, H + 13], 0.05, MAT.paint, WHITE, 6, true, 0.02);
  m.ball([w1 - 2, 0, H + 8.3], 0.22, MAT.beacon, RED, 10, 6);
  for (const s of [1, -1]) m.ball([s * w1, n0, H * 0.72], 0.18, MAT.beacon, RED, 10, 6);
  return m;
}

// ---------------------------------------------------------------------------------------------------------------------- written
const PARTS = { base, field, tower, boom, damper, duct, mst } as const;
type Name = keyof typeof PARTS;
const made: Partial<Record<Name, Pad>> = {};
const get = (k: Name) => (made[k] ??= PARTS[k]());
const ABOUT: Partial<Record<Name, Name[]>> = { base: ["tower"], field: ["base"], tower: ["base"] };
let total = 0,
  bytes = 0;
for (const k of Object.keys(PARTS) as Name[]) {
  if (only.length && !only.includes(k)) continue;
  const t0 = performance.now();
  const r = await get(k).write(`assets/launch/lc36-${k}.bin`, (ABOUT[k] ?? []).map(get), draft ? 6 : 40);
  total += r.tris;
  bytes += r.bytes;
  console.log(`lc36-${k}: ${r.tris} triangles, ${(r.bytes / 1024).toFixed(0)} KiB, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
console.log(`total: ${total} triangles, ${(bytes / 1024).toFixed(0)} KiB`);

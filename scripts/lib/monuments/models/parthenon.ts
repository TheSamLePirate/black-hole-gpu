// The Parthenon (Athens) as it stands: a Doric peripteral temple of Pentelic marble, 8 × 17 columns on a stylobate 30.88 × 69.50 m
// over a crepidoma of three steps; its columns 10.43 m high, 1.90 m across at their foot; its entablature 3.29 m (13.72 m over the
// stylobate); its pediments rising about 3.6 m. Today: no roof; the west pediment's tympanum and cornices standing, the east one
// broken; the south flank's middle columns lost in the 1687 explosion; the cella's walls standing only in its western room, low
// courses elsewhere; the west porch's six columns standing, the east porch's stumps (Acropolis Restoration Service).
// Its front (+y) is the east end, the main entrance; +x is its south flank.
import { type Mesh, type P2, T } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

const STYLO_W = 30.88,
  STYLO_L = 69.5;
const STEP = 0.52;
const Z0 = 3 * STEP; // the stylobate's top
const COL_H = 10.43,
  COL_R = 0.95;
const ENT = 3.29;
const RISE = 3.6;

export const spec: MonumentSpec = {
  id: "parthenon",
  name: "Parthenon",
  nameFr: "Parthénon",
  place: "Acropolis, Athens, Greece",
  wikidata: "Q10288",
  osm: "way/910010406",
  at: { lat: 37.97153, lon: 23.72657 },
  front: 90,
  fitZ: [0, 1.6],
  // (to the west pediment's raking cornice)
  height: Z0 + COL_H + ENT + RISE + 0.5,
  sources:
    "Stylobate 30.88 × 69.50 m over three steps; 8 × 17 Doric columns 10.43 m high, 1.90 m across at their foot; entablature 3.29 m (13.72 m over the stylobate); pediments about 3.6 m (Acropolis Restoration Service; Korres). Present state: no roof, the south flank's middle and the cella's eastern walls lost (1687), the west pediment standing.",
  limits:
    "The ruin is approached: the restorers' cranes and scaffolds, the sculptures, the triglyphs' and the drums' detail are left out; its marble is one weathered tint.",
  build,
};

function build(M: Mesh): void {
  const marble = mat(M, "marbleWarm", { name: "pentelic-marble", rgb: [226, 212, 186], weather: 0.16 });
  const worn = mat(M, "marbleWarm", { name: "pentelic-worn", rgb: [204, 190, 166], weather: 0.2 });
  // the crepidoma: three steps
  for (let s = 0; s < 3; s++) {
    const g = (3 - s) * 0.7;
    M.block(worn, 0, 0, s * STEP, STYLO_W + 2 * g - 1.4, STYLO_L + 2 * g - 1.4, STEP);
  }
  // the peristyle: 8 on the fronts, 17 on the flanks
  const ax = STYLO_W / 2 - 1.0,
    ay = STYLO_L / 2 - 1.0;
  const xs = Array.from({ length: 8 }, (_, k) => -ax + (2 * ax * k) / 7);
  const ys = Array.from({ length: 17 }, (_, k) => -ay + (2 * ay * k) / 16);
  const lostSouth = new Set([6, 7, 8, 9, 10]);
  const col = (x: number, y: number, h = COL_H) => doric(M, marble, x, y, Z0, h, COL_R, 14);
  for (const x of xs) {
    col(x, -ay);
    col(x, ay);
  }
  for (let k = 1; k < 16; k++) {
    col(-ax, ys[k]!);
    // (the south flank's middle: drums a few courses high)
    if (lostSouth.has(k))
      M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [ax, ys[k]!, Z0] }, () => M.lathe(worn, stump(COL_R, 1.2 + (k % 3) * 0.9), 12));
    else col(ax, ys[k]!);
  }
  // the entablature over the colonnade (architrave + frieze, then the cornice), the south flank's middle lost
  const ze = Z0 + COL_H,
    zc = ze + ENT - 0.62;
  const run = (x0: number, x1: number, y0: number, y1: number) => {
    M.box(marble, [x0, y0, ze], [x1, y1, zc]);
    M.box(worn, [x0 - 0.3, y0 - 0.3, zc], [x1 + 0.3, y1 + 0.3, ze + ENT]);
  };
  const w = 1.0;
  run(-ax - w, ax + w, ay - w, ay + w);
  run(-ax - w, ax + w, -ay - w, -ay + w);
  run(-ax - w, -ax + w, -ay + w, ay - w);
  run(ax - w, ax + w, -ay + w, ys[5]! + 1.5);
  run(ax - w, ax + w, ys[11]! - 1.5, ay - w);
  // the pediments: the west one whole (its tympanum and raking cornices), the east one broken
  const zt = ze + ENT;
  const half = ax + w + 0.3;
  pediment(M, marble, worn, -ay - w - 0.3, zt, [
    [-half, 0],
    [half, 0],
    [0, RISE],
  ]);
  pediment(M, marble, worn, ay + w - 1.1, zt, [
    [-half, 0],
    [half, 0],
    [half * 0.62, RISE * 0.38],
    [half * 0.2, RISE * 0.3],
    [-half * 0.15, RISE * 0.55],
    [-half * 0.5, RISE * 0.5],
  ]);
  // the cella (inside the peristyle): its western room's walls standing, low courses elsewhere
  const cx = 10.9,
    cy0 = -ay + 5.2,
    cy1 = ay - 5.2;
  const wall = (x0: number, x1: number, y0: number, y1: number, h: number) => M.box(marble, [x0, y0, Z0], [x1, y1, Z0 + h]);
  const roomEnd = cy0 + 13.4;
  for (const s of [-1, 1]) {
    wall(s * cx - 0.6, s * cx + 0.6, cy0, roomEnd, COL_H + 1.2);
    wall(s * cx - 0.6, s * cx + 0.6, roomEnd, cy1, 1.1);
  }
  wall(-cx, cx, cy0 - 0.6, cy0 + 0.6, 0.9);
  // (the west room's cross wall with its great door)
  wall(-cx, -2.4, roomEnd - 0.6, roomEnd + 0.6, COL_H + 1.2);
  wall(2.4, cx, roomEnd - 0.6, roomEnd + 0.6, COL_H + 1.2);
  M.box(marble, [-2.4, roomEnd - 0.6, Z0 + 9.8], [2.4, roomEnd + 0.6, Z0 + COL_H + 1.2]);
  wall(-cx, cx, cy1 - 0.6, cy1 + 0.6, 1.4);
  // the porches' six columns: the west ones standing, the east ones stumps
  for (let k = 0; k < 6; k++) {
    const x = -9.2 + (18.4 * k) / 5;
    doric(M, marble, x, cy0 - 2.2, Z0, COL_H - 0.4, COL_R * 0.88, 12);
    M.at({ m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [x, cy1 + 2.2, Z0] }, () => M.lathe(worn, stump(COL_R * 0.88, 0.8 + (k % 2) * 0.7), 12));
  }
}

/** a Doric column: its fluted shaft tapering to 0.78 of its foot's radius with a slight entasis, its echinus (creased along its
 * profile, its faces turned outward) and its abacus */
function doric(M: Mesh, m: number, x: number, y: number, z0: number, h: number, r: number, n: number): void {
  const cap = 0.55 * r;
  const shaft = h - cap;
  const prof: P2[] = [[0, 0]];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6;
    prof.push([r * (1 - 0.22 * t + 0.02 * Math.sin(Math.PI * Math.min(1, t * 1.5))), shaft * t]);
  }
  prof.push([0, shaft]);
  M.at(T(x, y, z0), () => {
    M.lathe(m, prof, n);
    M.lathe(
      m,
      [
        [0, shaft],
        [0.78 * r, shaft],
        [1.25 * r, shaft + cap * 0.55],
        [0, shaft + cap * 0.55],
      ],
      n,
      { smoothAlong: false },
    );
    M.block(m, 0, 0, shaft + cap * 0.55, 2.6 * r, 2.6 * r, cap * 0.45);
  });
}

/** a broken column's drums: its profile */
function stump(r: number, h: number): P2[] {
  return [
    [0, 0],
    [r, 0],
    [r * 0.97, h],
    [0, h],
  ];
}

/** a pediment: its tympanum (the outline over the cornice's top at zt) and its raking cornice, from y0 to y0 + 1.4 */
function pediment(M: Mesh, m: number, cornice: number, y0: number, zt: number, outline: P2[]): void {
  M.slab(m, outline, [], [0, y0 + 1.4, zt], [1, 0, 0], [0, 0, 1], 1.4);
  // (the raking cornices where the outline still reaches its slopes)
  const slope = outline[2]![0] === 0 ? [outline[0]!, outline[2]!, outline[1]!] : null;
  if (slope)
    for (const [a, b] of [
      [slope[0]!, slope[1]!],
      [slope[1]!, slope[2]!],
    ] as [P2, P2][])
      M.beam(cornice, [a[0] * 1.01, y0 + 0.7, zt + a[1] + 0.25], [b[0] * 1.01, y0 + 0.7, zt + b[1] + 0.25], 1.8, 0.5);
}

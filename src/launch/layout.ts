// Launch Complex 39 as the game builds it (docs/PLAN-NAVETTE-HELICOPTERES.md N5): the figures one pad is made of, shared by the
// meshes' builder (scripts/build-launch-pad.ts), the ground a craft stands on (surface.ts) and the moving parts (parts.ts). Pure.
//
// The pad's frame: e east, n north, u up [m]; its origin on the flame trench's axis, at the hardstand's level. The two pads are the same
// drawing (39A, 39B: the spheres, the mound, the trench measured on both — the lidar's 1 m relief and the aerial photograph — agree
// within 2 m); they differ by their place and the hardstand's height over the marsh.
//
// Sources: NASA's fact sheets FS-2004-08-018-KSC (« Launch Complex 39, Pads A and B »), KSC-168440 (« Launch Complex 39 »), the
// 1993 KSC facilities appendix; USGS 3DEP lidar (the mound's plan, its slopes, the trench's ends); USGS/NAIP photographs (the spheres,
// the water tower). What they do not give is drawn from the photographs of the pads and said so where it is.

export type V3 = [number, number, number];
export const FT = 0.3048;

/** the hardstand's height over the levelled ground about it is a pad's own: its skirts go down past the deeper of the two */
export const SKIRT = -15.6;
/** the flame trench: 58 ft wide, its floor 40 ft down, from its mouth north to where its floor rises to the hardstand south (lidar) */
export const TRENCH = { half: (58 * FT) / 2, floor: -12.4, north: 61, south: -74, rise: -54 } as const;
/** the mobile launcher platform: 135 × 160 × 25 ft on pedestals 22 ft high */
export const MLP = { halfE: (135 * FT) / 2, halfN: (160 * FT) / 2, bottom: 22 * FT, top: 47.2 * FT } as const;
/** its exhaust holes [e0, e1, n0, n1]: the boosters', the main engines' */
export const HOLES: readonly (readonly [number, number, number, number])[] = [
  [-9.5, -3.3, 0.5, 10.1],
  [3.3, 9.5, 0.5, 10.1],
  [-4.7, 4.7, -9.8, -0.4],
];
/** the hold-down posts' height: the boosters' skirts stand on them */
export const POSTS = 1.5;
/** the Shuttle's stack on the platform: where its orbiter's origin stands (ship frame: x west, y south, z up — the crew's hatch, on its
 *  left, faces the tower west; its fin points south) */
export const SKIRT_Z = -17.96;
export const VEHICLE: V3 = [0, -1, MLP.top + POSTS - SKIRT_Z];

/** the fixed service structure: 40 ft square, twelve floors 20 ft apart from 27 ft up, 347 ft to its mast's tip */
export const FSS = {
  e: -28.6,
  n: -1,
  half: (40 * FT) / 2,
  floors: Array.from({ length: 12 }, (_, i) => (27 + 20 * i) * FT),
  top: 247 * FT,
  crane: 265 * FT,
  mast: 347 * FT,
} as const;
const FACE = FSS.e + FSS.half;

/** the rotating service structure: hinged by the tower, 160 ft to its outer legs, turned by 120° clear of the vehicle */
export const RSS = {
  pivot: [-23.5, -10.5, 0] as V3,
  /** along the arm, from the hinge */
  a0: 17,
  a1: 17 + 102 * FT,
  /** across it (north when mated) */
  front: 1.9,
  back: 1.9 - 50 * FT,
  bottom: 59 * FT,
  top: 189 * FT,
  leg: 160 * FT,
  open: (-120 * Math.PI) / 180,
} as const;
/** the orbiter access arm: at the 147 ft level, 65 ft long, its white room at the hatch */
export const OAA = { pivot: [FACE, -2.3, 147 * FT] as V3, length: 65 * FT, n: -3.7, open: (78 * Math.PI) / 180 } as const;
/** the gaseous oxygen vent arm and its hood (« beanie cap ») over the tank's tip */
export const GOX = {
  pivot: [FACE, 4.28, 69.6] as V3,
  length: -FACE,
  tip: VEHICLE[2] + 34.4,
  open: (82 * Math.PI) / 180,
  lift: 2.6,
} as const;
/** the tank's hydrogen vent arm, at 167 ft; its line drops at the first motion */
export const VENT = { pivot: [FACE + 3.4, 4.28, 167 * FT] as V3, reach: -4.35 - (FACE + 3.4) } as const;

/** the propellant spheres' centres on the ground and radii: liquid oxygen (900 000 gal), liquid hydrogen (850 000 gal, its thicker jacket) */
export const LOX = { e: -400, n: 259, r: 10.6 } as const;
export const LH2 = { e: 371, n: 246, r: 11.6 } as const;
/** the sound suppression water's tower, 290 ft */
export const WATER = { e: 83, n: 121, top: 290 * FT, r: 7.2 } as const;
/** the floodlights' masts: where they stand, their lamps' height (five clusters round the pad) */
export const FLOODS: readonly V3[] = [
  [-52, 44, 20],
  [40, 48, 20],
  [41, -40, 20],
  [36, -88, 20],
  [-56, -66, 20],
];

/** the mound's outline at the hardstand's level, anticlockwise from its north-west corner, the trench's notch left out: each side with its
 *  toe (where it meets the ground), as the lidar has it — walls where the rooms under the hardstand open, slopes elsewhere */
export interface Side {
  a: readonly [number, number];
  b: readonly [number, number];
  ta: readonly [number, number];
  tb: readonly [number, number];
}
const side = (a: [number, number], b: [number, number], ta: [number, number], tb: [number, number]): Side => ({ a, b, ta, tb });
export const SIDES: readonly Side[] = [
  side([-65, 46], [-65, 8], [-65.4, 46], [-65.4, 8]),
  side([-65, 8], [-65, -34], [-68, 8], [-68, -34]),
  side([-65, -34], [-65, -66], [-88, -34], [-92, -78]),
  side([-65, -66], [-27, -118], [-88, -84], [-50, -132]),
  side([41, -118], [45, -92], [70, -118], [73, -92]),
  side([45, -92], [45, -30], [73, -92], [72, -40]),
  side([45, -30], [45, 21], [45.4, -30], [45.4, 21]),
  side([45, 21], [45, 50], [71, 32], [72, 58]),
  side([45, 50], [36, 61], [72, 58], [50, 86]),
  side([36, 61], [TRENCH.half + 4, 61], [50, 86], [TRENCH.half + 10, 84]),
  side([-TRENCH.half - 4, 61], [-40, 61], [-TRENCH.half - 10, 84], [-40, 84]),
];
/** the crawlerway's ramp, 5 %: from the hardstand down to the ground (its two edges at both ends) */
export const RAMP = { n0: -118, n1: -430, e0: [-27, 41] as const, e1: [-22, 34] as const, toe: 26 } as const;
/** the north-west road's ramp (the oxygen trucks'): its axis and half widths */
export const ROAD = { from: [-52, 54] as const, to: [-196, 192] as const, half: 9, toe: 20 } as const;

export interface Tri {
  p: [V3, V3, V3];
  /** what it is: the hardstand and the ramp (concrete), a flank, the trench's floor, the crawlerway's gravel */
  kind: "top" | "flank" | "floor";
}

/** Ear clipping: a simple polygon (anticlockwise) → its triangles' indices. */
export function ears(P: readonly (readonly [number, number])[]): [number, number, number][] {
  const left = P.map((_, i) => i);
  const area = (a: number, b: number, c: number) =>
    (P[b]![0] - P[a]![0]) * (P[c]![1] - P[a]![1]) - (P[b]![1] - P[a]![1]) * (P[c]![0] - P[a]![0]);
  const out: [number, number, number][] = [];
  while (left.length > 3) {
    let cut = -1;
    for (let i = 0; i < left.length && cut < 0; i++) {
      const a = left[(i + left.length - 1) % left.length]!,
        b = left[i]!,
        c = left[(i + 1) % left.length]!;
      if (area(a, b, c) <= 1e-9) continue;
      if (left.every((q) => q === a || q === b || q === c || area(a, b, q) < 0 || area(b, c, q) < 0 || area(c, a, q) < 0)) cut = i;
    }
    if (cut < 0) throw new Error("ears: not a simple anticlockwise polygon");
    const L = left.length;
    out.push([left[(cut + L - 1) % L]!, left[cut]!, left[(cut + 1) % L]!]);
    left.splice(cut, 1);
  }
  out.push([left[0]!, left[1]!, left[2]!]);
  return out;
}

/** the hardstand's outline, the trench's notch in it (anticlockwise) */
export const PLATEAU: readonly (readonly [number, number])[] = [
  [-65, 46],
  [-65, 8],
  [-65, -34],
  [-65, -66],
  [-27, -118],
  [41, -118],
  [45, -92],
  [45, -30],
  [45, 21],
  [45, 50],
  [36, 61],
  [TRENCH.half + 4, 61],
  [TRENCH.half, 61],
  [TRENCH.half, TRENCH.south],
  [-TRENCH.half, TRENCH.south],
  [-TRENCH.half, 61],
  [-TRENCH.half - 4, 61],
  [-40, 61],
];

/** The trench's floor's height at n [m]: level, then rising south as the lidar has it (a flame's way up and out). */
export function trenchFloor(n: number): number {
  if (n >= TRENCH.rise) return TRENCH.floor;
  const x = Math.min((TRENCH.rise - n) / (TRENCH.rise - TRENCH.south), 1);
  return TRENCH.floor * (1 - x) ** 1.3;
}

/** The ground of the pad — the hardstand, its flanks, its ramps, the trench's floor — as triangles, each anticlockwise from above. */
export function moundTriangles(): Tri[] {
  const out: Tri[] = [];
  const tri = (a: V3, b: V3, c: V3, kind: Tri["kind"]) => {
    const s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(s) < 1e-6) return;
    out.push({ p: s > 0 ? [a, b, c] : [a, c, b], kind });
  };
  const quad = (a: V3, b: V3, c: V3, d: V3, kind: Tri["kind"]) => {
    tri(a, b, c, kind);
    tri(a, c, d, kind);
  };
  for (const [a, b, c] of ears(PLATEAU))
    tri([PLATEAU[a]![0], PLATEAU[a]![1], 0], [PLATEAU[b]![0], PLATEAU[b]![1], 0], [PLATEAU[c]![0], PLATEAU[c]![1], 0], "top");
  const S = SKIRT;
  for (const s of SIDES) quad([...s.a, 0], [...s.b, 0], [...s.tb, S], [...s.ta, S], "flank");
  // (between two sides whose toes part: a corner's fan)
  SIDES.forEach((s, i) => {
    const q = SIDES[i + 1];
    if (q && q.a[0] === s.b[0] && q.a[1] === s.b[1]) tri([...s.b, 0], [...s.tb, S], [...q.ta, S], "flank");
  });
  // the ramp and its flanks
  const R = RAMP;
  quad([R.e0[0], R.n0, 0], [R.e0[1], R.n0, 0], [R.e1[1], R.n1, S], [R.e1[0], R.n1, S], "top");
  for (const [k, sg] of [
    [0, -1],
    [1, 1],
  ] as const) {
    const toe: V3 = k === 0 ? [-50, -132, S] : [70, -118, S];
    tri([R.e0[k], R.n0, 0], toe, [R.e1[k] + sg * 0.5, R.n1, S], "flank");
    tri([R.e0[k], R.n0, 0], [R.e1[k] + sg * 0.5, R.n1, S], [R.e1[k], R.n1, S], "flank");
  }
  // the north-west road
  const [fx, fy] = ROAD.from,
    [tx, ty] = ROAD.to;
  const L = Math.hypot(tx - fx, ty - fy);
  const [px, py] = [-(ty - fy) / L, (tx - fx) / L];
  const at = (x: number, y: number, o: number, z: number): V3 => [x + px * o, y + py * o, z];
  const h = ROAD.half;
  quad(at(fx, fy, h, 0), at(fx, fy, -h, 0), at(tx, ty, -h, S), at(tx, ty, h, S), "top");
  for (const s of [1, -1]) tri(at(fx, fy, s * h, 0), at(fx, fy, s * (h + ROAD.toe), S), at(tx, ty, s * h, S), "flank");
  // the trench's floor
  const w = TRENCH.half;
  const ns = [TRENCH.north + 24, TRENCH.north, TRENCH.rise, -58, -62, -66, -70, TRENCH.south];
  for (let i = 0; i + 1 < ns.length; i++) {
    const [a, b] = [ns[i]!, ns[i + 1]!];
    const wa = i === 0 ? w + 9 : w;
    quad([-wa, a, trenchFloor(a)], [wa, a, trenchFloor(a)], [w, b, trenchFloor(b)], [-w, b, trenchFloor(b)], "floor");
  }
  return out;
}

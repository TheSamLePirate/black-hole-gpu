// The ground's fine photographs under a narrow field (Sam, 1 Jan 2027: « Oui pour la qualité du zoom » — docs/ETUDE-IMAGES-ZOOM-2027-01-01.md).
// The fine levels (earth-tiles.ts: z 15 … 18) have their windows round the camera: zoomed on a hillside 10 km off, the ground was painted with
// a point every 7 m. Two windows more, of 8 × 8 tiles, go where the image shows the most ground that wants finer than it has
// (the places seen, read back five times a second — renderer.ts zoomGrid): the level a pixel is worth there, and the next coarser round it.
// The camera's own are left alone, and no height is in them: colour only.

/** a place of the ground in the image: where [rad], how far from the eye [m] */
export interface SeenGround {
  lon: number;
  lat: number;
  far: number;
}

const TAU = 2 * Math.PI;
const R = 6378137;
const TILE = 256;
/** the coarsest level worth a window (z 14 and under are everywhere), the finest there is */
const Z_MIN = 15;
const Z_MAX = 18;
/** the two windows' tiles a side */
export const AIM_SPAN = 8;
export interface TileRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** the ground seen, of how many places looked at */
export interface PhotoAim {
  seen: readonly SeenGround[];
  all: number;
}
/** where the two windows stand: the fine one's level and tiles, the coarser one's (null: z 14 is the next) */
export interface PhotoPlace {
  z: number;
  fine: TileRect;
  wide: TileRect | null;
}
/** the share of the image it must sharpen to come, and to stay */
const COMES = 0.03;
const STAYS = 0.01;
/** another place must be worth so many times more for the windows to move */
const BETTER = 1.25;
/** a window's edge where its photograph fades into the coarser one's [tiles] */
const RIM = 0.15;
/** the places tried as a middle, of those seen: one in so many */
const TRIED = 3;

const mercY = (lat: number, n: number) => (0.5 - Math.asinh(Math.tan(lat)) / TAU) * n;
const inside = (r: TileRect, x: number, y: number) => x > r.x0 + RIM && x < r.x1 - RIM && y > r.y0 + RIM && y < r.y1 - RIM;

/** the level whose texel is a pixel's or finer at a place seen: the finest the ground's material reads there (trace.wgsl earthImageryAniso) */
export const wantedLevel = (p: SeenGround, pixAngle: number) =>
  Math.ceil(Math.log2((TAU * R * Math.cos(p.lat)) / (TILE * Math.max(p.far * pixAngle, 0.1))));

/**
 * Where the two windows go; null: nothing far to sharpen. `was`: where they stand. `near(z)`: the window that level has round the camera;
 * `top`: the finest level the photographs' source has at a place [rad], 0 without one; `zMax`: the finest allowed.
 */
export function photoPlace(
  aim: PhotoAim,
  pixAngle: number,
  was: PhotoPlace | null,
  near: (z: number) => TileRect | null,
  top: (lat: number, lon: number) => number,
  zMax = Z_MAX,
): PhotoPlace | null {
  // (the places that want finer than they have: on z 18's tiles, unwrapped round the first, the level each wants and the one it has already —
  // the camera's windows', else z 14)
  const N = 2 ** Z_MAX;
  const pts: { x: number; y: number; z: number; has: number }[] = [];
  let x0 = Number.NaN;
  for (const p of aim.seen) {
    const z = Math.min(wantedLevel(p, pixAngle), top(p.lat, p.lon), zMax);
    if (z < Z_MIN) continue;
    let x = (p.lon / TAU + 0.5) * N;
    if (Number.isNaN(x0)) x0 = x;
    x -= Math.round((x - x0) / N) * N;
    const y = mercY(p.lat, N);
    let has = z;
    for (; has >= Z_MIN; has--) {
      const w = near(has),
        s = 2 ** (Z_MAX - has),
        n = 2 ** has;
      if (!w) continue;
      let u = x / s;
      u -= Math.round((u - (w.x0 + w.x1) / 2) / n) * n;
      if (inside(w, u, y / s)) break;
    }
    if (has < z) pts.push({ x, y, z, has });
  }
  /** what a place is worth: each place seen counts the levels it gains */
  const worth = (q: PhotoPlace) => {
    const s = 2 ** (Z_MAX - q.z);
    let w = 0,
      held = 0;
    for (const p of pts) {
      const to = inside(q.fine, p.x / s, p.y / s) ? q.z : q.wide && inside(q.wide, p.x / s / 2, p.y / s / 2) ? q.z - 1 : 0;
      const gain = Math.min(p.z, to) - p.has;
      if (gain > 0) (w += gain), held++;
    }
    return { w, held };
  };
  const at = (z: number, x: number, y: number): PhotoPlace => {
    const rect = (k: number): TileRect => {
      const s = 2 ** (Z_MAX - k),
        n = 2 ** k;
      const a = Math.round(x / s - AIM_SPAN / 2),
        b = Math.min(Math.max(Math.round(y / s - AIM_SPAN / 2), 0), n - AIM_SPAN);
      return { x0: a, y0: b, x1: a + AIM_SPAN, y1: b + AIM_SPAN };
    };
    return { z, fine: rect(z), wide: z > Z_MIN ? rect(z - 1) : null };
  };
  let best: PhotoPlace | null = null,
    most = { w: 0, held: 0 };
  for (const z of new Set(pts.map((p) => p.z)))
    for (let i = 0; i < pts.length; i += TRIED) {
      const q = at(z, pts[i]!.x, pts[i]!.y),
        v = worth(q);
      if (v.w > most.w) (best = q), (most = v);
    }
  if (was) {
    const v = worth(was);
    if (v.held >= STAYS * aim.all && most.w <= BETTER * v.w + 2) return was;
  }
  return best && most.held >= COMES * aim.all ? best : null;
}

/** whether two readings say the same place: the windows move only when two in a row do — a sweep across the land asks for nothing */
export function samePlace(a: PhotoPlace | null, b: PhotoPlace | null): boolean {
  if (!a || !b) return a === b;
  return a.z === b.z && Math.abs(a.fine.x0 - b.fine.x0) <= 2 && Math.abs(a.fine.y0 - b.fine.y0) <= 2;
}

/** the tiles of a window that the image shows, a tile round each place seen (« x/y », unwrapped as the window): the others are not asked for */
export function tilesSeen(aim: PhotoAim, z: number, w: TileRect): Set<string> {
  const n = 2 ** z,
    out = new Set<string>();
  for (const p of aim.seen) {
    let x = (p.lon / TAU + 0.5) * n;
    x -= Math.round((x - (w.x0 + w.x1) / 2) / n) * n;
    const i = Math.floor(x),
      j = Math.floor(mercY(p.lat, n));
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++) if (a >= w.x0 && a < w.x1 && b >= w.y0 && b < w.y1) out.add(`${a}/${b}`);
  }
  return out;
}

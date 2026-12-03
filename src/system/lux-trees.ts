// PLAN-LUXEMBOURG-AAA LU-4 — packing ACT Luxembourg LiDAR 2024 individual trees into z 15 KFC1 forest cells
// (forest-cells.ts, consumed directly by J8-8b/J9 without any extra GPU pass or buffer).
import { CELL_Z, cellBounds } from "./building-cells";
import { forestCellOf } from "./forest";
import { encodeForestCell, ForestCellFlag, forestWord, forestWords, readForestHeader, readForestWord } from "./forest-cells";
import { forestWindows } from "./forest-prep";

export interface LuxTreeRecord {
  lat: number;
  lon: number;
  /** tree height above ground [m] */
  height: number;
  /** crown diameter [m] (optional) */
  crown?: number;
  /** classified species group from ACT summer+winter orthos */
  kind?: "broadleaf" | "conifer" | "shrub";
}

const D = Math.PI / 180;

/** Web Mercator z 15 cell coordinates for a WGS84 point [°]. */
export function luxCellOf(lat: number, lon: number, z = CELL_Z): [number, number] {
  const n = 2 ** z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * n);
  return [x, y];
}

/** Streaming per-cell accumulator for KFC1 forest cells (avoids keeping millions of raw tree objects in RAM). */
export class LuxForestCellAccumulator {
  readonly windows: ReturnType<typeof forestWindows>;
  readonly lon0: number;
  readonly words: Uint16Array;
  readonly heights: Float32Array;
  /** (LU-V V1) the grid's cells holding only a measured crown's reach, not a tree of their own — a tree found there replaces it */
  readonly underCrown: Uint8Array;
  count = 0;
  /** the cells filled under crowns */
  filled = 0;

  constructor(
    readonly x: number,
    readonly y: number,
  ) {
    this.windows = forestWindows(x, y);
    const b = cellBounds(x, y, CELL_Z);
    this.lon0 = (b.west + b.east) / 2;
    const total = this.windows.reduce((s, w) => s + w.w * w.h, 0);
    this.words = new Uint16Array(total);
    this.heights = new Float32Array(total);
    this.underCrown = new Uint8Array(total);
  }

  /**
   * A LiDAR tree: the tallest in its 7 m grid cell wins it. (LU-V V1, 3 Dec 2026) With its measured crown's radius `crown` [m]
   * (the ACT's `crown_mean`), the grid's empty cells whose centre stands under its crown hold a tree too, 0.78–0.94 of its
   * height — as many cells as the crown covers (a 6 m crown ~2.3 cells of 7 m): the forest draws one tree a cell, its crown
   * at most half a cell wide (forest.ts forestTree), and the survey finds one tree a crown — a beech's crown 12 m across left five
   * of its six cells bare, trees as lollipops on open ground where the photographs show a closed canopy. A cell under a crown
   * is never taken from a tree found in it.
   */
  add(lat: number, lon: number, height: number, kind?: LuxTreeRecord["kind"], crown?: number): void {
    if (!Number.isFinite(height) || height < 1.5) return;
    this.count++;
    const cls = kind === "shrub" || height < 4 ? 20 : 10;
    let base = 0;
    for (const w of this.windows) {
      const [gx, gy] = forestCellOf(lat, lon, w.columns, this.lon0);
      const ix = Math.floor(gx) - w.gi0;
      const iy = Math.floor(gy) - w.gj0;
      if (ix >= 0 && ix < w.w && iy >= 0 && iy < w.h) {
        const idx = base + iy * w.w + ix;
        if (height > this.heights[idx]! || this.underCrown[idx]) {
          if (this.underCrown[idx]) this.filled--;
          this.underCrown[idx] = 0;
          this.heights[idx] = height;
          // WorldCover class 10 = tree cover (20 = shrubland); tallest tree in the 7 m grid cell wins
          this.words[idx] = forestWord(cls, height);
        }
        break;
      }
      base += w.w * w.h;
    }
    if (cls === 10) this.crownOnly(lat, lon, height, crown);
  }

  /** the empty cells of this cell's grid under a tree's measured crown (the tree here or in a neighbouring cell: a crown across
   *  a z 15 cell's edge fills both sides — no seam) */
  crownOnly(lat: number, lon: number, height: number, crown?: number): void {
    if (!Number.isFinite(crown) || !(crown! > 0) || !(height >= 4)) return;
    let base = 0;
    for (const w of this.windows) {
      const [gx, gy] = forestCellOf(lat, lon, w.columns, this.lon0);
      // (its reach in the grid's units)
      const unit = ((2 * Math.PI * 6378137) / w.columns) * Math.cos((lat * Math.PI) / 180);
      const reach = crown! / unit;
      if (reach > 0.5) {
        const k = Math.ceil(reach) + 1;
        const ix = Math.floor(gx) - w.gi0,
          iy = Math.floor(gy) - w.gj0;
        for (let dy = -k; dy <= k; dy++)
          for (let dx = -k; dx <= k; dx++) {
            const jx = ix + dx,
              jy = iy + dy;
            if ((!dx && !dy) || jx < 0 || jy < 0 || jx >= w.w || jy >= w.h) continue;
            if (Math.hypot(jx + w.gi0 + 0.5 - gx, jy + w.gj0 + 0.5 - gy) > reach) continue;
            const j = base + jy * w.w + jx;
            if (this.heights[j]! > 0 && !this.underCrown[j]) continue;
            // (its own height: a hash of the cell, the crown's 0.78–0.94)
            const s = Math.imul((jx + w.gi0) ^ Math.imul(jy + w.gj0, 0x9e3779b1), 0x85ebca6b) >>> 0;
            const h = height * (0.78 + 0.16 * ((s >>> 8) / 16777216));
            if (h <= this.heights[j]!) continue;
            if (!this.underCrown[j]) this.filled++;
            this.underCrown[j] = 1;
            this.heights[j] = h;
            this.words[j] = forestWord(10, h);
          }
      }
      base += w.w * w.h;
    }
  }

  encode(generation = 20241223): ArrayBuffer {
    return encodeForestCell(
      { z: CELL_Z, flags: ForestCellFlag.Canopy, x: this.x, y: this.y, generation, windows: this.windows },
      this.words,
    );
  }
}

/** Encode a list of real LiDAR 2024 trees belonging to cell (x, y) into a standard KFC1 buffer. */
export function buildLuxForestCell(x: number, y: number, trees: readonly LuxTreeRecord[], generation = 20241223): ArrayBuffer {
  const acc = new LuxForestCellAccumulator(x, y);
  for (const t of trees) acc.add(t.lat, t.lon, t.height, t.kind, t.crown);
  return acc.encode(generation);
}

/** (LU-V V5) a KFC1 cell's trees read back: the tallest tree's top over the ground [m] in the forest grid's cell holding a
 *  place, NaN where none stands (or the place is not this cell's) — the towers' test against a courtyard's crown
 *  (lux-buildings.ts luxTowersFromMns) */
export function luxTreeTops(buf: ArrayBuffer): (lat: number, lon: number) => number {
  const h = readForestHeader(buf);
  if (!h) return () => Number.NaN;
  const words = forestWords(buf, h);
  const b = cellBounds(h.x, h.y, CELL_Z);
  const lon0 = (b.west + b.east) / 2;
  return (lat, lon) => {
    for (let k = 0; k < h.windows.length; k++) {
      const w = h.windows[k]!;
      const [gx, gy] = forestCellOf(lat, lon, w.columns, lon0);
      const ix = Math.floor(gx) - w.gi0,
        iy = Math.floor(gy) - w.gj0;
      if (ix >= 0 && ix < w.w && iy >= 0 && iy < w.h) {
        const word = words[k]![iy * w.w + ix]!;
        return word ? readForestWord(word).canopy : Number.NaN;
      }
    }
    return Number.NaN;
  };
}

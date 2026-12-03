// PLAN-LUXEMBOURG-AAA LU-4 — packing ACT Luxembourg LiDAR 2024 individual trees into z 15 KFC1 forest cells
// (forest-cells.ts, consumed directly by J8-8b/J9 without any extra GPU pass or buffer).
import { CELL_Z, cellBounds } from "./building-cells";
import { forestCellOf } from "./forest";
import { encodeForestCell, ForestCellFlag, forestWord } from "./forest-cells";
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
  count = 0;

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
  }

  add(lat: number, lon: number, height: number, kind?: LuxTreeRecord["kind"]): void {
    if (!Number.isFinite(height) || height < 1.5) return;
    this.count++;
    let base = 0;
    for (const w of this.windows) {
      const [gx, gy] = forestCellOf(lat, lon, w.columns, this.lon0);
      const ix = Math.floor(gx) - w.gi0;
      const iy = Math.floor(gy) - w.gj0;
      if (ix >= 0 && ix < w.w && iy >= 0 && iy < w.h) {
        const idx = base + iy * w.w + ix;
        if (height > this.heights[idx]!) {
          this.heights[idx] = height;
          // WorldCover class 10 = tree cover (20 = shrubland); tallest tree in the 7 m grid cell wins
          const cls = kind === "shrub" || height < 4 ? 20 : 10;
          this.words[idx] = forestWord(cls, height);
        }
        break;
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
  for (const t of trees) acc.add(t.lat, t.lon, t.height, t.kind);
  return acc.encode(generation);
}

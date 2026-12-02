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

/** Encode a list of real LiDAR 2024 trees belonging to cell (x, y) into a standard KFC1 buffer. */
export function buildLuxForestCell(x: number, y: number, trees: readonly LuxTreeRecord[], generation = 20241223): ArrayBuffer {
  const windows = forestWindows(x, y);
  const b = cellBounds(x, y, CELL_Z);
  const lon0 = (b.west + b.east) / 2;
  const total = windows.reduce((s, w) => s + w.w * w.h, 0);
  const words = new Uint16Array(total);
  const heights = new Float32Array(total);

  for (const t of trees) {
    if (!Number.isFinite(t.height) || t.height < 1.5) continue;
    let base = 0;
    for (const w of windows) {
      const [gx, gy] = forestCellOf(t.lat, t.lon, w.columns, lon0);
      const ix = Math.floor(gx) - w.gi0;
      const iy = Math.floor(gy) - w.gj0;
      if (ix >= 0 && ix < w.w && iy >= 0 && iy < w.h) {
        const idx = base + iy * w.w + ix;
        if (t.height > heights[idx]!) {
          heights[idx] = t.height;
          // WorldCover class 10 = tree cover (20 = shrubland); tallest tree in the 7 m grid cell wins
          const cls = t.kind === "shrub" || t.height < 4 ? 20 : 10;
          words[idx] = forestWord(cls, t.height);
        }
        break;
      }
      base += w.w * w.h;
    }
  }
  return encodeForestCell({ z: CELL_Z, flags: ForestCellFlag.Canopy, x, y, generation, windows }, words);
}

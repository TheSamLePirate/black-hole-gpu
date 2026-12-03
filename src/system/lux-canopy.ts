// ACT Luxembourg LiDAR 2024 canopy (MNS - MNT via COG range reads) + quantized-mesh ground (PLAN-LUXEMBOURG-AAA LU-3).
// Implements SurveyLand so scenery-worker.ts grows Luxembourg's forests on their real 2024 canopy and measures roofs,
// sharing codeCanopy and the crop-rejection heuristic with France's IgnLand.

import { luxCanopyTile } from "./cog";
import { blocksWithin, blockOf, CANOPY_NEAR, CANOPY_ROUGH, CANOPY_SURE, CANOPY_Z, codeCanopy, type SurveyLand } from "./ign-canopy";
import { LuxGround } from "./national";

const STEP = 0.2;
const NODATA = 255;
const R = 6378137;
const D = Math.PI / 180;
const NEAR_EX = [1, -1, 0, 0, 1, 1, -1, -1];
const NEAR_NY = [0, 0, 1, -1, 1, -1, 1, -1];
const INFLIGHT = 3;

export class LuxLand extends LuxGround implements SurveyLand {
  private canopyBlocks = new Map<string, { n: number; v: Uint8Array } | null>();
  private lastX = Number.NaN;
  private lastY = Number.NaN;
  private lastBlock: { n: number; v: Uint8Array } | null | undefined;

  constructor(
    fetchBytes: (url: string) => Promise<ArrayBuffer>,
    private sampleCanopy: (z: number, x: number, y: number, n: number, ifdIdx: number) => Promise<Float32Array | null> = luxCanopyTile,
  ) {
    super(fetchBytes);
  }

  override async prepare(lat: number, lon: number, reach: number, o: { ground?: boolean } = {}) {
    const keys = blocksWithin(lat, lon, reach);
    let next = 0;
    const canopyRun = async () => {
      while (next < keys.length) {
        const { x, y, d } = keys[next++]!;
        // z 14 block is ~1.58 km: 128² = ~12.3 m/px -> IFD 4 (8 m/px, 1 km COG tiles); 64² = ~24.7 m/px -> IFD 5 (16 m/px, 2 km tiles).
        // Matches pixel Nyquist resolution while cutting COG Range fetches 10–16× (full 10 km scenery in ~4 s instead of > 90 s).
        const near = d <= CANOPY_NEAR;
        const n = near ? 128 : 64;
        const ifdIdx = near ? 4 : 5;
        try {
          this.requests++;
          const mnh = await this.sampleCanopy(CANOPY_Z, x, y, n, ifdIdx);
          this.canopyBlocks.set(`${x}/${y}`, mnh && { n, v: codeCanopy(mnh) });
          this.lastX = Number.NaN;
        } catch (e) {
          if (this.errors.length < 4) this.errors.push(String(e).slice(0, 220));
          this.canopyBlocks.set(`${x}/${y}`, null);
        }
      }
    };
    const tasks: Promise<void>[] = Array.from({ length: INFLIGHT }, canopyRun);
    if (o.ground !== false) tasks.push(super.prepare(lat, lon, reach));
    await Promise.all(tasks);
  }

  hasCanopy(lat: number, lon: number): boolean {
    const b = blockOf(lat, lon, 1);
    return !!this.canopyBlocks.get(`${b.x}/${b.y}`);
  }

  canopy(lat: number, lon: number): number {
    const t = 2 ** CANOPY_Z;
    return this.canopyAt(((lon + 180) / 360) * t, ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * t);
  }

  private canopyAt(fx: number, fy: number): number {
    const x = Math.floor(fx),
      y = Math.floor(fy);
    if (x !== this.lastX || y !== this.lastY) {
      this.lastX = x;
      this.lastY = y;
      this.lastBlock = this.canopyBlocks.get(`${x}/${y}`);
    }
    const c = this.lastBlock;
    if (!c) return Number.NaN;
    const n = c.n,
      i = Math.max(0, Math.min(n - 1, Math.floor((fx - x) * n))),
      j = Math.max(0, Math.min(n - 1, Math.floor((fy - y) * n)));
    const code = c.v[j * n + i]!;
    return code === NODATA ? Number.NaN : code * STEP;
  }

  canopyNear(lat: number, lon: number, r: number): number {
    const t = 2 ** CANOPY_Z;
    const fx0 = ((lon + 180) / 360) * t,
      fy0 = ((1 - Math.asinh(Math.tan(lat * D)) / Math.PI) / 2) * t;
    const h0 = this.canopyAt(fx0, fy0);
    if (!Number.isFinite(h0)) return h0;
    const sx = (r / (R * Math.cos(lat * D))) * (t / (2 * Math.PI)),
      sy = sx;
    let top = h0,
      low = h0;
    for (let a = 0; a < 8; a++) {
      const s = a < 4 ? 1 : Math.SQRT1_2;
      const h = this.canopyAt(fx0 + NEAR_EX[a]! * s * sx, fy0 - NEAR_NY[a]! * s * sy);
      if (h > top) top = h;
      if (h < low) low = h;
    }
    return top < CANOPY_SURE && top - low < CANOPY_ROUGH ? 0 : top;
  }
}

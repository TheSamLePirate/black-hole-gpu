// Where the zoom grid goes (terrain-zoom.ts): the ground as it stands in the image. A few rows of the ground's own pass — its distances —
// are read back while the field is narrow, and the grid laid where the coarse ground fills the most of them: a ridge behind another, a
// summit off the middle, whatever is seen. (Rays down the middle of the view, its first version, missed Everest behind Nuptse.)

import type { Vec3 } from "../math/vec3";
import { cartToGeodetic, WGS84_A, WGS84_F } from "./ellipsoid";
import { TERRAIN_CACHE_N, TERRAIN_CACHE_ROUNDS, type TerrainWindow } from "./terrain-cache-layout";

/** the rows read, and the places taken along each */
export const SIGHT_ROWS = 9;
export const SIGHT_COLS = 24;
/** the least time between two readings [ms] */
export const SIGHT_MS = 200;

export interface SeenGround {
  lon: number;
  lat: number;
  /** from the eye [m] */
  far: number;
}
/** The view a reading was taken with, on the Earth's axes: the eye [m], the axes, the half-field's tangents. */
export interface SightView {
  eye: Vec3;
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
  tanX: number;
  tanY: number;
}

/** the geodetic place `far` metres from the eye along the image's point (x, y) [−1 … 1, up] */
export function seenAt(v: SightView, x: number, y: number, far: number): SeenGround {
  const d = [0, 1, 2].map((k) => v.fwd[k]! + x * v.tanX * v.right[k]! + y * v.tanY * v.up[k]!) as Vec3;
  const s = far / Math.hypot(...d);
  const g = cartToGeodetic(WGS84_A, WGS84_F, [v.eye[0] + d[0] * s, v.eye[1] + d[1] * s, v.eye[2] + d[2] * s]);
  return { lon: g.lon, lat: g.lat, far };
}

/** the share of the image its coarse ground must fill for the grid to come, and to stay */
export const SIGHT_COMES = 0.02;
export const SIGHT_STAYS = 0.005;
/** another place must show so many times more of it than the grid's own for it to move */
const SIGHT_BETTER = 1.25;

/**
 * Where the grid of `level` goes for the coarse ground `seen`, of `all` places looked at: the middle of the window that holds the most of it
 * in its settled part (`half` nodes each side), the one it has kept while it holds nearly as much. Null: too little of it.
 */
export function gridFor(
  seen: readonly SeenGround[],
  all: number,
  now: TerrainWindow | null,
  level: number,
  half: number,
): SeenGround | null {
  const round = TERRAIN_CACHE_ROUNDS[level]!;
  const per = round / (2 * Math.PI);
  if (!seen.length) return null;
  const turn = (x: number) => x - Math.round(x / round) * round;
  const lon0 = seen[0]!.lon * per;
  const x = seen.map((p) => turn(p.lon * per - lon0)),
    y = seen.map((p) => p.lat * per);
  const held = (cx: number, cy: number) => {
    let n = 0;
    for (let k = 0; k < x.length; k++) if (Math.abs(x[k]! - cx) < half && Math.abs(y[k]! - cy) < half) n++;
    return n;
  };
  const mid = (TERRAIN_CACHE_N - 1) / 2;
  const own = now ? { x: turn(now.i + mid - lon0), y: now.j + mid } : null;
  const kept = own ? held(own.x, own.y) : 0;
  let best = 0,
    at = -1;
  for (let k = 0; k < x.length; k++) {
    const n = held(x[k]!, y[k]!);
    if (n > best) (best = n), (at = k);
  }
  const far = (cx: number, cy: number) => {
    const d = seen.filter((_, k) => Math.abs(x[k]! - cx) < half && Math.abs(y[k]! - cy) < half).map((p) => p.far);
    return d.sort((a, b) => a - b)[d.length >> 1] ?? 0;
  };
  // (its middle half a node in: the window placed from it is the one it has)
  if (own && kept >= SIGHT_STAYS * all && best <= SIGHT_BETTER * kept + 2)
    return { lon: (own.x + lon0 + 0.5) / per, lat: (own.y + 0.5) / per, far: far(own.x, own.y) };
  if (best < SIGHT_COMES * all) return null;
  // (the middle of what that window holds: as much ground on every side)
  const inside = x.map((_, k) => k).filter((k) => Math.abs(x[k]! - x[at]!) < half && Math.abs(y[k]! - y[at]!) < half);
  const middle = (v: number[]) => (Math.min(...inside.map((k) => v[k]!)) + Math.max(...inside.map((k) => v[k]!))) / 2;
  const [cx, cy] = [middle(x), middle(y)];
  const centre = held(cx, cy) >= best ? { x: cx, y: cy } : { x: x[at]!, y: y[at]! };
  return { lon: (centre.x + lon0) / per, lat: centre.y / per, far: far(centre.x, centre.y) };
}

/** The reading: some rows of the ground's distances (terrain-raster.ts: r, metres, 0 none), a few images late. */
export class ZoomSight {
  private buffer: GPUBuffer | null = null;
  private busy = false;
  private at = Number.NEGATIVE_INFINITY;
  /** the last read: the ground seen, of how many places */
  seen: SeenGround[] = [];
  all = 0;
  reads = 0;
  constructor(private device: GPUDevice) {}

  /** In the frame's commands, after the ground's pass: the copy, when one is due, read once the frame is done. */
  copy(enc: GPUCommandEncoder, distance: GPUTexture, view: SightView, now: number): void {
    if (this.busy || (now - this.at < SIGHT_MS && now >= this.at)) return;
    this.at = now;
    const { width: W, height: H } = distance;
    const row = Math.ceil((W * 16) / 256) * 256;
    if (this.buffer?.size !== row * SIGHT_ROWS) {
      this.buffer?.destroy();
      this.buffer = this.device.createBuffer({
        label: "zoom sight",
        size: row * SIGHT_ROWS,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
    }
    const b = this.buffer;
    const ys = Array.from({ length: SIGHT_ROWS }, (_, k) => Math.floor(((k + 0.5) / SIGHT_ROWS) * H));
    ys.forEach((y, k) =>
      enc.copyTextureToBuffer({ texture: distance, origin: [0, y] }, { buffer: b, offset: k * row, bytesPerRow: row }, [W, 1]),
    );
    this.busy = true;
    // (asked for after this frame's commands are submitted, as the light meter's: a promise's turn comes after them)
    void this.device.queue
      .onSubmittedWorkDone()
      .then(() => b.mapAsync(GPUMapMode.READ))
      .then(
        () => {
          const f = new Float32Array(b.getMappedRange());
          const seen: SeenGround[] = [];
          for (let k = 0; k < SIGHT_ROWS; k++)
            for (let c = 0; c < SIGHT_COLS; c++) {
              const x = Math.floor(((c + 0.5) / SIGHT_COLS) * W);
              const far = f[(k * row) / 4 + 4 * x]!;
              if (far > 0 && far < 1e6) seen.push(seenAt(view, (2 * (x + 0.5)) / W - 1, 1 - (2 * (ys[k]! + 0.5)) / H, far));
            }
          b.unmap();
          this.seen = seen;
          this.all = SIGHT_ROWS * SIGHT_COLS;
          this.reads++;
          this.busy = false;
        },
        () => {
          // (given back while it was read, or the device lost: none)
          this.busy = false;
        },
      );
  }
  free() {
    this.buffer?.destroy();
    this.buffer = null;
    this.seen = [];
    this.at = Number.NEGATIVE_INFINITY;
  }
}

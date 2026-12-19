// PLAN-CLOTURES-PISCINES-AAA CP5 — the walls', fences' and hedges' solids (barriers.ts barrierMesh / gateMesh `solids`, carried in the
// scenery's reply: scenery-data.ts SceneryReply.barrierSolids) in a grid of GRID_M squares, for the walker's capsule
// (scenery-contact.ts at), the drone's colliders (solidsNear → drone/world-colliders.ts) and the collision wireframe. The same pieces
// the picture is drawn from: a piece's axis, its lower foot, its lower top — never a block the eye does not see. Pure.

import { BARRIER_SOLID_STRIDE } from "./barriers";

/** the grid's square [m] */
const GRID_M = 8;
const key = (ix: number, iy: number) => (ix + 32768) * 65536 + (iy + 32768);

export interface BarrierPiece {
  /** its axis's ends (frame metres) */
  a: [number, number];
  b: [number, number];
  bottom: number;
  top: number;
  half: number;
  /** its box's corners round its axis (anticlockwise or clockwise — a closed ring) */
  corners: [number, number][];
}

export class BarrierSolids {
  private cells = new Map<number, number[]>();
  private stamp: Uint32Array;
  private visit = 0;
  readonly count: number;
  constructor(readonly v: Float32Array) {
    this.count = Math.floor(v.length / BARRIER_SOLID_STRIDE);
    this.stamp = new Uint32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const o = i * BARRIER_SOLID_STRIDE,
        h = v[o + 6]!;
      const x0 = Math.floor((Math.min(v[o]!, v[o + 2]!) - h) / GRID_M),
        x1 = Math.floor((Math.max(v[o]!, v[o + 2]!) + h) / GRID_M),
        y0 = Math.floor((Math.min(v[o + 1]!, v[o + 3]!) - h) / GRID_M),
        y1 = Math.floor((Math.max(v[o + 1]!, v[o + 3]!) + h) / GRID_M);
      for (let ix = x0; ix <= x1; ix++)
        for (let iy = y0; iy <= y1; iy++) {
          const k = key(ix, iy);
          const c = this.cells.get(k);
          if (c) c.push(i);
          else this.cells.set(k, [i]);
        }
    }
  }
  /** the pieces' indices whose square meets the disc of `r` round (x, y), each once */
  private indices(x: number, y: number, r: number): number[] {
    const out: number[] = [];
    if (++this.visit === 0xffffffff) {
      this.stamp.fill(0);
      this.visit = 1;
    }
    for (let ix = Math.floor((x - r) / GRID_M); ix <= Math.floor((x + r) / GRID_M); ix++)
      for (let iy = Math.floor((y - r) / GRID_M); iy <= Math.floor((y + r) / GRID_M); iy++)
        for (const i of this.cells.get(key(ix, iy)) ?? []) {
          if (this.stamp[i] === this.visit) continue;
          this.stamp[i] = this.visit;
          out.push(i);
        }
    return out;
  }
  piece(i: number): BarrierPiece {
    const v = this.v,
      o = i * BARRIER_SOLID_STRIDE;
    const a: [number, number] = [v[o]!, v[o + 1]!],
      b: [number, number] = [v[o + 2]!, v[o + 3]!],
      half = v[o + 6]!;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / L) * half,
      ny = ((b[0] - a[0]) / L) * half;
    return {
      a,
      b,
      bottom: v[o + 4]!,
      top: v[o + 5]!,
      half,
      corners: [
        [a[0] + nx, a[1] + ny],
        [b[0] + nx, b[1] + ny],
        [b[0] - nx, b[1] - ny],
        [a[0] - nx, a[1] - ny],
      ],
    };
  }
  /** the pieces within `r` [m] of (x, y) — their box, not only their axis */
  near(x: number, y: number, r: number): BarrierPiece[] {
    const out: BarrierPiece[] = [];
    for (const i of this.indices(x, y, r + 1))
      if (this.distance(i, x, y) <= r + this.v[i * BARRIER_SOLID_STRIDE + 6]!) out.push(this.piece(i));
    return out;
  }
  /** the distance [m] from (x, y) to a piece's axis */
  private distance(i: number, x: number, y: number) {
    const v = this.v,
      o = i * BARRIER_SOLID_STRIDE;
    const ax = v[o]!,
      ay = v[o + 1]!,
      dx = v[o + 2]! - ax,
      dy = v[o + 3]! - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(ax + t * dx - x, ay + t * dy - y);
  }
  /**
   * A capsule of `radius` and `height` standing at p (frame metres, its feet): blocked by a piece it overlaps (its box grown by the
   * radius, its height span met), or supported by one whose top is within a `step` over its feet and 2 m under them (a low wall walked
   * over). As scenery-contact.ts atScene's buildings.
   */
  at(p: readonly number[], radius: number, height: number, step: number): { blocked: boolean; support: number } {
    let blocked = false,
      support = -Infinity;
    for (const i of this.indices(p[0]!, p[1]!, radius + 1)) {
      const o = i * BARRIER_SOLID_STRIDE,
        v = this.v;
      if (this.distance(i, p[0]!, p[1]!) > radius + v[o + 6]!) continue;
      const bottom = v[o + 4]!,
        top = v[o + 5]!;
      if (top <= p[2]! + step && top >= p[2]! - 2) support = Math.max(support, top - p[2]!);
      else if (bottom < p[2]! + height - 0.02 && top > p[2]! + 0.02) {
        blocked = true;
        break;
      }
    }
    return { blocked, support };
  }
}

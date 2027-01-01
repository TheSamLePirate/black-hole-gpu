// The ground as the raster draws it, read on the page (Sam, 1 Jan 2027: « les buildings qui flottent si ils ont été placés avant le raffinage
// du relief ? » — docs/PROBLEMES-A-REGLER.md). Far off, the ground is a grid of nodes 38 m, 153 m, 611 m apart, flat triangles between them
// (terrain-cache-layout.ts, terrain-raster.ts): what stands on it there stands on those triangles, not on the survey they were cut from. The
// grids' nodes are fixed in the world: the same place, the same height, whatever the window — but along a window's edge, where a grid slides
// onto the next coarser one's triangles (terrain-raster.ts levelHeight). For what is drawn standing on it, never for what touches the ground:
// the gear's and the walker's ground is the survey's (heightOverGround).

import { TERRAIN_CACHE_N, TERRAIN_CACHE_ROUNDS, type TerrainWindow } from "./terrain-cache-layout";

const DEG = Math.PI / 180;
const LAST = TERRAIN_CACHE_N - 1;
/** along a grid's edge, its nodes on the coarser one's triangles: wholly over the first ones, none past the second (terrain-raster.ts
 *  MORPH_FULL, MORPH_BAND; a grid with another rim says it: DrawnGrid.rim) */
export const DRAWN_RIM: readonly [number, number] = [8, 16];

/** a grid drawn now: its level, its window, its rim if another than the rings' */
export interface DrawnGrid {
  level: number;
  window: TerrainWindow;
  rim?: readonly [number, number];
}
/** a node's height [m over the ellipsoid]: its latitude and longitude [rad], its grid's step [m] */
export type NodeHeight = (lat: number, lon: number, step: number) => number;

/** a level's nodes a radian, and their step [m] on the equator */
const PER = TERRAIN_CACHE_ROUNDS.map((r) => r / (2 * Math.PI));
export const NODE_STEP_M = TERRAIN_CACHE_ROUNDS.map((r) => (2 * Math.PI * 6378137) / r);

/** how far a node [the lattice's] stands within a grid's window from its nearest edge [nodes], < 0 outside */
function inside(g: DrawnGrid, i: number, j: number): number {
  const round = TERRAIN_CACHE_ROUNDS[g.level]!;
  let x = i - g.window.i;
  x -= Math.round((x - LAST / 2) / round) * round;
  const y = j - g.window.j;
  return Math.min(x, y, LAST - x, LAST - y);
}

/** the grid that draws a place [rad], `grids` the finest first, from the `from`th on: its index; −1: none of them */
export function drawnGrid(grids: readonly DrawnGrid[], lat: number, lon: number, from = 0): number {
  for (let k = from; k < grids.length; k++) {
    const g = grids[k]!;
    if (inside(g, lon * PER[g.level]!, lat * PER[g.level]!) >= (g.rim ?? DRAWN_RIM)[0]) return k;
  }
  return -1;
}
/** whether a place is drawn by a grid's own nodes alone — off the band that slides onto the coarser one, which moves with the window */
export function steady(g: DrawnGrid, lat: number, lon: number): boolean {
  return inside(g, lon * PER[g.level]!, lat * PER[g.level]!) >= (g.rim ?? DRAWN_RIM)[1] + 1;
}

/**
 * The drawn ground's height at a place [rad] on the `k`th grid: on the flat triangle it falls in, a cell cut from its east corner to its
 * north one (terrain-raster.ts, the mesh's diagonal), its corners slid onto the next coarser grid along the window's edge. `memo` keeps the
 * nodes read, by level and place.
 */
export function drawnHeight(
  grids: readonly DrawnGrid[],
  k: number,
  lat: number,
  lon: number,
  node: NodeHeight,
  memo: Map<number, number>,
): number {
  const g = grids[k]!,
    { level } = g,
    [full, band] = g.rim ?? DRAWN_RIM;
  const per = PER[level]!,
    round = TERRAIN_CACHE_ROUNDS[level]!;
  const x = lon * per,
    y = lat * per;
  const i = Math.floor(x),
    j = Math.floor(y);
  const u = x - i,
    v = y - j;
  const at = (a: number, b: number): number => {
    // (one whole number a node: the longitude round the world, the latitude from the south pole — under 2^53 at every level)
    const key = ((((a % round) + round) % round) * round + (b + round / 2)) * TERRAIN_CACHE_ROUNDS.length + level;
    let h = memo.get(key);
    if (h === undefined) memo.set(key, (h = node(b / per, a / per, NODE_STEP_M[level]!)));
    const e = inside(g, a, b);
    if (e >= band) return h;
    const under = drawnGrid(grids, b / per, a / per, k + 1);
    if (under < 0) return h;
    const w = Math.min(1, (band - e) / (band - full));
    return h + w * (drawnHeight(grids, under, b / per, a / per, node, memo) - h);
  };
  const h10 = at(i + 1, j),
    h01 = at(i, j + 1);
  if (u + v <= 1) {
    const h00 = at(i, j);
    return h00 + u * (h10 - h00) + v * (h01 - h00);
  }
  const h11 = at(i + 1, j + 1);
  return h11 + (1 - u) * (h01 - h11) + (1 - v) * (h10 - h11);
}

/** degrees to the radians the functions above take */
export const rad = (deg: number) => deg * DEG;

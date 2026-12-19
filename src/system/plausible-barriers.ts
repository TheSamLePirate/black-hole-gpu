// PLAN-CLOTURES-PISCINES-AAA CP6 — the walls, fences and hedges OpenStreetMap does not map, made plausible from the cadastre (Sam,
// 19 Dec 2026: « fais les lots suivants »): over France, the DGFiP's plots (Etalab's vector tiles of the PCI, `parcelles` and `batiments`,
// z 16 — openmaptiles.data.gouv.fr, Licence Ouverte 2.0) round the scene; a built plot's boundaries (a plot holding a building, of a
// house's or a block's size) become a hedge, a fence or a wall, the region's habits by the plot's seed — except where a building stands
// on the boundary (a terrace's party walls, a house built on its limit) and where OpenStreetMap maps a barrier already (the mapped one
// kept). Not the truth: what such a street most likely has — the scenery's figures count them apart (`plausibleBarriers`). Pure.

import { classifyRings } from "@mapbox/vector-tile";
import { BarrierMat, type BarrierSpec } from "./barriers";
import { mvtLayer } from "./mvt-layer";

/** the cadastre's tiles: Etalab's (the DINUM's), z 16 (≈ 600 m a tile at 45°) */
export const CADASTRE_Z = 16;
export const cadastreUrl = (x: number, y: number) => `https://openmaptiles.data.gouv.fr/data/cadastre/${CADASTRE_Z}/${x}/${y}.pbf`;
/** the plausible barriers' reach round the scene's centre [m] (at most: the barriers' own reach if shorter) — a garden wall 1.8 m high
 *  under three pixels tall at 500 m in a 1280-pixel 60° view; 8.9 km of them a z 16 tile at Hyères (19 Dec 2026): kept near — 700 m
 *  cost the mini +0.56 ms of raster visibility over OSM's alone (19 Dec 2026, barriers-cp5-cp6), 500 m keeps half the area */
export const PLAUSIBLE_REACH_M = 500;
/** a built plot's area [m²]: a garden's to a block's */
export const PLOT_AREA_MIN = 120;
export const PLOT_AREA_MAX = 6000;

type Point = { x: number; y: number };
export interface CadastreTile {
  extent: number;
  plots: { id: string; area: number; ring: Point[] }[];
  buildings: Point[][];
}

/** a cadastre tile's plots (their outer ring, their id and area — contenance, m²) and buildings' outlines, in the tile's units */
export function cadastreTile(raw: Uint8Array | ArrayBuffer): CadastreTile {
  const out: CadastreTile = { extent: 4096, plots: [], buildings: [] };
  const plots = mvtLayer(raw, "parcelles");
  for (let i = 0; plots && i < plots.length; i++) {
    const f = plots.feature(i);
    if (f.type !== 3) continue;
    out.extent = f.extent;
    const id = String(f.properties.id ?? i),
      area = Number(f.properties.contenance) || 0;
    for (const rings of classifyRings(f.loadGeometry())) out.plots.push({ id, area, ring: rings[0]!.map((p) => ({ x: p.x, y: p.y })) });
  }
  const bld = mvtLayer(raw, "batiments");
  for (let i = 0; bld && i < bld.length; i++) {
    const f = bld.feature(i);
    if (f.type !== 3) continue;
    out.extent = f.extent;
    for (const rings of classifyRings(f.loadGeometry())) out.buildings.push(rings[0]!.map((p) => ({ x: p.x, y: p.y })));
  }
  return out;
}

/** the region's habits: a share of each kind of boundary, by where the plot is */
type Style = { w: number; spec: BarrierSpec }[];
const wall = (h: number, mat = BarrierMat.Render): BarrierSpec => ({ kind: "wall", mat, height: h, thickness: 0.2, open: false });
const hedge = (h: number): BarrierSpec => ({ kind: "hedge", mat: BarrierMat.Hedge, height: h, thickness: 0.9, open: false });
const fence = (h: number, mat: BarrierMat, open = true): BarrierSpec => ({
  kind: "fence",
  mat,
  height: h,
  thickness: open ? 0 : 0.06,
  open,
});
const SOUTH: Style = [
  { w: 0.45, spec: wall(1.6) },
  { w: 0.15, spec: wall(1.0) },
  { w: 0.2, spec: fence(1.5, BarrierMat.ChainLink) },
  { w: 0.15, spec: hedge(1.8) },
  { w: 0.05, spec: fence(1.8, BarrierMat.Panel, false) },
];
const WEST: Style = [
  { w: 0.45, spec: hedge(1.6) },
  { w: 0.25, spec: fence(1.2, BarrierMat.ChainLink) },
  { w: 0.15, spec: wall(1.2, BarrierMat.Stone) },
  { w: 0.15, spec: fence(1.4, BarrierMat.Wood) },
];
const NORTH: Style = [
  { w: 0.3, spec: hedge(1.6) },
  { w: 0.3, spec: fence(1.5, BarrierMat.ChainLink) },
  { w: 0.2, spec: wall(1.6) },
  { w: 0.1, spec: fence(1.5, BarrierMat.Wood) },
  { w: 0.1, spec: fence(1.8, BarrierMat.Panel, false) },
];
/** the region's habits at a place [°]: the Mediterranean's walls, the west's hedges, the rest's mix */
export function styleAt(lat: number, lon: number): "south" | "west" | "north" {
  if (lat < 43.75 || (lat < 44.7 && lon > 2.5)) return "south";
  if (lon < 0.5 && lat > 46) return "west";
  return "north";
}
const STYLES = { south: SOUTH, west: WEST, north: NORTH };

/** a string's seed in [0, 1) (FNV-1a) */
export function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}
export function pickStyle(style: "south" | "west" | "north", seed: number): BarrierSpec {
  const list = STYLES[style];
  let acc = 0;
  for (const s of list) {
    acc += s.w;
    if (seed < acc) return s.spec;
  }
  return list.at(-1)!.spec;
}

type XY = [number, number];
const inside = (p: XY, ring: readonly XY[]) => {
  let r = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!,
      [xj, yj] = ring[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
};
const segDist = (p: XY, a: XY, b: XY) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
};
/** a grid of segments (8 m squares) for the nearness tests */
class SegGrid {
  private cells = new Map<number, number[]>();
  constructor(readonly segs: readonly [XY, XY][]) {
    segs.forEach(([a, b], i) => {
      for (let ix = Math.floor(Math.min(a[0], b[0]) / 8); ix <= Math.floor(Math.max(a[0], b[0]) / 8); ix++)
        for (let iy = Math.floor(Math.min(a[1], b[1]) / 8); iy <= Math.floor(Math.max(a[1], b[1]) / 8); iy++) {
          const k = (ix + 32768) * 65536 + iy + 32768;
          const c = this.cells.get(k);
          if (c) c.push(i);
          else this.cells.set(k, [i]);
        }
    });
  }
  /** a segment within `r` of p, roughly parallel to `dir` when given (|cos| > 0.8) */
  near(p: XY, r: number, dir?: XY): boolean {
    for (let ix = Math.floor((p[0] - r) / 8); ix <= Math.floor((p[0] + r) / 8); ix++)
      for (let iy = Math.floor((p[1] - r) / 8); iy <= Math.floor((p[1] + r) / 8); iy++)
        for (const i of this.cells.get((ix + 32768) * 65536 + iy + 32768) ?? []) {
          const [a, b] = this.segs[i]!;
          if (segDist(p, a, b) > r) continue;
          if (!dir) return true;
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          if (Math.abs(((b[0] - a[0]) * dir[0] + (b[1] - a[1]) * dir[1]) / L) > 0.8) return true;
        }
    return false;
  }
}

export interface PlotsInFrame {
  plots: { id: string; area: number; ring: XY[] }[];
  buildings: XY[][];
}
/**
 * The plausible barriers of plots (frame metres): each built plot's boundaries (a plot whose ring holds a building's middle, of
 * PLOT_AREA_MIN…PLOT_AREA_MAX m²), a boundary shared by two plots once (its style the lower id's), none along a building's wall (within
 * 0.7 m of one at its quarter, middle and three quarters — the house is the boundary there) nor where OSM's barriers run already (`osm`:
 * their axes; within 1.5 m and parallel), under 1 m none; a plot's kept boundaries joined into lines. Its style: the region's
 * (styleAt) by the plot's seed. `own`: the boundaries this tile draws (its middle in the tile's own square — a plot cut by the tiles'
 * edges is in its neighbours' buffers too).
 */
export function plausibleBarriers(
  { plots, buildings }: PlotsInFrame,
  osm: readonly [XY, XY][],
  region: "south" | "west" | "north",
  own?: (a: XY, b: XY) => boolean,
): { line: XY[]; spec: BarrierSpec; plot: string }[] {
  // (the buildings' middles, and their walls' segments)
  const mids: XY[] = [];
  const walls: [XY, XY][] = [];
  for (const b of buildings) {
    let cx = 0,
      cy = 0;
    for (const p of b) {
      cx += p[0] / b.length;
      cy += p[1] / b.length;
    }
    mids.push([cx, cy]);
    for (let i = 0; i + 1 < b.length; i++) walls.push([b[i]!, b[i + 1]!]);
  }
  const wallGrid = new SegGrid(walls),
    osmGrid = new SegGrid(osm);
  const midGrid = new SegGrid(mids.map((m) => [m, m] as [XY, XY]));
  // (a boundary's key: its ends rounded to 0.2 m, in order — the same edge from either plot)
  const keyOf = (a: XY, b: XY) => {
    const ka = `${Math.round(a[0] * 5)},${Math.round(a[1] * 5)}`,
      kb = `${Math.round(b[0] * 5)},${Math.round(b[1] * 5)}`;
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };
  const built = plots.filter((pl) => {
    if (pl.area < PLOT_AREA_MIN || pl.area > PLOT_AREA_MAX || pl.ring.length < 4) return false;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [x, y] of pl.ring) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    const c: XY = [(x0 + x1) / 2, (y0 + y1) / 2];
    const r = Math.hypot(x1 - x0, y1 - y0) / 2;
    if (!midGrid.near(c, r)) return false;
    for (const m of mids) if (Math.abs(m[0] - c[0]) <= r && Math.abs(m[1] - c[1]) <= r && inside(m, pl.ring)) return true;
    return false;
  });
  // (each boundary's owner: the lowest id among the built plots that have it)
  const owner = new Map<string, string>();
  for (const pl of built)
    for (let i = 0; i + 1 < pl.ring.length; i++) {
      const k = keyOf(pl.ring[i]!, pl.ring[i + 1]!);
      const o = owner.get(k);
      if (o === undefined || pl.id < o) owner.set(k, pl.id);
    }
  const out: { line: XY[]; spec: BarrierSpec; plot: string }[] = [];
  for (const pl of built) {
    const spec = pickStyle(region, seedOf(pl.id));
    const keep = (a: XY, b: XY) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1 || owner.get(keyOf(a, b)) !== pl.id || (own && !own(a, b))) return false;
      const dir: XY = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (const t of [0.25, 0.5, 0.75]) {
        const p: XY = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (wallGrid.near(p, 0.7, dir)) return false;
        if (osmGrid.near(p, 1.5, dir)) return false;
      }
      return true;
    };
    // (the kept boundaries joined into lines along the ring)
    let cur: XY[] = [];
    const n = pl.ring.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pl.ring[i]!,
        b = pl.ring[i + 1]!;
      if (keep(a, b)) {
        if (!cur.length) cur.push(a);
        cur.push(b);
      } else if (cur.length) {
        out.push({ line: cur, spec, plot: pl.id });
        cur = [];
      }
    }
    if (cur.length) out.push({ line: cur, spec, plot: pl.id });
  }
  return out;
}

/** the decoded cadastre tiles kept between scenes (the worker's), the least recently read let go past `limit` points */
export class CadastreCache {
  private entries = new Map<string, { tile: CadastreTile; cost: number }>();
  private used = 0;
  constructor(private limit = 600_000) {}
  async read(key: string, load: () => Promise<Uint8Array | null>): Promise<CadastreTile> {
    const hit = this.entries.get(key);
    if (hit) {
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.tile;
    }
    const raw = await load();
    const tile = raw ? cadastreTile(raw) : { extent: 4096, plots: [], buildings: [] };
    let cost = 64;
    for (const p of tile.plots) cost += p.ring.length + 4;
    for (const b of tile.buildings) cost += b.length + 2;
    if (raw && cost <= this.limit) {
      this.entries.set(key, { tile, cost });
      this.used += cost;
      for (const [k, v] of this.entries) {
        if (this.used <= this.limit) break;
        this.entries.delete(k);
        this.used -= v.cost;
      }
    }
    return tile;
  }
}

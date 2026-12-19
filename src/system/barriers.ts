// PLAN-CLOTURES-PISCINES-AAA CP0 — the walls, fences, hedges and swimming pools near the ground (docs/PLAN-CLOTURES-PISCINES-AAA.md):
// read from Overture's base theme (base.pmtiles — the tiles the scenery's worker already reads for the wind turbines and pylons,
// turbines.ts): its `infrastructure` layer's barriers (OpenStreetMap's barrier=wall, fence, hedge, retaining_wall, city_wall, with
// their source tags — height, material, fence_type, wall —) and its `water` layer's swimming pools (ODbL). Each becomes triangles in
// the scenery's frame (east, north, up metres), on the ground the scene stands on, tagged for the raster's mesh pass
// (scenery-data.ts BARRIER_TAG / POOL_TAG: scenery-raster.ts meshVs / meshShade, trace.wgsl shadeLite's materials). Pure.

import { classifyRings } from "@mapbox/vector-tile";
import { earcut } from "./earcut";
import { mvtLayer } from "./mvt-layer";

/** the barriers and pools drawn round the scene's centre [m] (× the detail's reach; the high mode's farther) and at most */
export const BARRIER_REACH_M = 900;
export const BARRIER_REACH_HIGH_M = 1300;
export const BARRIER_SEGMENTS_MAX = 60000;
export const POOLS_MAX = 6000;
/** the scenery's tag of a barrier's triangles: this | BARRIER_OPEN (a see-through fence: its pattern in meshShade, out of the shadow
 *  map) | BARRIER_NO_SHADOW | its material (BarrierMat, 4 bits) */
export const BARRIER_TAG = 0xfff10000;
export const BARRIER_OPEN = 0x8000;
export const BARRIER_NO_SHADOW = 0x4000;
/** a pool's triangles: this | 0 its water, 1 its coping and its side (out of the shadow map; drawn a little towards the camera) */
export const POOL_TAG = 0xfff00000;
export const POOL_WATER = 0;
export const POOL_COPING = 1;
/** a pool's water lit at night by its underwater lamps (CP5: a share of them, drawn by its centre's seed) */
export const POOL_WATER_LIT = 2;
/** the share of the pools lit at night (a summer's evening in a residential south: about a third) */
export const POOL_LIT_SHARE = 0.35;

/** the barriers' materials (shadeLite's palette: its leaf 11 + (material + 0.5) / 16) */
export enum BarrierMat {
  /** a rendered wall — the south's beige render, the default */
  Render = 0,
  Stone = 1,
  DryStone = 2,
  Brick = 3,
  Concrete = 4,
  /** concrete blocks (parpaings) */
  Block = 5,
  Hedge = 6,
  /** plastic-coated green wire mesh (the French « grillage ») */
  ChainLink = 7,
  /** painted metal bars */
  Railing = 8,
  /** boards, pales, pickets */
  Wood = 9,
  /** a solid panel fence (concrete, composite) */
  Panel = 10,
  MetalSheet = 11,
  /** galvanised wire (barbed, plain wire, electric) */
  Wire = 12,
  /** a town's walls: large dressed stones */
  CityStone = 13,
}

export type BarrierKind = "wall" | "fence" | "hedge" | "retaining" | "cityWall";
export interface BarrierSpec {
  kind: BarrierKind;
  mat: BarrierMat;
  /** its height over the ground [m] (a retaining wall: 0 — the step of the ground it holds, measured where it stands) */
  height: number;
  /** its thickness [m] (0: a plane — a see-through fence) */
  thickness: number;
  /** a see-through fence (its pattern drawn, no shadow) */
  open: boolean;
}

type Point = { x: number; y: number };
export interface BarrierLine {
  spec: BarrierSpec;
  /** the line in the tile's own units (0…extent), closed when its first and last points are one */
  points: Point[];
}
export interface PoolShape {
  /** its outer ring, then its holes, in the tile's units */
  rings: Point[][];
}
/** CP5: a gate on a barrier's line (OSM's barrier=gate and its kin, a point of the line): its opening's width [m], a leaf or an
 *  opening only (an entrance, a town's gate) */
export interface GatePoint {
  x: number;
  y: number;
  width: number;
  leaf: boolean;
}
export interface DetailTile {
  extent: number;
  barriers: BarrierLine[];
  pools: PoolShape[];
  gates: GatePoint[];
}

/** the gates' classes (Overture's barrier points): with a leaf, or an opening */
const GATE_LEAF = new Set(["gate", "swing_gate", "hampshire_gate", "wicket_gate", "sliding_gate", "kissing_gate"]);
const GATE_OPENING = new Set(["entrance", "sally_port"]);
/** a gate's opening [m]: its width tag held to 0.8…8, else a pedestrian's (1 m) or a car's (3 m) by its point's seed — OSM rarely
 *  says which —, a town's gate 3.5 m */
export function gateWidth(cls: string, tags: Record<string, unknown>, seed: number): number {
  const w = tagMetres(tags.width) ?? tagMetres(tags.maxwidth);
  if (w) return Math.min(8, Math.max(0.8, w));
  if (cls === "sally_port") return 3.5;
  if (cls === "wicket_gate" || cls === "kissing_gate") return 1;
  return seed < 0.45 ? 1 : 3;
}

/** a length tag's metres ("2", "1.8 m", "180 cm", "6'") or null */
export function tagMetres(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== "string") return null;
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(m|cm|mm|ft|'|)?\s*$/i.exec(v);
  if (!m) return null;
  const n = Number.parseFloat(m[1]!.replace(",", "."));
  const unit = (m[2] ?? "").toLowerCase();
  const k = unit === "cm" ? 0.01 : unit === "mm" ? 0.001 : unit === "ft" || unit === "'" ? 0.3048 : 1;
  const out = n * k;
  return Number.isFinite(out) && out > 0 ? out : null;
}

const hash1 = (x: number, y: number) => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
};
const str = (v: unknown) => (typeof v === "string" ? v.toLowerCase() : "");
function wallMat(tags: Record<string, unknown>): BarrierMat {
  const w = str(tags.wall),
    m = str(tags.material);
  if (w === "dry_stone" || m === "dry_stone") return BarrierMat.DryStone;
  if (w === "noise_barrier" || w === "jersey_barrier") return BarrierMat.Concrete;
  if (w === "brick" || m === "brick" || m === "bricks") return BarrierMat.Brick;
  if (m === "stone" || m === "granite" || m === "sandstone" || m === "limestone" || w === "flint" || m === "flint") return BarrierMat.Stone;
  if (m === "concrete" || m === "reinforced_concrete" || w === "concrete") return BarrierMat.Concrete;
  if (m === "concrete_block" || m === "cinder_block" || m === "breeze_block" || m === "block" || m === "blocks") return BarrierMat.Block;
  if (m === "wood") return BarrierMat.Wood;
  if (m === "metal" || m === "steel") return BarrierMat.MetalSheet;
  return BarrierMat.Render;
}
function fenceMat(tags: Record<string, unknown>): { mat: BarrierMat; open: boolean } {
  const t = str(tags.fence_type),
    m = str(tags.material);
  if (["chain_link", "mesh", "wire_mesh", "welded_mesh", "net", "chain"].includes(t)) return { mat: BarrierMat.ChainLink, open: true };
  if (["wire", "barbed_wire", "electric", "barbed"].includes(t)) return { mat: BarrierMat.Wire, open: true };
  if (["railing", "bars", "metal_bars", "metal", "palisade", "guard_rail", "pipe", "rails"].includes(t))
    return { mat: BarrierMat.Railing, open: true };
  if (["wood", "pales", "picket", "split_rail", "board", "boards", "hurdle", "wattle", "slats", "lattice"].includes(t))
    return { mat: BarrierMat.Wood, open: true };
  if (["concrete", "panel", "brick", "stone", "plastic", "composite", "close_boarded"].includes(t))
    return { mat: BarrierMat.Panel, open: false };
  if (t === "hedge") return { mat: BarrierMat.Hedge, open: false };
  if (m === "wood") return { mat: BarrierMat.Wood, open: true };
  if (m === "metal" || m === "steel" || m === "iron") return { mat: BarrierMat.Railing, open: true };
  if (m === "concrete" || m === "stone" || m === "brick" || m === "plastic") return { mat: BarrierMat.Panel, open: false };
  return { mat: BarrierMat.ChainLink, open: true };
}

/**
 * A barrier of the base theme (its class — wall, fence, hedge, retaining_wall, city_wall — and OSM's tags) as drawn, or null (not
 * one we draw: a kerb, a gate, a bollard, a guard rail — the roads' own —, a ditch, a cable barrier). Heights from `height` where
 * tagged (held to plausible ones), else the usual: a garden wall 1.8 m, a dry-stone one 1.0 m, a fence 1.5 m (wire 1.2, railings
 * 1.2), a hedge 1.6 m, a town's walls 7 m.
 */
export function barrierOf(cls: string, tags: Record<string, unknown>): BarrierSpec | null {
  const h = tagMetres(tags.height);
  const held = (v: number | null, d: number, lo = 0.3, hi = 6) => Math.min(hi, Math.max(lo, v ?? d));
  if (cls === "wall") {
    const mat = wallMat(tags);
    if (str(tags.wall) === "retaining_wall") return { kind: "retaining", mat, height: h ? held(h, 1.5) : 0, thickness: 0.4, open: false };
    const d = mat === BarrierMat.DryStone ? 1.0 : str(tags.wall) === "noise_barrier" ? 3.5 : 1.8;
    const t = mat === BarrierMat.DryStone ? 0.55 : str(tags.wall) === "noise_barrier" ? 0.25 : 0.25;
    return { kind: "wall", mat, height: held(h, d, 0.3, 8), thickness: t, open: false };
  }
  if (cls === "retaining_wall")
    return {
      kind: "retaining",
      mat: wallMat(tags) === BarrierMat.Render ? BarrierMat.Stone : wallMat(tags),
      height: h ? held(h, 1.5, 0.3, 12) : 0,
      thickness: 0.4,
      open: false,
    };
  if (cls === "city_wall") return { kind: "cityWall", mat: BarrierMat.CityStone, height: held(h, 7, 2, 25), thickness: 2.0, open: false };
  if (cls === "hedge") return { kind: "hedge", mat: BarrierMat.Hedge, height: held(h, 1.6, 0.5, 5), thickness: 0.9, open: false };
  if (cls === "fence") {
    const { mat, open } = fenceMat(tags);
    if (mat === BarrierMat.Hedge) return { kind: "hedge", mat, height: held(h, 1.6, 0.5, 5), thickness: 0.9, open: false };
    const d = mat === BarrierMat.Wire || mat === BarrierMat.Railing ? 1.2 : mat === BarrierMat.Panel ? 1.8 : 1.5;
    return { kind: "fence", mat, height: held(h, d, 0.4, 4), thickness: open ? 0 : 0.06, open };
  }
  return null;
}

const tagsOf = (v: unknown): Record<string, unknown> => {
  if (typeof v !== "string" || !v) return {};
  try {
    const t = JSON.parse(v);
    return t && typeof t === "object" ? (t as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

/**
 * A base tile's barriers and pools (its `infrastructure` and `water` layers), in the tile's own units: only coordinates and specs kept
 * (no feature holds the decompressed tile). An indoor or covered pool left out (a building's roof over it); a pool under 3 m² or
 * over 3000 m² too (a mapping slip, a lido drawn whole).
 */
export function detailTile(raw: Uint8Array | ArrayBuffer): DetailTile {
  const out: DetailTile = { extent: 4096, barriers: [], pools: [], gates: [] };
  const infra = mvtLayer(raw, "infrastructure");
  for (let i = 0; infra && i < infra.length; i++) {
    const f = infra.feature(i);
    if (f.properties.subtype !== "barrier") continue;
    if (f.type === 1) {
      // (CP5: a gate — a point on the fence's or the wall's line)
      const cls = String(f.properties.class ?? "");
      if (!GATE_LEAF.has(cls) && !GATE_OPENING.has(cls)) continue;
      const tags = tagsOf(f.properties.source_tags);
      for (const ring of f.loadGeometry())
        for (const q of ring)
          out.gates.push({
            x: q.x,
            y: q.y,
            width: gateWidth(cls, tags, hash1(q.x, q.y)),
            leaf: GATE_LEAF.has(cls) && str(tags.access) !== "no_leaf",
          });
      continue;
    }
    if (f.type !== 2 && f.type !== 3) continue;
    const spec = barrierOf(String(f.properties.class ?? ""), tagsOf(f.properties.source_tags));
    if (!spec) continue;
    out.extent = f.extent;
    // (an area — a hedge drawn as a polygon —: its outer ring as its line)
    const lines = f.type === 2 ? f.loadGeometry() : classifyRings(f.loadGeometry()).map((r) => r[0]!);
    for (const l of lines) if (l.length >= 2) out.barriers.push({ spec, points: l.map((p) => ({ x: p.x, y: p.y })) });
  }
  const water = mvtLayer(raw, "water");
  for (let i = 0; water && i < water.length; i++) {
    const f = water.feature(i);
    if (f.type !== 3 || f.properties.class !== "swimming_pool") continue;
    const tags = tagsOf(f.properties.source_tags);
    if (str(tags.indoor) === "yes" || str(tags.covered) === "yes" || str(tags.location) === "indoor" || str(tags.location) === "roof")
      continue;
    out.extent = f.extent;
    for (const rings of classifyRings(f.loadGeometry())) out.pools.push({ rings: rings.map((r) => r.map((p) => ({ x: p.x, y: p.y }))) });
  }
  return out;
}

/** The decoded detail tiles kept between scenes (the worker's), the least recently read let go past `limit` points; a failed read
 *  never kept. */
export class DetailCache {
  private entries = new Map<string, { tile: DetailTile; cost: number }>();
  private used = 0;
  constructor(private limit = 400_000) {}
  async read(key: string, load: () => Promise<Uint8Array | null>): Promise<DetailTile> {
    const hit = this.entries.get(key);
    if (hit) {
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit.tile;
    }
    const raw = await load();
    const tile = raw ? detailTile(raw) : { extent: 4096, barriers: [], pools: [], gates: [] };
    let cost = 64;
    for (const b of tile.barriers) cost += b.points.length + 4;
    for (const p of tile.pools) for (const r of p.rings) cost += r.length + 2;
    cost += tile.gates.length * 2;
    if (cost <= this.limit && !this.entries.has(key)) {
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

/** A line in a tile's units cut to the tile's own square (0…extent): its parts inside — a line crossing the tile's edge is in both
 *  tiles' buffers, drawn once. */
export function clipToTile(points: readonly Point[], extent: number): Point[][] {
  const out: Point[][] = [];
  let cur: Point[] = [];
  const inside = (p: Point) => p.x >= 0 && p.y >= 0 && p.x <= extent && p.y <= extent;
  const clip = (a: Point, b: Point): [Point, Point] | null => {
    // (Liang–Barsky)
    let t0 = 0,
      t1 = 1;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const edges: [number, number][] = [
      [-dx, a.x],
      [dx, extent - a.x],
      [-dy, a.y],
      [dy, extent - a.y],
    ];
    for (const [p, q] of edges) {
      if (p === 0) {
        if (q < 0) return null;
        continue;
      }
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return null;
    }
    return [
      { x: a.x + dx * t0, y: a.y + dy * t0 },
      { x: a.x + dx * t1, y: a.y + dy * t1 },
    ];
  };
  for (let i = 0; i + 1 < points.length; i++) {
    const s = clip(points[i]!, points[i + 1]!);
    if (!s) {
      if (cur.length > 1) out.push(cur);
      cur = [];
      continue;
    }
    if (!cur.length) cur.push(s[0]);
    cur.push(s[1]);
    if (!inside(points[i + 1]!)) {
      if (cur.length > 1) out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

/** a piece of the scenery's mesh: its vertices (x, y, z a vertex, an even count), its triangles (indices into them), one tag */
export interface DetailMesh {
  positions: number[];
  triangles: number[];
  tag: number;
  /** CP5: its solid for the walker and the drone (scenery-contact.ts), BARRIER_SOLID_STRIDE numbers a piece — none: not solid */
  solids?: number[];
}
/** a barrier's solid piece: x0 y0 x1 y1 (its axis, frame metres), its bottom and top [m, frame z], its half thickness [m] */
export const BARRIER_SOLID_STRIDE = 7;
/** the ground's height [m, the frame's z] under a point of the frame */
export type GroundAt = (x: number, y: number) => number;

/** a line cut into steps of `step` metres at most (its points kept), as (x, y) in metres */
export function subdivide(pts: readonly [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    out.push(a);
    const b = pts[i + 1];
    if (!b) break;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.ceil(L / step);
    for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  return out;
}
/** the line's mitred normals (left of its way), the mitre held to twice the half thickness */
function normals(p: readonly [number, number][], closed: boolean): [number, number, number][] {
  const n = p.length,
    out: [number, number, number][] = [];
  const seg = (i: number) => {
    const a = p[i]!,
      b = p[(i + 1) % n]!;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L] as [number, number];
  };
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? seg(i - 1) : closed ? seg(n - 2) : null;
    const next = i < n - 1 ? seg(i) : closed ? seg(0) : null;
    const a = prev ?? next!,
      b = next ?? prev!;
    let mx = a[0] + b[0],
      my = a[1] + b[1];
    const L = Math.hypot(mx, my);
    if (L < 1e-6) {
      mx = b[0];
      my = b[1];
    } else {
      mx /= L;
      my /= L;
    }
    const cos = mx * b[0] + my * b[1];
    out.push([mx, my, Math.min(2, 1 / Math.max(cos, 0.5))]);
  }
  return out;
}

/** the skirt under a barrier's foot [m]: no gap where the ground falls away across it */
export const BARRIER_SKIRT_M = 0.6;

/**
 * A barrier's triangles along its line (x, y metres in the frame) on the ground: a wall, a hedge, a retaining wall, a town's wall as a
 * prism (its two faces, its top, its ends) — each vertex its own ground, a skirt under its foot —; a hedge's top uneven, narrower; a
 * see-through fence as one plane, its vertices in (foot, top) pairs from an even one — meshVs finds its height and way there —; a
 * solid fence as a thin prism. Its tag (BARRIER_TAG | its material | BARRIER_OPEN).
 */
export function barrierMesh(line: readonly [number, number][], spec: BarrierSpec, ground: GroundAt): DetailMesh | null {
  if (line.length < 2) return null;
  const closed = line.length > 3 && line[0]![0] === line.at(-1)![0] && line[0]![1] === line.at(-1)![1];
  const pts = subdivide(line, spec.kind === "hedge" ? 2 : 3);
  if (closed) pts.pop();
  if (pts.length < 2) return null;
  const n = pts.length,
    nrm = normals(closed ? [...pts, pts[0]!] : pts, closed).slice(0, n);
  const tag = (BARRIER_TAG | (spec.open ? BARRIER_OPEN : 0) | (spec.mat & 15)) >>> 0;
  const positions: number[] = [],
    triangles: number[] = [];
  const segs = closed ? n : n - 1;
  if (spec.open) {
    // (one plane: (foot, top) a point)
    for (let i = 0; i < n; i++) {
      const [x, y] = pts[i]!,
        g = ground(x, y);
      positions.push(x, y, g - BARRIER_SKIRT_M, x, y, g + spec.height);
    }
    const solids: number[] = [];
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const b0 = 2 * i,
        t0 = 2 * i + 1,
        b1 = 2 * j,
        t1 = 2 * j + 1;
      triangles.push(b0, b1, t1, b0, t1, t0);
      solids.push(
        pts[i]![0],
        pts[i]![1],
        pts[j]![0],
        pts[j]![1],
        Math.min(positions[3 * b0 + 2]!, positions[3 * b1 + 2]!),
        Math.min(positions[3 * t0 + 2]!, positions[3 * t1 + 2]!),
        0.03,
      );
    }
    return { positions, triangles, tag, solids };
  }
  const half = Math.max(spec.thickness, 0.04) / 2;
  const topHalf = spec.kind === "hedge" ? half * 0.72 : half;
  // (each point: its left foot, left top, right foot, right top — two (foot, top) pairs from an even vertex)
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[i]!,
      [nx, ny, k] = nrm[i]!;
    const lx = x + nx * half * k,
      ly = y + ny * half * k,
      rx = x - nx * half * k,
      ry = y - ny * half * k;
    const tlx = x + nx * topHalf * k,
      tly = y + ny * topHalf * k,
      trx = x - nx * topHalf * k,
      try_ = y - ny * topHalf * k;
    const gl = ground(lx, ly),
      gr = ground(rx, ry);
    let foot = Math.min(gl, gr) - BARRIER_SKIRT_M;
    let top: number;
    if (spec.kind === "retaining") {
      // (the step it holds: the ground a metre and a half to each side, its top a little over the higher)
      const ga = ground(x + nx * 1.5, y + ny * 1.5),
        gb = ground(x - nx * 1.5, y - ny * 1.5);
      const lo = Math.min(ga, gb, gl, gr),
        hi = Math.max(ga, gb, gl, gr);
      foot = lo - BARRIER_SKIRT_M;
      top = spec.height > 0 ? lo + spec.height : Math.max(hi + 0.3, lo + 0.6);
    } else {
      const g = Math.max(gl, gr);
      const jitter = spec.kind === "hedge" ? 1 + 0.14 * (hash1(Math.round(x * 4), Math.round(y * 4)) - 0.5) * 2 : 1;
      top = g + spec.height * jitter;
    }
    positions.push(lx, ly, foot, tlx, tly, top, rx, ry, foot, trx, try_, top);
  }
  const solids: number[] = [];
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % n;
    // (its solid: the piece's axis, its lower foot, its lower top — never a block the eye does not see)
    solids.push(
      pts[i]![0],
      pts[i]![1],
      pts[j]![0],
      pts[j]![1],
      Math.min(positions[12 * i + 2]!, positions[12 * j + 2]!),
      Math.min(positions[12 * i + 5]!, positions[12 * j + 5]!),
      half,
    );
    const [lb0, lt0, rb0, rt0] = [4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 3];
    const [lb1, lt1, rb1, rt1] = [4 * j, 4 * j + 1, 4 * j + 2, 4 * j + 3];
    triangles.push(lb0, lb1, lt1, lb0, lt1, lt0); // its left face
    triangles.push(rb0, rt1, rb1, rb0, rt0, rt1); // its right face
    triangles.push(lt0, lt1, rt1, lt0, rt1, rt0); // its top
  }
  if (!closed) {
    // (its two ends)
    const e = 4 * (n - 1);
    triangles.push(0, 2, 3, 0, 3, 1, e, e + 1, e + 3, e, e + 3, e + 2);
  }
  return { positions, triangles, tag, solids };
}

/** a pool's coping's width [m] and its height over the water */
export const POOL_COPING_M = 0.35;
const signedArea = (r: readonly [number, number][]) => {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!,
      b = r[(i + 1) % r.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};
/**
 * A pool's triangles: its water — a flat basin at the highest ground about its edge (never under the relief; a pool on a slope stands
 * on a deck, as built) — and its coping, a light stone band round it a few centimetres over the water, its side down to the lowest
 * ground under it. null: too small, too large or degenerate.
 */
export function poolMesh(
  rings: readonly (readonly [number, number][])[],
  ground: GroundAt,
  lit = false,
): { water: DetailMesh; coping: DetailMesh } | null {
  const outer = rings[0]?.slice();
  if (!outer || outer.length < 3) return null;
  if (outer[0]![0] === outer.at(-1)![0] && outer[0]![1] === outer.at(-1)![1]) outer.pop();
  if (outer.length < 3) return null;
  const area = Math.abs(signedArea(outer));
  if (area < 3 || area > 3000) return null;
  let hi = -Infinity,
    lo = Infinity;
  for (const [x, y] of outer) {
    const g = ground(x, y);
    hi = Math.max(hi, g);
    lo = Math.min(lo, g);
  }
  if (!Number.isFinite(hi)) return null;
  const zw = hi + 0.03,
    zc = zw + 0.05;
  const cut = earcut(rings.map((r) => r.map((p) => [p[0], p[1]] as [number, number])));
  if (!cut.triangles.length) return null;
  const water: DetailMesh = {
    positions: [],
    triangles: cut.triangles.slice(),
    tag: (POOL_TAG | (lit ? POOL_WATER_LIT : POOL_WATER)) >>> 0,
  };
  for (const [x, y] of cut.points) water.positions.push(x, y, zw);
  if ((cut.points.length & 1) === 1) water.positions.push(cut.points[0]![0], cut.points[0]![1], zw);
  // (the coping: the outer ring and its offset outwards — anticlockwise, outwards is to the right of the way —; then its side)
  const ccw = signedArea(outer) > 0;
  const nrm = normals([...outer, outer[0]!], true).slice(0, outer.length);
  const coping: DetailMesh = { positions: [], triangles: [], tag: (POOL_TAG | POOL_COPING) >>> 0 };
  const n = outer.length,
    s = ccw ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const [x, y] = outer[i]!,
      [nx, ny, k] = nrm[i]!;
    const ox = x + s * nx * POOL_COPING_M * k,
      oy = y + s * ny * POOL_COPING_M * k;
    // (inner, outer, outer at its foot, and a spare to keep (foot, top) pairs from an even vertex)
    coping.positions.push(x, y, zc, ox, oy, zc, ox, oy, Math.min(lo, ground(ox, oy)) - 0.3, ox, oy, zc);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = 4 * i,
      b = 4 * j;
    coping.triangles.push(a, b, b + 1, a, b + 1, a + 1); // the band
    coping.triangles.push(a + 1, b + 1, b + 2, a + 1, b + 2, a + 2); // its side
  }
  return { water, coping };
}

/** a gate's opening on its line: its two ends [m] and whether a leaf hangs in it */
export interface GateOpening {
  a: [number, number];
  b: [number, number];
  leaf: boolean;
}
/**
 * CP5: a barrier's line [m] cut at its gates — each gate within `tol` metres of the line its opening of its width, centred on its foot
 * on the line (openings that meet merged) —: the line's pieces left (none under 0.3 m) and the openings.
 */
export function cutAtGates(
  line: readonly [number, number][],
  gates: readonly { x: number; y: number; width: number; leaf: boolean }[],
  tol = 0.8,
): { pieces: [number, number][][]; openings: GateOpening[] } {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
  const total = cum.at(-1)!;
  const cuts: { s0: number; s1: number; leaf: boolean }[] = [];
  for (const g of gates) {
    let best = tol,
      at = -1;
    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, ay] = line[i]!,
        [bx, by] = line[i + 1]!;
      const dx = bx - ax,
        dy = by - ay,
        L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((g.x - ax) * dx + (g.y - ay) * dy) / L2));
      const d = Math.hypot(ax + t * dx - g.x, ay + t * dy - g.y);
      if (d < best) {
        best = d;
        at = cum[i]! + t * (cum[i + 1]! - cum[i]!);
      }
    }
    if (at < 0) continue;
    cuts.push({ s0: Math.max(0, at - g.width / 2), s1: Math.min(total, at + g.width / 2), leaf: g.leaf });
  }
  if (!cuts.length) return { pieces: [line.map((p) => [p[0], p[1]] as [number, number])], openings: [] };
  cuts.sort((a, b) => a.s0 - b.s0);
  const merged: typeof cuts = [];
  for (const c of cuts) {
    const last = merged.at(-1);
    if (last && c.s0 <= last.s1) {
      last.s1 = Math.max(last.s1, c.s1);
      last.leaf &&= c.leaf;
    } else merged.push({ ...c });
  }
  const pointAt = (s: number): [number, number] => {
    let i = 0;
    while (i + 2 < cum.length && cum[i + 1]! < s) i++;
    const L = cum[i + 1]! - cum[i]! || 1,
      t = (s - cum[i]!) / L;
    return [line[i]![0] + (line[i + 1]![0] - line[i]![0]) * t, line[i]![1] + (line[i + 1]![1] - line[i]![1]) * t];
  };
  const piece = (s0: number, s1: number) => {
    const out: [number, number][] = [pointAt(s0)];
    for (let i = 1; i + 1 < line.length; i++) if (cum[i]! > s0 && cum[i]! < s1) out.push([line[i]![0], line[i]![1]]);
    out.push(pointAt(s1));
    return out;
  };
  const pieces: [number, number][][] = [],
    openings: GateOpening[] = [];
  let s = 0;
  for (const c of merged) {
    if (c.s0 - s >= 0.3) pieces.push(piece(s, c.s0));
    if (c.s1 - c.s0 >= 0.5) openings.push({ a: pointAt(c.s0), b: pointAt(c.s1), leaf: c.leaf });
    s = c.s1;
  }
  if (total - s >= 0.3) pieces.push(piece(s, total));
  return { pieces, openings };
}

/** how far a gate's leaves stand open [rad] (swung into the plot, as a gate left open for the car) */
export const GATE_OPEN_RAD = (70 * Math.PI) / 180;
/**
 * CP5: a gate's pieces in its opening: its two pillars (a wall's: masonry a little over it; a fence's or a hedge's: posts) and its leaf
 * — one under 2 m, two over — of painted bars (a wooden one in a hedge or a wooden fence), standing open by GATE_OPEN_RAD into one side
 * (its seed's). An opening without a leaf (an entrance, a town's gate) only its pillars. All solid.
 */
export function gateMesh(o: GateOpening, spec: BarrierSpec, ground: GroundAt): DetailMesh[] {
  const dx = o.b[0] - o.a[0],
    dy = o.b[1] - o.a[1],
    w = Math.hypot(dx, dy);
  if (w < 0.3) return [];
  const ux = dx / w,
    uy = dy / w;
  const masonry = spec.kind === "wall" || spec.kind === "cityWall" || spec.kind === "retaining";
  const side = masonry ? Math.max(spec.thickness + 0.15, 0.4) : 0.12;
  const H = spec.kind === "retaining" ? 1.2 : spec.height;
  const wood = spec.mat === BarrierMat.Wood || spec.kind === "hedge";
  const pillarSpec: BarrierSpec = {
    kind: "wall",
    mat: masonry ? spec.mat : wood ? BarrierMat.Wood : BarrierMat.MetalSheet,
    height: H + (masonry ? 0.15 : 0.1),
    thickness: side,
    open: false,
  };
  const out: DetailMesh[] = [];
  for (const [px, py, k] of [
    [o.a[0], o.a[1], -1],
    [o.b[0], o.b[1], 1],
  ] as const) {
    // (each pillar outside the opening, its inner face on the opening's end)
    const cx = px + k * ux * (side / 2),
      cy = py + k * uy * (side / 2);
    const m = barrierMesh(
      [
        [cx - (ux * side) / 2, cy - (uy * side) / 2],
        [cx + (ux * side) / 2, cy + (uy * side) / 2],
      ],
      pillarSpec,
      ground,
    );
    if (m) out.push(m);
  }
  if (!o.leaf) return out;
  const leaves = w > 2 ? 2 : 1;
  const len = w / leaves - 0.04;
  const sgn = hash1(Math.round(o.a[0] * 10), Math.round(o.a[1] * 10)) < 0.5 ? 1 : -1;
  const leafSpec: BarrierSpec = {
    kind: "fence",
    mat: wood ? BarrierMat.Wood : BarrierMat.Railing,
    // (its foot 5 cm over the ground — the ground below lifted by that and the skirt —: its top at its height over the ground)
    height: Math.min(2, Math.max(1.1, masonry ? H : Math.min(H, 1.6))) - 0.05 - BARRIER_SKIRT_M,
    thickness: 0,
    open: true,
  };
  const c = Math.cos(GATE_OPEN_RAD),
    sn = Math.sin(GATE_OPEN_RAD) * sgn;
  for (let l = 0; l < leaves; l++) {
    // (hinged at its pillar: a's leaf along +u turned, b's along −u turned the same side)
    const [hx, hy, dirx, diry] = l === 0 ? [o.a[0], o.a[1], ux, uy] : [o.b[0], o.b[1], -ux, -uy];
    const s2 = l === 0 ? sn : -sn;
    const rx = dirx * c - diry * s2,
      ry = dirx * s2 + diry * c;
    const m = barrierMesh(
      [
        [hx, hy],
        [hx + rx * len, hy + ry * len],
      ],
      leafSpec,
      (x, y) => ground(x, y) + 0.05 + BARRIER_SKIRT_M,
    );
    if (m) out.push(m);
  }
  return out;
}

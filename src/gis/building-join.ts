// The GIS viewer's join of a vector layer to the game's buildings (docs/PLAN-GIS-VIEWER-AAA.md G5, 3rd lot): each feature of the
// layer taken to the building it speaks of — by its BD TOPO identity (`cleabs`), by its RNB id, else by its place — and that
// building coloured, by the layer's own colour or by one of its attributes' values. The identity is never trusted from its hash
// alone: the key (building-cells.ts sourceKey, FNV-1a of the cleabs) finds the J8 records that may be it, the BD TOPO tile read again
// says which one is — its full cleabs at the record's rank. What cannot be told apart colours nothing and is said:
//  - ok: one building, its J8 record and the tile agreeing;
//  - ambiguous: several buildings fit (an RNB id shared, a place on two footprints, an area over several buildings) — none chosen;
//  - missing: no building of the source fits (gone, never there, or a key met only by another building's: a collision);
//  - stale: the source has it, but not where the drawn cell says (the cell made before the source changed) — not coloured;
//  - nocell: its cell not prepared (not drawn yet), unsourced: a cell without attributes kept (Overture, OSM, Luxembourg's).
// Pure but for the deps it is given (the J8 cache, the BD TOPO tiles): no DOM, no WebGPU.

import { CellSource, readHeader, readRecord, sourceKey } from "../system/building-cells";
import { bdtopoOwned, type OwnedBuilding } from "../system/cell-prep";
import { type BuildingDeps, type BuildingPick, rnbIds } from "./buildings";
import type { Geometry, GisFeature } from "./model";

export type JoinBy = "auto" | "cleabs" | "rnb" | "space";
export type JoinState = "ok" | "ambiguous" | "missing" | "stale" | "nocell" | "unsourced";

export interface JoinHit {
  featureId: string;
  /** how it was joined (auto chooses: a cleabs given, else an RNB id, else its place) */
  by: "cleabs" | "rnb" | "space";
  state: JoinState;
  /** the building (state ok) */
  pick: BuildingPick | null;
  /** its cleabs, once known (the feature's own, or the tile's for an RNB id or a place) */
  cleabs: string | null;
  /** the buildings that fit (more than one: ambiguous); the J8 records sharing the key (more than the one: a collision met) */
  candidates: number;
  keyed: number;
  /** the colour it would be given ([0, 1] rgb) — null without one */
  colour: [number, number, number] | null;
}

export interface JoinOptions {
  by?: JoinBy;
  /** the attribute whose values colour the buildings (numbers: a ramp from the lowest to the highest; else one colour a value) */
  field?: string | null;
}

export interface JoinLegend {
  field: string | null;
  kind: "single" | "ramp" | "classes";
  min?: number;
  max?: number;
  classes?: { value: string; colour: [number, number, number] }[];
}

const CLEABS = /^BATIMENT\d{16}$/;
/** a feature's BD TOPO identity: its `cleabs` attribute, else any attribute whose value has a cleabs's form */
export function cleabsOf(props: Record<string, string>): string | null {
  const c = props.cleabs?.trim();
  if (c && CLEABS.test(c)) return c;
  for (const v of Object.values(props)) if (CLEABS.test(v.trim())) return v.trim();
  return null;
}
/** a feature's RNB id: the first one of an attribute named for it (rnb, rnb_id, identifiants_rnb…) */
export function rnbOf(props: Record<string, string>): string | null {
  for (const [k, v] of Object.entries(props)) if (/rnb/i.test(k)) return rnbIds(v)[0] ?? null;
  return null;
}

// ---------------------------------------------------------------- places

/** a feature's own place for a join: a point's; an area's inner point (its outer ring's centroid when inside, else a vertex's
 *  neighbourhood); a line's middle vertex; a collection's largest area, else its first */
export function featurePoint(g: Geometry | null): [number, number] | null {
  if (!g) return null;
  if (g.type === "Point") return [g.c[0]!, g.c[1]!];
  if (g.type === "LineString") {
    const p = g.c[Math.floor(g.c.length / 2)];
    return p ? [p[0]!, p[1]!] : null;
  }
  if (g.type === "Polygon") return innerPoint(g.c);
  const polys = g.g.filter((x): x is Extract<Geometry, { type: "Polygon" }> => x.type === "Polygon");
  if (polys.length) {
    const big = polys.reduce((a, b) => (Math.abs(ringArea(b.c[0] ?? [])) > Math.abs(ringArea(a.c[0] ?? [])) ? b : a));
    return innerPoint(big.c);
  }
  return g.g[0] ? featurePoint(g.g[0]) : null;
}
function ringArea(r: number[][]): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j]![0]! - r[i]![0]!) * (r[j]![1]! + r[i]![1]!);
  return a / 2;
}
function innerPoint(rings: number[][][]): [number, number] | null {
  const o = rings[0];
  if (!o || o.length < 3) return null;
  let a = 0,
    cx = 0,
    cy = 0;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const f = o[j]![0]! * o[i]![1]! - o[i]![0]! * o[j]![1]!;
    a += f;
    cx += (o[j]![0]! + o[i]![0]!) * f;
    cy += (o[j]![1]! + o[i]![1]!) * f;
  }
  const c: [number, number] = Math.abs(a) > 1e-18 ? [cx / (3 * a), cy / (3 * a)] : [o[0]![0]!, o[0]![1]!];
  if (inRings(c, rings)) return c;
  // (a concave outline: the middle of its first vertex's two neighbours' chord, pulled to the vertex — inside for an ear)
  for (let i = 0; i < o.length; i++) {
    const p = o[i]!,
      q = o[(i + 1) % o.length]!,
      r = o[(i + o.length - 1) % o.length]!;
    const m: [number, number] = [(p[0]! * 2 + q[0]! + r[0]!) / 4, (p[1]! * 2 + q[1]! + r[1]!) / 4];
    if (inRings(m, rings)) return m;
  }
  return c;
}
/** a point in an area: in its outer ring, out of its holes (even–odd) */
function inRings(p: readonly [number, number], rings: readonly (readonly (readonly number[])[])[]): boolean {
  let n = 0;
  for (const r of rings) if (inRing(p, r)) n++;
  return n % 2 === 1;
}
function inRing(p: readonly [number, number], r: readonly (readonly number[])[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i]![0]!,
      yi = r[i]![1]!,
      xj = r[j]![0]!,
      yj = r[j]![1]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** a place [lon, lat] in a z 15 tile's units (Web Mercator, y down: the vector tile's frame) */
export function inTile(lon: number, lat: number, x: number, y: number, extent: number): [number, number] {
  const n = 2 ** 15;
  const fx = ((lon + 180) / 360) * n - x;
  const r = (lat * Math.PI) / 180;
  const fy = ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n - y;
  return [fx * extent, fy * extent];
}
const tileOf = (lon: number, lat: number) => {
  const n = 2 ** 15;
  const r = (lat * Math.PI) / 180;
  return {
    x: Math.floor(((lon + 180) / 360) * n),
    y: Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n),
  };
};

// ---------------------------------------------------------------- colours

const SINGLE: [number, number, number] = [0.1, 0.72, 0.92];
/** the ramp's stops (low → high): a perceptual blue–green–yellow, bright enough over the city's greys */
const RAMP: [number, number, number][] = [
  [0.27, 0.0, 0.33],
  [0.23, 0.32, 0.55],
  [0.13, 0.57, 0.55],
  [0.37, 0.79, 0.38],
  [0.99, 0.91, 0.14],
];
const CLASSES: [number, number, number][] = [
  [0.9, 0.3, 0.24],
  [0.2, 0.6, 0.86],
  [0.18, 0.8, 0.44],
  [0.95, 0.77, 0.06],
  [0.61, 0.35, 0.71],
  [0.9, 0.49, 0.13],
  [0.1, 0.74, 0.61],
  [0.93, 0.44, 0.73],
];
const OTHERS: [number, number, number] = [0.6, 0.6, 0.6];

export function rampAt(t: number): [number, number, number] {
  const u = Math.min(Math.max(t, 0), 1) * (RAMP.length - 1);
  const i = Math.min(Math.floor(u), RAMP.length - 2);
  const f = u - i;
  const a = RAMP[i]!,
    b = RAMP[i + 1]!;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
/** a CSS colour (#rgb, #rrggbb, rgb(), rgba()) as [0, 1] rgb — null otherwise */
export function cssColour(s: string | undefined): [number, number, number] | null {
  if (!s) return null;
  const x = s.trim();
  let m = /^#([0-9a-f]{3})$/i.exec(x);
  if (m) return [0, 1, 2].map((i) => parseInt(m![1]![i]! + m![1]![i]!, 16) / 255) as [number, number, number];
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(x);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1]!.slice(i, i + 2), 16) / 255) as [number, number, number];
  m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(x);
  if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
  return null;
}
/** the colours of a layer's features: by a field's values (numbers — at least 80 % of those given — a ramp; else classes, the eight
 *  most frequent their own colour, the others grey), else each feature's fill (its style), else the join's one colour */
export function colouring(
  features: readonly GisFeature[],
  field: string | null | undefined,
): { colourOf: (f: GisFeature) => [number, number, number] | null; legend: JoinLegend } {
  if (!field) {
    return {
      colourOf: (f) => cssColour(f.style.fill) ?? SINGLE,
      legend: { field: null, kind: "single" },
    };
  }
  const vals = features.map((f) => f.props[field]).filter((v): v is string => v !== undefined && v.trim() !== "");
  const nums = vals.map((v) => Number(v.replace(",", "."))).filter((n) => Number.isFinite(n));
  if (vals.length && nums.length >= 0.8 * vals.length) {
    const min = Math.min(...nums),
      max = Math.max(...nums);
    return {
      colourOf: (f) => {
        const n = Number((f.props[field] ?? "").replace(",", "."));
        if (f.props[field] === undefined || !Number.isFinite(n)) return null;
        return rampAt(max > min ? (n - min) / (max - min) : 0.5);
      },
      legend: { field, kind: "ramp", min, max },
    };
  }
  const count = new Map<string, number>();
  for (const v of vals) count.set(v, (count.get(v) ?? 0) + 1);
  const top = [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, CLASSES.length);
  const of = new Map(top.map(([v], i) => [v, CLASSES[i]!] as const));
  return {
    colourOf: (f) => {
      const v = f.props[field];
      return v === undefined || v.trim() === "" ? null : (of.get(v) ?? OTHERS);
    },
    legend: {
      field,
      kind: "classes",
      classes: [...of].map(([value, colour]) => ({ value, colour })),
    },
  };
}

// ---------------------------------------------------------------- the join

interface TileRead {
  owned: OwnedBuilding[];
  generation: number;
  byId: Map<string, number>;
}
interface CellRead {
  buf: ArrayBuffer;
  source: number;
  generation: number;
  count: number;
  /** its records' keys */
  keys: Uint32Array;
}

/** Each feature joined (see the head). `cap`: at most so many features (the rest left out, said by the count). */
export async function joinFeatures(
  features: readonly GisFeature[],
  opts: JoinOptions,
  deps: BuildingDeps,
  cap = 20_000,
): Promise<{ hits: JoinHit[]; legend: JoinLegend; left: number }> {
  const keyOf = deps.key ?? sourceKey;
  const tiles = new Map<string, Promise<TileRead | null>>();
  const cells = new Map<string, Promise<CellRead | null>>();
  const tile = (x: number, y: number) => {
    const k = `${x}/${y}`;
    let p = tiles.get(k);
    if (!p) {
      p = deps
        .tile(x, y)
        .then((b) => {
          const o = bdtopoOwned(b);
          return { owned: o.owned, generation: o.generation, byId: new Map(o.owned.map((b, i) => [b.id, i] as const)) };
        })
        .catch(() => null);
      tiles.set(k, p);
    }
    return p;
  };
  const cell = (x: number, y: number) => {
    const k = `${x}/${y}`;
    let p = cells.get(k);
    if (!p) {
      p = deps
        .cell(x, y)
        .then((buf) => {
          const h = buf ? readHeader(buf) : null;
          if (!buf || !h) return null;
          const keys = new Uint32Array(h.count);
          for (let i = 0; i < h.count; i++) keys[i] = readRecord(buf, i).sourceKey;
          return { buf, source: h.source, generation: h.generation, count: h.count, keys };
        })
        .catch(() => null);
      cells.set(k, p);
    }
    return p;
  };
  const { colourOf, legend } = colouring(features, opts.field);
  const want = opts.by ?? "auto";
  const hits: JoinHit[] = [];
  for (const f of features.slice(0, cap)) {
    const at = featurePoint(f.geom);
    const cle = cleabsOf(f.props);
    const rnb = rnbOf(f.props);
    const by: JoinHit["by"] =
      want === "auto" ? (cle ? "cleabs" : rnb ? "rnb" : "space") : want === "cleabs" ? "cleabs" : want === "rnb" ? "rnb" : "space";
    const hit: JoinHit = { featureId: f.id, by, state: "missing", pick: null, cleabs: null, candidates: 0, keyed: 0, colour: colourOf(f) };
    hits.push(hit);
    if (!at) continue;
    // (the tiles a building there may belong to: its own, and the ones north and west — a building is its first tile's, north then
    // west, of those it touches: building-cells' owner rule)
    const t0 = tileOf(at[0], at[1]);
    const near = [t0, { x: t0.x - 1, y: t0.y }, { x: t0.x, y: t0.y - 1 }, { x: t0.x - 1, y: t0.y - 1 }];
    // the cleabs the feature names, or the tile's for its RNB id or its place: (tile, cleabs) found
    let found: { x: number; y: number; id: string }[] = [];
    if (by === "cleabs") {
      if (!cle) continue;
      found = [{ ...t0, id: cle }];
    } else if (by === "rnb") {
      if (!rnb) continue;
      for (const t of near) {
        const T = await tile(t.x, t.y);
        for (const b of T?.owned ?? []) if (rnbIds(b.properties.identifiants_rnb).includes(rnb)) found.push({ ...t, id: b.id });
      }
    } else {
      for (const t of near) {
        const T = await tile(t.x, t.y);
        for (const b of T?.owned ?? []) {
          const p = inTile(at[0], at[1], t.x, t.y, b.extent);
          if (
            b.polys.some((rings) =>
              inRings(
                p,
                rings.map((r) => r.map((v) => [v.x, v.y])),
              ),
            )
          )
            found.push({ ...t, id: b.id });
        }
      }
      // (an area: the buildings whose outline's middle it holds too — over several, ambiguous)
      const area = f.geom?.type === "Polygon" ? f.geom.c : null;
      if (area) {
        for (const t of near) {
          const T = await tile(t.x, t.y);
          for (const b of T?.owned ?? []) {
            if (found.some((x) => x.id === b.id)) continue;
            const o = b.polys[0]?.[0];
            if (!o?.length) continue;
            const mx = o.reduce((s, v) => s + v.x, 0) / o.length,
              my = o.reduce((s, v) => s + v.y, 0) / o.length;
            const ring = area.map((r) => r.map(([lon, lat]) => inTile(lon!, lat!, t.x, t.y, b.extent)));
            if (inRings([mx, my], ring)) found.push({ ...t, id: b.id });
          }
        }
      }
    }
    hit.candidates = found.length;
    if (found.length > 1) {
      hit.state = "ambiguous";
      continue;
    }
    if (!found.length) continue;
    const id = found[0]!.id;
    hit.cleabs = id;
    // its J8 record: the records of the tiles round it whose key is the cleabs's, each checked against the tile's full cleabs
    const k = keyOf(id);
    let sawCell = false,
      unsourced = false,
      stale = false;
    const ok: BuildingPick[] = [];
    for (const t of near) {
      const C = await cell(t.x, t.y);
      if (!C) continue;
      sawCell = true;
      if (C.source !== CellSource.BdTopo) {
        unsourced = true;
        continue;
      }
      const ranks: number[] = [];
      for (let i = 0; i < C.count; i++) if (C.keys[i] === k) ranks.push(i);
      hit.keyed += ranks.length;
      if (!ranks.length) continue;
      const T = await tile(t.x, t.y);
      if (!T) continue;
      for (const r of ranks) {
        if (T.owned[r]?.id === id) ok.push({ x: t.x, y: t.y, rank: r, generation: C.generation, source: C.source });
        // (the tile has it, at another rank than the cell's record with its key: the cell made before the source changed)
        else if (T.byId.has(id)) stale = true;
      }
    }
    if (ok.length === 1) {
      hit.state = "ok";
      hit.pick = ok[0]!;
    } else if (ok.length > 1) hit.state = "ambiguous";
    else if (stale) hit.state = "stale";
    else if (!sawCell) hit.state = "nocell";
    else if (unsourced) hit.state = "unsourced";
    else hit.state = "missing";
  }
  return { hits, legend, left: Math.max(0, features.length - cap) };
}

/** a join's counts by state */
export function joinCounts(hits: readonly JoinHit[]): Record<JoinState, number> & { coloured: number } {
  const c = { ok: 0, ambiguous: 0, missing: 0, stale: 0, nocell: 0, unsourced: 0, coloured: 0 };
  for (const h of hits) {
    c[h.state]++;
    if (h.state === "ok" && h.colour) c.coloured++;
  }
  return c;
}

export interface LayerJoin {
  layerId: string;
  opts: JoinOptions;
  hits: JoinHit[];
  legend: JoinLegend;
  left: number;
  counts: ReturnType<typeof joinCounts>;
  ms: number;
}

/**
 * The joins of the project's vector layers (G5, 3rd lot): one a layer, its buildings coloured through the paint (the selection's
 * colour over them), kept until taken off or the layer gone; each feature's join told back (its card). `listen` hears each change.
 */
export class BuildingJoins {
  readonly joins = new Map<string, LayerJoin>();
  private byFeature = new Map<string, JoinHit>();
  private seq = new Map<string, number>();
  private ears = new Set<() => void>();
  /** (a test's injection) the key of an identity — sourceKey by default: two cleabs made to collide */
  key: ((id: string) => number) | null = null;
  constructor(
    private deps: BuildingDeps,
    private featuresOf: (layerId: string) => GisFeature[],
    private paint: {
      setJoin(
        id: string,
        entries:
          | readonly { pick: BuildingPick; tint: { wall: [number, number, number]; roof: [number, number, number]; generation: number } }[]
          | null,
      ): void;
    },
  ) {}
  listen(f: () => void) {
    this.ears.add(f);
    return () => this.ears.delete(f);
  }
  private told() {
    for (const f of this.ears) f();
  }
  /** a layer joined (again): its features to the buildings, those found coloured */
  async join(layerId: string, opts: JoinOptions = {}): Promise<LayerJoin> {
    const n = (this.seq.get(layerId) ?? 0) + 1;
    this.seq.set(layerId, n);
    const t0 = performance.now();
    const feats = this.featuresOf(layerId);
    const r = await joinFeatures(feats, opts, this.key ? { ...this.deps, key: this.key } : this.deps);
    const J: LayerJoin = { layerId, opts: { ...opts }, ...r, counts: joinCounts(r.hits), ms: performance.now() - t0 };
    if (this.seq.get(layerId) !== n) return J;
    this.drop(layerId, false);
    this.joins.set(layerId, J);
    for (const h of J.hits) this.byFeature.set(h.featureId, h);
    this.paint.setJoin(
      layerId,
      J.hits.flatMap((h) =>
        h.state === "ok" && h.pick && h.colour
          ? [{ pick: h.pick, tint: { wall: h.colour, roof: h.colour, generation: h.pick.generation } }]
          : [],
      ),
    );
    this.told();
    return J;
  }
  private drop(layerId: string, tell: boolean) {
    const J = this.joins.get(layerId);
    if (!J) return;
    for (const h of J.hits) if (this.byFeature.get(h.featureId) === h) this.byFeature.delete(h.featureId);
    this.joins.delete(layerId);
    if (tell) {
      this.paint.setJoin(layerId, null);
      this.told();
    }
  }
  /** a layer's join taken off: its colours with it */
  clear(layerId: string) {
    this.seq.set(layerId, (this.seq.get(layerId) ?? 0) + 1);
    this.drop(layerId, true);
  }
  /** the joins of layers no longer in the project taken off */
  prune(has: (layerId: string) => boolean) {
    for (const id of [...this.joins.keys()]) if (!has(id)) this.clear(id);
  }
  /** a feature's join (its layer's, or its parent folder's) */
  hitOf(featureId: string): JoinHit | null {
    return this.byFeature.get(featureId) ?? null;
  }
}

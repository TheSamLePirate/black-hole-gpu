// The ground's zoom grid (Sam, 1 Jan 2027: « corriger la cause … ça nous permettra de vraiment utiliser le zoom »; docs/ETUDE-ZOOM-2027-01-01.md,
// lot Z1). The ground's mesh takes its fineness from the distance alone: 38 m nodes to some 5 km, 153 m then, 611 m past 20 km. Under a
// narrow field the relief out there is straight segments tens of pixels long, while its heights are already in. Here one grid more, of the
// 38 m level's own lattice, laid where the view looks, only under a narrow field. Nothing of it exists before the first zoom: no buffer, no
// pipeline, no pass. Drawn only: no height is read back from it, the ground touched never depends on it.

import type { TileChange } from "./earth-tiles";
import type { TerrainCache, TerrainCacheSources } from "./terrain-cache";
import {
  TERRAIN_CACHE_MAX_LAT,
  TERRAIN_CACHE_N,
  TERRAIN_CACHE_NODE_VEC4S,
  TERRAIN_CACHE_ROUNDS,
  type TerrainWindow,
} from "./terrain-cache-layout";
import { TERRAIN_RASTER_UNIFORM_BYTES } from "./terrain-raster-frame";
import { rasterGroundCode } from "./terrain-raster-hint";
import { type SeenGround, ZoomSight } from "./terrain-zoom-sight";
import { wgslFunction } from "./warp-grid";

/** the cache's level whose lattice the grid is on (38 m), and the two coarser ones it may lie over (153 and 611 m) */
export const ZOOM_LEVEL = 3;
export const ZOOM_OVER = [4, 5] as const;
/** the vertical field [°] under which it comes, and over which it goes */
export const ZOOM_ON_DEG = 15;
export const ZOOM_OFF_DEG = 20;
/** how long it takes to come, to go, to pass from one place to the next [ms] */
export const ZOOM_FADE_MS = 800;
/** the place looked at may stand this far from its middle [nodes], it moves past it */
export const ZOOM_HOLD = 32;
/** along its edge, its nodes on the coarser ground: whole over the first ones — the coarse cells kept under it reach 4 + 16 of them in —,
 *  none past the second */
export const ZOOM_RIM = [20, 36] as const;
const LAST = TERRAIN_CACHE_N - 1;

/** whether the field calls for the grid, given whether it did the last time: two thresholds, it does not blink between them */
export const zoomField = (was: boolean, fovDeg: number) => fovDeg < (was ? ZOOM_OFF_DEG : ZOOM_ON_DEG);

/** nodes from a window to another's first node on the same lattice, the longitudes' turn taken off */
export function zoomOffset(from: number, to: number, round: number): number {
  const d = to - from;
  return d - Math.round(d / round) * round;
}

/** whether a place is in the middle part of a window, `rim` nodes off its edges [rad] */
export function windowHas(w: TerrainWindow, level: number, lon: number, lat: number, rim: number): boolean {
  const round = TERRAIN_CACHE_ROUNDS[level]!;
  const per = round / (2 * Math.PI);
  const x = zoomOffset(w.i, lon * per, round),
    y = lat * per - w.j;
  return x >= rim && y >= rim && x <= LAST - rim && y <= LAST - rim;
}

/** The grid's place in time: where it stands, what it stood on before, how much of either shows. */
export class ZoomPlace {
  window: TerrainWindow | null = null;
  /** where it stood before, its heights still in the other buffer; null: the coarser ground stands for it */
  old: TerrainWindow | null = null;
  /** the share shown of what was before (1 just placed, 0 settled), and of the coarser ground as it goes (1: gone) */
  share = 0;
  gone = 0;
  /** which of the two buffers holds its heights */
  slot: 0 | 1 = 0;
  moves = 0;
  private start = 0;
  private last = 0;
  /** its lattice's level, how far the place looked at may stand from its middle, its rim [nodes] (terrain-zoom-fine.ts: others) */
  constructor(
    readonly level = ZOOM_LEVEL,
    private hold = ZOOM_HOLD,
    private rim: number = ZOOM_RIM[1],
  ) {}

  /** A frame: `aim` the ground to refine (null: none), `dirty` whether the heights under it have changed, `whole` a film's first image —
   *  no fade in it. True: its heights to be baked now, for `window`, into `slot`. */
  step(now: number, aim: { lon: number; lat: number } | null, dirty: boolean, whole = false): boolean {
    const baked = this.move(now, aim, dirty, whole);
    if (whole) {
      this.share = this.gone = 0;
      this.old = null;
      this.start = now - ZOOM_FADE_MS;
    }
    return baked;
  }
  private move(now: number, aim: { lon: number; lat: number } | null, dirty: boolean, whole: boolean): boolean {
    const dt = whole ? ZOOM_FADE_MS : Math.max(0, now - this.last);
    // (the clock stepped back — a film takes the renderer's to its own, seconds behind the page's —: the fade's start goes back with it)
    if (now < this.last) this.start += now - this.last;
    this.last = now;
    if (this.window) this.share = Math.max(0, 1 - (now - this.start) / ZOOM_FADE_MS);
    if (!aim || Math.abs(aim.lat) > TERRAIN_CACHE_MAX_LAT) {
      if (!this.window) return false;
      this.gone = Math.min(1, this.gone + dt / ZOOM_FADE_MS);
      if (this.gone >= 1) this.window = this.old = null;
      return false;
    }
    const round = TERRAIN_CACHE_ROUNDS[this.level]!,
      per = round / (2 * Math.PI);
    const at = { i: Math.floor(aim.lon * per) - LAST / 2, j: Math.floor(aim.lat * per) - LAST / 2 };
    const w = this.window;
    if (!w) {
      this.gone = 0;
      return this.place(at, now, false);
    }
    this.gone = Math.max(0, this.gone - dt / ZOOM_FADE_MS);
    const off = Math.max(Math.abs(zoomOffset(w.i, at.i, round)), Math.abs(at.j - w.j));
    // (a fade under way ended first, or the surface shown would jump — but where the view has left the grid: nothing of it is looked at)
    if (off > this.hold && (this.share === 0 || off > LAST / 2 - this.rim)) return this.place(at, now, this.share === 0);
    if (dirty && this.share === 0) return this.place(w, now, true);
    return false;
  }
  private place(at: TerrainWindow, now: number, keep: boolean): true {
    this.old = keep ? this.window : null;
    this.window = at;
    this.slot = this.slot ? 0 : 1;
    this.start = now;
    this.share = 1;
    this.moves++;
    return true;
  }
}

/** The grid's uniform (struct Zoom): `base(level)` a level's heights' place in the table, `over` the two coarser levels' windows. */
export function zoomUniform(place: ZoomPlace, over: readonly TerrainWindow[], base: (level: number) => number): Float32Array<ArrayBuffer> {
  const f = new Float32Array(16);
  const w = place.window!;
  const round = TERRAIN_CACHE_ROUNDS[ZOOM_LEVEL]!;
  over.forEach((o, k) => {
    const level = ZOOM_OVER[k]!;
    const ratio = round / TERRAIN_CACHE_ROUNDS[level]!;
    f.set([zoomOffset(ratio * o.i, w.i, round), w.j - ratio * o.j, base(level), ratio], 4 * k);
  });
  f.set([place.share, place.gone, ...ZOOM_RIM], 8);
  if (place.old) f.set([zoomOffset(place.old.i, w.i, round), w.j - place.old.j, 1, 0], 12);
  return f;
}

/** the grid's place in a coarser ring's cut: a ring's node v stands at v × ratio + hole on it (`of`: the grid's level) */
export function zoomHole(w: TerrainWindow, ring: TerrainWindow, level: number, of = ZOOM_LEVEL): { hole: [number, number]; ratio: number } {
  const round = TERRAIN_CACHE_ROUNDS[of]!;
  const ratio = round / TERRAIN_CACHE_ROUNDS[level]!;
  return { hole: [zoomOffset(w.i, ratio * ring.i, round), ratio * ring.j - w.j], ratio };
}

/**
 * The grid's own module: the ground's, `raster` (terrain-raster.ts terrainRasterShader), its heights alone read elsewhere — the other
 * grids' module, and the kernels that shade them all, stay as they are, to the letter.
 */
export function zoomRasterShader(raster: string): string {
  const was = wgslFunction(raster, "levelHeight");
  return raster.replace(
    was,
    () => `
// (near, far: the two coarser levels under it — xy its nodes' offset on theirs (× w), z their heights' place in the table, w the ratio;
// fade: x the share of what was there before, y that of the coarser ground as it goes, zw its rim; old: xy its nodes' offset on the grid
// where it stood before, z whether there is one)
struct Zoom { near: vec4f, far: vec4f, fade: vec4f, old: vec4f };
@group(0) @binding(8) var<uniform> zoom: Zoom;
@group(0) @binding(9) var<storage, read> zoomNow: array<f32>;
@group(0) @binding(10) var<storage, read> zoomBefore: array<f32>;
// (a coarser level's surface as it is drawn: its very triangle — levelHeight's own geomorphose, terrain-raster.ts)
fn zoomOn(m: vec4f, ij: vec2f) -> f32 {
  let c = (ij + m.xy) / m.w;
  let cc = vec2u(clamp(floor(c), vec2f(0.0), vec2f(f32(GRID_N - 2u))));
  let f = clamp(c - vec2f(cc), vec2f(0.0), vec2f(1.0));
  let b = u32(m.z);
  let h10 = cacheNode(b, cc + vec2u(1u, 0u));
  let h01 = cacheNode(b, cc + vec2u(0u, 1u));
  if (f.x + f.y <= 1.0) {
    let h00 = cacheNode(b, cc);
    return h00 + f.x * (h10 - h00) + f.y * (h01 - h00);
  }
  let h11 = cacheNode(b, cc + vec2u(1u, 1u));
  return h11 + (1.0 - f.x) * (h01 - h11) + (1.0 - f.y) * (h10 - h11);
}
fn zoomEdge(ij: vec2f) -> f32 { return min(min(ij.x, ij.y), min(f32(GRID_N - 1u) - ij.x, f32(GRID_N - 1u) - ij.y)); }
fn zoomRim(ij: vec2f) -> f32 { return clamp((zoom.fade.w - zoomEdge(ij)) / (zoom.fade.w - zoom.fade.z), 0.0, 1.0); }
// (the ground under the grid as it is drawn without it: the nearer level, slid onto the farther along its edge)
fn zoomUnder(ij: vec2f) -> f32 {
  let w = clamp((MORPH_BAND - zoomEdge((ij + zoom.near.xy) / zoom.near.w)) / (MORPH_BAND - MORPH_FULL), 0.0, 1.0);
  if (w >= 1.0) { return zoomOn(zoom.far, ij); }
  let h = zoomOn(zoom.near, ij);
  if (w <= 0.0) { return h; }
  return mix(h, zoomOn(zoom.far, ij), w);
}
fn levelHeight(ij: vec2f) -> f32 {
  let rim = zoomRim(ij);
  var h = zoomNow[u32(ij.y) * GRID_N + u32(ij.x)];
  if (rim <= 0.0 && zoom.fade.x <= 0.0 && zoom.fade.y <= 0.0) { return h; }
  let under = zoomUnder(ij);
  h = mix(h, under, rim);
  if (zoom.fade.x > 0.0) {
    let o = ij + zoom.old.xy;
    var before = under;
    if (zoom.old.z > 0.5 && zoomEdge(o) >= 0.0) { before = mix(zoomBefore[u32(o.y) * GRID_N + u32(o.x)], under, zoomRim(o)); }
    h = mix(h, before, zoom.fade.x);
  }
  return mix(h, under, zoom.fade.y);
}`,
  );
}

/** its mark among the grounds' (terrain-raster-hint.ts): the patch's tolerance — step 0 —, a rank no grid of that step has */
export const ZOOM_CODE = rasterGroundCode(7, 0);
/** unused this long, its buffers are given back [ms] */
const ZOOM_KEPT_MS = 60_000;
const QUIET_MS = 150;

/** What the ground's pass needs to draw the grid (terrain-raster.ts encodeVisibility): the grid, where it stands, its frame, the 38 m
 *  level's own window — the grid cut out under it. */
export interface ZoomDraw {
  grid: TerrainZoom;
  window: TerrainWindow;
  frame: Float32Array<ArrayBuffer>;
  within: TerrainWindow | null;
  /** the finer grid that stands inside it (terrain-zoom-fine.ts), its place cut out of this one */
  finer?: ZoomDraw | null;
}

/** The grid on the GPU: made at the first zoom, given back a minute after the last. */
export class TerrainZoom {
  readonly place: ZoomPlace;
  /** the ground it is for, as the image shows it */
  aim: SeenGround | null = null;
  readonly sight: ZoomSight;
  /** its triangles drawn last frame, frames drawn, heights baked (stats, tests) */
  indexCount = 0;
  frames = 0;
  bakes = 0;
  /** its mesh's blocks (terrain-cull.ts) */
  starts: Uint32Array | null = null;
  private meshKey = "";
  private pipe: GPURenderPipeline | null = null;
  private sunPipe: GPURenderPipeline | null = null;
  private asked = false;
  private failed = false;
  protected made: {
    heights: [GPUBuffer, GPUBuffer];
    bake: [GPUBuffer, GPUBuffer];
    zoom: GPUBuffer;
    frame: GPUBuffer;
    ring: GPUBuffer;
    vertex: GPUBuffer;
    index: GPUBuffer;
  } | null = null;
  private vertexWritten = false;
  private binds: {
    sources: TerrainCacheSources;
    slot: string;
    ground: GPUBindGroup;
    heights: GPUBindGroup;
    suns: Map<GPUBuffer, GPUBindGroup>;
    sunHeights: GPUBindGroup;
  } | null = null;
  private used = 0;
  private seen = 0;
  private revision = "";
  private changedAt = 0;
  private clock = 0;

  /** `code`: its module (zoomRasterShader), asked at the first zoom alone */
  constructor(
    protected device: GPUDevice,
    private code: () => string,
    private targets: Iterable<GPUColorTargetState | null>,
    private as: { level: number; hold: number; rim: number; label: string } = {
      level: ZOOM_LEVEL,
      hold: ZOOM_HOLD,
      rim: ZOOM_RIM[1],
      label: "terrain zoom grid",
    },
  ) {
    this.place = new ZoomPlace(as.level, as.hold, as.rim);
    this.sight = new ZoomSight(device);
  }
  /** its heights for its place now, into `out`; false: not to be had yet */
  protected bake(
    enc: GPUCommandEncoder,
    cache: TerrainCache,
    tilesRef: readonly [number, number, number] | null,
    out: { uniform: GPUBuffer; heights: GPUBuffer },
    stamp: () => GPUComputePassDescriptor,
  ): boolean {
    return cache.bakeApart(enc, this.place.window!, this.as.level, tilesRef, out, stamp);
  }
  /** where it stands, for its shader */
  protected writeUniform(over: readonly TerrainWindow[], base: (level: number) => number): void {
    this.device.queue.writeBuffer(this.made!.zoom, 0, zoomUniform(this.place, over, base));
  }
  /** what its bind groups were made for, besides the sources */
  protected bindKey(): string {
    return String(this.place.slot);
  }

  /** its heights as the last frame drew them, and how much of them shows over the coarser ground (0 … 1); null: none (tree-feet.ts) */
  shown(): { window: TerrainWindow; heights: GPUBuffer; share: number } | null {
    const P = this.place;
    if (!P.window || !this.made || !this.ready) return null;
    return { window: P.window, heights: this.made.heights[P.slot], share: (P.old ? 1 : 1 - P.share) * (1 - P.gone) };
  }
  get ready() {
    return !!this.pipe && !!this.sunPipe;
  }
  get bytes() {
    const m = this.made;
    return m ? [...m.heights, ...m.bake, m.zoom, m.frame, m.ring, m.vertex, m.index].reduce((n, b) => n + b.size, 0) : 0;
  }

  /** its pipelines, compiled beside the game at the first zoom: the ground as before until they are in */
  prepare(): void {
    if (this.asked) return;
    this.asked = true;
    const d = this.device;
    const module = d.createShaderModule({ code: this.code(), label: this.as.label });
    const buffers: GPUVertexBufferLayout[] = [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: "float32x3" }] }];
    const primitive: GPUPrimitiveState = { topology: "triangle-list", cullMode: "none" };
    Promise.all([
      d.createRenderPipelineAsync({
        label: this.as.label,
        layout: "auto",
        vertex: { module, entryPoint: "terrainVs", buffers },
        fragment: { module, entryPoint: "ringFs", targets: this.targets },
        primitive,
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
      }),
      d.createRenderPipelineAsync({
        label: `${this.as.label} shadow`,
        layout: "auto",
        vertex: { module, entryPoint: "terrainSunVs", buffers },
        primitive,
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
      }),
    ]).then(
      ([p, s]) => {
        this.pipe = p;
        this.sunPipe = s;
      },
      (e) => {
        this.failed = true;
        console.warn("The zoom grid is unavailable; the ground stays as it is:", e);
      },
    );
  }

  /** whether the heights under the grid have changed since they were baked, the changes calm */
  private dirty(now: number, changes: readonly TileChange[], revision: string): boolean {
    const w = this.place.window;
    const round = TERRAIN_CACHE_ROUNDS[this.as.level]!,
      per = round / (2 * Math.PI);
    for (const c of changes) {
      if (c.seq <= this.seen) continue;
      if (!w || c.z < 0) this.changedAt ||= now;
      else {
        const x0 = zoomOffset(w.i, c.lon0 * per, round),
          x1 = x0 + (c.lon1 - c.lon0) * per;
        if (x1 >= 0 && x0 <= LAST && c.lat1 * per >= w.j && c.lat0 * per <= w.j + LAST) this.changedAt = now;
      }
    }
    if (changes.length) this.seen = changes[changes.length - 1]!.seq;
    if (revision !== this.revision) {
      this.revision = revision;
      this.changedAt = now;
    }
    return this.changedAt !== 0 && now - this.changedAt >= QUIET_MS;
  }

  /**
   * A frame, before the ground's pass: the grid placed, its heights baked when it moved or the ground's data did. `over`: the two coarser
   * levels' windows; null `aim`: no zoom, or nothing to refine — it goes. True: to be drawn this frame.
   */
  update(
    enc: GPUCommandEncoder,
    now: number,
    aim: SeenGround | null,
    over: readonly TerrainWindow[],
    cache: TerrainCache,
    tilesRef: readonly [number, number, number] | null,
    changes: readonly TileChange[],
    revision: string,
    base: (level: number) => number,
    stamp: () => GPUComputePassDescriptor,
    whole = false,
  ): boolean {
    if (this.failed) return false;
    if (now < this.clock) {
      // (stepped back, a film's: what was noted on it goes back with it — 0: nothing noted)
      this.used += now - this.clock;
      if (this.changedAt) this.changedAt = this.changedAt + now - this.clock || -1;
    }
    this.clock = now;
    if (aim) {
      this.used = now;
      this.prepare();
    }
    if (!this.ready) return false;
    const P = this.place;
    const was = { ...P, window: P.window, old: P.old };
    if (P.step(now, aim, this.dirty(now, changes, revision), whole)) {
      const m = (this.made ??= this.make());
      const k = P.slot;
      if (!this.bake(enc, cache, tilesRef, { uniform: m.bake[k], heights: m.heights[k] }, stamp)) {
        // (its heights not to be had yet: as if it had not moved)
        Object.assign(P, was);
        return false;
      }
      this.changedAt = 0;
      this.bakes++;
    }
    if (!P.window) {
      if (this.made && now - this.used > ZOOM_KEPT_MS) this.free();
      return false;
    }
    this.writeUniform(over, base);
    return true;
  }

  private make() {
    const d = this.device;
    const uniform = (size: number) => d.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const heights = () =>
      d.createBuffer({ label: "terrain zoom heights", size: TERRAIN_CACHE_NODE_VEC4S * 16, usage: GPUBufferUsage.STORAGE });
    const ring = uniform(16);
    d.queue.writeBuffer(ring, 0, new Float32Array([0, 0, 0, ZOOM_CODE]));
    return {
      heights: [heights(), heights()] as [GPUBuffer, GPUBuffer],
      bake: [uniform(48), uniform(48)] as [GPUBuffer, GPUBuffer],
      zoom: uniform(64),
      frame: uniform(TERRAIN_RASTER_UNIFORM_BYTES),
      ring,
      vertex: d.createBuffer({ size: TERRAIN_CACHE_N * TERRAIN_CACHE_N * 12, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }),
      index: d.createBuffer({ size: LAST * LAST * 24, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST }),
    };
  }

  /** its mesh: `cut(hole)` the level's plain grid without what lies under the 38 m level's own ground */
  mesh(
    draw: ZoomDraw,
    plain: () => Float32Array,
    cut: (
      hole: [number, number],
      also?: { hole: [number, number]; ratio: number },
    ) => { kept: Uint32Array; n: number; starts: Uint32Array },
  ) {
    const m = this.made!;
    if (!this.vertexWritten) {
      this.device.queue.writeBuffer(m.vertex, 0, plain() as Float32Array<ArrayBuffer>);
      this.vertexWritten = true;
    }
    const { level } = this.as,
      round = TERRAIN_CACHE_ROUNDS[level]!;
    const { window: w, within: o, finer } = draw;
    // (no window of it: as far off as none of it is under)
    const hole: [number, number] = o ? [zoomOffset(o.i, w.i, round), w.j - o.j] : [4 * LAST, 4 * LAST];
    const also = finer ? zoomHole(finer.window, w, level, finer.grid.as.level) : undefined;
    const key = `${hole.join(":")}|${also?.hole.join(":") ?? ""}`;
    if (key === this.meshKey) return;
    const { kept, n, starts } = cut(hole, also);
    this.device.queue.writeBuffer(m.index, 0, kept as Uint32Array<ArrayBuffer>, 0, n);
    this.indexCount = n;
    this.starts = starts;
    this.meshKey = key;
  }

  private bindings(sources: TerrainCacheSources) {
    const d = this.device,
      m = this.made!,
      slot = this.bindKey();
    const B = this.binds;
    if (B && B.slot === slot && (Object.keys(sources) as (keyof TerrainCacheSources)[]).every((k) => B.sources[k] === sources[k])) return B;
    const heights = (p: GPURenderPipeline) =>
      d.createBindGroup({
        layout: p.getBindGroupLayout(1),
        entries: [
          { binding: 0, resource: { buffer: sources.params } },
          { binding: 4, resource: sources.sampler },
          { binding: 21, resource: sources.elevation.createView() },
          { binding: 28, resource: sources.tiles.createView({ dimension: "2d-array" }) },
        ],
      });
    return (this.binds = {
      sources,
      slot,
      ground: d.createBindGroup({
        layout: this.pipe!.getBindGroupLayout(0),
        entries: [...this.own(sources), { binding: 6, resource: { buffer: m.ring } }],
      }),
      heights: heights(this.pipe!),
      suns: new Map(),
      sunHeights: heights(this.sunPipe!),
    });
  }
  protected own(sources: TerrainCacheSources): GPUBindGroupEntry[] {
    return this.ownFor(sources, this.made!.frame);
  }
  /** (its heights and the coarser grounds', for the grid itself and the one that stands on it) */
  ownFor(sources: TerrainCacheSources, frame: GPUBuffer): GPUBindGroupEntry[] {
    const m = this.made!,
      slot = this.place.slot;
    return [
      { binding: 0, resource: { buffer: frame } },
      { binding: 1, resource: { buffer: sources.table } },
      { binding: 8, resource: { buffer: m.zoom } },
      { binding: 9, resource: { buffer: m.heights[slot] } },
      { binding: 10, resource: { buffer: m.heights[slot ? 0 : 1] } },
    ];
  }

  /** In the ground's pass, or — `sun`, a cascade's view — in the relief's shadow map's: its buffers and pipeline set; the caller draws. */
  set(pass: GPURenderPassEncoder, draw: ZoomDraw, sources: TerrainCacheSources, sun?: GPUBuffer) {
    const m = this.made!;
    const B = this.bindings(sources);
    if (!sun) {
      this.device.queue.writeBuffer(m.frame, 0, draw.frame);
      this.frames++;
      pass.setPipeline(this.pipe!);
      pass.setBindGroup(0, B.ground);
      pass.setBindGroup(1, B.heights);
    } else {
      let g = B.suns.get(sun);
      if (!g) {
        g = this.device.createBindGroup({
          layout: this.sunPipe!.getBindGroupLayout(0),
          entries: [...this.own(sources), { binding: 5, resource: { buffer: sun } }],
        });
        B.suns.set(sun, g);
      }
      pass.setPipeline(this.sunPipe!);
      pass.setBindGroup(0, g);
      pass.setBindGroup(1, B.sunHeights);
    }
    pass.setIndexBuffer(m.index, "uint32");
    pass.setVertexBuffer(0, m.vertex);
  }

  free() {
    this.sight.free();
    const m = this.made;
    if (!m) return;
    for (const b of [...m.heights, ...m.bake, m.zoom, m.frame, m.ring, m.vertex, m.index]) b.destroy();
    this.made = this.binds = null;
    this.vertexWritten = false;
    this.meshKey = "";
    this.place.window = this.place.old = null;
  }
}

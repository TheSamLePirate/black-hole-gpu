// The zoom's finer grid (Z2, docs/FICHE-ZOOM-RELIEF-FIN-2027-01-02.md): one grid more inside the zoom's own (terrain-zoom.ts), its nodes
// 9.6 m apart for 38 m, where the view looks. Its heights come from nine relief tiles of that place, kept here: never in the loader's
// memory (earth-tiles.ts), so that what the crafts touch cannot depend on where one looks (tests/zoom-contact.test.ts). Baked by the ground
// cache's own kernel, its parameters and tiles alone others: no height is worked out in a second way. Nothing of it before a first zoom.

import type { TerrainCache, TerrainCacheSources } from "./terrain-cache";
import { TERRAIN_CACHE_N, TERRAIN_CACHE_ROUNDS, type TerrainWindow } from "./terrain-cache-layout";
import { gridFor, type SeenGround } from "./terrain-zoom-sight";
import { TerrainZoom, windowHas, ZOOM_LEVEL, ZOOM_RIM, type ZoomPlace, zoomOffset } from "./terrain-zoom";

/** the cache's level whose lattice it is on (9.6 m), its nodes in one of the zoom grid's */
export const FINE_LEVEL = 2;
const RATIO = TERRAIN_CACHE_ROUNDS[FINE_LEVEL]! / TERRAIN_CACHE_ROUNDS[ZOOM_LEVEL]!;
/** along its edge, its nodes on the 38 m ground: whole over the first ones — the cells kept under it reach 4 + 4 in —, none past the second */
export const FINE_RIM = [12, 28] as const;
/** the place looked at may stand this far from its middle [nodes] */
export const FINE_HOLD = 32;
const LAST = TERRAIN_CACHE_N - 1;
const TAU = 2 * Math.PI;
const TILE = 256;

/** its place inside the zoom grid `w`, over whose settled part alone it stands [that grid's nodes]: its first node */
export const fineIn = (fine: TerrainWindow, w: TerrainWindow): [number, number] => [
  zoomOffset(RATIO * w.i, fine.i, TERRAIN_CACHE_ROUNDS[FINE_LEVEL]!) / RATIO,
  fine.j / RATIO - w.j,
];
export function fineHolds(fine: TerrainWindow, w: TerrainWindow): boolean {
  return fineIn(fine, w).every((a) => a >= ZOOM_RIM[1] && a + LAST / RATIO <= LAST - ZOOM_RIM[1]);
}
/** whether it stands over a part of the 38 m level's own ground `near` — the camera's, cut out of the zoom grid: nothing under its edge there */
export function fineMeets(fine: TerrainWindow, near: TerrainWindow | null): boolean {
  return !!near && fineIn(fine, near).every((a) => a + LAST / RATIO > 0 && a < LAST);
}

/** Where it goes for the ground `seen` of `all` places: the part of the zoom grid `w` that shows the most, kept within it. Null: none. */
export function fineFor(
  seen: readonly SeenGround[],
  all: number,
  now: TerrainWindow | null,
  w: TerrainWindow,
  near: TerrainWindow | null,
): SeenGround | null {
  const mine = seen.filter(
    (q) => windowHas(w, ZOOM_LEVEL, q.lon, q.lat, ZOOM_RIM[1]) && !(near && windowHas(near, ZOOM_LEVEL, q.lon, q.lat, 0)),
  );
  const at = gridFor(mine, all, now, FINE_LEVEL, LAST / 2 - FINE_RIM[1]);
  if (!at) return null;
  const round = TERRAIN_CACHE_ROUNDS[ZOOM_LEVEL]!,
    per = round / TAU;
  const half = LAST / RATIO / 2 + 1;
  const into = (x: number) => Math.min(Math.max(x, ZOOM_RIM[1] + half), LAST - ZOOM_RIM[1] - half);
  const x = zoomOffset(w.i, at.lon * per, round),
    y = at.lat * per - w.j;
  return { lon: at.lon + (into(x) - x) / per, lat: at.lat + (into(y) - y) / per, far: at.far };
}

/** the nine tiles about a place: their level — z 14, 6.6 m a texel at 46°; z 13 towards the poles, where its texels are as fine —, the first's */
export interface FinePlace {
  z: number;
  x: number;
  y: number;
}
export function finePlace(lon: number, lat: number): FinePlace {
  const z = Math.cos(lat) >= 0.6 ? 14 : 13;
  const n = 2 ** z;
  return {
    z,
    x: Math.floor((lon / TAU + 0.5) * n) - 1,
    y: Math.floor((0.5 - Math.asinh(Math.tan(lat)) / TAU) * n) - 1,
  };
}
const samePlace = (a: FinePlace | null, b: FinePlace | null) => a === b || (!!a && !!b && a.z === b.z && a.x === b.x && a.y === b.y);

/** the place looked at still this long before anything is asked for it [ms]; tiles asked at most a minute */
export const FINE_SETTLED_MS = 500;
export const FINE_A_MINUTE = 30;

/** What it takes its tiles from (earth-tiles.ts): `held` one the loader has already, `get` one asked for it alone — null: no survey there —,
 *  `idle` whether nothing else waits, `together` how many may be on their way at once there. */
export interface FineSource {
  held(z: number, x: number, y: number): Float32Array | null;
  get(z: number, x: number, y: number, signal: AbortSignal): Promise<Float32Array | null>;
  idle(): boolean;
  together(z: number, x: number, y: number): number;
}

/** Its nine tiles: asked once the place is settled, after everything else the ground waits for; one refusal ends it there. */
export class FineTiles {
  /** the place they are for, and those in */
  place: FinePlace | null = null;
  tiles: (Float32Array | null)[] = [];
  /** none there (no survey), or refused: nothing more asked for this place */
  ended: "" | "none" | "refused" = "";
  asked = 0;
  private next: FinePlace | null = null;
  private since = 0;
  private flying = new Map<number, AbortController>();
  private times: number[] = [];
  constructor(private from: FineSource) {}

  get whole() {
    return !!this.place && !this.ended && this.tiles.length === 9 && this.tiles.every(Boolean);
  }
  /** whether they are all in for a grid whose middle is there */
  has(lon: number, lat: number) {
    return this.whole && samePlace(this.place, finePlace(lon, lat));
  }
  /** a frame: the place wanted now (null: none) */
  step(now: number, want: { lon: number; lat: number } | null): void {
    if (!want) {
      this.next = null;
      this.stop();
      return;
    }
    const p = finePlace(want.lon, want.lat);
    if (!samePlace(p, this.next)) {
      this.next = p;
      this.since = now;
    }
    if (!samePlace(p, this.place)) {
      // (the page's clock stepped back — a film's —: counted from there)
      if (now < this.since) this.since = now;
      if (now - this.since < FINE_SETTLED_MS) return;
      this.stop();
      this.place = p;
      this.ended = "";
      this.tiles = Array.from({ length: 9 }, () => null);
    }
    if (this.ended || this.whole) return;
    this.times = this.times.filter((t) => t <= now && now - t < 60_000);
    // (the middle one first: no survey there, nothing more to ask)
    for (const k of [4, 1, 3, 5, 7, 0, 2, 6, 8]) {
      if (this.tiles[k] || this.flying.has(k)) continue;
      const [x, y] = [p.x + (k % 3), p.y + Math.floor(k / 3)];
      const held = this.from.held(p.z, x, y);
      if (held) {
        this.tiles[k] = held;
        continue;
      }
      if (this.flying.size >= this.from.together(p.z, x, y) || this.times.length >= FINE_A_MINUTE || !this.from.idle()) continue;
      if (k !== 4 && !this.tiles[4]) continue;
      const ctl = new AbortController();
      this.flying.set(k, ctl);
      this.times.push(now);
      this.asked++;
      const mine = () => this.flying.get(k) === ctl;
      this.from.get(p.z, x, y, ctl.signal).then(
        (h) => {
          if (!mine()) return;
          this.flying.delete(k);
          if (h) this.tiles[k] = h;
          else this.end("none");
        },
        () => mine() && this.end("refused"),
      );
    }
  }
  private end(why: "none" | "refused") {
    this.stop();
    this.ended = why;
  }
  private stop() {
    for (const c of this.flying.values()) c.abort();
    this.flying.clear();
  }
  free() {
    this.stop();
    this.place = this.next = null;
    this.tiles = [];
    this.ended = "";
  }
}

/** the tracer's tiles' parameters (earth-tiles.ts params) for these nine alone, a 768² texture not wrapped; their reference: the middle */
export function fineParams(p: FinePlace, z0: number, vec4s: number): { f: Float32Array<ArrayBuffer>; ref: [number, number, number] } {
  const n = 2 ** p.z,
    S = n * TILE;
  const lon = ((p.x + 1.5) / n - 0.5) * TAU,
    lat = Math.atan(Math.sinh((0.5 - (p.y + 1.5) / n) * TAU));
  const f = new Float32Array(vec4s * 4);
  const ref: [number, number, number] = [Math.cos(lon), Math.sin(lon), Math.sin(lat)];
  f.set([...ref, 2], 0);
  const o = 4 + 8 * (p.z - z0);
  f.set([1.5 * TILE, 1.5 * TILE, 0, 0], o);
  f.set([3 * TILE, 3 * TILE, S / TAU, 1024], o + 4);
  return { f, ref };
}

/** its uniform (struct Fine) */
export function fineUniform(place: ZoomPlace, parent: TerrainWindow): Float32Array<ArrayBuffer> {
  const f = new Float32Array(12);
  const w = place.window!;
  const round = TERRAIN_CACHE_ROUNDS[FINE_LEVEL]!;
  f.set([zoomOffset(RATIO * parent.i, w.i, round), w.j - RATIO * parent.j, 0, RATIO], 0);
  f.set([place.share, place.gone, ...FINE_RIM], 4);
  if (place.old) f.set([zoomOffset(place.old.i, w.i, round), w.j - place.old.j, 1, 0], 8);
  return f;
}

/** Its module: the zoom grid's (`zoom`: terrain-zoom.ts zoomRasterShader), whose heights become the ground under it. */
export function fineRasterShader(zoom: string): string {
  const head = "fn levelHeight(ij: vec2f) -> f32 {";
  if (zoom.split(head).length !== 2) throw new Error("terrain-zoom-fine: levelHeight not found once");
  return zoom.replace(head, "fn zoomHeight(ij: vec2f) -> f32 {").concat(`
// (at: xy its nodes' offset on the zoom grid's (× w), w the ratio; fade: x the share of what was there before, y that of the 38 m ground as it
// goes, zw its rim; old: xy its nodes' offset on the grid where it stood before, z whether there is one)
struct Fine { at: vec4f, fade: vec4f, old: vec4f };
@group(0) @binding(11) var<uniform> fine: Fine;
@group(0) @binding(12) var<storage, read> fineNow: array<f32>;
@group(0) @binding(13) var<storage, read> fineBefore: array<f32>;
// (the zoom grid's surface as it is drawn: its very triangle)
fn fineUnder(ij: vec2f) -> f32 {
  let c = (ij + fine.at.xy) / fine.at.w;
  let cc = clamp(floor(c), vec2f(0.0), vec2f(f32(GRID_N - 2u)));
  let f = clamp(c - cc, vec2f(0.0), vec2f(1.0));
  let h10 = zoomHeight(cc + vec2f(1.0, 0.0));
  let h01 = zoomHeight(cc + vec2f(0.0, 1.0));
  if (f.x + f.y <= 1.0) {
    let h00 = zoomHeight(cc);
    return h00 + f.x * (h10 - h00) + f.y * (h01 - h00);
  }
  let h11 = zoomHeight(cc + vec2f(1.0, 1.0));
  return h11 + (1.0 - f.x) * (h01 - h11) + (1.0 - f.y) * (h10 - h11);
}
fn fineRim(ij: vec2f) -> f32 { return clamp((fine.fade.w - zoomEdge(ij)) / (fine.fade.w - fine.fade.z), 0.0, 1.0); }
fn levelHeight(ij: vec2f) -> f32 {
  let rim = fineRim(ij);
  var h = fineNow[u32(ij.y) * GRID_N + u32(ij.x)];
  if (rim <= 0.0 && fine.fade.x <= 0.0 && fine.fade.y <= 0.0) { return h; }
  let under = fineUnder(ij);
  h = mix(h, under, rim);
  if (fine.fade.x > 0.0) {
    let o = ij + fine.old.xy;
    var before = under;
    if (fine.old.z > 0.5 && zoomEdge(o) >= 0.0) { before = mix(fineBefore[u32(o.y) * GRID_N + u32(o.x)], under, fineRim(o)); }
    h = mix(h, before, fine.fade.x);
  }
  return mix(h, under, fine.fade.y);
}`);
}

/** The finer grid on the GPU, over the zoom grid `parent`. */
export class TerrainZoomFine extends TerrainZoom {
  private texture: GPUTexture | null = null;
  private params: GPUBuffer | null = null;
  private held: FinePlace | null = null;
  private fine: GPUBuffer | null = null;
  /** the tracer's parameters now and where the tiles' stand in them [floats], set before `update` */
  frameParams: { all: Float32Array<ArrayBuffer>; tiles: number; z0: number; vec4s: number } | null = null;

  constructor(
    device: GPUDevice,
    code: () => string,
    targets: Iterable<GPUColorTargetState | null>,
    private parent: TerrainZoom,
    readonly tiles: FineTiles,
  ) {
    super(device, code, targets, { level: FINE_LEVEL, hold: FINE_HOLD, rim: FINE_RIM[1], label: "terrain zoom fine" });
  }

  protected override bake(
    enc: GPUCommandEncoder,
    cache: TerrainCache,
    _ref: readonly [number, number, number] | null,
    out: { uniform: GPUBuffer; heights: GPUBuffer },
    stamp: () => GPUComputePassDescriptor,
  ): boolean {
    const w = this.place.window!,
      per = TERRAIN_CACHE_ROUNDS[FINE_LEVEL]! / TAU,
      P = this.frameParams,
      T = this.tiles;
    if (!P || !T.has((w.i + LAST / 2 + 0.5) / per, (w.j + LAST / 2 + 0.5) / per)) return false;
    const d = this.device;
    this.texture ??= d.createTexture({
      label: "terrain zoom fine tiles",
      size: [3 * TILE, 3 * TILE, 1],
      format: "r32uint",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.params ??= d.createBuffer({ size: P.all.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    if (!samePlace(this.held, T.place)) {
      this.held = T.place;
      T.tiles.forEach((h, k) =>
        d.queue.writeTexture(
          { texture: this.texture!, origin: [(k % 3) * TILE, Math.floor(k / 3) * TILE, 0] },
          new Uint32Array(h!.buffer as ArrayBuffer, h!.byteOffset, TILE * TILE),
          { bytesPerRow: TILE * 4 },
          [TILE, TILE, 1],
        ),
      );
    }
    const { f, ref } = fineParams(T.place!, P.z0, P.vec4s);
    d.queue.writeBuffer(this.params, 0, P.all);
    d.queue.writeBuffer(this.params, P.tiles * 4, f);
    return cache.bakeApart(enc, w, FINE_LEVEL, ref, out, stamp, { params: this.params, tiles: this.texture });
  }

  protected override writeUniform(): void {
    this.fine ??= this.device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(this.fine, 0, fineUniform(this.place, this.parent.place.window!));
  }

  protected override own(sources: TerrainCacheSources): GPUBindGroupEntry[] {
    const m = this.made!,
      slot = this.place.slot;
    return [
      ...this.parent.ownFor(sources, m.frame),
      { binding: 11, resource: { buffer: this.fine! } },
      { binding: 12, resource: { buffer: m.heights[slot] } },
      { binding: 13, resource: { buffer: m.heights[slot ? 0 : 1] } },
    ];
  }
  protected override bindKey(): string {
    return `${this.place.slot}:${this.parent.place.slot}`;
  }

  override get bytes() {
    return super.bytes + (this.texture ? (3 * TILE) ** 2 * 4 : 0) + (this.params?.size ?? 0) + (this.fine?.size ?? 0);
  }
  override free() {
    super.free();
    this.texture?.destroy();
    this.params?.destroy();
    this.fine?.destroy();
    this.texture = this.params = this.fine = this.held = null;
    this.tiles.free();
  }
}

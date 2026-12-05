// The GIS drape's atlas (docs/PLAN-GIS-VIEWER-AAA.md G2): the shown layers composed, in their order and opacities, into a few
// square pictures round the camera on the Web Mercator grid — a clipmap: the finest level's texel the ground under a pixel, each
// next twice as coarse and wide (drape-math.ts drapeLevels). Each picture is a canvas: the image layers' tiles (their parents
// cut down while they come, degrees warped in strips, as on the Atlas's map), then the lines and areas (draw2d.ts; points are
// the 3D marks'). A picture is made again when its place, the project or one of its tiles changes, at most `perFrame` a frame,
// and handed to the GPU (drape-pass.ts) as one layer of a texture array. The tiles are fetched once (CORS, or the game's proxy
// — net.ts) and kept as bitmaps, the nearest levels' first, at most a few at once.

import { DRAPE_LEVELS, DRAPE_PX, DRAPE_TILES, type DrapeLevel, drapeLevels, levelKey } from "./drape-math";
import { drawFeatures, regionPx } from "./draw2d";
import { DRAPE_TARGETS, type DrapeTarget, type GisFeature } from "./model";
import { gisFetch } from "./net";
import type { GisService } from "./service";
import { TILE_PX, type TileWarp, tileRequest } from "./tiles";

type Bitmap = ImageBitmap;

/** The tiles' bitmaps, fetched on demand, the most recent kept. */
export class TileStore {
  private map = new Map<string, Bitmap | "loading" | "error">();
  private queue: { key: string; url: string; access: "direct" | "proxy"; prio: number }[] = [];
  private inflight = 0;
  /** tiles fetched, failed (the drape's measure) */
  stats = { loaded: 0, failed: 0 };
  constructor(
    private onReady: (key: string) => void,
    private max = 640,
    private parallel = 8,
  ) {}
  /** the bitmap, or null (asked now when never asked; `prio` lower first) */
  get(key: string, url: string, access: "direct" | "proxy", prio: number): Bitmap | null {
    const v = this.map.get(key);
    if (v === undefined) {
      this.map.set(key, "loading");
      this.queue.push({ key, url, access, prio });
      this.pump();
      return null;
    }
    if (v === "loading" || v === "error") return null;
    // (most recently used last)
    this.map.delete(key);
    this.map.set(key, v);
    return v;
  }
  /** a tile already in (no fetch) */
  peek(key: string): Bitmap | null {
    const v = this.map.get(key);
    return v && v !== "loading" && v !== "error" ? v : null;
  }
  private pump() {
    this.queue.sort((a, b) => a.prio - b.prio);
    while (this.inflight < this.parallel && this.queue.length) {
      const q = this.queue.shift()!;
      this.inflight++;
      gisFetch(q.url, q.access)
        .then(async (r) => {
          const type = r.headers.get("content-type") ?? "";
          // (an exception document sent with an image's request: no image)
          if (!type.startsWith("image/")) throw new Error(type);
          return createImageBitmap(await r.blob());
        })
        .then(
          (b) => {
            this.map.set(q.key, b);
            this.stats.loaded++;
            this.trim();
            this.onReady(q.key);
          },
          () => {
            this.map.set(q.key, "error");
            this.stats.failed++;
          },
        )
        .finally(() => {
          this.inflight--;
          this.pump();
        });
    }
  }
  private trim() {
    for (const [k, v] of this.map) {
      if (this.map.size <= this.max) break;
      if (v === "loading") continue;
      if (v !== "error") v.close();
      this.map.delete(k);
    }
  }
  /** forgets the waiting asks (the view moved on) */
  dropQueue() {
    for (const q of this.queue) this.map.delete(q.key);
    this.queue.length = 0;
  }
  clear() {
    this.dropQueue();
    for (const v of this.map.values()) if (v !== "loading" && v !== "error") v.close();
    this.map.clear();
  }
}

/** One image layer as the drape draws it. */
interface DrapeImage {
  key: string;
  maxZ: number;
  opacity: number;
  access: "direct" | "proxy";
  request(z: number, x: number, y: number): { url: string; warp: TileWarp };
}

const D = Math.PI / 180;
const latOfRow = (yy: number, n: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) / D;
const mercRow = (lat: number) => (1 - Math.log(Math.tan(lat * D) + 1 / Math.cos(lat * D)) / Math.PI) / 2;

/**
 * Draws the tile (z, x, y) of a layer at (px, py) of `size` — or the nearest parent already in, cut down (a "geo" tile: rows
 * linear in latitude, placed in strips). Whether something was drawn; `ask` fetches the tile itself when missing.
 */
function drawTile(
  ctx: OffscreenCanvasRenderingContext2D,
  L: DrapeImage,
  tiles: TileStore,
  z: number,
  x: number,
  y: number,
  px: number,
  py: number,
  size: number,
  prio: number,
): boolean {
  const n = 2 ** z;
  const top = Math.min(z, L.maxZ);
  for (let pz = top; pz >= Math.max(0, top - 8); pz--) {
    const k = 2 ** (z - pz);
    const xT = Math.floor(x / k),
      yT = Math.floor(y / k);
    const req = L.request(pz, xT, yT);
    const key = `${L.key}|${pz}|${req.url}`;
    const img = pz === top ? tiles.get(key, req.url, L.access, prio) : tiles.peek(key);
    if (!img) continue;
    const sub = 1 / k,
      ox = (x % k) * sub,
      oy = (y % k) * sub;
    const iw = img.width,
      ih = img.height;
    if (req.warp === "merc") {
      ctx.drawImage(img, ox * iw, oy * ih, sub * iw, sub * ih, px, py, size, size);
      return true;
    }
    const pn = 2 ** pz;
    const latN = latOfRow(yT, pn),
      latS = latOfRow(yT + 1, pn);
    const strips = 16;
    for (let i = 0; i < strips; i++) {
      const la0 = latOfRow(y + i / strips, n),
        la1 = latOfRow(y + (i + 1) / strips, n);
      const r0 = ((latN - la0) / (latN - latS)) * ih,
        r1 = ((latN - la1) / (latN - latS)) * ih;
      const dy0 = py + (mercRow(la0) * n - y) * size,
        dy1 = py + (mercRow(la1) * n - y) * size;
      ctx.drawImage(img, ox * iw, r0, sub * iw, Math.max(0.01, r1 - r0), px, dy0, size, dy1 - dy0 + 0.25);
    }
    return true;
  }
  return false;
}

export interface DrapeAtlasView {
  /** the camera's geodetic place [rad] */
  lat: number;
  lon: number;
  /** the ground under one pixel at the camera's nadir [m] */
  footM: number;
}

/** A picture's slot: its target's rank (DRAPE_TARGETS) × DRAPE_LEVELS + its level. */
const slot = (t: DrapeTarget, k: number) => DRAPE_TARGETS.indexOf(t) * DRAPE_LEVELS + k;

/**
 * The atlas's pictures and their places; `take()` hands the pictures made since. (G5, 4th lot) One set of pictures per target
 * a shown layer is draped on (the ground, the roofs, the decks — model.ts DrapeTarget), on the same levels: the pass picks the
 * set by the surface under each pixel.
 */
export class DrapeAtlas {
  readonly tiles: TileStore;
  levels: DrapeLevel[] = [];
  private canvases: OffscreenCanvas[] = [];
  /** what each slot's picture holds: its place and the project's state when made; "" not made */
  private made: string[] = [];
  /** the place (levelKey) each picture was made for */
  private placed: string[] = [];
  /** slots with a tile come in since they were made */
  private stale = new Set<number>();
  private images: (DrapeImage & { target: DrapeTarget })[] = [];
  private imagesRev = -1;
  private ready: number[] = [];
  /** some layer shown */
  active = false;
  /** the targets some shown layer is draped on */
  targets: DrapeTarget[] = [];
  /** pictures made (the drape's measure) and the last one's time [ms] */
  stats = { made: 0, partial: 0, lastMs: 0 };
  constructor(
    private g: GisService,
    private perFrame = 2,
  ) {
    this.tiles = new TileStore((key) => {
      // (a tile in: the levels of its zoom and finer, which may show it cut down — its key `layer|zoom|url`)
      const z = Number(key.split("|")[1]);
      this.levels.forEach((l, i) => {
        if (!Number.isFinite(z) || l.z >= z) for (const t of this.targets) this.stale.add(slot(t, i));
      });
    });
  }
  private refreshImages() {
    if (this.imagesRev === this.g.rev) return;
    this.imagesRev = this.g.rev;
    this.images = [];
    for (const l of this.g.imageLayers()) {
      const s = this.g.sources.get(l.sourceId);
      if (s?.state !== "ready" || !l.image) continue;
      const spec = l.image;
      const dims = spec.wms ? JSON.stringify(spec.wms.dims) + spec.wms.style : "";
      this.images.push({
        target: this.g.drapeTarget(l.id),
        key: `${l.id}@${s.rev}${dims}`,
        maxZ: spec.maxZ,
        opacity: l.opacity,
        access: s.access,
        request: (z, x, y) => tileRequest(spec, l.name, z, x, y),
      });
    }
  }
  /** the vector features the drape draws (lines and areas: points are marks), each with its layer's target */
  private vectors(): (GisFeature & { target?: DrapeTarget })[] {
    const out: (GisFeature & { target?: DrapeTarget })[] = [];
    const of = new Map<string, DrapeTarget>();
    for (const f of this.g.shownFeatures())
      if (f.geom && f.geom.type !== "Point") {
        let t = of.get(f.layerId);
        if (!t) of.set(f.layerId, (t = this.g.drapeTarget(f.layerId)));
        out.push(t === "ground" ? f : { ...f, target: t });
      }
    // (a 3D object selected: its outline on the ground drawn as a selected polygon's — G4-3D)
    const sel = this.g.selected ? this.g.features.get(this.g.selected) : undefined;
    const ob = sel?.geom?.type === "Point" && this.g.shown(sel.layerId) ? this.g.objects?.(sel.id) : null;
    if (sel && ob)
      out.push({
        ...sel,
        geom: { type: "Polygon", c: ob.rings.slice(0, 1).map((r) => [...r, r[0]!].map(([lon, lat]) => [lon, lat])) },
        style: { ...sel.style, fill: "rgba(0, 0, 0, 0)" },
      });
    return out;
  }
  /** Follows the view: the levels placed, the pictures to make marked; whether anything is shown. */
  update(v: DrapeAtlasView): boolean {
    this.refreshImages();
    const vec = this.vectors();
    // (a superoverlay's first links: drawn nothing yet, but its levels placed so that they ask them)
    this.active = this.images.length > 0 || vec.length > 0 || this.g.linksWaiting();
    if (!this.active) {
      this.levels = [];
      return false;
    }
    let maxZ = 0;
    for (const L of this.images) maxZ = Math.max(maxZ, L.maxZ + 3);
    if (vec.length || this.g.linksWaiting()) maxZ = Math.max(maxZ, 21);
    this.levels = drapeLevels(v.lat, v.lon, v.footM, Math.min(21, maxZ));
    // (the targets drawn: the ground always — its pass hides the layers from the roofs and decks —, the others while a layer wants them)
    const used = new Set<DrapeTarget>(["ground"]);
    for (const L of this.images) used.add(L.target);
    for (const f of vec) if (f.target) used.add(f.target);
    this.targets = DRAPE_TARGETS.filter((t) => used.has(t));
    // (a selected 3D object's outline drawn once its extent is known: the pictures made again then)
    const state = `${this.g.rev}|${this.g.selected ?? ""}|${this.g.selected && this.g.objects?.(this.g.selected) ? 1 : 0}`;
    for (const t of this.targets)
      for (let k = 0; k < this.levels.length; k++) {
        const want = `${levelKey(this.levels[k]!)}#${state}`;
        if (this.made[slot(t, k)] !== want) this.stale.add(slot(t, k));
      }
    // (the pictures to make, the finest first — the nearest ground; a few a frame)
    let n = 0;
    for (let k = 0; k < this.levels.length && n < this.perFrame; k++)
      for (const t of this.targets) {
        if (n >= this.perFrame || !this.stale.has(slot(t, k))) continue;
        this.stale.delete(slot(t, k));
        this.compose(t, k, vec, `${levelKey(this.levels[k]!)}#${state}`);
        n++;
      }
    return true;
  }
  private compose(target: DrapeTarget, k: number, all: (GisFeature & { target?: DrapeTarget })[], key: string) {
    const t0 = performance.now();
    const l = this.levels[k]!;
    const s = slot(target, k);
    const vec = all.filter((f) => (f.target ?? "ground") === target);
    let cv = this.canvases[s];
    if (!cv) {
      cv = new OffscreenCanvas(DRAPE_PX, DRAPE_PX);
      this.canvases[s] = cv;
    }
    const ctx = cv.getContext("2d")!;
    ctx.clearRect(0, 0, DRAPE_PX, DRAPE_PX);
    ctx.imageSmoothingEnabled = true;
    const n = 2 ** l.z;
    let missing = false;
    for (const L of this.images) {
      if (L.target !== target) continue;
      ctx.globalAlpha = L.opacity;
      for (let j = 0; j < DRAPE_TILES; j++) {
        const y = l.y0 + j;
        if (y < 0 || y >= n) continue;
        for (let i = 0; i < DRAPE_TILES; i++) {
          const x = (((l.x0 + i) % n) + n) % n;
          if (n < DRAPE_TILES && l.x0 + i >= n) continue;
          // (priority: the finer and nearer the camera's tile, the sooner)
          const prio = k * 10 + Math.abs(l.x0 + i + 0.5 - (l.u * DRAPE_TILES + l.x0)) + Math.abs(y + 0.5 - (l.v * DRAPE_TILES + l.y0));
          if (!drawTile(ctx, L, this.tiles, l.z, x, y, i * TILE_PX, j * TILE_PX, TILE_PX, prio)) missing = true;
        }
      }
    }
    ctx.globalAlpha = 1;
    // (lon, lat [°] → the picture's pixels, on the level's grid; columns unwrapped round the camera)
    const to = (lat: number, lon: number): [number, number] => {
      let X = (lon + 180) / 360;
      X -= Math.floor(X);
      let px = (X * n - l.x0) * TILE_PX;
      const W = n * TILE_PX;
      const cx = l.u * DRAPE_PX;
      if (px - cx > W / 2) px -= W;
      if (cx - px > W / 2) px += W;
      return [px, (mercRow(Math.max(-85.05, Math.min(85.05, lat))) * n - l.y0) * TILE_PX];
    };
    // (the network links this level wants: their Regions' sizes on its picture — its texel the ground under a pixel)
    this.g.wantLinks((r) => regionPx(r, to, DRAPE_PX, DRAPE_PX, n * TILE_PX));
    if (vec.length)
      drawFeatures(ctx as unknown as CanvasRenderingContext2D, to, DRAPE_PX, DRAPE_PX, vec, {
        selected: this.g.selected,
        labels: false,
        worldPx: n * TILE_PX,
        image: (f, href) => this.g.image(f, href),
      });
    // (a tile still coming: made again when one arrives — TileStore's onReady)
    this.made[s] = key;
    this.placed[s] = levelKey(l);
    this.ready.push(s);
    this.stats.made++;
    if (missing) this.stats.partial++;
    this.stats.lastMs = performance.now() - t0;
  }
  /** the pictures made since the last call: their target, level and canvas */
  take(): { target: DrapeTarget; k: number; canvas: OffscreenCanvas; place: string }[] {
    const out = this.ready.map((s) => ({
      target: DRAPE_TARGETS[Math.floor(s / DRAPE_LEVELS)]!,
      k: s % DRAPE_LEVELS,
      canvas: this.canvases[s]!,
      place: this.placed[s]!,
    }));
    this.ready = [];
    return out;
  }
  /** Forgets everything (the GPU's texture lost, the project cleared). */
  reset() {
    this.made = [];
    this.stale.clear();
    for (let s = 0; s < DRAPE_LEVELS * DRAPE_TARGETS.length; s++) this.stale.add(s);
  }
}

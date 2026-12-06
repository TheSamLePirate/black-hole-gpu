// The GIS drape's atlas (docs/PLAN-GIS-VIEWER-AAA.md G2): the shown layers composed, in their order and opacities, into a few
// square pictures round the camera on the Web Mercator grid — a clipmap: the finest level's texel the ground under a pixel, each
// next twice as coarse and wide (drape-math.ts drapeLevels). Each picture is a canvas: the image layers' tiles (their parents
// cut down while they come, degrees warped in strips, as on the Atlas's map), then the lines and areas (draw2d.ts; points are
// the 3D marks'). A picture is made again when its place, the project or one of its tiles changes, at most `perFrame` a frame,
// and handed to the GPU (drape-pass.ts) as one layer of a texture array. The tiles are fetched once (CORS, or the game's proxy
// — net.ts) and kept as bitmaps, the nearest levels' first, at most a few at once.

import { DRAPE_LEVELS, DRAPE_PX, DRAPE_TILES, type DrapeLevel, drapeLevels, levelKey, polarToLatLon, polarXY } from "./drape-math";
import { drawFeatures, drawWarped, regionPx } from "./draw2d";
import { DRAPE_TARGETS, type DrapeTarget, type GisFeature } from "./model";
import { gisFetch } from "./net";
import type { GisService } from "./service";
import { eqTilesForMerc, levelsOf, specKey, TILE_PX, type TileWarp, tileRequest } from "./tiles";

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

/** A feature as the drape draws it: its target when not the ground, the layer of the order it belongs to ("" none: E1). */
type DrapeFeature = GisFeature & { target?: DrapeTarget; order: string };

/** One image layer as the drape draws it. */
interface DrapeImage {
  /** the layer's id (its place in the order: E1) */
  id: string;
  key: string;
  maxZ: number;
  /** (E4) its first level (nothing drawn coarser), its tiles asked `shift` levels lower (512 px tiles) */
  minZ: number;
  shift: number;
  opacity: number;
  access: "direct" | "proxy";
  /** (LM1) 2:1 equirectangular WMTS grid (NASA Moon/Mars Trek default028mm) */
  eq?: boolean;
  request(z: number, x: number, y: number): { url: string; warp: TileWarp };
}

const D = Math.PI / 180;
const latOfRow = (yy: number, n: number) => Math.atan(Math.sinh(Math.PI * (1 - (2 * yy) / n))) / D;
const mercRow = (lat: number) => (1 - Math.log(Math.tan(lat * D) + 1 / Math.cos(lat * D)) / Math.PI) / 2;

/**
 * Draws the tile (z, x, y) of a layer at (px, py) of `size` — or the nearest parent already in, cut down (a "geo" tile: rows
 * linear in latitude, placed in strips). Whether something was drawn; `ask` fetches the tile itself when missing.
 */
function drawEqTile(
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
  const maxEqZ = Math.max(0, L.maxZ - 1);
  const eqs = eqTilesForMerc(z, x, y, maxEqZ);
  const wM = -180 + (x / n) * 360;
  const eM = -180 + ((x + 1) / n) * 360;
  const nM = latOfRow(y, n);
  const sM = latOfRow(y + 1, n);
  let any = false;
  for (const t of eqs) {
    let img: Bitmap | null = null;
    let pEz = t.ez,
      pCol = t.col,
      pRow = t.row;
    for (let up = 0; up <= Math.min(6, t.ez); up++) {
      const ez = t.ez - up;
      const col = t.col >> up;
      const row = t.row >> up;
      const req = L.request(ez, col, row);
      const key = `${L.key}|${ez + 1}|${req.url}`;
      const got = up === 0 ? tiles.get(key, req.url, L.access, prio) : tiles.peek(key);
      if (got) {
        img = got;
        pEz = ez;
        pCol = col;
        pRow = row;
        break;
      }
    }
    if (!img) continue;
    any = true;
    const deg = 180 / 2 ** pEz;
    const pw = -180 + pCol * deg,
      pe = pw + deg;
    const pn = 90 - pRow * deg,
      ps = pn - deg;
    const loW = Math.max(wM, t.w),
      loE = Math.min(eM, t.e);
    const laN = Math.min(nM, t.n),
      laS = Math.max(sM, t.s);
    if (loE <= loW || laN <= laS) continue;
    const sx = ((loW - pw) / (pe - pw)) * img.width;
    const sw = Math.max(0.01, ((loE - loW) / (pe - pw)) * img.width);
    const dx = px + ((loW - wM) / (eM - wM)) * size;
    const dw = ((loE - loW) / (eM - wM)) * size + 0.25;
    const strips = 12;
    for (let i = 0; i < strips; i++) {
      const a = laN - ((laN - laS) * i) / strips;
      const b = laN - ((laN - laS) * (i + 1)) / strips;
      const sy = ((pn - a) / (pn - ps)) * img.height;
      const sh = Math.max(0.01, ((a - b) / (pn - ps)) * img.height);
      const dy0 = py + (mercRow(a) * n - y) * size;
      const dy1 = py + (mercRow(b) * n - y) * size;
      ctx.drawImage(img, sx, sy, sw, sh, dx, dy0, dw, dy1 - dy0 + 0.25);
    }
  }
  return any;
}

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
  if (L.eq) return drawEqTile(ctx, L, tiles, z, x, y, px, py, size, prio);
  const n = 2 ** z;
  const top = Math.min(z - L.shift, L.maxZ);
  if (top < L.minZ) return false;
  for (let pz = top; pz >= Math.max(L.minZ, top - 8); pz--) {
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
  /** (E1) the layers in their order, bottom first, with their opacities */
  private stack: { id: string; opacity: number }[] = [];
  /** (E1) a vector document drawn there before being laid at its opacity */
  private layerCanvas: OffscreenCanvas | null = null;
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
    // (E1) the layers in their order, bottom first, with their opacities (a vector document's: its features laid at it)
    this.stack = this.g.stack().map((l) => ({ id: l.id, opacity: l.opacity }));
    for (const l of this.g.imageLayers()) {
      const s = this.g.sources.get(l.sourceId);
      if (s?.state !== "ready" || !l.image) continue;
      const spec = l.image;
      this.images.push({
        id: l.id,
        target: this.g.drapeTarget(l.id),
        key: `${l.id}@${s.rev}${specKey(spec)}`,
        maxZ: spec.maxZ,
        ...levelsOf(spec),
        opacity: l.opacity,
        access: s.access,
        eq: spec.wmts?.grid === "eq",
        request: (z, x, y) => tileRequest(spec, l.name, z, x, y),
      });
    }
  }
  /** the vector features the drape draws (lines and areas: points are marks), each with its layer's target */
  private vectors(): DrapeFeature[] {
    const out: DrapeFeature[] = [];
    const of = new Map<string, [DrapeTarget, string]>();
    for (const f of this.g.shownFeatures())
      if (f.geom && f.geom.type !== "Point") {
        let t = of.get(f.layerId);
        if (!t) of.set(f.layerId, (t = [this.g.drapeTarget(f.layerId), this.g.orderOf(f.layerId) ?? ""]));
        out.push({ ...f, target: t[0] === "ground" ? undefined : t[0], order: t[1] });
      }
    // (a 3D object selected: its outline on the ground drawn as a selected polygon's — G4-3D)
    const sel = this.g.selected ? this.g.features.get(this.g.selected) : undefined;
    const ob = sel?.geom?.type === "Point" && this.g.shown(sel.layerId) ? this.g.objects?.(sel.id) : null;
    if (sel && ob)
      out.push({
        ...sel,
        geom: { type: "Polygon", c: ob.rings.slice(0, 1).map((r) => [...r, r[0]!].map(([lon, lat]) => [lon, lat])) },
        style: { ...sel.style, fill: "rgba(0, 0, 0, 0)" },
        order: "",
      });
    // (E3) the measure being drawn, (E5) the sketch being drawn and the vertices being moved, over everything
    for (const m of this.g.overlayFeatures()) out.push({ ...m, order: "" });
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
    this.levels = drapeLevels(v.lat, v.lon, v.footM, Math.min(21, maxZ), this.g.body);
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
  private compose(target: DrapeTarget, k: number, all: DrapeFeature[], key: string) {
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
    const G = this.g.globalOpacity;
    const polar = l.polar === 1 || l.polar === -1 ? (l.polar as 1 | -1) : null;
    // (lon, lat [°] → the picture's pixels: polar azimuthal equidistant above ±80° (LM6), else Web Mercator)
    const to = polar
      ? (lat: number, lon: number): [number, number] => {
          const [px, py] = polarXY(lat * D, lon * D, polar);
          return [(l.u + px * l.s) * DRAPE_PX, (l.v + py * l.s) * DRAPE_PX];
        }
      : (lat: number, lon: number): [number, number] => {
          let X = (lon + 180) / 360;
          X -= Math.floor(X);
          let px = (X * n - l.x0) * TILE_PX;
          const W = n * TILE_PX;
          const cx = l.u * DRAPE_PX;
          if (px - cx > W / 2) px -= W;
          if (cx - px > W / 2) px += W;
          return [px, (mercRow(Math.max(-85.05, Math.min(85.05, lat))) * n - l.y0) * TILE_PX];
        };
    const drawImage = (L: DrapeImage) => {
      ctx.globalAlpha = L.opacity * G;
      if (ctx.globalAlpha <= 0) return;
      if (polar) {
        // (LM6) polar canvas: warp EQ WMTS tiles directly onto the azimuthal equidistant plane (works right through ±90°)
        if (L.eq) {
          const px0 = -l.u / l.s,
            px1 = (1 - l.u) / l.s;
          const py0 = -l.v / l.s,
            py1 = (1 - l.v) / l.s;
          const corners = [
            polarToLatLon(px0, py0, polar),
            polarToLatLon(px1, py0, polar),
            polarToLatLon(px0, py1, polar),
            polarToLatLon(px1, py1, polar),
          ];
          const maxR = Math.max(...corners.map((c) => Math.PI / 2 - polar * c[0]));
          const latBound = (polar * (Math.PI / 2 - maxR)) / D;
          const latS = polar > 0 ? latBound : -90;
          const latN = polar > 0 ? 90 : latBound;
          const ez = Math.max(0, Math.min(Math.max(0, L.maxZ - 1), l.z - 1));
          const rows = 2 ** ez;
          const cols = rows * 2;
          const deg = 180 / rows;
          const r0 = Math.max(0, Math.floor((90 - latN) / deg));
          const r1 = Math.min(rows - 1, Math.floor((90 - latS - 1e-9) / deg));
          for (let row = r0; row <= r1; row++) {
            const nT = 90 - row * deg,
              sT = nT - deg;
            for (let col = 0; col < cols; col++) {
              const wT = -180 + col * deg,
                eT = wT + deg;
              // (skip tiles entirely outside the polar canvas)
              const pts = [to(nT, wT), to(nT, eT), to(sT, wT), to(sT, eT), to((nT + sT) / 2, (wT + eT) / 2)];
              if (
                pts.every((p) => p[0] < -32) ||
                pts.every((p) => p[0] > DRAPE_PX + 32) ||
                pts.every((p) => p[1] < -32) ||
                pts.every((p) => p[1] > DRAPE_PX + 32)
              )
                continue;
              let img: Bitmap | null = null;
              let pEz = ez,
                pCol = col,
                pRow = row;
              for (let up = 0; up <= Math.min(6, ez); up++) {
                const uz = ez - up,
                  uc = col >> up,
                  ur = row >> up;
                const req = L.request(uz, uc, ur);
                const key = `${L.key}|${uz + 1}|${req.url}`;
                const got = up === 0 ? this.tiles.get(key, req.url, L.access, k * 10) : this.tiles.peek(key);
                if (got) {
                  img = got;
                  pEz = uz;
                  pCol = uc;
                  pRow = ur;
                  break;
                }
              }
              if (!img) {
                missing = true;
                continue;
              }
              const pDeg = 180 / 2 ** pEz;
              const pw = -180 + pCol * pDeg,
                pn = 90 - pRow * pDeg;
              drawWarped(ctx as unknown as CanvasRenderingContext2D, img, (u, v) => to(pn - v * pDeg, pw + u * pDeg), 6);
            }
          }
        }
        ctx.globalAlpha = 1;
        return;
      }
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
      ctx.globalAlpha = 1;
    };
    const worldPx = polar ? 0 : n * TILE_PX;
    // (the network links this level wants: their Regions' sizes on its picture — its texel the ground under a pixel)
    this.g.wantLinks((r) => regionPx(r, to, DRAPE_PX, DRAPE_PX, worldPx));
    // (a vector document's features: drawn whole on a picture of their own, then laid at its opacity — their overlaps not seen
    // through each other, as a GIS fades a layer)
    const drawVec = (fs: DrapeFeature[], a: number) => {
      if (!fs.length || a <= 0) return;
      const whole = a >= 0.999;
      if (!whole) {
        this.layerCanvas ??= new OffscreenCanvas(DRAPE_PX, DRAPE_PX);
        this.layerCanvas.getContext("2d")!.clearRect(0, 0, DRAPE_PX, DRAPE_PX);
      }
      const c = whole ? ctx : this.layerCanvas!.getContext("2d")!;
      drawFeatures(c as unknown as CanvasRenderingContext2D, to, DRAPE_PX, DRAPE_PX, fs, {
        selected: new Set(this.g.selection),
        labels: false,
        shapeLabels: true,
        worldPx,
        image: (f, href) => this.g.image(f, href),
      });
      if (!whole) {
        ctx.globalAlpha = a;
        ctx.drawImage(this.layerCanvas!, 0, 0);
        ctx.globalAlpha = 1;
      }
    };
    // (E1) the layers in their order, bottom first; features of no layer of the order (a 3D object's outline) last
    const groups = new Map<string, DrapeFeature[]>();
    for (const f of vec) {
      let a = groups.get(f.order);
      if (!a) groups.set(f.order, (a = []));
      a.push(f);
    }
    const images = new Map(this.images.filter((L) => L.target === target).map((L) => [L.id, L]));
    for (const s of this.stack) {
      const L = images.get(s.id);
      if (L) drawImage(L);
      const fs = groups.get(s.id);
      if (fs) {
        drawVec(fs, s.opacity * G);
        groups.delete(s.id);
      }
    }
    for (const fs of groups.values()) drawVec(fs, G);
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
